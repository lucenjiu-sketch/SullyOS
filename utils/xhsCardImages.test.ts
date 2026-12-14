import { describe, it, expect } from 'vitest';
import {
  extractXhsImageUrls,
  getXhsCardImageRefs,
  isXhsCardImageExpired,
  shouldAttachXhsCardImages,
  XHS_CARD_IMAGE_ACTIVE_WINDOW,
  XHS_CARD_IMAGE_RETENTION_DAYS,
  XHS_CARD_MAX_IMAGES,
} from './xhsCardImages';
import { normalizeNote } from './xhsMcpClient';
import { isAllowedXhsImageUrl } from '../api/imagegen/proxy';
import { normalizeMessageContent } from './messageFormat';
import { materializeVisionDescriptions } from './visionApi';

describe('小红书卡片配图 · 提取、白名单与活跃窗口策略', () => {
  it('extractXhsImageUrls 从 image_list 去重提取最多 4 张图并统一转 https', () => {
    const raw = {
      image_list: [
        { urlDefault: 'http://sns-webpic-qc.xhscdn.com/a.jpg' },
        { url_default: 'https://sns-webpic-qc.xhscdn.com/a.jpg' }, // 重复
        { url: 'https://sns-webpic-qc.xhscdn.com/b.jpg' },
        { info_list: [{ url: 'http://sns-img-bd.xhscdn.com/c.webp' }] },
        { urlPre: 'https://sns-img-bd.xhscdn.com/d.jpg' },
        { urlDefault: 'https://sns-img-bd.xhscdn.com/e.jpg' }, // 超出 4 张被截断
      ],
    };
    const urls = extractXhsImageUrls(raw, XHS_CARD_MAX_IMAGES);
    expect(urls).toEqual([
      'https://sns-webpic-qc.xhscdn.com/a.jpg',
      'https://sns-webpic-qc.xhscdn.com/b.jpg',
      'https://sns-img-bd.xhscdn.com/c.webp',
      'https://sns-img-bd.xhscdn.com/d.jpg',
    ]);
  });

  it('无 image_list 时兜底取 coverUrl', () => {
    const urls = extractXhsImageUrls({
      coverUrl: 'http://sns-webpic-qc.xhscdn.com/cover.jpg',
    });
    expect(urls).toEqual(['https://sns-webpic-qc.xhscdn.com/cover.jpg']);
  });

  it('normalizeNote 返回的字段包含 imageUrls', () => {
    const note = normalizeNote({
      note_id: '6600112233445566778899aa',
      title: '周末咖啡店',
      desc: '很好喝',
      image_list: [
        { urlDefault: 'https://sns-webpic-qc.xhscdn.com/1.jpg' },
        { urlDefault: 'https://sns-webpic-qc.xhscdn.com/2.jpg' },
      ],
    });
    expect(note.coverUrl).toBe('https://sns-webpic-qc.xhscdn.com/1.jpg');
    expect(note.imageUrls).toEqual([
      'https://sns-webpic-qc.xhscdn.com/1.jpg',
      'https://sns-webpic-qc.xhscdn.com/2.jpg',
    ]);
  });

  it('getXhsCardImageRefs 只放行本地 blobref 或 data:image 并截断至 4 张', () => {
    const refs = getXhsCardImageRefs({
      imageRefs: [
        'blobref:abc1',
        'https://evil.com/x.jpg',
        'data:image/jpeg;base64,AAA',
        'blobref:abc2',
        'blobref:abc3',
        'blobref:abc4',
      ],
    });
    expect(refs).toEqual([
      'blobref:abc1',
      'data:image/jpeg;base64,AAA',
      'blobref:abc2',
      'blobref:abc3',
    ]);
  });

  it('shouldAttachXhsCardImages 仅在最近窗口内附带图片，聊远自动省 token', () => {
    const refs = ['blobref:img1'];
    // 总共 10 条（下标 0..9），活跃窗口 6 条（下标 4..9）
    expect(shouldAttachXhsCardImages(9, 10, refs, XHS_CARD_IMAGE_ACTIVE_WINDOW)).toBe(true);
    expect(shouldAttachXhsCardImages(4, 10, refs, XHS_CARD_IMAGE_ACTIVE_WINDOW)).toBe(true);
    expect(shouldAttachXhsCardImages(3, 10, refs, XHS_CARD_IMAGE_ACTIVE_WINDOW)).toBe(false);
    expect(shouldAttachXhsCardImages(9, 10, [], XHS_CARD_IMAGE_ACTIVE_WINDOW)).toBe(false);
  });

  it('isAllowedXhsImageUrl 严格只放行小红书官方图床域名防 SSRF', () => {
    expect(isAllowedXhsImageUrl('https://sns-webpic-qc.xhscdn.com/2026/a.jpg')).toBe(true);
    expect(isAllowedXhsImageUrl('https://ci.xiaohongshu.com/spectrum/b.webp')).toBe(true);
    expect(isAllowedXhsImageUrl('http://127.0.0.1/secret.png')).toBe(false);
    expect(isAllowedXhsImageUrl('https://xhscdn.com.evil.com/a.jpg')).toBe(false);
    expect(isAllowedXhsImageUrl('file:///etc/passwd')).toBe(false);
  });

  it('isXhsCardImageExpired 准确按 5 天判断是否过期', () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const now = 1_765_000_000_000;
    expect(isXhsCardImageExpired(now - 4 * dayMs, now, XHS_CARD_IMAGE_RETENTION_DAYS)).toBe(false);
    expect(isXhsCardImageExpired(now - 5 * dayMs, now, XHS_CARD_IMAGE_RETENTION_DAYS)).toBe(true);
    expect(isXhsCardImageExpired(now - 7 * dayMs, now, XHS_CARD_IMAGE_RETENTION_DAYS)).toBe(true);
    expect(isXhsCardImageExpired(undefined, now, XHS_CARD_IMAGE_RETENTION_DAYS)).toBe(false);
  });

  it('无正文但已附带配图的小红书卡片，不再提示“正文/图片没抓到”', () => {
    const text = normalizeMessageContent({
      id: 1,
      charId: 'c1',
      role: 'user',
      type: 'xhs_card',
      content: '好看的晚霞',
      timestamp: Date.now(),
      metadata: {
        xhsNote: {
          title: '好看的晚霞',
          desc: '',
          imageRefs: ['blobref:sunset_1'],
        },
      },
    } as any, '尚州', '陆沫久');
    expect(text).not.toContain('正文/图片没抓到');
    expect(text).toContain('没有文字正文');
    expect(text).toContain('附带的配图');
  });

  it('独立识图开启但配置不完整时，仅含带配图的 xhs_card 也会明确报错而非静默跳过', async () => {
    const xhsMsg: any = {
      id: 2,
      charId: 'c1',
      role: 'user',
      type: 'xhs_card',
      content: '穿搭分享',
      timestamp: Date.now(),
      metadata: { xhsNote: { title: '穿搭分享', imageRefs: ['blobref:img_1'] } },
    };
    await expect(
      materializeVisionDescriptions([xhsMsg], { enabled: true, baseUrl: '', apiKey: '', model: '' }),
    ).rejects.toThrow('识图 API 已开启');
  });
});
