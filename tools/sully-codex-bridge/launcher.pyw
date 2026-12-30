"""Windows desktop launcher. LAN requires explicit opt-in on each launch."""
import asyncio
import json
import os
from pathlib import Path
import secrets
import tkinter as tk
from tkinter import messagebox, ttk

from aiohttp import web
from bridge import application, UsageStats
from context_probe import ContextProbe
from codex_session import ChatOptions, connect, Failure
from pairing import PairingError, pairing_key
import remote
from thread_reuse import ThreadReuser

PREFS = Path(os.environ["LOCALAPPDATA"]) / "SullyCodexBridge" / "chat-options.json"
LABELS = {"low": "低", "medium": "中等", "high": "高", "xhigh": "很高",
          "max": "最大", "ultra": "极高", "persistent": "持续"}


def load_options():
    try:
        data = json.loads(PREFS.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            value = data.get("effort")
            return ChatOptions(value if isinstance(value, str) else None, data.get("summary") is True)
    except (OSError, ValueError):
        pass
    return ChatOptions()


def load_reuse():
    try:
        data = json.loads(PREFS.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data.get("ib_reuse") is True
    except (OSError, ValueError):
        pass
    return False

URL = "http://127.0.0.1:8765/v1"
PHONE_HINT = "IB 网页用远程。糯米机同一 Wi-Fi 下也可用局域网。"


async def main():
    root = tk.Tk()
    root.title("Sully / IB · Codex 聊天连接器")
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
    remote_task = None
    closing = asyncio.Event()
    root.protocol("WM_DELETE_WINDOW", closing.set)

    def copy(text):
        root.clipboard_clear()
        root.clipboard_append(text)
        detail.set("已复制。请勿将配对密钥同步到云端。" if lan_key else "已复制本机连接信息，仅限电脑本机。")

    ttk.Label(panel, textvariable=state, font=("Microsoft YaHei UI", 12, "bold")).grid(
        row=0, columnspan=2, sticky="w", pady=(0, 14))
    ttk.Label(panel, textvariable=address, wraplength=380).grid(row=1, columnspan=2, sticky="w")
    buttons = []
    for i, (title, value) in enumerate([("复制地址", address.get), ("复制本机密钥", lambda: lan_key or key)]):
        button = ttk.Button(panel, text=title, state="disabled", command=lambda v=value: copy(v()))
        button.grid(row=2, column=i, sticky="ew", pady=12)
        buttons.append(button)
    metrics = ttk.Frame(panel)
    metrics.grid(row=3, columnspan=2, sticky="w", pady=6)
    totals = tk.StringVar(value="本次启动暂无用量")
    stats = UsageStats(totals.set)
    ttk.Label(metrics, textvariable=detail, width=54, wraplength=380).pack(anchor="w")
    ttk.Label(metrics, textvariable=totals, wraplength=380).pack(anchor="w", pady=(4, 0))
    ttk.Label(panel, textvariable=identity, wraplength=380).grid(row=4, columnspan=2, sticky="w")
    hint = tk.StringVar(value=PHONE_HINT)
    ttk.Label(panel, textvariable=hint, wraplength=380).grid(row=5, columnspan=2, pady=6)
    lan_button = ttk.Button(panel, text="开启局域网", state="disabled")
    lan_button.grid(row=6, column=0, sticky="ew")
    remote_button = ttk.Button(panel, text="开启远程", state="disabled")
    remote_button.grid(row=6, column=1, sticky="ew")
    ttk.Button(panel, text="停止并退出", command=closing.set).grid(row=9, columnspan=2, pady=(10, 0))

    def reset_pairing():
        nonlocal lan_key
        if not messagebox.askyesno(
                "重置配对密钥", "旧密钥将无法发起新请求，所有配对手机都需要重新填写。\n确定重置吗？",
                parent=root, default=messagebox.NO, icon=messagebox.WARNING):
            return
        try:
            replacement = pairing_key(reset=True)
        except PairingError:
            detail.set("重置失败，原密钥未更换。请检查目录权限。")
            return
        if lan_key:
            lan_key = replacement
            detail.set("已重置。请复制新的配对密钥到手机。")
        else:
            detail.set("已重置。开启局域网或远程后即可复制新的配对密钥。")

    pairing = ttk.Frame(panel)
    pairing.grid(row=7, columnspan=2, sticky="ew", pady=(10, 0))
    ttk.Label(pairing, text="手机配对密钥重启后保持不变").pack(side="left")
    reset_button = ttk.Button(pairing, text="重置配对密钥", command=reset_pairing, state="disabled")
    reset_button.pack(side="right")
    saved = load_options()
    levels = [None]
    summary = tk.BooleanVar(value=saved.summary)
    reuse_var = tk.BooleanVar(value=load_reuse())
    reuser = ThreadReuser(enabled=reuse_var.get())
    reuse_task = None
    settings = ttk.LabelFrame(panel, text="聊天设置", padding=10)
    settings.grid(row=8, columnspan=2, sticky="ew", pady=(14, 0))
    ttk.Label(settings, text="思考强度").grid(row=0, column=0, sticky="w", padx=(0, 12))
    level = ttk.Combobox(settings, state="disabled", width=25)
    level.grid(row=0, column=1, sticky="ew")

    def options():
        return ChatOptions(levels[max(0, level.current())], summary.get())

    def save_prefs(message=None):
        current = options()
        try:
            PREFS.parent.mkdir(parents=True, exist_ok=True)
            tmp = PREFS.with_suffix(".tmp")
            tmp.write_text(
                json.dumps(dict(effort=current.effort, summary=current.summary, ib_reuse=reuse_var.get())),
                encoding="utf-8",
            )
            tmp.replace(PREFS)
            if message:
                detail.set(message)
        except OSError:
            detail.set("本次设置已生效，但未能保存到电脑。")

    def save_options(*_):
        save_prefs("从下一条请求生效，适用于此连接器的所有角色。")

    level.bind("<<ComboboxSelected>>", save_options)
    toggle = ttk.Checkbutton(settings, text="请求思考摘要", variable=summary,
                             command=save_options, state="disabled")
    toggle.grid(row=1, columnspan=2, sticky="w", pady=(10, 4))
    ttk.Label(settings, text="摘要由模型提供。糯米机可开启「显示心象」查看。",
              wraplength=340).grid(row=2, columnspan=2, sticky="w")
    measuring = tk.BooleanVar(value=False)
    comparison = tk.StringVar()
    window = None
    viewer = None

    def refresh_report(text):
        comparison.set("\n".join(text.splitlines()[:3]))
        if viewer is not None:
            viewer.configure(state="normal")
            viewer.delete("1.0", "end")
            viewer.insert("1.0", probe.report())
            viewer.configure(state="disabled")

    probe = ContextProbe(refresh_report)
    report = ttk.Label(settings, textvariable=comparison, wraplength=350)

    def close_report():
        nonlocal window, viewer
        if window is not None:
            window.destroy()
            window = viewer = None

    def open_report():
        nonlocal window, viewer
        if window is not None:
            window.deiconify()
            window.lift()
            return
        window = tk.Toplevel(root)
        window.title("上下文重复度与窗口复用")
        window.protocol("WM_DELETE_WINDOW", close_report)
        frame = ttk.Frame(window, padding=14)
        frame.pack(fill="both", expand=True)
        header = ttk.Frame(frame)
        header.pack(fill="x")
        note = ttk.Label(header, text="仅本次检测 · 关闭检测后清空")
        note.pack(side="left")

        def copy_report():
            root.clipboard_clear()
            root.clipboard_append(probe.report())
            note.configure(text="已复制统计，不含聊天原文")

        ttk.Button(header, text="复制报告", command=copy_report).pack(side="right")
        viewer = tk.Text(frame, width=66, height=23, font=("Microsoft YaHei UI", 10),
                         wrap="char", padx=10, pady=8, relief="flat")
        scrollbar = ttk.Scrollbar(frame, command=viewer.yview)
        scrollbar.pack(side="right", fill="y", pady=(8, 0))
        viewer.pack(fill="both", expand=True, pady=(8, 0))
        viewer.configure(yscrollcommand=scrollbar.set)
        refresh_report(comparison.get())

    detector = ttk.Frame(settings)
    detector.grid(row=3, columnspan=2, sticky="ew", pady=(6, 0))
    details = ttk.Button(detector, text="查看明细", command=open_report)

    def toggle_probe():
        if not measuring.get():
            close_report()
        probe.enable(measuring.get())
        if measuring.get():
            details.pack(side="right")
            report.grid(row=4, columnspan=2, sticky="w", pady=(4, 0))
        else:
            details.pack_forget()
            report.grid_remove()

    ttk.Checkbutton(detector, text="检测上下文重复度（关闭清空）", variable=measuring,
                    command=toggle_probe).pack(side="left")

    def toggle_reuse():
        nonlocal reuse_task
        enabled = reuse_var.get()
        reuse_task = asyncio.create_task(reuser.set_enabled(enabled))
        save_prefs(
            "已开启 IB 严格匹配续聊（命中缓存时将显示「续聊」，删改/截断自动重建）。"
            if enabled else "已关闭 IB 续聊，已释放保活临时线程。"
        )

    ttk.Checkbutton(settings, text="IB 严格匹配续聊（复用临时线程缓存）", variable=reuse_var,
                    command=toggle_reuse).grid(row=5, columnspan=2, sticky="w", pady=(8, 0))
    ttk.Label(settings, text="仅当历史与上轮回复完全一致时续聊；撤回、删除或截断自动换新线程。",
              wraplength=340).grid(row=6, columnspan=2, sticky="w", pady=(2, 0))

    runner = web.AppRunner(application(key, detail.set, stats=stats, probe=probe, options=options, reuser=reuser),
                           access_log=None, handler_cancellation=True, shutdown_timeout=1)

    async def toggle_lan():
        nonlocal lan_runner, lan_key
        if lan_runner:
            await reuser.close_all()
            await lan_runner.cleanup()
            lan_runner = lan_key = None
            buttons[1].configure(text="复制本机密钥")
            identity.set("")
            address.set(URL)
            lan_button.configure(text="开启局域网", state="normal")
            detail.set("局域网已关闭，下次开启沿用原配对密钥。")
            return
        candidate = None
        detail.set("正在识别局域网…")
        try:
            from lan import detect, paired_certificate
            interface = await asyncio.to_thread(detect)
            ctx, fingerprint, _ = paired_certificate(interface.ip)
            token = pairing_key()
            candidate = web.AppRunner(application(lambda: lan_key, detail.set, stats=stats, probe=probe, interface=interface, options=options, reuser=reuser),
                                      access_log=None, handler_cancellation=True, shutdown_timeout=1)
            await candidate.setup()
            await web.TCPSite(candidate, str(interface.ip), 8765, ssl_context=ctx).start()
            lan_runner, lan_key = candidate, token
            buttons[1].configure(text="复制配对密钥")
            address.set(f"https://{interface.ip}:8765/v1")
            identity.set("配对证书 SHA-256\n" + fingerprint.hex().upper()[:32] + "\n" + fingerprint.hex().upper()[32:])
            lan_button.configure(text="关闭局域网")
            detail.set("局域网已开启。首次配对或重置后，请将配对密钥填入手机。")
        except (ValueError, PairingError) as exc:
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
        remote_button.configure(state="disabled")
        reset_button.configure(state="disabled")
        lan_task = asyncio.create_task(toggle_lan())

        def ready(_):
            reset_button.configure(state="normal")
            remote_button.configure(state="disabled" if lan_runner else "normal")
            hint.set("切换到远程前，请先关闭局域网。" if lan_runner else PHONE_HINT)
        lan_task.add_done_callback(ready)

    lan_button.configure(command=switch)

    async def run_remote():
        nonlocal lan_key
        proc = relay = None
        try:
            name, login = remote.identity(await remote.query("status"))
            token = pairing_key()
            relay = web.AppRunner(application(lambda: lan_key, detail.set, stats=stats, probe=probe, options=options,
                                              remote_login=login, reuser=reuser), access_log=None,
                                  handler_cancellation=True, shutdown_timeout=1)
            await relay.setup()
            await web.TCPSite(relay, "127.0.0.1", 0).start()
            proc, url = await remote.serve(name, relay.addresses[0][1])
            lan_key = token
            address.set(url)
            buttons[1].configure(text="复制配对密钥")
            remote_button.configure(text="关闭远程", state="normal")
            reset_button.configure(state="normal")
            hint.set("远程已开启 · 手机和电脑都需连接 Tailscale")
            detail.set("手机可沿用配对密钥。IB 选「自定义」，填上方远程地址后刷新模型列表。")
            await proc.wait()
            detail.set("远程转发已停止，请检查 Tailscale 后重新开启。")
        except asyncio.CancelledError:
            detail.set("远程已关闭，配对密钥已保留。")
            raise
        except (remote.RemoteError, PairingError) as exc:
            detail.set(str(exc))
        except Exception:
            detail.set("远程启动失败，请检查 Tailscale、端口和 HTTPS 设置。")
        finally:
            lan_key = None
            await reuser.close_all()
            await remote.stop(proc)
            if relay:
                await relay.cleanup()
            address.set(URL)
            hint.set(PHONE_HINT)
            buttons[1].configure(text="复制本机密钥")
            remote_button.configure(text="开启远程", state="normal")
            lan_button.configure(state="normal")
            reset_button.configure(state="normal")

    def switch_remote():
        nonlocal remote_task
        remote_button.configure(state="disabled")
        lan_button.configure(state="disabled")
        reset_button.configure(state="disabled")
        if remote_task and not remote_task.done():
            remote_task.cancel()
        else:
            detail.set("正在检查 Tailscale 私人网络…")
            remote_task = asyncio.create_task(run_remote())

    remote_button.configure(command=switch_remote)

    async def start():
        try:
            async with asyncio.timeout(35), connect() as rpc:
                models = await rpc.models()
                if not models:
                    raise Failure("账号暂无可用模型")
                model = "gpt-6.3-astra" if "gpt-6.3-astra" in models else next(iter(models))
                await rpc.start(model)
                plan = rpc.plan
                levels.extend(dict.fromkeys(e for choices in rpc.efforts.values() for e in choices))
                labels = [f"跟随默认（{rpc.thread_effort or '自动'}）"]
                labels.extend(f"{LABELS.get(e, '模型档位')}（{e}）" for e in levels[1:])
                level.configure(values=labels, state="readonly")
                level.current(levels.index(saved.effort) if saved.effort in levels else 0)
                toggle.configure(state="normal")
                if saved.effort not in levels:
                    detail.set("上次选择的强度已不可用，当前跟随默认。")
            await runner.setup()
            await web.TCPSite(runner, "127.0.0.1", 8765).start()
            state.set(f"本机服务已启动 · {plan} · {model}")
            remote_button.configure(state="normal")
            reset_button.configure(state="normal")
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
        if remote_task and not remote_task.done():
            remote_task.cancel()
            await asyncio.gather(remote_task, return_exceptions=True)
        if lan_task:
            await asyncio.gather(lan_task, return_exceptions=True)
        if reuse_task:
            await asyncio.gather(reuse_task, return_exceptions=True)
        await reuser.close_all()
        if lan_runner:
            await lan_runner.cleanup()
        await runner.cleanup()
        root.destroy()


if __name__ == "__main__":
    asyncio.run(main())
