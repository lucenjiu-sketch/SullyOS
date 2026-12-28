import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, Message } from '../types';
import type { ReadingDiscussionMessage, ReadingDiscussionWindow } from '../features/readingRoom/types';
import {
    buildSourceTextSearchPromptInstruction,
    extractSourceTextSearchCalls,
    formatSourceSearchPillSummary,
    formatSourceTextSearchFeedback,
    hasSourceTextSearchTag,
    isSourceTextSearchEnabled,
    parseSourceTextSearchArg,
    resolveSourceSearchExcludeFromId,
    resolveSourceTextSearchMaxCalls,
    runSourceTextSearch,
    stripDisabledSourceTextSearch,
    stripSourceTextSearchTags,
} from './sourceTextSearch';
import { cleanBubbleText } from './sanitize';
import { applyAssistantPostProcessing, type PostProcessCtx, type XhsCaches } from './applyAssistantPostProcessing';
import { DB } from './db';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MessageItem from '../components/chat/MessageItem';

const makeMsg = (
    id: number,
    role: 'user' | 'assistant' | 'system',
    content: string,
    timestamp: number,
    extra: Partial<Message> = {},
): Message => ({
    id,
    charId: 'c1',
    role,
    type: 'text',
    content,
    timestamp,
    ...extra,
});

describe('sourceTextSearch settings & tag parsing', () => {
    it('defaults to disabled and max calls = 2', () => {
        expect(isSourceTextSearchEnabled({} as CharacterProfile)).toBe(false);
        expect(isSourceTextSearchEnabled({ sourceTextSearchEnabled: false } as CharacterProfile)).toBe(false);
        expect(isSourceTextSearchEnabled({ sourceTextSearchEnabled: true } as CharacterProfile)).toBe(true);

        expect(resolveSourceTextSearchMaxCalls({} as CharacterProfile)).toBe(2);
        expect(resolveSourceTextSearchMaxCalls({ sourceTextSearchMaxCalls: 1 } as CharacterProfile)).toBe(1);
        expect(resolveSourceTextSearchMaxCalls({ sourceTextSearchMaxCalls: 3 } as CharacterProfile)).toBe(3);
        expect(resolveSourceTextSearchMaxCalls({ sourceTextSearchMaxCalls: 9 as any } as CharacterProfile)).toBe(2);
    });

    it('parses scope prefixes and plain queries', () => {
        expect(parseSourceTextSearchArg('橘猫')).toEqual({ scope: 'all', query: '橘猫' });
        expect(parseSourceTextSearchArg('私聊 | 橘猫')).toEqual({ scope: 'chat', query: '橘猫' });
        expect(parseSourceTextSearchArg('见面｜海边烟花')).toEqual({ scope: 'date', query: '海边烟花' });
        expect(parseSourceTextSearchArg('共读 | 小王子')).toEqual({ scope: 'reading', query: '小王子' });
        expect(parseSourceTextSearchArg('未知前缀 | 关键词')).toEqual({ scope: 'all', query: '未知前缀 | 关键词' });
    });

    it('extracts, detects, and strips SEARCH_HISTORY tags', () => {
        const raw = '等我想想。\n[[SEARCH_HISTORY: 私聊 | 橘猫]]\n[[SEARCH_HISTORY：共读 | 玫瑰]]';
        expect(hasSourceTextSearchTag(raw)).toBe(true);
        expect(extractSourceTextSearchCalls(raw)).toEqual([
            { raw: '[[SEARCH_HISTORY: 私聊 | 橘猫]]', scope: 'chat', query: '橘猫' },
            { raw: '[[SEARCH_HISTORY：共读 | 玫瑰]]', scope: 'reading', query: '玫瑰' },
        ]);
        expect(stripSourceTextSearchTags(raw)).toBe('等我想想。');
        expect(stripDisabledSourceTextSearch(raw, { sourceTextSearchEnabled: false } as CharacterProfile)).toBe('等我想想。');
        expect(stripDisabledSourceTextSearch(raw, { sourceTextSearchEnabled: true } as CharacterProfile)).toBe(raw);
        expect(cleanBubbleText(raw)).toBe('等我想想。');
    });

    it('mentions the configured max call limit in prompt instruction', () => {
        const prompt = buildSourceTextSearchPromptInstruction(3);
        expect(prompt).toContain('[[SEARCH_HISTORY: 关键词]]');
        expect(prompt).toContain('前后各 5 条');
        expect(prompt).toContain('最多可搜索 3 次');
    });
});

