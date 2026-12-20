import type { Message } from '../types';
import { createSongScore, type SongReader } from './desktopPet/singAlong';

export const FLOATING_PET_CHAR_KEY = 'sullyos_floating_pet_char_v1';
export const FLOATING_PET_POS_KEY = 'sullyos_floating_pet_pos_v1';
export const FLOATING_PET_TOUCH_TALK_KEY = 'sullyos_floating_pet_touch_talk_v1';
export const FLOATING_PET_SING_AUDIO_KEY = 'sullyos_floating_pet_sing_audio_v1';
export const FLOATING_PET_AUTONOMOUS_KEY = 'sullyos_floating_pet_autonomous_v1';

export type FloatingPetNativeRole = 'none' | 'pet' | 'bubble';

export interface FloatingPetOverlayOptions {
  active: boolean;
  transparent: boolean;
  charId: string | null;
  nativeRole: FloatingPetNativeRole;
}

export interface FloatingPetDockPosition {
  side: 'left' | 'right';
  /** 纵向比例 0.14 ~ 0.84 */
  yRatio: number;
}

export interface FloatingPetBubbleItem {
  id: string;
  messageId?: number;
  text: string;
}

export interface NativeLatestScreenshotResult {
  dataUrl: string;
  mimeType?: string;
  fileName?: string;
}

export interface SullyPetShellBridge {
  isOverlayRunning?: () => boolean;
  setOverlayEnabled?: (enabled: boolean) => boolean;
  setAutonomousEnabled?: (enabled: boolean) => void;
  clearWebCache?: () => void;
  reloadAll?: () => void;
  beginFileExport?: (fileName: string, mimeType: string) => string;
  appendFileExportChunk?: (token: string, base64Chunk: string) => boolean;
  finishFileExport?: (token: string) => boolean;
  abortFileExport?: (token: string) => void;
}

export interface SullyPetOverlayNativeBridge {
  /** 安卓悬浮窗外壳注入：读取系统相册最新一张截图（同步返回 JSON 字符串或 Promise） */
  pickLatestScreenshot?: () => Promise<NativeLatestScreenshotResult | null> | string | null;
  /** 通知安卓外壳当前小窗是否展开（用于切换输入法焦点和窗口大小） */
  setExpanded?: (expanded: boolean) => void;
  /** 双悬浮窗模式：上报气泡/小窗内容高度（CSS 像素） */
  setBubbleHeight?: (heightDp: number) => void;
  /** 双悬浮窗模式：控制气泡窗口显隐 */
  setBubbleVisible?: (visible: boolean) => void;
  /** 通知安卓外壳关闭悬浮窗 */
  closeOverlay?: () => void;
}

declare global {
  interface Window {
    __SullyPetOverlayBridge?: SullyPetOverlayNativeBridge;
    __SullyPetShellBridge?: SullyPetShellBridge;
    __sullyPetNativeEvent?: (event: string, payload?: string) => void;
  }
}

export function getAndroidPetShellBridge(): SullyPetShellBridge | null {
  if (typeof window === 'undefined') return null;
  return window.__SullyPetShellBridge || null;
}

export function parseFloatingPetOverlayOptions(search: string): FloatingPetOverlayOptions {
  if (!search) return { active: false, transparent: false, charId: null, nativeRole: 'none' };
  const params = new URLSearchParams(search);
  const overlay = params.get('overlay');
  if (overlay !== 'pet') return { active: false, transparent: false, charId: null, nativeRole: 'none' };
  const transparent = params.get('transparent') === '1' || params.get('transparent') === 'true';
  const rawCharId = params.get('charId')?.trim() || '';
  const rawNative = params.get('native');
  const nativeRole: FloatingPetNativeRole =
    rawNative === 'pet' || rawNative === 'bubble' ? rawNative : 'none';
  return {
    active: true,
    transparent: transparent || nativeRole !== 'none',
    charId: rawCharId || null,
    nativeRole,
  };
}

export function buildFloatingPetOverlayUrl(currentHref: string, charId?: string | null): string {
  const url = new URL(currentHref);
  url.searchParams.set('overlay', 'pet');
  if (charId) url.searchParams.set('charId', charId);
  else url.searchParams.delete('charId');
  url.searchParams.delete('transparent');
  return url.toString();
}

