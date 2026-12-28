import type { CharacterProfile, Message } from '../types';
import { DB } from './db';
import { isVisibleChatMessage } from './chatMessageVisibility';
import { createChatMessageMatcher, readableChatMessageText, searchableChatMessageText, type ChatMessageNames } from './chatMessageSearch';
import { dateHistoryText } from './dateHistorySearch';
import { sortMessagesChronologically } from './dateHistory';
import { ReadingRoomStore } from '../features/readingRoom/store';
import type { ReadingDiscussionMessage, ReadingDiscussionWindow } from '../features/readingRoom/types';

export type SourceTextSearchScope = 'all' | 'chat' | 'date' | 'reading';
export type SourceTextSearchMaxCalls = 1 | 2 | 3;

export const DEFAULT_SOURCE_TEXT_SEARCH_MAX_CALLS: SourceTextSearchMaxCalls = 2;
export const SOURCE_TEXT_SEARCH_MAX_CALL_OPTIONS: readonly SourceTextSearchMaxCalls[] = [1, 2, 3];
export const DEFAULT_SOURCE_TEXT_CONTEXT_RADIUS = 5;
export const DEFAULT_SOURCE_TEXT_MAX_SNIPPETS = 4;
export const DEFAULT_SOURCE_TEXT_MAX_CHARS = 4200;

const SOURCE_SEARCH_TAG_RE = /\[\[SEARCH_HISTORY[:：]\s*([^\]]+?)\]\]/gi;
const CHAT_BATCH_SIZE = 400;
const DATE_BATCH_SIZE = 400;
const MAX_LINE_CHARS = 240;

export interface SourceTextSearchRequest {
    raw: string;
    scope: SourceTextSearchScope;
    query: string;
}

export interface SourceTextSearchLine {
    role: 'user' | 'assistant' | 'system';
    sender: string;
    timestamp: number;
    text: string;
    isMatch: boolean;
}

export interface SourceTextSearchSnippet {
    source: 'chat' | 'date' | 'reading';
    sourceLabel: string;
    matchedAt: number;
    lines: SourceTextSearchLine[];
}

export interface SourceTextSearchTraceEntry {
    query: string;
    scope: SourceTextSearchScope;
    hitCount: number;
    snippets: SourceTextSearchSnippet[];
    status: 'found' | 'not_found' | 'error';
    errorMessage?: string;
}

export interface SourceTextSearchResult {
    ok: boolean;
    query: string;
    scope: SourceTextSearchScope;
    hitCount: number;
    snippets: SourceTextSearchSnippet[];
    formattedText: string;
    reason?: 'disabled' | 'empty_query' | 'no_results' | 'error';
    message?: string;
}

export interface SourceTextSearchDeps {
    getMessageIdsByCharId?: (charId: string) => Promise<number[]>;
    getMessagesByIds?: (ids: number[]) => Promise<Message[]>;
    getRecentDateMessages?: (charId: string, limit: number, beforeId?: number) => Promise<Message[]>;
    listReadingWindows?: (charId: string) => Promise<ReadingDiscussionWindow[]>;
    listReadingMessages?: (windowId: string) => Promise<ReadingDiscussionMessage[]>;
}

export const isSourceTextSearchEnabled = (
    char?: Pick<CharacterProfile, 'sourceTextSearchEnabled'> | null,
): boolean => char?.sourceTextSearchEnabled === true;

export const resolveSourceTextSearchMaxCalls = (
    char?: Pick<CharacterProfile, 'sourceTextSearchMaxCalls'> | null,
): SourceTextSearchMaxCalls => {
    const raw = char?.sourceTextSearchMaxCalls;
    if (raw === 1 || raw === 2 || raw === 3) return raw;
    return DEFAULT_SOURCE_TEXT_SEARCH_MAX_CALLS;
};

export const formatSourceScopeLabel = (scope: SourceTextSearchScope): string => {
    switch (scope) {
        case 'chat': return '私聊';
        case 'date': return '见面';
        case 'reading': return '共读';
        default: return '全部记录';
    }
};

