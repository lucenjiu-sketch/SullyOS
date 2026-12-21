/**
 * 翻唱室独立存储（IndexedDB `sully-character-cover` + 本机 localStorage 配置）。
 *
 * - 成品音频单独存在独立库（与本地音乐 `sully-local-music` 同一策略），不挤爆主备份，
 *   并在 `utils/storageStats.ts` 归入「音乐」分类。
 * - Worker 网址与海绵 Cookie 仅存本机 localStorage，默认不进主备份，防分享泄露。
 */

import type { Song } from '../../context/MusicContext';
import type { MessageType, SongSheet } from '../../types';
import { audioExtensionFor } from './audioUtils';
import {
  CHARACTER_COVER_DB,
  COVER_CFG_KEY,
  COVER_PENDING_KEY,
  COVER_PREFS_KEY,
  COVER_VOICES_KEY,
} from './constants';
import { DEFAULT_HAIMIAN_STYLE, HAIMIAN_SINGING_STYLES, normalizeLyricSectionTags } from './lyrics';

const DB_VERSION = 1;
const STORE_WORKS = 'works';
const STORE_FILES = 'files';

export interface CoverWork {
  id: string;
  kind: 'cover' | 'original';
  title: string;
  characterId: string;
  characterName: string;
  /** 翻唱原唱名或备注信息 */
  note: string;
  createdAt: number;
  mime: string;
  extension: string;
  byteLength: number;
  durationSec?: number;
  lyrics?: string;
}

export interface CoverConfig {
  workerUrl: string;
  cookie: string;
}

export interface VoiceBinding {
  voiceId: string;
  title: string;
  updatedAt: number;
}

export interface CoverPrefs {
  styleId: string;
  styleText: string;
  pitchShift: number;
  originalVoice: 'unknown' | 'female' | 'male';
}

export interface PendingCoverJob {
  taskId: string;
  kind: 'cover' | 'original';
  title: string;
  note: string;
  characterId: string;
  characterName: string;
  expectedSourceVid: string;
  lyrics?: string;
  submittedAt: number;
}

// ── IndexedDB（独立库，两张表：works 元数据 + files 音频 Blob） ──

let dbPromise: Promise<IDBDatabase> | null = null;

function openCoverDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(CHARACTER_COVER_DB, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORKS)) {
        db.createObjectStore(STORE_WORKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('无法打开翻唱室本机曲库'));
    };
  });
  return dbPromise;
}

export function resetCoverDBCacheForTest(): void {
  dbPromise = null;
}

export async function listCoverWorks(): Promise<CoverWork[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openCoverDB();
  return new Promise<CoverWork[]>((resolve, reject) => {
    const tx = db.transaction(STORE_WORKS, 'readonly');
    const req = tx.objectStore(STORE_WORKS).getAll();
    req.onsuccess = () => {
      const rows = (Array.isArray(req.result) ? req.result : []) as CoverWork[];
      rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(rows);
    };
    req.onerror = () => reject(req.error || new Error('读取翻唱作品列表失败'));
  });
}

