import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, MagnifyingGlass, X } from '@phosphor-icons/react';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import {
    buildResultSnippet,
    loadCharSearchMessages,
    searchMessageIndices,
    splitSearchTerms,
    type ChatSearchItem,
    type ChatSearchRoleFilter,
} from '../../utils/chatSearch';

interface ChatSearchModalProps {
    charId: string;
    charName: string;
    onClose: () => void;
}

const RESULTS_PAGE_SIZE = 50;
const CONTEXT_INITIAL_BEFORE = 10;
const CONTEXT_INITIAL_AFTER = 10;
const CONTEXT_EXPAND_STEP = 15;

function escapeRegExp(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const HighlightedText: React.FC<{ text: string; terms: readonly string[] }> = ({ text, terms }) => {
    if (!text || terms.length === 0) return <>{text}</>;
    const unique = Array.from(new Set(terms.filter(Boolean))).sort((a, b) => b.length - a.length);
    if (unique.length === 0) return <>{text}</>;
    const re = new RegExp(`(${unique.map(escapeRegExp).join('|')})`, 'gi');
    const parts = text.split(re);
    return (
        <>
            {parts.map((part, idx) =>
                idx % 2 === 1
                    ? <mark key={idx} className="rounded bg-amber-200/90 px-0.5 text-slate-900">{part}</mark>
                    : part,
            )}
        </>
    );
};

const ChatSearchModal: React.FC<ChatSearchModalProps> = ({ charId, charName, onClose }) => {
    const [allMessages, setAllMessages] = useState<ChatSearchItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [inputValue, setInputValue] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState<ChatSearchRoleFilter>('all');
    const [visibleResultCount, setVisibleResultCount] = useState(RESULTS_PAGE_SIZE);

    // 点中某条搜索结果后进入完整前后文视图
    const [contextTargetIndex, setContextTargetIndex] = useState<number | null>(null);
    const [contextRange, setContextRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
    const targetMsgRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    // 拦截返回键：在前后文视图时先退回搜索结果，在列表视图时关闭弹窗
    useLocalBackHandler(() => {
        if (contextTargetIndex !== null) {
            setContextTargetIndex(null);
        } else {
            onClose();
        }
        return true;
    }, 75, true);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError('');
        loadCharSearchMessages(charId)
            .then((items) => {
                if (!cancelled) setAllMessages(items);
            })
            .catch(() => {
                if (!cancelled) setError('读取聊天记录失败，请稍后重试');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, [charId]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedQuery(inputValue);
            setVisibleResultCount(RESULTS_PAGE_SIZE);
        }, 160);
        return () => window.clearTimeout(timer);
    }, [inputValue]);

    useEffect(() => {
        if (contextTargetIndex === null) {
            inputRef.current?.focus();
        }
    }, [contextTargetIndex]);

    useEffect(() => {
        if (contextTargetIndex !== null) {
            const raf = window.requestAnimationFrame(() => {
                targetMsgRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
            });
            return () => window.cancelAnimationFrame(raf);
        }
    }, [contextTargetIndex]);

    const terms = useMemo(() => splitSearchTerms(debouncedQuery), [debouncedQuery]);
    const matchedIndices = useMemo(
        () => searchMessageIndices(allMessages, debouncedQuery, roleFilter),
        [allMessages, debouncedQuery, roleFilter],
    );

    const openContext = (targetIndex: number) => {
        setContextTargetIndex(targetIndex);
        setContextRange({
            start: Math.max(0, targetIndex - CONTEXT_INITIAL_BEFORE),
            end: Math.min(allMessages.length, targetIndex + CONTEXT_INITIAL_AFTER + 1),
        });
    };

    const senderLabel = (role: ChatSearchItem['role']) => {
        if (role === 'user') return '我';
        if (role === 'assistant') return charName;
        return '系统';
    };

    if (typeof document === 'undefined') return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-3 sm:p-5 [color-scheme:light]"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="搜索聊天记录"
                className="flex h-[min(86vh,720px)] w-[min(94vw,540px)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-800 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                {contextTargetIndex === null ? (
                    <>
                        {/* 搜索顶栏 */}
                        <div className="shrink-0 border-b border-slate-100 px-4 pt-4 pb-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="text-sm font-bold text-slate-800">
                                    搜索与「{charName}」的聊天记录
                                </div>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="关闭搜索"
                                    className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                                >
                                    <X className="h-4 w-4" weight="bold" />
                                </button>
                            </div>

                            <div className="relative flex items-center">
                                <MagnifyingGlass className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" weight="bold" />
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={inputValue}
                                    onChange={(e) => setInputValue(e.target.value)}
                                    placeholder="输入关键词或日期（如 生日 / 2026-12）"
                                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none"
                                />
                                {inputValue && (
                                    <button
                                        type="button"
                                        onClick={() => { setInputValue(''); setDebouncedQuery(''); inputRef.current?.focus(); }}
                                        aria-label="清空搜索词"
                                        className="absolute right-2.5 rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                                    >
                                        <X className="h-3.5 w-3.5" weight="bold" />
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    {([
                                        { id: 'all', label: '全部' },
                                        { id: 'user', label: '我' },
                                        { id: 'assistant', label: charName },
                                    ] as { id: ChatSearchRoleFilter; label: string }[]).map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => { setRoleFilter(tab.id); setVisibleResultCount(RESULTS_PAGE_SIZE); }}
                                            className={`max-w-[110px] truncate rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                                                roleFilter === tab.id
                                                    ? 'bg-primary text-white'
                                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                                <div className="shrink-0 text-[11px] text-slate-400">
                                    {loading
                                        ? '正在读取记录…'
                                        : terms.length > 0
                                            ? `找到 ${matchedIndices.length} 条`
                                            : `共 ${allMessages.length} 条记录`}
                                </div>
                            </div>
                        </div>

                        {/* 搜索结果列表 */}
                        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
                            {error ? (
                                <div className="py-12 text-center text-sm text-rose-500">{error}</div>
                            ) : loading ? (
                                <div className="py-12 text-center text-sm text-slate-400">正在加载历史记录…</div>
                            ) : terms.length === 0 ? (
                                <div className="py-12 text-center text-xs text-slate-400 leading-relaxed">
                                    输入关键词或日期开始搜索，支持空格隔开多个词。<br />
                                    点任意结果可查看该条消息的完整前后文。
                                </div>
                            ) : matchedIndices.length === 0 ? (
                                <div className="py-12 text-center text-sm text-slate-400">没有找到匹配的聊天记录</div>
                            ) : (
                                <>
                                    {matchedIndices.slice(0, visibleResultCount).map((idx) => {
                                        const item = allMessages[idx];
                                        const snippet = buildResultSnippet(item.text, terms);
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => openContext(idx)}
                                                className="w-full rounded-2xl border border-slate-100 bg-slate-50/90 p-3 text-left transition-colors hover:border-primary/40 hover:bg-slate-100/70"
                                            >
                                                <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                                    <span className={`font-semibold ${item.role === 'user' ? 'text-primary' : 'text-slate-600'}`}>
                                                        {senderLabel(item.role)}
                                                    </span>
                                                    <span>{item.dateText}</span>
                                                </div>
                                                <div className="text-sm leading-relaxed text-slate-700 break-words">
                                                    <HighlightedText text={snippet} terms={terms} />
                                                </div>
                                            </button>
                                        );
                                    })}
                                    {visibleResultCount < matchedIndices.length && (
                                        <button
                                            type="button"
                                            onClick={() => setVisibleResultCount((n) => n + RESULTS_PAGE_SIZE)}
                                            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                        >
                                            加载更多结果（还有 {matchedIndices.length - visibleResultCount} 条）
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    </>
                ) : (
                    <>
                        {/* 完整前后文顶栏 */}
                        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                            <button
                                type="button"
                                onClick={() => setContextTargetIndex(null)}
                                className="flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                            >
                                <ArrowLeft className="h-4 w-4" weight="bold" />
                                返回搜索结果
                            </button>
                            <div className="text-xs text-slate-400">
                                {allMessages[contextTargetIndex]?.dateText}
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="关闭搜索"
                                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            >
                                <X className="h-4 w-4" weight="bold" />
                            </button>
                        </div>

                        {/* 完整前后文正文区（每条消息完整展示，不截断） */}
                        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                            {contextRange.start > 0 ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setContextRange((r) => ({
                                            ...r,
                                            start: Math.max(0, r.start - CONTEXT_EXPAND_STEP),
                                        }))
                                    }
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                                >
                                    ↑ 加载更早 {Math.min(CONTEXT_EXPAND_STEP, contextRange.start)} 条
                                </button>
                            ) : (
                                <div className="py-1 text-center text-[11px] text-slate-300">已到最早记录</div>
                            )}

                            {allMessages.slice(contextRange.start, contextRange.end).map((item, offset) => {
                                const realIndex = contextRange.start + offset;
                                const isTarget = realIndex === contextTargetIndex;
                                const isUser = item.role === 'user';
                                return (
                                    <div
                                        key={item.id}
                                        ref={isTarget ? targetMsgRef : undefined}
                                        className={`rounded-2xl border p-3 ${
                                            isTarget
                                                ? 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-200/70'
                                                : isUser
                                                    ? 'border-sky-100 bg-sky-50/60'
                                                    : 'border-slate-100 bg-slate-50/90'
                                        }`}
                                    >
                                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                            <div className="flex items-center gap-1.5">
                                                <span className={`font-semibold ${isUser ? 'text-primary' : 'text-slate-700'}`}>
                                                    {senderLabel(item.role)}
                                                </span>
                                                {isTarget && (
                                                    <span className="rounded-full bg-amber-400/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                                        命中
                                                    </span>
                                                )}
                                            </div>
                                            <span>{item.dateText}</span>
                                        </div>
                                        <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 select-text">
                                            <HighlightedText text={item.text || '[空消息]'} terms={terms} />
                                        </div>
                                    </div>
                                );
                            })}

                            {contextRange.end < allMessages.length ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setContextRange((r) => ({
                                            ...r,
                                            end: Math.min(allMessages.length, r.end + CONTEXT_EXPAND_STEP),
                                        }))
                                    }
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                                >
                                    ↓ 加载更晚 {Math.min(CONTEXT_EXPAND_STEP, allMessages.length - contextRange.end)} 条
                                </button>
                            ) : (
                                <div className="py-1 text-center text-[11px] text-slate-300">已到最新记录</div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>,
        document.body,
    );
};

export default ChatSearchModal;
