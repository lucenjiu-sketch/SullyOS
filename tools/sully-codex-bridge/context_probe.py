"""Opt-in diagnostics for adjacent bridge inputs. No thread or message retention."""
from collections import Counter
from dataclasses import dataclass
from hashlib import blake2b
import json
import secrets

BLOCK = 16
SECTIONS = ("开头系统", "对话", "末尾系统", "中间系统")


@dataclass
class Snapshot:
    scope: tuple
    prefix: list
    rows: list
    parts: dict
    length: int


def percent(n, total):
    return f"{100 * n / total:.1f}%" if total else "—"


class ContextProbe:
    def __init__(self, show):
        self.show = show
        self.key = None
        self.previous = None

    def enable(self, enabled):
        self.key = secrets.token_bytes(32) if enabled else None
        self.previous = None
        self.show("请用同一角色连续聊天，比较相邻请求" if enabled else "")

    def digest(self, text):
        return blake2b(text.encode(), key=self.key, digest_size=16).digest()

    def blocks(self, text):
        for i in range(0, len(text), BLOCK):
            piece = text[i:i + BLOCK]
            yield self.digest(piece), len(piece)

    def snapshot(self, scope, prompt):
        messages = json.loads(prompt)
        turns = [i for i, row in enumerate(messages) if row["role"] in ("user", "assistant")]
        parts = {name: Counter() for name in SECTIONS}
        rows = []
        for i, row in enumerate(messages):
            role = row["role"]
            if role in ("user", "assistant"):
                name = "对话"
            elif not turns or i < turns[0]:
                name = "开头系统"
            elif i > turns[-1]:
                name = "末尾系统"
            else:
                name = "中间系统"
            content = row["content"]
            rows.append((name, role, self.digest(content)))
            # Restart at line boundaries so an edited line doesn't shift later blocks.
            for line in content.splitlines(keepends=True):
                parts[name].update((role, token, size) for token, size in self.blocks(line))
        return Snapshot(scope, list(self.blocks(prompt)), rows, parts, len(prompt))

    def observe(self, source, inputs, model, schema, settings, fmt):
        if not self.key:
            return
        try:
            prompt = inputs[0]["text"]
            if len(inputs) != 1 or len(prompt) > 300_000 or len(prompt.splitlines()) > 15000 or prompt.count("\\n") > 15000:
                self.previous = None
                self.show("图片或超长请求已跳过，下轮重新对照")
                return
            scope = (source, self.digest(model), settings, self.digest(json.dumps([fmt, schema], sort_keys=True)))
            current = self.snapshot(scope, prompt)
            old, self.previous = self.previous, current
            if old is None or old.scope != scope:
                self.show(f"已记录对照指纹 · 输入 {len(prompt):,} 字符，等待下次请求")
                return
            self.show(compare(old, current))
        except Exception:
            # Optional measurements must never interfere with a reply.
            self.previous = None
            self.show("本轮无法比较，下轮重新对照")


def compare(old, new):
    common = 0
    for a, b in zip(old.prefix, new.prefix):
        if a != b:
            break
        common += b[1]
    repeated = total = 0
    labels = []
    for name, counts in new.parts.items():
        length = sum(k[2] * v for k, v in counts.items())
        if length:
            hits = sum(k[2] * v for k, v in (counts & old.parts[name]).items())
            labels.append(f"{name} {percent(hits, length)}")
            repeated += hits
            total += length

    # A trailing system message can become an interior one after an append.
    # Section labels describe placement, not message identity.
    prior = [row[1:] for row in old.rows]
    current = [row[1:] for row in new.rows]
    if prior == current:
        change = "消息相同，可能为重试"
    elif current[:len(prior)] == prior:
        change = "仅追加，角色身份未确认"
    else:
        i = next((j for j, pair in enumerate(zip(prior, current)) if pair[0] != pair[1]),
                 min(len(old.rows), len(new.rows)))
        section = new.rows[i][0] if i < len(new.rows) else "截短"
        change = f"第 {i+1} 条（{section}）起变动，不宜续用"
    if old.prefix == new.prefix:
        position = "全文相同"
    else:
        end = min(common + BLOCK, min(old.length, new.length) + 1)
        position = f"首差第 {common+1:,}–{end:,} 字符"
    return (f"相同开头 ≥{common:,} / {new.length:,} 字符 · {position}\n"
            f"正文重复约 {percent(repeated, total)} · {change}\n" + "   ".join(labels))
