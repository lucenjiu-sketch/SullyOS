import { describe, expect, it } from 'vitest';
import type { Message } from '../types';
import {
    collectLatestTurn, parseTurnTranslation, readTurnTranslation, stripTranslatableText,
    type TurnTranslationUnit,
} from './chatTurnTranslation';
import { buildChatOutputStylePrompt } from './chatOutputStylePrompt';
import {
    composeChatTranslationMode,
    isExternalTranslationStyle,
    isSelfTranslationStyle,
    isSubtitleTranslationStyle,
    normalizeChatTranslationStyle,
    splitChatTranslationMode,
} from './chatTranslationStyle';

function msg(id: number, role: Message['role'], content: string, type: Message['type'] = 'text'): Message {
    return { id, charId: 'c1', role, type, content, timestamp: id };
}

describe('stripTranslatableText', () => {
    it('剥掉功能命令，只留人话', () => {
        expect(stripTranslatableText('Hello there [[SEND_EMOJI: smile]]')).toBe('Hello there');
        expect(stripTranslatableText('[[QUOTE: 你说过的话]]Nice to see you')).toBe('Nice to see you');
    });

    it('语音标签去掉但保留台词', () => {
        expect(stripTranslatableText('<语音>I missed you</语音>')).toBe('I missed you');
    });

    it('双语模式残留只取原文那半边', () => {
        expect(stripTranslatableText('<翻译><原文>Good morning</原文><译文>早上好</译文></翻译>')).toBe('Good morning');
    });

    it('%%BILINGUAL%% 之后的译文不参与翻译', () => {
        expect(stripTranslatableText('How are you?%%BILINGUAL%%你好吗？')).toBe('How are you?');
    });

    it('HTML 卡片整块不翻', () => {
        expect(stripTranslatableText('look [html]<div>x</div>[/html] here')).toBe('look here');
    });

    it('只有命令、没有人话时返回空串', () => {
        expect(stripTranslatableText('[[SEND_EMOJI: wave]]')).toBe('');
    });
});

describe('collectLatestTurn', () => {
    const history = [
        msg(1, 'user', '早'),
        msg(2, 'assistant', 'Good morning'),
        msg(3, 'assistant', 'Did you sleep well?'),
        msg(4, 'user', '还行'),
        msg(5, 'assistant', 'Glad to hear that'),
        msg(6, 'assistant', 'Want some coffee?'),
    ];

    it('圈出锚点所在的那一整轮，遇到用户发言就停', () => {
        expect(collectLatestTurn(history, 6).map(u => u.id)).toEqual([5, 6]);
        expect(collectLatestTurn(history, 5).map(u => u.id)).toEqual([5, 6]);
    });

    it('锚点在更早的一轮时只圈那一轮，不跨过用户发言', () => {
        expect(collectLatestTurn(history, 2).map(u => u.id)).toEqual([2, 3]);
    });

    it('不传锚点时取最后一轮', () => {
        expect(collectLatestTurn(history).map(u => u.id)).toEqual([5, 6]);
    });

    it('锚点落在用户消息上时判定无可翻内容', () => {
        expect(collectLatestTurn(history, 4)).toEqual([]);
    });

    it('非文本消息与剥完为空的消息都被排除', () => {
        const withNoise = [
            msg(1, 'user', '看'),
            msg(2, 'assistant', 'Look at this', 'text'),
            msg(3, 'assistant', 'blobref:b_x', 'image'),
            msg(4, 'assistant', '[[SEND_EMOJI: wave]]', 'text'),
        ];
        expect(collectLatestTurn(withNoise, 2).map(u => u.id)).toEqual([2]);
    });
});

describe('parseTurnTranslation', () => {
    const units: TurnTranslationUnit[] = [
        { id: 101, source: 'Good morning' },
        { id: 102, source: 'Did you sleep well?' },
    ];

    it('按 id 把译文配回消息 id', () => {
        const result = parseTurnTranslation(units,
            '{"translations":[{"id":0,"text":"早上好"},{"id":1,"text":"睡得好吗？"}]}');
        expect(result.get(101)).toBe('早上好');
        expect(result.get(102)).toBe('睡得好吗？');
    });

    it('容忍 ```json 包裹', () => {
        const result = parseTurnTranslation(units,
            '```json\n{"translations":[{"id":0,"text":"早上好"},{"id":1,"text":"睡得好吗？"}]}\n```');
        expect(result.get(101)).toBe('早上好');
    });

    it('条数不对就整轮失败，绝不把译文配错气泡', () => {
        expect(() => parseTurnTranslation(units, '{"translations":[{"id":0,"text":"早上好"}]}')).toThrow();
    });

    it('id 重复或越界一律失败', () => {
        expect(() => parseTurnTranslation(units,
            '{"translations":[{"id":0,"text":"早上好"},{"id":0,"text":"又一句"}]}')).toThrow();
        expect(() => parseTurnTranslation(units,
            '{"translations":[{"id":0,"text":"早上好"},{"id":5,"text":"越界"}]}')).toThrow();
    });

    it('不是 JSON 时报可读的错，不静默返回空', () => {
        expect(() => parseTurnTranslation(units, '<html>502 Bad Gateway</html>')).toThrow();
    });
});

