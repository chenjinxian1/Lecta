"""追问：在课件的某一页、或论文的某一页上向 AI 提问，可以接着追问。

问答按“对话”保存，每段对话挂在一页上，可以带一段选中的原文作为引用：

library/<id>/qa.json
    {"threads": [{"id": "t…", "page": 19, "quote": "选中的原文", "at": 时间,
                  "turns": [{"q": "问题", "a": "回答", "by": "Claude Code", "at": 时间}, …],
                  "sec": "小节 id", "note": {"at": "b3", "title", "text", "on": true, "head"}}]}   ← 论文分段精读才有，见 paper_sections.py

课件和论文都用这一套（kind = "deck" / "paper"）。每次提问都把这一页的内容、已有的讲解 / 解读，
以及这段对话之前的问答一起发给 AI，所以三种 AI 模式（复制粘贴、Claude Code、API Key）都能用。
"""
import re
import time
import uuid
from pathlib import Path

from . import config, library, paper_sections, paper_split

KINDS = ("deck", "paper")
MAX_Q, MAX_QUOTE, MAX_A = 2000, 3000, 20000
HISTORY = 10         # 追问时带上这段对话最近几轮
NEIGHBOURS = 3       # 新开对话时，也带上这一页上最近几段别的对话（各取最后一轮）
EXPLAIN = {"zh": "解释这段话", "en": "Explain this passage"}


def load_for_paper(pid: str) -> list[dict]:
    """论文的对话；旧的、没有小节的按页码归到一节里（只在读的时候补，不改文件）。"""
    threads = load("paper", pid)
    if any(not t.get("sec") for t in threads):
        secs = paper_split.sections(pid)
        threads = [t if t.get("sec") else {**t, "sec": paper_split.section_at(secs, t["page"])} for t in threads]
    return threads


def _dir(kind: str, item_id: str, write: bool = False) -> Path:
    if kind == "paper":
        return library.paper_dir(item_id)
    if kind != "deck":
        raise KeyError(kind)
    d = library.deck_dir(item_id)
    if write and library.is_readonly(d):
        raise PermissionError("示例课件是只读的")
    return d


def _clean(s, limit: int) -> str:
    return re.sub(r"[ \t]+", " ", str(s or "")).strip()[:limit]


def load(kind: str, item_id: str) -> list[dict]:
    return library._read(_dir(kind, item_id) / "qa.json", {}).get("threads", [])


def get_thread(kind: str, item_id: str, tid: str) -> dict:
    for t in load(kind, item_id):
        if t["id"] == tid:
            return t
    raise KeyError(tid)


def _pages(kind: str, item_id: str) -> list[dict]:
    return library._read(_dir(kind, item_id) / "deck.json", {}).get("pages", [])


def _check_page(kind: str, item_id: str, page) -> int:
    try:
        n = int(page)
    except (TypeError, ValueError):
        raise ValueError("页码不对") from None
    if not 1 <= n <= len(_pages(kind, item_id)):
        raise ValueError("页码超出范围")
    return n


# ================================================================ 提示词
def _deck_context(item_id: str, n: int) -> list[str]:
    d = _dir("deck", item_id)
    deck = library._read(d / "deck.json", {})
    page = deck["pages"][n - 1]
    out = [f"I am studying the lecture \"{deck.get('title', item_id)}\", slide {n} of {len(deck['pages'])}."]
    if page.get("text"):
        out.append(f"Text on this slide:\n\"\"\"{_clean(page['text'], 4000)}\"\"\"")
    if page.get("notes"):
        out.append(f"The lecturer's speaker notes:\n\"\"\"{_clean(page['notes'], 3000)}\"\"\"")
    note = library.load_notes(d).get(str(n))
    if note:
        lines = [note.get("t", ""), note.get("s", ""), note.get("x", "")] + [f"- {p}" for p in note.get("p") or []]
        if note.get("e"):
            lines.append(f"Example: {note['e']}")
        lines += [f"- {' | '.join(x for x in k if x)}" for k in note.get("k") or []]
        if note.get("tip"):
            lines.append(f"Exam tip: {note['tip']}")
        out.append("The study notes already written for this slide:\n\"\"\"" + "\n".join(x for x in lines if x)[:4000] + "\"\"\"")
    return out


