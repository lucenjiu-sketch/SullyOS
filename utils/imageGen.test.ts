import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { zipSync } from 'fflate';
import {
  buildImageGenChatPrompt,
  buildNovelAiFinalPrompt,
  buildNovelAiPayload,
  buildOpenAiFinalPrompt,
  computeVarietyBoostSigma,
  extractBlobFromOpenAiResponse,
  extractGeneratedImageSegments,
  extractImageFromZipBytes,
  hasGeneratedImageTag,
  normalizeNovelAiCustomBaseUrl,
  partitionGeneratedImagesByAge,
  resolveNovelAiUrls,
  selectAutoGenerateCandidateIds,
  type AutoGenTrackerState,
} from './imageGen';
import {
  DEFAULT_IMAGE_GEN_CONFIG,
  getActivePromptStyle,
  normalizeImageGenConfig,
  type GeneratedImageEntry,
} from './imageGenTypes';
import {
  fetchPublicWithRedirectValidation,
  isPrivateOrReservedIp,
  validatePublicTargetUrl,
} from '../api/imagegen/proxy';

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

  it('builds NovelAI V4 and V3 payloads with rescale, seed, and Variety Boost', () => {
    const v4Cfg = {
      ...DEFAULT_IMAGE_GEN_CONFIG.novelai,
      model: 'nai-diffusion-4-curated-preview',
      resolution: '832x1216',
      steps: 28,
      cfgScale: 5.5,
      cfgRescale: 0.2,
      seed: 424242,
      varietyBoost: true,
      positivePrompt: 'masterpiece, best quality',
      negativePrompt: 'lowres',
    };
    const v4 = buildNovelAiPayload('1girl, silver hair', v4Cfg);
    expect(v4.model).toBe('nai-diffusion-4-curated-preview');
    expect(v4.parameters.width).toBe(832);
    expect(v4.parameters.height).toBe(1216);
    expect(v4.parameters.scale).toBe(5.5);
    expect(v4.parameters.cfg_rescale).toBe(0.2);
    expect(v4.parameters.seed).toBe(424242);
    expect(v4.parameters.skip_cfg_above_sigma).toBe(computeVarietyBoostSigma(832, 1216, true));
    expect(v4.parameters.v4_prompt.caption.base_caption).toBe('1girl, silver hair, masterpiece, best quality');
    expect(v4.parameters.v4_negative_prompt.caption.base_caption).toBe('lowres');
    expect(v4.parameters.sm).toBeUndefined();

    const v3Cfg = {
      ...v4Cfg,
      model: 'nai-diffusion-3',
      varietyBoost: false,
      smea: true,
      smeaDyn: false,
    };
    const v3 = buildNovelAiPayload('1girl, silver hair', v3Cfg, 999);
    expect(v3.parameters.v4_prompt).toBeUndefined();
    expect(v3.parameters.skip_cfg_above_sigma).toBeUndefined();
    expect(v3.parameters.sm).toBe(true);
    expect(v3.parameters.sm_dyn).toBe(false);

    const { positive, negative } = buildNovelAiFinalPrompt('cat', v4Cfg);
    expect(positive).toBe('cat, masterpiece, best quality');
    expect(negative).toBe('lowres');
  });

  it('normalizes NovelAI custom proxy URLs for both generate and verify endpoints', () => {
    expect(normalizeNovelAiCustomBaseUrl('https://proxy.example.com/')).toBe('https://proxy.example.com');
    expect(normalizeNovelAiCustomBaseUrl('https://proxy.example.com/ai/generate-image')).toBe('https://proxy.example.com');
    expect(normalizeNovelAiCustomBaseUrl('https://proxy.example.com/nai-prefix/ai/generate-image/')).toBe('https://proxy.example.com/nai-prefix');

    // 纯 Base URL
    expect(resolveNovelAiUrls({ requestMode: 'custom', customBaseUrl: 'https://proxy.example.com' })).toEqual({
      generateUrl: 'https://proxy.example.com/ai/generate-image',
      verifyUrl: 'https://proxy.example.com/user/subscription',
    });

    // 带路径前缀的 Base URL
    expect(resolveNovelAiUrls({ requestMode: 'custom', customBaseUrl: 'https://proxy.example.com/v1/nai/' })).toEqual({
      generateUrl: 'https://proxy.example.com/v1/nai/ai/generate-image',
      verifyUrl: 'https://proxy.example.com/v1/nai/user/subscription',
    });

    // 已包含 /ai/generate-image 的完整生图地址
    expect(
      resolveNovelAiUrls({ requestMode: 'custom', customBaseUrl: 'https://proxy.example.com/ai/generate-image' }),
    ).toEqual({
      generateUrl: 'https://proxy.example.com/ai/generate-image',
      verifyUrl: 'https://proxy.example.com/user/subscription',
    });

    // 带路径前缀 + /ai/generate-image
    expect(
      resolveNovelAiUrls({ requestMode: 'custom', customBaseUrl: 'https://proxy.example.com/nai/ai/generate-image' }),
    ).toEqual({
      generateUrl: 'https://proxy.example.com/nai/ai/generate-image',
      verifyUrl: 'https://proxy.example.com/nai/user/subscription',
    });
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

describe('auto-generate history hydration & character switch safety', () => {
  it('never triggers auto-gen on old history cards when entering a character or switching characters', () => {
    const tracker: AutoGenTrackerState = { initializedForCharId: null, seenIds: new Set() };
    const now = 1_700_000_000_000;

    // 1) 初次进入角色 A，此时 history 还在加载中（messages 为空）
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-a',
        historyLoadedFor: null,
        autoGenActive: true,
        messages: [],
        nowMs: now,
      }),
    ).toEqual([]);
    expect(tracker.initializedForCharId).toBeNull();

    // 2) 角色 A 的历史加载完成，里面有旧的未生图卡片 → 绝不触发自动生图
    const historyA = [
      { id: 10, type: 'generated_image' as const, timestamp: now - 5_000, metadata: { generatedImage: { prompt: 'old', images: [], activeIndex: 0 } } },
    ];
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-a',
        historyLoadedFor: 'char-a',
        autoGenActive: true,
        messages: historyA,
        nowMs: now,
      }),
    ).toEqual([]);
    expect(tracker.initializedForCharId).toBe('char-a');

    // 3) 历史加载完成后，新收到一条生图卡片 → 正常触发自动生图
    const withNewMsgA = [
      ...historyA,
      { id: 11, type: 'generated_image' as const, timestamp: now - 500, metadata: { generatedImage: { prompt: 'fresh', images: [], activeIndex: 0 } } },
    ];
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-a',
        historyLoadedFor: 'char-a',
        autoGenActive: true,
        messages: withNewMsgA,
        nowMs: now,
      }),
    ).toEqual([11]);

    // 4) 再次渲染同一条消息不会重复触发
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-a',
        historyLoadedFor: 'char-a',
        autoGenActive: true,
        messages: withNewMsgA,
        nowMs: now,
      }),
    ).toEqual([]);

    // 5) 切换到角色 B：setMessages([]) 且 historyLoadedFor 尚未就绪 → 重置初始化状态
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-b',
        historyLoadedFor: null,
        autoGenActive: true,
        messages: [],
        nowMs: now,
      }),
    ).toEqual([]);
    expect(tracker.initializedForCharId).toBeNull();

    // 6) 角色 B 历史加载完成，含未生图旧卡片 → 绝不触发
    const historyB = [
      { id: 20, type: 'generated_image' as const, timestamp: now - 2_000, metadata: { generatedImage: { prompt: 'old-b', images: [], activeIndex: 0 } } },
    ];
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-b',
        historyLoadedFor: 'char-b',
        autoGenActive: true,
        messages: historyB,
        nowMs: now,
      }),
    ).toEqual([]);

    // 7) 角色 B 新收到卡片 → 正常触发
    expect(
      selectAutoGenerateCandidateIds({
        tracker,
        charId: 'char-b',
        historyLoadedFor: 'char-b',
        autoGenActive: true,
        messages: [
          ...historyB,
          { id: 21, type: 'generated_image' as const, timestamp: now - 100, metadata: { generatedImage: { prompt: 'fresh-b', images: [], activeIndex: 0 } } },
        ],
        nowMs: now,
      }),
    ).toEqual([21]);
  });
});

