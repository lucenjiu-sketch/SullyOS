import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CaretDown, Image as ImageIcon, PaperPlaneRight, Stop, X } from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import { useChatAI } from '../../hooks/useChatAI';
import { stopReplyRuns } from '../../utils/chatReplyCancellation';
import { cancelChatSendProgress } from '../../utils/chatSendProgress';
import { stopInstantChat } from '../../utils/amsgInstantChat';
import { requestRemoteReplyStop, useCrossWindowReplySync } from '../../utils/floatingPetReplySync';
import { DB } from '../../utils/db';
import { processImageToBlob } from '../../utils/file';
import { putImageBlobDeduped, useBlobRefUrl } from '../../utils/blobRef';
import { readPets, usePetReader } from '../../utils/desktopPet/petSubscription';
import { changePets } from '../../utils/desktopPet/store';
import { usePetLooks } from '../../utils/desktopPet/usePetLooks';
import {
  pat,
  resolvePetScalePx,
  resolvePetTheme,
  stagePet,
  touchRecentPet,
  type Motion,
} from '../../utils/desktopPet/state';
import { localReaction } from '../../utils/desktopPet/localReactions';
import { segmentedProject } from '../../utils/desktopPet/runtime';
import PetFigure from './PetFigure';
import type { CharacterProfile, Message } from '../../types';
import {
  buildExitFloatingPetOverlayUrl,
  computeBubbleDisplayMs,
  computeMiniChatPopoverLayout,
  createExternalHumSongReader,
  dataUrlToFile,
  extractNewAssistantBubbles,
  loadFloatingPetSingWithAudio,
  loadFloatingPetTouchTalk,
  loadSavedFloatingPetCharId,
  parseNativeDragGrip,
  saveFloatingPetCharId,
  saveFloatingPetSingWithAudio,
  type FloatingPetBubbleItem,
  type FloatingPetOverlayOptions,
} from '../../utils/floatingPetChat';
import './desktopPet.css';
import './floatingPetChat.css';

const RECENT_MESSAGE_LIMIT = 24;
const DOUBLE_TAP_WINDOW_MS = 260;
const DOCK_DRAG_SLOP = 5;
const NATIVE_PET_CANVAS_PX = 122;
const NATIVE_PET_ACTOR_WIDTH_PX = Math.round((260 / 472) * NATIVE_PET_CANVAS_PX);
const NATIVE_PEEK_ANIMATION_MS = 2650;
const ALLOWED_AUTONOMOUS_ACTS = new Set(['wave', 'stretch', 'jump', 'think']);

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const liveSize = (size: number) => size * 1.05;
const drawingUnit = (size: number) => (liveSize(size) * 3.5) / 788;

const MiniMessageImage: React.FC<{ value: string }> = ({ value }) => {
  const url = useBlobRefUrl(value);
  if (!url) return <span className="fpc-msg-bubble">[图片加载中…]</span>;
  return <img className="fpc-msg-image" src={url} alt="聊天图片" />;
};

const MiniCharAvatar: React.FC<{ value?: string; name: string }> = ({ value, name }) => {
  const url = useBlobRefUrl(value);
  if (!url) return null;
  return <img className="fpc-char-avatar" src={url} alt={name} />;
};

type PetDrag = { x: number; y: number; edgeDock: boolean; released?: boolean };

