"""JSON API：路由表 + 每个接口一个函数。

server.py 只管 HTTP（安全检查、静态文件、错误处理），这里只管“哪个地址做什么”。
加接口：写一个函数，用 @route("方法", "路径") 注册即可。路径里 {name} 是一段参数，
{name:int} 会转成整数。处理函数返回 dict / list（200 JSON）、(数据, 状态码)、Text、Download 或 Stream（边算边发）。
"""
import json
import os
import re
import tempfile
import time
import urllib.parse
from pathlib import Path

from . import (__version__, ai, backup, config, dictionary, guide, jobs, library, manifest, manual, package, paper_sections, papers, phone, planner, prices, printer, qa,
               quiz, reading, search, sprint, studio, trash, tutor, usage, userdata)

MAX_UPLOAD = 400 * 1024 * 1024


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Text:
    def __init__(self, text: str, ctype: str = "text/markdown"):
        self.text, self.ctype = text, ctype


class Download:
    """把一个文件作为附件发出去；keep=False 时发完删除，inline=True 时在浏览器里直接打开。"""
    def __init__(self, path: str, name: str, ctype: str = "application/octet-stream", keep: bool = False, inline: bool = False):
        self.path, self.name, self.ctype, self.keep, self.inline = path, name, ctype, keep, inline


class Stream:
    """一段一段发出去的文字（SSE）。parts 是生成器，浏览器断开时它自然停下，后台的任务不受影响。"""
    def __init__(self, parts, ctype: str = "text/event-stream; charset=utf-8"):
        self.parts, self.ctype = parts, ctype


OK = {"ok": True}


# ---------------------------------------------------------------- 请求
class Req:
    """一次 API 请求：读 JSON 正文、查询参数、请求头和上传的文件。"""

    def __init__(self, handler, method: str, qs: dict, local: bool = True, phone: bool = False):
        self.h, self.method, self.qs, self.local, self.phone = handler, method, qs, local, phone
        self._body = None

    def header(self, name: str, default: str = "") -> str:
        return urllib.parse.unquote(self.h.headers.get(name) or "") or default

    def q(self, name: str, default: str = "") -> str:
        return (self.qs.get(name) or [default])[0]

    def ids(self, name: str) -> list[str]:
        return [urllib.parse.unquote(x) for x in self.q(name).split(",") if x]

    def length(self, limit: int, allow_empty: bool = False) -> int:
        raw = self.h.headers.get("Content-Length")
        try:
            n = int(raw) if raw is not None else 0
        except ValueError:
            raise ApiError(400, "Content-Length 格式错误") from None
        if n < 0:
            raise ApiError(400, "Content-Length 不能是负数")
        if n > limit:
            raise ApiError(413, f"内容太大（上限 {limit // (1024 * 1024) or 1} MB）")
        if n == 0 and not allow_empty:
            raise ApiError(413, "文件是空的")
        return n

    def json(self) -> dict:
        if self._body is None:
            n = self.length(2_000_000, allow_empty=True)
            try:
                data = json.loads(self.h.rfile.read(n) or b"{}") if n else {}
            except ValueError:
                raise ApiError(400, "请求格式错误") from None
            self._body = data if isinstance(data, dict) else {"_": data}
        return self._body

    def read(self, limit: int) -> bytes:
        return self.h.rfile.read(self.length(limit))

    def save_upload(self, suffix: str, prefix: str, limit: int = MAX_UPLOAD) -> Path:
        """把上传的正文分块写进临时文件（大文件不进内存）。调用方负责删除。"""
        left = self.length(limit)
        fd, tmp = tempfile.mkstemp(suffix=suffix, prefix=prefix)
        with os.fdopen(fd, "wb") as f:
            while left:
                chunk = self.h.rfile.read(min(left, 1 << 20))
                if not chunk:
                    break
                f.write(chunk)
                left -= len(chunk)
        return Path(tmp)


def _unlink(p):
    try:
        os.unlink(p)
    except OSError:
        pass


# ---------------------------------------------------------------- 路由表
_ROUTES: list[tuple[set, re.Pattern, dict, callable]] = []


def route(methods, pattern: str):
    methods = {methods} if isinstance(methods, str) else set(methods)
    conv, parts = {}, []
    for seg in pattern.strip("/").split("/"):
        m = re.fullmatch(r"\{(\w+)(?::(int))?\}", seg)
        if m:
            conv[m[1]] = m[2]
            parts.append(rf"(?P<{m[1]}>-?\d+)" if m[2] == "int" else rf"(?P<{m[1]}>[^/]+)")
        else:
            parts.append(re.escape(seg))
    rx = re.compile("^" + "/".join(parts) + "$")

    def deco(fn):
        _ROUTES.append((methods, rx, conv, fn))
        return fn
    return deco


def dispatch(req: Req, path: str):
    path = "/".join(p for p in path.split("/") if p)
    allowed = False
    for methods, rx, conv, fn in _ROUTES:
        m = rx.match(path)
        if not m:
            continue
        if req.method not in methods:
            allowed = True
            continue
        args = {k: (int(v) if conv.get(k) == "int" else urllib.parse.unquote(v)) for k, v in m.groupdict().items()}
        return fn(req, **args)
    raise ApiError(405 if allowed else 404, "method not allowed" if allowed else "not found")


def parse_pages(spec, total: int) -> list[int]:
    if spec in (None, "all", "missing"):
        return list(range(1, total + 1))
    if isinstance(spec, list):
        return sorted({int(x) for x in spec if 1 <= int(x) <= total})
    out = set()
    for part in str(spec).split(","):
        part = part.strip()
        if "-" in part:
            a, b = part.split("-", 1)
            out.update(range(int(a), int(b) + 1))
        elif part:
            out.add(int(part))
    return sorted(n for n in out if 1 <= n <= total)


