// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CHAT_INPUT_HINTS_STORAGE_KEY,
    buildChatInputHintPrompt,
    clearChatInputHint,
    extractChatInputHint,
    isHintKindAllowedForMode,
    loadChatInputHint,
    resolveChatInputHintMode,
    saveChatInputHint,
    stripChatInputHintTags,
    subscribeChatInputHint,
} from './chatInputHint';
import { resolveChatInputHintCss } from './chatInputHintCss';
import { sanitizeForBubble, sanitizeForNotification } from './sanitize';
import { computeStreamPreviewBubbles } from './streamPreview';
import { stripSensitiveCardFields } from './characterCard';
import { privateLocalExcluded } from './userSpaceBackup';

describe('chatInputHint core', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('resolves character mode with safe default off', () => {
        expect(resolveChatInputHintMode(undefined)).toBe('off');
        expect(resolveChatInputHintMode({})).toBe('off');
        expect(resolveChatInputHintMode({ chatInputHintMode: 'note' })).toBe('note');
        expect(resolveChatInputHintMode({ chatInputHintMode: 'predict' })).toBe('predict');
        expect(resolveChatInputHintMode({ chatInputHintMode: 'both' })).toBe('both');
        expect(resolveChatInputHintMode({ chatInputHintMode: 'invalid' as any })).toBe('off');
    });

    it('builds prompts strictly matching selected mode', () => {
        expect(buildChatInputHintPrompt('off', '久')).toBe('');

        const notePrompt = buildChatInputHintPrompt('note', '久');
        expect(notePrompt).toContain('[[INPUT_NOTE:');
        expect(notePrompt).not.toContain('[[INPUT_PREDICT:');
        expect(notePrompt).toContain('吵架');

        const predictPrompt = buildChatInputHintPrompt('predict', '久');
        expect(predictPrompt).toContain('[[INPUT_PREDICT:');
        expect(predictPrompt).not.toContain('[[INPUT_NOTE:');

        const bothPrompt = buildChatInputHintPrompt('both', '久');
        expect(bothPrompt).toContain('[[INPUT_NOTE:');
        expect(bothPrompt).toContain('[[INPUT_PREDICT:');
    });

    it('extracts and strips note / predict tags cleanly with note priority in both mode', () => {
        const resNote = extractChatInputHint('随你便。\n[[INPUT_NOTE: 别真不理我]]', 'note');
        expect(resNote.cleanedText.trim()).toBe('随你便。');
        expect(resNote.hint?.kind).toBe('note');
        expect(resNote.hint?.text).toBe('别真不理我');

        const resPredict = extractChatInputHint('到家了吗？\n[[INPUT_PREDICT：刚进门]]', 'predict');
        expect(resPredict.cleanedText.trim()).toBe('到家了吗？');
        expect(resPredict.hint?.kind).toBe('predict');
        expect(resPredict.hint?.text).toBe('刚进门');

        // 两者同时出现时，note 优先，且两个标签都会被剥干净
        const resBoth = extractChatInputHint(
            '哼。\n[[INPUT_PREDICT: 别生气啦]]\n[[input_note: 哄我一下能怎样]]',
            'both',
        );
        expect(resBoth.cleanedText.trim()).toBe('哼。');
        expect(resBoth.hint?.kind).toBe('note');
        expect(resBoth.hint?.text).toBe('哄我一下能怎样');
    });

    it('strips disallowed tags and unclosed tail fragments without returning a hint', () => {
        const offRes = extractChatInputHint('晚安\n[[INPUT_NOTE: 梦里见]]', 'off');
        expect(offRes.cleanedText.trim()).toBe('晚安');
        expect(offRes.hint).toBeNull();

        const mismatchRes = extractChatInputHint('早呀\n[[INPUT_PREDICT: 早安]]', 'note');
        expect(mismatchRes.cleanedText.trim()).toBe('早呀');
        expect(mismatchRes.hint).toBeNull();

        const unclosed = stripChatInputHintTags('好好吃饭\n[[INPUT_NOTE: 别又吃泡面');
        expect(unclosed.trim()).toBe('好好吃饭');
    });

    it('integrates with sanitizeForBubble, sanitizeForNotification, and streamPreview', () => {
        const raw = '别闹了\n[[INPUT_NOTE: 其实没真生气]]\n[[INPUT_PREDICT: 那你笑一下]]';
        expect(sanitizeForBubble(raw).trim()).toBe('别闹了');
        expect(sanitizeForNotification(raw).trim()).toBe('别闹了');
        expect(computeStreamPreviewBubbles('别闹了\n[[INPUT_NOTE: 其实')).toEqual(['别闹了']);
        expect(computeStreamPreviewBubbles('别闹了\n[[INPUT_NOTE: 其实没真生气]]')).toEqual(['别闹了']);
    });

    it('persists per-character hints locally and notifies subscribers', () => {
        const listener = vi.fn();
        const unsub = subscribeChatInputHint(listener);

        saveChatInputHint('char-a', { kind: 'note', text: '快回我', updatedAt: 100 });
        saveChatInputHint('char-b', { kind: 'predict', text: '我忙完啦', updatedAt: 200 });

        expect(loadChatInputHint('char-a')?.text).toBe('快回我');
        expect(loadChatInputHint('char-b')?.text).toBe('我忙完啦');
        expect(listener).toHaveBeenCalledTimes(2);

        clearChatInputHint('char-a');
        expect(loadChatInputHint('char-a')).toBeNull();
        expect(loadChatInputHint('char-b')?.text).toBe('我忙完啦');
        expect(listener).toHaveBeenCalledTimes(3);

        unsub();
        expect(isHintKindAllowedForMode('note', 'both')).toBe(true);
        expect(isHintKindAllowedForMode('predict', 'note')).toBe(false);
    });

    it('strips chatInputHintMode on character card export and excludes ephemeral hints from backup', () => {
        const card = stripSensitiveCardFields({ id: 'c1', name: 'Test', chatInputHintMode: 'both' });
        expect(card).not.toHaveProperty('chatInputHintMode');
        expect(privateLocalExcluded(CHAT_INPUT_HINTS_STORAGE_KEY)).toBe(true);
    });
});

