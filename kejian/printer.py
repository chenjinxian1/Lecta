"""把课件总结排版成 PDF：A4 / A3，单份、整门课或自选组合。

做法：把选中的总结写进一个打印页 /print/<任务>，用本机的 Chrome / Edge 无界面打印成 PDF（文字可选中、可搜索），
再用 PyMuPDF 给目录补上页码、加书签。没有可用的浏览器时返回打印页地址，前端打开它调用系统打印窗口。

生成的文件放在系统临时目录，两小时后清理；不进课件库。
"""
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from . import config, guide, importer, library, userdata

PAPERS, ORIENTS, DENSITIES = ("A4", "A3"), ("portrait", "landscape"), ("normal", "compact")
KEEP = 2 * 3600
MAX_ITEMS = 120
_jobs: dict[str, dict] = {}          # 任务 → {"data": 打印页的数据, "file": PDF 路径, "name", "at"}
_lock = threading.Lock()
_one = threading.Lock()              # 一次只开一个浏览器


class PrintError(ValueError):
    pass


def find_browser() -> str | None:
    """能无界面打印的浏览器：环境变量 LECTA_BROWSER → Chrome → Edge → Chromium。"""
    env = os.environ.get("LECTA_BROWSER")
    if env is not None:
        return env if env and Path(env).is_file() else None
    cands = []
    if sys.platform == "win32":
        roots = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
        cands = [Path(r) / p for p in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe")
                 for r in roots if r]
    elif sys.platform == "darwin":
        cands = [Path(f"/Applications/{n}.app/Contents/MacOS/{n}") for n in ("Google Chrome", "Microsoft Edge", "Chromium")]
    hit = next((str(c) for c in cands if c.is_file()), None)
    return hit or next((p for p in map(shutil.which, ("google-chrome", "microsoft-edge", "chromium", "chromium-browser")) if p), None)


def options(b: dict) -> dict:
    """前端给的排版选项 → 合法值。"""
    def pick(k, allowed):
        return b.get(k) if b.get(k) in allowed else allowed[0]
    return {"paper": pick("paper", PAPERS), "orient": pick("orient", ORIENTS), "density": pick("density", DENSITIES),
            "color": b.get("color") is not False, "intro": bool(b.get("intro"))}


def has_summary(g: dict) -> bool:
    return g.get("v", 0) >= 2 and bool(g.get("summary"))


def _items(deck_ids: list[str]) -> list[dict]:
    """按给的顺序，重复的和没有总结的跳过。"""
    names = {c["id"]: c["name"] for c in userdata.list_courses()}
    out = []
    for did in dict.fromkeys(deck_ids):
        g = guide.load(did)
        if not has_summary(g):
            continue
        deck = library._read(library.deck_dir(did) / "deck.json", {})
        out.append({"id": did, "title": deck.get("title", did), "file": deck.get("source", ""), "course": names.get(deck.get("course"), ""),
                    "pages": len(deck.get("pages", [])), "guide": {"intro": g.get("intro"), "summary": g["summary"]}})
    # 按大纲改过名的课件可能同名（一个主题分几份）：补上原文件名才分得清
    same = [x["title"] for x in out]
    for x in out:
        if same.count(x["title"]) > 1 and x["file"]:
            x["title"] += f"（{Path(x['file']).stem}）"
    return out


