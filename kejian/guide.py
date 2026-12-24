"""课件导读与总结：读课件之前先看“这份课件讲什么、分几个板块”，读完再看一页总结巩固记忆。

library/<id>/guide.json（v 2）
  {
    "intro": {"title", "about",
              "modules": [{"en", "zh", "pages": [a, b], "what", "items": [{"en", "zh", "does"}], "why"}]},
    "summary": {"tldr",
                "sections": [{"en", "zh", "pages": [a, b], "why",
                              "groups": [{"h", "points": [{"term", "zh", "text", "tr", "mark"}]}]}],
                "compare": [{"title", "a", "b", "rows": [[维度, A, B]]}],
                "exam": [{"en", "zh", "page", "level": "must" | "often"}]},
    "v": 2, "lang", "by", "at"
  }

总结里的文字可以带行内标记（网页里用不同颜色显示）：
  [[术语]] 专业术语 · ==重点== 关键结论 · !!考点!! 容易考 · ??易错?? 容易混淆或写错 · `公式 / 代码`
point.mark 给整条打标签："key" 重点、"exam" 考点、"trap" 易错。

语言：zh 模式下专业名词、它们的定义和考点用英文写，并附中文翻译；其余叙述用中文。en 模式全英文，中文字段为空。
"""
import json
import re
import time

from . import config, library, manual, quiz, userdata

BY = "网页版 AI"
FILE = "guide.json"
PAGE_CHARS = 700
MARKS = ("key", "exam", "trap")

_LANG = {
    "zh": """语言规则（很重要）：
- 专业名词（term）用英文原词，zh 写中文译名；术语的定义（text）用英文写，tr 写中文翻译。
- 考试常考的内容（exam.en）用英文写，zh 写中文翻译。
- 其他通用的叙述（about、what、does、why、普通要点、tldr、对比表）用简体中文写；句子里的专业名词保留英文原词，不要硬翻。
- 板块和小节标题同时给英文（en）和中文（zh）。""",
    "en": """Language: write everything in clear, simple English. Leave every Chinese field ("zh", "tr") as an empty string.""",
}

_FORMAT = """输出格式：只输出一个 ```json 代码块，代码块外不要写任何文字。

```json
{
  "intro": {
    "title": "这份课件的主题（一句话，≤ 20 字，可带英文核心术语）",
    "about": "2–3 句：这份课件讲的是什么、要解决什么问题、各板块按什么思路串起来",
    "modules": [{
      "en": "Module title in English", "zh": "中文板块名", "pages": [起始页, 结束页],
      "what": "这个板块讲什么（一句话）",
      "items": [{"en": "Concept or mechanism", "zh": "中文译名", "does": "它是什么 / 做什么用（一句话，≤ 35 字）"}],
      "why": "这些内容是做什么的：解决什么问题、在整份课件里起什么作用（一句话）"
    }]
  },
  "summary": {
    "tldr": "整份课件的核心结论，1–2 句，可用行内标记",
    "sections": [{
      "en": "Section title", "zh": "中文小节名", "pages": [起始页, 结束页],
      "why": "这一部分解决什么问题（一句话）",
      "groups": [{
        "h": "小标题（英文术语 + 中文，如 “Send modes 发送模式”）",
        "points": [
          {"term": "Term", "zh": "中文译名", "text": "English definition, one sentence", "tr": "中文翻译", "mark": "exam"},
          {"text": "普通要点：中文一句话，可带 ==重点==、!!考点!!、??易错??、[[术语]]、`代码` 标记", "mark": ""}
        ]
      }]
    }],
    "compare": [{"title": "A vs B", "a": "A", "b": "B", "rows": [["维度（如：返回时机）", "A 的情况", "B 的情况"]]}],
    "exam": [{"en": "Exam point written in English", "zh": "中文翻译", "page": 页码, "level": "must"}]
  }
}
```"""

