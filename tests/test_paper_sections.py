"""论文分段精读：拆小节、讲解的保存、追问并进讲解。"""
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import _env  # noqa: F401
from kejian import ai, config, importer, jobs, library, paper_flow, paper_sections, paper_split, papers, qa

PARA = ("We study how a model can read long documents without losing the thread of the argument, and we show that the order of the "
        "sections matters more than their length in every setting that we tried. ")


def make_pdf(path, two=False, numbered=True):
    """一篇小论文：题目 + 摘要 + 编号小节；two：双栏。没有 PDF 目录。"""
    import fitz
    doc = fitz.open()
    cols = [(60, 295), (317, 552)] if two else [(72, 540)]
    state = {"page": None, "col": 99, "y": 0}

    def nxt():
        state["col"] += 1
        if state["col"] >= len(cols):
            state["page"], state["col"] = doc.new_page(), 0
            state["page"].insert_text((300, 770), str(len(doc)), fontsize=9)           # 页码
            state["page"].insert_text((72, 40), "A Small Paper About Reading", fontsize=8)   # 页眉
        state["y"] = 70

    def write(text, size=10, font="helv", gap=0):
        x0, x1 = cols[state["col"]]
        line = ""
        words = text.split()
        for i, w in enumerate(words + [None]):
            if w is None or fitz.get_text_length(line + " " + w, fontname=font, fontsize=size) > x1 - x0:
                if state["y"] > 730:
                    nxt()
                state["page"].insert_text((cols[state["col"]][0], state["y"]), line.strip(), fontsize=size, fontname=font)
                state["y"] += size * 1.25
                line = ""
            line += " " + (w or "")
        state["y"] += gap

    nxt()
    heads = [("Abstract", 1), ("1 Introduction", 2), ("2 Method", 0), ("2.1 Reading Order", 3), ("2.2 Memory", 2), ("3 Experiments", 4), ("References", 2)]
    for h, n in heads:
        write(h if numbered or not h[0].isdigit() else h.split(" ", 1)[1], 12, "hebo", 4)
        for k in range(n):
            write((f"As Figure 1 shows, {PARA}" if h.startswith("2.2") and not k else PARA) * 3, gap=12)
    doc.save(path)
    doc.close()


class Split(unittest.TestCase):
    def split(self, **k):
        import fitz
        with tempfile.TemporaryDirectory() as t:
            make_pdf(Path(t) / "a.pdf", **k)
            with fitz.open(Path(t) / "a.pdf") as doc:
                return paper_split.split_doc(doc, [], [])

    def test_headings_without_a_table_of_contents(self):
        for two in (False, True):
            with self.subTest(two=two):
                secs = self.split(two=two)
                self.assertEqual([s["title"] for s in secs], ["Abstract", "Introduction", "Reading Order", "Memory", "Experiments"])   # 空的“2 Method”并进 2.1，参考文献不要
                self.assertEqual([s["num"] for s in secs], ["", "1", "2.1", "2.2", "3"])
                self.assertEqual(secs[2]["parent"], "Method")
                self.assertEqual([len(s["paras"]) for s in secs], [1, 2, 3, 2, 4])
                text = " ".join(p["text"] for s in secs for p in s["paras"])
                self.assertNotIn("A Small Paper About Reading", text)                  # 页眉、页码不进正文

    def test_two_column_reading_order(self):
        secs = self.split(two=True)
        for s in secs:
            order = [(st["page"], st["rect"][0] > 300, st["rect"][1]) for st in s["strips"]]
            self.assertEqual(order, sorted(order))
            for st in s["strips"]:
                self.assertLess(st["rect"][2] - st["rect"][0], 270)                    # 每条只有一栏宽

    def test_text_is_reflowed_without_losing_words(self):
        """重排后的正文：每一段的文字和拆出来的段落一样，一个词不少、顺序不变。"""
        import fitz
        for two in (False, True):
            with self.subTest(two=two), tempfile.TemporaryDirectory() as t:
                make_pdf(Path(t) / "a.pdf", two=two)
                with fitz.open(Path(t) / "a.pdf") as doc:
                    secs, words = paper_split.split_doc(doc, [], []), [importer._words(p) for p in doc]
                for s in secs:
                    self.assertEqual(s["pt"], 10)
                    got = {}
                    for item in s["flow"]:
                        self.assertEqual(item["k"], "p")
                        for run in item["r"]:
                            got.setdefault(item["p"], []).extend(words[run["n"] - 1][x if isinstance(x, int) else x[0]][4] for x in run["t"])
                    self.assertEqual([" ".join(" ".join(got[i]).split()) for i in range(1, len(s["paras"]) + 1)], [p["text"].removeprefix(f'{s["num"]} {s["title"]} ') for p in s["paras"]])   # 标题单独显示，不留在正文里

    def test_scanned_paper_is_one_section(self):
        import fitz
        with fitz.open() as doc:
            doc.new_page()
            self.assertEqual(paper_split.split_doc(doc, [], []), [])


