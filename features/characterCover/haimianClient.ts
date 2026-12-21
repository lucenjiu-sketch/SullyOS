/**
 * 海绵音乐客户端（经用户自建的独立 Cloudflare Worker 转发）。
 * 所有 Cookie 仅在本机与用户自建 Worker 之间传递，不落库、不进备份。
 */

import { normalizeHaimianCookie } from './cookie';
import { crc32Hex } from './audioUtils';

export type HaimianVoice = {
  id: string;
  title: string;
  status: number;
  /** 2 = 自己上传克隆，3 = 平台官方 */
  source: number;
  previewVid?: string;
};

export type HaimianSong = {
  itemId: string;
  title: string;
  vid: string;
  durationSec: number;
  artist?: string;
};

export type HaimianTaskResult = Record<string, unknown> & { status?: unknown; payload?: unknown };

export type HaimianEndpointConfig = {
  workerUrl: string;
  cookie: string;
};

export class HaimianRequestError extends Error {
  data: unknown;
  constructor(message: string, data?: unknown) {
    super(message);
    this.data = data;
  }
}

export function normalizeWorkerUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function requireEndpoint(cfg: HaimianEndpointConfig): { workerUrl: string; cookie: string } {
  const workerUrl = normalizeWorkerUrl(cfg.workerUrl);
  if (!workerUrl) throw new Error('请先点右上角「设置与指引」，填入你的 Cloudflare Worker 网址。');
  try {
    const parsed = new URL(workerUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('bad protocol');
    }
  } catch {
    throw new Error('Worker 网址格式不正确，应当以 https:// 开头。');
  }
  const cookie = normalizeHaimianCookie(cfg.cookie);
  if (!cookie) throw new Error('请先在「设置与指引」里填写海绵音乐 Cookie。');
  if (cookie.length > 24_000) throw new Error('Cookie 长度异常，请重新复制完整 Cookie。');
  return { workerUrl, cookie };
}

function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => globalThis.clearTimeout(timer));
}