_BRIEF = """你是一位讲课干练的大学课程助教。学生要精读下面这份课件（每页已经有讲解卡片）。
请为整份课件写两页文字：
1. 导读页（intro）：放在课件最前面。讲清这份课件讲的是什么、分成几个板块；每个板块讲什么、包含哪些概念或机制（各自是什么、做什么用）、这些内容整体是做什么的。不写“学完你能……”之类的学习目标。
2. 总结页（summary）：放在课件最后，像一份考前速查表（cheat sheet）：简洁、全面地把知识点按板块总结出来，用颜色标记出重点、考点和易错点。

{lang}

导读要求：
- modules 按课件顺序分 3–7 个板块，pages 写板块覆盖的页码范围，所有板块连起来覆盖整份课件（封面、目录页并入第一个板块）。
- 每个板块的 items 列 2–6 个最主要的概念或机制，does 一句话说它是什么、做什么用。

总结要求（最重要）：
- sections 与导读的板块一一对应；每个 section 分 1–4 个 groups（小标题），每组 2–6 条 points。全文要覆盖课件的全部知识点，但每条只写一句。
- 定义类要点写成 {{"term", "zh", "text"(英文定义), "tr"(中文翻译)}}；其余要点只写 text（中文，专业名词保留英文）。
- 行内标记，只标真正关键的几个词，不要满篇都是：
  [[术语]] 专业术语；==重点== 必须记住的结论；!!考点!! 考试常考；??易错?? 容易混淆或写错；`公式 / 代码 / 函数名`。
- mark 给整条要点打标签：课件或讲解里提示常考的写 "exam"；容易混淆、常见错误写 "trap"；核心结论写 "key"；其他留空字符串。每组最多 2 条带标签。
- compare：2–5 张最容易混淆的对比表，每张 2–5 行，每行 [维度, A, B]，单元格简短（≤ 20 字）。没有就写空数组。
- exam：5–10 条考试最可能考的内容（定义、对比、步骤、函数、优缺点），写成能直接背的一句话；level 用 "must"（必考）或 "often"（常考）。课件里的考点提示优先。
- 依据课件和讲解，不要编造课件之外的事实；每句话都要有信息量，不写“本课件介绍了”“非常重要”“总之”这类空话。"""


def _clip(t: str, n: int = PAGE_CHARS) -> str:
    t = re.sub(r"\s+", " ", t or "").strip()
    return t if len(t) <= n else t[:n] + "…"


def build_prompt(deck_id: str, language: str | None = None) -> str:
    language = language or config.load_settings().get("language", "zh")
    lang = language if language in _LANG else "zh"
    d = library.deck_dir(deck_id)
    deck = library._read(d / "deck.json", {})
    notes = library.load_notes(d)
    course = next((c for c in userdata.list_courses() if c["id"] == deck.get("course")), None)
    out = [_BRIEF.format(lang=_LANG[lang]), ""]
    out.append(f"课件：{deck.get('title', deck_id)}（共 {len(deck.get('pages', []))} 页）")
    if course:
        out.append(f"课程：{course.get('name', '')}" + (f"（{course['code']}）" if course.get("code") else ""))
    out.append("")
    for p in deck.get("pages", []):
        n = p["n"]
        note = notes.get(str(n))
        out.append(f"===== 第 {n} 页 · {p.get('title') or '（无标题）'} =====")
        if note:
            if note.get("t"):
                out.append(f"标题：{note['t']}")
            if note.get("s"):
                out.append(f"核心：{note['s']}")
            out += [f"- {x.strip()}" for x in note.get("p", []) if x.strip()]
            if note.get("x"):
                out.append(f"难点：{note['x']}")
            if note.get("k"):
                out.append("术语：" + "；".join(f"{k[0]} = {k[1]}" for k in note["k"] if k))
            if note.get("tip"):
                out.append(f"考点：{note['tip']}")
            out += [f"补充（{a['h']}）：{_clip(a['md'])}" for a in library.clean_adds(note.get("add")) if "```" not in a["md"]]
        else:
            out.append(_clip(p.get("text")) or "（本页没有可提取的文字）")
        out.append("")
    out.append(_FORMAT)
    return "\n".join(out)


