"""课程计划排序、整门课一键生成讲解、讲解卡片的新字段（详细讲解 / 例子）。

python -m unittest discover -s tests -v
"""
import io
import json
import os
import sys
import tempfile
import time
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ.setdefault("KEJIAN_LIBRARY", tempfile.mkdtemp(prefix="kejian-test-"))   # 必须在导入 kejian 之前
os.environ.setdefault("KEJIAN_CONFIG", str(Path(os.environ["KEJIAN_LIBRARY"]) / "config.json"))
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from kejian import __main__ as cli, ai, config, importer, jobs, library, manual, planner, userdata  # noqa: E402
import make_demo_pdf  # noqa: E402

TMP = Path(os.environ["KEJIAN_LIBRARY"])
PLAN = """ECON101 Course Planner
Week 1 | Lecture 1 | Introduction to Economics
Week 2 | Lecture 2 | Supply and Demand
Week 3 | Lecture 3 | Elasticity
"""


def _deck(title):
    p = TMP / "planner-demo.pdf"
    if not p.exists():
        make_demo_pdf.main(str(p))
    return importer.import_file(p, title=title)


def _run(*args) -> str:
    buf = io.StringIO()
    with redirect_stdout(buf):
        code = cli.main(list(args))
    assert code == 0, buf.getvalue()
    return buf.getvalue()


def _docx(path: Path):
    W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body = (f'<w:p><w:r><w:t>Course planner</w:t></w:r></w:p>'
            f'<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Week 1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Supply and Demand</w:t></w:r></w:p></w:tc></w:tr></w:tbl>')
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("word/document.xml", f'<w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>')


def _xlsx(path: Path):
    S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/sharedStrings.xml", f'<sst xmlns="{S}"><si><t>Week</t></si><si><t>Elasticity of demand</t></si></sst>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet xmlns="{S}"><sheetData>'
                   f'<row><c t="s"><v>0</v></c><c><v>3</v></c><c t="s"><v>1</v></c></row></sheetData></worksheet>')


