/**
 * 安卓现实桥（第一档，仅在「糯米机」安卓外壳内生效）。
 *
 * - 状态感知：真实电量百分比、是否在充电、网络类型（WiFi/流量等）→ 注入私聊实时上下文。
 * - 现实小动作：手电筒（开/关）、音量（媒体/铃声/闹钟）、系统闹钟与倒计时 → 单次 API 隐藏标签触发。
 * - 设备本机配置存于 localStorage（不进 SullyOS 主备份），默认全关。
 */

export const ANDROID_REALITY_BRIDGE_KEY = 'sullyos_android_reality_bridge_v1';
export const ANDROID_REALITY_BRIDGE_CHANGED_EVENT = 'sully-android-reality-bridge-changed';

export type RealityActionKey = 'torch' | 'volume' | 'alarm';

export interface AndroidRealityBridgeConfig {
  /** 是否在私聊中把手机实时电量/充电/网络状态注入给角色 */
  perceptionEnabled: boolean;
  /** 是否允许角色在私聊回复中执行手机小动作（总开关） */
  actionsEnabled: boolean;
  /** 逐项授权：只有打开的动作才会写入提示词并允许执行 */
  actions: Record<RealityActionKey, boolean>;
}

export const DEFAULT_ANDROID_REALITY_BRIDGE_CONFIG: AndroidRealityBridgeConfig = {
  perceptionEnabled: false,
  actionsEnabled: false,
  actions: {
    torch: false,
    volume: false,
    alarm: false,
  },
};

export interface AndroidDeviceSnapshot {
  ok: boolean;
  batteryPercent: number;
  charging: boolean;
  batteryStatus?: number;
  networkType: 'wifi' | 'cellular' | 'ethernet' | 'vpn' | 'other' | 'none';
  metered: boolean;
  canTorch: boolean;
  canAlarm: boolean;
  canTimer: boolean;
}

export interface AndroidRealityNativeBridge {
  getDeviceRealityCapabilities?: () => string;
  getDeviceSnapshot?: () => string;
  setTorch?: (on: boolean) => string;
  setVolume?: (streamName: string, action: string, level: number) => string;
  setAlarm?: (hour: number, minute: number, label: string) => string;
  setTimer?: (seconds: number, label: string) => string;
}

export type ParsedDeviceAction =
  | { kind: 'torch'; on: boolean }
  | { kind: 'volume'; stream: 'media' | 'ring' | 'alarm'; op: 'up' | 'down' | 'mute' | 'set'; level: number }
  | { kind: 'alarm'; hour: number; minute: number; label: string }
  | { kind: 'timer'; seconds: number; label: string };

export interface DeviceActionExecResult {
  ok: boolean;
  message: string;
  reason?: string;
}

function getShellBridge(): AndroidRealityNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { __SullyPetShellBridge?: AndroidRealityNativeBridge }).__SullyPetShellBridge;
  return b && typeof b === 'object' ? b : null;
}

/** 是否运行在糯米机安卓外壳内（含旧版未带现实桥的 APK）。 */
export function hasAndroidPetShell(): boolean {
  return getShellBridge() !== null;
}

/** 是否运行在支持现实桥第一档的新版糯米机 APK 内。 */
export function hasAndroidRealityBridge(): boolean {
  const b = getShellBridge();
  return Boolean(
    b &&
      typeof b.getDeviceSnapshot === 'function' &&
      typeof b.setTorch === 'function' &&
      typeof b.setVolume === 'function' &&
      typeof b.setAlarm === 'function' &&
      typeof b.setTimer === 'function',
  );
}

// ── 本机配置读写（不进备份，跨组件实时同步） ──

export function loadAndroidRealityBridgeConfig(): AndroidRealityBridgeConfig {
  try {
    const raw = localStorage.getItem(ANDROID_REALITY_BRIDGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_ANDROID_REALITY_BRIDGE_CONFIG,
        actions: { ...DEFAULT_ANDROID_REALITY_BRIDGE_CONFIG.actions },
      };
    }
    const parsed = JSON.parse(raw) as Partial<AndroidRealityBridgeConfig>;
    return {
      perceptionEnabled: parsed.perceptionEnabled === true,
      actionsEnabled: parsed.actionsEnabled === true,
      actions: {
        torch: parsed.actions?.torch === true,
        volume: parsed.actions?.volume === true,
        alarm: parsed.actions?.alarm === true,
      },
    };
  } catch {
    return {
      ...DEFAULT_ANDROID_REALITY_BRIDGE_CONFIG,
      actions: { ...DEFAULT_ANDROID_REALITY_BRIDGE_CONFIG.actions },
    };
  }
}

