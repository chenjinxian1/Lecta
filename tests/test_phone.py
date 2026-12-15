"""手机访问：配对码、设备登记、没配对时什么都看不到。"""
import json
import threading
import unittest
import urllib.error
import urllib.request
from unittest import mock

import _env  # noqa: F401
from kejian import config, phone, server


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


class PhoneTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.patch = mock.patch.object(phone, "tailscale", lambda fresh=False: {"installed": False, "running": False, "ip": "", "name": "", "https": ""})
        cls.patch.start()
        phone._file().unlink(missing_ok=True)
        cls.main = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.main.serve_forever, daemon=True).start()
        phone.attach(server.Server, server.Handler, cls.main.server_address[1])
        cls.port = phone.start()

    @classmethod
    def tearDownClass(cls):
        phone.stop()
        cls.main.shutdown()
        cls.main.server_close()
        phone._file().unlink(missing_ok=True)
        cls.patch.stop()

    def req(self, path, port=None, data=None, token="", method=None, headers=None):
        r = urllib.request.Request(f"http://127.0.0.1:{port or self.port}{path}", method=method,
                                   data=json.dumps(data).encode() if data is not None else None, headers=dict(headers or {}))
        if token:
            r.add_header("Cookie", f"{phone.COOKIE}={token}")
        try:
            with urllib.request.build_opener(NoRedirect).open(r) as x:
                return x.status, x.read().decode("utf-8", "replace"), x.headers
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", "replace"), e.headers

    def pair(self, name="iPhone"):
        st, _, head = self.req("/api/phone/pair", data={"code": phone.new_code()["code"], "name": name})
        self.assertEqual(st, 200)
        self.assertIn("HttpOnly", head["Set-Cookie"])
        return head["Set-Cookie"].split("=", 1)[1].split(";")[0]

    def test_unpaired_sees_nothing(self):
        for p in ("/api/manifest", "/api/settings", "/app/main.js", "/library/_vocab.json", "/sw.js", "/", "/api/phone"):
            st, body, _ = self.req(p)
            self.assertEqual(st, 401, p)
        self.assertIn("6 位数字", self.req("/")[1])
        self.assertEqual(self.req("/icons/icon-192.png")[0], 200)
        self.assertNotIn("app=", self.req("/manifest.webmanifest")[1])

    def test_code_works_once_and_expires(self):
        code = phone.new_code()["code"]
        phone.pair(code, "a")
        with self.assertRaises(PermissionError):
            phone.pair(code)
        code = phone.new_code()["code"]
        phone._code["until"] = 0
        with self.assertRaises(PermissionError):
            phone.pair(code)

    def test_too_many_wrong_guesses_kill_the_code(self):
        code = phone.new_code()["code"]
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(phone.MAX_FAILS):
            with self.assertRaises(PermissionError):
                phone.pair(wrong)
        with self.assertRaises(PermissionError):
            phone.pair(code)

    def test_paired_phone_reads_but_cannot_manage(self):
        t = self.pair()
        st, body, _ = self.req("/api/settings", token=t)
        self.assertEqual(st, 200)
        self.assertTrue(json.loads(body)["phone"])
        self.assertFalse(json.loads(body)["local"])
        self.assertEqual(self.req("/api/phone", token=t)[0], 403)
        self.assertEqual(self.req("/api/phone/code", token=t, data={})[0], 403)
        self.assertEqual(self.req("/api/settings", token=t, data={"base_url": "http://x"}, method="PUT")[0], 403)
        self.assertEqual(self.req("/api/settings", token=t, data={"language": "zh"}, method="PUT")[0], 200)
        self.assertNotIn(t, phone._file().read_text(encoding="utf-8"))       # 只存哈希

    def test_home_screen_start_url_signs_in(self):
        t = self.pair()
        start = json.loads(self.req("/manifest.webmanifest", token=t)[1])["start_url"]
        st, _, head = self.req(start)
        self.assertEqual((st, head["Location"]), (302, "/"))
        self.assertIn(t, head["Set-Cookie"])
        self.assertIsNone(self.req("/?app=nope")[2]["Set-Cookie"])

    def test_pair_redirect_stays_here(self):
        t = self.pair()
        self.assertEqual(self.req("/pair?to=//evil.example", token=t)[2]["Location"], "/")
        self.assertEqual(self.req("/pair?to=/%23/deck/a/3", token=t)[2]["Location"], "/#/deck/a/3")
        self.assertNotIn("evil", phone.pair_page("1", "https://evil.example"))
        self.assertNotIn("<script>alert", phone.pair_page("1", "/</script><script>alert(1)"))

    def test_remove_from_computer(self):
        t = self.pair("old phone")
        main = self.main.server_address[1]
        dev = next(d for d in json.loads(self.req("/api/phone", port=main)[1])["devices"] if d["name"] == "old phone")
        self.assertEqual(self.req("/api/phone/devices/" + dev["id"], port=main, method="DELETE")[0], 200)
        self.assertEqual(self.req("/api/manifest", token=t)[0], 401)

    def test_service_worker_lists_the_app(self):
        sw = server._service_worker().decode("utf-8")
        self.assertNotIn("__FILES__", sw)
        self.assertIn('"/app/main.js"', sw)
        self.assertIn('"/index.html"', sw)

    def test_sources(self):
        for ip, ok in (("192.168.1.5", True), ("100.100.1.1", True), ("127.0.0.1", True), ("8.8.8.8", False), ("172.32.0.1", False)):
            self.assertEqual(server.client_allowed(ip, phone.NETS), ok, ip)

    def test_state_file_is_next_to_config(self):
        self.assertEqual(phone._file().parent, config.CONFIG_FILE.parent)


if __name__ == "__main__":
    unittest.main()
