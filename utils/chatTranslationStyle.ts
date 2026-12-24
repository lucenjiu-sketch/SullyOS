import { isSavedFontId } from './fontLibrary';
import { storageKeys } from './storageKeyList';
/**
 * `bubble` / `subtitle` 由角色自己输出双语（提示词注入 `<翻译>` 标签，译文混在正文里）。
 * `external` / `external_bubble` / `external_collapsed` 走外部 API 整轮翻译：
 * 角色照自己的语言说话，不注入任何双语提示词，由用户长按气泡调独立翻译 API 翻
 * （见 `chatTurnTranslation.ts`），三种后缀分别对应外挂字幕、气泡内同时展开、气泡内点击切换。
 */
export type ChatTranslationStyle = 'bubble' | 'subtitle' | 'external' | 'external_bubble' | 'external_collapsed';
export type ChatTranslationMode = 'collapsed' | ChatTranslationStyle;
export type ChatTranslationDisplay = 'collapsed' | 'bubble' | 'subtitle';

/** 译文是否由角色自己产出 —— 决定要不要给角色注入双语提示词。 */
export function isSelfTranslationStyle(style: ChatTranslationStyle): boolean {
    return style === 'bubble' || style === 'subtitle';
}

/** 译文是否走外部 API 整轮翻译。 */
export function isExternalTranslationStyle(style: ChatTranslationStyle): boolean {
    return !isSelfTranslationStyle(style);
}

/** 当前是否启用外挂字幕浮层（角色自带外挂字幕，或外部 API 外挂字幕）。 */
export function isSubtitleTranslationStyle(style: ChatTranslationStyle, expanded: boolean): boolean {
    return style === 'external' || (expanded && style === 'subtitle');
}

/** 把平铺的 mode 拆成「是否外部 API + 三种显示样式」两层，供设置界面使用。 */
export function splitChatTranslationMode(mode: ChatTranslationMode): { external: boolean; display: ChatTranslationDisplay } {
    if (mode === 'external') return { external: true, display: 'subtitle' };
    if (mode === 'external_bubble') return { external: true, display: 'bubble' };
    if (mode === 'external_collapsed') return { external: true, display: 'collapsed' };
    return { external: false, display: mode };
}

/** 把「是否外部 API + 三种显示样式」拼回持久化用的 mode。 */
export function composeChatTranslationMode(external: boolean, display: ChatTranslationDisplay): ChatTranslationMode {
    if (!external) return display;
    if (display === 'bubble') return 'external_bubble';
    if (display === 'collapsed') return 'external_collapsed';
    return 'external';
}

export const SUBTITLE_FONTS = {
    rounded: { label: '圆体', family: '"Sully Subtitle Rounded", ui-rounded, "PingFang SC", sans-serif' },
    system: { label: '系统黑体', family: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif' },
    serif: { label: '宋体', family: '"Noto Serif SC", "Songti SC", SimSun, serif' },
    app: { label: '跟随应用', family: '"CustomUserFont", system-ui, sans-serif' },
} as const;
export interface ChatSubtitleSettings {
    fontSize: number;
    color: string;
    outlineColor: string;
    font: keyof typeof SUBTITLE_FONTS | 'custom';
    fontId?: string;
}
export const DEFAULT_SUBTITLE_SETTINGS: ChatSubtitleSettings = { fontSize: 16, color: '#ffffff', outlineColor: '#111111', font: 'rounded' };
const SUBTITLE_KEY_PREFIX = 'chat_translate_subtitle_';
export function normalizeSubtitleSettings(value: unknown): ChatSubtitleSettings {
    const input = value as Partial<ChatSubtitleSettings> | null;
    const color = (value: unknown, fallback: string) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
    return {
        fontSize: typeof input?.fontSize === 'number' && Number.isFinite(input.fontSize) ? Math.max(12, Math.min(28, Math.round(input.fontSize))) : 16,
        color: color(input?.color, '#ffffff'), outlineColor: color(input?.outlineColor, '#111111'),
        font: input?.font === 'custom' && isSavedFontId(input.fontId) ? 'custom' : input?.font && Object.hasOwn(SUBTITLE_FONTS, input.font) ? input.font : 'rounded',
        ...(isSavedFontId(input?.fontId) ? { fontId: input.fontId } : {}),
    };
}
export function readSubtitleSettings(charId: string | null | undefined): ChatSubtitleSettings {
    try { return normalizeSubtitleSettings(JSON.parse(localStorage.getItem(SUBTITLE_KEY_PREFIX + charId) || 'null')); }
    catch { return { ...DEFAULT_SUBTITLE_SETTINGS }; }
}
export function saveSubtitleSettings(charId: string, value: ChatSubtitleSettings): void {
    localStorage.setItem(SUBTITLE_KEY_PREFIX + charId, JSON.stringify(normalizeSubtitleSettings(value)));
}
export function exportSubtitleSettings(): Record<string, ChatSubtitleSettings> {
    const result: Record<string, ChatSubtitleSettings> = Object.create(null);
    for (const key of storageKeys(localStorage)) {
        if (key?.startsWith(SUBTITLE_KEY_PREFIX) && key.length > SUBTITLE_KEY_PREFIX.length) {
            const id = key.slice(SUBTITLE_KEY_PREFIX.length);
            result[id] = readSubtitleSettings(id);
        }
    }
    return result;
}
export function importSubtitleSettings(value: unknown): void {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [id, settings] of Object.entries(value)) if (id) saveSubtitleSettings(id, normalizeSubtitleSettings(settings));
}

export function normalizeChatTranslationStyle(value: unknown): ChatTranslationStyle {
    return value === 'subtitle'
        || value === 'external'
        || value === 'external_bubble'
        || value === 'external_collapsed'
        ? value
        : 'bubble';
}

/** 「同时展开」或「外挂字幕」时为 true（与 ChatApp 的 chat_translate_expanded_ 同一个键）；「点击切换」为 false。 */
export function readChatTranslationExpanded(charId: string | null | undefined): boolean {
    try { return JSON.parse(localStorage.getItem(`chat_translate_expanded_${charId}`) || 'false') === true; }
    catch { return false; }
}

export function readChatTranslationStyle(charId: string | null | undefined): ChatTranslationStyle {
    try { return normalizeChatTranslationStyle(localStorage.getItem(`chat_translate_style_${charId}`)); }
    catch { return 'bubble'; }
}
