import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useOS } from '../../context/OSContext'
import Portraits, { usePortrait } from './Portraits'
import { useGeneration } from '../../hooks/useGeneration'
import { memoryRunKey } from '../../utils/memoryRuns'
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler'
import { MEMORY_NODES_CHANGED } from '../../utils/memoryPalace/nodeChanges'
import { trackEvent, trackLibraryOutcome } from '../../utils/analytics'
import { CharacterProfile, type LibraryFrame } from '../../types'
import { filterCharactersByGroup, GROUP_FILTER_ALL, GROUP_FILTER_UNGROUPED, sortCharacterGroups } from '../../components/character/CharacterGroupFilter'
import BackButton from '../../components/os/BackButton'
import { createStage, type Page, type Stage } from './scene/stage.js'
import { type Book, directory, readBook, rooms, withUpdatedNote } from './book'
import type { LibraryProps } from './actions'
import Pages from './Pages'
import Leaves, { type Leaf } from './Leaves'
import css from './library.css?inline'

const Gear = () => <svg aria-hidden="true" viewBox="0 0 32 32"><path d="M13 3h6l1 4 3 2 4-1 3 5-3 3v2l2 3-3 5-4-1-3 2-1 3h-5l-1-4-3-2-4 1-3-5 3-3v-3l-2-3 3-5 4 1 2-1Z"/><circle cx="16" cy="16" r="5"/></svg>
const Ornament = () => <svg aria-hidden="true" viewBox="0 0 100 22"><path d="M1 11H86M57 11Q75 -7 81 8Q83 15 71 11Q62 20 49 12M90 11l5 -5 5 5-5 5Z"/></svg>

type Choose = (c: CharacterProfile, el: HTMLElement, index: number, image?: HTMLImageElement) => void
function Volume({character:c,index,stage,choose,card}: {
  character:CharacterProfile; index:number; stage:Stage; choose:Choose; card:(id:string)=>void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible,setVisible] = useState(false)
  const sync = useGeneration(memoryRunKey.historySync(c.id))
  const state = !c.memoryPalaceEnabled ? 'off' : sync.running ? 'sync' : 'ready'
  const label = {off:'未启用',sync:'同步中',ready:'已就绪'}[state]
  const image = usePortrait(visible ? c.avatar : undefined)
  useEffect(() => {
    const obs = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:'400px'})
    obs.observe(ref.current!)
    return ()=>obs.disconnect()
  },[])
  useLayoutEffect(()=>{
    const button=ref.current!.firstElementChild!
    if (visible) button.replaceChildren(stage.face(c.name,index,image))
    return ()=>button.replaceChildren()
  },[visible,stage,c.name,index,image])
  const style = {'--delay':Math.min(index,6)*46+'ms','--slant':[-1.8,1.25,.8,-1.5][index%4]+'deg'} as React.CSSProperties
  return <div className="volume" ref={ref} data-state={state} style={style}>
    <button className="pick" aria-label={'打开'+c.name+'的记忆宫殿，'+label}
      onClick={()=>choose(c,ref.current!,index,image)} />
    <button className="bookmark" aria-label={c.name+'的记忆设置，'+label} onClick={()=>card(c.id)}>
      <i><Gear/></i><span/><b>{label}</b>
    </button>
  </div>
}

// Keep the scene CSS private. In particular, launcher buttons and other apps
// must not inherit the book's typography, touch gestures or canvas sizing.
export default function Library(props:LibraryProps) {
  const host=useRef<HTMLDivElement>(null)
  const [root,setRoot]=useState<ShadowRoot>()
  useLayoutEffect(()=>{const el=host.current!;setRoot(el.shadowRoot || el.attachShadow({mode:'open'}))},[])
  useLayoutEffect(()=>{host.current!.inert=!props.active},[props.active])
  return <><div ref={host} data-memory-library="" data-leaving={props.leaving||undefined} data-statusbar-tone="light"
    style={{position:'absolute',inset:0,paddingTop:'var(--chrome-top)',paddingBottom:'env(safe-area-inset-bottom)',
      paddingInline:'max(env(safe-area-inset-left),env(safe-area-inset-right))',background:'#384f70',
      visibility:props.active||props.cardPanel?'visible':'hidden'}}>
    {root && createPortal(<Bookcase {...props} root={root}/>,root)}
  </div>{props.cardPanel}</>
}

