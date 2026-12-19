import { describe, expect, it } from 'vitest';
import {
    buildResultSnippet,
    formatSearchDateText,
    normalizeSearchDisplayText,
    searchMessageIndices,
    splitSearchTerms,
    type ChatSearchItem,
} from './chatSearch';

describe('chatSearch', () => {
    it('normalizes display text cleanly without truncating long messages', () => {
        const longBody = '第一段内容\n' + '很长的正文'.repeat(400);
        const normalized = normalizeSearchDisplayText({
            type: 'text',
            content: `[color=#d94f4f]${longBody}[/color]`,
        });
        expect(normalized).toBe(longBody);
        expect(normalized.length).toBe(longBody.length);

        expect(normalizeSearchDisplayText({ type: 'image', content: 'blobref:b_123' })).toBe('[图片 / 附件]');
        expect(normalizeSearchDisplayText({ type: 'generated_image', content: 'prompt' })).toBe('[AI 生图]');
        expect(
            normalizeSearchDisplayText({
                type: 'text',
                content: '[[SEND_EMOJI: 抱抱]]<语音>晚安</语音>',
            }),
        ).toBe('[表情：抱抱]晚安');
    });

    it('matches keywords, multi-term queries, dates, and role filters newest-first', () => {
        const items: ChatSearchItem[] = [
            { id: 1, role: 'user', type: 'text', timestamp: 1, text: '今天去吃火锅啦', dateText: '2026-12-01 18:30' },
            { id: 2, role: 'assistant', type: 'text', timestamp: 2, text: '我也想吃火锅，生日那天再去吧', dateText: '2026-12-01 18:31' },
            { id: 3, role: 'user', type: 'text', timestamp: 3, text: '好呀，生日快乐', dateText: '2026-12-19 09:00' },
        ];

        // Newest-first indices
        expect(searchMessageIndices(items, '火锅', 'all')).toEqual([1, 0]);
        expect(searchMessageIndices(items, '火锅', 'user')).toEqual([0]);
        expect(searchMessageIndices(items, '火锅', 'assistant')).toEqual([1]);

        // Multi-term AND: date + keyword
        expect(searchMessageIndices(items, '2026-12-19 生日', 'all')).toEqual([2]);
        expect(searchMessageIndices(items, '2026-12-01 生日', 'all')).toEqual([1]);

        // Empty query returns empty
        expect(searchMessageIndices(items, '   ', 'all')).toEqual([]);
    });

    it('builds centered snippet around first matched term and formats date text', () => {
        const longText = `${'前缀文字'.repeat(30)}关键词在这里${'后缀文字'.repeat(30)}`;
        const snippet = buildResultSnippet(longText, splitSearchTerms('关键词'), 20);
        expect(snippet).toContain('关键词在这里');
        expect(snippet.startsWith('…')).toBe(true);
        expect(snippet.endsWith('…')).toBe(true);

        const ts = new Date(2026, 11, 19, 16, 5).getTime();
        expect(formatSearchDateText(ts)).toBe('2026-12-19 16:05');
    });
});