const parseScopeToken = (token: string): SourceTextSearchScope | null => {
    const normalized = token.trim().toLowerCase();
    if (!normalized) return null;
    if (normalized === '私聊' || normalized === '聊天' || normalized === 'chat' || normalized === 'private') return 'chat';
    if (normalized === '见面' || normalized === '约会' || normalized === 'date') return 'date';
    if (normalized === '共读' || normalized === '共读室' || normalized === 'reading' || normalized === 'reading_room') return 'reading';
    if (normalized === '全部' || normalized === '所有' || normalized === 'all') return 'all';
    return null;
};

export const parseSourceTextSearchArg = (rawArg: string): { scope: SourceTextSearchScope; query: string } => {
    const trimmed = (rawArg || '').trim();
    if (!trimmed) return { scope: 'all', query: '' };
    const sepIndex = trimmed.search(/[|｜]/);
    if (sepIndex > 0) {
        const prefix = trimmed.slice(0, sepIndex).trim();
        const parsedScope = parseScopeToken(prefix);
        if (parsedScope) {
            return {
                scope: parsedScope,
                query: trimmed.slice(sepIndex + 1).trim(),
            };
        }
    }
    return { scope: 'all', query: trimmed };
};

export const extractSourceTextSearchCalls = (text: string): SourceTextSearchRequest[] => {
    if (!text || !text.includes('SEARCH_HISTORY')) return [];
    const results: SourceTextSearchRequest[] = [];
    const re = new RegExp(SOURCE_SEARCH_TAG_RE.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
        const parsed = parseSourceTextSearchArg(match[1] || '');
        if (!parsed.query) continue;
        results.push({
            raw: match[0],
            scope: parsed.scope,
            query: parsed.query,
        });
    }
    return results;
};

export const hasSourceTextSearchTag = (text: string): boolean => {
    if (!text) return false;
    return /\[\[SEARCH_HISTORY[:：]\s*[^\]]+?\]\]/i.test(text);
};

export const stripSourceTextSearchTags = (text: string): string => {
    if (!text) return '';
    return text.replace(SOURCE_SEARCH_TAG_RE, '').trim();
};

export const stripDisabledSourceTextSearch = (
    text: string,
    char?: Pick<CharacterProfile, 'sourceTextSearchEnabled'> | null,
): string => (isSourceTextSearchEnabled(char) ? text : stripSourceTextSearchTags(text));

export const buildSourceTextSearchPromptInstruction = (maxCalls: SourceTextSearchMaxCalls): string =>
    `   - **翻找历史原文**: \`[[SEARCH_HISTORY: 关键词]]\`（只搜当前上下文之外的更早历史，默认同时搜私聊、见面和共读室讨论；也可指定范围，如 \`[[SEARCH_HISTORY: 私聊 | 关键词]]\`、\`[[SEARCH_HISTORY: 见面 | 关键词]]\`、\`[[SEARCH_HISTORY: 共读 | 关键词]]\`，可搭配日期如 \`2026-10\`、\`12月5日\`）。**克制使用**：只有当对方提到一件具体旧事、而当前上下文和记忆都未召回时才使用；当前对话里已经看得到的内容无需搜索。每次命中会自动带出前后各 5 条上下文，本轮回复最多可搜索 ${maxCalls} 次，搜完或次数用完请直接回复。\n`;

/**
 * 找出当前已发给模型的上下文窗口最早一条消息的编号。
 * 私聊与见面搜索只扫严格早于该编号的旧消息，彻底避开水位线内记录、当前用户刚发的消息与本轮开场白。
 */
