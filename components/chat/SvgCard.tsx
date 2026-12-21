import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CaretDown,
  Check,
  Code,
  CopySimple,
  DownloadSimple,
  Eye,
  ImageSquare,
  MagnifyingGlass,
  Minus,
  Plus,
  X,
} from '@phosphor-icons/react';
import {
  buildSvgCardDocument,
  createSvgFileBlob,
  parseSvgDimensions,
  renderSvgToPngBlob,
  sanitizeSvgSource,
  svgToTextPreview,
} from '../../utils/svgPrompt';
import { shareOrDownloadBlob } from '../../utils/shareExport';

type BackdropMode = 'light' | 'dark' | 'checker';

const BACKDROP_STYLES: Record<BackdropMode, { label: string; css: string; frameClass: string }> = {
  light: {
    label: '浅底',
    css: '#ffffff',
    frameClass: 'bg-white',
  },
  dark: {
    label: '深底',
    css: '#0f172a',
    frameClass: 'bg-slate-900',
  },
  checker: {
    label: '透明格',
    css: 'repeating-conic-gradient(#e2e8f0 0% 25%, #f8fafc 0% 50%) 50% / 16px 16px',
    frameClass: 'bg-slate-100',
  },
};

const safeFileBaseName = (title?: string): string => {
  const cleaned = (title || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 48);
  return cleaned || `svg-art-${Date.now().toString(36)}`;
};

const copyTextWithFallback = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for iOS PWA / WebView
  }
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea?.remove();
  }
};

export interface SvgCardProps {
  svg: string;
  /** chat: 私聊/群聊气泡卡片（固定 280px 紧凑壳）；collaboration: 协同工作宽屏内联视图 */
  variant?: 'chat' | 'collaboration';
  title?: string;
}

