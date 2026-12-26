"""Foreground Tailscale Serve only. Never enable Funnel, change ACLs, or reset other services."""
import asyncio
import json
import os
from pathlib import Path
import re
import subprocess

PORT = 8765
CLI = Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Tailscale" / "tailscale.exe"


class RemoteError(Exception):
    pass


async def spawn(*args):
    if not CLI.is_file():
        raise RemoteError("电脑未安装 Tailscale。")
    return await asyncio.create_subprocess_exec(
        str(CLI), *args, stdin=subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)


async def stop(proc):
    if proc is not None and proc.returncode is None:
        try:
            proc.terminate()
        except ProcessLookupError:
            pass
        await proc.wait()


async def query(*args):
    proc = await spawn(*args, "--json")
    try:
        output, _ = await asyncio.wait_for(proc.communicate(), 8)
        if proc.returncode:
            raise RemoteError("无法读取 Tailscale 状态，请检查电脑是否登录。")
        return json.loads(output) or {}
    finally:
        await stop(proc)


def identity(status):
    device = status.get("Self") or {}
    if status.get("BackendState") != "Running" or not device.get("Online"):
        raise RemoteError("请先在电脑登录并连接 Tailscale。")
    user = (status.get("User") or {}).get(str(device.get("UserID")), {})
    login = user.get("LoginName")
    name = device.get("DNSName", "").rstrip(".").lower()
    if not login or not re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net", name):
        raise RemoteError("请检查电脑的 Tailscale 账号和 MagicDNS 设置。")
    if name not in (status.get("CertDomains") or []):
        raise RemoteError("请在 Tailscale 的 DNS 页面启用 HTTPS 证书后重试。")
    return name, login


def occupied(config):
    if str(PORT) in (config.get("TCP") or {}):
        return True
    for field in ("Web", "AllowFunnel"):
        if any(k.endswith(f":{PORT}") for k in (config.get(field) or {})):
            return True
    return any(occupied(c) for c in (config.get("Foreground") or {}).values())


async def serve(name, local_port):
    if occupied(await query("serve", "status")):
        raise RemoteError("Tailscale 的 8765 端口已被占用，未改动其他服务。")
    url = f"https://{name}:{PORT}"
    proc = await spawn("serve", f"--https={PORT}", f"http://127.0.0.1:{local_port}")
    try:
        async with asyncio.timeout(18):
            while line := await proc.stdout.readline():
                if line.strip().split(b" ", 1)[0].rstrip(b"/") == url.encode():
                    return proc, url + "/v1"
        raise RemoteError("Tailscale 未能开启远程服务，请检查 HTTPS 证书设置。")
    except BaseException:
        await stop(proc)
        raise