export const FloatingPetChatView: React.FC<{ options: FloatingPetOverlayOptions }> = ({ options }) => {
  const {
    characters,
    userProfile,
    apiConfig,
    groups,
    addToast,
    showError,
    realtimeConfig,
    memoryPalaceConfig,
    updateCharacter,
    updateUserProfile,
  } = useOS();

  const { state: petState } = usePetReader(readPets);

  // 单角色选择：URL 参数 > 上次记住的角色 > 随行桌宠第一位出勤角色 > 角色列表第一位
  const [selectedCharId, setSelectedCharId] = useState<string>(
    () => options.charId || loadSavedFloatingPetCharId() || '',
  );

  useEffect(() => {
    if (!characters.length) return;
    if (selectedCharId && characters.some(c => c.id === selectedCharId)) return;
    const fromPet = petState?.active?.find(id => characters.some(c => c.id === id));
    const fallback = fromPet || characters[0].id;
    setSelectedCharId(fallback);
    saveFloatingPetCharId(fallback);
  }, [characters, petState, selectedCharId]);

  const rawChar: CharacterProfile | undefined = useMemo(
    () => characters.find(c => c.id === selectedCharId) || characters[0],
    [characters, selectedCharId],
  );

  const singleCast = useMemo(() => (rawChar ? [rawChar] : []), [rawChar]);
  const { characters: lookedChars } = usePetLooks(singleCast);
  const petChar = useMemo(() => {
    const target = lookedChars[0] || rawChar;
    if (!target) return undefined;
    return petState ? stagePet(target, petState) : target;
  }, [lookedChars, rawChar, petState]);

  // 桌宠原版位置 / 藏边 / 动作 / 原版台词状态
  const [localPos, setLocalPos] = useState<{ x: number; y: number; peek: boolean }>(() => ({
    x: 0.96,
    y: 0.56,
    peek: false,
  }));
  const [drag, setDrag] = useState<PetDrag | null>(null);
  const [action, setAction] = useState<{ motion: Motion | string; seq: number }>({ motion: 'idle', seq: 0 });
  const [reactionText, setReactionText] = useState<string | null>(null);

  // 同步原版桌宠存档的坐标和藏边状态
  const savedPetRecord = rawChar && petState ? petState.pets[rawChar.id] : undefined;
  useEffect(() => {
    if (!savedPetRecord || !petState) return;
    setLocalPos({
      x: clamp01(savedPetRecord.x),
      y: clamp01(savedPetRecord.y),
      peek: Boolean(petState.peek),
    });
  }, [savedPetRecord?.x, savedPetRecord?.y, petState?.peek, rawChar?.id]);

  // 聊天记录与头顶轮播回复队列
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [pendingShot, setPendingShot] = useState<{ file: File; previewUrl: string } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [bubbleQueue, setBubbleQueue] = useState<FloatingPetBubbleItem[]>([]);
  const [bubbleIndex, setBubbleIndex] = useState(0);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 844,
  }));

  const areaRef = useRef<HTMLDivElement>(null);
  const actorBoxRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const knownAssistantIdsRef = useRef<Set<number>>(new Set());
  const initializedCharRef = useRef<string | null>(null);
  const activeCharIdRef = useRef<string>('');
  activeCharIdRef.current = rawChar?.id || '';

  const actionSeqRef = useRef(0);
  const motionTimerRef = useRef<number | undefined>(undefined);
  const reactionTimerRef = useRef<number | undefined>(undefined);
  const singleTapTimerRef = useRef<number | undefined>(undefined);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const touchRef = useRef<{
    pointer: number;
    x: number;
    y: number;
    dock: 'left' | 'right' | null;
    spanX: number;
    spanY: number;
    scale: number;
    originX: number;
    originY: number;
    width: number;
    crown: boolean;
    mode: 'press' | 'pet' | 'lift' | 'cancelled';
    lastX: number;
    dir: number;
    reversals: number;
    reveal?: Animation;
  } | null>(null);

  const clearTimers = useCallback(() => {
    window.clearTimeout(motionTimerRef.current);
    window.clearTimeout(reactionTimerRef.current);
    window.clearTimeout(singleTapTimerRef.current);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  // 透明悬浮窗模式：彻底清掉 html / body / #root 的默认背景色，避免安卓悬浮窗出现黑底方块
  useLayoutEffect(() => {
    if (!options.transparent) return;
    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');
    const prevHtmlBg = html.style.background;
    const prevBodyBg = body.style.background;
    const prevRootBg = root?.style.background || '';
    html.style.setProperty('background', 'transparent', 'important');
    body.style.setProperty('background', 'transparent', 'important');
    root?.style.setProperty('background', 'transparent', 'important');
    return () => {
      html.style.background = prevHtmlBg;
      body.style.background = prevBodyBg;
      if (root) root.style.background = prevRootBg;
    };
  }, [options.transparent]);

  // 监听视口尺寸（兼容手机输入法弹出）
  useEffect(() => {
    const updateViewport = () => {
      setViewport({
        w: window.innerWidth,
        h: window.visualViewport?.height || window.innerHeight,
      });
    };
    window.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
    };
  }, []);

  // 通知未来安卓外壳小窗展开状态
  useEffect(() => {
    try {
      window.__SullyPetOverlayBridge?.setExpanded?.(chatOpen);
    } catch {
      // 忽略外部桥异常
    }
  }, [chatOpen]);

  // 点击小窗外部空白处自动收起小窗（仅网页预览模式需要；安卓双悬浮窗由原生 ACTION_OUTSIDE 负责）
  useEffect(() => {
    if (!chatOpen || options.nativeRole !== 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('.pet-actor') || target.closest('.fpc-reply-balloon')) return;
      setChatOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [chatOpen, options.nativeRole]);

  const playMotion = useCallback((motion: Motion | string, holdMs: number | null = 1600) => {
    window.clearTimeout(motionTimerRef.current);
    const seq = ++actionSeqRef.current;
    setAction({ motion, seq });
    if (holdMs !== null && motion !== 'idle' && motion !== 'lift' && motion !== 'hang') {
      motionTimerRef.current = window.setTimeout(() => {
        setAction(prev => (prev.seq === seq ? { ...prev, motion: 'idle' } : prev));
      }, holdMs);
    }
  }, []);

  const showReaction = useCallback(
    (text: string | null, motion: Motion | string = 'happy', holdMs = 3200) => {
      window.clearTimeout(reactionTimerRef.current);
      if (text) {
        setReactionText(text);
        reactionTimerRef.current = window.setTimeout(() => setReactionText(null), holdMs);
      } else {
        setReactionText(null);
      }
      playMotion(motion, holdMs);
    },
    [playMotion],
  );

  // 切换角色或首次挂载时读取最近消息
  useEffect(() => {
    const charId = rawChar?.id;
    if (!charId) return;
    let cancelled = false;
    initializedCharRef.current = null;
    setBubbleQueue([]);
    setBubbleIndex(0);
    setReactionText(null);
    setAction({ motion: 'idle', seq: ++actionSeqRef.current });

    void DB.getRecentMessagesByCharId(charId, RECENT_MESSAGE_LIMIT).then(recent => {
      if (cancelled) return;
      const known = new Set<number>();
      for (const m of recent) {
        if (typeof m.id === 'number') known.add(m.id);
      }
      knownAssistantIdsRef.current = known;
      initializedCharRef.current = charId;
      setMessages(recent);
    });

    return () => {
      cancelled = true;
    };
  }, [rawChar?.id]);

  useEffect(() => {
    return () => {
      if (pendingShot?.previewUrl) URL.revokeObjectURL(pendingShot.previewUrl);
    };
  }, [pendingShot]);

  const loadRefreshMessages = useCallback(async (charId: string) => {
    return DB.getRecentMessagesByCharId(charId, RECENT_MESSAGE_LIMIT);
  }, []);

  const handleSetMessagesFromGen = useCallback((nextMsgs: Message[]) => {
    const charId = activeCharIdRef.current;
    if (!charId) return;
    const sliced = nextMsgs.slice(-RECENT_MESSAGE_LIMIT);
    setMessages(sliced);

    if (initializedCharRef.current === charId) {
      const freshBubbles = extractNewAssistantBubbles(knownAssistantIdsRef.current, sliced);
      if (freshBubbles.length > 0) {
        for (const b of freshBubbles) {
          if (typeof b.messageId === 'number') knownAssistantIdsRef.current.add(b.messageId);
        }
        setReactionText(null);
        setBubbleQueue(prev => [...prev, ...freshBubbles]);
      }
    }
  }, []);

  const { isTyping, streamingBubbles, triggerAI } = useChatAI({
    char: rawChar,
    worldbookScene: 'chat.private',
    userProfile,
    apiConfig,
    groups,
    emojis: [],
    categories: [],
    addToast,
    showError,
    setMessages: handleSetMessagesFromGen,
    loadRefreshMessages,
    realtimeConfig,
    memoryPalaceConfig,
    updateCharacter,
    updateUserProfile,
  });

  const stopLocalReply = useCallback((targetCharId: string) => {
    cancelChatSendProgress(targetCharId);
    stopReplyRuns(targetCharId);
    void stopInstantChat(targetCharId).catch(() => {});
  }, []);

  const refreshCharMessages = useCallback((targetCharId: string) => {
    if (activeCharIdRef.current !== targetCharId) return;
    void DB.getRecentMessagesByCharId(targetCharId, RECENT_MESSAGE_LIMIT).then(recent => {
      if (activeCharIdRef.current !== targetCharId) return;
      for (const m of recent) {
        if (typeof m.id === 'number') knownAssistantIdsRef.current.add(m.id);
      }
      setMessages(recent);
    });
  }, []);

  const isRemoteTyping = useCrossWindowReplySync({
    charId: options.nativeRole === 'pet' ? undefined : rawChar?.id,
    isLocalTyping: isTyping,
    onRemoteStop: stopLocalReply,
    onRemoteStarted: refreshCharMessages,
    onRemoteFinished: refreshCharMessages,
  });

  const isAnyTyping = isTyping || isRemoteTyping;

  const handleStopReply = useCallback(() => {
    const charId = activeCharIdRef.current;
    if (!charId) return;
    stopLocalReply(charId);
    if (isRemoteTyping) {
      requestRemoteReplyStop(charId);
    }
  }, [isRemoteTyping, stopLocalReply]);

  // 头顶回复气泡一条一条轮着冒
  const currentReplyBubble = bubbleQueue[bubbleIndex] || null;
  useEffect(() => {
    if (!currentReplyBubble) return;
    const ms = computeBubbleDisplayMs(currentReplyBubble.text);
    const timer = window.setTimeout(() => {
      if (bubbleIndex + 1 < bubbleQueue.length) {
        setBubbleIndex(i => i + 1);
      } else {
        setBubbleQueue([]);
        setBubbleIndex(0);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [currentReplyBubble, bubbleIndex, bubbleQueue.length]);

  useEffect(() => {
    if (!chatOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatOpen, messages.length, streamingBubbles.length, isAnyTyping]);

  // 原版尺寸与贴边 / 倒挂计算
  const scalePx = petState ? resolvePetScalePx(petState) : 96;
  const theme = petState ? resolvePetTheme(petState) : 'mist';
  const split = Boolean(petChar && segmentedProject(petChar));
  const unit = drawingUnit(scalePx);
  const canvas = split ? 472 * unit : liveSize(scalePx);
  const actorWidth = split ? 260 * unit : liveSize(scalePx);
  const sideShift = Math.min(38, Math.max(0, 100 * (1 - 44 / actorWidth)));

  const isDragging = Boolean(drag && !drag.released);
  const tucked = Boolean(localPos.peek && !isDragging);
  const posX = isDragging && drag ? drag.x : tucked ? (localPos.x < 0.5 ? 0 : 1) : localPos.x;
  const posY = isDragging && drag ? drag.y : localPos.y;

  const isHanging = !isDragging && !tucked && action.motion === 'hang' && split;
  const currentMotion: Motion | string = isDragging
    ? 'lift'
    : tucked
      ? 'peek'
      : action.motion !== 'idle'
        ? action.motion
        : currentReplyBubble
          ? 'tilt'
          : 'idle';

  const isPeekingOut = Boolean(tucked && (action.motion === 'peek' || chatOpen || currentReplyBubble));
  const ledge = isHanging ? 'hang' : undefined;

  // 对齐顶部倒挂 CSS 变量（与原版 DesktopPetStage 一致）
  useLayoutEffect(() => {
    const actor = actorBoxRef.current;
    if (!actor) return;
    if (isHanging) {
      actor.style.setProperty('--ledge-left', actor.style.left);
      actor.style.setProperty('--ledge-top', '0px');
      actor.style.setProperty('--dock-pad', '0px');
      actor.style.setProperty('--ledge-hit-height', `${canvas}px`);
      actor.dataset.onSurface = '';
    } else {
      delete actor.dataset.onSurface;
    }
  }, [isHanging, posX, canvas]);

  // 计算小人实际像素位置，用于把迷你聊天小窗紧贴在小人旁边
  const petLeftPx = posX * Math.max(0, viewport.w - actorWidth);
  const petTopPx = isHanging ? 0 : posY * Math.max(0, viewport.h - canvas);
  const petCenterX = petLeftPx + actorWidth / 2;
  const popoverLayout = useMemo(
    () =>
      computeMiniChatPopoverLayout({
        petCenterX,
        petTop: petTopPx,
        petBottom: petTopPx + canvas,
        viewportWidth: viewport.w,
        viewportHeight: viewport.h,
        topSafeOffset: options.transparent ? 16 : 56,
      }),
    [petCenterX, petTopPx, canvas, viewport.w, viewport.h, options.transparent],
  );

  const persistPetDrop = useCallback(
    (charId: string, finalX: number, finalY: number, shouldPeek: boolean) => {
      setLocalPos({ x: finalX, y: finalY, peek: shouldPeek });
      if (petState?.pets[charId]) {
        void changePets(s => {
          if (s.pets[charId]) Object.assign(s.pets[charId], { x: finalX, y: finalY });
          s.peek = shouldPeek;
        }).catch(() => {
          // 忽略偶发写库竞争
        });
      }
    },
    [petState],
  );

  const computeDragPosition = (
    t: NonNullable<typeof touchRef.current>,
    e: React.PointerEvent<HTMLButtonElement>,
    lift = false,
  ): PetDrag => {
    const { spanX, spanY, scale } = t;
    const dx = (e.clientX - t.x) / scale;
    const dy = (e.clientY - t.y) / scale;
    const left = t.originX + dx;
    const top = t.originY + dy;
    const visibleX =
      t.dock === 'left'
        ? Math.max(left, dx * 0.6)
        : t.dock === 'right'
          ? Math.min(left, spanX + dx * 0.6)
          : left;
    const x = clamp01(visibleX / spanX);
    const y = clamp01(top / spanY);
    if (lift && t.dock && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const offset = `${left - x * spanX}px ${top - y * spanY}px`;
      t.reveal = e.currentTarget.parentElement?.animate?.([{ translate: offset }, { translate: '0 0' }], {
        duration: 135,
        easing: 'ease-out',
      });
    }
    const leftEdge = t.dock === 'left' ? dx <= 2 : x < 0.035;
    const rightEdge = t.dock === 'right' ? dx >= -2 : x > 0.965;
    return { x, y, edgeDock: leftEdge || rightEdge };
  };

  const cancelPointer = (e?: React.PointerEvent<HTMLButtonElement>) => {
    const t = touchRef.current;
    if (!t || (e && t.pointer !== e.pointerId)) return;
    t.reveal?.cancel();
    touchRef.current = null;
    setDrag(null);
    if (t.mode === 'lift' || t.mode === 'pet') {
      setReactionText(null);
      setAction(prev => ({ ...prev, motion: 'idle' }));
    }
  };

  const handleActorPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!petChar || !areaRef.current) return;
    if (!e.isPrimary || e.button !== 0 || touchRef.current) {
      cancelPointer();
      return;
    }
    const b = e.currentTarget.getBoundingClientRect();
    const travel = areaRef.current;
    const field = travel.getBoundingClientRect();
    const scale = field.height / travel.clientHeight || 1;
    const spanX = Math.max(1, travel.clientWidth - actorWidth);
    const spanY = Math.max(1, travel.clientHeight - canvas);
    touchRef.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dock: tucked ? (posX === 0 ? 'left' : 'right') : null,
      spanX,
      spanY,
      scale,
      originX: tucked ? (b.left - field.left) / scale : posX * spanX,
      originY: isHanging ? 0 : posY * spanY,
      width: Math.max(48, b.width),
      crown: e.clientY - b.top < b.height * 0.36,
      mode: 'press',
      lastX: e.clientX,
      dir: 0,
      reversals: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleActorPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const t = touchRef.current;
    if (!t || !petChar || t.pointer !== e.pointerId || t.mode === 'cancelled') return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const distance = Math.hypot(dx, dy);
    const starting = t.mode === 'press' && distance > (t.dock ? DOCK_DRAG_SLOP : 7);

    if (starting) {
      window.clearTimeout(singleTapTimerRef.current);
      lastTapRef.current = null;
      const gentleCrownStroke = !t.dock && t.crown && absX > absY * 1.6 && absX <= t.width * 0.48 && absY <= 14;
      t.mode = gentleCrownStroke ? 'pet' : 'lift';
      if (t.mode === 'lift') {
        setChatOpen(false);
        if (petState) {
          setReactionText(localReaction(petState, petChar.id, 'lift'));
        }
      }
      playMotion(t.mode, null);
    } else if (t.mode === 'pet' && (absX > t.width * 0.52 || absY > 15)) {
      t.mode = 'lift';
      setChatOpen(false);
      if (petState) {
        setReactionText(localReaction(petState, petChar.id, 'lift'));
      }
      playMotion('lift', null);
    }

    if (t.mode === 'lift') {
      const stepDelta = e.clientX - t.lastX;
      if (Math.abs(stepDelta) > 12) {
        const dir = Math.sign(stepDelta);
        if (t.dir !== 0 && dir !== t.dir) t.reversals += 1;
        t.dir = dir;
        t.lastX = e.clientX;
      }
      setDrag(computeDragPosition(t, e, starting));
    }
  };

  const handleActorPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const t = touchRef.current;
    if (!t || !petChar || t.pointer !== e.pointerId) return;
    touchRef.current = null;

    if (t.mode === 'press' && t.dock && Math.hypot(e.clientX - t.x, e.clientY - t.y) > DOCK_DRAG_SLOP) {
      t.mode = 'lift';
    }

    // 轻点（区分单击原版互动 vs 双击开关小窗）
    if (t.mode === 'press') {
      const now = Date.now();
      const prev = lastTapRef.current;
      if (prev && now - prev.time <= DOUBLE_TAP_WINDOW_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30) {
        window.clearTimeout(singleTapTimerRef.current);
        lastTapRef.current = null;
        setChatOpen(open => !open);
        if (t.dock) playMotion('peek', 2600);
        return;
      }

      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      const wasDocked = Boolean(t.dock);
      const charId = petChar.id;
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = window.setTimeout(() => {
        lastTapRef.current = null;
        if (wasDocked) {
          setReactionText(null);
          playMotion('peek', 2600);
        } else if (petState) {
          const text = localReaction(petState, charId, 'pat');
          showReaction(text, 'happy', 3200);
        } else {
          playMotion('touch', 900);
        }
      }, DOUBLE_TAP_WINDOW_MS);
      return;
    }

    // 轻滑摸头
    if (t.mode === 'pet') {
      if (petState?.pets[petChar.id]) {
        void changePets(s => {
          if (s.pets[petChar.id]) pat(s.pets[petChar.id]);
          touchRecentPet(s, petChar.id);
        }).catch(() => {});
      }
      const text = petState ? localReaction(petState, petChar.id, 'pat') : null;
      showReaction(text, 'happy', 3200);
      return;
    }

    // 拎起松手：藏边 / 摇晕 / 顶部倒挂 / 普通放下
    if (t.mode === 'lift') {
      const shaken = t.reversals >= 3;
      const { x: finalX, y: dropY, edgeDock: shouldPeek } = computeDragPosition(t, e);
      const finalY = Math.min(dropY, 0.96);
      t.reveal?.cancel();
      setDrag(null);
      persistPetDrop(petChar.id, finalX, finalY, shouldPeek);

      if (shouldPeek) {
        setReactionText(null);
        setAction(prev => ({ ...prev, motion: 'idle' }));
      } else if (shaken) {
        const text = petState ? localReaction(petState, petChar.id, 'dizzy') : null;
        showReaction(text, 'dizzy', 3200);
      } else if (finalY < 0.1 && !t.dock && split) {
        // 拖到屏幕最顶部松手：持续倒挂在顶上，直到再次拖动或互动
        setReactionText(null);
        playMotion('hang', null);
      } else {
        const text = petState ? localReaction(petState, petChar.id, 'release') : null;
        showReaction(text, 'release' as Motion, 2200);
      }
    }
  };

  // 兼容原生同步返回的 JSON 字符串与异步 Promise
  const handlePickLatestScreenshot = async () => {
    const bridge = window.__SullyPetOverlayBridge;
    if (bridge?.pickLatestScreenshot) {
      try {
        const raw = await Promise.resolve(bridge.pickLatestScreenshot());
        const res = typeof raw === 'string' ? (raw ? JSON.parse(raw) : null) : raw;
        if (!res?.dataUrl) {
          addToast('没有找到刚截的图，请先截屏再试', 'info');
          return;
        }
        const file = dataUrlToFile(res.dataUrl, res.fileName || 'screenshot.jpg', res.mimeType || 'image/jpeg');
        const previewUrl = URL.createObjectURL(file);
        setPendingShot(prev => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return { file, previewUrl };
        });
        return;
      } catch {
        addToast('读取最新截图失败，改成手动选图', 'info');
      }
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    setPendingShot(prev => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl };
    });
  };

  const handleSend = async () => {
    if (!rawChar || isSending || isAnyTyping) return;
    const text = inputText.trim();
    const shot = pendingShot;
    if (!text && !shot) return;

    setIsSending(true);
    try {
      const now = Date.now();
      if (shot) {
        const blob = await processImageToBlob(shot.file, { maxWidth: 600, quality: 0.6, forceJpeg: true });
        const { token } = await putImageBlobDeduped(blob);
        const imgId = await DB.saveMessage({
          charId: rawChar.id,
          role: 'user',
          type: 'image',
          content: token,
          timestamp: now,
        });
        if (typeof imgId === 'number') knownAssistantIdsRef.current.add(imgId);
        URL.revokeObjectURL(shot.previewUrl);
        setPendingShot(null);
      }

      if (text) {
        const txtId = await DB.saveMessage({
          charId: rawChar.id,
          role: 'user',
          type: 'text',
          content: text,
          timestamp: shot ? now + 1 : now,
        });
        if (typeof txtId === 'number') knownAssistantIdsRef.current.add(txtId);
        setInputText('');
      }

      const updated = await DB.getRecentMessagesByCharId(rawChar.id, RECENT_MESSAGE_LIMIT);
      setMessages(updated);
      await triggerAI(updated);
    } catch (err: any) {
      addToast(err?.message || '发送失败，请重试', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handleCharChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextId = e.target.value;
    setSelectedCharId(nextId);
    saveFloatingPetCharId(nextId);
    try {
      const ch = new BroadcastChannel('sullyos-pet-overlay-sync');
      ch.postMessage({ type: 'char', charId: nextId });
      ch.close();
    } catch {
      // 忽略 BroadcastChannel 不可用
    }
  };

  // 双悬浮窗模式：跨窗口同步当前选中的角色、「触碰说话」与「放音频时跟着唱」开关
  const touchTalkRef = useRef<boolean>(loadFloatingPetTouchTalk());
  const [singWithAudio, setSingWithAudio] = useState<boolean>(() => loadFloatingPetSingWithAudio());
  useEffect(() => {
    if (options.nativeRole === 'none' || typeof BroadcastChannel === 'undefined') return;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('sullyos-pet-overlay-sync');
      ch.onmessage = ev => {
        if (ev.data?.type === 'char' && typeof ev.data.charId === 'string') {
          setSelectedCharId(ev.data.charId);
          saveFloatingPetCharId(ev.data.charId);
        } else if (ev.data?.type === 'touchTalk' && typeof ev.data.enabled === 'boolean') {
          touchTalkRef.current = ev.data.enabled;
          if (!ev.data.enabled) setReactionText(null);
        } else if (ev.data?.type === 'singWithAudio' && typeof ev.data.enabled === 'boolean') {
          setSingWithAudio(ev.data.enabled);
          saveFloatingPetSingWithAudio(ev.data.enabled);
        }
      };
    } catch {
      // 忽略
    }
    return () => ch?.close();
  }, [options.nativeRole]);

  // 双悬浮窗模式：原生小人窗口的姿态状态、抓点坐标 & 手机媒体音频播放状态
  const [nativePetMode, setNativePetMode] = useState<'free' | 'mini:left' | 'mini:right' | 'mini:bottom' | 'hang'>('free');
  const [nativeDragging, setNativeDragging] = useState(false);
  const [nativeGrip, setNativeGrip] = useState<string | null>(null);
  const [nativeBottomLedge, setNativeBottomLedge] = useState(0.68);
  const [nativeAudioPlaying, setNativeAudioPlaying] = useState(false);
  const [nativePeeking, setNativePeeking] = useState(false);
  const [nativePeekSeq, setNativePeekSeq] = useState(0);
  const nativeStageRef = useRef<HTMLDivElement>(null);
  const nativePeekTimerRef = useRef<number | undefined>(undefined);
  const nativeBubbleCardRef = useRef<HTMLButtonElement>(null);

  // 贴底边时读取骨骼 SVG 上报的真实裁切线（默认 0.68），让小手和脑袋严丝合缝趴在窗口底边
  useLayoutEffect(() => {
    if (options.nativeRole !== 'pet' || nativePetMode !== 'mini:bottom') return;
    let frame = 0;
    const syncLedge = () => {
      const svg = nativeStageRef.current?.querySelector<SVGSVGElement>('svg[data-ledge]');
      const val = Number(svg?.dataset.ledge);
      if (Number.isFinite(val) && val > 0.3 && val <= 0.95) {
        setNativeBottomLedge(val);
      }
    };
    syncLedge();
    frame = window.requestAnimationFrame(syncLedge);
    return () => window.cancelAnimationFrame(frame);
  }, [options.nativeRole, nativePetMode, petChar?.id, nativePeekSeq]);

  const externalSongReader = useMemo(
    () => (nativeAudioPlaying && singWithAudio ? createExternalHumSongReader() : undefined),
    [nativeAudioPlaying, singWithAudio],
  );

  const clearNativePeekTimer = useCallback(() => {
    window.clearTimeout(nativePeekTimerRef.current);
    nativePeekTimerRef.current = undefined;
  }, []);

  useEffect(() => () => clearNativePeekTimer(), [clearNativePeekTimer]);

  // 接收安卓原生宿主的事件（pet 窗口接动作，bubble 窗口接气泡与双击开小窗）
  useEffect(() => {
    if (options.nativeRole === 'none') return;
    window.__sullyPetNativeEvent = (evt: string, payload?: string) => {
      if (options.nativeRole === 'pet') {
        if (evt === 'drag' || evt.startsWith('drag:')) {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(true);
          setNativeGrip(parseNativeDragGrip(evt));
          setNativePetMode('free');
          playMotion('lift', null);
        } else if (evt === 'release') {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(false);
          setNativeGrip(null);
          setNativePetMode('free');
          playMotion('release', 1800);
        } else if (evt === 'dizzy') {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(false);
          setNativeGrip(null);
          setNativePetMode('free');
          playMotion('dizzy', 2600);
        } else if (evt === 'hang') {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(false);
          setNativeGrip(null);
          setNativePetMode('hang');
          playMotion('hang', null);
        } else if (evt === 'mini:left' || evt === 'mini:right' || evt === 'mini:bottom') {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(false);
          setNativeGrip(null);
          setNativePetMode(evt);
          playMotion('idle', null);
        } else if (evt === 'peek') {
          // 轻点贴边/趴底小人时，播一次原版探头动画看你一眼，播完自动恢复安静扒边
          clearNativePeekTimer();
          setNativePeeking(true);
          setNativePeekSeq(s => s + 1);
          nativePeekTimerRef.current = window.setTimeout(() => {
            setNativePeeking(false);
          }, NATIVE_PEEK_ANIMATION_MS);
        } else if (evt === 'poke') {
          setNativeDragging(false);
          setNativeGrip(null);
          playMotion('happy', 1600);
        } else if (evt === 'walk:left' || evt === 'walk:right') {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(false);
          setNativeGrip(null);
          setNativePetMode('free');
          playMotion(evt === 'walk:left' ? 'stepLeft' : 'stepRight', 2400);
        } else if (evt.startsWith('act:')) {
          const actName = evt.slice(4);
          if (ALLOWED_AUTONOMOUS_ACTS.has(actName)) {
            clearNativePeekTimer();
            setNativePeeking(false);
            setNativeDragging(false);
            setNativeGrip(null);
            setNativePetMode('free');
            playMotion(actName, 2600);
          }
        } else if (evt === 'free') {
          clearNativePeekTimer();
          setNativePeeking(false);
          setNativeDragging(false);
          setNativeGrip(null);
          setNativePetMode('free');
          playMotion('idle', null);
        } else if (evt === 'audio:1') {
          setNativeAudioPlaying(true);
        } else if (evt === 'audio:0') {
          setNativeAudioPlaying(false);
        }
        return;
      }

      // bubble 窗口事件
      if (evt === 'openChat') {
        setChatOpen(true);
        const charId = activeCharIdRef.current;
        if (charId) {
          void DB.getRecentMessagesByCharId(charId, RECENT_MESSAGE_LIMIT).then(recent => {
            if (activeCharIdRef.current !== charId) return;
            for (const m of recent) {
              if (typeof m.id === 'number') knownAssistantIdsRef.current.add(m.id);
            }
            setMessages(recent);
          });
        }
      } else if (evt === 'doubletap') {
        setChatOpen(open => !open);
      } else if (evt === 'inputClosed') {
        setChatOpen(false);
      } else if (evt === 'poke' || evt === 'drag' || evt === 'dizzy' || evt === 'release') {
        if (!touchTalkRef.current) return;
        const charId = activeCharIdRef.current;
        if (petState && charId) {
          const key = evt === 'poke' ? 'pat' : evt === 'drag' ? 'lift' : evt;
          const text = localReaction(petState, charId, key);
          if (text) {
            window.clearTimeout(reactionTimerRef.current);
            setReactionText(text);
            reactionTimerRef.current = window.setTimeout(() => setReactionText(null), 2800);
          }
        }
      } else if (evt === 'clearReaction') {
        setReactionText(null);
      } else if (evt === 'setChar' && payload) {
        setSelectedCharId(payload);
        saveFloatingPetCharId(payload);
      }
    };
    return () => {
      delete window.__sullyPetNativeEvent;
    };
  }, [options.nativeRole, petState, playMotion, clearNativePeekTimer]);

  const handleExitPreview = () => {
    window.location.href = buildExitFloatingPetOverlayUrl(window.location.href);
  };

  const balloonText = currentReplyBubble ? currentReplyBubble.text : reactionText;
  const balloonBelow = posY < 0.26 || isHanging;

  // 双悬浮窗：气泡窗自动向原生上报显隐与高度
  useEffect(() => {
    if (options.nativeRole !== 'bubble') return;
    const bridge = window.__SullyPetOverlayBridge;
    const shouldShow = Boolean(chatOpen || balloonText || isAnyTyping);
    try {
      bridge?.setBubbleVisible?.(shouldShow);
      if (chatOpen) {
        bridge?.setBubbleHeight?.(256);
      } else if (balloonText || isAnyTyping) {
        const measured = nativeBubbleCardRef.current?.offsetHeight;
        bridge?.setBubbleHeight?.(Math.max(64, Math.min(180, (measured || 76) + 16)));
      }
    } catch {
      // 忽略
    }
  }, [options.nativeRole, chatOpen, balloonText, isAnyTyping]);

  // 安卓双悬浮窗 - 窗口 1：纯透明 Q 版小人本体
  if (options.nativeRole === 'pet') {
    const isSideMini = nativePetMode === 'mini:left' || nativePetMode === 'mini:right';
    const isBottomMini = nativePetMode === 'mini:bottom';
    const isMini = isSideMini || isBottomMini;
    const isHang = nativePetMode === 'hang';
    const isSegmented = Boolean(petChar && segmentedProject(petChar));
    const reducedMotion = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const isSinging = Boolean(
      nativeAudioPlaying && singWithAudio && !isMini && !isHang && !nativeDragging && action.motion === 'idle' && !reducedMotion,
    );
    // 分片素体直接复用原版 .pet-at.peek（贴左右边）与 data-ledge="bottom" + hideChat（趴底边）
    const useOriginalPeek = isSideMini && isSegmented;
    const useOriginalBottom = isBottomMini && isSegmented;
    const nativeMotion: Motion | string = isHang
      ? 'hang'
      : useOriginalPeek
        ? 'peek'
        : useOriginalBottom
          ? 'hideChat'
          : action.motion !== 'idle'
            ? action.motion
            : isSinging
              ? (isSegmented ? 'sing' : 'dance')
              : 'idle';
    const nativePeekSide: 1 | -1 = nativePetMode === 'mini:right' ? -1 : 1;
    const rootClass = [
      'fpc-native-pet-root',
      isHang ? 'is-hang' : '',
      nativePetMode === 'mini:left' ? 'is-mini-left' : '',
      nativePetMode === 'mini:right' ? 'is-mini-right' : '',
      isBottomMini ? 'is-mini-bottom' : '',
      isMini && !isSegmented ? 'is-static-mini' : '',
      nativePeeking ? 'is-peeking' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const stageStyle = {
      width: `${useOriginalPeek ? NATIVE_PET_ACTOR_WIDTH_PX : NATIVE_PET_CANVAS_PX}px`,
      height: `${NATIVE_PET_CANVAS_PX}px`,
      '--canvas': `${NATIVE_PET_CANVAS_PX}px`,
      '--side': '0%',
      '--bottom-ledge': String(nativeBottomLedge),
    } as React.CSSProperties;

    return (
      <div className={rootClass}>
        <div
          ref={nativeStageRef}
          className={`fpc-native-pet-stage pet-at${useOriginalPeek ? ' peek' : ''}${nativeDragging ? ' dragging' : ''}`}
          data-canvas={NATIVE_PET_CANVAS_PX}
          data-docked={useOriginalPeek || useOriginalBottom ? '' : undefined}
          data-ledge={useOriginalBottom ? 'bottom' : undefined}
          data-peeking={(useOriginalPeek || useOriginalBottom) && nativePeeking ? '' : undefined}
          data-pet-grip={nativeDragging && nativeGrip ? nativeGrip : undefined}
          style={stageStyle}
        >
          <span className="pet-actor">
            <span className="pet-facing">
              {petChar && (
                <PetFigure
                  char={petChar}
                  animate
                  liveOnly
                  showEffects={!isMini}
                  talking={false}
                  peekSide={nativePeekSide}
                  motion={nativeMotion}
                  song={isSinging && isSegmented ? externalSongReader : undefined}
                  motionSeq={useOriginalPeek || useOriginalBottom ? nativePeekSeq : action.seq}
                />
              )}
            </span>
          </span>
        </div>
      </div>
    );
  }

  // 安卓双悬浮窗 - 窗口 2：独立头顶气泡 + 双击半透明迷你聊天窗
  if (options.nativeRole === 'bubble') {
    return (
      <div className="fpc-native-bubble-root">
        {chatOpen && rawChar ? (
          <div ref={popoverRef} className="fpc-native-chat-fill">
            <div className="fpc-chat-header">
              <div className="fpc-char-select-wrap">
                <MiniCharAvatar value={rawChar.avatar} name={rawChar.name} />
                <select
                  className="fpc-char-select"
                  value={rawChar.id}
                  onChange={handleCharChange}
                  aria-label="切换桌宠角色"
                >
                  {characters.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <CaretDown size={12} className="fpc-char-select-caret" />
              </div>
              <button
                type="button"
                className="fpc-header-close"
                aria-label="收起小窗"
                onClick={() => setChatOpen(false)}
              >
                <X size={14} weight="bold" />
              </button>
            </div>

            <div className="fpc-chat-messages">
              {messages.length === 0 && streamingBubbles.length === 0 && (
                <div className="fpc-empty-hint">跟 {rawChar.name} 说点什么，或发刚截的图</div>
              )}
              {messages.map(msg => {
                if (msg.role !== 'user' && msg.role !== 'assistant') return null;
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id ?? `${msg.role}-${msg.timestamp}`}
                    className={`fpc-msg-row ${isUser ? 'is-user' : 'is-assistant'}`}
                  >
                    {msg.type === 'image' || msg.type === 'generated_image' ? (
                      <MiniMessageImage value={msg.content} />
                    ) : (
                      <div className="fpc-msg-bubble">
                        {typeof msg.content === 'string'
                          ? msg.content.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').trim() || '[消息]'
                          : '[消息]'}
                      </div>
                    )}
                  </div>
                );
              })}
              {streamingBubbles.map((text, idx) => (
                <div key={`stream-${idx}`} className="fpc-msg-row is-assistant">
                  <div className="fpc-msg-bubble">{text}</div>
                </div>
              ))}
              {isAnyTyping && streamingBubbles.length === 0 && (
                <div className="fpc-msg-row is-assistant">
                  <div className="fpc-msg-bubble">正在输入…</div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {pendingShot && (
              <div className="fpc-pending-shot">
                <img src={pendingShot.previewUrl} alt="待发截图" />
                <span>已抓刚截的图</span>
                <button
                  type="button"
                  className="fpc-pending-shot-remove"
                  aria-label="取消这张截图"
                  onClick={() => {
                    URL.revokeObjectURL(pendingShot.previewUrl);
                    setPendingShot(null);
                  }}
                >
                  <X size={12} weight="bold" />
                </button>
              </div>
            )}

            <div className="fpc-composer">
              <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleFileChange} />
              <button
                type="button"
                className="fpc-shot-btn"
                disabled={isSending || isAnyTyping}
                onClick={() => void handlePickLatestScreenshot()}
                title="发送刚截的图"
              >
                <ImageIcon size={14} weight="bold" />
                <span>刚截的图</span>
              </button>
              <input
                type="text"
                className="fpc-input"
                value={inputText}
                placeholder={`跟 ${rawChar.name} 说点什么…`}
                disabled={isSending}
                onChange={e => setInputText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
              />
              {isAnyTyping ? (
                <button
                  type="button"
                  className="fpc-send-btn is-stop"
                  aria-label="停止回复"
                  title="停止回复"
                  onClick={handleStopReply}
                >
                  <Stop size={13} weight="fill" />
                </button>
              ) : (
                <button
                  type="button"
                  className="fpc-send-btn"
                  aria-label="发送"
                  disabled={isSending || (!inputText.trim() && !pendingShot)}
                  onClick={() => void handleSend()}
                >
                  <PaperPlaneRight size={14} weight="fill" />
                </button>
              )}
            </div>
          </div>
        ) : balloonText ? (
          <button
            ref={nativeBubbleCardRef}
            type="button"
            className="fpc-native-bubble-card"
            onClick={() => setChatOpen(true)}
          >
            {rawChar && <span className="fpc-native-bubble-name">{rawChar.name}</span>}
            <div className="fpc-native-bubble-body">{balloonText}</div>
            {currentReplyBubble && (
              <div className="fpc-reply-balloon-meta">
                <span>点开看全文</span>
                {bubbleQueue.length > 1 && (
                  <span>
                    {bubbleIndex + 1}/{bubbleQueue.length}
                  </span>
                )}
              </div>
            )}
          </button>
        ) : isAnyTyping ? (
          <button
            ref={nativeBubbleCardRef}
            type="button"
            className="fpc-native-bubble-card"
            onClick={() => setChatOpen(true)}
          >
            正在输入…
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`fpc-root ${options.transparent ? 'is-transparent' : 'is-preview'}`}>
      {!options.transparent && (
        <>
          <div className="fpc-preview-bar">
            <button type="button" className="fpc-preview-back" onClick={handleExitPreview}>
              <ArrowLeft size={13} weight="bold" />
              返回
            </button>
            <span className="fpc-preview-tip">单击互动 · 双击聊天 · 拖边隐藏 · 拖顶倒挂</span>
          </div>
          <div className="fpc-preview-watermark" aria-hidden="true">
            <strong>悬浮桌宠快捷聊天 · 预览模式</strong>
            <span>拎起来会挣扎，拖到左右边会藏起探头，拖到最顶上会倒挂；双击小人在旁边弹出迷你半透明聊天窗。</span>
          </div>
        </>
      )}

      {/* 原版随行桌宠舞台与完整交互 */}
      {petChar && (
        <div
          className={
            'fpc-stage pet-stage pet-size-' +
            (petState?.size || 'md') +
            (tucked ? ' pet-compact' : '') +
            (drag?.edgeDock ? ' pet-edge-hint' : '')
          }
          data-pet-theme={theme}
          style={{ '--pet': `${scalePx}px` } as React.CSSProperties}
          aria-label="悬浮桌宠舞台"
        >
          <div ref={areaRef} className="pet-travel">
            <div
              ref={actorBoxRef}
              data-canvas={canvas}
              data-docked={(tucked && currentMotion === 'peek' && split) || undefined}
              data-peeking={isPeekingOut || undefined}
              data-ledge={ledge}
              className={
                'pet-at' +
                (tucked ? ' peek' : '') +
                (balloonText ? ' speaking' : '') +
                (isDragging ? ' dragging' : '')
              }
              style={
                {
                  left: `calc(${posX * 100}% - ${posX * actorWidth}px)`,
                  top: `calc(${posY * 100}% - ${posY * canvas}px)`,
                  width: actorWidth,
                  height: canvas,
                  '--canvas': `${canvas}px`,
                  '--side': `${(localPos.x < 0.5 ? -sideShift : sideShift)}%`,
                  '--side-abs': `${sideShift}%`,
                } as React.CSSProperties
              }
            >
              {/* 头顶气泡：优先展示角色回复轮播，其次原版触摸台词；小窗展开时不重叠遮挡 */}
              {balloonText && !chatOpen && (
                <button
                  type="button"
                  key={currentReplyBubble ? currentReplyBubble.id : `react-${balloonText}`}
                  className={
                    'pet-balloon fpc-reply-balloon ' +
                    (posX > 0.5 ? 'from-right ' : '') +
                    (balloonBelow ? 'below' : '')
                  }
                  onPointerDown={e => e.stopPropagation()}
                  onClick={() => {
                    if (currentReplyBubble) setChatOpen(true);
                  }}
                >
                  <span className="pet-balloon-tag">{petChar.name}</span>
                  <span className="pet-balloon-body">{balloonText}</span>
                  {currentReplyBubble && (
                    <span className="fpc-reply-balloon-meta">
                      <span>点开看全文</span>
                      {bubbleQueue.length > 1 && (
                        <span>
                          {bubbleIndex + 1}/{bubbleQueue.length}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              )}

              {!balloonText && isAnyTyping && !chatOpen && (
                <div
                  className={
                    'fpc-typing-tag ' +
                    (posX > 0.5 ? 'from-right ' : '') +
                    (balloonBelow ? 'below' : '')
                  }
                >
                  正在输入…
                </div>
              )}

              <button
                type="button"
                className="pet-actor"
                aria-label={`单击互动，双击和${petChar.name}聊天`}
                onContextMenu={e => e.preventDefault()}
                onPointerDown={handleActorPointerDown}
                onPointerMove={handleActorPointerMove}
                onPointerUp={handleActorPointerUp}
                onPointerCancel={cancelPointer}
                onLostPointerCapture={cancelPointer}
              >
                <span className="pet-facing">
                  <PetFigure
                    char={petChar}
                    animate
                    liveOnly
                    showEffects={!tucked}
                    talking={Boolean(currentReplyBubble) && !tucked && !isHanging}
                    peekSide={currentMotion === 'peek' && posX > 0.5 ? -1 : 1}
                    motion={currentMotion}
                    motionSeq={action.seq}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 双击弹出的小巧带尖角半透明迷你聊天窗（紧贴小人旁边，小人全程可见） */}
      {chatOpen && rawChar && (
        <div
          ref={popoverRef}
          className={`fpc-popover ${popoverLayout.placement === 'above' ? 'is-above' : 'is-below'}`}
          style={{
            left: `${popoverLayout.left}px`,
            top: `${popoverLayout.top}px`,
            width: `${popoverLayout.width}px`,
            maxHeight: `${popoverLayout.maxHeight}px`,
          }}
        >
          <span className="fpc-popover-arrow" style={{ left: `${popoverLayout.arrowLeft}px` }} aria-hidden="true" />
          <div className="fpc-popover-inner">
            <div className="fpc-chat-header">
              <div className="fpc-char-select-wrap">
                <MiniCharAvatar value={rawChar.avatar} name={rawChar.name} />
                <select
                  className="fpc-char-select"
                  value={rawChar.id}
                  onChange={handleCharChange}
                  aria-label="切换桌宠角色"
                >
                  {characters.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <CaretDown size={12} className="fpc-char-select-caret" />
              </div>
              <button
                type="button"
                className="fpc-header-close"
                aria-label="收起小窗"
                onClick={() => setChatOpen(false)}
              >
                <X size={14} weight="bold" />
              </button>
            </div>

            <div className="fpc-chat-messages">
              {messages.length === 0 && streamingBubbles.length === 0 && (
                <div className="fpc-empty-hint">跟 {rawChar.name} 说点什么，或发刚截的图</div>
              )}
              {messages.map(msg => {
                if (msg.role !== 'user' && msg.role !== 'assistant') return null;
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id ?? `${msg.role}-${msg.timestamp}`}
                    className={`fpc-msg-row ${isUser ? 'is-user' : 'is-assistant'}`}
                  >
                    {msg.type === 'image' || msg.type === 'generated_image' ? (
                      <MiniMessageImage value={msg.content} />
                    ) : (
                      <div className="fpc-msg-bubble">
                        {typeof msg.content === 'string'
                          ? msg.content.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').trim() || '[消息]'
                          : '[消息]'}
                      </div>
                    )}
                  </div>
                );
              })}
              {streamingBubbles.map((text, idx) => (
                <div key={`stream-${idx}`} className="fpc-msg-row is-assistant">
                  <div className="fpc-msg-bubble">{text}</div>
                </div>
              ))}
              {isAnyTyping && streamingBubbles.length === 0 && (
                <div className="fpc-msg-row is-assistant">
                  <div className="fpc-msg-bubble">正在输入…</div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {pendingShot && (
              <div className="fpc-pending-shot">
                <img src={pendingShot.previewUrl} alt="待发截图" />
                <span>已选截图</span>
                <button
                  type="button"
                  className="fpc-pending-shot-remove"
                  aria-label="取消这张截图"
                  onClick={() => {
                    URL.revokeObjectURL(pendingShot.previewUrl);
                    setPendingShot(null);
                  }}
                >
                  <X size={12} weight="bold" />
                </button>
              </div>
            )}

            <div className="fpc-composer">
              <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleFileChange} />
              <button
                type="button"
                className="fpc-shot-btn"
                disabled={isSending || isAnyTyping}
                onClick={() => void handlePickLatestScreenshot()}
                title="发送刚截的图"
              >
                <ImageIcon size={14} weight="bold" />
                <span>刚截的图</span>
              </button>
              <input
                type="text"
                className="fpc-input"
                value={inputText}
                placeholder={`跟 ${rawChar.name} 说点什么…`}
                disabled={isSending}
                onChange={e => setInputText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
              />
              {isAnyTyping ? (
                <button
                  type="button"
                  className="fpc-send-btn is-stop"
                  aria-label="停止回复"
                  title="停止回复"
                  onClick={handleStopReply}
                >
                  <Stop size={13} weight="fill" />
                </button>
              ) : (
                <button
                  type="button"
                  className="fpc-send-btn"
                  aria-label="发送"
                  disabled={isSending || (!inputText.trim() && !pendingShot)}
                  onClick={() => void handleSend()}
                >
                  <PaperPlaneRight size={14} weight="fill" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FloatingPetChatView;
