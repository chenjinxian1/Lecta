"""用量账本和价格：解析官网、挑单价、记账、汇总、接口。不联网。"""
import json
import os
import time
import unittest
import urllib.error
import urllib.request
from datetime import date, datetime
from types import SimpleNamespace as NS

import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前（共用临时课件库）
from kejian import backup, library, prices, usage  # noqa: E402
import test_tutor  # noqa: E402

ANTHROPIC = """| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |
| :---- | :---- | :---- | :---- | :---- | :---- |
| Claude Sonnet 5.6 | $2 / MTok | $2.50 / MTok | $4 / MTok | $0.10 / MTok<sup>2</sup> | $10 / MTok |
| Claude Opus 4 ([retired](https://x.y/z)) | $15 / MTok | $18.75 / MTok | $30 / MTok | $1.50 / MTok | $75 / MTok |
| Claude Haiku 5.5 (for prompts up to 100,000 tokens) | $0.10 / MTok | $0.125 / MTok | $0.20 / MTok | $0.01 / MTok | $0.50 / MTok |
| Claude Haiku 5.5 (for prompts over 100,000 tokens) | $0.50 / MTok | $0.625 / MTok | $1 / MTok | $0.05 / MTok | $2.50 / MTok |

## Batch
| Model | Batch input | Batch output |
| --- | --- | --- |
| Claude Sonnet 5.6 | $1 / MTok | $5 / MTok |
"""
OPENAI = """### Standard pricing data

| Model | Short context input | Short context output | Short context cached input | Short context 30m write | Long context input | Long context output | Long context cached input | Long context 30m write |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-5.5 (<272K context length) | $5.00 | $30.00 | $0.50 | - | $10.00 | $45.00 | $1.00 | - |

| Model | Input | Output | Cached input |
| --- | --- | --- | --- |
| gpt-5.4-mini | $0.75 | $4.50 | $0.075 |

### Fast pricing data

| Model | Input | Output | Cached input |
| --- | --- | --- | --- |
| gpt-fast | $9 | $9 | $9 |
"""
DEEPSEEK = """<table><tr><td colspan="3">MODEL</td><td>deepseek-flash<sup>(1)</sup></td><td>deepseek-v4-pro</td></tr>
<tr><td colspan="3">CONTEXT LENGTH</td><td colspan="2">1M</td></tr>
<tr><td rowspan="6">PRICING<sup>(2)</sup></td><td rowspan="2">1M INPUT TOKENS<br>(CACHE HIT)</td><td>OFF-PEAK</td><td>$0.003</td><td>$0.022</td></tr><tr><td>PEAK</td><td>$0.006</td><td>$0.044</td></tr>
<tr><td rowspan="2">1M INPUT TOKENS<br>(CACHE MISS)</td><td>OFF-PEAK</td><td>$0.15</td><td>$0.66</td></tr><tr><td>PEAK</td><td>$0.3</td><td>$1.32</td></tr>
<tr><td rowspan="2">1M OUTPUT TOKENS</td><td>OFF-PEAK</td><td>$0.6</td><td>$1.98</td></tr><tr><td>PEAK</td><td>$1.2</td><td>$3.96</td></tr></table>"""


def _google(mid, *cells):
    rows = "".join(f"<tr><td>\n\n{k} price\n\n</td><td>Free</td><td>\n\n{v}\n\n</td></tr>" for k, v in zip(("Input", "Output", "Context caching"), cells))
    return f"## X {{#{mid}}}\n\n*[`{mid}`](/docs)*\n\nStandard\n\n<table><tr><th>Feature</th><th>Free</th><th>Paid</th></tr>{rows}</table>\n\nBatch\n\n<table><tr><td>Input price</td><td>-</td><td>$0.01</td></tr></table>\n"


GOOGLE = (_google("gemini-3.8-flash", "$0.75 through December 31, 2026. $1.50 starting January 1, 2027.", "$3.75 through December 31, 2026. $7.50 starting January 1, 2027.", "$0.075")
          + _google("gemini-3.1-pro-preview", "$2.00, prompts <= 200k tokens $4.00, prompts > 200k tokens", "$12.00, prompts <= 200k $18.00, prompts > 200k", "$0.20, prompts <= 200k $0.40, prompts > 200k $4.50 / 1,000,000 tokens per hour (storage price)")
          + _google("gemini-3.1-flash-lite", "$0.25 (text / image / video) $0.50 (audio)", "$1.50", "$0.025 (text / image / video) $0.05 (audio)") + _google("gemini-3.8-flash-tts", "$1", "$2", "$3"))
