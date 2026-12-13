import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useOS } from '../context/OSContext';
import { ArrowLeft, Books, Plus, Trash, PencilSimple, TextAa, BookOpen, SlidersHorizontal, ImageSquare, Check } from '@phosphor-icons/react';
import { DB } from '../utils/db';
import { processImage } from '../utils/file';
import type { Emoji, EmojiCategory } from '../types';
import { ReadingRoomStore } from '../features/readingRoom/store';
import { parseReadingFile, READING_MAX_CHARS } from '../features/readingRoom/parse';
import { progressPercent } from '../features/readingRoom/paginate';
import { coverPalette, coverTitleLines, resolveCoverUrl } from '../features/readingRoom/layout';
import { sortHighlightsByPosition } from '../features/readingRoom/highlight';
import {
  applyMessageToWindow,
  createDiscussionMessage,
  emptySelection,
  reconcileSelection,
  recomputeWindowPreview,
  selectMessagesForMemoryArchive,
  sortMessagesByTime,
  type ReadingArchiveScope,
} from '../features/readingRoom/discussion';
import { runReadingTurn } from '../features/readingRoom/engine';
import {
  buildFallbackChatCardSummary,
  commitReadingMemoriesToPalace,
  createBlankReadingArchiveDraft,
  extractReadingCardBooks,
  extractReadingRoomArchiveBundle,
  formatReadingChatCardContent,
  formatReadingDateKey,
  isArchiveSummaryApiConfigured,
  readingArchiveFragmentId,
  type ReadingArchiveDraftMemory,
  type ReadingChatCardPayload,
} from '../features/readingRoom/archive';
import { resolveTurnExcerpt } from '../features/readingRoom/requestContext';
import ReadingView, { READING_FONT_SIZES, type ReadingFlipMode } from '../features/readingRoom/ReadingView';
import { resolveReadingThemeMode, type ReadingThemeMode } from '../features/readingRoom/theme';
import {
  describeDeleteConfirm,
  EMPTY_SHELF_SELECTION,
  isAllSelected,
  reconcileShelfSelection,
  selectedBooks,
  toggleSelectAll,
  toggleShelfSelection,
  type ShelfSelection,
} from '../features/readingRoom/shelf';
import ReadingRoomSettings, { type ReadingArchiveExtractResult } from '../features/readingRoom/ReadingRoomSettings';
import {
  readingRoomId,
  type ReadingBook,
  type ReadingDiscussionMessage,
  type ReadingDiscussionWindow,
  type ReadingEncoding,
  type ReadingHighlight,
  type ReadingMessageReference,
  type ReadingSelection,
} from '../features/readingRoom/types';
import { trackEvent } from '../utils/analytics';

/**
 * 共读室 · 书架 + 沉浸式阅读器 + 划线 + 讨论面板 + 设置。
 *
 * 讨论面板能发消息、能带划线引用，角色会回话（第二期接的真 API）。
 * 设置页能把一个窗口的讨论写进角色的记忆（第三期）。
 * 正文全程只留在本地 IndexedDB，不进任何 API 请求。
 *
 * ## 底栏只在书架和设置这两页出现
 *
 * 阅读页是整屏接管的（分页测量依赖正文区的真实高度，见 `ReadingView` 顶部注释），
 * **底栏不能挂到阅读页上**——那会让每页少排一两行字，并且测量容器和正文不再一致。
 * 阅读页回书架的路（菜单里那个「书架」按钮）原样保留。
 */

const FONT_SIZE_KEY = 'sullyos_reading_font_size';
const FLIP_MODE_KEY = 'sullyos_reading_flip_mode';
/** 日间 / 夜间。手动切、跨书记住，不跟系统深色模式（久定的）。 */
const THEME_MODE_KEY = 'sullyos_reading_theme_mode';
/** 共读室里的两个页面。阅读页不在这套里，它由 `openBook` 单独接管整屏。 */
type ReadingRoomTab = 'shelf' | 'settings';


const ENCODING_LABELS: Record<ReadingEncoding, string> = {
  'utf-8': 'UTF-8',
  gbk: 'GBK / GB18030',
  big5: 'Big5（繁体）',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE',
};
const RETRY_ENCODINGS: ReadingEncoding[] = ['utf-8', 'gbk', 'big5', 'utf-16le'];

/** 长按多久算「长按」。短于这个就是普通点击（打开书）。 */
const LONG_PRESS_MS = 460;

const formatCharCount = (count: number): string => (
  count >= 10_000 ? `${(count / 10_000).toFixed(1)} 万字` : `${count} 字`
);