def _lang() -> str:
    return config.load_settings().get("language", "zh")


def _by(s: dict | None = None) -> str:
    """AI 生成内容的署名：Claude Code 或模型名。"""
    s = s or config.load_settings()
    engine = ai.engine_of(s)
    return {"claude-cli": "Claude Code"}.get(engine, s.get("model") or engine)


# ================================================================ 课件
@route("GET", "decks")
def decks_list(req):
    return {"decks": library.list_decks()}


@route("POST", "import")
def deck_import(req):
    name = Path(req.header("X-Filename", "upload.pdf")).name
    ext = Path(name).suffix.lower()
    if ext not in (".pptx", ".ppt", ".pdf", ".odp", ".key"):
        raise ApiError(400, "只支持 .pptx / .ppt / .pdf")
    tmp = req.save_upload(ext, "kejian-")
    return jobs.public(jobs.start_import(tmp, original_name=name, title=req.header("X-Title") or None))


@route("GET", "decks/{deck_id}")
def deck_get(req, deck_id):
    deck = library.get_deck(deck_id)
    deck["jobs"] = jobs.active_for(deck_id)
    deck["has_pdf"] = (library.deck_dir(deck_id) / "source.pdf").is_file()
    deck["guide"] = guide.load(deck_id)
    return deck


@route("PUT", "decks/{deck_id}")
def deck_update(req, deck_id):
    b = req.json()
    if b.get("title"):
        library.rename(deck_id, str(b["title"]))
    if "course" in b:
        library.set_course(deck_id, userdata.check_course(b["course"]))
    return OK


@route("DELETE", "decks/{deck_id}")
def deck_delete(req, deck_id):
    return trash.move("deck", deck_id)


@route("GET", "decks/{deck_id}/marks")
def deck_marks(req, deck_id):
    return userdata.load_marks(deck_id)


@route(("PUT", "DELETE"), "decks/{deck_id}/marks/{n:int}")
def deck_page_marks(req, deck_id, n):
    """PUT 里带 base（这台设备动手之前看到的这一页）时，和别的设备改过的内容合并。"""
    b = req.json() if req.method == "PUT" else None
    merge = bool(b) and "base" in b
    return {"ok": True, "page": userdata.save_page_marks(deck_id, n, b, base=b["base"] if merge else None, merge=merge)}


@route("GET", "decks/{deck_id}/export")
def deck_export(req, deck_id):
    return Text(manifest.export_deck(deck_id))


@route("GET", "decks/{deck_id}/questions")
def deck_questions(req, deck_id):
    """出自这份课件的题目，按页显示。"""
    library.deck_dir(deck_id)
    return {"questions": quiz.questions_for_deck(deck_id)}


@route("GET", "decks/{deck_id}/notes")
def deck_notes(req, deck_id):
    return library.load_notes(library.deck_dir(deck_id))


NOTE_KEYS = ("t", "s", "x", "p", "e", "k", "tip", "by", "at")


@route(("PUT", "DELETE"), "decks/{deck_id}/notes/{n:int}")
def deck_note(req, deck_id, n):
    note = None
    if req.method == "PUT":
        b = req.json()
        note = {k: b.get(k) for k in NOTE_KEYS if k in b}
    library.save_note(deck_id, n, note)
    return OK


@route(("PUT", "DELETE"), "decks/{deck_id}/notes/{n:int}/add/{aid}")
def deck_note_add(req, deck_id, n, aid):
    """改 / 删讲解里的一条补充（从追问并进来的）。"""
    return {"note": library.edit_add(deck_id, n, aid, req.json() if req.method == "PUT" else None)}


@route("POST", "decks/{deck_id}/prompt")
def deck_prompt(req, deck_id):
    """网页版模式：生成提示词。"""
    b = req.json()
    deck = library.get_deck(deck_id)
    pages = parse_pages(b.get("pages", "all"), len(deck["pages"]))
    if not pages:
        raise ApiError(400, "没有选中页面")
    return {"pages": pages, "prompt": manual.build_prompt(deck, pages, _lang(), bool(b.get("with_pdf")))}


@route("POST", "decks/{deck_id}/paste")
def deck_paste(req, deck_id):
    """网页版模式：解析粘贴回来的回复。"""
    b = req.json()
    exp = b.get("pages")
    return manual.save_reply(deck_id, str(b.get("text", "")), exp if isinstance(exp, list) else None,
                             overwrite=b.get("overwrite", True) is not False)


@route("POST", "decks/{deck_id}/generate")
def deck_generate(req, deck_id):
    b = req.json()
    total = len(library.get_deck(deck_id)["pages"])
    pages = parse_pages(b.get("pages", "missing"), total)
    return jobs.public(jobs.start_generate(deck_id, pages, overwrite=bool(b.get("overwrite"))))


# ---- 导读与总结（课件开头一页、结尾一页）
@route(("GET", "DELETE"), "decks/{deck_id}/guide")
def deck_guide(req, deck_id):
    if req.method == "DELETE":
        guide.delete(deck_id)
        return OK
    return {"guide": guide.load(deck_id), "next": guide.next_steps(deck_id)}


