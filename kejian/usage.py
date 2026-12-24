"""AI 用量账本：每发一次请求记一行，存在 library/_usage.jsonl；用量页的所有数字都从这里算。设计见 docs/design-usage.md。

一行：{"at", "secs", "eng", "prov", "model", "what", "item",
       "in"（没命中缓存的输入）, "cached", "written", "out",              四个互不重叠
       "usd", "p": [输入, 读缓存, 写缓存, 输出 的单价], "kind": 价格来源,   当时就算好，以后调价不影响旧账；没有价格时不写
       "sub": 用的是订阅，没有真的扣钱, "est": 数字是估的, "real": 钱是接口自己报的扣费（OpenRouter）, "geo": 限定在美国运行，贵一成}
不记问题和回答的内容。记账失败只打印一行，绝不影响 AI 功能。

自己填的单价、预算和币种在 library/_usage.json。
"""
import contextvars
import csv
import io
import json
import math
import re
import time
from contextlib import contextmanager
from datetime import datetime, timedelta

from . import library, prices
from .config import LIBRARY, load_settings

WHAT = ("notes", "guide", "quiz", "words", "ask", "section", "paper", "planner", "test", "other")
_KIND = {"brief": "paper", "sections": "section", "quiz-batch": "quiz", "essay": "quiz"}
PARTS = ("in", "cached", "written", "out")
_tag: contextvars.ContextVar = contextvars.ContextVar("lecta_usage", default=("other", ""))


@contextmanager
def tag(what: str, item: str = ""):
    """接下来（同一个线程里）的 AI 请求是干什么用的。"""
    t = _tag.set((_KIND.get(what, what), item or ""))
    try:
        yield
    finally:
        _tag.reset(t)


# ================================================================ 文件
def _path():
    return LIBRARY / "_usage.jsonl"


def _prefs_path():
    return LIBRARY / "_usage.json"


_rows: list[dict] = []
_seen: tuple = (0, 0, b"")           # (文件编号, 读到哪, 读到的最后几个字节)


def rows() -> list[dict]:
    """整本账。只读新加的那一截，坏的行跳过。返回的列表只读。"""
    global _rows, _seen
    with library._lock:
        _import_old()
        try:
            st = _path().stat()
        except OSError:
            _rows, _seen = [], (0, 0, b"")
            return _rows
        with open(_path(), "rb") as f:
            f.seek(max(0, _seen[1] - len(_seen[2])))
            if st.st_ino != _seen[0] or st.st_size < _seen[1] or f.read(len(_seen[2])) != _seen[2]:      # 整本换过了（例如从备份恢复）：从头读
                _rows, _seen = [], (st.st_ino, 0, b"")
            f.seek(_seen[1])
            data = f.read()
        end = data.rfind(b"\n") + 1                         # 最后一行可能还没写完
        if end:
            _rows += filter(None, map(_parse, data[:end].splitlines()))
            _seen = (st.st_ino, _seen[1] + end, data[:end][-200:])
        return _rows


def _parse(line: bytes) -> dict | None:
    try:
        r = json.loads(line)
        return r if isinstance(r["at"], (int, float)) and all(isinstance(r[k], int) for k in PARTS) and isinstance(r["model"], str) else None
    except (ValueError, KeyError, TypeError):
        return None


def _append(new: list[dict]):
    library.ensure_dir(LIBRARY)
    text = "".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n" for r in new).encode("utf-8")
    with open(_path(), "ab") as f:
        if f.tell():
            with open(_path(), "rb") as g:
                g.seek(-1, 2)
                if g.read(1) != b"\n":                       # 上次写到一半断电了
                    text = b"\n" + text
        f.write(text)


