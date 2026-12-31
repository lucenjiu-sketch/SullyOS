"""Local, hypothetical comparisons only. No access to the Codex session or phone."""
from collections import Counter
from hashlib import blake2b
import re

LIVE = "[System: 实时状态 (Live Context)]"
PALACE = "### 记忆宫殿 (Memory Palace)"
INTRO = "以下是你脑海中浮现的相关记忆片段，它们可能影响你此刻的感受和反应："
BREAK = re.compile(r"[\r\n\u2028\u2029]+")
MAX_LINES = 512
IB_HEAD = "[系统参考资料] 以下为系统注入的后台数据与执行结果"
IB_USER = "\n\n【用户当前消息】\n"
IB_SUMMARY_HEAD = "【对话历史备忘（此为后台参考信息，不要向对方复述或提及此段内容的存在）】\n"
IB_SUMMARY_LEAD = re.compile(r"^(?:\[图片\d+\])*")


def ib_summary_digest(messages, digest):
    """Fingerprint IB's prepended dialogue summary in the first user message without keeping text."""
    for row in messages:
        if row.get("role") != "user":
            continue
        content = row.get("content", "")
        start = IB_SUMMARY_LEAD.match(content).end()
        if not content.startswith(IB_SUMMARY_HEAD, start):
            return None
        body = content[start:]
        if IB_HEAD in body:
            body = body.split(IB_HEAD, 1)[0]
        return digest(body)
    return None


def ib_reference(content, digest):
    """Fingerprint IB's current private-chat wrapper, preserving any summary and image prefix."""
    if content.count("[系统参考资料]") != 1 or content.count(IB_USER) != 1:
        return None, {}, None
    prefix, marker, rest = content.partition(IB_HEAD)
    intro, gap, rest = rest.partition("\n\n")
    reference, end, user = rest.partition(IB_USER)
    if not marker or not gap or "\n" in intro or not reference or not end:
        return None, {}, None
    groups = {}
    items = []
    for block in reference.split("\n\n"):
        title, _, body = block.partition("\n")
        if title.startswith("当前时间：") and not body:
            label = "时间"
        elif (title.startswith("【想起的回忆（仅你可见）】") or
              (title.startswith("【关于") and title.endswith("的记忆档案 · 这次聊到的（仅你可见）】"))):
            label = "记忆召回"
            if not body.startswith("- "):
                items = None
            elif items is not None:
                items.extend(digest(entry) for entry in body[2:].split("\n- "))
        else:
            label = "IB 其他参考资料"
        groups.setdefault(label, []).append(block)
    headings = {name: digest("\n\n".join(blocks)) for name, blocks in groups.items()}
    return digest(prefix + user), headings, tuple(items) if items is not None else None


class ReplyFingerprint:
    """Keep the exact digest plus the ordinary text bubbles of a streamed reply.

    The running line hash includes spaces. Its last non-space checkpoint lets
    us trim line ends across arbitrary stream boundaries without buffering text.
    """
    def __init__(self, key):
        self.empty = blake2b(key=key, digest_size=16)
        self.full = self.empty.copy()
        self.line = self.empty.copy()
        self.separator = blake2b(b"---", key=key, digest_size=16).digest()
        self.trimmed = None
        self.lines = []

    def update(self, text):
        self.full.update(text.encode(errors="surrogatepass"))
        for i, part in enumerate(BREAK.split(text)):
            if i:
                self.end_line()
            if self.lines is None:
                return
            if self.trimmed is None:
                part = part.lstrip()
            body = part.rstrip()
            if body:
                self.line.update(body.encode(errors="surrogatepass"))
                self.trimmed = self.line.digest()
            self.line.update(part[len(body):].encode(errors="surrogatepass"))

    def end_line(self):
        if self.trimmed is not None and self.trimmed != self.separator:
            if len(self.lines) >= MAX_LINES:
                self.lines = None
            else:
                self.lines.append(self.trimmed)
        self.line = self.empty.copy()
        self.trimmed = None

    def finish(self):
        self.end_line()
        return self.full.digest(), tuple(self.lines or ())


