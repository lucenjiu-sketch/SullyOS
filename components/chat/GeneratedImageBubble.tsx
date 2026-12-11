import React from 'react';
import type { GeneratedImageMeta } from '../../utils/imageGenTypes';
import TokenImg from '../os/TokenImg';

interface GeneratedImageBubbleProps {
  meta: GeneratedImageMeta;
  generating?: boolean;
  onOpen: () => void;
}

const GeneratedImageBubble: React.FC<GeneratedImageBubbleProps> = ({
  meta,
  generating = false,
  onOpen,
}) => {
  const images = Array.isArray(meta.images) ? meta.images : [];
  const safeIndex =
    images.length > 0
      ? Math.max(0, Math.min(images.length - 1, typeof meta.activeIndex === 'number' ? meta.activeIndex : 0))
      : 0;
  const activeImg = images[safeIndex];

  if (activeImg?.ref) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        className="relative group cursor-pointer select-none overflow-hidden rounded-2xl shadow-sm"
      >
        <TokenImg
          value={activeImg.ref}
          alt={meta.prompt || 'AI 生成图片'}
          className="max-w-[230px] max-h-[320px] rounded-2xl object-cover block"
        />
        {images.length > 1 && (
          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-medium backdrop-blur-xs pointer-events-none">
            {safeIndex + 1}/{images.length}
          </span>
        )}
        {generating && (
          <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center gap-1.5 text-white text-xs font-medium">
            <span className="inline-block w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            <span>正在生成新图…</span>
          </div>
        )}
      </div>
    );
  }

  // 尚未生图：展示类似“照片文字卡片”样式（点开可生图或改词）
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className="relative block w-[156px] h-[168px] rounded-2xl bg-white/95 border border-slate-200/80 shadow-sm p-3 text-left overflow-hidden hover:border-emerald-300 transition active:scale-[0.98]"
    >
      <div className="h-[118px] overflow-hidden text-[11px] leading-[1.45] text-slate-700 whitespace-pre-wrap break-words">
        {meta.prompt || '（空白画面描述）'}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-white via-white/95 to-transparent flex items-end justify-between px-3 pb-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600">
          {generating ? (
            <>
              <span className="inline-block w-3 h-3 border-2 border-emerald-200 border-t-emerald-500 rounded-full animate-spin" />
              生图中…
            </>
          ) : (
            <>
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
              点开生图
            </>
          )}
        </span>
      </div>
    </button>
  );
};

export default GeneratedImageBubble;