describe('runSourceTextSearch multi-source retrieval', () => {
    it('returns matched private chat message with 5 before and 5 after context lines and ignores hidden/date/system-log messages', async () => {
        const baseTs = new Date('2026-10-05T10:00:00Z').getTime();
        const messages: Message[] = [];
        for (let i = 1; i <= 15; i++) {
            const text = i === 8 ? '我昨天在楼下喂了那只肥橘猫，它一直蹭我裤脚' : `普通对话第 ${i} 条`;
            messages.push(makeMsg(i, i % 2 === 1 ? 'user' : 'assistant', text, baseTs + i * 60_000));
        }
        // 混入一条系统日志和一条见面消息，确认私聊范围里不串进上下文
        messages.push(makeMsg(16, 'system', '橘猫系统日志', baseTs + 16 * 60_000));
        messages.push(makeMsg(17, 'user', '见面时的橘猫', baseTs + 17 * 60_000, { metadata: { source: 'date' } }));

        const result = await runSourceTextSearch(
            { query: '肥橘猫', scope: 'chat' },
            {
                charId: 'c1',
                charName: '阿九',
                userName: '久',
                enabled: true,
                deps: {
                    getMessageIdsByCharId: async () => messages.map(m => m.id),
                    getMessagesByIds: async (ids) => messages.filter(m => ids.includes(m.id)),
                },
            },
        );

        expect(result.ok).toBe(true);
        expect(result.hitCount).toBe(1);
        expect(result.snippets).toHaveLength(1);
        const snippet = result.snippets[0];
        expect(snippet.source).toBe('chat');
        expect(snippet.sourceLabel).toBe('私聊');
        // id 3..13 -> 5 before + 1 match + 5 after = 11 lines
        expect(snippet.lines).toHaveLength(11);
        expect(snippet.lines[0].text).toBe('普通对话第 3 条');
        expect(snippet.lines[5].isMatch).toBe(true);
        expect(snippet.lines[5].text).toContain('肥橘猫');
        expect(snippet.lines[10].text).toBe('普通对话第 13 条');
    });

    it('excludes messages at or after excludeFromMessageId (waterline/current context) from both hits and trailing context', async () => {
        const baseTs = new Date('2026-10-05T10:00:00Z').getTime();
        const messages: Message[] = [
            makeMsg(1, 'user', '更早的闲聊 1', baseTs + 1000),
            makeMsg(2, 'user', '很久以前说想养一只蓝猫', baseTs + 2000),
            makeMsg(3, 'assistant', '好呀我也喜欢', baseTs + 3000),
            // id >= 4 已在当前上下文/水位线内，哪怕正文包含蓝猫也绝不能命中或出现在后文里
            makeMsg(4, 'user', '水位线内提到的蓝猫', baseTs + 4000),
            makeMsg(5, 'user', '刚刚问你的：还记得蓝猫吗？', baseTs + 5000),
        ];

        expect(resolveSourceSearchExcludeFromId([messages[3], messages[4]])).toBe(4);

        const result = await runSourceTextSearch(
            { query: '蓝猫', scope: 'chat' },
            {
                charId: 'c1',
                charName: '阿九',
                userName: '久',
                enabled: true,
                excludeFromMessageId: 4,
                deps: {
                    getMessageIdsByCharId: async () => messages.map(m => m.id),
                    getMessagesByIds: async (ids) => messages.filter(m => ids.includes(m.id)),
                },
            },
        );

        expect(result.ok).toBe(true);
        expect(result.hitCount).toBe(1);
        expect(result.snippets).toHaveLength(1);
        expect(result.snippets[0].lines.map(l => l.text)).toEqual([
            '更早的闲聊 1',
            '很久以前说想养一只蓝猫',
            '好呀我也喜欢',
        ]);

        // 若搜索词只出现在当前上下文/水位线内，则更早历史返回 no_results
        const onlyInCurrent = await runSourceTextSearch(
            { query: '刚刚问你的', scope: 'chat' },
            {
                charId: 'c1',
                charName: '阿九',
                userName: '久',
                enabled: true,
                excludeFromMessageId: 4,
                deps: {
                    getMessageIdsByCharId: async () => messages.map(m => m.id),
                    getMessagesByIds: async (ids) => messages.filter(m => ids.includes(m.id)),
                },
            },
        );
        expect(onlyInCurrent.ok).toBe(false);
        expect(onlyInCurrent.reason).toBe('no_results');
    });

    it('merges overlapping ±5 windows when two hits are close together', async () => {
        const baseTs = new Date('2026-10-06T12:00:00Z').getTime();
        const messages: Message[] = Array.from({ length: 14 }, (_, idx) => {
            const id = idx + 1;
            const text = id === 6 || id === 8 ? `提到桂花糕的第 ${id} 句` : `闲聊 ${id}`;
            return makeMsg(id, id % 2 === 1 ? 'user' : 'assistant', text, baseTs + id * 60_000);
        });

        const result = await runSourceTextSearch(
            { query: '桂花糕', scope: 'chat' },
            {
                charId: 'c1',
                charName: '阿九',
                userName: '久',
                enabled: true,
                deps: {
                    getMessageIdsByCharId: async () => messages.map(m => m.id),
                    getMessagesByIds: async (ids) => messages.filter(m => ids.includes(m.id)),
                },
            },
        );

        expect(result.ok).toBe(true);
        expect(result.snippets).toHaveLength(1);
        const matchedLines = result.snippets[0].lines.filter(l => l.isMatch);
        expect(matchedLines).toHaveLength(2);
        // 6-5=1 through 8+5=13 -> 13 lines
        expect(result.snippets[0].lines).toHaveLength(13);
    });

    it('searches across private chat, date (respecting encounter boundaries), and reading room discussions together', async () => {
        const t1 = new Date('2026-09-01T10:00:00Z').getTime();
        const t2 = new Date('2026-09-10T20:00:00Z').getTime();
        const t3 = new Date('2026-09-20T15:00:00Z').getTime();

        const chatMsgs: Message[] = [
            makeMsg(1, 'user', '私聊里说好一起看海边灯塔', t1),
            makeMsg(2, 'assistant', '好呀，记住了', t1 + 60_000),
        ];
        const dateMsgs: Message[] = [
            makeMsg(101, 'user', '上一次见面完全无关', t2 - 86_400_000, { metadata: { source: 'date', dateEncounterId: 'enc-old' } }),
            makeMsg(102, 'user', '[立绘:微笑] 我们真的走到了海边灯塔下面', t2, { metadata: { source: 'date', dateEncounterId: 'enc-new' } }),
            makeMsg(103, 'assistant', '海风有点凉', t2 + 60_000, { metadata: { source: 'date', dateEncounterId: 'enc-new' } }),
        ];
        const readingWindows: ReadingDiscussionWindow[] = [
            { id: 'w1', charId: 'c1', name: '秋夜共读', createdAt: t3 - 1000, updatedAt: t3 + 1000 },
        ];
        const readingMsgs: ReadingDiscussionMessage[] = [
            {
                id: 'r1',
                windowId: 'w1',
                role: 'user',
                content: '这一段写得好安静',
                reference: { bookId: 'b1', bookTitle: '孤岛札记', chapterTitle: '第三章', quote: '远处海边灯塔亮了一整夜' },
                createdAt: t3,
            },
            {
                id: 'r2',
                windowId: 'w1',
                role: 'assistant',
                content: '让我想起那晚吹的海风',
                createdAt: t3 + 60_000,
            },
        ];

        const result = await runSourceTextSearch(
            { query: '海边灯塔', scope: 'all' },
            {
                charId: 'c1',
                charName: '阿九',
                userName: '久',
                enabled: true,
                deps: {
                    getMessageIdsByCharId: async () => chatMsgs.map(m => m.id),
                    getMessagesByIds: async (ids) => chatMsgs.filter(m => ids.includes(m.id)),
                    getRecentDateMessages: async (_charId, _limit, beforeId) => (beforeId ? [] : dateMsgs),
                    listReadingWindows: async () => readingWindows,
                    listReadingMessages: async () => readingMsgs,
                },
            },
        );

        expect(result.ok).toBe(true);
        expect(result.snippets.map(s => s.source)).toEqual(['reading', 'date', 'chat']);
        expect(result.snippets[0].sourceLabel).toBe('共读·秋夜共读');
        expect(result.snippets[0].lines[0].text).toContain('《孤岛札记》');
        // 见面不应跨 encounter 把 enc-old 带进 enc-new 的上下文里
        const dateSnippet = result.snippets.find(s => s.source === 'date')!;
        expect(dateSnippet.lines.some(l => l.text.includes('上一次见面完全无关'))).toBe(false);
        expect(dateSnippet.lines[0].text).toBe('我们真的走到了海边灯塔下面');
    });

    it('gracefully skips reading room errors with a warning and still returns chat results', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const chatMsgs = [makeMsg(1, 'user', '约好去吃烤肉', Date.now())];

        const result = await runSourceTextSearch(
            { query: '烤肉', scope: 'all' },
            {
                charId: 'c1',
                charName: '阿九',
                userName: '久',
                enabled: true,
                deps: {
                    getMessageIdsByCharId: async () => [1],
                    getMessagesByIds: async () => chatMsgs,
                    getRecentDateMessages: async () => [],
                    listReadingWindows: async () => { throw new Error('reading db unavailable'); },
                },
            },
        );

        expect(result.ok).toBe(true);
        expect(result.snippets).toHaveLength(1);
        expect(warnSpy).toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('formats feedback with hard stop notice when remainingCalls reaches 0 and pill summary cleanly', () => {
        const feedbackZero = formatSourceTextSearchFeedback({
            result: { ok: false, query: '蓝莓派', scope: 'all', hitCount: 0, snippets: [], formattedText: '', reason: 'no_results' },
            remainingCalls: 0,
            maxCalls: 2,
        });
        expect(feedbackZero).toContain('没有找到匹配的更早原文记录');
        expect(feedbackZero).toContain('严禁再输出 [[SEARCH_HISTORY:...]]');

        const feedbackLeft = formatSourceTextSearchFeedback({
            result: { ok: false, query: '蓝莓派', scope: 'chat', hitCount: 0, snippets: [], formattedText: '', reason: 'no_results' },
            remainingCalls: 1,
            maxCalls: 2,
        });
        expect(feedbackLeft).toContain('本轮最多还可再搜 1 次');

        expect(formatSourceSearchPillSummary([
            { query: '橘猫', scope: 'all', hitCount: 2, snippets: [{ source: 'chat', sourceLabel: '私聊', matchedAt: 1, lines: [] }], status: 'found' },
        ])).toBe('翻找了原文 · 「橘猫」（找到 1 段）');

        expect(formatSourceSearchPillSummary([
            { query: '蓝莓派', scope: 'all', hitCount: 0, snippets: [], status: 'not_found' },
        ])).toBe('翻找了原文 · 「蓝莓派」（未找到）');
    });
});

describe('applyAssistantPostProcessing & MessageItem integration', () => {
    const makePostCtx = (charId: string, overrides: Partial<CharacterProfile> = {}): PostProcessCtx => {
        const xhsCaches: XhsCaches = {
            xsecTokenCache: new Map(),
            noteTitleCache: new Map(),
            commentUserIdCache: new Map(),
            commentAuthorNameCache: new Map(),
            commentParentIdCache: new Map(),
        };
        return {
            char: { id: charId, name: '阿九', ...overrides } as CharacterProfile,
            userProfile: { name: '久' } as any,
            emojis: [],
            contextMsgs: [],
            fullMessages: [{ role: 'user', content: '你还记得我上次说最想吃什么甜品吗？' }],
            initialData: {},
            historyMsgCount: 1,
            xhsCaches,
            api: {
                baseUrl: 'http://localhost:0',
                headers: {},
                effectiveApi: { baseUrl: 'http://localhost:0', apiKey: '', model: 'test' },
            },
            hooks: {
                setMessages: vi.fn(),
                addToast: vi.fn(),
            },
        };
    };

    it('blocks and strips SEARCH_HISTORY when character toggle is off', async () => {
        const charId = `src-search-off-${Date.now()}`;
        const ctx = makePostCtx(charId, { sourceTextSearchEnabled: false });
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('should not fetch'));
        try {
            await applyAssistantPostProcessing('让我想想。[[SEARCH_HISTORY: 焦糖布丁]]', ctx);
            expect(fetchSpy).not.toHaveBeenCalled();
            const msgs = await DB.getRecentMessagesByCharId(charId, 20, true);
            expect(msgs.filter(m => m.role === 'assistant').map(m => m.content)).toEqual(['让我想想。']);
        } finally {
            fetchSpy.mockRestore();
        }
    }, 20000);

    it('executes search, feeds ±5 context, hard-caps at sourceTextSearchMaxCalls, and writes sourceSearchTrace to final bubble', async () => {
        const charId = `src-search-on-${Date.now()}`;
        const baseTs = Date.now() - 86_400_000;
        for (let i = 1; i <= 7; i++) {
            await DB.saveMessage({
                charId,
                role: i % 2 === 1 ? 'user' : 'assistant',
                type: 'text',
                content: i === 4 ? '其实我最喜欢巷口那家焦糖布丁' : `早先闲聊第 ${i} 条`,
                timestamp: baseTs + i * 1000,
            });
        }
        const currentUserMsgId = await DB.saveMessage({
            charId,
            role: 'user',
            type: 'text',
            content: '你还记得我之前提过的焦糖布丁吗？',
            timestamp: Date.now(),
        });

        const ctx = makePostCtx(charId, {
            sourceTextSearchEnabled: true,
            sourceTextSearchMaxCalls: 1,
            hideBeforeMessageId: 999_999, // 即使已被归档水位线盖过，仍应搜得到
        });
        ctx.contextMsgs = [{
            id: currentUserMsgId,
            charId,
            role: 'user',
            type: 'text',
            content: '你还记得我之前提过的焦糖布丁吗？',
            timestamp: Date.now(),
        }];

        let capturedRound2Body: any = null;
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
            capturedRound2Body = JSON.parse(String(init?.body || '{}'));
            return new Response(JSON.stringify({
                choices: [{
                    message: {
                        // 故意再输出一次 SEARCH_HISTORY，验证达到上限 1 后会被硬拦截且不触发第二次请求
                        content: '我想起来啦，你说过最喜欢巷口那家焦糖布丁！\n[[SEARCH_HISTORY: 再搜一次]]',
                    },
                }],
            }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            });
        });

        try {
            await applyAssistantPostProcessing('[[SEARCH_HISTORY: 焦糖布丁]]', ctx);
            expect(fetchSpy).toHaveBeenCalledTimes(1);

            const lastFeedbackMsg = capturedRound2Body?.messages?.[capturedRound2Body.messages.length - 1]?.content || '';
            expect(lastFeedbackMsg).toContain('巷口那家焦糖布丁');
            expect(lastFeedbackMsg).toContain('早先闲聊第 1 条');
            expect(lastFeedbackMsg).toContain('早先闲聊第 7 条');
            expect(lastFeedbackMsg).not.toContain('你还记得我之前提过的焦糖布丁吗');
            expect(lastFeedbackMsg).toContain('严禁再输出 [[SEARCH_HISTORY:...]]');

            const msgs = await DB.getRecentMessagesByCharId(charId, 30, true);
            const finalBubble = msgs[msgs.length - 1];
            expect(finalBubble.role).toBe('assistant');
            expect(finalBubble.content).toBe('我想起来啦，你说过最喜欢巷口那家焦糖布丁！');
            expect(finalBubble.metadata?.sourceSearchTrace).toHaveLength(1);
            expect(finalBubble.metadata?.sourceSearchTrace[0].query).toBe('焦糖布丁');
            expect(finalBubble.metadata?.sourceSearchTrace[0].snippets).toHaveLength(1);

            // 验证气泡下方渲染出可点击查看胶囊
            const html = renderToStaticMarkup(React.createElement(MessageItem, {
                msg: finalBubble,
                isFirstInGroup: true,
                isLastInGroup: true,
                activeTheme: { id: 't', name: 't', type: 'preset', user: { textColor: '#000', backgroundColor: '#fff', borderRadius: 12 }, ai: { textColor: '#000', backgroundColor: '#fff', borderRadius: 12 } },
                charAvatar: '',
                userAvatar: '',
                charName: '阿九',
                onLongPress: () => {},
                onReply: () => {},
                selectionMode: false,
                isSelected: false,
                onToggleSelect: () => {},
                sourceSearchTrace: finalBubble.metadata?.sourceSearchTrace,
            }));
            expect(html).toContain('翻找了原文');
            expect(html).toContain('焦糖布丁');
            expect(html).toContain('查看');
        } finally {
            fetchSpy.mockRestore();
        }
    }, 20000);
});