def recall_items(content, digest):
    """Read the formatted blocks from utils/memoryPalace/formatter.ts.

    The wire format has no node IDs. Each displayed room entry (including a
    whole event box), pinned note or anticipation gets one keyed fingerprint.
    None denotes an unrecognized layout, distinct from no recall section.
    """
    text = content.replace("\r\n", "\n")
    if PALACE not in text:
        return ()
    if text.count(PALACE) != 1:
        return None
    section = text.partition(PALACE)[2].lstrip("\n")
    if not section.startswith(INTRO):
        return None
    items = []
    # A multi-paragraph item may have internal blank lines. If the end of
    # an item is ambiguous, don't silently drop later entries or count a
    # truncated prefix as an unchanged memory.
    blocks = re.split(r"\n[ \t]*\n+", section[len(INTRO):].strip())
    for index, block in enumerate(blocks):
        if block.startswith("**[") and "]** " in block.partition("\n")[0]:
            items.append(digest(block))
        elif block.startswith("📌 **便利贴（近期重要事项）**\n") or block.startswith("> **窗台期盼**:\n"):
            bullet = "> - " if block.startswith(">") else "- "
            lines = block.splitlines()
            if len(lines) < 3 or not lines[2].startswith(bullet):
                return None
            entry = []
            for line in lines[2:]:
                if line.startswith(bullet) and entry:
                    items.append(digest("\n".join(entry)))
                    entry = []
                entry.append(line)
            items.append(digest("\n".join(entry)))
        else:
            # Other live state follows the last recall item without an end tag.
            if any(rest.startswith(("**[", "📌 **便利贴", "> **窗台期盼")) for rest in blocks[index+1:]):
                return None
            break
    return tuple(items) if items else None


def recall_diff(before, after):
    if before is None or after is None:
        return "格式未识别", 0, 0, 0
    if not before and not after:
        return "未见召回段", 0, 0, 0
    same = (Counter(before) & Counter(after)).total()
    new, gone = len(after) - same, len(before) - same
    if new and gone:
        label = "有替换"
    elif new:
        label = "有新增"
    elif gone:
        label = "有减少"
    elif before != after:
        label = "仅顺序变化"
    else:
        label = "不变"
    return label, same, new, gone


def ratio(hits, total):
    return f"{hits}/{total}（{hits / total:.1%}）" if total else "—"