@route("POST", "decks/{deck_id}/guide/{action}")
def deck_guide_action(req, deck_id, action):
    """prompt：网页版提示词 · save：解析粘贴回来的回复 · run：Claude Code / API 在后台写"""
    library.deck_dir(deck_id)
    if action == "prompt":
        return {"prompt": guide.build_prompt(deck_id, _lang())}
    if action == "save":
        try:
            return guide.save_reply(deck_id, str(req.json().get("text", "")))
        except ValueError as e:
            raise ApiError(400, str(e)) from e
    if action == "run":
        if library.is_readonly(library.deck_dir(deck_id)):
            raise ApiError(400, "示例课件是只读的")
        by = _by()
        return jobs.public(jobs.start_task("guide", guide.build_prompt(deck_id, _lang()),
                                           lambda text: guide.save_reply(deck_id, text, by=by), label="AI 正在写导读和总结…", item=deck_id))
    raise ApiError(404, "not found")


@route("GET", "decks/{deck_id}/vocab")
def deck_vocab(req, deck_id):
    return {"words": studio.deck_words(deck_id)}


@route("POST", "bulk")
def bulk_route(req):
    return bulk(req.json())


def bulk(b: dict) -> dict:
    """{"action": "move" | "delete", "decks": [...], "quizzes": [...], "course": 课程ID或null}
    一项失败不影响别的；返回 {"done": 成功数, "failed": [{"id", "error"}], "trash": [回收站 key]}。
    删除是移进回收站，可以撤销。"""
    action = b.get("action")
    decks = [str(x) for x in b.get("decks") or []]
    quizzes = [str(x) for x in b.get("quizzes") or []]
    if action not in ("move", "delete"):
        raise ApiError(400, "不支持的批量操作")
    if not decks and not quizzes:
        raise ApiError(400, "没有选中任何课件或题库")
    course = userdata.check_course(b.get("course")) if action == "move" else None
    done, failed, keys = 0, [], []
    for kind, ids in (("deck", decks), ("quiz", quizzes)):
        for i in ids:
            try:
                if action == "move":
                    if kind == "deck":
                        library.deck_dir(i)
                        library.set_course(i, course)
                    else:
                        quiz.quiz_path(i)
                        quiz.update_meta(i, course=course)
                else:
                    keys.append(trash.move(kind, i)["key"])
                done += 1
            except (KeyError, ValueError, PermissionError, OSError) as e:
                failed.append({"id": i, "error": str(e) or type(e).__name__})
    return {"done": done, "failed": failed, "trash": keys}


# ================================================================ 回收站与备份
@route("GET", "trash")
def trash_list(req):
    return {"items": trash.list_items(), "days": trash.KEEP_DAYS}


@route("POST", "trash/restore")
def trash_restore_many(req):
    """{"keys": [...]}：一次撤销多项（批量删除后的“撤销”）。"""
    out, failed = [], []
    for k in [str(x) for x in req.json().get("keys") or []]:
        try:
            out.append(trash.restore(k))
        except (KeyError, ValueError, OSError) as e:
            failed.append({"key": k, "error": str(e)})
    return {"restored": out, "failed": failed}


@route("POST", "trash/{key}/restore")
def trash_restore(req, key):
    return trash.restore(key)


@route("DELETE", "trash/{key}")
def trash_remove(req, key):
    trash.remove(key)
    return OK


@route("DELETE", "trash")
def trash_empty(req):
    return {"removed": trash.empty()}


@route("GET", "backups")
def backups_list(req):
    return {"backups": backup.list_backups(), "keep": backup.KEEP, "dir": str(backup.root())}


@route("POST", "backups")
def backups_create(req):
    return backup.create()


# ================================================================ 追问（课件页 / 论文页）
@route("GET", "qa/{kind}/{item_id}")
def qa_list(req, kind, item_id):
    if kind not in qa.KINDS:
        raise ApiError(404, "not found")
    threads = qa.load_for_paper(item_id) if kind == "paper" else qa.load(kind, item_id)
    return {"threads": threads, "running": tutor.running(item_id)}      # running：刷新页面、换台设备打开时接着看正在写的回答


@route("PUT", "qa/paper/{item_id}/{thread}/note")
def qa_note(req, item_id, thread):
    """论文讲解里的一段补充：{"on": 收回 / 放回, "text", "title", "at": 挂在哪一块}。"""
    return qa.update_note(item_id, thread, req.json())


@route("DELETE", "qa/{kind}/{item_id}/{thread}")
def qa_delete(req, kind, item_id, thread):
    qa.delete(kind, item_id, thread)
    return OK


@route("POST", "qa/{kind}/{item_id}/{action}")
def qa_action(req, kind, item_id, action):
    """prompt / save / run：提示词、保存粘贴的回答、让 AI 直接回答；merge：把一轮回答并入讲解 / 导读。
    带 redo 时重新回答这段对话的最后一问，新回答换掉旧的。"""
    if kind not in qa.KINDS or action not in ("prompt", "save", "run", "merge"):
        raise ApiError(404, "not found")
    b = req.json()
    if action == "merge":
        return qa.merge(kind, item_id, str(b.get("thread") or ""), b.get("turn"),
                        str(b.get("text") or ""), str(b.get("target") or ""), str(b.get("title") or ""),
                        str(b.get("pos") or ""), str(b.get("replace") or ""))
    page, q, quote = b.get("page"), str(b.get("q") or ""), str(b.get("quote") or "")
    thread, sec = str(b["thread"]) if b.get("thread") else None, str(b.get("sec") or "")
    redo = bool(b.get("redo")) and bool(thread)
    if sec and kind == "paper":
        page = page or paper_sections.find(item_id, sec)["page"]
    s = config.load_settings()
    lang = s.get("language", "zh")
    if action == "save":
        return qa.add(kind, item_id, page, q, str(b.get("text", "")), by=str(b.get("by") or "网页版 AI"),
                      quote=quote, thread=thread, language=lang, sec=sec, redo=redo)
    if action == "prompt":
        return {"prompt": qa.build_prompt(kind, item_id, page, q, quote, thread, language=lang, sec=sec, redo=redo)}
    if kind == "deck" and library.is_readonly(library.deck_dir(item_id)):
        raise ApiError(403, "示例课件是只读的")
    by = _by(s)
    ask = qa.compose(kind, item_id, page, q, quote, thread, language=lang, sec=sec, redo=redo, images=bool(s.get("send_images", True)))

    def save(text, extra):
        if redo and extra.get("cut") == "stop":           # 重新回答到一半停了：留着原来那份完整的
            return qa.get_thread(kind, item_id, thread)
        return qa.add(kind, item_id, page, q, text, by=by, quote=quote, thread=thread, language=lang, sec=sec, redo=redo, extra=extra)
    body = {k: b[k] for k in ("page", "q", "quote", "thread", "sec", "on", "redo") if b.get(k)}
    return jobs.public(tutor.start(kind, item_id, body, ask, save))


