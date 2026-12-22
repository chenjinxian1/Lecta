"""用户数据：课程、单词本、课件标注、做题进度。全部是课件库里的普通 JSON 文件，人和 AI 都能直接读写。

library/
    _courses.json              {"courses": [{"id", "name", "code", "color", "desc", "created", "term"}],
                                "terms": [{"id", "name", "created"}], "current_term": 学期ID或null}
                               学期是放课程的文件夹（新的在前）；课程的 term 可空 = 未归学期
                               课件 / 题库属于哪门课，写在各自 deck.json / 题库 JSON 的 "course" 字段
    _vocab.json                {"words": [单词条目, ...]}，见 VOCAB_FIELDS
    _progress/<题库ID>.json     {"answers": {"<题号>": {"a": 选项下标, "at": 时间, "tries": 次数, "wrong": 答错次数}}}
    <课件ID>/marks.json         {"<页码>": {"star": bool, "note": "页笔记", "hl": [高亮, ...], "pins": [便签, ...]}}
                               便签（论文页面上的批注）：{"id", "x", "y"（页面坐标）, "text", "color", "at"}
"""
import re
import time
from pathlib import Path

from . import library, quiz, srs
from .config import LIBRARY
# 做题进度的实现在 progress.py；这里保留旧名字，CLI 和旧代码照常可用
from .progress import import_answers as import_progress, load as load_progress  # noqa: F401
from .progress import path as _prog_path, record as record_answer, reset as reset_progress  # noqa: F401

COLORS = ["#0e5d6f", "#a63d2f", "#6b4fa0", "#2e7d4f", "#b8791f", "#3d5a99", "#8a5a44", "#4a463e"]
HL_COLORS = ("yellow", "green", "blue", "pink")
# 间隔复习：level 0..7 对应的下次复习间隔（天）
SRS_DAYS = [0, 1, 2, 4, 7, 15, 30, 60]
DAY = 86400


def _p(name: str) -> Path:
    LIBRARY.mkdir(parents=True, exist_ok=True)
    return LIBRARY / name


def _now() -> float:
    return round(time.time(), 3)


# ================================================================ 课程
def _slug(name: str) -> str:
    s = re.sub(r"[^\w-]+", "-", name.lower()).strip("-")
    return s[:32] or "course"


def list_courses() -> list[dict]:
    return library._read(_p("_courses.json"), {}).get("courses", [])


def get_course(cid: str) -> dict:
    for c in list_courses():
        if c["id"] == cid:
            return c
    raise KeyError(cid)


def _save_courses(courses: list[dict]):
    _save_book({**_book(), "courses": courses})


def _book() -> dict:
    return library._read(_p("_courses.json"), {})


def _save_book(data: dict):
    library._write(_p("_courses.json"), data)


def add_course(name: str, code: str = "", color: str = "", desc: str = "", cid: str = "", term: str | None = None) -> dict:
    """term 不给就不归学期；由界面决定要不要默认放进当前学期。"""
    name = (name or "").strip()[:80]
    if not name:
        raise ValueError("课程名称不能为空")
    term = check_term(term)
    with library._lock:
        courses = list_courses()
        ids = {c["id"] for c in courses}
        base = _slug(cid or code or name)
        cid, i = base, 2
        while cid in ids:
            cid, i = f"{base}-{i}", i + 1
        c = {"id": cid, "name": name, "code": code.strip()[:30], "color": color or COLORS[len(courses) % len(COLORS)],
             "desc": desc.strip()[:500], "created": _now()}
        if term:
            c["term"] = term
        courses.append(c)
        _save_courses(courses)
        return c


def update_course(cid: str, patch: dict) -> dict:
    term = check_term(patch["term"]) if "term" in patch else None
    with library._lock:
        courses = list_courses()
        for c in courses:
            if c["id"] == cid:
                for k in ("name", "code", "color", "desc"):
                    if k in patch and patch[k] is not None:
                        c[k] = str(patch[k]).strip()[:500]
                if not c["name"]:
                    raise ValueError("课程名称不能为空")
                if "term" in patch:
                    if term:
                        c["term"] = term
                    else:
                        c.pop("term", None)
                _save_courses(courses)
                return c
    raise KeyError(cid)


