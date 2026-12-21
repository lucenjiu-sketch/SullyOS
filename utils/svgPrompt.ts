// SVG 矢量绘图模式 — 内置格式规范 + SVG 识别 / 消毒 / 沙盒文档 / PNG 导出工具
//
// 设计原则：
// 1) 前端渲染始终生效（不依赖开关）：聊天与协同工作里出现 ```svg ... ``` 或独立 <svg>...</svg> 即可直接成图；
// 2) 开关仅控制是否向私聊注入这份约 250 字的轻量格式约束；
// 3) 聊天历史上下文里折成简短摘要省 token，协同工作保留完整源码方便反复改图。

export const BUILTIN_SVG_PROMPT = `
# SVG 矢量绘图格式规范

你可以直接绘制 SVG 矢量图（示意图、流程图、图标、涂鸦、插画、排版等）。输出时遵守以下格式与渲染边界：

1. **包裹格式**：用 \`\`\`svg 和 \`\`\` 包裹一个完整的 \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 宽 高">...</svg>\`，代码块内不要夹解释文字。历史记录里的 \`[SVG 矢量图]\` 仅为占位描述，**不要照抄**。
2. **画布与边距**：必须声明 \`viewBox\` 比例；图形和文字四周留出适当边距，避免在不同手机屏幕上被裁切。
3. **自包含与安全**：不要使用 \`<script>\`、事件属性或外部图片/字体链接，使用纯矢量元素、渐变与系统字体（支持轻量 CSS 动画）。
`.trim();

export const COLLABORATION_SVG_RULE =
  '- 需要绘制示意图、流程图、图标、涂鸦或矢量排版时，可直接输出 ```svg ... ``` 代码块（完整 `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 宽 高">...</svg>`，不要写脚本或外链），界面会直接渲染成图并支持导出 PNG/SVG；如需独立下载文件，也可用 `format: svg` 的 artifact 块。';

export function buildSvgPrompt(custom?: string): string {
  const c = (custom || '').trim();
  if (!c) return BUILTIN_SVG_PROMPT;
  return `${BUILTIN_SVG_PROMPT}\n\n## 用户自定义补充\n\n${c}\n`;
}

export interface ParsedSvgBlock {
  /** 提取到的完整 <svg ...>...</svg> 原文（未包裹 ```svg 围栏） */
  svg: string;
  /** 从 <title>/<desc>/<text> 抽取的简短纯文字摘要（截断至 ~80 字） */
  textPreview: string;
}

export interface SvgTextSegment {
  kind: 'text' | 'svg';
  text: string;
  svg?: string;
  textPreview?: string;
}

interface TextRange {
  start: number;
  end: number;
}

interface SvgMatchRange extends TextRange {
  svg: string;
  textPreview: string;
}

/** 找出完整的最外层 <svg ...>...</svg> 范围（支持嵌套 <svg> 标签）。 */
function findBalancedSvgRange(source: string, fromIndex: number): TextRange | null {
  const openTagRe = /<svg(?:\s[^>]*)?>/gi;
  openTagRe.lastIndex = fromIndex;
  const firstOpen = openTagRe.exec(source);
  if (!firstOpen) return null;

  // 自闭合 <svg .../> 无图形内容，不当作有效图形块
  if (/\/\s*>$/.test(firstOpen[0])) return null;

  const tokenRe = /<svg(?:\s[^>]*)?>|<\/\s*svg\s*>/gi;
  tokenRe.lastIndex = firstOpen.index + firstOpen[0].length;
  let depth = 1;
  let tok: RegExpExecArray | null;
  while ((tok = tokenRe.exec(source)) !== null) {
    const raw = tok[0];
    if (raw.startsWith('</')) {
      depth -= 1;
      if (depth === 0) {
        return { start: firstOpen.index, end: tok.index + raw.length };
      }
    } else if (!/\/\s*>$/.test(raw)) {
      depth += 1;
    }
  }
  return null;
}

/** 在给定字符串中尝试提取第一个完整 <svg>...</svg> 片段。 */
export function extractInnerSvgElement(source: string): string | null {
  if (!source || !/<svg\b/i.test(source)) return null;
  const range = findBalancedSvgRange(source, 0);
  if (!range) return null;
  return source.slice(range.start, range.end).trim();
}