# ================================================================ 总结导出成 PDF
@route("POST", "print")
def print_make(req):
    """{"decks": [...], "paper": "A4|A3", "orient": "portrait|landscape", "density": "normal|compact", "color": bool, "intro": bool}
    → {"id", "name", "pages", "size"}，再 GET print/<id> 下载；本机没有 Edge / Chrome 时 → {"fallback": 打印页地址}。"""
    b = req.json()
    key = printer.prepare([str(x) for x in b.get("decks") or []], printer.options(b))
    srv = req.h.server
    return printer.render(key, f"http://127.0.0.1:{getattr(srv, 'main_port', None) or srv.server_address[1]}")


@route("GET", "print/{key}")
def print_get(req, key):
    path, name = printer.get_file(key)
    return Download(path, name, "application/pdf", keep=True, inline=req.q("inline") == "1")


# ================================================================ 资源包、清单
@route("GET", "package")
def package_download(req):
    """?course=&decks=a,b&quizzes=x&marks=1&pdf=1&qa=0 → 下载 .lecta.zip"""
    fd, tmp = tempfile.mkstemp(suffix=".zip", prefix="lecta-pack-")
    os.close(fd)
    try:
        man = package.build(tmp, course=req.q("course") or None, decks=req.ids("decks"), quizzes=req.ids("quizzes"),
                            marks=req.q("marks") == "1", pdf=req.q("pdf") == "1", qa=req.q("qa") != "0")
    except Exception:
        _unlink(tmp)
        raise
    return Download(tmp, package.file_name(man), "application/zip")


@route("POST", "package/import")
def package_import(req):
    """body 是 .zip；X-Course 指定导入到哪门课（不给就按包里的课程名）。"""
    tmp = req.save_upload(".zip", "lecta-unpack-", MAX_UPLOAD * 5)
    try:
        return package.install(str(tmp), req.header("X-Course") or None)
    finally:
        _unlink(tmp)


@route("GET", "manifest")
def manifest_get(req):
    m = manifest.manifest()
    m.pop("generated", None)                       # 每次都变，会让 ETag 永远对不上；命令行的 manifest 仍然带
    for c in m["courses"]:
        c["job"] = jobs.active_course(c["id"])     # 正在跑的“整门课一键生成”
    return m


@route("GET", "search")
def search_all(req):
    """全站搜索：?q=…&limit=每类最多几条。"""
    limit = req.q("limit", "6")
    return search.search(req.q("q"), min(max(int(limit), 1), 50) if limit.isdigit() else 6)


@route("GET", "today")
def today_get(req):
    """首页“今天”用：考试计划里今天的任务。单词、错题和阅读进度在 manifest 里。"""
    return {"sprints": sprint.today()}


@route("GET", "reading")
def reading_all(req):
    """每份课件 / 论文读到哪了：{ID: {"page", "max", "at"}}。"""
    return reading.load()


@route("POST", "reading/{deck_id}")
def reading_save(req, deck_id):
    """读到哪了：{"page": 12 | "intro" | "summary", "reached": 最远一页, "at": 当时的时间}。"""
    b = req.json()
    return reading.record(deck_id, b.get("page"), b.get("reached"), b.get("at"))


@route("GET", "sync")
def sync_list(req):
    """手机用：每份课件 / 论文 / 题目的版本和大小。和手机上存的一比，就知道哪些要补下、哪些要更新。"""
    return {"at": time.time(), **manifest.versions()}


# ================================================================ 论文库
@route("GET", "folders")
def folders_list(req):
    return {"folders": papers.list_folders()}


@route("POST", "folders")
def folders_add(req):
    b = req.json()
    return papers.add_folder(str(b.get("name", "")), str(b.get("color", "")))


@route("PUT", "folders/{fid}")
def folder_update(req, fid):
    return papers.update_folder(fid, req.json())


@route("DELETE", "folders/{fid}")
def folder_delete(req, fid):
    papers.delete_folder(fid)
    return OK


@route("GET", "papers")
def papers_list(req):
    return {"papers": papers.list_papers(), "folders": papers.list_folders()}


@route("POST", "papers/import")
def paper_import(req):
    name = Path(req.header("X-Filename", "paper.pdf")).name
    folder = papers.check_folder(req.header("X-Folder") or None)
    if Path(name).suffix.lower() != ".pdf":
        raise ApiError(400, "论文请导入 PDF 文件")
    tmp = req.save_upload(".pdf", "lecta-paper-")
    return jobs.public(jobs.start_paper(tmp, original_name=name, folder=folder))


