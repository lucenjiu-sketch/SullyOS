/**
 * 小红书笔记卡片图片提取、本地压缩缓存与上下文窗口策略。
 *
 * 设计目标：
 * 1. 从小红书 Lite/MCP 返回的详情里提取最多 4 张图片地址（去重、统一 https）
 * 2. 发卡片时通过同域代理拉取，并像私聊发图一样缩到最长边 600px JPEG 存入 blobref 图片池
 * 3. 发给对话模型时，仅在最近几轮窗口内附带图片（默认距历史末尾 <= 6 条，约 3 个来回），
 *    聊远后自动退回纯文字，避免老帖子图片反复烧 token
 */

import type { Message } from '../types';
import { deleteBlobRefIfUnreferenced, isBlobRef, putImageBlob } from './blobRef';
import { DB, openDB } from './db';
import { processImageToBlob } from './file';

/** 单张小红书卡片最多抓取并附带的图片张数。 */
export const XHS_CARD_MAX_IMAGES = 4;

/** 压缩尺寸与画质，对齐私聊发图标准以节省多模态 token 与本地空间。 */
export const XHS_CARD_IMAGE_MAX_WIDTH = 600;
export const XHS_CARD_IMAGE_QUALITY = 0.78;

/**
 * 仅在距上下文末尾不超过该条数时（约 3 个来回）向模型附带卡片图片，
 * 超出后自动退回纯文字（标题/正文/评论），不重复消耗图片 token。
 */
export const XHS_CARD_IMAGE_ACTIVE_WINDOW = 6;

/** 小红书卡片本地压缩图的默认保留天数，过期后自动清理释放手机与备份空间。 */
export const XHS_CARD_IMAGE_RETENTION_DAYS = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 判断一条小红书卡片消息的本地缓存图是否已超过保留天数。 */
export function isXhsCardImageExpired(
  timestamp: number | undefined,
  nowMs: number = Date.now(),
  days: number = XHS_CARD_IMAGE_RETENTION_DAYS,
): boolean {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) return false;
  const thresholdMs = Math.max(1, days) * DAY_MS;
  return nowMs - timestamp >= thresholdMs;
}

const FETCH_TIMEOUT_MS = 10_000;

