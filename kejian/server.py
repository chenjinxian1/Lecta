"""本地 Web 服务：静态页面 + JSON API。

默认只监听 127.0.0.1；`--host tailscale` 只对自己的 Tailscale 私有网络开放（给另一台电脑用）。
"""
import http.server
import ipaddress
import json
import mimetypes
import os
import re
import shutil
import socket
import socketserver
import subprocess
import tempfile
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path

from . import ai, config, dictionary, jobs, library, manifest, manual, package, papers, planner, qa, quiz, studio, userdata

MAX_UPLOAD = 400 * 1024 * 1024
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def _parse_pages(spec, total: int) -> list[int]:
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


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "KejianReader"

    def log_message(self, fmt, *args):
        if os.environ.get("KEJIAN_DEBUG"):
            super().log_message(fmt, *args)

    # ------------------------------------------------------------ helpers
    def _json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _text(self, text: str, ctype="text/markdown"):
        body = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _body_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 2_000_000:
            raise ApiError(413, "请求太大")
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            raise ApiError(400, "请求格式错误")

    def _same_origin(self):
        """拒绝其它网站发来的写请求（防 CSRF）：Origin 必须是本机，或就是本服务自己的地址。"""
        origin = self.headers.get("Origin")
        if not origin:
            return
        o = urllib.parse.urlparse(origin)
        if o.hostname in ("127.0.0.1", "localhost"):
            return
        if o.netloc and o.netloc.lower() == (self.headers.get("Host") or "").lower():
            return
        raise ApiError(403, "forbidden")

    def _static(self, root: Path, rel: str):
        rel = urllib.parse.unquote(rel)
        target = (root / rel).resolve()
        if root.resolve() not in target.parents and target != root.resolve() or not target.is_file():
            return self._json({"error": "not found"}, 404)
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith(("text/", "application/javascript", "application/json")) else ""))
        self.send_header("Content-Length", str(len(data)))
        # 课件图片内容不变，允许缓存；页面与数据不缓存
        cacheable = target.suffix in (".jpg", ".png", ".woff2")
        self.send_header("Cache-Control", "max-age=86400" if cacheable else "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def _dispatch(self, method):
        url = urllib.parse.urlparse(self.path)
        path, qs = url.path, urllib.parse.parse_qs(url.query)
        try:
            if not host_allowed(self.headers.get("Host")):
                raise ApiError(403, "forbidden host")
            if method != "GET":
                self._same_origin()
            if path.startswith("/api/"):
                return self._api(method, path[5:], qs)
            if method != "GET":
                raise ApiError(405, "method not allowed")
            if path.startswith("/library/"):
                return self._static(config.LIBRARY, path[len("/library/"):])
            if path.startswith("/examples/"):
                return self._static(config.EXAMPLES, path[len("/examples/"):])
            if path in ("/", "/index.html") or path.startswith(("/deck/", "/quiz/", "/vocab", "/quizzes", "/course/", "/paper")):
                return self._static(config.WEB_DIR, "index.html")
            return self._static(config.WEB_DIR, path.lstrip("/"))
        except ApiError as e:
            self._json({"error": str(e)}, e.status)
        except KeyError as e:
            self._json({"error": f"找不到：{e.args[0] if e.args else ''}"}, 404)
        except ValueError as e:
            self._json({"error": str(e)}, 400)
        except PermissionError as e:
            self._json({"error": str(e)}, 403)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    # ------------------------------------------------------------ API
    def _api(self, method, route, qs):
        parts = [p for p in route.split("/") if p]

        if parts == ["decks"] and method == "GET":
            return self._json({"decks": library.list_decks()})

        if parts == ["import"] and method == "POST":
            return self._import()

        if len(parts) >= 3 and parts[0] == "qa" and parts[1] in qa.KINDS:
            return self._qa(method, parts[1], urllib.parse.unquote(parts[2]), parts[3:])

        if len(parts) >= 2 and parts[0] == "decks":
            deck_id = urllib.parse.unquote(parts[1])
            rest = parts[2:]
            if not rest and method == "GET":
                deck = library.get_deck(deck_id)
                deck["jobs"] = jobs.active_for(deck_id)
                deck["has_pdf"] = (library.deck_dir(deck_id) / "source.pdf").is_file()
                return self._json(deck)
            if not rest and method == "PUT":
                body = self._body_json()
                if body.get("title"):
                    library.rename(deck_id, str(body["title"]))
                if "course" in body:
                    library.set_course(deck_id, userdata.check_course(body["course"]))
                return self._json({"ok": True})
            if rest == ["marks"] and method == "GET":
                return self._json(userdata.load_marks(deck_id))
            if len(rest) == 2 and rest[0] == "marks" and method in ("PUT", "DELETE"):
                userdata.save_page_marks(deck_id, int(rest[1]), self._body_json() if method == "PUT" else None)
                return self._json({"ok": True})
            if rest == ["export"] and method == "GET":
                return self._text(manifest.export_deck(deck_id))
            if not rest and method == "DELETE":
                library.delete(deck_id)
                return self._json({"ok": True})
            if rest == ["notes"] and method == "GET":
                return self._json(library.load_notes(library.deck_dir(deck_id)))
            if len(rest) == 2 and rest[0] == "notes" and method in ("PUT", "DELETE"):
                n = int(rest[1])
                note = None
                if method == "PUT":
                    note = self._body_json()
                    note = {k: note.get(k) for k in ("t", "s", "x", "p", "e", "k", "tip", "by", "at") if k in note}
                library.save_note(deck_id, n, note)
                return self._json({"ok": True})
            if rest == ["prompt"] and method == "POST":          # 网页版模式：生成提示词
                body = self._body_json()
                deck = library.get_deck(deck_id)
                pages = _parse_pages(body.get("pages", "all"), len(deck["pages"]))
                if not pages:
                    raise ApiError(400, "没有选中页面")
                lang = config.load_settings().get("language", "zh")
                return self._json({"pages": pages, "prompt": manual.build_prompt(deck, pages, lang, bool(body.get("with_pdf")))})
            if rest == ["paste"] and method == "POST":           # 网页版模式：解析粘贴回来的回复
                body = self._body_json()
                exp = body.get("pages")
                try:
                    r = manual.save_reply(deck_id, str(body.get("text", "")), exp if isinstance(exp, list) else None,
                                          overwrite=body.get("overwrite", True) is not False)
                except ValueError as e:
                    raise ApiError(400, str(e)) from e
                return self._json(r)
            if rest == ["generate"] and method == "POST":
                body = self._body_json()
                total = len(library.get_deck(deck_id)["pages"])
                pages = _parse_pages(body.get("pages", "missing"), total)
                try:
                    job = jobs.start_generate(deck_id, pages, overwrite=bool(body.get("overwrite")))
                except ValueError as e:
                    raise ApiError(400, str(e)) from e
                return self._json(jobs.public(job))

        if parts == ["studio", "quiz-batch"] and method == "POST":   # 每份课件各出一套题
            b = self._body_json()
            decks = [str(x) for x in b.get("decks") or []]
            for d in decks:
                library.deck_dir(d)
            try:
                return self._json(jobs.public(jobs.start_quiz_batch(decks, max(3, min(60, int(b.get("count") or 10))),
                                                                    str(b.get("focus") or ""))))
            except ValueError as e:
                raise ApiError(400, str(e)) from e

        if parts == ["package"] and method == "GET":         # 课程资源包 .zip（整门课，或选中的课件 / 题库）
            return self._package(qs)
        if parts == ["package", "import"] and method == "POST":
            return self._package_import()

        if parts == ["bulk"] and method == "POST":           # 批量：移动到课程 / 删除课件和题库
            return self._json(self._bulk(self._body_json()))

        if parts == ["manifest"] and method == "GET":
            m = manifest.manifest()
            for c in m["courses"]:
                c["job"] = jobs.active_course(c["id"])     # 正在跑的“整门课一键生成”
            return self._json(m)

        # ---- 论文库（papers.py）
        if parts and parts[0] in ("papers", "folders"):
            return self._papers(method, parts, qs)
        if parts == ["translate"] and method == "POST":
            q = str(self._body_json().get("q") or "")
            if not q.strip():
                raise ApiError(400, "empty")
            try:
                return self._json(dictionary.translate(q))
            except Exception as e:  # noqa: BLE001
                return self._json({"error": str(e)}, 502)

        # ---- 讲解 → 题库 → 单词本（studio.py）
        if len(parts) == 3 and parts[0] == "studio" and parts[1] in ("quiz", "words") and method == "POST":
            return self._studio(parts[1], parts[2], self._body_json())
        if parts == ["vocab", "collect"] and method == "POST":
            b = self._body_json()
            try:
                r = studio.collect_from_notes(str(b["deck"])) if b.get("deck") else studio.collect_from_quiz(str(b.get("quiz", "")))
            except ValueError as e:
                raise ApiError(400, str(e)) from e
            return self._json(r)
        if parts == ["vocab", "where"] and method == "GET":
            # 每个词只在它自己那门课的课件和题库里找（没分课程的词在全部里找）
            want = (qs.get("course") or [""])[0] or None
            groups = {}
            for v in userdata.load_vocab():
                if not want or v.get("course") == want:
                    groups.setdefault(v.get("course") or None, []).append(v["w"])
            out = {}
            for c, ws in groups.items():
                out.update(studio.where(ws, c))
            return self._json(out)
        if len(parts) == 3 and parts[0] == "decks" and parts[2] == "vocab" and method == "GET":
            return self._json({"words": studio.deck_words(urllib.parse.unquote(parts[1]))})

        # ---- 课程
        if parts == ["courses"]:
            if method == "POST":
                b = self._body_json()
                return self._json(userdata.add_course(str(b.get("name", "")), str(b.get("code", "")),
                                                      str(b.get("color", "")), str(b.get("desc", ""))))
            return self._json({"courses": userdata.list_courses()})
        if len(parts) >= 3 and parts[0] == "courses":
            return self._course_extra(method, urllib.parse.unquote(parts[1]), parts[2:], qs)
        if len(parts) == 2 and parts[0] == "courses":
            cid = urllib.parse.unquote(parts[1])
            if method == "PUT":
                return self._json(userdata.update_course(cid, self._body_json()))
            if method == "DELETE":
                userdata.get_course(cid)
                userdata.delete_course(cid)
                return self._json({"ok": True})

        # ---- 题库
        if parts == ["quizzes"] and method == "GET":
            return self._json({"quizzes": quiz.list_quizzes()})
        if parts == ["quizzes", "import"] and method == "POST":
            return self._import_quiz()
        if len(parts) >= 2 and parts[0] == "quizzes":
            qid = urllib.parse.unquote(parts[1])
            rest = parts[2:]
            if not rest and method == "GET":
                return self._json(quiz.get_quiz(qid))
            if not rest and method == "PUT":
                b = self._body_json()
                quiz.quiz_path(qid)
                quiz.update_meta(qid, title=b.get("title"),
                                 course=userdata.check_course(b["course"]) if "course" in b else "__keep__")
                return self._json({"ok": True})
            if not rest and method == "DELETE":
                quiz.delete_quiz(qid)
                return self._json({"ok": True})
            if rest == ["package"] and method == "GET":
                return self._json(quiz.export_package(qid))
            if rest == ["answer"] and method == "POST":
                b = self._body_json()
                q = quiz.get_quiz(qid)
                item = next((x for x in q["questions"] if x["n"] == int(b["n"])), None)
                if not item:
                    raise ApiError(404, "题目不存在")
                a = b.get("a")
                userdata.record_answer(qid, item["n"], None if a is None else int(a),
                                       None if a is None else int(a) == item["ans"])
                return self._json({"ok": True})
            if rest == ["reset"] and method == "POST":
                b = self._body_json()
                quiz.quiz_path(qid)
                userdata.reset_progress(qid, [int(x) for x in b["only"]] if isinstance(b.get("only"), list) else None)
                return self._json({"ok": True})
            if rest == ["migrate"] and method == "POST":
                q = quiz.get_quiz(qid)
                userdata.import_progress(qid, self._body_json().get("answers") or {}, q["questions"])
                return self._json({"ok": True})
            if rest == ["export"] and method == "GET":
                return self._text(quiz.export_markdown(qid))

        # ---- 单词本
        if parts == ["vocab"]:
            if method == "POST":
                return self._json(userdata.with_preview(userdata.add_word(self._body_json())))
            words = userdata.load_vocab()
            now = time.time()
            return self._json({"words": [userdata.with_preview(v, now) for v in words], "stats": userdata.vocab_stats(words),
                               "log": userdata.load_log()})
        if parts == ["vocab", "export"] and method == "GET":
            return self._text(manifest.export_vocab())
        if parts == ["vocab", "bulk"] and method == "POST":
            b = self._body_json()
            try:
                n = userdata.bulk_words(str(b.get("action") or ""), [str(x) for x in b.get("words") or []], b.get("course"))
            except ValueError as e:
                raise ApiError(400, str(e)) from e
            return self._json({"done": n})
        if parts == ["vocab", "migrate"] and method == "POST":
            n = 0
            for v in self._body_json().get("words") or []:
                if isinstance(v, dict) and v.get("w"):
                    userdata.add_word({"w": v["w"], "m": v.get("m"), "uk": v.get("uk"), "src": v.get("src") or []})
                    n += 1
            return self._json({"ok": True, "imported": n})
        if len(parts) >= 2 and parts[0] == "vocab":
            w = urllib.parse.unquote(parts[1])
            if len(parts) == 3 and parts[2] == "review" and method == "POST":
                return self._json(userdata.review_word(w, str(self._body_json().get("grade", ""))))
            if len(parts) == 2 and method == "PUT":
                return self._json(userdata.with_preview(userdata.update_word(w, self._body_json())))
            if len(parts) == 2 and method == "DELETE":
                userdata.delete_word(w)
                return self._json({"ok": True})

        if len(parts) == 2 and parts[0] == "jobs":
            job = jobs.get(parts[1])
            if not job:
                raise ApiError(404, "任务不存在")
            if method == "DELETE":
                jobs.cancel(parts[1])
            return self._json(jobs.public(job))

        if parts == ["settings"]:
            if method == "PUT":
                body = self._body_json()
                patch = {k: v for k, v in body.items() if k in config.DEFAULTS and k != "api_key"}
                if body.get("api_key"):
                    patch["api_key"] = str(body["api_key"]).strip()
                if body.get("clear_key"):
                    patch["api_key"] = ""
                return self._json(self._settings(config.save_settings(patch)))
            return self._json(self._settings())

        if parts == ["settings", "test"] and method == "POST":
            try:
                return self._json({"ok": True, "message": ai.test_connection(config.load_settings())})
            except ai.AIError as e:
                return self._json({"ok": False, "message": str(e)})

        if parts == ["dict"] and method == "GET":
            q = (qs.get("q") or [""])[0]
            if not q.strip():
                raise ApiError(400, "empty")
            try:
                return self._json(dictionary.lookup(q))
            except Exception as e:  # noqa: BLE001
                return self._json({"error": str(e)}, 502)

        raise ApiError(404, "not found")

    def _course_extra(self, method, cid, rest, qs):
        """课程计划（排序、编号、命名）和整门课一键生成讲解。"""
        userdata.get_course(cid)
        try:
            if rest == ["planner"]:
                if method == "GET":
                    return self._json(planner.info(cid))
                if method == "DELETE":
                    planner.remove(cid)
                    return self._json({"ok": True})
                if method == "POST":
                    if (self.headers.get("Content-Type") or "").startswith("application/json"):
                        b = self._body_json()
                        return self._json(planner.save(cid, str(b.get("text", "")), str(b.get("name", ""))))
                    name = Path(urllib.parse.unquote(self.headers.get("X-Filename") or "planner.txt")).name
                    ext = Path(name).suffix.lower()
                    if ext not in planner.EXTS:
                        raise ApiError(400, "课程计划支持 PDF、Word（.docx）、Excel（.xlsx）或文本文件")
                    n = int(self.headers.get("Content-Length") or 0)
                    if not 0 < n <= 50 * 1024 * 1024:
                        raise ApiError(413, "文件为空或太大")
                    fd, tmp = tempfile.mkstemp(suffix=ext, prefix="lecta-planner-")
                    try:
                        with os.fdopen(fd, "wb") as f:
                            f.write(self.rfile.read(n))
                        text = planner.extract_text(Path(tmp), name)
                    finally:
                        try:
                            os.unlink(tmp)
                        except OSError:
                            pass
                    return self._json(planner.save(cid, text, name))
            if rest == ["planner", "prompt"] and method == "POST":
                return self._json({"prompt": planner.build_prompt(cid, config.load_settings().get("language", "zh"))})
            if rest == ["planner", "parse"] and method == "POST":
                return self._json(planner.parse_reply(cid, str(self._body_json().get("text", ""))))
            if rest == ["planner", "run"] and method == "POST":
                prompt = planner.build_prompt(cid, config.load_settings().get("language", "zh"))
                job = jobs.start_task("planner", prompt, lambda reply: planner.parse_reply(cid, reply),
                                      label="AI 正在读课程计划…", timeout=600)
                return self._json(jobs.public(job))
            if rest == ["planner", "apply"] and method == "POST":
                return self._json(planner.apply(cid, self._body_json().get("items") or []))
            if rest == ["planner", "reset"] and method == "POST":
                return self._json(planner.reset(cid))
            if rest == ["generate"]:
                if method == "GET":         # 预估：每份课件还差几页、正在跑的任务
                    ow = (qs.get("overwrite") or [""])[0] == "1"
                    only = [x for x in (qs.get("decks") or [""])[0].split(",") if x] or None   # 批量选中的几份
                    return self._json({"plan": jobs.course_plan(cid, ow, only), "job": jobs.active_course(cid)})
                if method == "POST":
                    b = self._body_json()
                    only = [str(x) for x in b.get("decks") or []] or None
                    return self._json(jobs.public(jobs.start_course_generate(cid, bool(b.get("overwrite")), only)))
        except planner.PlannerError as e:
            raise ApiError(400, str(e)) from e
        except ValueError as e:
            raise ApiError(400, str(e)) from e
        raise ApiError(404, "not found")

    def _papers(self, method, parts, qs):
        if parts == ["folders"]:
            if method == "POST":
                b = self._body_json()
                return self._json(papers.add_folder(str(b.get("name", "")), str(b.get("color", ""))))
            return self._json({"folders": papers.list_folders()})
        if len(parts) == 2 and parts[0] == "folders":
            fid = urllib.parse.unquote(parts[1])
            if method == "PUT":
                return self._json(papers.update_folder(fid, self._body_json()))
            if method == "DELETE":
                papers.delete_folder(fid)
                return self._json({"ok": True})
        if parts == ["papers"] and method == "GET":
            return self._json({"papers": papers.list_papers(), "folders": papers.list_folders()})
        if parts == ["papers", "import"] and method == "POST":
            name = Path(urllib.parse.unquote(self.headers.get("X-Filename") or "paper.pdf")).name
            folder = papers.check_folder(urllib.parse.unquote(self.headers.get("X-Folder") or "") or None)
            if Path(name).suffix.lower() != ".pdf":
                raise ApiError(400, "论文请导入 PDF 文件")
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 < n <= MAX_UPLOAD:
                raise ApiError(413, "文件为空或太大")
            fd, tmp = tempfile.mkstemp(suffix=".pdf", prefix="lecta-paper-")
            with os.fdopen(fd, "wb") as f:
                left = n
                while left:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    f.write(chunk)
                    left -= len(chunk)
            return self._json(jobs.public(jobs.start_paper(Path(tmp), original_name=name, folder=folder)))
        if parts == ["papers", "fetch"] and method == "POST":
            b = self._body_json()
            url = str(b.get("url") or "").strip()
            if not url:
                raise ApiError(400, "请输入 arXiv 编号或论文链接")
            return self._json(jobs.public(jobs.start_paper(url=url, folder=papers.check_folder(b.get("folder") or None))))
        if len(parts) >= 2 and parts[0] == "papers":
            pid = urllib.parse.unquote(parts[1])
            rest = parts[2:]
            if not rest and method == "GET":
                return self._json(papers.get_paper(pid))
            if not rest and method == "PUT":
                return self._json(papers.update_paper(pid, self._body_json()))
            if not rest and method == "DELETE":
                papers.delete_paper(pid)
                return self._json({"ok": True})
            if rest == ["export"] and method == "GET":
                return self._text(papers.export_paper(pid))
            if rest == ["figures"] and method == "POST":         # 重新识别图表
                papers.paper_dir(pid)
                return self._json({"figs": papers.extract_figures(pid)})
            if rest == ["brief"] and method == "DELETE":
                papers.delete_brief(pid)
                return self._json({"ok": True})
            if len(rest) == 2 and rest[0] in ("brief", "ask") and method == "POST":
                return self._paper_ai(pid, rest[0], rest[1], self._body_json())
        raise ApiError(404, "not found")

    def _paper_ai(self, pid, kind, action, b):
        """POST /api/papers/<id>/brief|ask/<prompt|save|run>"""
        papers.paper_dir(pid)
        s = config.load_settings()
        engine = ai.engine_of(s)
        by = {"claude-cli": "Claude Code"}.get(engine, s.get("model") or engine)
        try:
            if kind == "brief":
                if action == "prompt":
                    return self._json({"prompt": papers.brief_prompt(pid)})
                if action == "save":
                    return self._json(papers.save_brief(str(b.get("text", "")), pid, by=str(b.get("by") or "网页版 AI")))
                if action == "run":
                    job = jobs.start_task("brief", papers.brief_prompt(pid), lambda text: papers.save_brief(text, pid, by=by),
                                          images=papers.brief_images(pid), timeout=1500)
                    return self._json(jobs.public(job))
            else:
                page = int(b["page"]) if str(b.get("page", "")).isdigit() else None
                prompt = papers.ask_prompt(pid, str(b.get("text", "")), page)
                if action == "prompt":
                    return self._json({"prompt": prompt})
                if action == "run":
                    return self._json(jobs.public(jobs.start_task("ask", prompt, lambda text: {"answer": text.strip(), "by": by}, timeout=300)))
        except (ValueError, KeyError) as e:
            raise ApiError(400, str(e).strip("'")) from e
        raise ApiError(404, "not found")

    def _qa(self, method, kind, item_id, rest):
        """追问：GET /api/qa/<deck|paper>/<id>            所有对话
                 POST …/<id>/prompt | save | run        提示词 / 保存粘贴的回答 / 让 AI 直接回答
                 POST …/<id>/merge                      把一轮回答并入讲解 / 解读
                 DELETE …/<id>/<对话 id>                 删除一段对话"""
        if not rest and method == "GET":
            return self._json({"threads": qa.load(kind, item_id)})
        if len(rest) == 1 and method == "DELETE":
            qa.delete(kind, item_id, urllib.parse.unquote(rest[0]))
            return self._json({"ok": True})
        if len(rest) != 1 or method != "POST" or rest[0] not in ("prompt", "save", "run", "merge"):
            raise ApiError(404, "not found")
        b = self._body_json()
        if rest[0] == "merge":
            try:
                return self._json(qa.merge(kind, item_id, str(b.get("thread") or ""), b.get("turn"),
                                           str(b.get("text") or ""), str(b.get("target") or "")))
            except ValueError as e:
                raise ApiError(400, str(e)) from e
        page, q, quote = b.get("page"), str(b.get("q") or ""), str(b.get("quote") or "")
        thread = str(b["thread"]) if b.get("thread") else None
        s = config.load_settings()
        lang = s.get("language", "zh")
        try:
            if rest[0] == "save":
                return self._json(qa.add(kind, item_id, page, q, str(b.get("text", "")), by=str(b.get("by") or "网页版 AI"),
                                          quote=quote, thread=thread, language=lang))
            prompt = qa.build_prompt(kind, item_id, page, q, quote, thread, language=lang)
            if rest[0] == "prompt":
                return self._json({"prompt": prompt})
            if kind == "deck" and library.is_readonly(library.deck_dir(item_id)):
                raise ApiError(403, "示例课件是只读的")
            by = {"claude-cli": "Claude Code"}.get(ai.engine_of(s), s.get("model") or ai.engine_of(s))
            save = lambda text: qa.add(kind, item_id, page, q, text, by=by, quote=quote, thread=thread, language=lang)
            return self._json(jobs.public(jobs.start_task("ask", prompt, save, label="AI 正在回答…", timeout=300)))
        except ValueError as e:
            raise ApiError(400, str(e)) from e

    def _package(self, qs):
        """GET /api/package?course=&decks=a,b&quizzes=x&marks=1&pdf=1&qa=0 → 下载 .lecta.zip"""
        arg = lambda k: (qs.get(k) or [""])[0]
        ids = lambda k: [urllib.parse.unquote(x) for x in arg(k).split(",") if x]
        fd, tmp = tempfile.mkstemp(suffix=".zip", prefix="lecta-pack-")
        os.close(fd)
        try:
            try:
                man = package.build(tmp, course=arg("course") or None, decks=ids("decks"), quizzes=ids("quizzes"),
                                    marks=arg("marks") == "1", pdf=arg("pdf") == "1", qa=arg("qa") != "0")
            except package.PackageError as e:
                raise ApiError(400, str(e)) from e
            size = os.path.getsize(tmp)
            name = package.file_name(man)
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", f"attachment; filename=\"lecta.zip\"; filename*=UTF-8''{urllib.parse.quote(name)}")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with open(tmp, "rb") as f:
                shutil.copyfileobj(f, self.wfile, 1 << 20)
        finally:
            try:
                os.unlink(tmp)
            except OSError:
                pass

    def _package_import(self):
        """POST /api/package/import，body 是 .zip；X-Course 指定导入到哪门课（不给就按包里的课程名）。"""
        course = urllib.parse.unquote(self.headers.get("X-Course") or "") or None
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n <= MAX_UPLOAD * 5:
            raise ApiError(413, "文件为空或超过 2 GB")
        fd, tmp = tempfile.mkstemp(suffix=".zip", prefix="lecta-unpack-")
        try:
            with os.fdopen(fd, "wb") as f:
                left = n
                while left:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    f.write(chunk)
                    left -= len(chunk)
            try:
                return self._json(package.install(tmp, course))
            except package.PackageError as e:
                raise ApiError(400, str(e)) from e
        finally:
            try:
                os.unlink(tmp)
            except OSError:
                pass

    @staticmethod
    def _bulk(b):
        """POST /api/bulk {"action": "move" | "delete", "decks": [...], "quizzes": [...], "course": 课程ID或null}
        一项失败不影响别的；返回 {"done": 成功数, "failed": [{"id", "error"}]}。"""
        action = b.get("action")
        decks = [str(x) for x in b.get("decks") or []]
        quizzes = [str(x) for x in b.get("quizzes") or []]
        if action not in ("move", "delete"):
            raise ApiError(400, "不支持的批量操作")
        if not decks and not quizzes:
            raise ApiError(400, "没有选中任何课件或题库")
        course = userdata.check_course(b.get("course")) if action == "move" else None
        done, failed = 0, []
        for kind, ids in (("deck", decks), ("quiz", quizzes)):
            for i in ids:
                try:
                    if kind == "deck":
                        library.deck_dir(i)
                        library.set_course(i, course) if action == "move" else library.delete(i)
                    else:
                        quiz.quiz_path(i)
                        quiz.update_meta(i, course=course) if action == "move" else quiz.delete_quiz(i)
                    done += 1
                except (KeyError, ValueError, PermissionError, OSError) as e:
                    failed.append({"id": i, "error": str(e) or type(e).__name__})
        return {"done": done, "failed": failed}

    def _studio(self, kind, action, b):
        """POST /api/studio/<quiz|words>/<prompt|save|run>"""
        decks = [str(x) for x in (b.get("decks") or ([b["deck"]] if b.get("deck") else []))]
        if not decks:
            raise ApiError(400, "没有选择课件")
        for d in decks:
            library.deck_dir(d)
        count = max(3, min(60, int(b.get("count") or (10 if kind == "quiz" else 20))))
        if kind == "quiz":
            prompt = lambda: studio.quiz_prompt(decks, count, str(b.get("focus") or ""))
            save = lambda text: studio.save_quiz_reply(text, decks, b.get("course") or None, b.get("title") or None)
        else:
            total = len(library.get_deck(decks[0])["pages"])
            pages = _parse_pages(b["pages"], total) if b.get("pages") else None
            prompt = lambda: studio.words_prompt(decks[0], count, pages)
            save = lambda text: studio.save_words_reply(text, decks[0])
        try:
            if action == "prompt":
                return self._json({"prompt": prompt()})
            if action == "save":
                return self._json(save(str(b.get("text", ""))))
            if action == "run":
                return self._json(jobs.public(jobs.start_task(kind, prompt(), save)))
        except (ValueError, KeyError) as e:
            raise ApiError(400, str(e).strip("'")) from e
        raise ApiError(404, "not found")

    @staticmethod
    def _settings(s=None):
        out = config.public_settings(s)
        out["claude_cli"] = bool(ai.find_claude_cli())
        return out

    def _import(self):
        name = urllib.parse.unquote(self.headers.get("X-Filename") or "upload.pdf")
        name = Path(name).name
        title = urllib.parse.unquote(self.headers.get("X-Title") or "") or None
        ext = Path(name).suffix.lower()
        if ext not in (".pptx", ".ppt", ".pdf", ".odp", ".key"):
            raise ApiError(400, "只支持 .pptx / .ppt / .pdf")
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n <= MAX_UPLOAD:
            raise ApiError(413, "文件为空或超过 400 MB")
        fd, tmp = tempfile.mkstemp(suffix=ext, prefix="kejian-")
        with os.fdopen(fd, "wb") as f:
            left = n
            while left:
                chunk = self.rfile.read(min(left, 1 << 20))
                if not chunk:
                    break
                f.write(chunk)
                left -= len(chunk)
        job = jobs.start_import(Path(tmp), original_name=name, title=title)
        return self._json(jobs.public(job))

    def _import_quiz(self):
        """上传题库：AI 写好的 .json，或选择题 .pptx（备注里写 Answer: X）。"""
        name = Path(urllib.parse.unquote(self.headers.get("X-Filename") or "quiz.json")).name
        course = userdata.check_course(urllib.parse.unquote(self.headers.get("X-Course") or "") or None)
        ext = Path(name).suffix.lower()
        if ext not in (".json", ".pptx"):
            raise ApiError(400, "题库只支持 .json 或 .pptx")
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n <= 50 * 1024 * 1024:
            raise ApiError(413, "文件为空或超过 50 MB")
        data = self.rfile.read(n)
        fd, tmp = tempfile.mkstemp(suffix=ext, prefix="kejian-quiz-")
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(data)
            title = Path(name).stem
            try:
                if ext == ".json":
                    obj = json.loads(data.decode("utf-8-sig"))
                    if quiz.is_package(obj):        # 同学用 Lecta 导出的题库文件
                        return self._json(quiz.import_package(obj, course=course))
                if ext == ".json" and json.loads(data.decode("utf-8-sig")).get("title"):
                    title = None
                qid = quiz.import_json(Path(tmp), title=title, course=course) if ext == ".json" else quiz.import_pptx(Path(tmp), title=title, course=course)
            except (json.JSONDecodeError, UnicodeDecodeError) as e:
                if isinstance(e, UnicodeDecodeError):
                    raise ApiError(400, "JSON 文件要用 UTF-8 编码") from e
                raise ApiError(400, f"JSON 格式错误：第 {e.lineno} 行 {e.msg}") from e
            except ValueError as e:
                raise ApiError(400, str(e)) from e
        finally:
            os.unlink(tmp)
        return self._json({"id": qid, "count": len(quiz.get_quiz(qid)["questions"])})


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    allowed_nets = None  # None = 不限来源 IP；否则只接受这些网段

    def verify_request(self, request, client_address):
        return client_allowed(client_address[0], self.allowed_nets)


