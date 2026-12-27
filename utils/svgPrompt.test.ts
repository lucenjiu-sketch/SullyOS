import { describe, it, expect } from 'vitest';
import {
  BUILTIN_SVG_PROMPT,
  buildSvgCardDocument,
  buildSvgPrompt,
  extractSvgBlocks,
  hasCompleteSvgBlock,
  parseSvgDimensions,
  sanitizeSvgSource,
  splitTextWithSvgBlocks,
  stripSvgBlocks,
  svgToTextPreview,
} from './svgPrompt';
import { buildHtmlPrompt, MINIMAL_HTML_PROMPT } from './htmlPrompt';
import { buildChatOutputStylePrompt } from './chatOutputStylePrompt';
import { stripSensitiveCardFields } from './characterCard';
import { sanitizeForNotification, sanitizeIntoSegments } from './sanitize';
import { searchableChatMessageText } from './chatMessageSearch';
import { stripTranslatableText } from './chatTurnTranslation';
import { parseCollaborationMarkdown } from '../features/collaboration/markdown';
import { materializeArtifact, parseArtifactBlocks } from '../features/collaboration/files';
import type { CharacterProfile } from '../types';

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120">
  <title>小猫咪</title>
  <rect width="200" height="120" rx="16" fill="#fff7ed"/>
  <circle cx="100" cy="60" r="32" fill="#fdba74"/>
</svg>`;

describe('svgPrompt 提取与边界保护', () => {
  it('能从 ```svg 代码块和裸 <svg> 中提取完整图形并保留正文', () => {
    const fenced = `给你画一只：\n\n\`\`\`svg\n${SAMPLE_SVG}\n\`\`\`\n\n喜欢吗？`;
    expect(hasCompleteSvgBlock(fenced)).toBe(true);
    const { blocks, cleanedContent } = extractSvgBlocks(fenced);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].svg).toContain('<circle cx="100" cy="60"');
    expect(blocks[0].textPreview).toBe('小猫咪');
    expect(cleanedContent).toBe('给你画一只：\n\n喜欢吗？');

    const bare = `看这个：\n${SAMPLE_SVG}\n画完啦`;
    const bareRes = extractSvgBlocks(bare);
    expect(bareRes.blocks).toHaveLength(1);
    expect(bareRes.cleanedContent).toBe('看这个：\n\n画完啦');
  });

  it('支持嵌套 <svg>、xml 围栏，且不截断未闭合的 SVG', () => {
    const nested = `<svg viewBox="0 0 100 100"><svg x="10" y="10" width="20" height="20"><circle cx="10" cy="10" r="8"/></svg></svg>`;
    const { blocks } = extractSvgBlocks(nested);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].svg).toBe(nested);

    const xmlFenced = `\`\`\`xml\n<?xml version="1.0"?>\n${SAMPLE_SVG}\n\`\`\``;
    expect(extractSvgBlocks(xmlFenced).blocks).toHaveLength(1);

    const truncated = '```svg\n<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"';
    expect(hasCompleteSvgBlock(truncated)).toBe(false);
    expect(extractSvgBlocks(truncated)).toEqual({ blocks: [], cleanedContent: truncated });
  });

  it('不会吞掉 [html]...[/html] 里的 SVG，也不会误吞普通代码教程块', () => {
    const mixed = `[html]<div>${SAMPLE_SVG}</div>[/html]\n\`\`\`tsx\nexport const Icon = () => <svg viewBox="0 0 24 24"><path d="M0 0"/></svg>;\n\`\`\``;
    expect(hasCompleteSvgBlock(mixed)).toBe(false);
    expect(extractSvgBlocks(mixed).blocks).toHaveLength(0);
  });

  it('splitTextWithSvgBlocks 保持图文先后顺序', () => {
    const segs = splitTextWithSvgBlocks(`前文\n\`\`\`svg\n${SAMPLE_SVG}\n\`\`\`\n后文`);
    expect(segs.map(s => s.kind)).toEqual(['text', 'svg', 'text']);
    expect(segs[0].text.trim()).toBe('前文');
    expect(segs[1].textPreview).toBe('小猫咪');
    expect(segs[2].text.trim()).toBe('后文');
  });

  it('svgToTextPreview 在无 title 时回退提取可见 <text>', () => {
    const svgWithText = '<svg viewBox="0 0 100 50"><text x="10" y="20">流程图</text><text x="10" y="40">开始 → 结束</text></svg>';
    expect(svgToTextPreview(svgWithText)).toBe('流程图 · 开始 → 结束');
  });
});

describe('svgPrompt 消毒、尺寸解析与沙盒文档', () => {
  it('清理脚本、事件属性、foreignObject 和外链，同时保留内部渐变引用', () => {
    const dirty = `<svg width="320" height="160" onload="alert(1)">
      <defs><linearGradient id="g1"><stop offset="0%" stop-color="#fff"/></linearGradient></defs>
      <style>@import url("https://evil.test/a.css"); .a { fill: url(#g1); }</style>
      <script>alert('xss')</script>
      <foreignObject><div>nope</div></foreignObject>
      <rect width="320" height="160" fill="url(#g1)" onclick="hack()"/>
      <image href="https://evil.test/track.png" width="10" height="10"/>
      <use xlink:href="#g1"/>
    </svg>`;

    const clean = sanitizeSvgSource(dirty);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/<foreignObject/i);
    expect(clean).not.toMatch(/onload|onclick/i);
    expect(clean).not.toContain('https://evil.test');
    expect(clean).not.toMatch(/@import/i);
    expect(clean).toContain('url(#g1)');
    expect(clean).toContain('xlink:href="#g1"');
    expect(clean).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(clean).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
    expect(clean).toContain('viewBox="0 0 320 160"');

    const dims = parseSvgDimensions(clean);
    expect(dims).toEqual({ width: 320, height: 160, aspectRatio: 2 });

    const doc = buildSvgCardDocument(clean);
    expect(doc).toContain("default-src 'none'");
    expect(doc).not.toContain('filter:none!important');
  });
});

