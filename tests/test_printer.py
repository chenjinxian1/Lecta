"""总结导出 PDF：选项、打印页数据、目录页码、没有浏览器时的退路。"""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import _env  # noqa: F401
from kejian import config, library, printer

GUIDE = {"v": 2, "intro": {"title": "t", "about": "a", "modules": []},
         "summary": {"tldr": "</script><b>x", "sections": [{"en": "S", "zh": "", "pages": [1, 1], "why": "", "groups": []}], "compare": [], "exam": []}}


def deck(did, title, guide=GUIDE):
    d = config.LIBRARY / did
    d.mkdir(parents=True, exist_ok=True)
    library._write(d / "deck.json", {"id": did, "title": title, "source": f"{did}.pptx", "pages": [{}, {}]})
    if guide:
        library._write(d / "guide.json", guide)
    return did


class PrinterTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a, cls.b = deck("pr-a", "Same"), deck("pr-b", "Same")
        cls.none, cls.old = deck("pr-none", "No summary", None), deck("pr-old", "Old", {"v": 1, "points": []})

    @classmethod
    def tearDownClass(cls):
        import shutil
        for x in (cls.a, cls.b, cls.none, cls.old):
            shutil.rmtree(config.LIBRARY / x, ignore_errors=True)

    def test_options_fall_back_to_legal_values(self):
        o = printer.options({"paper": "B5", "orient": "landscape", "density": 3})
        self.assertEqual((o["paper"], o["orient"], o["density"], o["color"], o["intro"]), ("A4", "landscape", "normal", True, False))

    def test_items_skip_missing_and_repeated(self):
        key = printer.prepare([self.b, self.none, self.a, self.b, self.old], printer.options({}))
        data = printer._jobs[key]["data"]
        self.assertEqual([x["id"] for x in data["items"]], [self.b, self.a])       # 按勾选顺序
        self.assertEqual([x["title"] for x in data["items"]], ["Same（pr-b）", "Same（pr-a）"])
        html = printer.page_html(key)
        self.assertEqual(html.count("</script>"), 2)                              # 内容里的 </script> 不会截断数据
        self.assertIn("\\u003c/script>", html)
        with self.assertRaises(ValueError):
            printer.prepare([self.none], printer.options({}))

    def test_fallback_without_browser(self):
        key = printer.prepare([self.a], printer.options({}))
        with mock.patch.dict(os.environ, {"LECTA_BROWSER": ""}):
            self.assertEqual(printer.render(key, "http://127.0.0.1:1"), {"fallback": f"/print/{key}?auto=1"})
        with self.assertRaises(KeyError):
            printer.get_file(key)

    def test_contents_get_page_numbers_and_bookmarks(self):
        import fitz
        with tempfile.TemporaryDirectory() as t:
            src, dst = Path(t) / "a.pdf", Path(t) / "b.pdf"
            with fitz.open() as d:
                for _ in range(4):
                    d.new_page()
                for i, to in enumerate((1, 3)):
                    d[0].insert_link({"kind": fitz.LINK_GOTO, "from": fitz.Rect(50, 100 + 40 * i, 500, 130 + 40 * i), "page": to})
                d.save(src)
            n = printer._finish(src, str(dst), {"name": "x", "lang": "zh", "items": [{"title": "A", "course": "c"}, {"title": "B", "course": "c"}]})
            with fitz.open(dst) as d:
                self.assertEqual((n, d.get_toc()), (4, [[1, "A", 2], [1, "B", 4]]))
                self.assertEqual(d[0].get_text().split(), ["2", "4"])


if __name__ == "__main__":
    unittest.main()
