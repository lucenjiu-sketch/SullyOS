/**
 * NovelAI 生图代理（Netlify Functions v2）。
 * 通过自定义路径 `/api/novelai/generate` 对前端透明，不记录 Token 与提示词。
 */

const NOVELAI_IMAGE_ENDPOINT = 'https://image.novelai.net/ai/generate-image';
const NOVELAI_VERIFY_ENDPOINT = 'https://api.novelai.net/user/subscription';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,Accept',
};

function normalizeAuthHeader(raw?: string | null): string {
  const value = (raw || '').trim();
  if (!value) return '';
  return /^Bearer\s+/i.test(value) ? value : `Bearer ${value}`;
}

export const config = {
  path: '/api/novelai/generate',
};

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const auth = normalizeAuthHeader(req.headers.get('authorization'));
  if (!auth) {
    return new Response(JSON.stringify({ error: 'Missing Authorization header (NovelAI API Token).' }), {
      status: 400,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  if (req.method === 'GET' && url.searchParams.get('verify') === '1') {
    try {
      const upstream = await fetch(NOVELAI_VERIFY_ENDPOINT, {
        method: 'GET',
        headers: {
          Authorization: auth,
          Accept: 'application/json',
        },
      });
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err?.message || 'Failed to reach NovelAI verification endpoint' }), {
        status: 502,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  try {
    const bodyText = await req.text();
    const upstream = await fetch(NOVELAI_IMAGE_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
        Accept: 'application/x-zip-compressed, application/octet-stream, */*',
      },
      body: bodyText,
    });

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    if (!upstream.ok) {
      const errText = await upstream.text();
      return new Response(errText, {
        status: upstream.status,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': contentType.includes('json') ? 'application/json' : 'text/plain; charset=utf-8',
        },
      });
    }

    const arrayBuf = await upstream.arrayBuffer();
    return new Response(arrayBuf, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'no-store, no-transform',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'NovelAI image generation proxy failed' }), {
      status: 502,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }
};
