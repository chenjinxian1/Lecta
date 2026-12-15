"""打印某个版本的更新说明（取自 CHANGELOG.md），发布时用：python scripts/release_notes.py v0.2.0

标签、kejian.__version__ 和 CHANGELOG 对不上时报错退出，避免发布错版本。"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def code_version() -> str:
    return re.search(r'__version__ = "([^"]+)"', (ROOT / "kejian" / "__init__.py").read_text("utf-8")).group(1)


def sections() -> dict:
    """{版本号: 说明}，按文件里的顺序，最新的在最前。"""
    text = re.split(r"^\[[^\]]+\]: ", (ROOT / "CHANGELOG.md").read_text("utf-8"), maxsplit=1, flags=re.M)[0]
    parts = re.split(r"^## \[([^\]]+)\].*$", text, flags=re.M)
    return {v: body.strip() for v, body in zip(parts[1::2], parts[2::2])}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    version = sys.argv[1].removeprefix("v") if len(sys.argv) > 1 else code_version()
    if version != code_version():
        sys.exit(f"tag {version} != kejian.__version__ {code_version()}")
    if not sections().get(version):
        sys.exit(f"CHANGELOG.md has no section for {version}")
    print(sections()[version])
