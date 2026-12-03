"""单词复习的排期：FSRS（Free Spaced Repetition Scheduler，Anki 23.10+ 和 open-spaced-repetition 用的算法）。

每个词记两个量：
    stability   记忆稳定性（天）：过了这么多天，大约还有 90% 的把握记得
    difficulty  难度 1–10：越难，每次复习后稳定性涨得越慢
再加上状态 state：new（没学过）→ learning（刚学，几分钟后再见）→ review（按天复习）；忘了进 relearning。

评分 again / hard / good / easy 对应 1–4。参数用 FSRS-5 的默认值，目标记忆保持率 90%。
旧版的“等级 0–7 + 固定间隔”数据第一次复习时自动换算过来。
"""
import math
import time

DAY = 86400
W = (0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
     1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621)
DECAY, FACTOR = -0.5, 19 / 81
RETENTION = 0.9
MAX_DAYS = 36500
GRADES = {"again": 1, "hard": 2, "good": 3, "easy": 4}
# 刚学 / 忘了之后的短间隔（秒）：忘了 1 分钟，模糊 6 分钟，认识 10 分钟后再确认一次就毕业
LEARN = {1: 60, 2: 6 * 60, 3: 10 * 60}
OLD_DAYS = [0, 1, 2, 4, 7, 15, 30, 60]       # 旧版等级对应的间隔
LEVEL_DAYS = [0, 1, 3, 7, 14, 30, 60, 120]   # 显示用的“熟练度”0–7：按稳定性分档


def _clamp_d(d: float) -> float:
    return min(10.0, max(1.0, d))


def _init_d(g: int) -> float:
    return _clamp_d(W[4] - math.exp(W[5] * (g - 1)) + 1)


def _next_d(d: float, g: int) -> float:
    delta = -W[6] * (g - 3)
    d2 = d + delta * (10 - d) / 9                    # 越接近 10 涨得越慢
    return _clamp_d(W[7] * _init_d(4) + (1 - W[7]) * d2)


def retrievability(elapsed_days: float, s: float) -> float:
    return (1 + FACTOR * max(0.0, elapsed_days) / max(s, 0.01)) ** DECAY


def interval(s: float) -> int:
    """稳定性 → 下次复习间隔（天）。保持率 90% 时间隔正好约等于稳定性。"""
    days = s / FACTOR * (RETENTION ** (1 / DECAY) - 1)
    return int(min(MAX_DAYS, max(1, round(days))))


def _recall_s(d: float, s: float, r: float, g: int) -> float:
    hard = W[15] if g == 2 else 1
    easy = W[16] if g == 4 else 1
    return s * (math.exp(W[8]) * (11 - d) * s ** -W[9] * (math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1)


def _forget_s(d: float, s: float, r: float) -> float:
    return min(s, W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * math.exp(W[14] * (1 - r)))


def _short_s(s: float, g: int) -> float:
    return s * math.exp(W[17] * (g - 3 + W[18]))


def normalize(srs: dict | None) -> dict:
    """补全字段；旧版（只有 level）的数据换算成 FSRS 的稳定性和难度。"""
    s = dict(srs or {})
    s.setdefault("reps", 0)
    s.setdefault("lapses", 0)
    s.setdefault("last", 0)
    s.setdefault("due", 0)
    if "state" not in s:
        if not s["reps"]:
            s["state"] = "new"
        else:
            lvl = max(0, min(len(OLD_DAYS) - 1, int(s.get("level") or 0)))
            s.update(state="review" if lvl else "learning", stability=float(max(0.5, OLD_DAYS[lvl])),
                     difficulty=_clamp_d(5.0 + min(3, s["lapses"]) * 0.8))
    s.setdefault("level", level_of(s))
    return s


def level_of(s: dict) -> int:
    if s.get("state", "new") == "new" or not s.get("stability"):
        return 0
    st = s["stability"]
    return max(i for i, d in enumerate(LEVEL_DAYS) if st >= d or i == 0) if s.get("state") == "review" else 0


def schedule(srs: dict | None, grade: str, now: float | None = None) -> dict:
    """按评分算出新的复习状态（不改原对象）。"""
    g = GRADES.get(grade)
    if not g:
        raise ValueError("grade 只能是 again / hard / good / easy")
    now = time.time() if now is None else now
    s = normalize(srs)
    state = s["state"]
    if state == "new":
        s["stability"], s["difficulty"] = W[g - 1], _init_d(g)
        s["first"] = now
        if g == 4:
            state, due = "review", now + interval(s["stability"]) * DAY
        else:
            state, due = "learning", now + LEARN[g]
    else:
        st, d = float(s.get("stability") or 0.5), float(s.get("difficulty") or 5)
        elapsed = (now - (s.get("last") or now)) / DAY
        s["difficulty"] = _next_d(d, g)
        if state in ("learning", "relearning") or elapsed < 1:
            # 同一天里的复习：短期稳定性
            s["stability"] = max(0.1, _short_s(st, g))
            if state in ("learning", "relearning") and g in (1, 2):
                due = now + LEARN[g]
            elif state in ("learning", "relearning"):
                state = "review"
                ivl = interval(s["stability"])
                due = now + (max(ivl, 2) if g == 4 else ivl) * DAY
            elif g == 1:
                s["lapses"] += 1
                state, due = "relearning", now + LEARN[1]
            else:
                due = now + interval(s["stability"]) * DAY
        else:
            r = retrievability(elapsed, st)
            if g == 1:
                s["stability"] = max(0.1, _forget_s(d, st, r))
                s["lapses"] += 1
                state, due = "relearning", now + LEARN[1]
            else:
                s["stability"] = _recall_s(d, st, r, g)
                # 保证 hard < good < easy 的间隔顺序
                ivl = interval(s["stability"])
                if g == 3:
                    ivl = max(ivl, interval(_recall_s(d, st, r, 2)) + 1)
                if g == 4:
                    ivl = max(ivl, interval(_recall_s(d, st, r, 3)) + 1)
                due = now + ivl * DAY
    s["stability"] = round(s["stability"], 4)
    s["difficulty"] = round(s["difficulty"], 4)
    s.update(state=state, due=round(due, 3), reps=s["reps"] + 1, last=now)
    s["level"] = level_of(s)
    return s


def preview(srs: dict | None, now: float | None = None) -> dict:
    """四个评分各自的下次间隔（秒），显示在按钮上。"""
    now = time.time() if now is None else now
    return {k: round(schedule(srs, k, now)["due"] - now) for k in GRADES}