# ---------------------------------------------------------------- 解析
def _s(v, n: int = 600) -> str:
    return re.sub(r"[ \t]+", " ", str(v or "")).strip()[:n]


def _pages(v, total: int) -> list[int]:
    nums = [int(x) for x in re.findall(r"\d+", json.dumps(v) if not isinstance(v, str) else v)][:2]
    nums = [n for n in nums if 1 <= n <= total]
    if not nums:
        return []
    a, b = nums[0], nums[-1]
    return [min(a, b), max(a, b)]


def _page(v, total: int) -> int | None:
    p = _pages(v, total)
    return p[0] if p else None


def _strs(v, n: int = 12, size: int = 300) -> list[str]:
    if isinstance(v, str):
        v = [x for x in re.split(r"\n+", v)]
    return [s for s in (_s(x, size) for x in (v or []) if isinstance(x, (str, int, float))) if s][:n]


def _objs(v, n: int) -> list[dict]:
    return [x for x in (v or []) if isinstance(x, dict)][:n] if isinstance(v, list) else []


def _mark(v) -> str:
    v = str(v or "").strip().lower()
    return {"考点": "exam", "必考": "exam", "易错": "trap", "重点": "key", "important": "key", "warning": "trap"}.get(v, v) if v else ""


def _point(x) -> dict | None:
    if isinstance(x, str):
        x = {"text": x}
    if not isinstance(x, dict):
        return None
    p = {"term": _s(x.get("term") or x.get("en"), 80), "zh": _s(x.get("zh") or x.get("term_zh"), 60),
         "text": _s(x.get("text") or x.get("def") or x.get("definition") or x.get("point"), 500),
         "tr": _s(x.get("tr") or x.get("def_zh") or x.get("translation"), 400), "mark": _mark(x.get("mark") or x.get("tag"))}
    if p["mark"] not in MARKS:
        p["mark"] = ""
    return p if p["text"] or p["term"] else None


