import React, { useEffect } from 'react';
import {
    formatSourceScopeLabel,
    formatSourceSearchTime,
    type SourceTextSearchSnippet,
    type SourceTextSearchTraceEntry,
} from '../../utils/sourceTextSearch';

interface SourceTextSearchModalProps {
    entries: SourceTextSearchTraceEntry[] | null;
    onClose: () => void;
}

const sourceBadgeClass = (source: SourceTextSearchSnippet['source']): string => {
    switch (source) {
        case 'date':
            return 'bg-rose-50 text-rose-700 border-rose-200/80';
        case 'reading':
            return 'bg-amber-50 text-amber-800 border-amber-200/80';
        default:
            return 'bg-sky-50 text-sky-700 border-sky-200/80';
    }
};

const formatShortTime = (timestamp: number): string => {
    const full = formatSourceSearchTime(timestamp);
    return full.length >= 16 ? full.slice(5) : full;
};

const SourceTextSearchModal: React.FC<SourceTextSearchModalProps> = ({ entries, onClose }) => {
    useEffect(() => {
        if (!entries || entries.length === 0) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [entries, onClose]);

    if (!entries || entries.length === 0) return null;

    const totalSnippets = entries.reduce((sum, entry) => sum + (entry.snippets?.length || 0), 0);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="翻找历史原文"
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
                        <h3 className="text-[16px] font-bold text-slate-900">翻找历史原文</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            本轮共搜索 {entries.length} 次 · 共带回 {totalSnippets} 段上下文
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
                                    {formatSourceScopeLabel(entry.scope)}
                                </span>
                                <span className="text-xs font-semibold text-slate-800 break-all">
                                    「{entry.query}」
                                </span>
                                <span className="ml-auto text-[11px] text-slate-500">
                                    {entry.status === 'found'
                                        ? `命中 ${entry.hitCount} 条（展示 ${entry.snippets.length} 段）`
                                        : entry.status === 'error'
                                            ? '读取失败'
                                            : '未找到匹配'}
                                </span>
                            </div>

                            {entry.snippets && entry.snippets.length > 0 ? (
                                <div className="space-y-2.5">
                                    {entry.snippets.map((snippet, snippetIndex) => (
                                        <div key={`${snippet.source}-${snippet.matchedAt}-${snippetIndex}`} className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                                            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-50/90 border-b border-slate-100">
                                                <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${sourceBadgeClass(snippet.source)}`}>
                                                    {snippet.sourceLabel}
                                                </span>
                                                <span className="text-[10.5px] text-slate-400">
                                                    {formatSourceSearchTime(snippet.matchedAt)}
                                                </span>
                                            </div>
                                            <div className="divide-y divide-slate-100">
                                                {snippet.lines.map((line, lineIndex) => (
                                                    <div
                                                        key={lineIndex}
                                                        className={`px-3 py-2 text-xs leading-relaxed ${
                                                            line.isMatch
                                                                ? 'bg-amber-50/90 border-l-2 border-amber-400 text-slate-900'
                                                                : 'text-slate-600'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-1.5 mb-0.5">
                                                            <span className={`font-semibold text-[11px] ${line.isMatch ? 'text-slate-900' : 'text-slate-700'}`}>
                                                                {line.sender}
                                                            </span>
                                                            <span className="text-[10px] text-slate-400">
                                                                {formatShortTime(line.timestamp)}
                                                            </span>
                                                            {line.isMatch && (
                                                                <span className="ml-auto inline-flex items-center rounded bg-amber-200/80 px-1.5 py-0.2 text-[9.5px] font-bold text-amber-900">
                                                                    命中
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="whitespace-pre-wrap break-words">{line.text}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs text-slate-500 bg-white rounded-xl border border-slate-200/70 px-3 py-2.5">
                                    {entry.status === 'error'
                                        ? `读取本机记录时出错：${entry.errorMessage || '未知原因'}`
                                        : '在所选范围内未找到包含该关键词的原文记录。'}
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

export default SourceTextSearchModal;
