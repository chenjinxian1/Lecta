"""课件导读与总结：提示词、解析（容错）、保存、HTTP 接口、CLI、导出、打包、下一步。"""
import http.client
import io
import json
import threading
import unittest
from contextlib import redirect_stdout

import _env  # noqa: F401  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import __main__ as cli, guide, importer, library, manifest, package, server, userdata  # noqa: E402
import make_demo_pdf  # noqa: E402

TMP = _env.TMP

REPLY = """好的，下面是导读和总结：

```json
{"intro": {"title": "需求与供给", "about": "这份课件讲价格怎样形成，分需求和供给两块。",
  "modules": [{"en": "Demand", "zh": "需求", "pages": [1, 2], "what": "需求曲线为什么向下倾斜",
               "items": [{"en": "demand curve", "zh": "需求曲线", "does": "表示价格和需求量的关系"}, {"zh": ""}], "why": "预测价格变化"},
              {"title_en": "Supply", "title_zh": "供给", "pages": "3-99", "gist": "供给曲线向上倾斜"}]},
 "summary": {"tldr": "价格由[[供求]]共同决定。",
  "sections": [{"en": "Demand", "zh": "需求", "pages": [1, 2], "why": "理解消费者",
                "groups": [{"h": "Curve 曲线", "points": [
                  {"term": "equilibrium", "zh": "均衡", "definition": "The price at which supply equals demand.", "def_zh": "供给等于需求时的价格", "mark": "考点"},
                  "价格上升，==需求量下降==", {"text": "x", "mark": "weird"}]}]},
               {"en": "Supply", "points": ["供给曲线向上倾斜"]}],
  "compare": [{"title": "demand vs quantity demanded", "a": "demand", "b": "quantity demanded", "rows": [["是什么", "整条曲线", "曲线上一点"]]},
              {"a": "only a", "rows": [["x", "y", "z"]]}],
  "exam": ["Equilibrium is where the curves cross.", {"en": "Demand slopes down.", "zh": "需求曲线向下倾斜", "page": 1, "level": "必考"}]}}
```"""


def _run(*args) -> str:
    buf = io.StringIO()
    with redirect_stdout(buf):
        code = cli.main(list(args))
    assert code == 0, buf.getvalue()
    return buf.getvalue()


class GuideTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if getattr(GuideTest, "a", None):
            return
        p = TMP / "guide-demo.pdf"
        if not p.exists():
            make_demo_pdf.main(str(p))
        c = userdata.add_course("Guide Course", "GD101")
        GuideTest.course = c["id"]
        GuideTest.a = importer.import_file(p, title="Guide A")
        GuideTest.b = importer.import_file(p, title="Guide B")
        cls = GuideTest
        for i, d in enumerate((cls.a, cls.b)):
            library.set_course(d, cls.course)
            dd = library.deck_dir(d)
            deck = library._read(dd / "deck.json", {})
            deck["order"] = i + 1
            library._write(dd / "deck.json", deck)
        library.save_note(cls.a, 1, {"t": "需求曲线", "s": "价格越高需求量越低", "p": ["向下倾斜"], "k": [["demand", "需求"]], "tip": "常考画图"})

    def setUp(self):
        (library.deck_dir(self.a) / guide.FILE).unlink(missing_ok=True)

    def test_prompt_uses_notes_and_text(self):
        text = guide.build_prompt(self.a, "zh")
        self.assertIn("核心：价格越高需求量越低", text)   # 有讲解的页用讲解
        self.assertIn("===== 第 2 页", text)              # 没讲解的页用原文
        self.assertIn("课程：Guide Course（GD101）", text)
        self.assertIn("用英文写", text)
        self.assertIn("Leave every Chinese field", guide.build_prompt(self.a, "en"))

    def test_parse_is_lenient(self):
        total = len(library.get_deck(self.a)["pages"])
        g = guide.parse_reply(REPLY, total)
        it, sm = g["intro"], g["summary"]
        self.assertEqual(g["v"], 2)
        self.assertEqual([m["en"] for m in it["modules"]], ["Demand", "Supply"])
        self.assertEqual(it["modules"][1]["pages"], [3, 3] if total >= 3 else [])   # 越界的页码去掉
        self.assertEqual(it["modules"][1]["what"], "供给曲线向上倾斜")               # gist 当作 what
        self.assertEqual(it["modules"][0]["items"], [{"en": "demand curve", "zh": "需求曲线", "does": "表示价格和需求量的关系"}])
        pts = sm["sections"][0]["groups"][0]["points"]
        self.assertEqual(pts[0], {"term": "equilibrium", "zh": "均衡", "text": "The price at which supply equals demand.",
                                  "tr": "供给等于需求时的价格", "mark": "exam"})
        self.assertEqual(pts[1], {"term": "", "zh": "", "text": "价格上升，==需求量下降==", "tr": "", "mark": ""})
        self.assertEqual(pts[2]["mark"], "")                 # 不认识的标记丢掉
        self.assertEqual(sm["sections"][1]["groups"][0]["points"][0]["text"], "供给曲线向上倾斜")   # 没分组的整节算一组
        self.assertEqual(len(sm["compare"]), 1)             # 缺 b 的一组丢掉
        self.assertEqual(sm["compare"][0]["rows"], [["是什么", "整条曲线", "曲线上一点"]])
        self.assertEqual(sm["exam"][0], {"en": "Equilibrium is where the curves cross.", "zh": "", "page": None, "level": "often"})
        self.assertEqual((sm["exam"][1]["page"], sm["exam"][1]["level"]), (1, "must"))
        with self.assertRaises(ValueError):
            guide.parse_reply("没有 JSON", total)
        with self.assertRaises(ValueError):
            guide.parse_reply('```json\n{"intro": {}, "summary": {}}\n```', total)

    def test_cli_save_export_manifest_pack(self):
        f = TMP / "guide-reply.md"
        f.write_text(REPLY, encoding="utf-8")
        self.assertIn("2 个板块，4 条知识点，1 张对比表，2 条考点", _run("save", "guide", self.a, "--file", str(f)))
        g = guide.load(self.a)
        self.assertEqual(g["by"], "AI assistant")
        self.assertIn("## 导读", manifest.export_deck(self.a))
        md = manifest.export_deck(self.a)
        self.assertIn("**equilibrium**（均衡） — The price at which supply equals demand. 供给等于需求时的价格 〔考点〕", md)
        self.assertIn("| 是什么 | 整条曲线 | 曲线上一点 |", md)
        self.assertIn("- [必考] Demand slopes down.", md)
        self.assertNotIn("==", md)                           # 行内颜色标记导出时转成 Markdown
        self.assertEqual(guide._plain("==a== `x == y` !!b!!"), "**a** `x == y` **b**")   # 代码里的 == 不动
        decks = {d["id"]: d for c in manifest.manifest()["courses"] for d in c["decks"]}
        self.assertTrue(decks[self.a]["guide"])
        self.assertFalse(decks[self.b]["guide"])
        names = list(package._deck_files(library.deck_dir(self.a), False, False, True))
        self.assertIn("guide.json", names)
        self.assertTrue(package._DECK_FILE.match(f"decks/{self.a}/guide.json"))
        out = TMP / "guide-prompt.md"
        _run("prompt", "guide", self.a, "--out", str(out))
        self.assertIn("```json", out.read_text(encoding="utf-8"))

    def test_next_steps(self):
        nx = guide.next_steps(self.a)
        self.assertEqual(nx["course"], self.course)
        self.assertEqual([d["id"] for d in nx["decks"] if d["next"]], [self.b])
        self.assertEqual(guide.next_steps(self.b)["decks"][0]["next"], False)   # 最后一份没有“下一份”


class GuideHttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        GuideTest.setUpClass()
        cls.a = GuideTest.a
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.port = cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def req(self, method, path, body=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request(method, "/api/" + path, body=json.dumps(body) if body is not None else None,
                  headers={"Content-Type": "application/json"})
        r = c.getresponse()
        data = json.loads(r.read() or b"{}")
        c.close()
        return r.status, data

    def test_prompt_save_get_delete(self):
        st, r = self.req("POST", f"decks/{self.a}/guide/prompt", {})
        self.assertEqual(st, 200)
        self.assertIn("导读页", r["prompt"])
        st, r = self.req("POST", f"decks/{self.a}/guide/save", {"text": "nothing here"})
        self.assertEqual(st, 400)
        st, g = self.req("POST", f"decks/{self.a}/guide/save", {"text": REPLY})
        self.assertEqual(st, 200)
        self.assertEqual(g["intro"]["title"], "需求与供给")
        st, d = self.req("GET", f"decks/{self.a}")
        self.assertEqual(d["guide"]["summary"]["tldr"], "价格由[[供求]]共同决定。")
        st, r = self.req("GET", f"decks/{self.a}/guide")
        self.assertIn("next", r)
        st, _ = self.req("DELETE", f"decks/{self.a}/guide")
        self.assertEqual(st, 200)
        self.assertEqual(self.req("GET", f"decks/{self.a}")[1]["guide"], {})
        st, _ = self.req("POST", f"decks/{self.a}/guide/nope", {})
        self.assertEqual(st, 404)


if __name__ == "__main__":
    unittest.main()
