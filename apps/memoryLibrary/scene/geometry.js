import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

export const pi=Math.PI
export const clamp=t=>Math.min(1,Math.max(0,t))
export const ease=t=>(t=clamp(t),t*t*(3-2*t))
export const ivory='#f9f1ea',gold='#d69b49',cream='#fffcf5',pink='#e58fa3',wine='#873445',dark='#492733'
const palette=new Map()
export function material(c,options={}){
  return new T.MeshStandardMaterial({color:c,roughness:.68,...options})
}
export function mat(c){
  if(c.isMaterial)return c
  if(!palette.has(c))palette.set(c,material(c,c===gold?{metalness:.72,roughness:.24}:{}))
  return palette.get(c)
}
export function group(parent,x=0,y=0,z=0){
  const obj=new T.Group()
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}
export function mesh(p,geo,c,x=0,y=0,z=0){
  const m=new T.Mesh(geo,mat(c))
  m.position.set(x,y,z)
  m.castShadow=m.receiveShadow=!m.material.transparent
  p.add(m)
  return m
}
export function box(p,c,x,y,z,w,h,d,r=0){
  return mesh(p,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),c,x,y,z)
}
export function ball(p,c,x,y,z,a,b=a,d=a,n=12){
  const m=mesh(p,new T.SphereGeometry(1,n,Math.max(3,Math.floor(n/2))),c,x,y,z)
  m.scale.set(a,b,d)
  return m
}
export function cyl(p,c,x,y,z,r,h,b=r,n=32){
  return mesh(p,new T.CylinderGeometry(r,b,h,n),c,x,y,z)
}
export function ring(p,c,x,y,z,r,t,flat=true,n=48){
  const m=mesh(p,new T.TorusGeometry(r,t,t<.03?5:7,n),c,x,y,z)
  if(flat)m.rotation.x=-pi/2
  return m
}
export function plane(p,c,x,y,z,w,h,flat=false){
  const m=mesh(p,new T.PlaneGeometry(w,h),c,x,y,z)
  if(flat)m.rotation.x=-pi/2
  m.castShadow=false
  return m
}
export function pipe(p,c,pts,r,steps=16){
  const path=new T.CatmullRomCurve3(pts.map(v=>new T.Vector3(...v)))
  return mesh(p,new T.TubeGeometry(path,steps,r,6),c)
}
// Merge only rigid siblings. Each moving part keeps its own local coordinates.
export function batch(p){
  p.updateWorldMatrix(true,true)
  const inv=p.matrixWorld.clone().invert(),sets=new Map()
  p.traverse(m=>{
    if(!m.isMesh||m.material.transparent||m.userData.live)return
    if(!sets.has(m.material))sets.set(m.material,[])
    sets.get(m.material).push(m)
  })
  for(const [material,items] of sets){
    if(items.length<2)continue
    const parts=items.map(m=>{
      const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()
      m.removeFromParent()
      return g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,m.matrixWorld))
    })
    const merged=mesh(p,mergeGeometries(parts),material)
    merged.castShadow=items.some(m=>m.castShadow)
    for(const item of items)item.geometry.dispose()
    for(const part of parts)part.dispose()
  }
}