ZAI = "| Model | Input | Cached Input | Cached Input Storage | Output |\n| :- | :- | :- | :- | :- |\n| GLM-5.4 | \\$1.4 | \\$0.26 | Limited-time Free | \\$4.4 |\n\n> | Model | Input | Cached Input | Output |\n> | :- | :- | :- | :- |\n> | GLM-4.7-Flash | Free | Free | Free |\n\n| Tool | Cost |\n| - | - |\n| Search | \\$0.01 |"
KIMI = "columns:[{title:`Model`},{title:`Input`},{title:`Output`},{title:_jsx(Tooltip,{tip:`x`})}],rows:[[_jsx(_c.a,{href:`/k`,children:`kimi-k3.2-flash`}),`$0.30 / MTok`,`$1.20 / MTok`,`$0.006 / MTok`,`$0.30 / MTok`,`$0.60 / MTok`],[_jsx(_c.a,{href:`/k`,children:`kimi-k3`}),`$3.00 / MTok`,`$15.00 / MTok`,`$0.30 / MTok`]]"
_QT = "<table><tr><th>Model ID</th><th>Service Deployment Scope</th><th>Input token range per request</th><th>Input unit price (per million tokens)</th><th colspan=2>Output unit price (per million tokens)</th></tr>"
QWEN = ("<h3>Qwen Plus</h3><h4>Singapore</h4>" + _QT + "<tr><td rowspan=2><p>qwen3.7-plus</p><p>same as another</p></td><td>International</td><td>0&lt;Token≤256K</td><td>Original $0.4(limited-time 20% discount)</td><td>$1.6</td><td>$1.8</td></tr>"
        "<tr><td>International</td><td>256K&lt;Token≤1M</td><td>$1.2</td><td>$4.8</td><td>$4.8</td></tr><tr><td>qwen9</td><td>Global</td><td>0&lt;Token≤1M</td><td>$1</td><td>$1</td><td>$1</td></tr></table>"
        "<h4>China (Beijing)</h4><table><tr><th>Model ID</th><th>Input unit price (per million tokens)</th><th>Output unit price (per million tokens)</th></tr><tr><td>qwen3.7-plus</td><td>$0.276</td><td>$1.101</td></tr></table>"
        "<h4>Germany (Frankfurt)</h4><table><tr><th>Model ID</th><th>Input unit price (per million tokens)</th><th>Output unit price (per million tokens)</th></tr><tr><td>nope</td><td>$1</td><td>$1</td></tr></table>")


