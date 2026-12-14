/**
 * 小红书笔记图片同域代理（Netlify Functions v2）。
 * 与 Vercel 版（api/xhs/image.ts）共用同一套域名白名单、SSRF 校验与体积限制，
 * 通过自定义路径 `/api/xhs/image` 对前端透明，无需改 `netlify.toml`。
 */

import { fetchXhsImageUpstream } from '../../api/xhs/image';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': 'Accept',
};

export const config = {
  path: '/api/xhs/image',
};

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const reqUrl = new URL(req.url);
  const rawUrl = (reqUrl.searchParams.get('url') || '').trim();

  try {
    const result = await fetchXhsImageUpstream(rawUrl);
    if (!result.buffer) {
      return new Response(JSON.stringify({ error: result.error || '拉取图片失败' }), {
        status: result.status,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }
    return new Response(result.buffer, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': result.contentType,
        'Cache-Control': 'public, max-age=3600, no-transform',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || '小红书图片转发失败' }), {
      status: 502,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }
};
