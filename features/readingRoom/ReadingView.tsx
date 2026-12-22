import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { chapterIndexAtOffset, pageAtOffset, progressPercent } from './paginate';
import { paginateBlock, pageIndexForOffset, READING_BLOCK_SIZE } from './measure';
import { READING_PARAGRAPH_GAP_EM, splitParagraphs, verticalChapterRange } from './layout';
import {
  DEFAULT_HIGHLIGHT_COLOR,
  describeCaret,
  highlightDisplayText,
  highlightSummary,
  IDLE_HIGHLIGHT_SELECTION,
  isHighlightTruncated,
  normalizeHighlightRange,
  nudgeOffset,
  READING_HIGHLIGHT_COLOR_NAMES,
  READING_HIGHLIGHT_COLORS,
  resolveHighlightColor,
  splitByHighlights,
  type HighlightSelectionState,
} from './highlight';
// sentenceRangeAt 没在这里用：它是「偏移解析完全不准」时的退路
// （长按直接选整句），留在 caret.ts 里备用，有测试锁着。
import { OFFSET_ATTRIBUTE, resolveOffsetAtPoint } from './caret';
import { resolveReadingTheme, type ReadingThemeMode } from './theme';
import {
  AstrolabeBackIcon,
  BurnAshIcon,
  CheckRuneIcon,
  CompassStarIcon,
  CornerFiligree,
  FlipHorizIcon,
  FlipVertIcon,
  InkBrushIcon,
  MarginNoteIcon,
  MinusRuneIcon,
  MoonRuneIcon,
  PageTurnChevron,
  PlusRuneIcon,
  StarOrbitDivider,
  SunRuneIcon,
  TocScrollIcon,
} from './GrimoireIcons';
import {
  ScrollAgedEdgeShading,
  ScrollRollerCap,
  TornParchmentBackdrop,
} from './ParchmentScrollPrimitives';
import ReadingDiscussionPanel from './ReadingDiscussionPanel';
import type { ReadingBook, ReadingDiscussionMessage, ReadingHighlight, ReadingMessageReference } from './types';
import type { Emoji, EmojiCategory } from '../../types';
import './grimoire.css';

/**
 * 沉浸式阅读视图。
 *
 * 上下各有一条固定的留白带（上面放很淡的章节名，下面留空），正文只占中间那块。
 *
 * 左右滑模式：每页**刚好一屏**，用隐藏容器真实测量出这一屏装得下多少字
 * （见 measure.ts）。整页不可滚动——需要上下滚才能看完一页，说明分页错了。
 * 竖滑模式：连续滚动，只渲染当前章前后几章。
 *
 * 唤出菜单的手势按模式分开，避免和翻页手势抢：
 * - 左右滑模式：左右滑翻页，**往下滑**唤菜单
 * - 竖滑模式：上下滚动阅读，**往右滑**唤菜单
 *
 * ## 为什么正文区必须是独立的一层（别把留白改回 padding）
 *
 * 测量的依据是正文区的 `clientHeight`，而 `clientHeight` **包含 padding**。
 * 曾经上下留白是用 padding 写在同一个元素上的，于是量出来的高度比真正能
 * 排字的区域多了上下两条留白，每页多塞进约两行——露在屏幕外，底下那行只剩一半。
 * 现在留白是 flex 的兄弟节点，正文区自己没有纵向 padding，量到的就是真实可排区域。
 *
 * ## 测量容器必须和正文排得一模一样
 *
 * 正文是按段落渲染的（每段之间有间距），所以测量时也要按段落建 DOM，
 * 不能图省事塞一整串纯文本——那样量出的高度偏小，同样会多塞。
 * 两边共用 `textStyle` 和 `READING_PARAGRAPH_GAP_EM`，改一处记得对齐另一处。
 */

export type ReadingFlipMode = 'horizontal' | 'vertical';

/**
 * 可选字号（px）。
 *
 * 小字区间按 1px 细分、大字按 2px 跳：13–18 这一段每一级的观感差别很明显，
 * 到 20 以上再 1px 一级就几乎看不出来，档位只会变多不会变好用。
 *
 * **最小值从 16 下探到 13** 是久的要求（16 对她还是偏大）。
 * 改这个数组要注意：`ReadingRoomApp` 里读 localStorage 时会校验存的值
 * 在不在这个数组里，不在就退回默认 20。所以**只加不删**是安全的，
 * 删掉某一档会让正用着那一档的人被重置回 20。
 */
export const READING_FONT_SIZES = [13, 14, 15, 16, 17, 18, 20, 22, 24, 26] as const;

interface ReadingViewProps {
  book: ReadingBook;
  content: string;
  initialOffset: number;
  fontSize: number;
  flipMode: ReadingFlipMode;
  /** 日间 / 夜间。手动切，不跟系统深色模式（久定的）。 */
  themeMode: ReadingThemeMode;
  /** 这本书已有的划线。全局共用，不分角色。 */
  highlights: ReadingHighlight[];
  /**
   * 当前选的共读对象和窗口。两个都有才说得上话。
   * 任一为空时右侧小把手仍然在，点了给提示（久要的「不能静默失败」）。
   */
  discussionCharName?: string;
  discussionWindowName?: string;
  /** 当前窗口的讨论消息。由 App 负责读库，这里只显示。 */
  discussionMessages: ReadingDiscussionMessage[];
  /** 正在等角色回话。 */
  discussionSending: boolean;
  /** 这一轮的流式增量。 */
  discussionStreaming: string;
  /** 上一轮失败的原因。 */
  discussionError?: string;
  onChangeFontSize: (size: number) => void;
  onChangeFlipMode: (mode: ReadingFlipMode) => void;
  onChangeThemeMode: (mode: ReadingThemeMode) => void;
  onOffsetChange: (offset: number) => void;
  onCreateHighlight: (range: { startOffset: number; endOffset: number; text: string; color: string }) => void;
  onDeleteHighlight: (highlightId: string) => void;
  /** 改一条已有划线的颜色。不用删了重划（久的要求）。 */
  onRecolorHighlight: (highlightId: string, color: string) => void;
  /**
   * 发一条讨论消息。
   *
   * `range` 是划线在全文里的位置，App 用它现取前后文（`buildHighlightContext`）。
   * **前后文不经过这里也不进库**，只属于那一轮请求。
   */
  onSendDiscussion: (
    text: string,
    reference?: ReadingMessageReference,
    range?: { startOffset: number; endOffset: number },
  ) => void;
  onStopDiscussion: () => void;
  onDismissDiscussionError: () => void;
  /** 删一条讨论消息。 */
  onDeleteDiscussionMessage: (messageId: string) => void;
  /** 表情库。角色发表情时面板要靠它找到真图。 */
  discussionEmojis: Emoji[];
  discussionEmojiCategories: EmojiCategory[];
  onExit: () => void;
}

/** 滑动多远算一次手势。太小会被手抖触发，太大会觉得滑不动。 */
const SWIPE_THRESHOLD = 45;
/** 翻页动画时长，与下面 inline transition 一致。 */
const FLIP_ANIMATION_MS = 170;

/** 长按多久算「按住」而不是点一下。久反馈太久或太灵敏的话，调这个值。 */
const LONG_PRESS_MS = 400;
/** 长按期间允许的手指漂移。超过就认为用户在滑动，不触发长按。 */
const LONG_PRESS_TOLERANCE = 12;

/** 上下两条固定留白带的高度（px，不含安全区）。正文永远落在它们中间。 */
const TOP_BAND_HEIGHT = 30;
const BOTTOM_BAND_HEIGHT = 26;
/** 正文左右留白。测量容器必须用同一个值，否则每行字数不一样。 */
const SIDE_PADDING = 22;

/**
 * 把 [start, end) 这段正文按段落写进试排容器。
 *
 * 和真实正文的渲染必须一一对应：同样按 `splitParagraphs` 切段、
 * 同样的段间距、同样顶格不缩进。只要两边排得不一样，量出的容量就是错的。
 */
const renderParagraphsInto = (
  host: HTMLElement,
  content: string,
  start: number,
  end: number,
): void => {
  const nodes = splitParagraphs(content, start, end).map((paragraph, index) => {
    const node = document.createElement('p');
    node.textContent = paragraph.text;
    node.style.margin = '0';
    if (index > 0) node.style.marginTop = `${READING_PARAGRAPH_GAP_EM}em`;
    return node;
  });
  host.replaceChildren(...nodes);
};

/**
 * 将已存储的 4 种标准划线色映射为「半透明古董水彩 / 墨迹笔触」双层渐变：
 * - 上下边缘柔和淡出，不生硬切字；
 * - 左右略带颜料浓淡变化，配合 CSS `background-size` 实现从左往右晕染涂开；
 * - 不改高度/行高/内边距，100% 保持分页测量与偏移解析精确。
 */
