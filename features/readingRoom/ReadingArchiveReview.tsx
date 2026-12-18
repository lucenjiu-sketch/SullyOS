import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { MemoryRoom } from '../../utils/memoryPalace/types';
import {
  buildFallbackChatCardSummary,
  createBlankReadingArchiveDraft,
  formatReadingDateKey,
  READING_ARCHIVE_ROOMS,
  type ReadingArchiveDraftMemory,
} from './archive';
import type { ReadingArchiveScope } from './discussion';
import {
  BurnAshIcon,
  CloseRuneIcon,
  CompassStarIcon,
  CornerFiligree,
  MemoryCrystalIcon,
  OpenGrimoireIcon,
  PlusRuneIcon,
  RefreshAstroIcon,
  toRomanNumeral,
  WarningSigilIcon,
} from './GrimoireIcons';
import type { ReadingDiscussionWindow } from './types';
import './grimoire.css';

/**
 * 共读室 · 写进记忆前的多条记忆卡片预览页（古书羊皮纸抄录卷风格）。
 *
 * ## 为什么是独立组件，不塞进设置页
 *
 * 设置页（`ReadingRoomSettings.tsx`）那边的窗口列表重建会把滚动位置顶回去，
 * 久真机报过（`d0089a76`）。这个预览有「生成中 / 可编辑 / 失败可重试」三种状态，
 * 塞进去就要再碰一遍那条踩过坑的渲染路径。**别搬进去。**
 *
 * ## 所见即所得
 *
 * 这里展示的每一张卡片，确认后会直接作为独立记忆写进记忆宫殿（或神经链接），
 * 不再调第二轮副 LLM 拆分。用户可以逐条改字、改房间、改日期、删除或手动加一条。
 */

export interface ReadingArchiveChatCardOption {
  sendToChat: boolean;
  summary: string;
}

export interface ReadingArchiveReviewProps {
  window: ReadingDiscussionWindow;
  characterName: string;
  /** 角色是否开启了记忆宫殿。开启时显示房间选择，并说明直接存入对应房间。 */
  palaceEnabled: boolean;
  /** 正在从共读讨论提取记忆卡片。 */
  generating: boolean;
  /** 正在写入记忆宫殿（向量化 + 建关联）或神经链接。 */
  saving: boolean;
  /** 提取出来（或手写模式初始）的记忆卡片列表。 */
  drafts?: ReadingArchiveDraftMemory[];
  /** 副 LLM 顺带生成的极简私聊卡片一句话。 */
  chatCardSummary?: string;
  /** 本次讨论涉及的书名列表（展示在私聊卡片预览区）。 */
  chatCardBooks?: string[];
  /** 本次实际整理的范围：增量（上次之后）还是整窗。 */
  scope: ReadingArchiveScope;
  /** 本次参与提取的讨论消息条数。 */
  messageCount: number;
  /** 窗口内全部有效讨论消息条数。 */
  totalMessageCount: number;
  /** 该窗口是否具备增量游标（决定是否允许在「只看新讨论」与「整理整个窗口」间切换）。 */
  canIncremental: boolean;
  /** 这一轮的失败原因。有值时显示红条，用户已编辑的卡片不清掉。 */
  error?: string;
  /** 没配副 LLM、只能手写的提示。有值时显示一条说明。 */
  manualHint?: string;
  onSwitchScope: (nextScope: ReadingArchiveScope) => void;
  onRegenerate: () => void;
  /** 确认写入。参数是用户最终看到（可能改过、删过或增过）的有效卡片列表，以及是否发私聊小卡片的选项。 */
  onConfirm: (finalDrafts: ReadingArchiveDraftMemory[], chatCard: ReadingArchiveChatCardOption) => void;
  onCancel: () => void;
}

