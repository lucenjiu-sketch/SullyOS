/**
 * AI 生图核心引擎（OpenAI 兼容 + NovelAI 原生）。
 * 职责：
 * 1. 角色聊天提示词注入（按当前引擎/风格自动切中文自然语言 vs NAI 英文标签）
 * 2. 聊天输出标签提取（[[GEN_IMAGE:...]]），严格把预设词/画师串与对话上下文隔离
 * 3. 调用 OpenAI 兼容接口（含通用 GPT 与中转站 NAI 模式）与 NovelAI 原生接口（含 ZIP 解包）
 * 4. 可选保持原分辨率转高画质 JPG 节省空间
 * 5. 按 5 天或全部清理 AI 生成图片（严格只清 type === 'generated_image'，绝不动用户发图）
 */

import { unzipSync } from 'fflate';
import type { Message } from '../types';
import { DB, openDB } from './db';
import { deleteBlobRefIfUnreferenced, getBlobForRef, isBlobRef, putImageBlob } from './blobRef';
import {
  getActivePromptStyle,
  normalizeImageGenConfig,
  NOVELAI_BUILTIN_MODELS,
  type GeneratedImageEntry,
  type GeneratedImageMeta,
  type ImageGenConfig,
  type ImageGenPromptStyle,
  type NovelAiImageGenConfig,
  type OpenAiImageGenConfig,
} from './imageGenTypes';

const NOVELAI_DIRECT_GENERATE_URL = 'https://image.novelai.net/ai/generate-image';
const NOVELAI_DIRECT_VERIFY_URL = 'https://api.novelai.net/user/subscription';

export interface ParsedImageSegment {
  kind: 'text' | 'image';
  content: string;
}

/**
 * 从角色回复中切分普通文本与 [[GEN_IMAGE:...]] 标签，保持原顺序。
 * 容错支持全角括号 【【GEN_IMAGE:...】】 与空格大小写。
 */
export function extractGeneratedImageSegments(raw: string): ParsedImageSegment[] {
  if (!raw || typeof raw !== 'string') return [];
  const pattern = /(?:\[\[|【【)\s*GEN_IMAGE\s*[:：]\s*([\s\S]*?)(?:\]\]|】】)/gi;
  const segments: ParsedImageSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    const before = raw.slice(lastIndex, match.index);
    if (before.trim()) {
      segments.push({ kind: 'text', content: before });
    }
    const prompt = (match[1] || '').trim();
    if (prompt) {
      segments.push({ kind: 'image', content: prompt });
    }
    lastIndex = pattern.lastIndex;
  }

  const tail = raw.slice(lastIndex);
  if (tail.trim()) {
    segments.push({ kind: 'text', content: tail });
  }
  return segments;
}

export function hasGeneratedImageTag(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return /(?:\[\[|【【)\s*GEN_IMAGE\s*[:：]\s*[\s\S]+?(?:\]\]|】】)/i.test(raw);
}

/**
 * 注入到角色聊天 system prompt 的生图能力说明。
 * 只教角色输出简短的画面描述，绝不暴露用户在设置里填的画师串、正面/负面预设词。
 */
