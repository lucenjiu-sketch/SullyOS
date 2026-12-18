import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TokenImg from '../../components/os/TokenImg';
import type { CharacterProfile } from '../../types';
import {
  createDiscussionWindow,
  filterWindows,
  hasNewMessagesSinceMemoryArchive,
  markWindowMemoryArchived,
  MAX_WINDOW_NAME_CHARS,
  renameWindow,
  setWindowArchived,
  type ReadingArchiveScope,
  type ReadingWindowFilter,
} from './discussion';
import {
  formatArchiveSummaryPreview,
  type ReadingArchiveDraftMemory,
} from './archive';
import {
  ArchiveTomeIcon,
  BookmarkRibbonIcon,
  BurnAshIcon,
  CompassStarIcon,
  CornerFiligree,
  MemoryCrystalIcon,
  PageTurnChevron,
  QuillIcon,
  StarOrbitDivider,
  TarotSuitIcon,
  toRomanNumeral,
  UnsealScrollIcon,
  WaxSealIcon,
} from './GrimoireIcons';
import brassFeatherUrl from './assets/brass-feather.png';
import ReadingArchiveReview, { type ReadingArchiveChatCardOption } from './ReadingArchiveReview';
import { ReadingRoomStore } from './store';
import type { ReadingDiscussionWindow } from './types';
import './grimoire.css';

/**
 * 共读室 · 设置页（复古华丽魔法书 / 神秘学塔罗藏书阁风格）。
 *
 * 只管两件事：**选这次共读的角色**、**选这个角色名下的讨论窗口**。
 *
 * 不放划线列表（划线留在阅读页原位置，久要求的），不放书籍管理，
 * 也不发任何请求——讨论在阅读页的面板里进行，这里只负责选和管。
 *
 * ## 为什么窗口列表的重建要小心
 *
 * 列表重建会把滚动位置顶回最上面。久真机报过这个：选中靠下、需要滑动
 * 才点到的窗口之后，列表跳回顶部，要再滑一次才看得见选中态。
 * 两个原因都修掉了（见 `refreshWindows` 的注释，以及 App 那边
 * `handleSettingsError` 为什么必须是稳定引用）。
 * **往这里加 effect 时先想一遍：它会不会每次重渲染都重读一次窗口。**
 *
 * ## 选择为什么存在库里而不是 state
 *
 * 退出 App 再进来要还记得上次选了谁。存在 `ReadingRoomStore` 的 selection 表
 * （单行记录），不跟书绑定——换书不改选择，是久定的。
 */

export type ReadingArchiveExtractResult =
  | {
    status: 'empty';
    effectiveScope: ReadingArchiveScope;
    totalCount: number;
    hasCursor: boolean;
  }
  | {
    status: 'manual' | 'ok';
    drafts: ReadingArchiveDraftMemory[];
    chatCardSummary?: string;
    chatCardBooks: string[];
    chatCardChapter?: string;
    effectiveScope: ReadingArchiveScope;
    messageCount: number;
    totalCount: number;
    hasCursor: boolean;
    lastMessage?: { id: string; createdAt: number };
  };

interface Props {
  characters: CharacterProfile[];
  selectedCharId?: string;
  selectedWindowId?: string;
  onSelectChar: (charId: string) => void;
  onSelectWindow: (windowId: string | undefined) => void;
  onError: (title: string, detail: string) => void;
  /**
   * 第四期：从共读讨论原文一次性提取 1～N 条待确认的记忆卡片。
   * 支持增量（上次写入之后）或整窗。
   */
  onExtractWindowMemories: (
    window: ReadingDiscussionWindow,
    scope: ReadingArchiveScope,
  ) => Promise<ReadingArchiveExtractResult>;
  /**
   * 第四期：把用户确认过的记忆卡片直接写入记忆宫殿（零二次副 LLM 调用）或神经链接。
   * 抛错时不许留下半截状态——窗口由这边在成功之后才标记并推进游标。
   */
  onCommitWindowMemories: (
    window: ReadingDiscussionWindow,
    drafts: ReadingArchiveDraftMemory[],
    chatCard?: {
      sendToChat: boolean;
      summary: string;
      bookTitles: string[];
      chapterHint?: string;
    },
  ) => Promise<string>;
  /** 成功的提示。走 App 的 toast。 */
  onNotify: (message: string) => void;
}

