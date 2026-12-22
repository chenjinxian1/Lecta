"""考前冲刺（exam sprint）：一场考试的复习计划和读题训练，不属于某一门课。

设计见 docs/design-sprint.md。AI 写好整份冲刺（JSON），用 `kejian sprint save --file x.json` 保存；
网页（#/sprint）读它，做题和勾任务的记录写进进度文件。

library/_sprints/<id>.json            冲刺本身
library/_sprints/<id>.progress.json   进度：勾掉的任务、每道题的作答、改过的考试日期

冲刺 JSON：
{
  "id": "econ101-final",            可省，省了按 title 生成
  "title": "ECON101 期末冲刺", "course": "econ101", "exam": "2027-01-01",
  "method": [{"t": "先读问句", "d": "…"}],                       读题步骤
  "traps": [{"id": "sibling", "t": "同族概念混淆", "d": "…"}],     常见出错规律（题目的 trap 字段引用它）
  "chapters": [{"key": "3", "title": "Supply and Demand", "zh": "供给与需求", "decks": ["<deck-id>"]}],
  "families": [{"id": "market-states", "ch": "3", "name": "Market states", "zh": "市场状态",
                "ask": "What does this market have?", "tip": "怎么区分这一族",
                "members": [{"term": "Surplus", "zh": "过剩", "def": "…", "signals": ["unsold", "…"], "vs": "和谁怎么区分"}]}],
  "signals": [{"id": "s1", "fam": "market-states", "text": "短情景", "ans": "Surplus", "why": "中文解释"}],
  "stems": [{"id": "q1", "fam": "market-states", "q": "长题干（最后一句是问句）", "key": "题干里决定答案的那句原文",
             "opts": ["…"], "ans": 0, "why": "中文解析", "trap": "sibling", "gloss": [["stall", "摊位"]]}],
  "plan": [{"day": 1, "focus": "今天的主题", "tasks": [{"id": "d1a", "kind": "read|family|signal|stem|mock|vocab|wrong",
                                                       "label": "…", "ref": "…", "min": 20}]}]
}
plan 的第 N 天（最后一天）是考试前一天，日期随考试日期平移。
"""
import datetime as dt
import re
import time
from pathlib import Path

from . import library
from .config import LIBRARY

KINDS = ("read", "family", "signal", "stem", "mock", "vocab", "wrong")


class SprintError(ValueError):
    pass


def root() -> Path:
    return LIBRARY / "_sprints"


def _path(sid: str, progress: bool = False) -> Path:
    if not re.fullmatch(r"[\w\-]{1,80}", sid or ""):
        raise SprintError("冲刺 ID 不对")
    return root() / (sid + (".progress.json" if progress else ".json"))


def _date(s, field) -> str:
    try:
        return dt.date.fromisoformat(str(s)).isoformat()
    except ValueError:
        raise SprintError(f"{field} 要写成 YYYY-MM-DD")


def _s(x, n=2000) -> str:
    return str(x or "").strip()[:n]


def _slug(title: str) -> str:
    s = re.sub(r"[^\w\-]+", "-", title.strip().lower()).strip("-")
    return (s or "sprint")[:60]