def _paper_context(item_id: str, n: int) -> list[str]:
    d = _dir("paper", item_id)
    deck = library._read(d / "deck.json", {})
    page = deck["pages"][n - 1]
    out = [f"I am reading the paper \"{deck.get('title', item_id)}\", now on page {n} of {len(deck['pages'])}."]
    brief = library._read(d / "brief.json", {})
    summary = [brief.get("one_line", "")]
    for k, label in (("problem", "Problem"), ("solution", "Approach"), ("framework", "Framework")):
        if isinstance(brief.get(k), dict) and brief[k].get("summary"):
            summary.append(f"{label}: {brief[k]['summary']}")
    near = [m for m in brief.get("method") or [] if isinstance(m, dict) and abs(int(m.get("page") or 0) - n) <= 1]
    summary += [f"Method, {m.get('section', '')}: {m.get('text', '')}" for m in near[:2]]
    summary = "\n".join(x for x in summary if x).strip()
    if summary:
        out.append(f"What we already know about the paper:\n\"\"\"{summary[:5000]}\"\"\"")
    if page.get("text"):
        out.append(f"Text of page {n}:\n\"\"\"{_clean(page['text'], 6000)}\"\"\"")
    return out


def build_prompt(kind: str, item_id: str, page, question: str, quote: str = "", thread: str | None = None,
                 language: str | None = None, sec: str = "") -> str:
    """一次提问的完整提示词。thread 给出时是追问：页码、小节和引用沿用这段对话的。
    sec：论文的小节。这时带上这一节的原文和讲解，并让 AI 多写一段能放进讲解里的补充。"""
    language = language or config.load_settings().get("language", "zh")
    history, first_quote, others, old_note = [], "", [], None
    question, quote = _clean(question, MAX_Q), _clean(quote, MAX_QUOTE)
    if thread:
        t = get_thread(kind, item_id, thread)
        page, first_quote, history = t["page"], t.get("quote", ""), t["turns"][-HISTORY:]
        sec, old_note = t.get("sec") or sec, t.get("note")
    n = _check_page(kind, item_id, page)
    if not question and not quote:
        raise ValueError("问题是空的")
    if not thread:   # 新开对话：这一页上别的对话也带上，免得 AI 重复或答非所问
        near = sorted((x for x in load(kind, item_id) if (x.get("sec") == sec if sec else x.get("page") == n) and x.get("turns")),
                      key=lambda x: x["turns"][-1].get("at", 0))[-NEIGHBOURS:]
        others = [{**x["turns"][-1], "quote": x.get("quote", "")} for x in near]
    if sec and kind == "paper":
        parts = paper_sections.ask_context(item_id, sec)
    else:
        parts = _deck_context(item_id, n) if kind == "deck" else _paper_context(item_id, n)
    if others:
        parts.append("Earlier questions I asked about this page (for context; do not repeat these answers):\n" +
                     "\n\n".join(f"Q: {x['q']}" + (f" (about: \"{x['quote'][:200]}\")" if x["quote"] else "") +
                                 f"\nA: {x['a'][:800]}" for x in others))
    if first_quote:
        parts.append(f"The passage this conversation is about:\n\"\"\"{first_quote}\"\"\"")
    if history:
        parts.append("Our conversation so far (oldest first). My next question continues it: words like "
                     "\"it\", \"this\", \"that\", \"why\" refer to what we just discussed.\n\n" + "\n\n".join(
                         f"[{i}] Q: {x['q']}" + (f" (about the passage: \"{x['quote'][:300]}\")" if x.get("quote") else "")
                         + f"\nA: {x['a'][:2500]}" for i, x in enumerate(history, 1)))
    if quote and quote != first_quote:
        parts.append(f"The passage I {'just ' if history else ''}selected:\n\"\"\"{quote}\"\"\"")
    if not question:   # 只选了一段话、没写问题：解释这段话
        question = ("Explain the selected passage: translate it accurately, then say in simple words what it means here, "
                    "and explain any technical terms in it.") if language == "zh" else \
                   "Explain the selected passage in simple words, and explain any technical terms in it."
    parts.append(f"My {'follow-up ' if history else ''}question:\n{question}")
    if language == "zh":
        parts.append("Answer in Simplified Chinese and keep English technical terms in brackets, e.g. 会话 (session). "
                     "Answer the question directly, as a good tutor would: the first sentence is the answer itself, "
                     "then only the reasoning or example needed to understand it. Do not restate the question, "
                     "do not repeat what you already said earlier in this conversation, no filler such as "
                     "“这是一个好问题” or “总之”. Usually under 250 Chinese characters; "
                     "go longer only when the question really needs it.")
    else:
        parts.append("Answer in plain English, directly, as a good tutor would: the first sentence is the answer itself, "
                     "then only the reasoning or example needed. Do not restate the question or repeat earlier answers; "
                     "no filler. Usually under 150 words; go longer only when the question really needs it.")
    parts.append("Use the material above first. If the answer goes beyond it, you may use general knowledge, "
                 "and say so briefly. If the material looks wrong, say so. "
                 "Format: short paragraphs; **bold** for key words; lines starting with \"- \" for lists; math as LaTeX, $inline$ or $$on its own line$$. "
                 "No headings, no JSON, no code fences unless the answer is code.")
    if sec and kind == "paper":
        parts.append(paper_sections.note_rule(item_id, sec, old_note, language))
    return "\n\n".join(parts)