def _import_old():
    """第一次用：把以前存在问答里的用量（qa.json 的 use）搬进来。只做一次。"""
    p = library._read(_prefs_path(), {})
    if p.get("imported"):
        return
    old = []
    for f in LIBRARY.glob("*/qa.json") if LIBRARY.is_dir() else []:
        data = library._read(f, {})
        for t in data.get("threads", []) if isinstance(data, dict) else []:
            for x in t.get("turns", []) if isinstance(t, dict) else []:
                u = x.get("use") if isinstance(x, dict) else None
                if isinstance(u, dict) and x.get("at"):
                    r = {"at": x["at"], "secs": x.get("secs", 0), "eng": "anthropic", "prov": "anthropic", "model": str(x.get("by") or ""), "what": "ask", "item": f.parent.name,
                         **{k: int(u.get(k) or 0) for k in PARTS}}
                    if u.get("usd") is not None:
                        r["usd"] = u["usd"]
                    old.append(r)
    library.ensure_dir(LIBRARY)
    if old:
        _append(sorted(old, key=lambda r: r["at"]))
    library._write(_prefs_path(), {**p, "imported": True})


def prefs() -> dict:
    p = library.read_cached(_prefs_path(), {})
    return {"cur": p.get("cur") or "USD", "budget": p.get("budget"), "auto": p.get("auto", True), "mine": p.get("mine", {})}


CURRENCIES = ("USD", "CNY", "MYR", "EUR", "GBP", "JPY", "HKD", "SGD", "KRW", "INR", "IDR", "THB", "AUD", "CAD")


def set_prefs(body: dict) -> dict:
    def num(v, most):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= most:
            raise ValueError("要填 0 以上的数字")
        return round(float(v), 6)

    rows()                                                   # 先把旧记录搬完，免得互相覆盖
    with library._lock:
        p = library._read(_prefs_path(), {})
        if "cur" in body:
            if body["cur"] not in CURRENCIES:
                raise ValueError("不认识的币种")
            p["cur"] = body["cur"]
        if "auto" in body:
            p["auto"] = bool(body["auto"])
        if "budget" in body:                                 # {"amount", "cur"}；空的 = 不要预算
            b = body["budget"]
            p["budget"] = {"amount": num(b.get("amount"), 1e9), "cur": b["cur"]} if isinstance(b, dict) and b.get("cur") in CURRENCIES and b.get("amount") else None
        if isinstance(body.get("mine"), dict):               # {模型: {"in", "out", "cached"?, "written"?} | null}
            mine = dict(p.get("mine", {}))
            for m, r in body["mine"].items():
                k = prices.key(str(m))[:120]
                if r is None:
                    mine.pop(k, None)
                elif k and isinstance(r, dict):
                    mine[k] = {"in": num(r.get("in"), 1e4), "out": num(r.get("out"), 1e4), **{x: num(r[x], 1e4) for x in ("cached", "written") if r.get(x) is not None}}
            p["mine"] = mine
        library._write(_prefs_path(), p)
    return prefs()


# ================================================================ 记一笔
def tokens(text: str) -> int:
    """没有真实用量时的估计：汉字一个约一个 token，其他约 3.6 个字符一个。"""
    cjk = len(re.findall(r"[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]", text))
    return cjk + math.ceil((len(text) - cjk) / 3.6)


def record(settings: dict, model: str, use: dict, secs: float = 0, est: bool = False, usd: float | None = None, sub: bool = False, think: bool = True, us: bool = False) -> float | None:
    """记一次请求，返回花了多少美元（不知道价格时是 None）。usd：对方自己报了多少钱，就用它的。"""
    try:
        what, item = _tag.get()
        prov, at = prices.source_of(settings), time.time()
        use = {k: max(0, int(use.get(k) or 0)) for k in PARTS}
        r = {"at": round(at, 3), "secs": round(secs, 1), "eng": settings.get("provider") or "", "prov": prov, "model": model or "?", "what": what if what in WHAT else "other", "item": item, **use}
        row, kind = prices.find(prov, r["model"], prefs()["mine"])
        if row:
            r["p"], r["kind"] = [round(x * (1.1 if us else 1), 8) for x in prices.unit(row, use["in"] + use["cached"] + use["written"], at, think)], kind
            r["usd"] = prices.cost(use, r["p"])
            est = est or bool(use["cached"] and usd is None and row["in"] and row.get("cached") is None)      # 不知道缓存打几折：按原价算，可能偏高
        if us:
            r["geo"] = "us"
        if usd is not None:
            r["usd"] = round(usd, 8)
            if not sub:
                r["real"] = True
        if sub:
            r["sub"] = True
        if est:
            r["est"] = True
        with library._lock:
            _import_old()
            _append([r])
        if prefs()["auto"] and prov != "local":
            prices.auto([(prov, r["model"])])
        return r.get("usd")
    except Exception as e:  # noqa: BLE001 —— 记账出错不能让 AI 功能跟着失败
        print("记录用量失败：", type(e).__name__, e)
        return None