REPLY = """好的。
```json
{"section": "introduction", "gist": "读长文难在顺序。", "blocks": [{"h": "问题", "p": ["P1"], "t": "模型读长文会丢线索。"}, {"h": "", "p": [2, 99], "t": "作者做了对比。"}],
 "formulas": [{"p": [1], "tex": "a=b", "t": "a 等于 b"}], "figures": [{"id": "Table 2", "t": "看第二列"}], "terms": [{"en": "order", "zh": "顺序", "d": "x"}], "ask": ["为什么？"]}
```"""


class Recognition(unittest.TestCase):
    """图里的字不能混进正文，独立公式不能被切开。"""

    @classmethod
    def setUpClass(cls):
        import fitz
        doc = fitz.open()
        p = doc.new_page()
        put = lambda x, y, t, size=10, font="helv": p.insert_text((x, y), t, fontsize=size, fontname=font)  # noqa: E731

        def para(x, y, w, n):
            p.insert_textbox(fitz.Rect(x, y, x + w, y + 400), (PARA * n).strip(), fontsize=10, fontname="helv")

        put(150, 100, "Reading Streams With a Memory", 16, "hebo")
        put(220, 130, "Ann Author and Bob Writer", 12)
        # 头图：几张小图 + 小字标签，离图注有一大块空白
        for k in range(4):
            p.draw_rect(fitz.Rect(80 + k * 110, 180, 170 + k * 110, 260), color=(0, 0, 0), fill=(.6, .8, .9))
            put(85 + k * 110, 272, f"label {k}", 6.5)
        put(90, 190, "Offline question", 6.5)
        put(60, 305, "Figure 1. A teaser picture that spans both columns of the page, with a caption that is long enough to be wide.", 9)
        put(60, 340, "Abstract", 12, "hebo")
        para(60, 350, 235, 2)
        put(317, 340, "1 Introduction", 12, "hebo")
        para(317, 350, 235, 3)
        p = doc.new_page()
        put(60, 80, "2 Method", 12, "hebo")
        put(60, 98, "The method keeps a map of the whole scene.")
        put(60, 116, "2.1 Update", 12, "hebo")
        para(60, 124, 235, 1)
        # 带分式的公式：编号正好落在分子和分母之间
        put(100, 212, "x = a + b + g", 10, "symb")
        p.draw_line((120, 216), (200, 216))
        put(282, 219, "(1)")
        put(130, 227, "w + 1", 10, "symb")
        put(100, 243, "w = m + n", 10, "symb")
        para(60, 255, 235, 2)
        # IEEE 式的表：罗马数字编号，一整块很多小格
        put(410, 80, "TABLE II", 8)
        for r in range(12):
            for c in range(6):
                put(325 + c * 38, 100 + r * 11, f"{r}{c}.5", 8)
        p.draw_line((320, 90), (552, 90))
        p.draw_line((320, 226), (552, 226))
        para(317, 250, 235, 2)
        cls.doc = fitz.open("pdf", doc.tobytes())
        cls.figs = [{**f, "page": n} for n, pg in enumerate(cls.doc, 1) for f in papers.find_figures(pg)]
        cls.words = [importer._words(pg) for pg in cls.doc]
        cls.secs = paper_split.split_doc(cls.doc, [], cls.figs, cls.words)

    def text(self, it):
        return " ".join(self.words[r["n"] - 1][t if isinstance(t, int) else t[0]][4].strip() for r in it["r"] for t in r["t"] if not isinstance(t, dict))

    def test_teaser_is_a_figure_not_authors(self):
        fig = next(f for f in self.figs if f["kind"] == "figure")
        self.assertLess(fig["rect"][1], 181)
        self.assertGreater(fig["rect"][3], 270)
        front = [self.text(it) for it in self.secs[0]["flow"] if it["k"] in ("title", "auth")]
        self.assertEqual(front, ["Reading Streams With a Memory", "Ann Author and Bob Writer"])

    def test_equation_number_does_not_split_a_fraction(self):
        sec = next(s for s in self.secs if s["title"] == "Update")
        eqs = [it for it in sec["flow"] if it["k"] == "eq"]
        self.assertEqual(len(eqs), 1)
        x0, y0, x1, y1 = eqs[0]["rect"]
        self.assertLess(y0, 206)
        self.assertGreater(y1, 242)
        self.assertGreater(x1, 293)
        self.assertFalse([t for it in sec["flow"] if it["k"] == "p" for t in [self.text(it)] if "(1)" in t])

    def test_table_with_roman_number(self):
        tab = next(f for f in self.figs if f["kind"] == "table")
        self.assertEqual(tab["id"], "2")
        self.assertGreater(tab["rect"][3], 222)
        self.assertNotIn("115.5", " ".join(p["text"] for s in self.secs for p in s["paras"]))
        self.assertTrue(paper_flow.mention("T2").search("as Table II shows") and paper_flow.mention("2").search("Figs. 1 and 2"))
        self.assertFalse(paper_flow.mention("T1").search("as Table II shows"))

    def test_first_line_under_a_merged_heading_is_kept(self):
        self.assertIn("The method keeps a map", next(s for s in self.secs if s["title"] == "Update")["paras"][0]["text"])


