"""学期：放课程的文件夹。"""
import unittest

import _env  # noqa: F401
from kejian import manifest, userdata


class Terms(unittest.TestCase):
    def test_lifecycle(self):
        a = userdata.add_term("2025/2026 学期二")
        b = userdata.add_term("2026/2027 学期一", current=True)
        self.assertEqual([t["id"] for t in userdata.list_terms()][:2], [b["id"], a["id"]])      # 新的在前
        self.assertTrue(userdata.list_terms()[0]["current"])
        self.assertFalse(userdata.list_terms()[1]["current"])                                   # 当前学期只有一个
        c = userdata.add_course("学期测试课", term=a["id"])
        self.assertEqual(c["term"], a["id"])
        self.assertEqual(userdata.update_course(c["id"], {"term": b["id"]})["term"], b["id"])
        self.assertEqual(userdata.update_course(c["id"], {"name": "改名不动学期"})["term"], b["id"])
        self.assertIn(b["id"], [t["id"] for t in manifest.manifest()["terms"]])
        userdata.delete_term(b["id"])                                                           # 课程留下
        self.assertNotIn("term", userdata.get_course(c["id"]))
        self.assertFalse(any(t["current"] for t in userdata.list_terms()))
        userdata.delete_course(c["id"])
        self.assertIn(a["id"], [t["id"] for t in userdata.list_terms()])                        # 删课程不影响学期
        userdata.delete_term(a["id"])

    def test_rules(self):
        t = userdata.add_term("重名学期")
        with self.assertRaises(ValueError):
            userdata.add_term(" 重名学期 ")
        with self.assertRaises(ValueError):
            userdata.add_term("  ")
        with self.assertRaises(KeyError):
            userdata.add_course("放进不存在的学期", term="nope")
        u = userdata.add_term("后一个")
        userdata.update_term(t["id"], {"move": -1})
        ids = [x["id"] for x in userdata.list_terms()]
        self.assertLess(ids.index(t["id"]), ids.index(u["id"]))
        for x in (t, u):
            userdata.delete_term(x["id"])


if __name__ == "__main__":
    unittest.main()
