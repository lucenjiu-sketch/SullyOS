import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useOS } from '../../context/OSContext'
import { useModalOpenMarker } from '../../utils/modalOpenMarker'
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler'
import { putImageBlobDeduped, useBlobRefUrl } from '../../utils/blobRef'
import { DB } from '../../utils/db'
import type { LibraryFrame, LibraryPortrait, LibraryPortraits } from '../../types'
import { cropRect, drawPortrait, frameSize, neutral } from './crop'
import type { Stage } from './scene/stage.js'
import { trackLibraryPhoto } from '../../utils/analytics'

const titles={mirror:'镜中肖像',character:'角色相框',user:'我的相框'}
const slots:LibraryFrame[]=['mirror','character','user']

export function usePortrait(value?:string){
  const src=useBlobRefUrl(value)
  const [loaded,setLoaded]=useState<HTMLImageElement>()
  useEffect(()=>{
    setLoaded(undefined)
    if(!src)return
    const image=new Image()
    image.crossOrigin='anonymous'
    image.onload=()=>setLoaded(image)
    image.onerror=error=>console.warn('[藏书室] 肖像加载失败，保留原画',error)
    image.src=src
    return ()=>{image.onload=image.onerror=null}
  },[src])
  return loaded?.getAttribute('src')===src?loaded:undefined
}

function Frame({stage,slot,portrait,avatar}:{stage:Stage;slot:LibraryFrame;portrait?:LibraryPortrait;avatar?:string}){
  const image=usePortrait(portrait?.image||avatar)
  useLayoutEffect(()=>{
    if(!image)return
    const canvas=document.createElement('canvas')
    drawPortrait(canvas,slot,image,portrait||neutral)
    stage.photo(slot,canvas)
    return ()=>stage.photo(slot)
  },[stage,slot,image,portrait])
  return null
}

// Store a bounded source, not the first crop. Reframing later never compounds resampling.
async function preparePhoto(file:File){
  if(!file.type.startsWith('image/'))throw new Error('请选择图片文件')
  const url=URL.createObjectURL(file)
  try{
    const image=new Image()
    image.src=url
    await image.decode()
    const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
    canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height)
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('照片编码失败')),'image/webp',.92))
  }finally{URL.revokeObjectURL(url)}
}

type Props={owner:string;stage:Stage;slot?:LibraryFrame;close:()=>void;actor?:string;user?:string}

export default function Portraits({owner,stage,slot,close,actor,user}:Props){
  const [frames,setFrames]=useState<LibraryPortraits>()
  const [failed,setFailed]=useState(false)
  const {addToast}=useOS()
  useEffect(()=>{
    let current=true
    DB.getUserProfile().then(profile=>{
      if(current)setFrames(profile?.libraryPortraits?.[owner]||{})
    }).catch(error=>{
      console.warn('[藏书室] user_profile 肖像配置读取失败',error)
      if(current)setFailed(true)
    })
    return ()=>{current=false}
  },[owner])
  const avatar=(id:LibraryFrame)=>id==='character'?actor:user
  useEffect(()=>{
    if(!slot)return
    if(failed){
      trackLibraryPhoto(slot,'读取失败')
      addToast('无法读取肖像，请重新打开这本书','error')
      close()
    }else if(frames)trackLibraryPhoto(slot,'打开')
  },[slot,!!frames,failed,addToast,close])
  if(!frames)return null
  return <>
    {slots.map(id=><Frame key={id} stage={stage} slot={id} portrait={frames[id]} avatar={avatar(id)}/>)}
    {slot&&<Editor key={slot} owner={owner} slot={slot} initial={frames[slot]} avatar={avatar(slot)} close={close} onSave={setFrames}/>}
  </>
}

type Point={x:number;y:number}
function gesture(points:Map<number,Point>){
  const [a,b=a]=[...points.values()]
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)}
}

