"""课程资源包：把一门课（或选中的几份课件、几套题）打成一个 .zip，发给别人；对方在 Lecta 里导入就能直接用。

zip 里的内容：

    lecta-package.json           说明：格式、版本、课程信息、课件和题库清单
    decks/<课件ID>/deck.json     课件（页面文字、标题、顺序……）
                  words.json     划词用的单词位置
                  notes.json     讲解卡片
                  qa.json        追问记录（可选）
                  marks.json     我的标注（可选，默认不带）
                  source.pdf     原始 PDF（可选，默认不带：页面图片已经够看）
                  pages/NNN.jpg  thumbs/NNN.jpg
    quizzes/<题库ID>.json        题目和解析（不含作答记录）
    planner.json                 课程计划（可选）

导入时只认上面这些路径，其余一律忽略；每个文件、总大小、文件数都有上限，所以来路不明的 zip 也不会写到课件库以外。
课件 ID 和本机冲突时换一个新 ID，题库里指向课件的地方跟着改。同一份课件（标题和页数都相同）已经装过就跳过。

课件通常有版权：只分享给同一门课的同学，不要公开发布。
"""
import hashlib
import io
import json
import re
import shutil
import tempfile
import time
import zipfile
from pathlib import Path

from . import library, planner, quiz, userdata
from .library import LIBRARY

FORMAT, VERSION = "lecta-course", 1
MANIFEST = "lecta-package.json"
MAX_FILES = 20000
MAX_FILE = 300 * 1024 * 1024
MAX_TOTAL = 3 * 1024 * 1024 * 1024
_ID = r"[\w一-鿿.-]{1,120}"
_DECK_FILE = re.compile(rf"^decks/({_ID})/((?:deck|notes|words|qa|marks|guide)\.json|source\.pdf|(?:pages|thumbs)/\d{{3,4}}\.jpg)$")
_QUIZ_FILE = re.compile(rf"^quizzes/({_ID})\.json$")
_JSON_LIMIT = 50 * 1024 * 1024


class PackageError(ValueError):
    pass


# ================================================================ 打包
def _deck_files(d: Path, marks: bool, pdf: bool, qa: bool):
    for name in ("deck.json", "words.json", "notes.json", "guide.json"):
        if (d / name).is_file():
            yield name
    if qa and (d / "qa.json").is_file():
        yield "qa.json"
    if marks and (d / "marks.json").is_file():
        yield "marks.json"
    if pdf and (d / "source.pdf").is_file():
        yield "source.pdf"
    for sub in ("pages", "thumbs"):
        for f in sorted((d / sub).glob("*.jpg")) if (d / sub).is_dir() else []:
            if re.fullmatch(r"\d{3,4}\.jpg", f.name):
                yield f"{sub}/{f.name}"


def plan(course: str | None = None, decks: list[str] | None = None, quizzes: list[str] | None = None) -> dict:
    """要打包哪些课件和题库。给 course 就是整门课；也可以只给选中的 decks / quizzes。"""
    decks, quizzes = list(decks or []), list(quizzes or [])
    if course:
        userdata.get_course(course)
        decks += [d["id"] for d in library.list_decks() if d.get("course") == course and not d["example"]]
        quizzes += [z["id"] for z in quiz.list_quizzes() if z.get("course") == course]
    decks = list(dict.fromkeys(decks))
    quizzes = list(dict.fromkeys(quizzes))
    for d in decks:
        if library.is_readonly(library.deck_dir(d)):
            raise PackageError(f"示例课件不能打包：{d}")
    for z in quizzes:
        quiz.quiz_path(z)
    if not decks and not quizzes:
        raise PackageError("没有可以打包的课件或题库")
    return {"course": course, "decks": decks, "quizzes": quizzes}


def build(out, course: str | None = None, decks: list[str] | None = None, quizzes: list[str] | None = None,
          marks: bool = False, pdf: bool = False, qa: bool = True) -> dict:
    """写出 zip（out 是路径或可写的文件对象）。返回清单。"""
    p = plan(course, decks, quizzes)
    c = userdata.get_course(course) if course else None
    man = {"format": FORMAT, "version": VERSION, "app": "Lecta", "created": time.time(),
           "course": {k: c.get(k, "") for k in ("id", "name", "code", "color", "desc")} if c else None,
           "decks": [], "quizzes": [], "with": {"marks": marks, "pdf": pdf, "qa": qa},
           "note": "Course materials are usually copyrighted. Share them only with classmates, never publicly."}
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for did in p["decks"]:
            d = library.deck_dir(did)
            s = library.summary(d)
            man["decks"].append({"id": did, "title": s["title"], "pages": s["pages"], "order": s.get("order"), "unit": s.get("unit")})
            for name in _deck_files(d, marks, pdf, qa):
                comp = zipfile.ZIP_STORED if name.endswith((".jpg", ".pdf")) else zipfile.ZIP_DEFLATED
                z.write(d / name, f"decks/{did}/{name}", compress_type=comp)
        for qid in p["quizzes"]:
            raw = library._read(quiz.quiz_path(qid), {})
            raw.pop("progress", None)
            man["quizzes"].append({"id": qid, "title": raw.get("title", qid), "count": len(raw.get("questions") or [])})
            z.writestr(f"quizzes/{qid}.json", json.dumps(raw, ensure_ascii=False, indent=1))
        if course:
            pl = planner.load(course)
            if pl.get("text"):
                z.writestr("planner.json", json.dumps(pl, ensure_ascii=False))
        z.writestr(MANIFEST, json.dumps(man, ensure_ascii=False, indent=1))
    return man