def _safe(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", name).strip()[:90] or "Lecta"


def prepare(deck_ids: list[str], opts: dict) -> str:
    """建一个打印任务，返回任务号；打印页的内容就是这时的总结。"""
    if len(deck_ids) > MAX_ITEMS:
        raise PrintError(f"一次最多导出 {MAX_ITEMS} 份")
    items = _items(deck_ids)
    if not items:
        raise PrintError("选中的课件都还没有总结：先在课件的“总结”页生成")
    lang = config.load_settings().get("language", "zh")
    courses = list(dict.fromkeys(x["course"] for x in items))
    if len(items) == 1:
        title = items[0]["title"]
        name = f"{title} · {'summary' if lang == 'en' else '总结'}"
    else:
        generic = "Summary sheets" if lang == "en" else "总结合集"
        title = courses[0] if len(courses) == 1 and courses[0] else generic
        name = title if title == generic else f"{title} · {generic}"
    name = _safe(name) + f" ({opts['paper']})"
    key = secrets.token_urlsafe(12)
    data = {"lang": lang, "name": name, "title": title, "date": time.strftime("%Y-%m-%d"), "opts": opts, "items": items}
    with _lock:
        _purge()
        _jobs[key] = {"data": data, "file": None, "name": name + ".pdf", "at": time.time()}
    return key


def _purge():
    now = time.time()
    for k in [k for k, j in _jobs.items() if now - j["at"] > KEEP]:
        f = _jobs.pop(k)["file"]
        if f:
            Path(f).unlink(missing_ok=True)


def page_html(key: str) -> str:
    """打印页：数据直接嵌在页面里（< 转义，内容里的 </script> 不会截断脚本）。"""
    data = json.dumps(_jobs[key]["data"], ensure_ascii=False).replace("<", "\\u003c")
    return (config.WEB_DIR / "print.html").read_text(encoding="utf-8").replace("{{DATA}}", data)


def get_file(key: str) -> tuple[str, str]:
    j = _jobs.get(key)
    if not j or not j["file"] or not Path(j["file"]).is_file():
        raise KeyError("这份 PDF 已经过期，请重新导出")
    return j["file"], j["name"]


def render(key: str, base: str, timeout: int = 90) -> dict:
    """打印成 PDF。base 是本机能访问到的地址，例如 http://127.0.0.1:8770。"""
    job, fallback = _jobs[key], {"fallback": f"/print/{key}?auto=1"}
    exe = find_browser()
    if not exe:
        return fallback
    work = Path(tempfile.mkdtemp(prefix="lecta-print-"))
    out = work / "out.pdf"
    try:
        with _one:
            subprocess.run([exe, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                            "--disable-extensions", "--disable-background-networking", "--no-pdf-header-footer",
                            f"--user-data-dir={work / 'profile'}", "--virtual-time-budget=8000",
                            f"--print-to-pdf={out}", f"{base}/print/{key}"],
                           timeout=timeout, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if not out.is_file():
            return fallback
        fd, final = tempfile.mkstemp(prefix="lecta-print-", suffix=".pdf")
        os.close(fd)
        pages = _finish(out, final, job["data"])
    except (OSError, subprocess.TimeoutExpired):
        return fallback
    finally:
        shutil.rmtree(work, ignore_errors=True)
    job["file"] = final
    return {"id": key, "name": job["name"], "pages": pages, "size": Path(final).stat().st_size}


def _finish(src: Path, dst: str, data: dict) -> int:
    """目录里每一行补上页码（按链接指向的页），并加书签和标题。"""
    fitz = importer._fitz()
    items = data["items"]
    with fitz.open(src) as doc:
        starts = {0: 0}
        if len(items) > 1:
            starts = {}
            links = [(p, ln) for p in doc for ln in p.get_links() if ln.get("page", -1) >= 0]
            for i, (page, ln) in enumerate(links[:len(items)]):
                starts[i] = ln["page"]
                txt = str(ln["page"] + 1)
                w = fitz.get_text_length(txt, fontname="tiro", fontsize=11)
                page.insert_text((ln["from"].x1 - w - 2, ln["from"].y0 + 18), txt, fontname="tiro", fontsize=11, color=(.05, .36, .44))
        toc, course, group = [], None, len({x["course"] for x in items}) > 1
        for i, x in enumerate(items):
            if i not in starts:
                continue
            if group and x["course"] != course:
                course = x["course"]
                toc.append([1, course or ("Unsorted" if data["lang"] == "en" else "未分类"), starts[i] + 1])
            toc.append([2 if group else 1, x["title"], starts[i] + 1])
        doc.set_toc(toc)
        doc.set_metadata({"title": data["name"], "creator": "Lecta"})
        doc.save(dst, garbage=3, deflate=True)
        return len(doc)