export function buildExitFloatingPetOverlayUrl(currentHref: string): string {
  const url = new URL(currentHref);
  url.searchParams.delete('overlay');
  url.searchParams.delete('transparent');
  url.searchParams.delete('charId');
  return url.toString();
}

export function clampDockPosition(pos: Partial<FloatingPetDockPosition> | null | undefined): FloatingPetDockPosition {
  const side = pos?.side === 'left' ? 'left' : 'right';
  const rawY = typeof pos?.yRatio === 'number' && Number.isFinite(pos.yRatio) ? pos.yRatio : 0.62;
  const yRatio = Math.max(0.14, Math.min(0.84, rawY));
  return { side, yRatio };
}

export function loadFloatingPetPosition(): FloatingPetDockPosition {
  try {
    const raw = localStorage.getItem(FLOATING_PET_POS_KEY);
    if (!raw) return clampDockPosition(null);
    return clampDockPosition(JSON.parse(raw));
  } catch {
    return clampDockPosition(null);
  }
}

export function saveFloatingPetPosition(pos: FloatingPetDockPosition): void {
  try {
    localStorage.setItem(FLOATING_PET_POS_KEY, JSON.stringify(clampDockPosition(pos)));
  } catch {
    // 忽略隐私模式等存储限制
  }
}

export function loadSavedFloatingPetCharId(): string | null {
  try {
    return localStorage.getItem(FLOATING_PET_CHAR_KEY) || null;
  } catch {
    return null;
  }
}

export function saveFloatingPetCharId(charId: string): void {
  try {
    localStorage.setItem(FLOATING_PET_CHAR_KEY, charId);
  } catch {
    // 忽略存储限制
  }
}

