"""全站搜索：课程、课件、每一页的原文和讲解、题目、单词、论文、考前冲刺里的概念。

不建独立的索引文件：每份课件 / 题库的可搜文字放在内存里，按文件的修改时间判断要不要重算。
几千页的课件库整个扫一遍也只要几毫秒到几十毫秒。

search("social loafing") → {"q", "groups": [{"kind", "total", "items": [{"title", "sub", "hit", "href", …}]}]}
多个词要同时出现；词在标题里的排前面，其次是讲解，再次是原文。
"""
import re
import urllib.parse

from . import config, essay, library, papers, quiz, sprint, userdata

KINDS = ("course", "deck", "concept", "word", "page", "question", "paper")
_FENCE = re.compile(r"```.*?(?:```|\Z)|\[\[|\]\]", re.S)      # 补充里的代码和示意图不搜
_docs: dict[str, tuple] = {}           # 来源 → (文件签名, [(kind, 编号, 标题, 各段文字)])


def _q(s) -> str:
    return urllib.parse.quote(str(s), safe="")


def _sig(*paths) -> tuple:
    out = []
    for p in paths:
        try:
            st = p.stat()
            out.append((st.st_mtime_ns, st.st_size, st.st_ino))
        except OSError:
            out.append(None)
    return tuple(out)


def _cached(key: str, sig: tuple, build):
    hit = _docs.get(key)
    if hit and hit[0] == sig:
        return hit[1]
    data = build()
    _docs[key] = (sig, data)
    return data


def _doc(ref, title: str, *texts: str) -> tuple:
    """一条可搜的内容：(编号, 标题, 显示用的各段文字, 小写标题, 小写全文)。texts 按重要程度排。"""
    texts = [re.sub(r"\s+", " ", str(t or "")).strip() for t in texts]
    texts = [t for t in texts if t]
    title = re.sub(r"\s+", " ", str(title or "")).strip()
    return ref, title, texts, title.lower(), "\n".join([title, *texts]).lower()


def _deck_docs(d) -> list[tuple]:
    files = [d / n for n in ("deck.json", "notes.json", "marks.json")]

    def build():
        deck, notes, marks = (library.read_cached(f, {}) for f in files)
        out = []
        for p in deck.get("pages", []):
            n = notes.get(str(p["n"])) or {}
            m = marks.get(str(p["n"])) or {}
            mine = " ".join([m.get("note") or "", *(h.get("note") or "" for h in m.get("hl", []))])
            note = " ".join([n.get("s") or "", *(str(x) for x in n.get("p") or []), n.get("x") or "", n.get("tip") or "",
                             *(f"{a['h']} {_FENCE.sub(' ', a['md'])}" for a in library.clean_adds(n.get("add")))])
            keys = " ".join(" ".join(str(x) for x in k) for k in n.get("k") or [] if isinstance(k, list))
            out.append(_doc(p["n"], n.get("t") or p.get("title"), mine, note, keys, p.get("title"), p.get("text"), p.get("notes")))
        return out
    return _cached(str(d), _sig(*files), build)


def _quiz_docs(p) -> list[tuple]:
    def build():
        data = library.read_cached(p, {})
        return [_doc(q["n"], q.get("q"), q.get("q_zh"), " / ".join(essay.texts(q)), q.get("exp_zh"), q.get("exp_en") or q.get("why"))
                for q in data.get("questions") or []]
    return _cached(str(p), _sig(p), build)


def _sprint_docs(p) -> list[tuple]:
    def build():
        data = library.read_cached(p, {})
        return [_doc((data.get("id"), f.get("ch")), f"{m['term']} {m.get('zh', '')}".strip(), m.get("def"), m.get("vs"), "、".join(m.get("signals") or []))
                for f in data.get("families") or [] for m in f.get("members") or []]
    return _cached(str(p), _sig(p), build)


def _score(doc: tuple, words: list[str], phrase: str) -> int:
    _ref, _title, texts, low_title, low = doc
    if not all(w in low for w in words):
        return 0
    s = 10
    if low_title == phrase:
        s += 100
    elif low_title.startswith(phrase):
        s += 60
    elif phrase in low_title:
        s += 45
    elif all(w in low_title for w in words):
        s += 35
    elif phrase in low:
        s += 12
    if texts and phrase in texts[0].lower():
        s += 8
    if re.search(r"(?<![a-z0-9])" + re.escape(phrase), low):          # 从词头开始的匹配，排在词中间的前面
        s += 6
    return s


