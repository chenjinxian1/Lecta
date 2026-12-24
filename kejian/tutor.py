"""AI 问答的执行循环（harness）：边写边发、能自己翻课件、能画示意图、随时可以停。

做法照着开源 harness（pi、Codex CLI 等）的共同点来，只留用得上的部分：
  * 一个小循环：发请求 → 模型要用工具就执行、把结果接在后面 → 再发，直到给出回答或到步数上限；
  * 只有两个只读工具：search_material（在这门课 / 这篇论文里找）、read_pages（读某几页的文字和图片）。
    能翻哪些课件由服务器定，模型说了不算；
  * 过程写成事件（status / tool / text / discard / done / error），放在任务的 EventLog 里。
    页面用 SSE 边收边画；断线、刷新后从上次的编号接着收，AI 那边不受影响；
  * 对话按真正的多轮消息发，前面的内容一个字不改，所以能命中提示缓存，追问又快又便宜。

三种引擎（Claude API、OpenAI 兼容接口、本机 Claude Code）发出一样的事件，网页不用管是哪一种。
"""
import base64
import json
import re
import socket
import subprocess
import tempfile
import threading
import time
import traceback

from . import ai, config, library, qa, search, usage

MAX_STEPS = 6            # 最多用几轮工具，之后必须直接回答
MAX_TOKENS = 16000
READ_PAGES, READ_IMAGES = 6, 3
AIError = ai.AIError


# ================================================================ 事件
class EventLog:
    """一次回答的全部事件。写的只有一个线程，读的可以有好几个（电脑和手机同时开着）。"""

    def __init__(self):
        self.events: list[dict] = []
        self.closed = False
        self._cv = threading.Condition()

    def emit(self, type_: str, **data):
        with self._cv:
            if not self.closed:
                self.events.append({"type": type_, **data})
                self.closed = type_ in ("done", "error")
                self._cv.notify_all()

    def since(self, after: int, timeout: float = 15) -> tuple[list[tuple[int, dict]], bool]:
        """第 after 个之后的 [(编号, 事件)]（连着的文字合成一个）、是不是已经结束。没有新事件时最多等 timeout 秒。"""
        with self._cv:
            if len(self.events) <= after and not self.closed:
                self._cv.wait_for(lambda: len(self.events) > after or self.closed, timeout)
            new, closed = self.events[after:], self.closed
        out: list[tuple[int, dict]] = []
        for i, e in enumerate(new, after + 1):
            if e["type"] == "text" and out and out[-1][1]["type"] == "text":
                out[-1] = (i, {"type": "text", "t": out[-1][1]["t"] + e["t"]})
            else:
                out.append((i, e))
        return out, closed


class Stopped(Exception):
    """用户点了停止。"""


class Run:
    """一次提问：事件往哪发、停没停、写到哪了、用了多少。"""

    def __init__(self, job: dict, settings: dict, kind: str, item_id: str):
        self.job, self.settings, self.kind, self.item_id = job, settings, kind, item_id
        self.log: EventLog = job["log"]
        self.text = ""                       # 最后一轮的文字，也就是回答
        self.steps: list[str] = []
        self.use = {"in": 0, "out": 0, "cached": 0, "written": 0}
        self.usd: float | None = 0.0         # 花了多少美元；不知道价格时是 None
        self.model = ""
        self.cut = False
        self.images = bool(settings.get("send_images", True))

    def spend(self, got: tuple[dict, float | None]):
        """记过账的一次请求（usage.claude / openai 的返回值）加进来。"""
        use, usd = got
        for k in self.use:
            self.use[k] += use[k]
        self.usd = None if usd is None or self.usd is None else self.usd + usd

    def check(self):
        if self.job["cancel"]:
            raise Stopped

    def write(self, t: str):
        self.check()
        if t:
            self.text += t
            self.log.emit("text", t=t)

    def status(self, s: str):
        self.check()
        self.log.emit("status", s=s)

    def step(self, label: str):
        self.steps.append(label)
        self.log.emit("tool", label=label)

    def discard(self):
        """用工具之前说的话（“我先查一下”）不算回答。"""
        if self.text.strip():
            self.log.emit("discard")
        self.text = ""

    def on_stop(self, fn):
        """点停止时怎么立刻断开：不然要等模型吐出下一个字才停得下来。"""
        self.job["abort"] = fn
        self.check()


