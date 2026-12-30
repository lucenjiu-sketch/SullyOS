import React, { useState } from 'react'
import { MemoryContentEditor } from '../../components/MemoryContentEditor'
import { MOODS, PartialDateFields } from '../../components/MemoryEditFields'
import { EMPTY_PARTIAL_DATE_DRAFT, getSharedDatePlaceholders } from '../../utils/memoryPalace/memoryDateEdit'
import { getRoomLabel, type MemoryNode, type MemoryRoom } from '../../utils/memoryPalace/types'
import { useOS } from '../../context/OSContext'
import { rooms } from './book'
import type { EditDraft } from './actions'

const moodNames:Record<string,string>={
  happy:'开心',sad:'难过',angry:'生气',anxious:'焦虑',tender:'温柔',peaceful:'平静',
  excited:'兴奋',nostalgic:'怀念',frustrated:'沮丧',hopeful:'期待',lonely:'孤独',grateful:'感激',
}

export function moodLabel(mood:string){
  return Object.prototype.hasOwnProperty.call(moodNames,mood)?moodNames[mood]:mood||'未记录'
}

export default function EditMemory({node,annotate,saving,submit}:{
  node:MemoryNode; annotate:boolean; saving:boolean; submit:(draft:EditDraft)=>void
}){
  const {userProfile}=useOS()
  const [draft,setDraft]=useState<EditDraft>(()=>({
    content:node.content,room:node.room,mood:node.mood,importance:node.importance,
    tags:node.tags.join('，'),date:EMPTY_PARTIAL_DATE_DRAFT,
  }))
  function change(patch:Partial<EditDraft>){setDraft(prev=>({...prev,...patch}))}
  const rank=Math.max(0,Math.min(10,Math.round(draft.importance||0)))
  const moods=MOODS.includes(node.mood)?MOODS:[node.mood,...MOODS]
  return <form id="editMemory" onSubmit={e=>{
    e.preventDefault()
    if(!saving&&draft.content.trim())submit(draft)
  }}>
    <fieldset className="leafForm" disabled={saving}>
      <div className="inkDraft">
        <span>内容</span>
        <MemoryContentEditor node={node} value={draft.content} enabled={annotate} onChange={content=>change({content})}/>
      </div>
      <label className="room">房间
        <select value={draft.room} onChange={e=>change({room:e.target.value as MemoryRoom})}>
          {rooms.map(r=><option key={r} value={r}>{getRoomLabel(r,userProfile?.name)}</option>)}
        </select>
      </label>
      <label className="mood">情绪
        <select value={draft.mood} onChange={e=>change({mood:e.target.value})}>
          {moods.map(m=><option key={m} value={m}>{moodLabel(m)}</option>)}
        </select>
      </label>
      <div className="draftDate">
        <span>日期 <small>留空保留原值</small></span>
        <PartialDateFields value={draft.date} onChange={date=>change({date})}
          placeholders={getSharedDatePlaceholders([node])} disabled={saving} ariaPrefix="单条记忆"/>
      </div>
      <label>重要性 <span>{draft.importance}</span>
        <span className="rank" aria-hidden="true">{'★'.repeat(rank)}{'☆'.repeat(10-rank)}</span>
        <input type="range" min="1" max="10" value={draft.importance} onChange={e=>change({importance:Number(e.target.value)})}/>
      </label>
      <label>标签 <small>用逗号分隔</small>
        <input value={draft.tags} onChange={e=>change({tags:e.target.value})}/>
      </label>
      <button className="saveLeaf" disabled={!draft.content.trim()}>{saving?'保存中…':'保存修改'}</button>
    </fieldset>
  </form>
}
