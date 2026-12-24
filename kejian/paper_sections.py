"""论文分段精读：每一节的 AI 讲解，以及追问的回答怎样并进讲解。

library/<id>/sections.json
  {"v": 1, "secs": {"<小节 id>": {
      "gist": "这一节说了什么", "from": "接着前面的什么", "to": "给后面留下什么",
      "blocks": [{"id": "b1", "h": "小标题", "key": "一句话结论", "p": [1, 2],       # p：讲的是原文第几段（paper_split 的段落编号）
                  "body": [...], "deep": [{"k": "why|whatif|doubt|link", "q", "a"}]}],
      "critique": [{"k": "assume|evidence|missing", "t"}], "check": [{"q", "a"}],
      "terms": [{"en", "zh", "d"}], "ask": ["可以追问的问题"],
      "by", "at"}}}

讲解分三层：gist、h、key 连起来读就是这一节的骨架；body 是细讲；deep、critique、check 是往深处想。
body 按阅读顺序排，公式就在用到它的那句话后面。每一项是其中一种：
  {"t": 文字}   {"id": "f1", "eq": LaTeX, "say": 这个式子在说什么, "where": [{"s": 符号, "d": 意思}]}   {"steps": [...]}
  {"eg": 举例}  {"cmp": {"cols": [...], "rows": [[...]]}}   {"id": "g5", "fig": "5", "t": 看图的哪里}
文字里的公式写成 $…$。
以前的讲解没有 body，只有 "t"，公式和图在 "formulas": [{"id", "tex", "t", "p"}]、"figs": [{"id", "fig", "t"}] 里，照样能看。

小节怎么拆见 paper_split.py。旧的整篇解读（brief.json）里的摘要、引言、方法会先填进对应的小节，不用重新生成。

追问（qa.json）的对话带上 "sec"（小节）和 "note"：AI 回答时同时写一段 1–3 句的补充，并指明它属于讲解的哪一块；
界面把补充显示在那一块下面。同一段对话接着问，补充会被改写，不会越堆越长。
"""
import re
import time
from pathlib import Path

from . import config, library, papers, paper_split

FILE = "sections.json"
MAX_BLOCKS = 14

_LANG = {
    "zh": """Language: the reader is a Chinese student. Write in Simplified Chinese; keep technical terms in English the first time, like 符号距离场（signed distance field, SDF）. "zh" in terms is the Chinese name.""",
    "en": """Language: plain English only, for a student who is not a specialist. Leave "zh" in terms empty.""",
}

_FORMAT = """For each section output one ```json code block, and nothing outside the code blocks:

```json
{
  "section": "<the section id given below>",
  "gist": "1–2 sentences: what this section says (the point itself, not \\"this section introduces…\\")",
  "from": "one sentence: what the paper has established so far, and the gap this section fills",
  "to": "one sentence: what later sections build on this",
  "blocks": [
    {
      "h": "short heading (≤ 14 characters in Chinese, ≤ 7 words in English)",
      "p": [1, 2],
      "key": "one sentence: the conclusion of this block",
      "body": [
        {"t": "a short paragraph; inline math like $\\\\theta_j$"},
        {"eq": "LaTeX of one displayed equation", "say": "in one sentence, what this equation says", "where": [{"s": "\\\\alpha_i", "d": "what this symbol is"}]},
        {"steps": ["**Name of the step**: what happens", "…"]},
        {"eg": "a worked example with concrete numbers"},
        {"cmp": {"cols": ["", "A", "B"], "rows": [["geometry", "…", "…"]]}},
        {"fig": "5", "t": "what to look at in this figure or table, and what to conclude"}
      ],
      "deep": [{"k": "why", "q": "a question a sharp reader would stop at", "a": "the answer, 2–4 sentences"}]
    }
  ],
  "critique": [{"k": "assume", "t": "…"}, {"k": "evidence", "t": "…"}, {"k": "missing", "t": "…"}],
  "check": [{"q": "a question that tests understanding, not memory", "a": "the answer in 1–3 sentences"}],
  "terms": [{"en": "technical term", "zh": "中文名", "d": "one-sentence meaning in this paper"}],
  "ask": ["2–3 short questions a careful reader would ask next about this section"]
}
```"""

