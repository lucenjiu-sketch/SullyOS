/**
 * 通用生图接口同域代理（Vercel serverless）。
 * 仅在用户为 OpenAI 兼容生图接口开启「同域转发」时使用，解决部分中转站未开启 CORS 的问题。
 *
 * 安全防护：
 * 1. 校验协议仅限 http / https，拒绝内网与保留 IPv4 / IPv6 / IPv4-mapped IPv6 地址；
 * 2. 通过 DNS 解析校验真实目标 IP，防范域名指向内网；
 * 3. 关闭自动重定向（redirect: 'manual'），最多跟随 3 次，每跳重新做 URL + DNS + IP 校验；
 * 4. 不在日志中输出 API Key、Token 或提示词。
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_REDIRECTS = 3;

function setCors(res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept,X-ImageGen-Target');
}

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const num = parseIpv4ToInt(ip);
  if (num === null) return true;
  const a = (num >>> 24) & 0xff;
  const b = (num >>> 16) & 0xff;
  const c = (num >>> 8) & 0xff;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function expandIpv6(raw: string): number[] | null {
  const withoutZone = raw.split('%')[0].toLowerCase();
  // 处理末尾嵌入 IPv4，如 ::ffff:127.0.0.1
  let normalized = withoutZone;
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon !== -1 && normalized.slice(lastColon + 1).includes('.')) {
    const v4Int = parseIpv4ToInt(normalized.slice(lastColon + 1));
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (missing < 0) return null;

  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;
  const nums: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    nums.push(parseInt(g, 16));
  }
  return nums;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = (rawIp || '').trim().replace(/^\[|\]$/g, '');
  const version = isIP(ip.split('%')[0]);
  if (version === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (version === 6) {
    const groups = expandIpv6(ip);
    if (!groups) return true;
    const allZeroExceptLast = groups.slice(0, 7).every((g) => g === 0);
    if (allZeroExceptLast && (groups[7] === 0 || groups[7] === 1)) return true; // :: and ::1
    if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true; // 2001:db8::/32 doc
    // IPv4-mapped IPv6 ::ffff:0:0/96 或 IPv4-compatible ::/96
    const isV4Mapped =
      groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff;
    const isV4Compat =
      groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0;
    if (isV4Mapped || isV4Compat) {
      const a = (groups[6] >>> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >>> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`);
    }
    return false;
  }
  return true;
}

export type IpResolver = (hostname: string) => Promise<string[]>;

async function defaultResolveIps(hostname: string): Promise<string[]> {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => r.address);
}

/**
 * 校验目标 URL 是否允许代理：
 * - 仅允许 http/https 且不含内嵌凭据；
 * - 拒绝明显本地域名后缀（.local / .internal / localhost）；
 * - 若 host 本身是 IP 字面量直接校验，否则先 DNS 解析并校验所有返回 IP 均为公网 IP。
 */
export async function validatePublicTargetUrl(
  raw: string,
  resolveIps: IpResolver = defaultResolveIps,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL((raw || '').trim());
  } catch {
    throw new Error('Invalid target URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http/https protocols are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in target URL are not allowed');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Disallowed local hostname');
  }

  if (isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Disallowed private or reserved IP address');
    }
    return parsed;
  }

  const ips = await resolveIps(host);
  if (!Array.isArray(ips) || ips.length === 0) {
    throw new Error('Failed to resolve target hostname');
  }
  for (const ip of ips) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error('Target hostname resolved to a private or reserved IP address');
    }
  }
  return parsed;
}

/**
 * 带手动重定向校验的 fetch，每跳重新做 URL + DNS + IP 校验。
 */
export async function fetchPublicWithRedirectValidation(
  rawTarget: string,
  init: RequestInit,
  options?: {
    resolveIps?: IpResolver;
    fetchImpl?: typeof fetch;
  },
): Promise<Response> {
  const resolveIps = options?.resolveIps ?? defaultResolveIps;
  const fetchImpl = options?.fetchImpl ?? fetch;

  let currentUrl = await validatePublicTargetUrl(rawTarget, resolveIps);
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetchImpl(currentUrl.toString(), currentInit);
    const isRedirect = response.status >= 300 && response.status < 400;
    const location = response.headers?.get?.('location');
    if (!isRedirect || !location) {
      return response;
    }
    if (hop === MAX_REDIRECTS) {
      throw new Error('Too many redirects');
    }
    const nextUrl = new URL(location, currentUrl).toString();
    currentUrl = await validatePublicTargetUrl(nextUrl, resolveIps);
    // 301/302/303 按规范转 GET；跨 origin 重定向剥离 Authorization 防凭据泄漏
    const nextHeaders = new Headers(currentInit.headers || {});
    if (currentUrl.origin !== new URL(rawTarget).origin) {
      nextHeaders.delete('authorization');
    }
    if (response.status === 301 || response.status === 302 || response.status === 303) {
      currentInit = { ...currentInit, method: 'GET', body: undefined, headers: nextHeaders, redirect: 'manual' };
    } else {
      currentInit = { ...currentInit, headers: nextHeaders, redirect: 'manual' };
    }
  }

  throw new Error('Too many redirects');
}

const XHS_MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB
const XHS_ALLOWED_HOST_SUFFIXES = ['xhscdn.com', 'xiaohongshu.com'];

/** 仅放行小红书官方图床域名，防止开放式图片代理滥用。 */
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
  return XHS_ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

/** 经公网 IP/重定向校验拉取小红书图床图片（复用本函数避免超过 Vercel Hobby 12 函数上限）。 */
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
    return { status: 415, contentType: 'application/json', error: '目标返回的不是图片内容' };
  }

  const declaredLen = Number(upstream.headers.get('content-length') || '0');
  if (declaredLen > XHS_MAX_IMAGE_BYTES) {
    return { status: 413, contentType: 'application/json', error: '图片体积超出限制' };
  }

  const buffer = await upstream.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > XHS_MAX_IMAGE_BYTES) {
    return {
      status: buffer.byteLength === 0 ? 502 : 413,
      contentType: 'application/json',
      error: buffer.byteLength === 0 ? '图片数据为空' : '图片体积超出限制',
    };
  }

  return { status: 200, contentType, buffer };
}

export default async function handler(req: any, res: any) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  // 小红书笔记配图专用转发分支：GET /api/imagegen/proxy?xhs=1&url=...
  if (req.method === 'GET' && String(req.query?.xhs || '') === '1') {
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
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const rawTarget = typeof req.headers?.['x-imagegen-target'] === 'string'
    ? req.headers['x-imagegen-target'].trim()
    : (typeof req.query?.target === 'string' ? req.query.target.trim() : '');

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

    const upstream = await fetchPublicWithRedirectValidation(rawTarget, {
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
      const msg = String(err?.message || 'Image generation proxy request failed');
      const isValidationErr = /Invalid|Disallowed|Only http|Credentials|resolve|Too many redirects/i.test(msg);
      res.status(isValidationErr ? 400 : 502).json({ error: msg });
    }
  }
}
