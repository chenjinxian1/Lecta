"""后台任务：导入课件、批量生成讲解。前端轮询 /api/jobs/<id> 获取进度。"""
import threading
import time
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed

from . import ai, config, importer, library, paper_sections, papers, studio, usage

JOBS: dict[str, dict] = {}
_lock = threading.Lock()


def _new(kind: str, **extra) -> dict:
    job = {"id": uuid.uuid4().hex[:10], "kind": kind, "status": "running", "done": 0, "total": 0,
           "message": "", "errors": [], "result": None, "started": time.time(), "cancel": False, **extra}
    with _lock:
        JOBS[job["id"]] = job
        # 只保留最近 50 个任务
        for old in sorted(JOBS.values(), key=lambda j: j["started"])[:-50]:
            JOBS.pop(old["id"], None)
            _threads.pop(old["id"], None)
    return job


_threads: dict[str, threading.Thread] = {}


def _spawn(job: dict, run):
    t = threading.Thread(target=run, daemon=True, name=f"lecta-job-{job['id']}")
    _threads[job["id"]] = t
    t.start()


def wait(job: dict | str, timeout: float = 30) -> dict:
    """等后台任务跑完（测试和命令行用），返回任务。超时也返回，status 仍是 running。"""
    job = JOBS.get(job) if isinstance(job, str) else job
    t = _threads.get(job["id"])
    if t:
        t.join(timeout)
    return job


def public(job: dict) -> dict:
    return {k: v for k, v in job.items() if k not in ("cancel", "log", "abort")}


def get(job_id: str) -> dict | None:
    return JOBS.get(job_id)


def cancel(job_id: str):
    job = JOBS.get(job_id)
    if job:
        job["cancel"] = True
        if job.get("abort"):                 # 正在等 AI：直接断开，不等它写出下一个字
            try:
                job["abort"]()
            except Exception:  # noqa: BLE001 —— 已经断开了也没关系，下一次检查会停下来
                pass


def active_for(deck_id: str) -> list[dict]:
    return [public(j) for j in JOBS.values() if j.get("deck") == deck_id and j["status"] == "running"]


def start_import(path, original_name: str, title: str | None = None, cleanup=True) -> dict:
    job = _new("import", name=original_name)

    def progress(done, total, msg):
        job.update(done=done, total=total, message=msg)

    def run():
        try:
            job["result"] = importer.import_file(path, title=title, progress=progress, original_name=original_name)
            job["status"] = "done"
        except importer.ImportError_ as e:
            job.update(status="error", message=str(e))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            job.update(status="error", message=f"导入失败：{e}")
        finally:
            if cleanup:
                try:
                    path.unlink()
                except OSError:
                    pass

    _spawn(job, run)
    return job


def _check_engine(settings):
    if ai.engine_of(settings) == "web":
        raise ValueError("当前是网页版模式，请用“复制提示词 → 粘贴回复”的方式生成")


def start_generate(deck_id: str, pages: list[int], overwrite: bool = False, parent: dict | None = None,
                   settings: dict | None = None) -> dict:
    """为一份课件生成讲解。parent 是“整门课一键生成”的总任务：这时在当前线程里跑完再返回。"""
    settings = settings or config.load_settings()
    d = library.deck_dir(deck_id)
    if library.is_readonly(d):
        raise PermissionError("示例课件是只读的")
    _check_engine(settings)
    existing = library.load_notes(d)
    todo = [n for n in pages if overwrite or not existing.get(str(n))]
    job = _new("generate", deck=deck_id, pages=todo, finished=[])
    job.update(total=len(todo), message="排队中…" if todo else "这些页面都已经有讲解了")
    stopped = lambda: job["cancel"] or bool(parent and parent["cancel"])

    def one(n):
        if stopped():
            return n, None
        note = ai.generate_page(deck_id, n, settings)
        library.save_note(deck_id, n, note)
        return n, note

    def run():
        if not todo:
            job["status"] = "done"
            return
        engine = ai.engine_of(settings)
        cap = 2 if engine == "claude-cli" else 8          # 订阅账号别并发太多
        workers = 1 if engine == "outline" else max(1, min(cap, int(settings.get("concurrency", 3))))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(one, n): n for n in todo}
            for f in as_completed(futs):
                n = futs[f]
                try:
                    if f.result()[1] is not None:
                        job["finished"].append(n)
                except ai.AIError as e:
                    job["errors"].append({"page": n, "error": str(e)})
                    if str(e) in ai.FATAL:               # 没 Key / 没登录：后面的页面也不用试了
                        job["cancel"] = job["fatal"] = True
                except Exception as e:  # noqa: BLE001
                    traceback.print_exc()
                    job["errors"].append({"page": n, "error": f"{type(e).__name__}: {e}"})
                job["done"] += 1
                job["message"] = f"已完成 {job['done']} / {job['total']} 页"
                if parent:
                    parent["done"] += 1
                    parent["message"] = f"《{parent['current_title']}》 · 共完成 {parent['done']} / {parent['total']} 页"
        if job.get("fatal"):
            job.update(status="error", message=job["errors"][0]["error"])
        elif stopped():
            job.update(status="cancelled", message="已取消")
        elif job["errors"] and not job["finished"]:
            job.update(status="error", message=job["errors"][0]["error"])
        else:
            job["status"] = "done"

    if parent:
        run()
    else:
        _spawn(job, run)
    return job


