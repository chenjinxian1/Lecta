"""回收站：网页里删除的课件、论文和题库先移到这里，30 天内可以恢复。

library/_trash/<时间>-<类型>-<id>/
    meta.json      {"kind": "deck" | "paper" | "quiz", "id", "title", "deleted": 时间}
    item/          课件或论文的整个目录（kind = deck / paper）
    quiz.json      题库（kind = quiz）
    progress.json  这套题的做题进度（如果有）
"""
import re
import shutil
import time
from pathlib import Path

from . import library, progress, quiz
from .config import LIBRARY

KINDS = ("deck", "paper", "quiz")
KEEP_DAYS = 30
_KEY = re.compile(r"^\d+-(deck|paper|quiz)-[^/\\]+$")


def root() -> Path:
    return LIBRARY / "_trash"


def _dir(key: str) -> Path:
    if not _KEY.match(key or ""):
        raise KeyError(key)
    d = root() / key
    if not (d / "meta.json").is_file():
        raise KeyError(key)
    return d


def move(kind: str, item_id: str) -> dict:
    """把一项移进回收站，返回它的条目（含 key，用来撤销）。"""
    if kind not in KINDS:
        raise ValueError(f"不支持的类型：{kind}")
    with library._lock:
        if kind == "quiz":
            src = quiz.quiz_path(item_id)
            title = (library._read(src, {}) or {}).get("title", item_id)
        else:
            src = library.paper_dir(item_id) if kind == "paper" else library.deck_dir(item_id)
            if library.is_readonly(src) or LIBRARY not in src.parents:
                raise PermissionError("示例课件不能删除")
            title = library._read(src / "deck.json", {}).get("title", item_id)
        now = time.time()
        key = f"{int(now * 1000)}-{kind}-{item_id}"
        d = root() / key
        d.mkdir(parents=True)
        if kind == "quiz":
            shutil.move(str(src), str(d / "quiz.json"))
            prog = progress.path(item_id)
            if prog.is_file():
                shutil.move(str(prog), str(d / "progress.json"))
        else:
            shutil.move(str(src), str(d / "item"))
        meta = {"key": key, "kind": kind, "id": item_id, "title": title, "deleted": now}
        library._write(d / "meta.json", meta)
    return meta


def list_items() -> list[dict]:
    if not root().is_dir():
        return []
    out = []
    for d in root().iterdir():
        meta = library._read(d / "meta.json", None)
        if meta and _KEY.match(d.name):
            meta["key"] = d.name
            meta["expires"] = meta.get("deleted", 0) + KEEP_DAYS * 86400
            out.append(meta)
    out.sort(key=lambda m: -m.get("deleted", 0))
    return out


def restore(key: str) -> dict:
    d = _dir(key)
    meta = library._read(d / "meta.json", {})
    kind, item_id = meta.get("kind"), meta.get("id")
    with library._lock:
        if kind == "quiz":
            target = quiz.quiz_root() / f"{item_id}.json"
            if target.exists():
                raise ValueError("已经有一套同 ID 的题库，不能恢复（先改名或删除现有的那套）")
            shutil.move(str(d / "quiz.json"), str(target))
            if (d / "progress.json").is_file() and not progress.path(item_id).exists():
                shutil.move(str(d / "progress.json"), str(progress.path(item_id)))
        else:
            target = LIBRARY / item_id
            if target.exists():
                raise ValueError("课件库里已经有同 ID 的课件，不能恢复")
            shutil.move(str(d / "item"), str(target))
        shutil.rmtree(d, ignore_errors=True)
    return {"kind": kind, "id": item_id, "title": meta.get("title", item_id)}


def remove(key: str):
    shutil.rmtree(_dir(key))


def empty() -> int:
    items = list_items()
    for m in items:
        shutil.rmtree(root() / m["key"], ignore_errors=True)
    return len(items)


def purge(days: int = KEEP_DAYS) -> int:
    """删掉放进回收站超过 days 天的条目。"""
    cut = time.time() - days * 86400
    n = 0
    for m in list_items():
        if m.get("deleted", 0) < cut:
            shutil.rmtree(root() / m["key"], ignore_errors=True)
            n += 1
    return n