def _get(o, k, default=None):
    return o.get(k, default) if isinstance(o, dict) else getattr(o, k, default)


_BILLED = {"bio", "frontier_llm", "reasoning_extraction"}       # 一个字没写就拒绝时，官方只对这几类收费


def _use(u) -> dict:
    return {"in": _get(u, "input_tokens") or 0, "cached": _get(u, "cache_read_input_tokens") or 0, "written": _get(u, "cache_creation_input_tokens") or 0, "out": _get(u, "output_tokens") or 0}


def claude(settings: dict, msg, secs: float = 0, wrote: str | None = None) -> tuple[dict, float | None]:
    """记一次 Claude 的回复。换过备用模型时每次尝试各记一笔。
    wrote：没收完就断开时已经写出来的文字，输出按它估计。→ (加起来的用量, 美元)"""
    total, usd = dict.fromkeys(PARTS, 0), 0.0
    try:
        u = msg.usage
        tries = [(_get(x, "model") or msg.model, _use(x)) for x in _get(u, "iterations") or [] if _get(x, "type") in ("message", "fallback_message")] or [(msg.model, _use(u))]
        why = [_get(_get(b, "trigger"), "category") for b in msg.content if _get(b, "type") == "fallback"]
        if _get(msg, "stop_reason") == "refusal":
            why.append(_get(_get(msg, "stop_details"), "category"))
        for i, (model, use) in enumerate(tries):
            last = i == len(tries) - 1
            if last and wrote is not None:
                use["out"] = max(use["out"], tokens(wrote))
            if not use["out"] and i < len(why) and why[i] not in _BILLED:
                continue
            c = record(settings, model, use, secs if last else 0, est=last and wrote is not None, us=_get(u, "inference_geo") == "us")
            usd = None if c is None or usd is None else usd + c
            for k in PARTS:
                total[k] += use[k]
    except Exception as e:  # noqa: BLE001
        print("记录用量失败：", type(e).__name__, e)
    return total, usd


def claude_partial(settings: dict, stream, secs: float = 0) -> tuple[dict, float | None]:
    """没收完就断开（点了停止、断网）的 Claude 回复：输入用量开头就给了，输出按写出来的文字估计。"""
    try:
        msg = stream.current_message_snapshot
        return claude(settings, msg, secs, "".join(getattr(b, "text", "") or "" for b in msg.content))
    except Exception:  # noqa: BLE001 —— 还没开始回：没有用量
        return dict.fromkeys(PARTS, 0), 0.0


def openai(settings: dict, model: str, u, secs: float = 0, sent: str = "", wrote: str = "") -> tuple[dict, float | None]:
    """记一次 OpenAI 兼容接口的回复。u 是接口给的 usage；没有就按 sent / wrote 估计。"""
    if not u:
        use = {"in": tokens(sent), "cached": 0, "written": 0, "out": tokens(wrote)}
        return use, record(settings, model, use, secs, est=True)
    n = lambda box, *keys: next((int(v) for v in (_get(box, k) for k in keys) if isinstance(v, (int, float)) and v > 0), 0)      # noqa: E731
    d, prompt = _get(u, "prompt_tokens_details"), n(u, "prompt_tokens")
    cached = n(d, "cached_tokens") or n(u, "prompt_cache_hit_tokens", "cached_tokens")               # DeepSeek、Kimi 写在外面一层
    written = n(d, "cache_write_tokens", "cache_creation_input_tokens")                               # 后一个是千问的写法
    # Gemini 的 completion_tokens 不含思考，思考只算在 total_tokens 里，但照样收钱；别家的总数正好等于两项相加，这一步不起作用
    out = max(n(u, "completion_tokens"), n(u, "total_tokens") - prompt if prompt else 0)
    think = n(_get(u, "completion_tokens_details"), "reasoning_tokens") > 0 or not _get(u, "completion_tokens_details")
    use = {"in": max(0, prompt - cached - written), "cached": cached, "written": written, "out": out}
    paid = _get(u, "cost")                                      # OpenRouter 直接说扣了多少；用自己的 Key 时那只是手续费，上游的钱另算
    usd = float(paid) if isinstance(paid, (int, float)) and prices.source_of(settings) == "openrouter" else None
    if usd is not None and _get(u, "is_byok"):
        usd += float(_get(_get(u, "cost_details"), "upstream_inference_cost") or 0)
    return use, record(settings, model, use, secs, usd=usd, think=think)