TAILSCALE_NET = ipaddress.ip_network("100.64.0.0/10")


def host_allowed(host_header: str | None) -> bool:
    """防 DNS 重绑定：只接受 IP、localhost、本机名和 Tailscale 的 *.ts.net 名字。"""
    if not host_header:
        return False
    host = (urllib.parse.urlsplit("//" + host_header).hostname or "").lower().rstrip(".")
    if not host:
        return False
    if host == "localhost":
        return True
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        pass
    me = socket.gethostname().lower()
    return host.endswith(".ts.net") or host in (me, me + ".local")


def local_ipv4s() -> list[str]:
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ips)


def tailscale_ip() -> str | None:
    """本机的 Tailscale IPv4（100.64.0.0/10）；没装或没登录时返回 None。"""
    for ip in local_ipv4s():
        if ipaddress.ip_address(ip) in TAILSCALE_NET:
            return ip
    try:
        out = subprocess.run(["tailscale", "ip", "-4"], capture_output=True, text=True, timeout=5,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
        for line in out.split():
            if ipaddress.ip_address(line.strip()) in TAILSCALE_NET:
                return line.strip()
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


LOOPBACK_NET = ipaddress.ip_network("127.0.0.0/8")


def client_allowed(ip: str, nets) -> bool:
    if nets is None:
        return True
    try:
        addr = ipaddress.ip_address(ip.split("%")[0])
    except ValueError:
        return False
    if getattr(addr, "ipv4_mapped", None):
        addr = addr.ipv4_mapped
    return any(addr in n for n in nets)


def serve(port: int = 8770, open_browser: bool = True, host: str = "127.0.0.1"):
    """host：127.0.0.1（默认，只本机）；tailscale（本机 + 自己的 Tailscale 设备）；其它值按原样监听。"""
    config.LIBRARY.mkdir(parents=True, exist_ok=True)
    nets = None
    bind = host
    if host == "tailscale":
        bind, nets = "0.0.0.0", (LOOPBACK_NET, TAILSCALE_NET)
    srv = None
    for p in range(port, port + 20):
        try:
            srv = Server((bind, p), Handler)
            break
        except OSError:
            continue
    if srv is None:
        raise SystemExit(f"端口 {port}-{port + 19} 都被占用了，请用 --port 指定其它端口")
    srv.allowed_nets = nets
    p = srv.server_address[1]
    url = f"http://127.0.0.1:{p}/"
    print(f"Lecta 课读已启动：{url}\n课件库位置：{config.LIBRARY}")
    if host == "tailscale":
        ts = tailscale_ip()
        if ts:
            print(f"另一台电脑（登录同一个 Tailscale 账号）打开：http://{ts}:{p}/")
        else:
            print("还没检测到 Tailscale：装好并登录后，另一台电脑打开 http://<这台电脑的 Tailscale IP>:%d/" % p)
        print("只接受本机和 Tailscale 网络（100.64.0.0/10）的连接，局域网和公网连不进来。")
    elif bind not in ("127.0.0.1", "localhost"):
        addrs = [ip for ip in local_ipv4s() if not ip.startswith("127.")] if bind in ("0.0.0.0", "::") else [bind]
        print("其它设备可以打开：" + "  ".join(f"http://{ip}:{p}/" for ip in addrs))
        print("注意：Lecta 没有登录功能，能连上这个地址的人都能查看和修改课件库。")
    print("按 Ctrl+C 退出")
    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已退出")
