import React from 'react';

interface ScrollRollerCapProps {
  position: 'top' | 'bottom';
  isNight: boolean;
  /** 紧凑模式用于窄边抽屉或底部收口 */
  compact?: boolean;
  /** 贴着屏幕右侧的半屏/侧边抽屉：右侧顺延贴边不留外探圆角 */
  flushRight?: boolean;
  /** 向左超出容器本体的像素数（让卷轴微幅探出左撕纸毛边，使用内联 style 避开 Tailwind 运行时类名覆盖顺序） */
  leftOverhangPx?: number;
  className?: string;
}

/**
 * 纸卷轴卷边（哑光素纸自然卷曲质感，彻底消除「塑料圆杆」和圆润胶囊端头）。
 *
 * 正对横向展开的卷轴时，看不到左右侧面的螺旋截面，而是平直略带纸厚感的剪裁纸端：
 * - 用极微小的方正圆角（2px）替代大圆弧胶囊端头，告别塑料圆棍感；
 * - 去掉顶部刺眼的纯白光滑高光，改为哑光棉纸的柔和明暗过渡 + 细微纸纤纹理；
 * - 卷曲底缘加一道纤细的纸页卷折暗线和投射在纸身内的自然柔影，两端微探出纸边即可。
 */
export const ScrollRollerCap: React.FC<ScrollRollerCapProps> = ({
  position,
  isNight,
  compact = false,
  flushRight = false,
  leftOverhangPx = 0,
  className = '',
}) => {
  const height = compact ? 11 : 13;
  const isTop = position === 'top';
  const endRadius = 2.5;

  // 哑光素纸的自然卷曲弧度：无镜面高光、低反差纸面漫反射，与下方纸身同色系一体成型
  const cylinderBg = isNight
    ? isTop
      ? 'linear-gradient(180deg, #101521 0%, #192031 28%, #20283c 54%, #181f2f 82%, #111623 100%)'
      : 'linear-gradient(180deg, #101521 0%, #171e2d 22%, #20283c 52%, #1b2234 78%, #111623 100%)'
    : isTop
      ? 'linear-gradient(180deg, #d7d0c1 0%, #eae4d6 26%, #f2ede2 52%, #e8e1d2 80%, #d4ccb9 100%)'
      : 'linear-gradient(180deg, #d2cab8 0%, #e5dfd0 24%, #f1ece0 54%, #eae4d6 80%, #d6cebe 100%)';

  // 哑光纸卷折边线：顶部/底部极细的纸张翻折边缘感，不用刺眼白高光
  const cylinderShadow = isNight
    ? isTop
      ? '0 2px 5px rgba(2, 5, 12, 0.36), inset 0 1px 0 rgba(206, 182, 136, 0.12), inset 0 -1px 0 rgba(4, 7, 14, 0.48)'
      : '0 -2px 5px rgba(2, 5, 12, 0.34), inset 0 1px 0 rgba(4, 7, 14, 0.42), inset 0 -1px 0 rgba(206, 182, 136, 0.12)'
    : isTop
      ? '0 1.5px 4px rgba(32, 28, 22, 0.10), inset 0 1px 0 rgba(164, 146, 114, 0.22), inset 0 -1px 0 rgba(112, 96, 70, 0.26)'
      : '0 -1.5px 4px rgba(32, 28, 22, 0.09), inset 0 1px 0 rgba(112, 96, 70, 0.22), inset 0 -1px 0 rgba(164, 146, 114, 0.22)';

  // 纸端剪裁边微暗收口（表现多叠纸层的自然端边厚度）
  const endFadeBg = isNight
    ? flushRight
      ? 'linear-gradient(90deg, rgba(6, 9, 16, 0.32) 0%, rgba(6, 9, 16, 0.08) 5px, transparent 12px)'
      : 'linear-gradient(90deg, rgba(6, 9, 16, 0.32) 0%, rgba(6, 9, 16, 0.08) 5px, transparent 12px, transparent calc(100% - 12px), rgba(6, 9, 16, 0.08) calc(100% - 5px), rgba(6, 9, 16, 0.32) 100%)'
    : flushRight
      ? 'linear-gradient(90deg, rgba(96, 82, 58, 0.18) 0%, rgba(96, 82, 58, 0.05) 5px, transparent 12px)'
      : 'linear-gradient(90deg, rgba(96, 82, 58, 0.18) 0%, rgba(96, 82, 58, 0.05) 5px, transparent 12px, transparent calc(100% - 12px), rgba(96, 82, 58, 0.05) calc(100% - 5px), rgba(96, 82, 58, 0.18) 100%)';

  const endTrimBorder = isNight ? '1px solid rgba(206, 182, 136, 0.18)' : '1px solid rgba(142, 122, 86, 0.28)';

  // 卷曲处下方投射在纸身宽度内的自然柔和落影（不戳出两端探边）
  const shadowInsetLeft = 6;
  const shadowInsetRight = flushRight ? 0 : 6;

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
      {/* 卷曲下方/上方投向纸面的柔和自然折痕落影，使纸卷与纸身宛若同一张纸自然卷起 */}
      <div
        className="pointer-events-none absolute z-0 h-[12px]"
        style={{
          left: shadowInsetLeft,
          right: shadowInsetRight,
          ...(isTop ? { top: 'calc(100% - 1px)' } : { bottom: 'calc(100% - 1px)' }),
          background: isTop
            ? isNight
              ? 'linear-gradient(180deg, rgba(4, 7, 14, 0.44) 0%, rgba(4, 7, 14, 0.18) 38%, rgba(4, 7, 14, 0.04) 74%, transparent 100%)'
              : 'linear-gradient(180deg, rgba(64, 54, 38, 0.16) 0%, rgba(64, 54, 38, 0.07) 36%, rgba(64, 54, 38, 0.018) 72%, transparent 100%)'
            : isNight
              ? 'linear-gradient(0deg, rgba(4, 7, 14, 0.38) 0%, rgba(4, 7, 14, 0.14) 38%, rgba(4, 7, 14, 0.03) 74%, transparent 100%)'
              : 'linear-gradient(0deg, rgba(64, 54, 38, 0.14) 0%, rgba(64, 54, 38, 0.055) 36%, rgba(64, 54, 38, 0.014) 72%, transparent 100%)',
        }}
      />

      {/* 与下方纸面同色系的自然卷曲纸边（微方正纸端、哑光棉纸肌理、无螺旋圈） */}
      <div
        className="relative z-10 h-full w-full overflow-hidden"
        style={{
          borderTopLeftRadius: endRadius,
          borderBottomLeftRadius: endRadius,
          borderTopRightRadius: flushRight ? 0 : endRadius,
          borderBottomRightRadius: flushRight ? 0 : endRadius,
          borderLeft: endTrimBorder,
          borderRight: flushRight ? undefined : endTrimBorder,
          background: cylinderBg,
          boxShadow: cylinderShadow,
        }}
      >
        {/* 细微棉纸纤维与纸层微纹 */}
        <div
          className={`pointer-events-none absolute inset-0 ${
            isNight ? 'rr-scroll-roll-grain-night' : 'rr-scroll-roll-grain-day'
          }`}
        />
        {/* 纸卷端边微暗收口 */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: endFadeBg }}
        />
        {/* 贴近纸身的极细内折卷缝线，强化“纸张向内卷起”的结构感 */}
        <div
          className="pointer-events-none absolute inset-x-1 h-[1px]"
          style={{
            ...(isTop ? { bottom: 2 } : { top: 2 }),
            background: isNight
              ? 'linear-gradient(90deg, transparent, rgba(206, 182, 136, 0.12) 15%, rgba(206, 182, 136, 0.12) 85%, transparent)'
              : 'linear-gradient(90deg, transparent, rgba(124, 104, 72, 0.18) 15%, rgba(124, 104, 72, 0.18) 85%, transparent)',
          }}
        />
      </div>
    </div>
  );
};