async function callWorker<T>(
  cfg: HaimianEndpointConfig,
  action: string,
  fields: Record<string, unknown> = {},
  timeoutMs = 45_000,
): Promise<T> {
  const { workerUrl, cookie } = requireEndpoint(cfg);
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${workerUrl}/haimian`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ cookie, action, ...fields }),
      },
      timeoutMs,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(msg)) throw new Error('请求转发 Worker 超时，请检查网络连接或梯子状态。');
    throw new Error(`无法连接到转发 Worker（${msg}）。如使用 workers.dev 地址，请确认已开启梯子或绑定自定义域名。`);
  }
  const result = (await response.json().catch(() => ({}))) as { ok?: boolean; data?: T; error?: string };
  if (!response.ok || !result.ok) {
    throw new HaimianRequestError(result.error || `海绵音乐请求失败（HTTP ${response.status}）。`, result.data);
  }
  return result.data as T;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

function requireVoiceId(voiceId: string): number {
  if (!/^\d+$/.test(voiceId.trim())) throw new Error('角色音色 ID 应为数字，请重新选择或绑定音色。');
  return Number(voiceId.trim());
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readSong(value: unknown): HaimianSong | null {
  if (!value || typeof value !== 'object') return null;
  const outer = value as Record<string, unknown>;
  if (outer.item && typeof outer.item === 'object') return readSong(outer.item);
  if (outer.data && typeof outer.data === 'object') return readSong(outer.data);
  const itemId = outer.import_id ?? outer.item_id;
  if (itemId == null || !/^\d+$/.test(String(itemId))) return null;
  const duration = Number(outer.duration);
  return {
    itemId: String(itemId),
    title: readString(outer.title),
    vid: readString(outer.vid),
    durationSec: Number.isFinite(duration) && duration > 0 ? duration : 0,
  };
}

/** 分两步诊断：先测 Worker 是否连通，再测 Cookie 是否能读出音色列表。 */
export async function testHaimianConnection(
  cfg: HaimianEndpointConfig,
): Promise<{ workerOk: boolean; voiceCount: number; myVoiceCount: number; message: string }> {
  const workerUrl = normalizeWorkerUrl(cfg.workerUrl);
  if (!workerUrl) {
    return { workerOk: false, voiceCount: 0, myVoiceCount: 0, message: '请先填写 Cloudflare Worker 网址。' };
  }
  try {
    const healthResp = await fetchWithTimeout(`${workerUrl}/health`, { method: 'GET', cache: 'no-store' }, 15_000);
    const healthJson = (await healthResp.json().catch(() => ({}))) as { ok?: boolean; service?: string };
    if (!healthResp.ok || !healthJson.ok || healthJson.service !== 'sullyos-haimian-cover-worker') {
      return {
        workerOk: false,
        voiceCount: 0,
        myVoiceCount: 0,
        message: `Worker 网址可访问，但返回的不是翻唱室转发代码（HTTP ${healthResp.status}）。请确认已把指引里的完整代码粘贴并点了「部署」。`,
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      workerOk: false,
      voiceCount: 0,
      myVoiceCount: 0,
      message: `连不上这个 Worker 网址（${msg}）。请检查网址是否填错；若使用 *.workers.dev，国内需开梯子或在 Cloudflare 绑定自定义域名。`,
    };
  }

  const cookie = normalizeHaimianCookie(cfg.cookie);
  if (!cookie) {
    return {
      workerOk: true,
      voiceCount: 0,
      myVoiceCount: 0,
      message: 'Worker 已成功连上！接下来再填好海绵音乐 Cookie，就可以开始克隆音色和翻唱了。',
    };
  }

  try {
    const voices = await listHaimianVoices({ workerUrl, cookie });
    const myCount = voices.filter((v) => v.source === 2).length;
    return {
      workerOk: true,
      voiceCount: voices.length,
      myVoiceCount: myCount,
      message: `连接成功！Worker 正常，已读到 ${voices.length} 个可用音色（其中自己克隆的 ${myCount} 个）。`,
    };
  } catch (err) {
    return {
      workerOk: true,
      voiceCount: 0,
      myVoiceCount: 0,
      message: `Worker 已连上，但海绵 Cookie 校验失败：${formatHaimianError(err)}`,
    };
  }
}

export async function listHaimianVoices(cfg: HaimianEndpointConfig): Promise<HaimianVoice[]> {
  const data = await callWorker<{ voices?: unknown }>(cfg, 'voices');
  const list = Array.isArray(data.voices) ? data.voices : [];
  return list
    .flatMap((entry) => {
      const voice = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
      const id = voice.id ?? voice.voice_id;
      if (id == null || !/^\d+$/.test(String(id))) return [];
      const status = Number(voice.status);
      const source = Number(voice.source);
      return [
        {
          id: String(id),
          title: readString(voice.title) || readString(voice.name) || '未命名音色',
          status: Number.isFinite(status) ? status : 0,
          source: Number.isFinite(source) ? source : 0,
          previewVid: readString(voice.preview_vid) || undefined,
        },
      ];
    })
    .sort((a, b) => Number(a.source !== 2) - Number(b.source !== 2));
}

export async function getHaimianVoiceStatus(cfg: HaimianEndpointConfig, voiceId: string): Promise<number> {
  const data = await callWorker<{ data?: { status?: unknown } }>(cfg, 'voice-info', { voiceId });
  const status = Number(data.data?.status);
  return Number.isFinite(status) ? status : 0;
}

export async function uploadHaimianAudio(cfg: HaimianEndpointConfig, audio: Blob): Promise<{ vid: string }> {
  const { workerUrl, cookie } = requireEndpoint(cfg);
  const bytes = new Uint8Array(await audio.arrayBuffer());
  if (!bytes.byteLength) throw new Error('音频文件为空，无法上传。');
  const crc = crc32Hex(bytes);
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${workerUrl}/haimian/upload`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Haimian-Cookie': cookie,
          'X-Audio-CRC32': crc,
        },
        body: bytes,
      },
      240_000,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`上传音频到转发 Worker 失败：${msg}`);
  }
  const result = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    data?: { vid?: string };
    error?: string;
  };
  if (!response.ok || !result.ok || !result.data?.vid) {
    throw new Error(result.error || `上传音频失败（HTTP ${response.status}）。`);
  }
  return { vid: result.data.vid };
}

