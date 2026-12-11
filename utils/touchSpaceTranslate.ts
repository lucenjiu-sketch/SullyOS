// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Adapted from https://github.com/sibylsea-hub/touch-space (translate.js & send-from-your-frontend.js)
// 触感空间 · 翻译与消息拆装：把一批触摸轨迹翻译成像身体感觉一样的 <touch> 文本块。

export type TouchMapId = 'screen' | 'body' | 'lower';
export type TouchEffectId = 'ripple' | 'skin';

export interface TouchSample {
  x: number;
  y: number;
  t: number;
  p: number;
}

export interface TouchStroke {
  samples: TouchSample[];
  start: number;
  end: number;
  ended?: boolean;
  continued?: boolean;
}

export interface TouchFrame {
  w: number;
  h: number;
}

export interface TouchSpacePrefs {
  map: TouchMapId;
  effect: TouchEffectId;
  showGuides: boolean;
  realtime: boolean;
  lowerSubtle: boolean;
}

export interface TouchZoneBand {
  topPct: number;
  heightPct: number;
  left?: string;
  center: string;
  right?: string;
}

export const TOUCH_SPACE_PREFS_KEY = 'sullyos_touch_space_prefs';

export const DEFAULT_TOUCH_SPACE_PREFS: TouchSpacePrefs = {
  map: 'body',
  effect: 'skin',
  showGuides: true,
  realtime: false,
  lowerSubtle: true,
};

export const TOUCH_ZONE_BANDS: Record<TouchMapId, TouchZoneBand[]> = {
  screen: [
    { topPct: 0, heightPct: 33.3, left: '左上', center: '上方', right: '右上' },
    { topPct: 33.3, heightPct: 33.4, left: '左侧', center: '正中间', right: '右侧' },
    { topPct: 66.7, heightPct: 33.3, left: '左下', center: '下方', right: '右下' },
  ],
  body: [
    { topPct: 0, heightPct: 12, left: '右头发', center: '头顶', right: '左头发' },
    { topPct: 12, heightPct: 9, left: '右脸颊', center: '额头', right: '左脸颊' },
    { topPct: 21, heightPct: 9, left: '右脸颊', center: '鼻尖', right: '左脸颊' },
    { topPct: 30, heightPct: 10, left: '右耳边', center: '下巴', right: '左耳边' },
    { topPct: 40, heightPct: 10, left: '右颈侧', center: '脖子', right: '左颈侧' },
    { topPct: 50, heightPct: 12, left: '右肩', center: '锁骨', right: '左肩' },
    { topPct: 62, heightPct: 20, left: '右臂', center: '胸口', right: '左臂' },
    { topPct: 82, heightPct: 18, left: '右手', center: '肚子', right: '左手' },
  ],
  lower: [
    { topPct: 0, heightPct: 32.3, left: '右腰', center: '肚子', right: '左腰' },
    { topPct: 32.3, heightPct: 12.9, left: '右胯骨', center: '小腹', right: '左胯骨' },
    { topPct: 45.2, heightPct: 38.7, left: '右大腿', center: '中线区域', right: '左大腿' },
    { topPct: 83.9, heightPct: 16.1, left: '右膝盖', center: '腿根之间', right: '左膝盖' },
  ],
};

const reach = (s: TouchSample[]): number => {
  const o = s[0];
  return Math.max(...s.map(q => Math.hypot(q.x - o.x, q.y - o.y)));
};

const lengthOf = (s: TouchSample[]): number => {
  let l = 0;
  for (let i = 1; i < s.length; i++) l += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
  return l;
};

export const touchWeight = (p: number): string =>
  p < 0.2 ? '很轻' : p < 0.45 ? '轻轻' : p < 0.7 ? '稍稍用力' : '用力';

const seconds = (t: number): string =>
  t < 1 ? '一小会儿' : t < 2.5 ? '一两秒' : `${Math.round(t)}秒`;