class PriceTest(unittest.TestCase):
    def test_official_pages(self):
        a = prices.parse_anthropic(ANTHROPIC)
        self.assertEqual(a["claude-sonnet-5-6"], {"in": 2, "out": 10, "cached": .1, "written": 2.5})
        self.assertEqual(a["claude-haiku-5-5"]["over"], [[100000, .5, 2.5, .05, .625]])
        self.assertIn("claude-opus-4", a)
        o = prices.parse_openai(OPENAI)
        self.assertEqual(o["gpt-5.5"], {"in": 5, "out": 30, "cached": .5, "over": [[272000, 10, 45, 1, None]]})
        self.assertEqual(set(o), {"gpt-5.5", "gpt-5.4-mini"})
        d = prices.parse_deepseek(DEEPSEEK)
        self.assertEqual(d["deepseek-flash"], {"in": .15, "out": .6, "cached": .003, "peak": [.3, 1.2, .006]})
        self.assertEqual(d["deepseek-v4-pro"]["out"], 1.98)
        g = prices.parse_google(GOOGLE, date(2026, 12, 24))
        self.assertEqual(g["gemini-3.8-flash"], {"in": .75, "out": 3.75, "cached": .075})
        self.assertEqual(prices.parse_google(GOOGLE, date(2027, 1, 1))["gemini-3.8-flash"]["in"], 1.5)       # 官网写明的调价，到那天自动换
        self.assertEqual(g["gemini-3.1-pro-preview"], {"in": 2, "out": 12, "cached": .2, "over": [[200000, 4, 18, .4, None]]})
        self.assertEqual(g["gemini-3.1-flash-lite"]["in"], .25)
        self.assertNotIn("gemini-3.8-flash-tts", g)
        z = prices.parse_zai(ZAI)
        self.assertEqual((z["glm-5.4"], z["glm-4.7-flash"]["in"]), ({"in": 1.4, "out": 4.4, "cached": .26}, 0))
        k = prices.parse_kimi(KIMI)
        self.assertEqual((k["kimi-k3.2-flash"]["cached"], k["kimi-k3"]), (.006, {"in": 3, "out": 15, "cached": .3}))
        self.assertEqual(prices.parse_qwen(QWEN), {"qwen3.7-plus": {"in": .32, "out": 1.8, "plain": 1.6, "cached": .064, "over": [[256000, 1.2, 4.8, .24, None]]}})
        self.assertEqual(prices.parse_qwen_cn(QWEN), {"qwen3.7-plus": {"in": .276, "out": 1.101, "cached": .0552}})

    def test_unit_price(self):
        haiku, flash = prices.parse_anthropic(ANTHROPIC)["claude-haiku-5-5"], prices.parse_deepseek(DEEPSEEK)["deepseek-flash"]
        self.assertEqual(prices.unit(haiku, 100000), [.1, .01, .125, .5])
        self.assertEqual(prices.unit(haiku, 100001), [.5, .05, .625, 2.5])
        self.assertEqual(prices.unit({"in": 2, "out": 3}), [2, 2, 2, 3])                      # 没写缓存价：按输入价
        at = lambda *x: datetime(*x, tzinfo=prices.timezone.utc).timestamp()  # noqa: E731
        self.assertEqual(prices.unit(flash, 0, at(2026, 12, 24, 2))[0], .3)                    # 周四 2 点：高峰
        self.assertEqual(prices.unit(flash, 0, at(2026, 12, 24, 5))[0], .15)
        self.assertEqual(prices.unit(flash, 0, at(2026, 12, 26, 2))[0], .15)                   # 周六

    def test_find(self):
        for src, model, kind in (("anthropic", "claude-sonnet-5-6", "official"), ("anthropic", "claude-sonnet-4-5-20250929", "official"), ("other", "Claude-Sonnet-5.6", "ref"),
                                 ("openai", "gpt-5", "ref"), ("local", "qwen2.5:14b", "free"), ("local", "claude-sonnet-5-6", "ref"), ("openai", "no-such-model", "")):
            self.assertEqual(prices.find(src, model)[1], kind, (src, model))
        self.assertEqual(prices.find("openai", "No-Such.Model", {"no-such-model": {"in": 1, "out": 2}}), ({"in": 1, "out": 2}, "mine"))
        for url, src in (("", "openai"), ("https://api.deepseek.com", "deepseek"), ("http://localhost:11434/v1", "local"), ("https://dashscope.aliyuncs.com/x", "qwen-cn"),
                         ("https://dashscope-intl.aliyuncs.com/x", "qwen"), ("https://relay.example.com", "other"), ("https://notdeepseek.com", "other")):
            self.assertEqual(prices.source_of({"provider": "openai", "base_url": url}), src, url)

    def test_refresh_keeps_old_prices_when_a_page_breaks(self):
        self.addCleanup(lambda: (library.LIBRARY / "_prices.json").unlink(missing_ok=True))
        old = prices.load()["src"]
        full = lambda s, change: "\n".join(["| Model | Base input tokens | 5m cache writes | Cache hits | Output tokens |", "|---|---|---|---|---|",  # noqa: E731
                                            *(f"| {m} | ${r['in'] * change} | ${r['written']} | ${r['cached']} | ${r['out']} |" for m, r in old[s]["models"].items())])
        pages = {prices.SOURCES["anthropic"][2]: full("anthropic", 1.5), prices.SOURCES["openai"][2]: "<html>redesigned</html>", prices.FX: '{"date":"2026-12-24","rates":{"CNY":7}}'}

        def get(url):
            if url in pages:
                return pages[url]
            raise urllib.error.URLError("down")
        err = prices.refresh(get=get)
        self.assertEqual((err["anthropic"], bool(err["openai"]), bool(err["google"])), ("", True, True))
        now = prices.load()
        self.assertEqual(now["src"]["anthropic"]["models"]["claude-sonnet-5-6"]["in"], 3)
        self.assertEqual(now["src"]["openai"], old["openai"])
        self.assertEqual(now["fx"]["rates"], {"USD": 1, "CNY": 7})
        change = next(x for x in now["log"] if x["model"] == "claude-sonnet-5-6")
        self.assertEqual((change["was"][0], change["now"][0]), (2, 3))
        self.assertFalse(prices.busy())
        pages[prices.SOURCES["anthropic"][2]] = full("anthropic", 60)                          # 突然贵了几十倍：多半是读错了
        self.assertIn("五倍", prices.refresh(get=get)["anthropic"])
        self.assertEqual(prices.load()["src"]["anthropic"]["models"]["claude-sonnet-5-6"]["in"], 3)
        self.assertIn("openai", {s["id"] for s in prices.public()["sources"] if s["err"]})


