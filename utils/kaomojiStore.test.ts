import { describe, expect, it } from 'vitest';
import {
    addKaomojis,
    DEFAULT_KAOMOJIS,
    insertTextAtCursor,
    KAOMOJI_STORAGE_KEY,
    loadKaomojis,
    mergeDefaultKaomojis,
    parseBulkKaomojiInput,
    promoteKaomoji,
    removeKaomoji,
    saveKaomojis,
} from './kaomojiStore';

const memoryStorage = () => {
    const map = new Map<string, string>();
    return {
        getItem: (key: string) => map.get(key) ?? null,
        setItem: (key: string, value: string) => { map.set(key, value); },
    };
};

describe('颜文字存储与纯逻辑', () => {
    it('批量解析按行拆分、去空行并去重', () => {
        expect(parseBulkKaomojiInput(' (｡•ᴗ•｡)♡ \r\n\n(つ´ω`)つ\n(｡•ᴗ•｡)♡\n  ')).toEqual([
            '(｡•ᴗ•｡)♡',
            '(つ´ω`)つ',
        ]);
    });

    it('未保存过时加载默认列表，显式清空后保持空数组', () => {
        const storage = memoryStorage();
        expect(loadKaomojis(storage)).toEqual(DEFAULT_KAOMOJIS);
        saveKaomojis([], storage);
        expect(storage.getItem(KAOMOJI_STORAGE_KEY)).toBe('[]');
        expect(loadKaomojis(storage)).toEqual([]);
    });

    it('批量添加把新项插到最前并统计重复数', () => {
        const res = addKaomojis(['(｡•ᴗ•｡)♡', '(╥﹏╥)'], '(ฅ´ω`ฅ)\n(｡•ᴗ•｡)♡\nʕ•ᴥ•ʔ');
        expect(res.addedCount).toBe(2);
        expect(res.duplicateCount).toBe(1);
        expect(res.next).toEqual(['(ฅ´ω`ฅ)', 'ʕ•ᴥ•ʔ', '(｡•ᴗ•｡)♡', '(╥﹏╥)']);
    });

    it('删除、置顶与补回默认项正常工作', () => {
        const base = ['A', 'B', 'C'];
        expect(removeKaomoji(base, 'B')).toEqual(['A', 'C']);
        expect(promoteKaomoji(base, 'C')).toEqual(['C', 'A', 'B']);
        const merged = mergeDefaultKaomojis(['自定义(・ω・)', DEFAULT_KAOMOJIS[0]]);
        expect(merged[0]).toBe('自定义(・ω・)');
        expect(merged.length).toBe(DEFAULT_KAOMOJIS.length + 1);
    });

    it('insertTextAtCursor 支持在光标处插入、替换选区及末尾追加', () => {
        expect(insertTextAtCursor('早安呀', '(｡•ᴗ•｡)♡', 2, 2)).toEqual({
            nextValue: '早安(｡•ᴗ•｡)♡呀',
            nextCaret: 10,
        });
        expect(insertTextAtCursor('你好世界', '♡', 1, 3)).toEqual({
            nextValue: '你♡界',
            nextCaret: 2,
        });
        expect(insertTextAtCursor('晚安', 'ʕ•ᴥ•ʔ')).toEqual({
            nextValue: '晚安ʕ•ᴥ•ʔ',
            nextCaret: 7,
        });
    });
});
