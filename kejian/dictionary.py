"""划词查词：通过有道词典查中文释义与英式音标（浏览器直接请求会被跨域拦截，所以由本地服务转发）。
另有一份离线小词典（library/_dict.json），手机没网时用：从开源词典 ECDICT 里挑出课件里出现过的词和常用词。"""
import csv
import json
import re
import urllib.parse
import urllib.request

from . import library

_UA = {"User-Agent": "Mozilla/5.0"}
_cache: dict[str, dict] = {}


def _strings(x) -> list[str]:
    if isinstance(x, str):
        return [x]
    if isinstance(x, list):
        parts = [v if isinstance(v, str) else v.get("#text", "") for v in x if isinstance(v, (str, dict))]
        s = "".join(parts).strip()
        return [s] if s else []
    return []


def lookup(q: str) -> dict:
    q = q.strip()[:80]
    key = q.lower()
    if key in _cache:
        return _cache[key]
    url = "https://dict.youdao.com/jsonapi?q=" + urllib.parse.quote(q)
    with urllib.request.urlopen(urllib.request.Request(url, headers=_UA), timeout=8) as r:
        d = json.loads(r.read().decode("utf-8"))
    res = {"word": q, "uk": "", "us": "", "zh": [], "web": [], "en": [], "ce": [], "ex": []}
    try:
        w = d["ec"]["word"][0]
        res["uk"], res["us"] = w.get("ukphone", ""), w.get("usphone", "")
        rp = w.get("return-phrase", {}).get("l", {}).get("i")
        if isinstance(rp, str):
            res["word"] = rp
        for tr in w.get("trs", []):
            for t in tr.get("tr", []):
                res["zh"] += _strings(t.get("l", {}).get("i"))
    except (KeyError, IndexError, TypeError):
        pass
    try:
        res["web"] = [t["value"] for t in d["web_trans"]["web-translation"][0]["trans"][:4] if t.get("value")]
    except (KeyError, IndexError, TypeError):
        pass
    try:
        for tr in d["ee"]["word"]["trs"][:3]:
            pos = tr.get("pos", "").strip(" .:")
            pos = "" if pos == "abstract" else pos
            for t in tr.get("tr", [])[:1]:
                s = _strings(t.get("l", {}).get("i"))
                if s:
                    res["en"].append((pos + ". " if pos else "") + s[0])
    except (KeyError, IndexError, TypeError):
        pass
    # 中文 → 英文（输入的是中文词）
    try:
        w = d["ce"]["word"][0]
        for tr in w.get("trs", [])[:4]:
            for t in tr.get("tr", [])[:1]:
                s = "".join(_strings(t.get("l", {}).get("i"))).strip()
                if s:
                    res["ce"].append(s)
        rp = w.get("return-phrase", {}).get("l", {}).get("i")
        if isinstance(rp, str):
            res["word"] = rp
    except (KeyError, IndexError, TypeError):
        pass
    # 双语例句：[原文, 译文]
    try:
        for x in (d.get("blng_sents_part") or {}).get("sentence-pair", [])[:3]:
            a, b = _plain(x.get("sentence-eng") or x.get("sentence", "")), _plain(x.get("sentence-translation", ""))
            if a:
                res["ex"].append([a, b])
    except (AttributeError, TypeError):
        pass
    _cache[key] = res
    return res


