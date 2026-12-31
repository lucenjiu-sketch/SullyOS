"""Opt-in local diagnostics. Only keyed fingerprints and fixed labels survive a request."""
from collections import Counter, deque
from dataclasses import dataclass, replace
from hashlib import blake2b
import json
import logging
import re
import secrets
from typing import NamedTuple

from context_diagnostics import Diagnostics, LIVE, ReplyFingerprint, ib_reference, ib_summary_digest, recall_items

BLOCK = 16
SECTIONS = ("开头系统", "对话", "末尾系统", "中间系统")
CANDIDATE, REBUILD, UNKNOWN, BASE = "复用候选", "需重建", "无法判断", "基准"
# Only these fixed labels can reach the report. Headings are hints, never reuse criteria.
HEADINGS = {
    "### 你的身份 (Character)": "角色设定",
    "### 互动对象 (User)": "用户资料",
    "### 世界观与设定 (World Settings)": "世界观",
    "### 底色认知 (Resident Knowledge)": "底色认知",
    "### 记忆系统 (Memory Bank)": "记忆总结",
    "### 当前时间 (Now)": "时间",
    "### 记忆宫殿 (Memory Palace)": "记忆召回",
    "### 当前内心想法": "内心想法",
    "### [当前情绪底色]": "情绪",
    "### 当前情绪": "情绪",
    "你今天的完整日程：": "日程",
    "### 【语境承接】": "语境",
    "### 【此刻的交流节奏】": "交流节奏",
    "### 此刻的交流深度": "交流深度",
    "### 【群聊背景 · 你亲历的近期群聊】": "群聊背景",
    "### 【你此刻的背景音】": "音乐",
}
CHAT_TAG = re.compile(r"^(?:\[\d{4}-\d\d-\d\d \d\d:\d\d\] )?\[聊天\] ")


class Row(NamedTuple):
    section: str
    role: str
    digest: bytes
    untagged: bytes | None


@dataclass
class Snapshot:
    scope: tuple
    prefix: list
    rows: list[Row]
    parts: dict
    length: int
    headings: dict
    reply: bytes | None
    plain: bool
    images: tuple[bytes, ...]
    bubbles: tuple[bytes, ...]
    live_index: int | None
    recall: tuple[bytes, ...] | None
    ib_user: bytes | None = None
    ib_summary: bytes | None = None

    def section(self, name):
        return [(r.role, r.digest) for r in self.rows if r.section == name]

    def sequence(self, omit_tail=False):
        return [(r.role, r.digest) for r in self.rows if not omit_tail or r.section != "末尾系统"]


def percent(n, total):
    return f"{100 * n / total:.1f}%" if total else "—"


