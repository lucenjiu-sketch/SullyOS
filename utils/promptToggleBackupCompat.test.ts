import { describe, it, expect } from 'vitest';
import { BACKUP_FORMAT_VERSION, SUPPORTED_IMPORT_FORMAT_VERSIONS } from './backupFormat';
import { buildRpBatchTogglePatch, resolveRpPromptToggles } from './rpPromptToggles';
import { renderRealtimeWorldBlock } from './realtimeWorldCore';
import { stripSensitiveCardFields } from './characterCard';
import type { CharacterProfile } from '../types';

// 本次改动新增 7 个角色级可选字段（rp* 七个）。
// 这里固定住「旧备份导入后行为不变」这条契约，防止以后有人把默认值反过来写。

describe('备份互通性', () => {
    it('备份格式版本号未被改动', () => {
        expect(BACKUP_FORMAT_VERSION).toBe(3);
        expect(SUPPORTED_IMPORT_FORMAT_VERSIONS).toContain(2);
        expect(SUPPORTED_IMPORT_FORMAT_VERSIONS).toContain(3);
    });

    it('旧备份里的角色（7 个字段全缺）→ 新开关一律视为开启，行为与改动前一致', () => {
        // 模拟从旧版备份 JSON 反序列化出来的角色：这些字段当时还不存在
        const legacy = JSON.parse(JSON.stringify({
            id: 'legacy-1', name: '旧角色', avatar: '', systemPrompt: '人设',
            showThinkingChain: true, chatVoiceEnabled: false,
        })) as CharacterProfile;

        expect(resolveRpPromptToggles(legacy)).toEqual({
            style: true, emotion: true, listening: true, self: true, antiFiller: true,
            worldUsage: true, onlineState: true,
        });
    });

    it('新版导出的角色带着开关值往返后不丢', () => {
        const saved = {
            id: 'c1', name: '新角色', avatar: '', systemPrompt: '人设',
            rpStyleEnabled: false, rpEmotionEnabled: true, rpListeningEnabled: false,
            rpSelfEnabled: true, rpAntiFillerEnabled: false, rpWorldUsageEnabled: false,
            rpOnlineStateEnabled: false,
        } as CharacterProfile;

        const roundTripped = JSON.parse(JSON.stringify(saved)) as CharacterProfile;
        expect(resolveRpPromptToggles(roundTripped)).toEqual({
            style: false, emotion: true, listening: false, self: true, antiFiller: false,
            worldUsage: false, onlineState: false,
        });
    });

    it('角色卡分享会剥离这 7 个本机偏好 → 接收方拿到的是默认全开', () => {
        const shared = stripSensitiveCardFields({
            id: 'c1', name: '发出去的角色', avatar: '', systemPrompt: '人设',
            rpStyleEnabled: false, rpEmotionEnabled: false, rpListeningEnabled: false,
            rpSelfEnabled: false, rpAntiFillerEnabled: false, rpWorldUsageEnabled: false,
            rpOnlineStateEnabled: false,
        } as CharacterProfile) as Partial<CharacterProfile>;

        for (const key of [
            'rpStyleEnabled', 'rpEmotionEnabled', 'rpListeningEnabled',
            'rpSelfEnabled', 'rpAntiFillerEnabled', 'rpWorldUsageEnabled', 'rpOnlineStateEnabled',
        ] as const) {
            expect(shared, `${key} 不该随角色卡分享`).not.toHaveProperty(key);
        }
        // 人设本体照常保留
        expect(shared.systemPrompt).toBe('人设');
        expect(resolveRpPromptToggles(shared)).toEqual({
            style: true, emotion: true, listening: true, self: true, antiFiller: true,
            worldUsage: true, onlineState: true,
        });
    });

    it('一键总开关只切 6 项（不含 onlineState）：有任一开着则全关，全关则全开', () => {
        // 部分开启 → 全关，不碰 onlineState
        const patchOff = buildRpBatchTogglePatch({
            style: false, emotion: false, listening: false, self: false, antiFiller: false,
            worldUsage: true, onlineState: false,
        });
        expect(patchOff).toEqual({
            rpStyleEnabled: false, rpEmotionEnabled: false, rpListeningEnabled: false,
            rpSelfEnabled: false, rpAntiFillerEnabled: false, rpWorldUsageEnabled: false,
        });
        expect(patchOff).not.toHaveProperty('rpOnlineStateEnabled');

        // 6 项全关 → 全开，不碰 onlineState
        const patchOn = buildRpBatchTogglePatch({
            style: false, emotion: false, listening: false, self: false, antiFiller: false,
            worldUsage: false, onlineState: true,
        });
        expect(patchOn).toEqual({
            rpStyleEnabled: true, rpEmotionEnabled: true, rpListeningEnabled: true,
            rpSelfEnabled: true, rpAntiFillerEnabled: true, rpWorldUsageEnabled: true,
        });
        expect(patchOn).not.toHaveProperty('rpOnlineStateEnabled');
    });

    it('关闭实时信息使用指引后：只去掉「如何使用这些信息」，保留时间与天气数据', () => {
        const baseInput = {
            timeLine: '2026年12月19日 星期六 下午 12:56',
            weather: { city: '上海', description: '多云', temp: 12, feelsLike: 10, humidity: 60 },
        };
        const withTips = renderRealtimeWorldBlock(baseInput);
        expect(withTips).toContain('### 【如何使用这些信息】');
        expect(withTips).toContain('上海实时天气');

        const withoutTips = renderRealtimeWorldBlock({ ...baseInput, includeUsageTips: false });
        expect(withoutTips).not.toContain('### 【如何使用这些信息】');
        expect(withoutTips).not.toContain('这些信息都是真实的，可以直接引用');
        expect(withoutTips).toContain('2026年12月19日 星期六 下午 12:56');
        expect(withoutTips).toContain('上海实时天气');
    });
});