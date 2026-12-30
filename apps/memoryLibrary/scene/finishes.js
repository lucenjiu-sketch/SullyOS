import * as T from 'three'
import {pi,material,plane,group,ball,box,cyl,gold,cream,pink,wine,mesh} from './geometry.js'

import {foilDie,leatherFinish} from './bookFinish.js'

// All surfaces are made locally, in object space. No scene captures or cutouts.
// Roll off the brightest reflected light in linear space before sRGB output.
// Leave the midtones, unlit portrait and the user's photos alone.
export const highlightRollOff=`
  vec3 excess=max(outgoingLight-.79,vec3(0.));
  outgoingLight-=excess*excess/(excess+.21);
`
let seed=417
// Extra rooms use their own sequences. Original furniture and desk roses
// retain their deterministic embroidery and petal placement.
export function roomSequence(start,make){
  const previous=seed
  seed=start
  try{return make()}finally{seed=previous}
}
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
export function texture(w,h,paint){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  paint(el.getContext('2d'),w,h)
  const t=new T.CanvasTexture(el)
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=4
  return t
}
export function lightStudio(world){
  const t=texture(512,256,(c,w,h)=>{
    const sky=c.createLinearGradient(0,0,0,h)
    ;['#f5faff','#d6e8ff','#7d858b','#322a30','#e4d5cb'].forEach((v,i)=>sky.addColorStop(i/4,v))
    c.fillStyle=sky;c.fillRect(0,0,w,h)
    for(let x of [10,18,67,144,196,229,324,338,424,460]){
      c.fillStyle=x%3?'#fffefa':'#231e29'
      c.fillRect(x,45,5+x%25,117)
    }
  })
  t.mapping=T.EquirectangularReflectionMapping
  world.environment=t
  world.environmentIntensity=.46
}
function fill(c,col,x,y,a,b=a,r=0){
  c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,r,0,pi*2);c.fill()
}
function grain(c,w,h,amount){
  const im=c.getImageData(0,0,w,h)
  for(let i=0;i<im.data.length;i+=4){
    const n=(rnd()-.5)*amount
    for(let j=0;j<3;j++)im.data[i+j]+=n
  }
  c.putImageData(im,0,0)
}
function damask(c,w,h,ink,size){
  c.save()
  c.scale(size,size)
  for(let j=-1;j<=h/size+1;j++)for(let i=-1;i<=w/size+1;i++){
    c.save();c.translate(i+(j%2)/2,j)
    for(const sign of [-1,1]){
      c.save();c.scale(sign,1)
      c.strokeStyle=ink;c.lineWidth=.012
      c.beginPath();c.moveTo(0,.44);c.bezierCurveTo(.09,.24,.5,.12,.29,-.12)
      c.bezierCurveTo(.15,-.23,.12,-.03,.24,-.06);c.stroke()
      for(let k=0;k<5;k++){
        fill(c,ink,.067+.024*k,.23-k*.1,.025,.084,.95)
        fill(c,ink,.29+.024*k,.19-k*.08,.017,.066,.73)
      }
      c.restore()
    }
    fill(c,ink,0,-.18,.04,.16)
    fill(c,ink,0,.03,.026)
    c.restore()
  }
  c.restore()
}
export function woven(color,ink,n){
  const map=texture(512,512,(c,w,h)=>{
    c.fillStyle=color;c.fillRect(0,0,w,h)
    damask(c,w,h,ink,512/n)
    grain(c,w,h,18)
  })
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}
// Low-contrast jacquard. The repeat also runs under the magnifying glass.
const cloth=texture(512,512,(c,w,h)=>{
  c.fillStyle='#a2c4e7';c.fillRect(0,0,w,h)
  const vine=new Path2D('M0 -128 C7 -75 116 -80 116 -6 C116 52 28 62 33 11 C36 -14 77 -19 73 7 C71 20 52 20 56 8 M0 128 C7 68 99 79 95 23')
  const spray=new Path2D('M3 79 Q0 47 19 22 Q18 53 3 79 M5 72 Q29 31 52 54 Q26 53 5 72 M19 -63 Q41 -65 73 -41 Q34 -36 19 -63 M78 -33 Q111 -39 104 -5 Q94 -26 78 -33')
  for(let y=0;y<=512;y+=128)for(let x=(y%256?-128:0);x<=512;x+=256){
    c.save();c.translate(x,y)
    c.lineWidth=3.5;c.strokeStyle='#fffffe42';c.fillStyle='#f5faff40'
    for(const s of [-1,1]){
      c.save();c.scale(s,1);c.stroke(vine);c.fill(spray)
      for(let k=0;k<5;k++)fill(c,c.fillStyle,8+k*5,-90+k*8,3,8,-.26)
      c.restore()
    }
    for(let i=0;i<8;i++){
      c.rotate(pi/4)
      fill(c,c.fillStyle,0,-18,5,11)
    }
    fill(c,'#fffefe50',0,0,5)
    c.restore()
  }
  for(let i=0;i<512;i+=4){
    c.fillStyle='#293c681f';c.fillRect(0,i,w,1)
    c.fillStyle='#f8fcff21';c.fillRect(i,0,1,h)
  }
  grain(c,w,h,30)
})
cloth.wrapS=cloth.wrapT=T.RepeatWrapping
cloth.repeat.set(24,24)
export const silk=material('white',{map:cloth,roughness:.82})
export const brocade=material('white',{map:woven('#ce778b','#ffdcca71',5)})
export const plaster=material('white',{map:woven('#f8e8e5','#bd7b7e34',8)})
export const leaf=material('#c1a174',{metalness:.72,roughness:.27})
export const brass=material('#ffd078',{metalness:.79,roughness:.21})
export const pearl=material('#fffbfa',{metalness:.085,roughness:.245})
export const lamp=new T.MeshBasicMaterial({color:0xfff5ce})
export const pageEdge=material('white',{map:texture(256,512,(c,w,h)=>{
  for(let j=0;j<h;j++){
    c.fillStyle='hsl(35 38% '+(72+rnd()*16+3*Math.sin(j*.1))+'%)'
    c.fillRect(0,j,w,1)
  }
})})
function rosette(c,x,y,r){
  c.save();c.translate(x,y);c.rotate(rnd()*pi)
  for(let i=0;i<22;i++){
    const a=r*(1-i*.041)
    c.rotate(2.4)
    const petal=c.createLinearGradient(0,-a,0,a*.06)
    petal.addColorStop(0,'#fff6eb');petal.addColorStop(.3,'#ee92a0');petal.addColorStop(1,'#a33454')
    fill(c,petal,0,-a*.58,a*.63,a*.43,.17)
  }
  c.restore()
}
function gild(c,x,y,sx,sy){
  c.save();c.translate(x,y);c.scale(sx,sy)
  for(let j=0;j<2;j++){
    c.strokeStyle=j?'#ffdfa0':'#b47444';c.lineWidth=j?2:5
    c.beginPath();c.moveTo(0,280);c.bezierCurveTo(4,135,7,104,106,83)
    c.bezierCurveTo(215,42,96,-7,95,50);c.bezierCurveTo(96,86,154,49,120,44);c.stroke()
    c.beginPath();c.moveTo(0,140);c.quadraticCurveTo(8,0,276,0);c.stroke()
  }
  for(let j=0;j<12;j++){
    const a=j*.124
    fill(c,j%2?'#c8925f':'#dbb276',155-146*Math.cos(a),145-140*Math.sin(a),9,29,a-.6)
  }
  for(const [x,y,r] of [[49,48,48],[102,23,25],[25,109,28],[16,160,14],[178,13,15]])rosette(c,x,y,r)
  c.restore()
}
export const labels=['客厅','卧室','书房','用户房间','自我房间','阁楼','窗台']
export const counts=labels.map(()=> '0')
export function stationary(cover=false,paper,names=labels,totals=counts){
  const map=texture(1536,1228,(c,w,h)=>{
    c.scale(w/1280,h/1024);w=1280;h=1024
    if(cover){
      foilDie(c,rnd)
      // Jump past the original 1536 x 1228 grain draws in one LCG step.
      // Keep the approved petal rotations without painting noise into gold.
      seed=(Math.imul(seed,2445352961)+1380771840)>>>0
      return
    }
    const g=c.createRadialGradient(630,450,160,630,450,740)
    g.addColorStop(0,'#fffcf6')
    g.addColorStop(.8,'#faf0e7')
    g.addColorStop(1,'#c9a489')
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(const d of [21,30,39,68]){
      c.strokeStyle=d===39?'#fff3c3':'#ce9560';c.lineWidth=d===30?5:2
      c.beginPath();c.roundRect(d,d,w-2*d,h-2*d,45);c.stroke()
    }
    for(const s of [-1,1])for(const t of [-1,1])gild(c,s===1?48:w-48,t===1?48:h-48,s,t)
    // Save the unprinted stationery before the directory receives ink.
    if(paper)paper.blank.value=texture(1024,820,(ctx,w,h)=>ctx.drawImage(c.canvas,0,0,w,h))
    for(let j=-4;j<=4;j++)fill(c,'#b88050',640+j*25,922,6,12,j*.25)
    grain(c,c.canvas.width,c.canvas.height,14)
    // Cache only the ink area in canvas pixels, excluding the border and footer.
    const base=c.getImageData(240,160,1090,920)
    if(paper)paper.reprint=(titles,values)=>{
      c.putImageData(base,240,160)
      print(titles,values)
    }
    function print(names,totals){
      for(let i=0;i<7;i++){
        const y=219+i*105
        c.fillStyle=i===0||i===3?'#461728':'#67414a'
        c.textAlign='left';c.font='600 64px "Songti SC",SimSun,serif'
        c.fillText(names[i],236,y+20,550)
        const start=255+Math.min(550,c.measureText(names[i]).width)
        c.textAlign='right';c.font='60px Georgia,serif'
        c.fillText(totals[i],1063,y+20)
        const end=1036-c.measureText(totals[i]).width
        for(let x=start;x<end;x+=16)fill(c,'#915552',x,y+6,2.3)
      }
    }
    print(names,totals)
  })
  return cover?leatherFinish(map):material('white',{map,roughness:.83})
}
const shade=texture(128,128,c=>{
  const g=c.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'#fff');g.addColorStop(.53,'#ffffff9c');g.addColorStop(1,'#ffffff00')
  c.fillStyle=g;c.fillRect(0,0,128,128)
})
const tint=new Map()
export function glow(p,x,y,z,w,h,col='#ffbb61',alpha=.48,flat=false){
  const k=col+alpha
  if(!tint.has(k))tint.set(k,new T.MeshBasicMaterial({map:shade,color:col,transparent:true,opacity:alpha,depthWrite:false}))
  const m=plane(p,tint.get(k),x,y,z,w,h,flat);m.receiveShadow=false;return m
}
export function contact(p,x,y,z,w,h,a=.5){return glow(p,x,y,z,w,h,'#321929',a,true)}
// A rose is one mesh of cupped petals. Vertex colours darken each fold
// towards the stem and leave a bright, slightly wavy lip facing the light.
const petalFinish=material('white',{vertexColors:true,side:T.DoubleSide,roughness:.76})
export function rose(p,x,y,z,r,variant=0){
  const pos=[],colors=[],faces=[]
  const base=new T.Color(variant?'#a01f47':'#cd3b56')
  const tip=new T.Color(variant?'#ff97a9':'#ffe5de')
  for(let j=0;j<16;j++){
    const layer=j/15,angle=2.398*j,offset=pos.length/3
    for(let v=0;v<=3;v++)for(let u=0;u<=6;u++){
      const t=v/3,f=u/3-1,d=1-f*f
      const a=angle+f*(1.5-.55*layer)+.19*t
      const radius=r*(.045+.2*layer+(.1+.63*layer)*t*(.58+.42*d))
      const h=r*(.06+t*(.84-.49*layer)*(.58+.42*d)+.052*Math.sin(5*f+j)*t*t)
      pos.push(radius*Math.cos(a),radius*Math.sin(a),h)
      const c=base.clone().lerp(tip,(.19+.72*layer)*t*t+.055*d)
      colors.push(c.r,c.g,c.b)
      if(v<3&&u<6){const k=offset+v*7+u;faces.push(k,k+7,k+1,k+1,k+7,k+8)}
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(faces);geo.computeVertexNormals()
  const flower=mesh(p,geo,petalFinish,x,y,z)
  flower.rotation.z=rnd()*pi
  flower.castShadow=false
  return flower
}
export function bouquet(p,x,y,z,r){
  const g=group(p,x,y,z)
  for(let j=0;j<20;j++){
    const a=j*2.4,d=r*Math.sqrt(j/18)
    const b=ball(g,j%2?'#517965':'#92ad7e',Math.cos(a)*d,Math.sin(a)*d*.83,-d*.24,r*.16,r*.364,r*.065,10)
    b.rotation.z=a+pi/2
  }
  for(let j=0;j<12;j++){
    const a=j*2.4,d=r*Math.sqrt(j/15)
    rose(g,d*Math.cos(a),d*Math.sin(a)*.79,(r-d)*.78,r*(.295+rnd()*.176),j%3===1)
  }
  return g
}
export const parquet=material('white',{map:texture(512,512,(c,w,h)=>{
  for(let i=0;i<12;i++)for(let j=-1;j<5;j++){
    const x=(j+i%2*.5)*128,y=i*h/12
    c.fillStyle=['#ad795b','#c69674','#c18d69','#d4a381'][Math.floor(rnd()*4)]
    c.fillRect(x,y,128,h/12)
    c.strokeStyle='#78462988';c.strokeRect(x,y,128,h/12)
    c.fillStyle='#8b512622'
    for(let n=0;n<46;n++)c.fillRect(x+rnd()*68,y+rnd()*h/12,rnd()*56,1)
  }
  grain(c,w,h,11)
})})
parquet.map.wrapS=parquet.map.wrapT=T.RepeatWrapping
parquet.map.repeat.set(.17,.19)
export const view=new T.MeshBasicMaterial({map:texture(512,1024,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#94c9ee');g.addColorStop(.5,'#fffef2');g.addColorStop(1,'#87b296')
  c.fillStyle=g;c.fillRect(0,0,w,h)
  for(let j=0;j<2400;j++){
    const x=rnd()*w,y=rnd()*h
    if(y<810-x*.45&&x>130&&x<430&&y>160)continue
    fill(c,['#ffaab866','#fffdeaae','#71b38074','#fffdf89a','#ed889690'][j%5],x,y,2+rnd()*25)
  }
})})
export const portraitArt=texture(512,590,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,w,h)
  ;['#716860','#baa599','#ffe9cd','#ad9988','#e6d9c8'].forEach((v,i)=>g.addColorStop(i/4,v))
  c.fillStyle=g;c.fillRect(0,0,w,h)
  fill(c,'#785145',304,215,108,153,-.26)
  fill(c,'#5e4039',391,220,60,76)
  c.fillStyle='#f2c39e'
  const shape=new Path2D('M224 148 Q191 172 194 210 L173 245 L191 249 Q196 268 191 276 Q193 305 233 308 Q275 322 209 387 L352 372 Q295 310 326 262 Q355 192 224 148')
  c.fill(shape)
  fill(c,'#614138',290,153,98,65,.59)
  fill(c,'#6e483b',242,138,64,43,-.77)
  fill(c,'#6d4b3b',213,218,13,3,.2)
  fill(c,'#b97161',199,270,8,3)
  fill(c,'#fce1bb',294,251,6,12)
  fill(c,'#a44f50',271,551,202,186)
  for(let i=-8;i<=8;i++)fill(c,'#fff1d8',260+i*12,413-i*i*.8,7)
  for(let i=0;i<5;i++)rosette(c,322+i*19,124+i*20,17)
  grain(c,w,h,22)
})
