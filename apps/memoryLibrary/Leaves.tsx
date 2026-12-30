import React, { useRef, useState, useLayoutEffect } from 'react'
import { useOS } from '../../context/OSContext'
import { MemoryTimeText } from '../../components/MemoryTimeText'
import { MemoryNodeDB } from '../../utils/memoryPalace/db'
import { getRoomLabel, type MemoryNode } from '../../utils/memoryPalace/types'
import { useModalOpenMarker } from '../../utils/modalOpenMarker'
import { boxNotes, dateText, type Book } from './book'
import type { LibraryActions } from './actions'
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler'
import { trackLibraryEdit } from '../../utils/analytics'
import EditMemory, { moodLabel } from './EditMemory'
import sprig from './art/sprig-1.webp'

export type Leaf = {kind:'detail'|'edit'|'wish'|'box';id:string} | {kind:'pins'|'wishes'}
const titles={edit:'编辑记忆',detail:'记忆手札',wish:'修改期盼',wishes:'窗台期盼',pins:'便利贴',box:'事件盒'}
const statuses={active:'期盼中',anchor:'长期挂念',fulfilled:'已实现',disappointed:'已落空'}

function Sill(){
  return <div className="sill" aria-hidden="true"><svg viewBox="0 0 300 85"><defs>
    <linearGradient id="dawn" x2="0" y2="1"><stop stopColor="#7199b5"/><stop offset=".75" stopColor="#ffe2af"/></linearGradient>
    <clipPath id="arch"><path d="M53 78V39Q150 -26 247 39V78Z"/></clipPath></defs>
    <g clipPath="url(#arch)"><path fill="url(#dawn)" d="M0 0H300V85H0Z"/>
    <circle cx="182" cy="39" r="14" fill="#fff8d5"/><path d="M43 59Q70 36 113 52T180 54T268 35V80H45" fill="#a5ad99"/>
    <path d="M30 44Q90 71 144 60T265 59V85H30" fill="#70887b"/><path d="M85 34q4 -2 8 2q3 -6 8 -6m-3 11q3 -1 6 1q3 -4 8 -4" stroke="#586070" fill="none"/>
    <path fill="none" stroke="#fff0d4" strokeWidth="4" d="M53 39H247M113 5V80M215 5V80M150 39V3M150 39L112 9M150 39L188 9"/></g>
    <path d="M53 78V39Q150 -26 247 39V78M20 78H280M45 82H255" fill="none" stroke="#b9814f" strokeWidth="2"/>
    <path d="M55 78V39Q150 -24 245 39V78" fill="none" stroke="#ffe6b3" strokeWidth="3"/></svg></div>
}

type Props={book:Book;pins:MemoryNode[];leaf:Leaf;actions:LibraryActions;annotate:boolean
  show:(page:Leaf)=>void;back:()=>void;reload:()=>void;saved:(node:MemoryNode)=>void}

