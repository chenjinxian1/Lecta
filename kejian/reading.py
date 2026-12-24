"""读到哪了：library/_reading.json

{"<课件ID>": {"page": 12 | "intro" | "summary", "max": 读到过的最远一页, "at": 时间}}

以前只存在每个浏览器里，手机读到第 20 页，电脑还停在第 3 页。现在存在课件库里，各设备看到的一样；
首页的“接着读”和各处的阅读进度都从这里来。
"""
import time

from . import library
from .config import LIBRARY

DOCS = ("intro", "summary")


def _path():
    return LIBRARY / "_reading.json"


def load() -> dict:
    return library.read_cached(_path(), {})


def _page(v, total: int):
    if v in DOCS:
        return v
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ValueError("page 要是页码、intro 或 summary")
    return min(max(1, int(v)), max(1, total))


def _reach(page, total: int) -> int:
    """这个位置算读到第几页：总结在最后一页之后，导读在第一页之前。"""
    return total if page == "summary" else 0 if page == "intro" else page


def record(deck_id: str, page, reached=None, at: float | None = None) -> dict:
    """记下读到的位置。reached 是这台设备上到过的最远一页（可省略）；at 是当时的时间（手机离线时补交用），
    比已有记录旧的只更新“最远一页”，不改当前位置。"""
    total = library.summary(library.deck_dir(deck_id))["pages"]
    page = _page(page, total)
    now = round(time.time(), 3)
    at = min(round(float(at), 3), now) if isinstance(at, (int, float)) and at > 0 else now
    far = max(_reach(page, total), _reach(_page(reached, total), total) if reached is not None else 0)
    with library._lock:
        data = dict(load())
        old = data.get(deck_id) or {}
        rec = {"page": page, "at": at} if at >= old.get("at", 0) else {"page": old["page"], "at": old["at"]}
        rec["max"] = max(old.get("max", 0), far)
        data[deck_id] = rec
        library._write(_path(), data)
    return rec


def of(deck_id: str) -> dict | None:
    return load().get(deck_id)
