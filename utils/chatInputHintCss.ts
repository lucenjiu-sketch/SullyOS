import { parse, type Declaration, type Rule } from 'postcss';
import { cssSelectorSubject, splitCssSelectors } from './cssRuleSelectors';

/**
 * 渲染期白框兼容：仅在私聊输入框当前显示「角色留小字 / 预判下一句」
 * （`[data-sully-input-hint]` 挂在 `.sully-chat-input-wrap` 与 `.sully-chat-textarea` 上）时：
 * 1. 让白框通过 `::before` / `::after` 写上去的文字占位符暂时让位（不动空 `content: ""` 或 `url(...)` 的纯装饰）；
 * 2. 让白框把原生 `::placeholder` 隐藏起来的规则暂时让位（不覆盖原本可见的自定义占位文字配色）；
 * 3. 保护「预判一键填入」小按钮（`[data-sully-input-hint-fill]`）不被宽泛的 `.sully-chat-input-wrap button` 规则藏掉或挤跑。
 *
 * 绝不回写用户保存/分享的白框 CSS；无小字、无预判时白框 100% 恢复原样。
 */

const FAST_SCOPE_RE = /(?:sully-chat-(?:input-wrap|textarea|inputbar|composer)|\btextarea\b)/i;
const FAST_TARGET_RE = /(?:::(?:placeholder|-webkit-input-placeholder|-moz-placeholder)|:-ms-input-placeholder|::?(?:before|after)|\bbutton\b)/i;
const PLACEHOLDER_PSEUDO_RE = /(::?(?:placeholder|-webkit-input-placeholder|-moz-placeholder)|:-ms-input-placeholder)\s*$/i;
const BEFORE_AFTER_PSEUDO_RE = /(::?(?:before|after))\s*$/i;
const INPUT_HINT_ATTR = 'data-sully-input-hint';
const HINT_NOT_SUFFIX = ':not([data-sully-input-hint])';
const FILL_BUTTON_EXCLUDE = ':not(:where([data-sully-input-hint-fill], [data-sully-input-hint-fill] *))';

const INPUT_SCOPE_RE = /\.sully-chat-(?:inputbar|input-wrap|composer)\b/;
const KNOWN_SPECIFIC_BUTTON_RE = /sully-chat-(?:emoji|voice|actions|send)-button|data-sully-input-hint-fill/;
const PLACEMENT_OR_VISIBILITY_RE = /^(?:display|visibility|opacity|position|inset(?:-.+)?|top|right|bottom|left|transform(?:-.+)?|translate|rotate|scale|grid(?:-.+)?|order|flex(?:-.+)?|(?:min-|max-)?(?:width|height)|margin(?:-.+)?|padding(?:-.+)?|overflow(?:-.+)?|clip(?:-path)?|pointer-events|content)$/;

function stripImportant(value: string): string {
    return value.replace(/!\s*important\s*$/i, '').trim();
}

function isZeroAlphaColor(rawValue: string): boolean {
    const val = stripImportant(rawValue).toLowerCase();
    if (val === 'transparent') return true;
    if (/^#[0-9a-f]{3}0$/i.test(val) || /^#[0-9a-f]{6}00$/i.test(val)) return true;
    const fnAlpha = /^(?:rgba?|hsla?)\([^)]*[,/]\s*([0-9.]+%?)\s*\)$/.exec(val);
    if (fnAlpha) {
        const num = parseFloat(fnAlpha[1]);
        if (!Number.isNaN(num) && num === 0) return true;
    }
    return false;
}

function isZeroNumber(rawValue: string): boolean {
    const val = stripImportant(rawValue).toLowerCase();
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:px|em|rem|%|vw|vh|cqw|cqh|pt)?$/.exec(val);
    if (!match) return false;
    return parseFloat(match[1]) === 0;
}

function isLargeNegativeIndent(rawValue: string): boolean {
    const val = stripImportant(rawValue).toLowerCase();
    const match = /^(-(?:\d+\.?\d*|\.\d+))(?:px|em|rem|%|vw|cqw)$/.exec(val);
    if (!match) return false;
    return parseFloat(match[1]) <= -100;
}

function ruleHidesPlaceholder(decls: Declaration[]): boolean {
    for (const decl of decls) {
        const prop = decl.prop.toLowerCase();
        const val = stripImportant(decl.value).toLowerCase();
        if ((prop === 'color' || prop === '-webkit-text-fill-color') && isZeroAlphaColor(val)) return true;
        if (prop === 'opacity' && isZeroNumber(val)) return true;
        if (prop === 'font-size' && isZeroNumber(val)) return true;
        if (prop === 'visibility' && (val === 'hidden' || val === 'collapse')) return true;
        if (prop === 'display' && val === 'none') return true;
        if (prop === 'text-indent' && isLargeNegativeIndent(val)) return true;
    }
    return false;
}

