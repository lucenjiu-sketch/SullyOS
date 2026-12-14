/**
 * 小红书笔记图片同域代理（Vercel serverless）。
 *
 * 仅用于把小红书图床（xhscdn.com / xiaohongshu.com）的图片拉回浏览器做本地压缩，
 * 避免前端跨域拦截与防盗链导致角色看不到图片。
 * 严格限制目标域名白名单 + 公网 IP / 重定向校验（防 SSRF）+ 响应类型与体积上限。
 */

import { fetchPublicWithRedirectValidation } from '../imagegen/proxy';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB

const ALLOWED_HOST_SUFFIXES = [
  'xhscdn.com',
  'xiaohongshu.com',
];

export function isAllowedXhsImageUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  return ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

export async function fetchXhsImageUpstream(rawUrl: string): Promise<{
  status: number;
  contentType: string;
  buffer?: ArrayBuffer;
  error?: string;
}> {
  if (!isAllowedXhsImageUrl(rawUrl)) {
    return { status: 400, contentType: 'application/json', error: '仅允许转发小红书官方图床图片地址' };
  }

  const upstream = await fetchPublicWithRedirectValidation(rawUrl, {
    method: 'GET',
    headers: {
      Referer: 'https://www.xiaohongshu.com/',
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/*,*/*;q=0.8',
    },
  });

  if (!upstream.ok) {
    return {
      status: upstream.status,
      contentType: 'application/json',
      error: `小红书图床返回 HTTP ${upstream.status}`,
    };
  }

  const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('image/')) {
    return {
      status: 415,
      contentType: 'application/json',
      error: '目标返回的不是图片内容',
    };
  }

  const declaredLen = Number(upstream.headers.get('content-length') || '0');
  if (declaredLen > MAX_IMAGE_BYTES) {
    return {
      status: 413,
      contentType: 'application/json',
      error: '图片体积超出限制',
    };
  }

  const buffer = await upstream.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    return {
      status: buffer.byteLength === 0 ? 502 : 413,
      contentType: 'application/json',
      error: buffer.byteLength === 0 ? '图片数据为空' : '图片体积超出限制',
    };
  }

  return { status: 200, contentType, buffer };
}

function setCors(res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Accept');
}

export default async function handler(req: any, res: any) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const rawUrl = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  try {
    const result = await fetchXhsImageUpstream(rawUrl);
    if (!result.buffer) {
      res.status(result.status).json({ error: result.error || '拉取图片失败' });
      return;
    }
    res.status(200);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600, no-transform');
    res.send(Buffer.from(result.buffer));
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(502).json({ error: err?.message || '小红书图片转发失败' });
    }
  }
}
