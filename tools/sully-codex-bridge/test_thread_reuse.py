import asyncio
import json
import unittest
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

from aiohttp.test_utils import TestClient, TestServer
from bridge import IB_ORIGIN, ORIGIN, UsageStats, application
from codex_session import ChatOptions, Failure, Session
from context_probe import ContextProbe
from thread_reuse import ThreadReuser


class FakeProc:
    def __init__(self, alive=True):
        self.returncode = None if alive else 1


class FakeSession:
    def __init__(self, idx, *, fail_on_reuse=False, fail_mid_stream=False, cached_on_reuse=900):
        self.idx = idx
        self.proc = FakeProc(True)
        self.closed = False
        self.calls = []
        self.fail_on_reuse = fail_on_reuse
        self.fail_mid_stream = fail_mid_stream
        self.cached_on_reuse = cached_on_reuse
        self.thread_effort = "medium"
        self.last_thread_id = None

    async def models(self):
        return ["gpt-6.3-astra"]

    async def generate(self, model, inputs, schema, *, options, thread_id=None):
        self.calls.append((model, inputs, schema, options, thread_id))
        if thread_id is not None and self.fail_on_reuse:
            raise OSError("idle process crashed")
        tid = thread_id or f"ephemeral-{self.idx}"
        self.last_thread_id = tid
        yield f"回复-{self.idx}-{len(self.calls)}"
        if self.fail_mid_stream:
            raise Failure("中断")
        cached = self.cached_on_reuse if thread_id is not None else 0
        yield dict(
            prompt_tokens=1000,
            completion_tokens=15,
            prompt_tokens_details={"cached_tokens": cached},
            completion_tokens_details={"reasoning_tokens": 0},
        )


class ThreadReuseTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.now = 1000.0
        self.sessions = []
        self.fail_next_reuse = False
        self.fail_next_mid = False
        self.next_cached_on_reuse = 900
        self.lines = []
        self.totals = []
        self.options = ChatOptions()
        self.probe = ContextProbe(lambda _: None)
        self.reuser = ThreadReuser(enabled=True, max_threads=2, idle_seconds=600, clock=lambda: self.now)

        @asynccontextmanager
        async def factory():
            s = FakeSession(
                len(self.sessions) + 1,
                fail_on_reuse=self.fail_next_reuse,
                fail_mid_stream=self.fail_next_mid,
                cached_on_reuse=self.next_cached_on_reuse,
            )
            self.fail_next_reuse = False
            self.fail_next_mid = False
            self.sessions.append(s)
            try:
                yield s
            finally:
                s.closed = True

        self.client = TestClient(
            TestServer(
                application(
                    "test",
                    self.lines.append,
                    factory,
                    stats=UsageStats(self.totals.append),
                    probe=self.probe,
                    options=lambda: self.options,
                    reuser=self.reuser,
                ),
                handler_cancellation=True,
            )
        )
        await self.client.start_server()
        self.addAsyncCleanup(self.reuser.close_all)
        self.addAsyncCleanup(self.client.close)
        self.ib_headers = {"Authorization": "Bearer test", "Origin": IB_ORIGIN}

    async def post_ib(self, rows, *, stream=True, cache_key="ib_wenchuan", response_format=None, origin=IB_ORIGIN):
        body = dict(model="gpt-6.3-astra", stream=stream, messages=rows)
        if cache_key is not None:
            body["prompt_cache_key"] = cache_key
        if response_format is not None:
            body["response_format"] = response_format
        headers = {"Authorization": "Bearer test", "Origin": origin}
        res = await self.client.post("/v1/chat/completions", headers=headers, json=body)
        text = await res.text()
        return res.status, text

    async def test_strict_append_reuses_thread_and_sends_delta(self):
        self.probe.enable(True)
        rows = [
            dict(role="system", content="你是闻川"),
            dict(role="user", content="第一句秘密内容"),
        ]
        st1, _ = await self.post_ib(rows, stream=True)
        self.assertEqual(st1, 200)
        self.assertEqual(len(self.sessions), 1)
        self.assertFalse(self.sessions[0].closed)
        self.assertIn("（新线程）", self.lines[-1])

        rows.append(dict(role="assistant", content="回复-1-1"))
        rows.append(dict(role="user", content="第二句"))
        st2, _ = await self.post_ib(rows, stream=False)
        self.assertEqual(st2, 200)
        self.assertEqual(len(self.sessions), 1)
        self.assertEqual(len(self.sessions[0].calls), 2)
        _, delta_inputs, _, _, tid = self.sessions[0].calls[1]
        self.assertEqual(tid, "ephemeral-1")
        self.assertEqual(json.loads(delta_inputs[0]["text"]), [dict(role="user", content="第二句")])
        self.assertIn("（续聊）", self.lines[-1])
        self.assertIn("90.00%", self.lines[-1])
        # Probe still received full prompt and detected reuse candidate cleanly.
        self.assertIn("复用候选 1/1", self.probe.report())
        # No plaintext leaked in stored slot state.
        self.assertNotIn("第一句秘密内容", repr(self.reuser._slots))
        self.assertNotIn("回复-1-1", repr(self.reuser._slots))

    async def test_edit_delete_or_truncate_destroys_old_thread(self):
        rows = [dict(role="system", content="sys"), dict(role="user", content="old-secret")]
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)
        self.assertFalse(self.sessions[0].closed)

        # User deleted/edited old-secret and resent full history: must destroy session 1!
        edited = [dict(role="system", content="sys"), dict(role="user", content="fresh-msg")]
        await self.post_ib(edited)
        self.assertTrue(self.sessions[0].closed)
        self.assertEqual(len(self.sessions), 2)
        self.assertIsNone(self.sessions[1].calls[0][4])
        self.assertIn("（新线程）", self.lines[-1])

    async def test_auxiliary_json_request_does_not_evict_chat_thread(self):
        rows = [dict(role="system", content="sys"), dict(role="user", content="hello")]
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)

        # Auxiliary json_object request runs isolated and closes immediately.
        aux_rows = [dict(role="system", content="extract json"), dict(role="user", content="extract")]
        st_aux, _ = await self.post_ib(aux_rows, stream=False, response_format={"type": "json_object"})
        # FakeSession yields non-JSON text so bridge rejects with 502, still isolated.
        self.assertEqual(st_aux, 502)
        self.assertEqual(len(self.sessions), 2)
        self.assertTrue(self.sessions[1].closed)
        self.assertFalse(self.sessions[0].closed)

        # Next normal chat turn still reuses session 1!
        rows.extend([dict(role="assistant", content="回复-1-1"), dict(role="user", content="continue")])
        st_next, _ = await self.post_ib(rows)
        self.assertEqual(st_next, 200)
        self.assertEqual(len(self.sessions), 2)
        self.assertEqual(self.sessions[0].calls[1][4], "ephemeral-1")

    async def test_sully_origin_and_disabled_never_reuse(self):
        rows = [dict(role="user", content="hi")]
        await self.post_ib(rows, origin=ORIGIN)
        self.assertEqual(len(self.sessions), 1)
        self.assertTrue(self.sessions[0].closed)

        await self.reuser.set_enabled(False)
        await self.post_ib(rows, origin=IB_ORIGIN)
        self.assertEqual(len(self.sessions), 2)
        self.assertTrue(self.sessions[1].closed)

    async def test_crashed_idle_thread_falls_back_transparently(self):
        self.fail_next_reuse = True
        rows = [dict(role="user", content="turn1")]
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)

        rows.extend([dict(role="assistant", content="回复-1-1"), dict(role="user", content="turn2")])
        st, _ = await self.post_ib(rows)
        self.assertEqual(st, 200)
        self.assertTrue(self.sessions[0].closed)
        self.assertEqual(len(self.sessions), 2)
        # Fallback sent full prompt on fresh thread.
        sent = json.loads(self.sessions[1].calls[0][1][0]["text"])
        self.assertEqual(len(sent), 3)

    async def test_idle_timeout_and_lru_eviction(self):
        await self.post_ib([dict(role="user", content="a")], cache_key="ib_1")
        await self.post_ib([dict(role="user", content="b")], cache_key="ib_2")
        self.assertEqual(len(self.sessions), 2)
        self.assertFalse(self.sessions[0].closed)
        self.assertFalse(self.sessions[1].closed)

        # 3rd character evicts LRU (ib_1).
        await self.post_ib([dict(role="user", content="c")], cache_key="ib_3")
        self.assertTrue(self.sessions[0].closed)
        self.assertFalse(self.sessions[1].closed)
        self.assertFalse(self.sessions[2].closed)

        # Advance clock past idle_seconds -> prunes ib_2 and ib_3.
        self.now += 700
        await self.post_ib([dict(role="user", content="d")], cache_key="ib_2")
        self.assertTrue(self.sessions[1].closed)
        self.assertTrue(self.sessions[2].closed)

    async def test_image_reuse_safety(self):
        img1 = {"type": "image_url", "image_url": {"url": "data:image/png;base64,dGVzdA=="}}
        img2 = {"type": "image_url", "image_url": {"url": "data:image/png;base64,bmV3"}}
        img3 = {"type": "image_url", "image_url": {"url": "data:image/png;base64,dGhpcmQ="}}
        img4 = {"type": "image_url", "image_url": {"url": "data:image/png;base64,Zm91cnRo"}}
        rows = [dict(role="user", content=[dict(type="text", text="看图"), img1])]
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)

        # Same old image kept, new text-only message -> reuses with 0 delta images!
        rows.extend([dict(role="assistant", content="回复-1-1"), dict(role="user", content="这张好看吗")])
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)
        self.assertEqual(len(self.sessions[0].calls[1][1]), 1)

        # Appending a second image while keeping img1 unchanged -> reuses and sends only img2 with [图片2]!
        rows.extend([dict(role="assistant", content="回复-1-2"),
                     dict(role="user", content=[dict(type="text", text="再看一张"), img2])])
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)
        self.assertFalse(self.sessions[0].closed)
        delta_inputs_3 = self.sessions[0].calls[2][1]
        self.assertEqual(len(delta_inputs_3), 2)
        self.assertIn("[图片2]", delta_inputs_3[0]["text"])
        self.assertEqual(delta_inputs_3[1]["url"], img2["image_url"]["url"])

        # Appending two images in a single turn -> reuses and sends only [img3, img4] with [图片3][图片4]!
        rows.extend([dict(role="assistant", content="回复-1-3"),
                     dict(role="user", content=[dict(type="text", text="一次两张"), img3, img4])])
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)
        delta_inputs_4 = self.sessions[0].calls[3][1]
        self.assertEqual(len(delta_inputs_4), 3)
        self.assertIn("[图片3][图片4]", delta_inputs_4[0]["text"])
        self.assertEqual(delta_inputs_4[1]["url"], img3["image_url"]["url"])
        self.assertEqual(delta_inputs_4[2]["url"], img4["image_url"]["url"])

        # Follow-up pure-text turn after multi-image appends -> still reuses with 0 delta images!
        rows.extend([dict(role="assistant", content="回复-1-4"), dict(role="user", content="按编号描述四张图")])
        await self.post_ib(rows)
        self.assertEqual(len(self.sessions), 1)
        self.assertEqual(len(self.sessions[0].calls[4][1]), 1)

        # Replacing an old image -> must destroy old thread and rebuild!
        replaced = [dict(role="user", content=[dict(type="text", text="看图"), img2]), *rows[1:],
                    dict(role="assistant", content="回复-1-5"), dict(role="user", content="换图了")]
        await self.post_ib(replaced)
        self.assertTrue(self.sessions[0].closed)
        self.assertEqual(len(self.sessions), 2)
        self.assertIsNone(self.sessions[1].calls[0][4])

        # Reordering old images -> must destroy old thread and rebuild!
        reordered = [
            dict(role="user", content=[dict(type="text", text="第一轮"), img1, img2]),
        ]
        await self.post_ib(reordered)
        self.assertEqual(len(self.sessions), 3)
        swapped = [
            dict(role="user", content=[dict(type="text", text="第一轮"), img2, img1]),
            dict(role="assistant", content="回复-3-1"),
            dict(role="user", content="顺序变了"),
        ]
        await self.post_ib(swapped)
        self.assertTrue(self.sessions[2].closed)
        self.assertEqual(len(self.sessions), 4)
        self.assertIsNone(self.sessions[3].calls[0][4])

        # Removing an old image -> must destroy old thread and rebuild!
        removed = [
            dict(role="user", content=[dict(type="text", text="第一轮"), img2]),
            dict(role="assistant", content="回复-4-1"),
            dict(role="user", content="删图了"),
        ]
        await self.post_ib(removed)
        self.assertTrue(self.sessions[3].closed)
        self.assertEqual(len(self.sessions), 5)
        self.assertIsNone(self.sessions[4].calls[0][4])

    async def test_session_generate_with_thread_id_skips_models_and_start(self):
        rpc = Session(None)
        rpc._models = {"test": ["text"]}
        rpc.thread_effort = "medium"
        rpc.call = AsyncMock(return_value={"turn": {"id": "t2"}})
        rpc.start = AsyncMock()
        rpc.read = AsyncMock(side_effect=[
            dict(method="item/agentMessage/delta", params={"threadId": "tid-1", "turnId": "t2", "delta": "ok"}),
            dict(method="thread/tokenUsage/updated", params={"threadId": "tid-1", "turnId": "t2",
                 "tokenUsage": {"last": dict(inputTokens=500, cachedInputTokens=480, outputTokens=2, totalTokens=502)}}),
            dict(method="turn/completed", params={"threadId": "tid-1", "turnId": "t2",
                 "turn": {"id": "t2", "status": "completed"}}),
        ])
        events = [v async for v in rpc.generate("test", [dict(type="text", text="hi")], thread_id="tid-1")]
        rpc.start.assert_not_called()
        self.assertEqual(events[0], "ok")
        self.assertEqual(events[-1]["prompt_tokens_details"]["cached_tokens"], 480)
        # Rejects image on non-vision model even when reusing thread_id.
        with self.assertRaisesRegex(Failure, "不支持图片"):
            await anext(rpc.generate("test", [dict(type="text", text="hi"), dict(type="image", url="x")],
                                     thread_id="tid-1"))

    async def test_diagnostics_log_rebuild_vs_upstream_miss_and_summary_without_plaintext(self):
        self.probe.enable(True)
        secret_summary = "这是绝密摘要正文内容XYZ"
        secret_msg = "这是绝密聊天正文内容ABC"
        sum_head = "【对话历史备忘（此为后台参考信息，不要向对方复述或提及此段内容的存在）】\n"

        # Turn 1: cold start, no summary
        rows = [dict(role="system", content="系统人设"), dict(role="user", content=secret_msg)]
        await self.post_ib(rows)

        # Turn 2: summary injected in first user message -> active rebuild by bridge!
        rows2 = [
            dict(role="system", content="系统人设"),
            dict(role="user", content=sum_head + "此段由截至 2026年12月31日 的对话压缩而来。\n" + secret_summary + "\n\n" + secret_msg),
            dict(role="assistant", content="回复-1-1"),
            dict(role="user", content="第二句"),
        ]
        await self.post_ib(rows2)

        # Turn 3: assistant reply altered (simulating stripped tag) -> active rebuild!
        rows3 = [
            *rows2,
            dict(role="assistant", content="回复被改写"),
            dict(role="user", content="第三句"),
        ]
        await self.post_ib(rows3)

        # Turn 4: system prompt changed -> active rebuild!
        rows4 = [
            dict(role="system", content="系统人设-新增核心记忆"),
            *rows3[1:],
            dict(role="assistant", content="回复-3-1"),
            dict(role="user", content="第四句"),
        ]
        self.next_cached_on_reuse = 0
        await self.post_ib(rows4)

        # Turn 5: strict append -> thread IS reused, but upstream returns cached=0 -> upstream cache miss!
        rows5 = [
            *rows4,
            dict(role="assistant", content="回复-4-1"),
            dict(role="user", content="第五句"),
        ]
        await self.post_ib(rows5)

        report = self.probe.report()
        self.assertIn("线程：新线程（连接器主动重建：首次建槽（无已有线程））", report)
        self.assertIn("线程：新线程（连接器主动重建：第 2 条消息（user）前缀变动）", report)
        self.assertIn("IB 摘要：新增", report)
        self.assertIn("线程：新线程（连接器主动重建：上轮回复内容不一致）", report)
        self.assertIn("IB 摘要：未变", report)
        self.assertIn("线程：新线程（连接器主动重建：第 1 条消息（system）前缀变动）", report)
        self.assertIn("线程：复用（续聊） · 上游缓存 0/1,000（0.0%） · 归因：上游缓存未命中", report)
        self.assertIn("前缀首差：", report)
        # Strictly zero plaintext leaked into report.
        self.assertNotIn(secret_summary, report)
        self.assertNotIn(secret_msg, report)
        self.assertNotIn("系统人设", report)


if __name__ == "__main__":
    unittest.main()
