import { describe, expect, it } from 'vitest';
import type { Message } from '../types';
import {
  buildExitFloatingPetOverlayUrl,
  buildFloatingPetOverlayUrl,
  clampDockPosition,
  computeBubbleDisplayMs,
  computeMiniChatPopoverLayout,
  createExternalHumSongReader,
  extractNewAssistantBubbles,
  FLOATING_PET_AUTONOMOUS_KEY,
  FLOATING_PET_SING_AUDIO_KEY,
  formatMessageForPetBubble,
  loadFloatingPetAutonomous,
  loadFloatingPetSingWithAudio,
  parseFloatingPetOverlayOptions,
  parseNativeDragGrip,
  saveFloatingPetAutonomous,
  saveFloatingPetSingWithAudio,
} from './floatingPetChat';

describe('floatingPetChat utils', () => {
  it('parses overlay=pet query options accurately', () => {
    expect(parseFloatingPetOverlayOptions('')).toEqual({
      active: false,
      transparent: false,
      charId: null,
      nativeRole: 'none',
    });
    expect(parseFloatingPetOverlayOptions('?overlay=pet')).toEqual({
      active: true,
      transparent: false,
      charId: null,
      nativeRole: 'none',
    });
    expect(parseFloatingPetOverlayOptions('?overlay=pet&transparent=1&charId=char_1')).toEqual({
      active: true,
      transparent: true,
      charId: 'char_1',
      nativeRole: 'none',
    });
    expect(parseFloatingPetOverlayOptions('?overlay=pet&native=pet')).toEqual({
      active: true,
      transparent: true,
      charId: null,
      nativeRole: 'pet',
    });
    expect(parseFloatingPetOverlayOptions('?overlay=pet&native=bubble')).toEqual({
      active: true,
      transparent: true,
      charId: null,
      nativeRole: 'bubble',
    });
    expect(parseFloatingPetOverlayOptions('?overlay=other')).toEqual({
      active: false,
      transparent: false,
      charId: null,
      nativeRole: 'none',
    });
  });

  it('builds enter and exit overlay urls cleanly', () => {
    const entered = buildFloatingPetOverlayUrl('https://example.com/?foo=1', 'c42');
    expect(entered).toBe('https://example.com/?foo=1&overlay=pet&charId=c42');

    const exited = buildExitFloatingPetOverlayUrl(entered + '&transparent=1');
    expect(exited).toBe('https://example.com/?foo=1');
  });

  it('clamps dock position within safe vertical bounds', () => {
    expect(clampDockPosition({ side: 'left', yRatio: 0.01 })).toEqual({ side: 'left', yRatio: 0.14 });
    expect(clampDockPosition({ side: 'right', yRatio: 0.99 })).toEqual({ side: 'right', yRatio: 0.84 });
    expect(clampDockPosition(undefined)).toEqual({ side: 'right', yRatio: 0.62 });
  });

  it('extracts only newly arrived assistant messages in order for head bubble rotation', () => {
    const known = new Set<number>([1, 2]);
    const messages: Message[] = [
      { id: 1, charId: 'c1', role: 'user', type: 'text', content: 'hi', timestamp: 100 },
      { id: 2, charId: 'c1', role: 'assistant', type: 'text', content: '旧消息', timestamp: 101 },
      { id: 3, charId: 'c1', role: 'user', type: 'text', content: '看这个图', timestamp: 102 },
      { id: 4, charId: 'c1', role: 'assistant', type: 'text', content: '<thinking>内部想法</thinking>哇好好看！', timestamp: 103 },
      { id: 5, charId: 'c1', role: 'assistant', type: 'text', content: '这是哪部剧呀？', timestamp: 104 },
      { id: 6, charId: 'c1', role: 'assistant', type: 'emoji', content: 'sticker', timestamp: 105 },
    ];

    const bubbles = extractNewAssistantBubbles(known, messages);
    expect(bubbles).toEqual([
      { id: 'msg-4', messageId: 4, text: '哇好好看！' },
      { id: 'msg-5', messageId: 5, text: '这是哪部剧呀？' },
      { id: 'msg-6', messageId: 6, text: '[发来一个表情]' },
    ]);
  });

  it('formats non-text assistant messages and clamps bubble duration', () => {
    expect(formatMessageForPetBubble({ role: 'user', type: 'text', content: 'hello' })).toBeNull();
    expect(formatMessageForPetBubble({ role: 'assistant', type: 'image', content: 'img:1' })).toBe('[发来一张图片]');
    expect(computeBubbleDisplayMs('嗯')).toBe(3600);
    expect(computeBubbleDisplayMs('很长'.repeat(80))).toBe(6800);
  });

  it('positions mini chat popover beside pet without covering it', () => {
    // 小人在屏幕偏下方右侧 -> 小窗弹在上方，尖角指向右侧小人
    const above = computeMiniChatPopoverLayout({
      petCenterX: 340,
      petTop: 520,
      petBottom: 650,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(above.placement).toBe('above');
    expect(above.top + above.maxHeight).toBeLessThanOrEqual(520);
    expect(above.left + above.width).toBeLessThanOrEqual(380);
    expect(above.arrowLeft).toBeGreaterThan(150);

    // 小人在屏幕顶部倒挂 -> 小窗弹在下方，尖角朝上指向小人
    const below = computeMiniChatPopoverLayout({
      petCenterX: 195,
      petTop: 0,
      petBottom: 130,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(below.placement).toBe('below');
    expect(below.top).toBeGreaterThanOrEqual(130);
  });

  it('persists singWithAudio preference and defaults to enabled', () => {
    localStorage.removeItem(FLOATING_PET_SING_AUDIO_KEY);
    expect(loadFloatingPetSingWithAudio()).toBe(true);

    saveFloatingPetSingWithAudio(false);
    expect(loadFloatingPetSingWithAudio()).toBe(false);

    saveFloatingPetSingWithAudio(true);
    expect(loadFloatingPetSingWithAudio()).toBe(true);
  });

  it('produces wordless hum beat frames for external audio singing', () => {
    let now = 10_000;
    const sample = createExternalHumSongReader(() => now);
    const f0 = sample();
    expect(f0.time).toBe(0);
    expect(f0.text).toBe('');

    now += 810; // ~1.5 beats
    const f1 = sample();
    expect(f1.time).toBeCloseTo(0.81, 2);
    expect(f1.beat).toBeGreaterThan(0);
    expect(f1.lift).toBeGreaterThan(0);
  });

  it('persists autonomous walk preference and defaults to enabled', () => {
    localStorage.removeItem(FLOATING_PET_AUTONOMOUS_KEY);
    expect(loadFloatingPetAutonomous()).toBe(true);

    saveFloatingPetAutonomous(false);
    expect(loadFloatingPetAutonomous()).toBe(false);

    saveFloatingPetAutonomous(true);
    expect(loadFloatingPetAutonomous()).toBe(true);
  });

  it('parses and clamps native drag grip coordinates into 472 stage space', () => {
    expect(parseNativeDragGrip('drag')).toBeNull();
    expect(parseNativeDragGrip('drag:bad')).toBeNull();
    expect(parseNativeDragGrip('drag:0.50,0.25')).toBe('236,118');
    expect(parseNativeDragGrip('drag:0.00,1.00')).toBe('96,370');
    expect(parseNativeDragGrip('drag:1.00,0.00')).toBe('376,68');
  });
});
