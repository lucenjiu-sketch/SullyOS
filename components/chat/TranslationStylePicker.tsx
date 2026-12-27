import React from 'react';
import {
    composeChatTranslationMode,
    splitChatTranslationMode,
    type ChatTranslationDisplay,
    type ChatTranslationMode,
} from '../../utils/chatTranslationStyle';

const SOURCES: ReadonlyArray<readonly [boolean, string, string]> = [
    [false, '角色自带双语', '角色回复时自己附带译文。'],
    [true, '外部 API 翻译', '角色只说自己的语言；长按气泡选「翻译这轮」，用心象设置里那个翻译 API 翻。'],
];

const DISPLAYS: ReadonlyArray<readonly [ChatTranslationDisplay, string, string]> = [
    ['collapsed', '点击切换', '默认收起译文，点「译」切换。'],
    ['bubble', '同时展开', '原文、译文都放在气泡里。'],
    ['subtitle', '外挂字幕', '译文贴在原文下方，不撑大气泡。'],
];

export default function TranslationStylePicker({ value, onChange }: {
    value: ChatTranslationMode;
    onChange?: (value: ChatTranslationMode) => void;
}) {
    const { external, display } = splitChatTranslationMode(value);
    return <div className="space-y-3">
        <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1 text-[11px] font-semibold text-slate-500 sully-chat-dialog-label">翻译方式</legend>
            <div className="divide-y divide-slate-100">
                {SOURCES.map(([isExternal, label, detail]) => (
                    <label key={isExternal ? 'external' : 'self'} data-selected={external === isExternal || undefined} className="flex min-h-11 cursor-pointer items-center gap-2 py-2 text-xs sully-chat-dialog-choice">
                        <input type="radio" name="chat-translation-source" value={isExternal ? 'external' : 'self'} checked={external === isExternal}
                            onChange={() => onChange?.(composeChatTranslationMode(isExternal, display))} aria-label={label} className="h-3.5 w-3.5 shrink-0 accent-primary sully-chat-dialog-check" />
                        <span className="min-w-0"><span className={`${external === isExternal ? 'font-semibold text-primary-text' : 'text-slate-700'} sully-chat-dialog-item-title`}>{label}</span>
                            <span className="mt-0.5 block text-xs leading-normal text-slate-500 sully-chat-dialog-item-desc">{detail}</span></span>
                    </label>
                ))}
            </div>
        </fieldset>
        <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1 text-[11px] font-semibold text-slate-500 sully-chat-dialog-label">译文显示</legend>
            <div className="divide-y divide-slate-100">
                {DISPLAYS.map(([id, label, detail]) => (
                    <label key={id} data-selected={display === id || undefined} className="flex min-h-11 cursor-pointer items-center gap-2 py-2 text-xs sully-chat-dialog-choice">
                        <input type="radio" name="chat-translation-style" value={id} checked={display === id}
                            onChange={() => onChange?.(composeChatTranslationMode(external, id))} aria-label={label} className="h-3.5 w-3.5 shrink-0 accent-primary sully-chat-dialog-check" />
                        <span className="min-w-0"><span className={`${display === id ? 'font-semibold text-primary-text' : 'text-slate-700'} sully-chat-dialog-item-title`}>{label}</span>
                            <span className="mt-0.5 block text-xs leading-normal text-slate-500 sully-chat-dialog-item-desc">{detail}</span></span>
                    </label>
                ))}
            </div>
        </fieldset>
    </div>;
}
