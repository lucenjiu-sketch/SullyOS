import * as T from 'three'
import {daylightRig} from './deskLight.js'
import {bookCamera,bookTilt} from './camera.js'
import {theatre,roomAt,roomOffset,roomCount,directLink} from './theatre.js'
import {clamp,ease} from './geometry.js'
import {labels,counts as defaults,lightStudio} from './finishes.js'
import {reading} from './reading.js'
import {albumSheets} from './papers.js'
import {roomSequence} from './finishes.js'
import {flight} from './flight.js'

// All elements and listeners belong to one mount inside the library shadow root.
export function createStage(root,events){
const controller=new AbortController()
const {signal}=controller
const names=labels.slice(),counts=defaults.slice()
const $=q=>root.querySelector(q)
const area=$('main'), canvas=$('canvas'), stage=$('#stage')
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
canvas.addEventListener('webglcontextcreationerror',event=>console.warn('[藏书室] WebGL 2 不可用',event),{signal})
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
renderer.localClippingEnabled=true
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
const world=new T.Scene(),camera=new T.PerspectiveCamera(35,.5,.1,70)
world.background=new T.Color('#a2c4e7')
const sun=new T.DirectionalLight(0xfff7ec,1.69)
sun.position.set(6,8,13)
sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-7,right:7,bottom:-9,top:8,near:.5,far:32})
sun.shadow.mapSize.set(1024,1024)
sun.shadow.radius=4.3
sun.shadow.normalBias=.012
sun.shadow.bias=-.00025
sun.shadow.autoUpdate=false
world.add(sun,new T.HemisphereLight(0xe3efff,0xb2aab8,1.05))
lightStudio(world)
const model=roomSequence(417,()=>theatre(world))
const rig=bookCamera(camera,model),view=bookTilt()
const placeSheets=albumSheets(model.deskFrame,reduce,requestDraw,$('#switchPaper'),signal)
const renderBook=daylightRig(renderer,world,camera,model)
let width,height,open=0,turn=0,anim=null,frame=0
let link=null,lastInteriorShadow='',lastMarkedRoom=-1,domLaidOut=false
const currentRoom=()=>roomAt(turn,link)
let fullScale,previous=0,slow=0
let gesture,held='',pressure=0,pressMotion
const reader=reading(area,reduce,requestDraw,events.page)
const shelf=flight(area,model,camera,(ms,step)=>glide(ms,(_,linear)=>step(linear)),
  v=>{open=v},()=>open,()=>{turn=0;link=null;pendingPage=null;view.reset()},events)
