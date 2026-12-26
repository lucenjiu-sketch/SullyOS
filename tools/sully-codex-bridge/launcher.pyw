"""Windows desktop launcher. LAN requires explicit opt-in on each launch."""
import asyncio
import secrets
import tkinter as tk
from tkinter import ttk

from aiohttp import web
from bridge import application
from codex_session import connect, Failure

URL = "http://127.0.0.1:8765/v1"


async def main():
    root = tk.Tk()
    root.title("Sully · Codex 聊天连接器")
    root.resizable(False, False)
    panel = ttk.Frame(root, padding=22)
    panel.grid()
    state = tk.StringVar(value="正在连接 ChatGPT…")
    detail = tk.StringVar(value="仅限本机试用，关闭窗口即停止服务")
    key = "sk-sully-" + secrets.token_urlsafe(32)
    address = tk.StringVar(value=URL)
    identity = tk.StringVar()
    lan_runner = None
    lan_task = None
    lan_key = None
    closing = asyncio.Event()
    root.protocol("WM_DELETE_WINDOW", closing.set)

    def copy(text):
        root.clipboard_clear()
        root.clipboard_append(text)
        detail.set("已复制。请勿将局域网密钥保存到会同步的角色 API。")

    ttk.Label(panel, textvariable=state, font=("Microsoft YaHei UI", 12, "bold")).grid(
        row=0, columnspan=2, sticky="w", pady=(0, 14))
    ttk.Label(panel, textvariable=address).grid(row=1, columnspan=2, sticky="w")
    buttons = []
    for i, (title, value) in enumerate([("复制地址", address.get), ("复制本次密钥", lambda: lan_key or key)]):
        button = ttk.Button(panel, text=title, state="disabled", command=lambda v=value: copy(v()))
        button.grid(row=2, column=i, sticky="ew", pady=12)
        buttons.append(button)
    ttk.Label(panel, textvariable=detail, width=54, wraplength=380).grid(
        row=3, columnspan=2, sticky="w", pady=6)
    ttk.Label(panel, textvariable=identity, wraplength=380).grid(row=4, columnspan=2, sticky="w")
    ttk.Label(panel, text="仅在可信 Wi-Fi 下开启，使用配对的糯米机测试包。").grid(row=5, columnspan=2, pady=6)
    lan_button = ttk.Button(panel, text="开启局域网", state="disabled")
    lan_button.grid(row=6, column=0, sticky="ew")
    ttk.Button(panel, text="停止并退出", command=closing.set).grid(row=6, column=1, sticky="ew")
    runner = web.AppRunner(application(key, detail.set), access_log=None,
                           handler_cancellation=True, shutdown_timeout=1)

    async def toggle_lan():
        nonlocal lan_runner, lan_key
        if lan_runner:
            await lan_runner.cleanup()
            lan_runner = lan_key = None
            identity.set("")
            address.set(URL)
            lan_button.configure(text="开启局域网", state="normal")
            detail.set("局域网已关闭，原局域网密钥已失效")
            return
        candidate = None
        detail.set("正在识别局域网…")
        try:
            from lan import detect, paired_certificate
            interface = await asyncio.to_thread(detect)
            ctx, fingerprint, _ = paired_certificate(interface.ip)
            token = "sk-sully-" + secrets.token_urlsafe(32)
            candidate = web.AppRunner(application(token, detail.set, interface=interface),
                                      access_log=None, handler_cancellation=True, shutdown_timeout=1)
            await candidate.setup()
            await web.TCPSite(candidate, str(interface.ip), 8765, ssl_context=ctx).start()
            lan_runner, lan_key = candidate, token
            address.set(f"https://{interface.ip}:8765/v1")
            identity.set("配对证书 SHA-256\n" + fingerprint.hex().upper()[:32] + "\n" + fingerprint.hex().upper()[32:])
            lan_button.configure(text="关闭局域网")
            detail.set("局域网已开启，请在糯米机测试包里刷新模型列表。")
        except ValueError as exc:
            detail.set(str(exc))
        except FileNotFoundError:
            detail.set("未找到配对证书，请使用原 Windows 账户。")
        except Exception:
            detail.set("局域网启动失败，请检查网卡、端口和证书组件。本机仍可用。")
        finally:
            if candidate is not None and candidate is not lan_runner:
                await candidate.cleanup()
            lan_button.configure(state="normal")

    def switch():
        nonlocal lan_task
        lan_button.configure(state="disabled")
        lan_task = asyncio.create_task(toggle_lan())

    lan_button.configure(command=switch)

    async def start():
        try:
            async with asyncio.timeout(35), connect() as rpc:
                models = await rpc.models()
                if not models:
                    raise Failure("账号暂无可用模型")
                model = "gpt-6.3-astra" if "gpt-6.3-astra" in models else next(iter(models))
                await rpc.start(model)
                plan = rpc.plan
            await runner.setup()
            await web.TCPSite(runner, "127.0.0.1", 8765).start()
            state.set(f"本机服务已启动 · {plan} · {model}")
            lan_button.configure(state="normal")
            for button in buttons:
                button.configure(state="normal")
        except Failure as exc:
            state.set("启动失败")
            detail.set(str(exc))
        except Exception:
            state.set("启动失败")
            detail.set("请检查 Codex 登录、网络和端口 8765 占用情况。")

    task = asyncio.create_task(start())
    try:
        while not closing.is_set():
            root.update()
            await asyncio.sleep(0.04)
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        if lan_task:
            await asyncio.gather(lan_task, return_exceptions=True)
        if lan_runner:
            await lan_runner.cleanup()
        await runner.cleanup()
        root.destroy()


if __name__ == "__main__":
    asyncio.run(main())
