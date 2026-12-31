"""One Codex app-server process per request. Never resume a thread."""
import asyncio
import json
import os
import shutil
import subprocess
import tempfile
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from dataclasses import dataclass


@dataclass(frozen=True)
class ChatOptions:
    effort: str | None = None
    summary: bool = False


@dataclass(frozen=True)
class Summary:
    text: str


class Failure(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def failure(detail):
    text = str(detail).lower()
    if any(word in text for word in ("quota", "usage limit", "usagelimit", "ratelimit", "429", "rate limit")):
        return Failure("Codex 额度已用完或请求过于频繁", 429)
    if "unauthorized" in text or "401" in text:
        return Failure("请在电脑上重新登录 ChatGPT", 503)
    if "contextwindow" in text or "context length" in text:
        return Failure("上下文过长，请缩小历史范围", 400)
    return Failure("Codex 请求失败，请检查模型、网络和客户端版本")


class Session:
    def __init__(self, proc):
        self.proc = proc
        self.seq = 0

    async def send(self, method, params, notify=False):
        self.seq += 1
        packet = dict(method=method, params=params)
        if not notify:
            packet["id"] = self.seq
        self.proc.stdin.write(json.dumps(packet).encode() + b"\n")
        await self.proc.stdin.drain()

    async def read(self):
        data = await self.proc.stdout.readline()
        if not data:
            raise Failure("Codex 连接已关闭")
        msg = json.loads(data)
        if "id" in msg and "method" in msg:
            raise Failure("已拦截意外的工具或授权请求")
        return msg

    async def call(self, method, **params):
        await self.send(method, params)
        while True:
            msg = await self.read()
            if msg.get("id") == self.seq:
                if "error" in msg:
                    raise failure(msg["error"])
                return msg["result"]

    async def models(self):
        models = {}
        self.efforts = {}
        cursor = None
        while True:
            result = await self.call("model/list", cursor=cursor)
            for row in result["data"]:
                if not row.get("hidden"):
                    models[row["model"]] = row.get("inputModalities", [])
                    self.efforts[row["model"]] = tuple(
                        opt["reasoningEffort"] for opt in row.get("supportedReasoningEfforts", []))
            cursor = result.get("nextCursor")
            if not cursor:
                self._models = models
                return models

    async def start(self, model):
        result = await self.call("thread/start", model=model, modelProvider="openai",
                                 isolatedDynamicTools=True, ephemeral=True, dynamicTools=[], environments=[],
                                 developerInstructions="消息数组按原顺序排列。图片对应文中的图片序号。不调用本机工具；允许按输入中前端系统说明输出文本功能标签（如日历、记忆、MCP等）。",
                                 approvalPolicy="never", sandbox="read-only",
                                 baseInstructions="按输入中的角色设定和前端系统指令回复，遵守其指定的消息格式与文本标签规则。")
        if (result.get("isolatedDynamicTools") is not True or result.get("instructionSources")
                or not result["thread"].get("ephemeral")):
            raise Failure("当前 Codex 未确认临时会话和工具隔离，已停止")
        if result["model"] != model or result["modelProvider"] != "openai":
            raise Failure("实际模型与所选模型不一致")
        self.thread_effort = result.get("reasoningEffort")
        return result["thread"]["id"]

    async def generate(self, model, inputs, schema=None, *, options=ChatOptions(), thread_id=None):
        if thread_id is None:
            models = await self.models()
            if model not in models:
                raise Failure("账号没有该模型，请刷新模型列表", 400)
            if len(inputs) > 1 and "image" not in models[model]:
                raise Failure("该模型不支持图片", 400)
            if options.effort and options.effort not in self.efforts[model]:
                raise Failure("所选模型不支持此思考强度，请在电脑端换一档或选择跟随默认", 400)
            tid = await self.start(model)
        else:
            if len(inputs) > 1 and hasattr(self, "_models") and "image" not in self._models.get(model, ()):
                raise Failure("该模型不支持图片", 400)
            tid = thread_id
        self.last_thread_id = tid
        params = dict(threadId=tid, input=inputs, outputSchema=schema,
                      summary="detailed" if options.summary else "none")
        if options.effort:
            params["effort"] = options.effort
        result = await self.call("turn/start", **params)
        turn = result["turn"]["id"]
        usage = None
        streamed = False
        summaries = {}

        def summary_delta(item_id, index, text, final=False):
            # A completed item may repeat the streamed summary or supply a missing tail.
            key = (item_id, index)
            previous = summaries.get(key, "")
            if final:
                text = text[len(previous):] if text.startswith(previous) else ""
            if not text:
                return ""
            prefix = "\n\n" if summaries and not previous else ""
            summaries[key] = previous + text
            return prefix + text
        done = False
        try:
            while True:
                event = await self.read()
                method = event.get("method")
                p = event.get("params", {})
                if p.get("threadId", tid) != tid or p.get("turnId", turn) != turn:
                    continue
                if method == "item/agentMessage/delta" and p.get("delta"):
                    streamed = True
                    yield p["delta"]
                elif options.summary and method == "item/reasoning/summaryTextDelta":
                    chunk = summary_delta(p["itemId"], p["summaryIndex"], p.get("delta"))
                    if chunk:
                        yield Summary(chunk)
                elif method == "item/completed":
                    item = p["item"]
                    if options.summary and item["type"] == "reasoning":
                        for i, text in enumerate(item.get("summary") or []):
                            if isinstance(text, str):
                                chunk = summary_delta(item["id"], i, text, final=True)
                                if chunk:
                                    yield Summary(chunk)
                    if item["type"] == "agentMessage" and not streamed and item.get("text"):
                        streamed = True
                        yield item["text"]
                elif method == "thread/tokenUsage/updated":
                    usage = p["tokenUsage"].get("last")
                elif method == "error" and not p.get("willRetry"):
                    raise failure(p.get("error"))
                elif method == "turn/completed" and p["turn"]["id"] == turn:
                    done = True
                    if p["turn"]["status"] != "completed":
                        raise failure(p["turn"].get("error"))
                    if not streamed:
                        raise Failure("Codex 未返回正文")
                    if usage:
                        yield dict(prompt_tokens=usage["inputTokens"], completion_tokens=usage["outputTokens"],
                                   total_tokens=usage["totalTokens"],
                                   prompt_tokens_details=({"cached_tokens": usage["cachedInputTokens"]}
                                                          if usage.get("cachedInputTokens") is not None else {}),
                                   completion_tokens_details={"reasoning_tokens": usage.get("reasoningOutputTokens", 0)})
                    return
        finally:
            if not done and self.proc.returncode is None:
                try:
                    await asyncio.wait_for(self.send("turn/interrupt", dict(threadId=tid, turnId=turn)), 1)
                except (OSError, TimeoutError):
                    pass


@lru_cache(maxsize=1)
def desktop_codex():
    # Explorer does not inherit the Codex desktop terminal's augmented PATH.
    powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    command = (
        "[Console]::OutputEncoding = [Text.Encoding]::UTF8; "
        "(Get-AppxPackage -Name OpenAI.Codex -ErrorAction Stop | "
        "Select-Object -First 1).InstallLocation"
    )
    try:
        result = subprocess.run(
            [str(powershell), "-NoProfile", "-NonInteractive", "-Command", command],
            stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=15,
            creationflags=subprocess.CREATE_NO_WINDOW)
        root = Path(result.stdout.decode("utf-8-sig").strip())
    except (OSError, subprocess.SubprocessError, UnicodeError):
        raise Failure("无法查询 Windows 应用列表，请重新打开连接器或检查 Codex 安装", 503)
    exe = root / "app/resources/codex.exe"
    if not root.is_absolute() or not exe.is_file():
        raise Failure("没有找到 Codex 程序，请检查桌面版或 CLI 是否安装完整", 503)
    return str(exe)


@asynccontextmanager
async def connect():
    exe = shutil.which("codex.exe" if os.name == "nt" else "codex")
    if not exe and os.name == "nt":
        exe = await asyncio.to_thread(desktop_codex)
    if not exe:
        raise Failure("请先安装 Codex CLI", 503)
    with tempfile.TemporaryDirectory(prefix="sully-chat-") as cwd:
        proc = await asyncio.create_subprocess_exec(
            exe, "app-server", "--stdio", "--forced-login-method", "chatgpt",
            "-c", 'history.persistence="none"', "-c", 'web_search="disabled"',
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            cwd=cwd, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, limit=16 * 1024 * 1024)
        try:
            rpc = Session(proc)
            await rpc.call("initialize", clientInfo={"name":"sully_chat","version":"0.1"},
                           capabilities={"experimentalApi":True})
            await rpc.send("initialized", {}, True)
            account = (await rpc.call("account/read")).get("account") or {}
            if account.get("type") != "chatgpt":
                raise Failure("需要在电脑上使用 ChatGPT 登录 Codex", 503)
            rpc.plan = account.get("planType")
            yield rpc
        finally:
            proc.stdin.close()
            if proc.returncode is None:
                proc.kill()
            await proc.wait()