export const resolveSourceSearchExcludeFromId = (
    contextMsgs?: ReadonlyArray<Pick<Message, 'id'>> | null,
): number | undefined => {
    if (!Array.isArray(contextMsgs) || contextMsgs.length === 0) return undefined;
    let minId = Number.POSITIVE_INFINITY;
    for (const msg of contextMsgs) {
        if (typeof msg?.id === 'number' && Number.isFinite(msg.id) && msg.id > 0 && msg.id < minId) {
            minId = msg.id;
        }
    }
    return Number.isFinite(minId) ? minId : undefined;
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const formatSourceSearchTime = (timestamp: number): string => {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return '未知时间';
    const d = new Date(timestamp);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

const clipLineText = (text: string, maxChars = MAX_LINE_CHARS): string => {
    const clean = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (clean.length <= maxChars) return clean;
    return `${clean.slice(0, maxChars).trimEnd()}…`;
};

interface NormalizedTimelineItem {
    role: 'user' | 'assistant' | 'system';
    sender: string;
    timestamp: number;
    searchText: string;
    displayText: string;
    /** 同组内才允许作为前后上下文相连（例如见面按 encounter 隔开）。 */
    boundaryKey?: string;
}

/**
 * 把一组命中下标展开成 [hit - radius, hit + radius] 的连续片段，
 * 重叠或紧邻的片段自动合并，同一组里只保留一个片段并标出所有命中行。
 */
function buildMergedSnippetsFromTimeline(
    items: NormalizedTimelineItem[],
    hitIndices: number[],
    source: 'chat' | 'date' | 'reading',
    sourceLabel: string,
    radius: number,
): SourceTextSearchSnippet[] {
    if (hitIndices.length === 0) return [];
    const sortedHits = [...new Set(hitIndices)].sort((a, b) => a - b);
    const hitSet = new Set(sortedHits);

    const ranges: Array<{ start: number; end: number; latestMatchedAt: number }> = [];
    for (const hitIdx of sortedHits) {
        const hitBoundary = items[hitIdx]?.boundaryKey;
        let start = hitIdx;
        for (let step = 0; step < radius && start > 0; step++) {
            const candidate = items[start - 1];
            if (hitBoundary && candidate.boundaryKey && candidate.boundaryKey !== hitBoundary) break;
            start -= 1;
        }
        let end = hitIdx;
        for (let step = 0; step < radius && end < items.length - 1; step++) {
            const candidate = items[end + 1];
            if (hitBoundary && candidate.boundaryKey && candidate.boundaryKey !== hitBoundary) break;
            end += 1;
        }
        const matchedAt = items[hitIdx]?.timestamp || 0;
        const prev = ranges[ranges.length - 1];
        if (prev && start <= prev.end + 1) {
            prev.end = Math.max(prev.end, end);
            prev.latestMatchedAt = Math.max(prev.latestMatchedAt, matchedAt);
        } else {
            ranges.push({ start, end, latestMatchedAt: matchedAt });
        }
    }

    return ranges.map(range => ({
        source,
        sourceLabel,
        matchedAt: range.latestMatchedAt,
        lines: items.slice(range.start, range.end + 1).map((item, offset) => ({
            role: item.role,
            sender: item.sender,
            timestamp: item.timestamp,
            text: clipLineText(item.displayText),
            isMatch: hitSet.has(range.start + offset),
        })),
    }));
}

function findHitIndices(items: NormalizedTimelineItem[], query: string): number[] {
    const strictMatcher = createChatMessageMatcher(query, false);
    const strictHits: number[] = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item.searchText) continue;
        if (strictMatcher(item.searchText, item.timestamp)) strictHits.push(i);
    }
    if (strictHits.length > 0) return strictHits;

    const fuzzyMatcher = createChatMessageMatcher(query, true);
    const fuzzyHits: number[] = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item.searchText) continue;
        if (fuzzyMatcher(item.searchText, item.timestamp)) fuzzyHits.push(i);
    }
    return fuzzyHits;
}

const senderLabelForMessage = (
    role: 'user' | 'assistant' | 'system',
    names: ChatMessageNames,
): string => {
    if (role === 'user') return names.user || '用户';
    if (role === 'assistant') return names.char || '角色';
    return '系统';
};

