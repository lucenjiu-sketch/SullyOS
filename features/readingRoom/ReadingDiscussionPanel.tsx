import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { highlightSummary } from './highlight';
import { normalizeCollaborationVisibleText, parseCollaborationMarkdown } from '../collaboration/markdown';
import type { CollaborationInlineSpan } from '../collaboration/markdown';
import { parseCollaborationRichOutput, resolveCollaborationEmoji } from '../collaboration/richOutput';
import TokenImg from '../../components/os/TokenImg';
import type { Emoji, EmojiCategory } from '../../types';
import type { ReadingDiscussionMessage, ReadingMessageReference } from './types';
import type { ReadingTheme, ReadingThemeMode } from './theme';
import {
  BurnAshIcon,
  CaretDownRuneIcon,
  CloseRuneIcon,
  CollapseScrollIcon,
  CompassStarIcon,
  CornerFiligree,
  ExpandScrollIcon,
  MindStarIcon,
  QuillIcon,
  QuotesFiligreeIcon,
  SendWaxIcon,
  StopRuneIcon,
  WarningSigilIcon,
} from './GrimoireIcons';
import {
  ScrollAgedEdgeShading,
  ScrollRollerCap,
  TornParchmentBackdrop,
} from './ParchmentScrollPrimitives';
import './grimoire.css';

/**
 * 共读室 · 夹页手札讨论面板（复古信笺 / 批注手札风格）。
 *
 * ## 为什么是独立组件，不写进 ReadingView
 *
 * 阅读页的分页靠测量正文区的真实高度（见 `ReadingView.tsx` 顶部注释）。
 * 把面板做成阅读页布局里的一块，正文宽度就会跟着变，测量容器和正文
 * 不再一致——那正是 `b173df6f` 修过的那个病。
 *
 * 现在面板是**绝对定位盖在上面的一层**，和正文是兄弟节点：
 * 正文的宽度、字号、分页、当前页在面板开合时一个字节都不会变。
 * 久明确要求过「不要挤压原本读书的文字」，这是从结构上保证，不靠小心。
 *
 * ## 事件必须拦在这一层
 *
 * 阅读页在正文上挂了 touchstart / touchmove / touchend（翻页 + 长按划线）。
 * 面板盖在上面，里面的滑动和长按**绝不能冒泡过去**，否则在聊天记录里
 * 往上滑会翻页、按久一点会弹出划线小条。所以根节点上把这三个事件都停住。
 */

/** 半屏占多宽。久要的是「盖住右半边」，留一点让她看见底下还是正文。 */
const HALF_WIDTH = '58%';

/** 气泡上长按多久算长按。和阅读页正文那边一致，手感统一。 */
const BUBBLE_LONG_PRESS_MS = 400;
/** 长按期间允许的手指漂移。超过就认为她在滑聊天记录，不弹菜单。 */
const BUBBLE_LONG_PRESS_TOLERANCE = 12;

export interface ReadingDiscussionPanelProps {
  open: boolean;
  /** 角色名，显示在标题上。没选角色时面板不该被打开。 */
  charName: string;
  windowName: string;
  /** 当前主题那一套颜色。由阅读页算好传进来，面板不自己读 localStorage。 */
  theme: ReadingTheme;
  /** 当前日/夜模式（可选，默认按日间处理）。 */
  themeMode?: ReadingThemeMode;
  messages: ReadingDiscussionMessage[];
  /**
   * 输入框上方那块引用。
   *
   * 由外面持有（阅读页），**不是面板自己的 state**：面板关掉再打开、
   * 半屏切全屏都不该让它消失。久的要求是「引用内容不能因为打开面板、
   * 切换半屏和全屏而丢失」。
   */
  pendingQuote?: ReadingMessageReference;
  /** 正在等角色回话。这一轮的增量在 `streamingText` 里。 */
  sending: boolean;
  /** 流式增量。空串表示还没开口（显示羽毛笔轻摇书写动效）。 */
  streamingText: string;
  /** 上一轮失败的原因。**失败不删用户消息**，只在底部挂这条提示。 */
  errorText?: string;
  onClearQuote: () => void;
  onSend: (text: string, reference?: ReadingMessageReference) => void;
  onStop: () => void;
  onDismissError: () => void;
  /** 删一条消息（两边都能删；角色那条连心象一起删）。 */
  onDeleteMessage: (messageId: string) => void;
  /**
   * 把自己那条收回输入框重新编辑。
   *
   * 库里那条会被删掉，正文和引用回到输入区——久要的就是这个：
   * 「点编辑的话那条消息就回到输入框，同时对话框里那条消失。」
   */
  onEditMessage: (message: ReadingDiscussionMessage) => void;
  /**
   * 表情库。角色发 `[[SEND_EMOJI: 名字]]` 时靠它找到真图。
   *
   * 共读室允许表情包（久定的），所以这两份要传进来；
   * 空数组的话标签会显示成「表情包未找到」。
   */
  emojis: Emoji[];
  emojiCategories: EmojiCategory[];
  /**
   * 「收回来改」时要填进输入框的草稿。
   *
   * 由外面给：阅读页删掉那条消息、把引用放回待发送区，同时把正文从这里
   * 送进来。**每次都带一个新的 `token`**，面板靠它判断「这是一次新的回填」
   * ——不然同一句话改两次就只生效一次。
   */
  draftSeed?: { text: string; token: number };
  onClose: () => void;
}

