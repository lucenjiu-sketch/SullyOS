/**
 * 通用生图接口同域代理（Netlify Functions v2）。
 * 与 Vercel 版（api/imagegen/proxy.ts）共用同一套 SSRF 校验与重定向拦截逻辑，
 * 通过自定义路径 `/api/imagegen/proxy` 对前端透明，无需改 `netlify.toml`。
 */

import { fetchPublicWithRedirectValidation } from '../../api/imagegen/proxy';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,Accept,X-ImageGen-Target',
};

export const config = {
  path: '/api/imagegen/proxy',
};

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const rawTarget = (req.headers.get('x-imagegen-target') || url.searchParams.get('target') || '').trim();

  try {
    const forwardHeaders: Record<string, string> = {};
    const auth = req.headers.get('authorization');
    if (auth && auth.trim()) forwardHeaders.Authorization = auth.trim();
    const accept = req.headers.get('accept');
    if (accept && accept.trim()) forwardHeaders.Accept = accept.trim();
    if (req.method === 'POST') {
      forwardHeaders['Content-Type'] = 'application/json';
    }

    const bodyText = req.method === 'POST' ? await req.text() : undefined;
    const upstream = await fetchPublicWithRedirectValidation(rawTarget, {
      method: req.method,
      headers: forwardHeaders,
      body: bodyText,
    });

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const arrayBuf = await upstream.arrayBuffer();
    return new Response(arrayBuf, {
      status: upstream.status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'no-store, no-transform',
      },
    });
  } catch (err: any) {
    const msg = String(err?.message || 'Image generation proxy request failed');
    const isValidationErr = /Invalid|Disallowed|Only http|Credentials|resolve|Too many redirects/i.test(msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: isValidationErr ? 400 : 502,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }
};
