import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useBlobRefUrl } from '../../utils/blobRef';
import { getXhsCardImageRefs } from '../../utils/xhsCardImages';

interface XhsCardMediaProps {
  note: any;
  selectionMode?: boolean;
}

const ResolvedThumb: React.FC<{
  srcRef: string;
  className?: string;
  onClick?: (event: React.MouseEvent) => void;
}> = ({ srcRef, className = '', onClick }) => {
  const url = useBlobRefUrl(srcRef);
  if (!url) {
    return <div className={`bg-slate-100 animate-pulse ${className}`} />;
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      onClick={onClick}
      className={`object-cover ${className}`}
    />
  );
};

const ResolvedFullImage: React.FC<{ srcRef: string }> = ({ srcRef }) => {
  const url = useBlobRefUrl(srcRef);
  if (!url) {
    return <div className="text-xs text-white/70">正在加载图片…</div>;
  }
  return (
    <img
      src={url}
      alt=""
      className="max-h-[82vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    />
  );
};

/**
 * 小红书卡片顶部媒体区：
 * - 抓到本地压缩图（1～4 张）时直接展示单图或拼图网格，点缩略图可全屏查看（不误跳原帖）；
 * - 没抓到本地图（旧卡片或抓图失败）时沿用原 coverUrl / 渐变横幅。
 */
const XhsCardMedia: React.FC<XhsCardMediaProps> = ({ note, selectionMode = false }) => {
  const refs = getXhsCardImageRefs(note, 4);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);

  const openPreview = (index: number) => (event: React.MouseEvent) => {
    if (selectionMode) return;
    event.preventDefault();
    event.stopPropagation();
    setPreviewIdx(index);
  };

  if (refs.length > 0) {
    const count = refs.length;
    return (
      <>
        <div className="sully-chat-card-media relative w-full overflow-hidden bg-slate-100">
          {count === 1 ? (
            <div className="h-36 w-full">
              <ResolvedThumb
                srcRef={refs[0]}
                className="h-full w-full cursor-zoom-in"
                onClick={openPreview(0)}
              />
            </div>
          ) : count === 2 ? (
            <div className="grid h-32 w-full grid-cols-2 gap-[2px] bg-white">
              {refs.map((ref, idx) => (
                <ResolvedThumb
                  key={`${ref}-${idx}`}
                  srcRef={ref}
                  className="h-full w-full cursor-zoom-in"
                  onClick={openPreview(idx)}
                />
              ))}
            </div>
          ) : count === 3 ? (
            <div className="grid h-40 w-full grid-cols-2 grid-rows-2 gap-[2px] bg-white">
              <ResolvedThumb
                srcRef={refs[0]}
                className="row-span-2 h-full w-full cursor-zoom-in"
                onClick={openPreview(0)}
              />
              <ResolvedThumb
                srcRef={refs[1]}
                className="h-full w-full cursor-zoom-in"
                onClick={openPreview(1)}
              />
              <ResolvedThumb
                srcRef={refs[2]}
                className="h-full w-full cursor-zoom-in"
                onClick={openPreview(2)}
              />
            </div>
          ) : (
            <div className="grid h-44 w-full grid-cols-2 grid-rows-2 gap-[2px] bg-white">
              {refs.map((ref, idx) => (
                <ResolvedThumb
                  key={`${ref}-${idx}`}
                  srcRef={ref}
                  className="h-full w-full cursor-zoom-in"
                  onClick={openPreview(idx)}
                />
              ))}
            </div>
          )}

          {note?.type === 'video' ? (
            <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-0.5 rounded-full bg-black/50 px-1.5 py-0.5">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-3 w-3 text-white">
                <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
              </svg>
              <span className="text-[9px] font-medium text-white">视频</span>
            </div>
          ) : count > 1 ? (
            <div className="pointer-events-none absolute right-2 bottom-2 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur-[2px]">
              {count} 图
            </div>
          ) : null}
        </div>

        {previewIdx !== null && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/88 p-4"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setPreviewIdx(null);
            }}
          >
            <ResolvedFullImage srcRef={refs[previewIdx]} />
            {refs.length > 1 && (
              <div
                className="mt-4 flex items-center gap-4 rounded-full bg-white/15 px-4 py-1.5 text-xs text-white backdrop-blur-sm"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setPreviewIdx((prev) => (prev === null ? 0 : (prev - 1 + refs.length) % refs.length))}
                  className="px-2 py-0.5 font-semibold active:opacity-70"
                >
                  ‹ 上一张
                </button>
                <span className="tabular-nums opacity-85">
                  {previewIdx + 1} / {refs.length}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewIdx((prev) => (prev === null ? 0 : (prev + 1) % refs.length))}
                  className="px-2 py-0.5 font-semibold active:opacity-70"
                >
                  下一张 ›
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setPreviewIdx(null)}
              className="mt-3 rounded-full bg-white/15 px-4 py-1 text-xs text-white/90 active:opacity-70"
            >
              关闭
            </button>
          </div>,
          document.body,
        )}
      </>
    );
  }

  // 兜底：旧卡片或抓图失败时保留原有 coverUrl 逻辑
  if (note?.coverUrl) {
    return (
      <div className="sully-chat-card-media relative h-36 w-full overflow-hidden bg-slate-100">
        <img
          src={note.coverUrl}
          alt=""
          className="h-full w-full object-cover sully-chat-card-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
          crossOrigin="anonymous"
          onError={(e: any) => {
            const img = e.target;
            const container = img.parentElement;
            if (!container) return;
            img.style.display = 'none';
            if (container.querySelector('.xhs-cover-fallback')) return;
            const fallback = document.createElement('div');
            fallback.className = 'xhs-cover-fallback w-full h-full bg-gradient-to-br from-red-50 to-pink-100 flex items-center justify-center';
            fallback.innerHTML = `<div class="text-center"><div class="mb-1"><img src="https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/72x72/1f4d5.png" alt="" class="w-6 h-6 mx-auto" /></div><div class="text-[10px] text-red-300 font-medium">${note.title ? '封面加载失败' : '小红书笔记'}</div></div>`;
            container.appendChild(fallback);
          }}
        />
        {note.type === 'video' && (
          <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-full bg-black/50 px-1.5 py-0.5 sully-chat-card-badge">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-3 w-3 text-white">
              <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
            </svg>
            <span className="text-[9px] font-medium text-white">视频</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="sully-chat-card-banner flex h-14 items-center justify-center bg-gradient-to-r from-red-400 to-pink-500">
      <span className="text-xs font-medium tracking-wide text-white/80 sully-chat-card-label">小红书笔记</span>
    </div>
  );
};

export default XhsCardMedia;