def course_plan(course: str, overwrite: bool = False, only: list[str] | None = None) -> list[dict]:
    """整门课要生成哪些页：按课程顺序，每份课件 {id, title, pages:[...]}。only 给出时只算这几份课件。"""
    out = []
    decks = [d for d in library.list_decks() if d.get("course") == course and not d["example"]
             and (only is None or d["id"] in only)]
    decks.sort(key=lambda d: (d.get("order") is None, d.get("order") or 0, d["title"]))
    for d in decks:
        notes = library.load_notes(library.deck_dir(d["id"]))
        pages = [n for n in range(1, d["pages"] + 1) if overwrite or not notes.get(str(n))]
        if pages:
            out.append({"id": d["id"], "title": d["title"], "pages": pages})
    return out


def active_course(course: str) -> dict | None:
    return next((public(j) for j in JOBS.values() if j.get("course") == course and j["kind"] == "course-generate"
                 and j["status"] == "running"), None)


def start_course_generate(course: str, overwrite: bool = False, only: list[str] | None = None) -> dict:
    """一键为整门课的所有课件生成讲解：一份一份来，每份课件内部照常并发。"""
    settings = config.load_settings()
    _check_engine(settings)
    if active_course(course):
        raise ValueError("这门课已经在批量生成讲解了")
    plan = course_plan(course, overwrite, only)
    job = _new("course-generate", course=course, decks=[{"id": x["id"], "title": x["title"], "pages": len(x["pages"])} for x in plan],
               current=None, current_title="", finished_decks=[])
    job.update(total=sum(len(x["pages"]) for x in plan), message="排队中…" if plan else "这门课的课件都已经有讲解了")

    def run():
        try:
            for x in plan:
                if job["cancel"]:
                    break
                job.update(current=x["id"], current_title=x["title"])
                child = start_generate(x["id"], x["pages"], overwrite=overwrite, parent=job, settings=settings)
                job["errors"] += [{"deck": x["id"], "title": x["title"], **e} for e in child["errors"]]
                if child.get("fatal"):
                    job["fatal"] = True
                    break
                job["finished_decks"].append(x["id"])
            job["current"] = None
            if job.get("fatal"):
                job.update(status="error", message=job["errors"][0]["error"])
            elif job["cancel"]:
                job.update(status="cancelled", message="已停止")
            else:
                job.update(status="done", message=f"完成：{len(job['finished_decks'])} 份课件，{job['done'] - len(job['errors'])} 页讲解")
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            job.update(status="error", message=f"{type(e).__name__}: {e}")

    if plan:
        _spawn(job, run)
    else:
        job["status"] = "done"
    return job


def start_paper(path=None, original_name: str = "", url: str = "", folder: str | None = None) -> dict:
    """导入论文：本地 PDF（path）或者链接 / arXiv 编号（url）。"""
    job = _new("paper", name=original_name or url)

    def progress(done, total, msg):
        job.update(done=done, total=total, message=msg)

    def run():
        src = path
        try:
            meta = {}
            if url:
                aid = papers.arxiv_id(url)
                old = papers.find_by_arxiv(aid) if aid else None
                if old:
                    job.update(status="done", result=old, message="这篇论文已经在论文库里了", existing=True)
                    return
                src, name, meta = papers.download(url, progress)
                job["name"] = meta.get("title") or name
            else:
                name = original_name
            job["result"] = papers.import_paper(src, name, folder=folder, meta=meta, progress=progress)
            job["status"] = "done"
        except (importer.ImportError_, ValueError, KeyError) as e:
            job.update(status="error", message=str(e).strip("'"))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            job.update(status="error", message=f"导入失败：{e}")
        finally:
            if src:
                try:
                    src.unlink()
                except OSError:
                    pass

    _spawn(job, run)
    return job


def start_task(kind: str, prompt: str, save, label: str = "", images: list | None = None, timeout: int = 900, item: str = "") -> dict:
    """一次性的 AI 任务（出题、提取生词、论文解读）：发整段提示词，用 save(回复) 保存。item 是课件 / 论文，记用量时用。"""
    settings = config.load_settings()
    if ai.engine_of(settings) in ("web", "outline"):
        raise ValueError("当前是网页版模式，请用“复制提示词 → 粘贴回复”的方式")
    job = _new(kind, total=1, message=label or "AI 正在写…")

    def run():
        try:
            with usage.tag(kind, item):
                text = ai.complete_text(settings, prompt, timeout=timeout, images=images)
            job["result"] = save(text)
            job.update(status="done", done=1, message="完成")
        except (ai.AIError, ValueError) as e:
            job.update(status="error", message=str(e))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            job.update(status="error", message=f"{type(e).__name__}: {e}")

    _spawn(job, run)
    return job