/** 历史气泡里的引用卡片。只显示书名 / 章节 / 划线原文，没有前后文。 */
const QuoteCard: React.FC<{
  reference: ReadingMessageReference;
  tone: 'user' | 'assistant';
  theme: ReadingTheme;
  isNight: boolean;
}> = ({ reference, tone, theme, isNight }) => (
  <div
    className="mb-1.5 rounded-[4px] border-l-[2px] px-2 py-1.5"
    style={tone === 'user'
      ? { borderColor: 'rgba(240, 232, 216, 0.55)', backgroundColor: 'rgba(0, 0, 0, 0.14)' }
      : {
        borderColor: isNight ? 'rgba(206, 182, 136, 0.55)' : 'rgba(154, 134, 98, 0.55)',
        backgroundColor: isNight ? 'rgba(18, 23, 35, 0.55)' : 'rgba(235, 230, 220, 0.55)',
      }}
  >
    <p
      className="rr-serif mb-0.5 text-[9.5px]"
      style={{ color: tone === 'user' ? 'rgba(244, 238, 226, 0.80)' : theme.sheetMutedInk }}
    >
      《{reference.bookTitle}》· {reference.chapterTitle}
    </p>
    <p
      className="line-clamp-3 text-[11px] leading-relaxed"
      style={{ color: tone === 'user' ? 'rgba(255, 252, 246, 0.95)' : theme.sheetInk }}
    >
      {highlightSummary(reference.quote, 120)}
    </p>
  </div>
);

const InlineSpans: React.FC<{ spans: CollaborationInlineSpan[] }> = ({ spans }) => (
  <>
    {spans.map((span, index) => {
      const key = `${span.kind}-${index}`;
      if (span.kind === 'bold') return <strong key={key} className="font-semibold">{span.text}</strong>;
      if (span.kind === 'italic') return <em key={key}>{span.text}</em>;
      if (span.kind === 'code') {
        return <code key={key} className="rounded bg-black/8 px-1 py-0.5 font-mono text-[0.92em]">{span.text}</code>;
      }
      if (span.kind === 'link' && span.href && /^(https?:|mailto:)/i.test(span.href)) {
        return (
          <a key={key} href={span.href} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
            {span.text}
          </a>
        );
      }
      return <React.Fragment key={key}>{span.text}</React.Fragment>;
    })}
  </>
);

