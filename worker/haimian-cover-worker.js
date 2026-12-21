// SullyOS 翻唱室 · 独立海绵音乐转发 Worker（Cloudflare ES Module Worker）
// 用途：转发海绵音乐非官方接口与火山 VOD 音频上传，个人自用，不落库、不记录任何 Cookie。
// 部署方式：在 Cloudflare Workers 创建新 Worker → 编辑代码 → 全选粘贴本文件 → 点击部署。

const HAIMIAN_BASE = 'https://www.haimian.com';
const HAIMIAN_COMMON_QUERY =
  'app_name=goat&aid=588628&app_id=588628&app_version=1.0.0.1685&channel=online&device_platform=web&region=CN&language=zh';
const HAIMIAN_CLONE_SCRIPT =
  '今天天气很好，阳光从窗帘的缝隙里照进来，让整个房间都变得明亮。我准备收拾一下出门，沿着街边慢慢走到附近的咖啡馆，找一个靠窗的位置坐坐。想点一杯热拿铁，再选一块小蛋糕，一边看看路上的行人，一边整理最近的想法。';
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

const VOD_HOST = 'vod.bytedanceapi.com';
const VOD_SPACE = 'jd_video_play';
const VOD_API_VERSION = '2020-11-19';
const DEFAULT_UPLOAD_HOST = 'tos-d-x-hl.snssdk.com';
const NONCE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const SAFE_PUNCTUATION = new Set(['!', '~', '*', '(', ')', '-', '_']);

const MAX_JSON_BYTES = 160_000;
const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;
const MAX_LYRICS_CHARS = 24_000;
const MAX_PROMPT_CHARS = 8_000;

const enc = new TextEncoder();

class HaimianError extends Error {
  constructor(message, data) {
    super(message);
    this.data = data;
  }
}

function corsHeaders(request) {
  const origin = request.headers.get('origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Haimian-Cookie, X-Audio-CRC32',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(request, payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders(request),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function jsonError(request, message, status = 400, data) {
  return jsonResponse(
    request,
    { ok: false, error: message, ...(data === undefined ? {} : { data }) },
    status,
  );
}

function readCookie(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (value.length > 24_000) throw new HaimianError('Cookie 长度异常，请重新复制完整 Cookie。');
  if (/[\r\n]/.test(value)) throw new HaimianError('Cookie 不能包含换行符。');
  return value;
}

function requireDigits(value, label) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,24}$/.test(text)) throw new HaimianError(`${label}格式不正确，应当是数字。`);
  return text;
}

function requireVoiceId(value) {
  const num = Number(String(value ?? '').trim());
  if (!Number.isSafeInteger(num) || num <= 0) throw new HaimianError('角色音色 ID 必须是正整数。');
  return num;
}

function optionalText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function readMediaUrl(value) {
  if (typeof value !== 'string') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const looksLikeDomain = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(host);
  const embedsIp = /\d{1,3}[.-]\d{1,3}[.-]\d{1,3}[.-]\d{1,3}/.test(host);
  if (url.protocol !== 'https:' || !looksLikeDomain || embedsIp) return null;
  return url.toString();
}

function extractFirstUrl(text) {
  const match = String(text || '').match(/https?:\/\/[^\s，。、：；）)】」]+/i);
  return match ? match[0] : '';
}

function canonicalNeteaseSong(raw) {
  try {
    const url = new URL(raw);
    if (!/(^|\.)music\.163\.com$/i.test(url.hostname)) return null;
    const id = url.searchParams.get('id');
    if (!id || !/^\d+$/.test(id)) return null;
    return `https://music.163.com/song?id=${id}`;
  } catch {
    return null;
  }
}

async function resolveNeteaseShareLink(raw) {
  const direct = canonicalNeteaseSong(raw);
  if (direct) return direct;
  let current = raw;
  for (let hop = 0; hop < 6; hop += 1) {
    const upstream = await fetch(current, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': USER_AGENT },
    });
    const location = upstream.headers.get('location');
    if (upstream.status < 300 || upstream.status >= 400 || !location) break;
    const next = new URL(location, current).toString();
    if (!/(^|\.)(163cn\.tv|163\.com)$/i.test(new URL(next).hostname)) {
      throw new HaimianError('分享链接跳转到了不支持的站点。');
    }
    const canonical = canonicalNeteaseSong(next);
    if (canonical) return canonical;
    current = next;
  }
  const canonical = canonicalNeteaseSong(current);
  if (canonical) return canonical;
  throw new HaimianError('没能从分享链接里认出歌曲，请换成 music.163.com 的歌曲链接。');
}

