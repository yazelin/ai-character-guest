import json
import unittest
from pathlib import Path
from unittest import mock

import comment as c

VIDEO = (Path(__file__).parent / "example/video.txt").read_text(encoding="utf-8")
GOOD = "旁邊那圈油漬你沒有漆掉，我又倒回去看了一次。那是奶奶轉旋鈕的位置，留著真好。"


def answer(comment=GOOD, evidence="後來決定留著旁邊這圈油漬"):
    return "好的：\n" + json.dumps({"evidence": evidence, "why": "x", "comment": comment}, ensure_ascii=False)


class Check(unittest.TestCase):
    def test_good(self):
        self.assertEqual(c.check(VIDEO, answer()), (GOOD, []))

    def test_punctuation_and_time_marks_do_not_matter(self):
        self.assertEqual(c.check(VIDEO, answer(evidence="[0:41]後來決定，留著旁邊這圈 油漬！"))[1], [])

    def test_made_up_quote(self):
        self.assertIn("編的", c.check(VIDEO, answer(evidence="奶奶以前在電台當播音員"))[1][0])

    def test_quote_must_come_from_transcript(self):
        self.assertTrue(c.check(VIDEO, answer(evidence="花了三個週末換了電容和旋鈕"))[1])

    def test_bad_comments(self):
        for extra in ("https://a.b", "@作者", "記得訂閱我", "為什麼？真的嗎？"):
            self.assertTrue(c.check(VIDEO, answer(GOOD + extra))[1], extra)
        self.assertTrue(c.check(VIDEO, answer("好棒"))[1])

    def test_silence_is_fine(self):
        self.assertEqual(c.check(VIDEO, answer("")), ("", []))

    def test_not_json(self):
        self.assertTrue(c.check(VIDEO, "我覺得很棒")[1])

    def test_run_retries_once_with_reason(self):
        with mock.patch.object(c, "ask", side_effect=[answer("好棒"), answer()]) as ask:
            self.assertEqual(c.main(["run", str(Path(__file__).parent / "example/video.txt")]), 0)
        self.assertEqual(ask.call_count, 2)
        self.assertIn("上一次的問題", ask.call_args[0][0])

    def test_long_transcript_keeps_both_ends(self):
        text = c.shorten("頭" + "中" * 50000 + "尾")
        self.assertTrue(text.startswith("頭") and text.endswith("尾") and len(text) < 31000)


if __name__ == "__main__":
    unittest.main()