def cli(settings: dict, result: dict, secs: float = 0):
    """记一次 Claude Code：它自己会报每个模型的用量。用的是订阅，钱只是折算。"""
    for model, u in (result.get("modelUsage") or {}).items():
        if isinstance(u, dict):
            use = {"in": u.get("inputTokens"), "cached": u.get("cacheReadInputTokens"), "written": u.get("cacheCreationInputTokens"), "out": u.get("outputTokens")}
            record(settings, re.sub(r"\[.*?\]$", "", model), use, secs, usd=u.get("costUSD"), sub=True)


# ================================================================ 汇总
def models_seen() -> list[tuple[str, str]]:
    """用过的和正在用的模型：决定要不要去读参考价。"""
    out = {(r["prov"], r["model"]) for r in rows() if r.get("prov")}
    s = load_settings()
    if s.get("provider") not in ("web", "outline", "claude-cli") and s.get("model"):
        out.add((prices.source_of(s), s["model"]))
    return sorted(out)


def _day(d: datetime) -> datetime:
    return d.replace(hour=0, minute=0, second=0, microsecond=0)


def _back(d: datetime) -> datetime:
    """上个月 1 号。"""
    return _day((d.replace(day=1) - timedelta(days=1)).replace(day=1))


RANGES = ("today", "7d", "30d", "month", "last", "all")
TICK = {"hour": "%H:00", "day": "%Y-%m-%d", "month": "%Y-%m"}      # 横轴上的一格怎么叫


def span(name: str, now: datetime, first: datetime | None = None):
    """→ (开始, 结束, 上一段的开始, 上一段的结束, 横轴单位)。上一段取同样长、同样走到一半的时间，比较才公平。"""
    today = _day(now)
    if name == "today":
        return today, now, today - timedelta(days=1), now - timedelta(days=1), "hour"
    if name in ("7d", "30d"):
        n = timedelta(days=int(name[:-1]))
        a = today - n + timedelta(days=1)
        return a, now, a - n, now - n, "day"
    if name in ("month", "last"):
        a = today.replace(day=1)
        b = now
        if name == "last":
            a, b = _back(a), a
        p = _back(a)
        return a, b, p, min(p + (b - a), a), "day"
    a = _day(first or now)
    return a, now, None, None, "month" if (now - a).days > 92 else "day"


def _ticks(a: datetime, b: datetime, step: str) -> list[str]:
    out, t = [], a.replace(day=1) if step == "month" else a
    if step == "hour":
        return [f"{h:02d}:00" for h in range(24)]
    while t < b:
        out.append(t.strftime("%Y-%m" if step == "month" else "%Y-%m-%d"))
        t = _day((t + timedelta(days=32)).replace(day=1)) if step == "month" else t + timedelta(days=1)
    return out


def _split(r: dict) -> list[float]:
    """这笔钱里 [输入, 读缓存, 写缓存, 输出, 分不开的] 各多少，加起来正好是这笔钱。"""
    usd, p = r["cost"] or 0, r.get("p")
    part = [r[k] * x / 1e6 for k, x in zip(PARTS, p)] if p else [0] * 4
    whole = sum(part)
    return [*(x * usd / whole for x in part), 0] if whole else [0, 0, 0, 0, usd]


def _add(box: dict, r: dict):
    box["req"] = box.get("req", 0) + 1
    for k in PARTS:
        box[k] = box.get(k, 0) + r[k]
    box["usd"] = box.get("usd", 0) + (r["cost"] or 0)
    box["none"] = box.get("none", 0) + (r["cost"] is None)
    box["est"] = box.get("est", 0) + bool(r.get("est"))
    p = r.get("p")                                           # 没有缓存的话要多花多少；写缓存比普通输入贵的部分扣掉
    box["saved"] = box.get("saved", 0) + ((r["cached"] * (p[0] - p[1]) - r["written"] * (p[2] - p[0])) / 1e6 if p else 0)
    box["c"] = [x + y for x, y in zip(box.get("c", [0] * 5), _split(r))]