CLAUDE = {"provider": "anthropic", "model": "claude-sonnet-5-6", "base_url": ""}


def _msg(model="claude-sonnet-5-6", content=(), stop="end_turn", cat=None, **u):
    return NS(model=model, content=list(content), stop_reason=stop, stop_details=NS(category=cat), usage=NS(**{"input_tokens": 0, "output_tokens": 0, **u}))


class Ledger(unittest.TestCase):
    """每个测试一本空账。"""
    def setUp(self):
        for p in (usage._path(), usage._prefs_path()):
            p.unlink(missing_ok=True)
        library._write(usage._prefs_path(), {"imported": True})


class RecordTest(Ledger):
    def test_claude(self):
        with usage.tag("brief", "p1"):
            use, usd = usage.claude(CLAUDE, _msg(input_tokens=1000, output_tokens=100, cache_read_input_tokens=10000, cache_creation_input_tokens=2000), 3.21)
        self.assertAlmostEqual(usd, (1000 * 2 + 10000 * .1 + 2000 * 2.5 + 100 * 10) / 1e6)
        r = usage.rows()[-1]
        self.assertEqual((r["what"], r["item"], r["in"], r["p"], r["kind"], use["cached"]), ("paper", "p1", 1000, [2, .1, 2.5, 10], "official", 10000))
        self.assertEqual(usage._tag.get(), ("other", ""))

    def test_fallback_model_is_charged_at_its_own_price(self):
        tries = [{"type": "message", "model": "claude-fable-5-2", "input_tokens": 500, "output_tokens": 0}, {"type": "fallback_message", "model": "claude-opus-4-8", "input_tokens": 400, "output_tokens": 10}]
        for cat, n in (("cyber", 1), ("bio", 2)):                                              # 一个字没写就拒绝：只有几类收费
            before = len(usage.rows())
            _, usd = usage.claude(CLAUDE, _msg("claude-opus-4-8", [NS(type="fallback", trigger=NS(category=cat))], input_tokens=400, output_tokens=10, iterations=tries))
            self.assertEqual([r["model"] for r in usage.rows()[before:]], ["claude-fable-5-2", "claude-opus-4-8"][-n:])
            self.assertAlmostEqual(usd, (400 * 5 + 10 * 25 + (500 * 8 if n == 2 else 0)) / 1e6)
        before = len(usage.rows())
        usage.claude(CLAUDE, _msg(stop="refusal", input_tokens=400))
        self.assertEqual(len(usage.rows()), before)

    def test_openai_and_cli(self):
        s = {"provider": "openai", "base_url": ""}
        use, usd = usage.openai(s, "gpt-5.4-mini", NS(prompt_tokens=1000, completion_tokens=100, prompt_tokens_details=NS(cached_tokens=600)))
        self.assertEqual((use["in"], use["cached"]), (400, 600))
        self.assertAlmostEqual(usd, (400 * .75 + 600 * .075 + 100 * 4.5) / 1e6)
        use, _ = usage.openai({**s, "base_url": "https://api.deepseek.com"}, "deepseek-flash", {"prompt_tokens": 10, "completion_tokens": 1, "prompt_cache_hit_tokens": 4})
        self.assertEqual((use["in"], use["cached"]), (6, 4))
        usage.openai(s, "mystery", None, 1, "供求 price", "回答")
        self.assertEqual({k: usage.rows()[-1].get(k) for k in ("est", "in", "out", "usd")}, {"est": True, "in": 4, "out": 2, "usd": None})
        usage.cli({"provider": "claude-cli"}, {"modelUsage": {"claude-opus-5-6[1m]": {"inputTokens": 5, "outputTokens": 7, "cacheReadInputTokens": 1, "cacheCreationInputTokens": 2, "costUSD": .5}}})
        r = usage.rows()[-1]
        self.assertEqual((r["model"], r["sub"], r["usd"], r["written"]), ("claude-opus-5-6", True, .5, 2))

    def test_each_provider_reports_usage_its_own_way(self):
        def pay(base, model, **u):
            use, usd = usage.openai({"provider": "openai", "base_url": base}, model, u)
            return [use[k] for k in usage.PARTS], usd, usage.rows()[-1]
        use, _, _ = pay("https://generativelanguage.googleapis.com/v1beta/openai", "gemini-3.8-flash", prompt_tokens=100, completion_tokens=20, total_tokens=420)
        self.assertEqual(use, [100, 0, 0, 320])                                                # 思考的 300 不在 completion_tokens 里，但要付钱
        use, _, _ = pay("https://api.moonshot.ai/v1", "kimi-k3", prompt_tokens=100, completion_tokens=20, total_tokens=120, cached_tokens=60)
        self.assertEqual(use, [40, 60, 0, 20])
        use, usd, r = pay("https://openrouter.ai/api/v1", "anthropic/claude-sonnet-5.6", prompt_tokens=100, completion_tokens=20, total_tokens=120, cost=.0123)
        self.assertEqual((usd, r["real"]), (.0123, True))                                       # 它说扣了多少就是多少
        _, usd, _ = pay("https://openrouter.ai/api/v1", "x/y", prompt_tokens=1, completion_tokens=1, cost=.001, is_byok=True, cost_details={"upstream_inference_cost": .02})
        self.assertAlmostEqual(usd, .021)
        qwen = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
        _, slow, _ = pay(qwen, "qwen-plus", prompt_tokens=1000, completion_tokens=1000, completion_tokens_details={"reasoning_tokens": 500})
        _, fast, _ = pay(qwen, "qwen-plus", prompt_tokens=1000, completion_tokens=1000, completion_tokens_details={"reasoning_tokens": 0})
        self.assertLess(fast, slow)

    def test_us_only_inference_costs_a_tenth_more(self):
        _, usd = usage.claude(CLAUDE, _msg(input_tokens=1000, output_tokens=100, inference_geo="us"))
        self.assertAlmostEqual(usd, (1000 * 2 + 100 * 10) * 1.1 / 1e6)

    def test_unknown_cache_discount_is_flagged(self):
        usage.set_prefs({"mine": {"relay-x": {"in": 1, "out": 1}}})
        usage.openai({"provider": "openai", "base_url": "https://relay.example.com"}, "relay-x", {"prompt_tokens": 100, "completion_tokens": 1, "prompt_tokens_details": {"cached_tokens": 50}})
        self.assertTrue(usage.rows()[-1]["est"])

    def test_bad_input_never_raises(self):
        self.assertEqual(usage.claude(CLAUDE, None)[0]["in"], 0)
        self.assertIsNone(usage.record(CLAUDE, "x", {"in": "abc"}))
        with open(usage._path(), "ab") as f:
            f.write(b'not json\n{"at":1}\n{"at":')                                              # 写到一半断电
        self.assertEqual(usage.rows(), [])
        usage.record(CLAUDE, "claude-sonnet-5-6", {"in": 1})
        self.assertEqual([r["in"] for r in usage.rows()], [1])

    def test_replaced_file_is_read_again(self):
        usage.record(CLAUDE, "claude-sonnet-5-6", {"in": 1})
        self.assertEqual(len(usage.rows()), 1)
        line = usage._path().read_bytes()
        for new, want in ((line.replace(b'"in":1', b'"in":7') * 2, [7, 7]), (line.replace(b'"in":1', b'"in":3') * 2, [3, 3])):
            usage._path().write_bytes(new)                                                    # 文件编号不变，内容整个换掉（变长 / 一样长）
            self.assertEqual([r["in"] for r in usage.rows()], want)
        usage.record(CLAUDE, "claude-sonnet-5-6", {"in": 5})
        self.assertEqual([r["in"] for r in usage.rows()], [3, 3, 5])

    def test_old_answers_are_imported_once(self):
        usage._prefs_path().unlink()
        d = library.LIBRARY / "usage-old-deck"
        d.mkdir(exist_ok=True)
        self.addCleanup(lambda: ((d / "qa.json").unlink(), d.rmdir()))
        turn = {"q": "", "a": "", "by": "claude-sonnet-5-6", "at": 1798113424.4, "secs": 9.8, "use": {"in": 4, "out": 760, "cached": 0, "written": 5406, "usd": .02112}}
        library._write(d / "qa.json", {"threads": [{"id": "a", "turns": [turn, {"q": "", "a": "", "at": 1}]}]})
        for _ in range(2):
            got = [r for r in usage.rows() if r["item"] == "usage-old-deck"]
            self.assertEqual([(r["what"], r["written"], r["usd"]) for r in got], [("ask", 5406, .02112)])

    def test_backed_up(self):
        usage.record(CLAUDE, "claude-sonnet-5-6", {"in": 1})
        library._write(library.LIBRARY / "_prices.json", {})
        self.addCleanup(lambda: (library.LIBRARY / "_prices.json").unlink())
        names = {p.name for p in backup.files()}
        self.assertLessEqual({"_usage.jsonl", "_usage.json"}, names)
        self.assertNotIn("_prices.json", names)