def delete_course(cid: str):
    """删除课程本身；里面的课件和题库保留，变成“未分类”。"""
    with library._lock:
        courses = [c for c in list_courses() if c["id"] != cid]
        _save_courses(courses)
        words = load_vocab()
        if any(v.get("course") == cid for v in words):
            for v in words:
                if v.get("course") == cid:
                    v["course"] = None
            _save_vocab(words)
    for d in library.list_decks():
        if d.get("course") == cid and not d["example"]:
            library.set_course(d["id"], None)
    for z in quiz.list_quizzes():
        if z.get("course") == cid:
            quiz.set_course(z["id"], None)


def check_course(cid):
    if cid in (None, ""):
        return None
    get_course(cid)          # 不存在时抛 KeyError
    return cid


# ================================================================ 学期（放课程的文件夹）
def list_terms() -> list[dict]:
    """学期列表，新的在前；当前学期带 current=True。"""
    b = _book()
    return [{**t, "current": t["id"] == b.get("current_term")} for t in b.get("terms", [])]


def check_term(tid) -> str | None:
    if tid in (None, ""):
        return None
    if not any(t["id"] == tid for t in list_terms()):
        raise KeyError(tid)
    return tid


def _term_name(name, terms: list[dict], skip: str = "") -> str:
    name = re.sub(r"\s+", " ", str(name or "")).strip()[:60]
    if not name:
        raise ValueError("学期名称不能为空")
    if any(t["name"].lower() == name.lower() and t["id"] != skip for t in terms):
        raise ValueError(f"已经有叫“{name}”的学期了")
    return name


def add_term(name: str, current: bool | None = None) -> dict:
    """新建学期。第一个学期自动成为当前学期；current=True 时把它设为当前学期。"""
    with library._lock:
        b = _book()
        terms = b.setdefault("terms", [])
        name = _term_name(name, terms)
        ids, base = {t["id"] for t in terms}, _slug(name)
        base = "term" if base == "course" else base
        tid, i = base, 2
        while tid in ids:
            tid, i = f"{base}-{i}", i + 1
        t = {"id": tid, "name": name, "created": _now()}
        terms.insert(0, t)
        if current or (current is None and not b.get("current_term")):
            b["current_term"] = tid
        _save_book(b)
        return {**t, "current": b.get("current_term") == tid}


def update_term(tid: str, patch: dict) -> dict:
    """patch：name 改名；current true/false 设为 / 取消当前学期；move -1 / 1 往前 / 往后挪一位。"""
    with library._lock:
        b = _book()
        terms = b.get("terms", [])
        i = next((k for k, t in enumerate(terms) if t["id"] == tid), None)
        if i is None:
            raise KeyError(tid)
        if "name" in patch:
            terms[i]["name"] = _term_name(patch["name"], terms, skip=tid)
        if "current" in patch:
            if patch["current"]:
                b["current_term"] = tid
            elif b.get("current_term") == tid:
                b["current_term"] = None
        if patch.get("move") in (-1, 1):
            j = i + patch["move"]
            if 0 <= j < len(terms):
                terms[i], terms[j] = terms[j], terms[i]
        _save_book(b)
    return next(t for t in list_terms() if t["id"] == tid)


def delete_term(tid: str):
    """只删学期文件夹；里面的课程留下，变成“未归学期”。"""
    with library._lock:
        b = _book()
        terms = b.get("terms", [])
        if not any(t["id"] == tid for t in terms):
            raise KeyError(tid)
        b["terms"] = [t for t in terms if t["id"] != tid]
        if b.get("current_term") == tid:
            b["current_term"] = None
        for c in b.get("courses", []):
            if c.get("term") == tid:
                c.pop("term")
        _save_book(b)


# ================================================================ 单词本
VOCAB_FIELDS = {
    "w": "单词或短语（原样大小写）",
    "m": "中文释义",
    "d": "英文释义（English definition，可空）",
    "uk": "英式音标（可空）",
    "note": "自己的备注 / 例句",
    "tags": "标签列表",
    "course": "所属课程 ID（可空）",
    "src": "出处列表：{kind:'deck', id, page, ctx} 或 {kind:'quiz', id, n, ctx}",
    "added": "加入时间（Unix 秒）",
    "srs": "复习状态（FSRS）{state new/learning/review/relearning, stability 稳定性天数, difficulty 难度 1-10, "
           "due 下次复习时间, reps 复习次数, lapses 忘记次数, last 上次复习, first 第一次学的时间, level 熟练度 0-7（显示用）}",
}