function ruleHasNonEmptyTextContent(decls: Declaration[]): boolean {
    let lastContent: string | null = null;
    for (const decl of decls) {
        if (decl.prop.toLowerCase() === 'content') {
            lastContent = stripImportant(decl.value);
        }
    }
    if (!lastContent) return false;
    const lowered = lastContent.toLowerCase();
    if (lowered === 'none' || lowered === 'normal' || lowered.includes('url(')) return false;

    const quotedStrings: string[] = [];
    const stringRe = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
    let match: RegExpExecArray | null;
    while ((match = stringRe.exec(lastContent)) !== null) {
        const inner = (match[1] ?? match[2] ?? '')
            // 仅把空格与不间断空格转义视为纯空白占位，保留真实文字与符号
            .replace(/\\(?:00a0|a0|0020|20)\s?/gi, ' ')
            .trim();
        if (inner) quotedStrings.push(inner);
    }
    return quotedStrings.length > 0;
}

function subjectSegment(selector: string): string {
    const idx = cssSelectorSubject(selector).pseudo;
    const beforePseudo = selector.slice(0, idx);
    let depth = 0;
    let lastCombinator = -1;
    for (let i = 0; i < beforePseudo.length; i++) {
        const ch = beforePseudo[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        else if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~' || ch === '\t' || ch === '\n')) {
            lastCombinator = i;
        }
    }
    return beforePseudo.slice(lastCombinator + 1).trim();
}

function ruleCanDisplaceOrHideButton(decls: Declaration[]): boolean {
    return decls.some(decl => {
        const prop = decl.prop.toLowerCase();
        return PLACEMENT_OR_VISIBILITY_RE.test(prop)
            || (/^(?:color|fill|stroke)$/.test(prop) && isZeroAlphaColor(decl.value));
    });
}

export function resolveChatInputHintCss(css: string): string {
    if (!css || !FAST_SCOPE_RE.test(css) || !FAST_TARGET_RE.test(css)) return css;
    try {
        const root = parse(css);
        let changed = false;
        const rules: Rule[] = [];
        root.walkRules(rule => { rules.push(rule); });

        for (const rule of rules) {
            const decls = rule.nodes.filter((n): n is Declaration => n.type === 'decl');
            if (decls.length === 0) continue;

            const hidesPh = ruleHidesPlaceholder(decls);
            const hasTextPseudo = ruleHasNonEmptyTextContent(decls);
            const mayHideButton = ruleCanDisplaceOrHideButton(decls);
            if (!hidesPh && !hasTextPseudo && !mayHideButton) continue;

            const selectors = splitCssSelectors(rule.selector).map(s => s.trim());
            let ruleChanged = false;

            const nextSelectors = selectors.map(selector => {
                if (!selector || selector.includes(INPUT_HINT_ATTR)) return selector;

                // 1) 白框把原生 ::placeholder 隐藏时，仅在无小字/无预判时生效
                if (hidesPh) {
                    const phMatch = PLACEHOLDER_PSEUDO_RE.exec(selector);
                    if (phMatch && /(?:sully-chat-(?:textarea|input-wrap|inputbar|composer)|\btextarea\b)/i.test(selector)) {
                        ruleChanged = true;
                        const insertAt = phMatch.index;
                        return selector.slice(0, insertAt) + HINT_NOT_SUFFIX + selector.slice(insertAt);
                    }
                }

                // 2) 白框在 .sully-chat-input-wrap / .sully-chat-textarea 上用 ::before / ::after 写文字时，有小字/预判时暂时让位
                if (hasTextPseudo) {
                    const pseudoMatch = BEFORE_AFTER_PSEUDO_RE.exec(selector);
                    if (pseudoMatch) {
                        const subject = subjectSegment(selector);
                        const targetsInputBox = /\.sully-chat-(?:input-wrap|textarea)\b/.test(subject)
                            || (/\btextarea\b/i.test(subject) && INPUT_SCOPE_RE.test(selector));
                        if (targetsInputBox) {
                            ruleChanged = true;
                            const insertAt = pseudoMatch.index;
                            return selector.slice(0, insertAt) + HINT_NOT_SUFFIX + selector.slice(insertAt);
                        }
                    }
                }

                // 3) 防止宽泛的 .sully-chat-input-wrap button 规则隐藏/挤跑预判「填入」按钮
                if (mayHideButton && INPUT_SCOPE_RE.test(selector) && !KNOWN_SPECIFIC_BUTTON_RE.test(selector)) {
                    const subject = subjectSegment(selector);
                    if (/\bbutton\b/i.test(subject)) {
                        ruleChanged = true;
                        const at = cssSelectorSubject(selector).pseudo;
                        return selector.slice(0, at) + FILL_BUTTON_EXCLUDE + selector.slice(at);
                    }
                }

                return selector;
            });

            if (ruleChanged) {
                rule.selector = nextSelectors.join(',\n');
                changed = true;
            }
        }

        return changed ? root.toString() : css;
    } catch (err) {
        console.warn('[chatInputHintCss] failed to parse whitebox CSS, falling back to original:', err);
        return css;
    }
}
