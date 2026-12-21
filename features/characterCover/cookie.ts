/**
 * 海绵音乐 Cookie 格式归一化：
 * 支持浏览器请求头（Cookie: a=b; c=d）、Cookie 扩展导出的 JSON 数组/对象、Netscape cookies.txt。
 * 带域名信息的导出仅保留 haimian.com，防止误带其他站点登录态。
 */

const COOKIE_NAME = /^[A-Za-z0-9_.-]+$/;
const HAIMIAN_DOMAIN = /haimian\.com$/i;

type CookiePair = [name: string, value: string];

function cleanValue(value: unknown): string {
  return String(value ?? '').replace(/[\r\n;]/g, '').trim();
}

function isHaimianDomain(domain: unknown): boolean {
  const text = String(domain ?? '').trim().replace(/^#HttpOnly_/i, '').replace(/^\./, '');
  return HAIMIAN_DOMAIN.test(text);
}

function pairsFromJson(value: unknown, depth = 0): CookiePair[] {
  if (!value || typeof value !== 'object' || depth > 3) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item) => pairsFromJson(item, depth + 1));
  }
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.cookies)) return pairsFromJson(record.cookies, depth + 1);
  if (typeof record.name === 'string' && record.value != null) {
    if (record.domain != null && !isHaimianDomain(record.domain)) return [];
    return [[record.name, cleanValue(record.value)]];
  }
  return Object.entries(record)
    .filter(([name, item]) => typeof item === 'string' && COOKIE_NAME.test(name))
    .map(([name, item]) => [name, cleanValue(item)] as CookiePair);
}

function pairsFromNetscape(text: string): CookiePair[] {
  const pairs: CookiePair[] = [];
  for (const line of text.split(/\r?\n/)) {
    const row = line.trim();
    if (!row || (row.startsWith('#') && !/^#HttpOnly_/i.test(row))) continue;
    const columns = row.split('\t');
    if (columns.length < 6) continue;
    const domain = columns[0].replace(/^#HttpOnly_/i, '');
    if (!isHaimianDomain(domain)) continue;
    const name = columns[5]?.trim() ?? '';
    const value = columns.slice(6).join('\t');
    if (COOKIE_NAME.test(name)) pairs.push([name, cleanValue(value)]);
  }
  return pairs;
}

function pairsFromHeader(text: string): CookiePair[] {
  const pairs: CookiePair[] = [];
  for (const segment of text.replace(/^cookie:\s*/i, '').split(/;|\r?\n/)) {
    const part = segment.trim();
    if (!part || part.startsWith('#')) continue;
    const splitAt = part.indexOf('=');
    if (splitAt <= 0) continue;
    const name = part.slice(0, splitAt).trim();
    if (!COOKIE_NAME.test(name)) continue;
    pairs.push([name, cleanValue(part.slice(splitAt + 1))]);
  }
  return pairs;
}

export function normalizeHaimianCookie(raw: string): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  let pairs: CookiePair[] = [];
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      pairs = pairsFromJson(JSON.parse(text));
    } catch {
      pairs = [];
    }
  }
  if (!pairs.length && text.includes('\t')) pairs = pairsFromNetscape(text);
  if (!pairs.length) pairs = pairsFromHeader(text);

  const byName = new Map<string, string>();
  for (const [name, value] of pairs) {
    if (!name || value.includes('\r') || value.includes('\n')) continue;
    byName.set(name, value);
  }
  return [...byName].map(([name, value]) => `${name}=${value}`).join('; ');
}
