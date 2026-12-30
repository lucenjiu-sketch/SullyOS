import * as T from 'three'
import {material,pi} from './geometry.js'
import {texture} from './finishes.js'

// The lounge owns these surfaces. Its deterministic grain never advances the
// sequence used by the flowers, stationery and other room.
let state=371
const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
function finish(name,base){
  base.name='lounge/'+name
  return base
}
function speckle(c,w,h,strength,weave=false){
  const pixels=c.getImageData(0,0,w,h)
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
    const bias=(random()-.5)*strength+(weave?((x%3===0?-6:2)+(y%4===0?-5:1)):0)
    for(let n=0;n<3;n++)pixels.data[i+n]+=bias
  }
  c.putImageData(pixels,0,0)
}
function scatter(c,x,y,w,h,color,angle=0){
  c.save()
  c.translate(x,y);c.rotate(angle);c.scale(w,h)
  const g=c.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(-1,-1,2,2)
  c.restore()
}
function line(c,path,color,width){
  c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path))
}
function embroidery(c,x,y,r,light){
  c.save()
  c.translate(x,y);c.scale(r,r)
  for(let k=0;k<6;k++){
    c.rotate(pi/3)
    line(c,'M0 0 Q-.3 -.36 0 -.8 Q.3 -.36 0 0',light?'#ffd9a7aa':'#b67c4499',.043)
    line(c,'M0 -.28 Q.19 -.54 .34 -.53 Q.57 -.5 .43 -.36 Q.29 -.33 .36 -.44',light?'#ffe1bfa8':'#af6d4999',.039)
  }
  c.restore()
}
function piping(c,w,h,inset,light){
  c.beginPath()
  c.roundRect(inset,inset,w-2*inset,h-2*inset,Math.min(w,h)*.17)
  c.lineWidth=6;c.strokeStyle='#58221570';c.stroke()
  c.lineWidth=3.2;c.strokeStyle=light?'#ffe1be':'#e3aa87';c.stroke()
  c.setLineDash([3,4]);c.lineWidth=1.5;c.strokeStyle='#965535';c.stroke()
  c.setLineDash([])
}
const arcLength=(size,r)=>size-2*r+pi*r*.5
function upholstery(kind,base){
  const back=kind==='back',pillow=kind==='pillow',seat=kind==='seat'
  const W=back?448:256,H=256
  // Colour and relief use the same UV positions as the existing button meshes.
  // RoundedBoxGeometry measures UV lengths around the radiused edges.
  const tufts=[]
  if(back)for(let a=-3;a<=3;a++)for(let b=0;b<3;b++){
    const x=a*.29+(b%2)*.12,y=1.36+b*.30-1.49
    tufts.push([W*(.5+x/arcLength(2.57,.19)),H*(.5-y/arcLength(1.53,.19))])
  }
  const draw=relief=>texture(W,H,(c,w,h)=>{
    c.fillStyle=relief?'#bfbfbf':base
    c.fillRect(0,0,w,h)
    if(!relief){
      for(let j=0;j<140;j++)scatter(c,random()*w,random()*h,5+random()*38,2+random()*7,
        j%2?'#732c2416':'#fff5d922',-.8)
      if(pillow){
        embroidery(c,w/2,h/2,w*.48,base==='#d97991')
        for(const dx of [-1,1])for(const dy of [-1,1])embroidery(c,w/2+dx*71,h/2+dy*71,25,true)
      }
    }
    for(const [x,y] of tufts){
      scatter(c,x,y,33,32,relief?'#111111':'#641732bf')
      for(const s of [-1,1]){
        scatter(c,x,y,36,3,relief?'#171717df':'#602b2282',s*.82)
        scatter(c,x,y+4,30,3,relief?'#ffffff7f':'#fff0d68a',s*.82)
      }
      scatter(c,x,y+6,9,4,relief?'#ececec':'#ffe4c8b5')
    }
    if(!back){
      for(let i=0;i<45;i++){
        const x=(i*71)%w,y=i%2?h*.92:h*.08,angle=pi*.5+.42*Math.sin(i*4)
        scatter(c,x,y,15+i%23,2,relief?'#535353':'#69282258',angle)
        scatter(c,x+3,y,13+i%23,1.7,relief?'#ebebeb':'#ffefcc70',angle)
      }
    }
    if(!relief){
      const shade=c.createLinearGradient(0,0,0,h)
      shade.addColorStop(0,'#54201c66');shade.addColorStop(.16,'#ffdce646')
      shade.addColorStop(.39,'#ffedd911');shade.addColorStop(.78,back?'#561a3580':'#6f2d2312')
      shade.addColorStop(1,'#542338ac')
      c.fillStyle=shade;c.fillRect(0,0,w,h)
      if(back)for(const dx of [-1,1])scatter(c,w/2+dx*128,h*.65,102,105,'#54142cc6')
      if(seat)for(const dx of [0,w])scatter(c,dx,h*.55,32,h,'#651f39a8')
      if(pillow)piping(c,w,h,28,true)
      if(seat){
        for(const y of [h*.27,h*.73]){
          line(c,'M0 '+y+'h256','#57252180',5)
          line(c,'M0 '+(y-2)+'h256','#ffd9b6',2.8)
        }
      }
    }
    speckle(c,w,h,relief?33:29,true)
  })
  const relief=draw(true)
  relief.colorSpace=T.NoColorSpace
  return finish('fabric',new T.MeshPhysicalMaterial({
    map:draw(false),bumpMap:relief,bumpScale:back?.049:.021,
    roughness:.97,roughnessMap:relief,sheen:.44,sheenColor:0xffdbea,
    sheenRoughness:.83,specularIntensity:.16
  }))
}