def normalize(data: dict, total: int, by: str = BY, lang: str = "zh") -> dict:
    """把 AI 的回复整理成固定结构；字段名写错一点（title_en / definition / translation…）也认。"""
    if not isinstance(data, dict):
        raise ValueError("回复不是一个 JSON 对象")
    it = data.get("intro") or data.get("overview") or {}
    sm = data.get("summary") or data.get("recap") or {}
    if not isinstance(it, dict) or not isinstance(sm, dict):
        raise ValueError("intro / summary 应该是对象")

    def head(x):
        return {"en": _s(x.get("en") or x.get("title_en") or x.get("title"), 120), "zh": _s(x.get("zh") or x.get("title_zh"), 60),
                "pages": _pages(x.get("pages") or x.get("page") or x.get("range"), total)}

    modules = []
    for x in _objs(it.get("modules") or it.get("roadmap") or it.get("sections"), 10):
        m = head(x)
        m["what"] = _s(x.get("what") or x.get("gist") or x.get("summary"), 300)
        m["items"] = [i for i in ({"en": _s(y.get("en") or y.get("name") or y.get("term"), 80), "zh": _s(y.get("zh"), 60),
                                   "does": _s(y.get("does") or y.get("desc") or y.get("what"), 200)}
                                  for y in _objs(x.get("items") or x.get("concepts"), 8)) if i["en"] or i["zh"]]
        m["why"] = _s(x.get("why") or x.get("purpose"), 300)
        if m["en"] or m["zh"]:
            modules.append(m)
    sections = []
    for x in _objs(sm.get("sections"), 10):
        s = head(x)
        s["why"] = _s(x.get("why") or x.get("motivation"), 300)
        groups = []
        raw = x.get("groups")
        if not isinstance(raw, list):                       # 没分组：整节当作一组
            raw = [{"h": "", "points": x.get("points") or []}]
        for g in raw[:6]:
            if not isinstance(g, dict):
                continue
            pts = [p for p in (_point(y) for y in (g.get("points") or [])[:10]) if p]
            if pts:
                groups.append({"h": _s(g.get("h") or g.get("title"), 80), "points": pts})
        s["groups"] = groups
        if (s["en"] or s["zh"]) and groups:
            sections.append(s)
    compare = []
    for x in _objs(sm.get("compare"), 8):
        rows = [[_s(c, 120) for c in (r + ["", "", ""])[:3]] for r in (x.get("rows") or []) if isinstance(r, list) and r][:8]
        c = {"title": _s(x.get("title"), 80), "a": _s(x.get("a"), 60), "b": _s(x.get("b"), 60), "rows": rows}
        if c["a"] and c["b"] and rows:
            compare.append(c)
    exam = []
    for x in (sm.get("exam") or sm.get("exam_points") or [])[:14]:
        if isinstance(x, str):
            x = {"en": x}
        if isinstance(x, dict):
            lv = str(x.get("level") or "").lower()
            e = {"en": _s(x.get("en") or x.get("point") or x.get("text"), 400), "zh": _s(x.get("zh") or x.get("translation"), 300),
                 "page": _page(x.get("page"), total), "level": "must" if lv in ("must", "必考", "high") else "often"}
            if e["en"] or e["zh"]:
                exam.append(e)
    intro = {"title": _s(it.get("title"), 80), "about": _s(it.get("about") or it.get("hook"), 800), "modules": modules}
    summary = {"tldr": _s(sm.get("tldr") or sm.get("overview"), 600), "sections": sections, "compare": compare, "exam": exam}
    if not (intro["about"] or modules) and not (sections or summary["tldr"]):
        raise ValueError("回复里没有导读或总结的内容")
    return {"intro": intro, "summary": summary, "v": 2, "lang": lang, "by": by, "at": int(time.time())}


def parse_reply(text: str, total: int, by: str = BY, lang: str = "zh") -> dict:
    for chunk in reversed(manual._candidates(text or "")):
        s = chunk.strip()
        try:
            data = json.loads(s)
        except ValueError:
            i, j = s.find("{"), s.rfind("}")
            if i < 0 or j <= i:
                continue
            try:
                data = json.loads(s[i:j + 1])
            except ValueError:
                continue
        if isinstance(data, dict) and ("intro" in data or "summary" in data or "overview" in data):
            return normalize(data, total, by, lang)
    raise ValueError("没有在回复里找到导读和总结。请确认复制了 AI 的完整回复（包括 ```json 代码块）。")


# ---------------------------------------------------------------- 读写
def load(deck_id: str) -> dict:
    return library._read(library.deck_dir(deck_id) / FILE, {})


def save_reply(deck_id: str, text: str, by: str = BY) -> dict:
    d = library.deck_dir(deck_id)
    if library.is_readonly(d):
        raise ValueError("示例课件是只读的")
    deck = library._read(d / "deck.json", {})
    g = parse_reply(text, len(deck.get("pages", [])), by, config.load_settings().get("language", "zh"))
    library._write(d / FILE, g)
    return g


def delete(deck_id: str):
    d = library.deck_dir(deck_id)
    if library.is_readonly(d):
        raise PermissionError("示例课件是只读的")
    (d / FILE).unlink(missing_ok=True)


