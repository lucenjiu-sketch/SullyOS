import type { CharacterProfile } from '../types';

/**
 * 私聊输入框小字与预判 —— 核心协议、提示词、标签提取与本机临时状态管理。
 *
 * - 角色级配置：`CharacterProfile.chatInputHintMode`（缺省 `'off'`，随个人备份走，角色卡分享剥离）
 * - 运行时显示内容：按角色存在本机 localStorage（临时状态，用户回复或重 roll 即清空，不进备份）
 * - 协议标签（均兼容 `utils/streamPreview.ts` 的 `[[` 流式隐藏规则）：
 *   - `[[INPUT_NOTE: ...]]`：角色偶尔主动留在用户输入框里的一行小字（只展示，不填入）
 *   - `[[INPUT_PREDICT: ...]]`：模型预判用户下一句可能说的话（展示灰字，支持点按钮填入但不自动发送）
 */

export type ChatInputHintMode = 'off' | 'note' | 'predict' | 'both';
export type ChatInputHintKind = 'note' | 'predict';

export interface ChatInputHintEntry {
    kind: ChatInputHintKind;
    text: string;
    updatedAt: number;
}

export const CHAT_INPUT_HINTS_STORAGE_KEY = 'sully_chat_input_hints_v1';
const MAX_HINT_LENGTH = 48;

export const CHAT_INPUT_HINT_MODE_OPTIONS: ReadonlyArray<{
    value: ChatInputHintMode;
    label: string;
    shortLabel: string;
    desc: string;
}> = [
    {
        value: 'off',
        label: '关闭',
        shortLabel: '已关闭',
        desc: '保持默认「发消息」或当前白框的输入框提示字，不增加任何提示词。',
    },
    {
        value: 'note',
        label: '角色留小字',
        shortLabel: '角色留小字',
        desc: '平时克制不每轮都留；当角色有嘴硬心软、吵架、撒娇或悄悄吐槽等小念头时，偶尔在输入框留一行灰字（只看不填入）。',
    },
    {
        value: 'predict',
        label: '预判下一句',
        shortLabel: '预判下一句',
        desc: '每轮顺带猜一句你接下来最可能说的话显示在输入框灰字处，可点右侧「填入」直接填进输入框再修改发送。',
    },
    {
        value: 'both',
        label: '两者都要',
        shortLabel: '小字 + 预判',
        desc: '平时显示预判并支持一键填入；角色偶尔想留小字的那轮，优先显示角色留的小字（只看不填入）。',
    },
];

export function resolveChatInputHintMode(char?: Partial<CharacterProfile> | null): ChatInputHintMode {
    const mode = char?.chatInputHintMode;
    if (mode === 'note' || mode === 'predict' || mode === 'both') return mode;
    return 'off';
}

export function isHintKindAllowedForMode(kind: ChatInputHintKind, mode: ChatInputHintMode): boolean {
    if (mode === 'both') return true;
    return kind === mode;
}

/**
 * 私聊 system prompt 追加规则。关闭或非私聊时返回空字符串。
 */
export function buildChatInputHintPrompt(
    mode: ChatInputHintMode,
    userName: string,
): string {
    if (mode === 'off') return '';
    const safeUser = (userName || '对方').trim() || '对方';
    if (mode === 'note') {
        return `   - **输入框小字（可选彩蛋）**: 你偶尔可以在回复**最后单独起一行**输出 \`[[INPUT_NOTE: 一句短话]]\`，这句话不会出现在聊天气泡里，而是悄悄显示在 ${safeUser} 空白输入框的灰字处（对方一打字就会消失）。
     - **克制原则（很重要）**: 这不是每轮都要填的任务！平时聊天绝大多数轮次请**不要输出**，免得像固定模板、失去惊喜感。
     - **何时适合留**: 当你此刻有嘴上没直说的小念头、情绪反差（比如吵架时嘴硬心软、吃醋、别扭、撒娇）、或想悄悄催促/叮嘱 ${safeUser} 时才写；如果连续几轮正处于吵架、闹别扭等情绪浓烈的状态，也可以连续几轮顺手留小字。
     - **格式**: 只写极短的一行（尽量 15 字以内，不换行），纯口语，像你偷偷留在对方输入框里的一句耳语或吐槽。\n`;
    }
    if (mode === 'predict') {
        return `   - **预判对方下一句**: 每次回复**最后单独起一行**输出 \`[[INPUT_PREDICT: 一句短话]]\`，结合刚才的对话、你们的相处习惯与 ${safeUser} 的说话口吻，猜一句 ${safeUser} 接下来最可能回复你的自然口语短句（尽量 15 字以内，不换行，不带引号）。这句话会作为灰字提示显示在对方输入框里，方便一键填入，不会出现在你的聊天气泡中。\n`;
    }
    return `   - **输入框小字与预判**: 请在回复**最后单独起一行**给 ${safeUser} 的空白输入框放一行短灰字（尽量 15 字以内，不换行，不会出现在聊天气泡里），每轮二选一：
     - **平时（默认）**: 用 \`[[INPUT_PREDICT: 一句短话]]\`，结合对话和 ${safeUser} 的口吻，猜一句对方下一句最可能回复你的自然短句（不带引号），方便对方一键填入。
     - **偶尔惊喜（留小字）**: 不要每轮都用！只有当你此刻有嘴上没直说的小念头、情绪反差（如吵架时嘴硬心软、吃醋、别扭、撒娇、偷偷叮嘱或吐槽）时，改用 \`[[INPUT_NOTE: 一句短话]]\` 悄悄留一句你自己的话（若正处在吵架等情绪浓烈的状态，也可连续几轮都留）。同一轮想留小字时，只需输出 \`[[INPUT_NOTE: ...]]\` 即可。\n`;
}

