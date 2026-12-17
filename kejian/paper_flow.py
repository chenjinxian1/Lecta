"""把一节论文重新排版成可以换行的正文：屏幕多宽，行就多宽，不再受双栏里那一栏的限制。

普通文字用 words.json 里的单词（所以查词、高亮、批注仍按原来的坐标保存）；行内公式、上下标是从页面图片上
裁下来的小图，跟在文字中间；单独成行的公式、代码、图表是整块的图。文字层有问题的论文不做，网页退回原版截图。

每节的 flow 是一串：
  {"k": "p", "p": 段落号, "r": 文字}      正文；同一段被公式隔开时会有几块
  {"k": "h", "r": 文字}                   三级及更小的标题
  {"k": "title" | "auth", "r": 文字}      论文开头的题目 / 作者
  {"k": "eq", "page", "rect"}             单独成行的公式、代码
  {"k": "fig", "i": strips 里的序号, "page", "rect": 图本身, "r": 图注文字}
  {"k": "note", "r": 文字}                脚注，放在这一节最后
文字 r = [{"n": 页码, "t": [...]}]，t 里每一项：
  12            第 12 个单词
  [12, "bi", 2, "up"]  后 2 个字符是上标（负数是前几个，"dn" 是下标）
  [12, "bi"]    带样式：b 粗体，i 斜体；j 行末断词，去掉连字符和下一个词连起来；k 连字符保留、后面不空格
  {"m": [x0, y0, x1, y1, 基线], "w": [12, 13]}    公式小图，和它盖住的单词
"""
import re
import statistics

_MATH = re.compile(r"CMMI|CMSY|CMEX|CMBSY|CMMIB|MSBM|MSAM|EUFM|EUSM|RSFS|LMMath|LMSY|LMMI|LMEX|Math|Symbol|MTMI|MTSY|MTEX|txsy|txmi|txex|pxsy|pxmi|rtxmi|wasy|stmary|bbm|dsrom|BBOLD", re.I)
_CM = re.compile(r"^(?:[A-Z]{6}\+)?(?:CM|SF|LM)(?:R|BX|TI|SL|CSC|Roman|B|X)", re.I)
_MONO = re.compile(r"CMTT|Courier|Mono|Consol|Typewriter|SFTT|txtt|Menlo", re.I)
_BOLD = re.compile(r"bold|medi|black|heavy|CMBX|LMRoman\d+-Bold", re.I)
_ITAL = re.compile(r"ital|obli|CMTI|CMSL", re.I)


_EQNO = re.compile(r"\(\s*(?:(?:[A-Z]\.?)?\d{1,3}(?:\.\d{1,3})?\s*[a-z]?|[A-Z])\s*\)")          # 公式编号：(1)、(3a)、(A.2)、(A)
_PROSE = re.compile(r"(?:[a-z]{4,} ){3}")           # 连着三个普通单词：是句子，不是公式


def _odd(text: str) -> bool:
    return any(ord(c) < 32 or c == "\ufffd" or 0xE000 <= ord(c) <= 0xF8FF for c in text)