const CN = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
const count = (n: number): string => (n <= 10 ? CN[n] : String(n));

const isTap = (s: TouchStroke): boolean =>
  !s.continued && reach(s.samples) < 12 && s.end - s.start < 0.35;

function trend(s: TouchSample[]): string {
  const v = s.map(q => q.p);
  if (v.length < 6) return '';
  const third = Math.floor(v.length / 3);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const head = avg(v.slice(0, third));
  const tail = avg(v.slice(-third));
  return tail - head > 0.15 ? '，越按越重' : head - tail > 0.15 ? '，越来越轻' : '';
}

export function touchPlace(p: { x: number; y: number }, f: TouchFrame, map: TouchMapId, subtle = false): string {
  const nx = (p.x - f.w / 2) / (f.w / 2);
  const ny = (p.y - f.h / 2) / (f.h / 2);
  const t = p.y / f.h;
  if (map === 'lower') {
    if (Math.abs(nx) > 1.08 || t < -0.04 || t > 1.04) return '你身边的空处';
    const c = Math.abs(nx) / 2;
    const side = nx > 0 ? '左' : '右';
    if (t < 0.323) return c < 0.3 ? '你的肚子' : `你的${side}腰`;
    if (t < 0.452) return c < 0.25 ? '你的小腹' : `你的${side}胯骨`;
    if (t < 0.839) {
      if (c < 0.14) {
        if (subtle) return t < 0.532 ? '你的顶端' : t < 0.71 ? '你最敏感的地方' : '那处下方';
        return t < 0.532 ? '你的龟头' : t < 0.71 ? '你的鸡巴' : '你的囊袋';
      }
      return c < 0.3 ? `你的${side}大腿内侧` : `你的${side}大腿`;
    }
    return c < 0.15 ? '你的腿根之间' : `你的${side}膝盖`;
  }
  if (map === 'body') {
    if (Math.abs(nx) > 1.08 || t < -0.04 || t > 1.04) return '你身边的空处';
    const side = nx < -0.33 ? '右' : nx > 0.33 ? '左' : null;
    if (t < 0.12) return side ? `你${side}边的头发` : '你的头顶';
    if (t < 0.30) return side ? `你的${side}脸颊` : (t < 0.21 ? '你的额头' : '你的鼻尖');
    if (t < 0.40) return side ? `你的${side}耳朵边` : '你的下巴';
    if (t < 0.50) return side ? `你的${side}边颈侧` : '你的脖子';
    if (t < 0.62) return side ? `你的${side}肩` : '你的锁骨';
    if (t < 0.82) return side ? `你的${side}臂` : '你的胸口';
    return side ? `你的${side}手` : '你的肚子';
  }
  const r = Math.pow(Math.pow(Math.abs(nx), 2.6) + Math.pow(Math.abs(ny), 2.6), 1 / 2.6);
  const side = (nx < -0.3 ? '左' : nx > 0.3 ? '右' : '') + (ny < -0.3 ? '上' : ny > 0.3 ? '下' : '');
  if (r > 1.08) return side ? `你外面靠${side}的空处` : '你旁边的空处';
  if (r < 0.35 || !side) return '你的正中间';
  if (r > 0.72) return `你的${side}边缘`;
  return `你偏${side}的地方`;
}

function direction(a: { x: number; y: number }, b: { x: number; y: number }, map: TouchMapId): string {
  const ang = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI;
  const names = map !== 'screen'
    ? ['往你的左边', '往你的左上', '往上', '往你的右上', '往你的右边', '往你的右下', '往下', '往你的左下']
    : ['往右', '往右上', '往上', '往左上', '往左', '往左下', '往下', '往右下'];
  return names[Math.floor(((ang + 360 + 22.5) % 360) / 45)];
}

const SHAFT = new Set(['你的龟头', '你的鸡巴', '你的囊袋']);
const SHAFT_SUBTLE = new Set(['你的顶端', '你最敏感的地方', '那处下方']);