describe('非气泡路径剥除 SVG 源码', () => {
  it('通知横幅、分段器、搜索与外部翻译都不泄露原始 SVG 代码', () => {
    const msg = `给你画了张图\n\`\`\`svg\n${SAMPLE_SVG}\n\`\`\``;
    expect(stripSvgBlocks(msg)).toBe('给你画了张图\n[SVG 矢量图] 小猫咪');
    expect(sanitizeForNotification(msg)).toContain('[SVG 矢量图]');
    expect(sanitizeForNotification(msg)).not.toContain('<circle');

    const segs = sanitizeIntoSegments(msg);
    expect(segs.some(s => s.sanitized === '[SVG 矢量图]')).toBe(true);
    expect(segs.some(s => s.raw.includes('<svg'))).toBe(true);

    const searchDisplay = searchableChatMessageText({ type: 'text', content: msg });
    expect(searchDisplay).toContain('[SVG 矢量图]');
    expect(searchDisplay).not.toContain('<rect');

    const translatable = stripTranslatableText(msg);
    expect(translatable).toBe('给你画了张图');
  });
});

describe('HTML 双套提示词与 SVG 提示词开关', () => {
  it('保留原版 HTML 提示词，新增精简格式版，两套都追加同一份自定义补充', () => {
    const custom = '偏好低饱和奶油风';
    const std = buildHtmlPrompt(custom, 'standard');
    const min = buildHtmlPrompt(custom, 'minimal');

    expect(std).toContain('邀请函');
    expect(std).toContain(custom);
    expect(min).toContain(MINIMAL_HTML_PROMPT);
    expect(min).not.toContain('邀请函');
    expect(min).not.toContain('按你的人设');
    expect(min).toContain('[html]');
    expect(min).toContain('270px');
    expect(min).toContain(custom);
    expect(min.length).toBeLessThan(std.length / 3);
  });

  it('buildChatOutputStylePrompt 正确切换 HTML 版本与注入 SVG 提示词', () => {
    const out = buildChatOutputStylePrompt({
      charName: '助手',
      htmlMode: { enabled: true, promptStyle: 'minimal', customPrompt: '保持简洁' },
      svgMode: { enabled: true, customPrompt: '偏简笔画' },
    });
    expect(out.htmlActive).toBe(true);
    expect(out.svgActive).toBe(true);
    expect(out.prompt).toContain(MINIMAL_HTML_PROMPT);
    expect(out.prompt).toContain('保持简洁');
    expect(out.prompt).toContain(BUILTIN_SVG_PROMPT);
    expect(out.prompt).toContain('偏简笔画');
    expect(buildSvgPrompt()).toBe(BUILTIN_SVG_PROMPT);
  });

  it('角色卡分享会剥离 htmlModePromptStyle / svgModeEnabled / svgModeCustomPrompt', () => {
    const shared = stripSensitiveCardFields({
      id: 'c1',
      name: '角色',
      avatar: '',
      systemPrompt: '人设',
      htmlModePromptStyle: 'minimal',
      svgModeEnabled: true,
      svgModeCustomPrompt: '可爱风',
    } as CharacterProfile) as Partial<CharacterProfile>;
    expect(shared).not.toHaveProperty('htmlModePromptStyle');
    expect(shared).not.toHaveProperty('svgModeEnabled');
    expect(shared).not.toHaveProperty('svgModeCustomPrompt');
  });
});

describe('协同工作 Markdown 与 .svg 文件交付', () => {
  it('解析完整 ```svg、裸 <svg> 及流式未闭合 SVG 块', () => {
    const blocks = parseCollaborationMarkdown(`说明如下：\n\n\`\`\`svg\n${SAMPLE_SVG}\n\`\`\`\n\n完成。`);
    expect(blocks.some(b => b.type === 'svg' && !b.pending && b.text.includes('<circle'))).toBe(true);

    const streaming = parseCollaborationMarkdown('绘制中：\n\n```svg\n<svg viewBox="0 0 100 100">\n<circle cx="50"');
    expect(streaming.some(b => b.type === 'svg' && b.pending === true)).toBe(true);

    const bare = parseCollaborationMarkdown(`直接画：\n${SAMPLE_SVG}`);
    expect(bare.some(b => b.type === 'svg' && !b.pending)).toBe(true);
  });

  it('支持 format: svg 的 artifact 解析与实体化', async () => {
    const reply = `已生成矢量图：\n\`\`\`artifact\ntitle: 架构图\nformat: svg\n---\n${SAMPLE_SVG}\n\`\`\``;
    const { visibleText, artifacts } = parseArtifactBlocks(reply);
    expect(visibleText).toBe('已生成矢量图：');
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0].format).toBe('svg');

    const materialized = await materializeArtifact(artifacts[0]);
    expect(materialized.attachment.name).toBe('架构图.svg');
    expect(materialized.attachment.mimeType).toContain('image/svg+xml');
    expect(materialized.blob.size).toBeGreaterThan(20);
  });
});