_RULES = """Rules:
- The student reads the original on the left and your explanation on the right, side by side. Follow the order of the original, one block per idea; "p" lists the paragraph numbers ([P1], [P2]…) the block explains. Cover every paragraph. A long paragraph with two ideas becomes two blocks.
- Three layers, so the student can stop at any depth. Layer 1: reading only gist + every "h" + every "key" gives the whole argument. "key" is a claim ("anchoring keeps what you see and what you touch in the same place"), never an announcement ("this part describes the coupling"). Layer 2: "body" explains how it works. Layer 3: "deep", "critique", "check".
- "body" is an ordered list; mix the item types, and never write a wall of text. A "t" item is at most 3 sentences with one point. A procedure is "steps", not prose. Two or more things compared on the same aspects are a "cmp" table. Give an "eg" with real numbers where a formula or an abstract rule is hard to picture (say that the numbers are made up if they are not in the paper).
- Explain, do not translate: what is being said, how it works, why it is done this way, what each number means. Be concrete: name the actual modules, inputs, outputs, losses.
- Math. Put an "eq" item exactly where the text needs it: the "t" before it says what we want to compute and why, the "eq" follows, the "t" after it uses the result. Every displayed or important equation of this section appears once. "where" explains every symbol the student has not met in this section yet. In all text fields write symbols as inline LaTeX, $\\\\mathbf{x}$, never as plain text like x_i or f_θ^SDF, and never inside backticks.
- The equations in the extracted text are garbled. Read them from the page images if you have them, otherwise restore the LaTeX from the context; make sure indices, hats, norms and limits are right. Plain KaTeX-compatible LaTeX, no $ inside "eq", no \\\\label. This is JSON: write every backslash twice.
- "deep" is where the student learns to think like a researcher: 1–2 items for a block with a real design decision, none for a plain one. "why": why this and not the obvious alternative. "whatif": what would break if it were removed or changed. "doubt": whether the evidence supports the claim, or which assumption hides here. "link": how another method or an earlier idea solves the same thing. Answer with a mechanism or a number, not with "it improves quality".
- "critique": 2–3 honest remarks on the whole section: "assume" (what it silently relies on), "evidence" (what is and is not shown, and where), "missing" (what is left out). Use [] for a section with nothing to judge. Mark what is your inference rather than the paper's statement.
- "check": 2–3 questions the student can answer only after understanding the section.
- The abstract and the introduction: explain them closely enough that the student does not need a translation.
- "fig": only figures listed for this section; tables are "T1", "T2"; place each next to the block that uses it. "terms": at most 6, only those needed here.
- Do not invent anything; if the paper is unclear, say so."""


def _s(x, n: int) -> str:
    return papers._s(x, n)


def _ps(x, total: int) -> list[int]:
    xs = x if isinstance(x, list) else [x]
    out = []
    for v in xs:
        m = re.search(r"\d+", str(v))
        if m and 1 <= int(m.group(0)) <= max(total, 1) and int(m.group(0)) not in out:
            out.append(int(m.group(0)))
    return sorted(out)


def _title(s: dict) -> str:
    return " ".join(x for x in (s["num"], s["title"]) if x)


def find(pid: str, sid: str) -> dict:
    s = next((x for x in paper_split.sections(pid) if x["id"] == sid), None)
    if s is None:
        raise KeyError(f"没有这一节：{sid}")
    return s


