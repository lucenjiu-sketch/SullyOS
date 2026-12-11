/**
 * AI 生图功能类型定义与默认值。
 * 独立文件，便于与上游同步时零冲突维护。
 */

export type ImageGenProvider = 'openai' | 'novelai';

/**
 * 提示词语言与风格：
 * - 'natural'：通用 / GPT / Flux 等自然语言描述（中文）
 * - 'nai'：NovelAI 标签风格（英文 danbooru tags）
 */
export type ImageGenPromptStyle = 'natural' | 'nai';

export type ImageGenRequestMode = 'direct' | 'proxy';

export type NovelAiRequestMode = 'proxy' | 'direct' | 'custom';

/** 用户保存的可命名提示词预设（通用/GPT 与 NAI 按 style 分开管理） */
export interface ImageGenPromptPreset {
  id: string;
  name: string;
  style: ImageGenPromptStyle;
  /** 正面预设词 / 画师串 */
  positive: string;
  /** 负面提示词（NAI 模式使用） */
  negative?: string;
  updatedAt: number;
}

export interface OpenAiImageGenConfig {
  requestMode: ImageGenRequestMode;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** OpenAI 兼容接口下可切换：通用/GPT（自然语言）或中转站 NAI（英文标签） */
  promptStyle: ImageGenPromptStyle;
  size: string;
  quality: string;
  /** 通用 / GPT 模式的补充正面预设词（生图时拼接，绝不进聊天上下文） */
  extraPrompt: string;
  /** 中转站 NAI 模式的画师串 / 正面质量提示词 */
  naiPositivePrompt: string;
  /** 中转站 NAI 模式的负面提示词 */
  naiNegativePrompt: string;
  /** 中转站 NAI 模式采样器 */
  naiSampler?: string;
  /** 中转站 NAI 模式噪声表 / 调度器 */
  naiSchedule?: string;
  /** 中转站 NAI 模式步数（留空不传） */
  naiSteps?: number;
  /** 中转站 NAI 模式 Scale / CFG（留空不传） */
  naiCfgScale?: number;
  /** 中转站 NAI 模式 Rescale（相关性调整，默认 0） */
  naiCfgRescale?: number;
  /** 中转站 NAI 模式种子（0 = 每次随机） */
  naiSeed?: number;
  /** 中转站 NAI 模式 Variety Boost */
  naiVarietyBoost?: boolean;
  /** 中转站 NAI 模式 Quality+ */
  naiQualityToggle?: boolean;
}

export interface NovelAiImageGenConfig {
  requestMode: NovelAiRequestMode;
  /** 当 requestMode === 'custom' 时使用的自定义反代地址 */
  customBaseUrl: string;
  apiToken: string;
  model: string;
  resolution: string;
  sampler: string;
  schedule: string;
  steps: number;
  cfgScale: number;
  /** 相关性调整（CFG Rescale，默认 0） */
  cfgRescale: number;
  /** 种子（0 = 每次随机） */
  seed: number;
  /** Variety Boost（画面多样性，按尺寸自动计算 skip_cfg_above_sigma） */
  varietyBoost: boolean;
  positivePrompt: string;
  negativePrompt: string;
  qualityToggle: boolean;
  smea: boolean;
  smeaDyn?: boolean;
}

export interface ImageGenConfig {
  /** 总开关：是否启用 AI 生图功能 */
  enabled: boolean;
  /** 角色发出照片卡片后是否自动调用生图（默认关闭） */
  autoGenerate: boolean;
  /** 当前生图引擎 */
  provider: ImageGenProvider;
  /** 自动转为高画质 JPG 节省空间（保持原分辨率，默认关闭） */
  convertToJpeg: boolean;
  /** 自动清理超过 5 天的 AI 生成图片（默认关闭） */
  autoCleanupEnabled: boolean;
  /** 自动清理天数，默认 5 天 */
  autoCleanupDays: number;
  /** 已保存的提示词预设列表 */
  promptPresets: ImageGenPromptPreset[];
  openai: OpenAiImageGenConfig;
  novelai: NovelAiImageGenConfig;
}

export interface GeneratedImageEntry {
  id: string;
  /** 本地图片库 blobref 令牌 */
  ref: string;
  createdAt: number;
  provider: ImageGenProvider;
  model?: string;
  mimeType?: string;
  /** 生成这张图时使用的角色场景描述（不含设置里的画师串/预设词） */
  promptUsed?: string;
}

