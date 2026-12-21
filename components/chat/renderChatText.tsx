import React from 'react';
import { parseColoredTextSegments } from '../../utils/coloredText';
import { hasCompleteSvgBlock, splitTextWithSvgBlocks } from '../../utils/svgPrompt';
import SvgCard from './SvgCard';

const ColoredTextSpan: React.FC<{ color: string; children: React.ReactNode }> = ({ color, children }) => {
    const setColorRef = React.useCallback(
        (el: HTMLSpanElement | null) => {
            // Inline !important beats community decoration rules like `.sully-bubble-user * { color: ... !important }`
            if (el) el.style.setProperty('color', color, 'important');
        },
        [color],
    );
    return (
        <span ref={setColorRef} data-sully-color={color} style={{ color }}>
            {children}
        </span>
    );
};

const renderColoredLeaf = (
    text: string,
    colorStack: (string | null)[],
    nextKey: () => number,
): React.ReactNode[] => {
    const segments = parseColoredTextSegments(text, colorStack);
    return segments.map((seg) =>
        seg.color
            ? <ColoredTextSpan key={nextKey()} color={seg.color}>{seg.text}</ColoredTextSpan>
            : seg.text,
    );
};

// --- Inline formatting parser: code → bold → italic → color → plain ---
const renderInline = (text: string, colorStack: (string | null)[] = []): React.ReactNode[] => {
    // Pre-clean: markdown links [text](url) → just text (preserve [color=...](text) so parentheticals right after a color tag aren't eaten)
    let cleaned = text.replace(/\[([^\]]+)\]\([^)]+\)/g, (full, label: string) =>
        /^\s*(?:color\s*[=\uFF1D:\uFF1A]|[/\uFF0F]\s*color\s*$)/i.test(label) ? full : label,
    );
    // Pre-clean: stray backticks
    cleaned = cleaned.replace(/``+/g, '').replace(/(^|\s)`(\s|$)/g, '$1$2');

    const nodes: React.ReactNode[] = [];
    let nodeKey = 0;
    const nextKey = () => nodeKey++;

    // Step 1: Split by inline code (`code`)
    const codeParts = cleaned.split(/(`[^`]+`)/g);
    for (const codePart of codeParts) {
        if (codePart.startsWith('`') && codePart.endsWith('`') && codePart.length > 2) {
            nodes.push(<code key={nextKey()} className="bg-black/10 px-1 py-0.5 rounded text-[13px] font-mono">{codePart.slice(1, -1)}</code>);
            continue;
        }
        // Step 2: Split by bold (**text**)
        const boldParts = codePart.split(/(\*\*[^*]+\*\*)/g);
        for (const boldPart of boldParts) {
            if (boldPart.startsWith('**') && boldPart.endsWith('**') && boldPart.length > 4) {
                nodes.push(<strong key={nextKey()} className="font-bold">{renderColoredLeaf(boldPart.slice(2, -2), colorStack, nextKey)}</strong>);
                continue;
            }
            // Strip orphaned ** that didn't form a valid bold pair
            const cleanedBold = boldPart.replace(/\*\*/g, '');
            // Step 3: Split by italic (*text*) — safe because ** already stripped
            const italicParts = cleanedBold.split(/(\*[^*]+\*)/g);
            for (const italicPart of italicParts) {
                if (italicPart.startsWith('*') && italicPart.endsWith('*') && italicPart.length > 2) {
                    nodes.push(<em key={nextKey()} className="italic opacity-80">{renderColoredLeaf(italicPart.slice(1, -1), colorStack, nextKey)}</em>);
                    continue;
                }
                // Strip orphaned * that didn't form a valid italic pair
                const cleanedItalic = italicPart.replace(/\*/g, '');
                if (cleanedItalic) nodes.push(...renderColoredLeaf(cleanedItalic, colorStack, nextKey));
            }
        }
    }
    return nodes;
};

// --- Enhanced Text Rendering (Markdown Lite) ---
const renderMarkdownLiteText = (text: string, keyPrefix = '') => {
    // 1. Split by Code Blocks (triple backtick)
    const parts = text.split(/(```[\s\S]*?```)/g);
    return parts.map((part, index) => {
        // Render Code Block
        if (part.startsWith('```') && part.endsWith('```')) {
            const codeContent = part.replace(/^```\w*\n?/, '').replace(/```$/, '');
            return (
                <pre key={`${keyPrefix}${index}`} className="bg-black/80 text-gray-100 p-3 rounded-lg text-xs font-mono overflow-x-auto my-2 whitespace-pre shadow-inner border border-white/10">
                    {codeContent}
                </pre>
            );
        }

        // Clean stray backtick artifacts from non-code text
        let cleanedPart = part
            .replace(/``+/g, '')
            .replace(/(^|\s)`(\s|$)/gm, '$1$2');

        // Share color stack across lines in the same text block so multi-line [color=...]...\n...[/color] works seamlessly.
        const colorStack: (string | null)[] = [];

        // Render Regular Text (split by newlines for paragraph spacing)
        return cleanedPart.split('\n').map((line, lineIdx) => {
            const key = `${keyPrefix}${index}-${lineIdx}`;

            // Quote Format "> text"
            if (line.trim().startsWith('>')) {
                const quoteText = line.trim().substring(1).trim();
                if (!quoteText) return null;
                return (
                    <div key={key} className="my-1 pl-2.5 border-l-[3px] border-current opacity-70 italic text-[13px]">
                        {renderInline(quoteText, colorStack)}
                    </div>
                );
            }

            // Markdown Header "# text" → render as bold text (strip the #)
            const headerMatch = line.match(/^#{1,6}\s+(.+)$/);
            if (headerMatch) {
                return <div key={key} className="min-h-[1.2em] font-bold">{renderInline(headerMatch[1], colorStack)}</div>;
            }

            return <div key={key} className="min-h-[1.2em]">{renderInline(line, colorStack)}</div>;
        });
    });
};

export const renderContent = (text: string) => {
    if (!hasCompleteSvgBlock(text)) {
        return renderMarkdownLiteText(text);
    }
    const segments = splitTextWithSvgBlocks(text);
    return segments.map((seg, idx) => {
        if (seg.kind === 'svg' && seg.svg) {
            return (
                <div key={`svg-${idx}`} className="my-1.5">
                    <SvgCard svg={seg.svg} title={seg.textPreview || undefined} />
                </div>
            );
        }
        return <React.Fragment key={`txt-${idx}`}>{renderMarkdownLiteText(seg.text, `s${idx}-`)}</React.Fragment>;
    });
};