export async function registerHaimianVoice(
  cfg: HaimianEndpointConfig,
  vid: string,
  title: string,
): Promise<{ voiceId: string; status: number }> {
  const data = await callWorker<{ data?: { voice_id?: unknown; status?: unknown } }>(cfg, 'register-voice', {
    vid,
    title,
  });
  const voiceId = data.data?.voice_id;
  if (voiceId == null || !/^\d+$/.test(String(voiceId))) {
    throw new Error('音色注册没有返回 voice_id，请检查音频是否清晰且够长。');
  }
  const status = Number(data.data?.status);
  return { voiceId: String(voiceId), status: Number.isFinite(status) ? status : 0 };
}

export async function importHaimianSongByLink(cfg: HaimianEndpointConfig, shareLink: string): Promise<HaimianSong> {
  const data = await callWorker<Record<string, unknown>>(cfg, 'import-by-link', { shareLink });
  let song = readSong(data);
  for (let attempt = 0; song && (!song.vid || !song.durationSec) && attempt < 12; attempt += 1) {
    await delay(3000);
    const status = await callWorker<Record<string, unknown>>(cfg, 'import-status', { importId: song.itemId });
    const next = readSong(status);
    if (next) {
      song = {
        itemId: next.itemId,
        title: next.title || song.title,
        vid: next.vid || song.vid,
        durationSec: next.durationSec || song.durationSec,
      };
    }
  }
  if (!song) throw new Error('海绵音乐没有识别这首歌，请换一个非 VIP 版本或改传本地音频。');
  return song;
}

export async function importHaimianSongByVid(
  cfg: HaimianEndpointConfig,
  vid: string,
  title: string,
): Promise<HaimianSong> {
  const data = await callWorker<Record<string, unknown>>(cfg, 'import-by-vid', { vid, title }, 90_000);
  const song = readSong(data);
  if (!song) throw new Error('海绵音乐没有登记这首本地歌曲，请确认它是带主唱人声的常见音频格式。');
  return { ...song, vid: song.vid || vid, title: song.title || title };
}

type HaimianFileUrls = Record<string, { origin_video_url?: unknown; transcoding_video_url?: unknown }>;

