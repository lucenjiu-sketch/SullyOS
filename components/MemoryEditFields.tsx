import React from 'react';
import type { PartialDateDraft } from '../utils/memoryPalace/memoryDateEdit';

export const MOODS = ['happy', 'sad', 'angry', 'anxious', 'tender', 'peaceful', 'excited', 'nostalgic', 'frustrated', 'hopeful', 'lonely', 'grateful'];

/** 年 / 月 / 日三框局部编辑组件：留空的框保持每条记忆原本的对应字段不变 */
export const PartialDateFields: React.FC<{
    value: PartialDateDraft;
    onChange: (next: PartialDateDraft) => void;
    placeholders: { year: string; month: string; day: string };
    disabled?: boolean;
    ariaPrefix?: string;
}> = ({ value, onChange, placeholders, disabled, ariaPrefix = '记忆' }) => {
    const boxStyle: React.CSSProperties = {
        width: '100%', boxSizing: 'border-box', minWidth: 0,
        padding: '6px 8px', borderRadius: 8,
        border: '1px solid #d1d5db', background: 'white',
        fontSize: 13, color: '#111827', outline: 'none',
        textAlign: 'center', fontFamily: 'inherit',
    };
    const unitStyle: React.CSSProperties = {
        fontSize: 12, color: '#6b7280', fontWeight: 600, flexShrink: 0,
    };
    return (
        <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr 1fr', gap: 8, alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`${ariaPrefix}年份`}
                    placeholder={placeholders.year}
                    value={value.year}
                    disabled={disabled}
                    maxLength={4}
                    onChange={e => onChange({ ...value, year: e.target.value.replace(/\s+/g, '') })}
                    style={boxStyle}
                />
                <span style={unitStyle}>年</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`${ariaPrefix}月份`}
                    placeholder={placeholders.month}
                    value={value.month}
                    disabled={disabled}
                    maxLength={2}
                    onChange={e => onChange({ ...value, month: e.target.value.replace(/\s+/g, '') })}
                    style={boxStyle}
                />
                <span style={unitStyle}>月</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`${ariaPrefix}日期`}
                    placeholder={placeholders.day}
                    value={value.day}
                    disabled={disabled}
                    maxLength={2}
                    onChange={e => onChange({ ...value, day: e.target.value.replace(/\s+/g, '') })}
                    style={boxStyle}
                />
                <span style={unitStyle}>日</span>
            </div>
        </div>
    );
};