/** 角色回复的 Markdown。用户自己发的话不走这里（她写的就是原文）。 */
const MarkdownView: React.FC<{ content: string }> = ({ content }) => (
  <div className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-[12px] leading-relaxed">
    {parseCollaborationMarkdown(normalizeCollaborationVisibleText(content)).map((block, index) => {
      const key = `${block.type}-${index}`;
      if (block.type === 'blank') return <div key={key} className="h-2" aria-hidden />;
      if (block.type === 'divider') return <hr key={key} className="my-2.5 border-current/15" />;
      if (block.type === 'code' || block.type === 'svg') {
        return (
          <pre key={key} className="my-1.5 max-w-full overflow-x-auto rounded-lg bg-black/7 px-2 py-1.5 font-mono text-[11px] leading-5">
            <code>{block.text}</code>
          </pre>
        );
      }
      if (block.type === 'heading') {
        return (
          <div key={key} role="heading" aria-level={block.level} className="rr-serif mb-1 mt-0.5 text-[1.08em] font-semibold leading-snug">
            <InlineSpans spans={block.spans} />
          </div>
        );
      }
      if (block.type === 'bullet') {
        return (
          <div key={key} className="flex gap-1.5 pl-0.5">
            <span aria-hidden>•</span><span className="min-w-0"><InlineSpans spans={block.spans} /></span>
          </div>
        );
      }
      if (block.type === 'ordered') {
        return (
          <div key={key} className="flex gap-1.5 pl-0.5">
            <span className="tabular-nums opacity-65">{block.ordinal}.</span>
            <span className="min-w-0"><InlineSpans spans={block.spans} /></span>
          </div>
        );
      }
      if (block.type === 'check') {
        return (
          <div key={key} className="flex gap-1.5 pl-0.5">
            <span aria-hidden className="opacity-75">{block.checked ? '☒' : '☐'}</span>
            <span className="min-w-0"><InlineSpans spans={block.spans} /></span>
          </div>
        );
      }
      if (block.type === 'quote') {
        return (
          <blockquote key={key} className="my-1 border-l-2 border-current/20 pl-2 italic opacity-80">
            <InlineSpans spans={block.spans} />
          </blockquote>
        );
      }
      return <p key={key} className="whitespace-pre-wrap"><InlineSpans spans={block.spans} /></p>;
    })}
  </div>
);

/**
 * 角色发的表情包。
 *
 * 名字找不到对应的图就显示一个虚线框写明名字——**不要静默吞掉**，
 * 否则她会以为角色发了句空话。名字可能带分类前缀（「分类: 名字」），
 * `resolveCollaborationEmoji` 已经处理了这种写法。
 */
const EmojiCard: React.FC<{ name: string; emoji?: Emoji }> = ({ name, emoji }) => (
  emoji
    ? (
      <TokenImg
        value={emoji.url}
        alt={emoji.name}
        title={emoji.name}
        className="mt-1.5 max-h-28 max-w-28 object-contain"
      />
    )
    : (
      <div className="mt-1.5 rounded-lg border border-dashed border-current/20 px-2 py-1.5 text-[9px] opacity-55">
        表情包未找到：{name}
      </div>
    )
);

