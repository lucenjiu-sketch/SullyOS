import asyncio
import unittest
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, patch
from pathlib import Path
import os
import subprocess
import tempfile

from aiohttp.test_utils import TestClient, TestServer
from bridge import application, adapt, ORIGIN
from codex_session import Session, Failure, failure, desktop_codex, ChatOptions, Summary


class Tests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        @asynccontextmanager
        async def session():
            yield self
        self.finished = asyncio.Event()
        self.options = ChatOptions()
        self.client = TestClient(TestServer(application("test", lambda s: None, session,
                                                         options=lambda: self.options),
                                            handler_cancellation=True))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.headers = {"Authorization": "Bearer test", "Origin": ORIGIN}

    async def generate(self, model, inputs, schema, *, options):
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
                event("turn/completed", turn={"id":"t","status":"completed"})])
            options = ChatOptions("high" if enabled else None, enabled)
            events = [v async for v in rpc.generate("test", [], options=options)]
            self.assertEqual("".join(v.text for v in events if isinstance(v, Summary)),
                             "第一段\n\n第二段" if enabled else "")
            self.assertEqual([v for v in events if isinstance(v, str)], ["正文"])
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
        response = await self.chat("cancel")
        await response.content.readline()
        response.close()
        await asyncio.wait_for(self.finished.wait(), 3)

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
