"""把论文按小节拆开：每一节由哪几条原文组成、有哪些段落、哪几张图。不用 AI，只看 PDF 的排版。

做法：
1. 每一页去掉页眉页脚、页码、竖排的 arXiv 戳，按“通栏 → 左栏 → 右栏”切成阅读顺序的条带；图表（连同图注）单独拿出来。
2. 用 PDF 目录和标题的字体找到每一节的起点；没有目录时靠编号（1 / 1.2 / IV. / A.）和常见标题名。
3. 图表归到第一次提到它的那一节，放在这一节原文的后面，不打断正文。

结果缓存在 library/<id>/split.json。坐标一律是 PDF 页面坐标，和 words.json、高亮用的是同一套。
"""
import re
import statistics
from dataclasses import dataclass, field

from . import importer, library, paper_flow

VERSION = 11
FILE = "split.json"
MERGE_CHARS = 360           # 一级标题自己的正文比这还短，就并进它的第一个小节
_CAP = re.compile(r"^\s*(Figure|Fig\.|Table|Tab\.)\s*(\d+)\s*[.:|]", re.I)
_NAMES = {"abstract", "introduction", "related work", "related works", "background", "preliminaries", "method", "methods", "methodology", "approach",
          "experiments", "experiment", "results", "evaluation", "discussion", "limitations", "conclusion", "conclusions", "conclusion and future work",
          "acknowledgements", "acknowledgments", "acknowledgement", "acknowledgment", "references", "bibliography", "appendix", "supplementary material"}
_NUM = re.compile(r"^\s*(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(?=[A-Z])(.{2,110})$")
_ROMAN = re.compile(r"^\s*([IVX]{1,5})\.\s+([A-Z][A-Z0-9 ,:&\-–—]{3,90})$")
_LETTER = re.compile(r"^\s*([A-Z](?:\.\d{1,2}){0,2})\.?\s+([A-Z].{2,100})$")


@dataclass
class Line:
    page: int
    x0: float
    y0: float
    x1: float
    y1: float
    text: str
    size: float
    bold: bool
    block: int = 0
    spans: list = field(default_factory=list, repr=False)


@dataclass
class Region:
    """一条原文：某一页上的一块矩形，lines 按从上到下。"""
    page: int
    x0: float
    y0: float
    x1: float
    y1: float
    lines: list = field(default_factory=list)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def _bare(title: str) -> str:
    """去掉标题前面的编号。"""
    return re.sub(r"^\s*(?:\d{1,2}(?:\.\d{1,2})*|[IVX]{1,5}|[A-Z](?:\.\d{1,2})*)[.)]?\s+(?=\S)", "", title).strip() or title.strip()


def _lines(page, pno: int) -> list[Line]:
    out = []
    for bi, b in enumerate(page.get_text("dict")["blocks"]):
        if b["type"] != 0:
            continue
        for ln in b["lines"]:
            if abs(ln["dir"][0] - 1) > 0.02:
                continue
            spans = [s for s in ln["spans"] if s["text"].strip()]
            if not spans:
                continue
            text = re.sub(r"\s+", " ", "".join(s["text"] for s in ln["spans"])).strip()
            main = max(spans, key=lambda s: len(s["text"]))
            x0, y0, x1, y1 = ln["bbox"]
            bold = sum(len(s["text"]) for s in spans if s["flags"] & 16 or re.search(r"bold|medi|black|heavy", s["font"], re.I)) > 0.6 * len(text)
            prev = out[-1] if out else None
            # 编号和标题、公式的几小段常被拆成同一行上的几个 line：接回去
            if prev and prev.block == bi and abs(prev.y1 - y1) < 3 and -2 < x0 - prev.x1 < 30:
                prev.text += " " + text
                prev.x1, prev.y0, prev.y1 = max(prev.x1, x1), min(prev.y0, y0), max(prev.y1, y1)
                prev.bold = prev.bold and bold
                prev.spans = prev.spans + ln["spans"]
                continue
            out.append(Line(pno, x0, y0, x1, y1, text, main["size"], bold, bi, ln["spans"]))
    return out


