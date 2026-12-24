"""浏览器里的 AI 问答：边写边画、示意图、停止、重新回答、刷新后接着看，课件和论文各走一遍。没有 Playwright 时跳过。"""
import json
import os
import threading
import time
import unittest

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import config, importer, library, papers, qa, server  # noqa: E402
import make_demo_pdf  # noqa: E402
from test_paper_sections import make_pdf  # noqa: E402
from test_tutor import Fake  # noqa: E402
from test_ui_smoke import _launch, sync_playwright  # noqa: E402

TMP = _env.TMP
SVG = """```svg 三步流程
<svg viewBox="0 0 480 120" onload="window.hacked=1"><script>window.hacked=1</script><rect x="10" y="30" width="120" height="50" rx="8" class="hl"/>
<text x="70" y="60" class="mid">读取</text><path d="M130 55 L200 55" class="line" marker-end="url(#arrow)"/>
<foreignObject><img src=x onerror="window.hacked=1"></foreignObject><a href="javascript:window.hacked=1"><rect x="200" y="30" width="400" height="50"/></a></svg>
```"""


@unittest.skipIf(sync_playwright is None or os.environ.get("LECTA_SKIP_UI") == "1", "没有安装 Playwright")
class UiAskTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = Fake()
        cls.old = config.load_settings()
        config.save_settings({"provider": "anthropic", "api_key": "k", "model": "claude-sonnet-5-6", "language": "zh", "lang_chosen": True, "base_url": cls.fake.url})
        pdf, paper = TMP / "ask-demo.pdf", TMP / "ask-paper.pdf"
        make_demo_pdf.main(str(pdf))
        make_pdf(paper)
        cls.deck = importer.import_file(pdf, title="Ask Deck")
        cls.paper = papers.import_paper(paper, "ask-paper.pdf")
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
        config.save_settings({k: cls.old.get(k) for k in ("provider", "api_key", "base_url", "model")})
        cls.browser.close()
        cls.pw.stop()
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        self.fake.release.clear()
        self.ctx = self.browser.new_context(viewport={"width": 1400, "height": 900}, locale="zh-CN")
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(f"pageerror: {e}"))
        self.page.on("console", lambda m: m.type == "error" and self.errors.append(f"console: {m.text}"))
        self.page.set_default_timeout(8000)

    def tearDown(self):
        self.fake.release.set()
        self.ctx.close()
        self.assertEqual(self.errors, [], "浏览器控制台有报错")

    def ask(self, q, *script, box="#qaIn"):
        self.fake.script[:] = script
        self.page.locator(box).fill(q)
        self.page.keyboard.press("Enter")

    def test_deck_live_answer(self):
        pg = self.page
        pg.goto(self.base + f"#/deck/{self.deck}/1")
        pg.locator("#qaIn").wait_for()
        # 写到一半：文字和图已经在页面上；刷新以后接着看；停下来，写好的留着
        self.ask("画个图", ("tool", "read_pages", {"pages": [2]}), ("hang", "分三步。\n\n" + SVG[:-60]))
        pg.locator(".alive .dg.wait text").wait_for()
        self.assertIn("看了第 2 页", pg.locator(".alive").inner_text())
        pg.reload()
        pg.locator(".alive .dg.wait text").wait_for()
        pg.locator("[data-an=stop]").click()
        pg.locator(".acut").wait_for()
        self.assertIn("分三步", pg.locator(".qth.active .qans").inner_text())
        # 重新回答：换掉没写完的那份
        self.ask_redo(f"分三步，见 [[p3]]。\n\n{SVG}\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n\n```next\n第二步为什么慢？\n```")
        pg.locator(".qchips.next", has_text="第二步为什么慢？").wait_for()
        self.assertEqual(pg.locator(".qth.active .qturn").count(), 1)
        self.assertEqual(pg.locator(".acut").count(), 0)
        self.assertEqual(pg.locator(".qans .atable td").count(), 2)
        self.assertIsNone(pg.evaluate("window.hacked ?? null"))
        self.assertEqual(pg.locator(".dg script, .dg foreignObject, .dg a, .dg img, .dg [onload]").count(), 0)
        w = pg.evaluate("document.querySelector('.dg svg').viewBox.baseVal.width")          # 画出了框外：画布自动放大
        self.assertGreater(w, 590)
        pg.locator(".dg-v").click()
        pg.locator("dialog.figzoom img").wait_for()
        self.assertGreater(pg.evaluate("(async i => { await i.decode(); return i.naturalWidth })(document.querySelector('.figzoom img'))"), 900)
        pg.locator(".figzoom [data-fz=x]").click()
        pg.locator("a.pgref").click()
        pg.wait_for_function("() => location.hash.endsWith('/3')")
        pg.locator("#toast button").click()
        pg.wait_for_function("() => location.hash.endsWith('/1')")
        # 推荐的问题点一下就问，带着前面的对话
        self.fake.script[:] = ["因为要等。"]
        pg.locator(".qchips.next button", has_text="第二步为什么慢？").click()
        pg.locator(".qans", has_text="因为要等").wait_for()
        self.assertEqual(len(self.fake.seen[-1]["messages"]), 3)

    def ask_redo(self, answer):
        self.fake.script[:] = [answer]
        self.page.locator("[data-qa=redo]").click()

    def test_diagrams_from_a_description(self):
        """模型只写内容，排版由 sketch.js 来做：画得出、不出错、文字只会是文字；写到一半（任何地方截断）也不会坏。"""
        self.page.goto(self.base)
        out = self.page.evaluate("""async src => {
          const { sketch, formula, readFlow } = await import('/app/components/sketch.js'), { answerHTML, blocks } = await import('/app/components/answer.js'), bad = [];
          for (const [kind, text] of src) {
            const whole = sketch(kind, text, 'T');
            if (!whole) { bad.push(['空', text.slice(0, 30)]); continue; }
            for (let i = 0; i <= text.length; i++) for (const live of [true, false]) {
              const r = sketch(kind, text.slice(0, i), 'T', live);
              if (r && /NaN|undefined|Infinity/.test(r.html)) { bad.push([i, live, text.slice(0, 30)]); break; }
            }
            const el = document.createElement('div'); el.innerHTML = whole.html;
            if (el.querySelector('script, img, a, foreignObject, [onload], [onerror], [onclick]')) bad.push(['标签', text.slice(0, 30)]);
          }
          const g = readFlow('flowchart TD\\nA["x (y)"] -->|是| B{b?} & C -.-> D\\nB -- 否 --> E([e]):::hl');
          return { bad, hacked: window.hacked ?? null, f: [formula('2x^2 - 1')(3), formula('y = 1/(1+exp(-x))')(0), formula('alert(1)'), formula('constructor(1)'), formula('x.y')],
            nodes: [...g.nodes.values()].map(n => [n.id, n.label, n.shape, n.role ?? null]), edges: g.edges.map(e => [e.a, e.b, e.label, e.dash]),
            code: answerHTML('```mermaid\\ngantt\\n a: 1\\n```', 'a').includes('acode'), kinds: blocks('```plot 图\\nx: Q\\n```')[0].k };
        }""", [["mermaid", 'flowchart LR\nsubgraph s [组]\nA["<img src=x onerror=window.hacked=1>"] --> B{是？}\nend\nB -->|<b>对</b>| C[(库)]\nC -.-> A\nB --> B\nB --> s'],
               ["mermaid", "sequenceDiagram\nautonumber\nparticipant A as <script>window.hacked=1</script>\nA->>B: 你好\nB->>B: 想\nNote over A,B: 注\nalt 对\nB-->>A: 好\nelse 错\nB--xA: 不\nend"],
               ["mermaid", "stateDiagram-v2\n[*] --> 就绪: 创建\n就绪 --> 运行\n运行 --> 就绪: 用完\n运行 --> [*]"], ["timeline", "2006 : EC2 : 租服务器\n2013 : Docker"],
               ["plot", "x: Q [0, 10] ticks\ny: P\ncurve D: (1,9) (5,4) (9,1)\ncurve S dashed: 0.1x^2 + 1/x\npoint E [Q*, P*]: D & S\narrow 右移: (2,2) -> (5,2)\narea 差: (1,1) (2,2) (3,1)"],
               ["plot", "y: 加速比\nbar A: 1 x\nbar B: 22.4 x :::hl"], ["layers", "上: 用户\n应用层 | HTTP\n网络层 | IP :::hl"]])
        self.assertEqual(out["bad"], [])
        self.assertIsNone(out["hacked"])
        self.assertEqual(out["f"], [17, 0.5, None, None, None])
        self.assertEqual(out["nodes"], [["A", "x (y)", "box", None], ["B", "b?", "ask", None], ["C", "C", "box", None], ["D", "D", "box", None], ["E", "e", "pill", "main"]])
        self.assertEqual(out["edges"], [["A", "B", "是", False], ["A", "C", "是", False], ["B", "D", "", True], ["C", "D", "", True], ["B", "E", "否", False]])
        self.assertTrue(out["code"])                                                         # 还不会画的种类：照原样给出写法
        self.assertEqual(out["kinds"], "svg")

    MIXED = ("### 一句话\n区别在**模式**，见 [[p3]]。\n\n| 点 | REST | MQTT |\n|---|---|---|\n| 模式 | 请求 | 订阅 |\n| 传输 | $a|b$ | TCP |\n\n怎么选：\n- 弱设备\n- 推送\n\n"
             "```mermaid flowchart 怎么走\nflowchart LR\nA[传感器] --> B[(Broker)]\n```\n\n1. 先连\n2. 再发\n\n$$\nT = L/R\n\n$$\n\n> 引用\n\n```py\nx = 1\n\ny = 2\n```")

    def test_pieces_lose_nothing(self):
        """切成一块一块再接回去，画出来和原来的回答一样；改过的表格格子里有竖线也不会串列。"""
        self.page.goto(self.base)
        out = self.page.evaluate("""async src => {
          const { answerHTML, pieces, tableCells, tableText } = await import('/app/components/answer.js');
          const flat = t => { const d = document.createElement('div'); d.innerHTML = answerHTML(t, 'z'); return d.textContent.replace(/\\s+/g, ' ') + d.querySelectorAll('td, li, svg, .katex, h4, blockquote, pre').length; };
          const p = pieces(src), tb = p.find(x => x.k === 'table').src, rows = tableCells(tb); rows[1][1] = 'x|y';
          return { same: flat(p.map(x => x.src).join('\\n\\n')) === flat(src), kinds: p.map(x => x.k), cells: tableCells(tb)[2], back: tableCells(tableText(rows))[1], cut: pieces('```mermaid\\nflowchart LR\\nA-->B')[0].src.endsWith('```') };
        }""", self.MIXED)
        self.assertEqual(out, {"same": True, "kinds": ["h", "md", "table", "md", "svg", "md", "md", "quote", "code"], "cells": ["传输", "$a|b$", "TCP"], "back": ["模式", "x|y", "订阅"], "cut": True})

    def test_merge_into_the_notes(self):
        pg = self.page
        t = qa.add("deck", self.deck, 5, "两者有什么区别？", self.MIXED, language="zh")
        pg.goto(self.base + f"#/deck/{self.deck}/5")
        pg.locator("[data-qa=merge]").click()
        self.assertEqual(pg.locator("#mgTitle").input_value(), "一句话")                       # 开头的小标题直接当标题
        self.assertEqual(pg.locator(".mg-b.on").count(), 8)
        pg.locator(".mg-b", has_text="引用").click()                                           # 不要这一块
        pg.locator(".mg-b .pgref").click()                                                     # 点页码只是取消勾选，不会跳走
        self.assertTrue(pg.evaluate("location.hash").endswith("/5"))
        pg.locator(".mg-b", has_text="区别在").locator(".mg-ck").click()
        pg.locator(".mg-b").nth(1).locator("[data-mg=edit]").click()
        pg.locator(".mg-grid td[contenteditable]").nth(1).fill("一问一答")
        pg.locator(".mg-grid [data-mg=row]").nth(1).click()
        pg.locator("[data-mg=new]").click()
        pg.locator(".mg-c textarea").fill("我自己记的一句")
        pg.locator("#mgTitle").press("Enter")                                                  # 回车不会把窗口关掉
        self.assertIn("8 块", pg.locator("#mgSave").inner_text())
        pg.locator("#mgSave").click()
        a = pg.locator("#notes .nadd")
        a.wait_for()
        text = a.inner_text()
        for x in ("一句话", "一问一答", "我自己记的一句", "弱设备"):
            self.assertIn(x, text)
        for x in ("引用", "传输"):
            self.assertNotIn(x, text)
        self.assertEqual([a.locator(s).count() for s in ("figure.dg", ".atable table", ".katex-display", ".acode")], [1, 1, 1, 1])
        # 改：只剩标题变了；重新挑选：没留下的那块还能勾回来
        a.locator("[data-add=edit]").click()
        pg.locator("#mgTitle").fill("新标题")
        pg.locator("#mgSave").click()
        pg.locator(".nadd h3", has_text="新标题").wait_for()
        self.assertEqual(pg.locator("[data-qa=seeadd]").count(), 1)
        pg.locator("[data-qa=merge]").click()
        self.assertEqual(pg.locator(".mg-b:not(.on)").count(), 2)                              # 去掉的引用和表格原来的样子；自己加的话还在
        self.assertIn("我自己记的一句", pg.locator(".mg-b.on").last.inner_text())
        pg.locator(".mg [value=cancel]").last.click()
        # 移走再撤销，刷新后还在
        a.locator("[data-add=del]").click()
        a.wait_for(state="detached")
        pg.locator("#toast button").click()
        a.wait_for()
        pg.reload()
        a.wait_for()
        self.assertEqual(len(library.load_notes(library.LIBRARY / self.deck)["5"]["add"]), 1)
        # 考点提示只放文字
        qa.add("deck", self.deck, 5, "考点？", "常考**区别**。\n\n| a | b |\n|---|---|\n| 1 | 2 |", language="zh", thread=t["id"])
        pg.reload()
        pg.locator("[data-qa=merge]").last.click()
        pg.locator("#mgTo").select_option("tip")
        self.assertEqual(pg.locator(".mg-b.no").count(), 1)
        pg.locator("#mgSave").click()
        pg.locator("#notes .tip", has_text="常考区别。").wait_for()
        self.assertNotIn("| 2", pg.locator("#notes .tip").inner_text())

    def test_cursor_stays_in_the_box_while_the_page_finishes_loading(self):
        """网慢时（例如从另一台电脑打开）：一边打字，设置才到，讲解重画，光标和字都要在。"""
        seen, held = [], []

        def slow(route):                                                                       # 启动时的第一次放行，拖住打开课件后的那次
            seen.append(1)
            held.append(route) if len(seen) > 1 else route.continue_()
        self.page.route("**/api/settings", slow)
        self.page.goto(self.base + f"#/deck/{self.deck}/2")
        self.page.locator("#qaIn").wait_for()
        self.page.wait_for_function("performance.getEntriesByType('resource').some(r => r.name.includes('/api/qa/') && r.responseEnd)")
        self.page.locator("#qaIn").press_sequentially("供曲线")
        self.page.keyboard.press("ArrowLeft")
        self.page.keyboard.press("ArrowLeft")
        self.page.evaluate("document.querySelector('#qaIn').dataset.old = 1")
        self.assertEqual(len(held), 1)
        held[0].continue_()
        self.page.wait_for_function("!document.querySelector('#qaIn').dataset.old")
        self.page.keyboard.type("给")
        self.assertEqual(self.page.locator("#qaIn").input_value(), "供给曲线")

    def test_failed_question_comes_back(self):
        self.page.goto(self.base + f"#/deck/{self.deck}/2")
        self.page.locator("#qaIn").wait_for()
        self.ask("会失败的问题", {"error": 401})
        self.page.locator("#toast.show", has_text="API Key").wait_for()
        self.assertEqual(self.page.locator("#qaIn").input_value(), "会失败的问题")

    def test_old_backend_still_works(self):
        """网页文件更新了、后台还没重启：没有事件流，退回到整段等。"""
        def strip(route):
            r = route.fetch()
            route.fulfill(response=r, body=json.dumps({k: v for k, v in r.json().items() if k != "body"}))
        self.page.route("**/api/qa/deck/*/run", strip)
        def older(route):
            r = route.fetch()
            route.fulfill(response=r, body=json.dumps({**r.json(), "ask": 2}))
        self.page.route("**/api/settings", older)
        self.page.goto(self.base + f"#/deck/{self.deck}/4")
        self.page.locator("#qaIn").wait_for()
        self.ask("老后台", "也能答")
        self.page.locator(".qans", has_text="也能答").wait_for()
        self.page.locator("[data-qa=merge]").click()                                           # 旧后台存不下表格和图：说清楚，不要先挑完再失败
        self.page.locator("#toast.show", has_text="重启").wait_for()

    def test_paper_answer_goes_into_the_explanation(self):
        pg = self.page
        pg.goto(self.base + f"#/paper/{self.paper}")
        pg.locator("#askIn").wait_for()
        note = "\n---NOTE---\nat: top\ntitle: 一句话\nnote: 这是放进讲解的补充。"
        self.ask("画个图", ("hang", f"回答在这里。\n\n{SVG}\n{note}"), box="#askIn")
        pg.locator("#stWait .dg:not(.wait)").wait_for()
        time.sleep(.3)
        self.assertNotIn("NOTE", pg.locator("#stWait").inner_text())
        self.assertNotIn("放进讲解的补充", pg.locator("#stWait").inner_text())
        pg.reload()
        pg.locator("#stWait .dg:not(.wait)").wait_for()
        self.fake.release.set()
        n = pg.locator("#study .st-note:not(.wait)")
        n.wait_for()
        self.assertIn("这是放进讲解的补充", n.inner_text())
        self.assertEqual(n.locator(".dg").count(), 1)
        self.fake.script[:] = ["新的回答。" + note]
        n.locator("[data-st=redo]").click()
        pg.locator("#study .st-a", has_text="新的回答").wait_for()
        self.assertEqual(pg.locator("#study .st-q").count(), 1)
        if os.environ.get("LECTA_SHOT"):
            pg.screenshot(path=os.environ["LECTA_SHOT"])


if __name__ == "__main__":
    unittest.main()