// 320px 周期无缝衔接的手工毛边轮廓（轻柔有机起伏）
const DECKLED_LEFT_PATH =
  'M5.0 0 L4.4 10 L5.3 21 L4.6 33 L3.8 44 L4.7 56 L7.3 62 L5.3 69 L4.5 82 L3.6 96 L4.9 109 L5.7 122 L4.4 136 L3.9 148 L6.7 155 L8.0 160 L5.1 167 L4.2 182 L5.1 198 L4.0 214 L5.4 229 L4.3 244 L7.1 252 L5.0 260 L4.1 275 L5.5 290 L4.4 306 L5.0 320';

const DECKLED_LEFT_MASK_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='320' viewBox='0 0 16 320'%3E%3Cpath d='${encodeURIComponent(`${DECKLED_LEFT_PATH} H16 V0 Z`)}' fill='%23000'/%3E%3C/svg%3E")`;

const buildDeckledRimStrokeSvg = (isNight: boolean): string => {
  const stroke = isNight ? '%238a98b8' : '%238b857a';
  const opacity = isNight ? '0.24' : '0.28';
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='320' viewBox='0 0 16 320'%3E%3Cpath d='${encodeURIComponent(DECKLED_LEFT_PATH)}' fill='none' stroke='${stroke}' stroke-opacity='${opacity}' stroke-width='0.85' stroke-linejoin='round'/%3E%3C/svg%3E")`;
};