def _snippet(doc: tuple, words: list[str], width: int = 110) -> str:
    """命中处前后的一小段。标题已经显示了，优先给正文里的。"""
    for t in doc[2]:
        low = t.lower()
        at = min((i for i in (low.find(w) for w in words) if i >= 0), default=-1)
        if at < 0:
            continue
        a = max(0, at - width // 3)
        if a:
            cut = t.find(" ", a, at)
            a = cut + 1 if cut > 0 else a
        return ("…" if a else "") + t[a:a + width] + ("…" if a + width < len(t) else "")
    return doc[2][0][:width] if doc[2] else ""


def search(q: str, limit: int = 6) -> dict:
    phrase = re.sub(r"\s+", " ", str(q or "")).strip().lower()[:100]
    words = [w for w in phrase.split(" ") if w]
    if not words or (len(phrase) < 2 and phrase.isascii()):
        return {"q": q, "groups": []}
    found: dict[str, list] = {k: [] for k in KINDS}

    def add(kind, doc, href, sub, **extra):
        s = _score(doc, words, phrase)
        if s:
            found[kind].append((s, doc, href, sub, extra))

    courses = {c["id"]: c for c in userdata.list_courses()}
    cname = lambda cid: (courses.get(cid) or {}).get("name", "")  # noqa: E731
    for c in courses.values():
        add("course", _doc(None, c["name"], c.get("code"), c.get("desc")), f"#/course/{_q(c['id'])}", c.get("code") or "", color=c.get("color"))
    decks = library.list_decks()
    own = any(not d.get("example") for d in decks)
    for d in decks:
        if own and d.get("example"):                               # 有了自己的课件，首页就不再显示示例，这里也一样
            continue
        base = f"#/deck/{_q(d['id'])}"
        add("deck", _doc(None, d["title"], d["source"]), base, cname(d.get("course")), thumb=d["base"] + "thumbs/001.jpg")
        for doc in _deck_docs(library.deck_dir(d["id"])):
            add("page", doc, f"{base}/{doc[0]}", d["title"], page=doc[0], thumb=f"{d['base']}thumbs/{doc[0]:03d}.jpg")
    for z in quiz.list_quizzes():
        for doc in _quiz_docs(quiz.quiz_path(z["id"])):
            add("question", doc, f"#/quiz/{_q(z['id'])}/{doc[0]}", z["title"], n=doc[0])
    if sprint.root().is_dir():
        for p in sorted(sprint.root().glob("*.json")):
            if not p.name.endswith(".progress.json"):
                for doc in _sprint_docs(p):
                    sid, ch = doc[0]
                    add("concept", doc, f"#/sprint/{_q(sid)}/fam?ch={_q(ch)}&q={_q(doc[1])}", ch, ch=ch)
    first, second = ("d", "m") if config.load_settings().get("language") == "en" else ("m", "d")
    for v in userdata.load_vocab():
        add("word", _doc(None, v["w"], v.get(first), v.get(second), v.get("note")), f"#/vocab?q={_q(v['w'])}", cname(v.get("course")))
    for p in papers.list_papers():
        meta = p["meta"]
        add("paper", _doc(None, p["title"], meta.get("abstract"), p["note"], ", ".join(meta.get("authors") or [])),
            f"#/paper/{_q(p['id'])}", ", ".join((meta.get("authors") or [])[:2]))

    groups = []
    for kind in KINDS:
        hits = sorted(found[kind], key=lambda x: -x[0])
        if hits:
            groups.append({"kind": kind, "best": hits[0][0], "total": len(hits), "items": [
                {"title": doc[1], "sub": sub, "hit": _snippet(doc, words), "href": href, **extra}
                for _s, doc, href, sub, extra in hits[:limit]]})
    groups.sort(key=lambda g: -min(g.pop("best"), 45))          # 标题命中的那一类排前面；同分时按 KINDS 的顺序
    return {"q": q, "groups": groups}