export function buildImageGenChatPrompt(config?: Partial<ImageGenConfig> | null): string {
  const norm = normalizeImageGenConfig(config);
  if (!norm.enabled) return '';

  const style = getActivePromptStyle(norm);
  if (style === 'nai') {
    return [
      '[发图 / 画面绘制能力]',
      '- 当你想主动发一张照片、自拍、风景、手绘图，或对方让你画图/发图时，在回复中使用标签：[[GEN_IMAGE: 英文画面标签]]。',
      '- 标签内请使用 NovelAI 风格的英文 Danbooru 标签（逗号分隔，描述人物外貌、表情、动作、服装、场景、光影和构图），例如：[[GEN_IMAGE: 1boy, white hair, blue eyes, holding warm coffee cup, cozy cafe window, snow outside, soft sunlight, upper body]]。',
      '- 标签内只写具体画面内容，不要写 masterpiece / best quality 等通用画质词或负面词，系统会在生成时自动补充。',
      '- 每次只发符合语境的图，不要每条消息都强行带图；标签前后可以正常说聊天的话。',
    ].join('\n');
  }

  return [
    '[发图 / 画面绘制能力]',
    '- 当你想主动发一张照片、自拍、风景、手绘图，或对方让你画图/发图时，在回复中使用标签：[[GEN_IMAGE: 画面描述]]。',
    '- 标签内请用清晰的中文自然语言描述具体画面内容（主体外貌、动作神态、服装、环境细节、光线氛围与构图），例如：[[GEN_IMAGE: 窗边木桌上放着一杯冒着热气的苹果茶，窗外下着细雪，暖黄色台灯光打在杯壁上，温馨治愈的插画构图]]。',
    '- 标签内只写具体画面描述，不要写画师串、质量预设词或负面提示词，系统会在生成时自动补充。',
    '- 每次只发符合语境的图，不要每条消息都强行带图；标签前后可以正常说聊天的话。',
  ].join('\n');
}

/**
 * 拼接 OpenAI 兼容接口的最终提示词（仅在生图请求瞬间使用，绝不写回聊天记录）。
 */
export function buildOpenAiFinalPrompt(scenePrompt: string, cfg: OpenAiImageGenConfig): {
  prompt: string;
  negativePrompt?: string;
} {
  const cleanScene = scenePrompt.trim();
  if (cfg.promptStyle === 'nai') {
    const pos = cfg.naiPositivePrompt.trim();
    const neg = cfg.naiNegativePrompt.trim();
    const combined = pos && cleanScene
      ? `${pos}, ${cleanScene}`
      : (cleanScene || pos);
    return {
      prompt: combined,
      negativePrompt: neg || undefined,
    };
  }

  const extra = cfg.extraPrompt.trim();
  const parts: string[] = [];
  if (extra) parts.push(extra);
  if (cleanScene) parts.push(cleanScene);
  return {
    prompt: parts.join('\n'),
  };
}

/**
 * 拼接 NovelAI 原生接口的正负面提示词（仅在生图请求瞬间使用，绝不写回聊天记录）。
 */
export function buildNovelAiFinalPrompt(scenePrompt: string, cfg: NovelAiImageGenConfig): {
  positive: string;
  negative: string;
} {
  const cleanScene = scenePrompt.trim();
  const pos = cfg.positivePrompt.trim();
  const positive = pos && cleanScene
    ? `${cleanScene}, ${pos}`
    : (cleanScene || pos);
  return {
    positive,
    negative: cfg.negativePrompt.trim(),
  };
}

function isNovelAiV4Model(model: string): boolean {
  const found = NOVELAI_BUILTIN_MODELS.find((m) => m.value === model);
  if (found) return found.isV4;
  return /nai-diffusion-4/i.test(model);
}

export function parseResolution(res: string): { width: number; height: number } {
  const match = /^(\d{3,4})\s*[x×]\s*(\d{3,4})$/i.exec((res || '').trim());
  if (!match) return { width: 832, height: 1216 };
  const width = Math.max(64, Math.min(2048, Number(match[1])));
  const height = Math.max(64, Math.min(2048, Number(match[2])));
  return { width, height };
}

/**
 * 计算 NovelAI Variety Boost 对应的 skip_cfg_above_sigma（按画面像素面积自动缩放）。
 */
export function computeVarietyBoostSigma(width: number, height: number, isV4: boolean): number {
  const baseSigma = isV4 ? 19 : 19;
  const ratio = Math.sqrt((width * height) / (832 * 1216));
  return Number((baseSigma * ratio).toFixed(4));
}

/**
 * 构建 NovelAI /ai/generate-image 请求体（自动区分 V4/V4.5 与 V3 结构）。
 */