def _drop_furniture(pages: list[list[Line]], H: list[float]) -> list[list[Line]]:
    """去掉页眉、页脚、页码：页边上的纯数字，以及在好几页的同一位置重复出现的短行。"""
    edge = lambda ln, h: ln.y1 < h * 0.085 or ln.y0 > h * 0.9  # noqa: E731
    seen = {}
    for lines, h in zip(pages, H):
        for k in {re.sub(r"\d+", "#", ln.text) for ln in lines if edge(ln, h)}:
            seen[k] = seen.get(k, 0) + 1
    many = max(2, len(pages) // 4)
    return [[ln for ln in lines if not (edge(ln, h) and len(ln.text) < 140 and (
        re.fullmatch(r"[\divxlc\s/|–-]+", ln.text) or seen[re.sub(r"\d+", "#", ln.text)] >= many))]
        for lines, h in zip(pages, H)]


def _floats(page_lines: list[Line], figs: list[dict]) -> list[dict]:
    """这一页的图表：图 + 图注的外框。"""
    out = []
    for f in figs:
        x0, y0, x1, y1 = f["rect"]
        kind = "t" if f["kind"] == "table" else "f"
        cap = [ln for ln in page_lines if (m := _CAP.match(ln.text)) and m.group(1)[0].lower() == kind and m.group(2) == f["id"]]
        if cap:
            c = min(cap, key=lambda ln: min(abs(ln.y0 - y1), abs(ln.y1 - y0)))
            for ln in page_lines:
                if ln.block == c.block and ln.y0 >= c.y0 - 1:
                    x0, y0, x1, y1 = min(x0, ln.x0), min(y0, ln.y0), max(x1, ln.x1), max(y1, ln.y1)
        out.append({"id": f["id"], "kind": f["kind"], "page": f["page"], "rect": [x0, y0, x1, y1], "img": list(f["rect"])})
    return out


def _regions(lines: list[Line], floats: list[dict], W: float, two: bool) -> list[Region]:
    """一页 → 阅读顺序的条带。"""
    if not lines:
        return []
    mid = W / 2
    inside = lambda ln, r: r[0] - 3 <= (ln.x0 + ln.x1) / 2 <= r[2] + 3 and r[1] - 2 <= (ln.y0 + ln.y1) / 2 <= r[3] + 2  # noqa: E731
    lines = [ln for ln in lines if not any(inside(ln, f["rect"]) for f in floats)]
    if not lines:
        return []
    no = lines[0].page
    if not two:
        return _cut(no, lines, [f["rect"] for f in floats])
    wide = lambda x0, x1: x0 < mid - 18 and x1 > mid + 18  # noqa: E731
    bars = sorted([["f", f["rect"][1], f["rect"][3], []] for f in floats if wide(f["rect"][0], f["rect"][2])] +
                  [["t", ln.y0, ln.y1, [ln]] for ln in lines if wide(ln.x0, ln.x1)], key=lambda b: b[1])
    cols = [ln for ln in lines if not wide(ln.x0, ln.x1)]
    # 论文开头的题目、作者常是居中的几行：夹在通栏文字之间的短行也算通栏
    bands = []
    for b in bars:
        last = bands[-1] if bands else None
        if last and last[0] == b[0] == "t" and b[1] - last[2] < 60:
            between = [ln for ln in cols if last[2] - 2 <= (ln.y0 + ln.y1) / 2 <= b[1] + 2]
            if sum(len(x.text) for x in between) < 400:
                last[2] = max(last[2], b[2])
                last[3] += between + b[3]
                cols = [ln for ln in cols if ln not in between]
                continue
        bands.append(b)
    out, top = [], -1.0
    narrow = [f["rect"] for f in floats if not wide(f["rect"][0], f["rect"][2])]
    for b in [*bands, ["end", 1e9, 1e9, []]]:
        seg = [ln for ln in cols if top <= (ln.y0 + ln.y1) / 2 < b[1]]
        for side in (0, 1):
            part = [ln for ln in seg if ((ln.x0 + ln.x1) / 2 > mid) == bool(side)]
            out += _cut(no, part, [r for r in narrow if ((r[0] + r[2]) / 2 > mid) == bool(side)])
        if b[0] == "t":
            out += _cut(no, b[3], [])
        top = max(top, b[2])
    return out


def _cut(page: int, lines: list[Line], holes: list[list[float]]) -> list[Region]:
    """一栏文字，中间有图表就断开。"""
    if not lines:
        return []
    lines = sorted(lines, key=lambda ln: (round(ln.y0 / 3), ln.x0))
    ys = sorted((r[1] + r[3]) / 2 for r in holes)
    groups: dict[int, list[Line]] = {}
    for ln in lines:
        groups.setdefault(sum(y < (ln.y0 + ln.y1) / 2 for y in ys), []).append(ln)
    return [Region(page, min(x.x0 for x in g), min(x.y0 for x in g), max(x.x1 for x in g), max(x.y1 for x in g), g)
            for _, g in sorted(groups.items())]


def _is_head(ln: Line, body: float) -> bool:
    return (ln.bold or ln.size > body + 0.6) and ln.size > body - 1 and len(ln.text) < 130


def _headings(flow: list[Region], toc: list, body: float) -> list[dict]:
    """找出每一节的标题行：[{region, line, level, num, title}]，按阅读顺序。"""
    seq = [(ri, li, ln) for ri, r in enumerate(flow) for li, ln in enumerate(r.lines)]
    found, used = [], set()

    def put(i, level, text, n=1, name=""):
        ri, li, ln = seq[i]
        m = re.match(r"^\s*(\d{1,2}(?:\.\d{1,2})*|[IVX]{1,5}(?=\.)|[A-Z](?:\.\d{1,2})*(?=[.\s]))\.?\s+(?=\S)", text)
        title = _bare(text) if m else text.strip()
        title, full = (_bare(name) if name else title), title
        found.append({"r": ri, "l": li, "n": n, "level": level, "num": m.group(1) if m and full != text.strip() else "", "title": title, "i": i})
        used.update(range(i, i + n))

    # 1. 目录里的标题：到它那一页附近找同样的文字
    hits, want = 0, [t for t in toc if t[0] <= 2 and len(_norm(_bare(t[1]))) > 2]
    for level, title, page in want:
        key = _norm(_bare(title))
        for i, (_, _, ln) in enumerate(seq):
            if i in used or not page - 1 <= ln.page <= page + 1:
                continue
            got, n, text = "", 0, ""
            while n < 3 and i + n < len(seq) and len(got) < len(key):      # 标题可能折成两三行
                text = (text + " " + seq[i + n][2].text).strip()
                got, n = _norm(_bare(text)), n + 1
            if got == key and (_is_head(ln, body) or len(want) < 3 or ln.text[:1].isdigit() or ln.text[:1].isupper()):
                put(i, level, text, n, title)
                hits += 1
                break
    by_toc = hits >= 3 and hits >= 0.6 * len(want)
    if not by_toc:
        found.clear()
        used.clear()
    # 2. 靠编号和字体。有目录时只补“摘要 / 参考文献 / 附录”这几个目录里常缺的
    top = 0
    for i, (_, _, ln) in enumerate(seq):
        if i in used:
            continue
        name = _norm(_bare(ln.text).rstrip(".:—- "))
        head = _is_head(ln, body)
        if name in {_norm(x) for x in _NAMES} and (head or ln.text.isupper()):
            if by_toc and name not in ("abstract", "references", "bibliography", "appendix", "supplementarymaterial"):
                continue
            put(i, 1, ln.text)
            top = int(m.group(1)) if (m := re.match(r"\s*(\d+)", ln.text)) else top
            continue
        if by_toc:
            continue
        if (m := _NUM.match(ln.text)) and head:
            parts = m.group(1).split(".")
            if len(parts) == 1 and top < int(parts[0]) <= top + 2:
                top = int(parts[0])
                put(i, 1, ln.text)
            elif len(parts) == 2 and int(parts[0]) in (top, top + 1) and int(parts[1]) > 0:
                put(i, 2, ln.text)
        elif _ROMAN.match(ln.text) and (head or ln.text.isupper()):
            put(i, 1, ln.text)
        elif top == 0 and (m := _LETTER.match(ln.text)) and "." in ln.text[:3] and len(ln.text) < 70 and any(f["num"] and not f["num"][0].isdigit() for f in found):
            put(i, 2, ln.text)                                              # IEEE：II. 之下的 A. B. C.
    found.sort(key=lambda f: f["i"])
    return found


def _paragraphs(parts: list[Region]) -> list[dict]:
    """一节的原文 → 段落 [{text, rects: [{page, rect}]}]。公式等短行并到上一段。"""
    paras: list[dict] = []

    def add(ln, new):
        box = {"page": ln.page, "rect": [ln.x0, ln.y0, ln.x1, ln.y1]}
        if new or not paras:
            paras.append({"text": ln.text, "rects": [box], "_ls": [ln]})
            return
        p = paras[-1]
        p["_ls"].append(ln)
        p["text"] = p["text"][:-1] + ln.text if re.search(r"[a-z]-$", p["text"]) and ln.text[:1].islower() else p["text"] + " " + ln.text
        r = p["rects"][-1]
        if r["page"] == ln.page and ln.y0 >= r["rect"][1] - 3 and ln.x0 < r["rect"][2] and ln.x1 > r["rect"][0]:
            r["rect"] = [min(r["rect"][0], ln.x0), min(r["rect"][1], ln.y0), max(r["rect"][2], ln.x1), max(r["rect"][3], ln.y1)]
        else:
            p["rects"].append(box)

    for reg in parts:
        left = statistics.mode(round(ln.x0) for ln in reg.lines) if reg.lines else 0
        width = reg.x1 - reg.x0
        prev = None
        for ln in reg.lines:
            full = ln.x1 - ln.x0 > width * 0.55
            ended = bool(paras) and re.search(r"[.!?:”\")\]]$", paras[-1]["text"]) is not None
            if prev is None:
                new = ended and full
            else:
                gap, h = ln.y0 - prev.y1, max(prev.y1 - prev.y0, 6)
                indent = 5 < ln.x0 - left < 30 and abs(prev.x0 - left) < 4
                short = prev.x1 < reg.x1 - width * 0.12
                new = ended and (full or len(ln.text) > 25) and (indent or gap > h * 0.45 or (short and ln.text[:1].isupper())
                                                                or (ln.bold and not prev.bold))
            add(ln, new)
            prev = ln
    return [p for p in paras if len(p["text"]) > 2]


def _slug(title: str, taken: set) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:48].strip("-") or "part"
    s, i = base, 2
    while s in taken:
        s, i = f"{base}-{i}", i + 1
    taken.add(s)
    return s