async function searchPrivateChatSource(
    charId: string,
    query: string,
    names: ChatMessageNames,
    radius: number,
    maxSnippets: number,
    excludeFromMessageId: number | undefined,
    deps: SourceTextSearchDeps,
): Promise<{ snippets: SourceTextSearchSnippet[]; hitCount: number }> {
    const getIds = deps.getMessageIdsByCharId ?? ((id: string) => DB.getMessageIdsByCharId(id));
    const getByIds = deps.getMessagesByIds ?? ((ids: number[]) => DB.getMessagesByIds(ids));

    const rawIds = await getIds(charId);
    const allIds = typeof excludeFromMessageId === 'number' && Number.isFinite(excludeFromMessageId)
        ? rawIds.filter(id => id < excludeFromMessageId)
        : rawIds;
    if (allIds.length === 0) return { snippets: [], hitCount: 0 };

    const strictMatcher = createChatMessageMatcher(query, false);
    const fuzzyMatcher = createChatMessageMatcher(query, true);
    const targetHitPool = Math.max(maxSnippets * 3, 12);

    const strictHitIdIndices: number[] = [];
    const fuzzyHitIdIndices: number[] = [];
    // 命中过的批次顺手缓存，减少重复回表读取
    const loadedMessages = new Map<number, Message>();

    for (let end = allIds.length; end > 0; end -= CHAT_BATCH_SIZE) {
        const start = Math.max(0, end - CHAT_BATCH_SIZE);
        const batchIds = allIds.slice(start, end);
        const batchMsgs = await getByIds(batchIds);
        const byId = new Map<number, Message>();
        for (const msg of batchMsgs) {
            if (typeof msg?.id === 'number') byId.set(msg.id, msg);
        }

        let batchHasHit = false;
        for (let offset = batchIds.length - 1; offset >= 0; offset--) {
            const id = batchIds[offset];
            const msg = byId.get(id);
            if (!msg || !isVisibleChatMessage(msg, true)) continue;
            const searchText = searchableChatMessageText(msg, names);
            if (!searchText) continue;
            if (strictMatcher(searchText, msg.timestamp)) {
                strictHitIdIndices.push(start + offset);
                batchHasHit = true;
            } else if (strictHitIdIndices.length === 0 && fuzzyHitIdIndices.length < targetHitPool && fuzzyMatcher(searchText, msg.timestamp)) {
                fuzzyHitIdIndices.push(start + offset);
                batchHasHit = true;
            }
        }
        if (batchHasHit) {
            for (const msg of batchMsgs) {
                if (typeof msg?.id === 'number') loadedMessages.set(msg.id, msg);
            }
        }
        if (strictHitIdIndices.length >= targetHitPool) break;
    }

    const chosenHitIdIndices = strictHitIdIndices.length > 0 ? strictHitIdIndices : fuzzyHitIdIndices;
    if (chosenHitIdIndices.length === 0) return { snippets: [], hitCount: 0 };

    // 按时间从新到旧最多处理前 targetHitPool 个命中，为每个命中补齐前后足够多的可见私聊邻居
    const selectedHitIdIndices = chosenHitIdIndices.slice(0, targetHitPool);
    const neededIdIndices = new Set<number>();
    const padRawIds = Math.max(radius * 6, 30);
    for (const idx of selectedHitIdIndices) {
        const lo = Math.max(0, idx - padRawIds);
        const hi = Math.min(allIds.length - 1, idx + padRawIds);
        for (let i = lo; i <= hi; i++) neededIdIndices.add(i);
    }

    const missingIds: number[] = [];
    for (const idx of neededIdIndices) {
        const id = allIds[idx];
        if (!loadedMessages.has(id)) missingIds.push(id);
    }
    if (missingIds.length > 0) {
        for (let i = 0; i < missingIds.length; i += CHAT_BATCH_SIZE) {
            const chunk = await getByIds(missingIds.slice(i, i + CHAT_BATCH_SIZE));
            for (const msg of chunk) {
                if (typeof msg?.id === 'number') loadedMessages.set(msg.id, msg);
            }
        }
    }

    // 把命中的邻域整理成有序的私聊可见消息表，按“相邻区间是否断档”分段，避免不相邻的两段拼在一起误当邻居
    const sortedNeeded = [...neededIdIndices].sort((a, b) => a - b);
    const segments: number[][] = [];
    for (const idx of sortedNeeded) {
        const lastSeg = segments[segments.length - 1];
        if (!lastSeg || idx > lastSeg[lastSeg.length - 1] + 1) {
            segments.push([idx]);
        } else {
            lastSeg.push(idx);
        }
    }

    const hitIdSet = new Set(selectedHitIdIndices.map(idx => allIds[idx]));
    const snippets: SourceTextSearchSnippet[] = [];

    for (const seg of segments) {
        const timeline: NormalizedTimelineItem[] = [];
        const hitPositions: number[] = [];
        for (const idIdx of seg) {
            const msg = loadedMessages.get(allIds[idIdx]);
            if (!msg || !isVisibleChatMessage(msg, true)) continue;
            const displayText = readableChatMessageText(msg, names);
            if (!displayText) continue;
            if (hitIdSet.has(msg.id)) hitPositions.push(timeline.length);
            timeline.push({
                role: msg.role,
                sender: senderLabelForMessage(msg.role, names),
                timestamp: msg.timestamp,
                searchText: searchableChatMessageText(msg, names),
                displayText,
            });
        }
        if (hitPositions.length > 0) {
            snippets.push(...buildMergedSnippetsFromTimeline(timeline, hitPositions, 'chat', '私聊', radius));
        }
    }

    return { snippets, hitCount: chosenHitIdIndices.length };
}