class ContextProbe:
    def __init__(self, show):
        self.show = show
        self.pending = {}
        self.reset(False)

    def reset(self, enabled):
        self.key = secrets.token_bytes(32) if enabled else None
        self.previous = None
        self.counts = Counter()
        self.reasons = Counter()
        self.hints = Counter()
        self.recent = deque(maxlen=30)
        self.tail_only = 0
        self.with_images = 0
        self.same_images = 0
        self.tokens = Counter()
        self.missing_usage = 0
        self.latest = ""
        self.diagnostics = Diagnostics()

    def enable(self, enabled):
        # In-flight requests cannot carry fingerprints across a reset.
        for ticket in self.pending:
            self.pending[ticket] = None
        self.reset(enabled)
        self.show("请用同一角色连续聊天，等待首轮完成" if enabled else "")

    def digest(self, text):
        return blake2b(text.encode(), key=self.key, digest_size=16).digest()

    def blocks(self, text):
        for i in range(0, len(text), BLOCK):
            piece = text[i:i + BLOCK]
            yield self.digest(piece), len(piece)

    def snapshot(self, scope, prompt, reply, plain, images, bubbles, ib=False):
        messages = json.loads(prompt)
        turns = [i for i, row in enumerate(messages) if row["role"] in ("user", "assistant")]
        parts = {name: Counter() for name in SECTIONS}
        rows = []
        headings = {}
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
            tagged = CHAT_TAG.match(content) if role == "assistant" else None
            rows.append(Row(name, role, self.digest(content), self.digest(content[tagged.end():]) if tagged else None))
            heading = None
            for line in content.splitlines(keepends=True):
                parts[name].update((role, token, size) for token, size in self.blocks(line))
                if name == "对话" or ib:
                    continue
                label = line.rstrip("\r\n")
                if label in HEADINGS:
                    heading = HEADINGS[label]
                elif label.startswith(("#", "[System:")) or (not label and heading not in ("记忆召回", "记忆总结")):
                    heading = None
                if heading:
                    if heading not in headings:
                        headings[heading] = blake2b(key=self.key, digest_size=16)
                    headings[heading].update(line.encode())
        if ib:
            user, hints, recall = (ib_reference(messages[-1]["content"], self.digest)
                                   if rows[-1].role == "user" else (None, {}, None))
            summary_digest = ib_summary_digest(messages, self.digest)
            return Snapshot(scope, list(self.blocks(prompt)), rows, parts, len(prompt),
                            hints, reply, plain, images, bubbles, None, recall, user, summary_digest)
        live = [i for i, row in enumerate(rows) if row.section == "末尾系统"
                and row.role == "system" and messages[i]["content"].lstrip().startswith(LIVE)]
        index = live[0] if len(live) == 1 else None
        recall = recall_items(messages[index]["content"], self.digest) if index is not None else None
        return Snapshot(scope, list(self.blocks(prompt)), rows, parts, len(prompt),
                        {k: v.digest() for k, v in headings.items()}, reply, plain, images,
                        bubbles, index, recall)

    def image_digest(self, url):
        # adapt() already validated the data URL. Hash the exact model input
        # in bounded chunks, including the media type, without decoding again.
        h = blake2b(key=self.key, digest_size=16, person=b"sully-image")
        for start in range(0, len(url), 65536):
            h.update(url[start:start + 65536].encode("ascii"))
        return h.digest()

    def begin(self):
        ticket = object()
        for other in self.pending:
            if self.pending[other] is not None:
                self.pending[other] = False
        # None ignores a disabled/reset request. False marks overlapping requests.
        if not self.key:
            self.pending[ticket] = None
        elif self.pending:
            self.pending[ticket] = False
        else:
            self.pending[ticket] = ReplyFingerprint(self.key)
        return ticket

    def chunk(self, ticket, text):
        # Hash visible reply bytes as they arrive, excluding reasoning summaries.
        hasher = self.pending.get(ticket)
        if hasher:
            hasher.update(text)

    def finish(self, ticket, source, inputs, model, schema, settings, fmt, success, tokens=None,
               *, ib=False, cache_key=None, cached_tokens=None, reuse_info=None):
        hasher = self.pending.pop(ticket, None)
        if hasher is None:
            return
        try:
            if not success:
                self.skip("失败或中断")
            elif not hasher:
                self.skip("请求重叠")
            else:
                reply, bubbles = hasher.finish()
                self.observe(source, inputs, model, schema, settings, fmt, reply, tokens, bubbles,
                             ib=ib, cache_key=cache_key, cached_tokens=cached_tokens, reuse_info=reuse_info)
        except Exception as exc:
            # Never log exception text or tracebacks containing private input.
            logging.warning("Context probe failed (%s)", type(exc).__name__)
            self.previous = None

    def skip(self, reason):
        self.previous = None
        self.record(UNKNOWN, [reason], "已跳过，下轮重新对照")

    def observe(self, source, inputs, model, schema, settings, fmt, reply=None, tokens=None, bubbles=(),
                *, ib=False, cache_key=None, cached_tokens=None, reuse_info=None):
        if not self.key:
            return
        prompt = inputs[0]["text"]
        if len(prompt) > 300_000 or len(prompt.splitlines()) > 15000 or prompt.count("\\n") > 15000:
            return self.skip("输入过长")
        attachments = inputs[1:]
        if any(item.get("type") != "image" or not item.get("url") for item in attachments):
            return self.skip("图片信息不完整")
        images = tuple(self.image_digest(item["url"]) for item in attachments)
        # IB's optional hint identifies a configuration, not a trusted conversation.
        hint = self.digest(cache_key) if ib and isinstance(cache_key, str) else None
        scope = (source, self.digest(model), settings, self.digest(json.dumps([fmt, schema])), ib, hint)
        current = self.snapshot(scope, prompt, reply, fmt == "text" and schema is None, images, bubbles, ib)
        old, self.previous = self.previous, current
        image_note = ""
        if images:
            self.with_images += 1
            image_note = f"图片 {len(images)} 张"
        extra_notes = []
        cache_note = format_cache_diag(reuse_info, tokens, cached_tokens)
        if cache_note:
            extra_notes.append(cache_note)
        if ib:
            extra_notes.append(format_ib_summary_state(old, current))
        if old is None:
            return self.record(BASE, [], f"输入 {len(prompt):,} 字符，等待下次请求",
                               image_note=image_note, notes=extra_notes)
        if old.scope != scope:
            labels = ("连接切换", "模型切换", "思考设置", "输出格式", "前端切换", "IB 缓存标识变化")
            changes = [name for name, a, b in zip(labels, old.scope, scope) if a != b]
            if "前端切换" in changes and "IB 缓存标识变化" in changes:
                changes.remove("IB 缓存标识变化")
            return self.record(REBUILD, changes, "已换对照基准，等待下次请求",
                               tokens=tokens, image_note=image_note, notes=extra_notes)
        outcome, reasons, only_tail = classify(old, current)
        if images or old.images:
            if images == old.images:
                self.same_images += 1
                image_note += "，与上轮相同"
            else:
                image_note = f"图片 {len(old.images)}→{len(images)} 张"
                if images[:len(old.images)] == old.images:
                    image_note += "，仅追加图片"
        changed = sorted(k for k in old.headings.keys() | current.headings.keys()
                         if old.headings.get(k) != current.headings.get(k))
        comparable = outcome in (CANDIDATE, REBUILD)
        state, ready = None, False
        if ib and comparable:
            if old.ib_user is None or current.ib_user is None:
                changed = []
            else:
                state, ready, reasons = compare_ib(old, current, outcome, reasons)
        notes = list(self.diagnostics.compare(old, current, comparable, ib=ib, ib_state=state, ib_ready=ready))
        notes.append(format_first_diff(old, current))
        notes.extend(extra_notes)
        self.record(outcome, reasons, compare(old, current), changed, only_tail, tokens, image_note, notes)

    def record(self, outcome, reasons, detail, changed=(), only_tail=False, tokens=None, image_note="", notes=()):
        self.counts[outcome] += 1
        self.tail_only += int(only_tail)
        for reason in reasons:
            self.reasons[(outcome, reason)] += 1
        self.hints.update(changed)
        if outcome in (CANDIDATE, REBUILD):
            if type(tokens) is int and tokens >= 0:
                self.tokens[outcome] += tokens
            else:
                self.missing_usage += 1
        line = f"第 {self.counts.total()} 轮 · {outcome}"
        if only_tail:
            line += "（仅尾段）"
        if reasons:
            line += " · " + "、".join(reasons)
        if image_note:
            line += " · " + image_note
            detail = image_note + "\n" + detail
        if changed:
            line += " · 疑似涉及" + "、".join(changed)
        self.recent.append("\n  ".join([line, *notes]))
        if notes:
            detail = "\n".join([*notes, detail])
        self.latest = detail
        self.show(self.summary() + "\n" + line + "\n" + detail)

    def summary(self):
        c = self.counts
        n = c[CANDIDATE] + c[REBUILD]
        ratio = f"{c[CANDIDATE]}/{n}（{percent(c[CANDIDATE], n)}）" if n else "—"
        return (f"共 {c.total()} 轮 · 基准 {c[BASE]} · 无法判断 {c[UNKNOWN]}\n"
                f"复用候选 {ratio} · 需重建 {c[REBUILD]} · 其中仅尾段 {self.tail_only}")

    def report(self):
        share = "用量不全" if self.missing_usage else percent(self.tokens[CANDIDATE], self.tokens.total())
        lines = [self.summary(), f"候选轮输入占比 {share}（按可判断轮次统计，不代表缓存命中率）",
                 "候选要求保留全部旧输入和上轮原样回复。无法核实角色身份和手机保存状态。未实际复用窗口。",
                 "仅尾段指旧对话保留，末尾系统消息移动或改写。核对这一项时允许回复带聊天标记。", ""]
        lines.extend(self.diagnostics.report())
        if self.with_images:
            lines.extend([f"带图 {self.with_images} 轮 · 图片与上轮完全相同 {self.same_images} 轮",
                          "按图片数据和顺序比对。文字重复度只计文字和图片占位符。", ""])
        for kind in (REBUILD, UNKNOWN):
            lines.append(kind + "（一轮可有多项）")
            lines.extend(f"  {name}  {n} 轮" for (result, name), n in self.reasons.most_common() if result == kind)
            if not self.counts[kind]:
                lines.append("  暂无")
        lines.append("\n系统提示与参考资料变化线索（按已知标题估算）")
        lines.extend(f"  {k}  {n} 轮" for k, n in self.hints.most_common())
        if not self.hints:
            lines.append("  暂无")
        lines.extend(["\n最近一轮", self.latest, "\n最近 30 轮（最新在前）", *reversed(self.recent)])
        return "\n".join(lines)