def _total(rs) -> dict:
    box = {"req": 0, "usd": 0, "none": 0, "est": 0, "saved": 0, "c": [0] * 5, **dict.fromkeys(PARTS, 0)}
    for r in rs:
        _add(box, r)
    return box


def _cells(rs, at) -> list[dict]:
    """最细的一层：同一格时间、同一个模型、同一个用途、同一份内容加在一起。页面上的每个数都从这里加出来。"""
    out: dict = {}
    for r in rs:
        _add(out.setdefault((at(datetime.fromtimestamp(r["at"])), r["model"], r["what"], r["item"]), {}), r)
    return [{"t": t, "model": m, "what": w, "item": i, **v} for (t, m, w, i), v in out.items()]


def _order(rs, by) -> list[str]:
    out: dict = {}
    for r in rs:
        out[r[by]] = out.get(r[by], 0) + (r["cost"] or 0)
    return sorted(out, key=lambda k: -out[k])


def _titles() -> dict[str, dict]:
    from . import papers, userdata
    courses = {c["id"]: c["name"] for c in userdata.list_courses()}
    out = {d["id"]: {"title": d["title"], "course": courses.get(d.get("course"), ""), "type": "deck"} for d in library.list_decks()}
    out.update({p["id"]: {"title": p["title"], "course": "", "type": "paper"} for p in papers.list_papers()})
    out.update({k: {"title": v, "course": "", "type": "course"} for k, v in courses.items()})
    return out


def _mine(pay: str):
    """→ (要看的那种计费方式, 两种各有几笔, 按时间排好、补上价格的记录)"""
    everything, own = rows(), prefs()["mine"]
    pays = {"api": sum(not r.get("sub") for r in everything), "sub": sum(bool(r.get("sub")) for r in everything)}
    pay = pay if pays.get(pay) else "api" if pays["api"] or not pays["sub"] else "sub"
    out = []
    for r in everything:
        if bool(r.get("sub")) != (pay == "sub"):
            continue
        r = {"item": "", "what": "other", **r, "cost": r.get("usd")}
        if r["cost"] is None or not r.get("p"):              # 记的时候还不知道价格：现在知道了就补上
            row, kind = prices.find(r.get("prov") or "other", r["model"], own)
            if row:
                r["p"], r["kind"] = prices.unit(row, r["in"] + r["cached"] + r["written"], r["at"]), kind
                r["cost"] = prices.cost(r, r["p"]) if r["cost"] is None else r["cost"]
        out.append(r)
    out.sort(key=lambda r: r["at"])
    return pay, pays, out


def _window(name: str, rs: list[dict], now: datetime):
    first = datetime.fromtimestamp(rs[0]["at"]) if rs else None
    if name not in RANGES:                                   # 没选过：刚开始用的人看 7 天，30 天里只有一根柱子不好看
        name = "7d" if first and first >= _day(now) - timedelta(days=6) else "30d"
    return name, first, span(name, now, first)


def _cut(rs, a: datetime, b: datetime) -> list[dict]:
    return [r for r in rs if a.timestamp() <= r["at"] < b.timestamp()]


