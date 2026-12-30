import * as T from 'three'
import {ease} from './geometry.js'
import {bindings} from './cameos.js'
const colors=[
  ['#551427','#a23b4c'],['#243c5d','#688cb1'],['#193f3c','#49796b'],['#493450','#947394'],
  ['#70452f','#b37650'],['#2a3647','#536979']
]

const phase=(t,a,b)=>ease((t-a)/(b-a))
export function flight(area,model,camera,glide,setOpen,getOpen,reset,events){
  const $=q=>area.querySelector(q)
  const {table,deskFrame,leather,linen,props}=model
  const header=$('header'),shelf=$('#library')
  const other=[...area.children].filter(el=>el!==shelf&&el!==$('#notice')&&el.tagName!=='CANVAS')
  const board=leather.parent.children.find(m=>m.isMesh&&m!==leather)
  const cover=leather.material.map
  const bind=bindings(model)
  let selected,travel=0,place
  const setPlace=value=>{
    area.dataset.place=place=value
    for(const el of other)el.inert=value!=='desk'
    shelf.inert=value!=='shelf'
    $('#shelves').style.overflowY=value==='shelf'?'auto':'hidden'
  }
  setPlace('shelf')
  function face(name,index,avatar,large){
    return bind(name,colors[index%colors.length],index,avatar,large)
  }
  function measureSelected(w,h){
    if(!selected)return
    const node=selected.node
    const pick=node.querySelector('.pick')
    const rect=pick.getBoundingClientRect(),frame=area.getBoundingClientRect()
    selected.metrics={
      w,h,
      side:rect.left+rect.width/2-frame.left-w/2,
      centerY:rect.top+rect.height/2-frame.top,
      pickWidth:pick.offsetWidth,
      headerHeight:header.offsetHeight,
      angle:(parseFloat(node.style.getPropertyValue('--slant'))||0)*Math.PI/180,
    }
  }
  function enter(node,name,index,avatar){
    if(place!=='shelf')return
    selected={node,metrics:null,lastPickup:-1}
    measureSelected(area.clientWidth,area.clientHeight)
    node.style.setProperty('--pickup',0)
    cover.image=face(name,index,avatar,true)
    cover.colorSpace=T.SRGBColorSpace
    cover.needsUpdate=true
    board.material.color.set(colors[index%colors.length][0])
    node.classList.add('chosen')
    reset()
    setPlace('entering')
    animate(false)
  }
  function leave(){
    if(place!=='desk')return
    if(selected){selected.metrics=null;selected.lastPickup=-1;measureSelected(area.clientWidth,area.clientHeight)}
    setPlace('leaving')
    animate(true)
  }
  function animate(reverse){
    const from=getOpen()
    const duration=reverse?(from?1610:790):1740
    function sample(p){
      const ms=(reverse?1-p:p)*duration
      travel=Math.min(1,ms/(reverse?790:890))
      setOpen(reverse?from*phase(ms,660,duration):phase(ms,735,duration))
      if(p!==1)return
      if(reverse){
        reset()
        selected.node.classList.remove('chosen')
        setPlace('shelf')
        events.returned()
        selected.node.firstChild.focus({preventScroll:true})
        selected=null
      }else{
        setPlace('desk')
        events.arrived()
        $('#returnShelf button').focus({preventScroll:true})
      }
    }
    glide(duration,sample)
  }

  // The loose props and paper enter from their own edges of the desk.
  const above=new T.Group(),below=new T.Group()
  for(const item of [...deskFrame.children]){
    if(item!==linen&&item!==table)(item===props.surface||item.position.z>0?below:above).add(item)
  }
  deskFrame.add(above,below)
  const pivot=leather.getWorldPosition(new T.Vector3())
  deskFrame.worldToLocal(pivot)
  const offset=new T.Vector3()
  const w=leather.geometry.parameters.width
  let last=-1,lastFade=-1,lastArrive=-1
  function pose(width,height){
    const t=travel
    if(t===last&&(t===1||t===0))return
    last=model.travel=t
    if(t>0&&t<1&&selected&&(!selected.metrics||selected.metrics.w!==width||selected.metrics.h!==height)){
      measureSelected(width,height)
    }
    const move=phase(t,.13,1),lift=Math.sin(Math.PI*phase(t,0,.96))
    const reveal=phase(t,.24,.97)
    above.position.z=-16*(1-reveal)
    below.position.z=16*(1-reveal)
    const fade=1-phase(t,.015,.34)
    if(fade!==lastFade){lastFade=fade;shelf.style.setProperty('--fade',fade)}
    const arrive=phase(t,.58,.96)
    if(arrive!==lastArrive){lastArrive=arrive;header.style.setProperty('--arrive',arrive)}
    table.visible=t>0
    table.scale.setScalar(1)
    table.position.x=t===0?100:0
    table.position.z=0
    if(t===0||t===1)return
    const node=selected.node,m=selected.metrics
    const pickup=phase(t,0,.16)
    if(pickup!==selected.lastPickup){selected.lastPickup=pickup;node.style.setProperty('--pickup',pickup)}
    const scaleAtRest=width*.9/w
    const distance=camera.projectionMatrix.elements[0]*width/(2*scaleAtRest)
    const ratio=T.MathUtils.lerp(m.pickWidth/(width*.9),1,move)
    const rise=lift*1.65
    const depth=pivot.y+.59
    const scale=ratio*(distance+depth-rise)/(distance+ratio*depth)
    const px=(distance+depth-rise-scale*depth)/(distance*scaleAtRest)
    const x=m.side*(1-move)-Math.sign(m.side)*width*.028*Math.sin(move*Math.PI)
    const y=(m.centerY-(height+m.headerHeight)/2)*(1-move)-lift*width*.083
    table.rotation.set(.055*lift,-m.angle*(1-move)+.079*lift*Math.sign(m.side),-.092*lift*Math.sign(m.side))
    table.scale.setScalar(scale)
    offset.copy(pivot).multiplyScalar(scale).applyQuaternion(table.quaternion)
    table.position.set(x*px,scale*depth+rise-.59,y*px+pivot.z).sub(offset)
  }

  return {pose,face,enter,leave,get place(){return place}}
}
