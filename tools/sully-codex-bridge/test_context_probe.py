import unittest
from bridge import adapt
from codex_session import ChatOptions
from context_probe import ContextProbe
from context_diagnostics import ReplyFingerprint, recall_diff, recall_items
from test_cache_probe import fixture


def photo(*payloads):
    return dict(role="user", content=[
        dict(type="image_url", image_url={"url": "data:image/png;base64," + value})
        for value in payloads])


def live(*items, clock="10:00"):
    memory = ""
    if items:
        memory = ("### 记忆宫殿 (Memory Palace)\n"
                  "以下是你脑海中浮现的相关记忆片段，它们可能影响你此刻的感受和反应：\n\n"
                  + "\n\n".join(items) + "\n\n")
    return dict(role="system", content=("\n[System: 实时状态 (Live Context)]\n\n"
        "### 当前时间 (Now)\n现在是 " + clock + "\n\n" + memory + "### 当前情绪\n安静"))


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

    def complete(self, rows, text="blue", tokens=100, ticket=None, success=True, **options):
        ticket = ticket or self.probe.begin()
        inputs, schema = adapt(dict(messages=rows, model="test"))
        for chunk in (text[:1], text[1:]):
            self.probe.chunk(ticket, chunk)
        self.probe.finish(ticket, 1, inputs, "test", schema, ChatOptions(), "text", success, tokens, **options)
        return self.probe.report()

    def ib_message(self, value, clock="09:00", memory="星星", image="YQ==", wrapper=True):
        text = "固定摘要\n"
        if wrapper:
            text += ("[系统参考资料] 以下为系统注入的后台数据与执行结果，仅供参考。\n\n"
                     f"当前时间：{clock}。\n\n【想起的回忆（仅你可见）】用得上就自然用进对话。\n"
                     f"- 湖畔\n- {memory}\n\n【关于测试名字的记忆档案 · 这次聊到的（仅你可见）】\n"
                     "- 档案内容\n\n【用户当前消息】\n")
        row = photo(image)
        row["content"].append(dict(type="text", text=text + value))
        return row

    def test_ib_reference_preserves_images_summary_and_memory_counts(self):
        self.complete([self.ib_message("one")], ib=True)
        report = self.complete([self.ib_message("one", wrapper=False), dict(role="assistant", content="blue"),
                                self.ib_message("two", "09:01", "月亮")], ib=True)
        for label in ("复用候选 0/1", "IB 上轮参考资料未重发", "参考资料后可接续 1/1",
                      "保留 2、新增 1、移出 1", "时间  1 轮", "记忆召回  1 轮", "仅追加图片"):
            self.assertIn(label, report)
        for private in ("固定摘要", "星星", "档案内容", "测试名字", "月亮", "09:01", "YQ=="):
            self.assertNotIn(private, report + repr(self.probe.previous))

    def test_ib_trial_refuses_other_edits(self):
        head = dict(role="system", content="system")
        for reason in ("开头系统变化", "历史改写或范围移动", "回复内容不一致", "原有图片变化", "对话截短"):
            with self.subTest(reason=reason):
                self.probe.enable(True)
                prior = [head, self.ib_message("one")]
                if reason == "对话截短":
                    prior.insert(1, dict(role="assistant", content="earlier"))
                self.complete(prior, ib=True)
                rows = [dict(head), self.ib_message("one", wrapper=False),
                        dict(role="assistant", content="blue"), self.ib_message("two")]
                if reason == "开头系统变化":
                    rows[0]["content"] += "!"
                elif reason == "历史改写或范围移动":
                    rows[1] = self.ib_message("edited", wrapper=False)
                elif reason == "回复内容不一致":
                    rows[2]["content"] = "changed"
                elif reason == "原有图片变化":
                    rows[1] = self.ib_message("one", wrapper=False, image="Yg==")
                else:
                    rows = [head, self.ib_message("two")]
                report = self.complete(rows, ib=True)
                self.assertIn(reason, report)
                self.assertIn("复用候选 0/1", report)
                self.assertIn("参考资料后可接续 0/1", report)

    def test_ib_ambiguous_or_missing_wrapper_and_scope(self):
        first = [self.ib_message("one")]
        follow = [*first, dict(role="assistant", content="blue"), self.ib_message("two")]
        self.complete(first, ib=True, cache_key="ib_private")
        report = self.complete(follow, ib=True, cache_key="ib_other")
        self.assertIn("IB 缓存标识变化", report)
        self.assertNotIn("ib_other", report + repr(self.probe.previous))
        self.assertNotIn("参考资料后可接续", report)
        for row in (self.ib_message("two\n\n【用户当前消息】\nquote"), self.ib_message("two", wrapper=False)):
            self.probe.enable(True)
            self.complete(first, ib=True)
            report = self.complete([*follow[:-1], row], ib=True)
            self.assertIn("复用候选 1/1", report)
            self.assertIn("IB 参考资料未对齐", report)
            self.assertEqual(self.probe.diagnostics.ib_checked, 0)
        self.probe.enable(True)
        self.complete(first)
        report = self.complete(follow)
        self.assertNotIn("IB 上轮参考资料", report)

    def test_cumulative_strict_append_and_usage(self):
        first, follow = self.rows[:2]
        self.complete(first)
        self.complete(follow, tokens=300)
        self.complete(follow)
        report = self.complete(first)
        self.assertIn("复用候选 1/2（50.0%）", report)
        self.assertIn("候选轮输入占比 75.0%", report)
        self.assertIn("对话截短", report)
        self.assertIn("基准 1 · 无法判断 1", report)
        self.assertIn("相同请求或重试", report)
        self.assertIn("用量不全", self.complete(follow, tokens=None))

    def test_seven_turns_same_picture_changing_tail(self):
        rows = [photo("cHJpdmF0ZQ==")]
        for i in range(7):
            tail = dict(role="system", content=f"### 当前时间 (Now)\n现在是 {i}")
            report = self.complete(rows + [tail])
            rows += [dict(role="assistant", content="[聊天] blue"), dict(role="user", content="next")]
        self.assertIn("基准 1 · 无法判断 0", report)
        self.assertIn("需重建 6 · 其中仅尾段 6", report)
        self.assertIn("时间  6 轮", report)
        self.assertIn("带图 7 轮 · 图片与上轮完全相同 6 轮", report)
        for secret in ("data:image", "cHJpdmF0ZQ==", "private"):
            self.assertNotIn(secret, repr(vars(self.probe)) + repr(self.lines) + report)
        self.probe.enable(False)
        self.assertIsNone(self.probe.previous)
        self.assertEqual((self.probe.same_images, self.probe.with_images), (0, 0))

    def test_image_prefix_retained_and_extended(self):
        rows = [photo("QQ==")]
        self.complete(rows)
        rows += [dict(role="assistant", content="blue"), dict(role="user", content="next")]
        self.assertIn("复用候选 1/1", self.complete(rows))
        rows += [dict(role="assistant", content="blue"), photo("Qg==")]
        report = self.complete(rows)
        self.assertIn("复用候选 2/2", report)
        self.assertIn("图片 1→2 张", report)
        self.assertIn("相同请求或重试", self.complete(rows))

    def test_image_change_even_when_text_is_identical(self):
        self.complete([photo("QQ==", "Qg==")])
        report = self.complete([photo("Qg==", "QQ==")])
        self.assertIn("图片顺序变化", report)
        self.assertIn("文字相同", report)
        self.assertNotIn("重试", report)
        self.assertIn("原有图片变化", self.complete([photo("Qg==", "Qw==")]))
        report = self.complete([dict(role="user", content="[图片1][图片2]")])
        self.assertIn("图片减少", report)
        self.assertIn("需重建 3", report)
        self.assertIn("图片新增但文字未变", self.complete([photo("QQ==", "Qg==")]))

    def test_changed_image_blocks_candidate_and_tail_only(self):
        added = [dict(role="assistant", content="blue"), dict(role="user", content="next")]
        for tail in ([], [dict(role="system", content="state")]):
            self.probe.enable(True)
            self.complete([photo("QQ==")] + tail)
            self.complete([photo("Qg==")] + added + tail)
            self.assertIn("原有图片变化", self.probe.recent[-1])
            self.assertEqual(self.probe.counts["复用候选"], 0)
            self.assertEqual(self.probe.tail_only, 0)

    def test_tail_only_and_known_headings(self):
        first, follow = self.rows[:2]
        def state(t, memory):
            return dict(role="system", content=(
                "[System: 实时状态 (Live Context)]\n### 当前时间 (Now)\n现在是 " + t +
                "\n\n### 记忆宫殿 (Memory Palace)\n片段如下\n\n" + memory +
                "\n\n### 当前内心想法\n不变\n\n### PRIVATE_HEADER\nSECRET"))
        self.complete(first[:-1] + [state("10:00", "PRIVATE_A")])
        tagged = dict(role="assistant", content="[2026-01-01 10:00] [聊天] blue")
        rows = first[:-1] + [tagged, follow[-2], state("10:01", "PRIVATE_B")]
        report = self.complete(rows)
        self.assertIn("其中仅尾段 1", report)
        self.assertIn("需重建 1", report)
        self.assertIn("回复带聊天标记", report)
        self.assertIn("时间  1 轮", report)
        self.assertIn("记忆召回  1 轮", report)
        self.assertNotIn("内心想法", report)
        report = self.complete(rows[:-1] + follow[-3:-1] + rows[-1:])
        self.assertIn("末尾系统移位", report)
        self.assertIn("其中仅尾段 2", report)
        for word in ("PRIVATE", "SECRET", "blue", "10:01", "garden"):
            self.assertNotIn(word, repr(vars(self.probe)) + report + repr(self.lines))

    def test_mismatched_missing_and_split_replies(self):
        first, follow = self.rows[:2]
        for rows, reason in [
            (follow, "回复内容不一致"),
            (first + follow[-2:], "未见上轮回复"),
            (first + follow[-3:-2] + follow[-3:], "回复拆分"),
            (first + follow[-3:-2], "续写"),
        ]:
            self.probe.enable(True)
            self.complete(first, text="not the same")
            self.assertIn(reason, self.complete(rows))
            self.assertEqual(self.probe.counts["复用候选"], 0)
            self.assertEqual(self.probe.tail_only, 0)

    def test_reply_stream_boundaries_keep_spaces_and_punctuation(self):
        text = "  A B！ \r\n \n --- \u2028第 二\u2029 尾句  "
        h = ReplyFingerprint(self.probe.key)
        for ch in text:
            h.update(ch)
        raw, lines = h.finish()
        self.assertEqual(raw, self.probe.digest(text))
        self.assertEqual(lines, tuple(map(self.probe.digest, ["A B！", "第 二", "尾句"])))
        h = ReplyFingerprint(self.probe.key)
        h.update("line\n" * 1024)
        self.assertEqual(h.finish()[1], ())

    def test_four_rounds_reconstructed_bubbles_and_live_memory(self):
        a = "**[卧室 · 片段]** (重要性: 2)\nPRIVATE_A"
        b = "**[书房 · 片段]** 📦 **事件盒：PRIVATE_B**\n- 小结\n_新增片段_：\n- 一\n- 二"
        c = "**[客厅 · 片段]** (重要性: 3)\nPRIVATE_C"
        rows = [dict(role="system", content="stable"), photo("QQ==", "Qg==", "Qw==", "RA==")]
        for i, items in enumerate(((a, b), (b, a), (b, a, c), (a, c, c))):
            report = self.complete(rows + [live(*items, clock=str(i))], text="PRIVATE_REPLY\n第二句！")
            rows += [dict(role="assistant", content="[2026-01-01 10:00] [聊天] PRIVATE_REPLY"),
                     dict(role="assistant", content="[聊天] 第二句！"), dict(role="user", content="再说")]
        for item in ("复用候选 0/3", "需重建 3", "拆泡还原一致 3/3", "仅排除实时状态的复用率 0/3",
                     "再还原气泡与聊天标记后 3/3", "仅顺序变化 1 轮", "有新增 1 轮", "有替换 1 轮",
                     "累计保留 6 · 新增 2 · 移出 1", "图片与上轮完全相同 3 轮"):
            self.assertIn(item, report)
        self.assertNotIn("PRIVATE", report + repr(self.probe.previous) + repr(self.lines))
        self.probe.enable(False)
        self.assertEqual(self.probe.diagnostics.checked, 0)
        self.assertFalse(self.probe.diagnostics.recall)

    def test_live_projection_retains_other_guards(self):
        first = dict(role="system", content="rules")
        question = dict(role="user", content="问")
        reply = dict(role="assistant", content="blue")
        reminder = dict(role="system", content="reminder")
        base = [first, photo("QQ==")]
        for prior, text, tail, expected in [
                (base, [reply], [reminder], "可接续"),
                (base, [reply], [dict(reminder, content="changed")], "其他末尾提示变化"),
                ([first, photo("Qg==")], [reply], [reminder], "旧图片变化"),
                ([dict(first, content="edited"), base[1]], [reply], [reminder], "设定或旧消息变化"),
                (base, [dict(reply, content="blu"), dict(reply, content="e")], [reminder], "上轮回复未对上"),
                (base, [reply, first], [reminder], "新增消息结构不符")]:
            self.probe.enable(True)
            self.complete(base + [live(), reminder])
            self.complete(prior + text + [question, live(clock="10:01")] + tail)
            self.assertIn(expected, self.probe.recent[-1])
            self.assertEqual(self.probe.diagnostics.exact, int(expected == "可接续"))
            self.assertEqual(self.probe.diagnostics.normalized, int(expected == "可接续"))

    def test_diagnostics_exclude_retry_ambiguous_scope_and_modified_reply(self):
        user = dict(role="user", content="hi")
        rows = [user, live()]
        self.complete(rows)
        self.complete(rows, text="a b\nc")
        self.assertFalse(self.probe.diagnostics.checked)
        rows = [user, dict(role="assistant", content="ab"), dict(role="assistant", content="c"), user, live()]
        report = self.complete(rows)
        self.assertIn("拆泡还原一致 0/1", report)
        self.assertIn("再还原气泡与聊天标记后 0/1", report)
        self.complete(rows + [live()])
        self.send(rows, source=2)
        self.assertEqual(self.probe.diagnostics.checked, 1)

    def test_recall_counts_duplicates_notes_boxes_and_unknown(self):
        notes = "📌 **便利贴（近期重要事项）**\n说明\n- 甲\n- 甲"
        box = "**[卧室 · 记忆]** 📦 **事件盒：故事**\n- 甲\n- 乙"
        hopes = "> **窗台期盼**:\n> 说明\n> - 🔒 锚点: 一\n> - ✨ 期盼: 二"
        parse = lambda *items: recall_items(live(*items)["content"], self.probe.digest)
        all_items = parse(notes, box, hopes)
        self.assertEqual(len(all_items), 5)
        self.assertEqual(recall_diff(all_items, parse(notes, box)), ("有减少", 3, 0, 2))
        self.assertEqual(recall_diff(all_items, all_items), ("不变", 5, 0, 0))
        self.assertEqual(recall_diff(parse(), all_items), ("有新增", 0, 5, 0))
        self.assertIsNone(parse("unknown"))
        self.assertEqual(recall_diff(None, all_items)[0], "格式未识别")

    def test_combined_change_and_scope(self):
        first, follow = self.rows[:2]
        self.complete(first)
        rows = [dict(role="system", content="### 记忆系统 (Memory Bank)\nchanged"),
                *follow[2:-1], dict(role="system", content="new tail")]
        report = self.complete(rows)
        for name in ("开头系统变化", "历史改写或范围移动", "末尾系统变化", "记忆总结"):
            self.assertIn(name, report)
        self.assertEqual(self.probe.counts["需重建"], 1)
        self.assertEqual(self.probe.tail_only, 0)
        self.send(rows, source=2, model="private-model", options=ChatOptions("low"), schema={})
        report = self.probe.report()
        self.assertIn("连接切换、模型切换、思考设置、输出格式", report)
        self.assertNotIn("private-model", report)
        self.assertIn("需重建 2", report)

    def test_overlap_failure_and_reset(self):
        first, follow = self.rows[:2]
        self.complete(first)
        a, b = self.probe.begin(), self.probe.begin()
        self.complete(first, ticket=b)
        self.complete(follow, ticket=a)
        self.assertIsNone(self.probe.previous)
        self.assertIn("请求重叠  2 轮", self.probe.report())
        self.complete(first)
        self.complete(follow, success=False)
        self.assertIsNone(self.probe.previous)
        self.assertIn("基准 3 · 无法判断 3", self.complete(follow))
        ticket = self.probe.begin()
        self.probe.chunk(ticket, "private")
        self.probe.enable(False)
        self.assertFalse(self.probe.counts or self.probe.reasons or self.probe.recent)
        self.assertIsNone(self.probe.pending[ticket])
        self.probe.enable(True)
        self.complete(first, ticket=ticket)
        self.assertFalse(self.probe.pending or self.probe.previous or self.probe.counts)
        for _ in range(33):
            self.complete([dict(role="user", content="hi")])
        self.assertEqual(len(self.probe.recent), 30)
        self.assertIn("共 33 轮", self.probe.report())