async function callHaimian(cookie, method, path, options = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query || {})) query.set(key, value);
  for (const [key, value] of new URLSearchParams(HAIMIAN_COMMON_QUERY)) query.set(key, value);
  const upstream = await fetch(`${HAIMIAN_BASE}${path}?${query.toString()}`, {
    method,
    headers: {
      Cookie: cookie,
      'User-Agent': USER_AGENT,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const raw = await upstream.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = { raw: raw.slice(0, 1200) };
  }
  if (!upstream.ok) throw new HaimianError(`海绵音乐返回 HTTP ${upstream.status}。`, data);
  if (typeof data?.status_code === 'number' && data.status_code !== 0) {
    throw new HaimianError(data.status_info?.status_msg || `海绵音乐业务错误（${data.status_code}）。`, data);
  }
  return data;
}

// ── 火山 VOD 上传（Web Crypto AWS SigV4） ──

function encodeParam(value) {
  return String(value)
    .split('')
    .map((ch) => (/^[A-Za-z0-9_.-]$/.test(ch) || SAFE_PUNCTUATION.has(ch) ? ch : encodeURIComponent(ch)))
    .join('');
}

function buildQuery(params, keys) {
  return keys.map((key) => `${key}=${encodeParam(params[key])}`).join('&');
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return toHex(digest);
}

async function hmacSha256(keyBytes, message) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message)));
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

async function signVodRequest(method, params, body, token, now) {
  const canonicalQuery = Object.keys(params)
    .sort()
    .map((key) => `${key}=${encodeParam(params[key])}`)
    .join('&');
  const day = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}`;
  const date = `${day}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const contentHash = await sha256Hex(body);
  const headers = {
    host: VOD_HOST,
    'x-amz-content-sha256': contentHash,
    'x-amz-date': date,
    'x-amz-security-token': token.sessionToken,
  };
  const signedKeys = Object.keys(headers).sort();
  const canonicalHeaders = signedKeys.map((key) => `${key}:${headers[key]}\n`).join('');
  const signedHeaders = signedKeys.join(';');
  const canonical = [method, '/', canonicalQuery, canonicalHeaders, signedHeaders, contentHash].join('\n');
  const scope = `${day}/cn-north-1/vod/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, await sha256Hex(canonical)].join('\n');
  let signingKey = await hmacSha256(enc.encode(`AWS4${token.secretKey}`), day);
  for (const part of ['cn-north-1', 'vod', 'aws4_request']) {
    signingKey = await hmacSha256(signingKey, part);
  }
  const signature = toHex(await hmacSha256(signingKey, stringToSign));
  return {
    date,
    authorization: `AWS4-HMAC-SHA256 Credential=${token.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    contentHash,
  };
}

function firstValue(value) {
  return Array.isArray(value) ? value[0] : value;
}

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

async function readVodJson(response, what) {
  const raw = await response.text();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    /* 保留空对象 */
  }
  if (!response.ok) throw new HaimianError(`${what}失败（HTTP ${response.status}）：${raw.slice(0, 200)}`);
  const err = asRecord(asRecord(data.ResponseMetadata).Error);
  if (typeof data.status_code === 'number' && data.status_code !== 0) {
    throw new HaimianError(`${what}失败：${String(asRecord(data.status_info).status_msg || `业务错误 ${data.status_code}`)}`);
  }
  if (typeof err.Code === 'string') {
    throw new HaimianError(`${what}失败：${err.Code} ${String(err.Message || '')}`.trim());
  }
  return asRecord(data);
}

