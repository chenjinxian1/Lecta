"""数据安全与服务器健壮性：回收站、自动备份、做题进度、课件索引、HTTP 安全与缓存、远程访问口令。"""
import gzip
import http.client
import json
import os
import threading
import time
import unittest
import zipfile
from unittest import mock

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import api, backup, config, jobs, library, progress, quiz, server, trash, userdata  # noqa: E402
import make_demo_pdf  # noqa: E402

TMP = _env.TMP


def _deck(title):
    p = TMP / "hardening-demo.pdf"
    if not p.exists():
        make_demo_pdf.main(str(p))
    from kejian import importer
    return importer.import_file(p, title=title)


QUIZ = {"questions": [{"n": 1, "chapter": "1", "page": 2, "q": "Q1?", "opts": ["a", "b", "c", "d"], "ans": 1},
                      {"n": 2, "chapter": "1", "page": 3, "q": "Q2?", "opts": ["a", "b", "c", "d"], "ans": 0}]}


class ProgressTest(unittest.TestCase):
    def test_state_and_stats(self):
        q = {"n": 1, "ans": 2}
        self.assertEqual(progress.state_of(q, None), "todo")
        self.assertEqual(progress.state_of(q, {"a": 2}), "right")
        self.assertEqual(progress.state_of(q, {"a": 0, "wrong": 1}), "wrong")
        st = progress.stats([{"n": 1, "ans": 1}, {"n": 2, "ans": 0}, {"n": 3, "ans": 0}], {"1": {"a": 1}, "2": {"a": 3}})
        self.assertEqual(st, {"right": 1, "wrong": 1, "todo": 1, "total": 3})

    def test_answer_records_and_judges(self):
        qid = quiz.save_quiz({**QUIZ, "title": "progress quiz"})
        self.assertEqual(quiz.answer(qid, 1, 1)["state"], "right")
        self.assertEqual(quiz.answer(qid, 2, 3)["state"], "wrong")
        self.assertEqual(quiz.answer(qid, 2, None)["state"], "todo")
        self.assertEqual(progress.load(qid)["2"]["wrong"], 1)            # 清空作答时保留累计答错次数
        self.assertEqual(userdata.load_progress(qid), progress.load(qid))  # 旧名字仍可用
        with self.assertRaises(KeyError):
            quiz.answer(qid, 99, 0)
        quiz.delete_quiz(qid)


class TrashTest(unittest.TestCase):
    def test_deck_round_trip(self):
        d = _deck("trash me")
        library.save_note(d, 1, {"t": "note"})
        meta = trash.move("deck", d)
        with self.assertRaises(KeyError):
            library.deck_dir(d)
        self.assertIn(meta["key"], [m["key"] for m in trash.list_items()])
        self.assertNotIn(d, [x["id"] for x in library.list_decks()])
        r = trash.restore(meta["key"])
        self.assertEqual(r["id"], d)
        self.assertEqual(library.load_notes(library.deck_dir(d))["1"]["t"], "note")
        self.assertNotIn(meta["key"], [m["key"] for m in trash.list_items()])
        library.delete(d)

    def test_quiz_keeps_progress_and_refuses_conflict(self):
        qid = quiz.save_quiz({**QUIZ, "title": "trash quiz"})
        quiz.answer(qid, 1, 0)
        meta = trash.move("quiz", qid)
        with self.assertRaises(KeyError):
            quiz.quiz_path(qid)
        self.assertFalse(progress.path(qid).exists())
        quiz.save_quiz({**QUIZ, "title": "trash quiz", "id": qid})          # 同 ID 的新题库
        with self.assertRaises(ValueError):
            trash.restore(meta["key"])
        quiz.delete_quiz(qid)
        trash.restore(meta["key"])
        self.assertEqual(progress.load(qid)["1"]["a"], 0)
        quiz.delete_quiz(qid)

    def test_purge_and_bad_keys(self):
        d = _deck("old trash")
        meta = trash.move("deck", d)
        m = library._read(trash.root() / meta["key"] / "meta.json", {})
        m["deleted"] = time.time() - 40 * 86400
        library._write(trash.root() / meta["key"] / "meta.json", m)
        self.assertGreaterEqual(trash.purge(), 1)
        self.assertFalse((trash.root() / meta["key"]).exists())
        for bad in ("../x", "1-deck-a/../../b", "nope"):
            with self.assertRaises(KeyError):
                trash.restore(bad)


