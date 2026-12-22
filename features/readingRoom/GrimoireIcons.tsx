import React from 'react';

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
export const SunRuneIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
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
export const MoonRuneIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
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
export const TocScrollIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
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
export const FlipHorizIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5 12H19" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M8.5 8.5L4.8 12L8.5 15.5M15.5 8.5L19.2 12L15.5 15.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 上下滚动符 */
export const FlipVertIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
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

/** 占星月相分割线（克制淡香槟银线） */
export const StarOrbitDivider: React.FC<{ className?: string }> = ({ className }) => (
  <div className={`flex items-center gap-2 ${className || ''}`} aria-hidden="true">
    <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#94a3c2]/22 to-[#ceb688]/42" />
    <svg width="46" height="12" viewBox="0 0 46 12" fill="none" className="shrink-0 text-[#ceb688]/70">
      <path d="M11 3.2A3 3 0 1 0 11 8.8A2.3 2.3 0 0 1 11 3.2Z" fill="currentColor" opacity="0.58" />
      <path d="M23 1L24.2 4.8L28 6L24.2 7.2L23 11L21.8 7.2L18 6L21.8 4.8L23 1Z" fill="currentColor" />
      <path d="M35 3.2A3 3 0 1 1 35 8.8A2.3 2.3 0 0 0 35 3.2Z" fill="currentColor" opacity="0.58" />
    </svg>
    <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#94a3c2]/22 to-[#ceb688]/42" />
  </div>
);

/** 细线版画羽毛笔装饰（替代写实立体金属羽毛，与星轨/塔罗线稿同质感） */
export const FineLineFeatherSvg: React.FC<{ className?: string; style?: React.CSSProperties }> = ({
  className,
  style,
}) => (
  <svg
    viewBox="0 0 160 96"
    fill="none"
    className={`pointer-events-none select-none ${className || ''}`}
    style={style}
    aria-hidden="true"
  >
    {/* 中心羽轴（从左下笔尖自然弯向右上羽梢） */}
    <path
      d="M12 86 C36 69, 68 48, 104 30 C123 20, 138 14, 150 10"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    {/* 笔尖刻槽与微细墨点 */}
    <path d="M12 86 L20 80.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="8.5" cy="88.5" r="1.1" fill="currentColor" opacity="0.65" />

    {/* 上翼羽片轮廓（带两处自然微豁口） */}
    <path
      d="M34 71 C36 53, 49 38, 67 28 L64 36 L75 24 C91 15, 108 10, 124 8 L119 14 L132 7 C140 6, 146 7, 151 10"
      stroke="currentColor"
      strokeWidth="1.0"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* 下翼羽片轮廓（柔和弧度 + 细微缺口） */}
    <path
      d="M38 69 C56 67, 74 59, 91 49 L87 43 L99 45 C115 36, 131 25, 143 16 L151 10"
      stroke="currentColor"
      strokeWidth="1.0"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* 细腻羽枝刻线（稀疏有呼吸感，仿古典铜版书页插画） */}
    <g stroke="currentColor" strokeWidth="0.7" strokeLinecap="round" opacity="0.58">
      {/* 上翼羽枝 */}
      <path d="M46 62 C47 52, 52 43, 59 36" />
      <path d="M58 55 C60 45, 65 36, 72 29" />
      <path d="M72 47 C75 37, 81 28, 89 21" />
      <path d="M86 39 C90 30, 96 22, 104 16" />
      <path d="M101 31 C105 24, 111 17, 118 12" />
      <path d="M116 24 C121 18, 127 13, 134 9" />
      <path d="M131 17 C136 13, 141 10, 146 9" />
      {/* 下翼羽枝 */}
      <path d="M50 60 C58 60, 67 57, 75 53" />
      <path d="M64 52 C72 52, 81 49, 89 44" />
      <path d="M79 44 C88 43, 97 39, 105 34" />
      <path d="M95 35 C104 34, 112 30, 120 25" />
      <path d="M111 27 C119 25, 127 21, 134 17" />
      <path d="M126 20 C133 18, 139 15, 144 12" />
    </g>

    {/* 尾端极轻的星尘点缀，与星轨呼应 */}
    <path
      d="M142 30 L143.1 33.4 L146.5 34.5 L143.1 35.6 L142 39 L140.9 35.6 L137.5 34.5 L140.9 33.4 L142 30 Z"
      fill="currentColor"
      opacity="0.52"
    />
    <circle cx="151" cy="24" r="0.9" fill="currentColor" opacity="0.4" />
    <circle cx="129" cy="41" r="0.8" fill="currentColor" opacity="0.35" />
  </svg>
);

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
