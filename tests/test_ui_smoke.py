"""浏览器冒烟测试：在真浏览器里点一遍主要页面，确认能用、控制台没有报错。

需要 Python 版 Playwright 和一个 Chromium 内核的浏览器（Playwright 自带的，或本机的 Chrome / Edge）：
    pip install playwright && python -m playwright install chromium
没有时自动跳过。设置 LECTA_SKIP_UI=1 也会跳过。
"""
import json
import os
import threading
import unittest

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import backup, config, importer, library, quiz, server, trash, userdata  # noqa: E402
import make_demo_pdf  # noqa: E402

try:
    from playwright.sync_api import sync_playwright
except ImportError:                     # pragma: no cover
    sync_playwright = None

TMP = _env.TMP


def _launch(p):
    """依次试：Playwright 自带的 Chromium、本机 Chrome、本机 Edge。"""
    errors = []
    for kw in ({}, {"channel": "chrome"}, {"channel": "msedge"}):
        try:
            return p.chromium.launch(**kw)
        except Exception as e:  # noqa: BLE001
            errors.append(str(e).splitlines()[0])
    raise unittest.SkipTest("找不到可用的 Chromium 浏览器：" + " | ".join(errors))


@unittest.skipIf(sync_playwright is None or os.environ.get("LECTA_SKIP_UI") == "1", "没有安装 Playwright")
class UiSmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        config.save_settings({"language": "zh", "lang_chosen": True, "provider": "web"})
        pdf = TMP / "ui-demo.pdf"
        if not pdf.exists():
            make_demo_pdf.main(str(pdf))
        cls.cid = userdata.add_course("UI Smoke Course", "UI101")["id"]
        cls.deck = importer.import_file(pdf, title="UI Smoke Deck")
        library.set_course(cls.deck, cls.cid)
        library.save_note(cls.deck, 1, {"t": "供求关系总览", "s": "需求和供给共同决定价格。", "p": ["需求曲线向下倾斜"], "k": [], "tip": ""})
        library.save_note(cls.deck, 2, {"t": "需求定律", "s": "价格上升，需求量下降。", "p": [], "k": [], "tip": ""})
        cls.quiz = quiz.save_quiz({"title": "UI Smoke Quiz", "course": cls.cid,
                                   "chapters": {"1": {"title": "UI Smoke Deck", "deck": cls.deck}},
                                   "questions": [{"n": 1, "chapter": "1", "page": 2, "q": "When price rises, quantity demanded…",
                                                  "opts": ["rises", "falls", "stays", "doubles"], "ans": 1,
                                                  "exp_zh": "需求定律：价格上升，需求量下降。"},
                                                 {"n": 2, "chapter": "1", "page": 1, "q": "Price is set by…",
                                                  "opts": ["supply only", "demand only", "supply and demand", "the state"], "ans": 2}]})
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.srv.server_address[1]}/"
        cls.pw = sync_playwright().start()
        try:
            cls.browser = _launch(cls.pw)
        except unittest.SkipTest:
            cls.pw.stop()
            cls.srv.shutdown()
            raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        self.ctx = self.browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(f"pageerror: {e}"))
        self.page.on("console", lambda m: m.type == "error" and self.errors.append(f"console: {m.text}"))
        self.page.set_default_timeout(8000)

    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors, [], "浏览器控制台有报错")

    def go(self, hash_=""):
        self.page.goto(self.base + hash_)
        self.page.wait_for_load_state("networkidle")

    # ------------------------------------------------------------ 页面
    def test_home_and_course(self):
        self.go()
        self.page.get_by_text("UI Smoke Course").first.wait_for()
        self.go(f"#/course/{self.cid}")
        self.page.get_by_text("UI Smoke Deck").first.wait_for()

    def test_reader_pages_and_notes(self):
        self.go(f"#/deck/{self.deck}/1")
        notes = self.page.locator("#notes")
        notes.get_by_text("供求关系总览").wait_for()
        self.page.locator("#next").click()
        notes.get_by_text("需求定律").wait_for()
        self.assertIn(f"#/deck/{self.deck}/2", self.page.url)
        self.page.keyboard.press("ArrowLeft")
        notes.get_by_text("供求关系总览").wait_for()

    def test_quiz_answer(self):
        self.go(f"#/quiz/{self.quiz}")
        self.page.locator('[data-act="start"]').click()
        self.page.locator('.opt[data-pick="1"]').first.click()
        self.page.locator(".verdict.ok").wait_for()
        for _ in range(50):                 # 先显示对错、再存记录：等保存请求落盘
            prog = json.loads(json.dumps(quiz.get_quiz(self.quiz)["progress"]))
            if "1" in prog:
                break
            self.page.wait_for_timeout(100)
        self.assertEqual(prog["1"]["a"], 1)

    def test_other_pages_render(self):
        for h, text in (("#/quizzes", "UI Smoke Quiz"), ("#/vocab", None), ("#/papers", None), ("#/settings", None)):
            self.go(h)
            if text:
                self.page.get_by_text(text).first.wait_for()
            self.assertTrue(self.page.locator("main, #app").first.is_visible(), h)

    def test_mobile_no_horizontal_scroll(self):
        self.page.set_viewport_size({"width": 375, "height": 812})
        for h in ("", f"#/deck/{self.deck}/1", f"#/quiz/{self.quiz}"):
            self.go(h)
            self.page.wait_for_timeout(300)
            sw, cw = self.page.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            self.assertLessEqual(sw, cw + 1, f"{h or '首页'} 在手机宽度下出现横向滚动")

    def test_mobile_page_bar(self):
        self.page.set_viewport_size({"width": 375, "height": 812})
        self.go(f"#/deck/{self.deck}/1")
        bar = self.page.locator(".mpager")
        self.assertTrue(bar.is_visible())
        self.assertEqual(self.page.locator("#mNum").inner_text(), "1 / 5")
        self.page.locator("#mNext").click()
        self.page.locator("#notes").get_by_text("需求定律").wait_for()
        self.assertEqual(self.page.locator("#mNum").inner_text(), "2 / 5")

    # ------------------------------------------------------------ 删除 → 回收站 → 撤销 / 恢复
    def _throwaway_quiz(self, title):
        return quiz.save_quiz({"title": title, "course": self.cid, "chapters": {},
                               "questions": [{"n": 1, "q": "1 + 1 = ?", "opts": ["1", "2"], "ans": 1}]})

    def test_undo_toast_restores(self):
        qid = self._throwaway_quiz("Undo Me Quiz")
        key = trash.move("quiz", qid)["key"]
        self.go("#/quizzes")
        self.page.evaluate("async k => (await import('/app/core/api.js')).undoToast('已删除', [k])", key)
        self.page.locator("#toast a").click()
        self.page.locator("#toast", has_text="已恢复").wait_for()
        self.assertEqual(quiz.get_quiz(qid)["title"], "Undo Me Quiz")
        quiz.delete_quiz(qid)

    def test_settings_trash_restore(self):
        qid = self._throwaway_quiz("Trash Page Quiz")
        trash.move("quiz", qid)
        self.go("#/settings/trash")
        row = self.page.locator("#trList li", has_text="Trash Page Quiz")
        row.wait_for()
        self.assertTrue(self.page.locator("#trEmpty").is_visible())
        row.locator("[data-restore]").click()
        self.page.locator("#trList li", has_text="Trash Page Quiz").wait_for(state="detached")
        self.assertEqual(quiz.get_quiz(qid)["title"], "Trash Page Quiz")
        quiz.delete_quiz(qid)

    def test_settings_ai_inline_and_backup(self):
        self.go("#/settings/ai")
        self.assertEqual(self.page.locator("#setAiForm .mode").count(), 4)
        self.page.locator("#setAiForm .mode[aria-checked=true]").wait_for()
        self.page.locator("#bkNow").click()
        self.page.locator("#bkInfo", has_text="上次备份").wait_for()
        self.assertTrue(backup.list_backups())
        self.page.locator("#pinIn").wait_for()           # 本机访问：可以设口令


if __name__ == "__main__":
    unittest.main()