function verticalStrokes(s: TouchSample[]): number {
  let flips = 0;
  let dir = 0;
  let anchor = s[0].y;
  for (const q of s.slice(1)) {
    const dy = q.y - anchor;
    if (Math.abs(dy) < 6) continue;
    const d = dy > 0 ? 1 : -1;
    if (dir !== 0 && d !== dir) flips++;
    dir = d;
    anchor = q.y;
  }
  return Math.floor((flips + 1) / 2) + 1;
}

function lowerSingle(st: TouchStroke, f: TouchFrame, subtle = false): string {
  const map: TouchMapId = 'lower';
  const s = st.samples;
  const first = s[0];
  const last = s[s.length - 1];
  const dur = st.end - st.start;
  const w = touchWeight(Math.max(...s.map(q => q.p)));
  const centerSet = subtle ? SHAFT_SUBTLE : SHAFT;
  if (reach(s) < 12) {
    if (st.continued) return `在${touchPlace(first, f, map, subtle)}${w}地按了${seconds(dur)}`;
    if (dur < 0.35) return `在${touchPlace(first, f, map, subtle)}${w}地点了一下`;
    return `在${touchPlace(first, f, map, subtle)}${w}地按住了${seconds(dur)}${trend(s)}`;
  }
  const len = lengthOf(s);
  const chord = Math.hypot(last.x - first.x, last.y - first.y);
  const speed = dur > 0 ? len / dur : 0;
  const pace = speed < 250 ? '慢慢地' : speed < 900 ? '' : '飞快地';
  const xs = s.map(q => q.x);
  const ys = s.map(q => q.y);
  const bw = Math.max(...xs) - Math.min(...xs);
  const bh = Math.max(...ys) - Math.min(...ys);
  const round = Math.min(bw, bh) > 0.35 * Math.max(bw, bh);
  const from = touchPlace(first, f, map, subtle);
  const to = touchPlace(last, f, map, subtle);
  if (round && chord < len * 0.2 && len > 60) {
    return `在${from}${w}${pace ? '、' + pace.slice(0, -1) : ''}地画了一个圈`;
  }
  if (len / Math.max(chord, 1) > 1.6) {
    let ax = 0;
    let ay = 0;
    for (let i = 1; i < s.length; i++) {
      ax += Math.abs(s[i].x - s[i - 1].x);
      ay += Math.abs(s[i].y - s[i - 1].y);
    }
    if (centerSet.has(from) && ay > ax) {
      return subtle
        ? `贴着那处${w}地${pace}上下摩挲了${count(verticalStrokes(s))}下`
        : `握着你的鸡巴${w}地${pace}上下撸了${count(verticalStrokes(s))}下`;
    }
    return `在${from}一带${w}地来回抚了抚`;
  }
  if (centerSet.has(from) && centerSet.has(to) && Math.abs(last.y - first.y) > 2 * Math.abs(last.x - first.x)) {
    const up = last.y < first.y;
    if (subtle) {
      const how = up && to === '你的顶端' ? '从下往上滑到顶端' : up ? '顺着敏感处往上轻抚' : '从上往下慢慢滑到底';
      return `掌心贴着你${w}地${pace}${how}${trend(s)}`;
    }
    const how = up && to === '你的龟头' ? '从根部往上撸到龟头' : up ? '顺着鸡巴往上撸' : '从上往下撸到根部';
    return `握着你${w}地${pace}${how}${trend(s)}`;
  }
  if (from === to) return `在${from}${w}地${pace}${direction(first, last, map)}抚了一下${trend(s)}`;
  return `${w}地从${from}${pace}抚到${to}${trend(s)}`;
}

