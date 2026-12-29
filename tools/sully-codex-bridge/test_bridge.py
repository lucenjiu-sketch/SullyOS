import asyncio
import unittest
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, patch
from pathlib import Path
import os
import subprocess
import tempfile

from aiohttp.test_utils import TestClient, TestServer
from context_probe import ContextProbe
from bridge import application, adapt, ORIGIN, IB_ORIGIN, UsageStats
from codex_session import Session, Failure, failure, desktop_codex, ChatOptions, Summary


class Tests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        @asynccontextmanager
        async def session():
            yield self
        self.finished = asyncio.Event()
        self.options = ChatOptions()
        self.lines = []
        self.totals = []
        self.reports = []
        self.probe = ContextProbe(self.reports.append)
        self.client = TestClient(TestServer(application("test", self.lines.append, session,
                                                         stats=UsageStats(self.totals.append), probe=self.probe,
                                                         options=lambda: self.options),
                                            handler_cancellation=True))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.headers = {"Authorization": "Bearer test", "Origin": ORIGIN}

    async def models(self):
        return ["warm"]

    async def generate(self, model, inputs, schema, *, options):
        self.last_inputs = inputs
        try:
            if model == "summary":
                yield Summary("测试摘要")
            if model == "limited":
                raise failure("usageLimitExceeded")
            if model == "timeout":
                raise TimeoutError()
            if model == "offline":
                raise OSError()
            yield "半句"
            if model == "bubbles":
                yield "话\r"
                yield "\n\n第二句"
            if model in ("cold", "warm"):
                yield dict(prompt_tokens=100 if model == "cold" else 300, completion_tokens=20,
                           prompt_tokens_details={"cached_tokens": 0 if model == "cold" else 240},
                           completion_tokens_details={"reasoning_tokens": 10})
            if model == "cancel":
                await asyncio.sleep(15)
            if model == "partial":
                raise Failure("中断")
        finally:
            self.finished.set()

    async def chat(self, model):
        return await self.client.post("/v1/chat/completions", headers=self.headers,
                                      json=dict(stream=True, model=model,
                                                messages=[dict(role="user", content="你好")]))

    @unittest.skipUnless(os.name == "nt", "Windows desktop")
    def test_desktop_lookup(self):
        desktop_codex.cache_clear()
        self.addCleanup(desktop_codex.cache_clear)
        with tempfile.TemporaryDirectory() as folder, patch("codex_session.subprocess.run") as run:
            exe = Path(folder) / "app/resources/codex.exe"
            exe.parent.mkdir(parents=True)
            run.return_value.stdout = b""
            with self.assertRaises(Failure):
                desktop_codex()
            run.return_value.stdout = (folder + "\r\n").encode("utf-8-sig")
            with self.assertRaises(Failure):
                desktop_codex()
            exe.touch()
            self.assertEqual(desktop_codex(), str(exe))
            self.assertEqual(desktop_codex(), str(exe))
            self.assertEqual(run.call_count, 3)
            self.assertEqual(run.call_args.kwargs["creationflags"], subprocess.CREATE_NO_WINDOW)

    async def test_settings_and_output(self):
        for enabled in (False, True, False):
            self.options = ChatOptions("high", enabled)
            response = await self.client.post("/v1/chat/completions", headers=self.headers,
                json=dict(model="summary", messages=[dict(role="user", content="hi")]))
            msg = (await response.json())["choices"][0]["message"]
            self.assertEqual(msg["content"], "半句")
            self.assertEqual(msg.get("reasoning_content"), "测试摘要" if enabled else None)

    async def test_probe_transport(self):
        await (await self.chat("warm")).read()
        self.assertFalse(self.reports)
        self.probe.enable(True)
        await (await self.chat("warm")).read()
        self.assertIn("等待", self.reports[-1])
        response = await self.client.post("/v1/chat/completions", headers=self.headers,
            json=dict(model="warm", messages=[dict(role="user", content="你好")]))
        self.assertEqual((await response.json())["choices"][0]["message"]["content"], "半句")
        self.assertIn("全文相同", self.reports[-1])
        self.assertNotIn("你好", repr(self.reports))

    async def test_probe_hashes_only_visible_reply(self):
        self.probe.enable(True)
        self.options = ChatOptions("high", True)
        rows = [dict(role="user", content="private")]
        for streaming in (True, False, True):
            response = await self.client.post("/v1/chat/completions", headers=self.headers,
                json=dict(model="summary", messages=rows, stream=streaming))
            self.assertEqual(response.status, 200)
            await response.read()
            rows.extend([dict(role="assistant", content="半句"), dict(role="user", content="next")])
        self.assertIn("复用候选 2/2", self.probe.report())
        self.assertNotIn("半句", self.probe.report())
        await (await self.chat("partial")).read()
        self.assertIsNone(self.probe.previous)
        self.assertIn("失败或中断", self.probe.report())
        await (await self.chat("warm")).read()
        self.assertIn("基准 2", self.probe.report())

    async def test_image_probe_both_transports(self):
        self.probe.enable(True)
        image = {"type": "image_url", "image_url": {"url": "data:image/webp;base64,dGVzdA=="}}
        rows = [{"role": "user", "content": [image]}]
        for i in range(3):
            if i == 2:
                image["image_url"]["url"] = "data:image/webp;base64,bmV3"
            response = await self.client.post("/v1/chat/completions", headers=self.headers,
                json=dict(model="warm", messages=rows, stream=i != 1))
            self.assertEqual(response.status, 200)
            await response.read()
            rows.extend([dict(role="assistant", content="半句"), dict(role="user", content="next")])
        report = self.probe.report()
        self.assertIn("复用候选 1/2", report)
        self.assertIn("原有图片变化", report)
        self.assertNotIn("base64", report)

    async def test_bubble_diagnostics_stream_and_json(self):
        self.probe.enable(True)
        rows = [dict(role="user", content="hi")]
        for i in range(3):
            tail = dict(role="system", content=f"\n[System: 实时状态 (Live Context)]\n{i}")
            response = await self.client.post("/v1/chat/completions", headers=self.headers,
                json=dict(model="bubbles", messages=rows + [tail], stream=i != 1))
            self.assertEqual(response.status, 200)
            if i == 1:
                msg = (await response.json())["choices"][0]["message"]
                self.assertEqual(msg["content"], "半句话\r\n\n第二句")
            else:
                self.assertIn("[DONE]", await response.text())
            rows.extend([dict(role="assistant", content="[聊天] 半句话"),
                         dict(role="assistant", content="[聊天] 第二句"),
                         dict(role="user", content="next")])
        report = self.probe.report()
        self.assertIn("复用候选 0/2", report)
        self.assertIn("拆泡还原一致 2/2", report)
        self.assertIn("再还原气泡与聊天标记后 2/2", report)
        self.assertNotIn("第二句", report)

    async def test_usage_both_transports(self):
        await (await self.chat("cold")).read()
        self.assertIn("0.00%", self.lines[-1])
        response = await self.client.post("/v1/chat/completions", headers=self.headers,
            json=dict(model="warm", messages=[dict(role="user", content="hi")]))
        self.assertEqual((await response.json())["usage"]["prompt_tokens"], 300)
        self.assertIn("80.00%", self.lines[-1])
        self.assertIn("440 Token", self.totals[-1])
        self.assertIn("60.00%", self.totals[-1])
        await (await self.chat("timeout")).read()
        self.assertEqual(len(self.totals), 2)
        await (await self.chat("no-usage")).read()
        self.assertIn("缺用量 1 次", self.totals[-1])

    def test_missing_cache(self):
        stats = UsageStats(self.totals.append)
        line = stats.record(dict(prompt_tokens=90, completion_tokens=1))
        self.assertIn("未返回", line)
        self.assertIn("数据不全", self.totals[-1])
        self.assertIn("91 Token", self.totals[-1])
        self.assertIn("—", UsageStats().record(dict(prompt_tokens=0, completion_tokens=1,
                                                     prompt_tokens_details={"cached_tokens": 0})))

    async def test_summary_protocol(self):
        def event(method, **params):
            return dict(method=method, params=params)
        for enabled in (True, False):
            rpc = Session(None)
            rpc.call = AsyncMock(side_effect=[
                {"data": [{"model": "test", "supportedReasoningEfforts": [{"reasoningEffort": "high"}]}]},
                {"turn": {"id": "t"}}])
            rpc.start = AsyncMock(return_value="thread")
            rpc.read = AsyncMock(side_effect=[
                event("item/reasoning/textDelta", delta="ignored"),
                event("item/reasoning/summaryTextDelta", itemId="r", summaryIndex=0, delta="第一"),
                event("item/completed", item={"id":"r", "type":"reasoning",
                                             "summary":["第一段","第二段"], "content":["ignored"]}),
                event("item/agentMessage/delta", delta="正文"),
                event("thread/tokenUsage/updated", tokenUsage={"last":dict(
                    inputTokens=10, outputTokens=1, totalTokens=11)}),
                event("turn/completed", turn={"id":"t","status":"completed"})])
            options = ChatOptions("high" if enabled else None, enabled)
            events = [v async for v in rpc.generate("test", [], options=options)]
            self.assertEqual("".join(v.text for v in events if isinstance(v, Summary)),
                             "第一段\n\n第二段" if enabled else "")
            self.assertEqual([v for v in events if isinstance(v, str)], ["正文"])
            self.assertEqual(events[-1]["prompt_tokens_details"], {})
            params = rpc.call.call_args.kwargs
            self.assertEqual(params["summary"], "detailed" if enabled else "none")
            self.assertEqual(params.get("effort"), options.effort)

    async def test_unsupported_effort(self):
        rpc = Session(None)
        rpc.call = AsyncMock(return_value={"data":[{"model":"test"}]})
        with self.assertRaisesRegex(Failure, "不支持此思考强度"):
            await anext(rpc.generate("test", [], options=ChatOptions("ultra")))

    async def test_auth(self):
        for path in ["/v1/models", "/v1/chat/completions"]:
            self.assertEqual((await self.client.get(path)).status, 401)
            req = await self.client.options(path, headers={"Origin": ORIGIN})
            self.assertEqual(req.headers["Access-Control-Allow-Origin"], ORIGIN)
            bad = {**self.headers, "Origin": "https://untrusted.invalid"}
            self.assertEqual((await self.client.get(path, headers=bad)).status, 403)

    async def test_ib_browser(self):
        headers = {**self.headers, "Origin": IB_ORIGIN}
        for url in ("/v1/models", "/v1/chat/completions"):
            preflight = await self.client.options(url, headers={"Origin": IB_ORIGIN,
                "Access-Control-Request-Headers": "authorization,content-type",
                "Access-Control-Request-Method": "GET" if url.endswith("models") else "POST"})
            self.assertEqual(preflight.status, 204)
            self.assertEqual(preflight.headers["Access-Control-Allow-Origin"], IB_ORIGIN)
            self.assertIn("Authorization", preflight.headers["Access-Control-Allow-Headers"])
        async def fetch(origin):
            response = await self.client.get("/v1/models", headers={**headers, "Origin": origin})
            self.assertEqual(response.headers["Access-Control-Allow-Origin"], origin)
            self.assertEqual(response.headers["Vary"], "Origin")
            self.assertEqual((await response.json())["data"][0]["id"], "warm")
        await asyncio.gather(fetch(ORIGIN), fetch(IB_ORIGIN))
        for auth, code in (("", 401), ("Bearer test", 400)):
            response = await self.client.post("/v1/chat/completions",
                headers={**headers, "Authorization": auth}, json={})
            self.assertEqual(response.status, code)
            self.assertEqual(response.headers["Access-Control-Allow-Origin"], IB_ORIGIN)
        native = await self.client.get("/v1/models", headers={"Authorization": "Bearer test"})
        self.assertEqual(native.status, 200)
        self.assertNotIn("Access-Control-Allow-Origin", native.headers)

    async def test_reject_ambiguous_or_untrusted_origins(self):
        for origin in ["null", "https://other.github.io", IB_ORIGIN + ".example",
                       IB_ORIGIN + "/InternalBeyond-Mobile/", IB_ORIGIN.replace("https:", "http:")]:
            response = await self.client.options("/v1/models", headers={"Origin": origin})
            self.assertEqual(response.status, 403)
            self.assertNotIn("Access-Control-Allow-Origin", response.headers)
        response = await self.client.get("/v1/models", headers=[*self.headers.items(), ("Origin", IB_ORIGIN)])
        self.assertEqual(response.status, 403)

    async def test_ib_chat_transport(self):
        self.probe.enable(True)
        headers = {**self.headers, "Origin": IB_ORIGIN}
        rows = [dict(role="system", content="fictional")]
        for i in range(3):
            content = (f"[系统参考资料] 以下为系统注入的后台数据与执行结果，仅供参考。\n\n当前时间：10:0{i}。\n\n"
                       f"【想起的回忆（仅你可见）】\n- secret-{i}\n\n【用户当前消息】\nquestion-{i}")
            rows.append(dict(role="user", content=content))
            body = dict(model="warm", stream=i != 1, stream_options={"include_usage": True},
                        messages=rows, prompt_cache_key="ib_synthetic", max_tokens=900)
            response = await self.client.post("/v1/chat/completions", headers=headers, json=body)
            self.assertEqual(response.headers["Access-Control-Allow-Origin"], IB_ORIGIN)
            if body["stream"]:
                data = await response.text()
                self.assertIn('"cached_tokens": 240', data)
                self.assertIn("[DONE]", data)
            else:
                self.assertEqual((await response.json())["choices"][0]["message"]["content"], "半句")
            self.assertEqual(self.last_inputs, adapt(body)[0])
            if i == 0:
                rows[-1]["content"] = "question-0"
            rows.append(dict(role="assistant", content="半句"))
        report = self.probe.report()
        for stat in ("原样保留 1 轮 · 未重发 1 轮", "复用候选 1/2", "参考资料后可接续 2/2", "有替换 2 轮"):
            self.assertIn(stat, report)
        for private in ("ib_synthetic", "secret-", "question-"):
            self.assertNotIn(private, report + repr(self.probe.previous))
        await (await self.chat("warm")).read()
        self.assertIn("前端切换", self.probe.latest + self.reports[-1])

    async def test_failure(self):
        for name, code in [("limited", 429), ("timeout", 504), ("offline", 502)]:
            response = await self.chat(name)
            self.assertEqual(response.status, code)
            self.assertEqual((await response.json())["error"]["status"], code)

    async def test_partial(self):
        text = await (await self.chat("partial")).text()
        self.assertIn('"error"', text)
        self.assertNotIn("[DONE]", text)

    async def test_cancel(self):
        self.probe.enable(True)
        response = await self.chat("cancel")
        await response.content.readline()
        response.close()
        await asyncio.wait_for(self.finished.wait(), 3)
        self.assertIn("失败或中断", self.probe.report())
        self.assertIsNone(self.probe.previous)

    async def test_no_unverified_session(self):
        rpc = Session(None)
        rpc.call = AsyncMock(return_value={"thread": {"ephemeral": True}})
        with self.assertRaises(Failure):
            await rpc.start("test")

    def test_inputs(self):
        body = dict(model="test", messages=[dict(role="user", content="Hello")])
        with self.assertRaises(Failure):
            adapt(dict(body, tools=[{"type":"function"}]))
        for url in ("file:///private", "http://localhost", "data:image/png;base64,?"):
            body["messages"][0]["content"] = [dict(type="image_url", image_url={"url":url})]
            with self.assertRaises(Failure):
                adapt(body)


if __name__ == "__main__":
    unittest.main()