const SvgCard: React.FC<SvgCardProps> = ({ svg, variant = 'chat', title }) => {
  const isCollab = variant === 'collaboration';
  const [showSource, setShowSource] = useState(false);
  const [barExpanded, setBarExpanded] = useState(isCollab);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [backdrop, setBackdrop] = useState<BackdropMode>('light');
  const [zoom, setZoom] = useState(1);
  const [lightboxSource, setLightboxSource] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'error'>('idle');
  const [exportState, setExportState] = useState<'' | 'png' | 'svg' | 'ok' | 'error'>('');
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iframeContainerRef = useRef<HTMLDivElement | null>(null);

  const sanitizedSvg = useMemo(() => sanitizeSvgSource(svg), [svg]);
  const dims = useMemo(() => parseSvgDimensions(sanitizedSvg), [sanitizedSvg]);
  const derivedTitle = useMemo(() => title || svgToTextPreview(sanitizedSvg) || 'SVG 矢量图', [title, sanitizedSvg]);

  const inlineSrcDoc = useMemo(
    () => buildSvgCardDocument(sanitizedSvg, { backgroundCss: 'transparent', paddingPx: isCollab ? 10 : 6 }),
    [sanitizedSvg, isCollab],
  );
  const lightboxSrcDoc = useMemo(
    () => buildSvgCardDocument(sanitizedSvg, { backgroundCss: BACKDROP_STYLES[backdrop].css, paddingPx: 14 }),
    [sanitizedSvg, backdrop],
  );

  // 根据 viewBox 比例预先估算合适高度，避免加载瞬间抖动
  const estimatedHeight = useMemo(() => {
    const baseWidth = isCollab ? 440 : 264;
    const rawHeight = Math.round(baseWidth / dims.aspectRatio) + (isCollab ? 20 : 12);
    return Math.min(isCollab ? 460 : 380, Math.max(96, rawHeight));
  }, [dims.aspectRatio, isCollab]);

  const [frameHeight, setFrameHeight] = useState<number>(estimatedHeight);

  useEffect(() => {
    setFrameHeight(estimatedHeight);
  }, [estimatedHeight]);

  useEffect(() => () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
  }, []);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const scheduleFeedbackReset = () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setCopyState('idle');
      setExportState('');
    }, 1800);
  };

  const handleCopy = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const ok = await copyTextWithFallback(sanitizedSvg || svg);
    setCopyState(ok ? 'ok' : 'error');
    scheduleFeedbackReset();
  };

  const handleExportSvg = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (exportState === 'svg' || exportState === 'png') return;
    setExportState('svg');
    try {
      const blob = createSvgFileBlob(sanitizedSvg || svg);
      const fileName = `${safeFileBaseName(derivedTitle)}.svg`;
      const result = await shareOrDownloadBlob({ blob, fileName, shareTitle: derivedTitle });
      setExportState(result === 'cancelled' ? '' : 'ok');
    } catch {
      setExportState('error');
    }
    scheduleFeedbackReset();
  };

  const handleExportPng = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (exportState === 'svg' || exportState === 'png') return;
    setExportState('png');
    try {
      const blob = await renderSvgToPngBlob(sanitizedSvg || svg, {
        maxSide: 1600,
        backgroundColor: backdrop === 'dark' ? '#0f172a' : '#ffffff',
      });
      const fileName = `${safeFileBaseName(derivedTitle)}.png`;
      const result = await shareOrDownloadBlob({ blob, fileName, shareTitle: derivedTitle });
      setExportState(result === 'cancelled' ? '' : 'ok');
    } catch {
      setExportState('error');
    }
    scheduleFeedbackReset();
  };

  const openLightbox = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setZoom(1);
    setLightboxSource(false);
    setLightboxOpen(true);
  };

  const handleIframeLoad = (event: React.SyntheticEvent<HTMLIFrameElement>) => {
    try {
      const iframe = event.currentTarget;
      const doc = iframe.contentDocument;
      const svgEl = doc?.querySelector('svg');
      if (!svgEl) return;
      const rect = svgEl.getBoundingClientRect();
      const containerWidth = iframeContainerRef.current?.clientWidth || (isCollab ? 440 : 264);
      if (rect.width > 0 && rect.height > 0) {
        const aspect = Math.min(4, Math.max(0.25, rect.width / rect.height));
        const pad = isCollab ? 20 : 12;
        const measured = Math.round((containerWidth - pad) / aspect) + pad;
        setFrameHeight(Math.min(isCollab ? 520 : 420, Math.max(90, measured)));
      }
    } catch {
      // ignore cross-origin / detached measurement errors
    }
  };

  const stopBubble = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  const lightboxNode = lightboxOpen && typeof document !== 'undefined'
    ? createPortal(
      <div
        className="fixed inset-0 z-[9999] flex flex-col bg-slate-950/92 text-slate-100 backdrop-blur-md [color-scheme:light]"
        role="dialog"
        aria-modal="true"
        aria-label={derivedTitle}
        onClick={() => setLightboxOpen(false)}
      >
        <header
          className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
          onClick={stopBubble}
        >
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{derivedTitle}</div>
            <div className="text-[11px] text-slate-400">
              {Math.round(dims.width)} × {Math.round(dims.height)} · 矢量图
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {!lightboxSource && (
              <div className="hidden sm:flex items-center gap-1 rounded-full bg-white/10 p-0.5 text-[11px]">
                {(['light', 'dark', 'checker'] as BackdropMode[]).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBackdrop(mode)}
                    className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                      backdrop === mode ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {BACKDROP_STYLES[mode].label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setLightboxSource(v => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium transition-colors ${
                lightboxSource ? 'bg-white text-slate-900' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {lightboxSource ? <Eye size={14} /> : <Code size={14} />}
              {lightboxSource ? '看图' : '源码'}
            </button>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="关闭大图预览"
              className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X size={16} weight="bold" />
            </button>
          </div>
        </header>

        {!lightboxSource && (
          <div
            className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-2 sm:hidden"
            onClick={stopBubble}
          >
            <div className="flex items-center gap-1 rounded-full bg-white/10 p-0.5 text-[11px]">
              {(['light', 'dark', 'checker'] as BackdropMode[]).map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBackdrop(mode)}
                  className={`rounded-full px-2.5 py-1 font-medium ${
                    backdrop === mode ? 'bg-white text-slate-900' : 'text-slate-300'
                  }`}
                >
                  {BACKDROP_STYLES[mode].label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-300">
              <button
                type="button"
                aria-label="缩小"
                onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-white"
              >
                <Minus size={13} />
              </button>
              <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                aria-label="放大"
                onClick={() => setZoom(z => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-white"
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
        )}

        <div
          className="min-h-0 flex-1 overflow-auto p-4"
          onClick={stopBubble}
        >
          {lightboxSource ? (
            <pre className="mx-auto max-w-3xl overflow-x-auto rounded-2xl border border-white/10 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-all select-text">
              {sanitizedSvg}
            </pre>
          ) : (
            <div className="flex min-h-full w-full items-center justify-center">
              <div
                className={`overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/15 transition-all ${BACKDROP_STYLES[backdrop].frameClass}`}
                style={{
                  width: `${Math.round(Math.min(720, Math.max(280, dims.width * 1.25)) * zoom)}px`,
                  maxWidth: zoom <= 1 ? '100%' : 'none',
                  aspectRatio: `${dims.aspectRatio}`,
                }}
              >
                <iframe
                  title={`svg-preview-${derivedTitle}`}
                  srcDoc={lightboxSrcDoc}
                  sandbox="allow-same-origin"
                  referrerPolicy="no-referrer"
                  className="block h-full w-full border-0 bg-transparent"
                />
              </div>
            </div>
          )}
        </div>

        <footer
          className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-slate-950/85 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3"
          onClick={stopBubble}
        >
          {!lightboxSource && (
            <div className="hidden sm:flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-xs text-slate-200">
              <button
                type="button"
                aria-label="缩小"
                onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15"
              >
                <Minus size={13} />
              </button>
              <span className="w-11 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                aria-label="放大"
                onClick={() => setZoom(z => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15"
              >
                <Plus size={13} />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/12 px-4 text-xs font-medium text-white hover:bg-white/20 active:scale-95"
          >
            {copyState === 'ok' ? <Check size={14} weight="bold" /> : <CopySimple size={14} />}
            {copyState === 'ok' ? '已复制代码' : copyState === 'error' ? '复制失败' : '复制 SVG'}
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            disabled={exportState === 'png' || exportState === 'svg'}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-slate-900 hover:bg-slate-100 active:scale-95 disabled:opacity-60"
          >
            <ImageSquare size={14} weight="bold" />
            {exportState === 'png' ? '正在导出 PNG…' : exportState === 'ok' ? '已保存' : '保存 PNG'}
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            disabled={exportState === 'png' || exportState === 'svg'}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/12 px-4 text-xs font-medium text-white hover:bg-white/20 active:scale-95 disabled:opacity-60"
          >
            <DownloadSimple size={14} />
            {exportState === 'svg' ? '正在保存…' : '保存 .svg'}
          </button>
        </footer>
      </div>,
      document.body,
    )
    : null;

  return (
    <div
      className={
        isCollab
          ? 'sully-svg-card my-2.5 w-full overflow-hidden rounded-2xl border border-slate-200/85 bg-white text-slate-700 shadow-sm'
          : 'sully-svg-card w-[280px] max-w-full overflow-hidden rounded-[18px] border border-slate-200/75 bg-white/95 text-slate-700 shadow-sm'
      }
    >
      <div ref={iframeContainerRef} className="relative w-full bg-white">
        {showSource ? (
          <pre
            className="max-h-64 overflow-auto bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100 whitespace-pre-wrap break-all select-text"
            onPointerDown={stopBubble}
            onPointerUp={stopBubble}
            onContextMenu={stopBubble}
          >
            {sanitizedSvg}
          </pre>
        ) : (
          <div className="relative w-full overflow-hidden" style={{ height: frameHeight }}>
            <iframe
              title={`svg-card-${derivedTitle}`}
              srcDoc={inlineSrcDoc}
              sandbox="allow-same-origin"
              referrerPolicy="no-referrer"
              onLoad={handleIframeLoad}
              className="pointer-events-none block h-full w-full border-0 bg-transparent"
            />
            <button
              type="button"
              onClick={openLightbox}
              aria-label="放大查看 SVG 矢量图"
              title="点击放大查看或保存"
              className="absolute inset-0 cursor-zoom-in bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
            />
          </div>
        )}
      </div>

      {/* 底部操作条：协同里常驻展开；私聊里默认低调收起（点图本身也能直接放大），展开后可看源码/复制/存图 */}
      <div
        className="sully-svg-source-bar flex select-none items-center justify-between gap-1 border-t border-slate-200/80 bg-slate-50/90 px-2 text-[10px] text-slate-600"
        style={barExpanded ? { minHeight: 32 } : { height: 22, justifyContent: 'center', backgroundColor: 'rgba(248, 250, 252, 0.85)' }}
        onPointerDown={stopBubble}
        onPointerUp={stopBubble}
        onContextMenu={stopBubble}
      >
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!isCollab) setBarExpanded(v => !v);
            else openLightbox(event);
          }}
          aria-expanded={isCollab ? undefined : barExpanded}
          className="inline-flex h-5 items-center gap-1 rounded-full px-1.5 font-medium text-slate-600 hover:bg-slate-200/60"
        >
          <span className="rounded border border-slate-300/80 bg-white px-1 py-px font-mono text-[8px] font-semibold tracking-[0.1em] text-slate-600">
            SVG
          </span>
          {!isCollab && (
            <CaretDown
              size={9}
              weight="bold"
              className="shrink-0 transition-transform duration-150"
              style={{ transform: barExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
          )}
          {isCollab && <span className="max-w-[120px] truncate text-[10px] text-slate-500">{derivedTitle}</span>}
        </button>

        {barExpanded && (
          <div className="flex flex-wrap items-center justify-end gap-1 py-1">
            <button
              type="button"
              onClick={openLightbox}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-white px-2 font-medium text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100 active:scale-95"
              title="全屏放大"
            >
              <MagnifyingGlass size={11} />
              放大
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setShowSource(v => !v);
              }}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-white px-2 font-medium text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100 active:scale-95"
              title={showSource ? '切回图形预览' : '查看 SVG 源码'}
            >
              {showSource ? <Eye size={11} /> : <Code size={11} />}
              {showSource ? '看图' : '源码'}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex h-6 items-center gap-1 rounded-full px-2 font-medium ring-1 active:scale-95 ${
                copyState === 'ok'
                  ? 'bg-emerald-50 text-emerald-600 ring-emerald-200'
                  : copyState === 'error'
                    ? 'bg-rose-50 text-rose-500 ring-rose-200'
                    : 'bg-white text-slate-600 ring-slate-200/80 hover:bg-slate-100'
              }`}
              title="复制 SVG 源码"
            >
              {copyState === 'ok' ? <Check size={11} weight="bold" /> : <CopySimple size={11} />}
              {copyState === 'ok' ? '已复制' : '复制'}
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              disabled={exportState === 'png' || exportState === 'svg'}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-slate-900 px-2 font-medium text-white hover:bg-slate-800 active:scale-95 disabled:opacity-50"
              title="保存为 PNG 图片"
            >
              <ImageSquare size={11} />
              {exportState === 'png' ? '…' : 'PNG'}
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              disabled={exportState === 'png' || exportState === 'svg'}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-white px-2 font-medium text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100 active:scale-95 disabled:opacity-50"
              title="保存为 .svg 矢量文件"
            >
              <DownloadSimple size={11} />
              {exportState === 'svg' ? '…' : 'SVG'}
            </button>
          </div>
        )}
      </div>

      {lightboxNode}
    </div>
  );
};

export default SvgCard;
