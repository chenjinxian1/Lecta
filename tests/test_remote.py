"""--host tailscale：来源 IP 过滤、Host 头检查（防 DNS 重绑定）、同源写请求。"""
import http.client
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kejian import config, server  # noqa: E402


class RemoteAccessTest(unittest.TestCase):
    def test_client_allowed(self):
        nets = (server.LOOPBACK_NET, server.TAILSCALE_NET)
        self.assertTrue(server.client_allowed("127.0.0.1", nets))
        self.assertTrue(server.client_allowed("100.101.102.103", nets))
        self.assertTrue(server.client_allowed("::ffff:100.64.0.1", nets))
        self.assertFalse(server.client_allowed("192.168.1.20", nets))
        self.assertFalse(server.client_allowed("8.8.8.8", nets))
        self.assertFalse(server.client_allowed("100.128.0.1", nets))  # 100.64/10 之外
        self.assertTrue(server.client_allowed("8.8.8.8", None))

    def test_host_allowed(self):
        ok = ["127.0.0.1:8770", "localhost:8770", "100.90.1.2:8770", "my-pc.tail1234.ts.net:8770", "[::1]:8770"]
        for h in ok:
            self.assertTrue(server.host_allowed(h), h)
        for h in ["evil.example.com", "attacker.com:8770", "", None]:
            self.assertFalse(server.host_allowed(h), h)


class SameOriginTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.old = config.LIBRARY
        config.LIBRARY = Path(cls.tmp.name)
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.port = cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        config.LIBRARY = cls.old
        cls.tmp.cleanup()

    def req(self, method, path, headers):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        body = "{}" if method == "POST" else None
        c.request(method, path, body=body, headers={"Content-Type": "application/json", **headers})
        r = c.getresponse()
        r.read()
        c.close()
        return r.status

    def test_origin_matching_host_is_allowed(self):
        # 另一台电脑用 Tailscale 地址打开时，Origin 和 Host 都是这个地址
        h = {"Host": "100.90.1.2:8770", "Origin": "http://100.90.1.2:8770"}
        # 不存在的接口：通过来源检查就是 404，被拦下是 403（不会写入课件库）
        self.assertEqual(self.req("POST", "/api/no-such-endpoint", h), 404)

    def test_cross_site_write_is_rejected(self):
        h = {"Host": "100.90.1.2:8770", "Origin": "http://evil.example.com"}
        self.assertEqual(self.req("POST", "/api/no-such-endpoint", h), 403)

    def test_rebound_host_is_rejected(self):
        self.assertEqual(self.req("GET", "/api/settings", {"Host": "evil.example.com"}), 403)


if __name__ == "__main__":
    unittest.main()
