import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { normalizeColorValue, parseColoredTextSegments, stripColoredTextTags } from './coloredText';
import { renderContent } from '../components/chat/renderChatText';
import { sanitizeForBubble, sanitizeForNotification, sanitizeIntoSegments } from './sanitize';
import { stripTranslatableText } from './chatTurnTranslation';

describe('coloredText', () => {
    it('normalizes valid hex and CSS named colors and rejects invalid values', () => {
        expect(normalizeColorValue('#D94F4F')).toBe('#d94f4f');
        expect(normalizeColorValue('#abc')).toBe('#abc');
        expect(normalizeColorValue('  RoyalBlue  ')).toBe('royalblue');
        expect(normalizeColorValue('red')).toBe('red');
        expect(normalizeColorValue('')).toBeNull();
        expect(normalizeColorValue('notacolor')).toBeNull();
        expect(normalizeColorValue('javascript:alert(1)')).toBeNull();
        expect(normalizeColorValue('#12345')).toBeNull();
        expect(normalizeColorValue('red; background:url(x)')).toBeNull();
    });

    it('parses multiple colors in a single sentence', () => {
        const segments = parseColoredTextSegments(
            '我今天[color=#d94f4f]超级开心[/color]，但也有点[color=#6b7280]小紧张[/color]。',
        );
        expect(segments).toEqual([
            { text: '我今天' },
            { text: '超级开心', color: '#d94f4f' },
            { text: '，但也有点' },
            { text: '小紧张', color: '#6b7280' },
            { text: '。' },
        ]);
    });

    it('tolerates uppercase, quotes, spaces, colons, and full-width punctuation', () => {
        const segments = parseColoredTextSegments(
            '［COLOR＝“#2f7d57”］绿字［／color］和[ color : red ]红字[ / color ]',
        );
        expect(segments).toEqual([
            { text: '绿字', color: '#2f7d57' },
            { text: '和' },
            { text: '红字', color: 'red' },
        ]);
    });

    it('handles nested colors, unclosed tags, stray closing tags, and invalid color values', () => {
        expect(parseColoredTextSegments('[color=red]A[color=blue]B[/color]C[/color]')).toEqual([
            { text: 'A', color: 'red' },
            { text: 'B', color: 'blue' },
            { text: 'C', color: 'red' },
        ]);

        // Unclosed tag still colors the rest without leaking markup
        expect(parseColoredTextSegments('前[color=#3b6fd8]后半句忘了闭合')).toEqual([
            { text: '前' },
            { text: '后半句忘了闭合', color: '#3b6fd8' },
        ]);

        // Stray closing tag is silently stripped
        expect(parseColoredTextSegments('普通文字[/color]继续')).toEqual([
            { text: '普通文字继续' },
        ]);

        // Invalid color strips tags and falls back to outer color (or plain)
        expect(parseColoredTextSegments('[color=red]外[color=bad]内[/color]外[/color]')).toEqual([
            { text: '外内外', color: 'red' },
        ]);
        expect(parseColoredTextSegments('前[color=bad]中[/color]后')).toEqual([
            { text: '前中后' },
        ]);
    });

    it('strips color tags cleanly while keeping inner text', () => {
        expect(
            stripColoredTextTags('我今天[color=#d94f4f]超级开心[/color]，［color＝blue］继续［/color］[/color]'),
        ).toBe('我今天超级开心，继续');
    });

    it('renders multiple inline colors, bold/italic combinations, parentheticals, and multi-line blocks in renderContent', () => {
        const multiColorHtml = renderToStaticMarkup(
            React.createElement(
                React.Fragment,
                null,
                renderContent('我今天[color=#d94f4f]超级开心[/color]，也有点[color=#6b7280]小紧张[/color]。'),
            ),
        );
        expect(multiColorHtml).toContain('data-sully-color="#d94f4f"');
        expect(multiColorHtml).toContain('style="color:#d94f4f"');
        expect(multiColorHtml).toContain('超级开心');
        expect(multiColorHtml).toContain('data-sully-color="#6b7280"');
        expect(multiColorHtml).toContain('小紧张');
        expect(multiColorHtml).not.toContain('[color=');

        // Bold wrapping color AND color wrapping bold
        const comboHtml = renderToStaticMarkup(
            React.createElement(
                React.Fragment,
                null,
                renderContent('**[color=#d94f4f]外粗内红[/color]**和[color=#2f7d57]**外绿内粗**[/color]'),
            ),
        );
        expect(comboHtml).toContain('<strong class="font-bold"><span data-sully-color="#d94f4f" style="color:#d94f4f">外粗内红</span></strong>');
        expect(comboHtml).toContain('<strong class="font-bold"><span data-sully-color="#2f7d57" style="color:#2f7d57">外绿内粗</span></strong>');

        // Parenthetical immediately after [color=...] is NOT eaten by markdown link regex
        const parenHtml = renderToStaticMarkup(
            React.createElement(React.Fragment, null, renderContent('[color=#6b7280](小声说)[/color]')),
        );
        expect(parenHtml).toContain('<span data-sully-color="#6b7280" style="color:#6b7280">(小声说)</span>');

        // Inline code and fenced code block stay literal
        const codeHtml = renderToStaticMarkup(
            React.createElement(React.Fragment, null, renderContent('写法：`[color=#d94f4f]示例[/color]`')),
        );
        expect(codeHtml).toContain('<code');
        expect(codeHtml).toContain('[color=#d94f4f]示例[/color]');
        expect(codeHtml).not.toContain('data-sully-color');

        // Multi-line color block carries color to second line
        const multiLineHtml = renderToStaticMarkup(
            React.createElement(React.Fragment, null, renderContent('[color=#3b6fd8]第一行\n第二行[/color]')),
        );
        expect(multiLineHtml).toContain('<span data-sully-color="#3b6fd8" style="color:#3b6fd8">第一行</span>');
        expect(multiLineHtml).toContain('<span data-sully-color="#3b6fd8" style="color:#3b6fd8">第二行</span>');
    });

    it('preserves color tags in bubble sanitize and strips them in notification banners and translation', () => {
        const sample = '你好[color=#d94f4f](小声)[/color]世界';
        expect(sanitizeForBubble(sample)).toBe(sample);
        expect(sanitizeForNotification(sample)).toBe('你好(小声)世界');

        const segments = sanitizeIntoSegments(sample);
        expect(segments).toHaveLength(1);
        expect(segments[0].raw).toBe(sample);
        expect(segments[0].sanitized).toBe('你好(小声)世界');

        expect(stripTranslatableText('我今天[color=#d94f4f]超级开心[/color]')).toBe('我今天超级开心');
    });
});