const buildWatercolorInkImage = (rawColor: string | undefined, isNight: boolean): string => {
  const color = resolveHighlightColor(rawColor);
  const idx = (READING_HIGHLIGHT_COLORS as readonly string[]).indexOf(color);
  // 0: 暖琥珀黄  1: 复古青苔绿  2: 靛青水彩蓝  3: 暗玫胭脂粉
  const palettesDay: ReadonlyArray<[string, string, string]> = [
    ['rgba(236, 178, 66, 0.44)', 'rgba(248, 204, 102, 0.28)', 'rgba(222, 158, 52, 0.48)'],
    ['rgba(116, 186, 138, 0.42)', 'rgba(142, 206, 162, 0.26)', 'rgba(98, 170, 122, 0.46)'],
    ['rgba(122, 168, 224, 0.42)', 'rgba(150, 194, 240, 0.26)', 'rgba(104, 152, 212, 0.46)'],
    ['rgba(224, 138, 168, 0.40)', 'rgba(240, 166, 190, 0.25)', 'rgba(208, 122, 154, 0.44)'],
  ];
  const palettesNight: ReadonlyArray<[string, string, string]> = [
    ['rgba(218, 162, 58, 0.36)', 'rgba(232, 184, 84, 0.22)', 'rgba(196, 142, 48, 0.40)'],
    ['rgba(96, 170, 122, 0.34)', 'rgba(118, 190, 142, 0.20)', 'rgba(84, 154, 110, 0.38)'],
    ['rgba(102, 152, 212, 0.34)', 'rgba(128, 176, 232, 0.20)', 'rgba(88, 138, 198, 0.38)'],
    ['rgba(204, 118, 148, 0.34)', 'rgba(222, 142, 170, 0.20)', 'rgba(186, 102, 134, 0.38)'],
  ];
  const [startC, midC, endC] = (isNight ? palettesNight : palettesDay)[idx >= 0 ? idx : 0];
  return [
    `linear-gradient(180deg, transparent 0%, ${midC} 14%, ${midC} 84%, transparent 100%)`,
    `linear-gradient(94deg, ${startC} 0%, ${midC} 46%, ${endC} 100%)`,
  ].join(', ');
};

/** 划线列表左侧纤细水彩竖条与色滴的实色映射（更温润、去荧光感）。 */
const resolveWatercolorSwatch = (rawColor: string | undefined): string => {
  const color = resolveHighlightColor(rawColor);
  const idx = (READING_HIGHLIGHT_COLORS as readonly string[]).indexOf(color);
  const tones = ['#dfb052', '#7cb891', '#7ea9db', '#d68ba6'];
  return tones[idx >= 0 ? idx : 0];
};

