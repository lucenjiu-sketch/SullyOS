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
from codex_session import Session, Failure, failure, desktop_codex


class Tests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        @asynccontextmanager
        async def session():
            yield self
        self.finished = asyncio.Event()
        self.client = TestClient(TestServer(application("test", lambda s: None, session),
                                            handler_cancellation=True))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.headers = {"Authorization": "Bearer test", "Origin": ORIGIN}

    async def generate(self, model, inputs, schema):
        try:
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