# ================================================================ 保存
def _strip_reply(text: str) -> str:
    text = str(text or "").strip()
    m = re.fullmatch(r"```(?:markdown|md|text)?\s*\n(.*)\n```", text, re.S)
    return (m.group(1) if m else text).strip()[:MAX_A]


def add(kind: str, item_id: str, page, question: str, answer: str, by: str = "", quote: str = "",
        thread: str | None = None, language: str | None = None, sec: str = "") -> dict:
    """保存一轮问答。thread 给出时接在那段对话后面，否则新开一段。返回整段对话。"""
    d = _dir(kind, item_id, write=True)
    answer, note = _strip_reply(answer), None
    if thread:
        sec = get_thread(kind, item_id, thread).get("sec") or sec
    if sec and kind == "paper":
        answer, note = paper_sections.split_reply(answer, paper_sections.part_ids(item_id, sec))
    if not answer:
        raise ValueError("回答是空的：请粘贴 AI 的回复")
    question, quote = _clean(question, MAX_Q), _clean(quote, MAX_QUOTE)
    if not question:
        if not quote and not thread:
            raise ValueError("问题是空的")
        question = EXPLAIN.get(language or config.load_settings().get("language", "zh"), EXPLAIN["en"])
    now = time.time()
    turn = {"q": question, "a": answer, "by": _clean(by, 80), "at": now}
    if thread and quote:
        turn["quote"] = quote
    with library._lock:
        data = library._read(d / "qa.json", {})
        threads = data.setdefault("threads", [])
        if thread:
            t = next((x for x in threads if x["id"] == thread), None)
            if t is None:
                raise KeyError(thread)
            t["turns"].append(turn)
        else:
            t = {"id": "t" + uuid.uuid4().hex[:10], "page": _check_page(kind, item_id, page), "quote": quote,
                 "at": now, "turns": [turn]}
            threads.append(t)
        if sec and kind == "paper":
            t["sec"] = sec
            old = t.get("note") or {}
            if note:
                at = note["at"] or old.get("at") or "top"
                t["note"] = {"title": note["title"] or old.get("title") or question[:40], "text": note["text"], "at": at,
                             "head": paper_sections.head_of(item_id, sec, at), "on": old.get("on", True)}
        library._write(d / "qa.json", data)
    return t


def update_note(item_id: str, tid: str, patch: dict) -> dict:
    """改一段补充：收回 / 放回（on）、改文字、换位置。"""
    d = _dir("paper", item_id, write=True)
    with library._lock:
        data = library._read(d / "qa.json", {})
        t = next((x for x in data.get("threads", []) if x["id"] == tid), None)
        if t is None or not t.get("note"):
            raise KeyError(tid)
        n = t["note"]
        if "on" in patch:
            n["on"] = bool(patch["on"])
        if str(patch.get("text") or "").strip():
            n["text"] = str(patch["text"]).strip()[:1500]
        if "title" in patch:
            n["title"] = _clean(patch["title"], 80)
        if patch.get("at"):
            n["at"] = str(patch["at"]) if str(patch["at"]) in paper_sections.part_ids(item_id, t["sec"]) else "top"
            n["head"] = paper_sections.head_of(item_id, t["sec"], n["at"])
        library._write(d / "qa.json", data)
    return t


# ================================================================ 导出、出题
def export_lines(kind: str, item_id: str, page: int | None = None, heading: str = "###") -> list[str]:
    """问答写成 Markdown（export 用）。给 page 只导这一页的；不给就全部，按页排，每段对话标上页码。"""
    threads = sorted((t for t in load(kind, item_id) if page is None or t["page"] == page),
                     key=lambda t: (t["page"], t.get("at", 0)))
    out = []
    for t in threads:   # 对话 ID 给 AI 助手用：prompt ask / save ask --thread <ID> 接着问
        where = "" if page else f"第 {t['page']} 页 · "
        out += [f"{heading} {where}对话 `{t['id']}`", ""]
        if t.get("quote"):
            out += [f"> 选中的原文：{t['quote']}", ""]
        for tr in t["turns"]:
            out += [f"**问：** {tr['q']}", "", tr["a"].strip(), ""]
            if tr.get("merged"):
                out += ["（这段回答已并入讲解 / 解读）", ""]
    return out


