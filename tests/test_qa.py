"""追问：提示词带上页面内容和之前的问答，保存成对话，可以接着问、删除；HTTP 接口。

python -m unittest discover -s tests -v
"""
import http.client
import io
import json
import shutil
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import __main__ as cli, library, manifest, papers, qa, search, server, studio  # noqa: E402

DECK, PAPER = "qa-test-deck", "qa-test-paper"


def _pages(*texts, **extra):
    return [{"n": i, "w": 960, "h": 720, **x} for i, x in enumerate(texts, 1)]


def _write(d: Path, name: str, data):
    d.mkdir(parents=True, exist_ok=True)
    (d / name).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


class QATest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        lib = library.LIBRARY
        _write(lib / DECK, "deck.json", {"title": "Lecture 3 · Supply", "pages": _pages(
            {"title": "Demand", "text": "The law of demand says price up, quantity down.", "notes": "Draw the curve."},
            {"title": "Supply", "text": "Supply curves slope upward."})})
        _write(lib / DECK, "notes.json", {"1": {"t": "需求定律", "s": "价格上升，需求量下降", "p": ["其他条件不变"],
                                                 "k": [["demand", "需求", ""]], "tip": "别混淆需求和需求量"}})
        _write(lib / PAPER, "deck.json", {"type": "paper", "title": "A Tiny Paper", "pages": _pages(
            {"text": "We rebuild rooms from video."}, {"text": "Our method has three modules."})})
        _write(lib / PAPER, "brief.json", {"one_line": "从视频重建房间。", "problem": {"summary": "房间是静态的。"},
                                           "method": [{"section": "3.1 A", "page": 2, "text": "模块 A 读视频。"}]})

    @classmethod
    def tearDownClass(cls):
        for item in (DECK, PAPER):   # 别留在共用的测试课件库里，影响其它测试的列表
            shutil.rmtree(library.LIBRARY / item, ignore_errors=True)

    def setUp(self):
        for item in (DECK, PAPER):
            (library.LIBRARY / item / "qa.json").unlink(missing_ok=True)

    # ---------------------------------------------------------------- 提示词
    def test_deck_prompt_has_slide_and_notes(self):
        p = qa.build_prompt("deck", DECK, 1, "为什么曲线向下？", language="zh")
        for s in ["slide 1 of 2", "law of demand", "Draw the curve.", "需求定律", "别混淆需求和需求量", "为什么曲线向下？", "Simplified Chinese"]:
            self.assertIn(s, p)
        self.assertNotIn("Supply curves", p)

    def test_paper_prompt_has_brief_and_page(self):
        p = qa.build_prompt("paper", PAPER, 2, "", quote="three modules", language="en")
        for s in ["page 2 of 2", "从视频重建房间", "Method, 3.1 A", "three modules", "Explain the selected passage", "plain English"]:
            self.assertIn(s, p)

    def test_bad_input(self):
        with self.assertRaises(ValueError):
            qa.build_prompt("deck", DECK, 1, "  ", language="zh")
        with self.assertRaises(ValueError):
            qa.build_prompt("deck", DECK, 9, "hi", language="zh")
        with self.assertRaises(KeyError):
            qa.build_prompt("paper", DECK, 1, "hi", language="zh")   # 课件不是论文
        with self.assertRaises(PermissionError):
            qa.add("deck", "supply-and-demand", 1, "hi", "answer")     # 示例课件只读

    # ---------------------------------------------------------------- 保存与追问
    def test_thread_follow_up_and_delete(self):
        t = qa.add("deck", DECK, 1, "什么是需求？", "```\n**需求**是……\n```", by="Claude Code", language="zh")
        self.assertEqual(t["page"], 1)
        self.assertEqual(t["turns"][0]["a"], "**需求**是……")           # 去掉代码围栏
        p = qa.build_prompt("deck", DECK, 2, "那需求量呢？", thread=t["id"], language="zh")
        self.assertIn("slide 1 of 2", p)                                 # 追问沿用对话的页码
        self.assertIn("Q: 什么是需求？", p)
        self.assertIn("follow-up question", p)
        t2 = qa.add("deck", DECK, None, "那需求量呢？", "需求量是……", thread=t["id"], language="zh")
        self.assertEqual(t2["id"], t["id"])
        self.assertEqual(len(t2["turns"]), 2)
        self.assertEqual(len(qa.load("deck", DECK)), 1)
        qa.delete("deck", DECK, t["id"])
        self.assertEqual(qa.load("deck", DECK), [])
        with self.assertRaises(KeyError):
            qa.delete("deck", DECK, t["id"])

    def test_context_carries_over(self):
        """追问带上整段对话；追问时新选的原文也带上；新开对话时带上这一页别的对话。"""
        t = qa.add("deck", DECK, 1, "什么是需求？", "需求是在各价格下愿意购买的数量。", language="zh")
        t = qa.add("deck", DECK, None, "它和需求量有什么区别？", "需求是整条曲线，需求量是一点。", thread=t["id"], language="zh")
        p = qa.build_prompt("deck", DECK, 1, "为什么？", quote="price up, quantity down", thread=t["id"], language="zh")
        self.assertIn("[1] Q: 什么是需求？", p)
        self.assertIn("[2] Q: 它和需求量有什么区别？", p)
        self.assertIn("需求是整条曲线", p)
        self.assertIn("The passage I just selected", p)
        self.assertIn("price up, quantity down", p)
        t = qa.add("deck", DECK, None, "为什么？", "因为替代效应。", quote="price up, quantity down", thread=t["id"], language="zh")
        self.assertEqual(t["turns"][-1]["quote"], "price up, quantity down")
        p = qa.build_prompt("deck", DECK, 1, "换个问题", language="zh")
        self.assertIn("Earlier questions I asked about this page", p)
        self.assertIn("因为替代效应", p)
        self.assertNotIn("Earlier questions", qa.build_prompt("deck", DECK, 2, "hi", language="zh"))

    def test_quote_only_and_empty_answer(self):
        t = qa.add("paper", PAPER, 2, "", "这句话是说……", quote="three modules", language="zh")
        self.assertEqual(t["turns"][0]["q"], qa.EXPLAIN["zh"])
        self.assertEqual(t["quote"], "three modules")
        with self.assertRaises(ValueError):
            qa.add("paper", PAPER, 2, "q", "   ")