@route("POST", "papers/fetch")
def paper_fetch(req):
    b = req.json()
    url = str(b.get("url") or "").strip()
    if not url:
        raise ApiError(400, "请输入 arXiv 编号或论文链接")
    return jobs.public(jobs.start_paper(url=url, folder=papers.check_folder(b.get("folder") or None)))


@route("GET", "papers/{pid}")
def paper_get(req, pid):
    return papers.get_paper(pid)


@route("PUT", "papers/{pid}")
def paper_update(req, pid):
    return papers.update_paper(pid, req.json())


@route("DELETE", "papers/{pid}")
def paper_delete(req, pid):
    return trash.move("paper", pid)


@route("GET", "papers/{pid}/export")
def paper_export(req, pid):
    return Text(papers.export_paper(pid))


@route("POST", "papers/{pid}/figures")
def paper_figures(req, pid):
    """重新识别图表。"""
    papers.paper_dir(pid)
    return {"figs": papers.extract_figures(pid)}


@route("GET", "papers/{pid}/sections")
def paper_sections_get(req, pid):
    """分段精读：各节的原文位置、段落和讲解。"""
    return {**paper_sections.load(pid), "job": jobs.active_sections(pid)}


@route("POST", "papers/{pid}/sections/{action}")
def paper_sections_ai(req, pid, action):
    """{"secs": [小节 id]}：prompt 取提示词；save（text）保存粘贴的回复；run 让 AI 逐节写（后台任务）。"""
    b = req.json()
    secs = [str(x) for x in b.get("secs") or []]
    for x in secs:
        paper_sections.find(pid, x)
    if action == "prompt":
        return {"prompt": paper_sections.prompt(pid, secs)}
    if action == "save":
        return paper_sections.save(pid, str(b.get("text") or ""), by=str(b.get("by") or "网页版 AI"), only=secs[0] if len(secs) == 1 else None)
    if action == "run":
        return jobs.public(jobs.start_sections(pid, secs, by=_by()))
    raise ApiError(404, "not found")


@route("DELETE", "papers/{pid}/brief")
def paper_brief_delete(req, pid):
    papers.delete_brief(pid)
    return OK


@route("POST", "papers/{pid}/{kind}/{action}")
def paper_ai(req, pid, kind, action):
    """brief|ask / prompt|save|run"""
    if kind not in ("brief", "ask"):
        raise ApiError(404, "not found")
    papers.paper_dir(pid)
    b = req.json()
    by = _by()
    try:
        if kind == "brief":
            if action == "prompt":
                return {"prompt": papers.brief_prompt(pid)}
            if action == "save":
                return papers.save_brief(str(b.get("text", "")), pid, by=str(b.get("by") or "网页版 AI"))
            if action == "run":
                return jobs.public(jobs.start_task("brief", papers.brief_prompt(pid),
                                                   lambda text: papers.save_brief(text, pid, by=by),
                                                   images=papers.brief_images(pid), timeout=1500, item=pid))
        else:
            page = int(b["page"]) if str(b.get("page", "")).isdigit() else None
            prompt = papers.ask_prompt(pid, str(b.get("text", "")), page)
            if action == "prompt":
                return {"prompt": prompt}
            if action == "run":
                return jobs.public(jobs.start_task("ask", prompt, lambda text: {"answer": text.strip(), "by": by},
                                                   timeout=300, item=pid))
    except KeyError as e:
        raise ApiError(400, str(e).strip("'")) from e
    raise ApiError(404, "not found")


@route("POST", "translate")
def translate(req):
    q = str(req.json().get("q") or "")
    if not q.strip():
        raise ApiError(400, "empty")
    try:
        return dictionary.translate(q)
    except Exception as e:  # noqa: BLE001 —— 在线翻译失败不算服务器错误
        return {"error": str(e)}, 502


# ================================================================ 讲解 → 题库 → 单词本
@route("POST", "studio/quiz-batch")
def studio_quiz_batch(req):
    """每份课件各出一套题。"""
    b = req.json()
    decks = [str(x) for x in b.get("decks") or []]
    for d in decks:
        library.deck_dir(d)
    kind = studio.quiz_type(b.get("type"))
    return jobs.public(jobs.start_quiz_batch(decks, studio.quiz_count(b.get("count"), kind), str(b.get("focus") or ""), kind))


@route("POST", "studio/{kind}/{action}")
def studio_action(req, kind, action):
    """quiz|words / prompt|save|run。出题时 type 是 choice（选择题）或 essay（大题）。"""
    if kind not in ("quiz", "words"):
        raise ApiError(404, "not found")
    b = req.json()
    decks = [str(x) for x in (b.get("decks") or ([b["deck"]] if b.get("deck") else []))]
    if not decks:
        raise ApiError(400, "没有选择课件")
    for d in decks:
        library.deck_dir(d)
    qtype = studio.quiz_type(b.get("type"))
    count = studio.quiz_count(b.get("count"), qtype) if kind == "quiz" else max(3, min(60, int(b.get("count") or 20)))
    if kind == "quiz":
        prompt = lambda: studio.quiz_prompt(decks, count, str(b.get("focus") or ""), kind=qtype)
        save = lambda text: studio.save_quiz_reply(text, decks, b.get("course") or None, b.get("title") or None)
    else:
        total = len(library.get_deck(decks[0])["pages"])
        pages = parse_pages(b["pages"], total) if b.get("pages") else None
        prompt = lambda: studio.words_prompt(decks[0], count, pages)
        save = lambda text: studio.save_words_reply(text, decks[0])
    try:
        if action == "prompt":
            return {"prompt": prompt()}
        if action == "save":
            return save(str(b.get("text", "")))
        if action == "run":
            return jobs.public(jobs.start_task(kind, prompt(), save, item=decks[0]))
    except KeyError as e:
        raise ApiError(400, str(e).strip("'")) from e
    raise ApiError(404, "not found")