def check_reply(old, added):
    if not added or added[0].role != "assistant":
        return "未见上轮回复"
    if old.reply is None:
        return "无回复指纹"
    if any(r.role == "assistant" for r in added[1:]):
        return "回复拆分或多条角色消息"
    if len(added) < 2 or any(r.role != "user" for r in added[1:]):
        return "续写或新增非用户消息"
    if added[0].digest != old.reply:
        return "回复带聊天标记" if added[0].untagged == old.reply else "回复内容不一致"
    return None


def classify(old, new):
    # Image numbers in the JSON prompt are local to a single request.
    # Identical placeholders can refer to different images after edits.
    outcome, reasons, only_tail = classify_text(old, new)
    if new.images[:len(old.images)] != old.images:
        if len(new.images) < len(old.images):
            reason = "图片减少"
        elif Counter(new.images) == Counter(old.images):
            reason = "图片顺序变化"
        else:
            reason = "原有图片变化"
        if old.sequence() == new.sequence():
            reasons = []  # Same text alone doesn't establish a retry.
        return REBUILD, [reason, *reasons], False
    if len(new.images) > len(old.images) and old.sequence() == new.sequence():
        return REBUILD, ["图片新增但文字未变"], False
    return outcome, reasons, only_tail


def classify_text(old, new):
    prior, current = old.sequence(), new.sequence()
    if prior == current:
        return UNKNOWN, ["相同请求或重试"], False
    if not old.plain or not new.plain:
        return UNKNOWN, ["非文本输出格式"], False
    if not old.section("对话") or not new.section("对话"):
        return UNKNOWN, ["缺少对话"], False

    # The complete ordered input is authoritative, including any old trailing state.
    # A second comparison without that state measures opportunity only.
    appended = current[:len(prior)] == prior
    before, after = old.sequence(True), new.sequence(True)
    body_extends = after[:len(before)] == before
    reasons = []
    if appended:
        start = len(prior)
    else:
        start = len(before)
        if old.section("开头系统") != new.section("开头系统"):
            reasons.append("开头系统变化")
        if old.section("中间系统") != new.section("中间系统"):
            reasons.append("中间系统变化")
        history = old.section("对话")
        dialogue = new.section("对话")
        if dialogue[:len(history)] != history:
            reasons.append("对话截短" if len(dialogue) < len(history) else "历史改写或范围移动")
        if not body_extends and not reasons:
            reasons.append("消息顺序变化")
        if old.section("末尾系统") != new.section("末尾系统"):
            reasons.append("末尾系统变化")
        elif body_extends or (old.section("末尾系统") and len(dialogue) > len(history)):
            reasons.append("末尾系统移位")
    issue = None
    if body_extends:
        added = new.rows[start:len(after)]
        issue = check_reply(old, added)
        if issue:
            reasons.append(issue)
    if appended and not reasons:
        return CANDIDATE, [], False
    only_tail = body_extends and not appended and issue in (None, "回复带聊天标记")
    if appended and issue in ("未见上轮回复", "无回复指纹", "续写或新增非用户消息"):
        return UNKNOWN, reasons, False
    return REBUILD, reasons, only_tail


