import React, { useEffect } from 'react';
import {
    formatMemoryAgentNodeKindLabel,
    formatMemoryScopeLabel,
    type MemoryPalaceSearchHitItem,
    type MemoryPalaceSearchTraceEntry,
} from '../../utils/memoryPalace/memoryAgentTools';
import { ROOM_COLORS, ROOM_TEXT_COLORS } from '../../utils/memoryPalace/types';

interface MemoryPalaceSearchModalProps {
    entries: MemoryPalaceSearchTraceEntry[] | null;
    userName?: string;
    onClose: () => void;
}

const searchModeLabel = (mode: MemoryPalaceSearchTraceEntry['searchMode']): string => {
    switch (mode) {
        case 'hybrid': return '语义+关键词';
        case 'keyword_fallback': return '已降级本地关键词';
        default: return '本地关键词';
    }
};

const matchSourceLabel = (source: MemoryPalaceSearchHitItem['matchSource']): string => {
    switch (source) {
        case 'hybrid': return '语义+关键词';
        case 'semantic': return '语义匹配';
        default: return '关键词匹配';
    }
};

const MemoryPalaceSearchModal: React.FC<MemoryPalaceSearchModalProps> = ({ entries, userName, onClose }) => {
    useEffect(() => {
        if (!entries || entries.length === 0) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [entries, onClose]);

    if (!entries || entries.length === 0) return null;

    const totalHits = entries.reduce((sum, entry) => sum + (entry.hits?.length || 0), 0);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="查阅记忆宫殿记录"
            className="absolute inset-0 z-[200] flex items-center justify-center p-4 animate-fade-in"
            style={{ pointerEvents: 'all', background: 'rgba(15,23,42,0.55)' }}
            onClick={onClose}
        >
            <div
                className="w-full max-w-md max-h-[84vh] overflow-hidden flex flex-col relative text-slate-800 bg-white rounded-[26px] border border-slate-200/90 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-100">
                    <div className="min-w-0">
                        <h3 className="text-[16px] font-bold text-slate-900">查阅记忆宫殿</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            本轮共查阅 {entries.length} 次 · 共带回 {totalHits} 条记忆
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="关闭"
                        className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                        </svg>
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
                    {entries.map((entry, entryIndex) => (
                        <div key={`${entry.query}-${entryIndex}`} className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center rounded-full bg-slate-800 text-white px-2 py-0.5 text-[10px] font-semibold">
                                    第 {entryIndex + 1} 次
                                </span>
                                <span className="inline-flex items-center rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                    {formatMemoryScopeLabel(entry.scope, userName)}
                                </span>
                                <span className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                                    {searchModeLabel(entry.searchMode)}
                                </span>
                                <span className="text-xs font-semibold text-slate-800 break-all">
                                    「{entry.query}」
                                </span>
                                <span className="ml-auto text-[11px] text-slate-500">
                                    {entry.status === 'found'
                                        ? `命中 ${entry.hitCount} 条（展示 ${entry.hits.length} 条）`
                                        : entry.status === 'error'
                                            ? '读取失败'
                                            : '未找到匹配'}
                                </span>
                            </div>

                            {entry.hits && entry.hits.length > 0 ? (
                                <div className="space-y-2">
                                    {entry.hits.map((hit) => {
                                        const accent = ROOM_COLORS[hit.room] || '#64748b';
                                        const textColor = ROOM_TEXT_COLORS[hit.room] || '#334155';
                                        return (
                                            <div key={`${hit.refId}-${hit.memoryId}`} className="rounded-xl border border-slate-200/80 bg-white p-3 space-y-1.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="inline-flex items-center rounded bg-slate-800 text-white px-1.5 py-0.5 text-[10px] font-mono font-semibold">
                                                        {hit.refId}
                                                    </span>
                                                    <span
                                                        className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                                                        style={{ backgroundColor: `${accent}1A`, color: textColor }}
                                                    >
                                                        {hit.roomLabel}
                                                    </span>
                                                    <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                                        {formatMemoryAgentNodeKindLabel(hit.nodeKind)}
                                                    </span>
                                                    <span className="inline-flex items-center rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                                                        {matchSourceLabel(hit.matchSource)}
                                                    </span>
                                                    <span className="ml-auto text-[10.5px] text-slate-400">
                                                        {hit.dateLabel} · 重要度 {hit.importance}
                                                    </span>
                                                </div>
                                                <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap break-words">
                                                    {hit.content}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="text-xs text-slate-500 bg-white rounded-xl border border-slate-200/70 px-3 py-2.5">
                                    {entry.status === 'error'
                                        ? `读取记忆宫殿时出错：${entry.errorMessage || '未知原因'}`
                                        : '在所选房间范围内未找到匹配记忆。'}
                                </p>
                            )}
                        </div>
                    ))}
                </div>

                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50">
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-full py-2.5 rounded-xl bg-primary-fill text-on-primary text-xs font-bold hover:bg-primary-fill-focus active:scale-[0.99] transition-all"
                    >
                        知道了
                    </button>
                </div>
            </div>
        </div>
    );
};

export default MemoryPalaceSearchModal;