/** 从 SVG 文本中抽取简短可读摘要（优先 <title>/<desc>，再补可见 <text>）。 */
export function svgToTextPreview(svg: string): string {
  if (!svg) return '';
  const withoutScripts = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const decode = (raw: string) => raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  const pieces: string[] = [];
  const titleMatch = withoutScripts.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const t = decode(titleMatch[1]);
    if (t) pieces.push(t);
  }
  const descMatch = withoutScripts.match(/<desc\b[^>]*>([\s\S]*?)<\/desc>/i);
  if (descMatch) {
    const d = decode(descMatch[1]);
    if (d && !pieces.includes(d)) pieces.push(d);
  }
  if (pieces.length === 0) {
    const textMatches = withoutScripts.match(/<text\b[^>]*>[\s\S]*?<\/text>/gi) || [];
    for (const m of textMatches) {
      const cleaned = decode(m);
      if (cleaned && !pieces.includes(cleaned)) pieces.push(cleaned);
      if (pieces.join(' / ').length >= 80) break;
    }
  }

  const joined = pieces.join(' · ').trim();
  if (!joined) return '';
  return joined.length > 80 ? `${joined.slice(0, 80)}…` : joined;
}

const SVG_FENCE_LANG_RE = /^(?:svg|svg\+xml|image\/svg\+xml)$/i;

/**
 * 扫描正文中的所有完整 SVG 块（```svg ... ``` 或裸 <svg>...</svg>），
 * 自动跳过 [html]...[/html] 内部以及非 SVG 语言的普通代码块（如 ```tsx / ```html / ```js）。
 */
function scanSvgMatchRanges(content: string): SvgMatchRange[] {
  if (!content || !/<svg\b/i.test(content)) return [];

  // 1. 收集 [html]...[/html] 保护区间，避免吞掉 HTML 卡片里嵌着的 <svg>
  const htmlRanges: TextRange[] = [];
  const htmlRe = /\[html\][\s\S]*?\[\/html\]/gi;
  let hm: RegExpExecArray | null;
  while ((hm = htmlRe.exec(content)) !== null) {
    htmlRanges.push({ start: hm.index, end: hm.index + hm[0].length });
  }
  const insideHtml = (pos: number) => htmlRanges.some(r => pos >= r.start && pos < r.end);

  const matches: SvgMatchRange[] = [];
  const tokenRe = /```([^\r\n`]*)\r?\n([\s\S]*?)```|<svg(?:\s[^>]*)?>/gi;
  let cursor = 0;

  while (cursor < content.length) {
    tokenRe.lastIndex = cursor;
    const m = tokenRe.exec(content);
    if (!m) break;

    if (insideHtml(m.index)) {
      const enclosing = htmlRanges.find(r => m.index >= r.start && m.index < r.end);
      cursor = enclosing ? enclosing.end : m.index + 1;
      continue;
    }

    if (m[0].startsWith('```')) {
      const lang = (m[1] || '').trim().toLowerCase();
      const body = m[2] || '';
      const trimmedBody = body.trim();
      const canBeSvgFence =
        SVG_FENCE_LANG_RE.test(lang)
        || ((lang === '' || lang === 'xml') && /^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!DOCTYPE[\s\S]*?>\s*)?<svg\b/i.test(trimmedBody));

      if (canBeSvgFence) {
        const innerSvg = extractInnerSvgElement(body);
        if (innerSvg) {
          matches.push({
            start: m.index,
            end: m.index + m[0].length,
            svg: innerSvg,
            textPreview: svgToTextPreview(innerSvg),
          });
        }
      }
      // 无论是否命中 SVG，都跳过整个围栏代码块，避免把 ```tsx / ```html 示例代码当成图形
      cursor = m.index + m[0].length;
      continue;
    }

    // 裸 <svg ...>...</svg>
    const balanced = findBalancedSvgRange(content, m.index);
    if (!balanced) {
      // 未闭合（比如流式截断），停止把后续文本误当 SVG
      cursor = m.index + m[0].length;
      continue;
    }
    const rawSvg = content.slice(balanced.start, balanced.end).trim();
    matches.push({
      start: balanced.start,
      end: balanced.end,
      svg: rawSvg,
      textPreview: svgToTextPreview(rawSvg),
    });
    cursor = balanced.end;
  }

  return matches;
}

/** 是否包含至少一个可渲染的完整 SVG 块（用于快速分支判断）。 */
export function hasCompleteSvgBlock(content: string): boolean {
  return scanSvgMatchRanges(content).length > 0;
}

/**
 * 从 AI 回复中抽取所有完整 SVG 块，返回图形列表与移除图形后的剩余正文。
 * 不会动 [html]...[/html] 内的 SVG，也不会截断非 SVG 语言的代码块。
 */
export function extractSvgBlocks(content: string): {
  blocks: ParsedSvgBlock[];
  cleanedContent: string;
} {
  const ranges = scanSvgMatchRanges(content);
  if (ranges.length === 0) {
    return { blocks: [], cleanedContent: content };
  }

  const blocks: ParsedSvgBlock[] = [];
  const out: string[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) out.push(content.slice(cursor, r.start));
    blocks.push({ svg: r.svg, textPreview: r.textPreview });
    cursor = r.end;
  }
  if (cursor < content.length) out.push(content.slice(cursor));

  const cleanedContent = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { blocks, cleanedContent };
}

