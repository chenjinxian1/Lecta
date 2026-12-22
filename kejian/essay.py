"""大题（简答、论述、情景分析）：没有选项，按采分点练。

一道大题的格式（放在题库 JSON 的 questions 里，和选择题、填空题可以混在一套里）：
{
  "n": 1, "chapter": "1", "q": "英文题干", "q_zh": "中文题干",
  "marks": 10,                       # 整题几分，不写就把采分点的分加起来
  "kind": "compare",                 # 题型，见 KINDS，网页用它说明这类题怎么写
  "points": [{                       # 采分点，按答题顺序
     "t": "Ingroup favoritism", "zh": "内群体偏好",
     "en": "考试时可以写的英文句子", "why": "中文讲解",
     "page": 7, "marks": 2,
     "keys": ["better than other people"]    # 答案里出现其中一个，就先替学生勾上这一条
  }],
  "frame": ["第一段：下定义", "第二段：……"],     # 答题结构
  "model": "参考答案，句子后面写 [1] 表示对应第 1 个采分点", "model_zh": "",
  "pitfalls": ["容易丢分的地方"],
  "exp_zh": "这题在考什么", "terms": [...]
}

不判分：学生对照采分点，自己说“会了”或“还要再练”。这两个答案存成 opts 的第 0、1 项（OPTS），
统计、错题本、复习任务和手机离线就和选择题用同一套代码。
"""
import re

OPTS = ["(can answer)", "(practise again)"]
KINDS = ("explain", "compare", "apply", "discuss", "process", "design", "calculate", "list")
MAX_POINTS = 12
TEXT = 20000             # 学生写的答案最多存多少字


def is_essay(q) -> bool:
    return isinstance(q, dict) and isinstance(q.get("points"), list) and bool(q["points"])


def _s(v, n: int = 4000) -> str:
    return str(v).strip()[:n] if isinstance(v, (str, int, float)) and not isinstance(v, bool) else ""


def _strs(v, n: int, size: int = 600) -> list[str]:
    if isinstance(v, str):
        v = re.split(r"\n+", v)
    return [x for x in (_s(x, size) for x in (v if isinstance(v, list) else [])) if x][:n]


def _marks(v):
    try:
        m = round(float(v), 1)
    except (TypeError, ValueError):
        return None
    return (int(m) if m == int(m) else m) if 0 < m <= 100 else None


def _point(p) -> tuple[dict, str | None]:
    if isinstance(p, str):
        p = {"t": p}
    if not isinstance(p, dict):
        return {}, "采分点必须是对象"
    out = {"t": _s(p.get("t") or p.get("zh") or p.get("en"), 200)}
    if not out["t"]:
        return {}, "采分点缺少名字 t"
    for k in ("zh", "en", "why"):
        if _s(p.get(k)):
            out[k] = _s(p[k], 200 if k == "zh" else 4000)
    if p.get("page"):
        try:
            out["page"] = int(p["page"])
        except (TypeError, ValueError):
            return {}, "采分点的 page 必须是整数"
    if _marks(p.get("marks")):
        out["marks"] = _marks(p["marks"])
    if _strs(p.get("keys"), 8, 80):
        out["keys"] = _strs(p["keys"], 8, 80)
    return out, None


def normalize(q: dict) -> tuple[dict, str | None]:
    """检查一道大题，返回 (规范化后要并进题目的字段, 错误)。"""
    raw = q.get("points")
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_POINTS:
        return {}, f"points 需要 1–{MAX_POINTS} 个采分点"
    points = []
    for i, p in enumerate(raw, 1):
        p, err = _point(p)
        if err:
            return {}, f"采分点 {i}：{err}"
        points.append(p)
    out = {"points": points, "opts": list(OPTS), "ans": 0}
    marks = _marks(q.get("marks")) or (_marks(sum(p["marks"] for p in points)) if all("marks" in p for p in points) else None)
    if marks:
        out["marks"] = marks
    if q.get("kind") in KINDS:
        out["kind"] = q["kind"]
    for k, n in (("frame", 8), ("pitfalls", 6)):
        if _strs(q.get(k), n):
            out[k] = _strs(q[k], n)
    for k in ("model", "model_zh"):
        if _s(q.get(k), 8000):
            out[k] = _s(q[k], 8000)
    if not q.get("page"):                 # 整题的页码：第一个有页码的采分点
        page = next((p["page"] for p in points if p.get("page")), None)
        if page:
            out["page"] = page
    return out, None


def pages_of(q: dict) -> list[int]:
    """一道题出自哪几页：题目自己的页码 + 每个采分点的页码（按先后，不重复）。"""
    ps = [q.get("page")] + [p.get("page") for p in q.get("points") or [] if isinstance(p, dict)]
    return list(dict.fromkeys(p for p in ps if isinstance(p, int) and p > 0))


def texts(q: dict) -> list[str]:
    """题目里除了题干还有哪些文字：搜索和“这个词还出现在哪些题里”用。"""
    if is_essay(q):
        return [t for p in q["points"] for t in (p.get("t"), p.get("en"), p.get("zh")) if t]
    opts = q.get("opts") or []
    return [str(o) for o in (opts[:1] if q.get("blanks") else opts)]          # 填空题的第二项只是占位


def missed(q: dict, rec: dict | None) -> list[int]:
    """上一次作答漏掉的采分点（下标）。没有勾选记录就是空的。"""
    rec = rec or {}
    hit = rec.get("hit") if isinstance(rec.get("hit"), list) else (rec.get("prev") or {}).get("hit")
    return [i for i in range(len(q.get("points") or [])) if i not in hit] if isinstance(hit, list) else []


