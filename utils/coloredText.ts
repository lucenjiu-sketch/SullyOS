/**
 * 行内彩色文字解析与清洗工具 — 零依赖纯字符串处理。
 *
 * 规范写法：`[color=#d94f4f]文字[/color]`（也支持标准英文色名如 `red`、`royalblue`）。
 * 容错：大小写、全角方括号 `［］`、全角等号/冒号 `＝/:/：`、值两侧引号、标签内空格、全角斜杠 `／`。
 *
 * 气泡渲染经 `parseColoredTextSegments` 转成带颜色的片段；
 * 通知横幅、外部翻译、语音朗读、引用预览、复制等非气泡路径经 `stripColoredTextTags` 剥掉标记只留文字。
 */

export interface ColoredTextSegment {
    text: string;
    color?: string;
}

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** 标准 CSS 命名色白名单（拒绝任意非颜色字符串，避免注入无效样式） */
const CSS_NAMED_COLORS: ReadonlySet<string> = new Set([
    'aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure',
    'beige', 'bisque', 'black', 'blanchedalmond', 'blue', 'blueviolet', 'brown', 'burlywood',
    'cadetblue', 'chartreuse', 'chocolate', 'coral', 'cornflowerblue', 'cornsilk', 'crimson', 'cyan',
    'darkblue', 'darkcyan', 'darkgoldenrod', 'darkgray', 'darkgreen', 'darkgrey', 'darkkhaki',
    'darkmagenta', 'darkolivegreen', 'darkorange', 'darkorchid', 'darkred', 'darksalmon',
    'darkseagreen', 'darkslateblue', 'darkslategray', 'darkslategrey', 'darkturquoise', 'darkviolet',
    'deeppink', 'deepskyblue', 'dimgray', 'dimgrey', 'dodgerblue',
    'firebrick', 'floralwhite', 'forestgreen', 'fuchsia',
    'gainsboro', 'ghostwhite', 'gold', 'goldenrod', 'gray', 'green', 'greenyellow', 'grey',
    'honeydew', 'hotpink',
    'indianred', 'indigo', 'ivory',
    'khaki',
    'lavender', 'lavenderblush', 'lawngreen', 'lemonchiffon', 'lightblue', 'lightcoral', 'lightcyan',
    'lightgoldenrodyellow', 'lightgray', 'lightgreen', 'lightgrey', 'lightpink', 'lightsalmon',
    'lightseagreen', 'lightskyblue', 'lightslategray', 'lightslategrey', 'lightsteelblue', 'lightyellow',
    'lime', 'limegreen', 'linen',
    'magenta', 'maroon', 'mediumaquamarine', 'mediumblue', 'mediumorchid', 'mediumpurple',
    'mediumseagreen', 'mediumslateblue', 'mediumspringgreen', 'mediumturquoise', 'mediumvioletred',
    'midnightblue', 'mintcream', 'mistyrose', 'moccasin',
    'navajowhite', 'navy',
    'oldlace', 'olive', 'olivedrab', 'orange', 'orangered', 'orchid',
    'palegoldenrod', 'palegreen', 'paleturquoise', 'palevioletred', 'papayawhip', 'peachpuff',
    'peru', 'pink', 'plum', 'powderblue', 'purple',
    'rebeccapurple', 'red', 'rosybrown', 'royalblue',
    'saddlebrown', 'salmon', 'sandybrown', 'seagreen', 'seashell', 'sienna', 'silver', 'skyblue',
    'slateblue', 'slategray', 'slategrey', 'snow', 'springgreen', 'steelblue',
    'tan', 'teal', 'thistle', 'tomato', 'turquoise',
    'violet',
    'wheat', 'white', 'whitesmoke',
    'yellow', 'yellowgreen',
]);

/**
 * 匹配开标签 `[color=...]`（捕获组 1 为色值）或闭标签 `[/color]`。
 * 不跨换行匹配，避免未闭合括号把整段正文吞掉。
 */
const COLOR_TAG_TOKEN_RE =
    /[\[\uFF3B]\s*(?:color\s*[=\uFF1D:\uFF1A]\s*["'\u201C\u201D\u2018\u2019]?\s*([^\]\uFF3D"'\u201C\u201D\u2018\u2019\r\n]+?)\s*["'\u201C\u201D\u2018\u2019]?|[/\uFF0F]\s*color)\s*[\]\uFF3D]/gi;

export function normalizeColorValue(raw: string): string | null {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) return null;
    if (HEX_COLOR_RE.test(trimmed)) return trimmed.toLowerCase();
    const lower = trimmed.toLowerCase();
    if (CSS_NAMED_COLORS.has(lower)) return lower;
    return null;
}

function resolveActiveColor(stack: (string | null)[]): string | undefined {
    for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i]) return stack[i]!;
    }
    return undefined;
}

/**
 * 把包含 `[color=...]...[/color]` 的文本拆成带颜色属性的片段数组。
 *
 * 可传入共享 `colorStack`，支持跨行、跨粗斜体嵌套以及多层颜色嵌套：
 * - 未闭合的 `[color=...]` 会继续作用于后续文字，不泄露原始标记；
 * - 多余的 `[/color]` 会被静默忽略；
 * - 非法色值（如 `[color=bad]`）只剥掉标签，保留内部文字为原色（或外层颜色）。
 */
export function parseColoredTextSegments(
    text: string,
    colorStack: (string | null)[] = [],
): ColoredTextSegment[] {
    if (!text) return [];

    const hasTagBracket = text.includes('[') || text.includes('\uFF3B');
    if (!hasTagBracket) {
        const active = resolveActiveColor(colorStack);
        return active ? [{ text, color: active }] : [{ text }];
    }

    const segments: ColoredTextSegment[] = [];
    const pushText = (chunk: string) => {
        if (!chunk) return;
        const active = resolveActiveColor(colorStack);
        const last = segments[segments.length - 1];
        if (last && last.color === active) {
            last.text += chunk;
        } else if (active) {
            segments.push({ text: chunk, color: active });
        } else {
            segments.push({ text: chunk });
        }
    };

    COLOR_TAG_TOKEN_RE.lastIndex = 0;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = COLOR_TAG_TOKEN_RE.exec(text)) !== null) {
        if (match.index > lastIndex) {
            pushText(text.slice(lastIndex, match.index));
        }

        const rawColor = match[1];
        if (rawColor !== undefined) {
            // 开标签：合法色值入栈，非法色值入 null 占位，确保后续配对的 [/color] 只弹出这一层
            colorStack.push(normalizeColorValue(rawColor));
        } else if (colorStack.length > 0) {
            // 闭标签：弹出最近一层
            colorStack.pop();
        }

        lastIndex = COLOR_TAG_TOKEN_RE.lastIndex;
    }

    if (lastIndex < text.length) {
        pushText(text.slice(lastIndex));
    }

    return segments;
}

/**
 * 剥掉所有 `[color=...]` 与 `[/color]` 标记，保留内部文字。
 * 用于通知横幅、外部翻译、语音朗读、引用预览、复制等纯文本场景。
 */
export function stripColoredTextTags(text: string): string {
    if (!text) return '';
    if (!text.includes('[') && !text.includes('\uFF3B')) return text;
    return text.replace(COLOR_TAG_TOKEN_RE, '');
}
