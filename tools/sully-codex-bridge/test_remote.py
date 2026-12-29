import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from aiohttp.test_utils import TestClient, TestServer
from bridge import application, ORIGIN, IB_ORIGIN
import remote


class RemoteTests(unittest.IsolatedAsyncioTestCase):
    def test_identity(self):
        name = "computer.example.ts.net"
        status = {"BackendState": "Running", "Self": {"Online": True, "UserID": 4, "DNSName": name+"."},
                  "User": {"4": {"LoginName": "me@example.test"}}, "CertDomains": [name]}
        self.assertEqual(remote.identity(status), (name, "me@example.test"))
        for override in ({"CertDomains": []}, {"BackendState": "NeedsLogin"}, {"User": {}}):
            with self.assertRaises(remote.RemoteError):
                remote.identity({**status, **override})

    async def test_private_only(self):
        owner = "me@example.test"
        async with TestClient(TestServer(application("pair", remote_login=owner))) as client:
            base = {"Origin": ORIGIN, "Authorization": "Bearer pair"}
            for login, code in [(None, 403), ("other@example.test", 403), (owner, 404)]:
                headers = dict(base)
                if login:
                    headers["Tailscale-User-Login"] = login
                r = await client.get("/missing", headers=headers)
                self.assertEqual(r.status, code)
            req = {"Origin": ORIGIN, "Tailscale-User-Login": owner}
            self.assertEqual((await client.options("/v1/models", headers=req)).status, 204)
            self.assertEqual((await client.get("/v1/models", headers=req)).status, 401)
            req["Origin"] = IB_ORIGIN
            response = await client.options("/v1/chat/completions", headers=req)
            self.assertEqual(response.status, 204)
            self.assertEqual(response.headers["Access-Control-Allow-Origin"], IB_ORIGIN)
            self.assertEqual(response.headers["Access-Control-Allow-Private-Network"], "true")
            self.assertEqual((await client.get("/v1/models", headers=req)).status, 401)
            req["Tailscale-User-Login"] = "other@example.test"
            self.assertEqual((await client.options("/v1/models", headers=req)).status, 403)

    async def test_conflict(self):
        for config in [{"TCP":{"8765":{}}}, {"AllowFunnel":{"other.ts.net:8765":True}},
                       {"Foreground":{"k":{"Web":{"other.ts.net:8765":{}}}}}]:
            with patch.object(remote, "query", AsyncMock(return_value=config)), patch.object(remote, "spawn") as start:
                with self.assertRaises(remote.RemoteError):
                    await remote.serve("other.ts.net", 50123)
                start.assert_not_called()

    async def test_foreground(self):
        proc = SimpleNamespace()
        proc.stdout = asyncio.StreamReader()
        proc.stdout.feed_data(b"Available within your tailnet:\nhttps://computer.example.ts.net:8765/\n")
        proc.stdout.feed_eof()
        with patch.object(remote, "query", AsyncMock(return_value={})), patch.object(
                remote, "spawn", AsyncMock(return_value=proc)) as start:
            _, url = await remote.serve("computer.example.ts.net", 50123)
            self.assertEqual(url, "https://computer.example.ts.net:8765/v1")
            start.assert_awaited_once_with("serve", "--https=8765", "http://127.0.0.1:50123")
