import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANDROID_REALITY_BRIDGE_KEY,
  buildDeviceActionPromptSection,
  buildDevicePerceptionPromptLine,
  executeDeviceAction,
  extractDeviceActions,
  formatDeviceSnapshotSummary,
  hasAndroidPetShell,
  hasAndroidRealityBridge,
  loadAndroidRealityBridgeConfig,
  readDeviceSnapshot,
  saveAndroidRealityBridgeConfig,
  stripDeviceActionTags,
} from './androidRealityBridge';

function setMockShell(bridge: Record<string, unknown> | undefined) {
  const win = {
    __SullyPetShellBridge: bridge,
    dispatchEvent: vi.fn(),
  };
  vi.stubGlobal('window', win);
}

describe('androidRealityBridge', () => {
  beforeEach(() => {
    localStorage.removeItem(ANDROID_REALITY_BRIDGE_KEY);
    setMockShell(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('defaults to all disabled and detects old vs new pet shell cleanly', () => {
    expect(hasAndroidPetShell()).toBe(false);
    expect(hasAndroidRealityBridge()).toBe(false);
    expect(loadAndroidRealityBridgeConfig()).toEqual({
      perceptionEnabled: false,
      actionsEnabled: false,
      actions: { torch: false, volume: false, alarm: false },
    });

    // 旧版糯米机（无现实桥方法）
    setMockShell({ isOverlayRunning: () => false });
    expect(hasAndroidPetShell()).toBe(true);
    expect(hasAndroidRealityBridge()).toBe(false);
  });

  it('reads device snapshot and builds perception line only when enabled', () => {
    setMockShell({
      getDeviceSnapshot: () =>
        JSON.stringify({
          ok: true,
          batteryPercent: 18,
          charging: false,
          networkType: 'wifi',
          metered: false,
          canTorch: true,
          canAlarm: true,
          canTimer: true,
        }),
      setTorch: () => '{}',
      setVolume: () => '{}',
      setAlarm: () => '{}',
      setTimer: () => '{}',
    });

    expect(hasAndroidRealityBridge()).toBe(true);
    const snap = readDeviceSnapshot();
    expect(snap?.batteryPercent).toBe(18);
    expect(formatDeviceSnapshotSummary(snap)).toContain('电量 18%（电量偏低）');
    expect(formatDeviceSnapshotSummary(snap)).toContain('WiFi');

    expect(buildDevicePerceptionPromptLine()).toBe('');

    saveAndroidRealityBridgeConfig({
      perceptionEnabled: true,
      actionsEnabled: false,
      actions: { torch: false, volume: false, alarm: false },
    });
    const line = buildDevicePerceptionPromptLine();
    expect(line).toContain('电量 18%');
    expect(line).toContain('WiFi');
  });

  it('only injects enabled actions into prompt and never includes music control', () => {
    const cfg = {
      perceptionEnabled: false,
      actionsEnabled: true,
      actions: { torch: true, volume: false, alarm: true },
    };
    const prompt = buildDeviceActionPromptSection(cfg, true);
    expect(prompt).toContain('[[DEVICE_ACTION:torch|on]]');
    expect(prompt).toContain('[[DEVICE_ACTION:alarm|07:30|起床提醒]]');
    expect(prompt).toContain('[[DEVICE_ACTION:timer|900|提醒事项]]');
    expect(prompt).not.toContain('volume');
    expect(prompt).not.toContain('media|next');

    expect(buildDeviceActionPromptSection(cfg, false)).toBe('');
  });

  it('parses and strips torch, volume, alarm, and timer tags cleanly', () => {
    const raw =
      '好呀，帮你把灯打开啦！\n[[DEVICE_ACTION:torch|on]]\n[[DEVICE_ACTION:volume|media|set|35]]\n[[DEVICE_ACTION:alarm|07:30|早起]]\n[[DEVICE_ACTION:timer|600|关火]]';
    const { cleanedText, actions, rawCount } = extractDeviceActions(raw);
    expect(cleanedText).toBe('好呀，帮你把灯打开啦！');
    expect(rawCount).toBe(4);
    expect(actions).toEqual([
      { kind: 'torch', on: true },
      { kind: 'volume', stream: 'media', op: 'set', level: 35 },
      { kind: 'alarm', hour: 7, minute: 30, label: '早起' },
      { kind: 'timer', seconds: 600, label: '关火' },
    ]);
    expect(stripDeviceActionTags(raw)).toBe('好呀，帮你把灯打开啦！');
  });

  it('enforces per-action switches before calling native bridge and supports manual test', () => {
    const setTorch = vi.fn(() => JSON.stringify({ ok: true, on: true, message: '已打开手电筒' }));
    const setAlarm = vi.fn(() => JSON.stringify({ ok: true, message: '已提交系统闹钟 07:30（起床）' }));
    setMockShell({
      getDeviceSnapshot: () => '{}',
      setTorch,
      setVolume: () => JSON.stringify({ ok: true, message: '已将媒体音量调至 40%' }),
      setAlarm,
      setTimer: () => JSON.stringify({ ok: true, message: '已启动系统倒计时 1分钟' }),
    });

    // 开关关闭时拒绝 AI 执行
    const blocked = executeDeviceAction({ kind: 'torch', on: true });
    expect(blocked.ok).toBe(false);
    expect(setTorch).not.toHaveBeenCalled();

    // 手动「试一下」允许直接验证原生能力
    const manual = executeDeviceAction({ kind: 'torch', on: true }, { manualTest: true });
    expect(manual.ok).toBe(true);
    expect(manual.message).toBe('已打开手电筒');
    expect(setTorch).toHaveBeenCalledWith(true);

    // 打开总开关 + 闹钟开关后允许 AI 执行闹钟
    saveAndroidRealityBridgeConfig({
      perceptionEnabled: false,
      actionsEnabled: true,
      actions: { torch: false, volume: false, alarm: true },
    });
    const okAlarm = executeDeviceAction({ kind: 'alarm', hour: 7, minute: 30, label: '起床' });
    expect(okAlarm.ok).toBe(true);
    expect(setAlarm).toHaveBeenCalledWith(7, 30, '起床');
  });
});