export default function Leaves({book,pins,leaf,actions,annotate,show,back,reload,saved}:Props){
  const {userProfile,addToast}=useOS()
  const [saving,setSaving]=useState(false)
  const body=useRef<HTMLDivElement>(null)
  const form=useRef<HTMLFormElement>(null)
  const timer=useRef<number>()
  const {kind}=leaf
  const id='id' in leaf?leaf.id:''
  const n=book.byId.get(id)
  const wish=book.wishes.find(w=>w.id===id)
  const box=book.boxes.find(b=>b.id===(kind==='box'?id:n?.eventBoxId))
  const group=box&&boxNotes(box,book)
  const linked=group?[group.summary,...group.live,...group.archived].filter((m):m is MemoryNode=>!!m&&m.id!==id):[]
  const clear=()=>clearTimeout(timer.current)
  useModalOpenMarker(true)
  useLocalBackHandler(()=>true,55,saving)
  useLayoutEffect(()=>{
    const el=body.current!,main=el.getRootNode() as ShadowRoot
    const stage=main.querySelector('main')!
    stage.inert=true
    const focus=main.activeElement
    el.scrollTop=0
    main.querySelector<HTMLButtonElement>('.leafBar button')?.focus({preventScroll:true})
    return ()=>{clear();stage.inert=false;if(focus instanceof HTMLElement)focus.focus({preventScroll:true})}
  },[kind,id])
  async function run(task:()=>Promise<boolean>,done?:()=>void){
    if(saving)return
    setSaving(true)
    try{
      if(await task()){reload();done?.()}
    }catch(error){
      console.warn('[藏书室] 保存书页失败',error)
      addToast('未能保存，请重试','error')
    }finally{setSaving(false)}
  }
  function save(e:React.FormEvent){
    e.preventDefault()
    const data=new FormData(form.current!)
    if(wish)void run(()=>actions.saveWish(wish,String(data.get('text'))),back)
    else if(box)void run(()=>actions.saveBox(box,String(data.get('name')),String(data.get('tags'))),back)
  }
  const room=(m:MemoryNode)=>getRoomLabel(m.room,userProfile?.name)
  const rank=Math.max(0,Math.min(10,Math.round(n?.importance||0)))
  return <div className="shade">
    <div role="dialog" aria-modal="true" aria-labelledby="leafTitle" id="leaves" aria-busy={saving} style={{'--sprig':'url('+sprig+')'} as React.CSSProperties}>
      <div className="leafBorder">
        <div className="leafBar"><button disabled={saving} onClick={back}>{kind==='edit'?'取消':'‹ 返回'}</button>
          <h2 id="leafTitle">{titles[kind]}</h2>
          <span>{n&&kind==='detail'&&<button className="quill" onClick={()=>{trackLibraryEdit('打开');show({kind:'edit',id:n.id})}}>编辑</button>}</span>
        </div>
        <div id="leafBody" ref={body}>
          {kind==='edit'&&n&&<EditMemory key={n.id} node={n} annotate={annotate} saving={saving} submit={async draft=>{
            setSaving(true)
            try{
              const updated=await actions.saveMemory(n,draft)
              saved(updated)
              trackLibraryEdit('保存')
              back()
            }catch(error){
              console.warn('[藏书室] 保存手札失败',error)
              trackLibraryEdit('失败')
              addToast(error instanceof Error?error.message:'保存记忆失败','error')
            }finally{setSaving(false)}
          }}/>}
          {kind==='pins'&&(!pins.length?<p className="leafEmpty">这本书里暂时没有置顶记忆。</p>:pins.map(m=>
            <div className="pinnedSlip" key={m.id}>
              <button className="readPin" onClick={()=>show({kind:'detail',id:m.id})}>
                <span className="signature">{room(m)}</span>
                <span className="remaining">剩余 {Math.ceil((m.pinnedUntil!-Date.now())/86400000)} 天</span>
                <span className="pinText"><MemoryTimeText node={m} enabled={annotate} maxLength={110}/></span>
              </button>
              <button className="unpin" disabled={saving} onClick={e=>{
                const slip=e.currentTarget.parentElement!
                void run(async()=>{
                  const result=await MemoryNodeDB.commitGuarded([{snapshot:m,patch:{pinnedUntil:null}}])
                  if(!result.written.length){addToast('记忆已变化，已重新读取','info');return true}
                  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
                    await slip.animate([{transform:'none'},{transform:'translate(75%,-12%) rotate(9deg)',opacity:0}],{duration:240,easing:'ease-in'}).finished
                  return true
                })
              }}>取消置顶</button>
            </div>))}
          {kind==='wishes'&&<><Sill/>{!book.wishes.length&&<p className="leafEmpty">窗台上暂时没有期盼。</p>}
            {book.wishes.map(w=>{
              const edit=()=>show({kind:'wish',id:w.id})
              return <button className="wishSlip" key={w.id} data-state={Object.keys(statuses).indexOf(w.status)}
                onClick={edit} onPointerDown={()=>{clear();timer.current=window.setTimeout(edit,550)}}
                onPointerUp={clear} onPointerLeave={clear} onPointerCancel={clear}>
                <b className="wishStatus">{statuses[w.status]}</b><time>{dateText(w.createdAt)}</time><span>{w.content}</span>
              </button>
            })}</>}
          {kind==='detail'&&n&&<>
            <div className="leafDate"><span className="signature">{room(n)}</span><time>{dateText(n.createdAt)}</time></div>
            <p className={'manuscript'+(n.content.length<32?' brief':'')}><MemoryTimeText node={n} enabled={annotate}/></p>
            <div className="impressions"><span className="rank" aria-label={'重要性 '+rank}>{'★'.repeat(rank)+'☆'.repeat(10-rank)}</span>
              <span>{moodLabel(n.mood)}</span><span>访问 {n.accessCount} 次</span></div>
            <div className="stamps">{n.tags.map((tag,i)=><span key={i}>{tag}</span>)}</div>
            <div className="record"><span>最近访问 · {n.lastAccessedAt?dateText(n.lastAccessedAt):'未记录'}</span><span>{n.embedded?'已向量化':'未向量化'}</span></div>
            <div className="linkBar"><strong>关联事件</strong><button className="addLink" onClick={()=>actions.detail(n)}>管理关联</button></div>
            {box&&<p className="boxName">{box.sealed&&<span className="sealedStamp">已封盒</span>}〈{box.name}〉</p>}
            {linked.map(m=><div className="related" key={m.id}><button className="readLink" onClick={()=>show({kind:'detail',id:m.id})}>
              <small>{m.isBoxSummary?'整合回忆':room(m)+' · '+dateText(m.createdAt)}</small>
              <span><MemoryTimeText node={m} enabled={annotate} maxLength={96}/></span></button></div>)}
            <button className="erase" onClick={()=>actions.detail(n)}>查看完整详情与删除选项</button>
          </>}
          {(kind==='box'&&box||kind==='wish'&&wish)&&<form className="leafForm" ref={form} onSubmit={save}>
            {kind==='wish'&&wish?<><p className="wishInfo">{statuses[wish.status]} · {dateText(wish.createdAt)}</p>
              <label>期盼<textarea name="text" rows={5} required defaultValue={wish.content}/></label></>:box&&<>
              <label>盒名<input name="name" defaultValue={box.name}/></label>
              <label>标签（逗号分隔，最多 20 个）<textarea rows={3} name="tags" defaultValue={box.tags.join('，')}/></label></>}
            <button className="saveLeaf" disabled={saving}>保存</button>
            {kind==='wish'&&wish&&<button className="erase danger" disabled={saving} type="button" onClick={()=>run(()=>actions.deleteWish(wish),back)}>删除这条期盼</button>}
          </form>}
          {((kind==='detail'||kind==='edit')&&!n||kind==='wish'&&!wish||kind==='box'&&!box)&&<p className="leafEmpty">这页已移除。</p>}
        </div>
      </div>
    </div>
  </div>
}