# ================================================================ 读
def _from_brief(pid: str, secs: list[dict]) -> dict:
    """旧的整篇解读 → 按小节的讲解。"""
    b = papers.load_brief(pid)
    if not b:
        return {}
    out = {}
    note = {f["id"]: f["explain"] for f in b.get("figures") or []}
    if b.get("figure"):
        f = b["figure"]
        note[f.get("id", "")] = "\n\n".join(x for x in [f.get("summary", "")] + [f"**{p.get('name', '')}** {p['explain']}" for p in f.get("parts", [])] if x)

    def put(s, texts, formulas=(), gist=""):
        blocks = [{"id": f"b{i}", "h": "", "t": t, "p": []} for i, t in enumerate([t for t in texts if t.strip()][:60], 1)]
        e = out.setdefault(s["id"], {"gist": gist, "blocks": [], "formulas": [], "figs": [], "terms": [], "ask": [], "by": b.get("by", ""),
                                     "at": b.get("at", 0), "old": True})
        for x in blocks:
            x["id"] = f"b{len(e['blocks']) + 1}"
            e["blocks"].append(x)
        e["formulas"] += [{"id": f"f{len(e['formulas']) + i}", "tex": f["tex"], "t": f.get("meaning", ""), "p": []} for i, f in enumerate(formulas, 1)]

    by_name = lambda *names: next((s for s in secs if paper_split._norm(s["title"]) in names), None)  # noqa: E731
    if b.get("abstract") and (s := by_name("abstract")):
        put(s, b["abstract"], gist=b.get("one_line", ""))
    if b.get("introduction") and (s := by_name("introduction")):
        put(s, [p["text"] for p in b["introduction"]])
    for m in b.get("method") or []:
        key = paper_split._norm(paper_split._bare(m.get("section", "")))
        num = re.match(r"\s*(\d+(?:\.\d+)*|[A-Z](?:\.\d+)*)[.\s]", m.get("section", ""))
        s = next((x for x in secs if num and x["num"] == num.group(1)), None) or next((x for x in secs if key and (n := paper_split._norm(x["title"])) and (n == key or (len(key) > 8 and (key in n or n in key)))), None)
        if s is None and m.get("page"):
            s = next((x for x in secs if x["id"] == paper_split.section_at(secs, m["page"])), None)
        if s:
            put(s, re.split(r"\n\s*\n", m["text"]), m.get("formulas") or [])
    for s in secs:
        if s["id"] in out:
            out[s["id"]]["figs"] = [{"id": "g" + f, "fig": f, "t": note[f]} for f in s["figs"] if note.get(f)]
    return out


def explained(pid: str, secs: list[dict] | None = None) -> dict:
    """每一节的讲解：自己的优先，没有就用旧的整篇解读里对应的内容。"""
    secs = secs if secs is not None else paper_split.sections(pid)
    own = library._read(papers.paper_dir(pid) / FILE, {}).get("secs", {})
    return {**_from_brief(pid, secs), **own}


def load(pid: str) -> dict:
    """阅读器要的全部：各节的原文条带、段落位置和讲解。"""
    secs = paper_split.sections(pid)
    slim = [{**{k: v for k, v in s.items() if k != "paras"}, "paras": [p["rects"] for p in s["paras"]],
             "words": sum(len(p["text"].split()) for p in s["paras"])} for s in secs]
    return {"sections": slim, "explain": explained(pid, secs)}


# ================================================================ 提示词
def _figs_for(pid: str, s: dict) -> str:
    figs = [f for f in papers.figures(pid) if (f["id"] if f["kind"] == "figure" else "T" + f["id"]) in s["figs"]]
    return papers._figure_list(figs) if figs else "(none)"


