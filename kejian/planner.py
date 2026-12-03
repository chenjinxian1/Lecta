"""课程计划（course planner / syllabus）：读课程计划，让 AI 给这门课的课件排顺序、编号、起名。

流程：上传课程计划（PDF / Word / Excel / 文本，或者直接粘贴文字）→ 存成纯文本
→ 把计划和这门课的课件清单交给 AI → AI 回复每份课件的顺序、编号和名称
→ 网页里先预览、可以手改 → 确认后写进各课件的 deck.json（order / unit / title）。

library/_planners/<课程ID>.json   {"name": 原文件名, "text": 提取出的文字, "at": 时间}
deck.json 里新增：
    "order"       在课程里的顺序（1, 2, 3…；没对上计划的课件没有这个字段，排在后面）
    "unit"        对应计划里的哪一周 / 哪一讲，例如 "Week 3"
    "orig_title"  第一次被改名前的标题（可以改回去）
"""
import json
import re
import time
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from . import library, manual, userdata
from .config import LIBRARY

MAX_TEXT = 60000          # 计划正文最多保留这么多字
EXTS = (".pdf", ".docx", ".xlsx", ".txt", ".md", ".csv")


class PlannerError(ValueError):
    pass


# ================================================================ 读文件
def _docx_text(p: Path) -> str:
    W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(p) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    body = root.find(f"{W}body")
    out = []

    def para(el):
        return "".join(t.text or "" for t in el.iter(f"{W}t")).strip()

    for el in (body if body is not None else []):
        if el.tag == f"{W}p":
            out.append(para(el))
        elif el.tag == f"{W}tbl":
            for tr in el.iter(f"{W}tr"):
                cells = [" ".join(x for x in (para(p) for p in tc.iter(f"{W}p")) if x) for tc in tr.iter(f"{W}tc")]
                if any(cells):
                    out.append(" | ".join(cells))
    return "\n".join(out)


def _xlsx_text(p: Path) -> str:
    S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    out = []
    with zipfile.ZipFile(p) as z:
        names = z.namelist()
        shared = []
        if "xl/sharedStrings.xml" in names:
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(f"{S}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{S}t")))
        sheets = sorted((n for n in names if re.match(r"xl/worksheets/sheet\d+\.xml$", n)),
                        key=lambda n: int(re.search(r"(\d+)\.xml$", n).group(1)))
        for n in sheets:
            for row in ET.fromstring(z.read(n)).iter(f"{S}row"):
                cells = []
                for c in row.iter(f"{S}c"):
                    t, v = c.get("t"), c.find(f"{S}v")
                    if t == "s" and v is not None and v.text and v.text.isdigit() and int(v.text) < len(shared):
                        cells.append(shared[int(v.text)])
                    elif t == "inlineStr":
                        cells.append("".join(x.text or "" for x in c.iter(f"{S}t")))
                    elif v is not None and v.text:
                        cells.append(v.text)
                cells = [x.strip() for x in cells if x and x.strip()]
                if cells:
                    out.append(" | ".join(cells))
    return "\n".join(out)