def split_doc(doc, toc: list, figs: list[dict], words: list | None = None) -> list[dict]:
    """打开的 PDF → 各节。"""
    W = [p.rect.width for p in doc]
    H = [p.rect.height for p in doc]
    pages = _drop_furniture([_lines(p, i) for i, p in enumerate(doc, 1)], H)
    sizes: dict[float, int] = {}
    for lines in pages:
        for ln in lines:
            sizes[round(ln.size, 1)] = sizes.get(round(ln.size, 1), 0) + len(ln.text)
    if not sizes:
        return []
    body = max(sizes, key=sizes.get)
    flow, floats = [], []
    for i, lines in enumerate(pages):
        mid, w = W[i] / 2, W[i]
        fl = _floats(lines, [f for f in figs if f["page"] == i + 1])
        long = [ln for ln in lines if ln.x1 - ln.x0 > w * 0.28 and abs(ln.size - body) < 1.5]
        side = sum(ln.x1 <= mid + 8 or ln.x0 >= mid - 8 for ln in long)
        floats += [(f, len(flow)) for f in fl]
        flow += _regions(lines, fl, w, side > len(long) / 2)
    heads = _headings(flow, toc, body)
    end = next((h for h in heads if _norm(h["title"]) in ("references", "bibliography")), None)

    # 起点之间的原文就是一节；开头（题目、作者、摘要）算作“摘要”
    starts = [h for h in heads if h["level"] <= 2]
    first = starts[0] if starts else None
    marks = [] if first and (first["r"], first["l"]) == (0, 0) else [{"r": 0, "l": 0, "level": 1, "num": "", "title": "Abstract", "front": True}]
    marks += [h for h in starts if not (marks and _norm(h["title"]) == "abstract")]
    out, taken, parent, skipping = [], set(), None, False
    for k, h in enumerate(marks):
        stop = (marks[k + 1]["r"], marks[k + 1]["l"]) if k + 1 < len(marks) else (len(flow), 0)
        if h is end:
            skipping = True
            continue
        if skipping and not (h["num"][:1].isalpha() or re.match(r"appendix|supplementary", h["title"], re.I) or h["level"] > 1 or out[-1].get("appendix")):
            continue
        parts = []
        for ri in range(h["r"], min(stop[0] + 1, len(flow))):
            r = flow[ri]
            a, b = h["l"] if ri == h["r"] else 0, stop[1] if ri == stop[0] else len(r.lines)
            ls = r.lines[a:b]
            if ls:
                parts.append(Region(r.page, min(x.x0 for x in ls), min(x.y0 for x in ls), max(x.x1 for x in ls), max(x.y1 for x in ls), ls))
        if not parts:
            continue
        if h["level"] == 1:
            parent = h["title"]
        out.append({"num": h["num"], "title": h["title"], "level": h["level"], "parent": parent if h["level"] > 1 else "",
                    "appendix": skipping, "front": bool(h.get("front")), "parts": parts, "head": h.get("n", 0), "r": (h["r"], stop[0])})
    # 一级标题下面只有一两句话：并进它的第一个小节
    merged = []
    for s in out:
        last = merged[-1] if merged else None
        if last and last["level"] == 1 and s["level"] == 2 and not last["front"] and sum(len(x.text) for p in last["parts"] for x in p.lines) < MERGE_CHARS:
            s["parts"] = last["parts"] + s["parts"]
            s["r"] = (last["r"][0], s["r"][1])
            s["head"] += last["head"]
            merged[-1] = s
        else:
            merged.append(s)

    secs = []
    for s in merged:
        skip, reg0 = s["head"], s["parts"][0]
        rest = [Region(reg0.page, reg0.x0, reg0.y0, reg0.x1, reg0.y1, reg0.lines[skip:] if len(reg0.lines) > skip else [])] + s["parts"][1:]
        paras = _paragraphs([p for p in rest if p.lines])
        secs.append({"id": _slug(s["title"], taken), "num": s["num"], "title": s["title"], "level": s["level"], "parent": s["parent"],
                     "page": s["parts"][0].page, "appendix": s["appendix"], "_r": s["r"], "_parts": s["parts"], "_skip": skip, "_front": s["front"], "figs": [],
                     "strips": [{"page": p.page, "rect": [p.x0, p.y0, p.x1, p.y1]} for p in s["parts"]], "paras": paras})
    _place_floats(secs, floats)
    _align(secs, W)
    words = words if words and len(words) == len(doc) else [importer._words(p) for p in doc]
    flow_of = paper_flow.Builder(doc, words, body, pages)
    for s in secs:
        try:
            s["flow"] = flow_of.section(s["_parts"], s["paras"], s["_skip"], s["_front"], s["strips"], s["title"]) or []
        except Exception:                   # 排版太特别：这一节退回原版截图
            s["flow"] = []
        for k in ("_r", "_parts", "_skip", "_front"):
            s.pop(k)
        for p in s["paras"]:
            p.pop("_ls")
        s["pt"] = round(body, 1)
    return secs