describe('resolveChatInputHintCss (whitebox override)', () => {
    it('scopes whitebox fake text pseudo-elements and placeholder-hiding rules to inactive state only', () => {
        const css = `
            .sully-chat-input-wrap::before { content: "想对他说点什么..."; color: #999; position: absolute; }
            .sully-chat-textarea::placeholder { color: transparent !important; opacity: 0 !important; }
            .sully-chat-input-wrap::after { content: ""; border: 1px solid pink; }
        `;
        const resolved = resolveChatInputHintCss(css);

        expect(resolved).toContain('.sully-chat-input-wrap:not([data-sully-input-hint])::before');
        expect(resolved).toContain('.sully-chat-textarea:not([data-sully-input-hint])::placeholder');
        // 空 content: "" 的纯视觉装饰不受影响
        expect(resolved).toContain('.sully-chat-input-wrap::after');
        expect(resolved).not.toContain('.sully-chat-input-wrap:not([data-sully-input-hint])::after');
    });

    it('preserves visible whitebox placeholder color and image-based pseudo decorations', () => {
        const css = `
            .sully-chat-textarea::placeholder { color: #d98ea5; font-size: 13px; }
            .sully-chat-input-wrap::before { content: url(data:image/svg+xml,<svg/>); }
        `;
        expect(resolveChatInputHintCss(css)).toBe(css);
    });

    it('handles :has(:placeholder-shown) text pseudo-elements and protects the fill button', () => {
        const css = `
            .sully-chat-input-wrap:has(.sully-chat-textarea:placeholder-shown)::before { content: "Say hi"; }
            .sully-chat-input-wrap button { opacity: 0; }
        `;
        const resolved = resolveChatInputHintCss(css);
        expect(resolved).toContain('.sully-chat-input-wrap:has(.sully-chat-textarea:placeholder-shown):not([data-sully-input-hint])::before');
        expect(resolved).toContain(':not(:where([data-sully-input-hint-fill], [data-sully-input-hint-fill] *))');
    });

    it('is idempotent and returns original CSS on parse error', () => {
        const css = '.sully-chat-input-wrap::before{content:"hi"}.sully-chat-textarea::placeholder{color:transparent}';
        const once = resolveChatInputHintCss(css);
        expect(resolveChatInputHintCss(once)).toBe(once);

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const broken = '.sully-chat-input-wrap::before{content:"hi"';
        expect(resolveChatInputHintCss(broken)).toBe(broken);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});
