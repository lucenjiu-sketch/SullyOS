import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import {
  buildImageGenChatPrompt,
  buildNovelAiFinalPrompt,
  buildNovelAiPayload,
  buildOpenAiFinalPrompt,
  extractBlobFromOpenAiResponse,
  extractGeneratedImageSegments,
  extractImageFromZipBytes,
  hasGeneratedImageTag,
  partitionGeneratedImagesByAge,
} from './imageGen';
import {
  DEFAULT_IMAGE_GEN_CONFIG,
  getActivePromptStyle,
  normalizeImageGenConfig,
  type GeneratedImageEntry,
} from './imageGenTypes';

describe('imageGen core engine', () => {
  it('switches character chat prompt language based on provider and OpenAI promptStyle', () => {
    const offCfg = normalizeImageGenConfig({ enabled: false });
    expect(buildImageGenChatPrompt(offCfg)).toBe('');

    const openaiGpt = normalizeImageGenConfig({
      enabled: true,
      provider: 'openai',
      openai: { ...DEFAULT_IMAGE_GEN_CONFIG.openai, promptStyle: 'natural', extraPrompt: 'SECRET_ARTIST_TAG' },
    });
    expect(getActivePromptStyle(openaiGpt)).toBe('natural');
    const gptPrompt = buildImageGenChatPrompt(openaiGpt);
    expect(gptPrompt).toContain('[[GEN_IMAGE:');
    expect(gptPrompt).toContain('中文自然语言');
    // 绝不把设置里的预设词泄露给对话模型
    expect(gptPrompt).not.toContain('SECRET_ARTIST_TAG');

    const openaiNai = normalizeImageGenConfig({
      enabled: true,
      provider: 'openai',
      openai: {
        ...DEFAULT_IMAGE_GEN_CONFIG.openai,
        promptStyle: 'nai',
        naiPositivePrompt: 'SECRET_NAI_ARTIST',
        naiNegativePrompt: 'SECRET_NEG',
      },
    });
    expect(getActivePromptStyle(openaiNai)).toBe('nai');
    const relayNaiPrompt = buildImageGenChatPrompt(openaiNai);
    expect(relayNaiPrompt).toContain('英文 Danbooru 标签');
    expect(relayNaiPrompt).not.toContain('SECRET_NAI_ARTIST');
    expect(relayNaiPrompt).not.toContain('SECRET_NEG');

    const nativeNai = normalizeImageGenConfig({
      enabled: true,
      provider: 'novelai',
    });
    expect(getActivePromptStyle(nativeNai)).toBe('nai');
    expect(buildImageGenChatPrompt(nativeNai)).toContain('英文 Danbooru 标签');
  });

  it('extracts [[GEN_IMAGE:...]] segments in order and handles fullwidth brackets', () => {
    const raw = '小机马上为你绘制——\n[[GEN_IMAGE: 窗边一杯冒着热气的苹果茶，窗外飘雪]]\n铛铛！出炉啦！';
    expect(hasGeneratedImageTag(raw)).toBe(true);
    const segments = extractGeneratedImageSegments(raw);
    expect(segments).toEqual([
      { kind: 'text', content: '小机马上为你绘制——\n' },
      { kind: 'image', content: '窗边一杯冒着热气的苹果茶，窗外飘雪' },
      { kind: 'text', content: '\n铛铛！出炉啦！' },
    ]);

    const fullwidth = '给你看：【【GEN_IMAGE：1girl, blue eyes, smiling】】';
    expect(hasGeneratedImageTag(fullwidth)).toBe(true);
    expect(extractGeneratedImageSegments(fullwidth)).toEqual([
      { kind: 'text', content: '给你看：' },
      { kind: 'image', content: '1girl, blue eyes, smiling' },
    ]);
  });

  it('builds final OpenAI prompts for both natural and relay-NAI modes', () => {
    const natural = buildOpenAiFinalPrompt('一只白猫趴在窗台', {
      ...DEFAULT_IMAGE_GEN_CONFIG.openai,
      promptStyle: 'natural',
      extraPrompt: '【正面预设词】柔和日系插画风',
    });
    expect(natural.prompt).toBe('【正面预设词】柔和日系插画风\n一只白猫趴在窗台');
    expect(natural.negativePrompt).toBeUndefined();

    const nai = buildOpenAiFinalPrompt('1boy, white hair', {
      ...DEFAULT_IMAGE_GEN_CONFIG.openai,
      promptStyle: 'nai',
      naiPositivePrompt: 'masterpiece, best quality',
      naiNegativePrompt: 'lowres, bad hands',
    });
    expect(nai.prompt).toBe('masterpiece, best quality, 1boy, white hair');
    expect(nai.negativePrompt).toBe('lowres, bad hands');
  });

  it('builds NovelAI V4 and V3 payloads correctly', () => {
    const v4Cfg = {
      ...DEFAULT_IMAGE_GEN_CONFIG.novelai,
      model: 'nai-diffusion-4-curated-preview',
      resolution: '832x1216',
      steps: 28,
      cfgScale: 6,
      positivePrompt: 'masterpiece, best quality',
      negativePrompt: 'lowres',
    };
    const v4 = buildNovelAiPayload('1girl, silver hair', v4Cfg, 12345);
    expect(v4.model).toBe('nai-diffusion-4-curated-preview');
    expect(v4.parameters.width).toBe(832);
    expect(v4.parameters.height).toBe(1216);
    expect(v4.parameters.seed).toBe(12345);
    expect(v4.parameters.v4_prompt.caption.base_caption).toBe('1girl, silver hair, masterpiece, best quality');
    expect(v4.parameters.v4_negative_prompt.caption.base_caption).toBe('lowres');
    expect(v4.parameters.sm).toBeUndefined();

    const v3Cfg = {
      ...v4Cfg,
      model: 'nai-diffusion-3',
      smea: true,
      smeaDyn: false,
    };
    const v3 = buildNovelAiPayload('1girl, silver hair', v3Cfg, 999);
    expect(v3.parameters.v4_prompt).toBeUndefined();
    expect(v3.parameters.sm).toBe(true);
    expect(v3.parameters.sm_dyn).toBe(false);

    const { positive, negative } = buildNovelAiFinalPrompt('cat', v4Cfg);
    expect(positive).toBe('cat, masterpiece, best quality');
    expect(negative).toBe('lowres');
  });

  it('extracts raw PNG bytes from NovelAI ZIP archive', () => {
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const zipBytes = zipSync({ 'image_0.png': fakePng });
    const extracted = extractImageFromZipBytes(zipBytes);
    expect(extracted.mimeType).toBe('image/png');
    expect(Array.from(extracted.bytes)).toEqual(Array.from(fakePng));
  });

  it('extracts image blob from OpenAI b64_json and chat-completions markdown data URL', async () => {
    const b64 = btoa('hello-png');
    const blob1 = await extractBlobFromOpenAiResponse({ data: [{ b64_json: b64 }] }, 'direct');
    expect(blob1.type).toBe('image/png');
    expect(blob1.size).toBe(9);

    const blob2 = await extractBlobFromOpenAiResponse({
      choices: [{ message: { content: `Here is your image: ![pic](data:image/jpeg;base64,${b64})` } }],
    }, 'direct');
    expect(blob2.type).toBe('image/jpeg');
    expect(blob2.size).toBe(9);
  });

  it('partitions generated images accurately by 5-day expiry and all-mode', () => {
    const now = 10 * 24 * 60 * 60 * 1000;
    const fiveDays = 5 * 24 * 60 * 60 * 1000;
    const entries: GeneratedImageEntry[] = [
      { id: 'old', ref: 'blobref:old', createdAt: now - fiveDays - 1000, provider: 'openai' },
      { id: 'exact', ref: 'blobref:exact', createdAt: now - fiveDays, provider: 'novelai' },
      { id: 'fresh', ref: 'blobref:fresh', createdAt: now - 1000, provider: 'openai' },
    ];

    const byAge = partitionGeneratedImagesByAge(entries, now, fiveDays);
    expect(byAge.keep.map((e) => e.id)).toEqual(['fresh']);
    expect(byAge.remove.map((e) => e.id)).toEqual(['old', 'exact']);

    const all = partitionGeneratedImagesByAge(entries, now, 0);
    expect(all.keep).toEqual([]);
    expect(all.remove.map((e) => e.id)).toEqual(['old', 'exact', 'fresh']);
  });
});