@route("POST", "vocab/collect")
def vocab_collect(req):
    b = req.json()
    if b.get("deck"):
        return studio.collect_from_notes(str(b["deck"]))
    return studio.collect_from_quiz(str(b.get("quiz", "")))


@route("GET", "vocab/where")
def vocab_where(req):
    return studio.where_by_course(req.q("course") or None)


# ================================================================ 课程
@route("GET", "courses")
def courses_list(req):
    return {"courses": userdata.list_courses()}


@route("POST", "courses")
def courses_add(req):
    b = req.json()
    return userdata.add_course(str(b.get("name", "")), str(b.get("code", "")), str(b.get("color", "")), str(b.get("desc", "")),
                               term=b.get("term"))


@route("PUT", "courses/{cid}")
def course_update(req, cid):
    return userdata.update_course(cid, req.json())


@route("DELETE", "courses/{cid}")
def course_delete(req, cid):
    userdata.get_course(cid)
    userdata.delete_course(cid)
    return OK


# ---- 学期：放课程的文件夹
@route(("GET", "POST"), "terms")
def terms_route(req):
    if req.method == "GET":
        return {"terms": userdata.list_terms()}
    b = req.json()
    return userdata.add_term(b.get("name"), b.get("current"))


@route(("PUT", "DELETE"), "terms/{tid}")
def term_route(req, tid):
    if req.method == "DELETE":
        userdata.delete_term(tid)
        return OK
    return userdata.update_term(tid, req.json())


@route(("GET", "POST", "DELETE"), "courses/{cid}/planner")
def course_planner(req, cid):
    """课程计划：GET 看现状，DELETE 删掉，POST 上传文件（或 JSON {"text", "name"}）。"""
    userdata.get_course(cid)
    if req.method == "GET":
        return planner.info(cid)
    if req.method == "DELETE":
        planner.remove(cid)
        return OK
    if (req.h.headers.get("Content-Type") or "").startswith("application/json"):
        b = req.json()
        return planner.save(cid, str(b.get("text", "")), str(b.get("name", "")))
    name = Path(req.header("X-Filename", "planner.txt")).name
    ext = Path(name).suffix.lower()
    if ext not in planner.EXTS:
        raise ApiError(400, "课程计划支持 PDF、Word（.docx）、Excel（.xlsx）或文本文件")
    tmp = req.save_upload(ext, "lecta-planner-", 50 * 1024 * 1024)
    try:
        text = planner.extract_text(tmp, name)
    finally:
        _unlink(tmp)
    return planner.save(cid, text, name)


@route("POST", "courses/{cid}/planner/{action}")
def course_planner_action(req, cid, action):
    userdata.get_course(cid)
    if action == "prompt":
        return {"prompt": planner.build_prompt(cid, _lang())}
    if action == "parse":
        return planner.parse_reply(cid, str(req.json().get("text", "")))
    if action == "run":
        prompt = planner.build_prompt(cid, _lang())
        return jobs.public(jobs.start_task("planner", prompt, lambda reply: planner.parse_reply(cid, reply),
                                           label="AI 正在读课程计划…", timeout=600, item=cid))
    if action == "apply":
        return planner.apply(cid, req.json().get("items") or [])
    if action == "reset":
        return planner.reset(cid)
    raise ApiError(404, "not found")


@route(("GET", "POST"), "courses/{cid}/generate")
def course_generate(req, cid):
    """整门课一键生成讲解。GET 预估每份课件还差几页和正在跑的任务；POST 开始。"""
    userdata.get_course(cid)
    if req.method == "GET":
        only = [x for x in req.q("decks").split(",") if x] or None     # 批量选中的几份
        return {"plan": jobs.course_plan(cid, req.q("overwrite") == "1", only), "job": jobs.active_course(cid)}
    b = req.json()
    only = [str(x) for x in b.get("decks") or []] or None
    return jobs.public(jobs.start_course_generate(cid, bool(b.get("overwrite")), only))


# ================================================================ 考前冲刺
@route("GET", "sprints")
def sprint_list(req):
    return {"sprints": sprint.list_sprints()}


@route("GET", "sprints/{sid}")
def sprint_get(req, sid):
    try:
        return sprint.get(sid)
    except sprint.SprintError as e:
        raise ApiError(404, str(e))


@route("POST", "sprints/{sid}/progress")
def sprint_progress(req, sid):
    """做题、勾任务、改考试日期：{"ops": [...]}，格式见 sprint.record。"""
    return sprint.record(sid, req.json().get("ops") or [])


# ================================================================ 题库
@route("GET", "quizzes")
def quizzes_list(req):
    return {"quizzes": quiz.list_quizzes()}


