import { describe, it, expect } from 'vitest';
import { ChatPrompts } from './chatPrompts';
import type { CharacterProfile, UserProfile } from '../types';

const user = { name: '久', bio: '' } as UserProfile;
const baseChar = { id: 'c1', name: '陆珂', systemPrompt: '测试人设' } as CharacterProfile;

const build = (overrides: Partial<CharacterProfile>) =>
    ChatPrompts.buildSystemPrompt(
        { ...baseChar, ...overrides } as CharacterProfile,
        user, [], [], [], [],
    );

// 关掉任何开关都不能动到这些：前端要靠它们解析标签 / 渲染气泡。
const PROTOCOL_MARKERS = [
    '1. 格式与功能',
    '[[SEND_EMOJI:',
    '[[QUOTE:',
    '[[ACTION:POKE]]',
    '[[RECALL:',
    '一个气泡一行',
];

describe('角色扮演规范六开关', () => {
    it('默认（字段全缺）注入六块全部内容', async () => {
        const p = await build({});
        expect(p).toContain('拒绝万能空话');              // style
        expect(p).toContain('情绪雷达先于表达');          // emotion
        expect(p).toContain('人设转译锁');                // style || emotion
        expect(p).toContain('关于对方的表达');            // listening
        expect(p).toContain('最后，回到你自己');          // self
        expect(p).toContain('表达底线 (Anti-Filler)');    // antiFiller
        expect(p).toContain('严禁输出动作描写、神态描写或旁白'); // onlineState
    });

    it('六块各自独立：关一块只少那一块', async () => {
        const cases: [Partial<CharacterProfile>, string, string[]][] = [
            [{ rpStyleEnabled: false }, '拒绝万能空话',
                ['情绪雷达先于表达', '人设转译锁', '关于对方的表达', '最后，回到你自己', '表达底线 (Anti-Filler)', '严禁输出动作描写、神态描写或旁白']],
            [{ rpEmotionEnabled: false }, '情绪雷达先于表达',
                ['拒绝万能空话', '人设转译锁', '关于对方的表达', '最后，回到你自己', '表达底线 (Anti-Filler)', '严禁输出动作描写、神态描写或旁白']],
            [{ rpListeningEnabled: false }, '关于对方的表达',
                ['拒绝万能空话', '情绪雷达先于表达', '最后，回到你自己', '表达底线 (Anti-Filler)', '严禁输出动作描写、神态描写或旁白']],
            [{ rpSelfEnabled: false }, '最后，回到你自己',
                ['拒绝万能空话', '情绪雷达先于表达', '关于对方的表达', '表达底线 (Anti-Filler)', '严禁输出动作描写、神态描写或旁白']],
            [{ rpAntiFillerEnabled: false }, '表达底线 (Anti-Filler)',
                ['拒绝万能空话', '情绪雷达先于表达', '关于对方的表达', '最后，回到你自己', '严禁输出动作描写、神态描写或旁白']],
            [{ rpOnlineStateEnabled: false }, '严禁输出动作描写、神态描写或旁白',
                ['拒绝万能空话', '情绪雷达先于表达', '关于对方的表达', '最后，回到你自己', '表达底线 (Anti-Filler)']],
        ];
        for (const [overrides, gone, kept] of cases) {
            const p = await build(overrides);
            expect(p, `${JSON.stringify(overrides)} 应移除「${gone}」`).not.toContain(gone);
            for (const k of kept) {
                expect(p, `${JSON.stringify(overrides)} 不该影响「${k}」`).toContain(k);
            }
        }
    });

    it('六块全关后功能协议完整保留', async () => {
        const p = await build({
            rpStyleEnabled: false, rpEmotionEnabled: false, rpListeningEnabled: false,
            rpSelfEnabled: false, rpAntiFillerEnabled: false, rpOnlineStateEnabled: false,
        });
        for (const marker of PROTOCOL_MARKERS) {
            expect(p, `全关后仍须保留：${marker}`).toContain(marker);
        }
        expect(p).toContain('你的身份 (Character)');
        expect(p).toContain('测试人设');
    });

    it('style 和 emotion 都关时，防踩雷底线与人设转译锁一并隐藏', async () => {
        const p = await build({ rpStyleEnabled: false, rpEmotionEnabled: false });
        expect(p).not.toContain('核心防踩雷底线');
        expect(p).not.toContain('人设转译锁');
    });
});