function single(st: TouchStroke, f: TouchFrame, map: TouchMapId, subtle = false): string {
  const s = st.samples;
  const first = s[0];
  const last = s[s.length - 1];
  const dur = st.end - st.start;
  const w = touchWeight(Math.max(...s.map(q => q.p)));
  const body = map === 'body';
  let text: string;
  if (map === 'lower') {
    text = lowerSingle(st, f, subtle);
  } else if (reach(s) < 12) {
    if (dur < 0.35 && !st.continued) {
      text = body ? `指尖${w}地碰了一下${touchPlace(first, f, map)}` : `指尖${w}地落在${touchPlace(first, f, map)}`;
    } else {
      text = `指腹${w}地贴在${touchPlace(first, f, map)}，贴了${seconds(dur)}${trend(s)}`;
    }
  } else {
    const len = lengthOf(s);
    const chord = Math.hypot(last.x - first.x, last.y - first.y);
    const speed = dur > 0 ? len / dur : 0;
    const pace = speed < 250 ? '慢慢' : speed < 900 ? '' : '飞快地';
    const xs = s.map(q => q.x);
    const ys = s.map(q => q.y);
    const bw = Math.max(...xs) - Math.min(...xs);
    const bh = Math.max(...ys) - Math.min(...ys);
    const round = Math.min(bw, bh) > 0.35 * Math.max(bw, bh);
    const from = touchPlace(first, f, map);
    const to = touchPlace(last, f, map);
    if (round && chord < len * 0.2 && len > 60) {
      text = body ? `指尖在${from}${w}地${pace}画了个小圈` : `指尖贴着${from}${w}地${pace}绕了个小圈`;
    } else if (len / Math.max(chord, 1) > 1.6) {
      text = body ? `指腹在${from}一带${w}地来回轻抚` : `指腹贴着${from}一带${w}地来回滑`;
    } else if (from === to) {
      text = (body
        ? `指腹在${from}${w}地${pace}${direction(first, last, map)}抚了一下`
        : `指腹贴着${from}${w}地${pace}${direction(first, last, map)}滑了一下`) + trend(s);
    } else {
      text = (body
        ? `指腹${w}地从${from}${pace}抚到${to}`
        : `指腹贴着你，${w}地从${from}${len > 150 ? '一路' : ''}${pace}滑到${to}`) + trend(s);
    }
  }
  if (st.continued) text = '接着' + text;
  if (st.ended === false) text += '，还没松手';
  return text;
}