class Explain(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as t:
            make_pdf(Path(t) / "sec.pdf", two=True)
            cls.pid = papers.import_paper(Path(t) / "sec.pdf", "sec.pdf")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(library.deck_dir(cls.pid), ignore_errors=True)

    def setUp(self):
        for f in (paper_sections.FILE, "qa.json", "brief.json"):
            (library.paper_dir(self.pid) / f).unlink(missing_ok=True)

    def test_save_and_reload(self):
        r = paper_sections.save(self.pid, REPLY, by="t")
        self.assertEqual(r["saved"], ["introduction"])
        e = r["explain"]["introduction"]
        self.assertEqual([(b["id"], b["p"]) for b in e["blocks"]], [("b1", [1]), ("b2", [2])])     # 不存在的段落编号丢掉
        self.assertEqual((e["formulas"][0]["id"], e["figs"][0]["id"]), ("f1", "gT2"))
        with self.assertRaises(ValueError):
            paper_sections.save(self.pid, "没有 JSON")
        one = paper_sections.save(self.pid, '```json\n{"gist": "g", "blocks": ["只有文字"]}\n```', only="memory")   # 漏写编号
        self.assertEqual(one["saved"], ["memory"])

    def test_layered_explanation(self):
        """新格式：公式、图、例子按顺序放在文字中间；反斜杠只写了一个也能认；补充能挂在块里的公式上。"""
        reply = r"""```json
{"section": "introduction", "gist": "g", "from": "前", "to": "后", "blocks": [{"h": "核心", "p": [1], "key": "结论", "body": [
 {"t": "先看 $\theta$"}, {"eq": "\frac{a}{b} = \nabla f", "say": "比值", "where": [{"s": "$a$", "d": "分子"}, {"s": "", "d": "丢掉"}]},
 {"steps": ["一", "二"]}, {"eg": "例"}, {"cmp": {"cols": ["", "A", "B"], "rows": [["快", "是"], "坏行"]}}, {"fig": "Table 2", "t": "看第二列"}, {"fig": "T2", "t": "再说一次"}, {}],
 "deep": [{"k": "doubt", "q": "真的吗", "a": "不一定"}, {"k": "xx", "q": "缺答案"}]}],
 "critique": [{"k": "missing", "t": "没说方差"}, "只有文字"], "check": [{"q": "问", "a": "答"}]}
```"""
        e = paper_sections.save(self.pid, reply)["explain"]["introduction"]
        b = e["blocks"][0]
        self.assertEqual([next(k for k in ("eq", "steps", "eg", "cmp", "fig", "t") if k in x) for x in b["body"]], ["t", "eq", "steps", "eg", "cmp", "fig", "t"])    # 同一张图只放一次
        self.assertEqual((b["body"][0]["t"], b["body"][1]["eq"], b["body"][1]["where"]), ("先看 $\\theta$", "\\frac{a}{b} = \\nabla f", [{"s": "a", "d": "分子"}]))
        self.assertEqual((b["body"][4]["cmp"]["rows"], len(b["deep"])), ([["快", "是", ""]], 1))
        self.assertEqual(([c["k"] for c in e["critique"]], e["from"], e["check"]), (["missing", "evidence"], "前", [{"q": "问", "a": "答"}]))
        self.assertEqual(paper_sections.part_ids(self.pid, "introduction"), ["b1", "f1", "gT2"])
        t = qa.add("paper", self.pid, 1, "q", "a\n---NOTE---\nat: f1\nnote: 关于公式", sec="introduction")
        self.assertEqual((t["note"]["at"], t["note"]["head"]), ("f1", b["body"][1]["eq"][:40]))
        md = "\n".join(paper_sections.export_lines(self.pid))
        for x in ("结论", "\\frac{a}{b}", "分子", "| 快 |", "真的吗", "没说方差", "关于公式"):
            self.assertIn(x, md)

    def test_prompt_has_numbered_paragraphs_and_only_this_section(self):
        p = paper_sections.prompt(self.pid, ["memory"], "zh")
        self.assertIn("[P1]", p)
        self.assertIn("section id: memory", p)
        self.assertEqual(p.count("===== section id"), 1)
        with self.assertRaises(KeyError):
            paper_sections.prompt(self.pid, ["nope"])

    def test_old_guide_fills_sections(self):
        library._write(library.paper_dir(self.pid) / "brief.json", {"one_line": "一句话", "abstract": ["摘要"], "introduction": [{"page": 1, "text": "引言"}],
                       "method": [{"section": "2.2 Memory", "page": 9, "text": "第一段\n\n第二段", "figures": [], "formulas": [{"tex": "x", "meaning": "y"}]}]})
        e = paper_sections.explained(self.pid)
        self.assertEqual(sorted(e), ["abstract", "introduction", "memory"])
        self.assertEqual([b["t"] for b in e["memory"]["blocks"]], ["第一段", "第二段"])
        paper_sections.save(self.pid, REPLY)
        self.assertEqual(paper_sections.explained(self.pid)["introduction"]["gist"], "读长文难在顺序。")      # 新讲解优先

    def test_answer_goes_into_the_explanation(self):
        paper_sections.save(self.pid, REPLY)
        p = qa.build_prompt("paper", self.pid, 1, "为什么？", sec="introduction", language="zh")
        self.assertIn("[b2] 作者做了对比。", p)
        self.assertIn(paper_sections.NOTE_MARK, p)
        t = qa.add("paper", self.pid, 1, "为什么？", "因为顺序。\n\n---NOTE---\nat: b2\ntitle: 为什么看顺序\nnote: 顺序决定了线索。", sec="introduction")
        self.assertEqual(t["turns"][0]["a"], "因为顺序。")
        self.assertEqual((t["sec"], t["note"]["at"], t["note"]["title"], t["note"]["text"], t["note"]["head"]),
                         ("introduction", "b2", "为什么看顺序", "顺序决定了线索。", "作者做了对比。"))
        p = qa.build_prompt("paper", self.pid, None, "再说说", thread=t["id"], language="zh")
        self.assertIn("It replaces the old one".lower(), p.lower())
        t = qa.add("paper", self.pid, None, "再说说", "更细的回答。\n---NOTE---\nat: b9\nnote: 改写后的补充。", thread=t["id"])
        self.assertEqual((t["note"]["at"], t["note"]["text"], len(t["turns"])), ("b2", "改写后的补充。", 2))    # 编号写错：留在原处；补充只有一段
        t = qa.update_note(self.pid, t["id"], {"on": False, "at": "b1"})
        self.assertEqual((t["note"]["on"], t["note"]["head"]), (False, "问题"))
        self.assertIn("introduction", [x["sec"] for x in qa.load_for_paper(self.pid)])

    def test_answer_without_the_note_format(self):
        a, n = paper_sections.split_reply("第一句。第二句！第三句？第四句。\n\n后面的细节。", ["b1"])
        self.assertTrue(a.endswith("后面的细节。"))
        self.assertEqual((n["text"], n["at"]), ("第一句。第二句！第三句？", ""))
        a, n = paper_sections.split_reply("回答\n**--- NOTE ---**\n- **at**: B1\n- **title**: T\n- **note**: 正文", ["b1"])
        self.assertEqual((a, n["at"], n["title"], n["text"]), ("回答", "b1", "T", "正文"))

    def test_old_threads_find_their_section(self):
        library._write(library.paper_dir(self.pid) / "qa.json", {"threads": [{"id": "t1", "page": 1, "at": 1, "turns": [{"q": "q", "a": "a"}]}]})
        self.assertTrue(qa.load_for_paper(self.pid)[0]["sec"])
        self.assertNotIn("sec", qa.load("paper", self.pid)[0])

    def test_generate_all_sections(self):
        def fake(settings, prompt, timeout=0, images=None):
            sid = prompt.split("section id: ")[1].split(" ")[0]
            if sid == "memory":
                raise ai.AIError("太忙了")
            return "```json\n" + json.dumps({"section": sid, "gist": sid, "blocks": [{"t": "x", "p": [1]}]}) + "\n```"
        with mock.patch.object(config, "load_settings", lambda: {"provider": "anthropic", "api_key": "k", "model": "m", "language": "zh"}), \
                mock.patch.object(ai, "complete_text", fake):
            job = jobs.wait(jobs.start_sections(self.pid, ["abstract", "memory", "experiments"], by="m"))
        self.assertEqual((job["status"], sorted(job["finished"]), len(job["errors"])), ("done", ["abstract", "experiments"], 1))
        self.assertEqual(paper_sections.load(self.pid)["explain"]["abstract"]["by"], "m")


if __name__ == "__main__":
    unittest.main()