class BackupTest(unittest.TestCase):
    def test_create_restore_and_prune(self):
        d = _deck("backup deck")
        library.save_note(d, 1, {"t": "before"})
        b = backup.create()
        with zipfile.ZipFile(b["path"]) as z:
            names = z.namelist()
        self.assertIn(f"{d}/notes.json", names)
        self.assertIn(f"{d}/deck.json", names)
        self.assertFalse(any("/pages/" in n or n.endswith((".jpg", ".pdf")) or n.endswith("words.json") for n in names))
        library.save_note(d, 1, {"t": "after"})
        r = backup.restore(b["path"])
        self.assertGreater(r["restored"], 0)
        self.assertTrue(r["safety"].startswith("lecta-before-restore"))
        self.assertEqual(library.load_notes(library.deck_dir(d))["1"]["t"], "before")
        for i in range(backup.KEEP + 3):
            backup.create(f"lecta-2000-01-{i + 1:02d}.zip")
        normal = [x for x in backup.list_backups() if not x["name"].startswith("lecta-before-restore")]
        self.assertLessEqual(len(normal), backup.KEEP)
        library.delete(d)


class LibraryIndexTest(unittest.TestCase):
    def test_open_does_not_rewrite_deck_json(self):
        d = _deck("recent deck")
        deck_json = library.deck_dir(d) / "deck.json"
        before = deck_json.stat().st_mtime_ns
        time.sleep(0.02)
        library.get_deck(d)
        self.assertEqual(deck_json.stat().st_mtime_ns, before)
        self.assertIn(d, library.recent())
        top = library.list_decks()[0]
        self.assertEqual(top["id"], d)                                    # 刚打开的排在最前
        library.delete(d)

    def test_index_tracks_changes(self):
        d = _deck("index deck")
        s = library.summary(library.deck_dir(d))
        self.assertEqual(s["noted"], 0)
        library.save_note(d, 2, {"t": "x"})
        self.assertEqual(library.summary(library.deck_dir(d))["noted"], 1)
        library.list_decks()
        self.assertTrue((TMP / "_index.json").is_file())
        library.delete(d)


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.port = cls.srv.server_address[1]
        cls.host = f"127.0.0.1:{cls.port}"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        if isinstance(body, (dict, list)):
            body = json.dumps(body)
            headers = {"Content-Type": "application/json", **(headers or {})}
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r, data

    def test_unexpected_error_is_500_json(self):
        with mock.patch.object(library, "list_decks", side_effect=TypeError("boom")):
            r, data = self.req("GET", "/api/decks")
        self.assertEqual(r.status, 500)
        self.assertIn("TypeError", json.loads(data)["error"])

    def test_negative_content_length(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.putrequest("POST", "/api/courses")
        c.putheader("Content-Length", "-1")
        c.endheaders()
        self.assertEqual(c.getresponse().status, 400)
        c.close()

    def test_cross_site_writes_are_rejected(self):
        same = {"Origin": f"http://{self.host}"}
        self.assertEqual(self.req("POST", "/api/no-such", {}, same)[0].status, 404)
        self.assertEqual(self.req("POST", "/api/no-such", {}, {})[0].status, 404)          # 命令行工具不带 Origin
        other_port = {"Origin": f"http://127.0.0.1:{self.port + 1}"}
        self.assertEqual(self.req("POST", "/api/no-such", {}, other_port)[0].status, 403)
        self.assertEqual(self.req("POST", "/api/no-such", {}, {"Origin": "null"})[0].status, 403)
        self.assertEqual(self.req("DELETE", "/api/trash", None, {"Sec-Fetch-Site": "same-site"})[0].status, 403)
        self.assertEqual(self.req("DELETE", "/api/trash", None, {"Sec-Fetch-Site": "cross-site"})[0].status, 403)

    def test_method_not_allowed(self):
        self.assertEqual(self.req("PATCH", "/api/decks")[0].status, 501)    # http.server 不认识的方法
        self.assertEqual(self.req("DELETE", "/api/decks")[0].status, 405)

    def test_static_etag_gzip(self):
        r, body = self.req("GET", "/index.html", headers={"Accept-Encoding": "gzip"})
        self.assertEqual(r.status, 200)
        etag = r.getheader("ETag")
        self.assertTrue(etag)
        self.assertEqual(r.getheader("Content-Encoding"), "gzip")
        self.assertIn(b"<html", gzip.decompress(body).lower())
        r, body = self.req("GET", "/index.html", headers={"If-None-Match": etag})
        self.assertEqual((r.status, body), (304, b""))

    def test_range_requests(self):
        d = _deck("range deck")
        url = f"/library/{d}/pages/001.jpg"
        full = self.req("GET", url)[1]
        r, part = self.req("GET", url, headers={"Range": "bytes=10-19"})
        self.assertEqual(r.status, 206)
        self.assertEqual(part, full[10:20])
        self.assertEqual(r.getheader("Content-Range"), f"bytes 10-19/{len(full)}")
        r, part = self.req("GET", url, headers={"Range": "bytes=-5"})
        self.assertEqual(part, full[-5:])
        self.assertEqual(self.req("GET", url, headers={"Range": f"bytes={len(full) + 5}-"})[0].status, 416)
        self.assertEqual(self.req("GET", "/library/../config.json")[0].status, 404)
        library.delete(d)

    def test_delete_goes_to_trash_and_can_be_undone(self):
        d = _deck("http trash")
        r, data = self.req("DELETE", f"/api/decks/{d}")
        self.assertEqual(r.status, 200)
        key = json.loads(data)["key"]
        self.assertEqual(self.req("GET", f"/api/decks/{d}")[0].status, 404)
        r, data = self.req("POST", "/api/trash/restore", {"keys": [key]})
        self.assertEqual(json.loads(data)["restored"][0]["id"], d)
        self.assertEqual(self.req("GET", f"/api/decks/{d}")[0].status, 200)
        library.delete(d)

    def test_quiz_answer_route(self):
        qid = quiz.save_quiz({**QUIZ, "title": "http answer"})
        r, data = self.req("POST", f"/api/quizzes/{qid}/answer", {"n": 1, "a": 1})
        self.assertEqual(json.loads(data)["state"], "right")
        self.assertEqual(self.req("POST", f"/api/quizzes/{qid}/answer", {"a": 1})[0].status, 400)
        quiz.delete_quiz(qid)

    def test_remote_pin(self):
        config.save_settings({"remote_pin": "2468"})
        try:
            with mock.patch.object(server, "_is_loopback", return_value=False):
                r, data = self.req("GET", "/api/decks")
                self.assertEqual(r.status, 401)
                r, data = self.req("GET", "/")
                self.assertEqual(r.status, 401)
                self.assertIn(b"/api/auth", data)                          # 登录页
                self.assertEqual(self.req("POST", "/api/auth", {"pin": "0000"})[0].status, 401)
                r, _ = self.req("POST", "/api/auth", {"pin": "2468"})
                self.assertEqual(r.status, 200)
                cookie = r.getheader("Set-Cookie").split(";")[0]
                self.assertIn("HttpOnly", r.getheader("Set-Cookie"))
                r, data = self.req("GET", "/api/settings", headers={"Cookie": cookie})
                self.assertEqual(r.status, 200)
                s = json.loads(data)
                self.assertFalse(s["local"])
                self.assertTrue(s["remote_pin_set"])
                self.assertNotIn("secret", s)
                self.assertNotIn("remote_pin", s)
                r, _ = self.req("PUT", "/api/settings", {"remote_pin": ""}, {"Cookie": cookie})
                self.assertEqual(r.status, 403)                            # 只能在本机改口令
            r, data = self.req("GET", "/api/decks")                       # 本机不需要口令
            self.assertEqual(r.status, 200)
        finally:
            config.save_settings({"remote_pin": ""})

    def test_wrong_pin_lockout(self):
        config.save_settings({"remote_pin": "1357"})
        server._fails.clear()
        try:
            with mock.patch.object(server, "_is_loopback", return_value=False), mock.patch.object(server.time, "sleep"):
                for _ in range(5):
                    self.assertEqual(self.req("POST", "/api/auth", {"pin": "x"})[0].status, 401)
                self.assertEqual(self.req("POST", "/api/auth", {"pin": "1357"})[0].status, 429)
        finally:
            server._fails.clear()
            config.save_settings({"remote_pin": ""})


class RouterTest(unittest.TestCase):
    def test_parse_pages_and_routes(self):
        self.assertEqual(api.parse_pages("1-3,5", 4), [1, 2, 3])
        seen = {(tuple(sorted(m)), rx.pattern) for m, rx, _, _ in api._ROUTES}
        self.assertEqual(len(seen), len(api._ROUTES), "有重复注册的路由")

    def test_cache_sees_a_second_write_at_the_same_moment(self):
        """Linux 上几毫秒内写两次，修改时间会一样；大小也一样时，读缓存仍要给出新的内容。"""
        p = TMP / "_same_moment.json"
        for v in (1, 2, 3):
            library._write(p, {"v": v})
            os.utime(p, ns=(10 ** 18, 10 ** 18))
            self.assertEqual(library.read_cached(p), {"v": v})
        p.unlink()

    def test_jobs_wait(self):
        job = jobs._new("test")
        jobs._spawn(job, lambda: (time.sleep(0.05), job.update(status="done")))
        self.assertEqual(jobs.wait(job, timeout=5)["status"], "done")


if __name__ == "__main__":
    unittest.main()