export function buildNovelAiPayload(scenePrompt: string, cfg: NovelAiImageGenConfig, seed?: number): Record<string, any> {
  const { width, height } = parseResolution(cfg.resolution);
  const { positive, negative } = buildNovelAiFinalPrompt(scenePrompt, cfg);
  const configuredSeed = typeof cfg.seed === 'number' && cfg.seed > 0 ? Math.floor(cfg.seed) : undefined;
  const finalSeed = typeof seed === 'number'
    ? seed
    : (configuredSeed ?? Math.floor(Math.random() * 4294967295));
  const isV4 = isNovelAiV4Model(cfg.model);

  const parameters: Record<string, any> = {
    params_version: isV4 ? 3 : 1,
    width,
    height,
    scale: cfg.cfgScale,
    cfg_rescale: typeof cfg.cfgRescale === 'number' && Number.isFinite(cfg.cfgRescale) ? cfg.cfgRescale : 0,
    sampler: cfg.sampler,
    steps: cfg.steps,
    n_samples: 1,
    ucPreset: 0,
    qualityToggle: cfg.qualityToggle,
    seed: finalSeed,
    noise_schedule: cfg.schedule,
    negative_prompt: negative,
  };

  if (cfg.varietyBoost) {
    parameters.skip_cfg_above_sigma = computeVarietyBoostSigma(width, height, isV4);
  }

  if (isV4) {
    parameters.v4_prompt = {
      caption: {
        base_caption: positive,
        char_captions: [],
      },
      use_coords: false,
      use_order: true,
    };
    parameters.v4_negative_prompt = {
      caption: {
        base_caption: negative,
        char_captions: [],
      },
      legacy_uc: false,
    };
  } else {
    parameters.sm = cfg.smea;
    parameters.sm_dyn = cfg.smea && Boolean(cfg.smeaDyn);
  }

  return {
    input: positive,
    model: cfg.model,
    action: 'generate',
    parameters,
  };
}

/**
 * 从 NovelAI 返回的 ZIP 字节中提取第一张 PNG/图片字节。
 */
export function extractImageFromZipBytes(zipBytes: Uint8Array): { bytes: Uint8Array; mimeType: string } {
  const files = unzipSync(zipBytes);
  const entries = Object.entries(files);
  if (entries.length === 0) {
    throw new Error('NovelAI 返回的压缩包为空');
  }
  const imageEntry = entries.find(([name]) => /\.(png|jpe?g|webp)$/i.test(name)) || entries[0];
  const [name, bytes] = imageEntry;
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('NovelAI 返回的图片数据为空');
  }
  const lower = name.toLowerCase();
  const mimeType = lower.endsWith('.jpg') || lower.endsWith('.jpeg')
    ? 'image/jpeg'
    : lower.endsWith('.webp')
      ? 'image/webp'
      : 'image/png';
  return { bytes, mimeType };
}

function normalizeOpenAiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed;
}

function buildOpenAiEndpointUrl(baseUrl: string, suffix: string): string {
  const clean = normalizeOpenAiBaseUrl(baseUrl);
  if (!clean) throw new Error('请先填写 OpenAI 兼容接口的 Base URL');
  // 兼容用户已带 /v1 或未带 /v1 的写法
  if (/\/v1$/i.test(clean)) {
    return `${clean}${suffix}`;
  }
  return `${clean}/v1${suffix}`;
}

async function fetchWithOptionalProxy(
  targetUrl: string,
  requestMode: 'direct' | 'proxy',
  init: RequestInit,
): Promise<Response> {
  if (requestMode === 'proxy') {
    const headers = new Headers(init.headers || {});
    headers.set('X-ImageGen-Target', targetUrl);
    return fetch('/api/imagegen/proxy', {
      ...init,
      headers,
    });
  }
  return fetch(targetUrl, init);
}

function base64ToBlob(b64: string, mimeType = 'image/png'): Blob {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const binary = atob(clean.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function parseDataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw new Error('无法解析返回的 data URL 图片');
  }
  return base64ToBlob(match[2], match[1] || 'image/png');
}