def prompt(pid: str, sids: list[str], language: str | None = None) -> str:
    """讲解一节或几节的提示词。"""
    language = language or config.load_settings().get("language", "zh")
    deck = library._read(papers.paper_dir(pid) / "deck.json", {})
    secs = paper_split.sections(pid)
    todo = [find(pid, x) for x in sids]
    if not todo:
        raise ValueError("没有选小节")
    parts = ["You are helping a student read a research paper closely, section by section.", _LANG.get(language, _LANG["zh"]), _FORMAT, _RULES,
             f"Paper: {deck.get('title', pid)}",
             "The sections of this paper:\n" + "\n".join(f"- {_title(s)}" + ("   ← explain this one" if s in todo else "") for s in secs if not s["appendix"] or s in todo)]
    b = papers.load_brief(pid)
    known = [b.get("one_line", "")] + [f"{k}: {b[k]['summary']}" for k in ("problem", "solution", "framework") if isinstance(b.get(k), dict) and b[k].get("summary")]
    known = "\n".join(x for x in known if x)
    front = secs[0]
    if known:
        parts.append(f"What the paper is about (already explained to the student):\n{known[:3000]}")
    elif front not in todo:
        parts.append("The abstract, for context:\n" + paper_split.section_text(front, 2500))
    asked = _asked(pid, {s["id"] for s in todo})
    if asked:
        parts.append("Questions the student asked about this before; make sure your explanation covers them:\n" + "\n".join(f"- {q}" for q in asked))
    for s in todo:
        parts.append(f"===== section id: {s['id']} =====\n{_title(s)}\n\nFigures and tables of this section:\n{_figs_for(pid, s)}\n\n"
                     f"Original text (extracted from the PDF; equations are garbled):\n{paper_split.section_text(s)}")
    if len(todo) > 1:
        parts.append(f"Write all {len(todo)} sections, one ```json block each, in order. If your reply is cut off, the user will say \"continue\": go on with the sections not finished yet.")
    return "\n\n".join(parts)


def _asked(pid: str, sids: set) -> list[str]:
    from . import qa
    return [x["q"][:200] for t in qa.load("paper", pid) if t.get("sec") in sids for x in t["turns"]][-8:]


def images(pid: str, sid: str, limit: int = 3, math: bool = True) -> list:
    """一键生成时一起发给模型的图：这一节的图表，和有公式的那几块原文（文字层里的公式是乱的，看图才抄得对）。"""
    s, d = find(pid, sid), papers.paper_dir(pid)
    want = {("T" if f["kind"] == "table" else "") + f["id"]: d / f["img"] for f in papers.figures(pid)}
    return [want[f] for f in s["figs"] if f in want and want[f].is_file()][:limit] + (math_images(pid, s) if math else [])


def math_images(pid: str, s: dict, limit: int = 4) -> list:
    """有公式的原文条带，按原样裁成图。放在临时目录，不进课件库。"""
    import tempfile

    import fitz
    spots = []
    for x in s.get("flow") or []:
        if x["k"] == "eq":
            spots.append((x["page"], x["rect"]))
        for r in x.get("r") or []:
            spots += [(r["n"], t["m"]) for t in r["t"] if isinstance(t, dict)]
    src, out = papers.paper_dir(pid) / "source.pdf", []
    if not spots or not src.is_file():
        return out
    hit = [t for t in s["strips"] if not t.get("fig") and any(n == t["page"] and t["rect"][0] - 2 <= (m[0] + m[2]) / 2 <= t["rect"][2] + 2 and t["rect"][1] - 2 <= (m[1] + m[3]) / 2 <= t["rect"][3] + 2 for n, m in spots)]
    folder = Path(tempfile.gettempdir()) / "lecta-math"
    folder.mkdir(exist_ok=True)
    fitz.TOOLS.mupdf_display_errors(False)
    try:
        with fitz.open(src) as doc:
            for i, t in enumerate(hit[:limit], 1):
                f = folder / f"{pid}-{s['id']}-{i}.png"
                doc[t["page"] - 1].get_pixmap(clip=fitz.Rect(*t["rect"]) + (-4, -4, 4, 4), matrix=fitz.Matrix(2.4, 2.4)).save(f)
                out.append(f)
    finally:
        fitz.TOOLS.mupdf_display_errors(True)
    return out


