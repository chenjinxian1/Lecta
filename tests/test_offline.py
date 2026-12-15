"""手机本地使用的服务器部分：标注合并、复习不重复计、同步清单、离线小词典、改电脑名。"""
import shutil
import time
import unittest
from unittest import mock

import _env
from kejian import dictionary, library, manifest, phone, userdata


def h(i, note="", color="yellow"):
    return {"id": i, "rects": [[1, 2, 3, 4]], "text": i, "color": color, "note": note, "at": "t"}


def make_deck(case, name):
    d = library.LIBRARY / name
    case.addCleanup(shutil.rmtree, d)                   # 课件库是所有测试共用的，用完拿走
    (d / "pages").mkdir(parents=True, exist_ok=True)
    library._write(d / "deck.json", {"id": name, "title": name, "source": name + ".pdf", "created": 1, "pages": [{"n": 1, "w": 960, "h": 540, "title": "", "text": ""}]})
    (d / "pages" / "001.jpg").write_bytes(b"x" * 100)
    return d


class MergeTest(unittest.TestCase):
    def page(self, **k):
        return {"star": False, "note": "", "hl": [], "pins": [], **k}

    def test_both_devices_add(self):
        base = self.page(hl=[h("a")])
        out = userdata.merge_page(self.page(hl=[h("a"), h("pc")]), base, self.page(hl=[h("a"), h("phone")], star=True))
        self.assertEqual([x["id"] for x in out["hl"]], ["a", "pc", "phone"])
        self.assertTrue(out["star"])

    def test_delete_and_edit(self):
        base = self.page(hl=[h("a"), h("b"), h("c")])
        now = self.page(hl=[h("a"), h("b", "电脑改过"), h("c")])
        out = userdata.merge_page(now, base, self.page(hl=[h("c", "手机改过")]))         # 手机删了 a、b，改了 c
        self.assertEqual([(x["id"], x["note"]) for x in out["hl"]], [("b", "电脑改过"), ("c", "手机改过")])

    def test_deleted_on_computer_stays_deleted(self):
        base = self.page(hl=[h("a")], star=True)
        out = userdata.merge_page(self.page(), base, self.page(hl=[h("a")], star=True, note="手机写的"))
        self.assertEqual(out, self.page(note="手机写的"))

    def test_notes(self):
        m = lambda now, base, new: userdata.merge_page(self.page(note=now), self.page(note=base), self.page(note=new))["note"]
        self.assertEqual(m("电脑", "旧", "旧"), "电脑")
        self.assertEqual(m("旧", "旧", "手机"), "手机")
        self.assertEqual(m("电脑", "旧", "手机"), "手机\n电脑")
        self.assertEqual(m("同样", "", "同样"), "同样")

    def test_saved_through_merge(self):
        make_deck(self, "merge-deck")
        userdata.save_page_marks("merge-deck", 1, self.page(note="电脑"))
        got = userdata.save_page_marks("merge-deck", 1, self.page(star=True), base=None, merge=True)
        self.assertEqual((got["star"], got["note"]), (True, "电脑"))
        self.assertEqual(userdata.load_marks("merge-deck")["1"]["note"], "电脑")
        userdata.save_page_marks("merge-deck", 1, self.page(), base=got, merge=True)                  # 两样都去掉 → 整页没了
        self.assertNotIn("1", userdata.load_marks("merge-deck"))


class SyncTest(unittest.TestCase):
    def test_same_review_sent_twice_counts_once(self):
        self.addCleanup(userdata.delete_word, "offlineword")
        userdata.add_word({"w": "offlineword", "m": "离线词"})
        at = time.time() - 600
        a = userdata.review_word("offlineword", "good", at=at)
        b = userdata.review_word("offlineword", "good", at=at)
        self.assertEqual(a["srs"], b["srs"])
        self.assertEqual(b["srs"]["reps"], 1)
        self.assertEqual(userdata.review_word("offlineword", "good", at=at + 60)["srs"]["reps"], 2)

    def test_versions_follow_files(self):
        d = make_deck(self, "sync-deck")
        a = manifest.versions()["items"]["sync-deck"]
        self.assertGreaterEqual(a["size"], 100)
        self.assertEqual(a, manifest.versions()["items"]["sync-deck"])
        library._write(d / "notes.json", {"1": {"title": "新讲解"}})
        b = manifest.versions()["items"]["sync-deck"]
        self.assertNotEqual(a["v"], b["v"])
        self.assertEqual(a["img"], b["img"])
        (d / "pages" / "001.jpg").write_bytes(b"y" * 150)
        self.assertNotEqual(b["img"], manifest.versions()["items"]["sync-deck"]["img"])


class MiniDictTest(unittest.TestCase):
    def test_build(self):
        d = make_deck(self, "dict-deck")
        library._write(d / "words.json", [[[1, 2, 3, 4, "Middleware"]]])
        f = _env.TMP / "ecdict.csv"
        f.write_text("word,phonetic,definition,translation,pos,collins,oxford,tag,bnc,frq,exchange,detail,audio\n"
                     "middleware,ˈmɪdlweə,,n. 中间件\\n[网络] 中介软件,,,,,0,0,,,\n"
                     "protocol,'prәutәkɒl,,n. 协议,,,,,3000,2500,,,\n"
                     "zyzzyva,,,n. 象甲,,,,,0,0,,,\n", encoding="utf-8")
        self.assertEqual(dictionary.build_mini(f)["words"], 2)
        m = dictionary.mini()
        self.assertEqual(m["middleware"], ["ˈmɪdlweə", ["n. 中间件"]])          # 课件里有，词频没有也收
        self.assertEqual(m["protocol"][0], "ˈprəutəkɒl")
        self.assertIn("protocol", m)                                          # 常用词
        self.assertNotIn("zyzzyva", m)
        f.write_text("a,b\n1,2\n", encoding="utf-8")
        with self.assertRaises(ValueError):
            dictionary.build_mini(f)
        self.assertIn("protocol", dictionary.mini())                          # 失败不影响原来的


class RenameTest(unittest.TestCase):
    def ts(self, **k):
        return mock.patch.object(phone, "tailscale", lambda fresh=False: {"running": True, "name": "old.x.ts.net", "https": "", **k})

    def test_bad_names_never_reach_tailscale(self):
        with self.ts(), mock.patch.object(phone, "_run") as run:
            for n in ("", "a b", "名字", "-x", "x-", "a" * 40, "a;b", "--ssh"):
                with self.assertRaises(ValueError):
                    phone.rename(n)
            run.assert_not_called()

    def test_not_after_https(self):
        with self.ts(https="https://old.x.ts.net"), mock.patch.object(phone, "_run") as run:
            with self.assertRaises(ValueError):
                phone.rename("lecta")
            run.assert_not_called()

    def test_only_changes_the_name(self):
        with self.ts(), mock.patch.object(phone, "_run", return_value=(0, "")) as run, mock.patch.object(phone.time, "sleep"):
            phone.rename("Lecta")
            self.assertEqual([c.args for c in run.call_args_list], [("set", "--hostname=lecta")])


if __name__ == "__main__":
    unittest.main()