def summary(name: str = "", pay: str = "", now: datetime | None = None) -> dict:
    """用量页要的所有数字。钱都是美元，币种由页面换算。"""
    now = now or datetime.now()
    pay, pays, mine = _mine(pay)
    name, first, (a, b, pa, pb, step) = _window(name, mine, now)
    cur = _cut(mine, a, b)
    # 上一段要从头到尾都有记录才比：记录是从它中间开始的话，“涨了一倍”只是因为之前没记
    prev = _cells(_cut(mine, pa, pb), lambda t: t.hour if step == "hour" else (t.date() - pa.date()).days) if pa and first and first < _day(pa) + timedelta(days=1) else None
    titles, used = _titles() if cur else {}, {r["item"] for r in cur}
    return {
        "range": name, "from": a.timestamp(), "to": b.timestamp(), "step": step, "ticks": _ticks(a, b, step), "first": first.timestamp() if first else None,
        "pay": pay, "pays": pays, "now": _total(cur), "cells": _cells(cur, lambda t: t.strftime(TICK[step])), "prev": prev,
        "prevFrom": pa.timestamp() if pa else None, "prevTo": pb.timestamp() if pb else None,
        "order": {k: _order(mine, k) for k in ("model", "what", "item")},              # 颜色按总花费固定，换时间范围不变色
        "models": {r["model"]: {"prov": r.get("prov", ""), "kind": r.get("kind", "")} for r in cur},
        "items": {k: v for k, v in titles.items() if k in used},
        "month": _month(mine, now, first), "prefs": prefs(), "using": _using(prefs()),
    }


def log(name: str = "", pay: str = "", only: dict | None = None, skip: int = 0, now: datetime | None = None, at: str = "") -> dict:
    """一条条的请求，新的在前。only：{"model" / "what" / "item": 只看哪个}，at：只看横轴上的哪一格（2026-12-18、2026-12、09:00）。"""
    pay, _, mine = _mine(pay)
    name, _, (a, b, *_, step) = _window(name, mine, now or datetime.now())
    got = [r for r in reversed(_cut(mine, a, b)) if all(r[k] == v for k, v in (only or {}).items()) and (not at or datetime.fromtimestamp(r["at"]).strftime(TICK[step]) == at)]
    titles = _titles() if got else {}
    keep = ("at", "secs", "prov", "model", "what", "item", "est", "kind", "p", "real", "geo", *PARTS)
    return {"n": len(got), "rows": [{**{k: r[k] for k in keep if r.get(k) is not None}, "usd": r["cost"], "title": titles.get(r["item"], {}).get("title", "")} for r in got[skip:skip + 50]]}


def _using(p: dict) -> dict:
    """现在用的模型和它的价。"""
    s = load_settings()
    if s.get("provider") in ("web", "outline"):
        return {"eng": s["provider"]}
    src, model = prices.source_of(s), (s.get("cli_model") if s.get("provider") == "claude-cli" else s.get("model")) or ""
    row, kind = prices.find(src, model, p["mine"]) if model else (None, "")
    return {"eng": s.get("provider"), "src": src, "model": model, "kind": kind, "row": row}


def _month(rs: list[dict], now: datetime, first: datetime | None) -> dict:
    """这个月花了多少，照最近 7 天的速度到月底会花多少。用了不到 3 天不估。"""
    a = _day(now).replace(day=1)
    end = _day((a + timedelta(days=32)).replace(day=1))
    used = sum(r["cost"] or 0 for r in rs if r["at"] >= a.timestamp())
    out = {"usd": used, "days": (end - a).days, "day": now.day, "guess": None}
    if first:
        since = max(first, now - timedelta(days=7))
        days = (now - since).total_seconds() / 86400
        if (now - first).days >= 3:
            speed = sum(r["cost"] or 0 for r in rs if r["at"] >= since.timestamp()) / days
            out["guess"] = used + speed * (end - now).total_seconds() / 86400
    return out


def to_csv() -> str:
    f = io.StringIO()
    w = csv.writer(f)
    w.writerow(["time", "provider", "model", "purpose", "item", "input", "cache_read", "cache_write", "output", "usd", "price_input", "price_cache_read", "price_cache_write", "price_output",
                "price_from", "subscription", "estimated", "seconds"])
    for r in rows():
        p = r.get("p") or [""] * 4
        # 名字可能来自接口：不让表格软件把它当公式
        safe = lambda s: "'" + s if str(s)[:1] in "=+-@" else s  # noqa: E731
        w.writerow([datetime.fromtimestamp(r["at"]).strftime("%Y-%m-%d %H:%M:%S"), r.get("prov", ""), safe(r["model"]), r.get("what", ""), safe(r.get("item", "")), *(r[k] for k in PARTS),
                    r.get("usd", ""), *p, r.get("kind", ""), int(bool(r.get("sub"))), int(bool(r.get("est"))), r.get("secs", "")])
    return "\ufeff" + f.getvalue()