export function loadFloatingPetTouchTalk(): boolean {
  try {
    const raw = localStorage.getItem(FLOATING_PET_TOUCH_TALK_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveFloatingPetTouchTalk(enabled: boolean): void {
  try {
    localStorage.setItem(FLOATING_PET_TOUCH_TALK_KEY, enabled ? '1' : '0');
  } catch {
    // 忽略存储限制
  }
}

export function loadFloatingPetSingWithAudio(): boolean {
  try {
    const raw = localStorage.getItem(FLOATING_PET_SING_AUDIO_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveFloatingPetSingWithAudio(enabled: boolean): void {
  try {
    localStorage.setItem(FLOATING_PET_SING_AUDIO_KEY, enabled ? '1' : '0');
  } catch {
    // 忽略存储限制
  }
}

export function loadFloatingPetAutonomous(): boolean {
  try {
    const raw = localStorage.getItem(FLOATING_PET_AUTONOMOUS_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveFloatingPetAutonomous(enabled: boolean): void {
  try {
    localStorage.setItem(FLOATING_PET_AUTONOMOUS_KEY, enabled ? '1' : '0');
  } catch {
    // 忽略存储限制
  }
}

/**
 * 解析安卓原生拖起事件 `drag:nx,ny`（0~1 相对窗口坐标），
 * 换算为官方 472 舞台坐标系下的 `data-pet-grip` 字符串供骨骼绕抓点摇摆。
 */
export function parseNativeDragGrip(evt: string): string | null {
  if (!evt.startsWith('drag:')) return null;
  const parts = evt.slice(5).split(',');
  if (parts.length !== 2) return null;
  const nx = Number(parts[0]);
  const ny = Number(parts[1]);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  const x = Math.round(Math.max(96, Math.min(376, nx * 472)));
  const y = Math.round(Math.max(68, Math.min(370, ny * 472)));
  return `${x},${y}`;
}

/** 供手机外置桌宠在检测到系统播放媒体音频时复用原版「无歌词哼唱」节拍 */
export function createExternalHumSongReader(nowMs: () => number = () => Date.now()): SongReader {
  const score = createSongScore([], 0);
  const startedAt = nowMs();
  return () => score(Math.max(0, (nowMs() - startedAt) / 1000));
}

/** 将一条助手消息整理为适合冒在桌宠头顶的短文本 */
export function formatMessageForPetBubble(msg: Pick<Message, 'role' | 'type' | 'content' | 'metadata'>): string | null {
  if (msg.role !== 'assistant') return null;
  if (msg.type === 'image' || msg.type === 'generated_image') return '[发来一张图片]';
  if (msg.type === 'emoji') return '[发来一个表情]';
  if (msg.type === 'voice') return '[发来一条语音]';
  if (msg.type === 'transfer') return '[发来一笔转账]';
  if (msg.type === 'interaction') return '[戳了戳你]';
  const raw = typeof msg.content === 'string' ? msg.content : '';
  const cleaned = raw
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned;
}

/** 提取本轮新增的助手回复，按顺序生成头顶轮播气泡列表 */
export function extractNewAssistantBubbles(
  knownMessageIds: ReadonlySet<number>,
  messages: ReadonlyArray<Message>,
): FloatingPetBubbleItem[] {
  const items: FloatingPetBubbleItem[] = [];
  for (const msg of messages) {
    if (msg.role !== 'assistant') continue;
    if (typeof msg.id === 'number' && knownMessageIds.has(msg.id)) continue;
    const text = formatMessageForPetBubble(msg);
    if (!text) continue;
    items.push({
      id: typeof msg.id === 'number' ? `msg-${msg.id}` : `tmp-${msg.timestamp}-${items.length}`,
      messageId: msg.id,
      text,
    });
  }
  return items;
}

/** 按字数计算头顶气泡停留时长（毫秒），3.6s ~ 6.8s 之间 */
export function computeBubbleDisplayMs(text: string): number {
  const len = text.trim().length;
  const computed = 3200 + len * 65;
  return Math.max(3600, Math.min(6800, computed));
}

/** 将原生桥返回的 dataUrl 转为 File，以便复用现有图片压缩和去重落库流程 */
export function dataUrlToFile(dataUrl: string, fileName = 'screenshot.jpg', fallbackMime = 'image/jpeg'): File {
  const [header, base64 = ''] = dataUrl.split(',');
  const match = /^data:([^;]+);base64$/i.exec(header || '');
  const mime = match?.[1] || fallbackMime;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: mime });
}

export interface MiniChatPopoverLayout {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  /** above: 小窗在小人上方（尖角朝下）；below: 小窗在小人下方（尖角朝上） */
  placement: 'above' | 'below';
  /** 尖角相对小窗左边的像素偏移 */
  arrowLeft: number;
}

/** 计算紧贴小人旁边、不遮挡小人的迷你气泡聊天窗位置 */
export function computeMiniChatPopoverLayout(input: {
  petCenterX: number;
  petTop: number;
  petBottom: number;
  viewportWidth: number;
  viewportHeight: number;
  topSafeOffset?: number;
}): MiniChatPopoverLayout {
  const margin = 10;
  const gap = 10;
  const topSafe = input.topSafeOffset ?? 56;
  const bottomSafe = 16;
  const width = Math.min(264, Math.max(216, input.viewportWidth - margin * 2));
  const preferredHeight = 248;

  const spaceAbove = input.petTop - topSafe - gap;
  const spaceBelow = input.viewportHeight - bottomSafe - input.petBottom - gap;

  const placement: 'above' | 'below' =
    spaceAbove >= preferredHeight || spaceAbove >= spaceBelow ? 'above' : 'below';

  const availableHeight = placement === 'above' ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(176, Math.min(preferredHeight, Math.floor(availableHeight)));

  const rawLeft = input.petCenterX - width / 2;
  const left = Math.max(margin, Math.min(input.viewportWidth - width - margin, Math.round(rawLeft)));

  const top =
    placement === 'above'
      ? Math.max(topSafe, Math.round(input.petTop - maxHeight - gap))
      : Math.min(input.viewportHeight - maxHeight - bottomSafe, Math.round(input.petBottom + gap));

  const arrowLeft = Math.max(22, Math.min(width - 22, Math.round(input.petCenterX - left)));

  return { left, top, width, maxHeight, placement, arrowLeft };
}