def _place_floats(secs: list[dict], floats: list):
    for f, at in floats:
        word = r"tab(?:le|s?\.)" if f["kind"] == "table" else r"fig(?:ure|s?\.)"
        pat = re.compile(rf"\b{word}s?\s*(?:\d+\s*(?:,|and|&|-|–)\s*)*{f['id']}(?!\d)", re.I)
        own = next((s for s in secs if any(pat.search(p["text"]) for p in s["paras"])), None) \
            or next((s for s in secs if s["_r"][0] <= at <= s["_r"][1]), None)
        if own:
            own["figs"].append(("T" if f["kind"] == "table" else "") + f["id"])
            own["strips"].append({"page": f["page"], "rect": f["rect"], "img": [round(v, 1) for v in f["img"]], "fig": own["figs"][-1]})


def _align(secs: list[dict], W: list[float]):
    """同一栏的条带左右边对齐（按整篇里这一栏最常见的宽度），并留一点边距。"""
    text = [s for sec in secs for s in sec["strips"] if "fig" not in s]
    for st in text:
        w, (x0, _, x1, _) = W[st["page"] - 1], st["rect"]
        same = [o["rect"] for o in text if abs((o["rect"][0] + o["rect"][2]) / 2 - (x0 + x1) / 2) < w * 0.17 and (o["rect"][2] - o["rect"][0] > w * 0.56) == (x1 - x0 > w * 0.56)]
        st["_x"] = (min(x0, statistics.median_low([r[0] for r in same])), max(x1, statistics.median_high([r[2] for r in same])))
    for sec in secs:
        for st in sec["strips"]:
            w = W[st["page"] - 1]
            x0, x1 = st.pop("_x", (st["rect"][0], st["rect"][2]))
            pad = 4 if "fig" in st else 7
            st["rect"] = [round(v, 1) for v in (max(0, x0 - pad), max(0, st["rect"][1] - 3), min(w, x1 + pad), st["rect"][3] + 3)]
        for p in sec["paras"]:
            p["rects"] = [{"page": r["page"], "rect": [round(v, 1) for v in r["rect"]]} for r in p["rects"]]