export function saveAndroidRealityBridgeConfig(next: AndroidRealityBridgeConfig): AndroidRealityBridgeConfig {
  const normalized: AndroidRealityBridgeConfig = {
    perceptionEnabled: next.perceptionEnabled === true,
    actionsEnabled: next.actionsEnabled === true,
    actions: {
      torch: next.actions?.torch === true,
      volume: next.actions?.volume === true,
      alarm: next.actions?.alarm === true,
    },
  };
  try {
    localStorage.setItem(ANDROID_REALITY_BRIDGE_KEY, JSON.stringify(normalized));
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ANDROID_REALITY_BRIDGE_CHANGED_EVENT, { detail: normalized }));
  }
  return normalized;
}

export function updateAndroidRealityBridgeConfig(
  updater: (prev: AndroidRealityBridgeConfig) => AndroidRealityBridgeConfig,
): AndroidRealityBridgeConfig {
  return saveAndroidRealityBridgeConfig(updater(loadAndroidRealityBridgeConfig()));
}

// ── 状态感知（只读快照与提示词） ──

function safeParseJson<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function readDeviceSnapshot(): AndroidDeviceSnapshot | null {
  const b = getShellBridge();
  if (!b?.getDeviceSnapshot) return null;
  try {
    const parsed = safeParseJson<Partial<AndroidDeviceSnapshot>>(b.getDeviceSnapshot());
    if (!parsed || parsed.ok === false) return null;
    const net = parsed.networkType;
    const networkType =
      net === 'wifi' || net === 'cellular' || net === 'ethernet' || net === 'vpn' || net === 'other' || net === 'none'
        ? net
        : 'none';
    return {
      ok: true,
      batteryPercent: typeof parsed.batteryPercent === 'number' ? parsed.batteryPercent : -1,
      charging: parsed.charging === true,
      batteryStatus: typeof parsed.batteryStatus === 'number' ? parsed.batteryStatus : undefined,
      networkType,
      metered: parsed.metered !== false,
      canTorch: parsed.canTorch === true,
      canAlarm: parsed.canAlarm === true,
      canTimer: parsed.canTimer === true,
    };
  } catch {
    return null;
  }
}

export function formatNetworkLabel(networkType: AndroidDeviceSnapshot['networkType'], metered: boolean): string {
  switch (networkType) {
    case 'wifi':
      return 'WiFi';
    case 'cellular':
      return metered ? '移动流量' : '蜂窝网络';
    case 'ethernet':
      return '有线网络';
    case 'vpn':
      return 'VPN 网络';
    case 'none':
      return '无网络连接';
    default:
      return '其他网络';
  }
}

export function formatDeviceSnapshotSummary(snapshot: AndroidDeviceSnapshot | null): string {
  if (!snapshot) return '';
  const parts: string[] = [];
  if (snapshot.batteryPercent >= 0 && snapshot.batteryPercent <= 100) {
    const chargeText = snapshot.charging ? '充电中' : snapshot.batteryPercent <= 20 ? '电量偏低' : '未充电';
    parts.push(`电量 ${snapshot.batteryPercent}%（${chargeText}）`);
  }
  parts.push(`网络：${formatNetworkLabel(snapshot.networkType, snapshot.metered)}`);
  return parts.join(' · ');
}

/** 构建注入私聊实时状态的单行手机状态信息；未开启或不在新版糯米机内时返回空串。 */
export function buildDevicePerceptionPromptLine(
  cfg: AndroidRealityBridgeConfig = loadAndroidRealityBridgeConfig(),
  snapshotOverride?: AndroidDeviceSnapshot | null,
): string {
  if (!cfg.perceptionEnabled) return '';
  const snap = snapshotOverride !== undefined ? snapshotOverride : readDeviceSnapshot();
  if (!snap) return '';
  const summary = formatDeviceSnapshotSummary(snap);
  if (!summary) return '';
  return `[用户当前手机状态] ${summary}（仅作自然背景参考，不要每次都生硬播报，但在电量偏低、刚充电或语境合适时可以自然关心。）`;
}