def active_sections(pid: str) -> dict | None:
    return next((public(j) for j in JOBS.values() if j.get("paper") == pid and j["kind"] == "sections" and j["status"] == "running"), None)


def start_sections(pid: str, secs: list[str], by: str = "") -> dict:
    """论文分段精读：一节一次调用，写好一节存一节。finished 是写好的小节。"""
    settings = config.load_settings()
    _check_engine(settings)
    if ai.engine_of(settings) == "outline":
        raise ValueError("当前是网页版模式，请用“复制提示词 → 粘贴回复”的方式")
    if not secs:
        raise ValueError("没有选小节")
    if active_sections(pid):
        raise ValueError("这篇论文正在写讲解，等它写完再点")
    job = _new("sections", paper=pid, secs=secs, finished=[])
    job.update(total=len(secs), message="AI 正在读…")

    def one(sid):
        if job["cancel"]:
            return
        with usage.tag("section", pid):
            text = ai.complete_text(settings, paper_sections.prompt(pid, [sid]), timeout=600, images=paper_sections.images(pid, sid))
        paper_sections.save(pid, text, by=by, only=sid)
        job["finished"].append(sid)

    def run():
        workers = 2 if ai.engine_of(settings) == "claude-cli" else max(1, min(4, int(settings.get("concurrency", 3))))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(one, s): s for s in secs}
            for f in as_completed(futs):
                try:
                    f.result()
                except Exception as e:  # noqa: BLE001  一节失败不影响别的
                    if not isinstance(e, (ai.AIError, ValueError)):
                        traceback.print_exc()
                    job["errors"].append({"sec": futs[f], "error": str(e)})
                    if str(e) in ai.FATAL:
                        job["cancel"] = job["fatal"] = True
                job["done"] += 1
                job["message"] = f"已完成 {job['done']} / {job['total']} 节"
        if job.get("fatal") or (job["errors"] and not job["finished"]):
            job.update(status="error", message=job["errors"][0]["error"])
        elif job["cancel"]:
            job.update(status="cancelled", message="已取消")
        else:
            job["status"] = "done"

    _spawn(job, run)
    return job


QUIZ_SUFFIX = {"zh": " · 自测", "en": " · self-test"}
ESSAY_SUFFIX = {"zh": " · 大题", "en": " · essay questions"}


def start_quiz_batch(deck_ids: list[str], count: int = 10, focus: str = "", kind: str = "choice") -> dict:
    """批量出题：每份课件各出一套题（标题“课件名 · 自测”，大题是“课件名 · 大题”），一份一份来。
    result 是 [{"deck", "title", "id", "count"} | {"deck", "title", "error"}]。"""
    settings = config.load_settings()
    if ai.engine_of(settings) in ("web", "outline"):
        raise ValueError("当前是网页版模式，请用“复制提示词 → 粘贴回复”的方式")
    decks = [library.get_deck(d) for d in deck_ids]
    if not decks:
        raise ValueError("没有选择课件")
    names = ESSAY_SUFFIX if kind == "essay" else QUIZ_SUFFIX
    suffix = names.get(settings.get("language", "zh"), names["en"])
    job = _new("quiz-batch", total=len(decks), result=[], current_title="", message="排队中…")

    def run():
        for d in decks:
            if job["cancel"]:
                break
            title = d.get("title") or d["id"]
            job.update(current_title=title, message=f"正在出题：{title}")
            try:
                with usage.tag("quiz", d["id"]):
                    text = ai.complete_text(settings, studio.quiz_prompt([d["id"]], count, focus, kind=kind), timeout=900)
                r = studio.save_quiz_reply(text, [d["id"]], title=title + suffix)
                job["result"].append({"deck": d["id"], "title": title, **r})
            except Exception as e:  # noqa: BLE001  一份失败不影响后面的
                if not isinstance(e, (ai.AIError, ValueError)):
                    traceback.print_exc()
                job["result"].append({"deck": d["id"], "title": title, "error": str(e)})
                job["errors"].append({"deck": d["id"], "title": title, "error": str(e)})
            job["done"] += 1
        ok = sum(1 for x in job["result"] if "id" in x)
        if job["cancel"]:
            job.update(status="cancelled", message=f"已停止：出好 {ok} 套题")
        elif not ok:
            job.update(status="error", message=job["errors"][0]["error"] if job["errors"] else "没有出好题")
        else:
            job.update(status="done", message=f"完成：{ok} 套题" + (f"，{len(job['errors'])} 份失败" if job["errors"] else ""))

    _spawn(job, run)
    return job