async function searchDateSource(
    charId: string,
    query: string,
    names: ChatMessageNames,
    radius: number,
    maxSnippets: number,
    excludeFromMessageId: number | undefined,
    deps: SourceTextSearchDeps,
): Promise<{ snippets: SourceTextSearchSnippet[]; hitCount: number }> {
    const getRecentDate = deps.getRecentDateMessages
        ?? ((id: string, limit: number, beforeId?: number) => DB.getRecentMessagesByCharIdAndSource(id, 'date', limit, beforeId));

    const hasCutoff = typeof excludeFromMessageId === 'number' && Number.isFinite(excludeFromMessageId);
    const allDateMsgs: Message[] = [];
    let beforeId: number | undefined = hasCutoff ? excludeFromMessageId : undefined;
    const maxPages = 15; // 最多扫 6000 条见面记录
    for (let page = 0; page < maxPages; page++) {
        const batch = await getRecentDate(charId, DATE_BATCH_SIZE, beforeId);
        if (batch.length === 0) break;
        const filtered = hasCutoff
            ? batch.filter(m => typeof m.id !== 'number' || m.id < excludeFromMessageId!)
            : batch;
        allDateMsgs.push(...filtered);
        if (batch.length < DATE_BATCH_SIZE) break;
        const minId = batch.reduce((min, m) => (typeof m.id === 'number' && m.id < min ? m.id : min), Number.MAX_SAFE_INTEGER);
        if (!Number.isFinite(minId) || minId === Number.MAX_SAFE_INTEGER) break;
        beforeId = minId;
    }

    if (allDateMsgs.length === 0) return { snippets: [], hitCount: 0 };

    const ordered = sortMessagesChronologically(allDateMsgs);
    const timeline: NormalizedTimelineItem[] = [];
    for (const msg of ordered) {
        if (msg.type === 'image' || msg.type === 'emoji') continue;
        const clean = dateHistoryText(msg);
        if (!clean) continue;
        const encounterId = typeof msg.metadata?.dateEncounterId === 'string' && msg.metadata.dateEncounterId
            ? msg.metadata.dateEncounterId
            : undefined;
        timeline.push({
            role: msg.role,
            sender: senderLabelForMessage(msg.role, names),
            timestamp: msg.timestamp,
            searchText: clean,
            displayText: clean,
            boundaryKey: encounterId,
        });
    }

    const hitIndices = findHitIndices(timeline, query);
    if (hitIndices.length === 0) return { snippets: [], hitCount: 0 };

    const recentHits = hitIndices.slice(-Math.max(maxSnippets * 3, 12));
    const snippets = buildMergedSnippetsFromTimeline(timeline, recentHits, 'date', '见面', radius);
    return { snippets, hitCount: hitIndices.length };
}