def _key(w: str) -> str:
    return re.sub(r"\s+", " ", (w or "").strip().lower())


def load_vocab() -> list[dict]:
    return library._read(_p("_vocab.json"), {}).get("words", [])


def _save_vocab(words: list[dict]):
    library._write(_p("_vocab.json"), {"words": words})


def _clean_src(s: dict) -> dict | None:
    if not isinstance(s, dict) or s.get("kind") not in ("deck", "quiz") or not s.get("id"):
        return None
    out = {"kind": s["kind"], "id": str(s["id"])}
    if s["kind"] == "deck" and s.get("page"):
        out["page"] = int(s["page"])
    if s["kind"] == "quiz" and s.get("n"):
        out["n"] = int(s["n"])
    if s.get("ctx"):
        out["ctx"] = str(s["ctx"])[:400]
    return out


def _same_src(a: dict, b: dict) -> bool:
    return a["kind"] == b["kind"] and a["id"] == b["id"] and a.get("page") == b.get("page") and a.get("n") == b.get("n")


def _merge(words: list[dict], entry: dict) -> tuple[dict, bool]:
    """把一个条目并进 words（原地修改）。返回 (条目, 是否新建)。"""
    w = re.sub(r"\s+", " ", str(entry.get("w", "")).strip())[:80]
    if not w:
        raise ValueError("单词不能为空")
    src = [s for s in (_clean_src(x) for x in (entry.get("src") or [])) if s]
    for v in words:
        if _key(v["w"]) == _key(w):
            for k in ("m", "d", "uk", "course", "note"):
                if entry.get(k) and not v.get(k):
                    v[k] = entry[k]
            for s in src:
                if not any(_same_src(s, o) for o in v.setdefault("src", [])):
                    v["src"].append(s)
            return v, False
    now = _now()
    v = {"w": w, "m": str(entry.get("m") or "")[:300], "d": str(entry.get("d") or "")[:500], "uk": str(entry.get("uk") or "")[:60],
         "note": str(entry.get("note") or "")[:1000], "tags": [str(t)[:20] for t in (entry.get("tags") or [])][:10],
         "course": entry.get("course") or None, "src": src, "added": entry.get("added") or now,
         "srs": {"state": "new", "level": 0, "due": now, "reps": 0, "lapses": 0, "last": 0}}
    words.insert(0, v)
    return v, True


def add_word(entry: dict) -> dict:
    """加入单词；已存在则合并出处、补全空字段。"""
    with library._lock:
        words = load_vocab()
        v, _ = _merge(words, entry)
        _save_vocab(words)
        return v


def add_words(entries: list[dict]) -> dict:
    """批量加入（AI 提取的生词、讲解里的术语）。返回 {"added": [...], "merged": [...]}。"""
    added, merged = [], []
    with library._lock:
        words = load_vocab()
        for e in entries:
            try:
                v, new = _merge(words, e)
            except ValueError:
                continue
            (added if new else merged).append(v["w"])
        _save_vocab(words)
    return {"added": added, "merged": merged}


def update_word(w: str, patch: dict) -> dict:
    with library._lock:
        words = load_vocab()
        for v in words:
            if _key(v["w"]) == _key(w):
                for k in ("m", "d", "uk", "note"):
                    if k in patch:
                        v[k] = str(patch[k] or "")[:1000]
                if "tags" in patch:
                    v["tags"] = [str(t).strip()[:20] for t in (patch["tags"] or []) if str(t).strip()][:10]
                if "course" in patch:
                    v["course"] = patch["course"] or None
                _save_vocab(words)
                return v
    raise KeyError(w)


def delete_word(w: str):
    with library._lock:
        _save_vocab([v for v in load_vocab() if _key(v["w"]) != _key(w)])