# ================================================================ 保存
DEEP, CRIT = ("why", "whatif", "doubt", "link"), ("assume", "evidence", "missing")


def _texts(x, n: int, each: int) -> list[str]:
    return [_s(v, each) for v in (x if isinstance(x, list) else [x]) if isinstance(v, (str, int, float)) and _s(v, 5)][:n]


def _body(items, seen: dict) -> list[dict]:
    """一块讲解的正文。seen：这一节已经用掉的公式序号和图，编号在整节里不重复。"""
    out = []
    for x in items if isinstance(items, list) else [items]:
        x = {"t": x} if isinstance(x, str) else x
        if not isinstance(x, dict):
            continue
        if eq := _s(x.get("eq") or x.get("tex"), 2000):
            seen["eq"] += 1
            where = [{"s": _s(w.get("s"), 200).strip("$ "), "d": _s(w.get("d"), 600)} for w in x.get("where") or [] if isinstance(w, dict) and w.get("s") and w.get("d")]
            out.append({"id": f"f{seen['eq']}", "eq": eq, "say": _s(x.get("say"), 800), "where": where[:12]})
        elif x.get("steps"):
            out.append({"steps": _texts(x["steps"], 12, 1200)})
        elif x.get("eg"):
            out.append({"eg": _s(x["eg"], 3000)})
        elif isinstance(x.get("cmp"), dict):
            rows = [_texts([c if str(c or "").strip() else "–" for c in r], 5, 400) for r in x["cmp"].get("rows") or [] if isinstance(r, list)]
            cols = [_s(c, 80) for c in x["cmp"].get("cols") or []][:5]
            if cols and rows:
                out.append({"cmp": {"cols": cols, "rows": [(r + [""] * len(cols))[:len(cols)] for r in rows[:10]]}})
        elif x.get("fig"):
            fid = papers._fid(x["fig"])
            if fid and fid not in seen["fig"]:
                seen["fig"].append(fid)
                out.append({"id": "g" + fid, "fig": fid, "t": _s(x.get("t"), 4000)})
            elif _s(x.get("t"), 5):
                out.append({"t": _s(x["t"], 4000)})
        elif t := _s(x.get("t") or x.get("text"), 6000):
            out.append({"t": t})
    return [x for x in out if x.get("steps") != []][:24]


def _pairs(xs, kinds: tuple, n: int) -> list[dict]:
    out = []
    for x in xs if isinstance(xs, list) else []:
        if isinstance(x, dict) and _s(x.get("q"), 5) and _s(x.get("a"), 5):
            out.append({**({"k": x.get("k") if x.get("k") in kinds else kinds[0]} if kinds else {}), "q": _s(x["q"], 400), "a": _s(x["a"], 3000)})
    return out[:n]