async function searchReadingRoomSource(
    charId: string,
    query: string,
    names: ChatMessageNames,
    radius: number,
    maxSnippets: number,
    deps: SourceTextSearchDeps,
): Promise<{ snippets: SourceTextSearchSnippet[]; hitCount: number }> {
    const listWindows = deps.listReadingWindows ?? ((id: string) => ReadingRoomStore.listWindows(id));
    const listMessages = deps.listReadingMessages ?? ((windowId: string) => ReadingRoomStore.listMessages(windowId));

    let windows: ReadingDiscussionWindow[];
    try {
        windows = await listWindows(charId);
    } catch (error) {
        console.warn('[SourceTextSearch] 读取共读室讨论窗口失败，已跳过共读来源', { charId }, error);
        return { snippets: [], hitCount: 0 };
    }
    if (!windows || windows.length === 0) return { snippets: [], hitCount: 0 };

    const sortedWindows = [...windows].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const snippets: SourceTextSearchSnippet[] = [];
    let totalHits = 0;

    for (const win of sortedWindows) {
        let msgs: ReadingDiscussionMessage[];
        try {
            msgs = await listMessages(win.id);
        } catch (error) {
            console.warn('[SourceTextSearch] 读取共读室讨论消息失败，已跳过该窗口', { charId, windowId: win.id }, error);
            continue;
        }
        if (!msgs || msgs.length === 0) continue;

        const ordered = [...msgs].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        const timeline: NormalizedTimelineItem[] = ordered.map(m => {
            const ref = m.reference;
            const refSearch = ref ? `《${ref.bookTitle}》 ${ref.chapterTitle} ${ref.quote}` : '';
            const refDisplay = ref
                ? `（划线·《${ref.bookTitle}》「${clipLineText(ref.quote, 80)}」）${m.content}`
                : m.content;
            return {
                role: m.role,
                sender: senderLabelForMessage(m.role, names),
                timestamp: m.createdAt,
                searchText: `${refSearch} ${m.content}`.trim(),
                displayText: refDisplay,
            };
        });

        const hitIndices = findHitIndices(timeline, query);
        if (hitIndices.length === 0) continue;
        totalHits += hitIndices.length;

        const winLabel = win.name?.trim() ? `共读·${win.name.trim()}` : '共读';
        const recentHits = hitIndices.slice(-Math.max(maxSnippets * 2, 8));
        snippets.push(...buildMergedSnippetsFromTimeline(timeline, recentHits, 'reading', winLabel, radius));
    }

    return { snippets, hitCount: totalHits };
}

function formatSnippetsWithinBudget(
    snippets: SourceTextSearchSnippet[],
    maxSnippets: number,
    maxChars: number,
): { kept: SourceTextSearchSnippet[]; formattedText: string } {
    const sorted = [...snippets].sort((a, b) => (b.matchedAt || 0) - (a.matchedAt || 0));
    const kept: SourceTextSearchSnippet[] = [];
    const blocks: string[] = [];
    let usedChars = 0;

    for (const snippet of sorted) {
        if (kept.length >= maxSnippets) break;
        const header = `【片段 ${kept.length + 1} · ${snippet.sourceLabel} · 命中时间 ${formatSourceSearchTime(snippet.matchedAt)}】`;
        const linesText = snippet.lines.map(line => {
            const mark = line.isMatch ? '★ ' : '  ';
            return `${mark}[${formatSourceSearchTime(line.timestamp)}] ${line.sender}: ${line.text}`;
        }).join('\n');
        const block = `${header}\n${linesText}`;

        if (kept.length > 0 && usedChars + block.length + 2 > maxChars) {
            break;
        }
        kept.push(snippet);
        blocks.push(block);
        usedChars += block.length + 2;
    }

    return { kept, formattedText: blocks.join('\n\n') };
}