def bulk_words(action: str, ws: list[str], course: str | None = None) -> int:
    """批量：delete 删除 / move 换课程 / reset 当成新词重新学。返回处理了几个。"""
    if action not in ("delete", "move", "reset"):
        raise ValueError("不支持的批量操作")
    keys = {_key(w) for w in ws}
    if action == "move":
        course = check_course(course)
    with library._lock:
        words = load_vocab()
        hit = [v for v in words if _key(v["w"]) in keys]
        if action == "delete":
            words = [v for v in words if _key(v["w"]) not in keys]
        for v in hit:
            if action == "move":
                v["course"] = course
            elif action == "reset":
                v["srs"] = {"state": "new", "level": 0, "due": _now(), "reps": 0, "lapses": 0, "last": 0}
        _save_vocab(words)
    return len(hit)


def review_word(w: str, grade: str, at: float | None = None) -> dict:
    """grade: again（忘了）/ hard（模糊）/ good（认识）/ easy（太简单）。按 FSRS 排下次复习，并记进每日复习记录。
    at：什么时候复习的（手机离线时先记着，联网后补交）；超出最近 60 天或在将来的不认。"""
    if grade not in srs.GRADES:
        raise ValueError("grade 只能是 again / hard / good / easy")
    now, sent = time.time(), at
    at = min(now, at) if at and at > now - 60 * 86400 else now
    with library._lock:
        words = load_vocab()
        for v in words:
            if _key(v["w"]) != _key(w):
                continue
            last = float(srs.normalize(v.get("srs"))["last"] or 0)
            if sent and abs(last - sent) < .001:          # 同一次复习交了两遍（第一遍的回应在路上丢了）
                return with_preview(v)
            at = max(at, last)
            was_new = srs.normalize(v.get("srs"))["state"] == "new"
            v["srs"] = srs.schedule(v.get("srs"), grade, at)
            _save_vocab(words)
            _log_review(was_new, grade, at)
            return with_preview(v)
    raise KeyError(w)


def with_preview(v: dict, now: float | None = None) -> dict:
    """给前端用：补全复习状态，并附上四个评分各自的下次间隔（秒）。不写回文件。"""
    out = dict(v)
    out["srs"] = srs.normalize(v.get("srs"))
    out["next"] = srs.preview(v.get("srs"), now)
    return out


# ---------------------------------------------------------------- 每日复习记录（打卡、热力图）
def _today(ts: float | None = None) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(ts if ts is not None else time.time()))


def load_log() -> dict:
    return library._read(_p("_vocab_log.json"), {}).get("days", {})


def _log_review(was_new: bool, grade: str, at: float | None = None):
    data = library._read(_p("_vocab_log.json"), {})
    day = data.setdefault("days", {}).setdefault(_today(at), {"n": 0, "new": 0, "again": 0})
    day["n"] += 1
    day["new"] += int(was_new)
    day["again"] += int(grade == "again")
    library._write(_p("_vocab_log.json"), data)


def streak(days: dict | None = None) -> int:
    """连续复习了几天（今天还没复习不算断）。"""
    days = load_log() if days is None else days
    n, t = 0, time.time()
    if not days.get(_today(t)):
        t -= DAY
    while days.get(_today(t), {}).get("n"):
        n += 1
        t -= DAY
    return n


def vocab_stats(words=None) -> dict:
    words = load_vocab() if words is None else words
    now = time.time()
    st = {"total": len(words), "due": 0, "new": 0, "learning": 0, "mastered": 0}
    by = st["courses"] = {}                       # 每门课：{课程ID: {"n", "due", "new"}}
    for v in words:
        s = srs.normalize(v.get("srs"))
        if v.get("course"):
            c = by.setdefault(v["course"], {"n": 0, "due": 0, "new": 0})
            c["n"] += 1
            c["new"] += s["state"] == "new"
            c["due"] += s["state"] != "new" and s.get("due", 0) <= now
        if s["state"] == "new":
            st["new"] += 1
            continue
        if s.get("due", 0) <= now:
            st["due"] += 1
        if s["state"] == "review" and s.get("level", 0) >= 5:
            st["mastered"] += 1
        else:
            st["learning"] += 1
    log = load_log()
    today = log.get(_today(), {})
    st.update(today=today.get("n", 0), today_new=today.get("new", 0), streak=streak(log))
    return st


