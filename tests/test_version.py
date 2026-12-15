"""版本号：代码、更新日志要一致。"""
import sys
import unittest

import _env  # noqa: F401

import kejian

sys.path.insert(0, str(_env.ROOT / "scripts"))
import release_notes  # noqa: E402


class VersionTest(unittest.TestCase):
    def test_changelog_matches_code(self):
        notes = release_notes.sections()
        self.assertEqual(next(iter(notes)), kejian.__version__)
        self.assertTrue(all(notes.values()))


if __name__ == "__main__":
    unittest.main()