export async function runSourceTextSearch(
    args: { query: string; scope?: SourceTextSearchScope },
    ctx: {
        charId: string;
        charName: string;
        userName: string;
        enabled: boolean;
        /** 排除此编号及之后的消息（当前上下文/水位线内的私聊与见面记录，避免重复命中）。 */
        excludeFromMessageId?: number;
        radius?: number;
        maxSnippets?: number;
        maxChars?: number;
        deps?: SourceTextSearchDeps;
    },
): Promise<SourceTextSearchResult> {
    const query = (args.query || '').trim();
    const scope: SourceTextSearchScope = args.scope ?? 'all';
    if (!ctx.enabled) {
        return { ok: false, query, scope, hitCount: 0, snippets: [], formattedText: '', reason: 'disabled' };
    }
    if (!query) {
        return { ok: false, query, scope, hitCount: 0, snippets: [], formattedText: '', reason: 'empty_query' };
    }

    const names: ChatMessageNames = { char: ctx.charName || '角色', user: ctx.userName || '用户' };
    const radius = ctx.radius ?? DEFAULT_SOURCE_TEXT_CONTEXT_RADIUS;
    const maxSnippets = ctx.maxSnippets ?? DEFAULT_SOURCE_TEXT_MAX_SNIPPETS;
    const maxChars = ctx.maxChars ?? DEFAULT_SOURCE_TEXT_MAX_CHARS;
    const deps = ctx.deps ?? {};

    const includeChat = scope === 'all' || scope === 'chat';
    const includeDate = scope === 'all' || scope === 'date';
    const includeReading = scope === 'all' || scope === 'reading';

    try {
        const tasks: Array<Promise<{ snippets: SourceTextSearchSnippet[]; hitCount: number }>> = [];
        if (includeChat) tasks.push(searchPrivateChatSource(ctx.charId, query, names, radius, maxSnippets, ctx.excludeFromMessageId, deps));
        if (includeDate) tasks.push(searchDateSource(ctx.charId, query, names, radius, maxSnippets, ctx.excludeFromMessageId, deps));
        if (includeReading) tasks.push(searchReadingRoomSource(ctx.charId, query, names, radius, maxSnippets, deps));

        const parts = await Promise.all(tasks);
        const allSnippets = parts.flatMap(p => p.snippets);
        const totalHitCount = parts.reduce((sum, p) => sum + p.hitCount, 0);

        if (allSnippets.length === 0) {
            return {
                ok: false,
                query,
                scope,
                hitCount: 0,
                snippets: [],
                formattedText: '',
                reason: 'no_results',
            };
        }

        const { kept, formattedText } = formatSnippetsWithinBudget(allSnippets, maxSnippets, maxChars);
        return {
            ok: true,
            query,
            scope,
            hitCount: totalHitCount,
            snippets: kept,
            formattedText,
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[SourceTextSearch] 翻找历史原文失败', { charId: ctx.charId, scope }, error);
        return {
            ok: false,
            query,
            scope,
            hitCount: 0,
            snippets: [],
            formattedText: '',
            reason: 'error',
            message,
        };
    }
}

export function formatSourceTextSearchFeedback(input: {
    result: SourceTextSearchResult;
    remainingCalls: number;
    maxCalls: number;
}): string {
    const { result, remainingCalls, maxCalls } = input;
    const scopeLabel = formatSourceScopeLabel(result.scope);
    const quotaGuide = remainingCalls <= 0
        ? `本轮翻找原文次数已用完（上限 ${maxCalls} 次），严禁再输出 [[SEARCH_HISTORY:...]]，请直接自然回复用户。`
        : `如果已经足够回答，请直接自然回复；如果确实没找到需要换更短或更相近的词再试，本轮最多还可再搜 ${remainingCalls} 次（不要重复搜同一个词）。`;

    if (result.ok) {
        return `[系统: 你在${scopeLabel}中搜索了「${result.query}」，共找到 ${result.hitCount} 处匹配，以下为最相关的 ${result.snippets.length} 段原文（带 ★ 为命中句，附带前后上下文）：]\n\n${result.formattedText}\n\n[系统: 请结合这些原文细节自然地回复用户，不要照搬系统格式或露出标签。${quotaGuide}]`;
    }

    if (result.reason === 'error') {
        return `[系统: 读取本机历史原文时出现故障，未能完成本次翻找。不要谎称自己翻过了，请直接回应用户。${quotaGuide}]`;
    }

    return `[系统: 你在${scopeLabel}（当前上下文之外的历史记录）中搜索了「${result.query}」，没有找到匹配的更早原文记录（近期对话已在当前上下文中，请直接查看或自然回应，不要凭空编造没找到的旧事）。${quotaGuide}]`;
}

export function formatSourceSearchPillSummary(entries?: SourceTextSearchTraceEntry[] | null): string {
    if (!Array.isArray(entries) || entries.length === 0) return '';
    const queries = entries.map(e => `「${e.query}」`).filter(Boolean);
    const totalSnippets = entries.reduce((sum, e) => sum + (e.snippets?.length || 0), 0);
    const queryPreview = queries.length <= 2
        ? queries.join('、')
        : `${queries.slice(0, 2).join('、')} 等 ${queries.length} 次`;
    if (totalSnippets > 0) {
        return `翻找了原文 · ${queryPreview}（找到 ${totalSnippets} 段）`;
    }
    return `翻找了原文 · ${queryPreview}（未找到）`;
}