// ── 现实小动作：提示词、标签解析与受控执行（单次 API 隐形标签） ──

export function getEnabledRealityActionKeys(cfg: AndroidRealityBridgeConfig): RealityActionKey[] {
  if (!cfg.actionsEnabled) return [];
  const list: RealityActionKey[] = [];
  if (cfg.actions.torch) list.push('torch');
  if (cfg.actions.volume) list.push('volume');
  if (cfg.actions.alarm) list.push('alarm');
  return list;
}

/** 仅当运行在新版糯米机内且至少开启了 1 项小动作时，生成对应的单次 API 隐藏标签说明。 */
export function buildDeviceActionPromptSection(
  cfg: AndroidRealityBridgeConfig = loadAndroidRealityBridgeConfig(),
  bridgeAvailable: boolean = hasAndroidRealityBridge(),
): string {
  if (!bridgeAvailable) return '';
  const enabled = getEnabledRealityActionKeys(cfg);
  if (!enabled.length) return '';

  const lines: string[] = [
    '[手机现实小动作（仅用户当前已授权项）]',
    '你可以在回复正文的末尾附加以下隐藏指令标签，帮用户在现实手机上执行一次小动作（标签会自动隐藏，不会显示给用户）：',
  ];
  if (enabled.includes('torch')) {
    lines.push('- 开关手电筒：[[DEVICE_ACTION:torch|on]] 或 [[DEVICE_ACTION:torch|off]]');
  }
  if (enabled.includes('volume')) {
    lines.push(
      '- 调节音量：[[DEVICE_ACTION:volume|media|set|40]]（类型支持 media/ring/alarm；操作支持 set|0-100、up、down、mute）',
    );
  }
  if (enabled.includes('alarm')) {
    lines.push(
      '- 设系统闹钟：[[DEVICE_ACTION:alarm|07:30|起床提醒]]（24小时制 HH:MM，备注可选）',
      '- 设系统倒计时：[[DEVICE_ACTION:timer|900|提醒事项]]（单位为秒，例如 15 分钟填 900）',
    );
  }
  lines.push(
    '严格约束：仅在用户明确要求或语境非常需要时才触发，绝不无故乱开手电筒或乱调音量；单轮回复最多输出 1 个 [[DEVICE_ACTION:...]] 标签，且绝不能伪造未列出的动作。',
  );
  return lines.join('\n');
}

const DEVICE_ACTION_TAG_RE = /\[\[DEVICE_ACTION:\s*([^\]]+?)\]\]/gi;

export function hasDeviceActionTag(text: string): boolean {
  return /\[\[DEVICE_ACTION:\s*[^\]]+?\]\]/i.test(text || '');
}