async function fetchImageUrlToBlob(url: string, requestMode: 'direct' | 'proxy'): Promise<Blob> {
  if (url.startsWith('data:image/')) {
    return parseDataUrlToBlob(url);
  }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (blob.size > 0) return blob;
  } catch {
    if (requestMode === 'proxy') {
      const res = await fetchWithOptionalProxy(url, 'proxy', { method: 'GET' });
      if (!res.ok) throw new Error(`拉取生成图片失败 (HTTP ${res.status})`);
      const blob = await res.blob();
      if (blob.size > 0) return blob;
    }
    throw new Error('图片链接已返回，但浏览器拉取图片被跨域拦截（可尝试切到「同域转发」模式）');
  }
  throw new Error('拉取到的图片为空');
}

/**
 * 从 OpenAI 兼容响应（标准 images/generations 或 chat/completions 风格）中提取图片。
 */
export async function extractBlobFromOpenAiResponse(
  data: any,
  requestMode: 'direct' | 'proxy',
): Promise<Blob> {
  // 1) 标准 OpenAI /v1/images/generations: { data: [{ b64_json | url }] }
  const first = Array.isArray(data?.data) ? data.data[0] : null;
  if (first?.b64_json && typeof first.b64_json === 'string') {
    return base64ToBlob(first.b64_json, 'image/png');
  }
  if (first?.url && typeof first.url === 'string') {
    return fetchImageUrlToBlob(first.url, requestMode);
  }

  // 2) 部分中转站直接在顶层返回 image / url / b64_json
  if (typeof data?.b64_json === 'string' && data.b64_json) {
    return base64ToBlob(data.b64_json, 'image/png');
  }
  if (typeof data?.url === 'string' && data.url) {
    return fetchImageUrlToBlob(data.url, requestMode);
  }

  // 3) 兼容 chat/completions 返回 markdown 图片或 data URL
  const choiceContent = data?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') {
    const dataUrlMatch = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/.exec(choiceContent);
    if (dataUrlMatch) return parseDataUrlToBlob(dataUrlMatch[0]);
    const mdUrlMatch = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/.exec(choiceContent);
    if (mdUrlMatch) return fetchImageUrlToBlob(mdUrlMatch[1], requestMode);
    const bareUrlMatch = /(https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp)(?:\?[^\s"'<>]*)?)/i.exec(choiceContent);
    if (bareUrlMatch) return fetchImageUrlToBlob(bareUrlMatch[1], requestMode);
  }

  throw new Error('接口未返回可识别的图片数据');
}

/**
 * 拉取 OpenAI 兼容接口可用模型列表。
 */
export async function fetchOpenAiImageModels(cfg: OpenAiImageGenConfig): Promise<string[]> {
  const url = buildOpenAiEndpointUrl(cfg.baseUrl, '/models');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }
  const res = await fetchWithOptionalProxy(url, cfg.requestMode, {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`拉取模型失败 (HTTP ${res.status})${text ? `: ${text.slice(0, 140)}` : ''}`);
  }
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
  const ids: string[] = list
    .map((item: any) => (typeof item === 'string' ? item : String(item?.id || '').trim()))
    .filter(Boolean);
  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
}

/**
 * 调用 OpenAI 兼容接口生图。
 */
