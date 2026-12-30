import * as T from 'three'
import {mat,pi,group,box,ball,plane,cyl,ring,ivory,gold,cream,pink,wine,dark,batch,ease} from './geometry.js'

import {installDaylight} from './loungeLight.js'
import {furnish} from './rooms.js'
import {parquet,plaster,view,silk,stationary,brass,pageEdge,rose,leaf,contact,pearl,roomSequence} from './finishes.js'
import {binding} from './binding.js'
import {desk} from './desk.js'
const radius=8.3, outer=11.04, arc=.428, height=5.68, incline=1.09
const interiors=['lounge','bedroom','study','vanity','salon','attic','terrace']
// Existing point light follows each room's main light source in the opening.
const keyX=[2.43,2.43,-2.43,-2.43,-1.42,.1,1.16]
export const roomCount=interiors.length
// A directory jump temporarily borrows just one neighbouring slot.
// The actual ordering of the room models never changes.
export function roomAt(t,link){
  const slot=Math.round(t)
  return slot===link?.slot?link.target:((slot%roomCount)+roomCount)%roomCount
}
export const roomOffset=t=>t-roomCount*Math.round(t/roomCount)
export function directLink(from,target){
  const delta=roomOffset(target-from)
  return Math.abs(delta)>1?{slot:from+Math.sign(delta),target}:null
}
function room(stage,index){
  const wedge=group(stage)
  const rear=group(wedge,0,0,radius)
  const floor= new T.Shape()
  floor.moveTo(0,0)
  for(let j=0;j<=48;j++){
    const a=arc*(j/24-1)
    floor.lineTo(outer*Math.sin(a),-outer*Math.cos(a))
  }
  floor.closePath()
  const base=new T.Mesh(new T.ExtrudeGeometry(floor,{depth:.12,bevelEnabled:false}),parquet)
  base.material=parquet.clone()
  base.material.name=interiors[index]+'/floor'
  base.rotation.x=-pi/2
  base.position.y=-.1
  base.receiveShadow=true
  base.castShadow=false
  wedge.add(base)
  for(const sign of [-1,1]){
    const side=group(wedge)
    side.rotation.y=sign*arc
    box(side,ivory,0,2.83,9.55,.064,5.66,3.06)
    for(const x of [-.08,.08])cyl(side,gold,x,2.8,11,.048,5.6)
  }
  const front=group(rear)
  const portraits=furnish(rear,front,interiors[index])
  batch(front)
  rear.remove(front)
  batch(wedge)
  rear.add(front)
  return {wedge,front,portraits,kind:interiors[index]}
}
export function theatre(world){
  const deskFrame=group(world,0,.095,-2.03)
  deskFrame.rotation.x=incline
  const table=group(deskFrame)
  const linen=box(deskFrame,silk,0,-.66,0,60,.12,60)
  const paper={blank:{value:null},erase:{value:0},length:{value:1}}
  const board=box(table,wine,0,-.49,3.25,8.12,.2,6.5,.09)
  const stack=box(table,ivory,0,-.22,3.25,7.93,.4,6.38,.06)
  const page=plane(table,stationary(false,paper),0,.002,3.25,7.92,6.36,true)
  const lid=group(table)
  lid.scale.y=6.51/height
  const cover=group(lid)
  box(cover,wine,0,height/2,-.74,8.12,height,.25,.1)
  const leather=plane(cover,stationary(true),0,height/2,-.873,8.08,height-.04)
  leather.rotation.y=pi
  leather.rotation.z=pi
  plane(cover,plaster,0,2.86,-.55,7.94,5.66)
  const drum=group(lid,0,.22,-radius)
  const rooms=interiors.map((_,i)=>i===0||i===3?room(drum,i):roomSequence(750+i,()=>room(drum,i)))
  const rim=group(lid)
  for(const s of [-1,1]){
    box(rim,ivory,3.84*s,2.84,0,.44,height,.18,.06)
    box(rim,ivory,0,2.84+s*2.68,0,7.59,.32,.18,.06)
    box(rim,gold,3.67*s,2.84,.1,.06,5.26,.08)
    box(rim,gold,0,2.84+s*2.55,.1,7.42,.06,.08)
  }
  const cases=[]
  for(const s of [-1,1]){
    cases.push(box(lid,ivory,3.96*s,2.84,1.2,.2,height,2.4))
    cases.push(box(lid,pageEdge,0,2.84+s*2.76,1.2,7.88,.16,2.4))
  }
  const bindingBase=binding(table,rim,cover)
  const props=desk(deskFrame)
  // Nothing here is animated by frame time. Only the active transition requests frames.
  const key=new T.PointLight(0xffefda,3.6,5.2,1.7)
  lid.add(key)
  key.position.set(2.43,3.34,1.92)
  const joint=cyl(table,gold,0,.07,0,.13,8.16)
  joint.rotation.z=pi/2
  const foreEdge=group(lid,0,height+.007,0)
  for(const x of [-3.69,3.69]){
    box(foreEdge,wine,x,0,0,.39,.064,1,.027)
    for(const dx of [-.14,.14])box(foreEdge,gold,x+dx,.037,0,.027,.021,.99)
  }
  for(const z of [-.48,.48]){
    box(foreEdge,gold,0,.004,z,7.97,.023,.018)
  }
  batch(foreEdge)
  const spine=box(table,wine,0,0,-.045,8,.1,.13,.04)
  const planes=[new T.Plane(new T.Vector3(1,0,0),3.88),new T.Plane(new T.Vector3(-1,0,0),3.88),
    new T.Plane(new T.Vector3(0,0,1),.7),new T.Plane(new T.Vector3(0,1,0),-.16),new T.Plane(new T.Vector3(0,-1,0),5.53)]
  const cuts=planes.map(p=>p.clone())
  const copies=new Map()
  function clipped(source){
    if(!copies.has(source)){
      const m=source.clone()
      m.clippingPlanes=cuts
      m.clipShadows=true
      copies.set(source,m)
    }
    return copies.get(source)
  }
  // Three sorts opaque batches by material id. Preserve the original order
  // at coplanar trim edges even when the tea shelf gets its own finishes.
  for(const finish of [plaster,view,'#ad655b',ivory,brass,gold,cream,pearl,dark])clipped(mat(finish))
  drum.traverse(obj=>{
    if(!obj.isMesh)return
    if(obj.material.map===parquet.map)clipped(parquet)
    obj.material=clipped(obj.material)
  })
  const daylight=rooms.map(installDaylight)
  function pose(open,turn,tilt,link){
    // A small physical rock about the grounded edge complements the camera.
    // The silk, envelopes and other loose objects stay on the desk.
    const roll=tilt ? -.006*open*tilt.x.value/3.35 : 0
    const lean=tilt ? .006*open*tilt.y.value/1.84 : 0
    table.rotation.set(lean,0,roll)
    table.position.y=4.06*Math.abs(roll)+6.5*Math.max(0,lean)

    const fraction=turn-Math.floor(turn)
    const first=roomAt(Math.floor(turn),link),second=roomAt(Math.ceil(turn),link)
    key.position.x=T.MathUtils.lerp(keyX[first],keyX[second],fraction)
    key.intensity=3.6-2.9*Math.sin(fraction*pi)
    const deploy=ease((open-.47)/.53)
    const depth=2.65+.23*deploy
    // A floating hinge rises on its links before the fore edge meets the page.
    lid.rotation.x=pi/2-(pi/2+.81)*open
    lid.position.y=.235+(depth+.13)*(Math.sin(lid.rotation.x)+Math.sqrt(Math.sin(lid.rotation.x)**2+.018))/2
    joint.position.y=lid.position.y
    spine.position.y=lid.position.y/2
    spine.scale.y=lid.position.y*10
    rim.position.z=depth
    // At mid-turn the far wall sweeps further back than a flat room.
    // Let the binding extend into its hinge before that corner enters view.
    const needsClearance=first>=3||!!link
    const clearance=needsClearance ? .55*ease(Math.min(fraction,1-fraction)/.31)*deploy : 0
    const gap=.78-.55*(1-deploy)+clearance
    cover.position.z=.78-gap
    planes[2].constant=gap-.08
    foreEdge.position.z=(depth-gap)/2
    foreEdge.scale.z=depth+gap
    for(const side of cases){side.scale.z=(depth+gap)/2.4;side.position.z=(depth-gap)/2}
    rooms.forEach(({wedge,front},i)=>{
      const angle=i===first?-fraction:i===second?1-fraction:2
      wedge.rotation.y=angle*arc*2
      wedge.visible=open>.15 && Math.abs(angle)<.973
      front.position.z=-.21*(1-deploy)
      if(wedge.visible)daylight[i](deploy)
    })
    lid.updateWorldMatrix(true,false)
    cuts.forEach((p,i)=>p.copy(planes[i]).applyMatrix4(lid.matrixWorld))
  }
  // Extend only the lower half, keeping its hinge fixed. The ribbon and
  // tabletop props travel with the fore edge, never through the paper.
  function extend(extra,erase){
    const scale=1+extra/6.5
    paper.erase.value=erase
    paper.length.value=scale
    bindingBase.scale.z=scale
    for(const part of [board,stack,page]){
      if(part===page)part.scale.y=scale
      else part.scale.z=scale
      part.position.z=3.25+extra/2
    }
    props.surface.position.z=6.5+extra
  }
  return {extend,paper,table,deskFrame,lid,rim,leather,foreEdge,drum,linen,page,pose,props,frames:{mirror:rooms[3].portraits,...rooms[4].portraits},
    visibleRooms:()=>rooms.flatMap(({wedge},i)=>wedge.visible?[i]:[])}
}