# ================================================================ 课件标注
def load_marks(deck_id: str) -> dict:
    return library._read(library.deck_dir(deck_id) / "marks.json", {})


def _clean_page(data: dict | None) -> dict | None:
    """整理一页的标注；什么都没有时返回 None。"""
    clean = None
    if data:
        hl = []
        for h in data.get("hl") or []:
            rects = [[round(float(x), 1) for x in r[:4]] for r in (h.get("rects") or []) if len(r) >= 4]
            if not rects:
                continue
            hl.append({"id": str(h.get("id") or f"h{int(time.time() * 1000)}")[:24], "rects": rects,
                       "text": str(h.get("text") or "")[:500],
                       "color": h.get("color") if h.get("color") in HL_COLORS else "yellow",
                       "note": str(h.get("note") or "")[:5000], "at": h.get("at") or _now()})
        pins = []
        for p in data.get("pins") or []:
            try:
                x, y = round(float(p["x"]), 1), round(float(p["y"]), 1)
            except (KeyError, TypeError, ValueError):
                continue
            pins.append({"id": str(p.get("id") or f"p{int(time.time() * 1000)}")[:24], "x": x, "y": y,
                         "text": str(p.get("text") or "")[:5000],
                         "color": p.get("color") if p.get("color") in HL_COLORS else "yellow", "at": p.get("at") or _now()})
        clean = {"star": bool(data.get("star")), "note": str(data.get("note") or "")[:5000], "hl": hl}
        if pins:
            clean["pins"] = pins
        if not clean["star"] and not clean["note"].strip() and not hl and not pins:
            clean = None
    return clean


def merge_page(now: dict | None, base: dict | None, new: dict | None) -> dict | None:
    """同一页在两台设备上都改过：按每一条标注合并。base 是发来修改的那台设备动手之前看到的样子。
    只有一边改过的听那一边的；两边都改了同一条，听后交上来的；两边写了不同的页笔记，都留下。"""
    now, base, new = now or {}, base or {}, new or {}
    note, n0, n1 = new.get("note", ""), base.get("note", ""), now.get("note", "")
    if note == n0:
        note = n1
    elif n1 != n0 and n1.strip() and n1.strip() not in note:
        note = note + "\n" + n1 if note.strip() else n1
    out = {"star": now.get("star", False) if new.get("star", False) == base.get("star", False) else new.get("star", False), "note": note}
    for k in ("hl", "pins"):
        was, mine = {x["id"]: x for x in base.get(k) or []}, {x["id"]: x for x in new.get(k) or []}
        items, seen = [], set()
        for x in now.get(k) or []:
            i = x["id"]
            seen.add(i)
            if i in mine:
                items.append(x if mine[i] == was.get(i) else mine[i])
            elif i not in was or was[i] != x:          # 别的设备加的，或者这台删掉之后别的设备又改过
                items.append(x)
        items += [x for i, x in mine.items() if i not in seen and was.get(i) != x]
        out[k] = items
    return out


def save_page_marks(deck_id: str, page: int, data: dict | None, base: dict | None = None, merge: bool = False) -> dict | None:
    """保存一页的标注，返回存下来的样子。merge：和别的设备改过的内容合并（见 merge_page），否则整页替换。"""
    d = library.deck_dir(deck_id)
    if library.is_readonly(d):
        raise PermissionError("示例课件是只读的")
    clean = _clean_page(data)
    with library._lock:
        marks = library._read(d / "marks.json", {})
        if merge:
            clean = _clean_page(merge_page(_clean_page(marks.get(str(int(page)))), _clean_page(base), clean))
        if clean:
            marks[str(int(page))] = clean
        else:
            marks.pop(str(int(page)), None)
        library._write(d / "marks.json", marks)
    return clean


def marks_summary(deck_id: str) -> dict:
    m = load_marks(deck_id)
    return {"starred": sorted(int(k) for k, v in m.items() if v.get("star")),
            "notes": sum(1 for v in m.values() if v.get("note", "").strip()),
            "highlights": sum(len(v.get("hl", [])) for v in m.values())}