def quiz_focus(deck_ids: list[str], limit: int = 20) -> list[tuple[str, int, str]]:
    """学生在这些课件上问过的问题（最近的在前）：出题时多考这些没弄懂的地方。返回 [(课件ID, 页码, 问题)]。"""
    items = []
    for d in deck_ids:
        try:
            threads = load("deck", d)
        except KeyError:
            continue
        for t in threads:
            for tr in t["turns"]:
                q = tr["q"]
                if q in EXPLAIN.values() and t.get("quote"):
                    q = f"{q}: \"{t['quote'][:200]}\""
                items.append((tr.get("at", 0), d, t["page"], q[:300]))
    items.sort(key=lambda x: x[0], reverse=True)
    return [(d, p, q) for _, d, p, q in items[:limit]]


# ================================================================ 并入讲解 / 解读
BRIEF_SUMMARIES = ("problem", "solution", "framework")


def _note_lines(text: str) -> list[str]:
    """一段文字 → 讲解要点：“- / •” 开头的是子要点，其余每行（段）是一条要点。"""
    out = []
    for line in str(text).replace("**", "").splitlines():
        m = re.match(r"^\s*[-*•]\s+(.*)$", line)
        line = (m.group(1) if m else line).strip()
        if line:
            out.append(("　• " if m and out else "") + line[:600])
    return out


def merge(kind: str, item_id: str, tid: str, turn: int, text: str, target: str) -> dict:
    """把一轮回答（用户可以先改过）并进这页的讲解 / 论文解读，并在这轮问答上记下并到了哪里。

    课件 target：points（追加要点）| tip（追加到考点提示）
    论文 target：problem | solution | framework（追加到这一节的概述）| method:<序号>（追加到方法详解的某一节）
    返回 {"thread": 对话, "note": 新讲解} 或 {"thread": 对话, "brief": 新解读}。"""
    d = _dir(kind, item_id, write=True)
    text = str(text or "").strip()[:4000]
    if not text:
        raise ValueError("要并入的内容是空的")
    with library._lock:
        data = library._read(d / "qa.json", {})
        t = next((x for x in data.get("threads", []) if x["id"] == tid), None)
        if t is None:
            raise KeyError(tid)
        try:
            tr = t["turns"][int(turn)]
        except (TypeError, ValueError, IndexError):
            raise ValueError("没有这一轮问答") from None
        out = {}
        if kind == "deck":
            notes = library._read(d / "notes.json", {})
            n = str(t["page"])
            page = library._read(d / "deck.json", {})["pages"][t["page"] - 1]
            note = notes.get(n) or {"t": page.get("title") or f"第 {n} 页", "s": "", "p": [], "k": [], "tip": "",
                                    "by": "追问", "at": time.time()}
            if target == "points":
                lines = _note_lines(text)
                if not lines:
                    raise ValueError("要并入的内容是空的")
                note["p"] = list(note.get("p") or []) + lines
            elif target == "tip":
                tip = " ".join(_note_lines(text)).replace("　• ", "")
                note["tip"] = (note.get("tip", "").rstrip() + " " + tip).strip()
            else:
                raise ValueError("不知道并到哪里")
            notes[n] = note
            library._write(d / "notes.json", notes)
            out["note"] = note
        else:
            brief = library._read(d / "brief.json", {})
            if target in BRIEF_SUMMARIES and brief.get(target):
                sec = brief[target] if isinstance(brief[target], dict) else {"summary": str(brief[target])}
                sec["summary"] = (str(sec.get("summary") or "").rstrip() + "\n\n" + text).strip()
                brief[target] = sec
            elif target.startswith("method:"):
                try:
                    m = brief["method"][int(target[7:])]
                except (KeyError, ValueError, IndexError, TypeError):
                    raise ValueError("没有这一节方法") from None
                m["text"] = (str(m.get("text") or "").rstrip() + "\n\n" + text).strip()
            else:
                raise ValueError("这篇论文还没有这一节解读")
            library._write(d / "brief.json", brief)
            out["brief"] = brief
        tr["merged"] = {"to": target, "at": time.time()}
        library._write(d / "qa.json", data)
    out["thread"] = t
    return out


def delete(kind: str, item_id: str, tid: str):
    d = _dir(kind, item_id, write=True)
    with library._lock:
        data = library._read(d / "qa.json", {})
        threads = data.get("threads", [])
        keep = [t for t in threads if t["id"] != tid]
        if len(keep) == len(threads):
            raise KeyError(tid)
        data["threads"] = keep
        library._write(d / "qa.json", data)
