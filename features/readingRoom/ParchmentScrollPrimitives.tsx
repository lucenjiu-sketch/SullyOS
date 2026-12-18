import React from 'react';

interface ScrollRollerCapProps {
  position: 'top' | 'bottom';
  isNight: boolean;
  /** 紧凑模式用于窄边抽屉或底部收口 */
  compact?: boolean;
  className?: string;
}

/**
 * 3D 立体卷轴圆筒卷边（仿图五 / 图六羊皮纸古卷）。
 *
 * 采用「左定宽立体螺旋卷头 + 中间可伸缩圆柱纸筒 + 右定宽立体螺旋卷头」三段结构，
 * 无论半屏、全屏还是横竖弹窗，左右卷角永不变形拉伸，中间圆柱光影始终连贯。
 */
export const ScrollRollerCap: React.FC<ScrollRollerCapProps> = ({
  position,
  isNight,
  compact = false,
  className = '',
}) => {
  const height = compact ? 18 : 24;
  const endWidth = compact ? 18 : 24;
  const isTop = position === 'top';

  // 日间：温润古董羊皮纸卷筒（亮面暖米 -> 焦糖棕 -> 卷底深影）
  // 夜间：暗夜焦棕古卷（柔暗暖棕高光 -> 深胡桃木 -> 暗金卷边）
  const tubeBg = isNight
    ? isTop
      ? 'linear-gradient(180deg, #211811 0%, #3d2e21 24%, #493829 36%, #2f231a 64%, #1b130d 90%, #100b07 100%)'
      : 'linear-gradient(0deg, #1a120d 0%, #3a2b1f 26%, #463526 40%, #2d2219 68%, #19120c 92%, #0e0906 100%)'
    : isTop
      ? 'linear-gradient(180deg, #b88b55 0%, #ebd2a8 22%, #f7e7c8 36%, #dfb983 62%, #b5834b 88%, #82552b 100%)'
      : 'linear-gradient(0deg, #a87a46 0%, #e6c899 24%, #f4e2bf 38%, #d9b078 65%, #a87640 90%, #784c24 100%)';

  const outerRim = isNight ? '#584432' : '#f3dfbb';
  const curlFill = isNight ? '#2c2118' : '#d6ab74';
  const curlDark = isNight ? '#120c08' : '#734520';
  const cavityOuter = isNight ? '#1c140e' : '#8d592e';
  const cavityInner = isNight ? '#0a0704' : '#4a2912';
  const spiralStroke = isNight ? '#c8a05d' : '#ebd0a4';

  const renderEndCap = (side: 'left' | 'right') => {
    const flip = side === 'right' ? 'scaleX(-1)' : undefined;
    return (
      <svg
        width={endWidth}
        height={height}
        viewBox="0 0 24 24"
        fill="none"
        className="shrink-0"
        style={{ transform: flip }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`rr-cap-${side}-${position}-${isNight ? 'n' : 'd'}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={outerRim} />
            <stop offset="45%" stopColor={curlFill} />
            <stop offset="100%" stopColor={curlDark} />
          </linearGradient>
          <radialGradient id={`rr-cav-${side}-${position}-${isNight ? 'n' : 'd'}`} cx="45%" cy="50%" r="55%">
            <stop offset="0%" stopColor={cavityInner} />
            <stop offset="72%" stopColor={cavityOuter} />
            <stop offset="100%" stopColor={curlDark} />
          </radialGradient>
        </defs>
        {/* 卷轴外圆筒端盖 */}
        <path
          d="M11 1.5 H24 V22.5 H11 C5.5 22.5 2 17.8 2 12 C2 6.2 5.5 1.5 11 1.5 Z"
          fill={`url(#rr-cap-${side}-${position}-${isNight ? 'n' : 'd'})`}
        />
        {/* 端盖内凹纸筒空腔（3D 立体纵深） */}
        <ellipse
          cx="10.2"
          cy="12"
          rx="6.2"
          ry="8.6"
          fill={`url(#rr-cav-${side}-${position}-${isNight ? 'n' : 'd'})`}
          stroke={spiralStroke}
          strokeOpacity={isNight ? '0.45' : '0.65'}
          strokeWidth="0.9"
        />
        {/* 纸张螺旋卷心线条 */}
        <path
          d="M10.2 5.2 C13 5.2 14.4 8.2 14.4 11.8 C14.4 15.6 12.6 18 10 18 C7.7 18 6.4 15.8 6.4 12.8 C6.4 10.1 7.9 8.4 9.8 8.4 C11.3 8.4 12.1 9.8 12.1 11.6 C12.1 13.1 11.2 14.1 10.1 14.1"
          stroke={spiralStroke}
          strokeOpacity={isNight ? '0.62' : '0.82'}
          strokeWidth="1.05"
          strokeLinecap="round"
          fill="none"
        />
        {/* 卷边微细高光线 */}
        <path
          d="M12 3.2 H24"
          stroke={isNight ? '#a8844c' : '#fff5df'}
          strokeOpacity={isNight ? '0.28' : '0.52'}
          strokeWidth="0.9"
        />
      </svg>
    );
  };

  return (
    <div
      className={`pointer-events-none relative z-20 flex w-full select-none items-center ${className}`}
      style={{
        height,
        filter: isNight
          ? 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.58))'
          : 'drop-shadow(0 4px 7px rgba(68, 38, 14, 0.28))',
      }}
      aria-hidden="true"
    >
      {renderEndCap('left')}

      {/* 中间圆柱纸筒（带羊皮纸纤维、立体明暗、微残缺切口与投向卷身的阴影） */}
      <div
        className="relative h-full min-w-0 flex-1 overflow-visible"
        style={{
          background: tubeBg,
          borderTop: isTop
            ? `1px solid ${isNight ? 'rgba(210, 174, 108, 0.32)' : 'rgba(255, 244, 218, 0.65)'}`
            : `1px solid ${isNight ? 'rgba(10, 6, 4, 0.7)' : 'rgba(118, 72, 32, 0.45)'}`,
          borderBottom: isTop
            ? `1px solid ${isNight ? 'rgba(10, 6, 4, 0.75)' : 'rgba(116, 70, 30, 0.52)'}`
            : `1px solid ${isNight ? 'rgba(210, 174, 108, 0.24)' : 'rgba(255, 240, 212, 0.48)'}`,
        }}
      >
        {/* 筒身纸张纤维与做旧斜纹 */}
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: isNight
              ? 'repeating-linear-gradient(90deg, transparent 0 18px, rgba(220,185,120,0.08) 18px 19px, transparent 19px 44px)'
              : 'repeating-linear-gradient(90deg, transparent 0 16px, rgba(124,78,34,0.12) 16px 17px, transparent 17px 38px)',
          }}
        />
        {/* 筒身中部星芒压印小装饰 */}
        <div
          className="absolute inset-x-6 top-1/2 h-[1px] -translate-y-1/2"
          style={{
            background: isNight
              ? 'linear-gradient(90deg, transparent, rgba(214,176,104,0.34), transparent)'
              : 'linear-gradient(90deg, transparent, rgba(132,84,38,0.28), transparent)',
          }}
        />
        {/* 卷轴向纸面投射的真实柔和落影 */}
        <div
          className={`absolute inset-x-0 h-[10px] ${isTop ? 'top-full' : 'bottom-full'}`}
          style={{
            background: isTop
              ? isNight
                ? 'linear-gradient(180deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.14) 55%, transparent 100%)'
                : 'linear-gradient(180deg, rgba(72,42,14,0.28) 0%, rgba(92,58,24,0.08) 55%, transparent 100%)'
              : isNight
                ? 'linear-gradient(0deg, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.12) 55%, transparent 100%)'
                : 'linear-gradient(0deg, rgba(72,42,14,0.24) 0%, rgba(92,58,24,0.07) 55%, transparent 100%)',
          }}
        />
      </div>

      {renderEndCap('right')}
    </div>
  );
};