def next_steps(deck_id: str) -> dict:
    """总结页底部的“接下来”：出自这份课件的题库，同一门课的其他课件（按课程顺序，标出下一份）。"""
    d = library.deck_dir(deck_id)
    course = library._read(d / "deck.json", {}).get("course")
    quizzes = [{"id": z["id"], "title": z["title"], "count": z["count"], "stats": z["stats"]}
               for z in quiz.list_quizzes() if any(c.get("deck") == deck_id for c in z["chapters"])]
    decks = []
    if course:
        decks = [x for x in library.list_decks() if x.get("course") == course and not x.get("example")]
        decks.sort(key=lambda x: (x.get("order") is None, x.get("order") or 0, x["title"]))
    ids = [x["id"] for x in decks]
    nxt = ids[ids.index(deck_id) + 1] if deck_id in ids and ids.index(deck_id) + 1 < len(ids) else None
    return {"quizzes": quizzes,
            "decks": [{"id": x["id"], "title": x["title"], "pages": x["pages"], "noted": x.get("noted", 0),
                       "next": x["id"] == nxt} for x in decks if x["id"] != deck_id],
            "course": course}


def _plain(t: str) -> str:
    """行内标记换成 Markdown：[[x]] / ==x== / !!x!! → **x**，??x?? → *x*；`代码` 里的符号原样保留。"""
    def conv(part: str) -> str:
        part = re.sub(r"\[\[(.+?)\]\]|==(.+?)==|!!(.+?)!!", lambda m: f"**{m.group(1) or m.group(2) or m.group(3)}**", part)
        return re.sub(r"\?\?(.+?)\?\?", r"*\1*", part)
    return "".join(x if i % 2 else conv(x) for i, x in enumerate(re.split(r"(`[^`]+`)", t or "")))


def export_lines(g: dict) -> list[str]:
    """export 课件时附上的导读和总结（Markdown）。"""
    if not g:
        return []
    it, sm = g.get("intro") or {}, g.get("summary") or {}
    rng = lambda p: f"（第 {p[0]}–{p[1]} 页）" if len(p or []) == 2 else ""  # noqa: E731
    tag = {"exam": " 〔考点〕", "trap": " 〔易错〕", "key": " 〔重点〕"}
    lines = ["## 导读", ""]
    if it.get("title"):
        lines += [f"**{it['title']}**", ""]
    if it.get("about"):
        lines += [it["about"], ""]
    for i, m in enumerate(it.get("modules", []), 1):
        lines += [f"### {i}. {m['en']} {m['zh']}{rng(m['pages'])}", "", m.get("what", "")]
        lines += [f"- {x['en']} {x['zh']}：{x['does']}" for x in m.get("items", [])]
        if m.get("why"):
            lines.append(f"- 用途：{m['why']}")
        lines.append("")
    lines += ["## 总结", ""]
    if sm.get("tldr"):
        lines += [_plain(sm["tldr"]), ""]
    for i, s in enumerate(sm.get("sections", []), 1):
        lines += [f"### {i:02d}. {s['en']} {s['zh']}{rng(s['pages'])}", ""]
        if s.get("why"):
            lines += [f"用途：{s['why']}", ""]
        for grp in s.get("groups", []):
            if grp.get("h"):
                lines.append(f"**{grp['h']}**")
            for p in grp["points"]:
                head = f"**{p['term']}**" + (f"（{p['zh']}）" if p.get("zh") else "") + " — " if p.get("term") else ""
                lines.append(f"- {head}{_plain(p['text'])}" + (f" {p['tr']}" if p.get("tr") else "") + tag.get(p.get("mark"), ""))
            lines.append("")
    for c in sm.get("compare", []):
        lines += [f"### {c.get('title') or c['a'] + ' vs ' + c['b']}", "", f"| | {c['a']} | {c['b']} |", "|---|---|---|"]
        lines += [f"| {r[0]} | {r[1]} | {r[2]} |" for r in c["rows"]] + [""]
    if sm.get("exam"):
        lines += ["### 考点", ""] + [f"- [{'必考' if e['level'] == 'must' else '常考'}] {e['en']} {e['zh']}" for e in sm["exam"]] + [""]
    return lines