/**
 * 将文本按普通文字与完整 SVG 块切分，用于直接内联渲染（用户自发 SVG / 协同转发 / 旧消息）。
 */
export function splitTextWithSvgBlocks(content: string): SvgTextSegment[] {
  const ranges = scanSvgMatchRanges(content);
  if (ranges.length === 0) {
    return content ? [{ kind: 'text', text: content }] : [];
  }
  const segments: SvgTextSegment[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      const before = content.slice(cursor, r.start);
      if (before.trim()) segments.push({ kind: 'text', text: before });
    }
    segments.push({ kind: 'svg', text: r.svg, svg: r.svg, textPreview: r.textPreview });
    cursor = r.end;
  }
  if (cursor < content.length) {
    const tail = content.slice(cursor);
    if (tail.trim()) segments.push({ kind: 'text', text: tail });
  }
  return segments;
}

/**
 * 将完整 SVG 块替换为可读占位文本（用于通知横幅、语音朗读、全文搜索、外部翻译等非图形路径）。
 */
export function stripSvgBlocks(content: string, placeholder = '[SVG 矢量图]'): string {
  const ranges = scanSvgMatchRanges(content);
  if (ranges.length === 0) return content;
  const trimmedPlaceholder = placeholder.trim();
  const out: string[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) out.push(content.slice(cursor, r.start));
    if (trimmedPlaceholder) {
      const label = r.textPreview ? `${trimmedPlaceholder} ${r.textPreview}` : trimmedPlaceholder;
      const prev = out[out.length - 1] || '';
      const needLeadingSpace = prev.length > 0 && !/\s$/.test(prev);
      out.push(needLeadingSpace ? ` ${label}` : label);
    } else if (placeholder) {
      out.push(placeholder);
    }
    cursor = r.end;
  }
  if (cursor < content.length) {
    const tail = content.slice(cursor);
    const prev = out[out.length - 1] || '';
    const needTrailingSpace = trimmedPlaceholder && prev.length > 0 && !/\s$/.test(prev) && tail.length > 0 && !/^\s/.test(tail);
    out.push(needTrailingSpace ? ` ${tail}` : tail);
  }
  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const parseNumericAttr = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) return null;
  const m = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)(?:px)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * 清洗并规范化 SVG 源码：
 * - 移除 script / foreignObject / iframe / object / embed / 事件属性 / 危险与外链协议；
 * - 补齐 xmlns 与缺失的 viewBox（便于隔离渲染与导出 PNG/SVG）。
 */
export function sanitizeSvgSource(rawSvg: string): string {
  const extracted = extractInnerSvgElement(rawSvg) || rawSvg.trim();
  if (!extracted) return '';

  let svg = extracted
    // 危险嵌入标签
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '')
    .replace(/<link\b[^>]*\/?>/gi, '')
    .replace(/<meta\b[^>]*\/?>/gi, '')
    // 禁止 <style> 里的 @import 拉取外部样式
    .replace(/@import\b[^;]*;?/gi, '')
    // 内联事件属性（onClick / onload / onerror 等）
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // href / xlink:href / src 过滤：只允许内部 #id 引用和常见位图 data URI
    .replace(
      /\s((?:xlink:)?href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
      (full, attr: string, dq?: string, sq?: string) => {
        const val = (dq ?? sq ?? '').trim();
        if (!val || val.startsWith('#') || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(val)) {
          return full;
        }
        return '';
      },
    )
    // CSS url(...) 过滤：只允许内部 url(#id) 和安全图片 data URI
    .replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, _q: string, target: string) => {
      const val = target.trim();
      if (val.startsWith('#') || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(val)) {
        return full;
      }
      return 'none';
    });

  // 规范根 <svg ...> 属性：补齐 xmlns / xmlns:xlink / viewBox
  svg = svg.replace(/^<svg\b([^>]*)>/i, (_full, rawAttrs: string) => {
    let attrs = rawAttrs || '';
    if (!/\bxmlns\s*=/i.test(attrs)) {
      attrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (/\bxlink:/i.test(svg) && !/\bxmlns:xlink\s*=/i.test(attrs)) {
      attrs += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
    }
    if (!/\bviewBox\s*=/i.test(attrs)) {
      const wMatch = attrs.match(/\bwidth\s*=\s*["']([^"']+)["']/i);
      const hMatch = attrs.match(/\bheight\s*=\s*["']([^"']+)["']/i);
      const w = parseNumericAttr(wMatch?.[1]);
      const h = parseNumericAttr(hMatch?.[1]);
      if (w && h) {
        attrs += ` viewBox="0 0 ${w} ${h}"`;
      }
    }
    return `<svg${attrs}>`;
  });

  return svg.trim();
}