export interface GeneratedImageMeta {
  /** 当前画面描述（角色输出，可由用户手动编辑） */
  prompt: string;
  /** 生成时的提示词风格标记 */
  promptStyle?: ImageGenPromptStyle;
  /** 已生成的所有版本（重 roll 追加，不覆盖旧图） */
  images: GeneratedImageEntry[];
  /** 当前选定展示在聊天气泡里的图片索引 */
  activeIndex: number;
}

export const DEFAULT_NAI_POSITIVE = 'masterpiece, best quality, amazing quality, very aesthetic, absurdres';
export const DEFAULT_NAI_NEGATIVE = 'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry';

export const NOVELAI_BUILTIN_MODELS: Array<{ value: string; label: string; isV4: boolean }> = [
  { value: 'nai-diffusion-4-5-full', label: 'NAI Diffusion V4.5 Full', isV4: true },
  { value: 'nai-diffusion-4-5-curated', label: 'NAI Diffusion V4.5 Curated', isV4: true },
  { value: 'nai-diffusion-4-full', label: 'NAI Diffusion V4 Full', isV4: true },
  { value: 'nai-diffusion-4-curated-preview', label: 'NAI Diffusion V4 Curated', isV4: true },
  { value: 'nai-diffusion-3', label: 'NAI Diffusion V3', isV4: false },
  { value: 'nai-diffusion-furry-3', label: 'NAI Diffusion Furry V3', isV4: false },
];

export const NOVELAI_RESOLUTIONS: Array<{ value: string; label: string }> = [
  { value: '512x768', label: '512×768 (小竖图 2:3)' },
  { value: '768x512', label: '768×512 (小横图 3:2)' },
  { value: '640x640', label: '640×640 (小方图 1:1)' },
  { value: '832x1216', label: '832×1216 (标准竖向 2:3)' },
  { value: '1216x832', label: '1216×832 (标准横向 3:2)' },
  { value: '1024x1024', label: '1024×1024 (标准方形 1:1)' },
  { value: '768x1280', label: '768×1280 (竖屏壁纸)' },
  { value: '1280x768', label: '1280×768 (横屏宽画)' },
  { value: '1024x1536', label: '1024×1536 (大竖图 2:3)' },
  { value: '1536x1024', label: '1536×1024 (大横图 3:2)' },
];

export const NOVELAI_SAMPLERS: Array<{ value: string; label: string }> = [
  { value: 'k_euler', label: 'Euler' },
  { value: 'k_euler_ancestral', label: 'Euler Ancestral' },
  { value: 'k_dpmpp_2s_ancestral', label: 'DPM++ 2S Ancestral' },
  { value: 'k_dpmpp_2m', label: 'DPM++ 2M' },
  { value: 'k_dpmpp_2m_sde', label: 'DPM++ 2M SDE' },
  { value: 'k_dpmpp_sde', label: 'DPM++ SDE' },
  { value: 'ddim_v3', label: 'DDIM' },
];

export const NOVELAI_SCHEDULES: Array<{ value: string; label: string }> = [
  { value: 'karras', label: 'Karras (推荐)' },
  { value: 'native', label: 'Native' },
  { value: 'exponential', label: 'Exponential' },
  { value: 'polyexponential', label: 'Polyexponential' },
];

export const OPENAI_IMAGE_SIZES: Array<{ value: string; label: string }> = [
  { value: 'auto', label: 'auto (默认)' },
  { value: '512x512', label: '512×512 (小方图 1:1)' },
  { value: '512x768', label: '512×768 (小竖图 2:3)' },
  { value: '768x512', label: '768×512 (小横图 3:2)' },
  { value: '640x640', label: '640×640 (小方图 1:1)' },
  { value: '768x1024', label: '768×1024 (中竖图 3:4)' },
  { value: '1024x768', label: '1024×768 (中横图 4:3)' },
  { value: '832x1216', label: '832×1216 (NAI 标准竖 2:3)' },
  { value: '1216x832', label: '1216×832 (NAI 标准横 3:2)' },
  { value: '1024x1024', label: '1024×1024 (标准方形 1:1)' },
  { value: '1024x1536', label: '1024×1536 (大竖图 2:3)' },
  { value: '1536x1024', label: '1536×1024 (大横图 3:2)' },
  { value: '1024x1792', label: '1024×1792 (竖屏 9:16)' },
  { value: '1792x1024', label: '1792×1024 (横屏 16:9)' },
];