def normalize(data: dict, paras: int) -> dict:
    out = {"gist": _s(data.get("gist"), 1200), "from": _s(data.get("from"), 600), "to": _s(data.get("to"), 600),
           "blocks": [], "formulas": [], "figs": [], "critique": [], "check": _pairs(data.get("check"), (), 4), "terms": [], "ask": []}
    seen = {"eq": 0, "fig": []}
    for b in data.get("blocks") or []:
        b = {"t": b} if isinstance(b, str) else b
        if not isinstance(b, dict):
            continue
        head = {"id": f"b{len(out['blocks']) + 1}", "h": _s(b.get("h"), 80), "p": _ps(b.get("p"), paras)}
        key = _s(b.get("key"), 600)
        body = _body(b["body"], seen) if b.get("body") else []
        if body or key:
            out["blocks"].append({**head, "key": key, "body": body, "deep": _pairs(b.get("deep"), DEEP, 4)})
        elif _s(b.get("t") or b.get("text"), 10):
            out["blocks"].append({**head, "t": _s(b.get("t") or b.get("text"), 6000)})
    for c in data.get("critique") or []:
        c = {"t": c} if isinstance(c, str) else c
        if isinstance(c, dict) and _s(c.get("t"), 5):
            out["critique"].append({"k": c.get("k") if c.get("k") in CRIT else "evidence", "t": _s(c["t"], 1500)})
    out["critique"] = out["critique"][:5]
    for f in data.get("formulas") or []:
        if isinstance(f, dict) and f.get("tex"):
            seen["eq"] += 1
            out["formulas"].append({"id": f"f{seen['eq']}", "tex": _s(f["tex"], 2000), "t": _s(f.get("t") or f.get("meaning"), 3000), "p": _ps(f.get("p"), paras)})
    for f in data.get("figures") or data.get("figs") or []:
        fid = papers._fid(f.get("id")) if isinstance(f, dict) else ""
        if fid and _s(f.get("t") or f.get("explain"), 10) and fid not in seen["fig"]:
            seen["fig"].append(fid)
            out["figs"].append({"id": "g" + fid, "fig": fid, "t": _s(f.get("t") or f.get("explain"), 4000)})
    for t in data.get("terms") or []:
        if isinstance(t, dict) and t.get("en"):
            out["terms"].append({"en": _s(t["en"], 120), "zh": _s(t.get("zh"), 80), "d": _s(t.get("d"), 500)})
    out["ask"] = [_s(q, 200) for q in data.get("ask") or [] if isinstance(q, str) and q.strip()][:4]
    out["blocks"], out["formulas"], out["terms"] = out["blocks"][:MAX_BLOCKS], out["formulas"][:12], out["terms"][:10]
    return out


def save(pid: str, text: str, by: str = "", only: str | None = None) -> dict:
    """保存 AI 的回复（一个或几个 ```json 代码块）。only：这次只讲一节时，AI 写错或漏写编号也认。
    返回 {"saved": [小节 id], "explain": 全部讲解}。"""
    d = papers.paper_dir(pid)
    secs = {s["id"]: s for s in paper_split.sections(pid)}
    objs = []
    for o in papers._dicts(text):
        objs += [x for x in o["sections"] if isinstance(x, dict)] if isinstance(o.get("sections"), list) else [o]
    got = {}
    for o in objs:
        sid = str(o.get("section") or o.get("id") or "").strip()
        if sid not in secs:
            key = paper_split._norm(paper_split._bare(sid))
            sid = next((k for k, s in secs.items() if key and key in (paper_split._norm(s["title"]), paper_split._norm(k))), only if len(objs) == 1 else None)
        if sid:
            e = normalize(o, len(secs[sid]["paras"]))
            if e["blocks"] or e["gist"]:
                got[sid] = {**e, "by": by, "at": round(time.time(), 3)}
    if not got:
        raise ValueError("没有在回复里找到这一节的讲解。请确认复制了 AI 的完整回复（```json 代码块）。")
    with library._lock:
        data = library._read(d / FILE, {})
        data.update(v=1, secs={**data.get("secs", {}), **got})
        library._write(d / FILE, data)
    return {"saved": list(got), "explain": explained(pid)}


# ================================================================ 追问 → 补充
NOTE_MARK = "---NOTE---"


