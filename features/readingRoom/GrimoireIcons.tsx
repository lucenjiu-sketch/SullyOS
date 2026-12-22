import React, { useId } from 'react';

interface IconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

/** 复古星盘返回箭（极细线性，尾带星菱） */
export const AstrolabeBackIcon: React.FC<IconProps> = ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M19 12H5.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <path d="M11 6.5L5.2 12L11 17.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M19.5 10.2L21.3 12L19.5 13.8L17.7 12L19.5 10.2Z" stroke="currentColor" strokeWidth="1.1" />
  </svg>
);

/** 四芒/八芒占星徽记 */
export const CompassStarIcon: React.FC<IconProps> = ({ size = 14, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M12 2L13.9 9.2L21 12L13.9 14.8L12 22L10.1 14.8L3 12L10.1 9.2L12 2Z"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" />
  </svg>
);

/** 塔罗牌四角星象花色（按角色顺位循环：星月 / 太阳 / 星芒 / 圣杯） */
export const TarotSuitIcon: React.FC<IconProps & { suit: number }> = ({ suit, size = 12, className }) => {
  const kind = ((suit % 4) + 4) % 4;
  if (kind === 0) {
    // 弯月
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path
          d="M10.8 2.4A5.7 5.7 0 1 0 13.6 11A4.7 4.7 0 0 1 10.8 2.4Z"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle cx="11.2" cy="5.6" r="0.8" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 1) {
    // 太阳
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <circle cx="8" cy="8" r="2.6" stroke="currentColor" strokeWidth="1.15" />
        <path
          d="M8 1.8V3.4M8 12.6V14.2M1.8 8H3.4M12.6 8H14.2M3.6 3.6L4.8 4.8M11.2 11.2L12.4 12.4M12.4 3.6L11.2 4.8M4.8 11.2L3.6 12.4"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === 2) {
    // 菱星
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path
          d="M8 1.8L9.6 6.4L14.2 8L9.6 9.6L8 14.2L6.4 9.6L1.8 8L6.4 6.4L8 1.8Z"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  // 圣杯 / 沙漏
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path d="M4.2 2.5H11.8L8.8 8L11.8 13.5H4.2L7.2 8L4.2 2.5Z" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
      <path d="M5.5 13.5H10.5M5.5 2.5H10.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
};

/** 羽毛笔（改名 / 书写） */
export const QuillIcon: React.FC<IconProps> = ({ size = 13, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M20.2 3.8C15.4 4.2 10.6 7.5 8.1 12.4L6.2 16.4L4 20L7.6 17.8L11.6 15.9C16.5 13.4 19.8 8.6 20.2 3.8Z"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <path d="M4 20L14.5 9.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <path d="M10.5 19.5H19.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
  </svg>
);

/** 火漆印章（当前选中窗口） */
export const WaxSealIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.4L14.3 3.9L17 3.7L18.2 6.1L20.5 7.4L20.2 10.1L21.6 12.4L20.1 14.7L20.3 17.4L17.9 18.6L16.6 20.9L13.9 20.6L11.6 22L9.3 20.5L6.6 20.7L5.4 18.3L3.1 17L3.4 14.3L2 12L3.5 9.7L3.3 7L5.7 5.8L7 3.5L9.7 3.8L12 2.4Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12.2" r="5.6" stroke="currentColor" strokeWidth="1.15" />
    <path
      d="M12 8.2L12.9 11.2L15.8 12.2L12.9 13.2L12 16.2L11.1 13.2L8.2 12.2L11.1 11.2L12 8.2Z"
      fill="currentColor"
    />
  </svg>
);

/** 丝带书签（新建窗口） */
export const BookmarkRibbonIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M6.5 3.5H17.5V20.5L12 16.4L6.5 20.5V3.5Z"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <path d="M12 7.2V12.2M9.5 9.7H14.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

/** 古籍封匣（归档） */
export const ArchiveTomeIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.5 5.5H19.5V8.8H4.5V5.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M6 8.8V19.2H18V8.8" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M9.8 13H14.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <circle cx="12" cy="13" r="1" fill="currentColor" />
  </svg>
);

/** 启封回溯（撤销归档） */
export const UnsealScrollIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M6.5 9.5H14.5C17.2 9.5 19.2 11.4 19.2 14C19.2 16.6 17.2 18.5 14.5 18.5H8.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <path d="M10.2 5.8L6.2 9.5L10.2 13.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 记忆星晶 / 魂印（写进记忆） */
export const MemoryCrystalIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.8L18.5 12L12 21.2L5.5 12L12 2.8Z"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path
      d="M12 7.2L14.8 12L12 16.8L9.2 12L12 7.2Z"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinejoin="round"
      opacity="0.78"
    />
    <path d="M2.5 12H5.5M18.5 12H21.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.7" />
  </svg>
);

