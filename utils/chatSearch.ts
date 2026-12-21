import { openDB } from './db';
import { stripColoredTextTags } from './coloredText';
import { stripSvgBlocks } from './svgPrompt';
import type { Message } from '../types';

export type ChatSearchRoleFilter = 'all' | 'user' | 'assistant';

export interface ChatSearchItem {
    id: number;
    role: Message['role'];
    type: Message['type'];
    timestamp: number;
    /** 清洗后的完整纯文本（不截断，保留换行） */
    text: string;
    /** 本地日期时间字符串（YYYY-MM-DD HH:mm），供展示和按日期搜索 */
    dateText: string;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatSearchDateText(timestamp: number): string {
    const d = new Date(timestamp);
    if (!Number.isFinite(d.getTime())) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * 把消息转成适合全文搜索与阅读的干净纯文本（保留完整正文，绝不截断）。
 * 附件/图片/二进制令牌转为可读占位，避免把 base64 或 blobref 混进搜索结果。
 */
export function normalizeSearchDisplayText(message: Pick<Message, 'type' | 'content'>): string {
    const raw = String(message.content ?? '');
    if (message.type === 'generated_image') {
        return '[AI 生图]';
    }
    if (['image', 'emoji'].includes(message.type) || /^(?:blobref:|data:|blob:)/.test(raw.trim())) {
        return '[图片 / 附件]';
    }
    if (message.type === 'transfer') {
        return raw.trim() || '[转账]';
    }

    return stripSvgBlocks(stripColoredTextTags(raw), '[SVG 矢量图]')
        .replace(/\[\[SEND_EMOJI[:：]\s*([^\]]+?)\]\]/g, '[表情：$1]')
        .replace(/\[\[[^\]]*\]\]/g, '')
        .replace(/<\/?[语語]音[^>]*>/g, '')
        .replace(/<\/?字幕>/g, '')
        .replace(/<翻译>\s*<原文>([\s\S]*?)<\/原文>\s*<译文>([\s\S]*?)<\/译文>\s*<\/翻译>/g, '$1\n$2')
        .replace(/<\/?(?:翻译|原文|译文)>/g, '')
        .replace(/%%BILINGUAL%%/gi, '\n')
        .replace(/\[html\][\s\S]*?\[\/html\]/gi, '[HTML 卡片]')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** 把输入拆成多个关键词（空格分隔，支持同时按日期和词筛选）。 */
export function splitSearchTerms(query: string): string[] {
    return String(query ?? '')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
}

/**
 * 在已按时间排好序的消息列表中搜索匹配项，返回**按最新到最早排列**的索引数组。
 * 返回原数组索引，方便点开某条结果时直接 O(1) 切出前后完整上下文。
 */
export function searchMessageIndices(
    items: readonly ChatSearchItem[],
    query: string,
    roleFilter: ChatSearchRoleFilter = 'all',
): number[] {
    const terms = splitSearchTerms(query);
    if (terms.length === 0) return [];

    const matched: number[] = [];
    for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (roleFilter !== 'all' && item.role !== roleFilter) continue;
        if (!item.text) continue;

        const haystack = `${item.text}\n${item.dateText}`.toLowerCase();
        let allHit = true;
        for (const term of terms) {
            if (!haystack.includes(term)) {
                allHit = false;
                break;
            }
        }
        if (allHit) matched.push(i);
    }
    return matched;
}

/** 围绕首个命中词截取结果列表预览摘要（点开前后文时始终展示完整全文）。 */
export function buildResultSnippet(text: string, terms: readonly string[], radius = 42): string {
    const singleLine = text.replace(/\s+/g, ' ').trim();
    if (singleLine.length <= radius * 2 + 20 || terms.length === 0) return singleLine;

    const lower = singleLine.toLowerCase();
    let hitIndex = -1;
    for (const term of terms) {
        const idx = lower.indexOf(term);
        if (idx >= 0 && (hitIndex < 0 || idx < hitIndex)) hitIndex = idx;
    }
    if (hitIndex < 0) return singleLine.slice(0, radius * 2) + '…';

    const start = Math.max(0, hitIndex - radius);
    const end = Math.min(singleLine.length, hitIndex + radius + 24);
    return `${start > 0 ? '…' : ''}${singleLine.slice(start, end)}${end < singleLine.length ? '…' : ''}`;
}

/** 从 IndexedDB 读取当前角色私聊的全部历史消息（按时间/主键正序）。 */
export async function loadCharSearchMessages(charId: string): Promise<ChatSearchItem[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('messages');
        const req = tx.objectStore('messages').index('charId').openCursor(IDBKeyRange.only(charId));
        const items: ChatSearchItem[] = [];
        req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
                items.sort((a, b) => a.id - b.id);
                resolve(items);
                return;
            }
            const message = cursor.value as Message;
            // 只读私聊消息（排除群聊）
            if (message && message.charId === charId && !message.groupId) {
                items.push({
                    id: Number(cursor.primaryKey),
                    role: message.role,
                    type: message.type,
                    timestamp: message.timestamp,
                    text: normalizeSearchDisplayText(message),
                    dateText: formatSearchDateText(message.timestamp),
                });
            }
            cursor.continue();
        };
        req.onerror = () => reject(req.error || new Error('读取聊天记录失败'));
    });
}