export async function getHaimianSongFileUrls(cfg: HaimianEndpointConfig, vid: string): Promise<string[]> {
  const result = await callWorker<{ data?: { video_urls?: HaimianFileUrls } }>(cfg, 'video-url', { vid });
  const entry = result.data?.video_urls?.[vid];
  const candidates = [entry?.transcoding_video_url, entry?.origin_video_url];
  return Array.from(
    new Set(candidates.filter((url): url is string => typeof url === 'string' && /^https:\/\//i.test(url))),
  );
}

function readTaskId(value: unknown): string {
  const data = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const taskId = (tasks[0] as Record<string, unknown> | undefined)?.task_id ?? data.task_id;
  if (taskId == null || String(taskId).trim() === '') {
    throw new Error('海绵音乐没有返回任务 ID，请检查 Cookie、账号额度与音色状态。');
  }
  return String(taskId);
}

export async function submitHaimianCover(
  cfg: HaimianEndpointConfig,
  input: {
    voiceId: string;
    itemId: string;
    referenceVid?: string;
    duration?: number;
    title: string;
    lyrics: string;
    prompt: string;
  },
): Promise<string> {
  if (!/^\d+$/.test(input.itemId.trim())) throw new Error('参考歌曲还没有准备好，请重新选歌。');
  const data = await callWorker<{ data?: { task_id?: unknown; tasks?: Array<{ task_id?: unknown }> } }>(
    cfg,
    'submit-cover',
    {
      voiceId: requireVoiceId(input.voiceId),
      itemId: input.itemId.trim(),
      referenceVid: input.referenceVid?.trim() || undefined,
      duration: Number.isFinite(input.duration) && (input.duration ?? 0) > 0 ? input.duration : undefined,
      title: input.title,
      lyrics: input.lyrics,
      prompt: input.prompt,
    },
  );
  return readTaskId(data.data);
}

export async function submitHaimianOriginal(
  cfg: HaimianEndpointConfig,
  input: { voiceId: string; title: string; lyrics: string; prompt: string },
): Promise<string> {
  if (!input.lyrics.trim()) throw new Error('还没有歌词，请先输入歌词或从写歌 App 导入。');
  const data = await callWorker<{ data?: { task_id?: unknown; tasks?: Array<{ task_id?: unknown }> } }>(
    cfg,
    'submit-original',
    {
      voiceId: requireVoiceId(input.voiceId),
      title: input.title,
      lyrics: input.lyrics,
      prompt: input.prompt,
    },
  );
  return readTaskId(data.data);
}

export async function getHaimianTask(cfg: HaimianEndpointConfig, taskId: string): Promise<HaimianTaskResult> {
  if (!taskId.trim()) throw new Error('缺少任务 ID。');
  const result = await callWorker<{ data?: HaimianTaskResult }>(cfg, 'task', { taskId: taskId.trim() });
  return result.data ?? {};
}

export function readHaimianTaskPayload(task: HaimianTaskResult): Record<string, unknown> {
  if (task.payload && typeof task.payload === 'object') return task.payload as Record<string, unknown>;
  if (typeof task.payload === 'string') {
    try {
      return JSON.parse(task.payload) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

export function readHaimianSourceVid(task: HaimianTaskResult): string {
  const visit = (value: unknown, depth = 0): string => {
    if (!value || typeof value !== 'object' || depth > 10) return '';
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = visit(item, depth + 1);
        if (found) return found;
      }
      return '';
    }
    const record = value as Record<string, unknown>;
    if (typeof record.source_vid === 'string' && record.source_vid.trim()) return record.source_vid.trim();
    for (const nested of Object.values(record)) {
      const found = visit(nested, depth + 1);
      if (found) return found;
    }
    return '';
  };
  return visit({ ...task, payload: readHaimianTaskPayload(task) });
}

export function readHaimianTaskLyrics(task: HaimianTaskResult): string {
  const roots: unknown[] = [readHaimianTaskPayload(task), task];
  const seen = new Set<object>();
  const timed = /\[\d{1,3}:\d{1,2}(?:[.:]\d+)?\]/;
  const secondsOf = (value: unknown): number => {
    if (typeof value === 'number' && Number.isFinite(value)) return value > 1000 ? value / 1000 : value;
    if (typeof value !== 'string') return Number.NaN;
    const raw = value.trim();
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      const num = Number(raw);
      return num > 1000 ? num / 1000 : num;
    }
    const match = raw.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
    return match ? Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : Number.NaN;
  };
  const toLrc = (seconds: number, text: string) => {
    const minutes = Math.floor(Math.max(0, seconds) / 60);
    const remainder = Math.max(0, seconds) - minutes * 60;
    return `[${String(minutes).padStart(2, '0')}:${remainder.toFixed(2).padStart(5, '0')}]${text.trim()}`;
  };
  const visit = (value: unknown, depth = 0): string => {
    if (value == null || depth > 12) return '';
    if (typeof value === 'string') {
      const candidate = value.trim();
      if (timed.test(candidate)) return candidate;
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object') return visit(parsed, depth + 1);
      } catch {
        /* plain text */
      }
      return '';
    }
    if (typeof value !== 'object' || seen.has(value)) return '';
    seen.add(value);
    if (Array.isArray(value)) {
      const rows = value.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const item = entry as Record<string, unknown>;
        const line = item.text ?? item.lyric ?? item.content ?? item.words;
        const seconds = secondsOf(
          item.start_time ?? item.startTime ?? item.start_ms ?? item.start ?? item.time ?? item.timestamp,
        );
        return typeof line === 'string' && Number.isFinite(seconds) ? [{ seconds, line }] : [];
      });
      if (rows.length) return rows.sort((a, b) => a.seconds - b.seconds).map((r) => toLrc(r.seconds, r.line)).join('\n');
      for (const entry of value) {
        const found = visit(entry, depth + 1);
        if (found) return found;
      }
      return '';
    }
    const record = value as Record<string, unknown>;
    for (const key of ['lrc', 'lyrics', 'lyric', 'lyric_text', 'subtitle', 'subtitles', 'lyric_list', 'lyrics_list']) {
      const found = visit(record[key], depth + 1);
      if (found) return found;
    }
    for (const nested of Object.values(record)) {
      const found = visit(nested, depth + 1);
      if (found) return found;
    }
    return '';
  };
  for (const root of roots) {
    const found = visit(root);
    if (found) return found;
  }
  return '';
}