/** 纤细焚毁/抹除印（删除） */
export const BurnAshIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5.5 7H18.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M9.2 4.5H14.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M7.5 7L8.4 19.2H15.6L16.5 7" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M10.5 10.5V16M13.5 10.5V16" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.75" />
  </svg>
);

/** 藏书阁拱门书架（底栏 · 书架） */
export const BookshelfArchIcon: React.FC<IconProps & { active?: boolean }> = ({ size = 20, active, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5 19.5V9.5C5 5.9 8.1 3.2 12 3.2C15.9 3.2 19 5.9 19 9.5V19.5"
      stroke="currentColor"
      strokeWidth={active ? '1.5' : '1.25'}
      strokeLinecap="round"
    />
    <path d="M3.5 19.5H20.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <path d="M8.5 19.5V11.2H11V19.5M11 19.5V9.6H13.6V19.5M13.6 19.5L15.4 11.4L17.6 12L15.8 19.5" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    {active && <circle cx="12" cy="6.2" r="1.1" fill="currentColor" />}
  </svg>
);

/** 星盘刻度（底栏 · 共读设置） */
export const AstrolabeSettingsIcon: React.FC<IconProps & { active?: boolean }> = ({ size = 20, active, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth={active ? '1.45' : '1.2'} />
    <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.1" strokeDasharray="2 1.8" />
    <path
      d="M12 2.2V5M12 19V21.8M2.2 12H5M19 12H21.8"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    <path
      d="M12 8.8L12.9 11.1L15.2 12L12.9 12.9L12 15.2L11.1 12.9L8.8 12L11.1 11.1L12 8.8Z"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.1"
    />
  </svg>
);

/** 摊开典籍（小卡片 / 书卷标记） */
export const OpenGrimoireIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 6.2C9.7 4.7 6.5 4.4 3.5 5.4V18.4C6.5 17.4 9.7 17.7 12 19.2C14.3 17.7 17.5 17.4 20.5 18.4V5.4C17.5 4.4 14.3 4.7 12 6.2Z"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="M12 6.2V19.2" stroke="currentColor" strokeWidth="1.25" />
    <path d="M6.4 9.2H9.6M6.4 12.2H9.2M14.4 9.2H17.6M14.8 12.2H17.6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
  </svg>
);

/** 细线关闭符 */
export const CloseRuneIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

/** 细线加号符 */
export const PlusRuneIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M12 4.5V19.5M4.5 12H19.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

/** 星轨重绘（重新生成） */
export const RefreshAstroIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M19 12A7 7 0 1 1 16.8 6.9" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <path d="M17.5 3.6V7.4H13.7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 警示菱符 */
export const WarningSigilIcon: React.FC<IconProps> = ({ size = 14, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M12 3L21 12L12 21L3 12L12 3Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M12 8.2V12.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <circle cx="12" cy="15.8" r="0.95" fill="currentColor" />
  </svg>
);

/** 细线勾选符 */
export const CheckRuneIcon: React.FC<IconProps> = ({ size = 12, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5 12.5L9.8 17.2L19 7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 画框（换封面） */
export const ImageFrameIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
    <circle cx="8.5" cy="9.2" r="1.4" stroke="currentColor" strokeWidth="1.15" />
    <path d="M4.5 16.8L9.8 12.2L13.5 15.2L16.2 13L19.5 16.5" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);

/** 古文字符（切换编码） */
export const ScriptEncodingIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.5 18L9.2 6L13.9 18" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6.2 14.2H12.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <path d="M15.8 10.5H20M17.9 10.5V18" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

/** 翻页箭头（微细指针） */
export const PageTurnChevron: React.FC<IconProps & { direction: 'left' | 'right' }> = ({
  direction,
  size = 12,
  className,
}) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path
      d={direction === 'right' ? 'M6 3.5L10.5 8L6 12.5' : 'M10 3.5L5.5 8L10 12.5'}
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** 纤细白昼太阳符（阅读页 · 日间模式） */
export const SunRuneIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.3" />
    <path
      d="M12 2.8V5.4M12 18.6V21.2M2.8 12H5.4M18.6 12H21.2M5.5 5.5L7.3 7.3M16.7 16.7L18.5 18.5M18.5 5.5L16.7 7.3M7.3 16.7L5.5 18.5"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
  </svg>
);

/** 纤细暗夜弯月符（阅读页 · 夜间模式） */
export const MoonRuneIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M16.6 4.4A7.8 7.8 0 1 0 19.6 15.8A6.4 6.4 0 0 1 16.6 4.4Z"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="M17.2 6.8L17.8 8.3L19.3 8.9L17.8 9.5L17.2 11L16.6 9.5L15.1 8.9L16.6 8.3L17.2 6.8Z" fill="currentColor" opacity="0.85" />
  </svg>
);

/** 典籍目录卷轴（阅读页 · 目录） */
export const TocScrollIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M4.5 7H6.2M9.2 7H19.5M4.5 12H6.2M9.2 12H19.5M4.5 17H6.2M9.2 17H16.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    <circle cx="5.4" cy="7" r="0.7" fill="currentColor" />
    <circle cx="5.4" cy="12" r="0.7" fill="currentColor" />
    <circle cx="5.4" cy="17" r="0.7" fill="currentColor" />
  </svg>
);

