import React, { useId } from 'react';

interface ScrollRollerCapProps {
  position: 'top' | 'bottom';
  isNight: boolean;
  /** 紧凑模式用于窄边抽屉或底部收口 */
  compact?: boolean;
  /** 贴着屏幕右侧的半屏/侧边抽屉：右侧顺延贴边不画被挤切的右卷口 */
  flushRight?: boolean;
  /** 向左超出容器本体的像素数（让卷轴微幅探出左撕纸毛边，使用内联 style 避开 Tailwind 运行时类名覆盖顺序） */
  leftOverhangPx?: number;
  className?: string;
}

/**
 * 3D 立体羊皮纸卷轴卷边（仿复古羊皮纸古卷参考图）。
 *
 * 整根卷筒是一个连续无拼接的圆角纸卷，日间为温润哑光羊皮纸、夜间为暗夜焦棕古卷，
 * 表面铺一层无缝羊皮纸肌理；左右螺旋卷口以透明 SVG 直接嵌在圆筒端面之内，
 * 彻底消除三段硬拼带来的高度断层、竖向接缝和金属管反光感。
 */
export const ScrollRollerCap: React.FC<ScrollRollerCapProps> = ({
  position,
  isNight,
  compact = false,
  flushRight = false,
  leftOverhangPx = 0,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const height = compact ? 20 : 24;
  const capWidth = compact ? 18 : 22;
  const isTop = position === 'top';
  const radius = height / 2;

  // 哑光羊皮纸圆柱明暗：顶部微收影 -> 柔和纸面受光高光 -> 温润中调 -> 卷底柔和深影
  const cylinderBg = isNight
    ? isTop
      ? 'linear-gradient(180deg, #1d150f 0%, #34271c 17%, #473728 35%, #382b1f 58%, #251b13 82%, #150f0a 95%, #0c0805 100%)'
      : 'linear-gradient(180deg, #140e09 0%, #2b2017 16%, #3f3123 36%, #49392a 52%, #33261b 74%, #1e1610 91%, #0e0906 100%)'
    : isTop
      ? 'linear-gradient(180deg, #c69f6c 0%, #e4cca2 16%, #f5e8ce 34%, #ead6b0 54%, #cfa772 78%, #a67742 93%, #825529 100%)'
      : 'linear-gradient(180deg, #9d6f3c 0%, #cda570 14%, #ead6b0 34%, #f4e6cb 52%, #dfc394 74%, #b58650 91%, #85582c 100%)';

  const cylinderShadow = isNight
    ? '0 4px 10px rgba(0, 0, 0, 0.56), inset 0 1px 1px rgba(226, 192, 132, 0.14), inset 0 -1.5px 2.5px rgba(0, 0, 0, 0.52)'
    : '0 3px 7px rgba(64, 36, 12, 0.24), inset 0 1px 1.5px rgba(255, 249, 235, 0.42), inset 0 -1.5px 2.5px rgba(72, 42, 16, 0.34)';

  // 卷筒端面微弱焦边暗晕，模拟复古纸卷两端轻度磨损泛深
  const endVignetteBg = isNight
    ? flushRight
      ? 'linear-gradient(90deg, rgba(8, 5, 3, 0.34) 0%, transparent 22px)'
      : 'linear-gradient(90deg, rgba(8, 5, 3, 0.34) 0%, transparent 22px, transparent calc(100% - 22px), rgba(8, 5, 3, 0.34) 100%)'
    : flushRight
      ? 'linear-gradient(90deg, rgba(114, 72, 30, 0.22) 0%, transparent 22px)'
      : 'linear-gradient(90deg, rgba(114, 72, 30, 0.22) 0%, transparent 22px, transparent calc(100% - 22px), rgba(114, 72, 30, 0.22) 100%)';

  // 螺旋卷口配色（嵌在圆筒端面内，无独立外框，绝无台阶或接缝）
  const cavityCore = isNight ? '#080503' : '#4e2d12';
  const cavityMid = isNight ? '#1f160f' : '#8e5d30';
  const cavityWall = isNight ? '#3a2b1e' : '#caa06c';
  const spiralLip = isNight ? '#b5925d' : '#f3e3c3';
  const spiralShadow = isNight ? '#0b0704' : '#6b401b';

  const renderSpiralHollow = (side: 'left' | 'right') => {
    const gradId = `rr-cav-${uid}-${side}`;
    const lipId = `rr-lip-${uid}-${side}`;
    const isRight = side === 'right';
    return (
      <svg
        width={capWidth}
        height={height}
        viewBox="0 0 22 24"
        fill="none"
        className={`pointer-events-none absolute inset-y-0 ${isRight ? 'right-0' : 'left-0'}`}
        style={isRight ? { transform: 'scaleX(-1)' } : undefined}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradId} cx="46%" cy="52%" r="58%">
            <stop offset="0%" stopColor={cavityCore} />
            <stop offset="56%" stopColor={cavityMid} />
            <stop offset="88%" stopColor={cavityWall} />
            <stop offset="100%" stopColor={cavityWall} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={lipId} cx="38%" cy="50%" r="62%">
            <stop offset="0%" stopColor={spiralShadow} stopOpacity="0.26" />
            <stop offset="58%" stopColor={spiralShadow} stopOpacity="0.10" />
            <stop offset="100%" stopColor={spiralShadow} stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* 端面到筒身的柔弧过渡暗影（纯椭圆径向衰减，无任何竖向硬边） */}
        <ellipse cx="11.5" cy="12" rx="9.5" ry="11.2" fill={`url(#${lipId})`} />
        {/* 卷纸内凹空腔 */}
        <ellipse
          cx="9.2"
          cy="12"
          rx="6.2"
          ry="9.4"
          fill={`url(#${gradId})`}
        />
        {/* 卷纸内圈暗影，增强层次厚度 */}
        <path
          d="M11.6 3.9 C14.6 5.4 15.6 9.3 15.1 13.1 C14.6 16.9 12.1 19.3 9.2 19.3 C6.3 19.3 4.6 16.7 4.7 13.1 C4.8 9.6 6.8 7.3 9.3 7.4 C11.4 7.5 12.6 9.4 12.4 11.7 C12.2 13.7 10.9 14.9 9.4 14.8 C8.2 14.7 7.6 13.6 7.8 12.3"
          stroke={spiralShadow}
          strokeOpacity={isNight ? '0.68' : '0.52'}
          strokeWidth="1.9"
          strokeLinecap="round"
          fill="none"
        />
        {/* 卷纸纸层螺旋亮边 */}
        <path
          d="M11.4 3.5 C14.4 5.0 15.4 9.0 14.9 12.8 C14.4 16.5 12.0 18.9 9.1 18.9 C6.2 18.9 4.5 16.3 4.6 12.8 C4.7 9.3 6.7 7.0 9.2 7.1 C11.3 7.2 12.4 9.1 12.2 11.4 C12.0 13.4 10.7 14.5 9.3 14.4 C8.2 14.3 7.6 13.3 7.9 12.1"
          stroke={spiralLip}
          strokeOpacity={isNight ? '0.58' : '0.84'}
          strokeWidth="1.15"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    );
  };

  // 卷筒向下方/上方纸面投射的柔和落影（仅落在纸身宽度内，不突出到卷口外）
  const shadowInsetLeft = Math.round(capWidth * 0.52);
  const shadowInsetRight = flushRight ? 0 : Math.round(capWidth * 0.52);

  return (
    <div
      className={`pointer-events-none relative z-20 shrink-0 select-none overflow-visible ${className}`}
      style={{
        height,
        width: leftOverhangPx ? `calc(100% + ${leftOverhangPx}px)` : '100%',
        marginLeft: leftOverhangPx ? -leftOverhangPx : undefined,
      }}
      aria-hidden="true"
    >
      {/* 卷轴向纸面投射的柔和弯曲落影 */}
      <div
        className="pointer-events-none absolute z-0 h-[12px]"
        style={{
          left: shadowInsetLeft,
          right: shadowInsetRight,
          ...(isTop ? { top: 'calc(100% - 2px)' } : { bottom: 'calc(100% - 2px)' }),
          background: isTop
            ? isNight
              ? 'linear-gradient(180deg, rgba(0, 0, 0, 0.56) 0%, rgba(0, 0, 0, 0.24) 42%, rgba(0, 0, 0, 0.05) 75%, transparent 100%)'
              : 'linear-gradient(180deg, rgba(78, 45, 16, 0.30) 0%, rgba(102, 64, 26, 0.13) 40%, rgba(120, 82, 40, 0.03) 74%, transparent 100%)'
            : isNight
              ? 'linear-gradient(0deg, rgba(0, 0, 0, 0.50) 0%, rgba(0, 0, 0, 0.20) 42%, rgba(0, 0, 0, 0.04) 75%, transparent 100%)'
              : 'linear-gradient(0deg, rgba(78, 45, 16, 0.26) 0%, rgba(102, 64, 26, 0.11) 40%, rgba(120, 82, 40, 0.03) 74%, transparent 100%)',
        }}
      />

      {/* 一体成型圆角纸卷本体 */}
      <div
        className="relative z-10 h-full w-full overflow-hidden"
        style={{
          borderTopLeftRadius: radius,
          borderBottomLeftRadius: radius,
          borderTopRightRadius: flushRight ? 0 : radius,
          borderBottomRightRadius: flushRight ? 0 : radius,
          background: cylinderBg,
          boxShadow: cylinderShadow,
        }}
      >
        {/* 整卷无缝羊皮纸纸纹 */}
        <div
          className={`pointer-events-none absolute inset-0 ${
            isNight ? 'rr-scroll-roll-grain-night' : 'rr-scroll-roll-grain-day'
          }`}
        />
        {/* 纸卷两端做旧微暗晕 */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: endVignetteBg }}
        />
        {/* 嵌入圆筒端面的立体螺旋卷口 */}
        {renderSpiralHollow('left')}
        {!flushRight && renderSpiralHollow('right')}
      </div>
    </div>
  );
};

