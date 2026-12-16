import { useEffect, useRef, useSyncExternalStore } from 'react';

export const PET_REPLY_SYNC_CHANNEL = 'sullyos-pet-reply-sync-v1';
export const PET_ACTIVE_REPLIES_STORAGE_KEY = 'sullyos_floating_pet_active_replies_v1';
export const PET_STOP_REQUESTS_STORAGE_KEY = 'sullyos_floating_pet_stop_requests_v1';

/** 远端回复记录超过此时间未续心跳即视为失效（防止安卓后台杀掉悬浮窗后主界面永远卡在「正在输入…」） */
export const REMOTE_REPLY_TTL_MS = 3 * 60 * 1000;
export const REPLY_HEARTBEAT_INTERVAL_MS = 15_000;
export const STOP_TOMBSTONE_TTL_MS = 60_000;

interface ActiveReplyEntry {
  senderId: string;
  startedAt: number;
  updatedAt: number;
}

interface StopRequestEntry {
  senderId: string;
  stoppedAt: number;
}

type ActiveReplyMap = Record<string, ActiveReplyEntry>;
type StopRequestMap = Record<string, StopRequestEntry>;

type SyncMessage =
  | { type: 'reply-state'; charId: string; active: boolean; senderId: string; updatedAt: number }
  | { type: 'reply-stop'; charId: string; senderId: string; stoppedAt: number };

