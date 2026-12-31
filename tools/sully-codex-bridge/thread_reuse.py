"""Opt-in strict-prefix ephemeral thread reuse for IB Mobile chat."""
from collections import OrderedDict
from contextlib import AsyncExitStack
from dataclasses import dataclass
from hashlib import blake2b
import json
import secrets
import time


@dataclass
class ThreadSlot:
    slot_key: tuple
    scope: tuple
    stack: AsyncExitStack
    rpc: object
    thread_id: str
    row_digests: tuple[tuple[str, bytes], ...]
    reply_digest: bytes
    image_digests: tuple[bytes, ...]
    last_used: float
    in_use: bool = False

    def alive(self):
        proc = getattr(self.rpc, "proc", None)
        return proc is None or proc.returncode is None


class ThreadReuser:
    """Keeps a bounded pool of verified ephemeral Codex sessions in memory.

    Only keyed blake2b digests are retained; no raw messages, replies, or images
    are stored. Any prefix mismatch, edit, deletion, truncation, concurrency
    conflict, cancellation, failure, idle timeout, or toggle-off immediately
    destroys the old ephemeral thread and falls back to a fresh cold thread.
    """

    def __init__(self, *, enabled=False, max_threads=2, idle_seconds=900, clock=time.monotonic):
        self._enabled = bool(enabled)
        self._max_threads = max(1, int(max_threads))
        self._idle_seconds = max(10, float(idle_seconds))
        self._clock = clock
        self._key = secrets.token_bytes(32)
        self._generation = 0
        self._slots: OrderedDict[tuple, ThreadSlot] = OrderedDict()
        self.reused_turns = 0
        self.cold_turns = 0

    @property
    def generation(self):
        return self._generation

    @property
    def enabled(self):
        return self._enabled

    async def set_enabled(self, enabled):
        self._enabled = bool(enabled)
        if not self._enabled:
            await self.close_all()

    def _digest_text(self, text):
        return blake2b(text.encode("utf-8"), key=self._key, digest_size=16).digest()

    def _digest_image(self, url):
        h = blake2b(key=self._key, digest_size=16, person=b"ib-reuse-img")
        for start in range(0, len(url), 65536):
            h.update(url[start:start + 65536].encode("ascii"))
        return h.digest()

    def fingerprint(self, rows, images):
        row_digests = tuple((r["role"], self._digest_text(r["content"])) for r in rows)
        image_digests = tuple(self._digest_image(img["url"]) for img in images)
        return row_digests, image_digests

    def digest_reply(self, reply_text):
        return self._digest_text(reply_text)

    def make_keys(self, source, origin, model, settings, cache_key):
        if not isinstance(cache_key, str) or not cache_key.strip():
            return None, None
        key_digest = self._digest_text(cache_key.strip())
        slot_key = (source, origin, key_digest)
        scope = (source, origin, key_digest, self._digest_text(model), settings)
        return slot_key, scope

    async def _close_slot(self, slot):
        try:
            await slot.stack.aclose()
        except Exception:
            pass

    async def _prune_idle(self):
        now = self._clock()
        stale = [k for k, s in self._slots.items()
                 if not s.in_use and (not s.alive() or now - s.last_used > self._idle_seconds)]
        for k in stale:
            slot = self._slots.pop(k, None)
            if slot is not None:
                await self._close_slot(slot)

    async def close_all(self):
        slots = list(self._slots.values())
        self._slots.clear()
        self._generation += 1
        self._key = secrets.token_bytes(32)
        for slot in slots:
            if not slot.in_use:
                await self._close_slot(slot)

    async def acquire(self, session_factory, slot_key, scope, rows, images):
        slot, pair, tid, delta, reused, _ = await self.acquire_with_reason(
            session_factory, slot_key, scope, rows, images)
        return slot, pair, tid, delta, reused

    async def acquire_with_reason(self, session_factory, slot_key, scope, rows, images):
        """Return (slot_or_none, (stack, rpc), thread_id, delta_inputs_or_none, is_reuse, reason).

        If an existing slot strictly matches the prefix + last reply + images,
        returns the live slot and delta inputs (only the newly appended user turn).
        Otherwise destroys any mismatched slot for slot_key and opens a fresh
        isolated session so the caller can commit it upon full completion.
        """
        await self._prune_idle()
        row_digests, image_digests = self.fingerprint(rows, images)
        existing = self._slots.get(slot_key)

        if existing is not None and existing.in_use:
            # Concurrent request for the same session key: never share the busy thread.
            self._slots.pop(slot_key, None)
            stack = AsyncExitStack()
            rpc = await stack.enter_async_context(session_factory())
            return None, (stack, rpc), None, None, False, "同会话并发占用"

        reason = "首次建槽（无已有线程）"
        if existing is not None:
            delta, reason = self._match_delta_detail(existing, scope, rows, images, row_digests, image_digests)
            if delta is not None:
                if existing.alive():
                    existing.in_use = True
                    self._slots.move_to_end(slot_key)
                    return existing, (existing.stack, existing.rpc), existing.thread_id, delta, True, "命中复用"
                reason = "旧临时进程已退出"
            # Prefix changed (edit/delete/truncate/config change) or dead process: destroy old thread.
            self._slots.pop(slot_key, None)
            await self._close_slot(existing)

        stack = AsyncExitStack()
        try:
            rpc = await stack.enter_async_context(session_factory())
        except BaseException:
            await stack.aclose()
            raise
        return None, (stack, rpc), None, None, False, reason

    def _match_delta(self, slot, scope, rows, images, row_digests, image_digests):
        delta, _ = self._match_delta_detail(slot, scope, rows, images, row_digests, image_digests)
        return delta

    def _match_delta_detail(self, slot, scope, rows, images, row_digests, image_digests):
        if slot.scope != scope:
            return None, "配置或模型/思考设置变化"
        prev_len = len(slot.row_digests)
        # Expect: [exact previous rows..., exact previous assistant reply, >=1 new user rows]
        if len(row_digests) < prev_len:
            return None, f"历史消息变短（{prev_len}→{len(row_digests)}）"
        if len(row_digests) < prev_len + 2:
            return None, f"未按预期追加回复与新消息（{prev_len}→{len(row_digests)}）"
        if row_digests[:prev_len] != slot.row_digests:
            idx = next((i for i, (a, b) in enumerate(zip(slot.row_digests, row_digests)) if a != b), 0)
            role = rows[idx]["role"] if idx < len(rows) else "?"
            return None, f"第 {idx + 1} 条消息（{role}）前缀变动"
        if row_digests[prev_len] != ("assistant", slot.reply_digest):
            actual_role = rows[prev_len]["role"] if prev_len < len(rows) else "?"
            if actual_role != "assistant":
                return None, f"第 {prev_len + 1} 条非上轮回复（实际 {actual_role}）"
            return None, "上轮回复内容不一致"
        delta_rows = rows[prev_len + 1:]
        if not delta_rows or any(r["role"] != "user" for r in delta_rows):
            return None, "末尾非纯用户消息追加"

        prev_img_len = len(slot.image_digests)
        if len(image_digests) < prev_img_len:
            return None, f"旧图数量减少（{prev_img_len}→{len(image_digests)}）"
        if image_digests[:prev_img_len] != slot.image_digests:
            return None, "原有图片内容或顺序变化"
        delta_images = images[prev_img_len:]

        prompt = json.dumps(delta_rows, ensure_ascii=False, separators=(",", ":"))
        return [dict(type="text", text=prompt), *delta_images], "命中复用"

    async def commit(self, slot_key, scope, stack, rpc, thread_id, rows, images, reply_text, reused, generation=None):
        if (not self._enabled or not thread_id
                or (generation is not None and generation != self._generation)
                or (getattr(rpc, "proc", None) is not None and rpc.proc.returncode is not None)):
            self._slots.pop(slot_key, None)
            await stack.aclose()
            return
        row_digests, image_digests = self.fingerprint(rows, images)
        reply_digest = self.digest_reply(reply_text)

        if reused:
            self.reused_turns += 1
        else:
            self.cold_turns += 1

        slot = ThreadSlot(
            slot_key=slot_key,
            scope=scope,
            stack=stack,
            rpc=rpc,
            thread_id=thread_id,
            row_digests=row_digests,
            reply_digest=reply_digest,
            image_digests=image_digests,
            last_used=self._clock(),
            in_use=False,
        )
        old = self._slots.get(slot_key)
        if old is not None and old.stack is not stack:
            await self._close_slot(old)
        self._slots[slot_key] = slot
        self._slots.move_to_end(slot_key)

        while len(self._slots) > self._max_threads:
            evict_key, evict_slot = self._slots.popitem(last=False)
            if evict_slot.in_use:
                # Put back if in use; it won't be re-inserted cleanly when released.
                self._slots[evict_key] = evict_slot
                break
            await self._close_slot(evict_slot)

    async def discard(self, slot_key, stack):
        existing = self._slots.get(slot_key)
        if existing is not None and existing.stack is stack:
            self._slots.pop(slot_key, None)
        try:
            await stack.aclose()
        except Exception:
            pass
