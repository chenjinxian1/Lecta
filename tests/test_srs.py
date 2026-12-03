"""单词复习排期（FSRS）。

python -m unittest discover -s tests -v
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kejian import srs  # noqa: E402

DAY = srs.DAY
T0 = 1_800_000_000.0


class TestSRS(unittest.TestCase):
    def test_new_word_steps(self):
        p = srs.preview(None, T0)
        self.assertEqual((p["again"], p["hard"], p["good"]), (60, 360, 600))      # 1 分钟 / 6 分钟 / 10 分钟
        self.assertGreaterEqual(p["easy"], 7 * DAY)                                # 太简单：直接按天
        s = srs.schedule(None, "good", T0)
        self.assertEqual((s["state"], s["reps"], s["first"]), ("learning", 1, T0))
        s = srs.schedule(s, "good", T0 + 600)
        self.assertEqual(s["state"], "review")
        self.assertGreaterEqual(s["due"] - (T0 + 600), DAY)

    def test_review_intervals_grow_and_are_ordered(self):
        s = srs.schedule(srs.schedule(None, "good", T0), "good", T0 + 600)
        t, gaps = T0 + 600, []
        for _ in range(5):
            t = s["due"]
            p = srs.preview(s, t)
            self.assertLess(p["again"], p["hard"])
            self.assertLess(p["hard"], p["good"])
            self.assertLess(p["good"], p["easy"])
            s = srs.schedule(s, "good", t)
            gaps.append(s["due"] - t)
        self.assertEqual(gaps, sorted(gaps))                   # 每次答对，间隔越来越长
        self.assertGreater(gaps[-1], 30 * DAY)
        self.assertGreaterEqual(s["level"], 5)

    def test_lapse_and_relearn(self):
        s = srs.schedule(srs.schedule(None, "good", T0), "good", T0 + 600)
        for _ in range(3):
            s = srs.schedule(s, "good", s["due"])
        before = s["stability"]
        s = srs.schedule(s, "again", s["due"])
        self.assertEqual((s["state"], s["lapses"]), ("relearning", 1))
        self.assertLess(s["stability"], before)
        s = srs.schedule(s, "good", s["due"])
        self.assertEqual(s["state"], "review")

    def test_old_data_migrates(self):
        s = srs.normalize({"level": 3, "due": T0, "reps": 4, "lapses": 1, "last": T0 - 4 * DAY})
        self.assertEqual((s["state"], s["stability"]), ("review", 4.0))
        self.assertEqual(srs.normalize({"level": 0, "due": T0, "reps": 0})["state"], "new")
        s = srs.schedule({"level": 3, "due": T0, "reps": 4, "lapses": 1, "last": T0 - 4 * DAY}, "good", T0)
        self.assertGreater(s["due"] - T0, 4 * DAY)
        with self.assertRaises(ValueError):
            srs.schedule(None, "meh")


if __name__ == "__main__":
    unittest.main()
