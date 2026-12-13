import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowClockwise, BookOpen, Brain, Plus, Trash, WarningCircle, X } from '@phosphor-icons/react';
import type { MemoryRoom } from '../../utils/memoryPalace/types';
import {
  buildFallbackChatCardSummary,
  createBlankReadingArchiveDraft,
  formatReadingDateKey,
  READING_ARCHIVE_ROOMS,
  type ReadingArchiveDraftMemory,
} from './archive';
import type { ReadingArchiveScope } from './discussion';
import type { ReadingDiscussionWindow } from './types';

/**
 * 共读室 · 写进记忆前的多条记忆卡片预览页。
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
        className="absolute inset-0 bg-black/45"
        onClick={() => { if (!busy) onCancel(); }}
      />
      <div className="relative flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-[#fbf6ec] px-4 pb-5 pt-4 shadow-2xl">
        {/* 头部 */}
        <div className="flex shrink-0 items-start gap-2">
          <Brain size={18} weight="bold" className="mt-0.5 shrink-0 text-orange-600" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-stone-800">
              写进 {characterName} 的记忆
            </p>
            <p className="mt-0.5 truncate text-[10px] text-stone-500">
              来自「{discussionWindow.name}」
            </p>
          </div>
          <button
            onClick={() => { if (!busy) onCancel(); }}
            disabled={busy}
            className="shrink-0 rounded-lg p-1 text-stone-400 transition active:scale-90 disabled:opacity-30"
            aria-label="关闭"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* 范围提示与切换 */}
        {!manualHint && totalMessageCount > 0 && (
          <div className="mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-200/60 px-3 py-2 text-[11px] text-stone-600">
            <span>
              {scope === 'incremental'
                ? `本次整理：上次写入后的 ${messageCount} 条新讨论`
                : `本次整理：整个窗口的 ${messageCount} 条讨论`}
            </span>
            {scope === 'incremental' && totalMessageCount > messageCount && (
              <button
                onClick={() => onSwitchScope('full')}
                disabled={busy}
                className="rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-orange-700 ring-1 ring-orange-200 transition active:scale-95 disabled:opacity-40"
              >
                改为整理整个窗口
              </button>
            )}
            {scope === 'full' && canIncremental && (
              <button
                onClick={() => onSwitchScope('incremental')}
                disabled={busy}
                className="rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600 ring-1 ring-stone-200 transition active:scale-95 disabled:opacity-40"
              >
                只整理新讨论
              </button>
            )}
          </div>
        )}

        {manualHint && (
          <p className="mt-2.5 shrink-0 rounded-xl bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800 ring-1 ring-amber-200">
            {manualHint}
          </p>
        )}

        {/* 主体区域：可滚动的卡片列表 */}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-0.5">
          {generating ? (
            <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-8 ring-1 ring-stone-200">
              <span className="flex gap-1">
                {[0, 1, 2].map(index => (
                  <span
                    key={index}
                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-stone-400"
                    style={{ animationDelay: `${index * 160}ms` }}
                  />
                ))}
              </span>
              <span className="text-[12px] text-stone-500">
                正在把这次共读拆成 {characterName} 的记忆卡片…
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {items.length === 0 ? (
                <div className="rounded-xl bg-white px-3 py-6 text-center text-[12px] text-stone-400 ring-1 ring-stone-200">
                  卡片已经全部删掉了。可以点下面「手动加一条」或「重新生成」。
                </div>
              ) : (
                items.map((item, index) => (
                  <div
                    key={item.localId}
                    className="rounded-xl bg-white p-2.5 ring-1 ring-stone-200"
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
                        #{index + 1}
                      </span>
                      {palaceEnabled && (
                        <select
                          aria-label={`第 ${index + 1} 条记忆的房间`}
                          value={item.room}
                          disabled={saving}
                          onChange={event => updateItem(item.localId, { room: event.target.value as MemoryRoom })}
                          className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700 outline-none ring-1 ring-stone-200 focus:ring-orange-400 disabled:opacity-50"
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
                        className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 outline-none ring-1 ring-stone-200 focus:ring-orange-400 disabled:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(item.localId)}
                        disabled={saving}
                        aria-label={`删除第 ${index + 1} 条记忆`}
                        className="ml-auto flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] text-stone-400 transition hover:text-red-600 active:scale-95 disabled:opacity-35"
                      >
                        <Trash size={12} weight="bold" /> 删除
                      </button>
                    </div>
                    <textarea
                      value={item.content}
                      onChange={event => updateItem(item.localId, { content: event.target.value })}
                      disabled={saving}
                      rows={4}
                      className="w-full resize-none rounded-lg bg-stone-50/70 px-2.5 py-2 text-[12.5px] leading-relaxed text-stone-800 outline-none ring-1 ring-stone-200/80 focus:bg-white focus:ring-2 focus:ring-orange-400 disabled:opacity-60"
                      placeholder={`用 ${characterName} 的口吻写一段「我和你一起读了什么」…`}
                    />
                  </div>
                ))
              )}

              <button
                type="button"
                onClick={addBlankItem}
                disabled={busy}
                className="flex items-center justify-center gap-1 rounded-xl border border-dashed border-stone-300 bg-white/60 py-2 text-[11px] font-medium text-stone-600 transition active:scale-95 disabled:opacity-40"
              >
                <Plus size={12} weight="bold" /> 手动加一条记忆
              </button>

              {/* 私聊简洁共读小卡片选项 */}
              <div className="rounded-xl bg-[#f5ecdc]/85 p-3 ring-1 ring-[#e4d5bc]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <BookOpen size={14} weight="bold" className="shrink-0 text-[#9c5a2b]" />
                    <span className="text-[11.5px] font-semibold text-stone-800">
                      写入后发一张小卡片到私聊
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sendChatCard}
                    disabled={saving}
                    onClick={() => setSendChatCard(prev => !prev)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                      sendChatCard ? 'bg-orange-600' : 'bg-stone-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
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
                            className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-[#7a4b26] ring-1 ring-[#e2d2b8]"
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
                      className="w-full resize-none rounded-lg bg-white/90 px-2.5 py-1.5 text-[12px] leading-relaxed text-stone-800 outline-none ring-1 ring-[#e2d2b8] focus:ring-2 focus:ring-orange-400 disabled:opacity-60"
                      placeholder="一句话简洁写明一起读了什么（留空会自动取第一条记忆的一句话）…"
                    />
                    <p className="text-[10px] leading-relaxed text-stone-500">
                      小卡片会居中显示在私聊里，只含这句简洁概括，不会自动触发角色回复。
                    </p>
                  </div>
                )}
              </div>

              <p className="px-1 text-[10px] leading-relaxed text-stone-400">
                {palaceEnabled
                  ? `每条卡片都可以直接改字、换房间、改日期或删掉。点确认后会直接按这几条存进 ${characterName} 的记忆宫殿和神经链接，不会再被二次拆分。`
                  : `每条卡片都可以直接改字或删掉。点确认后会存进 ${characterName} 的神经链接。`}
              </p>
            </div>
          )}
        </div>

        {error && (
          <p className="mt-2.5 flex shrink-0 gap-1.5 rounded-xl bg-red-50 px-3 py-2.5 text-[11px] leading-relaxed text-red-700 ring-1 ring-red-200">
            <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        {saving && (
          <p className="mt-2.5 shrink-0 rounded-xl bg-stone-100 px-3 py-2.5 text-[11px] leading-relaxed text-stone-600">
            {palaceEnabled
              ? `正在把这 ${validItems.length} 条记忆存进记忆宫殿（生成向量并建关联），请稍等一下，别关页面。`
              : `正在把这 ${validItems.length} 条记忆存进神经链接…`}
          </p>
        )}

        <div className="mt-3.5 flex shrink-0 items-center gap-2">
          <button
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="flex-1 rounded-xl bg-orange-600 py-3 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-35"
          >
            {saving ? '正在写入…' : `写进记忆（共 ${validItems.length} 条）`}
          </button>
          {!manualHint && (
            <button
              onClick={onRegenerate}
              disabled={busy}
              className="flex items-center gap-1 rounded-xl bg-stone-200/80 px-3.5 py-3 text-[12px] text-stone-700 transition active:scale-95 disabled:opacity-35"
            >
              <ArrowClockwise size={13} weight="bold" /> 重新生成
            </button>
          )}
        </div>
        <button
          onClick={onCancel}
          disabled={saving}
          className="mt-2 w-full shrink-0 rounded-xl py-2 text-[12px] text-stone-500 transition active:scale-95 disabled:opacity-35"
        >
          先不写，关掉
        </button>
      </div>
    </div>
  );
};

export default ReadingArchiveReview;
