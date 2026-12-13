/**
 * 聊天表情包栏 · 颜文字本地存储与纯逻辑。
 *
 * 存在 localStorage（`sullyos_kaomoji_v1`），私聊和群聊共用同一份。
 * 不进整机备份清单，面板内提供「复制全部」与多行批量粘贴以便迁移。
 */

export const KAOMOJI_STORAGE_KEY = 'sullyos_kaomoji_v1';

/** 单条颜文字长度上限，防止误粘贴整段文章把面板撑坏。 */
export const MAX_KAOMOJI_LENGTH = 80;

/** 首次打开时的默认打底颜文字，用户可任意增删。 */
export const DEFAULT_KAOMOJIS: readonly string[] = [
    '(｡•ᴗ•｡)♡',
    '(つ´ω`)つ',
    '(*˘︶˘*).｡.:*♡',
    '(⁄ ⁄•⁄ω⁄•⁄ ⁄)',
    '(๑•̀ㅂ•́)و✧',
    '(｡･ω･｡)ﾉ♡',
    '(´･ω･`)',
    '(╥﹏╥)',
    '(ノへ￣、)',
    '(╬▔皿▔)╯',
    '(｡ŏ_ŏ)',
    '(・∀・)',
    '( ˘ ³˘)♥',
    '٩(˃̶͈̀௰˂̶͈́)و',
    '(◍•ᴗ•◍)',
    '(๑´ㅂ`๑)',
    '╮(╯▽╰)╭',
    '(⊙_⊙)?',
    '(ฅ´ω`ฅ)',
    '(*ฅ́˘ฅ̀*)♡',
    'ʕ•ᴥ•ʔ',
    '(づ｡◕‿‿◕｡)づ',
    '☆*:.｡.o(≧▽≦)o.｡.:*☆',
    '(｡•́︿•̀｡)',
];

/** 解析多行批量输入：按行切分、去空白、限长、去重，保持输入顺序。 */
export function parseBulkKaomojiInput(raw: string): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
        const item = line.trim().slice(0, MAX_KAOMOJI_LENGTH);
        if (!item || seen.has(item)) continue;
        seen.add(item);
        result.push(item);
    }
    return result;
}

/** 读取本机颜文字列表。从未保存过时返回默认列表；已保存空数组时尊重用户的清空操作。 */
export function loadKaomojis(storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): string[] {
    if (!storage) return [...DEFAULT_KAOMOJIS];
    try {
        const raw = storage.getItem(KAOMOJI_STORAGE_KEY);
        if (raw === null) return [...DEFAULT_KAOMOJIS];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [...DEFAULT_KAOMOJIS];
        const seen = new Set<string>();
        const cleaned: string[] = [];
        for (const item of parsed) {
            if (typeof item !== 'string') continue;
            const trimmed = item.trim().slice(0, MAX_KAOMOJI_LENGTH);
            if (!trimmed || seen.has(trimmed)) continue;
            seen.add(trimmed);
            cleaned.push(trimmed);
        }
        return cleaned;
    } catch {
        return [...DEFAULT_KAOMOJIS];
    }
}

/** 保存颜文字列表到本机。 */
export function saveKaomojis(
    items: readonly string[],
    storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null,
): string[] {
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const item of items) {
        const trimmed = item.trim().slice(0, MAX_KAOMOJI_LENGTH);
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        cleaned.push(trimmed);
    }
    if (storage) {
        try {
            storage.setItem(KAOMOJI_STORAGE_KEY, JSON.stringify(cleaned));
        } catch {
            // 存储满或隐私模式不可写时不崩界面
        }
    }
    return cleaned;
}

/** 批量添加新颜文字到列表前面，自动去重。 */
export function addKaomojis(
    existing: readonly string[],
    rawInput: string,
): { next: string[]; addedCount: number; duplicateCount: number } {
    const candidates = parseBulkKaomojiInput(rawInput);
    const existingSet = new Set(existing);
    const fresh: string[] = [];
    let duplicateCount = 0;
    for (const item of candidates) {
        if (existingSet.has(item)) {
            duplicateCount += 1;
        } else {
            fresh.push(item);
        }
    }
    return {
        next: [...fresh, ...existing],
        addedCount: fresh.length,
        duplicateCount,
    };
}

/** 删除指定颜文字。 */
export function removeKaomoji(existing: readonly string[], target: string): string[] {
    return existing.filter(item => item !== target);
}

/** 点击使用后将常用颜文字置顶，不产生重复项。 */
export function promoteKaomoji(existing: readonly string[], target: string): string[] {
    if (!existing.includes(target)) return [...existing];
    if (existing[0] === target) return [...existing];
    return [target, ...existing.filter(item => item !== target)];
}

/** 补回默认颜文字（保留用户已有的自定义项，只补缺失的默认项）。 */
export function mergeDefaultKaomojis(existing: readonly string[]): string[] {
    const existingSet = new Set(existing);
    const missing = DEFAULT_KAOMOJIS.filter(item => !existingSet.has(item));
    return [...existing, ...missing];
}

/** 在输入框当前光标位置插入文本；无光标位置时追加到末尾。 */
export function insertTextAtCursor(
    current: string,
    snippet: string,
    selectionStart?: number | null,
    selectionEnd?: number | null,
): { nextValue: string; nextCaret: number } {
    const start = typeof selectionStart === 'number' && selectionStart >= 0
        ? Math.min(selectionStart, current.length)
        : current.length;
    const end = typeof selectionEnd === 'number' && selectionEnd >= start
        ? Math.min(selectionEnd, current.length)
        : start;
    const nextValue = current.slice(0, start) + snippet + current.slice(end);
    return { nextValue, nextCaret: start + snippet.length };
}