class TestPlanner(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cid = userdata.add_course("Planner Course", "PLN101")["id"]
        cls.d3 = _deck("slides_final(2)")         # 其实是第 3 讲
        cls.d1 = _deck("intro")                   # 第 1 讲
        cls.dx = _deck("random handout")          # 计划里没有
        for d in (cls.d3, cls.d1, cls.dx):
            library.set_course(d, cls.cid)

    def test_extract_docx_xlsx_txt(self):
        p = TMP / "plan.docx"
        _docx(p)
        t = planner.extract_text(p)
        self.assertIn("Week 1 | Supply and Demand", t)
        p = TMP / "plan.xlsx"
        _xlsx(p)
        self.assertIn("Week | 3 | Elasticity of demand", planner.extract_text(p))
        p = TMP / "plan.txt"
        p.write_text(PLAN, encoding="utf-8")
        self.assertIn("Elasticity", planner.extract_text(p))
        with self.assertRaises(planner.PlannerError):
            planner.extract_text(TMP / "plan.pptx")

    def test_prompt_parse_apply_reset(self):
        planner.save(self.cid, PLAN, "planner.txt")
        prompt = planner.build_prompt(self.cid)
        for x in (self.d1, self.d3, self.dx, "Supply and Demand", "```json"):
            self.assertIn(x, prompt)
        reply = "好的：\n```json\n" + json.dumps({"decks": [
            {"id": self.d3, "order": 3, "label": "Lecture 3", "name": "Elasticity", "week": "Week 3", "why": "主题一致"},
            {"id": self.d1, "order": 1, "label": "Lecture 1", "name": "Introduction to Economics", "week": "Week 1"},
            {"id": "not-a-deck", "order": 2, "label": "x", "name": "y"},
        ]}) + "\n```"
        r = planner.parse_reply(self.cid, reply)
        ids = [x["id"] for x in r["items"]]
        self.assertEqual(ids, [self.d1, self.d3, self.dx])         # 没对上的放最后
        self.assertEqual([x["order"] for x in r["items"]], [1, 2, 3])
        self.assertEqual(r["items"][1]["title"], "Lecture 3 · Elasticity")
        self.assertEqual(r["unmatched"], [self.dx])
        r["items"][1]["title"] = "Lecture 3 · Price Elasticity"    # 用户在预览里手改
        planner.apply(self.cid, r["items"])
        deck = library.get_deck(self.d3)
        self.assertEqual((deck["title"], deck["order"], deck["unit"]), ("Lecture 3 · Price Elasticity", 2, "Week 3"))
        s = [d for d in library.list_decks() if d["id"] == self.d3][0]
        self.assertEqual(s["order"], 2)
        out = _run("list")
        self.assertLess(out.index("Lecture 1 · Introduction"), out.index("Lecture 3 · Price"))
        planner.reset(self.cid)
        deck = library.get_deck(self.d3)
        self.assertEqual(deck["title"], "slides_final(2)")
        self.assertIsNone(deck["order"])

    def test_cli_planner(self):
        p = TMP / "cli-plan.txt"
        p.write_text(PLAN, encoding="utf-8")
        self.assertIn("已保存课程计划", _run("course", "planner", self.cid, str(p)))
        self.assertIn("课程计划", _run("prompt", "planner", self.cid))
        reply = TMP / "cli-reply.json"
        reply.write_text(json.dumps({"decks": [{"id": self.d1, "order": 1, "label": "Lecture 1", "name": "Intro"}]}), encoding="utf-8")
        out = _run("save", "planner", self.cid, "--file", str(reply))
        self.assertIn("Lecture 1 · Intro", out)
        _run("course", "planner", self.cid, "--reset")
        self.assertEqual(library.get_deck(self.d1)["title"], "intro")

    def test_bad_reply(self):
        planner.save(self.cid, PLAN)
        with self.assertRaises(planner.PlannerError):
            planner.parse_reply(self.cid, "sorry, I can't")


class TestCourseGenerate(unittest.TestCase):
    def test_whole_course(self):
        cid = userdata.add_course("Gen Course")["id"]
        a, b = _deck("gen a"), _deck("gen b")
        for d in (a, b):
            library.set_course(d, cid)
        library.save_note(a, 1, {"t": "kept", "s": "", "p": [], "k": [], "tip": ""})
        plan = jobs.course_plan(cid)
        self.assertEqual(sum(len(x["pages"]) for x in plan), 9)          # 2 × 5 页，少已有的 1 页
        self.assertEqual(sum(len(x["pages"]) for x in jobs.course_plan(cid, overwrite=True)), 10)
        config.save_settings({"provider": "outline"})
        try:
            job = jobs.start_course_generate(cid)
            for _ in range(200):
                if job["status"] != "running":
                    break
                time.sleep(0.05)
        finally:
            config.save_settings({"provider": "web"})
        self.assertEqual(job["status"], "done", job)
        self.assertEqual(job["done"], 9)
        self.assertEqual(sorted(job["finished_decks"]), sorted([a, b]))
        notes = library.load_notes(library.deck_dir(a))
        self.assertEqual(notes["1"]["t"], "kept")                          # 已有的没被覆盖
        self.assertEqual(len(notes), 5)
        self.assertEqual(jobs.course_plan(cid), [])

    def test_web_mode_refused(self):
        cid = userdata.add_course("Web Course")["id"]
        config.save_settings({"provider": "web"})
        with self.assertRaises(ValueError):
            jobs.start_course_generate(cid)


class TestRicherNotes(unittest.TestCase):
    def test_prompt_and_fields(self):
        sp = ai.system_prompt("zh")
        self.assertIn("explain", sp)
        self.assertIn("price elasticity of demand（需求价格弹性）", sp)     # 中英双语：术语用英文
        self.assertIn("禁止空话", sp)                                      # 讲重点、不说废话
        self.assertIn("2–5 条", sp)
        self.assertIn("write everything in clear, simple English", ai.system_prompt("en"))
        self.assertIn("explain", ai.SCHEMA["required"])
        self.assertIn("example", ai.SCHEMA["required"])
        note = ai._normalize({"title": "T", "gist": "G", "explain": "第一段\n\n第二段", "example": "例如 10%",
                              "points": [{"text": "p", "level": 1}], "terms": [], "tip": ""}, "test")
        self.assertEqual((note["x"], note["e"]), ("第一段\n\n第二段", "例如 10%"))

    def test_manual_reply_keeps_new_fields(self):
        d = _deck("rich notes")
        self.assertIn('"explain"', manual.build_prompt(library.get_deck(d), [1, 2]))
        reply = "```json\n" + json.dumps([{"page": 1, "title": "T", "gist": "G", "explain": "讲解 opportunity cost（机会成本）",
                                           "points": [], "example": "例子", "terms": [], "tip": ""}], ensure_ascii=False) + "\n```"
        manual.save_reply(d, reply, [1])
        n = library.load_notes(library.deck_dir(d))["1"]
        self.assertEqual((n["x"], n["e"]), ("讲解 opportunity cost（机会成本）", "例子"))
        self.assertIn("讲解 opportunity cost", cli.manifest.export_deck(d))


if __name__ == "__main__":
    unittest.main()