@route("POST", "quizzes/import")
def quiz_import(req):
    """上传题库：AI 写好的 .json、同学导出的 .lecta-quiz.json，或选择题 .pptx（备注里写 Answer: X）。"""
    name = Path(req.header("X-Filename", "quiz.json")).name
    course = userdata.check_course(req.header("X-Course") or None)
    ext = Path(name).suffix.lower()
    if ext not in (".json", ".pptx"):
        raise ApiError(400, "题库只支持 .json 或 .pptx")
    data = req.read(50 * 1024 * 1024)
    title = Path(name).stem
    if ext == ".json":
        try:
            obj = json.loads(data.decode("utf-8-sig"))
        except UnicodeDecodeError as e:
            raise ApiError(400, "JSON 文件要用 UTF-8 编码") from e
        except json.JSONDecodeError as e:
            raise ApiError(400, f"JSON 格式错误：第 {e.lineno} 行 {e.msg}") from e
        if quiz.is_package(obj):        # 同学用 Lecta 导出的题库文件
            return quiz.import_package(obj, course=course)
        if isinstance(obj, dict) and obj.get("title"):
            title = None
    fd, tmp = tempfile.mkstemp(suffix=ext, prefix="kejian-quiz-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        qid = (quiz.import_json(Path(tmp), title=title, course=course) if ext == ".json"
               else quiz.import_pptx(Path(tmp), title=title, course=course))
    finally:
        _unlink(tmp)
    return {"id": qid, "count": len(quiz.get_quiz(qid)["questions"])}


@route("GET", "mistakes")
def mistakes_get(req):
    """错题本：跨题库的一轮错题（格式同一套题库，可以直接打开做）。?course=课程ID&limit=20"""
    limit = req.q("limit", "")
    return quiz.mistakes(req.q("course") or None, min(max(int(limit), 1), 100) if limit.isdigit() else quiz.MISTAKE_ROUND)


@route("GET", "quizzes/{qid}")
def quiz_get(req, qid):
    return quiz.get_quiz(qid)


@route("PUT", "quizzes/{qid}")
def quiz_update(req, qid):
    b = req.json()
    quiz.quiz_path(qid)
    quiz.update_meta(qid, title=b.get("title"),
                     course=userdata.check_course(b["course"]) if "course" in b else "__keep__")
    return OK


@route("DELETE", "quizzes/{qid}")
def quiz_delete(req, qid):
    return trash.move("quiz", qid)


@route("GET", "quizzes/{qid}/package")
def quiz_package(req, qid):
    return quiz.export_package(qid)


@route("POST", "quizzes/{qid}/answer")
def quiz_answer(req, qid):
    b = req.json()
    if "n" not in b:
        raise ApiError(400, "缺少题号 n")
    a, hit = b.get("a"), b.get("hit")
    return {"ok": True, **quiz.answer(qid, int(b["n"]), None if a is None else int(a), text=b.get("text"),
                                      hit=hit if isinstance(hit, list) else None, amend=bool(b.get("amend")))}


@route("POST", "quizzes/{qid}/draft")
def quiz_draft(req, qid):
    """大题写到一半：{"n", "text", "hit": [勾了哪几个采分点]}，不算做过。"""
    b = req.json()
    if "n" not in b:
        raise ApiError(400, "缺少题号 n")
    quiz.draft(qid, int(b["n"]), b.get("text"), b["hit"] if isinstance(b.get("hit"), list) else None)
    return OK


@route("POST", "quizzes/{qid}/reset")
def quiz_reset(req, qid):
    b = req.json()
    quiz.quiz_path(qid)
    userdata.reset_progress(qid, [int(x) for x in b["only"]] if isinstance(b.get("only"), list) else None)
    return OK


@route("POST", "quizzes/{qid}/migrate")
def quiz_migrate(req, qid):
    q = quiz.get_quiz(qid)
    userdata.import_progress(qid, req.json().get("answers") or {}, q["questions"])
    return OK


@route("GET", "quizzes/{qid}/export")
def quiz_export(req, qid):
    return Text(quiz.export_markdown(qid))