function Editor({owner,slot,initial,avatar,close,onSave}:{
  owner:string;slot:LibraryFrame;initial?:LibraryPortrait;avatar?:string;close:()=>void;onSave:(frames:LibraryPortraits)=>void
}){
  const {addToast}=useOS()
  const [source,setSource]=useState(initial?.image)
  const [file,setFile]=useState<Blob>()
  const [crop,setCrop]=useState<LibraryPortrait>(initial||neutral)
  const [busy,setBusy]=useState(false)
  const [problem,setProblem]=useState('')
  const image=usePortrait(source||avatar)
  const canvas=useRef<HTMLCanvasElement>(null)
  const points=useRef(new Map<number,Point>())
  const mounted=useRef(true)
  const [w,h]=frameSize(slot)
  useModalOpenMarker(true)
  useLocalBackHandler(()=>{if(!busy)close();return true},55)
  useEffect(()=>{
    if(!file||!source)return
    return ()=>URL.revokeObjectURL(source)
  },[file,source])
  useLayoutEffect(()=>{
    const el=canvas.current!,root=el.getRootNode() as ShadowRoot
    const main=root.querySelector('main')!
    const previous=root.activeElement
    mounted.current=true
    main.inert=true
    el.focus({preventScroll:true})
    return ()=>{mounted.current=false;main.inert=false;if(previous instanceof HTMLElement)previous.focus({preventScroll:true})}
  },[])
  useLayoutEffect(()=>{
    if(image)drawPortrait(canvas.current!,slot,image,crop)
    else canvas.current!.getContext('2d')!.clearRect(0,0,w,h)
  },[slot,image,crop,w,h])
  function adjust(dx:number,dy:number,ratio=1,anchor:Point={x:0,y:0}){
    if(!image||busy)return
    setCrop(current=>{
      const prev=cropRect(slot,image,current)
      const zoom=Math.max(1,Math.min(5,prev.zoom*ratio))
      const scale=zoom/prev.zoom
      const {x,y}=cropRect(slot,image,{zoom,x:(prev.x-anchor.x)*scale+anchor.x+dx,y:(prev.y-anchor.y)*scale+anchor.y+dy})
      return {x,y,zoom}
    })
  }
  function move(e:React.PointerEvent<HTMLCanvasElement>){
    const list=points.current
    if(!list.has(e.pointerId))return
    const a=gesture(list)
    list.set(e.pointerId,{x:e.clientX,y:e.clientY})
    const b=gesture(list),r=e.currentTarget.getBoundingClientRect()
    adjust((b.x-a.x)/r.width,(b.y-a.y)/r.height,a.span>1?b.span/a.span:1,
      {x:(a.x-r.left)/r.width-.5,y:(a.y-r.top)/r.height-.5})
  }
  async function choose(upload:File){
    setBusy(true);setProblem('')
    try{
      const blob=await preparePhoto(upload)
      if(!mounted.current)return
      setSource(URL.createObjectURL(blob));setFile(blob);setCrop(neutral)
    }catch(error){
      console.warn('[藏书室] 解码或压缩肖像失败',error)
      setProblem('这张图片无法打开，请换一张')
      trackLibraryPhoto(slot,'图片失败')
    }finally{setBusy(false)}
  }
  async function save(){
    if(busy)return
    setBusy(true);setProblem('')
    try{
      const token=file?(await putImageBlobDeduped(file)).token:source
      const {x,y,zoom}=image?cropRect(slot,image,crop):neutral
      const next=await DB.saveLibraryPortrait(owner,slot,{x,y,zoom,...(token?{image:token}:{})})
      onSave(next)
      trackLibraryPhoto(slot,file?'换图':!source&&initial?.image?'恢复头像':'调整')
      close()
      addToast('肖像已保存','success')
    }catch(error){
      console.warn('[藏书室] 图片池或 user_profile 肖像写入失败',error)
      trackLibraryPhoto(slot,'保存失败')
      setProblem('保存失败，请重试')
    }finally{setBusy(false)}
  }
  const end=(e:React.PointerEvent)=>{points.current.delete(e.pointerId)}
  return <div className="shade"><div id="leaves" role="dialog" aria-modal="true" aria-labelledby="portraitTitle">
    <div className="leafBorder">
      <div className="leafBar"><button onClick={close} disabled={busy}>取消</button>
        <h2 id="portraitTitle">{titles[slot]}</h2><span><button onClick={save} disabled={busy||!!source&&!image}>保存</button></span>
      </div>
      <div id="leafBody" className="portraitEditor" aria-busy={busy}>
        <div className={'portraitMat '+slot} style={{aspectRatio:w+'/'+h}}>
          <canvas width={w} height={h} ref={canvas} tabIndex={0} aria-label="拖动或用方向键调整照片，双指缩放"
            onPointerDown={e=>{
              if(points.current.size>=2||e.button!==0)return
              e.currentTarget.setPointerCapture(e.pointerId)
              points.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
            }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
            onKeyDown={e=>{
              if(!e.key.startsWith('Arrow'))return
              e.preventDefault()
              adjust(e.key==='ArrowLeft'?-.03:e.key==='ArrowRight'?.03:0,e.key==='ArrowUp'?-.03:e.key==='ArrowDown'?.03:0)
            }}/>
          {!image&&<span>{source?'图片暂不可用':'使用默认画面'}</span>}
        </div>
        <div className="portraitZoom"><span>缩放</span><input aria-label="缩放" type="range" min="1" max="5" step=".01" value={crop.zoom}
          disabled={!image||busy} onChange={e=>adjust(0,0,Number(e.target.value)/crop.zoom)}/>
          <button disabled={busy} onClick={()=>setCrop({...neutral,zoom:crop.zoom})}>居中</button></div>
        <div className="portraitTools">
          <button disabled={busy} onClick={()=>{setFile(undefined);setSource(undefined);setCrop(neutral);setProblem('')}}>恢复默认</button>
          <label className="saveLeaf">更换照片<input type="file" accept="image/*" disabled={busy} onChange={e=>{
            const upload=e.target.files?.[0];e.target.value=''
            if(upload)void choose(upload)
          }}/></label>
        </div>
        {problem&&<p role="alert">{problem}</p>}
      </div>
    </div>
  </div></div>
}
