import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Plus, X, ArrowCounterClockwise } from '@phosphor-icons/react';
import {
    addKaomojis,
    loadKaomojis,
    mergeDefaultKaomojis,
    parseBulkKaomojiInput,
    promoteKaomoji,
    removeKaomoji,
    saveKaomojis,
} from '../../utils/kaomojiStore';

interface KaomojiPanelProps {
    manageMode: boolean;
    isDiscordStyle: boolean;
    isPixelStyle: boolean;
    onPick: (kaomoji: string) => void;
}

const KaomojiPanel: React.FC<KaomojiPanelProps> = ({
    manageMode,
    isDiscordStyle,
    isPixelStyle,
    onPick,
}) => {
    const [items, setItems] = useState<string[]>(() => loadKaomojis());
    const [addOpen, setAddOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const [feedback, setFeedback] = useState('');
    const [copyFallbackText, setCopyFallbackText] = useState<string | null>(null);

    const previewCount = useMemo(() => {
        const existingSet = new Set(items);
        return parseBulkKaomojiInput(draft).filter(item => !existingSet.has(item)).length;
    }, [draft, items]);

    const flashFeedback = (msg: string) => {
        setFeedback(msg);
        window.setTimeout(() => {
            setFeedback(prev => (prev === msg ? '' : prev));
        }, 2000);
    };

    const handlePick = (kaomoji: string) => {
        if (manageMode) {
            const next = saveKaomojis(removeKaomoji(items, kaomoji));
            setItems(next);
            return;
        }
        const next = saveKaomojis(promoteKaomoji(items, kaomoji));
        setItems(next);
        onPick(kaomoji);
    };

    const handleAddConfirm = () => {
        const { next, addedCount, duplicateCount } = addKaomojis(items, draft);
        if (addedCount === 0) {
            flashFeedback(duplicateCount > 0 ? '这些颜文字已经有了' : '先输入至少一个颜文字吧');
            return;
        }
        setItems(saveKaomojis(next));
        setDraft('');
        setAddOpen(false);
        flashFeedback(
            duplicateCount > 0
                ? `已添加 ${addedCount} 个（跳过 ${duplicateCount} 个重复）`
                : `已添加 ${addedCount} 个颜文字`,
        );
    };

    const handleCopyAll = async () => {
        if (items.length === 0) {
            flashFeedback('当前还没有颜文字');
            return;
        }
        const text = items.join('\n');
        try {
            await navigator.clipboard.writeText(text);
            setCopyFallbackText(null);
            flashFeedback(`已复制全部 ${items.length} 个颜文字`);
        } catch {
            setCopyFallbackText(text);
        }
    };

    const handleRestoreDefaults = () => {
        const next = saveKaomojis(mergeDefaultKaomojis(items));
        const added = next.length - items.length;
        setItems(next);
        flashFeedback(added > 0 ? `已补回 ${added} 个默认颜文字` : '默认颜文字都在啦');
    };

    const chipClass = isPixelStyle
        ? 'bg-[#fffaf0] text-[#5c3d28] border border-[#d6b798] hover:bg-[#f7ebd9]'
        : isDiscordStyle
            ? 'bg-slate-800/90 text-slate-100 border border-slate-700/80 hover:bg-slate-700'
            : 'bg-white/90 text-slate-700 border border-slate-200/80 hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

    const addButtonClass = isPixelStyle
        ? 'bg-[#f5e7d3] text-[#7c5333] border border-dashed border-[#c99872]'
        : isDiscordStyle
            ? 'bg-slate-800/60 text-sky-300 border border-dashed border-slate-600'
            : 'bg-slate-100/80 text-slate-600 border border-dashed border-slate-300 hover:bg-slate-100';

    const toolbarBtnClass = isPixelStyle
        ? 'bg-[#f5e7d3] text-[#6d492d] border border-[#d6b798]'
        : isDiscordStyle
            ? 'bg-slate-800 text-slate-200 border border-slate-700'
            : 'bg-white/90 text-slate-600 border border-slate-200';

    return (
        <div className="flex flex-col gap-2.5">
            {manageMode && (
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void handleCopyAll()}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition active:scale-95 ${toolbarBtnClass}`}
                    >
                        <Copy size={12} weight="bold" />
                        复制全部 ({items.length})
                    </button>
                    <button
                        type="button"
                        onClick={handleRestoreDefaults}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition active:scale-95 ${toolbarBtnClass}`}
                    >
                        <ArrowCounterClockwise size={12} weight="bold" />
                        补回默认
                    </button>
                    <span className="ml-auto text-[10px] text-slate-400">点颜文字即可删除</span>
                </div>
            )}

            {feedback && (
                <div className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-center text-[11px] text-white">
                    {feedback}
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                {!manageMode && (
                    <button
                        type="button"
                        onClick={() => setAddOpen(true)}
                        aria-label="添加颜文字"
                        className={`inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-medium transition active:scale-95 ${addButtonClass}`}
                    >
                        <Plus size={14} weight="bold" />
                        添加
                    </button>
                )}

                {items.map((item) => (
                    <button
                        key={item}
                        type="button"
                        onClick={() => handlePick(item)}
                        aria-label={manageMode ? `删除颜文字 ${item}` : `插入颜文字 ${item}`}
                        className={`relative inline-flex min-h-9 max-w-full items-center rounded-xl px-3 py-1.5 text-[13px] leading-snug transition active:scale-95 ${chipClass} ${manageMode ? 'pr-7' : ''}`}
                    >
                        <span className="truncate">{item}</span>
                        {manageMode && (
                            <span
                                aria-hidden="true"
                                className="absolute right-1.5 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-red-500 text-white"
                            >
                                <X size={10} weight="bold" />
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {items.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400">
                    还没有颜文字，点左上角「+ 添加」粘贴你喜欢的吧
                </p>
            )}

            {addOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 px-5"
                    onClick={() => setAddOpen(false)}
                >
                    <div
                        className="w-full max-w-sm rounded-2xl bg-white p-4 text-slate-800 shadow-2xl"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-slate-800">添加颜文字</h3>
                            <button
                                type="button"
                                onClick={() => setAddOpen(false)}
                                aria-label="关闭"
                                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            >
                                <X size={16} weight="bold" />
                            </button>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                            每行输入一个颜文字，支持一次粘贴多条，重复的会自动跳过。
                        </p>
                        <textarea
                            value={draft}
                            onChange={e => setDraft(e.target.value)}
                            rows={6}
                            autoFocus
                            placeholder={'(｡•ᴗ•｡)♡\n(つ´ω`)つ\n(*˘︶˘*).｡.:*♡'}
                            className="mt-2.5 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] text-slate-800 outline-none focus:border-blue-400 focus:bg-white"
                        />
                        <div className="mt-3 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleAddConfirm}
                                disabled={previewCount === 0}
                                className="flex-1 rounded-xl bg-slate-800 py-2.5 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-40"
                            >
                                {previewCount > 0 ? `添加 ${previewCount} 个` : '添加'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setAddOpen(false)}
                                className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-medium text-slate-600 transition active:scale-95"
                            >
                                取消
                            </button>
                        </div>
                    </div>
                </div>,
                document.body,
            )}

            {copyFallbackText !== null && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 px-5"
                    onClick={() => setCopyFallbackText(null)}
                >
                    <div
                        className="w-full max-w-sm rounded-2xl bg-white p-4 text-slate-800 shadow-2xl"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-slate-800">手动复制全部颜文字</h3>
                            <button
                                type="button"
                                onClick={() => setCopyFallbackText(null)}
                                aria-label="关闭"
                                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={16} weight="bold" />
                            </button>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                            当前浏览器不支持自动写入剪贴板，全选下面内容复制即可：
                        </p>
                        <textarea
                            readOnly
                            value={copyFallbackText}
                            rows={6}
                            onFocus={e => e.currentTarget.select()}
                            className="mt-2.5 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 outline-none"
                        />
                        <button
                            type="button"
                            onClick={() => setCopyFallbackText(null)}
                            className="mt-3 w-full rounded-xl bg-slate-800 py-2 text-xs font-semibold text-white"
                        >
                            知道了
                        </button>
                    </div>
                </div>,
                document.body,
            )}
        </div>
    );
};

export default KaomojiPanel;