class SummaryTest(Ledger):
    NOW = datetime(2026, 12, 24, 15, 0)

    def put(self, *when, model="claude-sonnet-5-6", usd=1.0, **more):
        r = {"at": datetime(2026, *when).timestamp(), "secs": 1, "eng": "anthropic", "prov": "anthropic", "model": model, "what": "ask", "item": "d", "in": 10, "cached": 100, "written": 0, "out": 5, "p": [2, .1, 2.5, 10], "usd": usd, **more}
        usage._append([{k: v for k, v in r.items() if v is not None}])

    @staticmethod
    def usd(cells, **only):
        return round(sum(c["usd"] for c in cells if all(c[k] == v for k, v in only.items())), 9)

    def test_ranges_and_groups(self):
        self.put(12, 24, 9)
        self.put(12, 24, 9, model="claude-opus-5-6", usd=3, what="notes", item="e")
        self.put(12, 23, 14)
        self.put(12, 23, 16, usd=9)                                                             # 昨天这个时候还没发生：不拿来比
        self.put(12, 17, 14, usd=2)
        self.put(11, 5, 1, usd=5)
        self.put(10, 1, 1, usd=0)
        s = usage.summary("today", now=self.NOW)
        self.assertEqual((s["now"]["usd"], s["now"]["req"], self.usd(s["prev"]), len(s["ticks"])), (4, 2, 1, 24))
        self.assertEqual({(c["t"], c["what"], c["model"], c["usd"]) for c in s["cells"]}, {("09:00", "ask", "claude-sonnet-5-6", 1), ("09:00", "notes", "claude-opus-5-6", 3)})
        self.assertAlmostEqual(s["now"]["saved"], 200 * 1.9 / 1e6)
        s = usage.summary("7d", now=self.NOW)
        self.assertEqual((s["ticks"][0], s["ticks"][-1], s["now"]["usd"], self.usd(s["prev"]), [c["t"] for c in s["prev"]]), ("2026-12-18", "2026-12-24", 14, 2, [6]))
        s = usage.summary("month", now=self.NOW)
        self.assertEqual((s["ticks"][0], s["now"]["usd"], self.usd(s["prev"])), ("2026-12-01", 16, 5))
        self.assertEqual(usage.summary("last", now=self.NOW)["now"]["usd"], 5)
        s = usage.summary("all", now=self.NOW)
        self.assertEqual((s["step"], s["now"]["req"], s["prev"], s["order"]["model"]), ("day", 7, None, ["claude-sonnet-5-6", "claude-opus-5-6"]))
        self.assertAlmostEqual(s["month"]["guess"], 16 + 14 / 7 * (7 + 9 / 24))
        self.assertEqual(usage.summary("乱写", now=self.NOW)["range"], "30d")

    def test_no_comparison_when_records_began_inside_the_previous_period(self):
        self.put(12, 24, 9)
        self.put(12, 16, 9)
        self.assertIsNone(usage.summary("7d", now=self.NOW)["prev"])                            # 前 7 天只记了后半截：比出来的涨幅是假的
        self.put(12, 10, 9)
        self.assertEqual(self.usd(usage.summary("7d", now=self.NOW)["prev"]), 1)

    def test_short_history_opens_on_seven_days(self):
        self.put(12, 23, 9)
        self.assertEqual(usage.summary("", now=self.NOW)["range"], "7d")
        self.put(12, 1, 9)
        self.assertEqual(usage.summary("", now=self.NOW)["range"], "30d")

    def test_every_view_adds_up_to_the_same_total(self):
        for i in range(60):
            use = {"in": i * 7, "cached": i * 31 % 900, "written": i * 13 % 400, "out": i * 5}
            p = [2, .1, 2.5, 10]
            self.put(12, 1 + i % 24, i % 15, model=f"m{i % 4}", what=("ask", "notes", "quiz")[i % 3], item=f"d{i % 5}", **use, p=p, usd=usage.prices.cost(use, p))
        s, want = usage.summary("month", now=self.NOW), sum(r["usd"] for r in usage.rows())
        self.assertAlmostEqual(self.usd(s["cells"]), want, 9)
        self.assertAlmostEqual(s["now"]["usd"], want, 9)
        self.assertAlmostEqual(s["month"]["usd"], want, 9)
        self.assertAlmostEqual(sum(sum(c["c"]) for c in s["cells"]), want, 9)                    # 按计费项拆开，再加回来
        self.assertEqual(sum(c["req"] for c in s["cells"]), 60)
        got, skip = [], 0
        while len(got) < 60:
            got += usage.log("month", skip=skip, now=self.NOW)["rows"]
            skip = len(got)
        self.assertAlmostEqual(sum(r["usd"] for r in got), want, 9)

    def test_log_filters(self):
        self.put(12, 24, 9, what="notes", item="")
        self.put(12, 23, 9)
        self.put(11, 1, 9)
        log = lambda **k: [(r["what"], r["item"]) for r in usage.log("7d", now=self.NOW, **k)["rows"]]  # noqa: E731
        self.assertEqual(log(), [("notes", ""), ("ask", "d")])
        self.assertEqual(log(only={"item": ""}), [("notes", "")])
        self.assertEqual(log(at="2026-12-23"), [("ask", "d")])
        self.assertEqual(usage.log("7d", now=self.NOW, only={"model": "x"}), {"n": 0, "rows": []})

    def test_months_across_the_year(self):
        a, b, pa, pb, _ = usage.span("month", datetime(2027, 1, 31, 12))
        self.assertEqual((a.month, pa, pb), (1, datetime(2026, 12, 1), datetime(2026, 12, 31, 12)))
        a, b, pa, pb, _ = usage.span("last", datetime(2027, 3, 5))
        self.assertEqual((a, b, pa, pb), (datetime(2027, 2, 1), datetime(2027, 3, 1), datetime(2027, 1, 1), datetime(2027, 1, 29)))
        self.assertEqual(usage._ticks(datetime(2026, 11, 20), datetime(2027, 2, 2), "month"), ["2026-11", "2026-12", "2027-01", "2027-02"])

    def test_subscription_and_missing_prices(self):
        self.put(12, 24, 9, sub=True, usd=7)
        self.assertEqual(usage.summary("today", now=self.NOW)["pay"], "sub")                    # 只有订阅的用量：直接看订阅
        self.put(12, 24, 10, model="mystery-1", prov="openai", usd=None, p=None)
        s = usage.summary("today", now=self.NOW)
        self.assertEqual((s["pay"], s["pays"], s["now"]["usd"], s["now"]["none"]), ("api", {"api": 1, "sub": 1}, 0, 1))
        self.assertEqual(usage.summary("today", "sub", now=self.NOW)["now"]["usd"], 7)
        usage.set_prefs({"mine": {"Mystery.1": {"in": 1e4, "out": 0}}})                         # 填上单价，旧记录一起补算
        s = usage.summary("today", now=self.NOW)
        self.assertEqual((s["now"]["none"], s["models"]["mystery-1"]["kind"]), (0, "mine"))
        self.assertAlmostEqual(s["now"]["usd"], .1 + 1)

    def test_prefs(self):
        p = usage.set_prefs({"cur": "MYR", "budget": {"amount": 50, "cur": "MYR"}, "auto": False})
        self.assertEqual((p["cur"], p["budget"], p["auto"]), ("MYR", {"amount": 50.0, "cur": "MYR"}, False))
        self.assertIsNone(usage.set_prefs({"budget": None})["budget"])
        self.assertEqual(usage.set_prefs({"mine": {"m": {"in": 1, "out": 2, "cached": None}}})["mine"], {"m": {"in": 1.0, "out": 2.0}})
        self.assertEqual(usage.set_prefs({"mine": {"m": None}})["mine"], {})
        for bad in ({"cur": "XXX"}, {"mine": {"m": {"in": -1, "out": 1}}}, {"mine": {"m": {"in": "1", "out": 1}}}, {"budget": {"amount": float("nan"), "cur": "USD"}}):
            with self.assertRaises(ValueError):
                usage.set_prefs(bad)

    def test_csv(self):
        self.put(12, 24, 9, model="=cmd()")
        self.assertIn(",'=cmd(),ask,d,10,100,0,5,1.0,2,0.1,2.5,10,", usage.to_csv())