def validate(data: dict) -> tuple[dict, list[str]]:
    """检查并整理一份冲刺。返回 (整理后的数据, 警告)；有致命错误时抛 SprintError。"""
    if not isinstance(data, dict):
        raise SprintError("冲刺要是一个 JSON 对象")
    warn = []
    title = _s(data.get("title"), 120)
    if not title:
        raise SprintError("缺少 title")
    out = {"id": _s(data.get("id"), 80) or _slug(title), "title": title, "course": _s(data.get("course"), 80) or None,
           "exam": _date(data.get("exam"), "exam")}
    out["method"] = [{"t": _s(m.get("t"), 80), "d": _s(m.get("d"), 600)} for m in data.get("method") or [] if isinstance(m, dict) and m.get("t")]
    out["traps"] = [{"id": _s(t.get("id"), 40), "t": _s(t.get("t"), 80), "d": _s(t.get("d"), 600)}
                    for t in data.get("traps") or [] if isinstance(t, dict) and t.get("id")]
    chs = []
    for c in data.get("chapters") or []:
        if not isinstance(c, dict) or not _s(c.get("key")):
            continue
        decks = [_s(d, 120) for d in c.get("decks") or [] if _s(d)]
        for d in decks:
            if not (LIBRARY / d / "deck.json").is_file():
                warn.append(f"第 {c['key']} 章的课件不存在：{d}")
        chs.append({"key": _s(c["key"], 20), "title": _s(c.get("title"), 160), "zh": _s(c.get("zh"), 80), "decks": decks})
    out["chapters"] = chs
    keys = {c["key"] for c in chs}

    fams, fam_terms = [], {}
    for f in data.get("families") or []:
        if not isinstance(f, dict) or not _s(f.get("id")):
            continue
        mem = []
        for m in f.get("members") or []:
            if isinstance(m, dict) and _s(m.get("term")):
                mem.append({"term": _s(m["term"], 120), "zh": _s(m.get("zh"), 80), "def": _s(m.get("def"), 600),
                            "signals": [_s(x, 120) for x in m.get("signals") or [] if _s(x)][:12], "vs": _s(m.get("vs"), 600)})
        if len(mem) < 2:
            warn.append(f"概念族 {f['id']} 少于两个成员，跳过")
            continue
        ch = _s(f.get("ch"), 20)
        if keys and ch not in keys:
            warn.append(f"概念族 {f['id']} 的章节 {ch} 不在 chapters 里")
        fams.append({"id": _s(f["id"], 60), "ch": ch, "name": _s(f.get("name"), 120), "zh": _s(f.get("zh"), 80),
                     "ask": _s(f.get("ask"), 300), "tip": _s(f.get("tip"), 800), "members": mem})
        fam_terms[fams[-1]["id"]] = {m["term"] for m in mem}
    if len({f["id"] for f in fams}) != len(fams):
        raise SprintError("概念族 id 有重复")
    out["families"] = fams

    sigs = []
    for i, s in enumerate(data.get("signals") or []):
        if not isinstance(s, dict):
            continue
        sid, fam, ans = _s(s.get("id"), 40) or f"s{i + 1}", _s(s.get("fam"), 60), _s(s.get("ans"), 120)
        if fam not in fam_terms:
            warn.append(f"信号词题 {sid}：概念族 {fam} 不存在，跳过")
            continue
        if ans not in fam_terms[fam]:
            warn.append(f"信号词题 {sid}：答案 {ans} 不是 {fam} 的成员，跳过")
            continue
        sigs.append({"id": sid, "fam": fam, "text": _s(s.get("text"), 600), "ans": ans, "why": _s(s.get("why"), 600)})
    out["signals"] = sigs

    stems, trap_ids = [], {t["id"] for t in out["traps"]}
    for i, q in enumerate(data.get("stems") or []):
        if not isinstance(q, dict):
            continue
        qid, text = _s(q.get("id"), 40) or f"q{i + 1}", _s(q.get("q"), 4000)
        opts = [_s(o, 400) for o in q.get("opts") or []]
        ans = q.get("ans")
        if not text or len(opts) < 2 or not isinstance(ans, int) or not 0 <= ans < len(opts):
            warn.append(f"长题干 {qid}：题干、选项或答案不完整，跳过")
            continue
        key = _s(q.get("key"), 1000)
        if key and key not in text:
            warn.append(f"长题干 {qid}：key 不是题干里的原文，已去掉")
            key = ""
        fam = _s(q.get("fam"), 60)
        if fam and fam not in fam_terms:
            warn.append(f"长题干 {qid}：概念族 {fam} 不存在")
        trap = _s(q.get("trap"), 40)
        if trap and trap_ids and trap not in trap_ids:
            warn.append(f"长题干 {qid}：出错规律 {trap} 不在 traps 里")
        gloss = [[_s(g[0], 60), _s(g[1], 120)] for g in q.get("gloss") or [] if isinstance(g, (list, tuple)) and len(g) >= 2 and _s(g[0])]
        stems.append({"id": qid, "fam": fam, "ch": _s(q.get("ch"), 20), "q": text, "key": key, "opts": opts, "ans": ans,
                      "why": _s(q.get("why"), 2000), "trap": trap, "gloss": gloss[:20]})
    if len({q["id"] for q in stems}) != len(stems) or len({s["id"] for s in sigs}) != len(sigs):
        raise SprintError("题目 id 有重复")
    out["stems"] = stems

    plan = []
    for d in data.get("plan") or []:
        if not isinstance(d, dict) or not isinstance(d.get("day"), int):
            continue
        tasks = []
        for j, t in enumerate(d.get("tasks") or []):
            if not isinstance(t, dict) or t.get("kind") not in KINDS:
                warn.append(f"第 {d['day']} 天有一个任务类型不对，跳过")
                continue
            tasks.append({"id": _s(t.get("id"), 40) or f"d{d['day']}-{j + 1}", "kind": t["kind"], "label": _s(t.get("label"), 200),
                          "ref": _s(t.get("ref"), 200), "min": int(t.get("min") or 0)})
        plan.append({"day": d["day"], "focus": _s(d.get("focus"), 200), "tasks": tasks})
    plan.sort(key=lambda d: d["day"])
    out["plan"] = plan
    return out, warn


