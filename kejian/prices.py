"""各家 AI 的单价：从官网的公开价格页读，存在 library/_prices.json；程序自带一份（prices.json），离线也能算。

一个模型的价格（每百万 token 的美元）：
  {"in": 输入, "out": 输出, "cached": 读缓存, "written": 写缓存,          没写的按输入价算
   "over": [[超过多少输入 token, 输入, 输出, 读缓存, 写缓存], …],          长提示词加价，整个请求都按那一档
   "peak": [输入, 输出, 读缓存]}                                          DeepSeek 的高峰价

价格从哪来（find 的第二个返回值）：mine 自己填的 / official 官网 / ref 参考价。只访问公开网页，不带 Key 和个人信息。
新增一家：写一个 parse_xxx(网页文字) -> {模型: 价格}，在 SOURCES 里加一行。
"""
import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from . import library
from .config import LIBRARY

STALE = 24 * 3600                    # 超过这么久就在后台更新
RETRY = 3600                         # 失败了隔多久再试
BASE = Path(__file__).with_name("prices.json")
AUTO = os.environ.get("LECTA_PRICES", "") != "off"       # 测试里关掉，不联网
_lock = threading.Lock()
_busy = threading.Event()


# ================================================================ 从网页里取表格
class _Tables(HTMLParser):
    """网页 → 依次的 ("h", 标题) 和 ("t", 表格)。表格已经按 rowspan / colspan 填满；<sup> 里的脚注去掉。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.rows, self.cell, self.head, self.skip = [], None, None, None, 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("sup", "script", "style"):
            self.skip += 1
        elif tag == "table":
            self.rows = []
        elif tag == "tr" and self.rows is not None:
            self.rows.append([])
        elif tag in ("td", "th") and self.rows:
            self.cell = ["", _int(a.get("colspan")), _int(a.get("rowspan"))]
            self.rows[-1].append(self.cell)
        elif re.fullmatch(r"h[1-6]", tag) and self.rows is None:
            self.head = ""
        elif self.cell is not None and tag in ("br", "p", "div", "li"):
            self.cell[0] += "\n"

    def handle_endtag(self, tag):
        if tag in ("sup", "script", "style"):
            self.skip = max(0, self.skip - 1)
        elif tag in ("td", "th"):
            self.cell = None
        elif tag == "table" and self.rows is not None:
            self.out.append(("t", _fill(self.rows)))
            self.rows = self.cell = None
        elif re.fullmatch(r"h[1-6]", tag) and self.head is not None:
            self.out.append(("h", " ".join(self.head.split())))
            self.head = None

    def handle_data(self, data):
        if self.skip:
            return
        if self.cell is not None:
            self.cell[0] += data
        elif self.head is not None:
            self.head += data


def _int(v) -> int:
    return min(int(v), 60) if str(v or "").isdigit() and int(v) else 1


def _fill(rows) -> list[list[str]]:
    grid: dict[tuple, str] = {}
    for y, row in enumerate(rows):
        x = 0
        for text, cs, rs in row:
            while (y, x) in grid:
                x += 1
            clean = "\n".join(" ".join(t.split()) for t in text.split("\n") if t.strip())
            for dy in range(rs):
                for dx in range(cs):
                    grid[(y + dy, x + dx)] = clean
            x += cs
    w = max((x for _, x in grid), default=-1) + 1
    return [[grid.get((y, x), "") for x in range(w)] for y in range(len(rows))]


def _html(text: str) -> list[tuple]:
    p = _Tables()
    p.feed(text)
    return p.out


def _md_tables(text: str) -> list[list[list[str]]]:
    """Markdown 里的表格（引用块里的也算）。脚注、链接、转义去掉。"""
    out, cur = [], None
    for line in text.splitlines():
        s = re.sub(r"^[>\s]+", "", line).strip()
        if s.startswith("|") and s.endswith("|"):
            cells = [_plain(c) for c in re.split(r"(?<!\\)\|", s)[1:-1]]
            if cur is None:
                out.append(cur := [])
            if not all(re.fullmatch(r":?-+:?", c) for c in cells):
                cur.append(cells)
        else:
            cur = None
    return out


def _plain(s: str) -> str:
    s = re.sub(r"<sup>.*?</sup>", "", s)
    s = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", s)
    return " ".join(re.sub(r"<[^>]+>|\\|`|\*\*", "", s).split())


def _usd(s: str) -> float | None:
    """"$0.20 / MTok" → 0.2；"Free" → 0；"-" → None。"""
    m = re.search(r"\$\s*([\d,]*\.?\d+)", s)
    return float(m[1].replace(",", "")) if m else 0.0 if re.fullmatch(r"free", s.strip(), re.I) else None


def _row(i, o, cached=None, written=None) -> dict | None:
    if i is None or o is None:
        return None
    return {"in": i, "out": o, **({"cached": cached} if cached is not None else {}), **({"written": written} if written is not None else {})}


# ================================================================ 每家官网一个
def parse_anthropic(text: str) -> dict:
    out: dict = {}
    table = next(t for t in _md_tables(text) if t and t[0][0] == "Model" and "output" in t[0][-1].lower())
    head = [c.lower() for c in table[0]]
    at = [next(i for i, c in enumerate(head) if k in c) for k in ("input", "output", "hits", "5m")]
    for r in table[1:]:
        name = re.sub(r"\s*\(.*", "", r[0]).strip()
        row = _row(*(_usd(r[i]) for i in at))
        if not row or not name.lower().startswith("claude"):
            continue
        k = re.sub(r"[ .]+", "-", name.lower())
        over = re.search(r"over ([\d,]+) tokens", r[0])
        if over and k in out:
            out[k]["over"] = [[int(over[1].replace(",", "")), row["in"], row["out"], row.get("cached"), row.get("written")]]
        else:
            out.setdefault(k, row)
    return out


def parse_openai(text: str) -> dict:
    """只取 Standard 一段：后面的 Batch、Flex、Fast 是别的计费方式。"""
    part = re.split(r"^#+ Standard pricing data.*$", text, maxsplit=1, flags=re.M)[1]
    part = re.split(r"^#{1,3} ", part, maxsplit=1, flags=re.M)[0]
    out: dict = {}
    for t in _md_tables(part):
        head = [c.lower() for c in t[0]]
        col = lambda *ks: next((i for i, c in enumerate(head) if c in ks), None)  # noqa: E731
        short = [col("short context input", "input"), col("short context output", "output"), col("short context cached input", "cached input"), col("short context 30m write")]
        long = [col("long context input"), col("long context output"), col("long context cached input"), col("long context 30m write")]
        if head[0] != "model" or short[0] is None or short[1] is None:
            continue
        for r in t[1:]:
            val = lambda cols: [None if i is None or i >= len(r) else _usd(r[i]) for i in cols]  # noqa: E731, B023
            row, more = _row(*val(short)), val(long)
            if row:
                if more[0] is not None and more[1] is not None:
                    row["over"] = [[272000, *more]]
                out.setdefault(re.sub(r"\s*\(.*", "", r[0]).strip().lower(), row)
    return out


def parse_deepseek(text: str) -> dict:
    grid = next(g for k, g in _html(text) if k == "t" and g and g[0][0].upper() == "MODEL")
    out: dict = {}
    for x in range(1, len(grid[0])):
        name = grid[0][x].strip().lower()
        if not name.startswith("deepseek"):
            continue
        got: dict = {}
        for r in grid[1:]:
            label = " ".join(r[:x]).upper()
            what = "cached" if "CACHE HIT" in label else "in" if "CACHE MISS" in label else "out" if "OUTPUT TOKENS" in label else ""
            if what:
                got[what, "OFF-PEAK" not in label and "PEAK" in label] = _usd(r[x])
        row = _row(got.get(("in", False)), got.get(("out", False)), got.get(("cached", False)))
        if row:
            if got.get(("in", True)) and got.get(("out", True)):
                row["peak"] = [got["in", True], got["out", True], got.get(("cached", True))]
            out[name] = row
    for old in ("deepseek-v4-flash", "deepseek-v4-flash-vision-exp"):         # 官网注明：旧名字照 Flash 收费
        if old in text and "deepseek-flash" in out:
            out.setdefault(old, out["deepseek-flash"])
    return out


_NOT_CHAT = re.compile(r"live|tts|transcribe|image|banana|audio|embedding|lyria|genie|omni|robotics|translate|decision|veo|imagen")


def _dated(text: str, today: date) -> tuple[float | None, dict]:
    """Google 的一格 → (基本价, {超过多少 token: 价})。处理“到某天为止 / 从某天起”、“> 200k”，跳过音频和存储费。"""
    base, over = None, {}
    for m in re.finditer(r"\$([\d.]+)([^$]*)", text):
        price, rest = float(m[1].rstrip(".")), m[2]
        if "per hour" in rest or "storage" in rest or re.search(r"\((audio|images?|video)\)", rest):
            continue
        d = re.search(r"(through|starting)\s+(\w+ \d+, \d{4})", rest)
        if d:
            day = datetime.strptime(d[2], "%B %d, %Y").date()
            if (d[1] == "through" and today > day) or (d[1] == "starting" and today < day):
                continue
        big = re.search(r">\s*(\d+)k", rest)
        if big:
            over.setdefault(int(big[1]) * 1000, price)
        elif base is None:
            base = price
    return base, over


def parse_google(text: str, today: date | None = None) -> dict:
    today, out = today or date.today(), {}
    for part in re.split(r"^## ", text, flags=re.M)[1:]:
        ids = [i for i in re.findall(r"\[`([^`]+)`\]", part[:800]) if i.startswith("gemini") and not _NOT_CHAT.search(i)]
        i = part.find("\nStandard\n")
        end = part.find("</table>", i)
        if not ids or i < 0 or end < 0:
            continue
        cells = {}
        for r in next((g for k, g in _html(part[i:end + 8]) if k == "t"), []):
            k = re.match(r"(input|output|context caching) price", r[0].lower())
            if k:
                cells.setdefault(k[1], _dated(r[-1], today))
        no = (None, {})
        inp, outp, cache = (cells.get(k, no) for k in ("input", "output", "context caching"))
        row = _row(inp[0], outp[0], cache[0])
        if row:
            over = [[n, inp[1][n], outp[1].get(n, outp[0]), cache[1].get(n, cache[0]), None] for n in sorted(inp[1])]
            for x in ids:
                out.setdefault(x, {**row, **({"over": over} if over else {})})
    return out


def parse_zai(text: str) -> dict:
    out: dict = {}
    for t in _md_tables(text):
        head = [c.lower() for c in t[0]]
        if head[0] != "model" or "input" not in head or "output" not in head:
            continue
        cached = head.index("cached input") if "cached input" in head else None
        for r in t[1:]:
            row = _row(_usd(r[head.index("input")]), _usd(r[head.index("output")]), _usd(r[cached]) if cached else None)
            if row:
                out.setdefault(r[0].lower(), row)
    return out


def parse_kimi(text: str) -> dict:
    """这一页的表格是脚本画的，数据在脚本里：columns:[…]，rows:[[_jsx(…`模型`…),`$输入`,`$输出`,`$读缓存`,…]…]。"""
    out: dict = {}
    for m in re.finditer(r"columns:\[(.*?)\],rows:\[(.*?)\]\]", text, re.S):
        if re.findall(r"title:`(\w+)`", m[1])[:3] != ["Model", "Input", "Output"]:
            continue
        for r in re.finditer(r"children:`([\w.\-]+)`\}\)((?:,`[^`]*`)+)", m[2]):
            v = [_usd(x) for x in re.findall(r"`([^`]*)`", r[2])]
            row = _row(*(v + [None] * 4)[:4])
            if row:
                out.setdefault(r[1].lower(), row)
    return out


def _off(s: str) -> float | None:
    """"Original $0.4(limited-time 20% discount)" → 0.32。分高峰的折扣不算，按原价。"""
    v, d = _usd(s), re.search(r"\(limited-time (\d+)% discount\)", s)
    return round(v * (100 - int(d[1])) / 100, 6) if v and d else v


_QWEN_ODD = re.compile(r"qwen4-|qwen3\.8-")          # 官方说这几个的缓存价不按通用比例，价格页也没写


def _implicit(name: str, row: dict) -> dict:
    """价格表里不写缓存价，规则在另一页：千问自动命中的缓存按输入价的两成收。例外的不猜，按原价算、标成估算。"""
    if name.startswith("qwen") and "cached" not in row and not _QWEN_ODD.match(name):
        row["cached"] = round(row["in"] * .2, 6)
    return row


def _qwen(text: str, region: str, scope: str) -> dict:
    out: dict = {}
    here = ""
    for kind, x in _html(text):
        if kind == "h":
            here = x if re.search(r"^(Singapore|China|Hong Kong|Germany|United States|Japan)\b", x) else here if x == "More Models" else ""
            continue
        if here != region or not x:
            continue
        head = [c.lower() for c in x[0]]
        ins = [i for i, c in enumerate(head) if c.startswith("input") and ("price" in c or "usd" in c)]
        outs = [i for i, c in enumerate(head) if c.startswith("output") and ("price" in c or "usd" in c)]
        if not head[0].startswith("model") or len(ins) != 1 or len({head[i] for i in outs}) != 1:      # 分文字 / 音频收费的表不要
            continue
        col = lambda k: next((i for i, c in enumerate(head) if k in c), None)  # noqa: E731, B023
        rng, where, hit = col("input token"), col("deployment scope"), col("cache hit")
        tiers: dict[str, dict] = {}
        for r in x[1:]:
            name = re.match(r"[a-z][\w.\-]+", r[0].lower())
            pay = [v for v in (_off(r[i]) for i in outs) if v is not None]
            row = _row(_off(r[ins[0]]), max(pay, default=None), _off(r[hit]) if hit is not None else None)
            if not name or not row or (where is not None and scope not in r[where]):
                continue
            if min(pay) < max(pay):                              # 两栏：不思考 / 思考
                row["plain"] = min(pay)
            _implicit(name[0], row)
            low = re.match(r"\s*(\d+)\s*([KM]?)\s*<", r[rng]) if rng is not None else None
            low = int(low[1]) * {"": 1, "K": 1000, "M": 1000000}[low[2]] if low else 0
            tiers.setdefault(name[0], {}).setdefault(low, row)
        for name, t in tiers.items():
            first, *more = sorted(t)
            row = dict(t[first])
            if more:
                row["over"] = [[n, t[n]["in"], t[n]["out"], t[n].get("cached"), None, *([t[n]["plain"]] if "plain" in t[n] else [])] for n in more]
            out.setdefault(name, row)
    return out


def parse_qwen(text: str) -> dict:
    return _qwen(text, "Singapore", "International")


def parse_qwen_cn(text: str) -> dict:
    return _qwen(text, "China (Beijing)", "")


def _per_m(v) -> float | None:
    try:
        return round(float(v) * 1e6, 6)
    except (TypeError, ValueError):
        return None


def parse_openrouter(text: str) -> dict:
    out = {}
    for m in json.loads(text)["data"]:
        p = m.get("pricing") or {}
        row = _row(_per_m(p.get("prompt")), _per_m(p.get("completion")), _per_m(p.get("input_cache_read")), _per_m(p.get("input_cache_write")))
        if row and row["in"] >= 0 and row["out"] >= 0:
            out[m["id"].lower()] = row
    return out


REF = {"openai": "openai", "anthropic": "anthropic", "deepseek": "deepseek", "gemini": "google", "moonshot": "kimi", "zai": "zai", "dashscope": "qwen",
       "xai": "xai", "mistral": "mistral", "groq": "groq", "volcengine": "volcengine"}


def parse_ref(text: str) -> dict:
    """LiteLLM 整理的价目，编号写成“来源/模型”。只在官网没写到的模型上用，页面标“参考价”。"""
    out = {}
    for k, v in json.loads(text).items():
        src = REF.get(v.get("litellm_provider")) if isinstance(v, dict) else None
        if src and v.get("mode") in ("chat", "responses"):
            row = _row(_per_m(v.get("input_cost_per_token")), _per_m(v.get("output_cost_per_token")), _per_m(v.get("cache_read_input_token_cost")),
                       _per_m(v.get("cache_creation_input_token_cost") or None))
            if row:
                out.setdefault(f"{src}/{k.split('/')[-1].lower()}", row)
    return out


# 编号: (名字, 给人看的网页, 程序读的地址, 解析, 查账单的地方)
SOURCES = {
    "anthropic": ("Claude", "https://platform.claude.com/docs/en/about-claude/pricing", "https://platform.claude.com/docs/en/about-claude/pricing.md", parse_anthropic, "https://platform.claude.com/usage"),
    "openai": ("OpenAI", "https://developers.openai.com/api/docs/pricing", "https://developers.openai.com/api/docs/pricing.md", parse_openai, "https://platform.openai.com/usage"),
    "google": ("Gemini", "https://ai.google.dev/gemini-api/docs/pricing", "https://ai.google.dev/gemini-api/docs/pricing.md.txt", parse_google, "https://aistudio.google.com/usage"),
    "deepseek": ("DeepSeek", "https://api-docs.deepseek.com/quick_start/pricing", "https://api-docs.deepseek.com/quick_start/pricing", parse_deepseek, "https://platform.deepseek.com/usage"),
    "kimi": ("Kimi", "https://platform.kimi.ai/docs/pricing/chat", "https://platform.kimi.ai/docs/pricing/chat", parse_kimi, "https://platform.kimi.ai/console"),
    "zai": ("GLM", "https://docs.z.ai/guides/overview/pricing", "https://docs.z.ai/guides/overview/pricing.md", parse_zai, "https://z.ai/manage-apikey/billing"),
    "qwen": ("Qwen", "https://www.alibabacloud.com/help/en/model-studio/model-pricing", "https://www.alibabacloud.com/help/en/model-studio/model-pricing", parse_qwen, "https://modelstudio.console.alibabacloud.com/"),
    "qwen-cn": ("Qwen · 北京", "https://www.alibabacloud.com/help/en/model-studio/model-pricing", "https://www.alibabacloud.com/help/en/model-studio/model-pricing", parse_qwen_cn, "https://bailian.console.aliyun.com/"),
    "openrouter": ("OpenRouter", "https://openrouter.ai/models", "https://openrouter.ai/api/v1/models", parse_openrouter, "https://openrouter.ai/activity"),
    "ref": ("LiteLLM", "https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json",
            "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json", parse_ref, ""),
}
OFFICIAL = [k for k in SOURCES if k not in ("openrouter", "ref")]
FX = "https://api.frankfurter.dev/v1/latest?base=USD"
HOSTS = {"api.anthropic.com": "anthropic", "api.openai.com": "openai", "deepseek.com": "deepseek", "googleapis.com": "google", "dashscope-intl.aliyuncs.com": "qwen",
         "dashscope.aliyuncs.com": "qwen-cn", "moonshot.cn": "kimi", "moonshot.ai": "kimi", "kimi.ai": "kimi", "kimi.com": "kimi", "z.ai": "zai", "bigmodel.cn": "zai",
         "openrouter.ai": "openrouter", "x.ai": "xai", "mistral.ai": "mistral", "groq.com": "groq", "volces.com": "volcengine"}


def source_of(settings: dict) -> str:
    """现在的设置算哪一家：按 Base URL 认。本机的模型不要钱；认不出的中转站只能用参考价。"""
    if settings.get("provider") == "claude-cli":
        return "anthropic"
    host = (urllib.parse.urlsplit(settings.get("base_url") or "").hostname or "").lower()
    if not host:
        return "anthropic" if settings.get("provider") == "anthropic" else "openai"
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0", "host.docker.internal") or re.match(r"(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.", host) or host.endswith(".local"):
        return "local"
    return next((v for k, v in HOSTS.items() if host == k or host.endswith("." + k)), "other")


# ================================================================ 存取
def _path() -> Path:
    return LIBRARY / "_prices.json"


def load() -> dict:
    """自带的价格打底，读到过的盖在上面。只读。"""
    base, mine = library.read_cached(BASE, {}), library.read_cached(_path(), {})
    return {"src": {**base.get("src", {}), **mine.get("src", {})}, "fx": mine.get("fx") or base.get("fx") or {}, "tries": mine.get("tries", {}), "log": mine.get("log", [])}


def key(model: str) -> str:
    """同一个模型的不同写法：claude-sonnet-5.6 = anthropic/claude-sonnet-5-6 = models/…"""
    return model.lower().strip().split("/")[-1].replace(".", "-")


def _names(model: str) -> list[str]:
    k = key(model)
    out = [k]
    for rx in (r"-latest$", r"-20\d{6}$", r"-20\d\d-\d\d-\d\d$", r"-(0[1-9]|1[0-2])[0-3]\d$", r"-preview$"):      # 带日期的版本：没有单独的价就用不带日期的
        k = re.sub(rx, "", k)
        out.append(k)
    return list(dict.fromkeys(out))


_index: tuple = (None, {})


def _by_key(book: dict) -> dict[str, dict[str, dict]]:
    global _index
    sig = tuple((s, id(x)) for s, x in book["src"].items())
    if _index[0] != sig:
        ix: dict = {}
        for s, x in book["src"].items():
            for m, row in x.get("models", {}).items():
                where = m.split("/")[0] if s == "ref" else ""
                ix.setdefault(f"ref:{where}" if s == "ref" else s, {}).setdefault(key(m), row)
        _index = (sig, ix)
    return _index[1]


def find(src: str, model: str, mine: dict | None = None) -> tuple[dict | None, str]:
    """→ (价格, 来源)。来源：mine / official / ref / free / ''（没有）。"""
    names = _names(model)
    for n in names:
        if mine and n in mine:
            return mine[n], "mine"
    if src == "local" and re.match(r"claude-|gpt-\d|gemini-", names[0]):       # 这些没法在本机跑：是装在本机的转发程序
        src = "other"
    if src == "local" or model.lower().endswith(":free"):
        return {"in": 0.0, "out": 0.0}, "free"
    ix = _by_key(load())
    order = [(src, "official"), *([("qwen", "ref")] if src == "qwen-cn" else []), (f"ref:{'qwen' if src == 'qwen-cn' else src}", "ref")]
    if src in ("other", "openrouter"):                      # 中转站：认得出是哪个模型，但它收多少不知道
        order = [*(order[:1] if src == "openrouter" else []), *((s, "ref") for s in (*OFFICIAL, *(k for k in ix if k.startswith("ref:"))))]
    for s, kind in order:
        for n in names:
            if n in ix.get(s, {}):
                return ix[s][n], kind
    return None, ""


def is_peak(at: float) -> bool:
    """DeepSeek 的高峰：UTC 周一到周五 1–4 点、6–10 点。中国法定节假日没有算进来。"""
    t = datetime.fromtimestamp(at, timezone.utc)
    return t.weekday() < 5 and (1 <= t.hour < 4 or 6 <= t.hour < 10)


def unit(row: dict, prompt: int = 0, at: float | None = None, think: bool = True) -> list[float]:
    """这次请求的单价 [输入, 读缓存, 写缓存, 输出]。think：这次有没有思考（有的模型不思考时输出便宜）。"""
    i, o, c, w, plain = row["in"], row["out"], row.get("cached"), row.get("written"), row.get("plain")
    for n, *tier in row.get("over", []):
        if prompt > n:
            i, o, c, w, plain = (*tier, None)[:5]
    if plain is not None and not think:
        o = plain
    if row.get("peak") and at and is_peak(at):
        i, o, c = row["peak"]
    return [i, i if c is None else c, i if w is None else w, o]


def cost(use: dict, p: list[float]) -> float:
    return round((use["in"] * p[0] + use["cached"] * p[1] + use["written"] * p[2] + use["out"] * p[3]) / 1e6, 8)


# ================================================================ 更新
def _get(url: str) -> str:
    """先按系统的网络设置（代理），不通再直接连。"""
    err = None
    for opener in (urllib.request.build_opener(), urllib.request.build_opener(urllib.request.ProxyHandler({}))):
        try:
            with opener.open(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Lecta)", "Accept": "text/html, */*;q=0.8"}), timeout=20) as r:
                return r.read(16_000_000).decode("utf-8", "replace")
        except OSError as e:
            err = e
    raise err


def check(new: dict, old: dict) -> None:
    """读出来的像不像真的价格。网页改版时宁可留着旧的。"""
    if not new:
        raise ValueError("网页上没有找到价格表")
    if any(not 0 <= v <= 1000 for r in new.values() for v in (r["in"], r["out"], r.get("cached") or 0)):
        raise ValueError("读到的价格不像真的")
    both = [k for k in new if k in old and old[k]["in"]]
    if old and len(new) < len(old) / 3:
        raise ValueError(f"只读到 {len(new)} 个模型，之前有 {len(old)} 个")
    odd = [k for k in both if not .2 <= new[k]["in"] / old[k]["in"] <= 5]
    if len(both) >= 3 and len(odd) > len(both) / 2:
        raise ValueError("一半以上的价格和上次差五倍以上")


def _why(e: Exception) -> str:
    if isinstance(e, ValueError):
        return str(e)
    if isinstance(e, OSError):
        return f"连不上（{getattr(e, 'code', None) or type(getattr(e, 'reason', e)).__name__}）"
    return "网页改版了，读不出价格"


def wanted(seen=()) -> list[str]:
    """要更新哪些：官网全都要；OpenRouter 和参考价只在用得上的时候才去读。"""
    extra = {"openrouter"} if any(s == "openrouter" for s, _ in seen) else set()
    if any(s != "local" and find(s, m)[1] in ("", "ref") for s, m in seen):
        extra.add("ref")
    return [*OFFICIAL, *sorted(extra)]


def refresh(seen=(), get=_get) -> dict:
    """读一遍官网并保存。→ {来源: 错误或 ''}。一家失败不影响别家。"""
    todo, now = wanted(seen), time.time()
    pages: dict[str, object] = {}

    def fetch(url):
        try:
            pages[url] = get(url)
        except Exception as e:  # noqa: BLE001 —— 什么错都只影响这一家
            pages[url] = e

    urls = list(dict.fromkeys([SOURCES[s][2] for s in todo] + [FX]))
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(fetch, urls))
    book, errors, got, log = load(), {}, {}, []
    for s in todo:
        page = pages[SOURCES[s][2]]
        try:
            if isinstance(page, Exception):
                raise page
            new, old = SOURCES[s][3](page), book["src"].get(s, {}).get("models", {})
            check(new, old if s != "ref" else {})
            got[s] = {"at": now, "models": new}
            if s != "ref":
                val = lambda r: [r["in"], r["out"], r.get("cached")]  # noqa: E731
                log += [{"at": now, "src": s, "model": m, "was": val(old[m]), "now": val(r)} for m, r in new.items() if m in old and val(old[m]) != val(r)]
            errors[s] = ""
        except Exception as e:  # noqa: BLE001
            errors[s] = _why(e)
    fx = None
    try:
        d = json.loads(pages[FX])
        fx = {"at": now, "date": d["date"], "rates": {"USD": 1, **{k: float(v) for k, v in d["rates"].items()}}}
    except Exception as e:  # noqa: BLE001
        errors["fx"] = _why(e if not isinstance(pages[FX], Exception) else pages[FX])
    with library._lock:
        cur = library._read(_path(), {})
        cur["src"] = {**cur.get("src", {}), **got}
        cur["tries"] = {**cur.get("tries", {}), **{s: {"at": now, "err": e} for s, e in errors.items()}}
        cur["log"] = [*log, *cur.get("log", [])][:80]
        if fx:
            cur["fx"] = fx
        library.ensure_dir(LIBRARY)
        library._write(_path(), cur)
    return errors


def busy() -> bool:
    return _busy.is_set()


def refresh_later(seen=()) -> None:
    """在后台更新；已经在更新就不重复。"""
    with _lock:
        if _busy.is_set():
            return
        _busy.set()

    def run():
        try:
            refresh(seen)
        except Exception as e:  # noqa: BLE001 —— 更新价格失败不该影响任何功能
            print("更新价格失败：", e)
        finally:
            _busy.clear()

    threading.Thread(target=run, daemon=True, name="lecta-prices").start()


def stale(seen=()) -> bool:
    book, now = load(), time.time()
    return any(now - book["src"].get(s, {}).get("at", 0) > STALE and now - book["tries"].get(s, {}).get("at", 0) > RETRY for s in wanted(seen))


def auto(seen=()) -> None:
    if AUTO and stale(seen):
        refresh_later(seen)


def public(mine: dict | None = None) -> dict:
    """给页面看的：每家的状态、每个模型的价、最近的变化。"""
    book = load()
    out = []
    for s in SOURCES:
        x, t = book["src"].get(s, {}), book["tries"].get(s, {})
        if s in ("openrouter", "ref") and not x.get("models"):
            continue
        out.append({"id": s, "name": SOURCES[s][0], "url": SOURCES[s][1], "bill": SOURCES[s][4], "at": x.get("at", 0), "err": t.get("err", ""), "tried": t.get("at", 0), "n": len(x.get("models", {}))})
    models = [{"src": s, "id": m, **r} for s in OFFICIAL for m, r in book["src"].get(s, {}).get("models", {}).items()]
    return {"busy": busy(), "sources": out, "models": models, "log": book["log"][:20], "fx": book["fx"], "mine": mine or {}}
