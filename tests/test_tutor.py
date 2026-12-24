"""AI 问答的执行循环：用本机的假接口跑真的 SDK，验证发出去的请求、工具、事件流、停止和保存。"""
import json
import os
import subprocess
import sys
import threading
import time
import unittest
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import ai, config, importer, jobs, library, qa, server, tutor, userdata  # noqa: E402
import make_demo_pdf  # noqa: E402

TMP = _env.TMP
SVG = '```svg 供求\n<svg viewBox="0 0 640 200"><rect class="box" x="10" y="10" width="90" height="40"/></svg>\n```'


class Fake:
    """假的 Claude / OpenAI 接口。script 里一项是一次回复：文字、("tool", 名字, 参数)、{"error": 状态码}、("hang", 文字)。"""

    def __init__(self):
        self.script, self.seen, self.release = [], [], threading.Event()
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                fake.seen.append(body)
                step = fake.script.pop(0)
                if isinstance(step, dict):
                    data = json.dumps({"type": "error", "error": {"type": "x", "message": "bad"}}).encode()
                    self.send_response(step["error"])
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Connection", "close")
                self.end_headers()
                try:
                    for part in (fake.claude if "messages" in self.path and "chat" not in self.path else fake.openai)(step):
                        self.wfile.write(part.encode())
                        self.wfile.flush()
                except OSError:
                    pass

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.srv.daemon_threads = True
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def claude(self, step):
        ev = lambda t, **d: f"event: {t}\ndata: {json.dumps({'type': t, **d})}\n\n"  # noqa: E731
        yield ev("message_start", message={"id": "m", "type": "message", "role": "assistant", "model": "claude-sonnet-5-6", "content": [], "stop_reason": None,
                                           "stop_sequence": None, "usage": {"input_tokens": 100, "output_tokens": 1, "cache_read_input_tokens": 900, "cache_creation_input_tokens": 0}})
        yield ev("content_block_start", index=0, content_block={"type": "thinking", "thinking": "", "signature": ""})
        yield ev("content_block_delta", index=0, delta={"type": "signature_delta", "signature": "sig"})
        yield ev("content_block_stop", index=0)
        why = "end_turn"
        if step[0] == "tool":
            why = "tool_use"
            yield ev("content_block_start", index=1, content_block={"type": "text", "text": ""})
            yield ev("content_block_delta", index=1, delta={"type": "text_delta", "text": "我先查一下。"})
            yield ev("content_block_stop", index=1)
            yield ev("content_block_start", index=2, content_block={"type": "tool_use", "id": "tu1", "name": step[1], "input": {}})
            yield ev("content_block_delta", index=2, delta={"type": "input_json_delta", "partial_json": json.dumps(step[2])})
            yield ev("content_block_stop", index=2)
        else:
            text = step[1] if step[0] == "hang" else step
            yield ev("content_block_start", index=1, content_block={"type": "text", "text": ""})
            for i in range(0, len(text), 9):
                yield ev("content_block_delta", index=1, delta={"type": "text_delta", "text": text[i:i + 9]})
            if step[0] == "hang":
                self.release.wait(20)
            yield ev("content_block_stop", index=1)
        yield ev("message_delta", delta={"stop_reason": why, "stop_sequence": None}, usage={"output_tokens": 50})
        yield ev("message_stop")

    def openai(self, step):
        ev = lambda delta, why=None: "data: " + json.dumps({"id": "c", "object": "chat.completion.chunk", "created": 1, "model": "deepseek", "choices": [{"index": 0, "delta": delta, "finish_reason": why}]}) + "\n\n"  # noqa: E731
        if step[0] == "tool":
            a = json.dumps(step[2])
            yield ev({"reasoning_content": "想一想"})
            yield ev({"tool_calls": [{"index": 0, "id": "c1", "type": "function", "function": {"name": step[1], "arguments": a[:5]}}]})
            yield ev({"tool_calls": [{"index": 0, "function": {"arguments": a[5:]}}]})
            yield ev({}, "tool_calls")
        else:
            yield ev({"content": step[:4]})
            yield ev({"content": step[4:]})
            yield ev({}, "stop")
        yield "data: [DONE]\n\n"


class TutorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pdf = TMP / "tutor-demo.pdf"
        make_demo_pdf.main(str(pdf))
        cls.cid = userdata.add_course("Tutor Course", "TUT1")["id"]
        cls.deck = importer.import_file(pdf, title="Tutor Deck")
        cls.other = importer.import_file(pdf, title="Second Lecture")
        cls.secret = importer.import_file(pdf, title="Another Course Deck")
        library.set_course(cls.deck, cls.cid)
        library.set_course(cls.other, cls.cid)
        cls.fake = Fake()
        cls.srv = server.Server(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.srv.server_address[1]}/api/"
        cls.old = config.load_settings()

    @classmethod
    def tearDownClass(cls):
        config.save_settings({k: cls.old.get(k) for k in ("provider", "api_key", "base_url", "model", "language")})
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.fake.srv.shutdown()

    def setUp(self):
        self.use("anthropic", "claude-sonnet-5-6")
        self.fake.seen.clear()
        self.fake.script.clear()
        self.fake.release.clear()

    def use(self, provider, model=""):
        config.save_settings({"provider": provider, "api_key": "test-key", "model": model, "language": "zh",
                              "base_url": self.fake.url + ("/v1" if provider == "openai" else "")})

    def req(self, method, path, body=None):
        r = urllib.request.Request(self.base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                   headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(r, timeout=20) as f:
            return json.loads(f.read())

    def ask(self, script, wait=True, **body):
        self.fake.script[:] = script
        job = self.req("POST", f"qa/deck/{self.deck}/run", {"page": 1, "q": "什么是供求？", **body})
        self.assertNotIn("log", job)
        return jobs.wait(job["id"]) if wait else job

    def events(self, jid, after=0):
        with urllib.request.urlopen(f"{self.base}jobs/{jid}/events?after={after}", timeout=20) as f:
            self.assertIn("text/event-stream", f.headers["Content-Type"])
            raw = f.read().decode()
        out = []
        for block in raw.split("\n\n"):
            lines = dict(x.split(": ", 1) for x in block.splitlines() if x[:1] != ":")
            if lines:
                out.append((int(lines["id"]), json.loads(lines["data"])))
        return out

    # ------------------------------------------------------------ Claude
    def test_tool_loop_events_and_saved_turn(self):
        job = self.ask([("tool", "search_material", {"query": "demand"}),
                        f"供求决定价格。[[p2]] [[p99]] [[{self.other} p1]] [[nope p1]]\n\n{SVG}\n\n```next\n1. 为什么会下降？\n- 画个图\n```"])
        self.assertEqual(job["status"], "done", job["message"])
        turn = job["result"]["turns"][-1]
        self.assertEqual(turn["next"], ["为什么会下降？", "画个图"])
        self.assertNotIn("```next", turn["a"])
        self.assertIn("[[p2]]", turn["a"])
        self.assertIn(f"[[{self.other} p1]]", turn["a"])
        self.assertNotIn("p99", turn["a"])
        self.assertNotIn("nope", turn["a"])
        self.assertIn("```svg 供求", turn["a"])
        self.assertNotIn("我先查一下", turn["a"])
        self.assertEqual(turn["steps"], ["搜索“demand”"])
        self.assertEqual(turn["use"]["cached"], 1800)
        self.assertGreater(turn["use"]["usd"], 0)
        first, second = self.fake.seen
        self.assertEqual([t["name"] for t in first["tools"]], ["search_material", "read_pages"])
        self.assertNotIn("thinking", first)
        content = first["messages"][0]["content"]
        self.assertEqual([c["type"] for c in content], ["image", "text", "text"])
        self.assertIn("Second Lecture", content[1]["text"])
        self.assertNotIn("Another Course Deck", content[1]["text"])
        self.assertEqual(second["messages"][0]["content"][1], content[1])                    # 前缀不变，缓存才命中
        self.assertEqual(len(second["messages"]), 1)                                         # 资料并进材料里，不用 tool_result：不然新模型会把回答扣到写完才发
        looked = second["messages"][0]["content"]
        self.assertIn("page 2", looked[-2]["text"])
        self.assertEqual(looked[-1], content[-1])                                            # 问题还是在最后
        ev = self.events(job["id"])
        kinds = [e["type"] for _, e in ev]
        self.assertEqual(kinds[0], "status")
        self.assertLess(kinds.index("discard"), kinds.index("tool"))
        self.assertEqual(kinds[-1], "done")
        self.assertEqual(ev[-1][1]["thread"]["id"], job["result"]["id"])
        cut = next(n for n, e in ev if e["type"] == "tool")                                  # 断线后接着收：不重不漏
        again = self.events(job["id"], cut)
        self.assertEqual("".join(e.get("t", "") for _, e in again), "".join(e.get("t", "") for n, e in ev if n > cut))

    def test_followup_sends_real_turns(self):
        t = self.ask(["第一次回答"])["result"]
        self.ask(["第二次回答"], thread=t["id"], q="为什么？")
        m = self.fake.seen[-1]["messages"]
        self.assertEqual([x["role"] for x in m], ["user", "assistant", "user"])
        self.assertEqual(m[1]["content"], "第一次回答")
        self.assertEqual(m[0]["content"][:2], self.fake.seen[0]["messages"][0]["content"][:2])
        self.assertEqual(m[2]["content"][0]["text"], "为什么？")

    def test_redo_replaces_last_answer(self):
        t = self.ask(["旧回答"])["result"]
        t2 = self.ask(["新回答"], thread=t["id"], q="", redo=True)["result"]
        self.assertEqual([(x["q"], x["a"]) for x in t2["turns"]], [("什么是供求？", "新回答")])
        self.assertEqual(len(self.fake.seen[-1]["messages"]), 1)

    def test_tool_errors_go_back_to_the_model(self):
        job = self.ask([("tool", "read_pages", {"deck": self.secret, "pages": [1]}), ("tool", "read_pages", {"pages": "x"}),
                        ("tool", "read_pages", {"pages": [1, 2], "images": True}), "好了"])
        self.assertEqual(job["status"], "done", job["message"])
        res = self.fake.seen[-1]["messages"][-1]["content"][3:-1]
        self.assertEqual([c["type"] for c in res], ["text", "text", "text", "image", "image"])
        self.assertEqual(["Error: " in c["text"] for c in res[:3]], [True, True, False])
        self.assertNotIn("Another Course", json.dumps(res, ensure_ascii=False))
        self.assertEqual(job["result"]["turns"][-1]["steps"], ["看了第 1、2 页"])

    def test_steps_are_limited(self):
        job = self.ask([("tool", "search_material", {"query": "price"})] * tutor.MAX_STEPS + ["够了"])
        self.assertEqual(job["status"], "done", job["message"])
        self.assertEqual(self.fake.seen[-1]["tool_choice"], {"type": "none"})
        self.assertNotIn("tool_choice", self.fake.seen[-2])

    def _until(self, fn, timeout=8):
        end = time.time() + timeout
        while time.time() < end:
            if fn():
                return True
            time.sleep(.02)
        return False

    def test_stop_keeps_what_was_written(self):
        job = self.ask([("hang", "写了一半的回答\n\n```svg 图\n<svg viewBox=\"0 0 1 1\">")], wait=False)
        log = jobs.get(job["id"])["log"]
        self.assertTrue(self._until(lambda: sum(len(e.get("t", "")) for e in log.events) > 30))
        self.assertEqual([r["id"] for r in self.req("GET", f"qa/deck/{self.deck}")["running"]], [job["id"]])
        t0 = time.time()
        self.req("DELETE", f"jobs/{job['id']}")
        done = jobs.wait(job["id"], 8)
        self.assertLess(time.time() - t0, 5)                                                 # 不用等 AI 那边
        turn = done["result"]["turns"][-1]
        self.assertEqual(turn["cut"], "stop")
        self.assertTrue(turn["a"].startswith("写了一半"))
        self.assertEqual(turn["a"].count("```"), 2)
        self.assertEqual(self.req("GET", f"qa/deck/{self.deck}")["running"], [])

    def test_stop_during_redo_keeps_old_answer(self):
        t = self.ask(["完整的旧回答"])["result"]
        job = self.ask([("hang", "新的写了一半，还没有写完呢")], wait=False, thread=t["id"], q="", redo=True)
        log = jobs.get(job["id"])["log"]
        self.assertTrue(self._until(lambda: any(e["type"] == "text" for e in log.events)))
        self.req("DELETE", f"jobs/{job['id']}")
        self.assertEqual(jobs.wait(job["id"], 8)["result"]["turns"][-1]["a"], "完整的旧回答")

    def test_errors_are_readable(self):
        job = self.ask([{"error": 401}])
        self.assertEqual(job["status"], "error")
        self.assertIn("API Key", job["message"])
        self.assertEqual(self.events(job["id"])[-1][1]["type"], "error")

    # ------------------------------------------------------------ OpenAI 兼容
    def test_openai_tools_and_fallbacks(self):
        self.use("openai", "deepseek")
        job = self.ask([{"error": 400}, ("tool", "search_material", {"query": "supply"}), "回答内容在这里"])
        self.assertEqual(job["status"], "done", job["message"])
        a, b, c = self.fake.seen
        self.assertIn("image_url", json.dumps(a))
        self.assertNotIn("image_url", json.dumps(b))                                         # 不能看图：去掉图再试
        self.assertEqual([m["role"] for m in c["messages"]], ["system", "user", "assistant", "tool"])
        self.assertEqual(c["messages"][2]["reasoning_content"], "想一想")
        self.assertEqual(json.loads(c["messages"][2]["tool_calls"][0]["function"]["arguments"]), {"query": "supply"})
        self.assertEqual(job["result"]["turns"][-1]["a"], "回答内容在这里")
        job = self.ask([{"error": 400}, {"error": 400}, "没有工具也能答"])
        self.assertNotIn("tools", self.fake.seen[-1])
        self.assertEqual(job["result"]["turns"][-1]["a"], "没有工具也能答")

    # ------------------------------------------------------------ Claude Code
    def test_claude_cli_stream(self):
        fake = TMP / "fake_claude_stream.py"
        fake.write_text("""import json, sys
sys.stdin.reconfigure(encoding='utf-8'); sys.stdout.reconfigure(encoding='utf-8')
p = sys.stdin.read()
say = lambda **d: print(json.dumps(d, ensure_ascii=False), flush=True)
text = lambda t: say(type='stream_event', event={'type': 'content_block_delta', 'delta': {'type': 'text_delta', 'text': t}})
assert '什么是供求' in p and '--include-partial-messages' in sys.argv
text('先看图。')
say(type='assistant', message={'content': [{'type': 'tool_use', 'name': 'Read', 'input': {'file_path': 'C:/x/pages/002.jpg'}}]})
text('这是'); text('回答')
say(type='result', result='这是回答', is_error=False)
""", encoding="utf-8")
        real, find = subprocess.Popen, ai.find_claude_cli
        config.save_settings({"provider": "claude-cli"})
        ai.find_claude_cli = lambda: "claude"
        tutor.subprocess.Popen = lambda cmd, **kw: real([sys.executable, str(fake), *cmd[1:]], **kw)
        try:
            job = self.ask([])
        finally:
            tutor.subprocess.Popen, ai.find_claude_cli = real, find
        self.assertEqual(job["status"], "done", job["message"])
        turn = job["result"]["turns"][-1]
        self.assertEqual((turn["a"], turn["steps"]), ("这是回答", ["看了第 2 页的图"]))

    # ------------------------------------------------------------ 整理回答
    def test_tidy_and_plain(self):
        a, ask = qa.tidy("deck", self.deck, "看图\n<svg viewBox=\"0 0 1 1\"></svg>\n完 [[p2]]")
        self.assertIn("```svg\n<svg", a)
        for k in ("mermaid", "plot", "layers", "timeline"):                                  # 示意图不进讲解，只留一句
            self.assertEqual(qa.plain(f"前\n```{k} 供求\nx: Q\n```\n后").split("\n")[1], "（示意图：供求）")
        self.assertEqual(ask, [])
        self.assertEqual(qa.plain("甲 [[p2]]\n" + SVG + "\n乙"), "甲 (p. 2)\n（示意图：供求）\n\n乙")
        self.assertEqual(qa.tidy("deck", self.deck, "代码\n```c\nint a;")[0], "代码\n```c\nint a;\n```")


if __name__ == "__main__":
    unittest.main()
