"""自动备份用户自己产生的数据（讲解、标注、追问、导读、题库、做题进度、单词本、课程、考前冲刺）。

不备份课件图片、PDF、words.json：它们都能从原文件重新导入，体积也大。
备份放在 library/_backups/lecta-YYYY-MM-DD.zip，保留最近 KEEP 份。
"""
import os
import shutil
import tempfile
import threading
import time
import zipfile
from pathlib import Path

from . import library
from .config import LIBRARY

KEEP = 14
EVERY = 20 * 3600            # 距离上次备份超过这么久才自动备份
DATA_DIRS = ("_progress", "_quizzes", "_planners", "_sprints")
SKIP_TOP = {"_index.json", "_prices.json"}   # 能重建的缓存
TOP = {"_usage.jsonl"}        # 不是 .json 但要备份的
SKIP_ITEM = {"words.json"}


def root() -> Path:
    return LIBRARY / "_backups"


def files() -> list[Path]:
    """要备份的文件（相对 LIBRARY 的路径）。"""
    out = []
    if not LIBRARY.is_dir():
        return out
    for p in LIBRARY.iterdir():
        if p.is_file() and (p.name in TOP or p.suffix == ".json" and p.name.startswith("_") and p.name not in SKIP_TOP):
            out.append(p)
        elif p.is_dir() and p.name in DATA_DIRS:
            out += [f for f in p.rglob("*") if f.is_file()]
        elif p.is_dir() and not p.name.startswith("_") and (p / "deck.json").is_file():
            out += [f for f in p.glob("*.json") if f.name not in SKIP_ITEM]
    return out


def list_backups() -> list[dict]:
    if not root().is_dir():
        return []
    out = [{"name": p.name, "path": str(p), "size": p.stat().st_size, "time": p.stat().st_mtime}
           for p in root().glob("lecta-*.zip")]
    out.sort(key=lambda x: -x["time"])
    return out


def create(name: str | None = None) -> dict:
    """打一个备份包，返回它的信息。同一天重复备份会覆盖当天那份。"""
    root().mkdir(parents=True, exist_ok=True)
    name = name or time.strftime("lecta-%Y-%m-%d.zip")
    target = root() / name
    fd, tmp = tempfile.mkstemp(suffix=".zip", dir=root())
    os.close(fd)
    n = 0
    with library._lock, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files():
            z.write(f, f.relative_to(LIBRARY).as_posix())
            n += 1
    Path(tmp).replace(target)
    _prune()
    return {"name": name, "path": str(target), "files": n, "size": target.stat().st_size, "time": time.time()}


def _prune():
    for b in list_backups()[KEEP:]:
        if b["name"].startswith("lecta-") and not b["name"].startswith("lecta-before-restore"):
            Path(b["path"]).unlink(missing_ok=True)


def due() -> bool:
    b = list_backups()
    return not b or time.time() - b[0]["time"] > EVERY


def auto(stop: threading.Event | None = None):
    """服务器启动时调用：需要时立刻备份一次，之后每小时检查一次。在后台线程里跑。"""
    stop = stop or threading.Event()

    def loop():
        while not stop.is_set():
            try:
                if due() and files():
                    create()
            except Exception as e:  # noqa: BLE001 —— 备份失败不能影响服务
                print(f"自动备份失败：{e}")
            stop.wait(3600)

    threading.Thread(target=loop, daemon=True, name="lecta-backup").start()
    return stop


def restore(zip_path) -> dict:
    """用备份包恢复：先给当前状态再备份一份（lecta-before-restore-*.zip），然后只覆盖包里有的文件。"""
    zip_path = Path(zip_path)
    if not zip_path.is_file():
        raise FileNotFoundError(zip_path)
    safety = create(time.strftime("lecta-before-restore-%Y%m%d-%H%M%S.zip"))
    n = 0
    lib = LIBRARY.resolve()
    with library._lock, zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            target = (LIBRARY / info.filename).resolve()
            if lib not in target.parents:          # 防止包里有 ../ 路径
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as src, open(target, "wb") as dst:
                shutil.copyfileobj(src, dst)
            n += 1
    return {"restored": n, "safety": safety["name"]}
