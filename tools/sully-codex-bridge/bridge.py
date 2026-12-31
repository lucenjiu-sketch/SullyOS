"""OpenAI-compatible adapter for SullyOS and InternalBeyond Mobile."""
import asyncio
import base64
import json
import secrets
import time
from contextlib import aclosing

from aiohttp import web
from codex_session import ChatOptions, Summary, connect, Failure

ORIGIN = "https://sully-os-psi-virid.vercel.app"
IB_ORIGIN = "https://internalbeyond-mobile-kappa.vercel.app"
IB_ORIGINS = (IB_ORIGIN, "https://lucenjiu-sketch.github.io")


def _adapt_detail(body):
    if not isinstance(body, dict) or not isinstance(body.get("model"), str):
        raise Failure("需要指定模型", 400)
    if body.get("tools") or body.get("functions"):
        raise Failure("tools are not supported，请关闭原生工具", 400)
    rows = body.get("messages")
    if not isinstance(rows, list) or not rows or body.get("n", 1) != 1:
        raise Failure("需要一组非空聊天消息", 400)
    images = []
    messages = []
    for row in rows:
        if not isinstance(row, dict) or row.get("role") not in ("system", "developer", "user", "assistant"):
            raise Failure("不支持此消息类型", 400)
        parts = row.get("content")
        if isinstance(parts, str):
            parts = [{"type": "text", "text": parts}]
        if not isinstance(parts, list):
            raise Failure("消息内容无效", 400)
        content = []
        for part in parts:
            if not isinstance(part, dict):
                raise Failure("消息片段无效", 400)
            if part.get("type") == "text" and isinstance(part.get("text"), str):
                content.append(part["text"])
            elif part.get("type") == "image_url":
                image = part.get("image_url")
                url = image.get("url") if isinstance(image, dict) else image
                if not isinstance(url, str) or not url.startswith(
                        ("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")):
                    raise Failure("仅支持消息内嵌图片，不读取外部链接或本地文件", 400)
                try:
                    if not base64.b64decode(url.split(",", 1)[1], validate=True):
                        raise ValueError()
                except ValueError:
                    raise Failure("图片数据无效", 400)
                images.append(dict(type="image", url=url))
                content.append(f"[图片{len(images)}]")
            else:
                raise Failure("不支持该消息片段", 400)
        messages.append(dict(role=row["role"], content="".join(content)))
    fmt = body.get("response_format") or {"type": "text"}
    if not isinstance(fmt, dict) or fmt.get("type") not in ("text", "json_object", "json_schema"):
        raise Failure("不支持该回复格式", 400)
    schema = None
    if fmt["type"] == "json_schema":
        desc = fmt.get("json_schema")
        schema = desc.get("schema") if isinstance(desc, dict) else None
        if not isinstance(schema, dict):
            raise Failure("无效的 JSON Schema", 400)
    if fmt["type"] == "json_object":
        messages.append(dict(role="system", content="只返回一个有效的 JSON 对象。"))
    prompt = json.dumps(messages, ensure_ascii=False, separators=(",", ":"))
    return [dict(type="text", text=prompt), *images], schema, messages, images


def adapt(body):
    inputs, schema, _, _ = _adapt_detail(body)
    return inputs, schema


def cache_rate(cached, inputs):
    if cached is None:
        return "未返回"
    if not inputs:
        return "—"
    return f"{cached:,}（{cached / inputs:.2%}）"


class UsageStats:
    """One launcher lifetime, shared by all listeners on the same event loop."""
    def __init__(self, show=None):
        self.show = show
        self.count = self.inputs = self.outputs = self.cached = 0
        self.missing_usage = self.missing_cache = 0

    def record(self, usage):
        inputs = usage.get("prompt_tokens")
        outputs = usage.get("completion_tokens")
        cached = (usage.get("prompt_tokens_details") or {}).get("cached_tokens")
        if any(type(x) is not int or x < 0 for x in (inputs, outputs)):
            self.missing_usage += 1
            line = "本轮未返回用量"
        else:
            self.count += 1
            self.inputs += inputs
            self.outputs += outputs
            if type(cached) is int and 0 <= cached <= inputs:
                self.cached += cached
            else:
                cached = None
                self.missing_cache += 1
            line = f"输入 {inputs:,}   输出 {outputs:,}   缓存 {cache_rate(cached, inputs)}"
        if self.show:
            rate = cache_rate(self.cached, self.inputs) if not self.missing_cache else "数据不全"
            missing = f"   缺用量 {self.missing_usage} 次" if self.missing_usage else ""
            self.show(f"本次启动已统计 {self.count} 次 · {self.inputs + self.outputs:,} Token{missing}\n"
                      f"输入 {self.inputs:,}   输出 {self.outputs:,}   缓存 {rate}")
        return line


