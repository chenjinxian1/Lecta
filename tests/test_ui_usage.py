"""用量页在真浏览器里：图、筛选、预算、填单价、手机。没有 Playwright 时跳过。"""
import threading
import time
import unittest

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import config, library, server, usage  # noqa: E402
from test_ui_smoke import UiSmokeTest, _launch, sync_playwright  # noqa: E402
import os  # noqa: E402

del UiSmokeTest                                             # 只借用找浏览器的函数，别把它的测试再跑一遍


def _row(hours, model, prov, usd, **more):
    r = {"at": time.time() - hours * 3600, "secs": 4, "eng": "anthropic", "prov": prov, "model": model, "what": "ask", "item": "", "in": 1000, "cached": 9000, "written": 0, "out": 500,
         "p": [2, .1, 2.5, 10], "kind": "official", "usd": usd, **more}
    return {k: v for k, v in r.items() if v is not None}


@unittest.skipIf(sync_playwright is None or os.environ.get("LECTA_SKIP_UI") == "1", "没有安装 Playwright")
class UsagePageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        config.save_settings({"language": "zh", "lang_chosen": True, "provider": "anthropic", "model": "claude-sonnet-5-6"})
        cls.httpd = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"
        cls.pw = sync_playwright().start()
        try:
            cls.browser = _launch(cls.pw)
        except unittest.SkipTest:
            cls.pw.stop()
            cls.httpd.shutdown()
            cls.httpd.server_close()
            raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.httpd.shutdown()
        cls.httpd.server_close()
        config.save_settings({"provider": "web"})

    def setUp(self):
        usage._path().unlink(missing_ok=True)
        library._write(usage._prefs_path(), {"imported": True})
        self.ctx = self.browser.new_context(viewport={"width": 1280, "height": 860}, locale="zh-CN", reduced_motion="reduce")
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(8000)
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))

    def tearDown(self):
        self.ctx.close()
        for p in (usage._path(), usage._prefs_path()):
            p.unlink(missing_ok=True)
        self.assertEqual(self.errors, [])

    def open(self, tab="", wait="#usMain .plot svg"):
        self.page.goto(self.base + f"/#/usage?v={tab}&r=30d")
        self.page.wait_for_selector(wait)

    def big(self, k):
        return self.page.inner_text(f"[data-val={k}] b")

    def test_empty(self):
        self.open(wait="#usBody .empty")
        self.assertIn("还没有用量", self.page.inner_text("#usBody"))
        self.page.click("[data-tab=prices]")
        self.assertGreater(self.page.locator("#usWhat tr").count(), 5)                         # 没有用量也能查价格

    def test_numbers_chart_and_table_agree(self):
        usage._append([_row(24 * 9, "claude-sonnet-5-6", "anthropic", 1.0), _row(24 * 2, "claude-sonnet-5-6", "anthropic", 2.0), _row(24 * 2, "claude-opus-5-6", "anthropic", 3.0, what="notes")])
        p = self.page
        self.open()
        self.assertEqual((self.big("usd"), self.big("req"), self.big("hit")), ("$6.00", "3", "90%"))
        self.assertIn("$6.00", p.inner_text(".us-sum"))
        self.assertEqual(p.locator("tr[data-k]").count(), 2)
        box = p.locator(".plot").bounding_box()
        bar = p.locator(".plot [data-s] path").last.bounding_box()
        p.mouse.move(bar["x"] + bar["width"] / 2, box["y"] + 60)                                # 指着前天那一列，不用正好指中柱子
        tip = p.inner_text(".pl-tip")
        self.assertTrue(all(x in tip for x in ("$3.00", "claude-opus-5-6", "$2.00", "$5.00", "合计")), tip)
        p.focus(".plot")
        for k in ("End", "ArrowLeft", "ArrowLeft"):
            p.keyboard.press(k)
        self.assertIn("$5.00", p.text_content(".plot [aria-live]"))                            # 键盘也读得到
        paint = lambda: dict(p.evaluate("[...document.querySelectorAll('tr[data-k]')].map(r => [r.dataset.k, r.style.cssText])"))  # noqa: E731
        both = paint()
        p.click("[data-by=what]")
        self.assertIn("写讲解", p.inner_text(".us-tbl"))
        p.click("[data-by=part]")
        self.assertIn("读缓存", p.inner_text(".us-tbl"))
        self.assertIn("$6.00", p.inner_text(".us-sum"))
        p.click("[data-by=model]")
        p.select_option("#usRange", "7d")
        p.wait_for_function("document.querySelector('[data-val=usd] b').textContent === '$5.00'")
        self.assertEqual(paint(), both)                                                        # 换时间范围不变色
        self.assertTrue(p.url.endswith("r=7d"))
        p.click("[data-pile='1']")
        self.assertIn("$5.00", p.text_content(".plot .pl-end"))
        p.click("[data-val=hit]")
        self.assertIn("100%", p.text_content(".plot svg"))
        p.click("[data-val=usd]")
        p.select_option("#usCur", "CNY")
        p.wait_for_function("document.querySelector('[data-val=usd] b').textContent.includes('¥')")

    def test_drill_down_to_the_sum_behind_a_request(self):
        usage._append([_row(24 * 2, "claude-sonnet-5-6", "anthropic", .0127, **{"in": 1400, "cached": 9000}), _row(1, "claude-opus-5-6", "anthropic", 3.0)])
        p = self.page
        self.open()
        p.click("tr[data-k='claude-sonnet-5-6']")
        self.assertEqual(self.big("usd"), "$0.013")
        self.assertIn("claude-sonnet-5-6", p.inner_text(".us-chip"))
        self.assertEqual(p.get_attribute("[data-by=what]", "aria-pressed"), "true")            # 只剩一个模型了：换成按用途分
        bar = p.locator(".plot [data-s] path").last.bounding_box()
        p.mouse.click(bar["x"] + bar["width"] / 2, bar["y"] + bar["height"] / 2)
        p.wait_for_selector("#usLog tr[data-n]")
        self.assertEqual((p.locator("#usLog tr[data-n]").count(), p.locator(".us-chip").count()), (1, 2))
        p.click("#usLog tr[data-n]")
        calc = p.inner_text(".us-calc")
        self.assertTrue(all(x in calc for x in ("1,400", "× $2.00 / 1M", "$0.002800", "$0.012700", "官网")), calc)
        p.click(".us-chip >> nth=0")
        p.click(".us-chip")
        p.wait_for_function("document.querySelectorAll('#usLog tr[data-n]').length === 2")
        with p.expect_download() as d:
            p.click("#usLog a[download]")
        self.assertTrue(d.value.suggested_filename.endswith(".csv"))

    def test_missing_price_and_budget(self):
        usage._append([_row(1, "my-relay", "other", None, p=None, kind=None), _row(1, "claude-sonnet-5-6", "anthropic", 9.0)])
        p = self.page
        self.open()
        self.assertIn("1 次请求找不到价格", p.inner_text(".us-say"))
        p.click("[data-fill]")
        p.fill("#dlg [name=in]", "1000")
        p.fill("#dlg [name=out]", "0")
        p.click("#dlg [value=ok]")
        p.wait_for_function("document.querySelector('[data-val=usd] b').textContent === '$19.00'")   # 1 万 token × $1000
        self.assertFalse(p.evaluate("document.querySelector('#dlg').open"))
        self.assertIn("自己填的单价", p.inner_text("tr[data-k='my-relay']"))
        p.click("#usBudget")
        p.fill("#dlg [name=amount]", "10")
        p.keyboard.press("Enter")
        p.wait_for_selector(".us-meter")
        if time.localtime().tm_hour or time.localtime().tm_mday > 1:                           # 1 号 0 点时，一小时前算上个月
            self.assertIn("已经超过预算", p.inner_text("#usBudget"))
        p.click("#usBudget")
        p.click("#usDel")
        p.wait_for_function("!document.querySelector('.us-meter')")

    def test_price_table_and_narrow_screen(self):
        usage._append([_row(1, "claude-sonnet-5-6", "anthropic", .01)])
        p = self.page
        self.open("prices", "#usWhat table")
        self.assertIn("现在用的", p.inner_text("#usWhat tr.us-now"))
        p.click("[data-src=openai]")
        self.assertIn("gpt-", p.inner_text("#usWhat table"))
        p.fill("#usFind", "deepseek")
        p.keyboard.type("-")
        self.assertEqual(p.input_value("#usFind"), "deepseek-")                                # 每打一个字都重画，光标不能丢
        self.assertNotIn("gpt-", p.inner_text("#usWhat table"))
        for w in (390, 700):
            p.set_viewport_size({"width": w, "height": 800})
            for tab, wait in (("", "#usMain .plot svg"), ("log", "#usLog tr[data-n]"), ("prices", "#usWhat table")):
                self.open(tab, wait)
                self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth - innerWidth"), 0, (w, tab))


if __name__ == "__main__":
    unittest.main()
