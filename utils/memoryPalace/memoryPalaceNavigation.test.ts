// @vitest-environment jsdom
import { settleTurns } from '../testSettle';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MemoryPalaceApp from '../../apps/MemoryPalaceApp';
import { LIBRARY_START_KEY, startsInLibrary, rememberLibraryStart } from './libraryStart';
import { appShortcutLaunch } from '../appShortcutLaunch';
import { AppID } from '../../types';
import { MemoryNodeDB } from './db';
import type { MemoryNode } from './types';
import type { LibraryProps } from '../../apps/memoryLibrary/actions';

let libraryProps: LibraryProps | undefined;
vi.mock('../../apps/memoryLibrary/Library', () => ({
    default: (props: LibraryProps) => {
        libraryProps = props;
        return React.createElement('button', { onClick: props.actions.exit }, '离开藏书室');
    },
}));

const closeApp = vi.fn();
const addToast = vi.fn();
const remoteConfig = { enabled: false, initialized: false, supabaseUrl: 'https://private-project.invalid', supabaseAnonKey: 'private-key' };
const { trackEvent } = vi.hoisted(() => ({ trackEvent: vi.fn() }));
vi.mock('../analytics', async importOriginal => ({ ...await importOriginal<typeof import('../analytics')>(), trackEvent }));
const mockChar = {
    id: 'char_nav_test',
    name: '阿泽',
    avatar: '',
    memoryPalaceEnabled: true,
    personalityStyle: 'narrative',
};

vi.mock('../../context/OSContext', () => ({
    useOS: () => ({
        activeCharacterId: mockChar.id,
        characters: [mockChar],
        updateCharacter: vi.fn(),
        setActiveCharacterId: vi.fn(),
        closeApp,
        apiPresets: [],
        userProfile: { name: '小夏' },
        memoryPalaceConfig: {
            embedding: { baseUrl: 'https://example.com/v1', apiKey: 'k', model: 'm', dimensions: 4 },
            lightLLM: { baseUrl: '', apiKey: '', model: '' },
            rerank: { enabled: false, baseUrl: '', apiKey: '', model: '', topN: 5 },
            relativeTimeAnnotations: false,
        },
        updateMemoryPalaceConfig: vi.fn(),
        remoteVectorConfig: remoteConfig,
        updateRemoteVectorConfig: vi.fn(),
        addToast,
        apiConfig: { baseUrl: '', apiKey: '', model: '' },
        characterGroups: [],
        groups: [],
        realtimeConfig: {},
    }),
}));