/** 墨笔划线符（阅读页 · 划线） */
export const InkBrushIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M16.5 4.2L19.8 7.5L9.6 17.7L5.2 18.8L6.3 14.4L16.5 4.2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M14.2 6.5L17.5 9.8" stroke="currentColor" strokeWidth="1.2" />
    <path d="M4.5 20.5H19.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.6" />
  </svg>
);

/** 左右翻页符 */
export const FlipHorizIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M5 12H19" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M8.5 8.5L4.8 12L8.5 15.5M15.5 8.5L19.2 12L15.5 15.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 上下滚动符 */
export const FlipVertIcon: React.FC<IconProps> = ({ size = 15, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M12 5V19" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M8.5 8.5L12 4.8L15.5 8.5M8.5 15.5L12 19.2L15.5 15.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 纤细减号 */
export const MinusRuneIcon: React.FC<IconProps> = ({ size = 11, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M3.5 8H12.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

/** 夹页共议手札（右侧讨论把手 & 问角色） */
export const MarginNoteIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.5 5.5H18.5V16.2H11.2L7.5 19.5V16.2H5.5V5.5Z"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="M9 9.6H15M9 12.6H13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
  </svg>
);

/** 展开全屏卷轴 */
export const ExpandScrollIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M14.5 5H19V9.5M9.5 19H5V14.5M19 5L13.5 10.5M5 19L10.5 13.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 收回半屏卷轴 */
export const CollapseScrollIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M14 10H18.5M14 10V5.5M14 10L19.2 4.8M10 14H5.5M10 14V18.5M10 14L4.8 19.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 寄出信札箭（发送消息） */
export const SendWaxIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.5 11.8L19.5 4.8L15.8 19.5L11.2 13.6L4.5 11.8Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M19.5 4.8L11.2 13.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

/** 止笔方形印（停止生成） */
export const StopRuneIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.35" fill="currentColor" fillOpacity="0.22" />
  </svg>
);

/** 古典引号装饰 */
export const QuotesFiligreeIcon: React.FC<IconProps> = ({ size = 13, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M9.8 7.5C7.2 8.2 5.6 10.4 5.6 13.4C5.6 15.6 7 17.2 8.9 17.2C10.4 17.2 11.5 16 11.5 14.5C11.5 13.1 10.5 12 9.1 12C8.6 12 8.2 12.1 7.9 12.3C8.2 10.7 9 9.5 10.4 8.9L9.8 7.5ZM17.6 7.5C15 8.2 13.4 10.4 13.4 13.4C13.4 15.6 14.8 17.2 16.7 17.2C18.2 17.2 19.3 16 19.3 14.5C19.3 13.1 18.3 12 16.9 12C16.4 12 16 12.1 15.7 12.3C16 10.7 16.8 9.5 18.2 8.9L17.6 7.5Z"
      fill="currentColor"
    />
  </svg>
);

/** 心象星眸（替代讨论面板里的现代 emoji） */
export const MindStarIcon: React.FC<IconProps> = ({ size = 13, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M3.2 12C5.4 8.4 8.5 6.8 12 6.8C15.5 6.8 18.6 8.4 20.8 12C18.6 15.6 15.5 17.2 12 17.2C8.5 17.2 5.4 15.6 3.2 12Z"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />
    <path d="M12 9L12.9 11.1L15 12L12.9 12.9L12 15L11.1 12.9L9 12L11.1 11.1L12 9Z" fill="currentColor" />
  </svg>
);

/** 微细向下展开箭头 */
export const CaretDownRuneIcon: React.FC<IconProps> = ({ size = 11, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 古典烫金装饰角花（四个方向复用） */
export const CornerFiligree: React.FC<{
  corner: 'tl' | 'tr' | 'bl' | 'br';
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ corner, size = 16, className, style }) => {
  const rotate =
    corner === 'tl' ? 0 : corner === 'tr' ? 90 : corner === 'br' ? 180 : 270;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      style={{ ...style, transform: `rotate(${rotate}deg)` }}
      aria-hidden="true"
    >
      <path d="M1.5 18.5V3.5C1.5 2.4 2.4 1.5 3.5 1.5H18.5" stroke="currentColor" strokeWidth="1.1" />
      <path d="M4.5 14V5.5C4.5 4.95 4.95 4.5 5.5 4.5H14" stroke="currentColor" strokeWidth="0.75" opacity="0.7" />
      <circle cx="5.2" cy="5.2" r="1.1" fill="currentColor" opacity="0.85" />
    </svg>
  );
};

/** 占星月相分割线（克制淡香槟金，支持暗底与浅纸底） */
export const StarOrbitDivider: React.FC<{
  className?: string;
  tone?: 'dark' | 'light';
  compact?: boolean;
}> = ({ className, tone = 'dark', compact = false }) => {
  const lineGrad = tone === 'light'
    ? 'via-[#b59b6b]/32 to-[#a38754]/58'
    : 'via-[#94a3c2]/22 to-[#ceb688]/42';
  const glyphClass = tone === 'light' ? 'text-[#9e8351]/80' : 'text-[#ceb688]/70';
  return (
    <div className={`flex items-center gap-2 ${className || ''}`} aria-hidden="true">
      <span className={`h-[1px] flex-1 bg-gradient-to-r from-transparent ${lineGrad}`} />
      <svg
        width={compact ? 38 : 46}
        height={compact ? 10 : 12}
        viewBox="0 0 46 12"
        fill="none"
        className={`shrink-0 ${glyphClass}`}
      >
        <path d="M11 3.2A3 3 0 1 0 11 8.8A2.3 2.3 0 0 1 11 3.2Z" fill="currentColor" opacity="0.62" />
        <path d="M23 1L24.2 4.8L28 6L24.2 7.2L23 11L21.8 7.2L18 6L21.8 4.8L23 1Z" fill="currentColor" />
        <path d="M35 3.2A3 3 0 1 1 35 8.8A2.3 2.3 0 0 0 35 3.2Z" fill="currentColor" opacity="0.62" />
      </svg>
      <span className={`h-[1px] flex-1 bg-gradient-to-l from-transparent ${lineGrad}`} />
    </div>
  );
};

/**
 * 复古铜版画风格羽毛笔装饰（哑光香槟金双色刻线 + 细腻排线明暗，无金属反光高光）。
 * 专用于象牙白书页右上角空白区，整体落在单一浅色纸面上，辨识度清晰且有版画分量。
 */
export const FineLineFeatherSvg: React.FC<{ className?: string; style?: React.CSSProperties }> = ({
  className,
  style,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const topGradId = `rr-quill-top-${uid}`;
  const bottomGradId = `rr-quill-bot-${uid}`;
  const shaftGradId = `rr-quill-shf-${uid}`;
  return (
  <svg
    viewBox="0 0 180 78"
    fill="none"
    className={`pointer-events-none select-none ${className || ''}`}
    style={style}
    aria-hidden="true"
  >
    <defs>
      {/* 哑光香槟金纸面淡彩衬底：赋予羽片古典版画的体量感与层次，绝不发亮 */}
      <linearGradient id={topGradId} x1="28" y1="62" x2="168" y2="10" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#c9b180" stopOpacity="0.22" />
        <stop offset="48%" stopColor="#b89b64" stopOpacity="0.30" />
        <stop offset="100%" stopColor="#9c7f49" stopOpacity="0.24" />
      </linearGradient>
      <linearGradient id={bottomGradId} x1="36" y1="66" x2="168" y2="14" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#a88b55" stopOpacity="0.30" />
        <stop offset="55%" stopColor="#8f7340" stopOpacity="0.36" />
        <stop offset="100%" stopColor="#7a6034" stopOpacity="0.22" />
      </linearGradient>
      <linearGradient id={shaftGradId} x1="10" y1="70" x2="168" y2="12" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#6f552b" />
        <stop offset="45%" stopColor="#9d804a" />
        <stop offset="100%" stopColor="#b69a63" />
      </linearGradient>
    </defs>

    {/* 上翼羽片淡哑光金底（受光面较清透） */}
    <path
      d="M42 54 C46 37, 61 23, 81 16 L77 25 L90 13 C108 6, 127 4, 144 6 L138 12 L152 6 C160 6, 166 8, 170 11 C154 19, 134 27, 112 36 C86 45, 62 52, 42 54 Z"
      fill={`url(#${topGradId})`}
    />

    {/* 下翼羽片淡暗金底（背光面微沉，自然拉出立体明暗） */}
    <path
      d="M44 55 C63 58, 84 55, 104 47 L99 41 L113 44 C131 37, 148 27, 162 18 L170 11 C154 19, 134 27, 112 36 C86 45, 62 52, 44 55 Z"
      fill={`url(#${bottomGradId})`}
    />

    {/* 上翼外轮廓（铜版刻线，带自然羽片缺口） */}
    <path
      d="M41 54 C46 36, 61 23, 81 16 L77 25 L90 13 C108 6, 127 4, 144 6 L138 12 L152 6 C160 6, 166 8, 170 11"
      stroke="#8d7140"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* 下翼外轮廓（背光侧微重刻线，增强版画轮廓） */}
    <path
      d="M44 55 C63 58, 84 55, 104 47 L99 41 L113 44 C131 37, 148 27, 162 18 L170 11"
      stroke="#785e32"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* 上翼羽枝长排线（柔和香槟金，有疏密节奏） */}
    <g stroke="#9b7e49" strokeWidth="0.88" strokeLinecap="round" opacity="0.82">
      <path d="M51 50 C53 40, 58 31, 66 24" />
      <path d="M59 48 C62 37, 67 28, 75 20" />
      <path d="M68 45 C71 34, 77 24, 85 17" />
      <path d="M78 42 C82 31, 88 22, 97 14" />
      <path d="M89 39 C93 28, 100 18, 109 11" />
      <path d="M100 35 C105 25, 112 16, 121 9" />
      <path d="M111 31 C116 22, 123 14, 132 8" />
      <path d="M123 27 C128 19, 135 12, 143 7" />
      <path d="M135 23 C140 16, 146 11, 154 7" />
      <path d="M147 18 C152 14, 157 10, 163 9" />
    </g>

    {/* 上翼近羽轴短密铜版阴影排线（表现羽片根部凹陷层次） */}
    <g stroke="#7c6235" strokeWidth="0.72" strokeLinecap="round" opacity="0.62">
      <path d="M55 49 C56 44, 58 40, 61 36" />
      <path d="M64 46 C65 41, 68 36, 71 32" />
      <path d="M74 43 C76 38, 79 33, 82 29" />
      <path d="M84 40 C86 35, 90 30, 94 26" />
      <path d="M95 36 C98 31, 102 27, 106 23" />
      <path d="M106 33 C109 28, 113 24, 118 20" />
      <path d="M118 28 C121 24, 125 20, 130 17" />
      <path d="M130 24 C133 21, 137 18, 141 15" />
    </g>

    {/* 下翼羽枝排线（深暗香槟金，比上翼略密以形成版画明暗面） */}
    <g stroke="#7a6034" strokeWidth="0.92" strokeLinecap="round" opacity="0.86">
      <path d="M52 53 C61 55, 70 54, 79 51" />
      <path d="M61 50 C70 52, 80 51, 89 47" />
      <path d="M71 47 C81 49, 91 47, 100 43" />
      <path d="M82 44 C92 45, 101 43, 110 39" />
      <path d="M94 40 C104 41, 113 39, 122 34" />
      <path d="M106 36 C116 36, 126 33, 134 28" />
      <path d="M118 32 C128 31, 137 28, 146 23" />
      <path d="M131 27 C140 26, 148 23, 156 18" />
      <path d="M144 22 C151 20, 158 17, 164 14" />
    </g>

    {/* 下翼靠羽轴交叉细阴影刻线 */}
    <g stroke="#6c532b" strokeWidth="0.7" strokeLinecap="round" opacity="0.58">
      <path d="M56 52 C62 53, 67 52, 72 50" />
      <path d="M66 49 C72 50, 78 49, 83 47" />
      <path d="M76 46 C83 46, 89 45, 94 43" />
      <path d="M88 42 C94 42, 100 41, 105 39" />
      <path d="M100 38 C106 38, 112 36, 117 34" />
      <path d="M113 34 C119 33, 125 31, 130 29" />
      <path d="M125 29 C131 28, 137 26, 142 24" />
    </g>

    {/* 雕琢渐细中心羽轴（从根部中空笔管平滑收细至羽梢，带下沿刻影） */}
    <path
      d="M11 69.5 C26 62.5, 42 56.2, 62 49.4 C90 39.8, 128 27.6, 170 11 C130 28.8, 92 41.8, 63 51.8 C43 58.6, 27 64.8, 12.6 71.2 Z"
      fill={`url(#${shaftGradId})`}
    />
    {/* 羽轴顶沿一抹柔和哑光香槟金脊线 */}
    <path
      d="M25 63.2 C48 54.4, 86 41.2, 168 11.4"
      stroke="#d4be8e"
      strokeWidth="0.75"
      strokeLinecap="round"
      opacity="0.75"
    />

    {/* 古典鹅毛笔尖：斜切笔腹 + 墨槽中缝 + 细小气孔 */}
    <path
      d="M7 72 L15 66.2 L18.2 69.2 L8.2 73.2 Z"
      fill="#7a6034"
    />
    <path
      d="M7.8 72.5 L15.8 68"
      stroke="#f5f2ea"
      strokeWidth="0.7"
      strokeLinecap="round"
      opacity="0.85"
    />
    {/* 羽管根部细绒毛丝 */}
    <g stroke="#967a47" strokeWidth="0.75" strokeLinecap="round" opacity="0.72">
      <path d="M35 58 C34 53, 36 48, 39 45" />
      <path d="M39 56 C39 50, 41 46, 44 43" />
      <path d="M37 59 C42 61, 47 61, 51 60" />
    </g>

    {/* 极克制的铜版星点与笔尖微墨印（呼应占星手札风格） */}
    <path
      d="M158 31 L159.3 34.8 L163.1 36.1 L159.3 37.4 L158 41.2 L156.7 37.4 L152.9 36.1 L156.7 34.8 L158 31 Z"
      fill="#9d804a"
      opacity="0.72"
    />
    <circle cx="168" cy="26" r="1.15" fill="#9d804a" opacity="0.52" />
    <circle cx="145" cy="41" r="0.95" fill="#9d804a" opacity="0.46" />
    <circle cx="4.5" cy="74.2" r="1.15" fill="#7a6034" opacity="0.65" />
  </svg>
  );
};

/** 古典午夜星轨装饰背景层（纯 SVG，绝对定位不拦点击） */
export const CelestialBackdropSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={`pointer-events-none select-none ${className || ''}`}
    viewBox="0 0 390 844"
    fill="none"
    preserveAspectRatio="xMidYMin slice"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="grimoire-candle-top" cx="50%" cy="14%" r="55%">
        <stop offset="0%" stopColor="#9ab2dc" stopOpacity="0.11" />
        <stop offset="55%" stopColor="#586d98" stopOpacity="0.03" />
        <stop offset="100%" stopColor="#0f131c" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="grimoire-candle-mid" cx="50%" cy="62%" r="50%">
        <stop offset="0%" stopColor="#8da3ca" stopOpacity="0.06" />
        <stop offset="100%" stopColor="#0f131c" stopOpacity="0" />
      </radialGradient>
    </defs>

    <rect width="390" height="844" fill="url(#grimoire-candle-top)" />
    <rect width="390" height="844" fill="url(#grimoire-candle-mid)" />

    {/* 顶部大星轨圆环（冷银月光细线） */}
    <g stroke="#bcc8df" strokeOpacity="0.11">
      <circle cx="195" cy="142" r="158" strokeWidth="0.65" />
      <circle cx="195" cy="142" r="148" strokeWidth="0.55" strokeDasharray="2.5 5" />
      <circle cx="195" cy="142" r="112" strokeWidth="0.5" strokeOpacity="0.08" />
      <ellipse cx="195" cy="142" rx="186" ry="74" strokeWidth="0.55" transform="rotate(-14 195 142)" />
      <ellipse cx="195" cy="142" rx="186" ry="74" strokeWidth="0.45" strokeDasharray="3 6" transform="rotate(14 195 142)" />
    </g>

    {/* 零星占星点 */}
    <g fill="#d5dff0" fillOpacity="0.28">
      <circle cx="42" cy="78" r="1.1" />
      <circle cx="348" cy="64" r="1.2" />
      <circle cx="322" cy="196" r="0.9" />
      <circle cx="56" cy="242" r="1.0" />
      <circle cx="28" cy="412" r="0.85" />
      <circle cx="364" cy="458" r="1.1" />
      <circle cx="72" cy="726" r="0.9" />
      <circle cx="334" cy="748" r="1.1" />
    </g>
    <g stroke="#ceb688" strokeOpacity="0.28" strokeWidth="0.75">
      <path d="M342 112V120M338 116H346" />
      <path d="M46 156V162M43 159H49" />
      <path d="M352 332V338M349 335H355" />
    </g>
  </svg>
);

/** 罗马数字映射（用于塔罗牌顶标） */
export const toRomanNumeral = (num: number): string => {
  const table: Array<[number, string]> = [
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let n = Math.max(1, Math.floor(num));
  let out = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
};