export interface SvgDimensions {
  width: number;
  height: number;
  aspectRatio: number;
}

/** 从 viewBox 或 width/height 估算画布尺寸，缺省回退 400×300。 */
export function parseSvgDimensions(rawSvg: string): SvgDimensions {
  const openTag = rawSvg.match(/<svg\b([^>]*)>/i)?.[1] || '';
  const vbMatch = openTag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && Number.isFinite(nums[2]) && Number.isFinite(nums[3]) && nums[2] > 0 && nums[3] > 0) {
      const width = nums[2];
      const height = nums[3];
      return { width, height, aspectRatio: Math.min(4, Math.max(0.25, width / height)) };
    }
  }
  const w = parseNumericAttr(openTag.match(/\bwidth\s*=\s*["']([^"']+)["']/i)?.[1]);
  const h = parseNumericAttr(openTag.match(/\bheight\s*=\s*["']([^"']+)["']/i)?.[1]);
  if (w && h) {
    return { width: w, height: h, aspectRatio: Math.min(4, Math.max(0.25, w / h)) };
  }
  return { width: 400, height: 300, aspectRatio: 4 / 3 };
}

const SVG_CARD_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'";

/**
 * 构建用于沙盒 iframe srcDoc 的 SVG 渲染文档。
 * - 严格 CSP 禁外网、禁脚本、禁表单；
 * - 保留 SVG 自身 <filter> 阴影/发光，不强行覆盖 filter；
 * - 让根 <svg> 按比例自适应填满容器宽度且不裁切。
 */
export function buildSvgCardDocument(
  rawSvg: string,
  options?: { backgroundCss?: string; paddingPx?: number },
): string {
  const safeSvg = sanitizeSvgSource(rawSvg);
  const bg = options?.backgroundCss || 'transparent';
  const pad = options?.paddingPx ?? 8;
  return `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${SVG_CARD_CSP}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;width:100%;height:100%;background:${bg};overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}body{display:flex;align-items:center;justify-content:center;padding:${pad}px;box-sizing:border-box;}body>svg{display:block;width:100%;height:auto;max-width:100%;max-height:100%;}</style></head><body>${safeSvg}</body></html>`;
}

/** 构造可供下载保存的干净 .svg Blob。 */
export function createSvgFileBlob(rawSvg: string): Blob {
  const safeSvg = sanitizeSvgSource(rawSvg);
  const content = safeSvg.startsWith('<?xml')
    ? safeSvg
    : `<?xml version="1.0" encoding="UTF-8"?>\n${safeSvg}`;
  return new Blob([content], { type: 'image/svg+xml;charset=utf-8' });
}

/**
 * 在浏览器端将 SVG 光栅化为高清 PNG Blob。
 * 默认垫纯白底（手机相册深色模式下深色线条才不会变隐形），传 backgroundColor: null 可保留透明底。
 */
export async function renderSvgToPngBlob(
  rawSvg: string,
  options?: { maxSide?: number; backgroundColor?: string | null },
): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('当前环境不支持导出 PNG');
  }
  const safeSvg = sanitizeSvgSource(rawSvg);
  if (!safeSvg) throw new Error('SVG 内容为空');

  const dims = parseSvgDimensions(safeSvg);
  const targetMax = Math.max(480, Math.min(2400, options?.maxSide ?? 1600));
  const longest = Math.max(dims.width, dims.height);
  const scale = longest > 0 ? Math.min(4, Math.max(1, targetMax / longest)) : 2;
  const pixelWidth = Math.max(64, Math.round(dims.width * scale));
  const pixelHeight = Math.max(64, Math.round(dims.height * scale));

  // 为根 <svg> 写入明确像素宽高，保证 Safari / Android WebView 按高清尺寸绘制到 canvas
  const sizedSvg = safeSvg.replace(/^<svg\b([^>]*)>/i, (_full, rawAttrs: string) => {
    const cleaned = (rawAttrs || '')
      .replace(/\s+width\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+height\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<svg${cleaned} width="${pixelWidth}" height="${pixelHeight}">`;
  });

  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sizedSvg)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('SVG 渲染为图片失败'));
    image.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');

  const bgColor = options?.backgroundColor === undefined ? '#ffffff' : options.backgroundColor;
  if (bgColor) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
  }
  ctx.drawImage(img, 0, 0, pixelWidth, pixelHeight);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('PNG 编码失败'));
    }, 'image/png');
  });
}
