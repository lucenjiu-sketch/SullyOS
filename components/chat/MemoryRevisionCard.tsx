import React, { useState } from 'react';
import {
    formatMemoryAgentNodeKindLabel,
    type MemoryRevisionProposal,
} from '../../utils/memoryPalace/memoryAgentTools';
import { ROOM_COLORS, ROOM_TEXT_COLORS } from '../../utils/memoryPalace/types';

export interface MemoryRevisionConfirmPayload {
    messageId: number;
    proposalId: string;
    decision: 'accepted' | 'kept_original';
    finalContent?: string;
    forceOverwrite?: boolean;
}

export interface MemoryRevisionConfirmOutcome {
    ok: boolean;
    reason?: 'empty' | 'not_found' | 'conflict' | 'error';
    message?: string;
    latestContent?: string;
}

interface MemoryRevisionCardProps {
    messageId: number;
    proposals: MemoryRevisionProposal[];
    onConfirm: (payload: MemoryRevisionConfirmPayload) => Promise<MemoryRevisionConfirmOutcome>;
}

interface SingleProposalItemProps {
    messageId: number;
    proposal: MemoryRevisionProposal;
    onConfirm: (payload: MemoryRevisionConfirmPayload) => Promise<MemoryRevisionConfirmOutcome>;
}