export function stripDeviceActionTags(text: string): string {
  if (!text) return '';
  return text
    .replace(DEVICE_ACTION_TAG_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseSingleDeviceAction(body: string): ParsedDeviceAction | null {
  const parts = body.split('|').map((s) => s.trim());
  const head = (parts[0] || '').toLowerCase();
  if (head === 'torch') {
    const val = (parts[1] || '').toLowerCase();
    if (val === 'on' || val === 'true' || val === '1' || val === '开') return { kind: 'torch', on: true };
    if (val === 'off' || val === 'false' || val === '0' || val === '关') return { kind: 'torch', on: false };
    return null;
  }
  if (head === 'volume') {
    const rawStream = (parts[1] || 'media').toLowerCase();
    const stream: 'media' | 'ring' | 'alarm' =
      rawStream === 'ring' || rawStream === '铃声'
        ? 'ring'
        : rawStream === 'alarm' || rawStream === '闹钟'
          ? 'alarm'
          : 'media';
    const rawOp = (parts[2] || '').toLowerCase();
    if (rawOp === 'up' || rawOp === 'down' || rawOp === 'mute') {
      return { kind: 'volume', stream, op: rawOp, level: 0 };
    }
    if (rawOp === 'set') {
      const level = Number(parts[3]);
      if (!Number.isFinite(level)) return null;
      return { kind: 'volume', stream, op: 'set', level: Math.max(0, Math.min(100, Math.round(level))) };
    }
    // 兼容简写 [[DEVICE_ACTION:volume|media|40]]
    const directLevel = Number(rawOp);
    if (rawOp !== '' && Number.isFinite(directLevel)) {
      return { kind: 'volume', stream, op: 'set', level: Math.max(0, Math.min(100, Math.round(directLevel))) };
    }
    return null;
  }
  if (head === 'alarm') {
    const timeStr = parts[1] || '';
    const m = timeStr.match(/^(\d{1,2})\s*[:：]\s*(\d{1,2})$/);
    if (!m) return null;
    const hour = Number(m[1]);
    const minute = Number(m[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return { kind: 'alarm', hour, minute, label: (parts[2] || '').slice(0, 60) };
  }
  if (head === 'timer') {
    const rawSec = Number(parts[1]);
    if (!Number.isFinite(rawSec) || rawSec < 1 || rawSec > 86400) return null;
    return { kind: 'timer', seconds: Math.round(rawSec), label: (parts[2] || '').slice(0, 60) };
  }
  return null;
}

/** 从 AI 回复文本中剥离所有 [[DEVICE_ACTION:...]] 标签，并返回解析出的合法动作列表（调用方单轮最多执行 1 个）。 */
export function extractDeviceActions(text: string): {
  cleanedText: string;
  actions: ParsedDeviceAction[];
  rawCount: number;
} {
  if (!text) return { cleanedText: '', actions: [], rawCount: 0 };
  const actions: ParsedDeviceAction[] = [];
  let rawCount = 0;
  const cleanedText = text
    .replace(DEVICE_ACTION_TAG_RE, (_, body: string) => {
      rawCount += 1;
      const parsed = parseSingleDeviceAction(body);
      if (parsed) actions.push(parsed);
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { cleanedText, actions, rawCount };
}

function actionCategoryOf(action: ParsedDeviceAction): RealityActionKey {
  if (action.kind === 'torch') return 'torch';
  if (action.kind === 'volume') return 'volume';
  return 'alarm';
}

export function executeDeviceAction(
  action: ParsedDeviceAction,
  options?: {
    config?: AndroidRealityBridgeConfig;
    /** 手动点「试一下」测试时跳过 AI 总开关检查，但仍要求处于新版糯米机内 */
    manualTest?: boolean;
  },
): DeviceActionExecResult {
  const b = getShellBridge();
  if (!b || !hasAndroidRealityBridge()) {
    return {
      ok: false,
      message: '当前未运行在新版糯米机安卓外壳内，无法执行手机现实动作。',
      reason: '需要更新并运行在新版糯米机 APK 内',
    };
  }
  if (!options?.manualTest) {
    const cfg = options?.config ?? loadAndroidRealityBridgeConfig();
    const key = actionCategoryOf(action);
    if (!cfg.actionsEnabled || !cfg.actions[key]) {
      const label = key === 'torch' ? '手电筒' : key === 'volume' ? '音量调节' : '闹钟与倒计时';
      return {
        ok: false,
        message: `未执行「${label}」：该手机动作开关未开启。`,
        reason: '开关未开启',
      };
    }
  }

  let rawJson: string | undefined;
  try {
    if (action.kind === 'torch') {
      rawJson = b.setTorch?.(action.on);
    } else if (action.kind === 'volume') {
      rawJson = b.setVolume?.(action.stream, action.op, action.level);
    } else if (action.kind === 'alarm') {
      rawJson = b.setAlarm?.(action.hour, action.minute, action.label);
    } else if (action.kind === 'timer') {
      rawJson = b.setTimer?.(action.seconds, action.label);
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : '原生桥接调用失败';
    return { ok: false, message: `手机动作执行失败：${reason}`, reason };
  }

  const res = safeParseJson<{ ok?: boolean; message?: string; reason?: string }>(rawJson);
  if (!res) {
    return { ok: false, message: '手机动作返回格式异常，请确认已安装最新版糯米机 APK。', reason: '返回异常' };
  }
  if (res.ok) {
    return { ok: true, message: res.message || '手机动作已执行' };
  }
  const reason = res.reason || '设备拒绝或不支持该动作';
  return { ok: false, message: `手机动作未成功：${reason}`, reason };
}