export async function generateWithOpenAi(scenePrompt: string, cfg: OpenAiImageGenConfig): Promise<Blob> {
  if (!cfg.baseUrl.trim()) throw new Error('请先在设置里填写 OpenAI 兼容生图的 Base URL');
  if (!cfg.model.trim()) throw new Error('请先在设置里填写生图模型名');

  const { prompt, negativePrompt } = buildOpenAiFinalPrompt(scenePrompt, cfg);
  const endpoint = buildOpenAiEndpointUrl(cfg.baseUrl, '/images/generations');

  const body: Record<string, any> = {
    model: cfg.model.trim(),
    prompt,
    n: 1,
  };
  if (cfg.size && cfg.size !== 'auto') body.size = cfg.size;
  if (cfg.quality && cfg.quality !== 'auto') body.quality = cfg.quality;
  if (cfg.promptStyle === 'nai') {
    if (negativePrompt) body.negative_prompt = negativePrompt;
    if (cfg.naiSampler) body.sampler = cfg.naiSampler;
    if (cfg.naiSchedule) body.noise_schedule = cfg.naiSchedule;
    if (typeof cfg.naiSteps === 'number' && cfg.naiSteps > 0) body.steps = Math.round(cfg.naiSteps);
    if (typeof cfg.naiCfgScale === 'number' && cfg.naiCfgScale > 0) {
      body.cfg_scale = cfg.naiCfgScale;
      body.scale = cfg.naiCfgScale;
    }
    if (typeof cfg.naiCfgRescale === 'number' && cfg.naiCfgRescale > 0) {
      body.cfg_rescale = cfg.naiCfgRescale;
    }
    if (typeof cfg.naiSeed === 'number' && cfg.naiSeed > 0) {
      body.seed = Math.floor(cfg.naiSeed);
    }
    if (cfg.naiVarietyBoost) {
      body.variety_boost = true;
    }
    if (typeof cfg.naiQualityToggle === 'boolean') {
      body.qualityToggle = cfg.naiQualityToggle;
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }

  const res = await fetchWithOptionalProxy(endpoint, cfg.requestMode, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const contentType = res.headers.get('content-type') || '';
  if (res.ok && contentType.startsWith('image/')) {
    const blob = await res.blob();
    if (blob.size > 0) return blob;
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    // 如果 /images/generations 返回 404/405，尝试走 /chat/completions 兜底（部分中转站把生图模型挂在 chat 接口）
    if (res.status === 404 || res.status === 405) {
      return generateWithOpenAiChatFallback(prompt, cfg, headers);
    }
    throw new Error(`生图请求失败 (HTTP ${res.status})${errText ? `: ${errText.slice(0, 180)}` : ''}`);
  }

  const json = await res.json();
  return extractBlobFromOpenAiResponse(json, cfg.requestMode);
}

async function generateWithOpenAiChatFallback(
  prompt: string,
  cfg: OpenAiImageGenConfig,
  headers: Record<string, string>,
): Promise<Blob> {
  const chatEndpoint = buildOpenAiEndpointUrl(cfg.baseUrl, '/chat/completions');
  const res = await fetchWithOptionalProxy(chatEndpoint, cfg.requestMode, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cfg.model.trim(),
      messages: [{ role: 'user', content: prompt }],
      stream: false,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`生图请求失败 (HTTP ${res.status})${errText ? `: ${errText.slice(0, 180)}` : ''}`);
  }
  const json = await res.json();
  return extractBlobFromOpenAiResponse(json, cfg.requestMode);
}

/**
 * 规范化 NovelAI 自定义反代 Base URL：
 * - 去掉末尾多余斜杠
 * - 如果用户直接粘贴了完整生图路径 (/ai/generate-image) 或验证路径 (/user/subscription)，统一剥离还原出 Base URL
 * - 保留自定义路径前缀（如 https://example.com/nai-proxy）
 */
export function normalizeNovelAiCustomBaseUrl(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed
    .replace(/\/ai\/generate-image$/i, '')
    .replace(/\/user\/subscription$/i, '')
    .replace(/\/+$/, '');
}

export function resolveNovelAiUrls(cfg: Pick<NovelAiImageGenConfig, 'requestMode' | 'customBaseUrl'>): {
  generateUrl: string;
  verifyUrl: string;
} {
  if (cfg.requestMode === 'direct') {
    return {
      generateUrl: NOVELAI_DIRECT_GENERATE_URL,
      verifyUrl: NOVELAI_DIRECT_VERIFY_URL,
    };
  }
  if (cfg.requestMode === 'custom') {
    const base = normalizeNovelAiCustomBaseUrl(cfg.customBaseUrl);
    if (!base) throw new Error('请填写 NovelAI 自定义反代地址');
    return {
      generateUrl: `${base}/ai/generate-image`,
      verifyUrl: `${base}/user/subscription`,
    };
  }
  return {
    generateUrl: '/api/novelai/generate',
    verifyUrl: '/api/novelai/generate?verify=1',
  };
}

/**
 * 验证 NovelAI Token（不消耗点数）。
 */
export async function verifyNovelAiToken(cfg: NovelAiImageGenConfig): Promise<{ tier?: number; anlas?: number }> {
  const token = cfg.apiToken.trim();
  if (!token) throw new Error('请先填写 NovelAI API Token');
  const { verifyUrl } = resolveNovelAiUrls(cfg);
  const res = await fetch(verifyUrl, {
    method: 'GET',
    headers: {
      Authorization: /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Token 验证失败 (HTTP ${res.status})${text ? `: ${text.slice(0, 140)}` : ''}`);
  }
  const json = await res.json().catch(() => ({}));
  const fixed = Number(json?.trainingStepsLeft?.fixedTrainingStepsLeft ?? 0);
  const purchased = Number(json?.trainingStepsLeft?.purchasedTrainingSteps ?? 0);
  return {
    tier: typeof json?.tier === 'number' ? json.tier : undefined,
    anlas: Number.isFinite(fixed + purchased) ? fixed + purchased : undefined,
  };
}

/**
 * 调用 NovelAI 原生接口生图。
 */
export async function generateWithNovelAi(scenePrompt: string, cfg: NovelAiImageGenConfig): Promise<Blob> {
  const token = cfg.apiToken.trim();
  if (!token) throw new Error('请先在设置里填写 NovelAI API Token');
  const { generateUrl } = resolveNovelAiUrls(cfg);
  const payload = buildNovelAiPayload(scenePrompt, cfg);

  const res = await fetch(generateUrl, {
    method: 'POST',
    headers: {
      Authorization: /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/x-zip-compressed, application/octet-stream, */*',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`NovelAI 生图失败 (HTTP ${res.status})${errText ? `: ${errText.slice(0, 180)}` : ''}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.startsWith('image/')) {
    const blob = await res.blob();
    if (blob.size > 0) return blob;
  }

  const buf = new Uint8Array(await res.arrayBuffer());
  const { bytes, mimeType } = extractImageFromZipBytes(buf);
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mimeType,
  });
}

/**
 * 可选：保持原分辨率将 PNG 转为高画质 JPG（quality = 0.92）以节省存储空间。
 * 关闭时原样返回无损 Blob，不做任何重编码。
 */
export async function maybeConvertBlobToJpeg(blob: Blob, convertToJpeg: boolean): Promise<Blob> {
  if (!convertToJpeg) return blob;
  if (blob.type === 'image/jpeg') return blob;
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return blob;
  }
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return blob;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0);
      const jpegBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((out) => resolve(out), 'image/jpeg', 0.92);
      });
      return jpegBlob && jpegBlob.size > 0 ? jpegBlob : blob;
    } finally {
      bitmap.close();
    }
  } catch {
    return blob;
  }
}

