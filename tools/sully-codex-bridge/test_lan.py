from ipaddress import IPv4Interface
import ssl
import sys
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

import aiohttp
from aiohttp.test_utils import TestServer
from bridge import application, ORIGIN, IB_ORIGIN
from lan import certificate, allowed


class LanTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        interface = IPv4Interface("127.0.0.1/32")
        ctx, self.digest, pem = certificate(interface.ip)
        self.trust = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        self.trust.load_verify_locations(cadata=pem.decode("ascii"))
        self.server = TestServer(application("test", interface=interface))
        await self.server.start_server(ssl=ctx)
        self.addAsyncCleanup(self.server.close)
        self.url = self.server.make_url("/v1/models")
        self.client = aiohttp.ClientSession()
        self.addAsyncCleanup(self.client.close)

    @unittest.skipUnless(sys.platform == "win32", "Windows DPAPI")
    async def test_persistent_pairing(self):
        from pairing import pairing_key, PairingError
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.dpapi"
            first = pairing_key(path=path)
            self.assertNotIn(first.encode(), path.read_bytes())
            current = pairing_key(path=path)
            self.assertTrue(current == first)
            with patch.object(Path, "replace", side_effect=PermissionError):
                with self.assertRaises(PairingError):
                    pairing_key(path=path, reset=True)
            self.assertTrue(pairing_key(path=path) == first)
            async with TestServer(application(lambda: current)) as srv:
                async def check(token, status):
                    async with self.client.get(srv.make_url("/missing"),
                            headers={"Authorization": "Bearer " + token}) as r:
                        self.assertEqual(r.status, status)
                await check(first, 404)
                current = pairing_key(path=path, reset=True)
                await check(first, 401)
                await check(current, 404)
                self.assertTrue(pairing_key(path=path) == current)
            path.write_bytes(b"corrupt")
            with self.assertRaises(PairingError):
                pairing_key(path=path)
            self.assertEqual(path.read_bytes(), b"corrupt")
            self.assertTrue(pairing_key(path=path, reset=True) != current)

    async def test_cert(self):
        with self.assertRaises(aiohttp.ClientConnectorCertificateError):
            await self.client.get(self.url)
        with self.assertRaises(aiohttp.ServerFingerprintMismatch):
            await self.client.get(self.url, ssl=aiohttp.Fingerprint(bytes(32)))
        for trust in (self.trust, aiohttp.Fingerprint(self.digest)):
            r = await self.client.get(self.url, ssl=trust)
            self.assertEqual(r.status, 401)
            await r.read()

    async def test_origin(self):
        for origin, expected in [(ORIGIN, 204), (IB_ORIGIN, 204), ("https://other.invalid", 403)]:
            response = await self.client.options(self.url, ssl=self.trust, headers={
                "Origin": origin, "Access-Control-Request-Private-Network": "true"})
            self.assertEqual(response.status, expected)
            self.assertEqual(response.headers.get("Access-Control-Allow-Private-Network"),
                             "true" if expected == 204 else None)
            await response.read()

    def test_subnet(self):
        network = IPv4Interface("192.168.1.7/24")
        self.assertTrue(allowed("192.168.1.58", network))
        for addr in ("192.168.2.1", "203.0.113.1", "::1", None):
            self.assertFalse(allowed(addr, network))

    async def test_plaintext_rejected(self):
        async with TestServer(application("test", interface=IPv4Interface("127.0.0.1/32"))) as srv:
            r = await self.client.get(srv.make_url("/v1/models"), headers={"Authorization": "Bearer test"})
            self.assertEqual(r.status, 403)
            await r.read()

    @unittest.skipUnless(sys.platform == "win32", "Windows DPAPI")
    async def test_reopen(self):
        from identity_store import load_issuer
        ip = IPv4Interface("127.0.0.1/32").ip
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            first = load_issuer(ip, create=True, folder=folder)
            self.assertNotIn(b"PRIVATE KEY", (folder / "lan-issuer.dpapi").read_bytes())
            _, digest, pem = certificate(ip, first)
            next_context, next_digest, _ = certificate(ip, load_issuer(ip, folder=folder))
            self.assertEqual(digest, next_digest)
            trust = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            trust.load_verify_locations(cadata=pem.decode("ascii"))
            with self.assertRaises(ValueError):
                load_issuer(IPv4Interface("127.0.0.2/32").ip, folder=folder)
            with self.assertRaises(aiohttp.ClientConnectorCertificateError):
                await self.client.get(self.url, ssl=trust)
            srv = TestServer(application("test"))
            await srv.start_server(ssl=next_context)
            async with srv:
                async with self.client.get(srv.make_url("/v1/models"), ssl=trust) as response:
                    self.assertEqual(response.status, 401)
