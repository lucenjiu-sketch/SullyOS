import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CaretDown, Image as ImageIcon, PaperPlaneRight, X } from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import { useChatAI } from '../../hooks/useChatAI';
import { DB } from '../../utils/db';
import { processImageToBlob } from '../../utils/file';
import { putImageBlobDeduped, useBlobRefUrl } from '../../utils/blobRef';
import { readPets, usePetReader } from '../../utils/desktopPet/petSubscription';
import { usePetLooks } from '../../utils/desktopPet/usePetLooks';
import { stagePet } from '../../utils/desktopPet/state';
import PetFigure from './PetFigure';
import type { CharacterProfile, Message } from '../../types';
import {
  buildExitFloatingPetOverlayUrl,
  clampDockPosition,
  computeBubbleDisplayMs,
  dataUrlToFile,
  extractNewAssistantBubbles,
  loadFloatingPetPosition,
  loadSavedFloatingPetCharId,
  saveFloatingPetCharId,
  saveFloatingPetPosition,
  type FloatingPetBubbleItem,
  type FloatingPetDockPosition,
  type FloatingPetOverlayOptions,
} from '../../utils/floatingPetChat';
import './floatingPetChat.css';

const PET_BOX_SIZE = 112;
const RECENT_MESSAGE_LIMIT = 24;
const DOUBLE_TAP_WINDOW_MS = 320;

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