export const OPENAI_IMAGE_QUALITIES: Array<{ value: string; label: string }> = [
  { value: 'auto', label: 'auto' },
  { value: 'low', label: 'low' },
  { value: 'medium', label: 'medium' },
  { value: 'high', label: 'high' },
  { value: 'standard', label: 'standard' },
  { value: 'hd', label: 'hd' },
];

export const DEFAULT_IMAGE_GEN_CONFIG: ImageGenConfig = {
  enabled: false,
  autoGenerate: false,
  provider: 'openai',
  convertToJpeg: false,
  autoCleanupEnabled: false,
  autoCleanupDays: 5,
  promptPresets: [],
  openai: {
    requestMode: 'direct',
    baseUrl: '',
    apiKey: '',
    model: '',
    promptStyle: 'natural',
    size: 'auto',
    quality: 'auto',
    extraPrompt: '',
    naiPositivePrompt: DEFAULT_NAI_POSITIVE,
    naiNegativePrompt: DEFAULT_NAI_NEGATIVE,
    naiSampler: 'k_euler',
    naiSchedule: 'karras',
    naiSteps: 28,
    naiCfgScale: 5.5,
    naiCfgRescale: 0,
    naiSeed: 0,
    naiVarietyBoost: false,
    naiQualityToggle: true,
  },
  novelai: {
    requestMode: 'proxy',
    customBaseUrl: '',
    apiToken: '',
    model: 'nai-diffusion-4-curated-preview',
    resolution: '832x1216',
    sampler: 'k_euler',
    schedule: 'karras',
    steps: 28,
    cfgScale: 5.5,
    cfgRescale: 0,
    seed: 0,
    varietyBoost: false,
    positivePrompt: DEFAULT_NAI_POSITIVE,
    negativePrompt: DEFAULT_NAI_NEGATIVE,
    qualityToggle: true,
    smea: false,
    smeaDyn: false,
  },
};

function normalizePromptPresets(raw: unknown): ImageGenPromptPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: ImageGenPromptPreset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ImageGenPromptPreset>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : '';
    if (!id || !name) continue;
    out.push({
      id,
      name,
      style: rec.style === 'nai' ? 'nai' : 'natural',
      positive: typeof rec.positive === 'string' ? rec.positive : '',
      negative: typeof rec.negative === 'string' ? rec.negative : undefined,
      updatedAt: typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) ? rec.updatedAt : Date.now(),
    });
  }
  return out;
}