def compare_ib(old, new, outcome, reasons):
    """Only try dropping the previous wrapper. Never substitute the actual request or verdict."""
    size = len(old.rows)
    if len(new.rows) <= size or new.rows[size - 1].role != "user":
        return None, False, reasons
    previous_user = new.rows[size - 1].digest
    if previous_user == old.rows[-1].digest:
        return "保留", outcome == CANDIDATE, reasons
    if previous_user != old.ib_user:
        return None, False, reasons
    stripped = replace(old, rows=[*old.rows[:-1], old.rows[-1]._replace(digest=old.ib_user)])
    trial, other, _ = classify(stripped, new)
    return "未重发", trial == CANDIDATE, ["IB 上轮参考资料未重发", *other]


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
    prior, current = old.sequence(), new.sequence()
    if prior == current:
        change = "图片输入变化，不宜续用" if old.images != new.images else "消息相同，可能为重试"
    elif current[:len(prior)] == prior:
        change = ("文字仅追加，原有图片变化" if new.images[:len(old.images)] != old.images
                  else "输入仅追加，身份未确认")
    else:
        i = next((j for j, pair in enumerate(zip(prior, current)) if pair[0] != pair[1]),
                 min(len(old.rows), len(new.rows)))
        section = new.rows[i].section if i < len(new.rows) else "截短"
        change = f"第 {i+1} 条（{section}）起变动，不宜续用"
    if old.prefix == new.prefix:
        position = "文字相同" if old.images or new.images else "全文相同"
    else:
        end = min(common + BLOCK, min(old.length, new.length) + 1)
        position = f"首差第 {common+1:,}–{end:,} 字符"
    return (f"相同开头 ≥{common:,} / {new.length:,} 字符 · {position}\n"
            f"正文重复约 {percent(repeated, total)} · {change}\n" + "   ".join(labels))