const ReadingRoomApp: React.FC = () => {
  const { closeApp, addToast, showError, characters, apiConfig, userProfile, memoryPalaceConfig, updateCharacter } = useOS();

  const [tab, setTab] = useState<ReadingRoomTab>('shelf');
  const [books, setBooks] = useState<ReadingBook[]>([]);
  const [progressByBook, setProgressByBook] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const [openBook, setOpenBook] = useState<ReadingBook | null>(null);
  const [content, setContent] = useState('');
  const [initialOffset, setInitialOffset] = useState(0);
  /** 当前打开那本书的划线。全局共用，不分角色。 */
  const [highlights, setHighlights] = useState<ReadingHighlight[]>([]);
  /** 长按书封弹出的操作面板。 */
  const [actionBook, setActionBook] = useState<ReadingBook | null>(null);

  /**
   * 当前共读对象 + 讨论窗口。**应用级全局，不跟书绑定**（久定的）。
   * 落库在共读室的 selection 表，退出重进还记得。
   */
  const [selection, setSelection] = useState<ReadingSelection>(() => emptySelection());

  /**
   * 当前选中窗口的讨论消息和窗口本身。
   *
   * 窗口对象要留着：存消息时得用它算出新的预览（`applyMessageToWindow`），
   * 不然每发一条都要先回库读一次。
   */
  const [discussionMessages, setDiscussionMessages] = useState<ReadingDiscussionMessage[]>([]);
  const [discussionWindow, setDiscussionWindow] = useState<ReadingDiscussionWindow | null>(null);
  /** 正在等角色回话。 */
  const [discussionSending, setDiscussionSending] = useState(false);
  /** 这一轮的流式增量。 */
  const [discussionStreaming, setDiscussionStreaming] = useState('');
  /** 上一轮失败的原因。**失败不删用户消息**，只挂这条提示。 */
  const [discussionError, setDiscussionError] = useState<string | undefined>();
  /** 表情包清单。共读室允许发表情（久定的），所以要自己读一份。 */
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const [emojiCategories, setEmojiCategories] = useState<EmojiCategory[]>([]);

  /**
   * 这一轮生成的中断器。
   *
   * 切窗口、关 App、点停止都靠它。**也是「上一个窗口的流式不写进另一个窗口」
   * 的实现点**：切窗口时先 abort，正在飞的那轮就不会再落库。
   */
  const turnAbortRef = useRef<AbortController | null>(null);
  /** 这一轮属于哪个窗口。回复到达时比对一次，不等就丢掉。 */
  const turnWindowRef = useRef<string | null>(null);

  const [fontSize, setFontSize] = useState<number>(() => {
    const saved = Number(localStorage.getItem(FONT_SIZE_KEY));
    return READING_FONT_SIZES.includes(saved as typeof READING_FONT_SIZES[number]) ? saved : 20;
  });
  const [flipMode, setFlipMode] = useState<ReadingFlipMode>(() => (
    localStorage.getItem(FLIP_MODE_KEY) === 'vertical' ? 'vertical' : 'horizontal'
  ));
  const [themeMode, setThemeMode] = useState<ReadingThemeMode>(() => (
    resolveReadingThemeMode(localStorage.getItem(THEME_MODE_KEY))
  ));
  /** 书架管理模式（勾选 + 批量删）。退出时清掉勾选。 */
  const [managing, setManaging] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ShelfSelection>(EMPTY_SHELF_SELECTION);
  /** 正在删这一批。按着按钮不放会重复触发，用它挡掉。 */
  const [deletingBatch, setDeletingBatch] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  /** 换封面用的相册选择框。和导入 TXT 那个分开，accept 不一样。 */
  const coverInputRef = useRef<HTMLInputElement>(null);
  /** 正在给哪本书换封面。选完图片要用它定位，所以不能跟着面板一起关掉。 */
  const coverTargetRef = useRef<ReadingBook | null>(null);
  /** 上次导入的原始字节，供「换个编码重读」复用，不必让用户再选一次文件。 */
  const lastBufferRef = useRef<{ bookId: string; fileName: string; buffer: ArrayBuffer } | null>(null);
  const longPressRef = useRef<{ timer: number | null; fired: boolean }>({ timer: null, fired: false });

  const refreshShelf = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, progress] = await Promise.all([
        ReadingRoomStore.listBooks(),
        ReadingRoomStore.listProgress(),
      ]);
      setBooks(rows);
      setProgressByBook(Object.fromEntries(progress.map(row => [row.bookId, row.offset])));
    } catch (error: any) {
      showError?.('共读室打不开本地书架', error?.message || String(error));
    } finally {
      setLoading(false);
    }
  }, [showError]);
  useEffect(() => { void refreshShelf(); }, [refreshShelf]);

  /**
   * 进 App 时恢复上次选的角色和窗口，顺手修掉失效的那部分。
   *
   * 为什么要修：角色存在主库、窗口存在共读室库，两边各自都可能被删。
   * 存下来的 id 指向空气时，界面会显示一个点不动的选中态，看着像坏了。
   * 这里跑一遍 `reconcileSelection`，改动了才回写（它在没变化时返回同一个对象）。
   *
   * 这个 effect 只在角色名单就绪后跑一次性校正，所以依赖里带 `characters`。
   */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = await ReadingRoomStore.getSelection() || emptySelection();
        const windows = stored.charId ? await ReadingRoomStore.listWindows(stored.charId) : [];
        if (cancelled) return;
        const fixed = reconcileSelection(stored, characters.map(char => char.id), windows);
        setSelection(fixed);
        if (fixed !== stored) await ReadingRoomStore.saveSelection(fixed);
      } catch (error) {
        // 读不出选择不该把整个共读室挡住：书架照样能用，设置页重新选一次就好。
        console.warn('[ReadingRoom] 当前选择没读出来', error);
      }
    })();
    return () => { cancelled = true; };
  }, [characters]);


  useEffect(() => { localStorage.setItem(FONT_SIZE_KEY, String(fontSize)); }, [fontSize]);
  useEffect(() => { localStorage.setItem(FLIP_MODE_KEY, flipMode); }, [flipMode]);
  useEffect(() => { localStorage.setItem(THEME_MODE_KEY, themeMode); }, [themeMode]);
  useEffect(() => () => {
    if (longPressRef.current.timer !== null) window.clearTimeout(longPressRef.current.timer);
  }, []);

  const importBuffer = useCallback(async (
    fileName: string,
    buffer: ArrayBuffer,
    options: { bookId?: string; encoding?: ReadingEncoding } = {},
  ) => {
    const parsed = parseReadingFile(fileName, buffer, options.encoding);
    if (!parsed.content.trim()) {
      addToast('这个文件里没读到文字，可能不是纯文本 TXT', 'error');
      return null;
    }
    const now = Date.now();
    const existing = options.bookId ? books.find(book => book.id === options.bookId) : undefined;
    const book: ReadingBook = {
      id: options.bookId || readingRoomId('book'),
      // 重新解码不覆盖用户已经改过的书名。
      title: existing?.title || parsed.title,
      author: existing?.author,
      fileName,
      charCount: parsed.content.length,
      encoding: parsed.encoding,
      chapters: parsed.chapters,
      chaptersDetected: parsed.chaptersDetected,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await ReadingRoomStore.saveBook(book, parsed.content);
    lastBufferRef.current = { bookId: book.id, fileName, buffer };

    if (parsed.truncated) {
      addToast(`这本书超过 ${(READING_MAX_CHARS / 10_000).toFixed(0)} 万字，只存了前面一部分`, 'info');
    }
    if (parsed.suspectGarbled) {
      addToast('文字看起来有点乱，长按书封可以换个编码重读', 'info');
    } else if (!parsed.chaptersDetected) {
      addToast('这本 TXT 没识别出章节目录，整本当成一章来读', 'info');
    }
    await refreshShelf();
    return book;
  }, [addToast, books, refreshShelf]);

  const handlePickFile = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      const book = await importBuffer(file.name, await file.arrayBuffer());
      if (book) {
        trackEvent('共读室导入 TXT', { chapters: book.chaptersDetected ? 'detected' : 'none' });
        addToast(`《${book.title}》已放进书架`, 'success');
      }
    } catch (error: any) {
      showError?.('这本 TXT 没能导入', error?.message || String(error));
    } finally {
      setImporting(false);
    }
  }, [addToast, importBuffer, showError]);

  const handleReopenWithEncoding = useCallback(async (book: ReadingBook, encoding: ReadingEncoding) => {
    const cached = lastBufferRef.current;
    if (!cached || cached.bookId !== book.id) {
      // 原始字节只在本次会话里缓存：重开 App 后换编码要重新选一次文件。
      addToast('换编码需要重新选一次这本 TXT 文件', 'info');
      setActionBook(null);
      fileInputRef.current?.click();
      return;
    }
    setImporting(true);
    try {
      await importBuffer(cached.fileName, cached.buffer, { bookId: book.id, encoding });
      addToast(`已按 ${ENCODING_LABELS[encoding]} 重读`, 'success');
      setActionBook(null);
    } catch (error: any) {
      showError?.('换编码没成功', error?.message || String(error));
    } finally {
      setImporting(false);
    }
  }, [addToast, importBuffer, showError]);

  const handleOpenBook = useCallback(async (book: ReadingBook) => {
    try {
      const [text, progress, marks] = await Promise.all([
        ReadingRoomStore.getContent(book.id),
        ReadingRoomStore.getProgress(book.id),
        ReadingRoomStore.listHighlights(book.id),
      ]);
      if (text === null) {
        addToast('这本书的正文找不到了，请重新导入', 'error');
        return;
      }
      setInitialOffset(progress?.offset || 0);
      setContent(text);
      setHighlights(marks);
      setOpenBook(book);
      trackEvent('共读室打开书');
    } catch (error: any) {
      showError?.('打不开这本书', error?.message || String(error));
    }
  }, [addToast, showError]);

  const handleDeleteBook = useCallback(async (book: ReadingBook) => {
    if (!window.confirm(`把《${book.title}》从书架删掉？正文和阅读进度会一起删除。`)) return;
    try {
      await ReadingRoomStore.deleteBook(book.id);
      setActionBook(null);
      if (openBook?.id === book.id) { setOpenBook(null); setContent(''); }
      await refreshShelf();
      addToast('已从书架移除', 'success');
    } catch (error: any) {
      showError?.('没能删掉这本书', error?.message || String(error));
    }
  }, [addToast, openBook, refreshShelf, showError]);

  const handleRename = useCallback(async (book: ReadingBook) => {
    const title = window.prompt('这本书叫什么？', book.title)?.trim();
    setActionBook(null);
    if (!title || title === book.title) return;
    try {
      await ReadingRoomStore.saveBook({ ...book, title, updatedAt: Date.now() });
      await refreshShelf();
    } catch (error: any) {
      showError?.('改名没保存上', error?.message || String(error));
    }
  }, [refreshShelf, showError]);

  /**
   * 换封面：把 coverUrl 写进书记录。传 undefined 就是恢复默认渐变封面。
   *
   * 不做乐观更新——封面是一张图，等落库再刷新书架只差一瞬，
   * 而「界面换了但其实没存上」在这里特别容易让人以为成功了。
   */
  const applyCover = useCallback(async (book: ReadingBook, coverUrl: string | undefined) => {
    try {
      await ReadingRoomStore.saveBook({ ...book, coverUrl, updatedAt: Date.now() });
      await refreshShelf();
      addToast(coverUrl ? '封面换好了' : '已恢复默认封面', 'success');
    } catch (error: any) {
      showError?.('封面没保存上', error?.message || String(error));
    }
  }, [addToast, refreshShelf, showError]);

  /** 从相册选一张图当封面。压到 400px 宽再存，和项目里换头像同一条路。 */
  const handlePickCover = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // 先清空 input：同一张图连选两次也要能触发 onChange。
    event.target.value = '';
    const book = coverTargetRef.current;
    coverTargetRef.current = null;
    if (!file || !book) return;
    try {
      /*
       * 400px 宽足够：书架一行三本，单个封面在手机上也就 120px 左右。
       * 压缩这一步不能省——原图动辄两三 MB，而封面是 data URL 整条进备份的。
       */
      const dataUrl = await processImage(file, { maxWidth: 400, quality: 0.85 });
      await applyCover(book, dataUrl);
    } catch (error: any) {
      showError?.('这张图没能用作封面', error?.message || String(error));
    }
  }, [applyCover, showError]);

  /** 粘一个图床链接当封面。只认 http(s)，其它协议挡在 resolveCoverUrl 里。 */
  const handlePasteCover = useCallback(async (book: ReadingBook) => {
    const input = window.prompt('粘贴图片链接（http 或 https 开头）', book.coverUrl?.startsWith('http') ? book.coverUrl : '');
    if (input === null) return;
    const trimmed = input.trim();
    if (!trimmed) return;
    if (!resolveCoverUrl(trimmed)) {
      addToast('这个链接用不了，要以 http:// 或 https:// 开头', 'error');
      return;
    }
    setActionBook(null);
    await applyCover(book, trimmed);
  }, [addToast, applyCover]);

  /*
   * 书架变了就把勾选对一遍（换封面会刷新书架、恢复备份会整批换掉）。
   * `reconcileShelfSelection` 没变化时返回同一个集合，所以这个 effect
   * 不会自己把自己再触发一次。
   */
  useEffect(() => {
    setSelectedIds(previous => reconcileShelfSelection(previous, books));
  }, [books]);

  /** 退出管理模式。勾选一并清掉——下次进来重新选，不留上次的残留。 */
  const exitManaging = useCallback(() => {
    setManaging(false);
    setSelectedIds(EMPTY_SHELF_SELECTION);
  }, []);

  /**
   * 批量删除。
   *
   * 两件刻意的事：
   * - 确认框把书名列出来（`describeDeleteConfirm`）。勾错了只看数字看不出来，
   *   而删完没有退路。
   * - 整批走 `deleteBooks` 一个事务，不是循环单删——避免「删到一半失败，
   *   前几本已经没了」这种她无法判断的状态。
   */
  const handleDeleteSelected = useCallback(async () => {
    const targets = selectedBooks(selectedIds, books);
    if (targets.length === 0 || deletingBatch) return;
    if (!window.confirm(describeDeleteConfirm(targets))) return;
    setDeletingBatch(true);
    try {
      await ReadingRoomStore.deleteBooks(targets.map(book => book.id));
      // 正在读的那本被删了就退回书架，否则会停在一本已经不存在的书上。
      if (openBook && targets.some(book => book.id === openBook.id)) {
        setOpenBook(null);
        setContent('');
      }
      await refreshShelf();
      exitManaging();
      addToast(`已删掉 ${targets.length} 本`, 'success');
    } catch (error: any) {
      showError?.('这批书没能删掉', error?.message || String(error));
    } finally {
      setDeletingBatch(false);
    }
  }, [addToast, books, deletingBatch, exitManaging, openBook, refreshShelf, selectedIds, showError]);

  /** 翻页时就落库，不等退出——手机上随时可能被系统回收。 */
  const persistProgress = useCallback((bookId: string, offset: number) => {
    void ReadingRoomStore.saveProgress({ bookId, offset, updatedAt: Date.now() })
      .catch(error => console.warn('[ReadingRoom] 阅读进度没存上', error));
    setProgressByBook(previous => ({ ...previous, [bookId]: offset }));
  }, []);

  /**
   * 新建一条划线。
   *
   * 本地状态先更新（界面立刻出底色），再落库。写失败时回滚并提示——
   * 不能让用户看见一条其实没存上的划线。
   */
  const handleCreateHighlight = useCallback(async (
    range: { startOffset: number; endOffset: number; text: string; color: string },
  ) => {
    if (!openBook) return;
    const now = Date.now();
    const record: ReadingHighlight = {
      id: readingRoomId('hl'),
      bookId: openBook.id,
      ...range,
      createdAt: now,
      updatedAt: now,
    };
    setHighlights(previous => sortHighlightsByPosition([...previous, record]));
    try {
      await ReadingRoomStore.saveHighlight(record);
    } catch (error: any) {
      setHighlights(previous => previous.filter(item => item.id !== record.id));
      showError?.('划线没保存上', error?.message || String(error));
    }
  }, [openBook, showError]);

  const handleDeleteHighlight = useCallback(async (highlightId: string) => {
    const removed = highlights.find(item => item.id === highlightId);
    setHighlights(previous => previous.filter(item => item.id !== highlightId));
    try {
      await ReadingRoomStore.deleteHighlight(highlightId);
    } catch (error: any) {
      if (removed) setHighlights(previous => sortHighlightsByPosition([...previous, removed]));
      showError?.('划线没删掉', error?.message || String(error));
    }
  }, [highlights, showError]);

  /**
   * 改一条划线的颜色。
   *
   * 和新建划线同一个套路：本地先变色，写失败再退回原来的颜色。
   * `saveHighlight` 是整条 put，所以要把原记录完整带上，只换 color。
   */
  const handleRecolorHighlight = useCallback(async (highlightId: string, color: string) => {
    const target = highlights.find(item => item.id === highlightId);
    if (!target || target.color === color) return;
    const previousColor = target.color;
    const updated: ReadingHighlight = { ...target, color, updatedAt: Date.now() };
    setHighlights(previous => previous.map(item => (item.id === highlightId ? updated : item)));
    try {
      await ReadingRoomStore.saveHighlight(updated);
    } catch (error: any) {
      setHighlights(previous => previous.map(item => (
        item.id === highlightId ? { ...item, color: previousColor } : item
      )));
      showError?.('划线颜色没保存上', error?.message || String(error));
    }
  }, [highlights, showError]);

  /**
   * 落库一次新的选择。
   *
   * 本地 state 先更新（界面立刻有反馈），写失败只提示、不回滚——
   * 这个选择重选一次的成本很低，回滚反而会让选中态来回跳。
   */
  const persistSelection = useCallback((patch: Partial<ReadingSelection>) => {
    setSelection(previous => {
      const next: ReadingSelection = { ...previous, ...patch, updatedAt: Date.now() };
      void ReadingRoomStore.saveSelection(next)
        .catch(error => showError?.('这次的选择没存上', error?.message || String(error)));
      return next;
    });
  }, [showError]);

  /**
   * 设置页的报错出口。
   *
   * **必须是稳定引用**：设置页用它当 `refreshWindows` 的依赖，而那个函数
   * 又是读窗口那个 effect 的依赖。这里每次渲染新建一个箭头函数的话，
   * 每次重渲染都会重读一遍窗口列表、把列表整个换掉，
   * 滚动位置就被顶回最上面——选中靠下的窗口后要再滑一次才看得见选中态。
   */
  const handleSettingsError = useCallback((title: string, detail: string) => {
    showError?.(title, detail);
  }, [showError]);

  /** 设置页的成功提示出口。也必须是稳定引用，理由同上。 */
  const handleSettingsNotify = useCallback((message: string) => {
    addToast?.(message, 'success');
  }, [addToast]);

  /**
   * 第四期 · 从共读讨论原文一次性提取 1～N 条待确认的记忆卡片。
   * 支持增量（上次写入之后的新讨论）与整窗两种范围。
   */
  const handleExtractWindowMemories = useCallback(async (
    window: ReadingDiscussionWindow,
    scope: ReadingArchiveScope,
  ): Promise<ReadingArchiveExtractResult> => {
    const char = characters.find(item => item.id === window.charId);
    if (!char) throw new Error('这个窗口的角色找不到了');
    const allMessages = await ReadingRoomStore.listMessages(window.id);
    const selected = selectMessagesForMemoryArchive(allMessages, window, scope);
    if (selected.messages.length === 0) {
      return {
        status: 'empty',
        effectiveScope: selected.effectiveScope,
        totalCount: selected.totalCount,
        hasCursor: selected.hasCursor,
      };
    }
    const lastMsg = selected.messages[selected.messages.length - 1];
    const lastMessage = { id: lastMsg.id, createdAt: lastMsg.createdAt };
    const { bookTitles: chatCardBooks, lastChapter: chatCardChapter } = extractReadingCardBooks(selected.messages);
    if (!isArchiveSummaryApiConfigured(memoryPalaceConfig.lightLLM)) {
      return {
        status: 'manual',
        drafts: [createBlankReadingArchiveDraft(formatReadingDateKey(lastMsg.createdAt))],
        chatCardSummary: '',
        chatCardBooks,
        chatCardChapter,
        effectiveScope: selected.effectiveScope,
        messageCount: selected.messages.length,
        totalCount: selected.totalCount,
        hasCursor: selected.hasCursor,
        lastMessage,
      };
    }
    const bundle = await extractReadingRoomArchiveBundle({
      lightLLM: memoryPalaceConfig.lightLLM,
      characterName: char.name,
      userName: userProfile.name,
      windowName: window.name,
      messages: selected.messages,
    });
    return {
      status: 'ok',
      drafts: bundle.drafts,
      chatCardSummary: bundle.chatCardSummary
        || buildFallbackChatCardSummary(bundle.drafts, chatCardBooks, window.name),
      chatCardBooks,
      chatCardChapter,
      effectiveScope: selected.effectiveScope,
      messageCount: selected.messages.length,
      totalCount: selected.totalCount,
      hasCursor: selected.hasCursor,
      lastMessage,
    };
  }, [characters, memoryPalaceConfig.lightLLM, userProfile.name]);

  /**
   * 第四期 · 把用户确认过的记忆卡片直接写入记忆宫殿（零二次副 LLM 调用）或神经链接，
   * 成功后按开关顺手发一张简洁共读小卡片到该角色的私聊窗口。
   *
   * - 开了记忆宫殿：直接向量化去重入库 + 建关联 + 巩固，并用带 palaceMemoryId 的条目同步进神经链接；
   * - 没开记忆宫殿：把确认好的每条卡片存进神经链接（mood = 'reading'）。
   */
  const handleCommitWindowMemories = useCallback(async (
    window: ReadingDiscussionWindow,
    drafts: ReadingArchiveDraftMemory[],
    chatCard?: {
      sendToChat: boolean;
      summary: string;
      bookTitles: string[];
      chapterHint?: string;
    },
  ): Promise<string> => {
    const char = characters.find(item => item.id === window.charId);
    if (!char) throw new Error('这个窗口的角色找不到了');
    const validDrafts = drafts
      .map(item => ({ ...item, content: item.content.trim() }))
      .filter(item => item.content.length > 0);
    if (validDrafts.length === 0) throw new Error('没有可以写进记忆的内容');

    const maybeSendChatCard = async (savedCount: number): Promise<string> => {
      if (!chatCard?.sendToChat) return '';
      const summaryText = chatCard.summary.trim()
        || buildFallbackChatCardSummary(validDrafts, chatCard.bookTitles, window.name);
      if (!summaryText) return '';
      const cardDate = validDrafts[validDrafts.length - 1]?.date
        || formatReadingDateKey(window.lastMessageAt || Date.now());
      const payload: ReadingChatCardPayload = {
        bookTitles: chatCard.bookTitles,
        windowName: window.name,
        summary: summaryText,
        date: cardDate,
        memoryCount: Math.max(1, savedCount),
        chapterHint: chatCard.chapterHint,
      };
      try {
        await DB.saveMessage({
          charId: char.id,
          role: 'system',
          type: 'reading_card',
          content: formatReadingChatCardContent(payload),
          metadata: {
            source: 'reading_room',
            readingCard: payload,
          },
        });
        return '，并已发了一张共读小卡片到私聊';
      } catch (error) {
        console.warn('[ReadingRoom] 私聊共读卡片发送失败（记忆已成功写入）', error);
        return '（记忆已存好，但私聊小卡片没发出去）';
      }
    };

    if (char.memoryPalaceEnabled) {
      const embedding = memoryPalaceConfig.embedding;
      if (!embedding?.baseUrl || !embedding?.apiKey || !embedding?.model) {
        throw new Error(`${char.name}开了记忆宫殿，但宫殿的向量 API 还没配好。可以去设置里配，或者先关掉这个角色的记忆宫殿只存神经链接`);
      }
      const committed = await commitReadingMemoriesToPalace({
        drafts: validDrafts,
        charId: char.id,
        charName: char.name,
        embeddingConfig: embedding,
        decisionApi: apiConfig,
      });
      if (committed.error === 'lock') {
        throw new Error(`${char.name}正在整理别的记忆，过一会儿再写一次就好`);
      }
      if (committed.error) throw new Error(`记忆宫殿没存好：${committed.error}`);
      if (committed.stored === 0 && committed.skipped === 0) {
        throw new Error('没有写入任何记忆，请检查内容后再试');
      }
      if (committed.archiveFragments.length > 0) {
        const { mergePalaceFragmentsIntoMemories } = await import('../utils/memoryPalace/pipeline');
        await updateCharacter(char.id, current => ({
          memories: mergePalaceFragmentsIntoMemories(
            current.memories || [],
            committed.archiveFragments,
          ),
        }));
      }
      trackEvent('共读归档写入记忆', { 目标: '记忆宫殿+神经链接' });
      const cardNote = await maybeSendChatCard(committed.stored || validDrafts.length);
      if (committed.stored === 0 && committed.skipped > 0) {
        return `这 ${committed.skipped} 条共读记忆和${char.name}已有的记忆高度相似，已自动去重跳过${cardNote}`;
      }
      const skipNote = committed.skipped > 0 ? `（另有 ${committed.skipped} 条高度相似已跳过）` : '';
      return `已经把 ${committed.stored} 条共读记忆存进${char.name}的记忆宫殿和神经链接了${skipNote}${cardNote}`;
    }

    const now = Date.now();
    const baseId = readingArchiveFragmentId(window.id);
    const incoming = validDrafts.map((draft, index) => ({
      id: `${baseId}_${now}_${index}`,
      date: draft.date || formatReadingDateKey(window.lastMessageAt || now),
      summary: draft.content,
      mood: 'reading',
    }));
    await updateCharacter(char.id, current => ({
      memories: [...(current.memories || []), ...incoming],
    }));
    trackEvent('共读归档写入记忆', { 目标: '神经链接' });
    const cardNote = await maybeSendChatCard(incoming.length);
    return `已经把 ${incoming.length} 条共读记忆存进${char.name}的神经链接了${cardNote}`;
  }, [apiConfig, characters, memoryPalaceConfig.embedding, updateCharacter]);

  /** 换角色要把窗口一起清掉：窗口挂在角色下，留着上个角色的窗口 id 就错了。 */
  const handleSelectChar = useCallback((charId: string) => {
    persistSelection(
      charId === selection.charId ? { charId } : { charId, windowId: undefined },
    );
  }, [persistSelection, selection.charId]);

  const handleSelectWindow = useCallback((windowId: string | undefined) => {
    persistSelection({ windowId });
  }, [persistSelection]);

  /**
   * 换窗口就把历史重读一遍。
   *
   * **只读当前 windowId 的消息**，别的窗口一条都不混进来（store 用 by_window
   * 索引保证）。`cancelled` 那个闸是为了防止快速连切窗口时，先发出的那次
   * 慢请求后回来、把晚选的窗口历史盖掉。
   *
   * 切窗口时**先掐掉正在飞的那一轮**：否则上一个窗口的回复会落到这个窗口里。
   */
  useEffect(() => {
    const windowId = selection.windowId;
    turnAbortRef.current?.abort();
    turnAbortRef.current = null;
    setDiscussionSending(false);
    setDiscussionStreaming('');
    setDiscussionError(undefined);
    if (!windowId) { setDiscussionMessages([]); setDiscussionWindow(null); return; }
    let cancelled = false;
    void (async () => {
      try {
        const [rows, windows] = await Promise.all([
          ReadingRoomStore.listMessages(windowId),
          selection.charId ? ReadingRoomStore.listWindows(selection.charId) : Promise.resolve([]),
        ]);
        if (cancelled) return;
        setDiscussionMessages(rows);
        setDiscussionWindow(windows.find(item => item.id === windowId) || null);
      } catch (error) {
        if (!cancelled) console.warn('[ReadingRoom] 讨论历史没读出来', error);
      }
    })();
    return () => { cancelled = true; };
  }, [selection.charId, selection.windowId]);

  /** 表情包清单读一次。共读室允许发表情，不读的话模型会被告知「没有可用表情」。 */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [rows, cats] = await Promise.all([DB.getEmojis(), DB.getEmojiCategories()]);
        if (cancelled) return;
        setEmojis(rows);
        setEmojiCategories(cats);
      } catch (error) {
        // 读不到表情不该挡住讨论，只是这一轮不告诉模型有哪些表情。
        console.warn('[ReadingRoom] 表情清单没读出来', error);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /** 关 App / 卸载时掐掉在飞的那一轮，别让它继续往已经没了的界面里写。 */
  useEffect(() => () => { turnAbortRef.current?.abort(); }, []);

  /** 存一条消息，顺带刷新窗口上的预览。窗口那份由调用方算好，store 一个事务写两张表。 */
  const persistMessage = useCallback(async (message: ReadingDiscussionMessage) => {
    const nextWindow = discussionWindow ? applyMessageToWindow(discussionWindow, message) : undefined;
    await ReadingRoomStore.saveMessage(message, nextWindow);
    if (nextWindow) setDiscussionWindow(nextWindow);
  }, [discussionWindow]);

  /**
   * 发一条讨论消息，然后等角色回话。
   *
   * 顺序是刻意的：
   * 1. **先存用户那条**。请求失败、她中途停掉、页面被回收——这条都还在。
   *    久的要求：「请求失败时自己刚发的那条消息还在，不会被吞掉。」
   * 2. 取这一轮的前后文（`buildHighlightContext`）。**只用于这一轮**，不进库。
   * 3. 跑请求，流式增量进 `discussionStreaming`。
   * 4. 成功才存角色那条。
   *
   * 中途失败不回滚第 1 步，只把原因挂到 `discussionError`。
   */
  const handleSendDiscussion = useCallback(async (
    text: string,
    reference?: ReadingMessageReference,
    range?: { startOffset: number; endOffset: number },
  ) => {
    const windowId = selection.windowId;
    if (!windowId) { addToast?.('还没选讨论窗口'); return; }
    const char = characters.find(item => item.id === selection.charId);
    if (!char) { addToast?.('还没选共读对象'); return; }

    setDiscussionError(undefined);
    const userMessage = createDiscussionMessage({ windowId, role: 'user', content: text, reference });
    // 历史快照在加这条之前取：当前这一轮单独传给模型，不能在历史里出现第二遍。
    const history = discussionMessages;
    setDiscussionMessages(previous => [...previous, userMessage]);

    try {
      await persistMessage(userMessage);
    } catch (error: any) {
      setDiscussionMessages(previous => previous.filter(item => item.id !== userMessage.id));
      showError?.('这条讨论没存上', error?.message || String(error));
      return;
    }

    // 前后文现取现用。拿不到就只发划线原文，不该因此整轮失败。
    const excerpt = resolveTurnExcerpt(content || null, reference, range);

    const controller = new AbortController();
    turnAbortRef.current = controller;
    turnWindowRef.current = windowId;
    setDiscussionSending(true);
    setDiscussionStreaming('');

    try {
      const result = await runReadingTurn({
        globalApi: apiConfig,
        char,
        user: userProfile,
        emojis,
        categories: emojiCategories,
        history,
        text,
        reference,
        excerpt,
        signal: controller.signal,
        onDelta: full => {
          // 窗口已经被切走了就别再往界面上写。
          if (turnWindowRef.current !== windowId) return;
          setDiscussionStreaming(full);
        },
      });
      // 回复回来时她可能已经切到别的窗口了，这一轮作废。
      if (turnWindowRef.current !== windowId || controller.signal.aborted) return;
      const reply = createDiscussionMessage({
        windowId,
        role: 'assistant',
        content: result.content,
        thinkingChain: result.thinkingChain,
      });
      setDiscussionMessages(previous => [...previous, reply]);
      await persistMessage(reply);
    } catch (error: any) {
      // 她自己点的停止不算错误，不弹提示。
      const aborted = error?.name === 'AbortError' || controller.signal.aborted;
      if (!aborted && turnWindowRef.current === windowId) {
        setDiscussionError(error?.message || String(error));
      }
    } finally {
      if (turnAbortRef.current === controller) {
        turnAbortRef.current = null;
        turnWindowRef.current = null;
      }
      setDiscussionSending(false);
      setDiscussionStreaming('');
    }
  }, [
    addToast, apiConfig, characters, content, discussionMessages, emojiCategories, emojis,
    persistMessage, selection.charId, selection.windowId, showError, userProfile,
  ]);

  const handleStopDiscussion = useCallback(() => {
    turnAbortRef.current?.abort();
  }, []);

  /**
   * 删一条讨论消息。
   *
   * 删完要**重算窗口上的预览**：删掉最后一条而不重算，列表里那行还显示它，
   * 看着像没删掉。角色那条的心象跟消息一起走（它存在同一条记录里）。
   *
   * 界面先去掉（手感要立刻），落库失败再放回来并提示。
   */
  const handleDeleteDiscussionMessage = useCallback(async (messageId: string) => {
    const removed = discussionMessages.find(item => item.id === messageId);
    if (!removed) return;
    const remaining = discussionMessages.filter(item => item.id !== messageId);
    setDiscussionMessages(remaining);
    try {
      await ReadingRoomStore.deleteMessage(messageId);
      if (discussionWindow) {
        const nextWindow = recomputeWindowPreview(discussionWindow, remaining);
        await ReadingRoomStore.saveWindow(nextWindow);
        setDiscussionWindow(nextWindow);
      }
    } catch (error: any) {
      setDiscussionMessages(previous => sortMessagesByTime([...previous, removed]));
      showError?.('这条没删掉', error?.message || String(error));
    }
  }, [discussionMessages, discussionWindow, showError]);

  const discussionChar = characters.find(char => char.id === selection.charId);

  // ——— 阅读 ———
  if (openBook) {
    return (
      <ReadingView
        book={openBook}
        content={content}
        initialOffset={initialOffset}
        fontSize={fontSize}
        flipMode={flipMode}
        themeMode={themeMode}
        highlights={highlights}
        discussionCharName={discussionChar?.name}
        discussionWindowName={discussionWindow?.name}
        discussionMessages={discussionMessages}
        discussionSending={discussionSending}
        discussionStreaming={discussionStreaming}
        discussionError={discussionError}
        onChangeFontSize={setFontSize}
        onChangeFlipMode={setFlipMode}
        onChangeThemeMode={setThemeMode}
        onOffsetChange={offset => persistProgress(openBook.id, offset)}
        onCreateHighlight={range => { void handleCreateHighlight(range); }}
        onDeleteHighlight={id => { void handleDeleteHighlight(id); }}
        onRecolorHighlight={(id, color) => { void handleRecolorHighlight(id, color); }}
        onSendDiscussion={(text, reference, range) => { void handleSendDiscussion(text, reference, range); }}
        onStopDiscussion={handleStopDiscussion}
        onDismissDiscussionError={() => setDiscussionError(undefined)}
        onDeleteDiscussionMessage={id => { void handleDeleteDiscussionMessage(id); }}
        discussionEmojis={emojis}
        discussionEmojiCategories={emojiCategories}
        onExit={() => { setOpenBook(null); setContent(''); setHighlights([]); void refreshShelf(); }}
      />
    );
  }

  // ——— 书架 ———
  const startLongPress = (book: ReadingBook) => {
    longPressRef.current.fired = false;
    longPressRef.current.timer = window.setTimeout(() => {
      longPressRef.current.fired = true;
      setActionBook(book);
    }, LONG_PRESS_MS);
  };
  const cancelLongPress = () => {
    if (longPressRef.current.timer !== null) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = null;
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#f7f4ee] text-stone-900">
      <div className="shrink-0 bg-[#f7f4ee]" style={{ paddingTop: 'var(--safe-top)' }}>
        <div className="flex items-center gap-2 px-3 py-3">
          <button onClick={closeApp} className="-ml-1 rounded-full p-2 active:scale-90 transition-transform" aria-label="返回">
            <ArrowLeft size={20} weight="bold" className="text-stone-600" />
          </button>
          <h1 className="text-[17px] font-bold">{tab === 'settings' ? '共读设置' : '共读室'}</h1>
          {/*
            管理按钮只在书架页出现，而且书架为空时不显示——
            没有书可管，摆一个点了没反应的按钮只会让人疑惑。
          */}
          {tab === 'shelf' && books.length > 0 ? (
            <button
              onClick={() => (managing ? exitManaging() : setManaging(true))}
              className={`ml-auto rounded-lg px-2.5 py-1.5 text-xs transition active:scale-95 ${
                managing ? 'bg-stone-700 text-stone-50' : 'bg-stone-200/80 text-stone-600'
              }`}
            >
              {managing ? '完成' : '管理'}
            </button>
          ) : (
            <span className="ml-auto text-[11px] text-stone-400">
              {tab === 'shelf' && books.length > 0 ? `${books.length} 本` : ''}
            </span>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept=".txt,text/plain" className="hidden" onChange={handlePickFile} />
      <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={event => { void handlePickCover(event); }} />

      {tab === 'settings' ? (
        <ReadingRoomSettings
          characters={characters}
          selectedCharId={selection.charId}
          selectedWindowId={selection.windowId}
          onSelectChar={handleSelectChar}
          onSelectWindow={handleSelectWindow}
          onError={handleSettingsError}
          onExtractWindowMemories={handleExtractWindowMemories}
          onCommitWindowMemories={handleCommitWindowMemories}
          onNotify={handleSettingsNotify}
        />
      ) : (
      <div className="flex-1 overflow-y-auto no-scrollbar px-4" style={{ paddingBottom: 20 }}>
        {loading ? (
          <p className="py-20 text-center text-sm text-stone-400">正在翻开书架…</p>
        ) : (
          <div className="grid grid-cols-3 gap-x-3 gap-y-5">
            {books.map(book => {
              const offset = progressByBook[book.id] || 0;
              const percent = progressPercent(book, offset);
              const palette = coverPalette(book.id);
              const cover = resolveCoverUrl(book.coverUrl);
              const checked = selectedIds.has(book.id);
              return (
                <div key={book.id} className="flex flex-col">
                  <button
                    /*
                      管理模式下不挂长按（长按菜单里有删除，和批量删会打架），
                      点一下就是勾选/取消。正常模式照旧：点开书、长按出菜单。
                    */
                    onPointerDown={managing ? undefined : () => startLongPress(book)}
                    onPointerUp={managing ? undefined : cancelLongPress}
                    onPointerLeave={managing ? undefined : cancelLongPress}
                    onPointerCancel={managing ? undefined : cancelLongPress}
                    onClick={() => {
                      if (managing) {
                        setSelectedIds(previous => toggleShelfSelection(previous, book.id));
                        return;
                      }
                      if (!longPressRef.current.fired) void handleOpenBook(book);
                    }}
                    onContextMenu={event => {
                      event.preventDefault();
                      if (!managing) setActionBook(book);
                    }}
                    aria-pressed={managing ? checked : undefined}
                    className="relative aspect-[3/4] w-full overflow-hidden rounded-[3px] text-left shadow-[2px_3px_8px_rgba(0,0,0,0.18)] transition-transform active:scale-[0.97]"
                    style={{ background: `linear-gradient(145deg, ${palette.from}, ${palette.to})` }}
                  >
                    {/*
                      自定义封面铺在渐变色上面。
                      用 img 而不是 backgroundImage：img 有 onError，
                      图床链接哪天挂了可以把它摘掉、露出下面的渐变封面，
                      不会留一个破图框（久知道这条退路，图挂了只会看到颜色变回去）。
                    */}
                    {cover && (
                      <img
                        src={cover}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={event => { event.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    {/* 书脊：靠左一条更深的窄边，让纯色块看起来像一本书。 */}
                    <span className="absolute inset-y-0 left-0 w-[6px] bg-black/15" />
                    {/*
                      有自定义封面时不再压书名——图上多半自带书名，
                      再叠一层会糊成一团。书名在封面下面那行照样显示。
                    */}
                    {!cover && (
                      <span
                        className="absolute inset-x-0 top-0 px-2 pb-2 pt-3 text-[11px] font-semibold leading-snug"
                        style={{ color: palette.ink, wordBreak: 'break-word' }}
                      >
                        {coverTitleLines(book.title)}
                      </span>
                    )}
                    {percent > 0 && (
                      <span className="absolute bottom-1 right-1 rounded-sm bg-black/35 px-1 py-[1px] text-[9px] tabular-nums text-white/95">
                        {percent === 100 ? '读完' : `${percent}%`}
                      </span>
                    )}
                    {/*
                      管理模式的勾选圈。选中时整张封面压一层暗罩，
                      让「选了哪几本」在一眼之内看得出来，而不是去数小圆圈。
                    */}
                    {managing && (
                      <>
                        {checked && <span className="absolute inset-0 bg-black/35" />}
                        <span
                          className={`absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                            checked ? 'border-white bg-orange-600' : 'border-white/90 bg-black/25'
                          }`}
                        >
                          {checked && <Check size={12} weight="bold" className="text-white" />}
                        </span>
                      </>
                    )}
                  </button>
                  <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-stone-600">{book.title}</p>
                </div>
              );
            })}

            {/*
              最后一格：虚线空框 + 加号，点它上传 TXT。
              管理模式下藏掉——那一格不是书，摆在勾选网格里只会被误点。
            */}
            {!managing && (
            <div className="flex flex-col">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="flex aspect-[3/4] w-full items-center justify-center rounded-[3px] border-2 border-dashed border-stone-300 bg-white/50 transition-transform active:scale-[0.97] disabled:opacity-50"
                aria-label="上传 TXT"
              >
                {importing
                  ? <span className="text-[11px] text-stone-400">导入中…</span>
                  : <Plus size={30} weight="light" className="text-stone-400" />}
              </button>
              <p className="mt-1.5 text-[11px] text-stone-400">上传 TXT</p>
            </div>
            )}
          </div>
        )}

        {!loading && books.length === 0 && (
          <div className="py-10 text-center">
            <Books size={40} weight="thin" className="mx-auto text-stone-300" />
            <p className="mt-2 text-xs text-stone-400">书架是空的，点上面那个加号放一本进来</p>
          </div>
        )}
      </div>
      )}

      {/*
        底栏：书架 / 设置。
        **只在这两页出现，阅读页没有它**——阅读页整屏接管，多一条带子会挤掉正文行数。

        管理模式下换成「全选 / 已选 N 本 / 删除」那条操作栏：
        两条带子叠着会把书架挤掉一行，而管理模式下也不该去切设置页。
      */}
      <div
        className="shrink-0 border-t border-stone-200/80 bg-[#f7f4ee]"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
      >
        {managing && tab === 'shelf' ? (
          <div className="flex items-center gap-2 px-3 py-2.5">
            <button
              onClick={() => setSelectedIds(previous => toggleSelectAll(previous, books))}
              className="rounded-lg bg-stone-200/80 px-3 py-2 text-xs text-stone-700 transition active:scale-95"
            >
              {isAllSelected(selectedIds, books) ? '取消全选' : '全选'}
            </button>
            <span className="text-[11px] tabular-nums text-stone-500">
              已选 {selectedIds.size} 本
            </span>
            <button
              onClick={() => { void handleDeleteSelected(); }}
              disabled={selectedIds.size === 0 || deletingBatch}
              className="ml-auto rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-red-50 transition active:scale-95 disabled:bg-stone-200 disabled:text-stone-400"
            >
              {deletingBatch ? '正在删…' : '删除'}
            </button>
          </div>
        ) : (
        <div className="flex">
          {([
            ['shelf', '书架', BookOpen],
            ['settings', '设置', SlidersHorizontal],
          ] as const).map(([value, label, Icon]) => {
            const active = tab === value;
            return (
              <button
                key={value}
                onClick={() => setTab(value)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-1 flex-col items-center gap-0.5 py-2 transition active:scale-95 ${active ? 'text-orange-700' : 'text-stone-400'}`}
              >
                <Icon size={21} weight={active ? 'fill' : 'regular'} />
                <span className={`text-[10px] ${active ? 'font-semibold' : ''}`}>{label}</span>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* ——— 长按书封的操作面板 ——— */}
      {actionBook && (
        <div className="absolute inset-0 z-40" onClick={() => setActionBook(null)}>
          <div className="absolute inset-0 bg-black/30" />
          <div
            className="absolute bottom-0 left-0 right-0 rounded-t-2xl bg-white"
            onClick={event => event.stopPropagation()}
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)' }}
          >
            <div className="border-b border-stone-200 px-4 py-3">
              <p className="line-clamp-1 text-sm font-semibold">{actionBook.title}</p>
              <p className="mt-0.5 text-[11px] text-stone-500">
                {formatCharCount(actionBook.charCount)}
                {' · '}
                {actionBook.chaptersDetected ? `${actionBook.chapters.length} 章` : '无目录'}
                {' · '}
                {ENCODING_LABELS[actionBook.encoding]}
              </p>
            </div>
<button
              onClick={() => handleRename(actionBook)}
              className="flex w-full items-center gap-2 px-4 py-3.5 text-left text-sm active:bg-stone-100"
            >
              <PencilSimple size={16} weight="bold" className="text-stone-500" /> 改书名
            </button>

            {/* ——— 封面 ——— */}
            <div className="flex items-center gap-2 border-t border-stone-200 px-4 pb-1 pt-3 text-[11px] text-stone-400">
              <ImageSquare size={14} weight="bold" /> 封面
            </div>
            <div className="flex flex-wrap gap-2 px-4 pb-3">
              <button
                onClick={() => {
                  // 先记下是哪本书，再打开相册——面板会被系统的选图界面盖掉。
                  coverTargetRef.current = actionBook;
                  setActionBook(null);
                  coverInputRef.current?.click();
                }}
                className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-xs text-stone-600 transition active:scale-95"
              >
                从相册选
              </button>
              <button
                onClick={() => { void handlePasteCover(actionBook); }}
                className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-xs text-stone-600 transition active:scale-95"
              >
                粘图片链接
              </button>
              {resolveCoverUrl(actionBook.coverUrl) && (
                <button
                  onClick={() => { setActionBook(null); void applyCover(actionBook, undefined); }}
                  className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-xs text-stone-600 transition active:scale-95"
                >
                  恢复默认
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-stone-200 px-4 pb-1 pt-3 text-[11px] text-stone-400">
              <TextAa size={14} weight="bold" /> 文字乱码时换个编码重读
            </div>
            <div className="flex flex-wrap gap-2 px-4 pb-3">
              {RETRY_ENCODINGS.map(encoding => (
                <button
                  key={encoding}
                  onClick={() => handleReopenWithEncoding(actionBook, encoding)}
                  disabled={importing}
                  className={`rounded-lg px-2.5 py-1.5 text-xs transition active:scale-95 disabled:opacity-40 ${actionBook.encoding === encoding ? 'bg-stone-700 text-stone-50' : 'bg-stone-100 text-stone-600'}`}
                >
                  {ENCODING_LABELS[encoding]}
                </button>
              ))}
            </div>
            <button
              onClick={() => handleDeleteBook(actionBook)}
              className="flex w-full items-center gap-2 border-t border-stone-200 px-4 py-3.5 text-left text-sm text-red-600 active:bg-red-50"
            >
              <Trash size={16} weight="bold" /> 从书架删除
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReadingRoomApp;