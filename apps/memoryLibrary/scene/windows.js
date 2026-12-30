import * as T from 'three'
import {group,box,ball,pipe,ring,mesh,pi,ivory,cream,gold} from './geometry.js'
import {texture,brass,pearl,glow} from './finishes.js'

// Unlit scenery sits behind the sash. The opening, leadwork, mullions,
// raised mouldings and ledge are separately modelled in the room.
function prospect(garden){
  const map=texture(384,720,(c,w,h)=>{
    let state=414
    const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
    const sky=c.createLinearGradient(0,0,0,h)
    const stops=garden?['#939bde','#bddaf6','#fff5ed','#fae0ee','#929db6']:['#8dc4d8','#b8dbe1','#fff6cb','#f4c783','#658f79']
    stops.forEach((color,i)=>sky.addColorStop(i*.25,color))
    c.fillStyle=sky;c.fillRect(0,0,w,h)
    function spot(color,x,y,rx,ry=rx){
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*pi);c.fill()
    }
    const sx=garden?259:105,sy=garden?277:366
    const glow=c.createRadialGradient(sx,sy,14,sx,sy,161)
    glow.addColorStop(0,'#fffedbbf');glow.addColorStop(1,'#fffefd00')
    c.fillStyle=glow;c.fillRect(0,0,w,h)
    spot('#fffef4',sx,sy,35)
    for(let i=0;i<29;i++)spot('#fffdfc37',rand()*w,190+rand()*215,rand()*88+21,rand()*13+2)
    for(let k=0;k<4;k++){
      c.fillStyle=(garden?['#c3bfd9','#afb5cf','#919fb7','#708c94']:['#c4c9ae','#93b09e','#699484','#41685b'])[k]
      c.beginPath();c.moveTo(0,h)
      for(let x=0;x<=w;x++)c.lineTo(x,476+58*k+41*Math.sin(x*.011+2*k)+12*Math.cos(x*.024+k))
      c.lineTo(w,h);c.fill()
    }
    if(garden){
      // Clusters of wisteria trail down from the curved upper corners.
      for(const sign of [-1,1])for(let j=0;j<10;j++){
        const x=sign<0?rand()*129:w-rand()*129
        const length=185+rand()*230-Math.min(x,w-x)*.78
        for(let i=0;i<31;i++){
          const t=i/30
          spot(['#7c76b5b8','#a08adcca','#ecd6ffbb','#fff6ffb8'][i%4],x+Math.sin(i*4)*21*(1-t),76+t*length,16-11*t,19-9*t)
        }
      }
      for(let i=0;i<500;i++){
        const x=rand()*w
        spot(['#819986','#eacaf4','#99b7a0','#fff4f3','#ccb1e1'][i%5],x,680+rand()*100-125*Math.abs(Math.cos(x*.008)),5+rand()*15)
      }
    }else{
      for(const [x,y,s] of [[38,613,109],[73,611,66],[326,584,118],[360,589,93],[284,595,75]]){
        spot('#41695d',x,y,4,s)
        spot('#486f5d',x,y-s*.36,16,s)
        spot('#68866a',x-6,y-s*.52,8,s*.74)
      }
      for(let i=0;i<170;i++)spot(['#254f43','#608060','#839966','#9cab73'][i%4],rand()*w,682+rand()*71,8+rand()*26)
    }
  })
  return new T.MeshBasicMaterial({map})
}
function glazing(g,shape,bottom,top,garden){
  const geo=new T.ShapeGeometry(shape,32)
  const {position,uv}=geo.attributes
  for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/1.92+.5,(position.getY(i)-bottom)/(top-bottom))
  mesh(g,geo,prospect(garden),0,0,.082).castShadow=false
}
function arch(g,c,r,y,z,width,ry=r){
  const path=Array.from({length:25},(_,i)=>[r*Math.cos(pi*i/24),y+ry*Math.sin(pi*i/24),z])
  pipe(g,c,path,width,32)
}
export function gardenWindow(p){
  const g=group(p,2.55,0,0)
  const bottom=1.22,spring=3.72
  const shape=new T.Shape()
  shape.moveTo(-.96,bottom);shape.lineTo(.96,bottom);shape.lineTo(.96,spring)
  shape.absarc(0,spring,.96,0,pi,false)
  shape.closePath()
  glazing(g,shape,bottom,4.68,true)
  for(const [radius,m,z,r] of [[1.043,ivory,.169,.093],[1.135,brass,.169,.02],[.938,brass,.22,.024],[.889,cream,.178,.024]]){
    arch(g,m,radius,spring,z,r)
    for(const s of [-1,1])box(g,m,radius*s,2.47,z,2*r,2.52,2*r,r*.32)
  }
  // Straight diamond lead, clipped to the rectangular part of the arch.
  for(const sign of [-1,1])for(let k=-3;k<=3;k++){
    const centre=2.47+k*.976
    const a=Math.max(bottom,centre-1.44),b=Math.min(spring,centre+1.44)
    if(a>=b)continue
    pipe(g,ivory,[[sign*(a-centre)/1.5,a,.176],[sign*(b-centre)/1.5,b,.176]],.014,2)
  }
  for(let k=-2;k<=2;k++)for(let i=-2;i<=2;i++){
    if((k+i)%2===0)ball(g,brass,i*.3253,2.47+k*.488,.185,.034,.047,.032,7)
  }
  box(g,cream,0,spring,.193,1.88,.052,.066)
  for(const sign of [-1,1]){
    pipe(g,cream,[[sign*.83,spring,.2],[sign*.61,3.94,.2],[sign*.47,4.213,.2],[0,4.565,.2]],.03,16)
    pipe(g,brass,[[sign*.61,spring,.211],[sign*.48,3.984,.211],[sign*.31,4.02,.211]],.015,10)
  }
  for(let i=0;i<6;i++){
    const a=pi*i/3
    ring(g,ivory,.178*Math.sin(a),4.071+.178*Math.cos(a),.211,.114,.026,false,18)
  }
  ball(g,brass,0,4.07,.24,.102,.102,.054)
  ball(g,pearl,0,4.07,.284,.064)
  for(const [y,w,d,m] of [[1.057,2.11,.23,ivory],[1.128,2.25,.3,brass],[1.194,2.35,.356,cream]]){
    box(g,m,0,y,d/2+.06,w,.074,d,.022)
  }
  glow(g,0,2.489,.294,2.37,3.55,'#fffaf4',.1)
}
export function libraryWindow(p){
  const g=group(p,-2.55,0,0)
  const wood='#613723',ridge='#975f39'
  const shape=new T.Shape()
  shape.moveTo(-.96,1.27);shape.lineTo(.96,1.27);shape.lineTo(.96,4.79);shape.lineTo(-.96,4.79);shape.closePath()
  glazing(g,shape,1.27,4.79,false)
  for(const s of [-1,1]){
    box(g,wood,s*1.005,2.976,.157,.138,3.78,.191,.023)
    box(g,brass,s*.979,2.976,.255,.021,3.72,.028)
    box(g,ridge,s*1.059,2.976,.251,.048,3.72,.058,.02)
  }
  for(const [y,h] of [[1.237,.107],[2.54,.062],[3.805,.116],[4.815,.14]]){
    box(g,wood,0,y,.168,2.077,h,.133,.018)
    box(g,brass,0,y+h*.41,.235,2.04,.014,.02)
  }
  box(g,wood,0,2.54,.185,.083,2.55,.161,.015)
  box(g,brass,0,2.54,.269,.015,2.55,.015)
  for(const s of [-1,1])ball(g,brass,s*.074,2.12,.287,.035,.092,.052)
  for(const r of [.29,.836])arch(g,wood,r,3.865,.195,.032)
  for(let j=1;j<8;j++){
    const a=pi*j/8
    pipe(g,brass,[[.29*Math.cos(a),3.865+.29*Math.sin(a),.189],[.84*Math.cos(a),3.865+.84*Math.sin(a),.189]],.022,2)
  }
  for(const y of [1.131,4.932]){
    box(g,wood,0,y,.229,2.232,.114,.389,.034)
    box(g,brass,0,y,.423,2.194,.023,.021)
  }
  box(g,wood,0,.58,.132,2.18,1.051,.19)
  for(const s of [-1,1]){
    box(g,ridge,s*.53,.593,.236,.876,.791,.061,.019)
    box(g,wood,s*.53,.59,.257,.771,.688,.046,.016)
  }
  glow(g,0,2.6,.29,2.3,3.13,'#ffeebd',.114)
}
