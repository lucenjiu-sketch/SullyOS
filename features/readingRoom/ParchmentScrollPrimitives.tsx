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
 * 纸卷轴卷边（克制素纸古典风，遵循真实正面透视）。
 *
 * 正对一根横向展开的卷轴时，只能看到卷起的纸张表面，不会同时看见左右两个侧截面，
 * 因此彻底去掉两端「螺旋截面」装饰，改用与下方纸面一致的哑光素纸色 + 极柔和的纵向渐变
 * 表现纸张卷曲的弧度，在卷曲下方投射一道自然折痕柔影，两端仅微微伸出纸张边缘即可。
 */
export const ScrollRollerCap: React.FC<ScrollRollerCapProps> = ({
  position,
  isNight,
  compact = false,
  flushRight = false,
  leftOverhangPx = 0,
  className = '',
}) => {
  const height = compact ? 14 : 17;
  const isTop = position === 'top';
  const radius = Math.round(height / 2);

  // 哑光素纸的自然卷曲弧度：与下方纸张同色系，柔和纵向明暗过渡，绝无金属管反光
  const cylinderBg = isNight
    ? isTop
      ? 'linear-gradient(180deg, #131824 0%, #1d2434 24%, #252d40 48%, #1e2536 74%, #151a27 94%, #10141f 100%)'
      : 'linear-gradient(180deg, #111622 0%, #1a2130 22%, #232b3d 54%, #252e41 74%, #1a2130 92%, #131824 100%)'
    : isTop
      ? 'linear-gradient(180deg, #ded9ce 0%, #ece8df 22%, #f8f6f0 46%, #f0ece3 74%, #e2ddd2 93%, #d5cfc3 100%)'
      : 'linear-gradient(180deg, #d7d2c6 0%, #e7e3d8 22%, #f4f1e9 54%, #f8f6f0 74%, #e9e5dc 92%, #dbd6ca 100%)';

  const cylinderShadow = isNight
    ? '0 2px 6px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(214, 224, 244, 0.08), inset 0 -1px 0 rgba(0, 0, 0, 0.34)'
    : '0 2px 5px rgba(24, 30, 44, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.65), inset 0 -1px 0 rgba(36, 42, 56, 0.14)';

  // 纸卷两端极轻的收边微暗，提示纸卷厚度而不画硬截面
  const endFadeBg = isNight
    ? flushRight
      ? 'linear-gradient(90deg, rgba(6, 9, 16, 0.30) 0%, transparent 14px)'
      : 'linear-gradient(90deg, rgba(6, 9, 16, 0.30) 0%, transparent 14px, transparent calc(100% - 14px), rgba(6, 9, 16, 0.30) 100%)'
    : flushRight
      ? 'linear-gradient(90deg, rgba(40, 46, 60, 0.10) 0%, transparent 14px)'
      : 'linear-gradient(90deg, rgba(40, 46, 60, 0.10) 0%, transparent 14px, transparent calc(100% - 14px), rgba(40, 46, 60, 0.10) 100%)';

  // 卷曲处下方投射在纸身宽度内的自然柔和落影（不戳出两端探边）
  const shadowInsetLeft = 8;
  const shadowInsetRight = flushRight ? 0 : 8;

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
      {/* 卷曲下方/上方投向纸面的柔和自然落影，使纸卷与纸身宛若一体 */}
      <div
        className="pointer-events-none absolute z-0 h-[11px]"
        style={{
          left: shadowInsetLeft,
          right: shadowInsetRight,
          ...(isTop ? { top: 'calc(100% - 2px)' } : { bottom: 'calc(100% - 2px)' }),
          background: isTop
            ? isNight
              ? 'linear-gradient(180deg, rgba(4, 7, 14, 0.42) 0%, rgba(4, 7, 14, 0.16) 44%, rgba(4, 7, 14, 0.03) 78%, transparent 100%)'
              : 'linear-gradient(180deg, rgba(24, 30, 44, 0.15) 0%, rgba(24, 30, 44, 0.06) 44%, rgba(24, 30, 44, 0.015) 78%, transparent 100%)'
            : isNight
              ? 'linear-gradient(0deg, rgba(4, 7, 14, 0.36) 0%, rgba(4, 7, 14, 0.14) 44%, rgba(4, 7, 14, 0.025) 78%, transparent 100%)'
              : 'linear-gradient(0deg, rgba(24, 30, 44, 0.13) 0%, rgba(24, 30, 44, 0.05) 44%, rgba(24, 30, 44, 0.012) 78%, transparent 100%)',
        }}
      />

      {/* 与下方纸面同色系的柔和卷曲纸筒（两端微探、无螺旋截面） */}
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
        {/* 细微中性棉纸肌理 */}
        <div
          className={`pointer-events-none absolute inset-0 ${
            isNight ? 'rr-scroll-roll-grain-night' : 'rr-scroll-roll-grain-day'
          }`}
        />
        {/* 卷端柔和收口微暗 */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: endFadeBg }}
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