/**
 * 手工撕裂毛边 / 残缺切口竖向边缘（用于讨论长卷、目录与划线抽屉的左缘）。
 *
 * 贴在抽屉外侧（-left-[13px]），绝不裁切内部任何文字或按钮，
 * 并在底部书页上投出真实的不规则撕纸阴影。
 */
export const TornDeckledLeftEdge: React.FC<{ isNight: boolean }> = ({ isNight }) => {
  const fill = isNight ? '%23231d18' : '%23f0e0bf';
  const shade = isNight ? '%2315100c' : '%23c79e69';
  const stroke = isNight ? '%23947240' : '%23a47642';
  const strokeOpacity = isNight ? '0.45' : '0.58';

  // 200px 高度周期无缝拼接的手工撕边毛刺路径（含 V 型小裂口与有机纸纤维起伏）
  const svgTile = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='200' viewBox='0 0 18 200'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0%25' y1='0%25' x2='100%25' y2='0%25'%3E%3Cstop offset='0%25' stop-color='${shade}'/%3E%3Cstop offset='58%25' stop-color='${fill}'/%3E%3Cstop offset='100%25' stop-color='${fill}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M18 0 H9 L7.2 8 L10.5 14 L5.4 20 L8.5 28 L12.8 33 L6.8 39 L8.4 48 L4.2 55 L9.4 61 L7.6 70 L11.8 75 L6.2 82 L8.8 92 L5.1 99 L9.8 106 L7.1 115 L12.4 121 L6.4 129 L8.9 138 L4.8 145 L9.2 152 L7.2 162 L11.5 168 L6.2 175 L8.6 184 L5.8 192 L9 200 H18 Z' fill='url(%23g)'/%3E%3Cpath d='M9 0 L7.2 8 L10.5 14 L5.4 20 L8.5 28 L12.8 33 L6.8 39 L8.4 48 L4.2 55 L9.4 61 L7.6 70 L11.8 75 L6.2 82 L8.8 92 L5.1 99 L9.8 106 L7.1 115 L12.4 121 L6.4 129 L8.9 138 L4.8 145 L9.2 152 L7.2 162 L11.5 168 L6.2 175 L8.6 184 L5.8 192 L9 200' fill='none' stroke='${stroke}' stroke-opacity='${strokeOpacity}' stroke-width='1'/%3E%3C/svg%3E`;

  return (
    <div
      className="pointer-events-none absolute inset-y-0 -left-[16px] z-10 w-[18px] select-none"
      style={{
        backgroundImage: `url("${svgTile}")`,
        backgroundRepeat: 'repeat-y',
        backgroundSize: '18px 200px',
        filter: isNight
          ? 'drop-shadow(-4px 1px 6px rgba(0, 0, 0, 0.72))'
          : 'drop-shadow(-4px 1px 5px rgba(56, 32, 12, 0.34))',
      }}
      aria-hidden="true"
    />
  );
};

/**
 * 底部卷轴弹窗左右两侧的微妙做旧焦边暗晕（与顶部 3D 卷轴头衔接，去现代圆角框感）。
 */
export const ScrollAgedEdgeShading: React.FC<{ isNight: boolean }> = ({ isNight }) => (
  <>
    <div
      className="pointer-events-none absolute inset-y-0 left-0 w-3.5"
      style={{
        background: isNight
          ? 'linear-gradient(90deg, rgba(8,5,3,0.55) 0%, transparent 100%)'
          : 'linear-gradient(90deg, rgba(138,94,44,0.22) 0%, transparent 100%)',
      }}
      aria-hidden="true"
    />
    <div
      className="pointer-events-none absolute inset-y-0 right-0 w-3.5"
      style={{
        background: isNight
          ? 'linear-gradient(270deg, rgba(8,5,3,0.55) 0%, transparent 100%)'
          : 'linear-gradient(270deg, rgba(138,94,44,0.22) 0%, transparent 100%)',
      }}
      aria-hidden="true"
    />
  </>
);