def spots(e: dict | None) -> list[dict]:
    """讲解里能挂补充的地方，按显示顺序：每一块，和块里的公式、图。[{id, head, text}]"""
    out = []
    for b in (e or {}).get("blocks", []):
        rest = []
        lines = [b.get("key", ""), b.get("t", "")]
        for x in b.get("body") or []:
            if x.get("eq"):
                rest.append({"id": x["id"], "head": x["eq"][:40], "text": f"{x['eq']} — {x['say']} " + "; ".join(f"{w['s']}: {w['d']}" for w in x["where"])})
            elif x.get("fig"):
                rest.append({"id": x["id"], "head": x["t"][:40] or x["fig"], "text": f"Figure {x['fig']}: {x['t']}"})
            elif x.get("cmp"):
                lines += [" | ".join(r) for r in [x["cmp"]["cols"]] + x["cmp"]["rows"]]
            else:
                lines.append(x.get("t") or x.get("eg") or "\n".join(f"- {s}" for s in x["steps"]))
        lines += [f"Q: {d['q']} A: {d['a']}" for d in b.get("deep") or []]
        text = "\n".join(x for x in lines if x)
        out += [{"id": b["id"], "head": (b["h"] or text)[:40], "text": (b["h"] + ": " if b["h"] else "") + text}] + rest
    out += [{"id": x["id"], "head": x["tex"][:40], "text": f"{x['tex']} — {x['t']}"} for x in (e or {}).get("formulas", [])]
    return out + [{"id": x["id"], "head": x["t"][:40], "text": f"Figure {x['fig']}: {x['t']}"} for x in (e or {}).get("figs", [])]


def ask_context(pid: str, sid: str) -> list[str]:
    """提问时带上的材料：这一节的原文和讲解（每一块带编号）。"""
    s = find(pid, sid)
    deck = library._read(papers.paper_dir(pid) / "deck.json", {})
    out = [f"I am reading the paper \"{deck.get('title', pid)}\", section \"{_title(s)}\"."]
    b = papers.load_brief(pid)
    known = [b.get("one_line", "")] + [b[k]["summary"] for k in ("problem", "solution") if isinstance(b.get(k), dict) and b[k].get("summary")]
    if any(known):
        out.append("What the paper is about:\n\"\"\"" + "\n".join(x for x in known if x)[:2000] + "\"\"\"")
    out.append("The original text of this section:\n\"\"\"" + paper_split.section_text(s, 14000) + "\"\"\"")
    figs = _figs_for(pid, s)
    if figs != "(none)":
        out.append("Figures and tables of this section:\n" + figs)
    e = explained(pid).get(sid)
    if e:
        lines = [f"[top] {e['gist']}"] + [f"[{x['id']}] {x['text']}" for x in spots(e)]
        out.append("The explanation of this section that I see next to the original (each part has an id):\n\"\"\"" + "\n".join(lines)[:14000] + "\"\"\"")
    return out


def note_rule(pid: str, sid: str, old: dict | None, language: str) -> str:
    """让 AI 在回答后面再写一段补充。"""
    ids = ["top"] + part_ids(pid, sid)
    lang = "Simplified Chinese" if language == "zh" else "English"
    return f"""After your answer, add a line containing exactly {NOTE_MARK} and then a short note that will be inserted into the explanation itself, so that a reader who never saw this conversation understands the point:
at: <the id of the part this belongs under; one of: {', '.join(ids)}>
title: <what it clears up, ≤ 16 characters in Chinese or ≤ 8 words in English>
note: <1–3 sentences in {lang}, math as $LaTeX$: only the new insight. Do not write "you asked"; do not repeat the explanation already there>""" + (
        f"\nThis conversation already has a note (at: {old.get('at', 'top')}; title: {old.get('title', '')}; note: {old.get('text', '')}). "
        "Write the improved version that covers the whole conversation; it replaces the old one." if old else "")


