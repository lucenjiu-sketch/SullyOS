import * as T from 'three'
import {pi,group,mesh,box,ball,cyl,ring,pipe,material,cream,gold} from './geometry.js'
import {texture,woven,brass,contact,glow,pearl} from './finishes.js'

import {surface,edgeShade,tuft,seam,inlay} from './atelier.js'

function walnut(){
  const map=texture(384,256,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    ;['#552c21','#8f4f33','#af6b43','#7b432e','#52251e'].forEach((s,i)=>g.addColorStop(i/4,s))
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let i=0;i<310;i++){
      const y=i*.85,t=Math.sin(i*3.723)*3.5
      c.lineWidth=.45+Math.sin(i*11.4)**2
      c.strokeStyle=i%3?'#320e0b28':'#ffc89138'
      c.beginPath();c.moveTo(0,y);c.bezierCurveTo(94,y+8+t,203,y-12+t,384,y+4*t);c.stroke()
    }
  })
  return material('white',{map,roughness:.45})
}
function library(p,wood){
  const g=group(p,1.112,0,.112)
  const dark='#48251e',lining='#2b171b'
  const boards=['#78313e','#426766','#31524d','#ca9462','#98714b','#334159','#7f4932','#91616a']
  const foil=material('#f1ca84',{metalness:.41,roughness:.45})
  const spines=boards.map(color=>material('white',{map:texture(48,192,(c,w,h)=>{
    c.fillStyle=color;c.fillRect(0,0,w,h)
    const shade=c.createLinearGradient(0,0,w,0)
    for(const [a,b] of [[0,'#13030798'],[.29,'#fff0b631'],[.55,'#ffd5b306'],[1,'#170917a6']])shade.addColorStop(a,b)
    c.fillStyle=shade;c.fillRect(0,0,w,h)
    c.fillStyle='#ffe3ab9a'
    for(const y of [17,39,102,108,157,171])c.fillRect(7,y,w-14,2)
    c.strokeStyle='#ffc98288';c.lineWidth=1.8;c.strokeRect(7,49,w-14,36)
  }),roughness:.48}))
  box(g,lining,0,2.46,.022,4.68,4.9,.12)
  for(const y of [.125,1.14,2.051,2.974,3.896,4.82]){
    box(g,wood,0,y,.316,4.72,.13,.57,.027)
    box(g,brass,0,y+.039,.608,4.7,.018,.018)
  }
  for(const x of [-2.294,-.818,.818,2.294]){
    box(g,wood,x,2.47,.38,.135,4.75,.53,.036)
    for(const dx of [-.043,.043])box(g,brass,x+dx,2.98,.65,.011,3.52,.022)
    for(const y of [.2,1.105,4.74])box(g,brass,x,y,.4,.187,.072,.57,.011)
  }
  for(let i=0;i<3;i++){
    const x=(i-1)*1.545
    box(g,wood,x,.633,.41,1.355,.88,.397,.035)
    box(g,dark,x,.633,.631,1.17,.677,.043)
    box(g,wood,x,.633,.66,1.105,.61,.064,.031)
    for(const s of [-1,1])ball(g,brass,x+s*.108,.68,.724,.047)
  }
  // Individual bindings have a bowed spine, raised gold bands and title slip.
  for(let row=0;row<4;row++)for(let bay=0;bay<3;bay++){
    const mid=(bay-1)*1.553,y=1.21+.92*row
    if(bay===1&&row===3)continue
    const count=bay===1?8:7
    const step=bay===1?.184:.188
    for(let i=0;i<count;i++){
      const key=i+row*11+bay*29
      const h=.492+.274*Math.sin(key*7.68)**2,w=step-.009
      const color=(key*3+Math.floor(key/4))%boards.length
      if((bay===2&&row===2||bay===0&&row===1)&&i>2){
        const book=group(g,mid+.252,y+.071+(i-3)*.153,.348)
        book.rotation.y=.12*Math.sin(i*13)
        box(book,boards[color],0,0,0,.73,.15,.428,.021)
        box(book,foil,0,0,.216,.38,.026,.01)
        continue
      }
      const book=group(g,mid+(i-(count-1)*.5)*step,y,.355+.028*Math.sin(key*11))
      box(book,spines[color],0,h/2,0,w,h,.43,.029)
      for(const a of [.131,.849])box(book,foil,0,h*a,.214,w*.945,.022,.014)
      box(book,foil,0,h*.627,.217,w*.61,.052,.012)
      if(i%2===0)box(book,foil,0,h*.45,.217,.044,.044,.009).rotation.z=.785
    }
  }
  for(const [y,w,c] of [[4.87,4.78,wood],[4.972,4.88,brass],[5.047,4.94,wood]]){
    box(g,c,0,y,.37,w,c===brass?.04:.12,.69,.019)
  }
  // A porcelain dial in the centre bay.
  const clock=group(g,0,4.373,.521)
  clock.scale.y=.89
  ball(clock,brass,0,0,0,.397,.397,.142,22)
  ball(clock,cream,0,0,.072,.334,.334,.114,20)
  for(let j=0;j<12;j++)ball(clock,dark,.266*Math.sin(j*pi/6),.266*Math.cos(j*pi/6),.147,.022,.022,.019,6)
  for(const s of [-1,1]){
    box(clock,dark,s*.078,.063,.191,.019,.214,.021).rotation.z=-s*.9
    pipe(clock,brass,[[s*.317,-.023,.11],[s*.52,-.169,.085],[s*.681,.095,.032],[s*.579,.164,.023],[s*.533,.057,.023]],.023,15)
  }
}
function globe(p,wood){
  const g=group(p,2.68,0,1.414)
  contact(g,0,.048,0,1.63,.96,.64)
  for(const [y,r,h,t] of [[.15,.401,.193,wood],[.298,.292,.117,brass],[.61,.113,.61,wood],[.976,.248,.135,brass]])cyl(g,t,0,y,0,r,h)
  ball(g,wood,0,.643,0,.194,.21,.194)
  const globe=group(g,0,1.765,0)
  globe.rotation.z=-.356
  ring(globe,brass,0,0,0,.737,.043,false,56)
  cyl(globe,brass,0,0,0,.039,1.689)
  const map=texture(512,256,(c,w,h)=>{
    c.fillStyle='#356d70';c.fillRect(0,0,w,h)
    c.fillStyle='#c8b479'
    for(const path of [
      'M32 46L73 22 133 34 154 49 123 65 102 92 118 115 84 100 59 66 25 59Z',
      'M109 104L159 123 141 165 119 211 115 160 97 137Z',
      'M218 92L230 71 213 48 295 24 409 34 469 52 421 78 396 111 379 101 363 124 345 92 323 83 304 115 276 88 247 76 241 97Z',
      'M242 87L278 94 310 125 284 147 269 189 248 159 247 137 209 130 214 101Z',
      'M378 161L424 141 447 172 416 184 373 181Z'
    ])c.fill(new Path2D(path))
    c.strokeStyle='#fbd78b94'
    for(let i=0;i<16;i++){
      c.beginPath();c.moveTo(i*32,0);c.lineTo(i*32,h);c.moveTo(0,i*32);c.lineTo(w,i*32);c.stroke()
    }
  })
  ball(globe,material('white',{map,roughness:.36}),0,0,0,.657,.657,.657,40).rotation.y=-1.43
  ring(g,brass,0,1.738,0,.788,.041)
  g.scale.y=.893
}
function lamp(p){
  const g=group(p,-1.256,1.524,0)
  cyl(g,brass,0,.059,0,.297,.109,.374)
  cyl(g,brass,0,.476,0,.044,.823)
  ball(g,brass,0,.221,0,.099,.162,.099)
  for(const s of [-1,1]){
    pipe(g,brass,[[0,.68,0],[s*.492,.773,0],[s*.514,1.011,0]],.033,12)
    ball(g,brass,s*.509,1.026,0,.066)
  }
  const shade=material('#137257',{metalness:.23,roughness:.205,emissive:'#125c42',emissiveIntensity:.28})
  const dome=group(g,0,1.016,.018)
  dome.rotation.x=-.18
  box(dome,shade,0,.081,0,.948,.391,.485,.179)
  for(const s of [-1,1])box(dome,brass,s*.393,.068,0,.025,.367,.451,.012)
  box(dome,brass,0,-.092,0,.95,.037,.49,.018)
  box(dome,new T.MeshBasicMaterial({color:'#fff2bb'}),0,-.131,0,.877,.063,.392,.03)
  glow(g,0,.77,.232,1.36,.8,'#ffdd91',.26)
  glow(g,0,.017,.039,1.53,.88,'#ffd592',.42,true)
}
function journal(p){
  const g=group(p,-.138,1.543,.051)
  g.rotation.y=-.14
  const pages=material('white',{map:texture(192,240,(c,w,h)=>{
    c.fillStyle='#fff2d6';c.fillRect(0,0,w,h)
    for(let i=0;i<15;i++){
      c.fillStyle=i?'#81594d':'#9e4350'
      for(let x=21;x<153;x+=17)c.fillRect(x,21+i*14+Math.cos(x),9+4*Math.sin(i*x),i?2:5)
    }
  }),side:T.DoubleSide})
  for(const s of [-1,1]){
    box(g,'#692b32',s*.393,.021,0,.799,.046,.852,.018)
    box(g,cream,s*.385,.093,0,.758,.1,.798,.043)
    const page=new T.PlaneGeometry(.755,.788,18,1)
    const pos=page.attributes.position
    for(let i=0;i<pos.count;i++){
      const t=pos.getX(i)/.755+.5
      pos.setXYZ(i,s*t*.755,.146+.086*Math.sin(t*pi),-pos.getY(i))
    }
    page.computeVertexNormals()
    mesh(g,page,pages)
  }
  box(g,'#873445',0,.102,.517,.055,.015,.469).rotation.x=.24
  const ink=group(p,1.196,1.516,.062)
  cyl(ink,'#243342',0,.124,0,.167,.243,.209,8)
  cyl(ink,brass,0,.253,0,.126,.062)
  const feather=group(ink,0,.231,0)
  feather.rotation.z=-.49
  pipe(feather,brass,[[0,0,.05],[-.012,.75,.05],[-.137,1.34,.05]],.014)
  for(let j=0;j<21;j++){
    const t=j/20
    for(const s of [-1,1]){
      const w=(.038+.102*Math.sin(pi*t)**.64)*(j===6&&s===1?.6:1)
      const plume=ball(feather,pearl,-.138*t*t+s*w*.66,.494+.774*t,0,.038,w*1.15,.036,7)
      plume.rotation.z=-s*.78+.241*t
    }
  }
}
function desk(front,wood){
  const g=group(front,.03,0,1.96)
  const drawer=inlay('#603026','#c28e50','#f5d49d')
  contact(g,0,.052,0,4.47,1.47,.54)
  for(const s of [-1,1]){
    for(const side of [-1,1]){
      const leg=group(g,s*1.53,0,side*.34)
      cyl(leg,wood,0,.63,0,.11,1.084,.068,14)
      for(const y of [.118,.97,1.083])cyl(leg,brass,0,y,0,.121,.078,undefined,14)
      ball(leg,wood,0,.902,0,.149,.186,.149)
    }
    box(g,wood,s*1.288,1.145,0,.938,.403,.91,.032)
    box(g,drawer,s*1.288,1.144,.471,.823,.292,.053,.023)
    ball(g,brass,s*1.288,1.146,.538,.079)
  }
  box(g,wood,0,1.284,0,3.49,.178,.918,.022)
  box(g,brass,0,1.382,0,3.772,.059,1.073,.021)
  box(g,wood,0,1.47,0,3.846,.113,1.096,.04)
  const blotter=surface(256,116,'#194839',(c,w,h)=>{
    edgeShade(c,w,h)
    seam(c,w,h,6,'#dab271',2);seam(c,w,h,10,'#c49a5a',1)
  },{grain:9,roughness:.54})
  box(g,blotter,0,1.531,0,2.26,.009,1)
  lamp(g);journal(g)
}
export function study(p,front){
  const wood=walnut()
  box(p,'#9bb6a3',0,2.79,0,7.71,5.56,.08)
  library(p,wood)
  globe(p,wood)
  const seat=group(p,.026,0,1.082)
  const velvet=surface(256,384,'#286250',(c,w,h)=>{
    edgeShade(c,w,h,'#0b1213a8')
    seam(c,w,h,21,'#ceb681',2,19)
    for(let i=-2;i<=2;i++)for(let j=0;j<2;j++)tuft(c,128+i*46.55,122.3-j*62.45,33)
  },{grain:17,roughness:.88,relief:.035})
  for(const s of [-1,1])for(const z of [-.227,.227])cyl(seat,wood,s*.46,.48,z,.056,.91)
  box(seat,'#235749',0,.88,0,1.139,.242,.71,.12)
  box(seat,wood,0,1.72,-.23,1.312,1.976,.171,.082)
  box(seat,velvet,0,1.72,-.132,1.205,1.841,.218,.106)
  for(let i=-2;i<=2;i++)for(let j=0;j<2;j++)ball(seat,brass,i*.211,2.046+j*.292,-.017,.031)
  pipe(seat,brass,[[-.63,2.33,0],[-.49,2.629,0],[0,2.727,0],[.49,2.629,0],[.63,2.33,0]],.035,20)
  desk(front,wood)
  return material('white',{map:woven('#366959','#f7d6985c',6)})
}