def format_first_diff(old, new):
    common = 0
    for a, b in zip(old.prefix, new.prefix):
        if a != b:
            break
        common += b[1]
    prior, current = old.sequence(), new.sequence()
    if prior == current:
        loc = "消息相同"
    elif current[:len(prior)] == prior:
        loc = "仅末尾追加"
    else:
        i = next((j for j, pair in enumerate(zip(prior, current)) if pair[0] != pair[1]),
                 min(len(old.rows), len(new.rows)))
        if i < len(new.rows):
            loc = f"第 {i+1} 条（{new.rows[i].section}/{new.rows[i].role}）起变动"
        else:
            loc = f"第 {i+1} 条起截短"
    if old.prefix == new.prefix:
        return f"前缀首差：文字相同（{loc}）"
    end = min(common + BLOCK, min(old.length, new.length) + 1)
    return f"前缀首差：第 {common+1:,}–{end:,} / {new.length:,} 字符（{loc}）"


def format_ib_summary_state(old, current):
    cur = current.ib_summary
    if old is None:
        return "IB 摘要：有" if cur is not None else "IB 摘要：无"
    prev = old.ib_summary
    if prev is None and cur is None:
        return "IB 摘要：无"
    if prev is None and cur is not None:
        return "IB 摘要：新增"
    if prev is not None and cur is None:
        return "IB 摘要：已移除"
    return "IB 摘要：未变" if prev == cur else "IB 摘要：已更新"


def format_cache_diag(reuse_info, tokens, cached_tokens):
    if reuse_info is None and cached_tokens is None:
        return ""
    valid_tokens = type(tokens) is int and tokens >= 0
    valid_cached = valid_tokens and type(cached_tokens) is int and 0 <= cached_tokens <= tokens
    if valid_cached:
        cache_str = f"上游缓存 {cached_tokens:,}/{tokens:,}（{percent(cached_tokens, tokens)}）"
    elif valid_tokens:
        cache_str = f"上游缓存 未返回（输入 {tokens:,}）"
    else:
        cache_str = "上游缓存 未返回"
    if reuse_info is None:
        return cache_str
    mode, reason = reuse_info
    if mode == "reused":
        if valid_cached and cached_tokens == 0:
            verdict = "上游缓存未命中"
        elif valid_cached:
            verdict = "正常命中"
        else:
            verdict = "缓存用量缺失"
        return f"线程：复用（续聊） · {cache_str} · 归因：{verdict}"
    if mode == "rebuild":
        return f"线程：新线程（连接器主动重建：{reason}） · {cache_str}"
    return f"线程：未启用复用（{reason}） · {cache_str}"
