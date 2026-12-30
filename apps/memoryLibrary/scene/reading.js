import {clamp,ease} from './geometry.js'
const phase=(t,start,end)=>ease((t-start)/(end-start))

// The camera, paper extension, ink and scroll position use a single progress value.
export function reading(area,reduce,redraw,onPage){
  const $=q=>area.querySelector(q)
  const sheet=$('#reader'),bar=$('#folioBar'),list=$('#pageBody')
  const header=$('header'),ribbon=$('#mark')
  const others=[...area.children].filter(el=>el!==sheet&&el.tagName!=='CANVAS')
  let active=false,entering=false,progress=0,previous=0,origin,keyboard,mode
  let folded=0,hinge=0,globalPage=false,fromCover=false
  function open(source,page,closed=false){
    if(active)return
    active=entering=true
    origin=source
    keyboard=source.matches(':focus-visible')
    mode=page
    fromCover=closed
    globalPage=typeof page==='string'
    sheet.classList.toggle('globalPage',globalPage)
    sheet.hidden=false
    sheet.scrollTop=0
    for(const el of others)el.inert=true
    onPage(page)
    previous=performance.now()
    redraw()
  }
  function leave(){
    if(!entering)return
    $('#query')?.blur()
    entering=false
    previous=performance.now()
    redraw()
  }
  function finish(){
    active=false;sheet.hidden=true;bar.inert=false
    for(const el of others)if(el.id!=='library')el.inert=false
    header.style.opacity=header.style.transform=ribbon.style.clipPath=ribbon.style.opacity=''
    if(keyboard)origin.focus({preventScroll:true})
    onPage(null)
  }
  sheet.onscroll=()=>{
    if(!active||!entering||globalPage)return
    const next=Math.min(hinge,Math.max(0,sheet.scrollTop))
    if(next!==folded){folded=next;redraw()}
  }
  function step(now){
    if(!active)return
    const dt=Math.max(0,now-previous)
    previous=Math.max(previous,now)
    const duration=fromCover?(entering?1500:-1320):(entering?960:-760)
    progress=reduce.matches?Number(entering):clamp(progress+dt/duration)
    if(progress===0&&!entering)finish()
  }
  function pose(width,height){
    if(!active)return {travel:0,erase:0,top:0}
    hinge=globalPage?0:Math.round(width*.665)
    // The cover retraces the same hinge path without changing the origin room.
    const aperture=fromCover?phase(progress,0,.535):1
    const t=fromCover?clamp((progress-.39)/.61):progress
    const travel=phase(t,.19,.79)
    if(!entering&&t<.5){sheet.scrollTop=0;folded=0}
    folded=Math.min(hinge,Math.max(0,sheet.scrollTop))
    const erase=phase(t,0,.31)
    const retreat=phase(progress,.02,.3)
    header.style.opacity=1-retreat
    header.style.transform='translateY('+(-100*retreat)+'%)'
    ribbon.style.clipPath='inset(0 '+(retreat*100)+'% 0 0)'
    ribbon.style.opacity=1-retreat
    sheet.style.setProperty('--hinge',hinge+'px')
    sheet.style.setProperty('--shade',globalPage?1:Math.min(1,folded/35))
    sheet.style.overflowY=entering&&t>=.79?'auto':'hidden'
    sheet.classList.toggle('writing',t<1)
    // Stagger only the initial ink. Additional rows scroll as native text.
    const ink=phase(t,.49,.83)
    bar.style.opacity=ink
    bar.style.transform='translateY('+((1-ink)*9)+'px)'
    list.style.opacity=phase(t,.54,.74)
    sheet.inert=!entering||t<.8
    if(mode==='boxes'){
      const reveal=phase(t,.52,.96)
      list.style.opacity=reveal
      list.style.transform=reveal===1?'':'translateY('+((1-reveal)*5)+'cqw)'
    }else list.style.transform=''
    if(t<1){
      const wipe=(el,delay)=>el.style.setProperty('--ink',phase(t,.545+delay,.85+delay)*164-12+'%')
      wipe(list,folded?0:.15)
      if(!folded){
        const rows=$('#notes')?.children
        if(rows)for(let i=0;i<Math.min(3,rows.length);i++)wipe(rows[i],i*.05)
      }
    }
    const sweep=mode==='search'&&entering?clamp(progress*(fromCover?5:3.4)):0
    return {travel,erase,aperture,sweep,top:(hinge-folded*phase(t,.49,.79))/height}
  }
  function align(lip,bottom,height){
    // During the orbit the visible hinge is not yet at its final screen Y.
    // Keep the ink between it and the bottom roses, also on a deep return.
    const offset=lip-(hinge-folded)
    sheet.style.transform=progress===1?'':'translateY('+offset+'px)'
    sheet.style.clipPath=progress===1?'':'inset(0 0 '+Math.max(0,height-bottom+offset)+'px)'
  }
  return {open,leave,step,pose,align,get active(){return active},get moving(){return active&&progress!==Number(entering)}}
}