export async function saveCoverWork(
  input: {
    kind: 'cover' | 'original';
    title: string;
    characterId: string;
    characterName: string;
    note: string;
    lyrics?: string;
    durationSec?: number;
  },
  audio: Blob,
  sourceUrl: string,
): Promise<CoverWork> {
  const db = await openCoverDB();
  const mime = audio.type || 'audio/mp4';
  const extension = audioExtensionFor(mime, sourceUrl);
  const work: CoverWork = {
    id: `cover_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    kind: input.kind,
    title: input.title.trim() || '未命名',
    characterId: input.characterId,
    characterName: input.characterName || 'TA',
    note: input.note.trim(),
    createdAt: Date.now(),
    mime,
    extension,
    byteLength: audio.size,
    durationSec: input.durationSec,
    lyrics: input.lyrics?.trim() || undefined,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_WORKS, STORE_FILES], 'readwrite');
    tx.objectStore(STORE_WORKS).put(work);
    tx.objectStore(STORE_FILES).put(audio, work.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('保存翻唱成品失败'));
    tx.onabort = () => reject(tx.error || new Error('保存翻唱成品被中断（可能是手机存储空间不足）'));
  });
  return work;
}

export async function readCoverWorkFile(workId: string): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined' || !workId) return null;
  const db = await openCoverDB();
  return new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readonly');
    const req = tx.objectStore(STORE_FILES).get(workId);
    req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
    req.onerror = () => reject(req.error || new Error('读取翻唱音频失败'));
  });
}

export async function deleteCoverWork(workId: string): Promise<void> {
  if (typeof indexedDB === 'undefined' || !workId) return;
  const db = await openCoverDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_WORKS, STORE_FILES], 'readwrite');
    tx.objectStore(STORE_WORKS).delete(workId);
    tx.objectStore(STORE_FILES).delete(workId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('删除翻唱作品失败'));
  });
}

// ── 本机偏好、角色音色绑定与断线续等记录（均不进主备份） ──

function safeReadLS<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteLS(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function loadCoverConfig(): CoverConfig {
  const saved = safeReadLS<Partial<CoverConfig>>(COVER_CFG_KEY);
  return {
    workerUrl: typeof saved?.workerUrl === 'string' ? saved.workerUrl : '',
    cookie: typeof saved?.cookie === 'string' ? saved.cookie : '',
  };
}

export function saveCoverConfig(cfg: CoverConfig): void {
  safeWriteLS(COVER_CFG_KEY, {
    workerUrl: cfg.workerUrl.trim(),
    cookie: cfg.cookie.trim(),
  });
}

export function loadVoiceBindings(): Record<string, VoiceBinding> {
  const raw = safeReadLS<Record<string, unknown>>(COVER_VOICES_KEY);
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, VoiceBinding> = {};
  for (const [charId, item] of Object.entries(raw)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const voiceId = typeof rec.voiceId === 'number' ? String(rec.voiceId) : String(rec.voiceId || '');
    if (!voiceId) continue;
    result[charId] = {
      voiceId,
      title: typeof rec.title === 'string' ? rec.title : '',
      updatedAt: Number(rec.updatedAt) || 0,
    };
  }
  return result;
}

export function saveVoiceBinding(charId: string, binding: VoiceBinding): Record<string, VoiceBinding> {
  const next = { ...loadVoiceBindings(), [charId]: binding };
  safeWriteLS(COVER_VOICES_KEY, next);
  return next;
}

export function removeVoiceBinding(charId: string): Record<string, VoiceBinding> {
  const next = { ...loadVoiceBindings() };
  delete next[charId];
  safeWriteLS(COVER_VOICES_KEY, next);
  return next;
}

export function loadCoverPrefs(): CoverPrefs {
  const saved = safeReadLS<Partial<CoverPrefs>>(COVER_PREFS_KEY);
  const styleId = typeof saved?.styleId === 'string' ? saved.styleId : HAIMIAN_SINGING_STYLES[0].id;
  const styleText = typeof saved?.styleText === 'string' ? saved.styleText : DEFAULT_HAIMIAN_STYLE;
  const pitchShift = typeof saved?.pitchShift === 'number' && Number.isFinite(saved.pitchShift) ? saved.pitchShift : 0;
  const originalVoice =
    saved?.originalVoice === 'female' || saved?.originalVoice === 'male' ? saved.originalVoice : 'unknown';
  return { styleId, styleText, pitchShift, originalVoice };
}

export function saveCoverPrefs(prefs: CoverPrefs): void {
  safeWriteLS(COVER_PREFS_KEY, prefs);
}

export function loadPendingCoverJob(): PendingCoverJob | null {
  const saved = safeReadLS<Partial<PendingCoverJob>>(COVER_PENDING_KEY);
  if (!saved || typeof saved.taskId !== 'string' || !saved.taskId || typeof saved.title !== 'string') return null;
  if (saved.kind !== 'cover' && saved.kind !== 'original') return null;
  return {
    taskId: saved.taskId,
    kind: saved.kind,
    title: saved.title,
    note: String(saved.note || ''),
    characterId: String(saved.characterId || ''),
    characterName: String(saved.characterName || 'TA'),
    expectedSourceVid: String(saved.expectedSourceVid || ''),
    lyrics: typeof saved.lyrics === 'string' ? saved.lyrics : undefined,
    submittedAt: Number(saved.submittedAt) || 0,
  };
}

export function savePendingCoverJob(job: PendingCoverJob): void {
  safeWriteLS(COVER_PENDING_KEY, job);
}

export function clearPendingCoverJob(): void {
  try {
    localStorage.removeItem(COVER_PENDING_KEY);
  } catch {
    /* ignore */
  }
}

// ── 与音乐播放器、写歌 App 和私聊卡片的衔接 ──

function stableNegativeId(workId: string): number {
  let hash = 0;
  for (let i = 0; i < workId.length; i += 1) {
    hash = ((hash << 5) - hash + workId.charCodeAt(i)) | 0;
  }
  return -2_000_000 - (Math.abs(hash) % 1_000_000_000);
}

/** 构造可交给全局 MusicContext.playSong 播放的曲目对象（锁屏可控 + 歌词同步）。 */
export function buildCoverWorkSong(work: CoverWork): Song {
  const kindLabel = work.kind === 'cover' ? '翻唱' : '原创';
  return {
    id: stableNegativeId(work.id),
    name: work.title,
    artists: `${work.characterName || 'TA'}（${kindLabel}）`,
    album: work.note ? `翻唱室 · ${work.note}` : '翻唱室',
    albumPic: '',
    duration: work.durationSec || 0,
    fee: 0,
    local: true,
    coverWorkId: work.id,
    localMimeType: work.mime,
    localCoverStyle:
      work.kind === 'cover'
        ? 'linear-gradient(135deg, #e88ca5 0%, #9b7ede 100%)'
        : 'linear-gradient(135deg, #6fa3e8 0%, #9b7ede 100%)',
    customAuthorCharIds: work.characterId ? [work.characterId] : undefined,
    localLyrics: work.lyrics,
  };
}

/** 把「写歌 App」里的 SongSheet 转成原创演唱可用的带段落标签歌词。 */
export function extractLyricsFromSongSheet(song: SongSheet): string {
  const lines: string[] = [];
  let lastSection = '';
  for (const line of song.lines || []) {
    const content = (line.content || '').trim();
    if (!content) continue;
    const sec = (line.section || '').trim();
    if (sec && sec !== lastSection) {
      lines.push(`[${sec}]`);
      lastSection = sec;
    }
    lines.push(content);
  }
  return normalizeLyricSectionTags(lines.join('\n'));
}

/** 构造发往私聊的 music_card 载荷（复用现有消息类型，自动兼容主题、备份与上下文）。 */
export function buildCoverShareCardPayload(
  work: CoverWork,
  note?: string,
): { type: MessageType; content: string; metadata: Record<string, unknown> } {
  const kindLabel = work.kind === 'cover' ? '翻唱' : '原创演唱';
  const trimmedNote = (note || '').trim();
  const artists = `${work.characterName || 'TA'} · ${kindLabel}`;
  return {
    type: 'music_card',
    content: trimmedNote
      ? `分享了${work.characterName || 'TA'}的${kindLabel}《${work.title}》：${trimmedNote}`
      : `分享了${work.characterName || 'TA'}的${kindLabel}《${work.title}》`,
    metadata: {
      intent: 'cover_share',
      song: {
        songId: stableNegativeId(work.id),
        name: work.title,
        artists,
        albumPic: '',
      },
      coverWork: {
        workId: work.id,
        kind: work.kind,
        characterId: work.characterId,
        characterName: work.characterName,
        note: work.note || undefined,
        shareNote: trimmedNote || undefined,
      },
    },
  };
}
