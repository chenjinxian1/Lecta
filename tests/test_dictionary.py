"""悬浮词典用到的词典解析：例句、中文查英文、翻译方向（不连网，用假的有道返回）。

python -m unittest discover -s tests -v
"""
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _env  # noqa: F401,E402  —— 必须在导入 kejian 之前
from kejian import dictionary  # noqa: E402


class _Resp:
    def __init__(self, data):
        self.data = json.dumps(data).encode()

    def read(self):
        return self.data

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


EN = {"ec": {"word": [{"ukphone": "kənˈkʌrənsi", "trs": [{"tr": [{"l": {"i": ["n. 并发"]}}]}]}]},
      "blng_sents_part": {"sentence-pair": [{"sentence-eng": "Better support for <b>concurrency</b>.", "sentence-translation": "更好地支持并发。"}]}}
ZH = {"ce": {"word": [{"trs": [{"tr": [{"l": {"i": ["", {"#text": "shared"}, " ", {"#text": "memory"}]}}]}], "return-phrase": {"l": {"i": "共享内存"}}}]},
      "blng_sents_part": {"sentence-pair": [{"sentence-eng": "<b>共享</b>内存很快。", "sentence-translation": "Shared memory is fast."}]}}


class DictionaryTest(unittest.TestCase):
    def setUp(self):
        dictionary._cache.clear()
        dictionary._tcache.clear()

    def test_word_has_examples_without_tags(self):
        with mock.patch("urllib.request.urlopen", return_value=_Resp(EN)):
            r = dictionary.lookup("concurrency-test")
        self.assertEqual(r["zh"], ["n. 并发"])
        self.assertEqual(r["ex"], [["Better support for concurrency.", "更好地支持并发。"]])

    def test_chinese_word_gives_english(self):
        with mock.patch("urllib.request.urlopen", return_value=_Resp(ZH)):
            r = dictionary.lookup("共享内存")
        self.assertEqual(r["ce"], ["shared memory"])
        self.assertEqual(r["ex"][0], ["共享内存很快。", "Shared memory is fast."])

    def test_translate_direction(self):
        with mock.patch.object(dictionary, "_youdao_fanyi", return_value="Threads are light."):
            self.assertEqual(dictionary.translate("线程很轻。")["to"], "en")
        with mock.patch.object(dictionary, "_youdao_fanyi", return_value="线程很轻。"):
            self.assertEqual(dictionary.translate("Threads are light.")["to"], "zh")


if __name__ == "__main__":
    unittest.main()