interface TornParchmentBackdropProps {
  isNight: boolean;
  /** 半屏 / 侧边抽屉开启左侧自然手撕毛边；全屏时退回规整纸边 */
  tornLeft?: boolean;
}

/**
 * 整张连续的素纸长卷底纸层（置于滚动内容背后，不随消息滚动重绘阴影）。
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

  // 两层遮罩无缝并集：左侧 16px 走手撕轮廓，右侧从 x=13px 起铺满实心（3px 重叠，任意屏幕倍率零白缝）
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
          ? 'drop-shadow(-4px 1px 8px rgba(2, 5, 12, 0.56))'
          : 'drop-shadow(-3px 1px 6px rgba(20, 26, 40, 0.16))',
      }}
      aria-hidden="true"
    >
      <div
        className={`relative h-full w-full ${scrollBodyClass}`}
        style={maskStyle}
      >
        {/* 左侧随毛边裁切的极淡纸边阴影（去泛黄焦边） */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-5"
          style={{
            background: isNight
              ? 'linear-gradient(90deg, rgba(6, 9, 16, 0.36) 0%, rgba(6, 9, 16, 0.12) 52%, transparent 100%)'
              : 'linear-gradient(90deg, rgba(36, 42, 56, 0.08) 0%, rgba(36, 42, 56, 0.025) 54%, transparent 100%)',
          }}
        />
        {/* 极淡纸纤维撕口边线 */}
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
 * 底部卷轴弹窗 / 全屏长卷左右两侧的极轻纸边微影（克制收边，去焦黄边晕）。
 */
export const ScrollAgedEdgeShading: React.FC<{ isNight: boolean }> = ({ isNight }) => (
  <>
    <div
      className="pointer-events-none absolute inset-y-0 left-0 w-3.5"
      style={{
        background: isNight
          ? 'linear-gradient(90deg, rgba(6, 9, 16, 0.36) 0%, rgba(6, 9, 16, 0.10) 55%, transparent 100%)'
          : 'linear-gradient(90deg, rgba(36, 42, 56, 0.07) 0%, rgba(36, 42, 56, 0.02) 55%, transparent 100%)',
      }}
      aria-hidden="true"
    />
    <div
      className="pointer-events-none absolute inset-y-0 right-0 w-3.5"
      style={{
        background: isNight
          ? 'linear-gradient(270deg, rgba(6, 9, 16, 0.36) 0%, rgba(6, 9, 16, 0.10) 55%, transparent 100%)'
          : 'linear-gradient(270deg, rgba(36, 42, 56, 0.07) 0%, rgba(36, 42, 56, 0.02) 55%, transparent 100%)',
      }}
      aria-hidden="true"
    />
  </>
);
