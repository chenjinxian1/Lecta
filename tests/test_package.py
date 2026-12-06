"""课程资源包（.lecta.zip）、批量操作、批量出题。

python -m unittest discover -s tests -v
"""
import io
import json
import time
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import __main__ as cli, ai, api, config, importer, jobs, library, package, quiz, server, studio, userdata  # noqa: E402
import make_demo_pdf  # noqa: E402

TMP = _env.TMP


def _deck(title):
    p = TMP / "package-demo.pdf"
    if not p.exists():
        make_demo_pdf.main(str(p))
    return importer.import_file(p, title=title)


QUIZ = {"questions": [{"n": 1, "chapter": "1", "page": 2, "q": "What is demand?", "opts": ["a", "b", "c", "d"], "ans": 1,
                       "exp_zh": "因为……"}]}


class TestPackage(unittest.TestCase):
    def setUp(self):
        self.cid = userdata.add_course("Pack Course " + str(time.time()), "PK101")["id"]
        self.name = userdata.get_course(self.cid)["name"]
        self.a, self.b = _deck("pack a"), _deck("pack b")
        for d in (self.a, self.b):
            library.set_course(d, self.cid)
        library.save_note(self.a, 1, {"t": "讲解一", "s": "核心", "p": ["要点"], "k": [], "tip": ""})
        userdata.save_page_marks(self.a, 1, {"star": True, "note": "我的笔记", "hl": []})
        self.qid = quiz.save_quiz({**QUIZ, "title": "pack a · 自测", "course": self.cid,
                                   "chapters": {"1": {"title": "pack a", "deck": self.a}}})

    def _remove_all(self):
        for d in (self.a, self.b):
            library.delete(d)
        quiz.delete_quiz(self.qid)
        userdata.delete_course(self.cid)

    def test_roundtrip(self):
        out = TMP / "course.lecta.zip"
        man = package.build(out, course=self.cid)
        self.assertEqual({d["id"] for d in man["decks"]}, {self.a, self.b})
        with zipfile.ZipFile(out) as z:
            names = set(z.namelist())
        self.assertIn(f"decks/{self.a}/pages/001.jpg", names)
        self.assertIn(f"decks/{self.a}/notes.json", names)
        self.assertNotIn(f"decks/{self.a}/marks.json", names)          # 默认不带个人标注
        self.assertNotIn(f"decks/{self.a}/source.pdf", names)
        self.assertIn(f"quizzes/{self.qid}.json", names)
        self.assertEqual(package.file_name(man), f"{self.name}.lecta.zip")

        self._remove_all()                                              # 模拟另一台电脑
        r = package.install(out)
        self.assertEqual(sorted(r["decks"]), sorted([self.a, self.b]))
        self.assertEqual(r["quizzes"], [self.qid])
        c = userdata.get_course(r["course"])
        self.assertEqual((c["name"], c["code"]), (self.name, "PK101"))
        self.assertEqual(library.get_deck(self.a)["course"], r["course"])
        self.assertEqual(library.load_notes(library.deck_dir(self.a))["1"]["t"], "讲解一")
        self.assertEqual(userdata.load_marks(self.a), {})
        q = quiz.get_quiz(self.qid)
        self.assertEqual(q["chapters"]["1"]["deck"], self.a)
        self.assertEqual(q["course"], r["course"])

        r2 = package.install(out)                                       # 再装一次：都跳过
        self.assertEqual((r2["decks"], r2["quizzes"]), ([], []))
        self.assertEqual(len(r2["skipped"]), 3)

    def test_id_clash_gets_new_id_and_quiz_follows(self):
        out = TMP / "clash.lecta.zip"
        package.build(out, decks=[self.a], quizzes=[self.qid], marks=True)
        library.rename(self.a, "changed locally")                      # 同 ID、不同内容
        quiz.update_meta(self.qid, title="changed quiz")
        r = package.install(out, course=self.cid)
        self.assertEqual(len(r["decks"]), 1)
        new = r["decks"][0]
        self.assertNotEqual(new, self.a)
        self.assertEqual(library.get_deck(new)["title"], "pack a")
        self.assertTrue(userdata.load_marks(new)["1"]["star"])           # 选了带标注
        self.assertNotEqual(r["quizzes"][0], self.qid)
        self.assertEqual(quiz.get_quiz(r["quizzes"][0])["chapters"]["1"]["deck"], new)

    def test_quiz_without_its_deck(self):
        out = TMP / "quiz-only.lecta.zip"
        package.build(out, quizzes=[self.qid])
        self._remove_all()
        r = package.install(out)
        self.assertIsNone(r["course"])                                  # 没有课程信息：放进未分类
        ch = quiz.get_quiz(r["quizzes"][0])["chapters"]["1"]
        self.assertEqual(ch["deck_title"], "pack a")
        if ch["deck"]:                    # 本机正好有同名课件（别的测试留下的）就自动关联上
            self.assertEqual(library.get_deck(ch["deck"])["title"], "pack a")

    def test_hostile_zip(self):
        bad = TMP / "evil.zip"
        with zipfile.ZipFile(bad, "w") as z:
            z.writestr(package.MANIFEST, json.dumps({"format": package.FORMAT, "version": 1}))
            z.writestr("../evil.txt", "x")
            z.writestr("decks/../../evil2.json", "{}")
            z.writestr("decks/ok-deck/deck.json", json.dumps({"title": "ok", "pages": [{"n": 1}]}))
            z.writestr("decks/ok-deck/pages/../../../evil3.jpg", "x")
            z.writestr("decks/ok-deck/run.exe", "x")
        r = package.install(bad)
        self.assertEqual(r["decks"], ["ok-deck"])
        for p in (TMP.parent / "evil.txt", TMP / "evil2.json", TMP.parent / "evil3.jpg", TMP / "ok-deck" / "run.exe"):
            self.assertFalse(p.exists(), p)
        self.assertFalse(any(x.name.startswith(".lecta-import-") for x in TMP.iterdir()))
        library.delete("ok-deck")
        notzip = TMP / "not.zip"
        notzip.write_text("hello")
        with self.assertRaises(package.PackageError):
            package.install(notzip)
        other = TMP / "other.zip"
        with zipfile.ZipFile(other, "w") as z:
            z.writestr("readme.txt", "hi")
        with self.assertRaises(package.PackageError):
            package.install(other)

    def test_cli(self):
        out = TMP / "cli.lecta.zip"
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertEqual(cli.main(["pack", self.cid, "--out", str(out)]), 0)
        self.assertIn("2 份课件，1 套题", buf.getvalue())
        self._remove_all()
        with redirect_stdout(buf):
            self.assertEqual(cli.main(["unpack", str(out)]), 0)
        self.assertTrue(library.deck_dir(self.a))