class QAMergeTest(unittest.TestCase):
    """把回答并入讲解 / 解读。"""

    @classmethod
    def setUpClass(cls):
        QATest.setUpClass()

    @classmethod
    def tearDownClass(cls):
        QATest.tearDownClass()

    def setUp(self):
        QATest.setUpClass()   # 每次重写讲解和解读
        for item in (DECK, PAPER):
            (library.LIBRARY / item / "qa.json").unlink(missing_ok=True)

    def test_merge_points_and_tip_into_deck(self):
        t = qa.add("deck", DECK, 1, "什么是需求？", "answer", language="zh")
        r = qa.merge("deck", DECK, t["id"], 0, "**需求**看价格\n- 价格高，买得少\n- 价格低，买得多", "points")
        self.assertEqual(r["note"]["p"], ["其他条件不变", "需求看价格", "　• 价格高，买得少", "　• 价格低，买得多"])
        self.assertEqual(library.load_notes(library.LIBRARY / DECK)["1"]["p"][-1], "　• 价格低，买得多")
        self.assertEqual(r["thread"]["turns"][0]["merged"]["to"], "points")
        self.assertIn("merged", qa.load("deck", DECK)[0]["turns"][0])
        r = qa.merge("deck", DECK, t["id"], 0, "注意单位", "tip")
        self.assertEqual(r["note"]["tip"], "别混淆需求和需求量 注意单位")

    def test_merge_creates_missing_note(self):
        t = qa.add("deck", DECK, 2, "供给？", "answer", language="zh")
        r = qa.merge("deck", DECK, t["id"], 0, "供给曲线向上", "points")
        self.assertEqual(r["note"]["t"], "Supply")
        self.assertEqual(r["note"]["p"], ["供给曲线向上"])

    MIXED = "先看区别，见 [[p. 2]]：\r\n\n| 甲 | 乙 |\n|---|---|\n| $a|b$ | 2 |\n\n```mermaid flowchart 怎么走\nflowchart LR\nA --> B\n```\n\n最后**记住**独角兽。"

    def test_merge_whole_answer(self):
        """原样并入：表格、图、公式都在；可以改、换掉、删、放回去；重新生成和手动编辑都不会弄丢。"""
        library.save_note(DECK, 2, {"t": "三", "s": "核心", "p": ["一条"], "k": [], "tip": ""})
        t = qa.add("deck", DECK, 2, "有什么区别？", self.MIXED, language="zh")
        r = qa.merge("deck", DECK, t["id"], 0, self.MIXED, "add", title="区别", pos="end")
        a = r["note"]["add"][0]
        self.assertEqual((a["id"], a["h"], a["pos"], a["md"], a["src"]["t"], a["src"]["i"]), (r["add"], "区别", "end", self.MIXED.replace("\r", ""), t["id"], 0))
        self.assertEqual(r["note"]["p"], ["一条"])
        r2 = qa.merge("deck", DECK, t["id"], 0, "只留一句", "add", pos="乱写", replace=a["id"])          # 重新挑选：换掉原来那条
        self.assertEqual([(x["id"], x["h"], x["md"], x["pos"]) for x in r2["note"]["add"]], [(a["id"], "有什么区别？", "只留一句", "p")])
        note = library.edit_add(DECK, 2, a["id"], {"md": self.MIXED, "h": "新标题"})
        self.assertEqual((note["add"][0]["h"], note["add"][0]["src"]["i"]), ("新标题", 0))
        library.save_note(DECK, 2, {"t": "重新生成的", "s": "", "p": [], "k": [], "tip": ""})
        note = library.load_notes(library.LIBRARY / DECK)["2"]
        self.assertEqual((note["t"], len(note["add"])), ("重新生成的", 1))
        # 导出、给 AI 的材料、搜索里都有；示意图写成一句说明
        part = manifest.export_deck(DECK).split("## 第 2 页")[1]
        self.assertIn("#### 补充：新标题", part)
        self.assertIn("| 甲 | 乙 |", part)
        self.assertIn("（示意图：", part)
        self.assertIn("记住", qa.note_text(note))
        self.assertTrue(any(g["kind"] == "page" for g in search.search("独角兽")["groups"]))
        # 删掉再放回去；只为补充建的空讲解跟着一起消失
        self.assertEqual(library.edit_add(DECK, 2, a["id"], None), None)
        self.assertNotIn("2", library.load_notes(library.LIBRARY / DECK))
        self.assertEqual(library.edit_add(DECK, 2, a["id"], {**note["add"][0], "index": 0})["add"], note["add"])
        library.save_note(DECK, 2, None)
        for bad in ({"h": "没有这一条"}, None):
            with self.assertRaises(KeyError):
                library.edit_add(DECK, 2, "a-none", bad)
        with self.assertRaises(ValueError):
            qa.merge("deck", DECK, t["id"], 0, "长" * (library.ADD_MAX + 1), "add")

    def test_bad_additions_are_dropped(self):
        ok = {"id": "a1", "h": "x", "md": "y", "pos": "p", "at": 1}
        self.assertEqual(library.clean_adds([ok, ok, None, {"id": "a 2", "md": "y"}, {"id": "a3", "md": " "}, "s"]), [ok])
        self.assertEqual(library.clean_adds({"a": 1}), [])

    def test_merge_into_paper_brief(self):
        t = qa.add("paper", PAPER, 2, "模块 A？", "answer", language="zh")
        r = qa.merge("paper", PAPER, t["id"], 0, "模块 A 还会**去噪**。", "method:0")
        self.assertEqual(r["brief"]["method"][0]["text"], "模块 A 读视频。\n\n模块 A 还会**去噪**。")
        r = qa.merge("paper", PAPER, t["id"], 0, "补充。", "problem")
        self.assertTrue(r["brief"]["problem"]["summary"].endswith("\n\n补充。"))
        for bad in ("solution", "method:5", "nope"):     # 没有的那一节
            with self.assertRaises(ValueError):
                qa.merge("paper", PAPER, t["id"], 0, "x", bad)

    def test_merge_bad_input(self):
        t = qa.add("deck", DECK, 1, "q", "a", language="zh")
        with self.assertRaises(ValueError):
            qa.merge("deck", DECK, t["id"], 3, "x", "points")
        with self.assertRaises(ValueError):
            qa.merge("deck", DECK, t["id"], 0, "  ", "points")
        with self.assertRaises(ValueError):
            qa.merge("deck", DECK, t["id"], 0, "x", "method:0")
        with self.assertRaises(KeyError):
            qa.merge("deck", DECK, "t-none", 0, "x", "points")