const ReadingArchiveReview: React.FC<ReadingArchiveReviewProps> = ({
  window: discussionWindow,
  characterName,
  palaceEnabled,
  generating,
  saving,
  drafts,
  chatCardSummary,
  chatCardBooks = [],
  scope,
  messageCount,
  totalMessageCount,
  canIncremental,
  error,
  manualHint,
  onSwitchScope,
  onRegenerate,
  onConfirm,
  onCancel,
}) => {
  const [items, setItems] = useState<ReadingArchiveDraftMemory[]>(drafts ?? []);
  const [sendChatCard, setSendChatCard] = useState<boolean>(true);
  const [cardSummary, setCardSummary] = useState<string>(chatCardSummary ?? '');

  /**
   * 跟踪上一次收到的 `drafts` 引用，**只在它真的换了的时候**覆盖列表。
   * 防止父组件重渲染把用户刚改的字或换的房间冲掉。
   */
  const lastDraftsRef = useRef<ReadingArchiveDraftMemory[] | undefined>(drafts);
  useEffect(() => {
    if (drafts === lastDraftsRef.current) return;
    lastDraftsRef.current = drafts;
    if (drafts !== undefined) {
      setItems(drafts);
      setCardSummary(
        chatCardSummary?.trim()
          || (drafts.some(d => d.content.trim())
            ? buildFallbackChatCardSummary(drafts, chatCardBooks, discussionWindow.name)
            : ''),
      );
    }
  }, [chatCardBooks, chatCardSummary, discussionWindow.name, drafts]);

  const busy = generating || saving;
  const validItems = items
    .map(item => ({ ...item, content: item.content.trim() }))
    .filter(item => item.content.length > 0);
  const canConfirm = !busy && validItems.length > 0;

  const updateItem = useCallback((
    localId: string,
    patch: Partial<ReadingArchiveDraftMemory>,
  ) => {
    setItems(previous => previous.map(item => (
      item.localId === localId ? { ...item, ...patch } : item
    )));
  }, []);

  const removeItem = useCallback((localId: string) => {
    setItems(previous => previous.filter(item => item.localId !== localId));
  }, []);

  const addBlankItem = useCallback(() => {
    const fallbackDate = items[items.length - 1]?.date
      || formatReadingDateKey(discussionWindow.lastMessageAt || Date.now());
    setItems(previous => [
      ...previous,
      createBlankReadingArchiveDraft(fallbackDate, previous.length),
    ]);
  }, [discussionWindow.lastMessageAt, items]);

  const handleConfirm = useCallback(() => {
    if (!canConfirm) return;
    const resolvedSummary = cardSummary.trim()
      || buildFallbackChatCardSummary(validItems, chatCardBooks, discussionWindow.name);
    onConfirm(validItems, {
      sendToChat: sendChatCard,
      summary: resolvedSummary,
    });
  }, [canConfirm, cardSummary, chatCardBooks, discussionWindow.name, onConfirm, sendChatCard, validItems]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      {/* 遮罩。生成中/写入中点外面不关，免得正在写记忆时被误关掉。 */}
      <div
        className="absolute inset-0 bg-[#0b0705]/72 backdrop-blur-[2px]"
        onClick={() => { if (!busy) onCancel(); }}
      />

      {/* 深胡桃木镶金外框 + 内部羊皮纸抄录长卷 */}
      <div className="relative flex max-h-[89vh] w-full flex-col rounded-t-[14px] border-t-2 border-[#c8a25b]/65 bg-gradient-to-b from-[#2f1d14] to-[#1f130d] px-2 pt-2 shadow-[0_-14px_40px_rgba(0,0,0,0.72)]">
        <div
          className="rr-parchment relative flex min-h-0 flex-1 flex-col rounded-t-[9px] px-4 pb-5 pt-4"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
        >
          <CornerFiligree corner="tl" size={14} className="pointer-events-none absolute left-2 top-2 text-[#9b7438]/70" />
          <CornerFiligree corner="tr" size={14} className="pointer-events-none absolute right-2 top-2 text-[#9b7438]/70" />

          {/* 头部 */}
          <div className="relative z-10 flex shrink-0 items-start gap-2.5 border-b border-[#8f6c3a]/30 pb-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#9c7235]/55 bg-[#e6d1a8]/80 text-[#863619]">
              <MemoryCrystalIcon size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="rr-serif text-[14px] font-bold tracking-wide text-[#2c1c0f]">
                抄录进 {characterName} 的记忆
              </p>
              <p className="mt-0.5 truncate text-[10.5px] text-[#735638]">
                出自手札「{discussionWindow.name}」
              </p>
            </div>
            <button
              type="button"
              onClick={() => { if (!busy) onCancel(); }}
              disabled={busy}
              className="shrink-0 rounded-full border border-[#9a7642]/35 bg-[#e7d6b6]/70 p-1.5 text-[#5c4229] transition active:scale-90 disabled:opacity-30"
              aria-label="关闭"
            >
              <CloseRuneIcon size={14} />
            </button>
          </div>

          {/* 范围提示与切换 */}
          {!manualHint && totalMessageCount > 0 && (
            <div className="relative z-10 mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[5px] border border-[#9b7844]/35 bg-[#e7d7b9]/75 px-3 py-2 text-[11px] text-[#553c24]">
              <span>
                {scope === 'incremental'
                  ? `本次整理：上次写入后的 ${messageCount} 条新讨论`
                  : `本次整理：整个窗口的 ${messageCount} 条讨论`}
              </span>
              {scope === 'incremental' && totalMessageCount > messageCount && (
                <button
                  type="button"
                  onClick={() => onSwitchScope('full')}
                  disabled={busy}
                  className="rr-serif rounded-[4px] border border-[#a85c2d]/50 bg-[#fbf3e1] px-2 py-0.5 text-[10.5px] font-semibold text-[#853618] transition active:scale-95 disabled:opacity-40"
                >
                  改为整理整个窗口
                </button>
              )}
              {scope === 'full' && canIncremental && (
                <button
                  type="button"
                  onClick={() => onSwitchScope('incremental')}
                  disabled={busy}
                  className="rr-serif rounded-[4px] border border-[#9a7844]/45 bg-[#fbf3e1] px-2 py-0.5 text-[10.5px] font-medium text-[#5c422a] transition active:scale-95 disabled:opacity-40"
                >
                  只整理新讨论
                </button>
              )}
            </div>
          )}

          {manualHint && (
            <p className="relative z-10 mt-2.5 shrink-0 rounded-[5px] border border-[#b48036]/45 bg-[#f7e7c1]/85 px-3 py-2.5 text-[11px] leading-relaxed text-[#6b4214]">
              {manualHint}
            </p>
          )}

          {/* 主体区域：可滚动的羊皮纸记忆手札列表 */}
          <div className="relative z-10 mt-3 min-h-0 flex-1 overflow-y-auto pr-0.5">
            {generating ? (
              <div className="rr-note-slip flex flex-col items-center justify-center gap-2.5 rounded-[5px] px-4 py-10 text-center">
                <CompassStarIcon size={22} className="animate-spin text-[#9a6b28]" />
                <span className="rr-serif text-[12.5px] text-[#573e26]">
                  正在将本次共读抄录为 {characterName} 的记忆手札…
                </span>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {items.length === 0 ? (
                  <div className="rr-note-slip rounded-[5px] px-3 py-6 text-center text-[12px] text-[#7c6143]">
                    手札已全部清空。可以点下方「手动加一条记忆」或「重新生成」。
                  </div>
                ) : (
                  items.map((item, index) => (
                    <div
                      key={item.localId}
                      className="rr-note-slip rounded-[5px] p-2.5"
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <span className="rr-display rounded-[3px] border border-[#a15c2b]/45 bg-[#f2dbb0]/85 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#7a3317]">
                          {toRomanNumeral(index + 1)}
                        </span>
                        {palaceEnabled && (
                          <select
                            aria-label={`第 ${index + 1} 条记忆的房间`}
                            value={item.room}
                            disabled={saving}
                            onChange={event => updateItem(item.localId, { room: event.target.value as MemoryRoom })}
                            className="rounded-[4px] border border-[#9a7846]/45 bg-[#fbf4e4] px-2 py-0.5 text-[11px] font-medium text-[#3b2817] outline-none [color-scheme:light] focus:border-[#8e2d25] disabled:opacity-50 [&_option]:bg-[#fbf4e4] [&_option]:text-[#3b2817]"
                          >
                            {READING_ARCHIVE_ROOMS.map(room => (
                              <option key={room.value} value={room.value}>
                                {room.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          type="date"
                          aria-label={`第 ${index + 1} 条记忆的日期`}
                          value={item.date}
                          disabled={saving}
                          onChange={event => updateItem(item.localId, { date: event.target.value })}
                          className="rounded-[4px] border border-[#9a7846]/45 bg-[#fbf4e4] px-1.5 py-0.5 text-[10px] text-[#4b3520] outline-none [color-scheme:light] focus:border-[#8e2d25] disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={() => removeItem(item.localId)}
                          disabled={saving}
                          aria-label={`删除第 ${index + 1} 条记忆`}
                          className="ml-auto flex items-center gap-0.5 rounded-[4px] px-1.5 py-0.5 text-[10.5px] text-[#855a44] transition hover:text-[#8b2820] active:scale-95 disabled:opacity-35"
                        >
                          <BurnAshIcon size={12} /> 删除
                        </button>
                      </div>
                      <textarea
                        value={item.content}
                        onChange={event => updateItem(item.localId, { content: event.target.value })}
                        disabled={saving}
                        rows={4}
                        style={{ colorScheme: 'light' }}
                        className="w-full resize-none rounded-[4px] border border-[#9a7846]/35 bg-[#fcf7eb]/85 px-2.5 py-2 text-[12.5px] leading-relaxed text-[#2b1c10] outline-none placeholder:text-[#9c8262] focus:border-[#8e2d25] focus:bg-[#fffbf2] disabled:opacity-60"
                        placeholder={`用 ${characterName} 的口吻写一段「我和你一起读了什么」…`}
                      />
                    </div>
                  ))
                )}

                <button
                  type="button"
                  onClick={addBlankItem}
                  disabled={busy}
                  className="rr-serif flex items-center justify-center gap-1.5 rounded-[5px] border border-dashed border-[#9a743b]/60 bg-[#f6ebd3]/60 py-2 text-[11.5px] font-medium text-[#5c4024] transition active:scale-[0.98] disabled:opacity-40"
                >
                  <PlusRuneIcon size={12} /> 手动加一条记忆
                </button>

                {/* 私聊简洁共读小卡片选项 */}
                <div className="rounded-[5px] border border-[#9c7742]/45 bg-[#e9d8b8]/75 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <OpenGrimoireIcon size={15} className="shrink-0 text-[#86451e]" />
                      <span className="rr-serif text-[12px] font-bold text-[#332010]">
                        写入后发一张小卡片到私聊
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sendChatCard}
                      disabled={saving}
                      onClick={() => setSendChatCard(prev => !prev)}
                      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-50 ${
                        sendChatCard
                          ? 'border-[#b9823c] bg-[#842a22]'
                          : 'border-[#9a7b4e]/50 bg-[#ccb792]'
                      }`}
                    >
                      <span
                        className={`absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-[#fbf2dd] shadow transition-transform ${
                          sendChatCard ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {sendChatCard && (
                    <div className="mt-2.5 flex flex-col gap-1.5">
                      {chatCardBooks.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {chatCardBooks.map(title => (
                            <span
                              key={title}
                              className="rr-serif rounded-[3px] border border-[#9e7844]/45 bg-[#faf2e0]/90 px-1.5 py-0.5 text-[10px] font-medium text-[#6f3f1d]"
                            >
                              《{title}》
                            </span>
                          ))}
                        </div>
                      )}
                      <textarea
                        value={cardSummary}
                        onChange={event => setCardSummary(event.target.value)}
                        disabled={saving}
                        maxLength={120}
                        rows={2}
                        style={{ colorScheme: 'light' }}
                        className="w-full resize-none rounded-[4px] border border-[#9a7846]/40 bg-[#fcf7eb]/90 px-2.5 py-1.5 text-[12px] leading-relaxed text-[#2b1c10] outline-none placeholder:text-[#9c8262] focus:border-[#8e2d25] disabled:opacity-60"
                        placeholder="一句话简洁写明一起读了什么（留空会自动取第一条记忆的一句话）…"
                      />
                      <p className="text-[10px] leading-relaxed text-[#72573a]">
                        小卡片会居中显示在私聊里，只含这句简洁概括，不会自动触发角色回复。
                      </p>
                    </div>
                  )}
                </div>

                <p className="px-1 text-[10px] leading-relaxed text-[#7a5f42]">
                  {palaceEnabled
                    ? `每条卡片都可以直接改字、换房间、改日期或删掉。点确认后会直接按这几条存进 ${characterName} 的记忆宫殿和神经链接，不会再被二次拆分。`
                    : `每条卡片都可以直接改字或删掉。点确认后会存进 ${characterName} 的神经链接。`}
                </p>
              </div>
            )}
          </div>

          {error && (
            <p className="relative z-10 mt-2.5 flex shrink-0 gap-1.5 rounded-[5px] border border-[#a13b31]/50 bg-[#f7dfd9]/90 px-3 py-2.5 text-[11px] leading-relaxed text-[#7d211b]">
              <WarningSigilIcon size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          {saving && (
            <p className="relative z-10 mt-2.5 shrink-0 rounded-[5px] border border-[#9a7844]/40 bg-[#e9d9ba]/80 px-3 py-2.5 text-[11px] leading-relaxed text-[#523b24]">
              {palaceEnabled
                ? `正在把这 ${validItems.length} 条记忆存进记忆宫殿（生成向量并建关联），请稍等一下，别关页面。`
                : `正在把这 ${validItems.length} 条记忆存进神经链接…`}
            </p>
          )}

          <div className="relative z-10 mt-3.5 flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canConfirm}
              className="rr-serif flex-1 rounded-[5px] border border-[#c99e52]/65 bg-gradient-to-b from-[#822a22] to-[#5e1c16] py-3 text-[13.5px] font-semibold tracking-wide text-[#f7e7c5] shadow-md transition active:scale-[0.98] disabled:opacity-35"
            >
              {saving ? '正在封存入卷…' : `写进记忆（共 ${validItems.length} 条）`}
            </button>
            {!manualHint && (
              <button
                type="button"
                onClick={onRegenerate}
                disabled={busy}
                className="rr-serif flex items-center gap-1 rounded-[5px] border border-[#9a7744]/50 bg-[#e6d5b4]/85 px-3.5 py-3 text-[12px] font-medium text-[#4b351e] transition active:scale-95 disabled:opacity-35"
              >
                <RefreshAstroIcon size={13} /> 重新生成
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rr-serif relative z-10 mt-2 w-full shrink-0 rounded-[5px] py-2 text-[12px] text-[#74593c] transition active:scale-95 disabled:opacity-35"
          >
            先不写，关掉
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReadingArchiveReview;
