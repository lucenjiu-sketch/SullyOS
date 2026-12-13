import React from 'react';
import type { ReadingChatCardPayload } from '../../features/readingRoom/archive';
import './ReadingRoomCard.css';

interface ReadingRoomCardProps {
  card?: Partial<ReadingChatCardPayload> | null;
  fallbackContent?: string;
}

const MONTH_ABBR = [
  'JAN.', 'FEB.', 'MAR.', 'APR.', 'MAY.', 'JUN.',
  'JUL.', 'AUG.', 'SEP.', 'OCT.', 'NOV.', 'DEC.',
];

interface ParsedCardDate {
  day: string;
  monthAbbr: string;
  year: string;
  shortDot: string;
}

const parseCardDate = (raw?: string): ParsedCardDate => {
  const match = typeof raw === 'string' ? raw.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) : null;
  if (match) {
    const year = match[1];
    const monthNum = Math.max(1, Math.min(12, Number(match[2])));
    const dayNum = Math.max(1, Math.min(31, Number(match[3])));
    const mm = String(monthNum).padStart(2, '0');
    const dd = String(dayNum).padStart(2, '0');
    return {
      day: dd,
      monthAbbr: MONTH_ABBR[monthNum - 1] || 'DEC.',
      year,
      shortDot: `${mm}.${dd}`,
    };
  }
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return {
    day: dd,
    monthAbbr: MONTH_ABBR[now.getMonth()] || 'DEC.',
    year: String(now.getFullYear()),
    shortDot: `${mm}.${dd}`,
  };
};

const SPINE_LETTERS = ['C', 'O', '·', 'R', 'E', 'A', 'D'];