vi.mock('../../components/os/TokenImg', () => ({
    default: () => null,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function makeNode(id: string, content: string, createdAt: number, extra: Partial<MemoryNode> = {}): MemoryNode {
    return {
        id,
        charId: mockChar.id,
        content,
        room: 'bedroom',
        tags: ['旧标签'],
        importance: 7,
        mood: 'tender',
        embedded: true,
        createdAt,
        lastAccessedAt: createdAt,
        accessCount: 0,
        pinnedUntil: null,
        eventBoxId: null,
        ...extra,
    };
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function findClickableByText(text: string): HTMLElement {
    const all = Array.from(host.querySelectorAll<HTMLElement>('*'));
    const match = all.reverse().find(el => el.textContent?.trim() === text || el.textContent?.includes(text));
    if (!match) throw new Error(`Element not found for text: ${text}`);
    return match;
}

beforeEach(() => {
    localStorage.removeItem(LIBRARY_START_KEY);
    libraryProps = undefined;
    vi.clearAllMocks();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    remoteConfig.enabled = remoteConfig.initialized = false;
    vi.unstubAllGlobals();
});

describe('MemoryPalaceApp list scroll preservation and return sync', () => {
    it('肖像写入失败保留原错误和之前的裁切', async () => {
        const { DB } = await import('../db');
        const original = { x: .1, y: 0, zoom: 2 };
        await DB.saveLibraryPortrait(mockChar.id, 'mirror', original);
        const error = new Error('portrait write blocked');
        const write = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw error; });
        try {
            await expect(DB.saveLibraryPortrait(mockChar.id, 'mirror', { ...original, zoom: 3 })).rejects.toBe(error);
        } finally {
            write.mockRestore();
        }
        expect((await DB.getUserProfile())?.libraryPortraits?.[mockChar.id].mirror).toEqual(original);
    });

    it('从书架回桌面，普通启动直达书架，指定页面优先，失败回原版', async () => {
        const mount = async (key:string) => {
            libraryProps = undefined;
            await act(async () => { root.render(React.createElement(MemoryPalaceApp, { key })); });
        };
        await mount('first');
        expect(libraryProps).toBeUndefined();
        await act(async () => { host.querySelector<HTMLButtonElement>('[aria-label="进入私人藏书室"]')!.click(); });
        libraryProps!.actions.ready();
        await act(async () => { findClickableByText('离开藏书室').click(); });
        expect(closeApp).toHaveBeenCalledOnce();
        expect(startsInLibrary()).toBe(true);
        await mount('reopen');
        expect(libraryProps!.active).toBe(true);
        await act(async () => { root.render(null); });
        appShortcutLaunch.request({appId:AppID.MemoryPalace,entryId:'globalSettings'});
        await mount('shortcut');
        expect(libraryProps).toBeUndefined();
        expect(host.textContent).toContain('全局配置');
        await mount('normal');
        await act(async () => { libraryProps!.actions.failure('图形上下文'); });
        expect(startsInLibrary()).toBe(false);
        expect(host.querySelector('[aria-label="退出记忆宫殿"]')).not.toBeNull();
    });

    it('首页偏好不随备份迁移，存储失败记录原因', async () => {
        const { privateLocalExcluded } = await import('../userSpaceBackup');
        expect(privateLocalExcluded(LIBRARY_START_KEY)).toBe(true);
        const error = new Error('storage blocked');
        const warn = vi.spyOn(console,'warn').mockImplementation(()=>{});
        const read = vi.spyOn(Storage.prototype,'getItem').mockImplementationOnce(()=>{throw error;});
        const write = vi.spyOn(Storage.prototype,'setItem').mockImplementationOnce(()=>{throw error;});
        try {
            expect(startsInLibrary()).toBe(false);
            expect(rememberLibraryStart(true)).toBe(false);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('读取首页偏好'), LIBRARY_START_KEY, error);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('保存首页偏好'), LIBRARY_START_KEY, error);
        } finally { read.mockRestore(); write.mockRestore(); warn.mockRestore(); }
    });

    it('两处入口均可切回原版，期盼保存异常保留原始错误', async () => {
        const { AnticipationDB } = await import('./db');
        await act(async () => { root.render(React.createElement(MemoryPalaceApp)); });
        expect(libraryProps).toBeUndefined();
        const enter = () => host.querySelector<HTMLButtonElement>('[aria-label="进入私人藏书室"]')!.click();
        await act(async () => { enter(); });
        expect(libraryProps?.active).toBe(true);
        libraryProps!.actions.ready();
        await act(async () => { libraryProps!.actions.global(); });
        await act(async () => { findClickableByText('切回原版记忆宫殿').click(); });
        expect(startsInLibrary()).toBe(false);
        expect(host.querySelector('[aria-label="退出记忆宫殿"]')).not.toBeNull();
        await act(async () => { findClickableByText('阿泽').click(); });
        await act(async () => { enter(); });
        const error = new Error('write blocked');
        const wish = { id: 'nav_wish', charId: mockChar.id, content: '旧期盼', status: 'active' as const, createdAt: 1, anchoredAt: null, resolvedAt: null };
        const read = vi.spyOn(AnticipationDB, 'getById').mockResolvedValueOnce(wish);
        const save = vi.spyOn(AnticipationDB, 'save').mockRejectedValueOnce(error);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            await act(async () => {
                expect(await libraryProps!.actions.saveWish(wish, '新期盼')).toBe(false);
            });
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('保存期盼'), error);
        } finally {
            warn.mockRestore();
            read.mockRestore();
            save.mockRestore();
        }
        libraryProps!.actions.ready();
        await act(async () => { libraryProps!.actions.global(); });
        await act(async () => { findClickableByText('切回原版记忆宫殿').click(); });
        expect(startsInLibrary()).toBe(false);
        expect(host.querySelector('[data-mp-scroll-view="palace"]')).not.toBeNull();
    });

    it('藏书室直接写回原记忆，日期错误不覆盖原值', async () => {
        const node = makeNode('nav_edit', '书页', new Date(2026, 6, 15, 12).getTime());
        await MemoryNodeDB.saveMany([node]);
        await act(async () => { root.render(React.createElement(MemoryPalaceApp)); });
        await act(async () => { findClickableByText('阿泽').click(); });
        await act(async () => { host.querySelector<HTMLButtonElement>('[aria-label="进入私人藏书室"]')!.click(); });
        const draft = { content: node.content, mood: 'happy', tags: '夏天，海边, ', room: 'study' as const,
            importance: 8, date: {year:'2025',month:'',day:''} };
        const save = libraryProps!.actions.saveMemory;
        await expect(save(node,{...draft,date:{...draft.date,month:'13'}})).rejects.toThrow();
        expect((await MemoryNodeDB.getById(node.id))?.createdAt).toBe(node.createdAt);
        await act(async () => { await save(node,draft); });
        expect(await MemoryNodeDB.getById(node.id)).toMatchObject({
            content:node.content,room:'study',mood:'happy',importance:8,tags:['夏天','海边'],
            createdAt:new Date(2025, 6, 15, 12).getTime(),
        });
        expect(libraryProps!.active).toBe(true);
    });

    it('restores scrollTop and reflects edited metadata when returning from memory detail to all memories', async () => {
        const n1 = makeNode('nav_n1', '第一条夏夜散步记忆', new Date(2026, 6, 15, 12, 0).getTime());
        const n2 = makeNode('nav_n2', '第二条海边烟花记忆', new Date(2026, 6, 1, 12, 0).getTime());
        await MemoryNodeDB.saveMany([n1, n2]);

        await act(async () => {
            root.render(React.createElement(MemoryPalaceApp));
        });

        // 从角色选择进入阿泽的宫殿概览，再打开「查看全部记忆」
        await act(async () => {
            findClickableByText('阿泽').click();
        });
        await act(async () => {
            findClickableByText('查看全部记忆').click();
        });

        const allScroll = host.querySelector<HTMLDivElement>('[data-mp-scroll-view="all"]');
        expect(allScroll).not.toBeNull();
        allScroll!.scrollTop = 420;
        act(() => {
            allScroll!.dispatchEvent(new Event('scroll'));
        });

        // 点进第二条记忆详情，确认详情使用独立滚动容器且起始为 0
        await act(async () => {
            findClickableByText('第二条海边烟花记忆').click();
        });
        const detailScroll = host.querySelector<HTMLDivElement>('[data-mp-scroll-view="memory"]');
        expect(detailScroll).not.toBeNull();
        expect(detailScroll!.scrollTop).toBe(0);

        // 编辑标签并保存（不改正文，不触发 Embedding API）
        await act(async () => {
            findClickableByText('编辑').click();
        });
        const tagInput = host.querySelector<HTMLInputElement>('input[placeholder*="标签1"]')!;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(tagInput, '烟花, 纪念日');
            tagInput.dispatchEvent(new Event('input', { bubbles: true }));
            tagInput.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await act(async () => {
            findClickableByText('保存修改').click();
            await settleTurns(30);
        });
        expect(addToast).toHaveBeenCalledWith('记忆设置已保存', 'success');

        // 左上角返回「全部记忆」：滚动位置仍为 420，且新标签立即展示在列表中
        await act(async () => {
            host.querySelector<HTMLElement>('button[aria-label="返回全部记忆"]')!.click();
        });

        const restoredScroll = host.querySelector<HTMLDivElement>('[data-mp-scroll-view="all"]');
        expect(restoredScroll).not.toBeNull();
        expect(restoredScroll!.scrollTop).toBe(420);
        expect(host.textContent).toContain('纪念日');
    });

    it('returns to palace overview with preserved scroll when opening a sticky note from overview', async () => {
        const pinned = makeNode(
            'nav_pinned',
             '便利贴里的约定事项',
            new Date(2026, 10, 10, 12, 0).getTime(),
            { pinnedUntil: Date.now() + 7 * 24 * 3600 * 1000 },
        );
        await MemoryNodeDB.saveMany([pinned]);

        await act(async () => {
            root.render(React.createElement(MemoryPalaceApp));
        });
        await act(async () => {
            findClickableByText('阿泽').click();
        });

        const palaceScroll = host.querySelector<HTMLDivElement>('[data-mp-scroll-view="palace"]');
        expect(palaceScroll).not.toBeNull();
        palaceScroll!.scrollTop = 260;
        act(() => {
            palaceScroll!.dispatchEvent(new Event('scroll'));
        });

        await act(async () => {
            findClickableByText('便利贴里的约定事项').click();
        });

        expect(host.querySelector('button[aria-label="返回记忆宫殿"]')).not.toBeNull();
        await act(async () => {
            host.querySelector<HTMLElement>('button[aria-label="返回记忆宫殿"]')!.click();
        });

        const restoredPalace = host.querySelector<HTMLDivElement>('[data-mp-scroll-view="palace"]');
        expect(restoredPalace).not.toBeNull();
        expect(restoredPalace!.scrollTop).toBe(260);
        expect(host.textContent).toContain('阿泽 的记忆宫殿');
    });
});