const WINDOW_ID = `win_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const stateListeners = new Set<() => void>();
const stopListeners = new Set<(charId: string) => void>();

let sharedChannel: BroadcastChannel | null = null;
let globalListenersAttached = false;

function readJsonMap<T>(key: string): Record<string, T> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(key: string, map: Record<string, T>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(map));
    }
  } catch {
    // 忽略隐私模式或配额限制
  }
}

function pruneActiveMap(map: ActiveReplyMap, now: number): ActiveReplyMap {
  const next: ActiveReplyMap = {};
  for (const [charId, entry] of Object.entries(map)) {
    if (
      entry &&
      typeof entry.senderId === 'string' &&
      typeof entry.updatedAt === 'number' &&
      now - entry.updatedAt <= REMOTE_REPLY_TTL_MS
    ) {
      next[charId] = entry;
    }
  }
  return next;
}

function pruneStopMap(map: StopRequestMap, now: number): StopRequestMap {
  const next: StopRequestMap = {};
  for (const [charId, entry] of Object.entries(map)) {
    if (
      entry &&
      typeof entry.senderId === 'string' &&
      typeof entry.stoppedAt === 'number' &&
      now - entry.stoppedAt <= STOP_TOMBSTONE_TTL_MS
    ) {
      next[charId] = entry;
    }
  }
  return next;
}

function notifyStateListeners(): void {
  stateListeners.forEach(listener => {
    try {
      listener();
    } catch {
      // 忽略单个订阅方异常
    }
  });
}

function notifyStopListeners(charId: string): void {
  stopListeners.forEach(listener => {
    try {
      listener(charId);
    } catch {
      // 忽略单个订阅方异常
    }
  });
}

function postSyncMessage(msg: SyncMessage): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    ensureGlobalTransport();
    sharedChannel?.postMessage(msg);
  } catch {
    // 忽略 BroadcastChannel 异常
  }
}

function handleIncomingSyncMessage(data: unknown): void {
  if (!data || typeof data !== 'object') return;
  const msg = data as Partial<SyncMessage>;
  if (!msg.charId || typeof msg.charId !== 'string' || msg.senderId === WINDOW_ID) return;
  if (msg.type === 'reply-state') {
    notifyStateListeners();
  } else if (msg.type === 'reply-stop') {
    notifyStopListeners(msg.charId);
    notifyStateListeners();
  }
}

function ensureGlobalTransport(): void {
  if (typeof window === 'undefined') return;
  if (!sharedChannel && typeof BroadcastChannel !== 'undefined') {
    try {
      sharedChannel = new BroadcastChannel(PET_REPLY_SYNC_CHANNEL);
      sharedChannel.onmessage = ev => handleIncomingSyncMessage(ev.data);
    } catch {
      sharedChannel = null;
    }
  }
  if (!globalListenersAttached) {
    globalListenersAttached = true;
    window.addEventListener('storage', ev => {
      if (ev.key === PET_ACTIVE_REPLIES_STORAGE_KEY) {
        notifyStateListeners();
      } else if (ev.key === PET_STOP_REQUESTS_STORAGE_KEY) {
        const stopMap = pruneStopMap(readJsonMap<StopRequestEntry>(PET_STOP_REQUESTS_STORAGE_KEY), Date.now());
        for (const [charId, entry] of Object.entries(stopMap)) {
          if (entry.senderId !== WINDOW_ID) {
            notifyStopListeners(charId);
          }
        }
        notifyStateListeners();
      }
    });
    window.addEventListener('pagehide', clearLocalWindowReplies);
    window.addEventListener('beforeunload', clearLocalWindowReplies);
  }
}

export function getReplySyncWindowId(): string {
  return WINDOW_ID;
}

/** 发布当前窗口对某角色的回复状态（开始 / 心跳续期 / 结束） */
export function publishLocalReplyState(charId: string, active: boolean, now = Date.now()): void {
  if (!charId) return;
  const map = pruneActiveMap(readJsonMap<ActiveReplyEntry>(PET_ACTIVE_REPLIES_STORAGE_KEY), now);
  if (active) {
    const prev = map[charId];
    map[charId] = {
      senderId: WINDOW_ID,
      startedAt: prev?.senderId === WINDOW_ID ? prev.startedAt : now,
      updatedAt: now,
    };
  } else if (map[charId]?.senderId === WINDOW_ID) {
    delete map[charId];
  }
  writeJsonMap(PET_ACTIVE_REPLIES_STORAGE_KEY, map);
  postSyncMessage({ type: 'reply-state', charId, active, senderId: WINDOW_ID, updatedAt: now });
  notifyStateListeners();
}

/** 清理本窗口登记的所有活跃回复（页面关闭/卸载时调用） */
export function clearLocalWindowReplies(): void {
  const now = Date.now();
  const map = pruneActiveMap(readJsonMap<ActiveReplyEntry>(PET_ACTIVE_REPLIES_STORAGE_KEY), now);
  const removed: string[] = [];
  for (const [charId, entry] of Object.entries(map)) {
    if (entry.senderId === WINDOW_ID) {
      delete map[charId];
      removed.push(charId);
    }
  }
  if (removed.length > 0) {
    writeJsonMap(PET_ACTIVE_REPLIES_STORAGE_KEY, map);
    for (const charId of removed) {
      postSyncMessage({ type: 'reply-state', charId, active: false, senderId: WINDOW_ID, updatedAt: now });
    }
    notifyStateListeners();
  }
}

/** 判断「另一个窗口」当前是否正在为该角色生成回复 */
export function isRemoteReplyActive(charId?: string | null, now = Date.now()): boolean {
  if (!charId) return false;
  const map = readJsonMap<ActiveReplyEntry>(PET_ACTIVE_REPLIES_STORAGE_KEY);
  const entry = map[charId];
  if (!entry || entry.senderId === WINDOW_ID) return false;
  return now - entry.updatedAt <= REMOTE_REPLY_TTL_MS;
}

/** 检查自 localStartedAt 之后是否收到过来自其他窗口的停止指令（兜底后台 WebView 休眠错过 BroadcastChannel） */
export function hasPendingRemoteStop(charId: string, localStartedAt: number, now = Date.now()): boolean {
  if (!charId) return false;
  const stopMap = pruneStopMap(readJsonMap<StopRequestEntry>(PET_STOP_REQUESTS_STORAGE_KEY), now);
  const entry = stopMap[charId];
  if (!entry || entry.senderId === WINDOW_ID) return false;
  return entry.stoppedAt >= localStartedAt - 1000;
}

/** 向其他窗口发送「停止回复」指令，并立刻清掉本侧看到的远端等待状态 */
export function requestRemoteReplyStop(charId: string, now = Date.now()): void {
  if (!charId) return;
  const activeMap = pruneActiveMap(readJsonMap<ActiveReplyEntry>(PET_ACTIVE_REPLIES_STORAGE_KEY), now);
  if (activeMap[charId] && activeMap[charId].senderId !== WINDOW_ID) {
    delete activeMap[charId];
    writeJsonMap(PET_ACTIVE_REPLIES_STORAGE_KEY, activeMap);
  }
  const stopMap = pruneStopMap(readJsonMap<StopRequestEntry>(PET_STOP_REQUESTS_STORAGE_KEY), now);
  stopMap[charId] = { senderId: WINDOW_ID, stoppedAt: now };
  writeJsonMap(PET_STOP_REQUESTS_STORAGE_KEY, stopMap);
  postSyncMessage({ type: 'reply-stop', charId, senderId: WINDOW_ID, stoppedAt: now });
  notifyStateListeners();
}

export function subscribeRemoteReplyState(listener: () => void): () => void {
  ensureGlobalTransport();
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function subscribeRemoteStopRequest(listener: (charId: string) => void): () => void {
  ensureGlobalTransport();
  stopListeners.add(listener);
  return () => {
    stopListeners.delete(listener);
  };
}

export interface UseCrossWindowReplySyncOptions {
  charId?: string | null;
  /** 本窗口当前是否正在等待该角色回复 */
  isLocalTyping: boolean;
  /** 收到其他窗口发来的停止指令时调用（在本窗口真正 abort 请求） */
  onRemoteStop: (charId: string) => void;
  /** 其他窗口开始回复时调用（可用于顺手刷新刚发送的用户消息） */
  onRemoteStarted?: (charId: string) => void;
  /** 其他窗口的回复结束时调用（可用于顺手刷新聊天记录） */
  onRemoteFinished?: (charId: string) => void;
}

/**
 * 双向同步「悬浮窗 ↔ 主聊天页」的正在输入状态与停止指令。
 * 返回 isRemoteTyping：另一个窗口当前是否正在为同一个角色等回复。
 */
export function useCrossWindowReplySync({
  charId,
  isLocalTyping,
  onRemoteStop,
  onRemoteStarted,
  onRemoteFinished,
}: UseCrossWindowReplySyncOptions): boolean {
  const isRemoteTyping = useSyncExternalStore(
    subscribeRemoteReplyState,
    () => isRemoteReplyActive(charId),
    () => false,
  );

  const isLocalTypingRef = useRef(isLocalTyping);
  isLocalTypingRef.current = isLocalTyping;
  const localStartedAtRef = useRef<number>(0);
  const onRemoteStopRef = useRef(onRemoteStop);
  onRemoteStopRef.current = onRemoteStop;
  const onRemoteStartedRef = useRef(onRemoteStarted);
  onRemoteStartedRef.current = onRemoteStarted;
  const onRemoteFinishedRef = useRef(onRemoteFinished);
  onRemoteFinishedRef.current = onRemoteFinished;

  // 1. 本窗口开始/结束回复时广播 & 定时续心跳；醒来时补查是否被另一侧点停
  useEffect(() => {
    if (!charId || !isLocalTyping) return;
    const startedAt = Date.now();
    localStartedAtRef.current = startedAt;
    publishLocalReplyState(charId, true, startedAt);

    const checkMissedStop = () => {
      if (hasPendingRemoteStop(charId, startedAt)) {
        onRemoteStopRef.current(charId);
        return true;
      }
      return false;
    };

    const heartbeat = window.setInterval(() => {
      if (!checkMissedStop()) {
        publishLocalReplyState(charId, true);
      }
    }, REPLY_HEARTBEAT_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkMissedStop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      publishLocalReplyState(charId, false);
    };
  }, [charId, isLocalTyping]);

  // 2. 监听其他窗口发来的实时停止指令
  useEffect(() => {
    if (!charId) return;
    return subscribeRemoteStopRequest(targetCharId => {
      if (targetCharId === charId && isLocalTypingRef.current) {
        onRemoteStopRef.current(charId);
      }
    });
  }, [charId]);

  // 3. 远端正在输入时，定时检查是否超时过期（防止远端被系统强杀后界面一直亮着）
  useEffect(() => {
    if (!charId || !isRemoteTyping) return;
    const timer = window.setInterval(() => {
      if (!isRemoteReplyActive(charId)) {
        notifyStateListeners();
      }
    }, REPLY_HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [charId, isRemoteTyping]);

  // 4. 远端回复状态切换时，通知本窗口刷新最新消息（开始时拉新发的用户消息，结束时拉新回复）
  const prevRemoteRef = useRef<{ charId?: string | null; active: boolean }>({ charId, active: false });
  useEffect(() => {
    const prev = prevRemoteRef.current;
    prevRemoteRef.current = { charId, active: isRemoteTyping };
    if (charId && prev.charId === charId && !prev.active && isRemoteTyping) {
      onRemoteStartedRef.current?.(charId);
    } else if (charId && prev.charId === charId && prev.active && !isRemoteTyping) {
      onRemoteFinishedRef.current?.(charId);
    }
  }, [charId, isRemoteTyping]);

  return isRemoteTyping;
}
