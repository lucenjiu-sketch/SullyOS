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
        className="absolute inset-0 bg-[#060912]/72 backdrop-blur-[2px]"
        onClick={() => { if (!busy) onCancel(); }}
      />

      {/* 午夜深蓝外框 + 内部清透象牙素纸抄录长卷 */}
      <div className="relative flex max-h-[89vh] w-full flex-col rounded-t-[14px] border-t border-[#ceb688]/35 bg-gradient-to-b from-[#1c2334] to-[#131824] px-2 pt-2 shadow-[0_-14px_40px_rgba(3,6,14,0.68)]">
        <div
          className="rr-parchment relative flex min-h-0 flex-1 flex-col rounded-t-[9px] px-4 pb-5 pt-4"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
        >
          <CornerFiligree corner="tl" size={12} className="pointer-events-none absolute left-2 top-2 text-[#1e222b]/20" />
          <CornerFiligree corner="tr" size={12} className="pointer-events-none absolute right-2 top-2 text-[#1e222b]/20" />

          {/* 头部 */}
          <div className="relative z-10 flex shrink-0 items-start gap-2.5 border-b border-[#1e222b]/12 pb-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#1e222b]/14 bg-[#ffffff]/60 text-[#78262c]">
              <MemoryCrystalIcon size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="rr-serif text-[14px] font-bold tracking-wide text-[#1e222b]">
                抄录进 {characterName} 的记忆
              </p>
              <p className="mt-0.5 truncate text-[10.5px] text-[#666d7c]">
                出自手札「{discussionWindow.name}」
              </p>
            </div>
            <button
              type="button"
              onClick={() => { if (!busy) onCancel(); }}
              disabled={busy}
              className="shrink-0 rounded-full border border-[#1e222b]/14 bg-[#ffffff]/55 p-1.5 text-[#525866] transition active:scale-90 disabled:opacity-30"
              aria-label="关闭"
            >
              <CloseRuneIcon size={14} />
            </button>
          </div>

          {/* 范围提示与切换 */}
          {!manualHint && totalMessageCount > 0 && (
            <div className="relative z-10 mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#1e222b]/12 bg-[#ebe6dc]/65 px-3 py-2 text-[11px] text-[#454c5c]">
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
                  className="rr-serif rounded-[3px] border border-[#78262c]/35 bg-[#ffffff]/75 px-2 py-0.5 text-[10.5px] font-semibold text-[#78262c] transition active:scale-95 disabled:opacity-40"
                >
                  改为整理整个窗口
                </button>
              )}
              {scope === 'full' && canIncremental && (
                <button
                  type="button"
                  onClick={() => onSwitchScope('incremental')}
                  disabled={busy}
                  className="rr-serif rounded-[3px] border border-[#1e222b]/16 bg-[#ffffff]/75 px-2 py-0.5 text-[10.5px] font-medium text-[#454c5c] transition active:scale-95 disabled:opacity-40"
                >
                  只整理新讨论
                </button>
              )}
            </div>
          )}

          {manualHint && (
            <p className="relative z-10 mt-2.5 shrink-0 rounded-[4px] border border-[#b59862]/40 bg-[#ede7d8]/80 px-3 py-2.5 text-[11px] leading-relaxed text-[#5c4926]">
              {manualHint}
            </p>
          )}

          {/* 主体区域：可滚动的象牙素纸记忆列表 */}
          <div className="relative z-10 mt-3 min-h-0 flex-1 overflow-y-auto pr-0.5">
            {generating ? (
              <div className="rr-note-slip flex flex-col items-center justify-center gap-2.5 rounded-[4px] px-4 py-10 text-center">
                <CompassStarIcon size={20} className="animate-spin text-[#8e7a55]" />
                <span className="rr-serif text-[12.5px] text-[#4e5565]">
                  正在将本次共读抄录为 {characterName} 的记忆手札…
                </span>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {items.length === 0 ? (
                  <div className="rr-note-slip rounded-[4px] px-3 py-6 text-center text-[12px] text-[#6a7180]">
                    手札已全部清空。可以点下方「手动加一条记忆」或「重新生成」。
                  </div>
                ) : (
                  items.map((item, index) => (
                    <div
                      key={item.localId}
                      className="rr-note-slip rounded-[4px] p-2.5"
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <span className="rr-display rounded-[3px] border border-[#1e222b]/14 bg-[#ece7dc]/85 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#363d4c]">
                          {toRomanNumeral(index + 1)}
                        </span>
                        {palaceEnabled && (
                          <select
                            aria-label={`第 ${index + 1} 条记忆的房间`}
                            value={item.room}
                            disabled={saving}
                            onChange={event => updateItem(item.localId, { room: event.target.value as MemoryRoom })}
                            className="rounded-[4px] border border-[#1e222b]/16 bg-[#ffffff]/85 px-2 py-0.5 text-[11px] font-medium text-[#262b36] outline-none [color-scheme:light] focus:border-[#78262c] disabled:opacity-50 [&_option]:bg-[#ffffff] [&_option]:text-[#262b36]"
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
                          className="rounded-[4px] border border-[#1e222b]/16 bg-[#ffffff]/85 px-1.5 py-0.5 text-[10px] text-[#3a4150] outline-none [color-scheme:light] focus:border-[#78262c] disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={() => removeItem(item.localId)}
                          disabled={saving}
                          aria-label={`删除第 ${index + 1} 条记忆`}
                          className="ml-auto flex items-center gap-0.5 rounded-[4px] px-1.5 py-0.5 text-[10.5px] text-[#7c6668] transition hover:text-[#8c3035] active:scale-95 disabled:opacity-35"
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
                        className="w-full resize-none rounded-[4px] border border-[#1e222b]/14 bg-[#ffffff]/75 px-2.5 py-2 text-[12.5px] leading-relaxed text-[#1e222b] outline-none placeholder:text-[#8f96a4] focus:border-[#78262c] focus:bg-[#ffffff] disabled:opacity-60"
                        placeholder={`用 ${characterName} 的口吻写一段「我和你一起读了什么」…`}
                      />
                    </div>
                  ))
                )}

                <button
                  type="button"
                  onClick={addBlankItem}
                  disabled={busy}
                  className="rr-serif flex items-center justify-center gap-1.5 rounded-[4px] border border-dashed border-[#1e222b]/22 bg-transparent py-2 text-[11.5px] font-medium text-[#4d5464] transition active:scale-[0.98] disabled:opacity-40"
                >
                  <PlusRuneIcon size={12} /> 手动加一条记忆
                </button>

                {/* 私聊简洁共读小卡片选项 */}
                <div className="rounded-[4px] border border-[#1e222b]/12 bg-[#ebe6dc]/55 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <OpenGrimoireIcon size={15} className="shrink-0 text-[#6e5c3e]" />
                      <span className="rr-serif text-[12px] font-bold text-[#1e222b]">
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
                          ? 'border-[#78262c] bg-[#78262c]'
                          : 'border-[#1e222b]/20 bg-[#d4cfc4]'
                      }`}
                    >
                      <span
                        className={`absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-[#faf8f4] shadow-sm transition-transform ${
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
                              className="rr-serif rounded-[3px] border border-[#1e222b]/14 bg-[#ffffff]/75 px-1.5 py-0.5 text-[10px] font-medium text-[#3c4352]"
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
                        className="w-full resize-none rounded-[4px] border border-[#1e222b]/14 bg-[#ffffff]/80 px-2.5 py-1.5 text-[12px] leading-relaxed text-[#1e222b] outline-none placeholder:text-[#8f96a4] focus:border-[#78262c] disabled:opacity-60"
                        placeholder="一句话简洁写明一起读了什么（留空会自动取第一条记忆的一句话）…"
                      />
                      <p className="text-[10px] leading-relaxed text-[#6c7382]">
                        小卡片会居中显示在私聊里，只含这句简洁概括，不会自动触发角色回复。
                      </p>
                    </div>
                  )}
                </div>

                <p className="px-1 text-[10px] leading-relaxed text-[#6c7382]">
                  {palaceEnabled
                    ? `每条卡片都可以直接改字、换房间、改日期或删掉。点确认后会直接按这几条存进 ${characterName} 的记忆宫殿和神经链接，不会再被二次拆分。`
                    : `每条卡片都可以直接改字或删掉。点确认后会存进 ${characterName} 的神经链接。`}
                </p>
              </div>
            )}
          </div>

          {error && (
            <p className="relative z-10 mt-2.5 flex shrink-0 gap-1.5 rounded-[4px] border border-[#9e383c]/40 bg-[#f6e4e4] px-3 py-2.5 text-[11px] leading-relaxed text-[#7d2327]">
              <WarningSigilIcon size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          {saving && (
            <p className="relative z-10 mt-2.5 shrink-0 rounded-[4px] border border-[#1e222b]/14 bg-[#ebe6dc]/80 px-3 py-2.5 text-[11px] leading-relaxed text-[#454c5c]">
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
              className="rr-serif flex-1 rounded-[4px] bg-[#78262c] py-3 text-[13.5px] font-semibold tracking-wide text-[#f6f2ea] transition active:scale-[0.98] disabled:opacity-35"
            >
              {saving ? '正在封存入卷…' : `写进记忆（共 ${validItems.length} 条）`}
            </button>
            {!manualHint && (
              <button
                type="button"
                onClick={onRegenerate}
                disabled={busy}
                className="rr-serif flex items-center gap-1 rounded-[4px] border border-[#1e222b]/16 bg-transparent px-3.5 py-3 text-[12px] font-medium text-[#3b4252] transition active:scale-95 disabled:opacity-35"
              >
                <RefreshAstroIcon size={13} /> 重新生成
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rr-serif relative z-10 mt-2 w-full shrink-0 rounded-[4px] py-2 text-[12px] text-[#6c7382] transition active:scale-95 disabled:opacity-35"
          >
            先不写，关掉
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReadingArchiveReview;