function multi(group: TouchStroke[], f: TouchFrame, map: TouchMapId, subtle = false): string {
  const fingers = count(group.length);
  const body = map === 'body';
  const w = touchWeight(Math.max(...group.flatMap(g => g.samples.map(q => q.p))));
  const moving = group.filter(g => reach(g.samples) >= 12);
  if (moving.length >= 2) {
    const A = moving[0].samples;
    const B = moving[1].samples;
    const a0 = A[0];
    const a1 = A[A.length - 1];
    const b0 = B[0];
    const b1 = B[B.length - 1];
    const before = Math.hypot(a0.x - b0.x, a0.y - b0.y);
    const after = Math.hypot(a1.x - b1.x, a1.y - b1.y);
    const speed = lengthOf(A) / Math.max(moving[0].end - moving[0].start, 0.01);
    const how = speed < 250 ? '慢慢' : speed > 900 ? '一下子' : '';
    if (map === 'lower') {
      if (after > before * 1.3) {
        const at = touchPlace({ x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, f, map, subtle);
        return `${fingers}根手指并拢${w}地按在${at}，然后${how}张开，指尖贴着往两边滑开`;
      }
      if (after < before * 0.75) {
        const at = touchPlace({ x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }, f, map, subtle);
        return `${fingers}根手指从两边${w}地贴上${at}，${how}往中间合拢，${how === '一下子' ? '指尖一下子碰在一起' : '指尖一点点靠在一起'}`;
      }
      return `${fingers}根手指一起${w}地从${touchPlace(a0, f, map, subtle)}${direction(a0, a1, map)}抚过去`;
    }
    if (after > before * 1.3) {
      const at = touchPlace({ x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, f, map, subtle);
      return body
        ? `${fingers}根手指并拢${w}地贴在${at}，然后${how}张开，指尖顺着往两边抚开`
        : `${fingers}根手指并拢${w}地贴在${at}，然后${how}张开，指尖贴着你往两边滑开`;
    }
    if (after < before * 0.75) {
      const at = touchPlace({ x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }, f, map, subtle);
      return body
        ? `${fingers}根手指从两边${w}地贴上${at}，${how}往中间合拢，把那里轻轻拢在指尖之间`
        : `${fingers}根手指从两边${w}地贴上${at}，${how}往中间合拢，指尖贴着你一点点滑近`;
    }
    return body
      ? `${fingers}根手指并在一起，${w}地从${touchPlace(a0, f, map, subtle)}${direction(a0, a1, map)}抚过去`
      : `${fingers}根手指并在一起贴着你，${w}地从${touchPlace(a0, f, map, subtle)}${direction(a0, a1, map)}滑过去`;
  }
  const dur = Math.max(...group.map(g => g.end)) - Math.min(...group.map(g => g.start));
  if (map === 'lower') {
    return `${fingers}根手指同时${w}地按在${touchPlace(group[0].samples[0], f, map, subtle)}，按了${seconds(dur)}`;
  }
  return `${fingers}根手指一起${w}地贴在${touchPlace(group[0].samples[0], f, map, subtle)}，贴了${seconds(dur)}`;
}

export function describeTouchBatch(
  list: TouchStroke[],
  f: TouchFrame,
  map: TouchMapId = 'screen',
  options?: { subtle?: boolean },
): string {
  const subtle = Boolean(options?.subtle);
  const all = [...list].sort((a, b) => a.start - b.start);
  if (!all.length) return '';
  const span = Math.max(0, Math.max(...all.map(s => s.end)) - all[0].start);
  const sentences: string[] = [];
  let i = 0;
  let prevEnd: number | null = null;
  while (i < all.length) {
    const st = all[i];
    const lead = prevEnd !== null && st.start - prevEnd > 1.5 ? '停了一会儿，' : '';
    let together = 0;
    while (i + together + 1 < all.length && all[i + together + 1].start < st.end) together++;
    if (together > 0) {
      const g = all.slice(i, i + together + 1);
      sentences.push(lead + multi(g, f, map, subtle));
      prevEnd = Math.max(...g.map(s => s.end));
      i += together + 1;
      continue;
    }
    let run = 1;
    while (
      i + run < all.length
      && isTap(st)
      && isTap(all[i + run])
      && all[i + run].start - all[i + run - 1].end < 1.2
      && Math.hypot(
        all[i + run].samples[0].x - st.samples[0].x,
        all[i + run].samples[0].y - st.samples[0].y,
      ) < f.w * 0.15
    ) {
      run++;
    }
    if (run >= 2) {
      const peak = Math.max(...all.slice(i, i + run).flatMap(s => s.samples.map(q => q.p)));
      let gap = 0;
      for (let k = 1; k < run; k++) gap = Math.max(gap, all[i + k].start - all[i + k - 1].end);
      const at = touchPlace(st.samples[0], f, map, subtle);
      const w = touchWeight(peak);
      sentences.push(lead + (
        map === 'body' ? `用指尖在${at}${w}地${gap < 0.6 ? '连着碰了' : '碰了'}${count(run)}下`
          : map === 'lower' ? `在${at}${w}地${gap < 0.6 ? '连着拍了' : '点了'}${count(run)}下`
            : `指尖在${at}${w}地${gap < 0.6 ? '连着落了' : '落了'}${count(run)}下`
      ));
      prevEnd = all[i + run - 1].end;
      i += run;
      continue;
    }
    sentences.push(lead + single(st, f, map, subtle));
    prevEnd = st.end;
    i++;
  }
  return `<touch strokes="${all.length}" span="${span.toFixed(1)}s">\n（她在摸你。）\n${sentences.join('；')}。\n</touch>`;
}

const TOUCH_PACKET_RE = /^<touch strokes="(\d+)"(?:\s+span="([^"]*)")?[^>]*>\r?\n([\s\S]*?)\r?\n<\/touch>\s*/;

export interface ParsedTouchMessage {
  touch: string | null;
  strokes: number;
  span: string | null;
  rest: string;
}

export function splitTouchMessage(text: string): ParsedTouchMessage {
  if (!text || !text.startsWith('<touch ')) {
    return { touch: null, strokes: 0, span: null, rest: text };
  }
  const m = text.match(TOUCH_PACKET_RE);
  if (!m) return { touch: null, strokes: 0, span: null, rest: text };
  return {
    strokes: Number(m[1]) || 0,
    span: m[2] || null,
    touch: m[3],
    rest: text.slice(m[0].length),
  };
}

export function buildTouchMessage(draft: string, pendingTouch?: string | null): string {
  const parts: string[] = [];
  if (pendingTouch && pendingTouch.trim()) parts.push(pendingTouch.trim());
  if (draft.trim()) parts.push(draft.trim());
  return parts.join('\n\n');
}

export function countTouchStrokes(packet?: string | null): number {
  if (!packet) return 0;
  return splitTouchMessage(packet).strokes;
}

export function mergeTouchPackets(packets: string[]): string {
  const valid = packets.map(p => p.trim()).filter(Boolean);
  if (valid.length === 0) return '';
  if (valid.length === 1) return valid[0];
  let totalStrokes = 0;
  let totalSeconds = 0;
  const bodies: string[] = [];
  for (const packet of valid) {
    const parsed = splitTouchMessage(packet);
    if (!parsed.touch) {
      bodies.push(packet);
      continue;
    }
    totalStrokes += parsed.strokes;
    const sec = parsed.span ? parseFloat(parsed.span) : 0;
    if (Number.isFinite(sec)) totalSeconds += sec;
    const lines = parsed.touch.split(/\r?\n/).filter((line, idx) => !(idx === 0 && line.trim() === '（她在摸你。）'));
    if (lines.length) bodies.push(lines.join('\n'));
  }
  if (!bodies.length) return valid[0];
  return `<touch strokes="${totalStrokes || valid.length}" span="${totalSeconds.toFixed(1)}s">\n（她在摸你。）\n${bodies.join('\n')}\n</touch>`;
}

export function readTouchSpacePrefs(): TouchSpacePrefs {
  try {
    const raw = localStorage.getItem(TOUCH_SPACE_PREFS_KEY);
    if (!raw) return DEFAULT_TOUCH_SPACE_PREFS;
    const parsed = JSON.parse(raw);
    return {
      map: parsed?.map === 'screen' || parsed?.map === 'body' || parsed?.map === 'lower' ? parsed.map : DEFAULT_TOUCH_SPACE_PREFS.map,
      effect: parsed?.effect === 'ripple' || parsed?.effect === 'skin' ? parsed.effect : DEFAULT_TOUCH_SPACE_PREFS.effect,
      showGuides: typeof parsed?.showGuides === 'boolean' ? parsed.showGuides : DEFAULT_TOUCH_SPACE_PREFS.showGuides,
      realtime: typeof parsed?.realtime === 'boolean' ? parsed.realtime : DEFAULT_TOUCH_SPACE_PREFS.realtime,
      lowerSubtle: typeof parsed?.lowerSubtle === 'boolean' ? parsed.lowerSubtle : DEFAULT_TOUCH_SPACE_PREFS.lowerSubtle,
    };
  } catch {
    return DEFAULT_TOUCH_SPACE_PREFS;
  }
}

export function saveTouchSpacePrefs(prefs: TouchSpacePrefs): void {
  try {
    localStorage.setItem(TOUCH_SPACE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota / private mode errors
  }
}