function Bookcase({root,active,actions,characters,group,onGroup}:LibraryProps & {root:ShadowRoot}){
  const { characterGroups, userProfile, memoryPalaceConfig, activeCharacterId }=useOS()
  const [stage,setStage]=useState<Stage>()
  const [arrived,setArrived]=useState(false)
  const [owner,setOwner]=useState<string>()
  const [data,setData]=useState<Book>()
  const [revision,reload]=React.useReducer(n=>n+1,0)
  const [page,setPage]=useState<Page|null>(null)
  const [leaves,setLeaves]=useState<Leaf[]>([])
  const leaf=leaves[leaves.length-1]??null
  const [slot,setSlot]=useState<LibraryFrame>()
  const closePortrait=React.useCallback(()=>setSlot(undefined),[])
  const [loading,setLoading]=useState(false)
  const [expanded,setExpanded]=useState<string>()
  const selected = characters.find(c=>c.id===owner)
  const book = data?.id===owner ? data : undefined
  const avatar=owner?(userProfile?.perCharAvatars?.[owner]||userProfile?.avatar):undefined
  const groups = [{id:GROUP_FILTER_ALL,name:'全部'},...sortCharacterGroups(characterGroups)]
  if(characterGroups.length && filterCharactersByGroup(characters,characterGroups,GROUP_FILTER_UNGROUPED).length)
    groups.push({id:GROUP_FILTER_UNGROUPED,name:'未分组'})
  const selectedGroup=groups.some(g=>g.id===group)?group:GROUP_FILTER_ALL
  const volumes=filterCharactersByGroup(characters,characterGroups,selectedGroup)
  const {titles,totals}=useMemo(()=>{
    const result=directory(book?.notes||[],userProfile?.name)
    if(!book)result.totals=rooms.map(()=>'…')
    return result
  },[book,userProfile?.name])
  const candidates=useMemo(()=>book?.notes.filter(n=>n.pinnedUntil)||[],[book])
  const pins=candidates.filter(n=>n.pinnedUntil!>Date.now())
  const latest=useRef({actions,owner,active,leaf,slot})
  useLayoutEffect(()=>{latest.current={actions,owner,active,leaf,slot}})
  const busy=useRef(false)
  useLayoutEffect(()=>{
    let instance:Stage|undefined
    const frame=requestAnimationFrame(()=>{
      try {
        instance=createStage(root,{
          page(next){
            setPage(next);setExpanded(undefined)
            if(typeof next==='number')trackEvent('打开记忆宫殿房间',{room:rooms[next]})
            if(next==='boxes')trackEvent('打开事件盒列表')
          },
          exit:()=>latest.current.actions.exit(),
          editPortrait:setSlot,
          arrived(){busy.current=false;setArrived(true)},
          returned(){
            busy.current=false
            setArrived(false);setOwner(undefined);setData(undefined);setLeaves([])
            latest.current.actions.returned()
          },
          home:()=>latest.current.actions.home(),
          blocked:()=>!latest.current.active||!!latest.current.leaf||!!latest.current.slot||busy.current,
          lost(error){console.warn('[藏书室] 绘制中断',error);latest.current.actions.failure('图形上下文')}
        })
        setStage(instance)
        latest.current.actions.ready()
        trackLibraryOutcome()
      } catch(error) {
        console.warn('[藏书室] 初始化失败',error)
        latest.current.actions.failure('场景初始化')
      }
    })
    return ()=>{cancelAnimationFrame(frame);instance?.dispose()}
  },[root])
  useLayoutEffect(()=>{stage?.directory(titles,totals)},[stage,titles,totals])
  useEffect(()=>{
    if(owner && (!selected?.memoryPalaceEnabled || owner!==activeCharacterId)) latest.current.actions.exit()
  },[owner,selected?.memoryPalaceEnabled,activeCharacterId])
  useEffect(()=>{
    // Keep IndexedDB deserialization and sorting out of the cover animation.
    if(!owner||!active||!arrived)return
    let stale=false
    let timer:number|undefined
    setLoading(true)
    readBook(owner).then(result=>{
      if(stale)return
      setData(result);setLoading(false)
    }).catch(error=>{
      if(stale)return
      console.warn('[藏书室] 读取记忆、事件盒和期盼失败',error)
      latest.current.actions.failure('数据读取')
    })
    const changed=(e:Event)=>{
      const id=(e as CustomEvent).detail?.charId
      if(id&&id!==owner)return
      clearTimeout(timer);timer=window.setTimeout(reload,180)
    }
    window.addEventListener(MEMORY_NODES_CHANGED,changed)
    window.addEventListener('focus',reload)
    return ()=>{
      stale=true;clearTimeout(timer)
      window.removeEventListener(MEMORY_NODES_CHANGED,changed)
      window.removeEventListener('focus',reload)
    }
  },[owner,active,arrived,revision])
  const choose:Choose=(c,node,index,img)=>{
    if(!stage||busy.current||owner)return
    if(!c.memoryPalaceEnabled){actions.card(c.id);return}
    busy.current=true
    setLoading(true)
    setOwner(c.id)
    actions.select(c.id)
    stage.enter(node,c.name,index,img)
  }
  function back(){
    if(slot)closePortrait()
    else if(leaf)setLeaves(stack=>stack.slice(0,-1))
    else if(expanded)setExpanded(undefined)
    else if(stage)stage.back()
    else actions.exit()
  }
  useLocalBackHandler(()=>{back();return true},35,active)
  useEffect(()=>{
    if(!active)return
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!root.querySelector('.portraitEditor[aria-busy=true],#leaves[aria-busy=true]')&&!document.querySelector('[aria-modal=true]')&&!e.defaultPrevented&&!e.isComposing){e.preventDefault();back()}}
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const annotate=memoryPalaceConfig.relativeTimeAnnotations===true
  const show=(next:Leaf)=>{if(!busy.current)setLeaves(stack=>[...stack,next])}
  const stats=book?[book.notes.length,book.boxes.length,book.wishes.length,pins.length]:['…','…','…','…']
  return <>
    <style>{css}</style>
    <main data-place="shelf">
      <canvas/>
      <i id="glint" aria-hidden="true" hidden/>
      <button id="switchPaper" hidden/>
      <button id="stage" aria-label="查看房间记忆"/>
      <nav aria-label="记忆目录"><i id="mark"/></nav>
      <button id="open" aria-label="打开记忆之书" hidden/>
      <button className="hit" id="letters" aria-label="全部记忆"/>
      <button className="hit" id="box" aria-label="事件盒"/>
      <button className="hit" id="lens" aria-label="搜索记忆"/>
      <button className="hit" id="charm" aria-label="像素家园"/>
      <header>
        <div id="returnShelf"><BackButton aria-label="返回藏书室" onClick={back}/></div>
        <h1>{selected?.name}的记忆宫殿</h1>
        <button id="toggle" aria-label="合上记忆之书"><svg viewBox="0 0 32 32"><path d="M16 9Q10 5 3 7v18q7-2 13 2 6-4 13-2V7Q22 5 16 9v18"/></svg></button>
        <button id="settings" aria-label="角色设置" onClick={actions.settings}><Gear/></button>
        <div id="stats">
          <button id="all">{stats[0]} 条记忆</button> · <button id="boxes">{stats[1]} 个事件盒</button> · <button id="wishes" onClick={()=>show({kind:'wishes'})}>{stats[2]} 个期盼</button> · <button id="pins" onClick={()=>show({kind:'pins'})}>{stats[3]} 张便利贴</button>
        </div>
      </header>
      <Pages {...{page,book,actions,annotate,titles,show,expanded,setExpanded,loading}} back={back}/>
      <div id="notice">正在装订记忆之书…</div>
      <section id="library" aria-label="私人藏书室" data-ready={!!stage}>
        <div id="mast"><h2><Ornament/>私人藏书室<Ornament/></h2>
          <BackButton className="exit" aria-label="返回桌面" onClick={actions.exit}/>
          <button id="preferences" aria-label="全局设置" onClick={actions.global}><Gear/></button>
          {groups.length>1&&<div id="groups">
            {groups.length<=3?groups.map(g=><button key={g.id} aria-pressed={selectedGroup===g.id} onClick={()=>onGroup(g.id)}>{g.name}</button>):
              <select value={selectedGroup} onChange={e=>onGroup(e.target.value)} aria-label="角色分组">{groups.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}</select>}
          </div>}
        </div>
        <div id="shelves" key={selectedGroup}><div id="volumes">
          {stage && volumes.map(c=><Volume key={c.id} character={c} choose={choose} stage={stage} card={actions.card} index={characters.indexOf(c)}/>)}
          {!volumes.length&&<p className="empty">{characters.length?'这个分组还没有角色':'请先在神经链接创建角色'}</p>}
        </div></div>
      </section>
    </main>
    {leaf&&book&&active&&<Leaves {...{book,pins,leaf,actions,annotate,show,back,reload}}
      saved={node=>setData(old=>old&&withUpdatedNote(old,node))}/>}
    {owner&&arrived&&stage&&<Portraits key={owner} owner={owner} stage={stage} slot={slot} close={closePortrait} actor={selected?.avatar} user={avatar}/>}
  </>
}