const windowTimeLabel = (value: number): string => {
  const date = new Date(value);
  const pad = (input: number) => String(input).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** 正在改名的那个窗口。`draft` 是输入框里的字，没确定之前不碰原窗口。 */
interface RenameDraft {
  window: ReadingDiscussionWindow;
  draft: string;
}

/**
 * 「写进记忆」这件事的全部状态。null = 没在归档。
 *
 * **总结生成和写入是两个阶段，中间夹着用户确认。**
 * `generating` 为真时转圈；`summary` 有值就显示出来给她改；
 * `saving` 为真时正在跑记忆宫殿那条管线。
 *
 * `manual` 为真 = 副 LLM 没配，预览页开成空白手写模式。
 */
interface ArchiveFlow {
  window: ReadingDiscussionWindow;
  generating: boolean;
  saving: boolean;
  scope: ReadingArchiveScope;
  messageCount: number;
  totalMessageCount: number;
  canIncremental: boolean;
  lastMessage?: { id: string; createdAt: number };
  drafts?: ReadingArchiveDraftMemory[];
  chatCardSummary?: string;
  chatCardBooks: string[];
  chatCardChapter?: string;
  error?: string;
  manual: boolean;
}

/** 计算塔罗牌相对当前中心牌的循环偏移，支持任意数量角色形成均衡扇形轮转。 */
const getCircularOffset = (index: number, focusIndex: number, total: number): number => {
  let diff = index - focusIndex;
  if (total >= 3) {
    const half = total / 2;
    if (diff > half) diff -= total;
    if (diff < -half) diff += total;
  }
  return diff;
};

/** 3D 翻页动画时长（与 grimoire.css 的 520ms 保持一致）。 */
const PAGE_FLIP_DURATION_MS = 520;

const ReadingRoomSettings: React.FC<Props> = ({
  characters,
  selectedCharId,
  selectedWindowId,
  onSelectChar,
  onSelectWindow,
  onError,
  onExtractWindowMemories,
  onCommitWindowMemories,
  onNotify,
}) => {
  const [windows, setWindows] = useState<ReadingDiscussionWindow[]>([]);
  const [filter, setFilter] = useState<ReadingWindowFilter>('active');
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 改名弹窗。null = 没在改名。 */
  const [renaming, setRenaming] = useState<RenameDraft | null>(null);
  /** 「写进记忆」的流程状态。null = 没在归档。 */
  const [archiving, setArchiving] = useState<ArchiveFlow | null>(null);

  /** 魔法书 3D 翻页瞬态动效：纯视觉状态，不干扰业务逻辑与列表滚动。 */
  const [flipState, setFlipState] = useState<{
    direction: 'to-archived' | 'to-active';
    nonce: number;
  } | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const bookSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const deckSwipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => () => {
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
  }, []);

  const triggerFilterWithFlip = useCallback((next: ReadingWindowFilter) => {
    if (next === filter) return;
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    setFlipState({
      direction: next === 'archived' ? 'to-archived' : 'to-active',
      nonce: Date.now(),
    });
    setFilter(next);
    flipTimerRef.current = window.setTimeout(() => {
      setFlipState(null);
      flipTimerRef.current = null;
    }, PAGE_FLIP_DURATION_MS);
  }, [filter]);

  const selectedChar = useMemo(
    () => characters.find(char => char.id === selectedCharId),
    [characters, selectedCharId],
  );

  const selectedWindowObj = useMemo(
    () => (selectedWindowId ? windows.find(window => window.id === selectedWindowId) : undefined),
    [selectedWindowId, windows],
  );

  /**
   * 换角色就重读窗口。不同角色的窗口不能混在一起，所以不做跨角色缓存。
   *
   * 读完顺手决定停在哪一栏：全是已归档时停在空的「未归档」栏会让人
   * 以为窗口丢了。**这件事只在这里做一次**，不要再挂一个盯着 `windows`
   * 的 effect —— 那样归档 / 撤销归档改完列表，分栏会被强行切走，
   * 用户正看着的那一栏自己跳掉。
   */
  const refreshWindows = useCallback(async (charId: string | undefined) => {
    if (!charId) { setWindows([]); return; }
    setLoadingWindows(true);
    try {
      const rows = await ReadingRoomStore.listWindows(charId);
      setWindows(rows);
      if (rows.length > 0) {
        setFilter(rows.some(window => !window.archivedAt) ? 'active' : 'archived');
      }
    } catch (error: any) {
      onError('读不出这个角色的讨论窗口', error?.message || String(error));
      setWindows([]);
    } finally {
      setLoadingWindows(false);
    }
  }, [onError]);

  useEffect(() => { void refreshWindows(selectedCharId); }, [refreshWindows, selectedCharId]);

  const shown = useMemo(() => filterWindows(windows, filter), [windows, filter]);
  const activeCount = windows.filter(window => !window.archivedAt).length;
  const archivedCount = windows.length - activeCount;

  const handleCreateWindow = useCallback(async () => {
    if (!selectedCharId || busy) return;
    setBusy(true);
    try {
      const created = createDiscussionWindow(selectedCharId, windows);
      await ReadingRoomStore.saveWindow(created);
      setWindows(previous => [created, ...previous]);
      // 新建完直接选中它，省一次点击；若正停在右页（已归档）则顺滑翻回左页。
      if (filter !== 'active') {
        triggerFilterWithFlip('active');
      } else {
        setFilter('active');
      }
      onSelectWindow(created.id);
    } catch (error: any) {
      onError('新窗口没建成', error?.message || String(error));
    } finally {
      setBusy(false);
    }
  }, [busy, filter, onError, onSelectWindow, selectedCharId, triggerFilterWithFlip, windows]);

  const handleArchive = useCallback(async (window: ReadingDiscussionWindow, archived: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = setWindowArchived(window, archived);
      await ReadingRoomStore.saveWindow(updated);
      setWindows(previous => previous.map(item => (item.id === window.id ? updated : item)));
    } catch (error: any) {
      onError('归档状态没改上', error?.message || String(error));
    } finally {
      setBusy(false);
    }
  }, [busy, onError]);

  const handleDelete = useCallback(async (window: ReadingDiscussionWindow) => {
    if (busy) return;
    if (!globalThis.confirm?.(`删掉「${window.name}」？里面的讨论记录会一起删掉。`)) return;
    setBusy(true);
    try {
      await ReadingRoomStore.deleteWindow(window.id);
      setWindows(previous => previous.filter(item => item.id !== window.id));
      // 删掉的正好是选中那个，就把选择清空，不留一个指向空气的 id。
      if (selectedWindowId === window.id) onSelectWindow(undefined);
    } catch (error: any) {
      onError('窗口没删掉', error?.message || String(error));
    } finally {
      setBusy(false);
    }
  }, [busy, onError, onSelectWindow, selectedWindowId]);

  /**
   * 确定改名。
   *
   * `renameWindow` 在名字没真的变时返回同一个对象，这里靠 `===` 跳过写库——
   * 点开弹窗什么都没改就按确定，不该把这个窗口的 `updatedAt` 刷新（它会跳到列表最前）。
   */
  const handleRenameConfirm = useCallback(async () => {
    if (!renaming || busy) return;
    const updated = renameWindow(renaming.window, renaming.draft);
    if (updated === renaming.window) { setRenaming(null); return; }
    setBusy(true);
    try {
      await ReadingRoomStore.saveWindow(updated);
      setWindows(previous => previous.map(item => (item.id === updated.id ? updated : item)));
      setRenaming(null);
    } catch (error: any) {
      onError('名字没改上', error?.message || String(error));
    } finally {
      setBusy(false);
    }
  }, [busy, onError, renaming]);

  /**
   * 跑一次记忆卡片提取。开归档流程、切换范围和「重新生成」都走这里。
   *
   * **失败只记在 `archiving.error` 上，窗口一个字都不改。**
   */
  const runExtraction = useCallback(async (
    window: ReadingDiscussionWindow,
    scope: ReadingArchiveScope,
  ) => {
    const hasCursor = Boolean(
      window.memoryArchivedLastMessageId || typeof window.memoryArchivedLastMessageAt === 'number',
    );
    setArchiving({
      window,
      generating: true,
      saving: false,
      scope: hasCursor ? scope : 'full',
      messageCount: 0,
      totalMessageCount: 0,
      canIncremental: hasCursor,
      chatCardBooks: [],
      manual: false,
    });
    try {
      const result = await onExtractWindowMemories(window, scope);
      if (result.status === 'empty') {
        setArchiving(null);
        if (result.totalCount === 0) {
          onError('还没有讨论记录', '这个窗口还没有讨论记录，没什么可以写进记忆的。');
          return;
        }
        if (globalThis.confirm?.(
          `「${window.name}」上次写进记忆后没有新讨论。要重新整理整个窗口吗？`,
        )) {
          await runExtraction(window, 'full');
        }
        return;
      }
      setArchiving({
        window,
        generating: false,
        saving: false,
        scope: result.effectiveScope,
        messageCount: result.messageCount,
        totalMessageCount: result.totalCount,
        canIncremental: result.hasCursor,
        lastMessage: result.lastMessage,
        drafts: result.drafts,
        chatCardSummary: result.chatCardSummary,
        chatCardBooks: result.chatCardBooks,
        chatCardChapter: result.chatCardChapter,
        manual: result.status === 'manual',
      });
    } catch (error: any) {
      setArchiving(previous => ({
        window,
        generating: false,
        saving: false,
        scope: previous?.scope ?? (hasCursor ? scope : 'full'),
        messageCount: previous?.messageCount ?? 0,
        totalMessageCount: previous?.totalMessageCount ?? 0,
        canIncremental: hasCursor,
        lastMessage: previous?.lastMessage,
        drafts: previous?.drafts,
        chatCardSummary: previous?.chatCardSummary,
        chatCardBooks: previous?.chatCardBooks ?? [],
        chatCardChapter: previous?.chatCardChapter,
        error: error?.message || String(error),
        manual: false,
      }));
    }
  }, [onError, onExtractWindowMemories]);

  /**
   * 点「写进记忆」。
   *
   * - 有增量游标的窗口：默认只提取上次写入之后的新讨论（没新讨论时再询问是否重整整窗）。
   * - 旧版本已写过但没有游标的老窗口：先确认，按整窗跑一次并顺手记下位置，之后就支持增量。
   */
  const handleArchiveToMemory = useCallback(async (window: ReadingDiscussionWindow) => {
    if (busy || archiving) return;
    const isLegacyArchived = Boolean(window.memoryArchivedAt)
      && !window.memoryArchivedLastMessageId
      && typeof window.memoryArchivedLastMessageAt !== 'number';
    if (isLegacyArchived) {
      if (!globalThis.confirm?.(
        `「${window.name}」之前写过记忆（旧版本未记录写到哪条消息）。本次会重新整理整个窗口，写完后就会自动记住位置、以后只整理新讨论。继续吗？`,
      )) return;
      await runExtraction(window, 'full');
      return;
    }
    await runExtraction(window, 'incremental');
  }, [archiving, busy, runExtraction]);

  /**
   * 她确认之后，真正写入。
   *
   * 顺序是定的：**先写记忆，成功了才标记窗口并推进游标。**
   */
  const handleArchiveConfirm = useCallback(async (
    finalDrafts: ReadingArchiveDraftMemory[],
    chatCardOption: ReadingArchiveChatCardOption,
  ) => {
    if (!archiving || archiving.saving) return;
    const target = archiving.window;
    const lastMessage = archiving.lastMessage;
    const bookTitles = archiving.chatCardBooks;
    const chapterHint = archiving.chatCardChapter;
    setArchiving({ ...archiving, saving: true, error: undefined });
    let message: string;
    try {
      message = await onCommitWindowMemories(target, finalDrafts, {
        sendToChat: chatCardOption.sendToChat,
        summary: chatCardOption.summary,
        bookTitles,
        chapterHint,
      });
    } catch (error: any) {
      // 记忆没写进去。窗口保持原状，她改过的卡片留着，可以直接再点一次。
      setArchiving(previous => (previous && previous.window.id === target.id
        ? {
          ...previous,
          saving: false,
          drafts: finalDrafts,
          chatCardSummary: chatCardOption.summary,
          error: error?.message || String(error),
        }
        : previous));
      return;
    }
    try {
      const updated = markWindowMemoryArchived(
        target,
        formatArchiveSummaryPreview(finalDrafts),
        Date.now(),
        lastMessage,
      );
      await ReadingRoomStore.saveWindow(updated);
      setWindows(previous => previous.map(item => (item.id === target.id ? updated : item)));
      setArchiving(null);
      onNotify(message);
    } catch (error: any) {
      setArchiving(previous => (previous && previous.window.id === target.id
        ? {
          ...previous,
          saving: false,
          drafts: finalDrafts,
          error: `记忆已经写进去了，但这个窗口的状态没存上：${error?.message || String(error)}。`
            + '不用再写一次，重开共读室看一下这个窗口就好。',
        }
        : previous));
    }
  }, [archiving, onCommitWindowMemories, onNotify]);

  // ——— 塔罗牌组定位计算 ———
  const rawFocusIndex = useMemo(() => {
    const idx = characters.findIndex(char => char.id === selectedCharId);
    return idx >= 0 ? idx : 0;
  }, [characters, selectedCharId]);

  const stepTarotDeck = useCallback((delta: number) => {
    if (characters.length <= 1) return;
    const nextIdx = (rawFocusIndex + delta + characters.length) % characters.length;
    const target = characters[nextIdx];
    if (target) onSelectChar(target.id);
  }, [characters, onSelectChar, rawFocusIndex]);

  const handleDeckTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    if (touch) deckSwipeRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleDeckTouchEnd = (event: React.TouchEvent) => {
    const start = deckSwipeRef.current;
    deckSwipeRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || characters.length <= 1) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepTarotDeck(dx < 0 ? 1 : -1);
    }
  };

  // ——— 魔法书左右滑动翻页（严格横向手势门槛，避免纵向滑列表误触） ———
  const handleBookTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    if (touch) bookSwipeRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleBookTouchEnd = (event: React.TouchEvent) => {
    const start = bookSwipeRef.current;
    bookSwipeRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || !selectedCharId) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0 && filter === 'active') triggerFilterWithFlip('archived');
      if (dx > 0 && filter === 'archived') triggerFilterWithFlip('active');
    }
  };

  const isRightPage = filter === 'archived';

  return (
    <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar">
      <div className="relative px-3.5 pb-6 pt-2">
        {/* ——— 顶部占星眉批：优雅融入“当前共读契约”与共读对象 ——— */}
        <section className="relative">
          <div className="flex items-start justify-between gap-2 px-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] tracking-[0.22em] text-[#c9a45f]/85 uppercase">
                <CompassStarIcon size={11} className="shrink-0 text-[#dfb86e]" />
                <span className="rr-serif">共读对象 · ARCANA DECK</span>
              </div>
              <p className="rr-serif mt-1 truncate text-[15px] font-semibold tracking-wide text-[#f2dfb7]">
                {selectedChar ? selectedChar.name : '尚未择定共读之人'}
                <span className="mx-2 text-[#b99352]/65">✦</span>
                <span className="text-[12.5px] font-normal text-[#d8be8e]">
                  {selectedWindowId
                    ? selectedWindowObj?.name || '窗口已失效'
                    : '未选讨论手札'}
                </span>
              </p>
            </div>
            {characters.length > 1 && (
              <div className="mt-0.5 flex shrink-0 items-center gap-1 rounded-full border border-[#c9a45f]/30 bg-[#231812]/70 px-2 py-0.5 text-[10px] tabular-nums text-[#d6b578]">
                <span className="rr-display">{toRomanNumeral(rawFocusIndex + 1)}</span>
                <span className="opacity-45">/</span>
                <span className="rr-display opacity-75">{toRomanNumeral(characters.length)}</span>
              </div>
            )}
          </div>
          <p className="mt-1 px-1 text-[10px] leading-relaxed text-[#b59c77]/80">
            此契约全馆通用，换书不改；阅读时轻触书页右侧把手，即可共议划线。
          </p>

          {/* ——— 左上角扇形交错复古塔罗牌组 ——— */}
          {characters.length === 0 ? (
            <div className="relative mt-3 overflow-hidden rounded-lg border border-[#c7a05d]/30 bg-[#221711]/80 px-4 py-5 text-center">
              <CornerFiligree corner="tl" size={14} className="absolute left-1.5 top-1.5 text-[#c7a05d]/60" />
              <CornerFiligree corner="tr" size={14} className="absolute right-1.5 top-1.5 text-[#c7a05d]/60" />
              <CornerFiligree corner="bl" size={14} className="absolute bottom-1.5 left-1.5 text-[#c7a05d]/60" />
              <CornerFiligree corner="br" size={14} className="absolute bottom-1.5 right-1.5 text-[#c7a05d]/60" />
              <p className="rr-serif text-[12px] leading-relaxed text-[#cbb28a]">
                藏书阁尚无共读星牌。先去神经链接中创建一位角色，再回来抽选。
              </p>
            </div>
          ) : (
            <div
              className="relative mt-2 select-none"
              onTouchStart={handleDeckTouchStart}
              onTouchEnd={handleDeckTouchEnd}
            >
              {/* 牌组舞台：左上角星轨弧光衬底 + 交错塔罗扇形 */}
              <div className="relative mx-auto h-[196px] w-full max-w-[360px] overflow-visible">
                {/* 柔和暗金双线星轨底盘 */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 360 196"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M16 154 Q180 62 344 154"
                    stroke="#d2ae69"
                    strokeOpacity="0.22"
                    strokeWidth="0.9"
                  />
                  <path
                    d="M34 166 Q180 86 326 166"
                    stroke="#d2ae69"
                    strokeOpacity="0.16"
                    strokeWidth="0.7"
                    strokeDasharray="2.5 4.5"
                  />
                  {/* 左上角探出星芒装饰 */}
                  <circle cx="28" cy="24" r="14" stroke="#d2ae69" strokeOpacity="0.18" strokeWidth="0.7" />
                  <path d="M28 15L29.5 22.5L37 24L29.5 25.5L28 33L26.5 25.5L19 24L26.5 22.5L28 15Z" fill="#d8b572" fillOpacity="0.25" />
                </svg>

                {/* 两侧轻触翻牌按钮（多角色时方便单手切牌） */}
                {characters.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepTarotDeck(-1)}
                      aria-label="上一张角色牌"
                      className="absolute left-0 top-1/2 z-40 flex h-8 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#c9a45f]/30 bg-[#1a120d]/75 text-[#d9b879] transition active:scale-90"
                    >
                      <PageTurnChevron direction="left" size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepTarotDeck(1)}
                      aria-label="下一张角色牌"
                      className="absolute right-0 top-1/2 z-40 flex h-8 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#c9a45f]/30 bg-[#1a120d]/75 text-[#d9b879] transition active:scale-90"
                    >
                      <PageTurnChevron direction="right" size={13} />
                    </button>
                  </>
                )}

                {characters.map((char, index) => {
                  const picked = char.id === selectedCharId;
                  const rel = getCircularOffset(index, rawFocusIndex, characters.length);
                  const absRel = Math.abs(rel);
                  const visible = absRel <= 2;

                  // 扇形探出定位：选中牌居中置顶放大，左右牌逐层错落斜叠
                  let tx = 0;
                  let ty = -6;
                  let rot = 0;
                  let scale = 1.04;
                  let zIndex = 30;
                  let opacity = 1;
                  let brightness = 1;

                  if (rel === 0) {
                    tx = 0;
                    ty = picked ? -8 : -4;
                    rot = 0;
                    scale = picked ? 1.06 : 1.01;
                    zIndex = 30;
                  } else if (absRel === 1) {
                    tx = rel < 0 ? -74 : 74;
                    ty = 12;
                    rot = rel < 0 ? -13 : 13;
                    scale = 0.86;
                    zIndex = 20;
                    opacity = 0.94;
                    brightness = 0.86;
                  } else if (absRel === 2) {
                    tx = rel < 0 ? -128 : 128;
                    ty = 28;
                    rot = rel < 0 ? -24 : 24;
                    scale = 0.74;
                    zIndex = 10;
                    opacity = 0.74;
                    brightness = 0.72;
                  } else {
                    tx = rel < 0 ? -156 : 156;
                    ty = 38;
                    rot = rel < 0 ? -32 : 32;
                    scale = 0.65;
                    zIndex = 1;
                    opacity = 0;
                    brightness = 0.6;
                  }

                  const roman = toRomanNumeral(index + 1);

                  return (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => onSelectChar(char.id)}
                      aria-pressed={picked}
                      aria-label={`选择共读对象 ${char.name}`}
                      style={{
                        zIndex,
                        opacity,
                        pointerEvents: visible ? 'auto' : 'none',
                        filter: `brightness(${brightness})`,
                        transform: `translate3d(calc(-50% + ${tx}px), calc(-50% + ${ty}px), 0) rotate(${rot}deg) scale(${scale})`,
                      }}
                      className={`rr-tarot-card rr-parchment h-[162px] w-[112px] rounded-[7px] p-[5px] text-left focus:outline-none ${
                        picked ? 'rr-tarot-card--active' : 'rr-tarot-card--side'
                      }`}
                    >
                      {/* 牌面古典双线烫金内框 */}
                      <div
                        className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[4px] border px-1.5 py-1.5 ${
                          picked
                            ? 'border-[#9e7432]/85'
                            : 'border-[#9a7947]/55'
                        }`}
                      >
                        <CornerFiligree corner="tl" size={11} className="pointer-events-none absolute left-[2px] top-[2px] text-[#9b7334]/80" />
                        <CornerFiligree corner="tr" size={11} className="pointer-events-none absolute right-[2px] top-[2px] text-[#9b7334]/80" />
                        <CornerFiligree corner="bl" size={11} className="pointer-events-none absolute bottom-[2px] left-[2px] text-[#9b7334]/80" />
                        <CornerFiligree corner="br" size={11} className="pointer-events-none absolute bottom-[2px] right-[2px] text-[#9b7334]/80" />

                        {/* 顶部花色角标与罗马序号 */}
                        <div className="relative z-10 flex items-center justify-between px-0.5 text-[#6e4c21]">
                          <span className="flex items-center gap-0.5">
                            <TarotSuitIcon suit={index} size={10} className={picked ? 'text-[#8e2d25]' : 'text-[#876230]'} />
                            <span className="rr-display text-[9px] font-semibold tracking-wider">{roman}</span>
                          </span>
                          {picked ? (
                            <CompassStarIcon size={10} className="text-[#9e6c24]" />
                          ) : (
                            <TarotSuitIcon suit={index} size={9} className="opacity-55" />
                          )}
                        </div>

                        {/* 中央水彩羽化肖像拱窗（非生硬圆形裁切，边缘自然半融进羊皮纸） */}
                        <div className="relative mx-auto my-0.5 flex h-[92px] w-[84px] items-center justify-center">
                          {/* 极细占星拱门线框 */}
                          <div
                            className={`pointer-events-none absolute inset-0 rounded-t-full rounded-b-[4px] border ${
                              picked ? 'border-[#a67b36]/70' : 'border-[#9a7846]/45'
                            }`}
                          />
                          <div className="rr-tarot-portrait-frame absolute inset-[2px] rounded-t-full rounded-b-[3px]">
                            {char.avatar ? (
                              <div className="rr-tarot-portrait-mask relative h-full w-full">
                                <TokenImg
                                  value={char.avatar}
                                  alt={char.name}
                                  className="rr-tarot-portrait-img h-full w-full object-cover object-top"
                                />
                              </div>
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <span className="rr-serif text-[26px] font-semibold text-[#5b3d1e]/80">
                                  {char.name?.[0] || '星'}
                                </span>
                              </div>
                            )}
                            <div className="rr-tarot-portrait-paper-veil absolute inset-0" />
                          </div>
                        </div>

                        {/* 底部名牌铭文框 */}
                        <div className="relative z-10 border-t border-[#9a7744]/40 pt-1 text-center">
                          <span
                            className={`rr-serif block truncate text-[11px] leading-tight tracking-wide ${
                              picked ? 'font-bold text-[#3a1f0e]' : 'font-medium text-[#4e3824]'
                            }`}
                          >
                            {char.name}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 角色星点指示器（超过 5 位时也可直观看出总数并点选） */}
              {characters.length > 1 && (
                <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 px-4">
                  {characters.map(char => {
                    const picked = char.id === selectedCharId;
                    return (
                      <button
                        key={char.id}
                        type="button"
                        onClick={() => onSelectChar(char.id)}
                        title={char.name}
                        aria-label={`切换到 ${char.name}`}
                        className={`transition-all ${
                          picked
                            ? 'h-2 w-5 rounded-full bg-gradient-to-r from-[#b58942] via-[#e9ca85] to-[#b58942] shadow-[0_0_8px_rgba(226,184,102,0.55)]'
                            : 'h-1.5 w-1.5 rotate-45 bg-[#c7a05d]/35 hover:bg-[#c7a05d]/70'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        <StarOrbitDivider className="my-4 px-2" />

        {/* ——— 下方「讨论窗口」：偏轴摊开 + CSS 3D 翻页立体魔法书 ——— */}
        <section className="relative">
          {/* 书上方索引栏 + 标题 */}
          <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] text-[#c9a45f]/90 uppercase">
              <CompassStarIcon size={11} className="text-[#dfb86e]" />
              <span className="rr-serif text-[12px] font-semibold tracking-[0.14em] text-[#ebd4a4]">
                讨论手札 · GRIMOIRE
              </span>
            </div>

            {selectedCharId && (
              <div className="flex items-center gap-1 rounded-full border border-[#c7a05d]/30 bg-[#1f1510]/85 p-0.5">
                {([
                  ['active', '未归档', activeCount],
                  ['archived', '已归档', archivedCount],
                ] as const).map(([value, label, count]) => {
                  const active = filter === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => triggerFilterWithFlip(value)}
                      className={`rr-serif flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] transition-all active:scale-95 ${
                        active
                          ? 'bg-gradient-to-b from-[#d8b46e] to-[#ab813c] font-semibold text-[#241509] shadow-sm'
                          : 'text-[#c9b089]/80 hover:text-[#ebd5a7]'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="tabular-nums opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 精装厚重魔法书外壳 */}
          <div
            className="rr-grimoire-cover relative"
            onTouchStart={handleBookTouchStart}
            onTouchEnd={handleBookTouchEnd}
          >
            {/* 精装皮革封面四角黄铜包角 */}
            <CornerFiligree corner="tl" size={14} className="pointer-events-none absolute left-1 top-1 z-30 text-[#d8b46d]/70" />
            <CornerFiligree corner="tr" size={14} className="pointer-events-none absolute right-1 top-1 z-30 text-[#d8b46d]/70" />
            <CornerFiligree corner="bl" size={14} className="pointer-events-none absolute bottom-1 left-1 z-30 text-[#d8b46d]/70" />
            <CornerFiligree corner="br" size={14} className="pointer-events-none absolute bottom-1 right-1 z-30 text-[#d8b46d]/70" />

            {/* 书壳顶沿：左侧暗红丝带书签「新建窗口」+ 极细古典烫金顶沿装饰暗线 */}
            <div className="relative z-30 flex h-[34px] items-center justify-between overflow-visible">
              <button
                type="button"
                onClick={handleCreateWindow}
                disabled={!selectedCharId || busy}
                className="rr-ribbon-bookmark relative -mt-2 ml-2.5 flex shrink-0 items-center gap-1 px-3 pb-3 pt-1.5 text-[11px] font-semibold tracking-wide text-[#f6e4bc] transition-transform active:translate-y-0.5 disabled:opacity-40"
              >
                <BookmarkRibbonIcon size={12} className="text-[#f0cf89]" />
                <span className="rr-serif">新建窗口</span>
              </button>
              <div className="pointer-events-none flex min-w-0 flex-1 items-center pl-3 pr-8">
                <span className="h-[1px] flex-1 bg-gradient-to-r from-[#c7a05d]/35 via-[#c7a05d]/20 to-transparent" />
              </div>
            </div>

            {/* 斜搁在魔法书右上角的立体古铜雕花羽毛笔（纯装饰，不拦点击） */}
            <img
              src={brassFeatherUrl}
              alt=""
              aria-hidden="true"
              className="rr-brass-feather pointer-events-none absolute z-30 h-auto w-[150px] object-contain"
              style={{
                right: -4,
                top: 26,
                transform: 'rotate(51deg)',
                transformOrigin: 'center center',
              }}
            />

            {!selectedCharId ? (
              /* 尚未选角色时的羊皮纸扉页 */
              <div className="rr-parchment relative min-h-[200px] rounded-[5px] px-5 py-10 text-center">
                <div className="pointer-events-none absolute inset-2 rounded-[3px] border border-[#9c7842]/35" />
                <CompassStarIcon size={22} className="mx-auto text-[#9a7234]/75" />
                <p className="rr-serif mt-3 text-[13px] font-semibold text-[#3f2a17]">
                  请先在上方抽选一位共读对象
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#6b5035]">
                  讨论手札按角色各自成卷，不同角色的窗口彼此独立，互不混杂。
                </p>
              </div>
            ) : (
              /* 偏轴摊开双页 + 3D 立体翻页舞台 */
              <div className="rr-book-3d-stage relative flex min-h-[300px] items-stretch overflow-hidden rounded-[5px]">
                {/* 左侧露出页边（仅在查看「右页 · 已归档」时出现，点击翻回未归档） */}
                {isRightPage && (
                  <button
                    type="button"
                    onClick={() => triggerFilterWithFlip('active')}
                    aria-label="翻回左页：未归档窗口"
                    className="rr-peek-edge-left group relative z-10 flex w-[34px] shrink-0 flex-col items-center justify-center gap-2 border-r border-[#5c3e1f]/35 px-1 py-4 text-[#563a1e] transition active:brightness-95"
                  >
                    <PageTurnChevron direction="left" size={12} className="text-[#7c5328] transition-transform group-active:-translate-x-0.5" />
                    <span
                      className="rr-serif text-[10.5px] font-semibold tracking-[0.25em] text-[#4f341b]"
                      style={{ writingMode: 'vertical-rl' }}
                    >
                      未归档
                    </span>
                    <span className="rounded-full bg-[#6d4923]/15 px-1 py-0.5 text-[9.5px] font-semibold tabular-nums text-[#5b3c1d]">
                      {activeCount}
                    </span>
                  </button>
                )}

                {/* 当前摊开主书页 */}
                <div
                  key={filter}
                  className={`rr-parchment relative min-w-0 flex-1 px-3.5 pb-4 pt-5 ${
                    isRightPage
                      ? 'rr-page-stack-right rounded-r-[4px]'
                      : 'rr-page-stack-left rounded-l-[4px]'
                  } ${
                    flipState?.direction === 'to-archived'
                      ? 'rr-page-reveal-right'
                      : flipState?.direction === 'to-active'
                        ? 'rr-page-reveal-left'
                        : ''
                  }`}
                >
                  {/* 书页古典内框线 */}
                  <div className="pointer-events-none absolute inset-[6px] rounded-[2px] border border-[#9a7641]/30" />

                  {/* 书脊中缝立体凹陷阴影 */}
                  <div
                    className={`pointer-events-none absolute inset-y-0 w-7 ${
                      isRightPage
                        ? 'rr-spine-gutter-left left-0'
                        : 'rr-spine-gutter-right right-0'
                    }`}
                  />

                  {/* 页眉眉题 */}
                  <div className="relative z-10 mb-3 flex items-baseline justify-between border-b border-[#8f6c3a]/30 pb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="rr-display text-[10px] tracking-[0.18em] text-[#8a6533]">
                        {isRightPage ? 'FOLIO II' : 'FOLIO I'}
                      </span>
                      <span className="text-[#9e7a46]/50">·</span>
                      <span className="rr-serif text-[12.5px] font-bold tracking-wide text-[#352212]">
                        {isRightPage ? '已归档封存' : '未归档手札'}
                      </span>
                    </div>
                  </div>

                  {/* 书页正文：窗口手札列表 */}
                  <div className="relative z-10">
                    {loadingWindows ? (
                      <div className="flex flex-col items-center justify-center py-12 text-[#735638]">
                        <CompassStarIcon size={18} className="animate-spin text-[#a27939]" />
                        <p className="rr-serif mt-2 text-[12px]">正在翻检藏书目录…</p>
                      </div>
                    ) : shown.length === 0 ? (
                      <div className="rr-note-slip rounded-[4px] px-4 py-6 text-center">
                        <p className="rr-serif text-[12px] leading-relaxed text-[#5c422a]">
                          {filter === 'active'
                            ? `${selectedChar?.name || '这个角色'}名下还没有未归档的窗口，点书页上方暗红丝带「新建窗口」开一卷。`
                            : '右页尚为空白。归档过的窗口会妥善收进这里，不会删掉。'}
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {shown.map(window => {
                          const picked = window.id === selectedWindowId;
                          const hasNew = hasNewMessagesSinceMemoryArchive(window);
                          const highlight = !window.memoryArchivedAt || hasNew;
                          const memoryLabel = !window.lastMessageAt
                            ? '还没有讨论，写不了'
                            : !window.memoryArchivedAt
                              ? '写进记忆'
                              : hasNew
                                ? '有新讨论 · 写进记忆'
                                : '已写进记忆 · 再写一次';

                          return (
                            <div
                              key={window.id}
                              className={`rr-note-slip rounded-[4px] px-3 py-2.5 transition-all ${
                                picked ? 'rr-note-slip--picked' : ''
                              }`}
                            >
                              {/* 四角微细线痕 */}
                              {picked && (
                                <>
                                  <CornerFiligree corner="tl" size={10} className="pointer-events-none absolute left-0.5 top-0.5 text-[#9e5329]/75" />
                                  <CornerFiligree corner="br" size={10} className="pointer-events-none absolute bottom-0.5 right-0.5 text-[#9e5329]/75" />
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() => onSelectWindow(picked ? undefined : window.id)}
                                className="flex w-full items-start gap-2 text-left"
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="rr-serif block truncate text-[13.5px] font-bold tracking-wide text-[#2a1b0e]">
                                    {window.name}
                                  </span>
                                  {/* 预览只显示摘要，完整消息在 messages 表里。 */}
                                  <span
                                    className={`mt-1 block line-clamp-2 text-[11px] leading-relaxed ${
                                      window.lastMessagePreview ? 'text-[#543d27]' : 'italic text-[#8a7052]'
                                    }`}
                                  >
                                    {window.lastMessagePreview || '尚未落笔讨论'}
                                  </span>
                                  <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-[#7c6143]">
                                    <span className="tabular-nums">
                                      {window.lastMessageAt
                                        ? `最近 ${windowTimeLabel(window.lastMessageAt)}`
                                        : `建于 ${windowTimeLabel(window.createdAt)}`}
                                    </span>
                                    {window.archivedAt && (
                                      <span className="text-[#8a6537]">· 已归档</span>
                                    )}
                                    {window.memoryArchivedAt && (
                                      <span className="font-medium text-[#8b4520]">· 已入记忆</span>
                                    )}
                                  </span>
                                </span>
                                {picked && (
                                  <span className="mt-0.5 flex shrink-0 flex-col items-center text-[#8e2d25]" title="当前共读窗口">
                                    <WaxSealIcon size={21} />
                                  </span>
                                )}
                              </button>

                              {/* 精致纤细操作行：改名 / 归档（撤销归档） / 删除 */}
                              <div className="mt-2.5 flex items-center gap-3 border-t border-[#9a7846]/25 pt-2">
                                <button
                                  type="button"
                                  onClick={() => setRenaming({ window, draft: window.name })}
                                  disabled={busy}
                                  className="flex items-center gap-1 text-[11px] text-[#5c422a] transition hover:text-[#2b1a0c] active:scale-95 disabled:opacity-40"
                                >
                                  <QuillIcon size={12} />
                                  <span>改名</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleArchive(window, !window.archivedAt)}
                                  disabled={busy}
                                  className="flex items-center gap-1 text-[11px] text-[#5c422a] transition hover:text-[#2b1a0c] active:scale-95 disabled:opacity-40"
                                >
                                  {window.archivedAt ? (
                                    <>
                                      <UnsealScrollIcon size={12} />
                                      <span>撤销归档</span>
                                    </>
                                  ) : (
                                    <>
                                      <ArchiveTomeIcon size={12} />
                                      <span>归档</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(window)}
                                  disabled={busy}
                                  className="ml-auto flex items-center gap-1 text-[11px] text-[#8d2c25]/90 transition hover:text-[#6f1b15] active:scale-95 disabled:opacity-40"
                                >
                                  <BurnAshIcon size={12} />
                                  <span>删除</span>
                                </button>
                              </div>

                              {/*
                                「写进记忆」单独一行，和「归档」分开。
                                归档只是把窗口收起来（纯界面），写进记忆是真的改角色的脑子，
                                两件事混在一个按钮里会让撤销归档这个动作也被拖进总结流程。
                              */}
                              <button
                                type="button"
                                onClick={() => void handleArchiveToMemory(window)}
                                disabled={busy || !!archiving || !window.lastMessageAt}
                                className={`rr-serif mt-2 flex w-full items-center justify-center gap-1.5 rounded-[4px] py-2 text-[11.5px] font-semibold tracking-wide transition active:scale-[0.98] disabled:opacity-40 ${
                                  highlight && window.lastMessageAt
                                    ? 'rr-memory-highlight bg-gradient-to-r from-[#f3d9a4]/80 via-[#f8e6bd]/90 to-[#f3d9a4]/80 text-[#763214]'
                                    : 'border border-[#9a7947]/30 bg-[#e6d5b5]/65 text-[#664e35]'
                                }`}
                              >
                                <MemoryCrystalIcon size={13} className={highlight && window.lastMessageAt ? 'text-[#9e451d]' : 'text-[#7c6143]'} />
                                <span>{memoryLabel}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 页脚页码与翻页提示 */}
                  <div className="relative z-10 mt-4 flex items-center justify-between border-t border-[#8f6c3a]/20 pt-2 text-[9.5px] text-[#856947]">
                    <span className="rr-display tracking-widest">
                      — {isRightPage ? 'II' : 'I'} —
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerFilterWithFlip(isRightPage ? 'active' : 'archived')}
                      className="flex items-center gap-1 text-[#79562e] transition active:scale-95"
                    >
                      {isRightPage ? (
                        <>
                          <PageTurnChevron direction="left" size={10} />
                          <span>翻回未归档</span>
                        </>
                      ) : (
                        <>
                          <span>翻至已归档</span>
                          <PageTurnChevron direction="right" size={10} />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* 右侧露出页边（仅在查看「左页 · 未归档」时出现，点击翻往已归档） */}
                {!isRightPage && (
                  <button
                    type="button"
                    onClick={() => triggerFilterWithFlip('archived')}
                    aria-label="翻往右页：已归档窗口"
                    className="rr-peek-edge-right group relative z-10 flex w-[34px] shrink-0 flex-col items-center justify-center gap-2 border-l border-[#5c3e1f]/35 px-1 py-4 text-[#563a1e] transition active:brightness-95"
                  >
                    <PageTurnChevron direction="right" size={12} className="text-[#7c5328] transition-transform group-active:translate-x-0.5" />
                    <span
                      className="rr-serif text-[10.5px] font-semibold tracking-[0.25em] text-[#4f341b]"
                      style={{ writingMode: 'vertical-rl' }}
                    >
                      已归档
                    </span>
                    <span className="rounded-full bg-[#6d4923]/15 px-1 py-0.5 text-[9.5px] font-semibold tabular-nums text-[#5b3c1d]">
                      {archivedCount}
                    </span>
                  </button>
                )}

                {/* 真实 CSS 3D 翻页动画浮层（翻页瞬间扫过书脊并投下动态阴影） */}
                {flipState && (
                  <div
                    key={flipState.nonce}
                    className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
                    aria-hidden="true"
                  >
                    {/* 翻页投射在底页上的流动阴影 */}
                    <div
                      className="rr-flip-shadow-sweep absolute inset-0 bg-gradient-to-r from-[#1e1107]/45 via-[#2c1a0d]/25 to-[#1e1107]/45"
                    />
                    {/* 正在绕书脊 3D 翻转的实体羊皮纸页 */}
                    <div
                      className={`rr-parchment absolute inset-y-0 border border-[#8f6c3a]/40 ${
                        flipState.direction === 'to-archived'
                          ? 'rr-flip-leaf-to-right left-0 right-[34px] rounded-l-[4px]'
                          : 'rr-flip-leaf-to-left left-[34px] right-0 rounded-r-[4px]'
                      }`}
                    >
                      <div className="absolute inset-2 rounded-[2px] border border-[#9a7641]/25" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ——— 底部藏书馆典藏说明 ——— */}
        <div className="mt-5 flex gap-2 rounded-[6px] border border-[#c7a05d]/20 bg-[#1e1510]/65 px-3 py-2.5 text-[10px] leading-relaxed text-[#a8906e]">
          <ArchiveTomeIcon size={13} className="mt-0.5 shrink-0 text-[#c9a45f]/75" />
          <span>
            书、划线、窗口和讨论都会进备份（导出时选「文本」或「完整」）。
            导入备份会<b className="text-[#dfc28d]">覆盖</b>这里现有的书和讨论。
            归档只是收起来，不会删掉里面的内容。
            「写进记忆」是另一件事：那段话会存进角色的长期记忆，撤销归档不会把它删掉。
          </span>
        </div>
      </div>

      {/* ——— 写进记忆的预览 ——— */}
      {archiving && (
        <ReadingArchiveReview
          window={archiving.window}
          characterName={selectedChar?.name || '这个角色'}
          palaceEnabled={Boolean(selectedChar?.memoryPalaceEnabled)}
          generating={archiving.generating}
          saving={archiving.saving}
          drafts={archiving.drafts}
          chatCardSummary={archiving.chatCardSummary}
          chatCardBooks={archiving.chatCardBooks}
          scope={archiving.scope}
          messageCount={archiving.messageCount}
          totalMessageCount={archiving.totalMessageCount}
          canIncremental={archiving.canIncremental}
          error={archiving.error}
          manualHint={archiving.manual
            ? '记忆宫殿的副 LLM 还没配好，所以没法自动提取。可以自己写一条或多条记忆，确认后会存进角色的神经链接。'
            : undefined}
          onSwitchScope={nextScope => void runExtraction(archiving.window, nextScope)}
          onRegenerate={() => void runExtraction(archiving.window, archiving.scope)}
          onConfirm={(finalDrafts, chatCardOption) => void handleArchiveConfirm(finalDrafts, chatCardOption)}
          onCancel={() => { if (!archiving.saving) setArchiving(null); }}
        />
      )}

      {/* ——— 改名弹窗（复古羊皮纸信笺风） ——— */}
      {renaming && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-6"
          onClick={() => setRenaming(null)}
        >
          <div className="absolute inset-0 bg-[#0b0705]/70 backdrop-blur-[2px]" />
          <div
            className="rr-grimoire-cover relative w-full max-w-xs"
            onClick={event => event.stopPropagation()}
          >
            <div className="rr-parchment relative rounded-[6px] px-4 py-4">
              <CornerFiligree corner="tl" size={12} className="pointer-events-none absolute left-1.5 top-1.5 text-[#9a7335]/75" />
              <CornerFiligree corner="tr" size={12} className="pointer-events-none absolute right-1.5 top-1.5 text-[#9a7335]/75" />
              <CornerFiligree corner="bl" size={12} className="pointer-events-none absolute bottom-1.5 left-1.5 text-[#9a7335]/75" />
              <CornerFiligree corner="br" size={12} className="pointer-events-none absolute bottom-1.5 right-1.5 text-[#9a7335]/75" />

              <div className="mb-2.5 flex items-center gap-1.5">
                <QuillIcon size={14} className="text-[#855a27]" />
                <p className="rr-serif text-[13px] font-bold text-[#332010]">给这卷手札重题名</p>
              </div>
              <input
                value={renaming.draft}
                onChange={event => setRenaming({ ...renaming, draft: event.target.value })}
                maxLength={MAX_WINDOW_NAME_CHARS}
                autoFocus
                style={{ colorScheme: 'light' }}
                className="w-full rounded-[4px] border border-[#9a7744]/50 bg-[#fbf5e7]/90 px-3 py-2.5 text-[13px] text-[#2a1b0e] outline-none placeholder:text-[#9c8262] focus:border-[#8e2d25] focus:ring-1 focus:ring-[#c7954b]"
                placeholder={renaming.window.name}
              />
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#785c3e]">
                最多 {MAX_WINDOW_NAME_CHARS} 个字。留空就保持原来的名字；
                改名不影响里面已有的讨论记录。
              </p>
              <div className="mt-3.5 flex gap-2">
                <button
                  type="button"
                  onClick={handleRenameConfirm}
                  disabled={busy}
                  className="rr-serif flex-1 rounded-[5px] border border-[#c99e52]/60 bg-gradient-to-b from-[#7d2820] to-[#5e1c16] py-2.5 text-[13px] font-semibold tracking-wide text-[#f7e7c4] shadow-md transition active:scale-95 disabled:opacity-40"
                >
                  改好了
                </button>
                <button
                  type="button"
                  onClick={() => setRenaming(null)}
                  className="rr-serif rounded-[5px] border border-[#9a7744]/40 bg-[#e5d4b3]/80 px-4 py-2.5 text-[13px] text-[#4b3520] transition active:scale-95"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReadingRoomSettings;
