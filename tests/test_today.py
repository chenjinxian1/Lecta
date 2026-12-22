"""首页“今天”背后的数据：读到哪、错题本、今日任务、单词统计、全局搜索；以及接口的压缩、304 和长连接。"""
import datetime as dt
import gzip
import http.client
import json
import threading
import time
import unittest
from unittest import mock

import _env  # noqa: F401  —— 必须在导入 kejian 之前（共用临时课件库）
import make_demo_pdf
from kejian import importer, library, quiz, reading, search, server, sprint, userdata


def setUpModule():
    global CID, DECK, QUIZ, OTHER
    pdf = _env.TMP / "today-demo.pdf"
    if not pdf.exists():
        make_demo_pdf.main(str(pdf))
    CID = userdata.add_course("Today Course", "TD101")["id"]
    DECK = importer.import_file(pdf, title="Today Deck")
    library.set_course(DECK, CID)
    library.save_note(DECK, 2, {"t": "独角鲸定律", "s": "只在这一页出现的说法。", "p": [], "k": [], "tip": ""})
    q = lambda n, text: {"n": n, "chapter": "1", "page": 1, "q": text, "opts": ["a", "b"], "ans": 0}  # noqa: E731
    QUIZ = quiz.save_quiz({"title": "Today Quiz", "course": CID, "chapters": {"1": {"title": "Today Deck", "deck": DECK}},
                           "questions": [q(1, "Zanzibar question one?"), q(2, "Second?"), q(3, "Third?")]})
    OTHER = quiz.save_quiz({"title": "Today Loose Quiz", "chapters": {}, "questions": [q(1, "Loose one?")]})


class ReadingTest(unittest.TestCase):
    def setUp(self):
        self.pages = library.summary(library.deck_dir(DECK))["pages"]

    def test_furthest_page_never_goes_back(self):
        reading.record(DECK, 3)
        r = reading.record(DECK, 1)
        self.assertEqual((r["page"], r["max"]), (1, 3))
        self.assertEqual(reading.record(DECK, "intro")["max"], 3)
        self.assertEqual(reading.record(DECK, 999)["page"], self.pages)            # 超出的页码收到最后一页
        self.assertEqual(reading.record(DECK, "summary")["max"], self.pages)

    def test_late_offline_record_keeps_newer_position(self):
        reading.record(DECK, 2)
        r = reading.record(DECK, 1, reached=4, at=time.time() - 3600)               # 手机一小时前读的，现在才同步
        self.assertEqual(r["page"], 2)
        self.assertGreaterEqual(r["max"], 4)

    def test_rejects_nonsense(self):
        for bad in ("x", None, True, [1]):
            with self.assertRaises(ValueError):
                reading.record(DECK, bad)


class MistakesTest(unittest.TestCase):
    def of(self, course=None):
        m = quiz.mistakes(course)
        return m, {(x["src"]["quiz"], x["src"]["n"]): x["fix"] for x in m["questions"]}

    def test_leaves_after_two_right_answers(self):
        quiz.answer(QUIZ, 1, 1)
        self.assertEqual(self.of(CID)[1][(QUIZ, 1)], 0)
        quiz.answer(QUIZ, 1, 0)
        self.assertEqual(self.of(CID)[1][(QUIZ, 1)], 1)
        quiz.answer(QUIZ, 1, 0)
        self.assertNotIn((QUIZ, 1), self.of(CID)[1])
        quiz.answer(QUIZ, 1, 1)                                                      # 又错了：回来，重新数
        self.assertEqual(self.of(CID)[1][(QUIZ, 1)], 0)
        quiz.answer(QUIZ, 1, None)

    def test_course_filter_order_and_count(self):
        quiz.answer(QUIZ, 2, 1)
        quiz.answer(QUIZ, 3, 1)
        quiz.answer(QUIZ, 3, 0)
        quiz.answer(OTHER, 1, 1)
        m, got = self.of(CID)
        self.assertEqual({k[0] for k in got}, {QUIZ})
        self.assertEqual([x["n"] for x in m["questions"]], list(range(1, len(m["questions"]) + 1)))      # 题号重新排
        self.assertEqual([x["fix"] for x in m["questions"]], sorted(x["fix"] for x in m["questions"]))    # 还没做对的在前
        loose = {k[0] for k in self.of("-")[1]}                                      # 别的测试也可能留下没归课程的题库
        self.assertIn(OTHER, loose)
        self.assertEqual([z["id"] for z in quiz.list_quizzes() if z["id"] in loose and z.get("course")], [])
        self.assertEqual(quiz.mistakes(CID, limit=1)["total"], m["total"])
        self.assertEqual(len(quiz.mistakes(CID, limit=1)["questions"]), 1)
        brief = next(z for z in quiz.list_quizzes() if z["id"] == QUIZ)
        self.assertEqual(brief["mistakes"], m["total"])


