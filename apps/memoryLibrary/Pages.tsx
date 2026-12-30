import React, { useState, useLayoutEffect, useEffect, useMemo, useRef } from 'react'
import type { EventBox, MemoryNode } from '../../utils/memoryPalace/types'
import { MemoryTimeText } from '../../components/MemoryTimeText'
import { type Book, boxNotes, dateText, rooms, searchBook } from './book'
import type { LibraryActions } from './actions'
import type { Page } from './scene/stage.js'
import type { Leaf } from './Leaves'

interface Props {
  book?:Book
  page:Page|null
  expanded?:string
  titles:string[]
  annotate:boolean
  loading:boolean
  actions:LibraryActions
  setExpanded:(id?:string)=>void
  show:(leaf:Leaf)=>void
  back:()=>void
}

const Twig=()=> <svg viewBox="0 0 50 20" aria-hidden="true"><path d="M1 14 Q19 5 45 12 Q21 9 1 14 M34 10Q27 1 18 3Q22 10 34 10 M41 11Q31 19 25 17Q30 11 41 11 M45 11Q46 7 48 11Q46 15 45 11"/></svg>
const keyOpen=(e:React.KeyboardEvent<HTMLElement>)=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click()}
}

// Keep only the unfolded letter's paragraphs mounted. Animate the measured
// height, following the chosen envelope until the reader takes over scrolling.
function Letter({box,book,expanded,setExpanded,titles,show,annotate}:Props & {box:EventBox;book:Book}){
  const open=box.id===expanded
  const ref=useRef<HTMLLIElement>(null)
  const progress=useRef(0)
  const [mounted,mount]=useState(false)
  const [follow,anchor]=useState<number>()
  const members=useMemo(()=>open||mounted?boxNotes(box,book):null,[box,book,open,mounted])
  useLayoutEffect(()=>{
    if(!open&&!progress.current)return
    if(open)mount(true)
    const el=ref.current!,body=el.querySelector<HTMLElement>('.letterBody')!,sheet=el.closest('section')!
    const bar=sheet.querySelector('#folioBar')!
    const height=body.firstElementChild!.getBoundingClientRect().height
    const start=progress.current,now=performance.now()
    let frame=0,tracking=open&&follow!==undefined
    const target=bar.getBoundingClientRect().bottom+6
    const stop=()=>{tracking=false}
    sheet.addEventListener('pointerdown',stop)
    sheet.addEventListener('wheel',stop)
    const phase=(p:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(p-a)/(b-a)));return t*t*(3-2*t)}
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    const last={lift:'',spread:'',angle:'',gap:'',inked:'',bodyH:''}
    el.classList.add('animating')
    function setVar(name:keyof typeof last,prop:string,val:string){
      if(last[name]!==val){last[name]=val;el.style.setProperty(prop,val)}
    }
    function paint(time:number){
      const topBefore=tracking&&follow!==undefined?el.getBoundingClientRect().top:0
      const p=progress.current=reduced?Number(open):Math.max(0,Math.min(1,start+Math.max(0,time-now)/(open?820:-600)))
      setVar('lift','--lift',String(phase(p,0,.32)))
      setVar('spread','--spread',String(phase(p,.07,.38)*1.13-phase(p,.38,.55)*.13))
      setVar('angle','--angle',(-171*phase(p,.14,.57))+'deg')
      setVar('gap','--gap',phase(p,.26,.5)*12+'cqw')
      setVar('inked','--inked',String(phase(p,.40,.72)))
      const nextH=p===1?'auto':height*phase(p,.4,1)+'px'
      if(last.bodyH!==nextH){last.bodyH=nextH;body.style.height=nextH}
      el.classList.toggle('unsealed',p===1)
      if(tracking&&follow!==undefined)sheet.scrollTop+=topBefore-follow-(target-follow)*phase(p,0,1)
      if(p!==Number(open))frame=requestAnimationFrame(paint)
      else{
        el.classList.remove('animating')
        if(!open)mount(false)
      }
    }
    paint(now)
    return ()=>{cancelAnimationFrame(frame);el.classList.remove('animating');sheet.removeEventListener('pointerdown',stop);sheet.removeEventListener('wheel',stop)}
  },[open,follow])
  function toggle(){
    anchor(ref.current!.getBoundingClientRect().top)
    setExpanded(open?undefined:box.id)
  }
  function section(title:string,items:MemoryNode[]){
    return items.length>0&&<>
      <h3>{title}<small>{items.length} 条</small></h3>
      {items.map(n=><section key={n.id} tabIndex={0} role="button" onKeyDown={keyOpen} onClick={()=>show({kind:'detail',id:n.id})}>
        <span className="signature">{titles[rooms.indexOf(n.room)]}</span>
        <time>{dateText(n.createdAt)}</time>
        <p><MemoryTimeText node={n} enabled={annotate}/></p>
      </section>)}
    </>
  }
  return <li className="letter" ref={ref}>
    <div className="mailHead">
      <button className="mailToggle" aria-expanded={open} onClick={toggle}>
        <span className="stationery" aria-hidden="true"><span className="sash"/><span className="tail"/><span className="tail twin"/><span className="seal"/></span>
        <strong>{box.sealed&&<span className="sealedStamp">已封盒</span>}{box.name||'未命名事件'}</strong><span className="mailTags">{box.tags.join(' · ')}</span>
        <span className="mailCounts">近期 {box.liveMemoryIds.length}　已合入总结 {box.archivedMemoryIds.length}</span>
        <span className="mailDate">更新于 {dateText(box.updatedAt)}</span>
      </button>
      <button className="editMail" aria-label={'编辑'+box.name} onClick={()=>show({kind:'box',id:box.id})}/>
    </div>
    <div className="letterBody" hidden={!members}>
      {members&&<div className="letterPage">
        {section('整合回忆',members.summary?[members.summary]:[])}
        {section('近期片段',members.live)}
        {section('已合入总结',members.archived)}
        {!members.summary&&!members.live.length&&!members.archived.length&&<p>盒内暂无成员</p>}
        <button onClick={toggle}>收起信纸</button>
      </div>}
    </div>
    <span className="mailFlap" aria-hidden="true"><svg/><svg/></span>
  </li>
}