def markdown(q: dict, rec: dict | None) -> list[str]:
    """导出成 Markdown：采分点、结构、参考答案，以及学生写的答案和漏掉的点。"""
    rec, miss = rec or {}, set(missed(q, rec))
    out = ["", "采分点：" + (f"（共 {q['marks']} 分）" if q.get("marks") else "")]
    for i, p in enumerate(q["points"]):
        out.append(f"{i + 1}. {p['t']}" + (f"（{p['zh']}）" if p.get("zh") else "") + (f" [{p['marks']} 分]" if p.get("marks") else "")
                   + (f" · 第 {p['page']} 页" if p.get("page") else "") + (" · **漏了这一条**" if i in miss else ""))
        out += [f"   - {p[k]}" for k in ("en", "why") if p.get(k)]
    if q.get("frame"):
        out += ["", "答题结构：" + " → ".join(q["frame"])]
    if q.get("model"):
        out += ["", "参考答案：", q["model"]]
    if q.get("pitfalls"):
        out += ["", "容易丢分：" + "；".join(q["pitfalls"])]
    mine = rec.get("text") or (rec.get("prev") or {}).get("text")
    if mine:
        out += ["", "学生写的答案：", *("> " + x for x in str(mine).split("\n"))]
    return out


# ---------------------------------------------------------------- 提示词
_LANG = {
    "zh": """Language: the student takes the exam in English and studies in Simplified Chinese.
- English: "q", "t", "en", "keys", "model".
- Simplified Chinese: "q_zh" (translation of q), "zh" (name of the point), "why", "frame", "pitfalls", "exp_zh". Keep key English terms in brackets.
- "terms": [["English term", "中文释义", "short note in Chinese or empty"]].""",
    "en": """Language: English only. Do not write any Chinese. Leave out "q_zh", "zh" and "exp_zh".
- "terms": [["term", "short English definition", "note or empty"]].""",
}

_FORMAT = """Output only one ```json code block and nothing else:

```json
{
  "title": "short title",
  "questions": [
    {
      "n": 1,
      "chapter": "chapter key from the slide headers",
      "kind": "compare",
      "marks": 10,
      "q": "question text",
      %Q_ZH%
      "points": [
        {"t": "short name of the point", %ZH% "en": "the sentence to write in the exam", "why": "teaching note", "page": 7, "marks": 2, "keys": ["key phrase", "other wording"]}
      ],
      "frame": ["what to write first", "what comes next"],
      "model": "Full answer. Each sentence that earns a point ends with its number, like this. [1]",
      "pitfalls": ["a common way to lose marks"],
      %EXP_ZH%
      "terms": [["term", "meaning", "note"]]
    }
  ]
}
```"""


def prompt_rules(count: int, language: str) -> list[str]:
    """出大题的要求（课件文字、侧重点由 studio 接在后面）。"""
    return [
        f"You are the lecturer who writes and marks the final exam of this course. Write {count} long-answer exam questions from the lecture slides below, each with its mark scheme.",
        "",
        "The questions:",
        "- Final-exam style: each needs a written answer of several sentences to one page and is worth 5 to 20 marks. No multiple choice.",
        f"- \"kind\" is one of {', '.join(KINDS)}. Mix the kinds. At least a third are \"apply\": a realistic situation of 3 to 5 sentences, then what the student must do with it.",
        "- Choose the ideas most likely to be examined, and prefer questions that connect several slides. Skip title, agenda and reference slides.",
        "- Say exactly what is wanted (\"Compare X and Y on three aspects\"), with the marks for each part when there are parts.",
        "",
        "The mark scheme (\"points\"):",
        "- 3 to 8 points per question, in the order they would appear in the answer. One point is one idea a marker would tick. The marks of the points add up to \"marks\".",
        "- \"t\": a short name, 2 to 6 words, using the course's own term.",
        "- \"en\": one or two complete sentences a second-language student could write to get the marks. Simple words, exact terms.",
        "- \"why\": teach the point to someone who missed it: what it means, why this question needs it, and a short example. 2 to 4 sentences. For \"apply\" questions, say which words in the situation point to it.",
        "- \"page\": the slide that states this point. Every point must come from the slides.",
        "- \"keys\": 2 to 4 short phrases (1 to 4 words each); an answer that contains one of them has probably made this point. Use the wording of the slide first.",
        "",
        "Also write:",
        "- \"frame\": how to organise the answer, 3 to 5 short lines.",
        "- \"model\": an answer that would get full marks, 120 to 300 words, plain English. Put the number of the point in square brackets after each sentence that earns it.",
        "- \"pitfalls\": 1 to 3 typical ways students lose marks on this question.",
        *(["- \"exp_zh\": two or three sentences: what the question tests and how to recognise it."] if language == "zh" else []),
        "- \"chapter\" is the chapter key from the slide headers (=== Chapter K · … ===).",
        "",
        _LANG.get(language, _LANG["zh"]),
    ]


def prompt_format(language: str) -> str:
    zh = language == "zh"
    out = _FORMAT.replace("%Q_ZH%", '"q_zh": "...",' if zh else "").replace("%ZH% ", '"zh": "...", ' if zh else "").replace("%EXP_ZH%", '"exp_zh": "...",' if zh else "")
    return "\n".join(line for line in out.split("\n") if line.strip() or not line)