def build_bytes(**kw) -> tuple[bytes, dict]:
    buf = io.BytesIO()
    man = build(buf, **kw)
    return buf.getvalue(), man


def _safe_name(base: str) -> str:
    base = re.sub(r'[\\/:*?"<>|]+', " ", str(base or "")).strip()[:80] or "lecta"
    return f"{base}.lecta.zip"


def file_name(man: dict) -> str:
    c = man.get("course") or {}
    return _safe_name(c.get("name") or (man["decks"][0]["title"] if man["decks"] else man["quizzes"][0]["title"]))


def default_name(info: dict) -> str:
    """plan() 的结果 → 默认文件名（课程名，或第一份课件 / 题库的标题）。"""
    if info.get("course"):
        return _safe_name(userdata.get_course(info["course"])["name"])
    if info.get("decks"):
        return _safe_name(library.summary(library.deck_dir(info["decks"][0]))["title"])
    return _safe_name(library._read(quiz.quiz_path(info["quizzes"][0]), {}).get("title"))


# ================================================================ 导入
def _read_json(z: zipfile.ZipFile, info: zipfile.ZipInfo):
    if info.file_size > _JSON_LIMIT:
        raise PackageError(f"文件太大：{info.filename}")
    try:
        return json.loads(z.read(info).decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as e:
        raise PackageError(f"不是有效的 JSON：{info.filename}") from e


def _check(z: zipfile.ZipFile) -> tuple[dict, dict, dict]:
    """校验 zip，返回 (清单, {课件ID: {相对路径: ZipInfo}}, {题库ID: ZipInfo})。"""
    infos = z.infolist()
    if len(infos) > MAX_FILES:
        raise PackageError("压缩包里的文件太多")
    if sum(i.file_size for i in infos) > MAX_TOTAL:
        raise PackageError("压缩包解开后太大")
    names = {i.filename: i for i in infos}
    if MANIFEST not in names:
        raise PackageError("这不是 Lecta 导出的资源包（缺少 lecta-package.json）")
    man = _read_json(z, names[MANIFEST])
    if not isinstance(man, dict) or man.get("format") != FORMAT:
        raise PackageError("这不是 Lecta 导出的资源包")
    if int(man.get("version") or 0) > VERSION:
        raise PackageError("这个资源包是更新版本的 Lecta 做的，请先更新 Lecta")
    decks, quizzes = {}, {}
    for i in infos:
        if i.is_dir() or i.file_size > MAX_FILE:
            continue
        m = _DECK_FILE.match(i.filename)
        if m:
            decks.setdefault(m.group(1), {})[m.group(2)] = i
            continue
        m = _QUIZ_FILE.match(i.filename)
        if m:
            quizzes[m.group(1)] = i
    decks = {k: v for k, v in decks.items() if "deck.json" in v and not k.startswith(".")}
    return man, decks, quizzes


def inspect(src) -> dict:
    """不导入，只看看包里有什么（导入前给用户确认）。"""
    with zipfile.ZipFile(src) as z:
        man, decks, quizzes = _check(z)
    return {"course": man.get("course"), "decks": [d for d in man.get("decks", []) if d.get("id") in decks],
            "quizzes": [q for q in man.get("quizzes", []) if q.get("id") in quizzes], "with": man.get("with", {})}


def _same_deck(local_id: str, deck: dict) -> bool:
    try:
        s = library.summary(library.deck_dir(local_id))
    except KeyError:
        return False
    return s["title"] == deck.get("title") and s["pages"] == len(deck.get("pages") or [])


def _new_id(old: str) -> str:
    base = re.sub(r"-[0-9a-f]{6}$", "", old)[:60] or "deck"
    while True:
        nid = f"{base}-{hashlib.sha1(f'{old}{time.time()}'.encode()).hexdigest()[:6]}"
        if not (LIBRARY / nid).exists():
            return nid


def _course_for(man: dict, course: str | None) -> str | None:
    """导入到哪门课：指定了就用指定的；否则按包里的课程名找本机同名课程，没有就新建。"""
    if course:
        return userdata.check_course(course)
    c = man.get("course") if isinstance(man.get("course"), dict) else None
    if not c or not str(c.get("name") or "").strip():
        return None
    for x in userdata.list_courses():
        if x["name"] == c["name"] and (x.get("code") or "") == (c.get("code") or ""):
            return x["id"]
    return userdata.add_course(str(c["name"]), str(c.get("code") or ""), str(c.get("color") or ""), str(c.get("desc") or ""))["id"]


def install(src, course: str | None = None) -> dict:
    """导入资源包。src 是路径或文件对象。返回 {"course", "decks": [新ID], "quizzes": [新ID], "skipped": [...]}。"""
    try:
        z = zipfile.ZipFile(src)
    except zipfile.BadZipFile as e:
        raise PackageError("不是有效的 zip 文件") from e
    with z:
        man, decks, quizzes = _check(z)
        if not decks and not quizzes:
            raise PackageError("资源包里没有课件或题库")
        cid = _course_for(man, course)
        id_map, added, skipped = {}, [], []
        LIBRARY.mkdir(parents=True, exist_ok=True)
        for old, files in decks.items():
            deck = _read_json(z, files["deck.json"])
            if not isinstance(deck, dict) or not isinstance(deck.get("pages"), list) or deck.get("type") == "paper":
                skipped.append({"id": old, "why": "课件格式不对"})
                continue
            if _same_deck(old, deck):          # 已经装过同一份
                id_map[old] = old
                skipped.append({"id": old, "title": deck.get("title", old), "why": "已经有这份课件"})
                if cid:
                    library.set_course(old, cid)
                continue
            new = old if not (LIBRARY / old).exists() else _new_id(old)
            tmp = Path(tempfile.mkdtemp(prefix=".lecta-import-", dir=LIBRARY))
            try:
                for rel, info in files.items():
                    if rel == "deck.json":       # 最后写：写好前课件列表不会看到这个临时目录
                        continue
                    dst = tmp / rel
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    if rel.endswith(".json"):
                        library._write(dst, _read_json(z, info))
                    else:
                        with z.open(info) as fsrc, open(dst, "wb") as fdst:
                            left = MAX_FILE
                            while chunk := fsrc.read(1 << 20):
                                left -= len(chunk)
                                if left < 0:
                                    raise PackageError(f"文件太大：{info.filename}")
                                fdst.write(chunk)
                for need in ("words.json", "notes.json"):
                    if not (tmp / need).exists():
                        library._write(tmp / need, [] if need == "words.json" else {})
                (tmp / "pages").mkdir(exist_ok=True)
                (tmp / "thumbs").mkdir(exist_ok=True)
                deck.pop("example", None)
                deck.pop("course", None)
                if cid:
                    deck["course"] = cid
                library._write(tmp / "deck.json", deck)
                tmp.rename(LIBRARY / new)
            except BaseException:
                shutil.rmtree(tmp, ignore_errors=True)
                raise
            id_map[old] = new
            added.append(new)
        qadded = []
        for old, info in quizzes.items():
            data = _read_json(z, info)
            if not isinstance(data, dict):
                skipped.append({"id": old, "why": "题库格式不对"})
                continue
            for ch in (data.get("chapters") or {}).values():
                if not isinstance(ch, dict) or not ch.get("deck"):
                    continue
                if ch["deck"] in id_map:
                    ch["deck"] = id_map[ch["deck"]]
                elif not quiz._deck_ok(ch["deck"]):     # 包里没带这份课件：以后导入同名课件时自动关联
                    ch["deck_title"] = ch.get("deck_title") or ch.get("title", "")
                    ch["deck"] = None
            data.pop("progress", None)
            data["course"] = cid
            if not cid:
                data.pop("course")
            try:
                quiz.quiz_path(old)
                exists = True
            except KeyError:
                exists = False
            if exists:
                cur = library._read(quiz.quiz_path(old), {})
                if cur.get("title") == data.get("title") and len(cur.get("questions") or []) == len(data.get("questions") or []):
                    skipped.append({"id": old, "title": data.get("title", old), "why": "已经有这套题"})
                    if cid:
                        quiz.update_meta(old, course=cid)
                    continue
                data["id"] = None
            norm, errs = quiz.validate(data)
            if errs:
                skipped.append({"id": old, "title": data.get("title", old), "why": "; ".join(errs[:3])})
                continue
            if not exists:
                norm["id"] = old
            qadded.append(quiz.save_quiz(norm))
        if cid and not planner.load(cid).get("text") and "planner.json" in z.namelist():
            pl = _read_json(z, z.getinfo("planner.json"))
            if isinstance(pl, dict) and pl.get("text"):
                planner.save(cid, str(pl["text"]), str(pl.get("name") or ""))
    return {"course": cid, "decks": added, "quizzes": qadded, "skipped": skipped}
