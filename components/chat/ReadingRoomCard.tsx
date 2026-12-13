import React from 'react';
import { BookOpen } from '@phosphor-icons/react';
import type { ReadingChatCardPayload } from '../../features/readingRoom/archive';

interface ReadingRoomCardProps {
  card?: Partial<ReadingChatCardPayload> | null;
  fallbackContent?: string;
}

const formatDisplayDate = (raw?: string): string => {
  if (!raw) return '';
  return raw.replace(/-/g, '.');
};

/**
 * 私聊窗口里居中展示的「共读藏书票 / 书签」纪念小卡片。
 *
 * 视觉刻意采用独立暖纸底色与明确深棕墨色，避免被社区白框美化或深色壁纸覆盖导致看不清。
 */
const ReadingRoomCard: React.FC<ReadingRoomCardProps> = ({ card, fallbackContent }) => {
  const bookTitles = Array.isArray(card?.bookTitles)
    ? card!.bookTitles.map(item => String(item || '').trim()).filter(Boolean)
    : [];
  const windowName = typeof card?.windowName === 'string' ? card.windowName.trim() : '';
  const summary = typeof card?.summary === 'string' && card.summary.trim()
    ? card.summary.trim()
    : (fallbackContent || '').replace(/^\[共读记录\]\s*/, '').trim();
  const chapterHint = typeof card?.chapterHint === 'string' ? card.chapterHint.trim() : '';
  const dateLabel = formatDisplayDate(card?.date);
  const memoryCount = typeof card?.memoryCount === 'number' && card.memoryCount > 0
    ? card.memoryCount
    : 0;

  const headline = bookTitles.length > 0
    ? bookTitles.map(title => `《${title}》`).join(' · ')
    : (windowName || '一起共读');

  return (
    <div
      data-reading-card="true"
      className="relative mx-auto w-[min(86%,312px)] select-none overflow-hidden rounded-[18px] border border-[#dfcfb6] shadow-[0_6px_22px_rgba(74,52,32,0.10)]"
      style={{
        background: 'linear-gradient(160deg, #fcf8f0 0%, #f7efe0 58%, #f3e7d2 100%)',
        color: '#3b2f24',
      }}
    >
      {/* 顶部极细纸页装订纹 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[6px] rounded-[13px] border border-[#e3d3ba]/80"
      />

      {/* 右上角垂落燕尾书签丝带 */}
      <svg
        aria-hidden="true"
        viewBox="0 0 26 40"
        className="pointer-events-none absolute top-0 right-4 h-[34px] w-[22px] drop-shadow-[0_2px_3px_rgba(140,58,38,0.25)]"
      >
        <path
          d="M1 0 H25 V38 L13 29.5 L1 38 Z"
          fill="#c4573d"
        />
        <path
          d="M5 0 V31 M21 0 V31"
          stroke="#f7d9c4"
          strokeOpacity="0.45"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />
      </svg>

      <div className="relative px-4 pt-3.5 pb-3.5">
        {/* 藏书票眉标 */}
        <div className="flex items-center gap-1.5 pr-8">
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: '#efe1c9', color: '#8f5228' }}
          >
            <BookOpen size={11} weight="bold" />
          </span>
          <span
            className="text-[10px] font-semibold tracking-[0.14em] uppercase"
            style={{ color: '#9c7b58' }}
          >
            EX LIBRIS · 共读记录
          </span>
        </div>

        {/* 书名 / 章节 */}
        <div className="mt-2.5 pr-6">
          <p
            className="text-[14px] font-bold leading-snug tracking-[0.01em]"
            style={{
              color: '#32251a',
              fontFamily: 'Georgia, "Noto Serif SC", "Songti SC", serif',
            }}
          >
            {headline}
          </p>
          {chapterHint && (
            <span
              className="mt-1 inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: 'rgba(196, 146, 92, 0.14)',
                color: '#7f5732',
              }}
            >
              {chapterHint}
            </span>
          )}
        </div>

        {/* 借书卡虚线分隔 */}
        <div
          aria-hidden="true"
          className="my-2.5 border-t border-dashed"
          style={{ borderColor: '#dcc9ac' }}
        />

        {/* 一句话简洁概括 */}
        {summary && (
          <p
            className="text-[12.5px] leading-[1.68] break-words"
            style={{ color: '#4d3d2e' }}
          >
            {summary}
          </p>
        )}

        {/* 底部日期 + 迷你朱砂印章 */}
        <div className="mt-3 flex items-end justify-between gap-2">
          <div
            className="flex items-center gap-1.5 text-[10px]"
            style={{ color: '#9a7e60' }}
          >
            {dateLabel && <span className="tabular-nums">{dateLabel}</span>}
            {dateLabel && <span aria-hidden="true">·</span>}
            <span>{memoryCount > 1 ? `已记入 ${memoryCount} 条记忆` : '已收入记忆'}</span>
          </div>

          <span
            aria-hidden="true"
            className="inline-flex -rotate-3 items-center justify-center rounded-[4px] border px-1.5 py-0.5 text-[9.5px] font-bold leading-none tracking-[0.12em]"
            style={{
              borderColor: 'rgba(184, 74, 57, 0.68)',
              color: '#b84a39',
              backgroundColor: 'rgba(184, 74, 57, 0.05)',
              fontFamily: 'Georgia, "Noto Serif SC", "Songti SC", serif',
            }}
          >
            共读
          </span>
        </div>
      </div>
    </div>
  );
};

export default ReadingRoomCard;