export default function Pages(props:Props){
  const {page,book,actions,titles,annotate,expanded,show,back,loading}=props
  const [query,setQuery]=useState('')
  const [by,setBy]=useState<'time'|'rank'>('time')
  const [descending,setDescending]=useState(true)
  const [limit,setLimit]=useState(60)
  const sheet=useRef<HTMLElement>(null)
  const isRoom=typeof page==='number'
  const title=isRoom?titles[page]:page==='boxes'?'事件盒':page==='search'?'搜索记忆':'全部记忆'
  useEffect(()=>{if(page===null)setQuery('')},[page])
  useEffect(()=>{setLimit(60)},[page,query])
  const notes=useMemo(()=>{
    if(!book||page===null||page==='boxes')return []
    if(typeof page==='number')return book.notes.filter(n=>n.room===rooms[page])
    if(page==='search')return searchBook(book.notes,query)
    const sorted=by==='time'?book.notes:[...book.notes].sort((a,b)=>b.importance-a.importance)
    return descending?sorted:[...sorted].reverse()
  },[book,page,by,descending,query])
  const size=page==='boxes'?book?.boxes.length||0:notes.length
  const manage=()=>{
    if(!book)return
    const box=book.boxes.find(b=>b.id===expanded)
    const members=box&&boxNotes(box,book)
    actions.manage(isRoom?rooms[page]:page==='boxes'?'boxes':'all',book,
      box&&members?{box,members:{...members,summary:members.summary??null}}:undefined)
  }
  function find(value:string){setQuery(value);if(sheet.current)sheet.current.scrollTop=0}
  const count=!book&&loading?'正在翻找…':page==='boxes'?'珍藏册 · '+size+' 封':page==='search'&&!query.trim()?'最近 '+size+' 条记忆':size+' 条记忆'
  return <section id="reader" hidden ref={sheet} aria-label={title}>
    <div id="folioBar" className={title.length>4?'longTitle':title.length===4?'mediumTitle':''}>
      <button id="toIndex" onClick={back}>‹ {expanded?'收起':isRoom?'目录':'返回'}</button>
      <div><h2><Twig/><span id="folioName">{title}</span><Twig/></h2><span id="noteCount" aria-live="polite">{count}</span></div>
      <button hidden={page==="search"} id="choose" onClick={manage} disabled={!book}>{page==='boxes'?'管理':'选择'}</button>
      {page==='all'&&<div id="orderTools">
        <button aria-pressed={by==='time'} onClick={()=>setBy('time')}>时间</button>
        <button aria-pressed={by==='rank'} onClick={()=>setBy('rank')}>重要性</button>
        <button id="direction" onClick={()=>setDescending(!descending)}>{descending?'↓ 降序':'↑ 升序'}</button>
      </div>}
      {page==='search'&&<div id="findTools">
        <input id="query" type="search" value={query} onChange={e=>find(e.target.value)} placeholder="搜索记忆、标签或情绪" aria-label="搜索记忆"/>
        {query&&<button id="clearQuery" onClick={()=>find('')}>×</button>}
      </div>}
    </div>
    <div id="pageBody">
      {!size&&book&&<p id="noMatch">{query?'没有找到匹配的记忆':page==='boxes'?'还没有事件盒':'这里还没有整理好的记忆'}</p>}
      {page==='boxes'&&book?<ol id="album">{book.boxes.slice(0,limit).map(box=><Letter key={box.id} {...props} box={box} book={book}/>)}</ol>:
        <ol id="notes">{notes.slice(0,limit).map(n=>
          <li key={n.id} role="button" tabIndex={0} onKeyDown={keyOpen} onClick={()=>show({kind:'detail',id:n.id})}>
            <div className="noteDay"><time>{dateText(n.createdAt)}</time><i/>{!isRoom&&<span className="signature">{titles[rooms.indexOf(n.room)]}</span>}</div>
            <p><MemoryTimeText node={n} enabled={annotate}/></p>
            <div className="facts">重要性 {n.importance} · {n.mood} · 访问 {n.accessCount} 次</div>
            <div className="stamps">{n.tags.map((tag,i)=><span key={i}>{tag}</span>)}</div>
          </li>)}</ol>}
      {size>limit&&<button className="more" onClick={()=>setLimit(limit+60)}>继续往下读</button>}
    </div>
  </section>
}
