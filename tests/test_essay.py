"""大题：校验、草稿、自评、错题本、导出、提示词。"""
import json
import unittest

import _env  # noqa: F401  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import essay, progress, quiz, search, studio


def _q(**kw):
    return {"q": "Compare X and Y.", "kind": "compare",
            "points": [{"t": "X", "en": "X is fast.", "page": 3, "marks": 2, "keys": ["fast"]}, {"t": "Y", "page": 5, "marks": 3}], **kw}


def _save(*qs):
    norm, errs = quiz.validate({"title": "大题测试", "questions": list(qs) or [_q()]})
    assert not errs, errs
    return quiz.save_quiz(norm)


class EssayTest(unittest.TestCase):
    def test_validate(self):
        norm, errs = quiz.validate({"questions": [_q(frame="先定义\n再比较", model="Answer. [1]", kind="???"), {"q": "a?", "opts": ["1", "2"], "ans": 0}]})
        self.assertEqual(errs, [])
        q = norm["questions"][0]
        self.assertEqual((q["marks"], q["page"], q["ans"], len(q["opts"]), q["frame"]), (5, 3, 0, 2, ["先定义", "再比较"]))
        self.assertNotIn("kind", q)
        self.assertEqual(quiz.validate(json.loads(json.dumps(norm)))[0]["questions"], norm["questions"])      # 再导入一次不变
        self.assertNotIn("points", norm["questions"][1])
        self.assertEqual(essay.pages_of(q), [3, 5])

    def test_errors(self):
        bad = lambda **kw: quiz.validate({"questions": [_q(**kw)]})[1][0]
        self.assertIn("points 需要", bad(points=[]))
        self.assertIn("points 需要", bad(points="x"))
        self.assertIn("缺少名字", bad(points=[{"marks": 2}]))
        self.assertIn("整数", bad(points=[{"t": "a", "page": "x"}]))

    def test_draft_then_rate(self):
        qid = _save()
        quiz.draft(qid, 1, text="X is fast", hit=[0, 0, 99, -1])
        rec = progress.load(qid)["1"]
        self.assertEqual((rec["text"], rec["hit"], "a" in rec), ("X is fast", [0], False))
        self.assertEqual(quiz.list_quizzes()[0]["essay"], 1)
        self.assertEqual(quiz.answer(qid, 1, 1)["state"], "wrong")
        md = quiz.export_markdown(qid)
        self.assertIn("> X is fast", md)
        self.assertIn("2. Y [3 分] · 第 5 页 · **漏了这一条**", md)
        self.assertNotIn(essay.OPTS[0], md)
        # 点错了改成“会了”：不算又做一次，也不留在错题本
        self.assertEqual(quiz.answer(qid, 1, 0, amend=True)["state"], "right")
        rec = progress.load(qid)["1"]
        self.assertEqual((rec["tries"], rec["wrong"], "fix" in rec), (1, 0, False))
        # 重做：写的内容挪到 prev
        quiz.answer(qid, 1, None)
        rec = progress.load(qid)["1"]
        self.assertEqual((rec["prev"]["hit"], "text" in rec, "a" in rec), ([0], False, False))
        self.assertEqual(essay.missed(quiz._raw(qid)["questions"][0], rec), [1])
        quiz.delete_quiz(qid)

    def test_mistakes_round_keeps_last_try(self):
        qid = _save()
        quiz.draft(qid, 1, text="first", hit=[1])
        quiz.answer(qid, 1, 1)
        m = quiz.mistakes()
        i = next(q["n"] for q in m["questions"] if q["src"]["quiz"] == qid)
        self.assertEqual(m["progress"][str(i)]["prev"], {"text": "first", "hit": [1]})
        quiz.answer(qid, 1, 0, text="second", hit=[0, 1])
        rec = progress.load(qid)["1"]
        self.assertEqual((rec["text"], rec["prev"]["text"], rec["fix"], rec["tries"]), ("second", "first", 1, 2))
        quiz.delete_quiz(qid)

    def test_draft_only_for_essays(self):
        qid = _save({"q": "a?", "opts": ["1", "2"], "ans": 0})
        with self.assertRaises(ValueError):
            quiz.draft(qid, 1, text="x")
        quiz.delete_quiz(qid)

    def test_search_uses_points(self):
        self.assertEqual(essay.texts(_q()), ["X", "X is fast.", "Y"])
        qid = _save(_q(points=[{"t": "Zygomorphic loafing"}]))
        hits = search._quiz_docs(quiz.quiz_path(qid))
        self.assertIn("zygomorphic", str(hits).lower())
        self.assertNotIn(essay.OPTS[1], str(hits))
        quiz.delete_quiz(qid)

    def test_prompt_and_truncated_reply(self):
        rules, fmt = "\n".join(essay.prompt_rules(5, "zh")), essay.prompt_format("zh")
        self.assertIn("Write 5 long-answer", rules)
        self.assertNotIn("%", rules + fmt)
        self.assertNotIn("q_zh\":", essay.prompt_format("en"))
        shown = json.loads(fmt.split("```json\n")[1].split("```")[0])          # 给 AI 看的例子自己要合格
        self.assertEqual(quiz.validate(shown)[1], [])
        self.assertEqual([studio.quiz_count(n, "essay") for n in (0, 1, 99)], [5, 1, 20])
        cut = json.dumps({"title": "t", "questions": [_q(), _q(q="second")]})[:-60]
        got = [x for x in studio._payload(cut) if x.get("q")]
        self.assertEqual(len(got), 1)


if __name__ == "__main__":
    unittest.main()
