/**
 * 通用生图接口同域代理（Vercel serverless）。
 * 仅在用户为 OpenAI 兼容生图接口开启「同域转发」时使用，解决部分中转站未开启 CORS 的问题。
 * 拒绝内网/本地地址，不记录 Key 与提示词。
 */

function setCors(res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept,X-ImageGen-Target');
}

function isAllowedPublicHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost'
      || host === '127.0.0.1'
      || host === '0.0.0.0'
      || host === '::1'
      || host.endsWith('.local')
      || host.endsWith('.internal')
      || /^10\./.test(host)
      || /^192\.168\./.test(host)
      || /^169\.254\./.test(host)
      || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const rawTarget = typeof req.headers?.['x-imagegen-target'] === 'string'
    ? req.headers['x-imagegen-target'].trim()
    : (typeof req.query?.target === 'string' ? req.query.target.trim() : '');

  const targetUrl = isAllowedPublicHttpUrl(rawTarget);
  if (!targetUrl) {
    res.status(400).json({ error: 'Invalid or disallowed target URL.' });
    return;
  }

  try {
    const headers: Record<string, string> = {};
    if (typeof req.headers?.authorization === 'string' && req.headers.authorization.trim()) {
      headers.Authorization = req.headers.authorization.trim();
    }
    if (typeof req.headers?.accept === 'string' && req.headers.accept.trim()) {
      headers.Accept = req.headers.accept.trim();
    }
    if (req.method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }

    const upstream = await fetch(targetUrl.toString(), {
      method: req.method,
      headers,
      body: req.method === 'POST'
        ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}))
        : undefined,
    });

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const arrayBuf = await upstream.arrayBuffer();
    res.status(upstream.status);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.send(Buffer.from(arrayBuf));
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(502).json({ error: err?.message || 'Image generation proxy request failed' });
    }
  }
}
