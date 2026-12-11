/**
 * NovelAI 生图代理（Vercel serverless）。
 * Token 由客户端 Authorization 请求头提供；代理只转发，不记录 Token 与提示词。
 * - GET ?verify=1 → 转发到 https://api.novelai.net/user/subscription（仅验证凭证，不消耗点数）
 * - POST → 转发到 https://image.novelai.net/ai/generate-image（返回原始 ZIP 字节流）
 */

const NOVELAI_IMAGE_ENDPOINT = 'https://image.novelai.net/ai/generate-image';
const NOVELAI_VERIFY_ENDPOINT = 'https://api.novelai.net/user/subscription';

function setCors(res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept');
}

function normalizeAuthHeader(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  return /^Bearer\s+/i.test(value) ? value : `Bearer ${value}`;
}

export default async function handler(req: any, res: any) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const incomingAuth = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const auth = normalizeAuthHeader(incomingAuth);
  if (!auth) {
    res.status(400).json({ error: 'Missing Authorization header (NovelAI API Token).' });
    return;
  }

  // Verify token only (GET ?verify=1)
  if (req.method === 'GET' && String(req.query?.verify || '') === '1') {
    try {
      const upstream = await fetch(NOVELAI_VERIFY_ENDPOINT, {
        method: 'GET',
        headers: {
          Authorization: auth,
          Accept: 'application/json',
        },
      });
      const text = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(text);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Failed to reach NovelAI verification endpoint' });
    }
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  try {
    const bodyText = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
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
      res.status(upstream.status);
      res.setHeader('Content-Type', contentType.includes('json') ? 'application/json' : 'text/plain; charset=utf-8');
      res.send(errText);
      return;
    }

    const arrayBuf = await upstream.arrayBuffer();
    res.status(200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.send(Buffer.from(arrayBuf));
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(502).json({ error: err?.message || 'NovelAI image generation proxy failed' });
    }
  }
}