const FallbackPetAvatar: React.FC<{ value?: string; name: string }> = ({ value, name }) => {
  const url = useBlobRefUrl(value);
  if (!url) return <div className="fpc-pet-fallback-avatar" />;
  return <img className="fpc-pet-fallback-avatar" src={url} alt={name} />;
};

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

  // 单角色选择：URL 参数 > 上次记住的角色 > 随行桌宠当前第一位出勤角色 > 角色列表第一位
  const [selectedCharId, setSelectedCharId] = useState<string>(() => options.charId || loadSavedFloatingPetCharId() || '');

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

  // 聊天记录与头顶轮播气泡队列
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [pendingShot, setPendingShot] = useState<{ file: File; previewUrl: string } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [bubbleQueue, setBubbleQueue] = useState<FloatingPetBubbleItem[]>([]);
  const [bubbleIndex, setBubbleIndex] = useState(0);

  const knownAssistantIdsRef = useRef<Set<number>>(new Set());
  const initializedCharRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeCharIdRef = useRef<string>('');
  activeCharIdRef.current = rawChar?.id || '';

  // 通知未来安卓外壳小窗展开状态
  useEffect(() => {
    try {
      window.__SullyPetOverlayBridge?.setExpanded?.(chatOpen);
    } catch {
      // 忽略外部桥异常
    }
  }, [chatOpen]);

  // 切换角色或首次挂载时读取最近消息，并标记为“已读旧消息”，避免旧回复冒在头顶
  useEffect(() => {
    const charId = rawChar?.id;
    if (!charId) return;
    let cancelled = false;
    initializedCharRef.current = null;
    setBubbleQueue([]);
    setBubbleIndex(0);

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

  // 清理本地缩略图 ObjectURL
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

  // 头顶气泡一条一条轮着冒
  const currentBubble = bubbleQueue[bubbleIndex] || null;
  useEffect(() => {
    if (!currentBubble) return;
    const ms = computeBubbleDisplayMs(currentBubble.text);
    const timer = window.setTimeout(() => {
      if (bubbleIndex + 1 < bubbleQueue.length) {
        setBubbleIndex(i => i + 1);
      } else {
        setBubbleQueue([]);
        setBubbleIndex(0);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [currentBubble, bubbleIndex, bubbleQueue.length]);

  // 小窗打开或新消息到达时自动滚到底部
  useEffect(() => {
    if (!chatOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatOpen, messages.length, streamingBubbles.length, isTyping]);

  // 桌宠位置：拖动 + 松手自动贴左右边
  const [dockPos, setDockPos] = useState<FloatingPetDockPosition>(() => loadFloatingPetPosition());
  const [dragCoord, setDragCoord] = useState<{ left: number; top: number } | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const computeAnchoredCoord = useCallback((pos: FloatingPetDockPosition) => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const left = pos.side === 'left' ? 4 : Math.max(4, vw - PET_BOX_SIZE - 4);
    const top = Math.max(56, Math.min(vh - PET_BOX_SIZE - 24, Math.round(vh * pos.yRatio)));
    return { left, top };
  }, []);

  const anchoredCoord = computeAnchoredCoord(dockPos);
  const activeLeft = dragCoord ? dragCoord.left : anchoredCoord.left;
  const activeTop = dragCoord ? dragCoord.top : anchoredCoord.top;

  const handlePetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: anchoredCoord.left,
      originTop: anchoredCoord.top,
      moved: false,
    };
  };

  const handlePetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 8) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const nextLeft = Math.max(0, Math.min(vw - PET_BOX_SIZE, drag.originLeft + dx));
    const nextTop = Math.max(48, Math.min(vh - PET_BOX_SIZE - 12, drag.originTop + dy));
    setDragCoord({ left: nextLeft, top: nextTop });
  };

  const handlePetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;

    if (drag.moved && dragCoord) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const centerX = dragCoord.left + PET_BOX_SIZE / 2;
      const nextPos = clampDockPosition({
        side: centerX < vw / 2 ? 'left' : 'right',
        yRatio: dragCoord.top / Math.max(1, vh),
      });
      setDockPos(nextPos);
      saveFloatingPetPosition(nextPos);
      setDragCoord(null);
      return;
    }

    setDragCoord(null);
    // 识别双击小人（兼容手机触摸）
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && now - prev.time <= DOUBLE_TAP_WINDOW_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 28) {
      lastTapRef.current = null;
      setChatOpen(open => !open);
    } else {
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    }
  };

  // 「发刚截的图」：有安卓外壳桥时自动抓最新截图；网页预览下打开相册选刚截的图
  const handlePickLatestScreenshot = async () => {
    const bridge = window.__SullyPetOverlayBridge;
    if (bridge?.pickLatestScreenshot) {
      try {
        const res = await bridge.pickLatestScreenshot();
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
    if (!rawChar || isSending || isTyping) return;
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
  };

  const handleExitPreview = () => {
    window.location.href = buildExitFloatingPetOverlayUrl(window.location.href);
  };

  return (
    <div className={`fpc-root ${options.transparent ? 'is-transparent' : 'is-preview'}`}>
      {!options.transparent && (
        <>
          <div className="fpc-preview-bar">
            <button type="button" className="fpc-preview-back" onClick={handleExitPreview}>
              <ArrowLeft size={14} weight="bold" />
              返回
            </button>
            <span className="fpc-preview-tip">双击小人聊 · 拖动贴边 · 回复头顶轮播</span>
          </div>
          <div className="fpc-preview-watermark" aria-hidden="true">
            <strong>悬浮桌宠快捷聊天 · 预览模式</strong>
            <span>拖动旁边的小人贴边，双击打开半透明小窗发消息或发刚截的图；收起小窗后，回复会在头顶一条一条轮着冒出来。</span>
          </div>
        </>
      )}

      {/* 桌宠小人 + 头顶轮播气泡 */}
      {petChar && (
        <div
          className={`fpc-pet-anchor ${dragCoord ? 'is-dragging' : ''}`}
          style={{ left: `${activeLeft}px`, top: `${activeTop}px` }}
          onPointerDown={handlePetPointerDown}
          onPointerMove={handlePetPointerMove}
          onPointerUp={handlePetPointerUp}
          onPointerCancel={() => {
            dragStateRef.current = null;
            setDragCoord(null);
          }}
        >
          {currentBubble && (
            <button
              type="button"
              key={currentBubble.id}
              className={`fpc-head-bubble ${dockPos.side === 'right' ? 'align-right' : 'align-left'}`}
              onPointerDown={e => e.stopPropagation()}
              onClick={() => setChatOpen(true)}
            >
              <div className="fpc-head-bubble-text">{currentBubble.text}</div>
              <div className="fpc-head-bubble-meta">
                <span>点开看全文</span>
                {bubbleQueue.length > 1 && (
                  <span>
                    {bubbleIndex + 1}/{bubbleQueue.length}
                  </span>
                )}
              </div>
            </button>
          )}

          {!currentBubble && isTyping && !chatOpen && (
            <div className="fpc-typing-pill">正在输入…</div>
          )}

          <div className="fpc-pet-hit" role="button" aria-label={`双击和${petChar.name}聊天`}>
            {petChar.chibiStudio?.vectorPet ? (
              <PetFigure
                char={petChar}
                animate
                talking={Boolean(currentBubble) || isTyping}
                motion={currentBubble ? 'wave' : 'idle'}
                peekSide={dockPos.side === 'right' ? -1 : 1}
              />
            ) : (
              <FallbackPetAvatar value={petChar.avatar} name={petChar.name} />
            )}
          </div>
        </div>
      )}

      {/* 双击弹出的半透明快捷聊天小窗 */}
      {chatOpen && rawChar && (
        <div className="fpc-chat-backdrop" onClick={() => setChatOpen(false)}>
          <div className="fpc-chat-card" onClick={e => e.stopPropagation()}>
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
                <CaretDown size={13} className="fpc-char-select-caret" />
              </div>
              <button
                type="button"
                className="fpc-header-close"
                aria-label="收起小窗"
                onClick={() => setChatOpen(false)}
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            <div className="fpc-chat-messages">
              {messages.length === 0 && streamingBubbles.length === 0 && (
                <div className="fpc-empty-hint">直接打字，或点下方「刚截的图」分享给 {rawChar.name}</div>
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
              {isTyping && streamingBubbles.length === 0 && (
                <div className="fpc-msg-row is-assistant">
                  <div className="fpc-msg-bubble">正在输入…</div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {pendingShot && (
              <div className="fpc-pending-shot">
                <img src={pendingShot.previewUrl} alt="待发截图" />
                <span>已选好截图，可配一句文字一起发</span>
                <button
                  type="button"
                  className="fpc-pending-shot-remove"
                  aria-label="取消这张截图"
                  onClick={() => {
                    URL.revokeObjectURL(pendingShot.previewUrl);
                    setPendingShot(null);
                  }}
                >
                  <X size={13} weight="bold" />
                </button>
              </div>
            )}

            <div className="fpc-composer">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="fpc-shot-btn"
                disabled={isSending || isTyping}
                onClick={() => void handlePickLatestScreenshot()}
                title="发送刚截的图"
              >
                <ImageIcon size={16} weight="bold" />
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
              <button
                type="button"
                className="fpc-send-btn"
                aria-label="发送"
                disabled={isSending || isTyping || (!inputText.trim() && !pendingShot)}
                onClick={() => void handleSend()}
              >
                <PaperPlaneRight size={16} weight="fill" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FloatingPetChatView;
