import * as T from 'three'
import one from '../art/1.webp'
import two from '../art/2.webp'
import three from '../art/3.webp'
import rose from '../art/sprig-1.webp'
import bird from '../art/sprig-2.webp'
import tea from '../art/sprig-3.webp'
const prints=[one,two,three],cuttings=[rose,bird,tea]

export function albumSheets(desk,reduce,invalidate,button,signal){
  const names=['蔷薇之约','窗台来客','炉边茶点']

  const loader=new T.TextureLoader()
  const read=url=>{
    const map=loader.load(url,invalidate,undefined,error=>console.warn('[藏书室] 手稿加载失败',error))
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    return map
  }
  const sheets=prints.map(read), flowers=cuttings.map(read)
  const w=7.58,h=w*558/940
  function mount(width,height,map){
    const material=new T.MeshStandardMaterial({map,roughness:.98,alphaTest:.46})
    const sheet=new T.Mesh(new T.PlaneGeometry(width,height),material)
    sheet.rotation.x=-Math.PI/2
    desk.add(sheet)
    return sheet
  }
  const face=mount(w,h,sheets[0]),under=mount(w,h,sheets[1])
  const sprig=mount(2.17,2.387,flowers[0])
  sprig.position.set(3.5,-.586,8.02)
  sprig.rotation.z=2.02

  // Paper thickness is below the shadow map's resolution. Keep the ambient
  // contact on the table plane and move it with each physical sheet.
  const canvas=document.createElement('canvas')
  canvas.width=400;canvas.height=244
  const ctx=canvas.getContext('2d')
  ctx.shadowColor='#000';ctx.shadowBlur=6
  ctx.fillRect(10,10,380,224)
  const blur=new T.CanvasTexture(canvas)
  function contact(parent,width,height,map,opacity){
    const shade=new T.Mesh(new T.PlaneGeometry(width,height),
      new T.MeshBasicMaterial({color:0x27152a,transparent:true,map,opacity,depthWrite:false}))
    shade.position.set(.026,-.043,-.005)
    parent.add(shade)
    return shade
  }
  contact(under,w*400/380,h*244/224,blur,.45)
  contact(face,w*400/380,h*244/224,blur,.52)
  const edge=contact(sprig,2.17,2.387,flowers[0],.38)

  let index=0,start=null
  function rest(){
    face.material.map=sheets[index]
    under.material.map=sheets[(index+1)%3]
    sprig.material.map=edge.material.map=flowers[index]
    face.position.set(-.09,-.574,-1.52)
    face.rotation.z=.050
    under.position.set(.13,-.589,-1.12)
    under.rotation.z=-.066
    button.setAttribute('aria-label',names[index]+'，换下一张手稿')
    button.dataset.plate=String(index+1)
  }
  rest()
  button.onclick=()=>{
    if(start!==null)return
    start=performance.now()
    function animate(now){
      if(signal.aborted)return
      const a=reduce.matches?1:T.MathUtils.clamp((now-start)/570,0,1)
      const move=T.MathUtils.smoothstep(a,0,.93)
      face.position.x=-.09-9.2*move
      face.position.z=-1.52-.68*Math.sin(move*Math.PI)
      face.rotation.z=.05+.069*Math.sin(move*Math.PI)
      const settle=T.MathUtils.smoothstep(a,.23,1)
      under.rotation.z=-.066+.116*settle
      under.position.set(.13-.22*settle,-.589+.015*settle,-1.12-.40*settle)
      if(a>=1){
        index=(index+1)%3
        rest()
        start=null
      }else requestAnimationFrame(animate)
      invalidate()
    }
    requestAnimationFrame(animate)
  }
  return (aperture,reading,project,place)=>{
    button.hidden=aperture!==0||reading
    if(button.hidden)return
    const [left,top]=project(desk,-3.7,-.58,-3.49)
    const [right,bottom]=project(desk,3.7,-.58,-.24)
    place(button,left,top,right-left,bottom-top)
  }
}