# ================================================================ 工具
class Tools:
    """这次提问能用的工具。decks：能翻的课件（同一门课的），论文只有它自己。"""

    def __init__(self, kind: str, item_id: str, zh: bool):
        self.kind, self.item_id, self.zh = kind, item_id, zh
        self.titles: dict[str, str] = {}
        if kind == "deck":
            d = library.deck_dir(item_id)
            me = library.read_cached(d / "deck.json", {})
            self.titles[item_id] = me.get("title", item_id)
            course = me.get("course")
            if course:
                self.titles.update({x["id"]: x["title"] for x in library.list_decks() if x.get("course") == course})
        else:
            self.titles[item_id] = library.read_cached(library.paper_dir(item_id) / "deck.json", {}).get("title", item_id)

    def specs(self) -> list[dict]:
        deck = self.kind == "deck"
        where = "all slide decks of this course (slide text, study notes, the student's own notes)" if deck else "the full text of this paper"
        read_props = {"pages": {"type": "array", "items": {"type": "integer"}, "description": f"1 to {READ_PAGES} page numbers"},
                      "images": {"type": "boolean", "description": f"also see the pages as images (at most {READ_IMAGES}); only when a figure, table layout or formula matters"}}
        if deck:
            read_props["deck"] = {"type": "string", "description": "deck id from the course list or a search result; leave out for the deck the student has open"}
        return [
            {"name": "search_material",
             "description": f"Search {where}. Returns the best matching pages with a snippet. Use it when the answer depends on something that is not on the page you were given. "
                            "The slides are usually in English, so search with 1 to 4 English key terms, not a whole sentence.",
             "input_schema": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"], "additionalProperties": False}},
            {"name": "read_pages",
             "description": "Read the full text" + (", speaker notes and study notes" if deck else "") + " of specific pages. Use it before you state what another page says.",
             "input_schema": {"type": "object", "properties": read_props, "required": ["pages"], "additionalProperties": False}},
        ]

    def run(self, name: str, args) -> tuple[str, list[bytes], str]:
        """→ (给模型的文字, 图片, 给用户看的一句话)。参数不对时抛 ValueError，由循环告诉模型。"""
        if not isinstance(args, dict):
            raise ValueError("the input must be an object")
        if name == "search_material":
            return self._search(str(args.get("query") or ""))
        if name == "read_pages":
            return self._read(args)
        raise ValueError(f"unknown tool {name}")

    def _name(self, did: str) -> str:
        return self.titles.get(did, did)

    def _search(self, query: str):
        words = [w for w in re.findall(r"[a-z0-9][a-z0-9.+#-]*|[\u4e00-\u9fff]{2,}", query.lower()) if len(w) > 1][:8]
        if not words:
            raise ValueError("query is empty; give 1 to 4 key terms")
        hits = []
        for did in self.titles:
            if self.kind == "deck":
                docs = search._deck_docs(library.deck_dir(did))
            else:
                deck = library.read_cached(library.paper_dir(did) / "deck.json", {})
                docs = [search._doc(i, p.get("title") or "", p.get("text")) for i, p in enumerate(deck.get("pages", []), 1)]
            for doc in docs:
                got = [w for w in words if w in doc[4]]
                if got:
                    score = 10 * len(got) + 6 * sum(w in doc[3] for w in got) + (8 if query.lower().strip() in doc[4] else 0) + (1 if did == self.item_id else 0)
                    hits.append((score, did, doc[0], doc[1], search._snippet(doc, got, 220)))
        hits.sort(key=lambda h: -h[0])
        label = f"搜索“{query[:40]}”" if self.zh else f"Searched “{query[:40]}”"
        if not hits:
            return "No page matches. Try other terms, or answer from general knowledge and say so.", [], label
        lines = [f"- deck {d} ({self._name(d)}), page {n}: {t}\n  {s}" if self.kind == "deck" else f"- page {n}: {s}" for _, d, n, t, s in hits[:8]]
        return "\n".join(lines), [], label

    def _read(self, args: dict):
        did = str(args.get("deck") or self.item_id)
        if did not in self.titles:
            raise ValueError("no such deck in this course; use a deck id from the course list")
        d = library.deck_dir(did)
        pages = library.read_cached(d / "deck.json", {}).get("pages", [])
        want = args.get("pages")
        want = want if isinstance(want, list) else [want]
        ns = list(dict.fromkeys(int(n) for n in want if isinstance(n, (int, float)) and 1 <= int(n) <= len(pages)))[:READ_PAGES]
        if not ns:
            raise ValueError(f"pages must be numbers from 1 to {len(pages)}")
        notes = library.load_notes(d) if self.kind == "deck" else {}
        out, images = [], []
        for n in ns:
            p = pages[n - 1]
            part = [f"=== {self._name(did)}, page {n} of {len(pages)} ===", qa._clean(p.get("text"), 5000) or "(no text on this page; it may be an image)"]
            if p.get("notes"):
                part.append("Speaker notes: " + qa._clean(p["notes"], 1500))
            if notes.get(str(n)):
                part.append("Study notes: " + qa.note_text(notes[str(n)])[:1500])
            out.append("\n".join(part))
            if args.get("images") is True and len(images) < READ_IMAGES:
                f = d / "pages" / f"{n:03d}.jpg"
                if f.is_file():
                    images.append(f.read_bytes())
        nums = "、".join(map(str, ns)) if self.zh else ", ".join(map(str, ns))
        other = "" if did == self.item_id else (f"《{self._name(did)}》" if self.zh else f"{self._name(did)}, ")
        return "\n\n".join(out), images, (f"看了{other}第 {nums} 页" if self.zh else f"Read {other}p. {nums}")


def _use(run: Run, tools: Tools, name: str, args) -> tuple[str, list[bytes], bool]:
    """执行一个工具。出错也当成结果还给模型，让它换个办法，而不是整个失败。"""
    try:
        text, images, label = tools.run(name, args)
        run.step(label)
        return text, images if run.images else [], False
    except (ValueError, KeyError, TypeError, OSError) as e:
        return f"Error: {e}", [], True


def _hang_up(stream):
    """立刻断开正在收的回答。Linux 和 Mac 上，别的线程关掉连接并不会叫醒正在等数据的那个线程，要先 shutdown。"""
    try:
        sock = stream.response.extensions["network_stream"].get_extra_info("socket")
        socket.socket.shutdown(sock, socket.SHUT_RDWR)          # 直接用底层的：加密连接自己的 shutdown 会动正在读的对象
    except Exception:  # noqa: BLE001 —— 已经断开，或者换了别的网络库：照常关
        pass
    stream.close()


# ================================================================ Claude API
def _b64(data: bytes) -> tuple[str, str]:
    return "image/png" if data[:4] == b"\x89PNG" else "image/jpeg", base64.standard_b64encode(data).decode()


def _img(data: bytes) -> dict:
    kind, b = _b64(data)
    return {"type": "image", "source": {"type": "base64", "media_type": kind, "data": b}}


def _claude(run: Run, ask: dict, tools: Tools):
    """查到的资料不按 tool_result 接回去，而是并进提问的材料里重新发。
    新模型（Sonnet / Opus 5.5 起）要先分清工具结果后面的话是进度说明还是正文，会把整段回答扣到写完才发；
    并进材料里就能照常边写边发（实测第一个字从 2.8 秒提前到 0.6 秒）。前面的材料不变，缓存照样命中。"""
    try:
        import anthropic
    except ImportError as e:
        raise AIError("缺少 anthropic 库：pip install anthropic") from e
    s = run.settings
    client = anthropic.Anthropic(api_key=s.get("api_key") or None, base_url=s.get("base_url") or None)
    model = s.get("model") or "claude-opus-5-5"
    cache = {"cache_control": {"type": "ephemeral"}}
    messages = []
    for i, (q, a) in enumerate([*ask["history"], (ask["question"], None)]):
        content = [{"type": "text", "text": q}]
        if i == 0:                                       # 材料放在第一条消息里，追问时一字不动，缓存才用得上
            content = [*(_img(x) for x in ask["images"] if run.images), {"type": "text", "text": ask["context"], **cache}, *content]
        messages.append({"role": "user", "content": content})
        if a is not None:
            messages.append({"role": "assistant", "content": a})
    question = messages[-1]["content"].pop()             # 查到的资料放在它前面
    found: list[dict] = []
    kwargs = {"model": model, "max_tokens": MAX_TOKENS, "system": [{"type": "text", "text": ask["system"], **cache}], "tools": tools.specs(), **cache}
    if s.get("effort"):
        kwargs["output_config"] = {"effort": s["effort"]}
    try:
        for step in range(MAX_STEPS + 1):
            run.status("think")
            if step == MAX_STEPS:
                kwargs["tool_choice"] = {"type": "none"}
            note = [{"type": "text", "text": "You already looked these up for this question with your tools. Use them; look up more only if something is still missing."}] if found else []
            now = [*messages[:-1], {"role": "user", "content": [*messages[-1]["content"], *note, *found, question]}]
            if model in ai._FALLBACK_MODELS and not s.get("base_url"):
                ctx = client.beta.messages.stream(betas=["server-side-fallback-2026-07-01"], fallbacks="default", messages=now, **kwargs)
            else:
                ctx = client.messages.stream(messages=now, **kwargs)
            t0 = time.time()
            with ctx as stream:
                try:
                    run.on_stop(lambda s=stream: _hang_up(s))
                    for ev in stream:
                        run.check()
                        if ev.type == "text":
                            run.write(ev.text)
                    run.check()
                    msg = stream.get_final_message()
                except Exception:
                    run.spend(usage.claude_partial(s, stream, time.time() - t0))
                    raise
            run.model = msg.model
            run.spend(usage.claude(s, msg, time.time() - t0))
            if msg.stop_reason == "refusal":
                raise AIError("模型拒绝了这个请求")
            calls = [b for b in msg.content if b.type == "tool_use"]
            if msg.stop_reason != "tool_use" or not calls:
                run.cut = msg.stop_reason == "max_tokens"
                return
            run.discard()
            for b in calls:
                run.check()
                text, images, _bad = _use(run, tools, b.name, b.input)
                found += [{"type": "text", "text": f"<lookup tool=\"{b.name}\" input='{json.dumps(b.input, ensure_ascii=False)}'>\n{text}\n</lookup>"}, *map(_img, images)]
    except anthropic.AuthenticationError as e:
        raise AIError("API Key 无效，请在“设置”里检查") from e
    except anthropic.RateLimitError as e:
        raise AIError("请求太频繁（429），稍后再试") from e
    except anthropic.APIConnectionError as e:
        raise AIError("连不上 Claude API，请检查网络 / 代理") from e
    except anthropic.APIStatusError as e:
        if "credit balance" in str(e.message).lower():
            raise AIError("API 额度用完了：到 Claude Console 的 Billing 里看一下") from e
        raise AIError(f"Claude API 错误 {e.status_code}：{e.message}") from e


# ================================================================ OpenAI 兼容接口
def _openai(run: Run, ask: dict, tools: Tools):
    try:
        import openai
    except ImportError as e:
        raise AIError("缺少 openai 库：pip install openai") from e
    s = run.settings
    pic = lambda b: {"type": "image_url", "image_url": {"url": "data:{};base64,{}".format(*_b64(b))}}  # noqa: E731
    use_tools, count = True, {"stream_options": {"include_usage": True}}

    def first(with_images: bool) -> list[dict]:
        out = [{"role": "system", "content": ask["system"]}]
        for i, (q, a) in enumerate([*ask["history"], (ask["question"], None)]):
            text = ask["context"] + "\n\n" + q if i == 0 else q
            pics = [pic(x) for x in ask["images"]] if i == 0 and with_images else []
            out.append({"role": "user", "content": [*pics, {"type": "text", "text": text}] if pics else text})
            if a is not None:
                out.append({"role": "assistant", "content": a})
        return out

    try:
        client = openai.OpenAI(api_key=s.get("api_key") or None, base_url=s.get("base_url") or None, timeout=300)
        messages, step = first(run.images), 0
        while step <= MAX_STEPS:
            run.status("think")
            kwargs = {"tools": [{"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["input_schema"]}}
                                for t in tools.specs()]} if use_tools and step < MAX_STEPS else {}
            t0 = time.time()
            try:
                stream = client.chat.completions.create(model=s.get("model") or "gpt-5", messages=messages, stream=True, **count, **kwargs)
            except (openai.BadRequestError, openai.UnprocessableEntityError) as e:
                if count and "stream_options" in str(e):                      # 接口不认识“把用量也发过来”：不要了，改成估计
                    count = {}
                    continue
                # 有的模型不能看图、有的接口不支持工具：退一步再试，不让用户自己去改设置
                if step == 0 and run.images and ask["images"]:
                    run.images, messages = False, first(False)
                    continue
                if step == 0 and use_tools:
                    use_tools = False
                    continue
                if step == 0 and count:
                    count = {}
                    continue
                raise
            run.on_stop(lambda s=stream: _hang_up(s))
            calls: dict[int, dict] = {}
            said = why = ""
            used = None
            try:
                for chunk in stream:
                    run.model = chunk.model or run.model
                    used = chunk.usage or used
                    run.check()
                    if not chunk.choices:
                        continue
                    c = chunk.choices[0]
                    run.write(c.delta.content or "")
                    said += getattr(c.delta, "reasoning_content", None) or ""  # DeepSeek 这类：用工具时要把思考原样带回去
                    for t in c.delta.tool_calls or []:
                        x = calls.setdefault(t.index, {"id": "", "name": "", "args": ""})
                        x["id"] = t.id or x["id"]
                        x["name"] += t.function.name or "" if t.function else ""
                        x["args"] += t.function.arguments or "" if t.function else ""
                    why = c.finish_reason or why
                run.check()
            finally:                                                          # 停止、断网也记：发出去的已经算钱了
                sent = "" if used else "".join(m["content"] if isinstance(m["content"], str) else "".join(x.get("text", "") for x in m["content"] or []) for m in messages)
                run.spend(usage.openai(s, run.model or s.get("model") or "gpt-5", used, time.time() - t0, sent, run.text + said + "".join(x["args"] for x in calls.values())))
            if not calls:
                run.cut = why == "length"
                return
            before = run.text
            run.discard()
            back = {"role": "assistant", "content": before or None, "tool_calls": [
                {"id": x["id"], "type": "function", "function": {"name": x["name"], "arguments": x["args"]}} for x in calls.values()]}
            messages.append({**back, "reasoning_content": said} if said else back)
            seen = []
            for x in calls.values():
                try:
                    args = json.loads(x["args"] or "{}")
                except ValueError:
                    args = None
                text, images, _bad = _use(run, tools, x["name"], args)
                messages.append({"role": "tool", "tool_call_id": x["id"], "content": text})
                seen += images
            if seen:                                                          # 工具结果里放不了图，跟在后面单独发
                messages.append({"role": "user", "content": [{"type": "text", "text": "The page images you asked for:"}, *map(pic, seen)]})
            step += 1
    except openai.AuthenticationError as e:
        raise AIError("API Key 无效，请在“设置”里检查") from e
    except openai.APIConnectionError as e:
        raise AIError("连不上接口，请检查网络和 Base URL") from e
    except openai.APIStatusError as e:
        raise AIError(f"接口错误 {e.status_code}：{e.message}") from e
    except openai.OpenAIError as e:
        raise AIError(ai.NO_KEY if re.search(r"api[_ ]?key|auth", str(e), re.I) else str(e)) from e


# ================================================================ 本机 Claude Code
def _cli(run: Run, ask: dict, tools: Tools):
    """Claude Code 有自己的循环和工具，这里只开放只读的 Read，而且只能读这份材料的页面图片。"""
    exe = ai.find_claude_cli()
    if not exe:
        raise AIError(ai.CLI_MISSING)
    pages = library.deck_dir(run.item_id) / "pages"
    args = [exe, "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--no-session-persistence",
            "--strict-mcp-config", "--system-prompt", ask["system"]]
    if run.settings.get("cli_model"):
        args += ["--model", run.settings["cli_model"]]
    talk = "\n\n".join(f"[My earlier question]\n{q}\n\n[Your answer]\n{a}" for q, a in ask["history"])
    prompt = "\n\n".join(x for x in (ask["context"], talk, ask["question"]) if x)
    if run.images and pages.is_dir():
        # 不写 --allowedTools：工作目录以外的文件一律读不到（dontAsk 会直接拒绝）
        args += ["--tools", "Read", "--permission-mode", "dontAsk", "--add-dir", str(pages.resolve())]
        prompt += f"\n\n(Page images are in {pages.resolve()} as 001.jpg, 002.jpg, … Read one only if the answer depends on a figure or on another page. No other tools exist.)"
    else:
        args += ["--tools", ""]
    run.status("think")
    # 在临时目录里跑：不读课件库所在项目的说明文件
    p = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
                         env=ai._cli_env(), cwd=tempfile.gettempdir(), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    timer = threading.Timer(300, p.kill)
    timer.start()
    result, last, t0 = None, "", time.time()
    try:
        run.on_stop(p.kill)
        try:
            p.stdin.write(prompt)
            p.stdin.close()
        except OSError:                                                        # 还没读完提示词就退出了：下面会报出原因
            pass
        for line in p.stdout:
            run.check()
            try:
                ev = json.loads(line)
            except ValueError:
                last = line.strip() or last
                continue
            if ev.get("type") == "stream_event":
                e = ev.get("event") or {}
                if e.get("type") == "content_block_delta" and (e.get("delta") or {}).get("type") == "text_delta":
                    run.write(e["delta"].get("text", ""))
                elif e.get("type") == "message_start":
                    run.model = (e.get("message") or {}).get("model") or run.model
            elif ev.get("type") == "assistant":
                for b in (ev.get("message") or {}).get("content") or []:
                    if b.get("type") == "tool_use":
                        run.discard()
                        n = re.search(r"(\d{3,4})\.jpg", str((b.get("input") or {}).get("file_path", "")))
                        if n:
                            run.step(f"看了第 {int(n.group(1))} 页的图" if tools.zh else f"Looked at p. {int(n.group(1))}")
            elif ev.get("type") == "result":
                result = ev
                usage.cli(run.settings, ev, time.time() - t0)
        run.check()
        p.wait(10)
    finally:
        timer.cancel()
        if p.poll() is None:
            p.kill()
        p.stdout.close()
    if not result or result.get("is_error"):
        raise ai.cli_error(str((result or {}).get("result") or last or f"退出码 {p.returncode}"))
    if not run.text.strip():
        run.write(str(result.get("result") or ""))


# ================================================================ 一次提问
def answer(run: Run, ask: dict) -> str:
    """跑完整个循环，返回回答的原文。点了停止时抛 Stopped，已经写出来的在 run.text 里。"""
    engine = ai.engine_of(run.settings)
    tools = Tools(run.kind, run.item_id, ask["language"] == "zh")
    fn = {"anthropic": _claude, "openai": _openai, "claude-cli": _cli}.get(engine)
    if not fn:
        raise AIError("当前是网页版模式，请用“复制提示词 → 粘贴回复”的方式")
    try:
        with usage.tag("ask", run.item_id):
            fn(run, ask, tools)
    except Stopped:
        raise
    except Exception as e:
        if run.job["cancel"]:                          # 停止时直接断开了连接，各个库报的错五花八门
            raise Stopped from e
        if isinstance(e, TypeError) and re.search(r"api[_ ]?key|auth", str(e), re.I):
            raise AIError(ai.NO_KEY) from e
        raise
    if not run.text.strip():
        raise AIError("AI 没有写出回答，请再试一次")
    return run.text


def start(kind: str, item_id: str, body: dict, ask: dict, save, by: str = "") -> dict:
    """在后台回答一个问题。body 原样放在任务里，页面刷新后靠它找回正在写的回答。save(回答, 附加信息) → 对话。"""
    from . import jobs
    settings = config.load_settings()
    if ai.engine_of(settings) in ("web", "outline"):
        raise ValueError("当前是网页版模式，请用“复制提示词 → 粘贴回复”的方式")
    job = jobs._new("ask", total=1, message="AI 正在回答…", item=item_id, body=body, log=EventLog(), abort=None)
    run = Run(job, settings, kind, item_id)

    def work():
        t0 = time.time()
        try:
            try:
                text, stopped = answer(run, ask), False
            except Stopped:
                text, stopped = run.text, True
            extra = {"steps": run.steps[:12], "secs": round(time.time() - t0, 1)}
            if stopped or run.cut:
                extra["cut"] = "stop" if stopped else "long"
            if run.use["out"]:
                extra["use"] = {**run.use, "usd": None if run.usd is None else round(run.usd, 5)}
            if stopped and not text.strip():
                job.update(status="error", message="已停止", stopped=True)
                return run.log.emit("error", message="已停止", stopped=True)
            job["result"] = save(text, {k: v for k, v in extra.items() if v})
            job.update(status="done", done=1, message="完成")
            run.log.emit("done", thread=job["result"])
        except Exception as e:  # noqa: BLE001 —— 不管出什么错，都要告诉等着的页面
            if not isinstance(e, (AIError, ValueError)):
                traceback.print_exc()
            msg = str(e) if isinstance(e, (AIError, ValueError)) else f"{type(e).__name__}: {e}"
            job.update(status="error", message=msg)
            run.log.emit("error", message=msg)
        finally:
            job["abort"] = None

    jobs._spawn(job, work)
    return job


def running(item_id: str) -> list[dict]:
    from . import jobs
    return [{"id": j["id"], "body": j["body"]} for j in list(jobs.JOBS.values())
            if j["kind"] == "ask" and j.get("item") == item_id and j["status"] == "running"]


def stream(job: dict, after: int = 0):
    """任务的事件 → SSE 文本块。id 是下次接着收的编号。"""
    log = job["log"]
    while True:
        events, closed = log.since(after)
        for after, e in events:
            yield f"id: {after}\ndata: {json.dumps(e, ensure_ascii=False)}\n\n"
        if closed:
            return
        if not events:
            yield ": wait\n\n"                          # 让手机和中间的代理知道连接还活着
        time.sleep(0.04)                                # 攒一小批再发，手机上不用每个字都重画