def split_reply(text: str, sid_parts: list[str]) -> tuple[str, dict | None]:
    """AI 的回复 → (回答, 补充)。AI 没按格式写时用回答的第一段当补充。"""
    text = str(text or "").strip()
    m = re.search(r"\n?\s*(?:\*\*)?-{2,}\s*NOTE\s*-{2,}(?:\*\*)?\s*\n?", text, re.I)
    answer, tail = (text[:m.start()].strip(), text[m.end():].strip()) if m else (text, "")
    get = lambda k: (x.group(1).strip() if (x := re.search(rf"(?im)^\W*{k}\W*[:：]\s*(.+)$", tail)) else "")  # noqa: E731
    at = re.sub(r"[^a-z0-9]", "", get("at").lower().split(" ")[0]) if get("at") else ""
    at = next((p for p in sid_parts if p.lower() == at), "top" if at == "top" else "")
    n = re.search(r"(?ims)^\W*note\W*[:：]\s*(.+)$", tail)
    body = re.sub(r"\n{2,}", "\n", n.group(1)).strip().strip("`").strip() if n else ""
    if not answer and body:
        answer = body
    if not body:
        words = re.sub(r"(?ms)^```.*?(?:^```\s*$|\Z)", "", answer)          # 示意图和代码不进讲解
        first = next((x.strip() for x in re.split(r"\n\s*\n|\n(?=\s*[-*•])", words) if x.strip()), "")
        sents = re.findall(r".+?(?:[。！？!?]|\.(?=\s|$)|$)", first, re.S)
        body = "".join(sents[:3]).strip()
    if not body:
        return answer, None
    return answer, {"at": at or "", "title": get("title")[:80].strip("*\"“”"), "text": body[:1500]}


def part_ids(pid: str, sid: str) -> list[str]:
    return [x["id"] for x in spots(explained(pid).get(sid))]


def head_of(pid: str, sid: str, part: str) -> str:
    """补充挂在哪一块上：记下那一块的开头，重新生成讲解后编号变了就不会挂错。"""
    return next((x["head"] for x in spots(explained(pid).get(sid)) if x["id"] == part), "")


# ================================================================ 导出
def export_lines(pid: str) -> list[str]:
    """分段讲解和补充写成 Markdown（export 用）。"""
    from . import qa
    secs, ex = paper_split.sections(pid), explained(pid)
    notes: dict[str, list] = {}
    for t in qa.load("paper", pid):
        if t.get("sec") and (t.get("note") or {}).get("on", True) and t.get("note"):
            notes.setdefault(t["sec"], []).append(t)
    out = []
    for s in secs:
        e = ex.get(s["id"])
        if not e and s["id"] not in notes:
            continue
        out += [f"### {_title(s)} (`{s['id']}`)", ""] + ([f"**{e['gist']}**", ""] if e and e["gist"] else [])
        for b in (e["blocks"] if e else []):
            if not b.get("body"):
                out += [(f"**{b['h']}** " if b["h"] else "") + (b.get("t") or b.get("key", "")), ""]
                continue
            out += [f"#### {b['h']}", ""] + ([f"**{b['key']}**", ""] if b["key"] else [])
            for x in b["body"]:
                if x.get("eq"):
                    out += ["$$", x["eq"], "$$", ""] + ([x["say"], ""] if x["say"] else []) + [f"- ${w['s']}$：{w['d']}" for w in x["where"]] + [""]
                elif x.get("steps"):
                    out += [f"{i}. {s}" for i, s in enumerate(x["steps"], 1)] + [""]
                elif x.get("cmp"):
                    rows = [x["cmp"]["cols"], ["---"] * len(x["cmp"]["cols"])] + x["cmp"]["rows"]
                    out += ["| " + " | ".join(c.replace("|", "\\|") for c in r) + " |" for r in rows] + [""]
                elif x.get("fig"):
                    out += [f"（{'表' if x['fig'][0] == 'T' else '图'} {x['fig'].lstrip('T')}）{x['t']}", ""]
                else:
                    out += [x.get("t") or "> " + x["eg"], ""]
            for d in b.get("deep") or []:
                out += [f"- **{d['q']}** {d['a']}"]
            out.append("")
        for x in (e["formulas"] if e else []):
            out += [f"- ${x['tex']}$：{x['t']}"]
        for x in (e.get("critique") or [] if e else []):
            out += [f"- 批判地读：{x['t']}"]
        for t in notes.get(s["id"], []):
            out += [f"- 补充（来自追问）**{t['note'].get('title', '')}** {t['note']['text']}"]
        out.append("")
    return out