export function normalizeImageGenConfig(raw?: Partial<ImageGenConfig> | null): ImageGenConfig {
  const base = DEFAULT_IMAGE_GEN_CONFIG;
  const openaiRaw = (raw?.openai || {}) as Partial<OpenAiImageGenConfig>;
  const naiRaw = (raw?.novelai || {}) as Partial<NovelAiImageGenConfig>;

  return {
    enabled: raw?.enabled === true,
    autoGenerate: raw?.autoGenerate === true,
    provider: raw?.provider === 'novelai' ? 'novelai' : 'openai',
    convertToJpeg: raw?.convertToJpeg === true,
    autoCleanupEnabled: raw?.autoCleanupEnabled === true,
    autoCleanupDays: typeof raw?.autoCleanupDays === 'number' && raw.autoCleanupDays > 0 ? Math.round(raw.autoCleanupDays) : 5,
    promptPresets: normalizePromptPresets(raw?.promptPresets),
    openai: {
      requestMode: openaiRaw.requestMode === 'proxy' ? 'proxy' : 'direct',
      baseUrl: typeof openaiRaw.baseUrl === 'string' ? openaiRaw.baseUrl : base.openai.baseUrl,
      apiKey: typeof openaiRaw.apiKey === 'string' ? openaiRaw.apiKey : base.openai.apiKey,
      model: typeof openaiRaw.model === 'string' ? openaiRaw.model : base.openai.model,
      promptStyle: openaiRaw.promptStyle === 'nai' ? 'nai' : 'natural',
      size: typeof openaiRaw.size === 'string' && openaiRaw.size ? openaiRaw.size : base.openai.size,
      quality: typeof openaiRaw.quality === 'string' && openaiRaw.quality ? openaiRaw.quality : base.openai.quality,
      extraPrompt: typeof openaiRaw.extraPrompt === 'string' ? openaiRaw.extraPrompt : base.openai.extraPrompt,
      naiPositivePrompt: typeof openaiRaw.naiPositivePrompt === 'string' ? openaiRaw.naiPositivePrompt : base.openai.naiPositivePrompt,
      naiNegativePrompt: typeof openaiRaw.naiNegativePrompt === 'string' ? openaiRaw.naiNegativePrompt : base.openai.naiNegativePrompt,
      naiSampler: typeof openaiRaw.naiSampler === 'string' ? openaiRaw.naiSampler : base.openai.naiSampler,
      naiSchedule: typeof openaiRaw.naiSchedule === 'string' ? openaiRaw.naiSchedule : base.openai.naiSchedule,
      naiSteps: typeof openaiRaw.naiSteps === 'number' && Number.isFinite(openaiRaw.naiSteps) ? openaiRaw.naiSteps : undefined,
      naiCfgScale: typeof openaiRaw.naiCfgScale === 'number' && Number.isFinite(openaiRaw.naiCfgScale) ? openaiRaw.naiCfgScale : undefined,
      naiCfgRescale: typeof openaiRaw.naiCfgRescale === 'number' && Number.isFinite(openaiRaw.naiCfgRescale) ? Math.max(0, Math.min(1, openaiRaw.naiCfgRescale)) : 0,
      naiSeed: typeof openaiRaw.naiSeed === 'number' && Number.isFinite(openaiRaw.naiSeed) && openaiRaw.naiSeed >= 0 ? Math.floor(openaiRaw.naiSeed) : 0,
      naiVarietyBoost: openaiRaw.naiVarietyBoost === true,
      naiQualityToggle: typeof openaiRaw.naiQualityToggle === 'boolean' ? openaiRaw.naiQualityToggle : true,
    },
    novelai: {
      requestMode: naiRaw.requestMode === 'direct' || naiRaw.requestMode === 'custom' ? naiRaw.requestMode : 'proxy',
      customBaseUrl: typeof naiRaw.customBaseUrl === 'string' ? naiRaw.customBaseUrl : '',
      apiToken: typeof naiRaw.apiToken === 'string' ? naiRaw.apiToken : '',
      model: typeof naiRaw.model === 'string' && naiRaw.model ? naiRaw.model : base.novelai.model,
      resolution: typeof naiRaw.resolution === 'string' && naiRaw.resolution ? naiRaw.resolution : base.novelai.resolution,
      sampler: typeof naiRaw.sampler === 'string' && naiRaw.sampler ? naiRaw.sampler : base.novelai.sampler,
      schedule: typeof naiRaw.schedule === 'string' && naiRaw.schedule ? naiRaw.schedule : base.novelai.schedule,
      steps: typeof naiRaw.steps === 'number' && Number.isFinite(naiRaw.steps) ? Math.max(1, Math.min(50, Math.round(naiRaw.steps))) : base.novelai.steps,
      cfgScale: typeof naiRaw.cfgScale === 'number' && Number.isFinite(naiRaw.cfgScale) ? Math.max(1, Math.min(20, naiRaw.cfgScale)) : base.novelai.cfgScale,
      cfgRescale: typeof naiRaw.cfgRescale === 'number' && Number.isFinite(naiRaw.cfgRescale) ? Math.max(0, Math.min(1, naiRaw.cfgRescale)) : 0,
      seed: typeof naiRaw.seed === 'number' && Number.isFinite(naiRaw.seed) && naiRaw.seed >= 0 ? Math.floor(naiRaw.seed) : 0,
      varietyBoost: naiRaw.varietyBoost === true,
      positivePrompt: typeof naiRaw.positivePrompt === 'string' ? naiRaw.positivePrompt : base.novelai.positivePrompt,
      negativePrompt: typeof naiRaw.negativePrompt === 'string' ? naiRaw.negativePrompt : base.novelai.negativePrompt,
      qualityToggle: typeof naiRaw.qualityToggle === 'boolean' ? naiRaw.qualityToggle : base.novelai.qualityToggle,
      smea: naiRaw.smea === true,
      smeaDyn: naiRaw.smeaDyn === true,
    },
  };
}

export function getActivePromptStyle(config?: Partial<ImageGenConfig> | null): ImageGenPromptStyle {
  const norm = normalizeImageGenConfig(config);
  if (norm.provider === 'novelai') return 'nai';
  return norm.openai.promptStyle;
}

let currentImageGenConfig: ImageGenConfig = DEFAULT_IMAGE_GEN_CONFIG;

export function setActiveImageGenConfig(config?: Partial<ImageGenConfig> | null): void {
  currentImageGenConfig = normalizeImageGenConfig(config);
}

export function getActiveImageGenConfig(): ImageGenConfig {
  return currentImageGenConfig;
}