def sections(pid: str, fresh: bool = False) -> list[dict]:
    """这篇论文的各节（有缓存）。拆不出来时返回整篇一节。"""
    d = library.paper_dir(pid)
    old = library._read(d / FILE, {})
    if not fresh and old.get("v") == VERSION:
        return old["sections"]
    deck = library._read(d / "deck.json", {})
    src, secs = d / "source.pdf", []
    if src.exists():
        fitz = importer._fitz()
        fitz.TOOLS.mupdf_display_errors(False)
        try:
            with fitz.open(src) as doc:
                secs = split_doc(doc, deck.get("toc") or [], library._read(d / "figs.json", []), library._read(d / "words.json", []))
        finally:
            fitz.TOOLS.mupdf_display_errors(True)
    if not secs:        # 扫描件：没有文字层，一页一条
        secs = [{"id": "paper", "num": "", "title": deck.get("title", pid), "level": 1, "parent": "", "page": 1, "appendix": False,
                 "figs": [], "paras": [], "strips": [{"page": p["n"], "rect": [0, 0, p["w"], p["h"]]} for p in deck.get("pages", [])]}]
    if src.exists():
        library._write(d / FILE, {"v": VERSION, "sections": secs})
    return secs


def section_text(sec: dict, limit: int = 24000) -> str:
    """给 AI 看的原文：每段前面标 [P1]、[P2]…，AI 用这个编号说明讲的是哪一段。"""
    out, page = [], None
    for i, p in enumerate(sec["paras"], 1):
        n = p["rects"][0]["page"]
        if n != page:
            out.append(f"(page {n})")
            page = n
        out.append(f"[P{i}] {p['text']}")
    return "\n".join(out)[:limit]


def section_at(secs: list[dict], page: int, y: float | None = None) -> str:
    """某一页（某个高度）属于哪一节：旧的按页提问要归到小节里。"""
    best = None
    for s in secs:
        for st in s["strips"]:
            if st["page"] == page and "fig" not in st and (y is None or st["rect"][1] <= y <= st["rect"][3]):
                return s["id"]
        if s["page"] <= page:
            best = s["id"]
    return best or (secs[0]["id"] if secs else "")
