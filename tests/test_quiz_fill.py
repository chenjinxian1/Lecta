"""填空题：校验、导入、作答记录、导出。"""
import json
import unittest

import _env  # noqa: F401  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import quiz


def _data(**kw):
    return {"title": "填空", "questions": [{"q": "A ___ and ____.", "blanks": ["x|y", "*"], "pool": ["p|pp", "r"], **kw}]}


class FillTest(unittest.TestCase):
    def test_roundtrip(self):
        norm, errs = quiz.validate(_data(exp_zh="讲解"))
        self.assertEqual(errs, [])
        q = norm["questions"][0]
        self.assertEqual((q["blanks"], q["pool"], q["opts"][0], q["ans"]), (["x|y", "*"], ["p|pp", "r"], "x; p", 0))
        self.assertEqual(quiz.validate(json.loads(json.dumps(norm)))[0]["questions"][0], q)      # 再导入一次不变
        qid = quiz.save_quiz(norm)
        self.assertEqual(quiz.answer(qid, 1, 1)["state"], "wrong")
        md = quiz.export_markdown(qid)
        self.assertIn("答案：x; p", md)
        self.assertNotIn("not correct", md)
        self.assertEqual(quiz.answer(qid, 1, 0)["state"], "right")

    def test_errors(self):
        self.assertIn("数量要一致", quiz.validate(_data(q="only ___"))[1][0])
        self.assertIn("不够", quiz.validate(_data(blanks=["*", "*"], pool=["p"]))[1][0])
        self.assertIn("非空", quiz.validate(_data(blanks=[""]))[1][0])


if __name__ == "__main__":
    unittest.main()