/** 思考链折叠块（心象星眸线性图标，去 Emoji）。默认收起——它是心象，不是说出口的话。 */
const ThinkingBlock: React.FC<{ chain: string; theme: ReadingTheme; isNight: boolean }> = ({
  chain,
  theme,
  isNight,
}) => {
  const [expanded, setExpanded] = useState(false);
  const text = chain.trim();
  if (!text) return null;
  const accent = isNight ? '#ceb688' : '#85704a';
  return (
    <div
      className="mb-1.5 overflow-hidden rounded-[4px] border"
      style={{
        borderColor: isNight ? 'rgba(148, 163, 194, 0.18)' : 'rgba(30, 34, 43, 0.11)',
        backgroundColor: isNight ? 'rgba(18, 23, 35, 0.50)' : 'rgba(235, 230, 220, 0.48)',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded(value => !value)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left"
      >
        <MindStarIcon size={12} style={{ color: accent }} />
        <span className="rr-serif flex-1 text-[9.5px] font-semibold tracking-wider" style={{ color: theme.sheetMutedInk }}>
          心象
        </span>
        <CaretDownRuneIcon
          size={10}
          className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
          style={{ color: theme.sheetFaintInk }}
        />
      </button>
      {expanded && (
        <div
          className="max-h-48 overflow-y-auto border-t px-2 py-1.5 text-[10px] leading-relaxed whitespace-pre-wrap"
          style={{ borderColor: theme.dividerSoft, color: theme.sheetInk }}
        >
          {text}
        </div>
      )}
    </div>
  );
};

const ReadingDiscussionPanel: React.FC<ReadingDiscussionPanelProps> = ({
  open,
  charName,
  windowName,
  theme,
  themeMode = 'day',
  messages,
  pendingQuote,
  sending,
  streamingText,
  errorText,
  onClearQuote,
  onSend,
  onStop,
  onDismissError,
  onDeleteMessage,
  onEditMessage,
  emojis,
  emojiCategories,
  draftSeed,
  onClose,
}) => {
  const [full, setFull] = useState(false);
  const [draft, setDraft] = useState('');
  /** 长按选中的那条消息。null = 没在选。 */
  const [actionMessage, setActionMessage] = useState<ReadingDiscussionMessage | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** 气泡长按的计时器和起点。滑动超过容差就取消——免得滑记录时误弹菜单。 */
  const longPressRef = useRef<{ timer: number | null; origin: { x: number; y: number } | null }>({
    timer: null,
    origin: null,
  });

  const isNight = themeMode === 'night';
  const goldHairline = isNight ? 'rgba(148, 163, 194, 0.16)' : 'rgba(30, 34, 43, 0.11)';
  const goldAccent = isNight ? '#ceb688' : '#85704a';
  const scrollBodyClass = isNight ? 'rr-scroll-body-night' : 'rr-scroll-body-day';
  const scrollBtnClass = isNight ? 'rr-scroll-btn-night' : 'rr-scroll-btn-day';
  const scrollBtnActiveClass = isNight ? 'rr-scroll-btn-active-night' : 'rr-scroll-btn-active-day';
  const assistantNoteClass = isNight ? 'rr-scroll-note-assistant-night' : 'rr-scroll-note-assistant-day';
  const userNoteClass = isNight ? 'rr-scroll-note-user-night' : 'rr-scroll-note-user-day';

  useEffect(() => () => {
    if (longPressRef.current.timer !== null) window.clearTimeout(longPressRef.current.timer);
  }, []);

  /** 面板一关就把菜单收掉，下次打开不该还浮着上次那个。 */
  useEffect(() => { if (!open) setActionMessage(null); }, [open]);

  /**
   * 「收回来改」时把原文填进输入框。
   *
   * 依赖 `token` 而不是 `text`：同一句话连着改两次，文本没变但 token 变了，
   * 这样第二次也能生效。
   */
  useEffect(() => {
    if (!draftSeed) return;
    setDraft(draftSeed.text);
  }, [draftSeed?.token]);

  /**
   * 滚到底。
   *
   * 流式期间 `streamingText` 每来一段都会触发，所以回复变长时视图会跟着走。
   * 引用变化时也滚一下：输入区变高了，不滚会挡住最后一条。
   */
  useEffect(() => {
    if (!open) return;
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages.length, open, pendingQuote, streamingText, errorText]);

  const canSend = useMemo(
    () => !sending && (Boolean(draft.trim()) || Boolean(pendingQuote)),
    [draft, pendingQuote, sending],
  );

  /**
   * 发送。
   *
   * 允许「只有引用、没写感想」——久说过她可以不写额外感想直接发引用。
   * 发完清掉草稿和引用，引用由外面清（它不是面板的 state）。
   */
  const handleSend = useCallback(() => {
    if (!canSend) return;
    onSend(draft.trim(), pendingQuote);
    setDraft('');
    onClearQuote();
  }, [canSend, draft, onClearQuote, onSend, pendingQuote]);

  /**
   * 把触摸事件停在面板里。
   *
   * 不能用 preventDefault：那会连带杀掉聊天记录区自己的滚动和输入框聚焦。
   * 只停传播，阅读页那三个 handler 就收不到了。
   */
  const stopTouch = useCallback((event: React.TouchEvent) => {
    event.stopPropagation();
  }, []);

  // ——— 气泡长按 ———
  const clearLongPress = useCallback(() => {
    if (longPressRef.current.timer !== null) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = null;
    }
  }, []);

  const handleBubbleTouchStart = useCallback((
    event: React.TouchEvent,
    message: ReadingDiscussionMessage,
  ) => {
    event.stopPropagation();
    clearLongPress();
    if (event.touches.length > 1) return;
    const touch = event.touches[0];
    longPressRef.current.origin = { x: touch.clientX, y: touch.clientY };
    longPressRef.current.timer = window.setTimeout(() => {
      longPressRef.current.timer = null;
      setActionMessage(message);
    }, BUBBLE_LONG_PRESS_MS);
  }, [clearLongPress]);

  const handleBubbleTouchMove = useCallback((event: React.TouchEvent) => {
    event.stopPropagation();
    const origin = longPressRef.current.origin;
    if (!origin || longPressRef.current.timer === null) return;
    const touch = event.touches[0];
    if (!touch) return;
    const drifted = Math.abs(touch.clientX - origin.x) > BUBBLE_LONG_PRESS_TOLERANCE
      || Math.abs(touch.clientY - origin.y) > BUBBLE_LONG_PRESS_TOLERANCE;
    if (drifted) clearLongPress();
  }, [clearLongPress]);

  const handleBubbleTouchEnd = useCallback((event: React.TouchEvent) => {
    event.stopPropagation();
    clearLongPress();
    longPressRef.current.origin = null;
  }, [clearLongPress]);

  return (
    <>
      {/* 柔和的背景压暗衬托层（纯视觉不拦截原正文触控语义） */}
      <div
        className="pointer-events-none absolute inset-0 z-30 transition-opacity duration-300"
        style={{
          opacity: open ? 1 : 0,
          background: isNight
            ? 'linear-gradient(90deg, rgba(6, 9, 18, 0.24) 0%, rgba(6, 9, 18, 0.50) 100%)'
            : 'linear-gradient(90deg, rgba(16, 20, 32, 0.08) 0%, rgba(16, 20, 32, 0.22) 100%)',
        }}
        aria-hidden="true"
      />

      {/* 从书页间滑出的素纸卷轴讨论面板 */}
      <div
        className={`absolute inset-y-0 right-0 z-40 flex flex-col overflow-visible ${full ? 'px-1' : ''}`}
        style={{
          width: full ? '100%' : HALF_WIDTH,
          backgroundColor: full ? (isNight ? '#111622' : '#ebe6dc') : 'transparent',
          transform: open ? 'translateX(0)' : 'translateX(calc(100% + 28px))',
          opacity: open ? 1 : 0,
          pointerEvents: open ? 'auto' : 'none',
          paddingTop: 'var(--safe-top)',
          paddingBottom: 'var(--safe-bottom)',
          transition: 'transform 340ms cubic-bezier(0.22, 1.16, 0.36, 1), width 280ms cubic-bezier(0.22, 1.1, 0.36, 1), opacity 220ms ease',
        }}
        onTouchStart={stopTouch}
        onTouchMove={stopTouch}
        onTouchEnd={stopTouch}
        onClick={event => event.stopPropagation()}
      >
        {/* 顶部素纸卷边（与纸面同色、无螺旋圈） */}
        <ScrollRollerCap
          position="top"
          isNight={isNight}
          compact
          flushRight={!full}
          leftOverhangPx={full ? 0 : 12}
        />

        {/* 卷轴纸身（两端微收进卷轴内，半屏左侧自然手撕毛边） */}
        <div className={`relative flex min-h-0 flex-1 flex-col overflow-visible ${full ? 'mx-[6px]' : ''}`}>
          <TornParchmentBackdrop isNight={isNight} tornLeft={!full} />

          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            {/* 夹页手札标题栏：谁、哪个窗口、半屏/全屏、关闭。 */}
            <div className="relative flex shrink-0 items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">
                  <CompassStarIcon size={9} className="shrink-0" style={{ color: goldAccent }} />
                  <span className="rr-serif block truncate text-[12.5px] font-bold tracking-wide" style={{ color: theme.sheetInk }}>
                    {charName}
                  </span>
                </span>
                <span className="block truncate text-[10px]" style={{ color: theme.sheetFaintInk }}>
                  {sending ? '正在执笔落墨…' : windowName}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setFull(previous => !previous)}
                className={`shrink-0 rounded-[4px] p-1.5 transition active:scale-90 ${scrollBtnClass}`}
                aria-label={full ? '收回半屏' : '展开全屏'}
              >
                {full ? <CollapseScrollIcon size={13} /> : <ExpandScrollIcon size={13} />}
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`shrink-0 rounded-[4px] p-1.5 transition active:scale-90 ${scrollBtnClass}`}
                aria-label="关闭讨论"
              >
                <CloseRuneIcon size={13} />
              </button>
              <div
                className="pointer-events-none absolute inset-x-2 bottom-0 h-[1px]"
                style={{
                  background: `linear-gradient(90deg, transparent, ${goldHairline} 14%, ${goldHairline} 86%, transparent)`,
                }}
              />
            </div>

        {/* 聊天记录。独立滚动区域。 */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-3 py-3">
          {messages.length === 0 && !sending ? (
            <div
              className="rounded-[4px] border border-dashed px-3 py-5 text-center"
              style={{ borderColor: goldHairline }}
            >
              <QuillIcon size={18} className="mx-auto mb-2 opacity-60" style={{ color: goldAccent }} />
              <p className="rr-serif text-[11px] leading-relaxed" style={{ color: theme.sheetMutedInk }}>
                这卷手札尚未落笔。在正文里长按划线，选「问{charName}」，
                划下的句子会夹在下方卷笺上。
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {messages.map(message => {
                // 角色那条要把 [[SEND_EMOJI]] 从正文里切出来单独渲染，
                // 否则标签会原样显示成一行字。用户自己写的话不解析。
                const rich = message.role === 'assistant'
                  ? parseCollaborationRichOutput(message.content)
                  : null;
                const isUser = message.role === 'user';
                return (
                  <div
                    key={message.id}
                    className={`rr-bubble-spring flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      onTouchStart={event => handleBubbleTouchStart(event, message)}
                      onTouchMove={handleBubbleTouchMove}
                      onTouchEnd={handleBubbleTouchEnd}
                      onTouchCancel={handleBubbleTouchEnd}
                      className={`max-w-[91%] select-none rounded-[4px] px-3 py-2 transition ${
                        isUser ? userNoteClass : assistantNoteClass
                      }`}
                      style={{
                        color: isUser ? undefined : theme.bubbleInk,
                        boxShadow: actionMessage?.id === message.id
                          ? `0 0 0 2px ${theme.focusRing}`
                          : undefined,
                      }}
                    >
                      {message.reference && (
                        <QuoteCard reference={message.reference} tone={message.role} theme={theme} isNight={isNight} />
                      )}
                      {message.thinkingChain && (
                        <ThinkingBlock chain={message.thinkingChain} theme={theme} isNight={isNight} />
                      )}
                      {message.role === 'assistant' ? (
                        <>
                          {rich!.text && <MarkdownView content={rich!.text} />}
                          {rich!.emojiNames.map((name, index) => (
                            <EmojiCard
                              key={`${name}-${index}`}
                              name={name}
                              emoji={resolveCollaborationEmoji(name, emojis, emojiCategories)}
                            />
                          ))}
                        </>
                      ) : (
                        message.content && (
                          <p className="whitespace-pre-wrap text-[12px] leading-relaxed">{message.content}</p>
                        )
                      )}
                    </div>
                  </div>
                );
              })}

              {/*
                这一轮正在来的回复：
                - 还没开口时：小羽毛笔轻摇书写 + 金色星尘闪烁微动效；
                - 流式文字到达时：正常渲染并切掉半截表情标签。
              */}
              {sending && (
                <div className="rr-bubble-spring flex justify-start">
                  <div
                    className={`max-w-[91%] rounded-[4px] px-3 py-2 ${assistantNoteClass}`}
                    style={{ color: theme.bubbleInk }}
                  >
                    {streamingText
                      ? (() => {
                        const rich = parseCollaborationRichOutput(streamingText);
                        return rich.text
                          ? <MarkdownView content={rich.text} />
                          : <span className="text-[11px]" style={{ color: theme.sheetFaintInk }}>（表情包）</span>;
                      })()
                      : (
                        <div className="flex items-center gap-2 py-0.5">
                          <span className="rr-quill-writing inline-flex" style={{ color: goldAccent }}>
                            <QuillIcon size={14} />
                          </span>
                          <span className="rr-serif text-[10.5px] tracking-wide" style={{ color: theme.sheetMutedInk }}>
                            执笔思索中
                          </span>
                          <span className="flex items-center gap-1" aria-hidden="true">
                            <span className="rr-stardust-dot rr-stardust-dot--1 h-1 w-1 rotate-45" style={{ backgroundColor: goldAccent }} />
                            <span className="rr-stardust-dot rr-stardust-dot--2 h-1.5 w-1.5 rotate-45" style={{ backgroundColor: goldAccent }} />
                            <span className="rr-stardust-dot rr-stardust-dot--3 h-1 w-1 rotate-45" style={{ backgroundColor: goldAccent }} />
                          </span>
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/*
          输入区固定在底部。
          `--keyboard-inset` 是项目里统一的键盘避让量（utils/iosStandalone.ts 设的），
          不加这一条键盘弹起来会把输入框压到屏幕外面。
        */}
        <div
          className="relative shrink-0 px-3 pt-2.5"
          style={{
            paddingBottom: 'calc(var(--keyboard-inset, 0px) + 8px)',
          }}
        >
          <div
            className="pointer-events-none absolute inset-x-2 top-0 h-[1px]"
            style={{
              background: `linear-gradient(90deg, transparent, ${goldHairline} 14%, ${goldHairline} 86%, transparent)`,
            }}
          />
          {/* 失败提示。用户那条消息还在上面，没有被删掉。 */}
          {errorText && (
            <div
              className="rr-bubble-spring mb-2 flex items-start gap-1.5 rounded-[4px] px-2.5 py-2"
              style={{ backgroundColor: theme.errorBg, boxShadow: `0 0 0 1px ${theme.errorRing}` }}
            >
              <WarningSigilIcon size={13} className="mt-0.5 shrink-0" style={{ color: theme.errorInk }} />
              <span className="min-w-0 flex-1 text-[10px] leading-relaxed" style={{ color: theme.errorInk }}>
                {errorText}
                <span className="mt-0.5 block" style={{ color: theme.errorFaintInk }}>你刚才那条已经存下来了，没有丢。</span>
              </span>
              <button
                type="button"
                onClick={onDismissError}
                className="shrink-0 rounded-[4px] p-1 transition active:scale-90"
                style={{ backgroundColor: theme.errorRing }}
                aria-label="收起这条提示"
              >
                <CloseRuneIcon size={11} style={{ color: theme.errorInk }} />
              </button>
            </div>
          )}

          {/* 待发送的引用，在输入框**上方**。久定的顺序：先引用，再写感想。 */}
          {pendingQuote && (
            <div
              className="rr-bubble-spring mb-2 flex items-start gap-2 rounded-[4px] border-l-[2px] px-2.5 py-2"
              style={{
                backgroundColor: isNight ? 'rgba(30, 38, 56, 0.68)' : 'rgba(235, 230, 220, 0.65)',
                borderLeftColor: goldAccent,
                boxShadow: `inset 0 0 0 1px ${goldHairline}`,
              }}
            >
              <QuotesFiligreeIcon size={13} className="mt-0.5 shrink-0" style={{ color: goldAccent }} />
              <span className="min-w-0 flex-1">
                <span className="rr-serif block truncate text-[9.5px]" style={{ color: theme.sheetMutedInk }}>
                  《{pendingQuote.bookTitle}》· {pendingQuote.chapterTitle}
                </span>
                <span className="mt-0.5 block line-clamp-3 text-[11px] leading-relaxed" style={{ color: theme.sheetInk }}>
                  {highlightSummary(pendingQuote.quote, 140)}
                </span>
              </span>
              <button
                type="button"
                onClick={onClearQuote}
                className="shrink-0 rounded-[4px] p-1 transition active:scale-90"
                style={{
                  backgroundColor: isNight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(30, 34, 43, 0.08)',
                }}
                aria-label="去掉这段引用"
              >
                <CloseRuneIcon size={11} style={{ color: theme.sheetMutedInk }} />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={event => setDraft(event.target.value)}
              rows={2}
              placeholder={pendingQuote ? '写下感想，或直接寄出这段摘录' : `提笔与${charName}共议…`}
              className="max-h-28 min-h-[44px] flex-1 resize-none rounded-[4px] px-2.5 py-2 text-[12px] leading-relaxed outline-none"
              style={{
                backgroundColor: isNight ? 'rgba(18, 23, 35, 0.72)' : 'rgba(255, 255, 253, 0.68)',
                color: theme.inputInk,
                boxShadow: `0 0 0 1px ${goldHairline}`,
              }}
            />
            {sending ? (
              <button
                type="button"
                onClick={onStop}
                className="mb-0.5 shrink-0 rounded-[4px] border p-2.5 transition active:scale-90"
                style={{
                  backgroundColor: theme.dangerBg,
                  color: theme.dangerInk,
                  borderColor: isNight ? 'rgba(248, 113, 113, 0.28)' : 'rgba(185, 28, 28, 0.22)',
                }}
                aria-label="停止生成"
              >
                <StopRuneIcon size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={!canSend}
                className="mb-0.5 shrink-0 rounded-[4px] bg-[#78262c] p-2.5 text-[#f6f2ea] transition active:scale-90 disabled:opacity-35"
                aria-label="发送"
              >
                <SendWaxIcon size={14} />
              </button>
            )}
          </div>
        </div>
          </div>
        </div>

        {/* 底部素纸卷边收口 */}
        <ScrollRollerCap
          position="bottom"
          isNight={isNight}
          compact
          flushRight={!full}
          leftOverhangPx={full ? 0 : 12}
        />

        {/*
          长按某条消息后的操作菜单（同款素纸卷边）。
          自己那条可以收回来重编辑；角色那条只能删（它说过的话没法替它改）。
        */}
        {actionMessage && (
          <div className="absolute inset-0 z-50" onClick={() => setActionMessage(null)}>
            <div className="absolute inset-0 bg-[#060912]/42 backdrop-blur-[1px]" />
            <div
              className="rr-sheet-spring absolute bottom-0 left-0 right-0 px-1"
              onClick={event => event.stopPropagation()}
            >
              <ScrollRollerCap position="top" isNight={isNight} compact />
              <div
                className={`relative mx-[6px] -mt-[2px] overflow-hidden border-x px-3.5 pt-4 shadow-[0_-8px_24px_rgba(8,12,24,0.22)] ${scrollBodyClass}`}
                style={{
                  paddingBottom: 'calc(var(--safe-bottom) + 12px)',
                  borderColor: goldHairline,
                }}
              >
                <ScrollAgedEdgeShading isNight={isNight} />
                <div
                  className="pointer-events-none absolute inset-[6px] rounded-[2px] border"
                  style={{ bottom: 'calc(var(--safe-bottom) + 6px)', borderColor: goldHairline }}
                />
                <CornerFiligree corner="tl" size={10} className="pointer-events-none absolute left-2 top-2 opacity-45" style={{ color: goldAccent }} />
                <CornerFiligree corner="tr" size={10} className="pointer-events-none absolute right-2 top-2 opacity-45" style={{ color: goldAccent }} />

                <p className="rr-serif relative z-10 mb-1 text-[10.5px]" style={{ color: theme.sheetMutedInk }}>
                  {actionMessage.role === 'user' ? '你落笔的这条' : `${charName}落笔的这条`}
                </p>
                <p className="relative z-10 mb-3 line-clamp-2 text-[11.5px] leading-relaxed" style={{ color: theme.sheetInk }}>
                  {actionMessage.content.replace(/\s+/g, ' ').trim()
                    || (actionMessage.reference ? `［引用］${actionMessage.reference.quote}` : '（空消息）')}
                </p>

                {actionMessage.role === 'user' && (
                  <button
                    type="button"
                    onClick={() => { onEditMessage(actionMessage); setActionMessage(null); }}
                    className={`rr-serif relative z-10 mb-2 flex w-full items-center justify-center gap-1.5 rounded-[4px] py-2.5 text-[13px] font-medium transition active:scale-95 ${scrollBtnActiveClass}`}
                  >
                    <QuillIcon size={14} /> 收回来改
                  </button>
                )}

                <div className="relative z-10 flex gap-2">
                  <button
                    type="button"
                    onClick={() => { onDeleteMessage(actionMessage.id); setActionMessage(null); }}
                    className="rr-serif flex flex-1 items-center justify-center gap-1.5 rounded-[4px] border py-2.5 text-[13px] transition active:scale-95"
                    style={{
                      backgroundColor: isNight ? 'rgba(116, 30, 24, 0.45)' : 'rgba(180, 48, 36, 0.1)',
                      color: theme.dangerInk,
                      borderColor: isNight ? 'rgba(220, 110, 96, 0.35)' : 'rgba(166, 46, 34, 0.32)',
                    }}
                  >
                    <BurnAshIcon size={14} />
                    {actionMessage.role === 'assistant' && actionMessage.thinkingChain ? '删掉（连心象）' : '删掉这条'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionMessage(null)}
                    className={`rr-serif rounded-[4px] px-4 py-2.5 text-[13px] transition active:scale-95 ${scrollBtnClass}`}
                  >
                    取消
                  </button>
                </div>

                <p className="relative z-10 mt-2 px-0.5 text-[9.5px] leading-relaxed" style={{ color: theme.sheetFaintInk }}>
                  删掉之后，下一轮发给{charName}的历史里也不会再有这条。
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default ReadingDiscussionPanel;