class TestBulkAndBatchQuiz(unittest.TestCase):
    def test_bulk_move_delete(self):
        c1 = userdata.add_course("Bulk One")["id"]
        a, b = _deck("bulk a"), _deck("bulk b")
        z = quiz.save_quiz({**QUIZ, "title": "bulk quiz"})
        r = api.bulk({"action": "move", "course": c1, "decks": [a, b, "nope"], "quizzes": [z]})
        self.assertEqual(r["done"], 3)
        self.assertEqual([x["id"] for x in r["failed"]], ["nope"])
        self.assertEqual(library.get_deck(b)["course"], c1)
        self.assertEqual(library._read(quiz.quiz_path(z), {})["course"], c1)
        r = api.bulk({"action": "move", "course": None, "decks": [a]})
        self.assertNotEqual(library.get_deck(a).get("course"), c1)
        r = api.bulk({"action": "delete", "decks": [a, b], "quizzes": [z]})
        self.assertEqual(r["done"], 3)
        with self.assertRaises(KeyError):
            library.deck_dir(a)
        with self.assertRaises(api.ApiError):
            api.bulk({"action": "explode", "decks": [a]})

    def test_quiz_per_deck(self):
        a, b = _deck("batch a"), _deck("batch b")
        reply = "```json\n" + json.dumps({"questions": [{"chapter": "1", "page": 1, "q": "Q?", "opts": ["w", "x", "y", "z"],
                                                         "ans": "A", "exp_en": "because"}]}) + "\n```"
        config.save_settings({"provider": "claude-cli", "language": "zh"})
        try:
            with mock.patch.object(ai, "complete_text", side_effect=[reply, "sorry, no JSON"]):
                job = jobs.start_quiz_batch([a, b], count=5)
                jobs.wait(job, timeout=10)
        finally:
            config.save_settings({"provider": "web"})
        self.assertEqual(job["status"], "done", job)
        ok = [x for x in job["result"] if "id" in x]
        self.assertEqual(len(ok), 1)
        self.assertEqual(ok[0]["title"], "batch a · 自测")
        self.assertEqual(quiz.get_quiz(ok[0]["id"])["chapters"]["1"]["deck"], a)
        self.assertEqual(job["result"][1]["deck"], b)
        self.assertIn("error", job["result"][1])
        with self.assertRaises(ValueError):
            jobs.start_quiz_batch([a])                                  # 网页版模式不能自动


if __name__ == "__main__":
    unittest.main()


class TestPageQuestions(unittest.TestCase):
    def test_questions_for_deck_by_page_with_state(self):
        a, b = _deck("pq a"), _deck("pq b")
        qid = quiz.save_quiz({"title": "pq", "chapters": {"1": {"title": "a", "deck": a}, "2": {"title": "b", "deck": b}},
                              "questions": [{"n": 1, "chapter": "1", "page": 2, "q": "Q one", "q_zh": "第一题", "opts": ["a", "b"], "ans": 1},
                                            {"n": 2, "chapter": "1", "page": 3, "q": "Q two", "opts": ["a", "b"], "ans": 0},
                                            {"n": 3, "chapter": "2", "page": 2, "q": "other deck", "opts": ["a", "b"], "ans": 0},
                                            {"n": 4, "chapter": "1", "q": "no page", "opts": ["a", "b"], "ans": 0}]})
        try:
            userdata.record_answer(qid, 1, 0, False)
            userdata.record_answer(qid, 2, 0, True)
            got = {x["n"]: x for x in quiz.questions_for_deck(a) if x["quiz"] == qid}
            self.assertEqual(sorted(got), [1, 2])
            self.assertEqual((got[1]["page"], got[1]["state"], got[1]["q_zh"]), (2, "wrong", "第一题"))
            self.assertEqual(got[2]["state"], "right")
            self.assertEqual([x["n"] for x in quiz.questions_for_deck(b) if x["quiz"] == qid], [3])
            self.assertEqual(quiz.questions_for_deck(b)[0]["state"], "todo")
        finally:
            quiz.delete_quiz(qid)
            library.delete(a)
            library.delete(b)