class ThroughTheAppTest(test_tutor.TutorTest):
    """真的 SDK + 假接口：每次请求一行，停止的记估计值。"""
    def new(self, n):
        return usage.rows()[n:]

    def test_every_request_is_recorded(self):
        n = len(usage.rows())
        job = self.ask([("tool", "search_material", {"query": "demand"}), "供求决定价格。"])
        got = self.new(n)
        self.assertEqual([(r["what"], r["item"], r["in"], r["cached"], r["out"]) for r in got], [("ask", self.deck, 100, 900, 50)] * 2)
        self.assertAlmostEqual(job["result"]["turns"][-1]["use"]["usd"], sum(r["usd"] for r in got), 4)

    def test_stopped_answer_is_estimated(self):
        n = len(usage.rows())
        job = self.ask([("hang", "写了一半的回答，还没有写完")], wait=False)
        log = test_tutor.jobs.get(job["id"])["log"]
        self.assertTrue(self._until(lambda: sum(len(e.get("t", "")) for e in log.events) > 10))
        self.req("DELETE", f"jobs/{job['id']}")
        test_tutor.jobs.wait(job["id"], 8)
        r = self.new(n)
        self.assertEqual([(x["in"], x["est"]) for x in r], [(100, True)])
        self.assertGreater(r[0]["out"], 5)

    def test_openai_usage(self):
        self.use("openai", "deepseek")
        n = len(usage.rows())
        self.ask(["回答内容在这里"])
        self.assertEqual(self.fake.seen[-1]["stream_options"], {"include_usage": True})
        self.assertEqual([(r["est"], r["out"]) for r in self.new(n)], [(True, 7)])               # 假接口没给用量：估计
        self.ask([{"error": 400}] * 3 + ["都不支持也能答"])
        self.assertNotIn("stream_options", self.fake.seen[-1])

    def test_api(self):
        self.ask(["回答"])
        s = self.req("GET", "usage?range=today")
        self.assertGreater(s["now"]["req"], 0)
        self.assertIn((self.deck, "Tutor Deck", "Tutor Course"), [(k, x.get("title"), x.get("course")) for k, x in s["items"].items()])
        log = self.req("GET", f"usage/log?range=today&item={self.deck}")
        self.assertEqual({r["item"] for r in log["rows"]}, {self.deck})
        self.assertLess(self.req("GET", "usage/log?range=today&item=~")["n"], self.req("GET", "usage/log?range=today")["n"])
        self.assertEqual(self.req("PUT", "usage/prefs", {"cur": "CNY"})["cur"], "CNY")
        self.assertGreater(len(self.req("GET", "usage/prices")["models"]), 50)
        self.assertFalse(self.req("POST", "usage/prices", {})["busy"])                          # 测试里不联网
        with urllib.request.urlopen(self.base + "usage/csv", timeout=10) as f:
            self.assertIn("attachment", f.headers["Content-Disposition"])
            self.assertTrue(f.read().decode("utf-8-sig").startswith("time,provider,model"))
        with self.assertRaises(urllib.error.HTTPError) as e:
            self.req("PUT", "usage/prefs", {"cur": "?"})
        self.assertEqual(e.exception.code, 400)
        e.exception.close()


# 只借用上面那个类的假接口和准备工作，它自己的测试不重复跑
for _n in [n for n in dir(test_tutor.TutorTest) if n.startswith("test_") and n not in vars(ThroughTheAppTest)]:
    setattr(ThroughTheAppTest, _n, None)


if __name__ == "__main__":
    unittest.main()