def _plain(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", str(s or ""))).strip()


# ---------------------------------------------------------------- 整句翻译（论文划句）
_tcache: dict[str, dict] = {}


def _youdao_fanyi(q: str) -> str:
    url = "https://dict.youdao.com/jsonapi_s?doctype=json&jsonversion=4&le=en&q=" + urllib.parse.quote(q)
    with urllib.request.urlopen(urllib.request.Request(url, headers=_UA), timeout=10) as r:
        d = json.loads(r.read().decode("utf-8"))
    return ((d.get("fanyi") or {}).get("tran") or "").strip()


def _mymemory(q: str) -> str:
    pair = "zh-CN|en" if _cjk(q) else "en|zh-CN"
    out = []
    # MyMemory 每次最多 500 字符：按句子切开
    parts, cur = [], ""
    for s in re.split(r"(?<=[.!?;])\s+", q):
        if len(cur) + len(s) > 480 and cur:
            parts.append(cur)
            cur = ""
        cur = (cur + " " + s).strip()
    if cur:
        parts.append(cur)
    for p in parts[:8]:
        url = f"https://api.mymemory.translated.net/get?langpair={pair}&q=" + urllib.parse.quote(p[:500])
        with urllib.request.urlopen(urllib.request.Request(url, headers=_UA), timeout=10) as r:
            d = json.loads(r.read().decode("utf-8"))
        out.append((d.get("responseData") or {}).get("translatedText") or "")
    return "".join(out).strip()


def _cjk(q: str) -> bool:
    return bool(re.search(r"[一-鿿]", q))


def translate(q: str) -> dict:
    """英文句子 / 段落 → 中文（输入是中文时译成英文）。先用有道，失败再用 MyMemory。"""
    q = re.sub(r"\s+", " ", q or "").strip()[:3000]
    if not q:
        raise ValueError("empty")
    if q in _tcache:
        return _tcache[q]
    for name, fn in (("有道翻译", _youdao_fanyi), ("MyMemory", _mymemory)):
        try:
            t = fn(q)
        except Exception:  # noqa: BLE001
            continue
        if t and t.lower() != q.lower():
            res = {"text": t, "by": name, "to": "en" if _cjk(q) else "zh"}
            _tcache[q] = res
            return res
    raise RuntimeError("翻译服务暂时连不上，请检查网络")


# ---------------------------------------------------------------- 离线小词典
_IPA = str.maketrans({"'": "ˈ", ",": "ˌ", ":": "ː", "ә": "ə", ".": ""})      # ECDICT 的音标用了相近的普通字符
COMMON = 15000            # 词频排在前面这么多的词，课件里没出现过也收


def _mini_file():
    return library.LIBRARY / "_dict.json"


def mini() -> dict:
    return library._read(_mini_file(), {})


def course_words() -> set[str]:
    """课件、论文的原文和单词本里出现过的英文词（小写）。"""
    out = set()
    for d in library.LIBRARY.iterdir():
        for x in library._read(d / "words.json", []) if (d / "words.json").is_file() else []:
            out.update(w.lower() for w in re.findall(r"[A-Za-z][A-Za-z'-]+", json.dumps(x)))
    for v in library._read(library.LIBRARY / "_vocab.json", {}).get("words", []):
        out.add(str(v.get("w") or "").lower())
    return out


def build_mini(csv_file) -> dict:
    """从 ECDICT 的 ecdict.csv 做一份小词典。返回 {"words": 收了几个词, "bytes": 大小}。"""
    want, out = course_words(), {}

    def rank(r):
        n = [int(r[k]) for k in ("bnc", "frq") if (r.get(k) or "").isdigit() and int(r[k])]
        return min(n) if n else 10 ** 9

    with open(csv_file, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            w, zh = (r.get("word") or "").strip(), (r.get("translation") or "").strip()
            if not w or not zh or (w.lower() not in want and rank(r) > COMMON):
                continue
            lines = [x.strip() for x in zh.replace("\\n", "\n").split("\n") if x.strip() and not x.startswith("[网络]")]
            if lines and (w.lower() not in out or w == w.lower()):
                out[w.lower()] = [(r.get("phonetic") or "").strip().translate(_IPA), [x[:90] for x in lines[:4]]]
    if not out:
        raise ValueError("这个文件里没有找到词条。需要 ECDICT 的 ecdict.csv")
    library._write(_mini_file(), out)
    return {"words": len(out), "bytes": _mini_file().stat().st_size}