// 320px 周期无缝衔接的温润复古手工毛边轮廓（小幅有机起伏 + 偶发轻柔豁口，参考复古旧纸图，无尖锐重复锯齿）
const DECKLED_LEFT_PATH =
  'M5.0 0 L4.4 10 L5.3 21 L4.6 33 L3.8 44 L4.7 56 L7.3 62 L5.3 69 L4.5 82 L3.6 96 L4.9 109 L5.7 122 L4.4 136 L3.9 148 L6.7 155 L8.0 160 L5.1 167 L4.2 182 L5.1 198 L4.0 214 L5.4 229 L4.3 244 L7.1 252 L5.0 260 L4.1 275 L5.5 290 L4.4 306 L5.0 320';

const DECKLED_LEFT_MASK_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='320' viewBox='0 0 16 320'%3E%3Cpath d='${encodeURIComponent(`${DECKLED_LEFT_PATH} H16 V0 Z`)}' fill='%23000'/%3E%3C/svg%3E")`;

const buildDeckledRimStrokeSvg = (isNight: boolean): string => {
  const stroke = isNight ? '%23947343' : '%239e713e';
  const opacity = isNight ? '0.32' : '0.42';
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='320' viewBox='0 0 16 320'%3E%3Cpath d='${encodeURIComponent(DECKLED_LEFT_PATH)}' fill='none' stroke='${stroke}' stroke-opacity='${opacity}' stroke-width='0.9' stroke-linejoin='round'/%3E%3C/svg%3E")`;
};