// 匹配已闭合标签（支持全半角冒号与大小写容错）
const CLOSED_HINT_TAG_RE = /\[\[\s*INPUT_(NOTE|PREDICT)\s*[:：]([\s\S]*?)\]\]/gi;
// 匹配因截断或模型漏闭合导致的残尾标签（只清末尾未闭合部分，不误伤普通文本）
const UNCLOSED_HINT_TAG_RE = /\[\[\s*INPUT_(?:NOTE|PREDICT)\s*[:：][^\]\n]*$/gi;

function normalizeHintText(raw: string): string {
    let cleaned = raw
        .replace(/\r?\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    // 去掉模型偶尔顺手包在整句外的反引号
    if (cleaned.length >= 2 && cleaned.startsWith('`') && cleaned.endsWith('`')) {
        cleaned = cleaned.slice(1, -1).trim();
    }
    if (!cleaned) return '';
    if (cleaned.length > MAX_HINT_LENGTH) {
        cleaned = cleaned.slice(0, MAX_HINT_LENGTH).trim();
    }
    return cleaned;
}

/** 仅清洗所有 `[[INPUT_NOTE:...]]` 与 `[[INPUT_PREDICT:...]]`（含未闭合残尾），供 sanitize.ts 使用。 */
export function stripChatInputHintTags(text: string): string {
    if (!text || !/INPUT_(?:NOTE|PREDICT)/i.test(text)) return text;
    return text
        .replace(CLOSED_HINT_TAG_RE, '')
        .replace(UNCLOSED_HINT_TAG_RE, '');
}

/**
 * 从单轮 AI 回复原文中提取输入框提示并剥离标签。
 * - 无论当前模式如何，所有 INPUT_NOTE / INPUT_PREDICT 标签都会从 cleanedText 中剥除。
 * - 仅返回符合当前 mode 允许种类的提示；若同一轮同时出现 note 与 predict，note 优先。
 */
export function extractChatInputHint(
    text: string,
    mode: ChatInputHintMode,
): { cleanedText: string; hint: ChatInputHintEntry | null } {
    if (!text || !/INPUT_(?:NOTE|PREDICT)/i.test(text)) {
        return { cleanedText: text, hint: null };
    }

    let lastNote = '';
    let lastPredict = '';

    const withoutClosed = text.replace(CLOSED_HINT_TAG_RE, (_match, rawKind: string, rawBody: string) => {
        const normalized = normalizeHintText(rawBody || '');
        if (!normalized) return '';
        if (rawKind.toUpperCase() === 'NOTE') {
            lastNote = normalized;
        } else {
            lastPredict = normalized;
        }
        return '';
    });

    const cleanedText = withoutClosed.replace(UNCLOSED_HINT_TAG_RE, '');

    let hint: ChatInputHintEntry | null = null;
    if (lastNote && isHintKindAllowedForMode('note', mode)) {
        hint = { kind: 'note', text: lastNote, updatedAt: Date.now() };
    } else if (lastPredict && isHintKindAllowedForMode('predict', mode)) {
        hint = { kind: 'predict', text: lastPredict, updatedAt: Date.now() };
    }

    return { cleanedText, hint };
}

// ─── 本机临时状态存储（按 charId，不进备份） ────────────────────────────────

type HintMap = Record<string, ChatInputHintEntry>;
const listeners = new Set<() => void>();

function notifyListeners(): void {
    for (const listener of listeners) {
        try {
            listener();
        } catch (err) {
            console.warn('[chatInputHint] listener error:', err);
        }
    }
}

export function subscribeChatInputHint(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function readHintMap(): HintMap {
    try {
        if (typeof localStorage === 'undefined') return {};
        const raw = localStorage.getItem(CHAT_INPUT_HINTS_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return {};
        return parsed as HintMap;
    } catch (err) {
        console.warn('[chatInputHint] failed to read storage:', err);
        return {};
    }
}

function writeHintMap(map: HintMap): void {
    try {
        if (typeof localStorage === 'undefined') return;
        const keys = Object.keys(map);
        if (keys.length === 0) {
            localStorage.removeItem(CHAT_INPUT_HINTS_STORAGE_KEY);
        } else {
            localStorage.setItem(CHAT_INPUT_HINTS_STORAGE_KEY, JSON.stringify(map));
        }
    } catch (err) {
        console.warn('[chatInputHint] failed to write storage:', err);
    }
}

export function loadChatInputHint(charId?: string | null): ChatInputHintEntry | null {
    if (!charId) return null;
    const entry = readHintMap()[charId];
    if (!entry || (entry.kind !== 'note' && entry.kind !== 'predict') || typeof entry.text !== 'string' || !entry.text.trim()) {
        return null;
    }
    return entry;
}

export function saveChatInputHint(charId: string, entry: ChatInputHintEntry): void {
    if (!charId || !entry.text.trim()) return;
    const map = readHintMap();
    map[charId] = {
        kind: entry.kind,
        text: entry.text.trim(),
        updatedAt: entry.updatedAt || Date.now(),
    };
    writeHintMap(map);
    notifyListeners();
}

export function clearChatInputHint(charId?: string | null): void {
    if (!charId) return;
    const map = readHintMap();
    if (!Object.prototype.hasOwnProperty.call(map, charId)) return;
    delete map[charId];
    writeHintMap(map);
    notifyListeners();
}