def save(data: dict) -> tuple[str, list[str]]:
    out, warn = validate(data)
    root().mkdir(parents=True, exist_ok=True)
    with library._lock:
        out["updated"] = time.time()
        library._write(_path(out["id"]), out)
    return out["id"], warn


def _progress(sid: str) -> dict:
    p = library._read(_path(sid, True), {})
    p.setdefault("done", {})
    p.setdefault("items", {})
    p.setdefault("log", {})
    return p


def get(sid: str) -> dict:
    data = library._read(_path(sid), None)
    if not data:
        raise SprintError("没有这份冲刺")
    data["progress"] = _progress(sid)
    return data


def list_sprints() -> list[dict]:
    out = []
    if root().is_dir():
        for p in sorted(root().glob("*.json")):
            if p.name.endswith(".progress.json"):
                continue
            d = library._read(p, None)
            if not d:
                continue
            exam = _progress(d["id"]).get("exam") or d.get("exam")
            out.append({"id": d["id"], "title": d.get("title", ""), "course": d.get("course"), "exam": exam,
                        "families": len(d.get("families") or []), "signals": len(d.get("signals") or []),
                        "stems": len(d.get("stems") or []), "days": len(d.get("plan") or [])})
    return out


def record(sid: str, ops: list[dict]) -> dict:
    """把网页上的操作写进进度。ops 里每项：
    {"op": "task", "date": "2026-12-22", "task": "d1a", "on": true}
    {"op": "answer", "item": "s:s1" | "q:q1", "ok": true, "hit": true, "ms": 41000}
    {"op": "exam", "exam": "2027-01-15"}
    """
    if not _path(sid).is_file():
        raise SprintError("没有这份冲刺")
    with library._lock:
        p = _progress(sid)
        for o in ops if isinstance(ops, list) else []:
            if not isinstance(o, dict):
                continue
            if o.get("op") == "task":
                day = _date(o.get("date"), "date")
                lst = p["done"].setdefault(day, [])
                t = _s(o.get("task"), 40)
                if o.get("on") and t not in lst:
                    lst.append(t)
                elif not o.get("on") and t in lst:
                    lst.remove(t)
            elif o.get("op") == "answer":
                k = _s(o.get("item"), 60)
                if not re.fullmatch(r"[sq]:[\w\-]+", k):
                    continue
                ok = bool(o.get("ok"))
                it = p["items"].setdefault(k, {"n": 0, "ok": 0, "box": 0})
                it["n"] += 1
                it["ok"] += ok
                it["box"] = min(it.get("box", 0) + 1, 3) if ok else 0          # 答错回到 0 号盒，下次优先出
                it["last"] = time.time()
                if "hit" in o:
                    it["hit"] = bool(o["hit"])
                if isinstance(o.get("ms"), (int, float)) and o["ms"] > 0:
                    it["ms"] = int(o["ms"])
                day = dt.date.today().isoformat()
                lg = p["log"].setdefault(day, {"n": 0, "ok": 0})
                lg["n"] += 1
                lg["ok"] += ok
            elif o.get("op") == "exam":
                p["exam"] = _date(o.get("exam"), "exam")
        library._write(_path(sid, True), p)
    return p


def today(now: dt.date | None = None) -> list[dict]:
    """每份还没考的冲刺今天该做什么，考试近的在前。计划的第 N 天（最后一天）是考试前一天。"""
    now = now or dt.date.today()
    out = []
    for p in sorted(root().glob("*.json")) if root().is_dir() else []:
        if p.name.endswith(".progress.json"):
            continue
        d = library.read_cached(p)
        if not d or not d.get("plan"):
            continue
        prog = _progress(d["id"])
        try:
            left = (dt.date.fromisoformat(prog.get("exam") or d["exam"]) - now).days
        except (KeyError, TypeError, ValueError):
            continue
        n = len(d["plan"])
        if left < 0 or n - left < 0:             # 考完了，或者计划还没开始
            continue
        day = d["plan"][n - left] if left else {"day": n + 1, "focus": "", "tasks": []}      # 考试当天没有任务
        done = prog["done"].get(now.isoformat(), [])
        out.append({"id": d["id"], "title": d["title"], "course": d.get("course"), "left": left, "date": now.isoformat(),
                    "day": day["day"], "days": n, "focus": day["focus"],
                    "tasks": [{**t, "done": t["id"] in done} for t in day["tasks"]]})
    out.sort(key=lambda x: x["left"])
    return out
