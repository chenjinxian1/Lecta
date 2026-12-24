"""所有测试共用的环境。每个测试文件在导入 kejian 之前先 `import _env`。

- 所有测试文件用同一个临时课件库和临时设置文件，不管先跑哪个文件、单独跑还是一起跑，结果都一样；
- 一定会覆盖 KEJIAN_LIBRARY / KEJIAN_CONFIG，绝不会碰到用户真实的课件库；
- 把项目根目录和 scripts/ 加进 sys.path。

kejian 的各个模块在导入时就记下了课件库路径，所以测试中途不能再换库；
需要互不干扰的测试，请用不同的课件 / 题库 / 课程名。
"""
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

if os.environ.get("_LECTA_TEST_ENV") != "1":
    _tmp = tempfile.mkdtemp(prefix="kejian-test-")
    os.environ["KEJIAN_LIBRARY"] = _tmp
    os.environ["KEJIAN_CONFIG"] = str(Path(_tmp) / "config.json")
    os.environ["_LECTA_TEST_ENV"] = "1"
    os.environ["LECTA_PRICES"] = "off"             # 测试不去官网读价格

TMP = Path(os.environ["KEJIAN_LIBRARY"])

for p in (ROOT, ROOT / "scripts"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

if "kejian.config" in sys.modules:                 # 有人先导入了 kejian：说明用错了课件库
    from kejian import config as _config
    assert _config.LIBRARY == TMP.resolve(), "tests/_env.py 必须在导入 kejian 之前导入"