describe('imagegen proxy SSRF protection', () => {
  it('blocks private/reserved IPv4, IPv6, and IPv4-mapped IPv6 literals', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.5.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('fd12:3456::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:169.254.169.254')).toBe(true);

    // 合法公网 IP 放行
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);
  });

  it('rejects hostnames resolving to private IPs and allows public hostnames', async () => {
    await expect(
      validatePublicTargetUrl('https://evil.example.com/v1/images/generations', async () => ['127.0.0.1']),
    ).rejects.toThrow(/private or reserved/i);

    await expect(
      validatePublicTargetUrl('https://dual.example.com/v1', async () => ['93.184.216.34', '10.0.0.5']),
    ).rejects.toThrow(/private or reserved/i);

    const ok = await validatePublicTargetUrl('https://api.example.com/v1/images/generations', async () => ['93.184.216.34']);
    expect(ok.hostname).toBe('api.example.com');
  });

  it('blocks HTTP redirects pointing to internal/metadata addresses', async () => {
    const fakeFetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      }),
    );

    await expect(
      fetchPublicWithRedirectValidation(
        'https://public-relay.example.com/v1/images/generations',
        { method: 'POST' },
        {
          resolveIps: async () => ['93.184.216.34'],
          fetchImpl: fakeFetch as any,
        },
      ),
    ).rejects.toThrow(/private or reserved/i);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });
});

