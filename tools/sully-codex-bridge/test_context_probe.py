import unittest
from bridge import adapt
from codex_session import ChatOptions
from context_probe import ContextProbe
from test_cache_probe import fixture


class ProbeTests(unittest.TestCase):
    def setUp(self):
        self.lines = []
        self.probe = ContextProbe(self.lines.append)
        self.probe.enable(True)
        self.rows = [case[1] for case in fixture()]

    def send(self, rows, source=1, model="test", options=ChatOptions(), schema=None):
        inputs, _ = adapt(dict(messages=rows, model=model))
        self.probe.observe(source, inputs, model, schema, options, "text")
        return self.lines[-1]

    def test_append_rebuild_reroll_delete(self):
        first, follow, replacement, deleted, reroll = self.rows
        self.assertIn("等待", self.send(first))
        self.assertIn("仅追加", self.send(follow))
        self.assertIn("不宜续用", self.send(replacement))
        self.assertIn("不宜续用", self.send(deleted))
        self.assertIn("不宜续用", self.send(reroll))
        self.send(first)
        report = self.send(first[:-1] + follow[len(first):])
        self.assertIn("第 5 条", report)
        self.assertIn("末尾系统 100.0%", report)
        self.assertIn("开头系统 100.0%", report)
        self.assertNotIn("仅追加", report)

    def test_privacy_and_scoping(self):
        first = self.rows[0]
        self.send(first)
        self.assertIn("全文相同", self.send(first))
        self.assertNotIn("garden", repr(self.probe.previous) + repr(self.lines))
        self.assertIn("等待", self.send(first, source=2))
        self.assertIn("等待", self.send(first, source=2, model="other"))
        self.assertIn("等待", self.send(first, source=2, model="other", options=ChatOptions("high")))
        self.assertIn("等待", self.send(first, source=2, model="other", options=ChatOptions("high"), schema={}))
        self.probe.enable(False)
        self.assertEqual("", self.send(first))
        self.assertIsNone(self.probe.previous)
        self.assertIsNone(self.probe.key)

    def test_repeated_blocks_no_double_count(self):
        row = dict(role="user", content="九🌙")
        self.send([row])
        self.assertIn("对话 50.0%", self.send([row, row]))
        self.assertIn("截短", self.send([row]))
        self.assertIn("对话 0.0%", self.send([dict(row, role="assistant")]))

    def test_early_change_and_repeated_tail(self):
        a = dict(role="system", content="甲\n" + "月光" * 100)
        b = dict(a, content="乙" + a["content"][1:])
        self.send([a])
        report = self.send([b])
        self.assertIn("首差第 17–32", report)
        self.assertIn("开头系统 99.0%", report)
        self.assertIn("不宜续用", report)

    def test_skips_break_sequence(self):
        self.send(self.rows[0])
        self.probe.observe(1, [{"text":"[]"}, {"type":"image"}], "test", None, ChatOptions(), "text")
        self.assertIsNone(self.probe.previous)
        self.assertIn("等待", self.send(self.rows[0]))
        self.assertIn("跳过", self.send([dict(role="user", content="a"*300001)]))
        self.assertIsNone(self.probe.previous)