async function uploadAudioToHaimianVod(cookie, audioBuffer, crc32) {
  const fileSize = audioBuffer.byteLength;
  if (!fileSize) throw new HaimianError('音频内容为空，无法上传。');

  const tokenResp = await fetch(`${HAIMIAN_BASE}/jd/api/v1/video/get_auth_token?${HAIMIAN_COMMON_QUERY}`, {
    method: 'POST',
    headers: { Cookie: cookie, 'User-Agent': USER_AGENT, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const tokenData = asRecord((await readVodJson(tokenResp, '获取上传凭证')).data);
  const token = {
    accessKey: String(tokenData.access_key ?? ''),
    secretKey: String(tokenData.secret_key ?? ''),
    sessionToken: String(tokenData.auth_token ?? ''),
  };
  if (!token.accessKey || !token.secretKey || !token.sessionToken) {
    throw new HaimianError('获取上传凭证失败：海绵没有返回临时密钥，请检查 Cookie 是否有效。');
  }

  let nonce = '';
  for (let i = 0; i < 10; i += 1) {
    nonce += NONCE_CHARS[Math.floor(Math.random() * NONCE_CHARS.length)];
  }
  const applyParams = {
    Action: 'ApplyUploadInner',
    Version: VOD_API_VERSION,
    SpaceName: VOD_SPACE,
    FileType: 'video',
    IsInner: 1,
    FileSize: fileSize,
    s: nonce,
  };
  const applySigned = await signVodRequest('GET', applyParams, '', token, new Date());
  const applyResp = await fetch(`https://${VOD_HOST}/?${buildQuery(applyParams, Object.keys(applyParams))}`, {
    headers: {
      Authorization: applySigned.authorization,
      'X-Amz-Date': applySigned.date,
      'x-amz-security-token': token.sessionToken,
      'X-Amz-Content-Sha256': applySigned.contentHash,
    },
  });
  const applyResult = asRecord((await readVodJson(applyResp, '申请上传')).Result);
  const address = asRecord(
    applyResult.UploadAddress ?? firstValue(asRecord(applyResult.InnerUploadAddress).UploadNodes),
  );
  const store = asRecord(Array.isArray(address.StoreInfos) ? address.StoreInfos[0] : null);
  const storeUri = String(store.StoreUri ?? '');
  const storeAuth = String(store.Auth ?? '');
  if (!storeUri || !storeAuth) throw new HaimianError('申请上传失败：海绵没有返回上传地址。');
  const uploadHost = String(firstValue(address.UploadHost) || DEFAULT_UPLOAD_HOST);
  const sessionKey = String(address.SessionKey ?? '');
  let vid = String(firstValue(address.Vid) ?? firstValue(address.Vids) ?? '');

  const uploadBase = `https://${uploadHost}/upload/v1/${storeUri}`;
  const uploadHeaders = { Authorization: storeAuth, 'X-Storage-U': '' };
  const initResp = await fetch(`${uploadBase}?uploadmode=part&phase=init`, {
    method: 'POST',
    headers: uploadHeaders,
  });
  const uploadId = String(asRecord((await readVodJson(initResp, '初始化上传')).data).uploadid ?? '');
  if (!uploadId) throw new HaimianError('初始化上传失败：未返回 uploadid。');

  const transferResp = await fetch(
    `${uploadBase}?uploadid=${encodeURIComponent(uploadId)}&phase=transfer&part_number=1`,
    {
      method: 'POST',
      headers: {
        ...uploadHeaders,
        'Content-CRC32': crc32,
        'Content-Type': 'application/octet-stream',
      },
      body: audioBuffer,
    },
  );
  const transferText = await transferResp.text();
  if (!transferResp.ok || !transferText.includes('Success')) {
    throw new HaimianError(`传输音频失败：${transferText.slice(0, 200) || `HTTP ${transferResp.status}`}`);
  }

  const finishResp = await fetch(
    `${uploadBase}?uploadmode=part&phase=finish&uploadid=${encodeURIComponent(uploadId)}`,
    {
      method: 'POST',
      headers: { ...uploadHeaders, 'Content-Type': 'text/plain;charset=UTF-8' },
      body: `1:${crc32}`,
    },
  );
  const finishText = await finishResp.text();
  if (!finishResp.ok || !finishText.includes('Success')) {
    throw new HaimianError(`完成上传失败：${finishText.slice(0, 200) || `HTTP ${finishResp.status}`}`);
  }

  const commitParams = { Action: 'CommitUploadInner', Version: VOD_API_VERSION, SpaceName: VOD_SPACE };
  const commitBody = JSON.stringify({ SessionKey: sessionKey, Functions: [{ name: 'GetMeta' }] });
  const commitSigned = await signVodRequest('POST', commitParams, commitBody, token, new Date());
  const commitResp = await fetch(`https://${VOD_HOST}/?${buildQuery(commitParams, Object.keys(commitParams))}`, {
    method: 'POST',
    headers: {
      Authorization: commitSigned.authorization,
      'X-Amz-Date': commitSigned.date,
      'x-amz-security-token': token.sessionToken,
      'X-Amz-Content-Sha256': commitSigned.contentHash,
      'Content-Type': 'application/json',
    },
    body: commitBody,
  });
  const commitResult = asRecord((await readVodJson(commitResp, '确认上传')).Result);
  if (!vid) vid = String(firstValue(commitResult.Vid) ?? '');
  if (!vid) throw new HaimianError('上传完成但未拿到音频 vid。');
  return { vid };
}

async function handleJsonAction(request) {
  const rawBody = await request.text();
  if (enc.encode(rawBody).byteLength > MAX_JSON_BYTES) return jsonError(request, '请求内容过大。', 413);
  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonError(request, '请求内容不是有效 JSON。');
  }
  const cookie = readCookie(body.cookie);
  if (!cookie) return jsonError(request, '缺少海绵音乐 Cookie。');

  switch (body.action) {
    case 'voices': {
      const voices = [];
      let cursor = '';
      for (let page = 0; page < 5; page += 1) {
        const data = await callHaimian(cookie, 'GET', '/jd/api/v1/generate/me/voices', {
          query: { count: '50', ...(cursor ? { cursor } : {}) },
        });
        const list = data?.data?.voices;
        if (!Array.isArray(list)) break;
        voices.push(...list);
        const next = data?.data?.cursor ? String(data.data.cursor) : '';
        if (!next || next === cursor) break;
        cursor = next;
      }
      return jsonResponse(request, { ok: true, data: { voices } });
    }
    case 'voice-info': {
      const data = await callHaimian(
        cookie,
        'GET',
        `/jd/api/v1/generate/voice/info/${requireDigits(body.voiceId, '音色 ID')}`,
      );
      return jsonResponse(request, { ok: true, data });
    }
    case 'register-voice': {
      if (!body.vid || !/^[A-Za-z0-9_-]{1,64}$/.test(String(body.vid))) {
        return jsonError(request, '音频 vid 格式不正确。');
      }
      const title = optionalText(body.title, 60) || '角色音色';
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/generate/voice/register', {
        body: { lyrics: HAIMIAN_CLONE_SCRIPT, vid: body.vid, source: 2, title },
      });
      return jsonResponse(request, { ok: true, data });
    }
    case 'import-by-link': {
      const rawLink = extractFirstUrl(body.shareLink);
      if (!/^https?:\/\/[^\s]{5,600}$/i.test(rawLink)) return jsonError(request, '歌曲链接格式不正确。');
      let hostname = '';
      try {
        hostname = new URL(rawLink).hostname;
      } catch {
        hostname = '';
      }
      const shareLink = /(^|\.)163cn\.tv$/i.test(hostname) ? await resolveNeteaseShareLink(rawLink) : rawLink;
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/generate/import_music/by_link', {
        body: { share_link: shareLink },
      });
      return jsonResponse(request, { ok: true, data });
    }
    case 'import-status': {
      const data = await callHaimian(
        cookie,
        'GET',
        `/jd/api/v1/generate/import_music/by_link/${requireDigits(body.importId, '导入 ID')}`,
      );
      return jsonResponse(request, { ok: true, data });
    }
    case 'import-by-vid': {
      if (!body.vid || !/^[A-Za-z0-9_-]{1,64}$/.test(String(body.vid))) {
        return jsonError(request, '音频 vid 格式不正确。');
      }
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/generate/import_music/by_vid', {
        body: { vid: body.vid, title: optionalText(body.title, 120) || '本地音频', source_type: 6 },
      });
      return jsonResponse(request, { ok: true, data });
    }
    case 'submit-cover': {
      const lyrics = optionalText(body.lyrics, MAX_LYRICS_CHARS);
      const prompt = optionalText(body.prompt, MAX_PROMPT_CHARS);
      const item = { item_id: requireDigits(body.itemId, '参考歌曲 item_id'), item_type: 4 };
      const refVid = typeof body.referenceVid === 'string' ? body.referenceVid.trim() : '';
      if (/^[A-Za-z0-9_-]{1,64}$/.test(refVid)) item.vid = refVid;
      const duration = Number(body.duration);
      if (Number.isFinite(duration) && duration > 0) item.duration = duration;
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/generate/music', {
        body: {
          prompt,
          ...(lyrics ? { lyrics } : {}),
          title: optionalText(body.title, 120) || '角色翻唱',
          voice_id: requireVoiceId(body.voiceId),
          is_original_prompt: false,
          task_type: 1,
          source_item: [{ item }],
          biz_type: 7,
          batch_size: 1,
        },
      });
      return jsonResponse(request, { ok: true, data });
    }
    case 'submit-original': {
      const lyrics = optionalText(body.lyrics, MAX_LYRICS_CHARS);
      const prompt = optionalText(body.prompt, MAX_PROMPT_CHARS);
      if (!lyrics) return jsonError(request, '原创歌曲需要歌词。');
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/generate/music', {
        body: {
          prompt,
          lyrics,
          title: optionalText(body.title, 120) || '角色原创歌曲',
          voice_id: requireVoiceId(body.voiceId),
          is_original_prompt: false,
          task_type: 1,
          biz_type: 0,
          batch_size: 1,
        },
      });
      return jsonResponse(request, { ok: true, data });
    }
    case 'task': {
      if (!/^[\w-]{1,160}$/.test(String(body.taskId || ''))) return jsonError(request, '任务 ID 格式不正确。');
      const data = await callHaimian(cookie, 'GET', `/jd/api/v1/generate/task/${body.taskId}`);
      return jsonResponse(request, { ok: true, data });
    }
    case 'video-url': {
      if (!body.vid || !/^[A-Za-z0-9_-]{1,64}$/.test(String(body.vid))) {
        return jsonError(request, '成品 vid 格式不正确。');
      }
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/video/video_urls/get', {
        body: { vid: [body.vid], format_type: 1 },
      });
      return jsonResponse(request, { ok: true, data });
    }
    case 'download': {
      if (!body.vid || !/^[A-Za-z0-9_-]{1,64}$/.test(String(body.vid))) {
        return jsonError(request, '成品 vid 格式不正确。');
      }
      const data = await callHaimian(cookie, 'POST', '/jd/api/v1/video/video_urls/get', {
        body: { vid: [body.vid], format_type: 1 },
      });
      const entry = data?.data?.video_urls?.[body.vid];
      const targets = Array.from(
        new Set([entry?.transcoding_video_url, entry?.origin_video_url].map(readMediaUrl).filter(Boolean)),
      );
      if (!targets.length) return jsonError(request, '海绵音乐没有返回可用的成品地址。', 502);
      let lastStatus = 0;
      for (const target of targets) {
        const upstream = await fetch(target, { redirect: 'error' });
        lastStatus = upstream.status;
        if (upstream.ok && upstream.body) {
          return new Response(upstream.body, {
            headers: {
              ...corsHeaders(request),
              'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream',
              'Cache-Control': 'no-store',
            },
          });
        }
        await upstream.body?.cancel();
      }
      return jsonError(request, `下载成品失败（HTTP ${lastStatus}）。`, 502);
    }
    default:
      return jsonError(request, '不支持的海绵音乐操作。');
  }
}