describe('UI interaction & draft-safety contracts', () => {
  it('GeneratedImageModal awaits onSelectActive before showing success toast and uses direct download on web', () => {
    const src = readFileSync(resolve(__dirname, '../components/chat/GeneratedImageModal.tsx'), 'utf8');
    expect(src).toContain('await onSelectActive(safeViewIndex)');
    expect(src).toContain("addToast(err?.message || '切换展示图片失败，请重试', 'error')");
    expect(src).toContain('preferDownloadOnWeb: true');
  });

  it('ImageGenSettingsSection does not auto-commit draft on test generate, fetch models, or verify token', () => {
    const src = readFileSync(resolve(__dirname, '../components/settings/ImageGenSettingsSection.tsx'), 'utf8');
    const fetchModelsBlock = src.slice(src.indexOf('const handleFetchModels'), src.indexOf('const handleVerifyToken'));
    const verifyBlock = src.slice(src.indexOf('const handleVerifyToken'), src.indexOf('const handleTestGenerate'));
    const testGenBlock = src.slice(src.indexOf('const handleTestGenerate'), src.indexOf('const handleCleanup'));

    expect(fetchModelsBlock).not.toContain('commit(');
    expect(verifyBlock).not.toContain('commit(');
    expect(testGenBlock).not.toContain('commit(');
  });
});

describe('Netlify imagegen & novelai proxy functions', () => {
  it('exposes matching /api/* custom paths and enforces SSRF & auth checks', async () => {
    const { default: imagegenHandler, config: imagegenConfig } = await import('../netlify/functions/imagegen-proxy');
    const { default: novelaiHandler, config: novelaiConfig } = await import('../netlify/functions/novelai-generate');

    expect(imagegenConfig.path).toBe('/api/imagegen/proxy');
    expect(novelaiConfig.path).toBe('/api/novelai/generate');

    const optRes = await imagegenHandler(new Request('https://site.netlify.app/api/imagegen/proxy', { method: 'OPTIONS' }));
    expect(optRes.status).toBe(204);

    const ssrfRes = await imagegenHandler(
      new Request('https://site.netlify.app/api/imagegen/proxy', {
        method: 'GET',
        headers: { 'x-imagegen-target': 'http://169.254.169.254/latest/meta-data/' },
      }),
    );
    expect(ssrfRes.status).toBe(400);

    const noAuthRes = await novelaiHandler(
      new Request('https://site.netlify.app/api/novelai/generate?verify=1', { method: 'GET' }),
    );
    expect(noAuthRes.status).toBe(400);
  });
});