/**
 * 私聊窗口居中展示的「精装手账书本」共读纪念小卡片。
 *
 * 贴合共读室暖米纸 × 燕麦焦糖棕色调，保留硬壳书封、书脊竖排字、
 * 翻开纸页装订阴影、燕尾丝带书签、四角星与每行带浅虚线的手账正文。
 * 所有背景与文字色均显式锁死，避免被白框美化或深色壁纸覆盖。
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
  const memoryCount = typeof card?.memoryCount === 'number' && card.memoryCount > 0
    ? card.memoryCount
    : 0;
  const date = parseCardDate(card?.date);

  const headline = bookTitles.length > 0
    ? bookTitles.map(title => `《${title}》`).join(' · ')
    : (windowName || '一起共读');

  return (
    <div
      data-reading-card="true"
      className="relative mx-auto w-[min(84%,292px)] select-none pt-1"
    >
      {/* 硬壳精装书封 */}
      <div
        className="relative flex overflow-visible rounded-l-[8px] rounded-r-[16px] p-[5px] pl-0 shadow-[0_12px_26px_rgba(92,65,42,0.16),0_2px_6px_rgba(92,65,42,0.08)]"
        style={{
          background: 'linear-gradient(155deg, #cbb094 0%, #bd9d7e 56%, #b28f6e 100%)',
        }}
      >
        {/* 左侧书脊 */}
        <div
          aria-hidden="true"
          className="relative flex w-[26px] shrink-0 flex-col items-center justify-center rounded-l-[8px] py-5"
          style={{
            background: 'linear-gradient(90deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.02) 40%, rgba(92,62,38,0.14) 100%)',
          }}
        >
          <div className="flex flex-col items-center gap-[3px]">
            {SPINE_LETTERS.map((letter, idx) => (
              <span
                key={`${letter}-${idx}`}
                className="text-[8.5px] font-medium leading-none tracking-widest"
                style={{
                  color: 'rgba(84, 57, 36, 0.72)',
                  fontFamily: 'Georgia, "Noto Serif SC", serif',
                }}
              >
                {letter}
              </span>
            ))}
          </div>
        </div>

        {/* 右侧翻开的奶油纸内页（带底部叠层页厚） */}
        <div className="relative min-w-0 flex-1 pb-[5px]">
          {/* 底部第 2 层纸边（模拟书本页厚） */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[2px] bottom-0 h-5 rounded-bl-[2px] rounded-br-[12px] border-b border-r"
            style={{
              backgroundColor: '#efe5d4',
              borderColor: '#dfd0ba',
            }}
          />
          {/* 底部第 1 层纸边 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[1px] bottom-[2.5px] h-5 rounded-bl-[2px] rounded-br-[12px] border-b border-r"
            style={{
              backgroundColor: '#f7f0e2',
              borderColor: '#e5d8c4',
            }}
          />

          {/* 主纸页 */}
          <div
            className="relative overflow-hidden rounded-tl-[2px] rounded-tr-[11px] rounded-bl-[2px] rounded-br-[11px] px-4 pt-3.5 pb-3.5"
            style={{
              backgroundColor: '#fffcf5',
              boxShadow: 'inset 10px 0 14px -10px rgba(132, 95, 62, 0.28), 0 1px 2px rgba(112, 82, 54, 0.08)',
              color: '#46382e',
            }}
          >
            {/* 右上角燕尾书签丝带（稍微探出纸顶，贴近书本上沿） */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 40"
              className="pointer-events-none absolute -top-[2px] right-4 h-[36px] w-[20px] drop-shadow-[0_2px_3px_rgba(168,94,76,0.22)]"
            >
              <path
                d="M1 0 H23 V38 L12 30 L1 38 Z"
                fill="#dfa08d"
              />
              <path
                d="M1 0 H23 V4 H1 Z"
                fill="#cc8874"
                fillOpacity="0.45"
              />
            </svg>

            {/* 丝带下方的暖金四角小星星 */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="pointer-events-none absolute top-[40px] right-[15px] h-[18px] w-[18px]"
            >
              <path
                d="M12 2.5 C12.9 7.8 16.2 11.1 21.5 12 C16.2 12.9 12.9 16.2 12 21.5 C11.1 16.2 7.8 12.9 2.5 12 C7.8 11.1 11.1 7.8 12 2.5 Z"
                fill="#f6dc9b"
                stroke="#e0a97f"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>

            {/* 顶部日期区：大号衬线日 + 月份/年份 */}
            <div className="flex items-center gap-3 pr-10">
              <span
                className="text-[36px] leading-none tracking-tight"
                style={{
                  color: '#8f6748',
                  fontFamily: '"ReadingCard Baskervville", Georgia, "Songti SC", serif',
                }}
              >
                {date.day}
              </span>
              <div
                className="flex flex-col gap-0.5 text-[11px] leading-tight tracking-[0.14em]"
                style={{
                  color: '#8d7561',
                  fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Monaco, monospace',
                }}
              >
                <span>{date.monthAbbr}</span>
                <span>{date.year}</span>
              </div>
            </div>

            {/* 极细分隔横线 */}
            <div
              aria-hidden="true"
              className="mt-3 mb-3 h-[1px] w-full"
              style={{ backgroundColor: 'rgba(181, 155, 128, 0.34)' }}
            />

            {/* 书名（手写/楷体风） + 可选章节小标 */}
            <div className="pr-5">
              <p
                className="text-[16px] font-semibold leading-snug tracking-[0.03em] break-words"
                style={{
                  color: '#3d3027',
                  fontFamily: '"Kaiti SC", "STKaiti", "LXGW WenKai", "KaiTi", "Noto Serif SC", serif',
                }}
              >
                {headline}
              </p>
              {chapterHint && (
                <p
                  className="mt-0.5 truncate text-[10.5px]"
                  style={{
                    color: '#9c826b',
                    fontFamily: '"Noto Serif SC", "Songti SC", serif',
                  }}
                >
                  {chapterHint}
                </p>
              )}
            </div>

            {/* 简短概括正文：每行文字下方带浅浅的虚线 */}
            {summary && (
              <p className="reading-card-lined-text mt-2.5 break-words">
                {summary}
              </p>
            )}

            {/* 底部留白信息栏：左状态 + 右日期点与暖色短横杠 */}
            <div className="mt-4 flex items-end justify-between gap-2 pt-0.5">
              <span
                className="text-[10.5px] tracking-[0.04em]"
                style={{
                  color: '#9b836d',
                  fontFamily: '"Noto Serif SC", "Songti SC", serif',
                }}
              >
                {memoryCount > 1 ? `共读 · 已记 ${memoryCount} 条` : '共读 · 已收入记忆'}
              </span>

              <div className="flex flex-col items-center gap-1">
                <span
                  className="text-[10.5px] tabular-nums tracking-[0.08em]"
                  style={{
                    color: '#7f6753',
                    fontFamily: 'Georgia, "Noto Serif SC", serif',
                  }}
                >
                  {date.shortDot}
                </span>
                <span
                  aria-hidden="true"
                  className="h-[3px] w-5 rounded-full"
                  style={{ backgroundColor: '#dfa08d' }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReadingRoomCard;