describe('readTurnTranslation', () => {
    it('正文快照一致才认这份译文', () => {
        const saved = { source: 'Good morning', text: '早上好' };
        expect(readTurnTranslation('Good morning', saved)).toBe('早上好');
        expect(readTurnTranslation('Good evening', saved)).toBeUndefined();
    });

    it('正文里的命令不影响匹配（存的是剥完的快照）', () => {
        const saved = { source: 'Good morning', text: '早上好' };
        expect(readTurnTranslation('Good morning [[SEND_EMOJI: sun]]', saved)).toBe('早上好');
    });

    it('没有译文或译文为空时返回 undefined', () => {
        expect(readTurnTranslation('Good morning', undefined)).toBeUndefined();
        expect(readTurnTranslation('Good morning', { source: 'Good morning', text: '  ' })).toBeUndefined();
    });
});

describe('外部 API 模式不给角色注入双语提示词', () => {
    const base = { charName: '陆珂', userName: '陆沫久' };

    it('selfTranslate 为 false 时双语指令完全不出现', () => {
        const { prompt, bilingualActive } = buildChatOutputStylePrompt({
            ...base,
            translationConfig: { enabled: true, sourceLang: 'English', targetLang: '中文', selfTranslate: false },
        });
        expect(bilingualActive).toBe(false);
        expect(prompt).not.toContain('双语输出模式');
        expect(prompt).not.toContain('<翻译>');
    });

    it('不传 selfTranslate 时行为不变（旧数据、角色自己输出双语）', () => {
        const { prompt, bilingualActive } = buildChatOutputStylePrompt({
            ...base,
            translationConfig: { enabled: true, sourceLang: 'English', targetLang: '中文' },
        });
        expect(bilingualActive).toBe(true);
        expect(prompt).toContain('双语输出模式');
    });

    it('selfTranslate 为 true 时照旧注入', () => {
        const { bilingualActive } = buildChatOutputStylePrompt({
            ...base,
            translationConfig: { enabled: true, sourceLang: 'English', targetLang: '中文', selfTranslate: true },
        });
        expect(bilingualActive).toBe(true);
    });
});

describe('外部 API 翻译三种显示样式与设置拆分', () => {
    it('normalizeChatTranslationStyle 保留外部 API 三种样式，非法值回退 bubble', () => {
        expect(normalizeChatTranslationStyle('external')).toBe('external');
        expect(normalizeChatTranslationStyle('external_bubble')).toBe('external_bubble');
        expect(normalizeChatTranslationStyle('external_collapsed')).toBe('external_collapsed');
        expect(normalizeChatTranslationStyle('subtitle')).toBe('subtitle');
        expect(normalizeChatTranslationStyle('bubble')).toBe('bubble');
        expect(normalizeChatTranslationStyle('unknown')).toBe('bubble');
    });

    it('外部 API 三种样式均不给角色注入双语提示词，且均归为外部翻译', () => {
        for (const style of ['external', 'external_bubble', 'external_collapsed'] as const) {
            expect(isSelfTranslationStyle(style)).toBe(false);
            expect(isExternalTranslationStyle(style)).toBe(true);
        }
        for (const style of ['bubble', 'subtitle'] as const) {
            expect(isSelfTranslationStyle(style)).toBe(true);
            expect(isExternalTranslationStyle(style)).toBe(false);
        }
    });

    it('仅外挂字幕样式开启字幕浮层（角色自带外挂字幕 & 外部 API 外挂字幕）', () => {
        expect(isSubtitleTranslationStyle('subtitle', true)).toBe(true);
        expect(isSubtitleTranslationStyle('subtitle', false)).toBe(false);
        expect(isSubtitleTranslationStyle('bubble', true)).toBe(false);
        expect(isSubtitleTranslationStyle('external', true)).toBe(true);
        expect(isSubtitleTranslationStyle('external', false)).toBe(true);
        expect(isSubtitleTranslationStyle('external_bubble', true)).toBe(false);
        expect(isSubtitleTranslationStyle('external_collapsed', true)).toBe(false);
    });

    it('翻译方式与译文显示两层拆分/组合一一对应，旧 external 对应外部 API + 外挂字幕', () => {
        expect(splitChatTranslationMode('collapsed')).toEqual({ external: false, display: 'collapsed' });
        expect(splitChatTranslationMode('bubble')).toEqual({ external: false, display: 'bubble' });
        expect(splitChatTranslationMode('subtitle')).toEqual({ external: false, display: 'subtitle' });
        expect(splitChatTranslationMode('external')).toEqual({ external: true, display: 'subtitle' });
        expect(splitChatTranslationMode('external_bubble')).toEqual({ external: true, display: 'bubble' });
        expect(splitChatTranslationMode('external_collapsed')).toEqual({ external: true, display: 'collapsed' });

        expect(composeChatTranslationMode(false, 'collapsed')).toBe('collapsed');
        expect(composeChatTranslationMode(false, 'bubble')).toBe('bubble');
        expect(composeChatTranslationMode(false, 'subtitle')).toBe('subtitle');
        expect(composeChatTranslationMode(true, 'subtitle')).toBe('external');
        expect(composeChatTranslationMode(true, 'bubble')).toBe('external_bubble');
        expect(composeChatTranslationMode(true, 'collapsed')).toBe('external_collapsed');
    });
});