/**
 * 统一入口：根据当前配置生成图片并存入本地图片库（返回 blobref 令牌与条目）。
 */
export async function generateAndStoreImage(
  scenePrompt: string,
  rawConfig?: Partial<ImageGenConfig> | null,
): Promise<{ entry: GeneratedImageEntry; blob: Blob }> {
  const cfg = normalizeImageGenConfig(rawConfig);
  if (!cfg.enabled) {
    throw new Error('请先在「设置 → API 配置 → AI 生图」里开启生图功能');
  }

  const rawBlob = cfg.provider === 'novelai'
    ? await generateWithNovelAi(scenePrompt, cfg.novelai)
    : await generateWithOpenAi(scenePrompt, cfg.openai);

  const finalBlob = await maybeConvertBlobToJpeg(rawBlob, cfg.convertToJpeg);
  const ref = await putImageBlob(finalBlob);

  const entry: GeneratedImageEntry = {
    id: `genimg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ref,
    createdAt: Date.now(),
    provider: cfg.provider,
    model: cfg.provider === 'novelai' ? cfg.novelai.model : cfg.openai.model,
    mimeType: finalBlob.type || 'image/png',
    promptUsed: scenePrompt.trim(),
  };

  return { entry, blob: finalBlob };
}

/**
 * 过滤过期生图条目的纯函数（便于单元测试）。
 * olderThanMs <= 0 表示全部清理。
 */
export function partitionGeneratedImagesByAge(
  images: GeneratedImageEntry[],
  nowMs: number,
  olderThanMs: number,
): { keep: GeneratedImageEntry[]; remove: GeneratedImageEntry[] } {
  const keep: GeneratedImageEntry[] = [];
  const remove: GeneratedImageEntry[] = [];
  for (const img of images) {
    const expired = olderThanMs <= 0 || (nowMs - (img.createdAt || 0)) >= olderThanMs;
    if (expired) remove.push(img);
    else keep.push(img);
  }
  return { keep, remove };
}

async function readAllGeneratedImageMessages(): Promise<Message[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readonly');
    const store = tx.objectStore('messages');
    const results: Message[] = [];
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(results);
        return;
      }
      const msg = cursor.value as Message;
      if (msg && msg.type === 'generated_image') {
        results.push(msg);
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

export interface GeneratedImagesStats {
  totalImages: number;
  expiredImages: number;
  totalBytes: number;
}

/**
 * 统计当前用户空间里 AI 生成的图片数量与体积（不含用户自己发的图片）。
 */
export async function getGeneratedImagesStats(days = 5): Promise<GeneratedImagesStats> {
  const msgs = await readAllGeneratedImageMessages();
  const cutoffMs = Math.max(1, days) * 24 * 60 * 60 * 1000;
  const now = Date.now();
  let totalImages = 0;
  let expiredImages = 0;
  let totalBytes = 0;
  const seenRefs = new Set<string>();

  for (const msg of msgs) {
    const meta = msg.metadata?.generatedImage as GeneratedImageMeta | undefined;
    const images = Array.isArray(meta?.images) ? meta.images : [];
    for (const img of images) {
      totalImages += 1;
      if (now - (img.createdAt || msg.timestamp || 0) >= cutoffMs) {
        expiredImages += 1;
      }
      if (img.ref && isBlobRef(img.ref) && !seenRefs.has(img.ref)) {
        seenRefs.add(img.ref);
        try {
          const blob = await getBlobForRef(img.ref);
          if (blob) totalBytes += blob.size;
        } catch {
          // ignore unreadable blob
        }
      }
    }
  }
  return { totalImages, expiredImages, totalBytes };
}

export interface CleanupGeneratedImagesResult {
  deletedImageCount: number;
  updatedMessageCount: number;
  freedBytes: number;
}

/**
 * 清理 AI 生成的图片（严格只处理 type === 'generated_image'，不动用户发的图、表情包、头像等）。
 * - mode === 'expired'：清理超过 days 天（默认 5 天）的生图
 * - mode === 'all'：清理全部 AI 生图
 * 清理后保留消息与画面描述文本（退回文字卡片），彻底删掉无引用的本地图片 blob，不再进入备份。
 */
export async function cleanupGeneratedImages(options: {
  mode: 'expired' | 'all';
  days?: number;
  nowMs?: number;
}): Promise<CleanupGeneratedImagesResult> {
  const msgs = await readAllGeneratedImageMessages();
  const now = options.nowMs ?? Date.now();
  const olderThanMs = options.mode === 'all'
    ? 0
    : Math.max(1, options.days ?? 5) * 24 * 60 * 60 * 1000;

  let deletedImageCount = 0;
  let updatedMessageCount = 0;
  let freedBytes = 0;
  const refsToDelete = new Set<string>();

  for (const msg of msgs) {
    const meta = msg.metadata?.generatedImage as GeneratedImageMeta | undefined;
    const images = Array.isArray(meta?.images) ? meta.images : [];
    if (images.length === 0) continue;

    // 兼容早先未写 createdAt 的条目，回退用 msg.timestamp
    const normalized = images.map((img) => ({
      ...img,
      createdAt: img.createdAt || msg.timestamp || 0,
    }));
    const { keep, remove } = partitionGeneratedImagesByAge(normalized, now, olderThanMs);
    if (remove.length === 0) continue;

    const prevActive = typeof meta?.activeIndex === 'number' ? meta.activeIndex : 0;
    const prevActiveId = images[prevActive]?.id;
    let nextActiveIndex = keep.findIndex((item) => item.id === prevActiveId);
    if (nextActiveIndex < 0) nextActiveIndex = Math.max(0, keep.length - 1);

    await DB.updateMessageMetadata(msg.id, (prev: any) => ({
      ...(prev || {}),
      generatedImage: {
        ...(prev?.generatedImage || {}),
        prompt: prev?.generatedImage?.prompt || msg.content || '',
        images: keep,
        activeIndex: keep.length > 0 ? nextActiveIndex : 0,
      } satisfies GeneratedImageMeta,
    }));

    updatedMessageCount += 1;
    deletedImageCount += remove.length;
    for (const r of remove) {
      if (r.ref && isBlobRef(r.ref)) refsToDelete.add(r.ref);
    }
  }

  for (const ref of refsToDelete) {
    try {
      const blob = await getBlobForRef(ref);
      const size = blob?.size || 0;
      const deleted = await deleteBlobRefIfUnreferenced(ref);
      if (deleted) freedBytes += size;
    } catch {
      // ignore individual blob deletion failure
    }
  }

  return { deletedImageCount, updatedMessageCount, freedBytes };
}

export interface AutoGenTrackerState {
  initializedForCharId: string | null;
  seenIds: Set<number>;
}

/**
 * 自动生图候选筛选（纯函数，供 Chat.tsx 与单测共用）：
 * 1. 必须等待 `historyLoadedFor === charId` 后才完成该角色的首次初始化，绝不把异步加载出来的旧历史当成新消息；
 * 2. 切换角色时自动重置已见列表，等待新角色历史加载完成再初始化；
 * 3. 即使已初始化，也只对「尚未生图且在最近 maxAgeMs（默认 60 秒）内发出」的新卡片触发，彻底杜绝翻旧账扣额度。
 */
export function selectAutoGenerateCandidateIds(params: {
  tracker: AutoGenTrackerState;
  charId: string | null | undefined;
  historyLoadedFor: string | null | undefined;
  autoGenActive: boolean;
  messages: Array<Pick<Message, 'id' | 'type' | 'timestamp' | 'metadata'>>;
  nowMs?: number;
  maxAgeMs?: number;
}): number[] {
  const { tracker, charId, historyLoadedFor, autoGenActive, messages } = params;
  const nowMs = params.nowMs ?? Date.now();
  const maxAgeMs = params.maxAgeMs ?? 60_000;

  if (!charId) {
    tracker.initializedForCharId = null;
    tracker.seenIds.clear();
    return [];
  }

  // 切换角色后，必须先清空初始化标记，等待新角色的历史消息加载完毕
  if (tracker.initializedForCharId !== charId) {
    if (historyLoadedFor !== charId) {
      tracker.initializedForCharId = null;
      tracker.seenIds.clear();
      return [];
    }
    tracker.initializedForCharId = charId;
    tracker.seenIds = new Set(
      messages.filter((m) => m.type === 'generated_image').map((m) => m.id),
    );
    return [];
  }

  // 自动生图未开时，仍把新出现的卡片记为已见，避免之后打开开关时把旧卡片补画一遍
  if (!autoGenActive) {
    for (const m of messages) {
      if (m.type === 'generated_image') tracker.seenIds.add(m.id);
    }
    return [];
  }

  const candidates: number[] = [];
  for (const m of messages) {
    if (m.type !== 'generated_image') continue;
    if (tracker.seenIds.has(m.id)) continue;
    tracker.seenIds.add(m.id);
    const imgs = m.metadata?.generatedImage?.images;
    const hasImages = Array.isArray(imgs) && imgs.length > 0;
    if (hasImages) continue;
    const age = nowMs - (m.timestamp || 0);
    if (age <= maxAgeMs) {
      candidates.push(m.id);
    }
  }
  return candidates;
}
