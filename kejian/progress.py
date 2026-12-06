"""做题进度：library/_progress/<题库ID>.json

{"answers": {"<题号>": {"a": 选项下标, "at": 时间, "tries": 作答次数, "wrong": 累计答错次数}}}

“这题算对还是错”只在这里判断（state_of / stats），题库列表、阅读页“本页题目”、
导出和服务器判题都用它，避免各写一份。
"""
import time
from pathlib import Path

from . import library
from .config import LIBRARY


def _now() -> float:
    return round(time.time(), 3)


def path(quiz_id: str) -> Path:
    d = LIBRARY / "_progress"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{quiz_id}.json"


def load(quiz_id: str) -> dict:
    return library._read(path(quiz_id), {}).get("answers", {})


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


def record(quiz_id: str, n: int, a: int | None, correct: bool | None = None):
    """a=None 表示清空这题的作答（重做）；保留累计的 tries / wrong 方便找薄弱点。"""
    with library._lock:
        p = path(quiz_id)
        data = library._read(p, {})
        ans = data.setdefault("answers", {})
        rec = ans.get(str(n), {"tries": 0, "wrong": 0})
        if a is None:
            rec.pop("a", None)
            rec.pop("at", None)
        else:
            rec.update(a=int(a), at=_now(), tries=rec.get("tries", 0) + 1)
            if correct is False:
                rec["wrong"] = rec.get("wrong", 0) + 1
        ans[str(n)] = rec
        library._write(p, data)


def reset(quiz_id: str, only: list[int] | None = None):
    with library._lock:
        p = path(quiz_id)
        data = library._read(p, {})
        for k, rec in data.get("answers", {}).items():
            if only is None or int(k) in only:
                rec.pop("a", None)
                rec.pop("at", None)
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
