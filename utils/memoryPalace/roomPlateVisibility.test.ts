import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, UserProfile } from '../../types';
import { stripSensitiveCardFields } from '../characterCard';
import { buildSARLongTermContext } from '../vrWorld/sarSimulation';
import { RoomPlateDB } from './db';
import { injectMemoryPalace } from './pipeline';
import { buildRoomPlatesInjection, formatRoomPlatesSection } from './roomPlates';
import {
    filterVisibleRoomPlates,
    getVisiblePlateRooms,
    isRoomPlateVisibleToModel,
    resolveRoomPlateVisibility,
    toggleRoomPlateVisibility,
} from './roomPlateVisibility';
import { palaceRecallInputKey } from './smartContext';
import type { PlateEntry, PlateRoom, RoomPlate } from './types';

const NOW = 1_700_000_000_000;

function makeEntry(id: string, text: string): PlateEntry {
    return { id, text, firstLearnedAt: NOW, updatedAt: NOW, sourceCount: 1 };
}

function makePlate(room: PlateRoom, texts: string[], charId = 'c1'): RoomPlate {
    return {
        id: `${charId}:${room}`,
        charId,
        room,
        entries: texts.map((t, i) => makeEntry(`pe_${room}_${i}`, t)),
        updatedAt: NOW,
        version: 1,
    };
}