class TodayTest(unittest.TestCase):
    def test_day_follows_exam_date(self):
        plan = [{"day": i, "focus": f"F{i}", "tasks": [{"kind": "stem", "ref": "ch=1", "label": f"T{i}", "min": 10}]} for i in (1, 2, 3)]
        sid, _ = sprint.save({"id": "t-today", "title": "Today Sprint", "exam": "2027-03-10", "chapters": [{"key": "1", "title": "One", "decks": []}],
                              "traps": [], "families": [], "signals": [], "stems": [], "plan": plan})
        day = lambda s: next((x for x in sprint.today(dt.date.fromisoformat(s)) if x["id"] == sid), None)  # noqa: E731
        self.assertIsNone(day("2027-03-06"))                                         # 计划还没开始
        self.assertEqual((day("2027-03-07")["day"], day("2027-03-07")["left"]), (1, 3))
        self.assertEqual(day("2027-03-09")["focus"], "F3")                            # 最后一天是考试前一天
        self.assertEqual(day("2027-03-10")["tasks"], [])
        self.assertIsNone(day("2027-03-11"))


class SearchTest(unittest.TestCase):
    def kinds(self, q):
        return {g["kind"]: g for g in search.search(q)["groups"]}

    def test_finds_every_kind(self):
        self.assertIn("deck", self.kinds("today deck"))
        self.assertIn("course", self.kinds("TD101"))
        page = self.kinds("独角鲸")["page"]["items"][0]
        self.assertTrue(page["href"].endswith("/2"), page)
        self.assertIn("zanzibar", json.dumps(self.kinds("zanzibar")["question"]).lower())

    def test_new_text_is_found_at_once(self):
        self.assertEqual(self.kinds("白鲸之歌"), {})
        library.save_note(DECK, 3, {"t": "白鲸之歌", "s": "", "p": [], "k": [], "tip": ""})
        self.assertIn("page", self.kinds("白鲸之歌"))

    def test_blank_and_single_letter(self):
        for q in ("", "  ", "a", None):
            self.assertEqual(search.search(q)["groups"], [])

    def test_sample_deck_is_hidden_once_you_have_your_own(self):
        decks = [d["id"] for d in library.list_decks() if d["example"]]
        self.assertTrue(decks)
        self.assertNotIn(decks[0], json.dumps(search.search("equilibrium", limit=50)))

    def test_word_meaning_follows_the_language(self):
        userdata.add_word({"w": "axolotl", "m": "美西螈", "d": "a salamander that keeps its gills"})
        self.addCleanup(userdata.delete_word, "axolotl")
        for lang, want in (("zh", "美西螈"), ("en", "a salamander that keeps its gills")):
            with mock.patch.object(search.config, "load_settings", return_value={"language": lang}):
                self.assertEqual(self.kinds("axolotl")["word"]["items"][0]["hit"], want)


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.c = http.client.HTTPConnection("127.0.0.1", cls.srv.server_address[1], timeout=10)

    @classmethod
    def tearDownClass(cls):
        cls.c.close()
        cls.srv.shutdown()
        cls.srv.server_close()

    def get(self, path, method="GET", body=None, **headers):
        self.c.request(method, path, body=None if body is None else json.dumps(body), headers={"Content-Type": "application/json", **headers})
        r = self.c.getresponse()
        return r, r.read()

    def test_gzip_etag_and_304(self):
        userdata.add_words([{"w": f"gzipword{i}", "m": "用来凑够体积的一个词"} for i in range(60)])       # 很小的结果不压缩
        r, raw = self.get("/api/vocab", **{"Accept-Encoding": "gzip"})
        self.assertEqual(r.getheader("Content-Encoding"), "gzip")
        words = json.loads(gzip.decompress(raw))
        r2, body = self.get("/api/vocab", **{"Accept-Encoding": "gzip", "If-None-Match": r.getheader("ETag")})
        self.assertEqual((r2.status, body), (304, b""))
        plain, body = self.get("/api/vocab")                                         # 不支持 gzip 的客户端拿到原文
        self.assertIsNone(plain.getheader("Content-Encoding"))
        self.assertEqual(json.loads(body), words)
        self.assertLess(len(raw), len(body) / 2)

    def test_one_connection_serves_many_requests(self):
        self.get("/api/manifest")
        sock = self.c.sock
        self.assertIsNotNone(sock)
        for path, status in (("/api/today", 200), ("/api/nope", 404), ("/api/vocab/stats", 200), ("/api/search?q=today", 200), ("/api/mistakes?limit=3", 200)):
            self.assertEqual(self.get(path)[0].status, status, path)
        self.assertIs(self.c.sock, sock)                                             # 出错之后连接也还能用

    def test_reading_roundtrip_reaches_manifest(self):
        r, raw = self.get(f"/api/reading/{DECK}", "POST", {"page": 2, "max": 3})
        self.assertEqual(r.status, 200)
        self.assertEqual(json.loads(self.get("/api/reading")[1])[DECK]["page"], 2)
        decks = [d for c in json.loads(self.get("/api/manifest")[1])["courses"] for d in c["decks"]]
        self.assertEqual(next(d for d in decks if d["id"] == DECK)["read"]["page"], 2)
        self.assertGreaterEqual(self.get("/api/reading/no-such-deck", "POST", {"page": 1})[0].status, 400)
        self.assertEqual(self.get(f"/api/reading/{DECK}", "POST", {"page": "x"})[0].status, 400)

    def test_vocab_stats_per_course(self):
        userdata.add_word({"w": "narwhal", "m": "独角鲸", "course": CID})
        st = json.loads(self.get("/api/vocab/stats")[1])
        self.assertEqual(st["courses"][CID]["n"], 1)
        self.assertEqual(st["courses"][CID]["new"], 1)


if __name__ == "__main__":
    unittest.main()