const SingleProposalItem: React.FC<SingleProposalItemProps> = ({ messageId, proposal, onConfirm }) => {
    const [choice, setChoice] = useState<'original' | 'revised'>('revised');
    const [draftContent, setDraftContent] = useState<string>(proposal.editedContent ?? proposal.proposedContent);
    const [isEditing, setIsEditing] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [errorText, setErrorText] = useState<string | null>(null);
    const [conflictLatest, setConflictLatest] = useState<string | null>(null);
    const [expandedResolved, setExpandedResolved] = useState(false);

    const accent = ROOM_COLORS[proposal.room] || '#6366f1';
    const textColor = ROOM_TEXT_COLORS[proposal.room] || '#334155';
    const hasUserEdit = draftContent.trim() !== proposal.proposedContent.trim();

    if (proposal.status !== 'pending') {
        const accepted = proposal.status === 'accepted';
        const appliedText = proposal.editedContent ?? proposal.proposedContent;
        return (
            <div className="rounded-xl border border-slate-200/85 bg-white/95 text-slate-800 shadow-sm overflow-hidden">
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        setExpandedResolved(prev => !prev);
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2 text-left hover:bg-slate-50/80 transition-colors"
                >
                    <span
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold shrink-0 ${
                            accepted
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                        }`}
                    >
                        ✓
                    </span>
                    <span className="text-[11px] font-semibold text-slate-700 shrink-0">
                        {accepted ? '已采用记忆修改' : '已保留记忆原版'}
                    </span>
                    <span
                        className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0"
                        style={{ backgroundColor: `${accent}18`, color: textColor }}
                    >
                        {proposal.roomLabel}
                    </span>
                    <span className="text-[10.5px] text-slate-400 truncate">
                        {proposal.dateLabel}
                    </span>
                    <span className="ml-auto text-[10px] font-semibold text-primary-text shrink-0">
                        {expandedResolved ? '收起' : '查看对照'}
                    </span>
                </button>
                {expandedResolved && (
                    <div className="px-3 pb-3 pt-1.5 border-t border-slate-100 space-y-2 text-[11.5px] leading-relaxed">
                        {proposal.reason && (
                            <p className="text-[11px] text-slate-500">理由：{proposal.reason}</p>
                        )}
                        <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-2">
                            <div className="text-[10px] font-semibold text-slate-500 mb-0.5">原版</div>
                            <p className="text-slate-700 whitespace-pre-wrap break-words">{proposal.originalContent}</p>
                        </div>
                        <div className={`rounded-lg border p-2 ${accepted ? 'bg-emerald-50/70 border-emerald-200/80' : 'bg-indigo-50/50 border-indigo-200/70'}`}>
                            <div className={`text-[10px] font-semibold mb-0.5 ${accepted ? 'text-emerald-700' : 'text-indigo-700'}`}>
                                {accepted ? '最终采用的修改版' : '模型曾建议的修改版'}
                            </div>
                            <p className="text-slate-800 whitespace-pre-wrap break-words">{appliedText}</p>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    const handleSubmit = async (forceOverwrite = false) => {
        if (submitting) return;
        setErrorText(null);
        if (choice === 'revised' && !draftContent.trim()) {
            setErrorText('修改后的记忆正文不能为空。');
            return;
        }
        setSubmitting(true);
        try {
            const outcome = await onConfirm({
                messageId,
                proposalId: proposal.proposalId,
                decision: choice === 'revised' ? 'accepted' : 'kept_original',
                finalContent: choice === 'revised' ? draftContent.trim() : undefined,
                forceOverwrite,
            });
            if (!outcome.ok) {
                if (outcome.reason === 'conflict' && outcome.latestContent !== undefined) {
                    setConflictLatest(outcome.latestContent);
                }
                setErrorText(outcome.message || '保存失败，请重试。');
            } else {
                setConflictLatest(null);
                setIsEditing(false);
            }
        } catch (error) {
            setErrorText(error instanceof Error ? error.message : '操作失败，请重试。');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="rounded-2xl border border-slate-200/90 bg-white/95 text-slate-800 shadow-sm p-3 space-y-2.5 text-left"
            onClick={(e) => e.stopPropagation()}
        >
            {/* 头部信息：房间、日期、节点类型 */}
            <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-slate-800">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    记忆宫殿修正建议
                </span>
                <span
                    className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ backgroundColor: `${accent}1A`, color: textColor }}
                >
                    {proposal.roomLabel}
                </span>
                {proposal.nodeKind !== 'standalone' && (
                    <span className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        {formatMemoryAgentNodeKindLabel(proposal.nodeKind)}
                    </span>
                )}
                <span className="ml-auto text-[10.5px] text-slate-400">
                    {proposal.dateLabel}
                </span>
            </div>

            {proposal.reason && (
                <p className="text-[11px] leading-snug text-slate-500 bg-slate-50/90 rounded-lg px-2.5 py-1.5 border border-slate-100">
                    修改理由：{proposal.reason}
                </p>
            )}

            {/* 选项 1：保留原版 */}
            <div
                role="radio"
                aria-checked={choice === 'original'}
                tabIndex={0}
                onClick={() => {
                    setChoice('original');
                    setErrorText(null);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setChoice('original');
                        setErrorText(null);
                    }
                }}
                className={`rounded-xl border p-2.5 cursor-pointer transition-all ${
                    choice === 'original'
                        ? 'border-slate-700 bg-slate-50 ring-1 ring-slate-700/20'
                        : 'border-slate-200/80 bg-slate-50/40 hover:border-slate-300'
                }`}
            >
                <div className="flex items-center gap-2 mb-1">
                    <span
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                            choice === 'original' ? 'border-slate-800 bg-slate-800' : 'border-slate-300 bg-white'
                        }`}
                    >
                        {choice === 'original' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="text-[11px] font-bold text-slate-700">原版记忆</span>
                    <span className="text-[10px] text-slate-400">选择此项将保持不变</span>
                </div>
                <p className="text-[12px] leading-relaxed text-slate-700 whitespace-pre-wrap break-words pl-5">
                    {proposal.originalContent}
                </p>
            </div>

            {/* 选项 2：模型修改版（支持手动编辑） */}
            <div
                role="radio"
                aria-checked={choice === 'revised'}
                tabIndex={0}
                onClick={() => {
                    setChoice('revised');
                    setErrorText(null);
                }}
                onKeyDown={(e) => {
                    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLButtonElement) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setChoice('revised');
                        setErrorText(null);
                    }
                }}
                className={`rounded-xl border p-2.5 cursor-pointer transition-all ${
                    choice === 'revised'
                        ? 'border-indigo-500 bg-indigo-50/45 ring-1 ring-indigo-500/20'
                        : 'border-slate-200/80 bg-white hover:border-slate-300'
                }`}
            >
                <div className="flex items-center gap-1.5 mb-1">
                    <span
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                            choice === 'revised' ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300 bg-white'
                        }`}
                    >
                        {choice === 'revised' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="text-[11px] font-bold text-indigo-800">模型修改版</span>
                    {hasUserEdit && (
                        <span className="inline-flex items-center rounded bg-indigo-100 px-1.5 py-0.2 text-[9.5px] font-semibold text-indigo-700">
                            已手动编辑
                        </span>
                    )}
                    <div className="ml-auto flex items-center gap-1.5">
                        {hasUserEdit && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setDraftContent(proposal.proposedContent);
                                    setChoice('revised');
                                    setErrorText(null);
                                }}
                                className="text-[10.5px] font-medium text-slate-400 hover:text-slate-600 px-1 py-0.5"
                            >
                                恢复模型版
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setChoice('revised');
                                setIsEditing(prev => !prev);
                                setErrorText(null);
                            }}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-50 transition-colors"
                        >
                            {isEditing ? '完成编辑' : '编辑'}
                        </button>
                    </div>
                </div>

                {isEditing ? (
                    <div className="pl-5 pt-1" onClick={(e) => e.stopPropagation()}>
                        <textarea
                            value={draftContent}
                            onChange={(e) => {
                                setDraftContent(e.target.value);
                                setChoice('revised');
                                setErrorText(null);
                            }}
                            rows={4}
                            aria-label="编辑修改后的记忆内容"
                            className="w-full rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-[12px] leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400/40 resize-y"
                        />
                    </div>
                ) : (
                    <p className="text-[12px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words pl-5">
                        {draftContent}
                    </p>
                )}
            </div>

            {/* 并发冲突核对区：记忆在提出修改后已被手动改过 */}
            {conflictLatest !== null && (
                <div className="rounded-xl border border-amber-300/90 bg-amber-50/90 p-2.5 space-y-2">
                    <div className="text-[11px] font-bold text-amber-900">
                        检测到这条记忆在记忆宫殿已被修改过（当前最新版本）：
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-amber-950 bg-white/90 rounded-lg border border-amber-200 px-2.5 py-1.5 whitespace-pre-wrap break-words">
                        {conflictLatest}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                                setConflictLatest(null);
                                setErrorText(null);
                            }}
                            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100/60"
                        >
                            先不覆盖
                        </button>
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleSubmit(true)}
                            className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                            {submitting ? '保存中…' : '仍用我的修改版覆盖'}
                        </button>
                    </div>
                </div>
            )}

            {errorText && conflictLatest === null && (
                <p className="text-[11px] leading-snug text-rose-700 bg-rose-50 border border-rose-200/80 rounded-lg px-2.5 py-1.5">
                    {errorText}
                </p>
            )}

            {/* 底部打勾确认栏 */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[10.5px] text-slate-500">
                    {choice === 'revised' ? '勾选后将正式写入记忆宫殿' : '勾选后将保留原版、不改库'}
                </span>
                <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmit(false)}
                    aria-label={choice === 'revised' ? '打勾确认采用修改版' : '打勾确认保留原版'}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11.5px] font-bold shadow-sm transition-all active:scale-[0.98] disabled:opacity-50 ${
                        choice === 'revised'
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-slate-700 text-white hover:bg-slate-800'
                    }`}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                        <path d="M20 6 9 17l-5-5" />
                    </svg>
                    {submitting
                        ? '保存中…'
                        : choice === 'revised'
                            ? '确认修改'
                            : '确认保留原版'}
                </button>
            </div>
        </div>
    );
};

const MemoryRevisionCard: React.FC<MemoryRevisionCardProps> = ({ messageId, proposals, onConfirm }) => {
    if (!proposals || proposals.length === 0) return null;
    return (
        <div className="mt-1.5 w-full max-w-[340px] space-y-2 select-text">
            {proposals.map((proposal) => (
                <SingleProposalItem
                    key={proposal.proposalId}
                    messageId={messageId}
                    proposal={proposal}
                    onConfirm={onConfirm}
                />
            ))}
        </div>
    );
};

export default MemoryRevisionCard;