/** 优先无 Referer 直连 CDN（绕过防盗链且省流量）；失败时退回 Worker 转发。 */
export async function downloadHaimianSong(
  cfg: HaimianEndpointConfig,
  vid: string,
): Promise<{ audio: Blob; url: string }> {
  const { workerUrl, cookie } = requireEndpoint(cfg);
  const urls = await getHaimianSongFileUrls(cfg, vid);
  if (!urls.length) throw new Error('海绵音乐没有返回可用的成品地址。');
  for (const url of urls) {
    try {
      const direct = await fetchWithTimeout(url, { referrerPolicy: 'no-referrer' }, 180_000);
      if (!direct.ok) continue;
      const blob = await direct.blob();
      if (blob.size > 0) return { audio: blob, url };
    } catch {
      /* 尝试下一个地址或回退 Worker */
    }
  }
  const response = await fetchWithTimeout(
    `${workerUrl}/haimian`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cookie, action: 'download', vid }),
    },
    300_000,
  );
  if (!response.ok) {
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(result.error || `下载成品失败（HTTP ${response.status}）。`);
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error('下载到的成品是空文件，请重新生成。');
  return { audio: blob, url: urls[0] };
}

export function describeHaimianFailure(payload: Record<string, unknown>): string {
  const detail = [payload.err_message, payload.message, payload.fail_reason, payload.status_msg].find(
    (value) => typeof value === 'string' && value.trim(),
  );
  const text = typeof detail === 'string' ? detail : '';
  if (/版权/.test(text)) return '这首歌的歌词触发了海绵的版权限制，换一首试试。';
  if (/特殊字符/.test(text)) return '歌词里有海绵不接受的字符，去掉行内多余空格和特殊符号再试。';
  if (/违规|30000502/.test(text)) return '演唱描述被海绵的内容审核拦下了，把唱法换成英文术语再试。';
  return `海绵这次没有生成成功${text ? `：${text}` : '。换一首歌或稍后再试。'}`;
}

export function formatHaimianError(error: unknown): string {
  const text = error instanceof Error && error.message ? error.message : '出了点问题，请再试一次。';
  if (!/登录|login|401/i.test(text)) return text;
  return `${text.replace(/[。.!！]?$/, '')}。Cookie 可能填错或过期了：重新登录 haimian.com 后再复制一次完整 Cookie。`;
}

export function isTransientNetworkError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? '');
  return /Failed to fetch|NetworkError|network|ECONN|timeout|超时|HTTP 5\d\d/i.test(text);
}