def _plain(p: Path) -> str:
    raw = p.read_bytes()
    for enc in ("utf-8-sig", "gb18030"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return raw.decode("utf-8", errors="replace")


def extract_text(path, name: str = "") -> str:
    """把课程计划文件变成纯文本。"""
    p = Path(path)
    ext = Path(name or p.name).suffix.lower()
    try:
        if ext == ".pdf":
            import fitz
            with fitz.open(p) as doc:
                text = "\n".join(pg.get_text("text") for pg in doc)
        elif ext == ".docx":
            text = _docx_text(p)
        elif ext == ".xlsx":
            text = _xlsx_text(p)
        elif ext in (".txt", ".md", ".csv"):
            text = _plain(p)
        else:
            raise PlannerError("课程计划支持 PDF、Word（.docx）、Excel（.xlsx）或文本文件；也可以直接粘贴文字")
    except PlannerError:
        raise
    except Exception as e:  # noqa: BLE001  坏文件、加密 PDF…
        raise PlannerError(f"读不出这个文件：{e}") from e
    text = re.sub(r"[ \t ]+", " ", text)
    text = re.sub(r"\n\s*\n\s*\n+", "\n\n", text).strip()
    if len(text) < 20:
        raise PlannerError("这个文件里几乎没有文字（可能是扫描件）。可以把课程安排复制成文字粘贴进来")
    return text


# ================================================================ 存取
def _path(cid: str) -> Path:
    d = LIBRARY / "_planners"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{cid}.json"


def load(cid: str) -> dict:
    return library._read(LIBRARY / "_planners" / f"{cid}.json", {})


def save(cid: str, text: str, name: str = "") -> dict:
    userdata.get_course(cid)
    text = (text or "").strip()
    if len(text) < 20:
        raise PlannerError("课程计划太短了，请上传文件或粘贴完整的课程安排")
    obj = {"name": (name or "粘贴的文字")[:200], "text": text[:MAX_TEXT], "at": time.time()}
    with library._lock:
        library._write(_path(cid), obj)
    return info(cid)


def remove(cid: str):
    p = LIBRARY / "_planners" / f"{cid}.json"
    if p.is_file():
        p.unlink()


def info(cid: str) -> dict:
    pl = load(cid)
    if not pl:
        return {}
    return {"name": pl.get("name", ""), "chars": len(pl.get("text", "")), "at": pl.get("at", 0),
            "preview": pl.get("text", "")[:400]}


# ================================================================ 给 AI 的提示词
def course_decks(cid: str) -> list[dict]:
    return [d for d in library.list_decks() if d.get("course") == cid and not d["example"]]


def _deck_brief(d: dict) -> str:
    deck = library._read(library.deck_dir(d["id"]) / "deck.json", {})
    pages = deck.get("pages", [])
    titles = [p.get("title", "").strip() for p in pages if p.get("title", "").strip()]
    seen, uniq = set(), []
    for t in titles:
        if t not in seen:
            seen.add(t)
            uniq.append(t)
    first = re.sub(r"\s+", " ", (pages[0].get("text") or "") if pages else "").strip()[:300]
    lines = [f"- id: {d['id']}",
             f"  当前名称: {deck.get('orig_title') or d['title']}",
             f"  原文件名: {d.get('source') or '-'}",
             f"  页数: {d['pages']}",
             f"  第 1 页文字: {first or '（无）'}",
             f"  各页标题: {' / '.join(uniq[:14]) or '（无）'}"]
    return "\n".join(lines)


_FORMAT = """请严格按下面的格式输出：只输出一个 ```json 代码块，代码块外不要写任何文字。

```json
{
  "decks": [
    {
      "id": "课件 id，照抄上面清单里的",
      "order": 1,
      "label": "编号，例如 Lecture 1 / Week 2 / Topic 3 / Tutorial 4",
      "name": "这一讲的主题名",
      "week": "对应课程计划里的哪一周或哪个日期，没有就写空字符串",
      "why": "一句话说明为什么这样对应（例如：标题和第 3 周主题都是 Elasticity）"
    }
  ]
}
```"""


def build_prompt(cid: str, language: str = "zh") -> str:
    course = userdata.get_course(cid)
    pl = load(cid)
    if not pl:
        raise PlannerError("这门课还没有上传课程计划")
    decks = course_decks(cid)
    if not decks:
        raise PlannerError("这门课里还没有课件，先导入课件再排序")
    lang = ("label 和 name 用课程计划里的写法（通常是英文，例如 Lecture 3 · Price Elasticity of Demand）；why 用简体中文"
            if language != "en" else "Write label, name and why in English, using the planner's own wording for topics.")
    out = [
        f"你是大学课程助理。下面是课程《{course['name']}》{('（' + course['code'] + '）') if course.get('code') else ''}的课程计划（course planner / syllabus），"
        "以及学生已经导入的这门课的全部课件。课件的文件名往往很乱（比如 \"slides_final(2).pdf\"），顺序也不对。",
        "",
        "请你：",
        "1. 读懂课程计划里每一周 / 每一讲的安排和主题。",
        "2. 根据每份课件的文件名、页面文字和各页标题，判断它对应计划里的哪一讲。",
        "3. 按课程计划的顺序给每份课件一个 order（从 1 开始连续编号，不能重复），并给出编号 label 和主题名 name。",
        "4. 计划里对不上的课件（比如补充材料、复习课、作业讲解）也要列出来：放在最后，label 写它的类型（例如 Revision、Tutorial、Extra），name 写它的内容。",
        "5. 每份课件都必须出现一次，id 照抄，不要编造清单里没有的 id。",
        f"6. {lang}。",
        "",
        "===== 课程计划 =====",
        pl["text"],
        "",
        f"===== 这门课的课件（{len(decks)} 份） =====",
        "\n".join(_deck_brief(d) for d in decks),
        "",
        _FORMAT,
    ]
    return "\n".join(out)


# ================================================================ 解析回复 → 预览
def _clean(s, n=120) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()[:n]


def make_title(label: str, name: str) -> str:
    label, name = _clean(label, 40), _clean(name, 150)
    if label and name and name.lower().startswith(label.lower()):
        return name
    return " · ".join(x for x in (label, name) if x)


def parse_reply(cid: str, text: str) -> dict:
    """返回预览：{"items": [{id, old, title, label, name, week, why, order}], "unmatched": [没对上的 id]}"""
    decks = {d["id"]: d for d in course_decks(cid)}
    if not decks:
        raise PlannerError("这门课里没有课件")
    objs = []
    for chunk in manual._candidates(text or ""):
        try:
            data = json.loads(chunk.strip())
        except ValueError:
            data = None
        if isinstance(data, dict):
            data = data.get("decks") or data.get("lectures") or data.get("items") or []
        if isinstance(data, list):
            objs += [x for x in data if isinstance(x, dict)]
        else:
            objs += [x for x in manual._objects(chunk) if isinstance(x, dict) and "id" in x]
    items, seen = [], set()
    for o in objs:
        did = str(o.get("id", "")).strip()
        if did not in decks or did in seen:
            continue
        seen.add(did)
        try:
            order = float(o.get("order"))
        except (TypeError, ValueError):
            order = None
        label, name = _clean(o.get("label"), 40), _clean(o.get("name") or o.get("title"), 150)
        deck = library._read(library.deck_dir(did) / "deck.json", {})
        items.append({"id": did, "old": deck.get("title", did), "label": label, "name": name,
                      "title": make_title(label, name) or deck.get("title", did),
                      "week": _clean(o.get("week"), 40), "why": _clean(o.get("why"), 200), "order": order})
    if not items:
        raise PlannerError("没有在回复里找到课件顺序。请确认复制了 AI 的完整回复（包括 ```json 代码块）")
    # 没给 order 的排在最后；再重新编成 1, 2, 3…
    items.sort(key=lambda x: (x["order"] is None, x["order"] if x["order"] is not None else 0))
    for i, x in enumerate(items, 1):
        x["order"] = i
    missing = [d for d in decks if d not in seen]
    for did in missing:
        deck = library._read(library.deck_dir(did) / "deck.json", {})
        items.append({"id": did, "old": deck.get("title", did), "label": "", "name": "", "title": deck.get("title", did),
                      "week": "", "why": "AI 没有给这份课件排序，保持原名，放在最后", "order": len(items) + 1})
    return {"items": items, "unmatched": missing}


def apply(cid: str, items: list) -> dict:
    """把（可能手改过的）预览写进各课件：顺序、周次、标题。"""
    decks = {d["id"] for d in course_decks(cid)}
    rows = []
    for x in items or []:
        if not isinstance(x, dict) or x.get("id") not in decks:
            continue
        try:
            order = int(x.get("order"))
        except (TypeError, ValueError):
            order = None
        rows.append((x["id"], order, _clean(x.get("title"), 200), _clean(x.get("week"), 40)))
    if not rows:
        raise PlannerError("没有可以保存的课件")
    rows.sort(key=lambda r: (r[1] is None, r[1] or 0))
    with library._lock:
        for i, (did, order, title, week) in enumerate(rows, 1):
            p = library.deck_dir(did) / "deck.json"
            deck = library._read(p, {})
            if title and title != deck.get("title"):
                deck.setdefault("orig_title", deck.get("title", ""))
                deck["title"] = title
            deck["order"] = i
            if week:
                deck["unit"] = week
            else:
                deck.pop("unit", None)
            library._write(p, deck)
    return {"ok": True, "count": len(rows)}


def reset(cid: str) -> dict:
    """撤销排序和改名：恢复原来的标题，去掉顺序。"""
    n = 0
    with library._lock:
        for d in course_decks(cid):
            p = library.deck_dir(d["id"]) / "deck.json"
            deck = library._read(p, {})
            if "order" in deck or "orig_title" in deck:
                if deck.get("orig_title"):
                    deck["title"] = deck["orig_title"]
                for k in ("order", "unit", "orig_title"):
                    deck.pop(k, None)
                library._write(p, deck)
                n += 1
    return {"ok": True, "count": n}