interface TornParchmentBackdropProps {
  isNight: boolean;
  /** 半屏 / 侧边抽屉开启左侧自然手撕毛边；全屏时退回规整复古焦边 */
  tornLeft?: boolean;
}

/**
 * 整张连续的羊皮纸长卷底纸层（置于滚动内容背后，不随消息滚动重绘阴影）。
 *
 * 与之前「矩形阴影 + 外贴纯色锯齿条」不同：
 * 直接把带羊皮纸纹理的整张纸面在左侧裁出自然起伏的手工毛边，
 * 并在外层沿毛边轮廓投出柔和阴影——彻底消除纸身与毛边之间的竖向接缝和色差。
 * 上下各向卷轴下方微缩 4px，严丝合缝夹在上下卷轴之间，绝不戳出卷轴之外。
 */
export const TornParchmentBackdrop: React.FC<TornParchmentBackdropProps> = ({
  isNight,
  tornLeft = true,
}) => {
  const scrollBodyClass = isNight ? 'rr-scroll-body-night' : 'rr-scroll-body-day';

  if (!tornLeft) {
    return (
      <div
        className={`pointer-events-none absolute -bottom-[4px] -top-[4px] inset-x-0 z-0 overflow-hidden ${scrollBodyClass}`}
        aria-hidden="true"
      >
        <ScrollAgedEdgeShading isNight={isNight} />
      </div>
    );
  }

  // 两层遮罩无缝并集：左侧 16px 走手撕轮廓（x=12..16 全实心），右侧从 x=13px 起铺满实心（3px 重叠，任意屏幕倍率零白缝）
  const combinedMask = `${DECKLED_LEFT_MASK_SVG}, linear-gradient(#000, #000)`;
  const maskStyle: React.CSSProperties = {
    WebkitMaskImage: combinedMask,
    maskImage: combinedMask,
    WebkitMaskPosition: '0 0, 13px 0',
    maskPosition: '0 0, 13px 0',
    WebkitMaskSize: '16px 320px, 100% 100%',
    maskSize: '16px 320px, 100% 100%',
    WebkitMaskRepeat: 'repeat-y, no-repeat',
    maskRepeat: 'repeat-y, no-repeat',
  };

  return (
    <div
      className="pointer-events-none absolute -bottom-[4px] -left-[10px] -top-[4px] right-0 z-0 select-none"
      style={{
        filter: isNight
          ? 'drop-shadow(-5px 1px 8px rgba(0, 0, 0, 0.64))'
          : 'drop-shadow(-4px 1px 6px rgba(52, 28, 10, 0.28))',
      }}
      aria-hidden="true"
    >
      <div
        className={`relative h-full w-full ${scrollBodyClass}`}
        style={maskStyle}
      >
        {/* 左侧随毛边裁切的温润做旧焦边暗晕（与纸面一体，无硬竖线） */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-6"
          style={{
            background: isNight
              ? 'linear-gradient(90deg, rgba(8, 5, 3, 0.48) 0%, rgba(12, 8, 4, 0.16) 52%, transparent 100%)'
              : 'linear-gradient(90deg, rgba(134, 88, 38, 0.24) 0%, rgba(168, 120, 62, 0.08) 54%, transparent 100%)',
          }}
        />
        {/* 极淡纸纤维撕口边线，增强手工羊皮纸触感 */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-[16px]"
          style={{
            backgroundImage: buildDeckledRimStrokeSvg(isNight),
            backgroundRepeat: 'repeat-y',
            backgroundSize: '16px 320px',
          }}
        />
      </div>
    </div>
  );
};

/**
 * 底部卷轴弹窗 / 全屏长卷左右两侧的微妙做旧焦边暗晕（与顶部 3D 卷轴衔接，去现代圆角框感）。
 */
export const ScrollAgedEdgeShading: React.FC<{ isNight: boolean }> = ({ isNight }) => (
  <>
    <div
      className="pointer-events-none absolute inset-y-0 left-0 w-4"
      style={{
        background: isNight
          ? 'linear-gradient(90deg, rgba(8, 5, 3, 0.54) 0%, rgba(8, 5, 3, 0.16) 55%, transparent 100%)'
          : 'linear-gradient(90deg, rgba(136, 90, 40, 0.22) 0%, rgba(164, 118, 62, 0.07) 55%, transparent 100%)',
      }}
      aria-hidden="true"
    />
    <div
      className="pointer-events-none absolute inset-y-0 right-0 w-4"
      style={{
        background: isNight
          ? 'linear-gradient(270deg, rgba(8, 5, 3, 0.54) 0%, rgba(8, 5, 3, 0.16) 55%, transparent 100%)'
          : 'linear-gradient(270deg, rgba(136, 90, 40, 0.22) 0%, rgba(164, 118, 62, 0.07) 55%, transparent 100%)',
      }}
      aria-hidden="true"
    />
  </>
);