const ReadingView: React.FC<ReadingViewProps> = ({
  book,
  content,
  initialOffset,
  fontSize,
  flipMode,
  themeMode,
  highlights,
  discussionCharName,
  discussionWindowName,
  discussionMessages,
  discussionSending,
  discussionStreaming,
  discussionError,
  onChangeFontSize,
  onChangeFlipMode,
  onChangeThemeMode,
  onOffsetChange,
  onCreateHighlight,
  onDeleteHighlight,
  onRecolorHighlight,
  onSendDiscussion,
  onStopDiscussion,
  onDismissDiscussionError,
  onDeleteDiscussionMessage,
  discussionEmojis,
  discussionEmojiCategories,
  onExit,
}) => {
  /** 当前阅读位置（全文字符偏移）。所有视图状态都由它派生。 */
  const [offset, setOffset] = useState(initialOffset);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [highlightListOpen, setHighlightListOpen] = useState(false);
  const [flipping, setFlipping] = useState<'next' | 'prev' | null>(null);

  /**
   * 划线交互状态。**翻页不会清掉它**——这正是跨页划线的全部依据：
   * 起点记的是全文偏移，和当前显示哪一页无关。
   */
  const [selection, setSelection] = useState<HighlightSelectionState>(IDLE_HIGHLIGHT_SELECTION);
  /**
   * 刚长按到的落点（全文偏移）。
   *
   * 只存偏移，不存预览文字——预览和高亮都由它实时算出来，
   * 微调时才不会出现「高亮走了但文字还是旧的」。
   */
  const [pendingOffset, setPendingOffset] = useState<number | null>(null);
  /** 点到已有划线时弹出的操作条。 */
  const [activeHighlight, setActiveHighlight] = useState<ReadingHighlight | null>(null);
  /** 划线列表中当前展开调色盘的那一条 id（默认全部收起，界面更清爽）。 */
  const [expandedColorId, setExpandedColorId] = useState<string | null>(null);
  /** 激活已有划线时递增，触发右侧讨论小书签轻巧回弹跳动。 */
  const [handleBounceNonce, setHandleBounceNonce] = useState(0);
  /**
   * 下一条划线用哪个颜色。
   *
   * 记在组件里而不是每次重置成黄色：连着划几条通常是同一个用途
   * （比如都在标人物），每条都要重选一次颜色很烦。
   */
  const [draftColor, setDraftColor] = useState<string>(DEFAULT_HIGHLIGHT_COLOR);
  /** 一次性的提示文字（划线存好了、范围太长被截断之类）。 */
  const [toast, setToast] = useState('');

  /** 讨论面板开着没有。关掉不清引用——引用由下面那个 state 自己留着。 */
  const [discussionOpen, setDiscussionOpen] = useState(false);
  /**
   * 待发送的引用。
   *
   * **放在阅读页而不是面板里**：面板关掉会卸载它自己的 state，
   * 而久要求「引用不能因为打开面板、切半屏全屏而丢失」。
   *
   * 连带记住划线的全文范围（`range`）：发送时 App 要用它现取前后文。
   * **范围本身不进库**，存进消息里的引用只有书名 / 章节 / 划线原文。
   */
  const [pendingQuote, setPendingQuote] = useState<{
    reference: ReadingMessageReference;
    range: { startOffset: number; endOffset: number };
  } | undefined>();
  /** 「收回来改」时要填进面板输入框的草稿。token 保证同一句话改两次都生效。 */
  const [draftSeed, setDraftSeed] = useState<{ text: string; token: number } | undefined>();

  /** 当前块的页起点列表。测量得出，字号或屏幕变化后重算。 */
  const [pageStarts, setPageStarts] = useState<number[]>([]);

  const pageRef = useRef<HTMLDivElement>(null);
  /** 隐藏的测量容器：与正文同样的宽度和排版，用来试排。 */
  const measureRef = useRef<HTMLDivElement>(null);
  const verticalRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const programmaticScrollRef = useRef(false);
  const flipTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  /** 这一次触摸是否已经被长按吃掉。吃掉后抬手不再判翻页。 */
  const longPressFiredRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const chapterIndex = chapterIndexAtOffset(book.chapters, offset);
  const chapter = book.chapters[chapterIndex];
  const percent = progressPercent(book, offset);

  useEffect(() => () => {
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2_200);
  }, []);

  /**
   * 当前块：先用纯计算把章切成固定大小的块，再只对这一块做测量分页。
   * 不直接量整章——「无目录」的书整章可能上百万字，一次量完会卡死。
   */
  const block = useMemo(
    () => pageAtOffset(content, book.chapters, offset, READING_BLOCK_SIZE),
    [book.chapters, content, offset],
  );

  /**
   * 测量分页。必须在布局阶段做（useLayoutEffect），
   * 否则会先闪一帧按旧页边界排的内容。
   *
   * 试排的 DOM 结构必须和真实正文一致（按段落 + 段间距），
   * 否则量出来的容量偏大，多出来的行会露在屏幕外。
   */
  useLayoutEffect(() => {
    if (flipMode !== 'horizontal') return;
    const host = measureRef.current;
    const viewport = pageRef.current;
    if (!host || !viewport) return;

    // 正文区自己没有纵向 padding，所以 clientHeight 就是真实可排高度。
    const limit = viewport.clientHeight;
    if (limit <= 0) return;

    const fits = (start: number, length: number): boolean => {
      renderParagraphsInto(host, content, start, start + length);
      return host.scrollHeight <= limit;
    };
    const starts = paginateBlock(block.start, block.end, fits);
    host.replaceChildren();
    setPageStarts(starts);
  }, [block.start, block.end, content, flipMode, fontSize]);

  const pageIndex = pageIndexForOffset(pageStarts, offset);
  const pageStart = pageStarts[pageIndex] ?? block.start;
  const pageEnd = pageStarts[pageIndex + 1] ?? block.end;
  /** 当前页的段落。和测量时用的是同一个切分函数，排版才对得上。 */
  const pageParagraphs = useMemo(
    () => splitParagraphs(content, pageStart, pageEnd),
    [content, pageEnd, pageStart],
  );

  /**
   * 只取和当前可见范围有交集的划线。
   * 一本书可能有几百条划线，没必要让每个段落都去比对全部。
   */
  const visibleHighlights = useMemo(() => {
    const from = flipMode === 'horizontal' ? pageStart : block.start - READING_BLOCK_SIZE;
    const to = flipMode === 'horizontal' ? pageEnd : block.end + READING_BLOCK_SIZE;
    return highlights.filter(item => item.endOffset > from && item.startOffset < to);
  }, [block.end, block.start, flipMode, highlights, pageEnd, pageStart]);

  const commitOffset = useCallback((next: number) => {
    setOffset(next);
    onOffsetChange(next);
  }, [onOffsetChange]);

  /**
   * 翻页。页内走 pageStarts，跨块/跨章时交给 pageAtOffset 算出相邻块，
   * 块内第一页/最后一页由下一轮测量确定。
   */
  const flipTo = useCallback((direction: 'next' | 'prev') => {
    if (flipping) return;
    let target: number | null = null;
    if (direction === 'next') {
      if (pageIndex + 1 < pageStarts.length) target = pageStarts[pageIndex + 1];
      else if (block.end < content.length) target = block.end; // 下一块（可能是下一章）
    } else if (pageIndex > 0) {
      target = pageStarts[pageIndex - 1];
    } else if (block.start > 0) {
      // 回到上一块。落在它的末尾，下一轮测量会把位置对齐到那一块的最后一页。
      target = block.start - 1;
    }
    if (target === null) return;

    const resolved = target;
    setFlipping(direction);
    flipTimerRef.current = window.setTimeout(() => {
      commitOffset(resolved);
      setFlipping(null);
    }, FLIP_ANIMATION_MS);
  }, [block.end, block.start, commitOffset, content.length, flipping, pageIndex, pageStarts]);

  /**
   * 往上一块翻时落点是「块末尾 - 1」，需要在测量完成后对齐到那一块的最后一页。
   * 判断依据：当前偏移落在最后一页之内但不等于它的起点。
   */
  useEffect(() => {
    if (flipMode !== 'horizontal' || pageStarts.length === 0) return;
    const start = pageStarts[pageIndexForOffset(pageStarts, offset)];
    if (start !== undefined && start !== offset) setOffset(start);
    // 只在测量结果变化时对齐，不把 offset 列进依赖，避免自触发。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipMode, pageStarts]);

  const goToOffset = useCallback((next: number) => {
    setChaptersOpen(false);
    commitOffset(next);
  }, [commitOffset]);

  // ——— 划线 ———

  /** 取消这一次划线，回到正常阅读。随时可用，不留残留状态。 */
  const cancelSelection = useCallback(() => {
    setSelection(IDLE_HIGHLIGHT_SELECTION);
    setPendingOffset(null);
  }, []);

  /**
   * 长按落点的处理。
   *
   * 先看按到的是不是已有划线——是就弹那条划线的操作条（删除 / 跳转），
   * 不是才进入「定起点 / 定终点」的流程。
   */
  const handleLongPress = useCallback((x: number, y: number) => {
    const point = resolveOffsetAtPoint(x, y);
    if (point === null) return;

    const hit = highlights.find(item => point >= item.startOffset && point < item.endOffset);
    if (hit && selection.mode === 'idle') {
      setActiveHighlight(hit);
      setHandleBounceNonce(value => value + 1);
      setPendingOffset(null);
      return;
    }
    setPendingOffset(point);
  }, [highlights, selection.mode]);

  /**
   * 微调落点，一次一个字符。
   *
   * 这是给「偏移总是偏同一个方向」准备的：那种情况重选多少次都一样，
   * 只有挪一格才能对上。随机偏差则靠取消重选。
   */
  const nudgePending = useCallback((delta: number) => {
    setPendingOffset(previous => (
      previous === null ? previous : nudgeOffset(previous, delta, content.length)
    ));
  }, [content.length]);

  /** 落点周围的原文，显示在小条上，让用户看清高亮落在哪个字。 */
  const caretPreview = useMemo(
    () => (pendingOffset === null ? null : describeCaret(content, pendingOffset)),
    [content, pendingOffset],
  );

  /** 把刚长按到的位置确定为起点，进入等终点状态。 */
  const confirmStart = useCallback(() => {
    if (pendingOffset === null) return;
    setSelection({ mode: 'selecting-end', startOffset: pendingOffset });
    setPendingOffset(null);
  }, [pendingOffset]);

  /**
   * 把刚长按到的位置确定为终点，存下这条划线。
   *
   * 起点和终点之间的正文由全文偏移直接切出来，**不要求两点在同一页**：
   * 中间隔多少页都是一条记录。
   *
   * 终点是**含**的：用户按在哪个字上，那个字就该被划进去，
   * 所以这里给终点加一，否则最后一个字总是漏掉。
   */
  const confirmEnd = useCallback(() => {
    if (pendingOffset === null || selection.startOffset === null) return;
    const first = selection.startOffset;
    const second = pendingOffset >= first ? pendingOffset + 1 : pendingOffset;
    const range = normalizeHighlightRange(first, second, content.length);
    if (!range) {
      showToast('起点和终点是同一个位置，没有划出内容');
      cancelSelection();
      return;
    }
    onCreateHighlight({
      ...range,
      text: content.slice(range.startOffset, range.endOffset),
      color: draftColor,
    });
    showToast(isHighlightTruncated(first, second) ? '划线太长，已截断保存' : '划线已保存');
    cancelSelection();
  }, [cancelSelection, content, draftColor, onCreateHighlight, pendingOffset, selection.startOffset, showToast]);

  /** 改一条已有划线的颜色。顺手把下一条的默认色也跟上，符合「我现在想用这个色」。 */
  const recolorActiveHighlight = useCallback((color: string) => {
    if (!activeHighlight) return;
    setDraftColor(color);
    // 面板上那条也要立刻变色，否则看着像没生效（库里的更新由 App 负责）。
    setActiveHighlight(previous => (previous ? { ...previous, color } : previous));
    onRecolorHighlight(activeHighlight.id, color);
  }, [activeHighlight, onRecolorHighlight]);

  const removeActiveHighlight = useCallback(() => {
    if (!activeHighlight) return;
    onDeleteHighlight(activeHighlight.id);
    setActiveHighlight(null);
    showToast('划线已删除');
  }, [activeHighlight, onDeleteHighlight, showToast]);

  // ——— 讨论 ———

  /** 角色和窗口都选好了才说得上话。 */
  const discussionReady = Boolean(discussionCharName && discussionWindowName);

  /**
   * 打开面板。没选角色或窗口时只给提示，**不静默新建窗口**（久的要求）。
   */
  const openDiscussion = useCallback((): boolean => {
    if (!discussionReady) {
      showToast(discussionCharName ? '还没选讨论窗口，去设置页选一个' : '还没选共读对象，去设置页选一个');
      return false;
    }
    setDiscussionOpen(true);
    return true;
  }, [discussionCharName, discussionReady, showToast]);

  /**
   * 「问角色」：把这条划线挂成待发送的引用，打开面板。
   *
   * **只挂引用，不发送**——久定的流程是她在输入框里补充感想之后再发。
   *
   * 引用里只存书名、章节、划线原文。划线前后那些原文属于请求那一轮
   * （下一包接 API 时用 `buildHighlightContext` 现取），不进这里也不进库。
   */
  const askAboutHighlight = useCallback((highlight: ReadingHighlight) => {
    const chapterTitle = book.chapters[chapterIndexAtOffset(book.chapters, highlight.startOffset)]?.title
      || '未分章';
    if (!openDiscussion()) return;
    setPendingQuote({
      reference: {
        bookId: book.id,
        bookTitle: book.title,
        chapterTitle,
        highlightId: highlight.id,
        quote: highlightDisplayText(highlight.text),
      },
      range: { startOffset: highlight.startOffset, endOffset: highlight.endOffset },
    });
    setActiveHighlight(null);
    setHighlightListOpen(false);
  }, [book.chapters, book.id, book.title, openDiscussion]);

  /**
   * 「收回来改」：删掉库里那条，把正文和引用放回输入区。
   *
   * 引用的范围（取前后文要用）**从划线表里重新找**：消息里只存了
   * highlightId，没存偏移。划线已经被删掉的话就只把正文放回去，
   * 引用不再附带——总比把一条指向空气的引用塞回去好。
   */
  const editMyMessage = useCallback((message: ReadingDiscussionMessage) => {
    onDeleteDiscussionMessage(message.id);
    setDraftSeed({ text: message.content, token: Date.now() });
    const reference = message.reference;
    if (!reference) { setPendingQuote(undefined); return; }
    const highlight = reference.highlightId
      ? highlights.find(item => item.id === reference.highlightId)
      : undefined;
    setPendingQuote(highlight
      ? {
        reference,
        range: { startOffset: highlight.startOffset, endOffset: highlight.endOffset },
      }
      : undefined);
    if (!highlight) showToast('那条划线已经删了，引用没放回来');
  }, [highlights, onDeleteDiscussionMessage, showToast]);

  // ——— 手势 ———
  /**
   * 长按和翻页怎么分开：
   *
   * 按下就起一个 400ms 的定时器，期间手指移动超过 12px 就取消它——
   * 滑动翻页必然带位移，长按必然几乎不动，两者天然互斥。
   * 定时器真的烧到了就记一个标记，抬手时直接忽略翻页判断，
   * 否则「长按完抬手手指稍微歪了一点」会既划线又翻页。
   */
  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handleTouchStart = useCallback((event: React.TouchEvent) => {
    const touch = event.touches[0];
    touchRef.current = { x: touch.clientX, y: touch.clientY };
    longPressFiredRef.current = false;
    clearLongPress();
    // 多指（缩放之类）不参与划线。
    if (event.touches.length > 1) return;
    const { clientX, clientY } = touch;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      handleLongPress(clientX, clientY);
    }, LONG_PRESS_MS);
  }, [clearLongPress, handleLongPress]);

  const handleTouchMove = useCallback((event: React.TouchEvent) => {
    const origin = touchRef.current;
    if (!origin || longPressTimerRef.current === null) return;
    const touch = event.touches[0];
    if (!touch) return;
    const drifted = Math.abs(touch.clientX - origin.x) > LONG_PRESS_TOLERANCE
      || Math.abs(touch.clientY - origin.y) > LONG_PRESS_TOLERANCE;
    if (drifted) clearLongPress();
  }, [clearLongPress]);

  const handleTouchEnd = useCallback((event: React.TouchEvent) => {
    const origin = touchRef.current;
    touchRef.current = null;
    clearLongPress();
    // 这一下已经被长按吃掉了，不要再翻页。
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    if (!origin) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - origin.x;
    const deltaY = touch.clientY - origin.y;
    const horizontal = Math.abs(deltaX) > Math.abs(deltaY);

    if (flipMode === 'horizontal') {
      if (horizontal && Math.abs(deltaX) >= SWIPE_THRESHOLD) {
        flipTo(deltaX < 0 ? 'next' : 'prev');
        return;
      }
      // 往下滑唤出菜单（和 CoRead 一致）。往上滑留空，以后可以接别的操作。
      if (!horizontal && deltaY >= SWIPE_THRESHOLD) setMenuOpen(true);
      return;
    }

    // 竖滑模式：上下留给滚动，往右滑唤出菜单。
    if (horizontal && deltaX >= SWIPE_THRESHOLD) setMenuOpen(true);
  }, [clearLongPress, flipMode, flipTo]);

  // ——— 竖滑 ———
  const verticalParagraphs = useMemo(() => {
    if (flipMode !== 'vertical') return [];
    const { first, last } = verticalChapterRange(book.chapters, chapterIndex);
    const from = book.chapters[first]?.start ?? 0;
    const to = book.chapters[last]?.end ?? content.length;
    return splitParagraphs(content, from, to);
  }, [book.chapters, chapterIndex, content, flipMode]);

  useEffect(() => {
    if (flipMode !== 'vertical') return;
    const container = verticalRef.current;
    if (!container) return;
    programmaticScrollRef.current = true;
    let target: HTMLElement | null = null;
    for (const node of container.querySelectorAll<HTMLElement>('[data-offset]')) {
      if (Number(node.dataset.offset) >= offset) { target = node; break; }
    }
    if (target) container.scrollTop = Math.max(0, target.offsetTop - 12);
    const timer = window.setTimeout(() => { programmaticScrollRef.current = false; }, 150);
    return () => window.clearTimeout(timer);
    // offset 变化时不重滚：那通常就是这次滚动自己上报的，会打架。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipMode, verticalParagraphs]);

  const handleVerticalScroll = useCallback(() => {
    if (programmaticScrollRef.current) return;
    const container = verticalRef.current;
    if (!container) return;
    for (const node of container.querySelectorAll<HTMLElement>('[data-offset]')) {
      if (node.offsetTop + node.offsetHeight > container.scrollTop) {
        const top = Number(node.dataset.offset);
        setOffset(top);
        onOffsetChange(top);
        return;
      }
    }
  }, [onOffsetChange]);

/** 当前主题的那一套颜色。所有写死的色值都从这里取。 */
  const theme = resolveReadingTheme(themeMode);
  const isNight = themeMode === 'night';
  const goldHairline = isNight ? 'rgba(206, 182, 136, 0.22)' : 'rgba(164, 138, 92, 0.34)';
  const goldAccent = isNight ? '#ceb688' : '#967a47';
  const menuLabelInk = isNight ? '#96a0b6' : '#6c6252';
  const scrollBtnClass = isNight ? 'rr-scroll-btn-night' : 'rr-scroll-btn-day';
  const scrollBtnActiveClass = isNight ? 'rr-scroll-btn-active-night' : 'rr-scroll-btn-active-day';
  const scrollBodyClass = isNight ? 'rr-scroll-body-night' : 'rr-scroll-body-day';

  const bumpFontSize = useCallback((step: 1 | -1) => {
    const index = READING_FONT_SIZES.indexOf(fontSize as typeof READING_FONT_SIZES[number]);
    const base = index < 0 ? 1 : index;
    onChangeFontSize(READING_FONT_SIZES[Math.min(READING_FONT_SIZES.length - 1, Math.max(0, base + step))]);
  }, [fontSize, onChangeFontSize]);

  /**
   * 正文与测量容器必须共用这一份样式，否则量出来的页放不进真实页面。
   *
   * 没有 `textIndent`：原来那条首行缩进只对一页的**第一行**生效，
   * 于是上一页没读完的半句话到了新页开头也被缩两格，看着像新段落。
   * 缩进这件事交给段落本身（现在是顶格，不缩）。
   *
   * 也没有 `whiteSpace: pre-wrap`：段落是分开的 `<p>`，换行由段落结构表达，
   * 原文的空行不再照排——那会一次空掉一整行。
   */
  const textStyle: React.CSSProperties = {
    fontSize,
    lineHeight: 1.9,
    fontFamily: '"Noto Serif SC", Georgia, serif',
    color: theme.bodyInk,
    wordBreak: 'break-word',
  };

  const atBookStart = chapterIndex === 0 && pageIndex === 0 && block.start === 0;
  const atBookEnd = pageEnd >= content.length;

  /**
   * 一排可选的划线水彩墨滴色盘。创建划线、长按改色与划线列表展开改色共用。
   */
  const renderColorRow = (
    current: string,
    onPick: (color: string) => void,
    compact?: boolean,
  ): React.ReactNode => (
    <div className="flex items-center gap-2">
      {!compact && (
        <span className="rr-serif text-[11px]" style={{ color: theme.sheetMutedInk }}>墨色</span>
      )}
      {READING_HIGHLIGHT_COLORS.map((color, index) => {
        const selected = resolveHighlightColor(current) === color;
        const swatchTone = resolveWatercolorSwatch(color);
        return (
          <button
            key={color}
            type="button"
            onClick={() => onPick(color)}
            aria-label={READING_HIGHLIGHT_COLOR_NAMES[index]}
            aria-pressed={selected}
            className={`${compact ? 'h-[19px] w-[19px]' : 'h-[22px] w-[22px]'} rounded-full transition-transform active:scale-90`}
            style={{
              background: `radial-gradient(circle at 35% 32%, rgba(255,255,255,0.42) 0%, ${swatchTone} 55%, ${swatchTone} 100%)`,
              boxShadow: selected
                ? `0 0 0 2px ${theme.sheetBg}, 0 0 0 3.5px ${goldAccent}`
                : `0 0 0 1px ${theme.swatchRing}, inset 0 -1px 2px rgba(0,0,0,0.16)`,
            }}
          />
        );
      })}
    </div>
  );

  /**
   * 段落正文：按划线切成若干片段，划过的加半透明水彩墨迹。
   *
   * 片段用 span 包起来，所以段落内部会有嵌套——`caret.ts` 取偏移那边用
   * TreeWalker 累加文本长度，不依赖「段落里只有一个文本节点」这个假设。
   *
   * 水彩笔触只用 backgroundImage，**不改行高也不加 padding**：
   * 一旦影响排版高度，分页测量就会跟着变，而测量容器那边没有划线。
   * 落点高亮和起点标记同理，只换颜色，不碰尺寸。
   */
  const renderParagraphBody = (paragraph: { offset: number; text: string }): React.ReactNode => {
    const paragraphEnd = paragraph.offset + paragraph.text.length;
    const marks: Array<{ offset: number; kind: 'caret' | 'anchor' }> = [];
    if (pendingOffset !== null && pendingOffset >= paragraph.offset && pendingOffset < paragraphEnd) {
      marks.push({ offset: pendingOffset, kind: 'caret' });
    }
    // 已确定的起点也标出来，翻回那一页时能看见自己从哪里开始划的。
    if (
      selection.startOffset !== null
      && selection.startOffset >= paragraph.offset
      && selection.startOffset < paragraphEnd
    ) {
      marks.push({ offset: selection.startOffset, kind: 'anchor' });
    }

    const segments = splitByHighlights(
      content,
      paragraph.offset,
      paragraphEnd,
      visibleHighlights,
    );
    if (segments.length === 0) return paragraph.text;
    if (segments.length === 1 && !segments[0].highlight && marks.length === 0) return paragraph.text;

    /** 在一个片段里把落点/起点那一个字再切出来单独上色。 */
    const renderSegment = (segment: { text: string; offset: number; highlight: ReadingHighlight | null }): React.ReactNode => {
      const hl = segment.highlight;
      const isActiveHl = Boolean(hl && activeHighlight && activeHighlight.id === hl.id);
      const base: React.CSSProperties = hl
        ? { backgroundImage: buildWatercolorInkImage(hl.color, isNight) }
        : {};
      const hlClass = hl
        ? `rr-watercolor-ink ${isActiveHl ? 'rr-watercolor-ink--active' : ''}`
        : undefined;
      const segKey = hl ? `${segment.offset}-${hl.id}-${hl.color}` : `${segment.offset}`;
      const mark = marks.find(item => item.offset >= segment.offset && item.offset < segment.offset + segment.text.length);
      if (!mark) {
        return <span key={segKey} className={hlClass} style={base}>{segment.text}</span>;
      }
      const cut = mark.offset - segment.offset;
      const markStyle: React.CSSProperties = mark.kind === 'caret'
        ? { backgroundColor: theme.caretBg, color: theme.caretInk, borderRadius: 2 }
        : { backgroundColor: theme.anchorBg, borderRadius: 2 };
      return (
        <span key={segKey} className={hlClass} style={base}>
          {segment.text.slice(0, cut)}
          <span style={markStyle}>{segment.text.slice(cut, cut + 1)}</span>
          {segment.text.slice(cut + 1)}
        </span>
      );
    };

    return segments.map(renderSegment);
  };
  return (
    <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: theme.pageBg }}>
      {/* 古籍棉纸微弱肌理层（不改底色值，兼容日/夜双模式，不拦点击） */}
      <div
        className={`pointer-events-none absolute inset-0 ${
          isNight ? 'rr-reading-paper-grain-night' : 'rr-reading-paper-grain-day'
        }`}
      />

      {/* 页面四角克制的暗金古典角纹（落在安全边距内，绝不挡字） */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
        aria-hidden="true"
      >
        <div className="relative h-full w-full">
          <CornerFiligree
            corner="tl"
            size={13}
            className={`absolute left-2.5 top-2 ${isNight ? 'text-[#ceb688]/15' : 'text-[#6e6454]/18'}`}
          />
          <CornerFiligree
            corner="tr"
            size={13}
            className={`absolute right-2.5 top-2 ${isNight ? 'text-[#ceb688]/15' : 'text-[#6e6454]/18'}`}
          />
          <CornerFiligree
            corner="bl"
            size={13}
            className={`absolute bottom-2 left-2.5 ${isNight ? 'text-[#ceb688]/15' : 'text-[#6e6454]/18'}`}
          />
          <CornerFiligree
            corner="br"
            size={13}
            className={`absolute bottom-2 right-2.5 ${isNight ? 'text-[#ceb688]/15' : 'text-[#6e6454]/18'}`}
          />
        </div>
      </div>

      {/*
        三层竖向结构：顶带 / 正文 / 底带。
        正文那一层是 flex-1 且自身没有纵向 padding，所以它的 clientHeight
        就是真正能排字的高度——测量依赖这一点，别把留白改回 padding。
      */}
      <div
        className="relative z-10 flex h-full w-full flex-col"
        style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
      >
        {/* 顶带：固定高度，放很淡的古籍章节眉题。正文不会再压到它上面。 */}
        <div
          className="pointer-events-none flex shrink-0 items-end gap-1.5 text-[10.5px]"
          style={{ height: TOP_BAND_HEIGHT, paddingLeft: SIDE_PADDING, paddingRight: SIDE_PADDING, color: theme.bandInk }}
        >
          <CompassStarIcon size={9} className="mb-[3px] shrink-0 opacity-65" />
          <span className="rr-serif line-clamp-1 tracking-wide">
            第{chapterIndex + 1}章{chapter?.title && chapter.title !== '全文' ? ` · ${chapter.title}` : ''}
          </span>
        </div>

        {flipMode === 'horizontal' ? (
          <div
            ref={pageRef}
            className="min-h-0 flex-1 overflow-hidden"
            style={{ paddingLeft: SIDE_PADDING, paddingRight: SIDE_PADDING }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {/* 整页不可滚动：要滚才能读完一页就说明分页错了。 */}
            <div
              style={{
                ...textStyle,
                transform: flipping === 'next' ? 'translateX(-10%)' : flipping === 'prev' ? 'translateX(10%)' : 'translateX(0)',
                opacity: flipping ? 0.2 : 1,
                transition: `transform ${FLIP_ANIMATION_MS}ms ease-out, opacity ${FLIP_ANIMATION_MS}ms ease-out`,
              }}
            >
              {pageParagraphs.map((paragraph, index) => (
                <p
                  key={paragraph.offset}
                  {...{ [OFFSET_ATTRIBUTE]: paragraph.offset }}
                  style={{ margin: 0, marginTop: index > 0 ? `${READING_PARAGRAPH_GAP_EM}em` : 0 }}
                >
                  {renderParagraphBody(paragraph)}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <div
            ref={verticalRef}
            onScroll={handleVerticalScroll}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="min-h-0 flex-1 overflow-y-auto no-scrollbar"
            style={{ paddingLeft: SIDE_PADDING, paddingRight: SIDE_PADDING }}
          >
            {verticalParagraphs.map((paragraph, index) => (
              <p
                key={paragraph.offset}
                {...{ [OFFSET_ATTRIBUTE]: paragraph.offset }}
                style={{
                  ...textStyle,
                  margin: 0,
                  marginTop: index > 0 ? `${READING_PARAGRAPH_GAP_EM}em` : 0,
                }}
              >
                {renderParagraphBody(paragraph)}
              </p>
            ))}
          </div>
        )}

        {/* 底带：固定高度，仅放一条极克制的流金细丝进度线 + 微型星芒游标 */}
        <div
          className="pointer-events-none flex shrink-0 items-center"
          style={{ height: BOTTOM_BAND_HEIGHT, paddingLeft: SIDE_PADDING, paddingRight: SIDE_PADDING }}
        >
          {!atBookStart && !atBookEnd && (
            <div className="relative flex w-full items-center">
              <div
                className="h-[1px] w-full rounded-full"
                style={{
                  backgroundColor: isNight ? 'rgba(208, 172, 104, 0.14)' : 'rgba(154, 118, 68, 0.2)',
                }}
              />
              <div
                className="absolute left-0 h-[1.5px] rounded-full transition-[width] duration-300 ease-out"
                style={{
                  width: `${Math.max(0, Math.min(100, percent))}%`,
                  background: isNight
                    ? 'linear-gradient(90deg, rgba(168,128,62,0.35), rgba(224,186,112,0.75))'
                    : 'linear-gradient(90deg, rgba(168,124,58,0.45), rgba(196,138,52,0.85))',
                }}
              />
              <span
                className="absolute -translate-x-1/2 transition-[left] duration-300 ease-out"
                style={{
                  left: `${Math.max(0, Math.min(100, percent))}%`,
                  color: isNight ? 'rgba(226, 190, 118, 0.72)' : 'rgba(166, 116, 44, 0.85)',
                }}
              >
                <CompassStarIcon size={9} />
              </span>
            </div>
          )}
        </div>
      </div>

      {/*
        测量容器：左右留白与正文一致，绝对定位在屏外、不占布局。
        宽度要和正文那一层相同，否则每行能排的字数不一样，量了也白量。
      */}
      <div
        ref={measureRef}
        aria-hidden
        className="pointer-events-none absolute top-0 -z-10 opacity-0"
        style={{
          ...textStyle,
          left: SIDE_PADDING,
          right: SIDE_PADDING,
          visibility: 'hidden',
        }}
      />
      {/* 第一次进来时提示手势，之后不再显示（只在最开头那一页出现）。 */}
      {atBookStart && !menuOpen && selection.mode === 'idle' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 pb-[calc(var(--safe-bottom)+7px)] text-center text-[10px]" style={{ color: theme.bandInk }}>
          {flipMode === 'horizontal' ? '左右滑翻页 · 向下滑唤出菜单 · 长按划线' : '上下滑阅读 · 向右滑唤出菜单 · 长按划线'}
        </div>
      )}

      {/*
        右侧夹页讨论小书签把手。
        做成贴边的暗金书签耳而不是大圆钮：它一直在屏幕上，存在感克制；
        长按已有划线时触发轻巧的物理回弹跳动。
      */}
      {!discussionOpen && !menuOpen && selection.mode === 'idle' && pendingOffset === null && (
        <button
          key={handleBounceNonce}
          onClick={() => openDiscussion()}
          className={`absolute right-0 top-1/2 z-30 -translate-y-1/2 rounded-l-[10px] border-y border-l py-2.5 pl-2 pr-1.5 backdrop-blur-sm transition active:scale-95 ${
            handleBounceNonce > 0 ? 'rr-handle-spring' : ''
          }`}
          style={{
            backgroundColor: isNight ? 'rgba(22, 28, 42, 0.84)' : 'rgba(28, 36, 54, 0.78)',
            borderColor: isNight ? 'rgba(206, 182, 136, 0.28)' : 'rgba(206, 182, 136, 0.36)',
            color: '#ece7dc',
            boxShadow: '-2px 3px 10px rgba(8, 12, 24, 0.22)',
          }}
          aria-label="打开讨论"
        >
          <MarginNoteIcon size={14} />
          {discussionMessages.length > 0 && (
            <span className="mt-1 block text-[9px] tabular-nums leading-none text-[#dfd0ad]">
              {discussionMessages.length}
            </span>
          )}
        </button>
      )}

      {/*
        等终点时的常驻提示带。
        必须一直看得见：用户可能翻好几页去找终点，中途很容易忘记自己在划线。
      */}
      {selection.mode === 'selecting-end' && (
        <div
          className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 border-b px-3 shadow-sm"
          style={{
            paddingTop: 'calc(var(--safe-top) + 6px)',
            paddingBottom: 7,
            backgroundColor: isNight ? 'rgba(24, 30, 44, 0.95)' : 'rgba(245, 242, 234, 0.96)',
            borderColor: goldHairline,
          }}
        >
          <InkBrushIcon size={14} className="shrink-0" style={{ color: goldAccent }} />
          <span className="rr-serif flex-1 text-[11px] leading-tight" style={{ color: theme.sheetInk }}>
            起点已定，可翻页续寻 · 再长按一次定终点
          </span>
          <button
            onClick={cancelSelection}
            className={`rr-serif shrink-0 rounded-[4px] px-2.5 py-1 text-[11px] transition active:scale-95 ${scrollBtnClass}`}
          >
            取消
          </button>
        </div>
      )}

      {/* 长按落点后的素纸卷轴浮条：确认这里是起点还是终点，可以先微调。 */}
      {pendingOffset !== null && caretPreview && (
        <div className="absolute inset-0 z-30" onClick={() => setPendingOffset(null)}>
          <div className="absolute inset-0 bg-[#060912]/30 backdrop-blur-[1px]" />
          <div
            className="rr-sheet-spring absolute bottom-0 left-0 right-0 px-2"
            onClick={event => event.stopPropagation()}
          >
            <ScrollRollerCap position="top" isNight={isNight} />
            <div
              className={`relative mx-[6px] -mt-[2px] overflow-hidden border-x px-4 pt-4 shadow-[0_-8px_24px_rgba(8,12,24,0.18)] ${scrollBodyClass}`}
              style={{
                paddingBottom: 'calc(var(--safe-bottom) + 14px)',
                borderColor: goldHairline,
              }}
            >
              <ScrollAgedEdgeShading isNight={isNight} />
              <div
                className="pointer-events-none absolute inset-[6px] rounded-[2px] border"
                style={{ bottom: 'calc(var(--safe-bottom) + 6px)', borderColor: goldHairline }}
              />
              <CornerFiligree corner="tl" size={11} className="pointer-events-none absolute left-2.5 top-2.5 opacity-45" style={{ color: goldAccent }} />
              <CornerFiligree corner="tr" size={11} className="pointer-events-none absolute right-2.5 top-2.5 opacity-45" style={{ color: goldAccent }} />

              <p className="rr-serif relative z-10 mb-1.5 flex items-center gap-1.5 text-[11px]" style={{ color: theme.sheetMutedInk }}>
                <CompassStarIcon size={10} style={{ color: goldAccent }} />
                <span>{selection.mode === 'selecting-end' ? '终点落在此字（含此字）' : '起点落在此字'}</span>
              </p>

              {/* 落点那个字反白显示，和正文里的高亮是同一个位置。 */}
              <p
                className="relative z-10 mb-3 break-all rounded-[2px] border px-2.5 py-2 text-[13px] leading-relaxed"
                style={{
                  color: theme.sheetInk,
                  borderColor: goldHairline,
                  backgroundColor: isNight ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,253,0.45)',
                }}
              >
                {caretPreview.before}
                <span
                  className="rounded px-0.5 font-semibold"
                  style={{ backgroundColor: theme.caretBg, color: theme.caretInk }}
                >
                  {caretPreview.charAt || '␀'}
                </span>
                {caretPreview.after}
              </p>

              {/* 微调：系统性偏移靠重选解决不了，只能一格一格挪。 */}
              <div className="relative z-10 mb-3 flex items-center gap-2">
                <span className="rr-serif text-[11px]" style={{ color: menuLabelInk }}>微调</span>
                <button
                  onClick={() => nudgePending(-1)}
                  className={`rounded-[2px] px-3 py-1.5 transition active:scale-90 ${scrollBtnClass}`}
                  aria-label="往前挪一个字"
                >
                  <PageTurnChevron direction="left" size={13} />
                </button>
                <button
                  onClick={() => nudgePending(1)}
                  className={`rounded-[2px] px-3 py-1.5 transition active:scale-90 ${scrollBtnClass}`}
                  aria-label="往后挪一个字"
                >
                  <PageTurnChevron direction="right" size={13} />
                </button>
                <span className="ml-auto text-[10px]" style={{ color: theme.sheetFaintInk }}>选不准就取消重按</span>
              </div>

              {/* 选色：起点那一步也显示，让用户划之前就知道会是什么颜色。 */}
              <div className="relative z-10 mb-3.5">{renderColorRow(draftColor, setDraftColor)}</div>

              <div className="relative z-10 flex gap-2">
                {selection.mode === 'selecting-end' ? (
                  <button
                    onClick={confirmEnd}
                    className="rr-serif flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-[#c6ac77]/55 bg-[#78262c] py-2.5 text-[13px] font-semibold tracking-wide text-[#f6f2ea] transition active:scale-95"
                  >
                    <CheckRuneIcon size={14} /> 完成划线
                  </button>
                ) : (
                  <button
                    onClick={confirmStart}
                    className={`rr-serif flex flex-1 items-center justify-center gap-1.5 rounded-[2px] py-2.5 text-[13px] font-semibold tracking-wide transition active:scale-95 ${scrollBtnActiveClass}`}
                  >
                    <InkBrushIcon size={14} /> 从这里划
                  </button>
                )}
                <button
                  onClick={() => { setPendingOffset(null); if (selection.mode === 'selecting-end') cancelSelection(); }}
                  className={`rr-serif rounded-[2px] px-4 py-2.5 text-[13px] transition active:scale-95 ${scrollBtnClass}`}
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 长按在已有划线上：素纸卷轴铭牌浮条（改色、问角色、删除）。 */}
      {activeHighlight && (
        <div className="absolute inset-0 z-30" onClick={() => setActiveHighlight(null)}>
          <div className="absolute inset-0 bg-[#060912]/30 backdrop-blur-[1px]" />
          <div
            className="rr-sheet-spring absolute bottom-0 left-0 right-0 px-2"
            onClick={event => event.stopPropagation()}
          >
            <ScrollRollerCap position="top" isNight={isNight} />
            <div
              className={`relative mx-[6px] -mt-[2px] overflow-hidden border-x px-4 pt-4 shadow-[0_-8px_24px_rgba(8,12,24,0.18)] ${scrollBodyClass}`}
              style={{
                paddingBottom: 'calc(var(--safe-bottom) + 14px)',
                borderColor: goldHairline,
              }}
            >
              <ScrollAgedEdgeShading isNight={isNight} />
              <div
                className="pointer-events-none absolute inset-[6px] rounded-[2px] border"
                style={{ bottom: 'calc(var(--safe-bottom) + 6px)', borderColor: goldHairline }}
              />
              <CornerFiligree corner="tl" size={11} className="pointer-events-none absolute left-2.5 top-2.5 opacity-45" style={{ color: goldAccent }} />
              <CornerFiligree corner="tr" size={11} className="pointer-events-none absolute right-2.5 top-2.5 opacity-45" style={{ color: goldAccent }} />

              <div className="relative z-10 mb-1.5 flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: resolveWatercolorSwatch(activeHighlight.color) }}
                />
                <p className="rr-serif text-[11px]" style={{ color: menuLabelInk }}>批注摘录</p>
              </div>
              <p
                className="relative z-10 mb-3 line-clamp-3 border-l-2 pl-2.5 text-[13px] leading-relaxed"
                style={{ color: theme.sheetInk, borderColor: resolveWatercolorSwatch(activeHighlight.color) }}
              >
                {highlightSummary(activeHighlight.text, 120)}
              </p>
              {/* 改色：点一下立刻生效并落库，不用删了重划。 */}
              <div className="relative z-10 mb-3.5">{renderColorRow(activeHighlight.color, recolorActiveHighlight)}</div>
              {/* 问角色排在最前面：这是划线之后最常做的事。 */}
              <button
                onClick={() => askAboutHighlight(activeHighlight)}
                className="rr-serif relative z-10 mb-2 flex w-full items-center justify-center gap-1.5 rounded-[2px] border border-[#c6ac77]/55 bg-[#78262c] py-2.5 text-[13px] font-semibold tracking-wide text-[#f6f2ea] transition active:scale-95"
              >
                <MarginNoteIcon size={15} />
                {discussionCharName ? `问${discussionCharName}` : '问角色'}
              </button>
              <div className="relative z-10 flex gap-2">
                <button
                  onClick={removeActiveHighlight}
                  className="rr-serif flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border py-2.5 text-[13px] transition active:scale-95"
                  style={{
                    backgroundColor: isNight ? 'rgba(116, 30, 24, 0.35)' : 'rgba(166, 46, 34, 0.06)',
                    color: theme.dangerInk,
                    borderColor: isNight ? 'rgba(220, 110, 96, 0.30)' : 'rgba(166, 46, 34, 0.24)',
                  }}
                >
                  <BurnAshIcon size={14} /> 删除划线
                </button>
                <button
                  onClick={() => setActiveHighlight(null)}
                  className={`rr-serif rounded-[2px] px-4 py-2.5 text-[13px] transition active:scale-95 ${scrollBtnClass}`}
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 一次性提示。放在底部中间，不挡正文。 */}
      {toast && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex justify-center pb-[calc(var(--safe-bottom)+34px)]">
          <span
            className="rr-serif rounded-full border border-[#ceb688]/30 px-3.5 py-1.5 text-[11px] shadow-md"
            style={{ backgroundColor: theme.toastBg, color: theme.toastInk }}
          >
            {toast}
          </span>
        </div>
      )}

      {/* ——— 菜单（古典魔法书展开书页 · 阅卷签排印布局，去系统设置弹窗感） ——— */}
      {menuOpen && (
        <div className="absolute inset-0 z-30" onClick={() => setMenuOpen(false)}>
          <div className="absolute inset-0 bg-[#060912]/42 backdrop-blur-[1.5px]" />
          <div
            className="rr-sheet-spring absolute bottom-0 left-0 right-0 px-2"
            onClick={event => event.stopPropagation()}
          >
            {/* 顶部哑光纸卷边（微方正纸端，与下方纸身自然衔接，无螺旋无高光） */}
            <ScrollRollerCap position="top" isNight={isNight} />

            {/* 摊开的古典书页（微收进纸卷内缘，内嵌双线香槟金书页框与四角花纹） */}
            <div
              className={`relative mx-[6px] -mt-[2px] overflow-hidden border-x shadow-[0_-10px_28px_rgba(8,12,24,0.20)] ${scrollBodyClass}`}
              style={{
                paddingBottom: 'calc(var(--safe-bottom) + 12px)',
                borderColor: goldHairline,
              }}
            >
              <ScrollAgedEdgeShading isNight={isNight} />
              {/* 书页古典香槟金细线内框 + 四角纹饰（呼应塔罗牌与共读手札语言） */}
              <div
                className="pointer-events-none absolute inset-[6px] rounded-[2px] border"
                style={{
                  bottom: 'calc(var(--safe-bottom) + 6px)',
                  borderColor: goldHairline,
                }}
              />
              <CornerFiligree corner="tl" size={12} className="pointer-events-none absolute left-2.5 top-2.5 opacity-55" style={{ color: goldAccent }} />
              <CornerFiligree corner="tr" size={12} className="pointer-events-none absolute right-2.5 top-2.5 opacity-55" style={{ color: goldAccent }} />
              <CornerFiligree
                corner="bl"
                size={12}
                className="pointer-events-none absolute left-2.5 opacity-45"
                style={{ bottom: 'calc(var(--safe-bottom) + 10px)', color: goldAccent }}
              />
              <CornerFiligree
                corner="br"
                size={12}
                className="pointer-events-none absolute right-2.5 opacity-45"
                style={{ bottom: 'calc(var(--safe-bottom) + 10px)', color: goldAccent }}
              />

              {/* 1. 书卷眉题栏：左侧书名，右侧古典进度数字 */}
              <div className="relative z-10 flex items-center justify-between gap-3 px-5 pb-2 pt-4">
                <div className="flex min-w-0 items-center gap-1.5">
                  <CompassStarIcon size={10} className="shrink-0" style={{ color: goldAccent }} />
                  <span
                    className="rr-serif truncate text-[12px] font-semibold tracking-[0.08em]"
                    style={{ color: theme.sheetInk }}
                  >
                    《{book.title}》
                  </span>
                </div>
                <span
                  className="rr-display flex shrink-0 items-center gap-1 text-[11.5px] font-semibold tabular-nums tracking-wider"
                  style={{ color: goldAccent }}
                >
                  <span className="text-[7.5px] opacity-75">✦</span>
                  {percent}%
                </span>
              </div>
              <div
                className="pointer-events-none relative z-10 mx-5 h-[1px]"
                style={{
                  background: `linear-gradient(90deg, transparent, ${goldHairline} 12%, ${goldHairline} 88%, transparent)`,
                }}
              />

              {/* 2. 三列等分书签导航条（直接排印在纸面上，极细香槟金竖线分隔） */}
              <div className="relative z-10 mx-4 grid grid-cols-3 items-center py-0.5">
                <button
                  onClick={onExit}
                  className="rr-serif relative flex items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-medium tracking-wider transition active:scale-95"
                  style={{ color: theme.sheetInk }}
                >
                  <AstrolabeBackIcon size={14} style={{ color: goldAccent }} />
                  <span>书架</span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-[1px] -translate-y-1/2"
                    style={{ backgroundColor: goldHairline }}
                  />
                </button>
                <button
                  onClick={() => { setMenuOpen(false); setChaptersOpen(true); }}
                  className="rr-serif relative flex items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-medium tracking-wider transition active:scale-95"
                  style={{ color: theme.sheetInk }}
                >
                  <TocScrollIcon size={14} style={{ color: goldAccent }} />
                  <span>目录</span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-[1px] -translate-y-1/2"
                    style={{ backgroundColor: goldHairline }}
                  />
                </button>
                <button
                  onClick={() => { setMenuOpen(false); setHighlightListOpen(true); }}
                  className="rr-serif flex items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-medium tracking-wider transition active:scale-95"
                  style={{ color: theme.sheetInk }}
                >
                  <InkBrushIcon size={13.5} style={{ color: goldAccent }} />
                  <span>划线</span>
                  {highlights.length > 0 && (
                    <span className="rr-display tabular-nums text-[11px] font-semibold" style={{ color: goldAccent }}>
                      {highlights.length}
                    </span>
                  )}
                </button>
              </div>

              {/* 星月细金线分隔（呼应共读设置页） */}
              <StarOrbitDivider tone={isNight ? 'dark' : 'light'} compact className="relative z-10 mx-5 my-0.5" />

              {/* 3. 古籍账页式三行对齐排版：字号 / 纸色 / 翻页 */}
              <div className="relative z-10 flex flex-col gap-2.5 px-5 pb-2 pt-2.5">
                {/* 字号：直接刻印在书页上的古典刻度标尺（保留点按方式，久要求的） */}
                <div className="flex items-center gap-3">
                  <span className="rr-serif w-10 shrink-0 text-[11px] tracking-[0.16em]" style={{ color: menuLabelInk }}>
                    字号
                  </span>
                  <div
                    className="flex h-[34px] flex-1 items-center border-y"
                    style={{ borderColor: goldHairline }}
                  >
                    <button
                      onClick={() => bumpFontSize(-1)}
                      disabled={fontSize <= READING_FONT_SIZES[0]}
                      className="flex h-full flex-1 items-center justify-center transition active:scale-95 disabled:opacity-25"
                      style={{ color: theme.sheetInk }}
                      aria-label="缩小字号"
                    >
                      <span className="rr-serif text-[14.5px] font-semibold">A</span>
                      <MinusRuneIcon size={9.5} className="-mt-1.5" />
                    </button>
                    <span
                      className="rr-display flex h-full w-20 items-center justify-center gap-2 text-[13.5px] font-semibold tabular-nums"
                      style={{ color: theme.sheetInk }}
                    >
                      <span className="text-[6.5px] opacity-65" style={{ color: goldAccent }}>◆</span>
                      <span>{fontSize}</span>
                      <span className="text-[6.5px] opacity-65" style={{ color: goldAccent }}>◆</span>
                    </span>
                    <button
                      onClick={() => bumpFontSize(1)}
                      disabled={fontSize >= READING_FONT_SIZES[READING_FONT_SIZES.length - 1]}
                      className="flex h-full flex-1 items-center justify-center transition active:scale-95 disabled:opacity-25"
                      style={{ color: theme.sheetInk }}
                      aria-label="放大字号"
                    >
                      <span className="rr-serif text-[14.5px] font-semibold">A</span>
                      <PlusRuneIcon size={9.5} className="-mt-1.5" />
                    </button>
                  </div>
                </div>

                {/* 纸色（日间 / 夜间，手动切不跟系统深色模式，久定的） */}
                <div className="flex items-center gap-3">
                  <span className="rr-serif w-10 shrink-0 text-[11px] tracking-[0.16em]" style={{ color: menuLabelInk }}>
                    纸色
                  </span>
                  <div className="grid flex-1 grid-cols-2 gap-2.5">
                    {([
                      ['day', '白昼棉纸', SunRuneIcon],
                      ['night', '暗夜烛光', MoonRuneIcon],
                    ] as const).map(([mode, label, Icon]) => {
                      const active = themeMode === mode;
                      return (
                        <button
                          key={mode}
                          onClick={() => onChangeThemeMode(mode)}
                          aria-pressed={active}
                          className={`rr-serif flex items-center justify-center gap-1.5 rounded-[2px] py-2 text-[12px] tracking-[0.06em] transition active:scale-95 ${
                            active ? `${scrollBtnActiveClass} font-semibold` : scrollBtnClass
                          }`}
                        >
                          <Icon size={13.5} className={active ? 'text-[#d8be8a]' : ''} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 翻页：与纸色严格等宽对齐的古典铭牌选项 */}
                <div className="flex items-center gap-3">
                  <span className="rr-serif w-10 shrink-0 text-[11px] tracking-[0.16em]" style={{ color: menuLabelInk }}>
                    翻页
                  </span>
                  <div className="grid flex-1 grid-cols-2 gap-2.5">
                    <button
                      onClick={() => onChangeFlipMode('horizontal')}
                      aria-pressed={flipMode === 'horizontal'}
                      className={`rr-serif flex items-center justify-center gap-1.5 rounded-[2px] py-2 text-[12px] tracking-[0.06em] transition active:scale-95 ${
                        flipMode === 'horizontal' ? `${scrollBtnActiveClass} font-semibold` : scrollBtnClass
                      }`}
                    >
                      <FlipHorizIcon size={13.5} className={flipMode === 'horizontal' ? 'text-[#d8be8a]' : ''} />
                      <span>左右滑</span>
                    </button>
                    <button
                      onClick={() => onChangeFlipMode('vertical')}
                      aria-pressed={flipMode === 'vertical'}
                      className={`rr-serif flex items-center justify-center gap-1.5 rounded-[2px] py-2 text-[12px] tracking-[0.06em] transition active:scale-95 ${
                        flipMode === 'vertical' ? `${scrollBtnActiveClass} font-semibold` : scrollBtnClass
                      }`}
                    >
                      <FlipVertIcon size={13.5} className={flipMode === 'vertical' ? 'text-[#d8be8a]' : ''} />
                      <span>上下滑</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 4. 古籍尾记提示 */}
              <div
                className="pointer-events-none relative z-10 mx-8 mt-1.5 h-[1px]"
                style={{
                  background: `linear-gradient(90deg, transparent, ${goldHairline} 20%, ${goldHairline} 80%, transparent)`,
                }}
              />
              <p
                className="rr-serif relative z-10 px-5 pb-1 pt-2 text-center text-[10px] tracking-[0.12em]"
                style={{ color: theme.sheetFaintInk }}
              >
                {flipMode === 'horizontal' ? '— 左右滑翻页 · 向下滑唤出此卷 —' : '— 上下滑阅读 · 向右滑唤出此卷 —'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ——— 目录（素纸卷轴 + 一体手撕毛边抽屉） ——— */}
      {chaptersOpen && (
        <div className="absolute inset-0 z-40 flex" onClick={() => setChaptersOpen(false)}>
          <div className="absolute inset-0 bg-[#060912]/44 backdrop-blur-[1px]" />
          <div
            className="rr-drawer-spring relative ml-auto flex h-full w-[82%] max-w-sm flex-col overflow-visible"
            onClick={event => event.stopPropagation()}
            style={{
              paddingTop: 'var(--safe-top)',
              paddingBottom: 'var(--safe-bottom)',
            }}
          >
            {/* 顶部素纸卷边 */}
            <ScrollRollerCap position="top" isNight={isNight} compact flushRight leftOverhangPx={12} />

            <div className="relative flex min-h-0 flex-1 flex-col overflow-visible">
              <TornParchmentBackdrop isNight={isNight} tornLeft />

              <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                <div className="relative px-4 py-3">
                  <div className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] uppercase" style={{ color: goldAccent }}>
                    <CompassStarIcon size={9} />
                    <span className="rr-display">INDEX · 卷目</span>
                  </div>
                  <p className="rr-serif mt-0.5 truncate text-[14.5px] font-bold" style={{ color: theme.sheetInk }}>{book.title}</p>
                  <p className="mt-0.5 text-[11px]" style={{ color: theme.sheetMutedInk }}>
                    {book.chaptersDetected ? `${book.chapters.length} 章 · 已阅 ${percent}%` : '这本 TXT 没识别出章节'}
                  </p>
                  <div
                    className="pointer-events-none absolute inset-x-3 bottom-0 h-[1px]"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${goldHairline} 14%, ${goldHairline} 86%, transparent)`,
                    }}
                  />
                </div>
                <div className="flex-1 overflow-y-auto no-scrollbar">
                  {book.chapters.map((item, index) => {
                    const isCurrent = index === chapterIndex;
                    return (
                      <button
                        key={`${item.start}_${index}`}
                        onClick={() => goToOffset(item.start)}
                        className={`rr-serif flex w-full items-center gap-2 border-b px-4 py-3 text-left text-[13.5px] transition active:opacity-75 ${
                          isCurrent ? 'font-bold' : ''
                        }`}
                        style={{
                          borderColor: goldHairline,
                          color: isCurrent ? (isNight ? '#dfd0ad' : '#78262c') : theme.sheetInk,
                          backgroundColor: isCurrent
                            ? (isNight ? 'rgba(206, 182, 136, 0.10)' : 'rgba(120, 38, 44, 0.06)')
                            : 'transparent',
                        }}
                      >
                        {isCurrent && <CompassStarIcon size={10} className="shrink-0" style={{ color: isNight ? '#ceb688' : '#78262c' }} />}
                        <span className="line-clamp-1 flex-1">{item.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 底部素纸卷边收口 */}
            <ScrollRollerCap position="bottom" isNight={isNight} compact flushRight leftOverhangPx={12} />
          </div>
        </div>
      )}

      {/* ——— 划线列表（素纸卷轴 + 一体手撕毛边长卷） ——— */}
      {highlightListOpen && (
        <div
          className="absolute inset-0 z-40 flex"
          onClick={() => { setHighlightListOpen(false); setExpandedColorId(null); }}
        >
          <div className="absolute inset-0 bg-[#060912]/44 backdrop-blur-[1px]" />
          <div
            className="rr-drawer-spring relative ml-auto flex h-full w-[85%] max-w-sm flex-col overflow-visible"
            onClick={event => event.stopPropagation()}
            style={{
              paddingTop: 'var(--safe-top)',
              paddingBottom: 'var(--safe-bottom)',
            }}
          >
            {/* 顶部素纸卷边 */}
            <ScrollRollerCap position="top" isNight={isNight} compact flushRight leftOverhangPx={12} />

            <div className="relative flex min-h-0 flex-1 flex-col overflow-visible">
              <TornParchmentBackdrop isNight={isNight} tornLeft />

              <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                <div className="relative px-4 py-3">
                  <div className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] uppercase" style={{ color: goldAccent }}>
                    <InkBrushIcon size={11} />
                    <span className="rr-display">MARGINALIA · 墨迹摘录</span>
                  </div>
                  <p className="rr-serif mt-0.5 truncate text-[14.5px] font-bold" style={{ color: theme.sheetInk }}>我的划线</p>
                  <p className="mt-0.5 text-[11px]" style={{ color: theme.sheetMutedInk }}>
                    {highlights.length > 0 ? `${highlights.length} 条 · 按书中先后排布` : '尚未落墨划线'}
                  </p>
                  <div
                    className="pointer-events-none absolute inset-x-3 bottom-0 h-[1px]"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${goldHairline} 14%, ${goldHairline} 86%, transparent)`,
                    }}
                  />
                </div>
                <div className="flex-1 overflow-y-auto no-scrollbar px-3 py-2.5">
              {highlights.length === 0 ? (
                <p className="rr-serif px-2 py-6 text-[12px] leading-relaxed" style={{ color: theme.sheetMutedInk }}>
                  在正文上长按，选「从这里划」，翻页后再长按一次定终点。
                  划线可以跨页，中间隔多少页都算同一条。
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {highlights.map(item => {
                    const swatch = resolveWatercolorSwatch(item.color);
                    const paletteOpen = expandedColorId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="relative rounded-[4px] border py-2.5 pl-3.5 pr-2.5 transition"
                        style={{
                          borderColor: goldHairline,
                          backgroundColor: isNight ? 'rgba(255, 255, 255, 0.03)' : 'rgba(255, 255, 253, 0.52)',
                        }}
                      >
                        {/* 左侧纤细水彩墨痕竖边 */}
                        <span
                          className="absolute bottom-2.5 left-1.5 top-2.5 w-[2.5px] rounded-full"
                          style={{ backgroundColor: swatch }}
                        />

                        {/* 划线原文：点一下直达书中对应位置 */}
                        <button
                          type="button"
                          onClick={() => {
                            setHighlightListOpen(false);
                            setExpandedColorId(null);
                            commitOffset(item.startOffset);
                          }}
                          className="w-full text-left"
                        >
                          <p
                            className="line-clamp-3 text-[12.5px] leading-relaxed"
                            style={{ color: theme.sheetInk }}
                          >
                            {highlightSummary(item.text, 120)}
                          </p>
                        </button>

                        {/* 单行清爽底栏：章/字数 + 单个小色滴(点开换色) + 问角色 + 删除 */}
                        <div className="mt-2 flex items-center gap-2.5">
                          <span className="truncate text-[10px] tabular-nums" style={{ color: theme.sheetFaintInk }}>
                            第{chapterIndexAtOffset(book.chapters, item.startOffset) + 1}章 · {item.endOffset - item.startOffset}字
                          </span>

                          <div className="ml-auto flex shrink-0 items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setExpandedColorId(prev => (prev === item.id ? null : item.id))}
                              aria-label="切换划线墨色"
                              aria-expanded={paletteOpen}
                              title="点此换色"
                              className="flex h-5 w-5 items-center justify-center rounded-full transition active:scale-90"
                              style={{
                                boxShadow: paletteOpen ? `0 0 0 1.5px ${goldAccent}` : 'none',
                              }}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-full"
                                style={{
                                  backgroundColor: swatch,
                                  boxShadow: `0 0 0 1px ${theme.swatchRing}`,
                                }}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => askAboutHighlight(item)}
                              className={`rr-serif flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-[10.5px] font-medium transition active:scale-95 ${scrollBtnClass}`}
                            >
                              <MarginNoteIcon size={11} />
                              <span>{discussionCharName ? `问${discussionCharName}` : '问角色'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => { onDeleteHighlight(item.id); showToast('划线已删除'); }}
                              aria-label="删除这条划线"
                              className="flex items-center justify-center p-0.5 opacity-75 transition hover:opacity-100 active:scale-90"
                              style={{ color: theme.dangerInk }}
                            >
                              <BurnAshIcon size={13} />
                            </button>
                          </div>
                        </div>

                        {/* 仅当点开色滴时，轻巧展开 4 色水彩盘，选完自动收起 */}
                        {paletteOpen && (
                          <div
                            className="rr-bubble-spring mt-2 flex items-center justify-between border-t pt-2"
                            style={{ borderColor: theme.dividerSoft }}
                          >
                            <span className="rr-serif text-[10px]" style={{ color: theme.sheetMutedInk }}>更换墨色</span>
                            {renderColorRow(
                              item.color,
                              color => {
                                setDraftColor(color);
                                onRecolorHighlight(item.id, color);
                                setExpandedColorId(null);
                              },
                              true,
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
              </div>
            </div>

            {/* 底部素纸卷边收口 */}
            <ScrollRollerCap position="bottom" isNight={isNight} compact flushRight leftOverhangPx={12} />
          </div>
        </div>
      )}

      {/* 读到最后一页时给个收尾提示，免得以为是卡住了。 */}
      {atBookEnd && !menuOpen && selection.mode === 'idle' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 pb-[calc(var(--safe-bottom)+7px)] text-center text-[10px]" style={{ color: theme.bandInk }}>
          已经是最后一页了
        </div>
      )}

      {/*
        讨论面板。**挂在最外层、绝对定位盖上去**，不是布局里的一块——
        正文那三层 flex 结构一个字节都不受它影响，分页测量照旧。
        别为了「看起来整齐」把它搬进上面那个 flex 容器里。
      */}
      {discussionReady && (
        <ReadingDiscussionPanel
          open={discussionOpen}
          charName={discussionCharName!}
          windowName={discussionWindowName!}
          theme={theme}
          themeMode={themeMode}
          messages={discussionMessages}
          pendingQuote={pendingQuote?.reference}
          sending={discussionSending}
          streamingText={discussionStreaming}
          errorText={discussionError}
          onClearQuote={() => setPendingQuote(undefined)}
          onSend={(text, reference) => onSendDiscussion(text, reference, pendingQuote?.range)}
          onStop={onStopDiscussion}
          onDismissError={onDismissDiscussionError}
          onDeleteMessage={onDeleteDiscussionMessage}
          onEditMessage={editMyMessage}
          emojis={discussionEmojis}
          emojiCategories={discussionEmojiCategories}
          draftSeed={draftSeed}
          onClose={() => setDiscussionOpen(false)}
        />
      )}
    </div>
  );
};

export default ReadingView;