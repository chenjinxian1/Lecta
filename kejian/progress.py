"""做题进度：library/_progress/<题库ID>.json

{"answers": {"<题号>": {"a": 选项下标, "at": 时间, "tries": 作答次数, "wrong": 累计答错次数,
                        "fix": 做错之后又做对了几次,
                        "text": 大题里写的答案, "hit": [勾了哪几个采分点], "prev": {上一次的 text / hit}}}}

“这题算对还是错”只在这里判断（state_of / stats），题库列表、阅读页“本页题目”、
导出和服务器判题都用它，避免各写一份。
"""
import time
from pathlib import Path

from . import essay, library
from .config import LIBRARY


def _now() -> float:
    return round(time.time(), 3)


def path(quiz_id: str) -> Path:
    return library.ensure_dir(LIBRARY / "_progress") / f"{quiz_id}.json"


def load(quiz_id: str) -> dict:
    """只读：返回的是缓存里的对象，要改用 record / reset。"""
    return library.read_cached(path(quiz_id), {}).get("answers", {})


def state_of(q: dict, rec: dict | None) -> str:
    """一道题现在的状态：todo（没做）/ right / wrong。"""
    rec = rec or {}
    if "a" not in rec:
        return "todo"
    return "right" if rec["a"] == q.get("ans") else "wrong"


def stats(questions: list[dict], answers: dict) -> dict:
    right = wrong = 0
    for q in questions:
        s = state_of(q, answers.get(str(q["n"])))
        right += s == "right"
        wrong += s == "wrong"
    return {"right": right, "wrong": wrong, "todo": len(questions) - right - wrong, "total": len(questions)}


FIXED = 2          # 做错过的题，之后连续做对几次才算解决、从错题本里拿掉


def fix_of(q: dict, rec: dict | None) -> int | None:
    """错题本里这道题解决到哪一步：None = 不在错题本里；0 = 还没做对；1 = 错过之后做对了一次，再对一次就拿掉。"""
    rec = rec or {}
    if state_of(q, rec) == "wrong":
        return 0
    if not rec.get("wrong"):
        return None
    done = rec.get("fix", 1 if state_of(q, rec) == "right" else 0)      # 旧记录没有 fix：现在是对的，就当做对过一次
    return done if done < FIXED else None


def _clear(rec: dict):
    """清空一题的作答。大题写过的答案和勾选挪到 prev，重做之后还能对照上次漏了什么。"""
    rec.pop("a", None)
    rec.pop("at", None)
    old = {k: rec.pop(k) for k in ("text", "hit") if k in rec}
    if old.get("text") or old.get("hit"):
        rec["prev"] = old


def _put(rec: dict, text, hit):
    if text is not None:
        rec["text"] = str(text)[:essay.TEXT]
    if hit is not None:
        rec["hit"] = sorted({int(i) for i in hit if 0 <= int(i) < essay.MAX_POINTS})


def draft(quiz_id: str, n: int, text: str | None = None, hit: list | None = None):
    """大题写到一半：只存写的内容和勾选，不算做过。"""
    with library._lock:
        p = path(quiz_id)
        data = library._read(p, {})
        _put(data.setdefault("answers", {}).setdefault(str(n), {"tries": 0, "wrong": 0}), text, hit)
        library._write(p, data)


def record(quiz_id: str, n: int, a: int | None, correct: bool | None = None, text: str | None = None,
           hit: list | None = None, amend: bool = False):
    """a=None 表示清空这题的作答（重做）；保留累计的 tries / wrong 方便找薄弱点。
    text / hit 是大题里写的答案和勾选（错题本里重做时和自评一起交上来，之前那次挪到 prev）。
    amend=True：刚才点错了，改成 a，不算又做了一次。"""
    with library._lock:
        p = path(quiz_id)
        data = library._read(p, {})
        ans = data.setdefault("answers", {})
        rec = ans.get(str(n), {"tries": 0, "wrong": 0})
        if a is None:
            _clear(rec)
        else:
            if amend and "a" in rec:          # 先把刚才那一次的影响退回去
                rec["tries"] = max(0, rec.get("tries", 0) - 1)
                if rec["a"] != 0:
                    rec["wrong"] = max(0, rec.get("wrong", 0) - 1)
                    if not rec["wrong"]:
                        rec.pop("fix", None)
                elif rec.get("fix"):
                    rec["fix"] -= 1
            elif "a" in rec and (text is not None or hit is not None):
                _clear(rec)
            _put(rec, text, hit)
            rec.update(a=int(a), at=_now(), tries=rec.get("tries", 0) + 1)
            if correct is False:
                rec.update(wrong=rec.get("wrong", 0) + 1, fix=0)
            elif correct and rec.get("wrong"):
                rec["fix"] = rec.get("fix", 0) + 1
        ans[str(n)] = rec
        library._write(p, data)


def reset(quiz_id: str, only: list[int] | None = None):
    with library._lock:
        p = path(quiz_id)
        data = library._read(p, {})
        for k, rec in data.get("answers", {}).items():
            if only is None or int(k) in only:
                _clear(rec)
        library._write(p, data)


def import_answers(quiz_id: str, answers: dict, questions: list[dict]):
    """把浏览器里旧的作答记录（{题号: 选项}）迁移进来，已有记录不覆盖。"""
    right = {q["n"]: q["ans"] for q in questions}
    with library._lock:
        p = path(quiz_id)
        data = library._read(p, {})
        ans = data.setdefault("answers", {})
        for k, a in (answers or {}).items():
            if str(k) in ans or not str(k).isdigit():
                continue
            ans[str(k)] = {"a": int(a), "at": _now(), "tries": 1, "wrong": int(int(a) != right.get(int(k)))}
        library._write(p, data)


def remove(quiz_id: str):
    p = path(quiz_id)
    if p.is_file():
        p.unlink()