function visitRoom(source){
  const room=currentRoom()
  if(reader.active||gesture||held||pressMotion||events.blocked())return
  resetView()
  reader.open(source,room)
}
// A global page can start on either side of the hinge. Wait for an
// in-flight rotation to settle rather than changing slots mid-transition.
let pendingPage
function visitIndex(source,page){
  if(reader.active||gesture||events.blocked())return
  if(anim||pressMotion){pendingPage={source,page};return}
  resetView()
  reader.open(source,page,open===0)
}
$('#boxes').onclick=()=>visitIndex($('#boxes'),'boxes')
$('#all').onclick=()=>visitIndex($('#all'),'all')
const rows=names.map((name,i)=>{
  const b=document.createElement('button')
  b.textContent=name
  b.disabled=i>=roomCount
  b.onclick=()=>select(i)
  $('nav').append(b)
  return b
})
const v=new T.Vector3()
function project(g,x,y,z){
  v.set(x,y,z).applyMatrix4(g.matrixWorld).project(camera)
  return [(v.x+1)*width/2,(1-v.y)*height/2]
}
function place(el,x,y,w,h){
  Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
}
// Use actual projected positions, including tilt. The two small photos share
// a generous hit area, with the nearest centre deciding at the seam.
const originals=new Map(Object.values(model.frames).map(mesh=>[mesh,mesh.material.map]))
function photo(slot,canvas){
  if(signal.aborted)return
  const mesh=model.frames[slot],mat=mesh.material,original=originals.get(mesh)
  if(mat.map!==original)mat.map.dispose()
  mat.map=original
  if(canvas){
    mat.map=new T.CanvasTexture(canvas)
    mat.map.colorSpace=T.SRGBColorSpace
    mat.map.anisotropy=4
  }
  requestDraw()
}
let pressTimer
function cancelPortrait(){
  clearTimeout(pressTimer)
  const glint=$('#glint')
  if(glint)glint.hidden=true
}
function armPortrait(e){
  const room=currentRoom()
  if(anim||reader.active||events.blocked()||open!==1||![3,4].includes(room))return
  const bounds=area.getBoundingClientRect()
  let best=Infinity,hit
  for(const slot of room===3?['mirror']:['character','user']){
    const mesh=model.frames[slot]
    const [x,y]=project(mesh,0,0,0)
    const [right,bottom]=project(mesh,slot==='mirror'?1:.25,slot==='mirror'?-1:-.30,0)
    const w=Math.abs(right-x),h=Math.abs(bottom-y)
    const dx=e.clientX-bounds.left-x,dy=e.clientY-bounds.top-y
    const distance=Math.hypot(dx,dy)
    if(distance<best&&Math.hypot(dx/Math.max(23,w+6),dy/Math.max(24,h+6))<=1){
      best=distance
      hit={slot,x,y,w,h}
    }
  }
  if(!hit)return
  const {slot,x,y,w,h}=hit
  const ring=$('#glint')
  place(ring,x-w-4,y-h-4,w*2+8,h*2+8)
  ring.className=slot
  ring.hidden=false
  const initial=gesture
  pressTimer=setTimeout(()=>{
    cancelPortrait()
    if(gesture!==initial||initial.drag||anim||events.blocked()||currentRoom()!==room)return
    gesture=null
    resetView()
    events.editPortrait(slot)
  },510)
}
signal.addEventListener('abort',cancelPortrait)
function layout(){
  const {table,rim}=model
  const back=project(rim,-3.97,5.68,0),end=project(rim,3.97,0,0)
  place(stage,back[0],back[1],end[0]-back[0],end[1]-back[1])
  for(let i=0;i<rows.length;i++){
    const [x,y]=project(table,-2.49,0,1.42+i*.654)
    const w=width-2*x,h=width*.064
    // Adjacent interactive rows meet halfway between printed baselines.
    const step=.654
    const top=project(table,-2.49,0,1.42+(i-.5)*step)[1]
    const bottom=project(table,-2.49,0,1.42+(i+.5)*step)[1]
    place(rows[i],x-.146*width,top,w+.22*width,bottom-top)
    rows[i].style.fontSize=w*.084+'px'
    const active=i===currentRoom()
    if(active){
      rows[i].setAttribute('aria-current','page')
      place($('#mark'),project(table,-3.92,0,1.42+i*.654)[0],y-h*.37,width*.134,h*.74)
    }else rows[i].removeAttribute('aria-current')
  }
}
function updateMark(room){
  lastMarkedRoom=room
  const {table}=model
  for(let i=0;i<rows.length;i++){
    if(i===room){
      rows[i].setAttribute('aria-current','page')
      const [,y]=project(table,-2.49,0,1.42+i*.654)
      const h=width*.064
      place($('#mark'),project(table,-3.92,0,1.42+i*.654)[0],y-h*.37,width*.134,h*.74)
    }else rows[i].removeAttribute('aria-current')
  }
  stage.setAttribute('aria-label','查看'+names[room]+'记忆')
}
function draw(){
  const leaf=reader.pose(width,height)
  const aperture=leaf.aperture??open
  rig.pose(aperture,view)
  model.pose(aperture,turn,view,link)
  shelf.pose(width,height)
  world.updateMatrixWorld(true)
  const extra=leaf.travel?rig.read(leaf.travel,leaf.top):0
  model.extend(extra,leaf.erase)
  model.props.pose(held,pressure,leaf.sweep)
  if(aperture>.15){
    const interiorKey=aperture+','+turn+','+(link?link.slot+':'+link.target:'')
    if(lastInteriorShadow!==interiorKey){
      sun.shadow.needsUpdate=true
      lastInteriorShadow=interiorKey
    }
  }
  renderBook(aperture,view,held,pressure)
  placeSheets(aperture,reader.active,project,place)
  if(reader.active){
    reader.align(project(model.rim,0,0,.13)[1],project(model.table,0,0,6.5+extra)[1],height)
    return
  }
  const navHidden=open!==1
  if(stage.hidden!==navHidden)stage.hidden=$('nav').hidden=navHidden
  const openHidden=open!==0
  if($('#open').hidden!==openHidden)$('#open').hidden=openHidden
  const inMotion=Boolean(anim||gesture?.swipe||pressMotion||view.moving)
  if(inMotion&&domLaidOut){
    if(open===1){
      const room=currentRoom()
      if(room!==lastMarkedRoom)updateMark(room)
    }
    return
  }
  if(open===1){
    layout()
    lastMarkedRoom=currentRoom()
  }
  stage.setAttribute('aria-label','查看'+names[currentRoom()]+'记忆')
  for(const [id,x,z,w,h] of [['letters',-3.06,2.68,2.7,1.69],['box',-3.08,.91,2.18,1.89],['charm',-.95,2.48,1.13,1.62],['lens',1.86,2.12,3.69,2.55]]){
    const [cx,cy]=project(model.props.surface,x,id==='box'?.79:.21,z)
    const [left,top]=project(model.props.surface,x-w/2,id==='box'?.79:.21,z-h/2)
    const [right,bottom]=project(model.props.surface,x+w/2,id==='box'?.79:.21,z+h/2)
    const a=right-left,b=bottom-top
    place($('#'+id),cx-a/2,cy-b/2,a,b)
  }
  if(!open){
    const {leather}=model
    const {width:w,height:h}=leather.geometry.parameters
    const [x,y]=project(leather,-w/2,h/2,0)
    const [right,bottom]=project(leather,w/2,-h/2,0)
    place($('#open'),x,y,right-x,bottom-y)
  }
  $('#toggle').setAttribute('aria-label',open?'合上记忆之书':'打开记忆之书')
  $('#notice').hidden=true
  domLaidOut=!inMotion
}
function resize(){
  width=area.clientWidth;height=area.clientHeight
  if(!width||!height)return
  domLaidOut=false
  rig.resize(width,height,$('header').getBoundingClientRect().height)
  fullScale=Math.min(devicePixelRatio,2,Math.sqrt(1850000/(width*height)))
  renderer.setPixelRatio(fullScale)
  renderer.setSize(width,height,false)
  draw()
}
function tick(now){
  try{advance(now)}catch(error){if(!signal.aborted)events.lost(error)}
}
function advance(now){
  frame=0
  if(anim){
    const t=clamp((now-anim.time)/anim.duration)
    const step=anim.step
    if(t===1)anim=null
    step(ease(t),t)
  }
  if(pressMotion){
    const t=clamp((now-pressMotion.time)/pressMotion.duration)
    pressure=pressMotion.from+(pressMotion.to-pressMotion.from)*ease(t)
    if(t===1){
      const done=pressMotion.done
      pressMotion=null
      if(!pressure)held=''
      done?.()
    }
  }
  if(pendingPage&&!anim&&!pressMotion){
    const {source,page}=pendingPage
    pendingPage=null
    visitIndex(source,page)
  }
  reader.step(now)
  view.step(now)
  const moving=anim||view.moving||reader.moving
  const dt=now-previous
  previous=now
  if(!moving)slow=0
  else if(dt>31&&dt<250)slow++
  const pixelRatio=slow>=3?Math.min(1.25,fullScale):fullScale
  if(renderer.getPixelRatio()!==pixelRatio)renderer.setPixelRatio(pixelRatio)
  draw()
  if(anim||pressMotion||view.moving||reader.moving)requestDraw()
}
function requestDraw(){if(!signal.aborted&&!frame)frame=requestAnimationFrame(tick)}
function glide(duration,step){
  if(reduce.matches){anim=null;step(1,1)}
  else anim={duration,step,time:performance.now()}
  requestDraw()
}
function rotateTo(slot,duration,redirect){
  const from=turn
  glide(duration,t=>{
    turn=from+(slot-from)*t
    if(t===1){
      turn=roomAt(slot,link)
      link=null
      if(redirect!=null)select(redirect,true)
    }
  })
}
function select(i,navigate=false){
  if(reader.active||open!==1||anim?.to!=null)return
  const target=roomAt(i)
  if(!navigate&&turn===target&&!anim&&!link)return visitRoom(rows[target])
  if(gesture){gesture=null;resetView()}
  if(!Number.isInteger(turn)){
    // Never swap out a visible room. Reverse or continue the existing pair,
    // or tuck the smaller portion out of sight before using its slot again.
    const edge=[Math.floor(turn),Math.ceil(turn)].find(n=>roomAt(n,link)===target)
    if(edge!=null)return rotateTo(edge,610*Math.max(.38,Math.abs(edge-turn)))
    const near=Math.round(turn)
    return rotateTo(near,Math.max(45,290*Math.abs(near-turn)),target)
  }
  turn=currentRoom()
  link=directLink(turn,target)
  if(turn===target){anim=null;requestDraw();return}
  rotateTo(turn+Math.sign(roomOffset(target-turn)),610)
}
function toggle(){
  const from=open,to=anim?.to===1?0:anim?.to===0?1:open>.5?0:1
  resetView()
  gesture=null
  const rotation=turn
  const room=currentRoom()
  glide(1080*Math.abs(from-to)||1,t=>{
    open=from*(1-t)+to*t
    if(t<1/3)turn=T.MathUtils.lerp(rotation,Math.round(rotation),ease(t*3))
    else{turn=room;link=null}
  })
  if(anim)anim.to=to
}
$('#toggle').onclick=$('#open').onclick=toggle
function resetView(){
  if(reduce.matches)view.reset()
  else view.release()
  requestDraw()
}
function tilt(x,y){
  if(reduce.matches||open!==1)return
  view.follow(x,y)
  requestDraw()
}
stage.onpointerdown=e=>{
  if(gesture||anim?.to!=null||e.button!==0)return
  stage.setPointerCapture(e.pointerId)
  view.reset(view.x.value,view.y.value)
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,drag:false,swipe:false}
  armPortrait(e)
}
stage.onpointermove=e=>{
  const g=gesture
  if(!g){
    if(e.pointerType==='mouse'&&!anim){
      const r=stage.getBoundingClientRect()
      tilt((e.clientX-r.left)/r.width*2-1,(e.clientY-r.top)/r.height*2-1)
    }
    return
  }
  if(g.id!==e.pointerId)return
  const dx=e.clientX-g.x,dy=e.clientY-g.y
  if(!g.drag&&Math.hypot(dx,dy)>6){g.drag=true;cancelPortrait()}
  if(!g.swipe&&Math.abs(dx)>width*.145&&Math.abs(dx)>Math.abs(dy)*1.25){
    g.swipe=true
    g.start=turn
    g.base=link?currentRoom():Math.round(turn)
    g.join=link?Math.min(.15,Math.abs(turn-Math.round(turn))):0
    anim=null
  }
  if(g.swipe){
    const travel=Math.sign(dx)*Math.max(0,Math.abs(dx)-width*.145)/(width*.64)
    if(!reduce.matches){
      // Ease out the borrowed slot once, then drag only in directory order.
      if(link&&Math.abs(travel)<g.join){
        turn=T.MathUtils.lerp(g.start,Math.round(g.start),ease(Math.abs(travel)/g.join))
      }else{
        if(link)g.start=g.base
        link=null
        const motion=Math.sign(travel)*Math.max(0,Math.abs(travel)-g.join)
        turn=T.MathUtils.clamp(g.start-motion,g.base-1,g.base+1)
      }
    }
    requestDraw()
  }
  if(g.drag)tilt(dx/(width*.265),dy/(width*.31))
}
function finishGesture(e,cancel){
  const g=gesture
  if(!g||g.id!==e.pointerId)return
  cancelPortrait()
  gesture=null
  resetView()
  if(g.swipe){
    const dx=e.clientX-g.x
    const commit=!cancel&&Math.abs(dx)>width*.22
    select(commit?g.base-Math.sign(dx):g.base,true)
  }else if(!cancel&&!g.drag&&!anim)visitRoom(stage)
}
stage.onpointerup=e=>finishGesture(e,false)
stage.onpointercancel=stage.onlostpointercapture=e=>finishGesture(e,true)
stage.onpointerleave=e=>{if(!gesture&&e.pointerType==='mouse')resetView()}
window.addEventListener('blur',()=>{if(gesture)finishGesture({pointerId:gesture.id},true)},{signal})
stage.oncontextmenu=e=>{if(gesture||events.blocked())e.preventDefault()}
stage.onclick=e=>{if(!e.detail&&!anim)visitRoom(stage)}
function press(to,duration,done){
  if(reduce.matches){pressure=0;held='';done?.();return}
  pressMotion={to,duration,from:pressure,done,time:performance.now()}
  requestDraw()
}
for(const id of Object.keys(model.props.parts)){
  const el=$('#'+id)
  el.onpointerdown=e=>{
    if(e.button!==0||pressMotion?.done)return
    held=id
    press(1,135)
  }
  el.onpointerleave=el.onpointercancel=()=>{
    if(held===id&&!pressMotion?.done)press(0,155)
  }
  el.onclick=()=>{
    if(pressMotion?.done)return
    held=id
    const release=()=>press(0,144,()=>{
      if(id==='box')visitIndex(el,'boxes')
      else if(id==='letters'||id==='lens')visitIndex(el,id==='letters'?'all':'search')
      else events.home()
    })
    if(pressure<.75)press(1,78,release)
    else release()
  }
}
// Some WebViews stop synthesizing clicks after a canceled swipe. Activate on
// release inside the original button and leave keyboard activation to click.
for(const button of area.querySelectorAll('nav button,#toggle,#open,.hit,#switchPaper')){
  if(!button.onclick||button===stage||button.closest('#reader'))continue
  const activate=button.onclick
  let tracking
  button.addEventListener('pointerdown',e=>{
    if(e.button===0)tracking={id:e.pointerId,x:e.clientX,y:e.clientY}
  })
  button.addEventListener('pointercancel',()=>tracking=null)
  button.addEventListener('pointerup',e=>{
    if(!tracking||tracking.id!==e.pointerId)return
    const moved=Math.hypot(tracking.x-e.clientX,tracking.y-e.clientY)
    tracking=null
    if(reduce.matches)return
    if(moved<18&&(!root.elementFromPoint||button.contains(root.elementFromPoint(e.clientX,e.clientY))))activate()
    else if(held===button.id)press(0,140)
  })
  button.onclick=e=>{if(!e.detail||reduce.matches)activate()}
}
area.addEventListener('keydown',e=>{
  if(reader.active||events.blocked()||anim||open!==1)return
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    select(Math.round(turn)+(e.key==='ArrowLeft'?-1:1),true)
  }
})
canvas.addEventListener('webglcontextlost',e=>{
  if(!signal.aborted)events.lost(e)
})
canvas.addEventListener('webglcontextrestored',()=>{
  lastInteriorShadow=''
},{signal})

