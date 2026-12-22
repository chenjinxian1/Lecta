"""版本说明只写一份：CHANGELOG.md。GitHub 的发布页由这里生成，两边不会对不上。

    python scripts/release_notes.py --check     检查更新日志：格式、中英文是否逐条对应、链接、和代码的版本号
    python scripts/release_notes.py 0.2.0       打印这个版本的发布页内容
    python scripts/release_notes.py --sync      让 GitHub 的发布页和更新日志一致：缺的补上，不一样的改掉
                                                （在 GitHub Actions 里跑，要有 gh 和全部标签；加 --dry-run 只看不改）

标签、那个标签里的 kejian.__version__、CHANGELOG 三者对不上时报错退出，避免发布错版本。"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = "https://github.com/chenjinxian1/Lecta"
NEXT = "Unreleased"         # 还没发布的改动写在这一节
KINDS = {"Added": "新增", "Changed": "变化", "Fixed": "修复"}


def _changelog() -> str:
    return (ROOT / "CHANGELOG.md").read_text("utf-8")


def _version_in(source: str) -> str:
    return re.search(r'__version__ = "([^"]+)"', source).group(1)


def code_version() -> str:
    return _version_in((ROOT / "kejian" / "__init__.py").read_text("utf-8"))


def sections() -> dict:
    """{版本号: 说明}，按文件里的顺序，最新的在最前。"""
    text = re.split(r"^\[[^\]]+\]: ", _changelog(), maxsplit=1, flags=re.M)[0]
    parts = re.split(r"^## \[([^\]]+)\].*$", text, flags=re.M)
    return {v: body.strip() for v, body in zip(parts[1::2], parts[2::2])}


def dates() -> dict:
    return dict(re.findall(r"^## \[([^\]]+)\] - (\d{4}-\d\d-\d\d)$", _changelog(), flags=re.M))


def links() -> dict:
    return dict(re.findall(r"^\[([^\]]+)\]: (\S+)$", _changelog(), flags=re.M))


def released() -> list:
    return [v for v in sections() if v != NEXT]


def _counts(text: str, level: str) -> dict:
    """{小节名: 条数}"""
    parts = re.split(rf"^{level} (.+)$", text, flags=re.M)
    return {h.strip(): len(re.findall(r"^- ", body, flags=re.M)) for h, body in zip(parts[1::2], parts[2::2])}


def problems() -> list:
    """更新日志里的问题；没有就是空列表。"""
    notes, when, link, vs, out = sections(), dates(), links(), released(), []
    order = [tuple(map(int, v.split("."))) for v in vs]
    if order != sorted(set(order), reverse=True):
        out.append("版本要从新到旧排，不能重复")
    if vs[0] != code_version():
        out.append(f"最新一节是 {vs[0]}，kejian.__version__ 是 {code_version()}")
    for i, v in enumerate(vs):
        if v not in when:
            out.append(f"{v}：标题要写成 ## [{v}] - 年-月-日")
        want = f"{REPO}/compare/v{vs[i + 1]}...v{v}" if i + 1 < len(vs) else f"{REPO}/releases/tag/v{v}"
        if link.get(v) != want:
            out.append(f"{v}：文件末尾的链接应该是 {want}")
    for v in notes:                             # 还没发布的那一节也要中英文对应
        en, _, zh = notes[v].partition("\n### 中文\n")
        a, b = _counts(en, "###"), _counts(zh, "####")
        if not a or not set(a) <= set(KINDS):
            out.append(f"{v}：英文小节只能是 {' / '.join(KINDS)}，至少要有一节")
        elif {KINDS[k]: n for k, n in a.items()} != b:
            out.append(f"{v}：中英文条数对不上，英文 {a}，中文 {b}")
        for text, start in ((en, "###"), (zh, "####")):
            if not text.strip() or text.strip().startswith(start):
                out.append(f"{v}：中英文都要先用一两句话说这一版是什么")
    return out


def body(version: str) -> str:
    """发布页的内容：这一版的说明，加上日期、完整改动和更新方法。"""
    vs = released()
    if version not in vs:
        sys.exit(f"CHANGELOG.md has no section for {version}")
    first = version == vs[-1]
    url = f"{REPO}/commits/v{version}" if first else links()[version]
    name = f"v{version}" if first else url.rsplit("/", 1)[1]
    return (f"{sections()[version]}\n\n---\n\n"
            f"**Version date · 版本日期**: {dates()[version]}  \n"
            f"**All changes · 完整改动**: [{name}]({url})  \n"
            f"**Update · 更新到最新版**: `git pull`, then restart Lecta · 运行 `git pull`，再重启 Lecta\n")


def _run(*cmd, stdin=None) -> str:
    return subprocess.run(cmd, cwd=ROOT, check=True, stdout=subprocess.PIPE, input=stdin, encoding="utf-8").stdout


def sync(dry: bool = False) -> None:
    vs, tags = released(), _run("git", "tag", "--list", "v*").split()
    extra = [t for t in tags if t[1:] not in vs]
    if extra:
        sys.exit(f"标签 {extra} 在 CHANGELOG.md 里没有说明")
    for t in tags:
        v = _version_in(_run("git", "show", f"{t}:kejian/__init__.py"))
        if v != t[1:]:
            sys.exit(f"标签 {t} 里的 kejian.__version__ 是 {v}")
    todo = [v for v in reversed(vs) if f"v{v}" in tags]      # 从旧到新；还没打标签的先不发布
    have = {r["tagName"]: r for r in json.loads(_run("gh", "release", "list", "--limit", "200", "--json", "tagName,name,isLatest"))}
    for v in todo:
        tag, title, text, latest = f"v{v}", f"Lecta {v}", body(v), v == todo[-1]
        old = have.get(tag)
        if old and old["name"] == title and old["isLatest"] == latest and \
                json.loads(_run("gh", "release", "view", tag, "--json", "body"))["body"].replace("\r\n", "\n").strip() == text.strip():
            print(f"{tag}: up to date")
            continue
        print(f"{tag}: {'update' if old else 'create'}{' (dry run)' if dry else ''}")
        if not dry:
            _run("gh", "release", "edit" if old else "create", tag, "--verify-tag", "--title", title,
                 "--notes-file", "-", *(["--latest"] if latest else [] if old else ["--latest=false"]), stdin=text)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    if args and not args[0].startswith("--"):
        print(body(args[0].removeprefix("v")), end="")
        sys.exit()
    if args not in (["--check"], ["--sync"]):
        sys.exit(__doc__)
    if problems():
        sys.exit("CHANGELOG.md:\n- " + "\n- ".join(problems()))
    print("CHANGELOG.md: ok,", ", ".join(released()))
    if args == ["--sync"]:
        sync(dry="--dry-run" in sys.argv)