def application(key, status=print, session=connect, *, interface=None, options=ChatOptions,
                remote_login=None, stats=None, probe=None, reuser=None):
    source = object()
    stats = stats if stats is not None else UsageStats()
    slots = asyncio.Semaphore(2)

    def response_headers(request):
        headers = {"Vary": "Origin", "Cache-Control": "no-store",
                   "Access-Control-Allow-Headers": "Authorization, Content-Type",
                   "Access-Control-Allow-Methods": "GET, POST, OPTIONS"}
        origins = request.headers.getall("Origin", [])
        # Native clients may omit Origin. Never accept opaque or ambiguous sources.
        if origins:
            if len(origins) != 1 or origins[0] not in (ORIGIN, *IB_ORIGINS):
                raise web.HTTPForbidden()
            headers["Access-Control-Allow-Origin"] = origins[0]
        return headers

    @web.middleware
    async def protect(request, handler):
        if remote_login is not None:
            # Only the dedicated loopback listener behind Tailscale Serve uses this mode.
            if (request.remote != "127.0.0.1" or not remote_login or
                    request.headers.getall("Tailscale-User-Login", []) != [remote_login]):
                raise web.HTTPForbidden()
        if interface is not None:
            from lan import allowed
            if not request.secure or not allowed(request.remote, interface):
                raise web.HTTPForbidden()
        headers = response_headers(request)
        if request.method == "OPTIONS":
            if (interface is not None or remote_login is not None) and "Origin" in request.headers:
                headers["Access-Control-Allow-Private-Network"] = "true"
            return web.Response(status=204, headers=headers)
        # A confirmed LAN reset also revokes the old key on existing keep-alive connections.
        expected = key() if callable(key) else key
        if not expected or not secrets.compare_digest(request.headers.get("Authorization", "").encode(),
                                                      ("Bearer " + expected).encode()):
            return error(Failure("连接密钥无效", 401), headers)
        if slots.locked():
            return error(Failure("连接器忙，请稍后重试", 429), headers)
        async with slots:
            request["response_headers"] = headers
            return await handler(request)

    def error(exc, headers):
        return web.json_response({"error": {"message": str(exc), "status": exc.status}},
                                 status=exc.status, headers=headers)

    async def handle(request):
        headers = request["response_headers"]
        origin = request.headers.get("Origin")
        stream = None
        ticket = None
        completed = False
        usage = {}
        async def emit(packet):
            data = json.dumps(packet, ensure_ascii=False)
            await stream.write(f"data: {data}\n\n".encode())

        try:
            async with asyncio.timeout(180):
                if request.method == "GET":
                    async with session() as rpc:
                        models = await rpc.models()
                        return web.json_response({"object": "list", "data": [
                            {"id": m, "object": "model", "owned_by": "openai"} for m in models
                        ]}, headers=headers)
                try:
                    body = await request.json()
                except ValueError:
                    raise Failure("请求 JSON 无效", 400)
                inputs, schema, rows, images = _adapt_detail(body)
                model = body["model"]
                meta = dict(id="chatcmpl-" + secrets.token_hex(10), created=int(time.time()), model=model)
                output = []
                reply_chunks = []
                reasoning = []
                settings = options()
                fmt = (body.get("response_format") or {}).get("type", "text")
                if probe is not None:
                    ticket = probe.begin()
                started = time.monotonic()
                first = None
                is_ib = origin in IB_ORIGINS
                cache_key = body.get("prompt_cache_key") if is_ib else None
                slot_key = scope = None
                if reuser is None or not reuser.enabled:
                    reuse_mode, reuse_reason = "disabled", "未开启续聊"
                elif not is_ib:
                    reuse_mode, reuse_reason = "disabled", "非 IB 来源"
                elif fmt != "text" or schema is not None:
                    reuse_mode, reuse_reason = "disabled", "结构化或辅助请求"
                else:
                    slot_key, scope = reuser.make_keys(source, origin, model, settings, cache_key)
                    if slot_key is None:
                        reuse_mode, reuse_reason = "disabled", "缺少 prompt_cache_key"
                    else:
                        reuse_mode, reuse_reason = "rebuild", "首次建槽（无已有线程）"
                reused = False
                held_stack = None
                held_rpc = None
                held_tid = None
                held_gen = None
                committed = False

                async def consume(rpc, send_inputs, tid=None):
                    nonlocal stream, first, usage
                    gen = (rpc.generate(model, send_inputs, schema, options=settings, thread_id=tid)
                           if tid is not None else rpc.generate(model, send_inputs, schema, options=settings))
                    async with aclosing(gen) as events:
                        async for event in events:
                            if isinstance(event, dict):
                                usage = event
                                continue
                            if isinstance(event, Summary):
                                if not settings.summary:
                                    continue
                                reasoning.append(event.text)
                                delta = {"reasoning_content": event.text}
                            else:
                                reply_chunks.append(event)
                                if ticket is not None:
                                    probe.chunk(ticket, event)
                                if first is None:
                                    first = time.monotonic() - started
                                delta = {"content": event}
                            if body.get("stream") is True:
                                if stream is None:
                                    stream = web.StreamResponse(headers={**headers, "Content-Type": "text/event-stream"})
                                    await stream.prepare(request)
                                await emit(dict(meta, object="chat.completion.chunk", choices=[
                                    dict(index=0, delta=delta, finish_reason=None)]))
                            elif "content" in delta:
                                output.append(event)

                try:
                    if slot_key is not None:
                        _, (held_stack, held_rpc), held_tid, delta_inputs, reused, reuse_reason = (
                            await reuser.acquire_with_reason(session, slot_key, scope, rows, images))
                        reuse_mode = "reused" if reused else "rebuild"
                        held_gen = reuser.generation
                        try:
                            await consume(held_rpc, delta_inputs if reused else inputs, held_tid)
                        except Exception:
                            if reused and stream is None and not reply_chunks and not reasoning:
                                # Transparently fall back to a fresh cold thread if the idle process died.
                                await reuser.discard(slot_key, held_stack)
                                held_stack = held_rpc = held_tid = None
                                reused = False
                                _, (held_stack, held_rpc), held_tid, _, _, _ = (
                                    await reuser.acquire_with_reason(session, slot_key, scope, rows, images))
                                reuse_mode, reuse_reason = "rebuild", "续聊首字前异常回退冷启动"
                                held_gen = reuser.generation
                                await consume(held_rpc, inputs, None)
                            else:
                                raise
                        effort_rpc = held_rpc
                    else:
                        async with session() as rpc:
                            await consume(rpc, inputs, None)
                            effort_rpc = rpc

                    usage_line = stats.record(usage)
                    summary = "".join(reasoning).strip()
                    label = "摘要已发送" if summary else ("本轮未返回摘要" if settings.summary else "摘要已关")
                    effort = settings.effort or getattr(effort_rpc, "thread_effort", None) or "默认"
                    mode_tag = "（续聊）" if reused else ("（新线程）" if slot_key is not None else "")
                    status(f"{model}{mode_tag}   首字 {first:.1f}s   总计 {time.monotonic()-started:.1f}s\n"
                           f"{usage_line}\n"
                           f"思考 {effort}   推理用量 {usage.get('completion_tokens_details',{}).get('reasoning_tokens','—')}   {label}")
                    if stream is None:
                        content = "".join(output)
                        if fmt == "json_object":
                            if not isinstance(json.loads(content), dict):
                                raise Failure("回复不是有效的 JSON 对象")
                        message = dict(role="assistant", content=content)
                        if summary:
                            message["reasoning_content"] = summary
                        response = web.json_response(dict(meta, object="chat.completion", usage=usage, choices=[
                            dict(index=0, message=message, finish_reason="stop")]),
                            headers=headers)
                        completed = True
                        if slot_key is not None and held_stack is not None:
                            tid_final = getattr(held_rpc, "last_thread_id", None) or held_tid
                            await reuser.commit(slot_key, scope, held_stack, held_rpc, tid_final,
                                                rows, images, "".join(reply_chunks), reused, generation=held_gen)
                            committed = True
                        return response
                    await emit(dict(meta, object="chat.completion.chunk", usage=usage, choices=[
                        dict(index=0, delta={}, finish_reason="stop")]))
                    await stream.write(b"data: [DONE]\n\n")
                    completed = True
                    if slot_key is not None and held_stack is not None:
                        tid_final = getattr(held_rpc, "last_thread_id", None) or held_tid
                        await reuser.commit(slot_key, scope, held_stack, held_rpc, tid_final,
                                            rows, images, "".join(reply_chunks), reused, generation=held_gen)
                        committed = True
                    return stream
                finally:
                    if slot_key is not None and held_stack is not None and not committed:
                        await reuser.discard(slot_key, held_stack)
        except TimeoutError:
            exc = Failure("等待 Codex 回复超时", 504)
        except Failure as problem:
            exc = problem
        except web.HTTPRequestEntityTooLarge:
            exc = Failure("请求超过 12 MiB", 413)
        except Exception:
            exc = Failure("连接中断或上游响应格式异常")
        finally:
            if ticket is not None:
                cached_tokens = (usage.get("prompt_tokens_details") or {}).get("cached_tokens")
                probe.finish(ticket, (source, origin is None), inputs, model, schema, settings, fmt,
                             completed, usage.get("prompt_tokens"), ib=origin in IB_ORIGINS,
                             cache_key=body.get("prompt_cache_key") if origin in IB_ORIGINS else None,
                             cached_tokens=cached_tokens, reuse_info=(reuse_mode, reuse_reason))
        status(str(exc))
        if stream is None:
            return error(exc, headers)
        await emit({"error": {"message": str(exc), "status": exc.status}})
        return stream

    app = web.Application(middlewares=[protect], client_max_size=12 * 1024 * 1024)
    app.router.add_get("/v1/models", handle, allow_head=False)
    app.router.add_post("/v1/chat/completions", handle)
    return app