describe('roomPlateVisibility — 底色认知模块发送开关', () => {
    it('缺省或旧角色数据默认 4 块门牌全部发给模型', () => {
        expect(resolveRoomPlateVisibility(undefined)).toEqual({
            user_room: true,
            self_room: true,
            bedroom: true,
            study: true,
        });
        expect(resolveRoomPlateVisibility(null)).toEqual({
            user_room: true,
            self_room: true,
            bedroom: true,
            study: true,
        });
        expect(resolveRoomPlateVisibility({ self_room: false })).toEqual({
            user_room: true,
            self_room: false,
            bedroom: true,
            study: true,
        });
        expect(getVisiblePlateRooms(undefined)).toEqual(['user_room', 'self_room', 'bedroom', 'study']);
    });

    it('toggleRoomPlateVisibility 只切换目标房间，不改动其余房间', () => {
        const step1 = toggleRoomPlateVisibility(undefined, 'self_room', false);
        expect(step1).toEqual({ user_room: true, self_room: false, bedroom: true, study: true });
        const step2 = toggleRoomPlateVisibility(step1, 'study', false);
        expect(step2).toEqual({ user_room: true, self_room: false, bedroom: true, study: false });
        const step3 = toggleRoomPlateVisibility(step2, 'bedroom', false);
        expect(step3).toEqual({ user_room: true, self_room: false, bedroom: false, study: false });
        expect(getVisiblePlateRooms(step3)).toEqual(['user_room']);
    });

    it('formatRoomPlatesSection：仅开 user_room 时，模型只能看见关于用户的门牌', () => {
        const allPlates: RoomPlate[] = [
            makePlate('user_room', ['对猫毛过敏']),
            makePlate('self_room', ['习惯把情绪藏在玩笑后面']),
            makePlate('bedroom', ['深夜总会一起听雨声']),
            makePlate('study', ['正在研究胶片摄影']),
        ];

        const userOnly = formatRoomPlatesSection(allPlates, '久', {
            user_room: true,
            self_room: false,
            bedroom: false,
            study: false,
        });

        expect(userOnly).toContain('底色认知');
        expect(userOnly).toContain('关于久');
        expect(userOnly).toContain('- 对猫毛过敏');
        expect(userOnly).not.toContain('我是谁');
        expect(userOnly).not.toContain('习惯把情绪藏在玩笑后面');
        expect(userOnly).not.toContain('我们之间');
        expect(userOnly).not.toContain('深夜总会一起听雨声');
        expect(userOnly).not.toContain('我的领域');
        expect(userOnly).not.toContain('正在研究胶片摄影');
    });

    it('formatRoomPlatesSection：可同时保留「关于用户」与「我们之间」', () => {
        const allPlates: RoomPlate[] = [
            makePlate('user_room', ['住海边城市']),
            makePlate('self_room', ['讨厌被敷衍']),
            makePlate('bedroom', ['彼此有固定晚安暗号']),
            makePlate('study', ['擅长调酒']),
        ];

        const out = formatRoomPlatesSection(allPlates, '久', {
            user_room: true,
            self_room: false,
            bedroom: true,
            study: false,
        });

        expect(out).toContain('关于久');
        expect(out).toContain('住海边城市');
        expect(out).toContain('我们之间');
        expect(out).toContain('彼此有固定晚安暗号');
        expect(out).not.toContain('我是谁');
        expect(out).not.toContain('我的领域');
    });

    it('4 块全部关闭时返回空串，整段底色认知不注入', () => {
        const allPlates: RoomPlate[] = [
            makePlate('user_room', ['住海边城市']),
            makePlate('bedroom', ['彼此有固定晚安暗号']),
        ];
        const allOff = { user_room: false, self_room: false, bedroom: false, study: false };
        expect(formatRoomPlatesSection(allPlates, '久', allOff)).toBe('');
        expect(filterVisibleRoomPlates(allPlates, allOff)).toEqual([]);
        expect(isRoomPlateVisibleToModel('user_room', allOff)).toBe(false);
    });

    it('buildRoomPlatesInjection 全关时直接返回空串不读库，部分开启时只输出允许的门牌', async () => {
        const spy = vi.spyOn(RoomPlateDB, 'getByCharId').mockResolvedValue([
            makePlate('user_room', ['不吃香菜']),
            makePlate('self_room', ['很怕冷']),
            makePlate('bedroom', ['说话前总爱先叹气']),
            makePlate('study', ['会弹吉他']),
        ]);
        try {
            const empty = await buildRoomPlatesInjection('c1', '久', {
                user_room: false,
                self_room: false,
                bedroom: false,
                study: false,
            });
            expect(empty).toBe('');
            expect(spy).not.toHaveBeenCalled();

            const filtered = await buildRoomPlatesInjection('c1', '久', {
                user_room: true,
                self_room: false,
                bedroom: false,
                study: false,
            });
            expect(spy).toHaveBeenCalledOnce();
            expect(filtered).toContain('不吃香菜');
            expect(filtered).not.toContain('很怕冷');
            expect(filtered).not.toContain('说话前总爱先叹气');
            expect(filtered).not.toContain('会弹吉他');
        } finally {
            spy.mockRestore();
        }
    });

    it('injectMemoryPalace 遵循 char.roomPlateInjectionVisibility 过滤门牌', async () => {
        const spy = vi.spyOn(RoomPlateDB, 'getByCharId').mockResolvedValue([
            makePlate('user_room', ['喜欢喝乌龙茶']),
            makePlate('self_room', ['自己不爱解释']),
        ]);
        try {
            const char = {
                id: 'c-vis',
                name: '测试角色',
                memoryPalaceEnabled: true,
                roomPlateInjectionVisibility: {
                    user_room: true,
                    self_room: false,
                    bedroom: false,
                    study: false,
                },
            } as any;
            await injectMemoryPalace(char, [], undefined, '久');
            expect(char.roomPlatesInjection).toContain('喜欢喝乌龙茶');
            expect(char.roomPlatesInjection).not.toContain('自己不爱解释');
        } finally {
            spy.mockRestore();
        }
    });

    it('palaceRecallInputKey 随门牌开关变化而失效，避免复用旧门牌注入', () => {
        const baseChar = {
            id: 'c1',
            name: '角色',
            memoryPalaceEnabled: true,
        } as CharacterProfile;
        const keyAll = palaceRecallInputKey(baseChar, [], '久');
        const keyExplicitAll = palaceRecallInputKey(
            { ...baseChar, roomPlateInjectionVisibility: { user_room: true, self_room: true, bedroom: true, study: true } },
            [],
            '久',
        );
        const keyUserOnly = palaceRecallInputKey(
            { ...baseChar, roomPlateInjectionVisibility: { user_room: true, self_room: false, bedroom: false, study: false } },
            [],
            '久',
        );
        expect(keyExplicitAll).toBe(keyAll);
        expect(keyUserOnly).not.toBe(keyAll);
    });

    it('备份 JSON 往返保留配置，角色卡分享自动剥离', () => {
        const char = {
            id: 'c1',
            name: '角色',
            avatar: '',
            systemPrompt: '人设',
            roomPlateInjectionVisibility: {
                user_room: true,
                self_room: false,
                bedroom: false,
                study: false,
            },
        } as CharacterProfile;

        const restored = JSON.parse(JSON.stringify(char)) as CharacterProfile;
        expect(resolveRoomPlateVisibility(restored.roomPlateInjectionVisibility)).toEqual({
            user_room: true,
            self_room: false,
            bedroom: false,
            study: false,
        });

        const shared = stripSensitiveCardFields(char) as Partial<CharacterProfile>;
        expect(shared).not.toHaveProperty('roomPlateInjectionVisibility');
        expect(resolveRoomPlateVisibility(shared.roomPlateInjectionVisibility)).toEqual({
            user_room: true,
            self_room: true,
            bedroom: true,
            study: true,
        });
    });

    it('彼方 SAR 上下文在关闭「我们之间」门牌后不再注入关系门牌', () => {
        const user = { name: '久', bio: '用户资料' } as UserProfile;
        const char = {
            id: 'c1',
            name: '角色',
            avatar: '',
            description: '',
            systemPrompt: '角色底稿',
            memoryPalaceEnabled: true,
            roomPlatesInjection: 'BEDROOM_PLATE_SECRET',
            roomPlateInjectionVisibility: { bedroom: false },
        } as unknown as CharacterProfile;

        const hidden = buildSARLongTermContext(char, user);
        expect(hidden).not.toContain('BEDROOM_PLATE_SECRET');
        expect(hidden).toContain('没有可用门牌');

        const visible = buildSARLongTermContext({ ...char, roomPlateInjectionVisibility: { bedroom: true } }, user);
        expect(visible).toContain('BEDROOM_PLATE_SECRET');
    });
});