class QAExportCliTest(unittest.TestCase):
    """导出带追问、出题带上问过的问题、prompt ask / save ask 命令。"""

    @classmethod
    def setUpClass(cls):
        QATest.setUpClass()

    @classmethod
    def tearDownClass(cls):
        QATest.tearDownClass()

    def setUp(self):
        for item in (DECK, PAPER):
            (library.LIBRARY / item / "qa.json").unlink(missing_ok=True)

    def cli(self, *args):
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = cli.main(list(args))
        return code, buf.getvalue()

    def test_export_includes_threads(self):
        t = qa.add("deck", DECK, 2, "供给为什么向上？", "因为价格高，**愿意卖的多**。", language="zh")
        md = manifest.export_deck(DECK)
        part = md.split("## 第 2 页")[1]
        self.assertIn("### 我的追问", part)
        self.assertIn(f"对话 `{t['id']}`", part)
        self.assertIn("**问：** 供给为什么向上？", part)
        self.assertNotIn("我的追问", md.split("## 第 2 页")[0])
        qa.add("paper", PAPER, 2, "", "三个模块是……", quote="three modules", language="zh")
        md = papers.export_paper(PAPER)
        self.assertIn("## 我的追问", md)
        self.assertIn("第 2 页 · 对话", md)
        self.assertIn("> 选中的原文：three modules", md)

    def test_quiz_prompt_includes_questions(self):
        self.assertNotIn("the student asked", studio.quiz_prompt([DECK], 5, language="zh"))
        qa.add("deck", DECK, 1, "需求和需求量有什么区别？", "……", language="zh")
        qa.add("paper", PAPER, 1, "论文的问题不算", "……", language="zh")
        p = studio.quiz_prompt([DECK], 5, language="zh")
        self.assertIn("the student asked the AI these questions", p)
        self.assertIn("slide 1) 需求和需求量有什么区别？", p)
        self.assertNotIn("论文的问题不算", p)

    def test_cli_prompt_and_save_ask(self):
        code, out = self.cli("prompt", "ask", DECK, "--page", "1", "--q", "为什么向下？")
        self.assertEqual(code, 0)
        self.assertIn("law of demand", out)
        ans = Path(library.LIBRARY) / "tmp-answer.md"
        ans.write_text("因为替代效应。", encoding="utf-8")
        try:
            code, out = self.cli("save", "ask", DECK, "--page", "1", "--q", "为什么向下？", "--file", str(ans))
            self.assertEqual(code, 0, out)
            tid = qa.load("deck", DECK)[0]["id"]
            self.assertIn(tid, out)
            code, out = self.cli("prompt", "ask", DECK, "--thread", tid, "--q", "还有呢？")
            self.assertIn("Q: 为什么向下？", out)
            code, out = self.cli("save", "ask", DECK, "--thread", tid, "--q", "还有呢？", "--file", str(ans))
            self.assertEqual(len(qa.load("deck", DECK)[0]["turns"]), 2)
            self.assertEqual(qa.load("deck", DECK)[0]["turns"][1]["by"], "AI assistant")
            code, out = self.cli("prompt", "ask", PAPER, "--page", "9", "--q", "x")
            self.assertEqual(code, 1)
        finally:
            ans.unlink(missing_ok=True)
        with self.assertRaises(SystemExit), redirect_stderr(io.StringIO()):
            self.cli("prompt", "ask", DECK, "--q", "没有页码")


class QAHttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        QATest.setUpClass()
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.port = cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        QATest.tearDownClass()

    def setUp(self):
        (library.LIBRARY / PAPER / "qa.json").unlink(missing_ok=True)

    def req(self, method, path, body=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request(method, "/api/" + path, body=json.dumps(body) if body is not None else None,
                  headers={"Content-Type": "application/json"})
        r = c.getresponse()
        data = json.loads(r.read() or b"{}")
        c.close()
        return r.status, data

    def test_prompt_save_list_delete(self):
        st, r = self.req("POST", f"qa/paper/{PAPER}/prompt", {"page": 1, "q": "What is this about?"})
        self.assertEqual(st, 200)
        self.assertIn("rebuild rooms", r["prompt"])
        st, t = self.req("POST", f"qa/paper/{PAPER}/save", {"page": 1, "q": "What is this about?", "text": "Rooms."})
        self.assertEqual(st, 200)
        st, t2 = self.req("POST", f"qa/paper/{PAPER}/save", {"thread": t["id"], "q": "And?", "text": "Video."})
        self.assertEqual(len(t2["turns"]), 2)
        st, r = self.req("GET", f"qa/paper/{PAPER}")
        self.assertEqual([x["id"] for x in r["threads"]], [t["id"]])
        st, r = self.req("POST", f"qa/paper/{PAPER}/merge", {"thread": t["id"], "turn": 1, "text": "补一句。", "target": "method:0"})
        self.assertEqual(st, 200)
        self.assertTrue(r["brief"]["method"][0]["text"].endswith("补一句。"))
        self.assertEqual(self.req("POST", f"qa/paper/{PAPER}/merge", {"thread": t["id"], "turn": 0, "text": "x", "target": "x"})[0], 400)
        self.assertEqual(self.req("DELETE", f"qa/paper/{PAPER}/{t['id']}")[0], 200)
        self.assertEqual(self.req("GET", f"qa/paper/{PAPER}")[1]["threads"], [])

    def test_errors(self):
        self.assertEqual(self.req("POST", f"qa/paper/{PAPER}/prompt", {"page": 5, "q": "x"})[0], 400)
        self.assertEqual(self.req("POST", f"qa/paper/{PAPER}/save", {"page": 1, "q": "x", "text": ""})[0], 400)
        self.assertEqual(self.req("POST", "qa/deck/supply-and-demand/run", {"page": 1, "q": "x"})[0], 403)
        self.assertEqual(self.req("GET", "qa/paper/no-such-paper")[0], 404)


if __name__ == "__main__":
    unittest.main()