const observer=new ResizeObserver(resize)
observer.observe(area)
resize()
// Stagger texture uploads and parallel shader warm-up after first paint while idle.
{
  const maps=new Set()
  if(world.environment?.isTexture)maps.add(world.environment)
  world.traverse(o=>{
    if(!o.isMesh||!o.material)return
    const mats=Array.isArray(o.material)?o.material:[o.material]
    for(const m of mats){
      for(const val of Object.values(m))if(val?.isTexture)maps.add(val)
    }
  })
  let warmed=false
  const scheduleIdle=window.requestIdleCallback
    ? cb=>window.requestIdleCallback(cb)
    : cb=>window.setTimeout(()=>cb({timeRemaining:()=>8}),48)
  function prepareNext(deadline){
    if(signal.aborted)return
    if(!anim&&!frame&&!gesture&&!document.hidden&&deadline.timeRemaining()>4){
      if(maps.size){
        const map=maps.values().next().value
        maps.delete(map)
        renderer.initTexture(map)
      }else if(!warmed){
        warmed=true
        if(shelf.place==='shelf')renderBook.warm()
      }
    }
    if(maps.size||!warmed)scheduleIdle(prepareNext)
  }
  scheduleIdle(prepareNext)
}

function directory(titles,values){
  if(titles.every((s,i)=>s===names[i]&&counts[i]===values[i]))return
  titles.forEach((name,i)=>{
    names[i]=name
    counts[i]=values[i]
    rows[i].textContent=name+' '+values[i]
  })
  model.paper.reprint(names,counts)
  model.page.material.map.needsUpdate=true
  requestDraw()
}
function dispose(){
  controller.abort()
  observer.disconnect()
  cancelAnimationFrame(frame)
  const resources=new Set()
  world.traverse(obj=>{
    if(obj.shadow)resources.add(obj.shadow)
    if(obj.geometry)resources.add(obj.geometry)
    if(obj.material){
      resources.add(obj.material)
      for(const val of Object.values(obj.material))if(val?.isTexture)resources.add(val)
    }
  })
  for(const texture of originals.values())resources.add(texture)
  resources.add(model.paper.blank.value)
  for(const resource of resources)resource?.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
}
return {
  dispose,directory,face:shelf.face,enter:shelf.enter,
  photo,
  back(){
    if(reader.active){reader.leave();return}
    if(anim||gesture||held||pressMotion)return
    if(shelf.place==='desk')shelf.leave()
    else if(shelf.place==='shelf')events.exit()
  }
}
}