class Diagnostics:
    def __init__(self):
        self.split = self.restored = 0
        self.checked = self.exact = self.normalized = 0
        self.recall = Counter()
        self.kept = self.added = self.removed = 0
        self.ib_checked = self.ib_replayed = self.ib_removed = self.ib_ready = 0
        self.ib_skipped = 0

    def compare(self, old, new, comparable, *, ib=False, ib_state=None, ib_ready=False):
        notes = []
        if not comparable or not old.plain or not new.plain:
            return notes
        both_live = old.live_index is not None and new.live_index is not None
        if ib and (old.ib_user is None or new.ib_user is None):
            self.ib_skipped += 1
            return ["IB 参考资料未对齐，跳过试算"]
        if both_live or ib:
            label, same, added, removed = recall_diff(old.recall, new.recall)
            self.recall[label] += 1
            self.kept += same
            self.added += added
            self.removed += removed
            counts = f"（保留 {same}、新增 {added}、移出 {removed}）" if same or added or removed else ""
            notes.append(("召回" + label if label != "未见召回段" else label) + counts)
        elif old.live_index is not None or new.live_index is not None:
            notes.append("实时状态位置未对齐，跳过估算")
        if ib:
            self.ib_checked += 1
            self.ib_replayed += int(ib_state == "保留")
            self.ib_removed += int(ib_state == "未重发")
            self.ib_ready += int(ib_ready)
            notes.append("IB 上轮参考资料" + (ib_state or "无法核对"))
            if ib_state == "未重发":
                notes.append("试算 · 排除上轮参考资料后" + ("可接续" if ib_ready else "仍需重建"))
            return notes
        # Independent of changes to the system prompts, align the previous
        # dialogue before locating the newly saved assistant bubbles.
        prior = old.section("对话")
        dialogue = [row for row in new.rows if row.section == "对话"]
        extra = dialogue[len(prior):]
        n = next((i for i, row in enumerate(extra) if row.role != "assistant"), len(extra))
        aligned = bool(prior) and new.section("对话")[:len(prior)] == prior
        shape = aligned and 0 < n < len(extra) and all(r.role == "user" for r in extra[n:])
        exact = shape and n == 1 and extra[0].digest == old.reply
        matched = shape and len(old.bubbles) == n and all(
            expected in (row.digest, row.untagged) for expected, row in zip(old.bubbles, extra))
        if shape and n > 1:
            if old.bubbles:
                self.split += 1
                self.restored += int(matched)
                notes.append(f"{n} 泡" + ("还原一致" if matched else "未匹配原回复"))
            else:
                notes.append("拆泡无法核对")
        elif shape and not exact and matched:
            notes.append("单泡去标记后一致")

        if not both_live:
            return notes
        self.checked += 1
        # Model the live message as replaceable. Other tail reminders must
        # still match exactly. No state or instruction is actually removed.
        before, after = old.sequence(True), new.sequence(True)
        def reminders(snapshot):
            return [(i - snapshot.live_index, row.role, row.digest)
                    for i, row in enumerate(snapshot.rows)
                    if row.section == "末尾系统" and i != snapshot.live_index]

        if old.images != new.images[:len(old.images)]:
            reason = "旧图片变化"
        elif after[:len(before)] != before:
            reason = "设定或旧消息变化"
        elif reminders(old) != reminders(new):
            reason = "其他末尾提示变化"
        elif not shape or len(after) - len(before) != len(extra):
            reason = "新增消息结构不符"
        elif not (exact or matched):
            reason = "上轮回复未对上"
        else:
            reason = ""
            self.exact += int(exact)
            self.normalized += 1
        if reason:
            notes.append("排除实时状态后仍需重建（" + reason + "）")
        else:
            notes.append("试算 · 排除实时状态后可接续" if exact else "试算 · 排除实时状态并还原气泡后可接续")
        return notes

    def report(self):
        lines = []
        if self.ib_checked or self.ib_skipped:
            lines.extend([
                f"IB 上轮参考资料 · 原样保留 {self.ib_replayed} 轮 · 未重发 {self.ib_removed} 轮"
                f" · 无法核对 {self.ib_checked - self.ib_replayed - self.ib_removed} 轮",
                "IB 允许移除上轮参考资料后可接续 " + ratio(self.ib_ready, self.ib_checked),
                f"仅试算前后都能识别参考资料的轮次，另有 {self.ib_skipped} 轮未对齐。仍核对原话、回复、设定和图片。实际请求不变。",
                "",
            ])
        details = " · ".join(f"{k} {v} 轮" for k, v in self.recall.most_common()) or "暂无可比较的召回记录"
        if self.checked or self.split or not lines:
            lines.extend([
                "拆泡还原一致 " + ratio(self.restored, self.split) + " · 仅统计可对齐的多气泡回复",
                "仅排除实时状态的复用率 " + ratio(self.exact, self.checked),
                "再还原气泡与聊天标记后 " + ratio(self.normalized, self.checked),
                "两项估算只看前后都有实时状态消息的可判断轮次，保留其他提示和图片检查。实际请求不变。",
                "",
            ])
        return lines + [
            "记忆召回变化（按显示条目估算）",
            details,
            f"累计保留 {self.kept} · 新增 {self.added} · 移出 {self.removed}",
            "移出仅指本轮没再出现。事件盒按一项计算，日期或措辞变化也可能计为替换。",
            "",
        ]