function timber(){
  const map=texture(384,128,(c,w,h)=>{
    c.fillStyle='#f9e9d7';c.fillRect(0,0,w,h)
    for(let i=0;i<180;i++){
      const y=random()*h,t=5+random()*9
      line(c,'M0 '+y+' q100 '+t+' 191 0 t193 0',i%3?'#a5653c16':'#fff6d858',random()*1.75)
    }
    for(const y of [4,12,h-12,h-4])line(c,'M0 '+y+'h384','#99553096',2)
    speckle(c,w,h,14)
  })
  return finish('wood',material('white',{map,roughness:.62,metalness:.035}))
}
function apron(){
  // Continuous relief band running around the oval rather than over its lid.
  const map=texture(768,96,(c,w,h)=>{
    c.fillStyle='#f0dcca';c.fillRect(0,0,w,h)
    for(let i=0;i<8;i++){
      c.save()
      c.translate(i*96,48)
      for(const sign of [-1,1]){
        c.save()
        c.scale(sign,1)
        const scroll='M0 0 Q25 32 45 4 Q52 -14 35 -14 C19 -11 30 8 35 -1'
        line(c,scroll,'#a56638',7)
        c.translate(0,-3);line(c,scroll,'#fff2ca',5)
        c.restore()
      }
      embroidery(c,0,0,37,false)
      c.restore()
    }
    for(const y of [6,88])line(c,'M0 '+y+'h768','#b3864b',7)
    speckle(c,w,h,16)
  })
  return finish('wood',material('white',{map,roughness:.59}))
}
function inlay(){
  const map=texture(384,384,(c,w,h)=>{
    const g=c.createRadialGradient(192,176,18,192,192,204)
    g.addColorStop(0,'#fff9f0');g.addColorStop(.8,'#f3e8dc');g.addColorStop(1,'#bd8860')
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let i=0;i<70;i++){
      const y=random()*h
      line(c,'M0 '+y+' q86 23 162 -2 t222 0',i%2?'#9e58370e':'#fffaee4f',random()*2)
    }
    for(let i=0;i<28;i++){
      const a=i*pi/14
      embroidery(c,192+Math.sin(a)*166,192+Math.cos(a)*166,14,false)
    }
    for(const r of [151,179,184]){
      c.beginPath();c.arc(192,192,r,0,pi*2);c.strokeStyle='#b78252';c.lineWidth=2;c.stroke()
    }
    // The saucers and vase remain fixed on the tabletop, including during closing.
    for(const [x,z] of [[-.63,.12],[.05,.12],[.61,-.09]]){
      const u=192*(1+x/1.14),v=192*(1+z/(1.14*.49))
      scatter(c,u-13,v+3,68,108,'#81422bd2')
      scatter(c,u,v,48,87,'#562014c9')
    }
    speckle(c,w,h,14)
  })
  return finish('wood',material('white',{map,roughness:.48}))
}
function metal(){
  const map=texture(256,96,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    ;['#94613c','#f4d297','#c38a50','#ffe5ad','#966338'].forEach((v,i)=>g.addColorStop(i/4,v))
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let i=0;i<12;i++)embroidery(c,i*w/12,48,14,true)
    speckle(c,w,h,23)
  })
  return finish('gilt',material('white',{map,roughness:.29,metalness:.68}))
}
function china(){
  const map=texture(256,128,(c,w,h)=>{
    c.fillStyle='#fffcf9';c.fillRect(0,0,w,h)
    c.fillStyle='#b47940';c.fillRect(0,0,w,8);c.fillRect(0,h-14,w,6)
    for(let i=0;i<6;i++){
      const x=i*w/6
      embroidery(c,x,61,24,false)
      scatter(c,x,61,15,22,'#aa3740')
    }
  })
  return finish('china',material('white',{map,roughness:.32}))
}

export function loungeFinishes(){
  return {
    back:upholstery('back','#e18a9f'),seat:upholstery('seat','#ec9fb1'),
    bolster:upholstery('arm','#e892a7'),
    pillows:[upholstery('pillow','#d97991'),upholstery('pillow','#ffebdf')],
    button:finish('fabric',material('#96445e',{roughness:.94})),
    wood:timber(),apron:apron(),gilt:metal(),top:inlay(),china:china()
  }
}
