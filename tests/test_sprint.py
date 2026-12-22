"""考前冲刺：校验、保存、进度记录、备份。"""
import unittest

import _env  # noqa: F401  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import backup, sprint


def _data(**kw):
    d = {"id": "t-sprint", "title": "测试冲刺", "exam": "2027-01-15",
         "chapters": [{"key": "11", "title": "Power", "decks": []}],
         "traps": [{"id": "sibling", "t": "同族混淆"}],
         "families": [{"id": "bases", "ch": "11", "name": "Bases of power", "members": [
             {"term": "Coercive power", "signals": ["threaten"]}, {"term": "Reward power"}]}],
         "signals": [{"id": "s1", "fam": "bases", "text": "She threatens to cut his shifts.", "ans": "Coercive power"},
                     {"id": "s2", "fam": "bases", "text": "x", "ans": "Expert power"}],
         "stems": [{"id": "q1", "fam": "bases", "q": "Ann runs a shop. She says she will cut his hours if he is late. Which base?",
                    "key": "She says she will cut his hours if he is late.", "opts": ["Coercive", "Reward"], "ans": 0, "trap": "sibling"},
                   {"id": "q2", "q": "Bad.", "opts": ["a"], "ans": 0}],
         "plan": [{"day": 2, "tasks": [{"kind": "stem", "ref": "ch=11"}]}, {"day": 1, "tasks": [{"kind": "nope"}]}]}
    d.update(kw)
    return d


class SprintTest(unittest.TestCase):
    def test_validate(self):
        out, warn = sprint.validate(_data())
        self.assertEqual([s["id"] for s in out["signals"]], ["s1"])             # 答案不是族成员的被跳过
        self.assertEqual([q["id"] for q in out["stems"]], ["q1"])               # 选项不够的被跳过
        self.assertEqual([d["day"] for d in out["plan"]], [1, 2])
        self.assertEqual(out["plan"][1]["tasks"][0]["id"], "d2-1")
        self.assertTrue(any("Expert power" in w for w in warn))
        out, warn = sprint.validate(_data(stems=[dict(_data()["stems"][0], key="not in the stem")]))
        self.assertEqual(out["stems"][0]["key"], "")
        with self.assertRaises(sprint.SprintError):
            sprint.validate(_data(exam="15/01/2027"))
        with self.assertRaises(sprint.SprintError):
            sprint.validate(_data(families=_data()["families"] * 2))

    def test_save_and_progress(self):
        sid, _ = sprint.save(_data())
        self.assertEqual(sid, "t-sprint")
        self.assertIn("t-sprint", [s["id"] for s in sprint.list_sprints()])
        p = sprint.record(sid, [{"op": "answer", "item": "q:q1", "ok": False, "hit": True, "ms": 41000},
                                {"op": "answer", "item": "q:q1", "ok": True},
                                {"op": "answer", "item": "../x", "ok": True},
                                {"op": "task", "date": "2027-01-01", "task": "d1-1", "on": True},
                                {"op": "exam", "exam": "2027-01-20"}])
        it = p["items"]["q:q1"]
        self.assertEqual((it["n"], it["ok"], it["box"], it["hit"], it["ms"]), (2, 1, 1, True, 41000))
        self.assertEqual(len(p["items"]), 1)
        self.assertEqual(p["done"]["2027-01-01"], ["d1-1"])
        sprint.record(sid, [{"op": "task", "date": "2027-01-01", "task": "d1-1", "on": False}])
        got = sprint.get(sid)
        self.assertEqual((got["progress"]["done"]["2027-01-01"], got["progress"]["exam"]), ([], "2027-01-20"))
        sprint.save(_data(title="改名"))                                          # 重新保存不动进度
        self.assertEqual(sprint.get(sid)["progress"]["items"]["q:q1"]["n"], 2)
        names = {f.name for f in backup.files()}
        self.assertTrue({"t-sprint.json", "t-sprint.progress.json"} <= names)
        with self.assertRaises(sprint.SprintError):
            sprint.get("../etc")


if __name__ == "__main__":
    unittest.main()