# ================================================================ 单词本
@route("GET", "vocab")
def vocab_list(req):
    words = userdata.load_vocab()
    now = (time.time() // 600 + 1) * 600           # 下次间隔的预览按 10 分钟取整：没复习过的时候整张表不变，浏览器只收到 304
    return {"words": [userdata.with_preview(v, now) for v in words], "stats": userdata.vocab_stats(words),
            "log": userdata.load_log()}


@route("POST", "vocab")
def vocab_add(req):
    return userdata.with_preview(userdata.add_word(req.json()))


@route("GET", "vocab/stats")
def vocab_stats(req):
    """只要数字时用这个（导航上的“待复习”）：整张单词表有几百 KB。"""
    return userdata.vocab_stats()


@route("GET", "vocab/export")
def vocab_export(req):
    return Text(manifest.export_vocab())


@route("POST", "vocab/bulk")
def vocab_bulk(req):
    b = req.json()
    return {"done": userdata.bulk_words(str(b.get("action") or ""), [str(x) for x in b.get("words") or []], b.get("course"))}


@route("POST", "vocab/migrate")
def vocab_migrate(req):
    n = 0
    for v in req.json().get("words") or []:
        if isinstance(v, dict) and v.get("w"):
            userdata.add_word({"w": v["w"], "m": v.get("m"), "uk": v.get("uk"), "src": v.get("src") or []})
            n += 1
    return {"ok": True, "imported": n}


@route("POST", "vocab/{w}/review")
def vocab_review(req, w):
    b = req.json()
    at = b.get("at")                          # 手机离线时复习的：按当时的时间排期
    return userdata.review_word(w, str(b.get("grade", "")), float(at) if isinstance(at, (int, float)) else None)


@route("PUT", "vocab/{w}")
def vocab_update(req, w):
    return userdata.with_preview(userdata.update_word(w, req.json()))


@route("DELETE", "vocab/{w}")
def vocab_delete(req, w):
    userdata.delete_word(w)
    return OK


# ================================================================ 后台任务、设置、词典
@route(("GET", "DELETE"), "jobs/{job_id}")
def job_get(req, job_id):
    job = jobs.get(job_id)
    if not job:
        raise ApiError(404, "任务不存在")
    if req.method == "DELETE":
        jobs.cancel(job_id)
    return jobs.public(job)


@route("GET", "jobs/{job_id}/events")
def job_events(req, job_id):
    """AI 回答的过程，边写边发（SSE）。?after=N 或 Last-Event-ID：从第 N 个事件后面接着发。"""
    job = jobs.get(job_id)
    if not job or not job.get("log"):
        raise ApiError(404, "任务不存在")
    try:
        after = max(0, int(req.header("Last-Event-ID") or req.q("after") or 0))
    except ValueError:
        after = 0
    return Stream(tutor.stream(job, after))


def settings_public(s=None, local: bool = True, on_phone: bool = False) -> dict:
    out = config.public_settings(s)
    out["claude_cli"] = bool(ai.find_claude_cli())
    out["phone"] = on_phone                   # 从手机端口来的：AI 设置只能在电脑上改
    out["local"] = local                       # 是否本机访问（远程访问口令只能在本机改）
    out["ask"] = 3                             # 问答的版本：没有 → 不显示“重新回答”；小于 3 → 后台还不会原样并入表格和图
    out["quiz_types"] = list(studio.QUIZ_TYPES)   # 会出哪几种题：界面先更新、后台还没重启时，旧后台没有这一项，网页就不显示“大题”
    out["version"] = __version__               # 正在运行的版本：更新文件后没重启，这里还是旧的
    return out


@route("GET", "settings")
def settings_get(req):
    return settings_public(local=req.local, on_phone=req.phone)


@route("PUT", "settings")
def settings_put(req):
    b = req.json()
    if req.phone and set(b) - {"language", "lang_chosen"}:
        raise ApiError(403, "AI 设置请在电脑上改")
    patch = config.patch_from_request(b)
    if "remote_pin" in b:
        if not req.local:
            raise ApiError(403, "远程访问口令只能在这台电脑上修改")
        patch["remote_pin"] = str(b["remote_pin"] or "").strip()
    return settings_public(config.save_settings(patch), local=req.local, on_phone=req.phone)


# ================================================================ 手机访问（只能在这台电脑上管理）
def _only_here(req):
    if not req.local:
        raise ApiError(403, "请在电脑上操作")


@route(("GET", "POST"), "phone")
def phone_status(req):
    _only_here(req)
    if req.method == "POST":
        phone.start() if req.json().get("on") else phone.stop()
    return phone.status()


@route("POST", "phone/code")
def phone_code(req):
    _only_here(req)
    phone.start()
    return phone.new_code()


@route(("POST", "DELETE"), "phone/https")
def phone_https(req):
    _only_here(req)
    if req.method == "DELETE":
        phone.disable_https()
        return OK
    return phone.enable_https()


@route("POST", "phone/name")
def phone_name(req):
    """改这台电脑在 Tailscale 里的名字（打开 HTTPS 前用：名字会进公开的证书记录）。"""
    _only_here(req)
    phone.rename(str(req.json().get("name") or ""))
    return phone.status()


@route("DELETE", "phone/devices/{dev}")
def phone_device(req, dev):
    _only_here(req)
    phone.remove(dev)
    return phone.status()


@route("POST", "settings/test")
def settings_test(req):
    try:
        return {"ok": True, "message": ai.test_connection(config.load_settings())}
    except ai.AIError as e:
        return {"ok": False, "message": str(e)}


# ================================================================ 用量与费用
@route("GET", "usage")
def usage_summary(req):
    """range = today / 7d / 30d / month / last / all，pay = api / sub。价格放久了顺便在后台更新。"""
    if usage.prefs()["auto"]:
        prices.auto(usage.models_seen())
    return usage.summary(req.q("range"), req.q("pay"))


@route("GET", "usage/log")
def usage_log(req):
    """一条条的请求。?range=&pay=&skip=，再加 model / what / item 只看其中一种（item=~ 是不属于哪份内容的）。"""
    only = {k: "" if req.q(k) == "~" else req.q(k) for k in ("model", "what", "item") if req.q(k)}
    return usage.log(req.q("range"), req.q("pay"), only, max(0, int(req.q("skip") or 0)), at=req.q("at"))


@route("GET", "usage/prices")
def usage_prices(req):
    return prices.public(usage.prefs()["mine"])


@route("POST", "usage/prices")
def usage_prices_refresh(req):
    """现在就去各家官网读一遍。在后台跑，页面看 busy。"""
    if prices.AUTO:
        prices.refresh_later(usage.models_seen())
    return {"busy": prices.busy()}


@route("PUT", "usage/prefs")
def usage_prefs(req):
    """{"cur", "budget": {"amount", "cur"} | null, "auto", "mine": {模型: 单价 | null}}，只改给了的。"""
    return usage.set_prefs(req.json())


@route("GET", "usage/csv")
def usage_csv(req):
    fd, tmp = tempfile.mkstemp(suffix=".csv", prefix="kejian-")
    with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
        f.write(usage.to_csv())
    return Download(tmp, time.strftime("lecta-usage-%Y-%m-%d.csv"), "text/csv; charset=utf-8")


@route("GET", "dict/mini")
def dict_mini(req):
    """离线小词典 {词: [音标, 释义]}；没有做过就是空的。"""
    return dictionary.mini()


@route("GET", "dict")
def dict_lookup(req):
    q = req.q("q")
    if not q.strip():
        raise ApiError(400, "empty")
    try:
        return dictionary.lookup(q)
    except Exception as e:  # noqa: BLE001 —— 在线词典失败不算服务器错误
        return {"error": str(e)}, 502