def roman(n: int) -> str:
    out = ""
    for v, r in ((50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        out, n = out + r * (n // v), n % v
    return out


def mention(fig: str) -> re.Pattern:
    """正文里提到某张图表的写法："3" → Figure 3 / Figs. 2 and 3，"T4" → Table 4 / Table IV。"""
    num = fig.lstrip("T")
    word, one = ("tab(?:le|s?\\.)", rf"(?:{num}(?!\d)|{roman(int(num))}(?!\w))") if fig[:1] == "T" else ("fig(?:ure|s?\\.)", rf"{num}(?!\d)")
    return re.compile(rf"\b{word}s?\s*(?:[\dIVXL]+\s*(?:,|and|&|-|–)\s*)*{one}", re.I)


class VLine:
    """屏幕上看到的一行：PDF 里可能是好几个 line（公式尤其碎）。"""

    def __init__(self, ln, para):
        self.page, self.para, self.lines = ln.page, para, [ln]
        self.x0, self.y0, self.x1, self.y1 = ln.x0, ln.y0, ln.x1, ln.y1

    def put(self, ln):
        self.lines.append(ln)
        self.x0, self.y0, self.x1, self.y1 = min(self.x0, ln.x0), min(self.y0, ln.y0), max(self.x1, ln.x1), max(self.y1, ln.y1)


class Builder:
    def __init__(self, doc, words: list, body: float, pages: list):
        self.doc, self.words, self.body = doc, words, body
        fonts: dict[str, int] = {}
        for lines in pages:
            for ln in lines:
                for s in ln.spans:
                    fonts[s["font"]] = fonts.get(s["font"], 0) + len(s["text"])
        self.main = max(fonts, key=fonts.get) if fonts else ""
        self.cm = bool(_CM.match(self.main))
        self.vocab = {re.sub(r"[^\w-]", "", w[4]).lower() for p in words for w in p}
        self.heads = {w[:w.index("-") + 1] for w in self.vocab if "-" in w[1:-1]}
        self.ink: dict = {}
        self.pages = pages
        self.used: set = set()

    # ---------------------------------------------------------------- 一行里的信息
    def is_math(self, s) -> bool:
        f = s["font"]
        return bool(_MATH.search(f)) or _odd(s["text"]) or (not self.cm and bool(_CM.match(f)))

    def group(self, lines: list, owner: dict) -> list[VLine]:
        """PDF 的 line → 屏幕上的一行。按基线分：求和号这类又高又碎的公式片段，挂到基线最近的那一行上。"""
        vs: list[VLine] = []
        loose = []
        for ln in sorted(lines, key=lambda a: a.y0):
            text = [s for s in ln.spans if s["text"].strip() and not self.is_math(s) and s["size"] > ln.size * .85]
            solid = text and sum(len(s["text"].strip()) for s in text) > 1 and (ln.size > self.body * .78 or len(ln.text) > 12)
            big = text if solid else ([s for s in ln.spans if s["text"].strip() and "EX" not in s["font"]] or ln.spans)
            base = self.baseline(big)
            if not solid:
                loose.append((base, ln))
                continue
            v = next((v for v in vs if v.page == ln.page and abs(v.base - base) < 2.5), None)
            if v:
                v.put(ln)
            else:
                v = VLine(ln, 0)
                v.base = base
                vs.append(v)
            v.para = v.para or owner.get(id(ln), 0)
        # 碎片一块一块挂上去，每次挑最贴合的一对；都挂不上就自己开一行，别的碎片再往它上面挂
        loose.sort(key=lambda a: (a[1].page, a[1].x0))
        while loose:
            best = None
            for k, (base, ln) in enumerate(loose):
                for v in vs:
                    off = abs(v.base - base)
                    if v.page != ln.page or off >= .75 * self.body:
                        continue
                    gap = min(max(0, o.x0 - ln.x1, ln.x0 - o.x1) for o in v.lines)
                    over = max(min(o.x1, ln.x1) - max(o.x0, ln.x0) for o in v.lines)
                    if gap >= (1.5 if off > 2.5 else 8) * self.body or off > 2.5 and over > self.body:          # 这一行的这个位置已经有字了
                        continue
                    score = (off > 2.5, off + gap)
                    if best is None or score < best[0]:
                        best = score, k, v
            if best:
                ln = loose.pop(best[1])[1]
                best[2].put(ln)
                best[2].para = best[2].para or owner.get(id(ln), 0)
            else:
                k = max(range(len(loose)), key=lambda i: loose[i][1].x1 - loose[i][1].x0)
                base, ln = loose.pop(k)
                v = VLine(ln, owner.get(id(ln), 0))
                v.base = base
                vs.append(v)
        vs.sort(key=lambda v: v.base)
        for v in vs:
            v.lines.sort(key=lambda a: a.x0)
            self.measure(v)
        return vs

    @staticmethod
    def baseline(spans: list) -> float:
        """字最多的那条基线（上标、空白不算数）。大求和号的原点在顶上，往下推到基线。"""
        tally: dict[float, int] = {}
        top = max(s["size"] for s in spans)
        for s in spans:
            if s["size"] >= top * .85:
                y = round(s["origin"][1] + (.75 * s["size"] if "EX" in s["font"] else 0), 1)
                tally[y] = tally.get(y, 0) + len(s["text"].strip())
        return max(tally, key=tally.get)

    @staticmethod
    def extent(s: dict) -> tuple[float, float]:
        """一段公式字形大概的上下边：PDF 给的框往往比字高很多，会带进上下行的笔画。"""
        y, z = s["origin"][1], s["size"]
        return (y - .08 * z, y + 1.25 * z) if "EX" in s["font"] else (y - .77 * z, y + .27 * z)

    def measure(self, v: VLine):
        spans = [s for ln in v.lines for s in ln.spans if s["text"].strip()]
        v.spans = spans
        chars = sum(len(s["text"].strip()) for s in spans) or 1
        v.math = sum(len(s["text"].strip()) for s in spans if self.is_math(s) or s["size"] < self.body * .78 and not _MONO.search(s["font"]) and not re.search(r"[A-Za-z]{4}", s["text"])) / chars
        v.mono = sum(len(s["text"].strip()) for s in spans if _MONO.search(s["font"])) / chars
        v.bold = sum(len(s["text"].strip()) for s in spans if s["flags"] & 16 or _BOLD.search(s["font"])) / chars
        plain = [s for s in spans if not self.is_math(s)] or spans
        v.size = max(plain, key=lambda s: len(s["text"]))["size"]
        v.text = " ".join(ln.text for ln in v.lines)
        v.words = []

    def take_words(self, vs: list):
        """把单词分给各行；每个词只用一次。"""
        for page in {v.page for v in vs}:
            mine = [v for v in vs if v.page == page]
            for i, w in enumerate(self.words[page - 1]):
                if (page, i) in self.used:
                    continue
                best, at = .5, None
                for v in mine:
                    if w[0] > v.x1 + 1 or w[2] < v.x0 - 1 or w[1] > v.y1 + 1 or w[3] < v.y0 - 1:
                        continue
                    for s in v.spans:
                        x0, y0, x1, y1 = s["bbox"]
                        if min(x1, w[2]) - max(x0, w[0]) <= .2 * min(x1 - x0, w[2] - w[0]):
                            continue
                        o = (min(y1, w[3]) - max(y0, w[1])) / max(max(y1, w[3]) - min(y0, w[1]), .1)
                        if o > best:
                            best, at = o, v
                if at:
                    self.used.add((page, i))
                    at.words.append(i)
        for v in vs:
            v.words.sort(key=lambda i: self.words[v.page - 1][i][0])

    def trim(self, page: int, r: list) -> list:
        """上下裁到有墨迹的地方。"""
        if page not in self.ink:
            from .importer import _fitz
            pm = self.doc[page - 1].get_pixmap(dpi=144, colorspace=_fitz().csGRAY, alpha=False)
            self.ink[page] = (pm.width, pm.height, pm.stride, pm.samples)
        w, h, st, buf = self.ink[page]
        x0, x1 = max(0, int(r[0] * 2)), min(w, int(r[2] * 2) + 1)
        y0, y1 = max(0, int(r[1] * 2)), min(h, int(r[3] * 2) + 1)
        rows = [y for y in range(y0, y1) if x1 > x0 and min(buf[y * st + x0:y * st + x1]) < 190]
        runs: list[list[int]] = []
        for y in rows:
            if runs and y == runs[-1][1] + 1:
                runs[-1][1] = y
            else:
                runs.append([y, y])
        while len(runs) > 1 and runs[0][0] <= y0 + 1 and runs[0][1] - runs[0][0] < 7:          # 上一行、下一行伸进来的一点笔画
            runs.pop(0)
        while len(runs) > 1 and runs[-1][1] >= y1 - 2 and runs[-1][1] - runs[-1][0] < 7:
            runs.pop()
        return [r[0], max(r[1], runs[0][0] / 2 - .5), r[2], min(r[3], runs[-1][1] / 2 + 1)] if runs else r

    # ---------------------------------------------------------------- 一行 → 文字
    def tokens(self, v: VLine, near: list) -> list:
        ws, B, out = self.words[v.page - 1], self.body, []
        prev = None
        for i in v.words:
            x0, y0, x1, y1, text = ws[i][:5]
            on = [s for s in v.spans if min(s["bbox"][2], x1) - max(s["bbox"][0], x0) > .25 * min(x1 - x0, max(.5, s["bbox"][2] - s["bbox"][0]))
                  and min(s["bbox"][3], y1) - max(s["bbox"][1], y0) > 0]
            small = [s for s in on if s["size"] < v.size * .82]
            math = any(self.is_math(s) and not (s in small and re.fullmatch(r"[\w,∗*†‡§¶]+", s["text"].strip())) for s in on) or _odd(text)
            glued = prev and x0 - prev["m"][2] < .75 * B                           # 紧跟着公式的小字是公式的上下标
            sup = self.script(text.strip(), on, small, v) if small and not math and not glued else None
            if math or small and not sup:
                if prev and x0 - prev["m"][2] < .75 * B and (prev["m"][2] - prev["m"][0] < 11 * B or not math):
                    prev["m"][2] = max(prev["m"][2], x1)
                    prev["w"].append(i)
                else:
                    prev = {"m": [x0, 0, x1, 0, v.base], "w": [i]}
                    out.append(prev)
                continue
            prev = None
            main = max(on, key=lambda s: min(s["bbox"][2], x1) - max(s["bbox"][0], x0)) if on else None
            st = ""
            if main:
                st += "b" if main["flags"] & 16 or _BOLD.search(main["font"]) else ""
                st += "i" if main["flags"] & 2 or _ITAL.search(main["font"]) else ""
            out.append([i, st, *sup] if sup else [i, st] if st else i)
        for t in out:
            if isinstance(t, dict):
                m = t["m"]
                ext = [self.extent(s) for s in v.spans if s["bbox"][2] > m[0] + .3 and s["bbox"][0] < m[2] - .3] or [(m[4] - 8, m[4] + 3)]
                m[1], m[3] = min(e[0] for e in ext), max(e[1] for e in ext)
                t["m"] = [round(c, 1) for c in [*self.trim(v.page, [m[0] - .6, m[1], m[2] + .6, m[3]]), m[4]]]
        return out

    def script(self, text: str, on: list, small: list, v: VLine) -> tuple | None:
        """“Xia¹”这样的词：末尾（或开头）几个字符是上标。"""
        on = sorted((s for s in on if s["text"].strip()), key=lambda s: s["bbox"][0])
        if len(small) == len(on):
            n = len(text)
        elif all(s in small for s in on[-len(small):]):
            n = sum(len(s["text"].strip()) for s in small)
        elif all(s in small for s in on[:len(small)]):
            n = -sum(len(s["text"].strip()) for s in small)
        else:
            return None
        if abs(n) > 6 or abs(n) > len(text):
            return None
        return n, "up" if small[0]["origin"][1] < v.base - .8 else "dn"

    def runs(self, vs: list, near: list) -> list:
        """几行 → r。行末断开的单词接回去。"""
        out = []
        for k, v in enumerate(vs):
            toks = self.tokens(v, near)
            if not toks:
                continue
            last = toks[-1]
            i = last[0] if isinstance(last, list) else last
            nxt = next((n for n in vs[k + 1:] if n.words), None)
            if isinstance(i, int) and nxt:
                a, b = self.words[v.page - 1][i][4].strip(), self.words[nxt.page - 1][nxt.words[0]][4].strip()
                if re.search(r"\w[-\u2010\u00ad]$", a) and re.match(r"\w", b):
                    one, two = re.sub(r"[^\w-]", "", a[:-1] + b).lower(), re.sub(r"[^\w-]", "", a[:-1] + "-" + b).lower()
                    part = re.sub(r"[^\w-]", "", a).lower()
                    keep = not b[0].islower() or one not in self.vocab and (two in self.vocab or part in self.heads and re.sub(r"\W", "", b).lower() in self.vocab)
                    toks[-1] = [i, (last[1] if isinstance(last, list) else "") + ("k" if keep else "j")]
            if out and out[-1]["n"] == v.page:
                out[-1]["t"] += toks
            else:
                out.append({"n": v.page, "t": toks})
        return out

    # ---------------------------------------------------------------- 一节
    def section(self, parts: list, paras: list, skip: int, front: bool, strips: list, title: str = "") -> list | None:
        """parts：这一节的原文区域；paras[i]["_ls"]：各段的行。"""
        owner = {id(ln): k for k, p in enumerate(paras, 1) for ln in p["_ls"]}
        regs = []
        for part in parts:
            vs = self.group([ln for ln in part.lines if not (part is parts[0] and ln in part.lines[:skip])], owner)
            self.take_words(vs)
            regs.append((part, vs))
        every = [v for _, vs in regs for v in vs]
        if not every:
            return None
        text = " ".join(v.text for v in every)
        if sum(_odd(c) for c in text) > .03 * len(text):
            return None
        out, notes, items = [], [], []
        head_end = next((k for k, v in enumerate(every) if re.match(r"\s*abstract\b", v.text, re.I)), 0) if front else 0
        big = max((v.size for v in every[:head_end]), default=0)
        for part, vs in regs:
            body = [v for v in vs if v.size > self.body - .8]
            left = statistics.mode(round(v.x0) for v in body) if body else part.x0
            right = max((v.x1 for v in body), default=part.x1)
            W = max(right - left, 1)
            floor = max((v.base for v in body), default=0)
            for n, v in enumerate(vs):
                at = every.index(v)
                before = vs[n - 1] if n else None
                # 行内公式太长折到了下一行：上一行写满了、以公式收尾，这一行顶格接着写
                cont = before and before.x1 > right - .06 * W and before.math < .6 and v.x0 - left < .03 * W and v.base - before.base < 1.6 * self.body and self.is_math(max(before.spans, key=lambda s: s["bbox"][2]))
                if at < head_end:
                    kind = "title" if v.size > big - .5 else "auth"
                elif at == head_end and front and head_end and len(v.text) < 14:
                    continue                                                   # “Abstract”这几个字：网页有标题了
                elif v.mono > .7 or _EQNO.fullmatch(v.text.strip()) and v.x0 - left > .6 * W:
                    kind = "eq"                                                # 编号常落在分子和分母之间：它是公式的一部分，不能把公式隔断
                elif v.math > .45 and not cont and (v.x0 - left > .06 * W or v.x1 < right - .5 * W and len(v.text) < 12) and not _PROSE.search(v.text):
                    kind = "eq"
                elif not cont and not _PROSE.search(v.text) and (v.x0 - left > .015 * W and (v.math > .6 and len(v.text) > 12 or self.numbered(v)) or v.math > .85 and len(v.text) > 20 and "=" in v.text):
                    kind = "eq"                                                # 占满整栏的公式，缩进很小
                elif v.size < self.body - .8 and v.base > floor and v.page and v.y0 > self.doc[v.page - 1].rect.height * .5:
                    kind = "note"
                elif v.bold > .9 and len(v.text) < 90 and not v.text.rstrip().endswith((".", ",", ";", "-")) and v.x1 < right - .1 * W and v.x0 - left < .1 * W:
                    kind = "h"
                else:
                    kind = "p"
                items.append((kind, v, part))
        self.regroup(items)
        # 公式上下紧挨着的零碎（分子、求和的上下限）算同一块
        k = 0
        while k < len(items):
            kind, v, part = items[k]
            j = k + 1
            if kind == "eq":
                x0, y0, x1, y1 = v.x0, v.y0, v.x1, v.y1
                while j < len(items) and items[j][2] is part and (items[j][0] == "eq" or items[j][1].math > .6) and items[j][1].y0 - y1 < 1.3 * self.body:
                    o = items[j][1]
                    x0, y0, x1, y1 = min(x0, o.x0), min(y0, o.y0), max(x1, o.x1), max(y1, o.y1)
                    j += 1
                up = max([o.base + .25 * self.body for o in every if o.page == v.page and o.base < v.base and o.y1 < y1 and o not in [i[1] for i in items[k:j]] and o.x1 > x0 and o.x0 < x1] + [y0 - 6])
                dn = min([o.base - .75 * self.body for o in every if o.page == v.page and o.y0 > y0 and o.base > v.base and o not in [i[1] for i in items[k:j]] and o.x1 > x0 and o.x0 < x1] + [y1 + 6])
                own, lo, hi = {id(ln) for ln in part.lines}, min(x0, part.x0) - 3, max(x1, part.x1) + 3
                for ln in self.pages[v.page - 1]:                              # 别把旁边那一栏的字裁进来
                    if id(ln) not in own and ln.y1 > up and ln.y0 < dn:
                        lo, hi = max(lo, ln.x1 + 1) if ln.x1 < x0 else lo, min(hi, ln.x0 - 1) if ln.x0 > x1 else hi
                r = self.trim(v.page, [lo, up, hi, dn])
                out.append({"k": "eq", "p": v.para, "page": v.page, "rect": [round(c, 1) for c in r]})
                k = j
                continue
            while j < len(items) and items[j][0] == kind and kind not in ("auth",) and (kind == "title" or kind == "h" and items[j][1].page == v.page or kind in ("p", "note") and items[j][1].para == v.para) \
                    and not (kind == "p" and re.match(r"[•◦▪]|\(?[ivx]{1,4}\)\s", items[j][1].text)):
                j += 1
            vs = [i[1] for i in items[k:j]]
            r = self.runs(vs, every)
            if r:
                it = {"k": kind, "r": r}
                if kind in ("p", "h"):
                    it["p"] = v.para
                if kind == "note":
                    notes.append(it)
                elif kind == "p" and out and out[-1]["k"] == "p" and out[-1]["p"] == v.para and not re.match(r"[•◦▪]|\(?[ivx]{1,4}\)\s", v.text):
                    self._join(out[-1]["r"], r)                                # 脚注插在一段中间：前后接上
                else:
                    out.append(it)
            k = j
        norm = lambda s: re.sub(r"[\W_]+", "", s).lower()  # noqa: E731
        if title and out and out[0]["k"] == "h" and norm(every[0].text).endswith(norm(title)):
            out.pop(0)
        # 图表放在第一次提到它的那一段后面
        for i, s in enumerate(strips):
            if "fig" not in s:
                continue
            cap = self.caption(s)
            it = {"k": "fig", "i": i, "page": s["page"], "rect": self.clear(s["page"], s["img"]) if cap else s["rect"], "r": cap}
            pat = mention(s["fig"])
            para = next((k for k, p in enumerate(paras, 1) if pat.search(p["text"])), 0)
            at = max((k for k, o in enumerate(out) if para and o.get("p") == para), default=None)
            while at is not None and at + 1 < len(out) and out[at + 1]["k"] == "fig":
                at += 1
            out.insert(at + 1 if at is not None else len(out), it)
        return out + notes

    def numbered(self, v: VLine) -> bool:
        """这一行以公式编号收尾，而且编号和前面隔得很开（正文里的“见式 (1)”不会）。"""
        ss = sorted(v.spans, key=lambda s: s["bbox"][0])
        for n in (1, 2, 3):
            if len(ss) > n and _EQNO.fullmatch("".join(s["text"] for s in ss[-n:]).strip()):
                return ss[-n]["bbox"][0] - max(s["bbox"][2] for s in ss[:-n]) > .7 * self.body and "=" in v.text + "="[:v.math > .3]
        return False

    def regroup(self, items: list):
        """一组公式常有好几行，有的行字体和正文一样：挨着公式、自己也像公式的行归进去；反过来，夹在正文里的零星上下标不单独成块。"""
        near = lambda a, b: a[2] is b[2] and max(a[1].y0, b[1].y0) - min(a[1].y1, b[1].y1) < 1.3 * self.body  # noqa: E731
        for seq in (range(1, len(items)), range(len(items) - 2, -1, -1)):
            step = -1 if seq.step > 0 else 1
            for k in seq:
                kind, v, part = items[k]
                left = min(o.x0 for _, o, p in items if p is part)
                if kind == "p" and items[k + step][0] == "eq" and near(items[k], items[k + step]) and v.x0 - left > .4 * self.body \
                        and (v.math > .6 or len(v.text) < 40 and re.search(r"\b(?:otherwise|else)\b", v.text) or v.math > .25 and re.search(r"[=<>≤≥∈≈]", v.text)) and not _PROSE.search(v.text):
                    items[k] = ("eq", v, part)
        for k, (kind, v, part) in enumerate(items):
            around = [items[i] for i in (k - 1, k + 1) if 0 <= i < len(items) and near(items[k], items[i])]
            if kind == "eq" and max(s["size"] for s in v.spans) < .78 * self.body and len(v.text) < 12 and around and all(a[0] == "p" for a in around):
                items[k] = ("p", v, part)

    def _join(self, a: list, b: list):
        last = a[-1]["t"][-1]
        i = last[0] if isinstance(last, list) else last
        if isinstance(i, int):
            w, n = self.words[a[-1]["n"] - 1][i][4].strip(), b[0]["t"][0]
            n = n[0] if isinstance(n, list) else n
            if w.endswith("-") and isinstance(n, int) and self.words[b[0]["n"] - 1][n][4][:1].islower():
                a[-1]["t"][-1] = [i, (last[1] if isinstance(last, list) else "") + "j"]
        if a[-1]["n"] == b[0]["n"]:
            a[-1]["t"] += b[0]["t"]
            b = b[1:]
        a += b

    def clear(self, page: int, im: list) -> list:
        """图的上沿切到了一行字：往下让开。"""
        cut = [ln.y1 for ln in self.pages[page - 1] if ln.y0 < im[1] - 1 and im[1] < ln.y1 < im[1] + 1.5 * self.body and ln.x0 < im[2] and ln.x1 > im[0]]
        return [im[0], round(max(cut), 1), *im[2:]] if cut else im

    def caption(self, s: dict) -> list:
        """图注的文字（图的外框里、图本身以外的部分）。"""
        (x0, y0, x1, y1), im = s["rect"], s["img"]
        inside = [ln for ln in self.pages[s["page"] - 1] if x0 - 1 <= (ln.x0 + ln.x1) / 2 <= x1 + 1 and y0 - 1 <= (ln.y0 + ln.y1) / 2 <= y1 + 1
                  and not im[1] + 1 < (ln.y0 + ln.y1) / 2 < im[3] - 1]
        vs = self.group(inside, {})
        first = next((k for k, v in enumerate(vs) if re.match(r"\s*(fig|tab)", v.text, re.I)), None)
        if first is None:
            return []
        self.take_words(vs[first:])
        return self.runs(vs[first:], vs)
