"""版本号、更新日志、发布页内容要一致。"""
import json
import sys
import unittest
from unittest import mock

import _env  # noqa: F401

sys.path.insert(0, str(_env.ROOT / "scripts"))
import release_notes as rn  # noqa: E402


class VersionTest(unittest.TestCase):
    def test_changelog_is_complete(self):
        self.assertEqual(rn.problems(), [])

    def test_mismatches_are_found(self):
        good = rn._changelog()
        v = rn.released()[0]
        for old, new in ((f"## [{v}]", "## [99.0.0]"), ("\n### 中文\n", "\n"), ("### Added", "### Other"), ("\n#### 新增\n\n- ", "\n#### 新增\n\n- x\n- "),
                         (f"...v{v}", "...main"), (f"## [{v}] - ", f"## [{v}] ")):
            with self.subTest(old), mock.patch.object(rn, "_changelog", return_value=good.replace(old, new, 1)):
                self.assertIn(old, good)
                self.assertTrue(rn.problems())

    def test_unreleased_section_is_allowed(self):
        v = rn.released()[0]
        text = rn._changelog()
        text = text[:text.index("## [")] + "## [Unreleased]\n\nNext.\n\n### Added\n\n- A\n\n### 中文\n\n下一版。\n\n#### 新增\n\n- 甲\n\n" + text[text.index(f"## [{v}]"):]
        with mock.patch.object(rn, "_changelog", return_value=text):
            self.assertEqual(rn.problems(), [])
            self.assertEqual(rn.released()[0], v)
        with mock.patch.object(rn, "_changelog", return_value=text.replace("- 甲\n", "")):
            self.assertTrue(rn.problems())

    def _sync(self, tags, releases, code=None):
        calls = []

        def run(*cmd, stdin=None):
            if cmd[:2] == ("git", "tag"):
                return "\n".join(tags)
            if cmd[:2] == ("git", "show"):
                return f'__version__ = "{code or cmd[2].split(":")[0][1:]}"'
            if cmd[:3] == ("gh", "release", "list"):
                return json.dumps([{k: r[k] for k in ("tagName", "name", "isLatest")} for r in releases])
            if cmd[:3] == ("gh", "release", "view"):
                return json.dumps({"body": next(r["body"] for r in releases if r["tagName"] == cmd[3])})
            calls.append((cmd[2], cmd[3], "--latest" in cmd))
            return ""
        with mock.patch.object(rn, "_run", run), mock.patch("builtins.print"):
            rn.sync()
        return calls

    def test_sync_fills_gaps_once(self):
        vs = rn.released()[::-1]
        tags = [f"v{v}" for v in vs]
        ok = [{"tagName": f"v{v}", "name": f"Lecta {v}", "isLatest": v == vs[-1], "body": rn.body(v).replace("\n", "\r\n")} for v in vs]
        self.assertEqual(self._sync(tags, ok), [])                                   # 都一致：什么也不做
        self.assertEqual(self._sync(tags, ok[1:]), [("create", tags[0], False)])     # 缺旧版本：补上，不抢“最新”
        old = [*ok[:-1], {**ok[-1], "body": "old"}]
        self.assertEqual(self._sync(tags, old), [("edit", tags[-1], True)])
        self.assertEqual(self._sync(tags[:-1], [{**r, "isLatest": r["tagName"] == tags[-2]} for r in ok[:-1]]), [])  # 没打标签：先不发布

    def test_sync_refuses_wrong_tags(self):
        for tags, code in ((["v99.0.0"], None), (["v" + rn.released()[0]], "0.0.1")):
            with self.subTest(tags), self.assertRaises(SystemExit):
                self._sync(tags, [], code)


if __name__ == "__main__":
    unittest.main()
