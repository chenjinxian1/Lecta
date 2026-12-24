"""课件库：每份课件一个目录。

library/<deck-id>/
    deck.json     元数据 + 每页标题、正文、演讲者备注
    words.json    每页单词坐标（用于透明文字层）
    notes.json    每页讲解 {"1": {...}, "2": {...}}
    pages/001.jpg 高清页面图    thumbs/001.jpg 缩略图
"""
import json
import re
import shutil
import threading
import time
from pathlib import Path

from .config import EXAMPLES, LIBRARY

_lock = threading.RLock()


def _read(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


_cache: dict[str, tuple] = {}


def read_cached(p: Path, default=None):
    """同 _read，但文件没变就直接用上次解析好的结果。返回的是共用的对象：只读，绝不能改。
    给要反复扫全部题库 / 课件文字的地方用（课程总览、单词出处、搜索、错题本）。"""
    try:
        st = p.stat()
    except OSError:
        return default
    # 只看修改时间不够：Linux 上几毫秒内写两次，时间可以一模一样。_write 每次换一个新文件，所以再看文件编号
    sig, hit = (st.st_mtime_ns, st.st_size, st.st_ino), _cache.get(str(p))
    if hit and hit[0] == sig:
        return hit[1]
    data = _read(p, None)
    if data is None:
        return default
    if len(_cache) > 1500:
        _cache.clear()
    _cache[str(p)] = (sig, data)
    return data


_made: set[str] = set()


def ensure_dir(d: Path) -> Path:
    """建目录，每个目录只真的建一次：列题库、算进度时会调用几百次，在 Windows 上每次都很慢。"""
    if str(d) not in _made:
        d.mkdir(parents=True, exist_ok=True)
        _made.add(str(d))
    return d


def _write(p: Path, data):
    tmp = p.with_suffix(p.suffix + ".tmp")
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    try:
        tmp.write_text(text, encoding="utf-8")
    except FileNotFoundError:                    # 目录中途被删了
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp.write_text(text, encoding="utf-8")
    # Windows 上别的线程正在读这个文件时 replace 会被拒绝，稍等再试
    for i in range(20):
        try:
            tmp.replace(p)
            _cache.pop(str(p), None)
            return
        except PermissionError:
            if i == 19:
                raise
            time.sleep(0.02 * (i + 1))


def roots():
    """(根目录, 是否只读)。examples/ 里的示例课件只读。"""
    yield ensure_dir(LIBRARY), False
    if EXAMPLES.is_dir():
        yield EXAMPLES, True


def deck_dir(deck_id: str) -> Path:
    if not deck_id or "/" in deck_id or "\\" in deck_id or deck_id.startswith("."):
        raise KeyError(deck_id)
    for root, _ in roots():
        d = root / deck_id
        if (d / "deck.json").is_file():
            return d
    raise KeyError(deck_id)


def paper_dir(pid: str) -> Path:
    """论文也是 library/<id>/ 目录，deck.json 里 type=paper。"""
    d = deck_dir(pid)
    if _read(d / "deck.json", {}).get("type") != "paper":
        raise KeyError(pid)
    return d


def is_readonly(d: Path) -> bool:
    return EXAMPLES in d.parents


def url_base(d: Path) -> str:
    return ("/examples/" if is_readonly(d) else "/library/") + d.name + "/"


# ---------------------------------------------------------------- 最近打开
# “最近打开”的时间单独存在 _recent.json，打开课件时不用重写整个 deck.json
def _recent_path() -> Path:
    return LIBRARY / "_recent.json"


def recent() -> dict:
    return _read(_recent_path(), {})


def touch_opened(item_id: str):
    with _lock:
        r = recent()
        r[item_id] = round(time.time(), 3)
        _write(_recent_path(), r)


# ---------------------------------------------------------------- 摘要与索引缓存
# 摘要缓存在 _index.json 里，按 deck.json / notes.json / marks.json 的修改时间和大小判断是否过期：
# 课件列表冷启动时只需要 stat 文件，不用解析带全部页面文字的 deck.json。
_INDEX_FILES = ("deck.json", "notes.json", "marks.json")
_index: dict | None = None


def _sig(d: Path) -> list | None:
    out = []
    for name in _INDEX_FILES:
        try:
            st = (d / name).stat()
            out += [st.st_mtime_ns, st.st_size]
        except OSError:
            if name == "deck.json":
                return None
            out += [0, 0]
    return out


def _load_index() -> dict:
    global _index
    if _index is None:
        data = _read(LIBRARY / "_index.json", {})
        _index = data.get("items", {}) if data.get("v") == 1 else {}
    return _index


def _compute(d: Path) -> dict:
    deck = _read(d / "deck.json", {})
    pages = deck.get("pages", [])
    n = len(pages)
    kind = deck.get("type") or "deck"
    s = {
        "id": d.name,
        "title": deck.get("title", d.name),
        "source": deck.get("source", ""),
        "created": deck.get("created", 0),
        "opened": deck.get("opened", 0),       # 旧版本写在 deck.json 里的时间，_recent.json 里没有时用它
        "pages": n,
        "aspect": pages[0]["w"] / pages[0]["h"] if n else 4 / 3,
        "type": kind,
        "marks": len(_read(d / "marks.json", {})),
    }
    if kind != "paper":                         # 论文没有课程、讲解进度和课程顺序（见 papers.py）
        notes = _read(d / "notes.json", {})
        s.update(noted=sum(1 for k in notes if notes[k]), course=deck.get("course") or None,
                 order=deck.get("order"), unit=deck.get("unit") or "")
    return s


def summary(d: Path, rec: dict | None = None) -> dict:
    idx = _load_index()
    key = str(d)
    sig = _sig(d)
    hit = idx.get(key)
    if hit and hit.get("sig") == sig:
        s = dict(hit["s"])
    else:
        s = _compute(d)
        with _lock:
            idx[key] = {"sig": sig, "s": s}
            _save_index_soon()
        s = dict(s)
    rec = recent() if rec is None else rec
    s["opened"] = rec.get(d.name) or s.get("opened", 0)
    s["base"] = url_base(d)
    s["example"] = is_readonly(d)
    return s


_dirty = False


def _save_index_soon():
    global _dirty
    _dirty = True


def _flush_index():
    global _dirty
    if _dirty and _index is not None:
        with _lock:
            live = {k: v for k, v in _index.items() if Path(k).is_dir()}
            try:
                _write(LIBRARY / "_index.json", {"v": 1, "items": live})
            except OSError:
                pass
            _dirty = False


def list_items(kind: str = "deck") -> list[dict]:
    """课件（kind="deck"）或论文（kind="paper"）的摘要列表。两者都是 library/<id>/ 目录，靠 deck.json 的 type 区分。"""
    out = []
    rec = recent()
    for root, _ in roots():
        for d in root.iterdir():
            if d.name.startswith(("_", ".")) or not d.is_dir():
                continue
            if (d / "deck.json").is_file():
                s = summary(d, rec)
                if (s["type"] == "paper") == (kind == "paper"):
                    out.append(s)
    _flush_index()
    out.sort(key=lambda x: (x["example"], -max(x["opened"], x["created"])))
    return out


def list_decks(papers: bool = False) -> list[dict]:
    """课件列表（papers=True 时是论文列表）。"""
    return list_items("paper" if papers else "deck")


def get_deck(deck_id: str) -> dict:
    d = deck_dir(deck_id)
    deck = _read(d / "deck.json", {})
    s = summary(d)
    s.pop("pages")          # 保留 deck["pages"] 列表，不要被页数覆盖
    _flush_index()
    deck.update(s)
    deck["notes"] = _read(d / "notes.json", {})
    if not is_readonly(d):
        touch_opened(deck_id)
    return deck


def load_notes(d: Path) -> dict:
    return _read(d / "notes.json", {})


# ---------------------------------------------------------------- 讲解里的补充（从追问并进来的回答）
ADD_POS = ("p", "x", "end")         # 放在哪：要点后面 / 难点讲解和例子后面 / 这页讲解的最后
ADD_MAX = 30000


def clean_adds(v) -> list[dict]:
    """补充 [{"id", "h": 标题, "md": 原样的 Markdown（表格、公式、示意图都在里面）, "pos", "at", "src": {"t": 对话, "i": 第几轮, "at"}}]，不合格的丢掉。"""
    out, seen = [], set()
    for x in v if isinstance(v, list) else []:
        md = str(x.get("md") or "").strip()[:ADD_MAX] if isinstance(x, dict) else ""
        aid = str(x.get("id") or "")[:40] if md else ""
        if not re.fullmatch(r"[\w-]+", aid) or aid in seen:
            continue
        seen.add(aid)
        a = {"id": aid, "h": " ".join(str(x.get("h") or "").split())[:120], "md": md,
             "pos": x.get("pos") if x.get("pos") in ADD_POS else "p", "at": x["at"] if isinstance(x.get("at"), (int, float)) else 0}
        s = x.get("src")
        if isinstance(s, dict) and isinstance(s.get("i"), int):
            a["src"] = {"t": str(s.get("t") or "")[:60], "i": s["i"], "at": s["at"] if isinstance(s.get("at"), (int, float)) else 0}
        out.append(a)
    return out[:60]


def put_add(note: dict, add: dict, index: int | None = None) -> dict:
    """放进一条补充：id 已经有了就原地换掉，没有就加在最后（或放回 index 的位置）。返回整理过的这一条。"""
    if len(str(add.get("md") or "")) > ADD_MAX:
        raise ValueError("内容太长了，去掉几块再存")
    one = clean_adds([add])
    if not one:
        raise ValueError("要并入的内容是空的")
    adds = clean_adds(note.get("add"))
    at = next((i for i, a in enumerate(adds) if a["id"] == one[0]["id"]), None)
    if at is not None:
        adds[at] = one[0]
    else:
        if len(adds) >= 60:
            raise ValueError("这一页的补充太多了，先删掉几条")
        adds.insert(len(adds) if index is None else max(0, min(int(index), len(adds))), one[0])
    note["add"] = adds
    return one[0]


def blank_note(d: Path, n) -> dict:
    """这一页还没有讲解时，给补充用的空讲解：只有标题。"""
    page = _read(d / "deck.json", {})["pages"][int(n) - 1]
    return {"t": page.get("title") or f"第 {n} 页", "s": "", "p": [], "k": [], "tip": "", "by": "追问", "at": time.time()}


def edit_add(deck_id: str, n: int, aid: str, data: dict | None) -> dict | None:
    """改（data 只写要改的几项；删掉的可以整条放回去）或删（None）一条补充，返回这页的新讲解。"""
    d = deck_dir(deck_id)
    if is_readonly(d):
        raise PermissionError("示例课件是只读的")
    with _lock:
        notes = _read(d / "notes.json", {})
        note = notes.get(str(n)) or (blank_note(d, n) if data and data.get("md") else None)
        if not note:
            raise KeyError(str(n))
        notes[str(n)] = note
        old = next((a for a in clean_adds(note.get("add")) if a["id"] == aid), None)
        if data is None:
            note["add"] = [a for a in clean_adds(note.get("add")) if a["id"] != aid]
            if not note["add"]:
                note.pop("add")
                if not any(note.get(k) for k in ("s", "x", "p", "e", "k", "tip")):
                    notes.pop(str(n))               # 只为放补充才有的空讲解：跟着一起去掉
                    note = None
        else:
            if old is None and "md" not in data:
                raise KeyError(aid)
            i = data.get("index")
            put_add(note, {**(old or {"at": time.time()}), **{k: data[k] for k in ("h", "md", "pos", "at", "src") if k in data}, "id": aid},
                    i if isinstance(i, int) else None)
        _write(d / "notes.json", notes)
    return note


def save_note(deck_id: str, n: int, note: dict | None):
    """存一页讲解。note 里没写 add 时，原来的补充留着：重新生成、手动编辑都不会弄丢它们。"""
    d = deck_dir(deck_id)
    if is_readonly(d):
        raise PermissionError("示例课件是只读的")
    with _lock:
        notes = _read(d / "notes.json", {})
        if note:
            old = clean_adds((notes.get(str(n)) or {}).get("add")) if "add" not in note else clean_adds(note["add"])
            note = {k: v for k, v in note.items() if k != "add"}
            notes[str(n)] = {**note, "add": old} if old else note
        else:
            notes.pop(str(n), None)
        _write(d / "notes.json", notes)


def rename(deck_id: str, title: str):
    d = deck_dir(deck_id)
    if is_readonly(d):
        raise PermissionError("示例课件是只读的")
    with _lock:
        deck = _read(d / "deck.json", {})
        deck["title"] = title.strip()[:200] or deck.get("title")
        _write(d / "deck.json", deck)


def set_course(deck_id: str, course: str | None):
    d = deck_dir(deck_id)
    if is_readonly(d):
        raise PermissionError("示例课件是只读的")
    with _lock:
        deck = _read(d / "deck.json", {})
        if course:
            deck["course"] = course
        else:
            deck.pop("course", None)
        _write(d / "deck.json", deck)


def delete(deck_id: str):
    d = deck_dir(deck_id)
    if is_readonly(d) or LIBRARY not in d.parents:
        raise PermissionError("示例课件不能删除")
    shutil.rmtree(d)


def write_deck(d: Path, deck: dict, words: list):
    with _lock:
        _write(d / "deck.json", deck)
        _write(d / "words.json", words)
        if not (d / "notes.json").exists():
            _write(d / "notes.json", {})