const extractUrlFromImageItem = (item: any): string | undefined => {
  if (!item) return undefined;
  const raw = typeof item === 'string'
    ? item
    : item.urlDefault
      || item.url_default
      || item.url
      || item.urlPre
      || item.url_pre
      || item.info_list?.[0]?.url
      || item.infoList?.[0]?.url;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed.replace(/^http:\/\//i, 'https://');
};

/**
 * 从小红书原始笔记对象里提取最多 `limit` 张不重复的图片地址。
 * 兼容 `image_list` / `imageList` / `images` / `noteCard.image_list` 与 `coverUrl`。
 */
export function extractXhsImageUrls(rawNote: any, limit: number = XHS_CARD_MAX_IMAGES): string[] {
  if (!rawNote || typeof rawNote !== 'object') return [];
  const card = rawNote.noteCard || rawNote.note_card || rawNote.notecard;
  const lists = [
    rawNote.image_list,
    rawNote.imageList,
    rawNote.images,
    rawNote.imageUrls,
    card?.image_list,
    card?.imageList,
    card?.images,
  ];

  const seen = new Set<string>();
  const urls: string[] = [];
  const push = (candidate: any) => {
    if (urls.length >= limit) return;
    const url = extractUrlFromImageItem(candidate);
    if (!url || seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };

  for (const list of lists) {
    if (Array.isArray(list)) {
      for (const item of list) push(item);
    }
  }

  // 如果列表里没抓到，兜底尝试封面图
  if (urls.length === 0) {
    push(rawNote.coverUrl);
    push(rawNote.cover);
    push(card?.cover);
  }

  return urls;
}

/** 从小红书卡片 metadata.xhsNote 里读出有效的本地压缩图引用（最多 4 张）。 */
export function getXhsCardImageRefs(xhsNote: any, limit: number = XHS_CARD_MAX_IMAGES): string[] {
  const refs = Array.isArray(xhsNote?.imageRefs) ? xhsNote.imageRefs : [];
  return refs
    .filter((ref: unknown): ref is string => (
      typeof ref === 'string' && (isBlobRef(ref) || ref.startsWith('data:image/'))
    ))
    .slice(0, limit);
}

/** 判断某条历史消息里的 xhs_card 是否还在「附带图片」的活跃窗口内。 */
export function shouldAttachXhsCardImages(
  messageIndex: number,
  totalMessages: number,
  imageRefs: string[],
  activeWindow: number = XHS_CARD_IMAGE_ACTIVE_WINDOW,
): boolean {
  if (!imageRefs.length) return false;
  if (totalMessages <= 0 || messageIndex < 0) return false;
  return totalMessages - 1 - messageIndex < activeWindow;
}

async function fetchSingleXhsImageBlob(url: string): Promise<Blob | null> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const proxyUrl = `/api/imagegen/proxy?xhs=1&url=${encodeURIComponent(url)}`;
    const res = await fetch(proxyUrl, {
      method: 'GET',
      headers: { Accept: 'image/*' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.startsWith('image/')) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    if (!blob.type || !blob.type.startsWith('image/')) {
      return new Blob([blob], { type: contentType || 'image/jpeg' });
    }
    return blob;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * 通过同域代理抓取小红书笔记的前几张图，压缩到最长边 600px JPEG 并写入本地图片池。
 * 单张或全部失败均静默跳过，绝不阻塞笔记卡片发送。
 */
export async function fetchAndCompressXhsImages(
  urls: string[],
  limit: number = XHS_CARD_MAX_IMAGES,
): Promise<string[]> {
  const targets = Array.from(new Set(urls.filter(Boolean))).slice(0, limit);
  if (targets.length === 0) return [];

  const results = await Promise.all(targets.map(async (url): Promise<string | null> => {
    try {
      const rawBlob = await fetchSingleXhsImageBlob(url);
      if (!rawBlob) return null;
      const compressed = await processImageToBlob(rawBlob, {
        maxWidth: XHS_CARD_IMAGE_MAX_WIDTH,
        quality: XHS_CARD_IMAGE_QUALITY,
        forceJpeg: true,
        flattenGif: true,
      });
      return await putImageBlob(compressed);
    } catch {
      return null;
    }
  }));

  return results.filter((ref): ref is string => Boolean(ref));
}

async function readAllXhsCardMessagesWithImages(): Promise<Message[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readonly');
    const store = tx.objectStore('messages');
    const req = store.getAll();
    req.onsuccess = () => {
      const all = (req.result || []) as Message[];
      resolve(all.filter((m) => (
        m
        && m.type === 'xhs_card'
        && Array.isArray(m.metadata?.xhsNote?.imageRefs)
        && m.metadata.xhsNote.imageRefs.length > 0
      )));
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * 后台静默清理超过 5 天的小红书卡片本地压缩缓存图。
 * 严格只处理 `type === 'xhs_card'` 的 `metadata.xhsNote.imageRefs`：
 * 清理后卡片的标题、正文、评论、原帖链接与封面地址全部保留，无引用的本地 blob 从图片池彻底删掉。
 */
export async function cleanupExpiredXhsCardImages(options?: {
  days?: number;
  nowMs?: number;
}): Promise<{ updatedMessageCount: number; deletedRefCount: number }> {
  const days = Math.max(1, options?.days ?? XHS_CARD_IMAGE_RETENTION_DAYS);
  const nowMs = options?.nowMs ?? Date.now();
  const cards = await readAllXhsCardMessagesWithImages();
  let updatedMessageCount = 0;
  const refsToDelete = new Set<string>();

  for (const msg of cards) {
    if (!isXhsCardImageExpired(msg.timestamp, nowMs, days)) continue;
    const oldRefs: unknown[] = Array.isArray(msg.metadata?.xhsNote?.imageRefs)
      ? msg.metadata.xhsNote.imageRefs
      : [];
    if (oldRefs.length === 0) continue;

    await DB.updateMessageMetadata(msg.id, (prev: any) => {
      if (!prev?.xhsNote) return prev;
      const nextNote = { ...prev.xhsNote };
      delete nextNote.imageRefs;
      return { ...prev, xhsNote: nextNote };
    });

    updatedMessageCount += 1;
    for (const ref of oldRefs) {
      if (typeof ref === 'string' && isBlobRef(ref)) refsToDelete.add(ref);
    }
  }

  let deletedRefCount = 0;
  for (const ref of refsToDelete) {
    try {
      const deleted = await deleteBlobRefIfUnreferenced(ref);
      if (deleted) deletedRefCount += 1;
    } catch {
      // 单条 blob 删除失败不影响其余清理
    }
  }

  return { updatedMessageCount, deletedRefCount };
}