it('远程设置保留上传进度、错误原因和未尝试数量，统计只发送固定结果', async () => {
    remoteConfig.enabled = remoteConfig.initialized = true;
    await MemoryNodeDB.saveVectorizedMany(Array.from({ length: 101 }, (_, index) => {
        const node = makeNode('upload-' + index, '隐私正文', 1000);
        return { node, vector: { memoryId: node.id, charId: node.charId, vector: [1, 0], dimensions: 2 } };
    }));
    let rejectPage!: (res: Response) => void;
    const pendingPage = new Promise<Response>(resolve => { rejectPage = resolve; });
    const http = vi.fn().mockResolvedValueOnce(new Response(null, { status: 201 })).mockReturnValueOnce(pendingPage);
    vi.stubGlobal('fetch', http);
    await act(async () => { root.render(React.createElement(MemoryPalaceApp)); });
    act(() => host.querySelector<HTMLElement>('[title="记忆宫殿全局配置（API 等）"]')!.click());
    act(() => findClickableByText('同步本地向量到远程').click());
    await act(async () => { await vi.waitFor(() => expect(http).toHaveBeenCalledTimes(2)); });
    expect(host.querySelector('[role="status"]')?.textContent).toContain('成功 50 · 失败 0 · 上传中 50 · 尚未尝试 1');
    await act(async () => {
        rejectPage(Response.json({ code: '42501', message: '隐私正文' }, { status: 403 }));
        await vi.waitFor(() => expect(addToast).toHaveBeenCalledWith(expect.stringContaining('同步结束'), 'error'));
    });
    const summary = host.querySelector('[role="status"]')?.textContent;
    expect(summary).toContain('成功 50 · 失败 50 · 尚未尝试 1');
    expect(summary).toContain('42501');
    expect(summary).toContain('读写权限');
    expect(trackEvent.mock.calls.filter(([name]) => name.includes('记忆向量'))).toEqual([
        ['同步记忆向量到云端'], ['记忆向量同步结果', { 结果: '部分完成' }],
    ]);
});