async function handleBinaryUpload(request) {
  const cookie = readCookie(request.headers.get('x-haimian-cookie'));
  if (!cookie) return jsonError(request, '缺少海绵音乐 Cookie。');
  const crc32 = String(request.headers.get('x-audio-crc32') || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(crc32)) return jsonError(request, '缺少有效的音频校验码（CRC32）。');
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    return jsonError(request, '音频文件太大（上限 64MB）。', 413);
  }
  const buffer = await request.arrayBuffer();
  if (!buffer.byteLength) return jsonError(request, '没有收到音频文件。');
  if (buffer.byteLength > MAX_UPLOAD_BYTES) return jsonError(request, '音频文件太大（上限 64MB）。', 413);
  const { vid } = await uploadAudioToHaimianVod(cookie, buffer, crc32);
  return jsonResponse(request, { ok: true, data: { vid } });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (request.method === 'GET' && (path === '/' || path === '/health')) {
        return jsonResponse(request, { ok: true, service: 'sullyos-haimian-cover-worker', version: 1 });
      }
      if (request.method === 'POST' && path === '/haimian/upload') {
        return await handleBinaryUpload(request);
      }
      if (request.method === 'POST' && (path === '/haimian' || path === '/')) {
        return await handleJsonAction(request);
      }
      return jsonError(request, '未找到接口路径。', 404);
    } catch (error) {
      if (error instanceof HaimianError) {
        return jsonError(request, error.message, 502, error.data);
      }
      const message = error instanceof Error ? error.message : '连接海绵音乐失败。';
      return jsonError(request, `连接海绵音乐失败：${message}`, 502);
    }
  },
};
