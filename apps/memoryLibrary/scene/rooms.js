import * as T from 'three'
import {pi,group,mesh,box,ball,cyl,plane,ring,pipe,ivory,gold,cream,pink,wine,dark,material} from './geometry.js'
import {glow,contact,brocade,brass,plaster,pearl,lamp,view,bouquet,rose,portraitArt,texture} from './finishes.js'

import {loungeFinishes} from './loungeMaterials.js'
import {gauze} from './loungeLight.js'
import {bedroom} from './bedroom.js'
import {study} from './study.js'
import {gardenWindow,libraryWindow} from './windows.js'
import {salon} from './salon.js'
import {attic} from './attic.js'
import {surface,inlay,pottery,tuft} from './atelier.js'
import {terrace} from './terrace.js'

export function leg(p,x,z,h,{wood=ivory,gilt=brass}={}){
  const g=group(p,x,0,z)
  cyl(g,wood,0,h*.55,0,.09,h*.78,.045,12)
  for(const y of [.1,.75,.9])cyl(g,gilt,0,h*y,0,y>.5?.093:.055,.054,undefined,12)
  ball(g,gold,0,.08,0,.072,.088,.072,8)
  ball(g,wood,0,.85*h,0,.12,.15,.12,9)
}
function sconce(p,x){
  const g=group(p,x,3.63,.09)
  ball(g,brass,0,-.1,.06,.14,.37,.08)
  for(const s of [-1,1]){
    pipe(g,gold,[[0,-.16,.08],[s*.18,-.3,.19],[s*.24,-.18,.28],[s*.22,.05,.28]],.032,8)
    cyl(g,lamp,s*.22,.26,.28,.049,.42)
    cyl(g,brass,s*.22,.06,.28,.105,.12,.05)
    ball(g,lamp,s*.22,.59,.28,.054,.14,.054)
    glow(g,s*.22,.56,.31,.71,.84,'#ffcb73',.52)
  }
  glow(g,0,.32,.02,1.72,2.49,'#ffca77',.39)
}
function curtain(p,x,s,lace){
  const g=group(p,x,0,.33)
  const geometry=new T.PlaneGeometry(1,1,36,18)
  const pos=geometry.attributes.position
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i)+.5,v=pos.getY(i)+.5,fold=Math.cos(u*28)
    const pinch=.5+.5*Math.cos(2*pi*(v-.88))
    pos.setXYZ(i,s*(.26+(u-.5)*(.35+pinch*.72)-pinch*.32),
      .08+5.05*v+.07*fold*(1-v),.17+.14*fold*(.54+pinch*.46))
  }
  geometry.computeVertexNormals()
  mesh(g,geometry,lace??material('#fffdfb',{transparent:true,opacity:.61,side:T.DoubleSide,depthWrite:false}))
  const tie=ring(g,gold,s*.26,2,.19,.216,.04)
  tie.scale.y=.7
  ball(g,brass,s*.26,1.81,.37,.063,.14,.063)
}
function windowBay(p,x,lace){
  const g=group(p,x,0,.08)
  plane(g,view,0,2.64,.02,1.96,4.84)
  for(let j=-3;j<=3;j++)box(g,cream,0,2.64+j*.74,.105,2,.047,.1)
  for(let j=-1;j<=1;j++)box(g,cream,j*.53,2.64,.1,.045,4.86,.12)
  for(const s of [-1,1]){
    box(g,ivory,s*.99,2.64,.11,.11,5,.24)
    curtain(g,s*.86,s,lace)
  }
  box(g,gold,0,5.18,.29,2.42,.07,.08)
  glow(g,0,2.92,.29,3.05,6.3,'#fffcec',.11)
  if(lace)glow(g,.14,3.61,.68,3.16,4.53,'#fffdf3',.12)
}
function fire(p){
  const g=group(p,.2,0,.14)
  box(g,dark,0,.94,.24,2.22,1.86,.39)
  box(g,'#371929',0,.89,.5,1.68,1.77,.17)
  for(const s of [-1,1]){
    const x=s*1.02
    box(g,ivory,x,1,.54,.4,2,.47,.05)
    for(const d of [-.11,0,.11])cyl(g,cream,x+d,1,.79,.055,1.68,undefined,10)
    for(let k=0;k<3;k++)for(const b of [.12,1.72])box(g,k===1?gold:cream,x,b+k*.084,.55,.54-k*.045,.08,.62,.025)
  }
  for(const [y,w,h,d,c] of [[.09,2.73,.18,1.1,ivory],[1.79,2.37,.38,.74,ivory],[1.97,2.55,.08,.84,brass],[2.08,2.71,.16,.92,cream]]){
    box(g,c,0,y,d/2,w,h,d,.04)
  }
  for(const s of [-1,1])pipe(g,gold,[[0,1.9,.8],[.37*s,1.76,.8],[.63*s,1.84,.8],[.54*s,1.89,.8]],.028)
  rose(g,0,1.8,.84,.18)
  glow(g,0,.75,.595,1.86,2.16,'#ff761b',.77)
  for(let j=-3;j<=3;j++){
    const h=.38+.46*Math.cos(j*1.88)**2
    ball(g,new T.MeshBasicMaterial({color:j%2?'#ffbd56':'#ff8131'}),j*.175,.37+h*.29,.67,.15,h*.59,.07).rotation.z=j*.15
    ball(g,lamp,j*.17,.44,.73,.096,h*.34,.071)
    ball(g,dark,j*.18,.29,.85,.12,.09,.16)
  }
  for(const s of [-1,1]){
    cyl(g,pearl,s*.98,2.37,.43,.12,.43,.17)
    bouquet(g,s*.98,2.75,.43,.31)
  }
  const clock=group(g,0,2.5,.48)
  ball(clock,brass,0,0,0,.37,.37,.15,24)
  ball(clock,cream,0,0,.09,.287,.287,.095,24)
  for(let j=0;j<12;j++)ball(clock,dark,.233*Math.cos(j*pi/6),.233*Math.sin(j*pi/6),.154,.019)
  for(const s of [-1,1])box(clock,dark,s*.059,.06,.19,.021,.189,.02).rotation.z=-s*.9
  const print=group(g,0,3.86,.02)
  const landscape=texture(384,296,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    g.addColorStop(0,'#749ab6');g.addColorStop(.5,'#ffeacd');g.addColorStop(1,'#b99862')
    c.fillStyle=g;c.fillRect(0,0,w,h)
    c.fillStyle='#fff2cf';c.beginPath();c.arc(230,107,29,0,pi*2);c.fill()
    for(let j=0;j<4;j++){
      c.fillStyle=['#b99c75','#7f9c8c','#597f73','#335550'][j]
      c.beginPath();c.moveTo(0,h)
      for(let i=0;i<=w;i++)c.lineTo(i,149+j*34+25*Math.sin(i*.012+j)+8*Math.cos(i*.03+4*j))
      c.lineTo(w,h);c.fill()
    }
    for(const x of [44,63,79,119,331]){
      const y=186+32*Math.sin(x)
      c.fillStyle='#3d6252';c.beginPath();c.ellipse(x,y-32,9,62,0,0,pi*2);c.fill()
      c.fillRect(x-2,y,4,52)
    }
  })
  plane(print,material('white',{map:landscape}),0,0,.05,1.67,1.34)
  for(const s of [-1,1]){
    box(print,brass,s*.88,0,.08,.11,1.52,.13,.04)
    box(print,brass,0,s*.704,.08,1.88,.11,.13,.04)
  }
  rose(print,0,.751,.12,.17)
}
function lounge(p,front){
  fire(p)
  const f=loungeFinishes()
  const g=group(p,-2.29,0,1.39)
  g.rotation.y=.32
  for(let s of [-1,1]){
    for(let z of [-.46,.46])leg(g,s*1.09,z,.58,f)
    box(g,f.bolster,s*1.24,.94,0,.34,.96,1.41,.14)
    box(g,f.bolster,s*1.23,1.37,0,.39,.41,1.42,.195)
    ring(g,f.gilt,s*1.23,1.37,.71,.141,.032,false)
  }
  box(g,f.wood,0,.56,0,2.65,.28,1.33,.13)
  box(g,f.gilt,0,.47,.62,2.52,.061,.08,.03)
  box(g,f.wood,0,1.46,-.51,2.76,1.72,.36,.18)
  box(g,f.back,0,1.49,-.36,2.57,1.53,.42,.19)
  for(let a=-3;a<=3;a++)for(let b=0;b<3;b++)ball(g,f.button,a*.29+(b%2)*.12,1.36+b*.30,-.14,.044,.044,.026,8)
  for(let s of [-1,1]){
    box(g,f.seat,s*.538,.865,.095,1.075,.41,1.19,.19)
    const pillow=box(g,f.pillows[s>0?1:0],s*.72,1.39,.12,.77,.75,.36,.18)
    pillow.rotation.z=-s*.26;pillow.rotation.x=-.19
    rose(g,s*.72,1.39,.31,.141)
  }
  pipe(g,f.gilt,[[-1.32,1.75,-.35],[-1.17,2.27,-.39],[-.61,2.34,-.39],[0,2.52,-.38],[.61,2.34,-.39],[1.17,2.27,-.39],[1.32,1.75,-.35]],.06,36)
  rose(g,0,2.43,-.29,.21)
  contact(g,0,.04,0,3.4,1.88,.7)
  const tea=group(front,.7,0,1.94)
  contact(tea,0,.042,0,2.84,1.28)
  for(const x of [-.78,.78])for(const z of [-.31,.31])leg(tea,x,z,.74,f)
  for(const [c,y,h,r] of [[f.gilt,.72,.14,1.16],[f.apron,.82,.14,1.22],[f.gilt,.9,.034,1.18]])cyl(tea,c,0,y,0,r,h,undefined,48).scale.z=.49
  cyl(tea,f.top,0,.921,0,1.14,.03,undefined,48).scale.z=.49
  for(const x of [-.63,.05]){
    cyl(tea,pearl,x,.972,.12,.23,.044)
    cyl(tea,f.china,x,1.088,.12,.146,.2,.094)
    cyl(tea,dark,x,1.19,.12,.125,.016)
    ring(tea,f.gilt,x+.142,1.102,.12,.07,.018,false)
  }
  ball(tea,pearl,.61,1.12,-.09,.21,.2,.21)
  bouquet(tea,.61,1.47,-.09,.33)
}
function vanity(p,front){
  const g=group(p,.19,0,0)
  const drawer=inlay('#fffbf2','#c3995c','#cd5881')
  drawer.name='vanity/sunlit'
  const porcelain=pottery('#fffcf8','#92a588','#ce557e')
  const glass=material('#e988a3',{metalness:.17,roughness:.18})
  const frame=group(g,0,3.73,.2)
  const photo=new T.MeshBasicMaterial({map:portraitArt})
  const mirror=mesh(frame,new T.CircleGeometry(1,64),photo,0,0,.028)
  mirror.scale.set(1.017,1.188,1)
  mirror.userData.live=true
  for(const [r,c,d,z] of [[1.12,ivory,.135,0],[1.19,gold,.069,.073],[1.048,brass,.054,.106]]){
    ring(frame,c,0,0,z,r,d,false,64).scale.y=1.16
  }
  for(let i=0;i<48;i++)ball(frame,brass,1.118*Math.sin(i*pi/24),1.3*Math.cos(i*pi/24),.138,.044,.062,.044,7)
  for(const s of [-1,1]){
    pipe(frame,gold,[[0,1.51,.05],[s*.32,1.55,.05],[s*.43,1.35,.05],[s*.3,1.37,.05]],.046)
    for(const z of [.29,.98])leg(g,s*1.64,z,1.68)
    box(g,ivory,s*1.41,1.33,.63,.88,.63,.87,.09)
    for(const y of [1.21,1.49]){
      box(g,drawer,s*1.41,y,1.083,.75,.226,.07,.03)
      ball(g,brass,s*1.41,y,1.15,.067)
    }
  }
  rose(frame,0,1.438,.15,.236)
  box(g,ivory,0,1.55,.63,3.84,.32,.9,.07)
  const marble=surface(384,112,'#fff7f1',(c,w,h)=>{
    for(let j=0;j<12;j++){
      const x=j*39-58
      c.strokeStyle=j%2?'#ba809038':'#d2aa7d45'
      c.lineWidth=j%3+1;c.beginPath();c.moveTo(x,0)
      c.bezierCurveTo(x+39,46,x+7,28,x+67,h);c.stroke()
    }
  },{grain:5,roughness:.31})
  marble.name='vanity/sunlit'
  for(let i=0;i<2;i++)box(g,i?marble:gold,0,1.731+i*.081,.63,3.99,i?.13:.059,1.14,.028)
  for(const x of [-1.52,-1.19,-.86,-.28])contact(g,x,1.877,.68,x<-.5 ? .52 : .94,.63,.6)
  for(let j=0;j<3;j++){
    const x=-1.52+j*.33
    ball(g,j===1?glass:pearl,x,2.024,.68,.149,.2,.136,18)
    ring(g,brass,x,1.91,.68,.122,.014,true,16).scale.y=.91
    ring(g,brass,x,2.163,.68,.108,.016,true,16).scale.y=.91
    cyl(g,brass,x,2.23,.68,.056,.178)
    ball(g,j===1?pearl:glass,x,2.341,.68,.095,.094,.08,8)
  }
  box(g,pink,-.28,1.99,.67,.63,.29,.46,.061)
  box(g,brass,-.28,2.06,.67,.65,.055,.49,.022)
  ball(g,brass,-.28,2,.91,.065)
  for(const sign of [-1,1]){
    pipe(g,brass,[[0,1.36,1.1],[.53*sign,1.42,1.1],[.8*sign,1.57,1.1],[.61*sign,1.59,1.1]],.021)
    ring(g,brass,sign*1.64,.86,.98,.075,.022,true,16)
  }
  rose(g,0,1.424,1.143,.131)
  for(let j=0;j<4;j++)ring(p,brass,2.63,1.7+.108*j,.94,.29+.038*j,.017,true,26)
  const stool=group(front,.13,0,1.89)
  for(const x of [-.38,.38])for(const z of [-.27,.27])leg(stool,x,z,.72)
  cyl(stool,brass,0,.703,0,.62,.16)
  const silk=surface(384,112,'#cf7891',(c,w,h)=>{
    for(let i=0;i<16;i++){
      tuft(c,12+i*24,49,17)
      c.fillStyle='#ffe0b7';c.fillRect(10+i*24,47,4,4)
    }
    c.fillStyle='#ffdcaa';c.fillRect(0,65,w,3)
  },{grain:16,relief:.025})
  silk.name='vanity/sunlit'
  ball(stool,silk,0,.909,0,.721,.267,.657,32)
  ring(stool,brass,0,.808,0,.663,.016).scale.y=.912
  ring(stool,ivory,0,.924,0,.721,.021).scale.y=.912
  contact(stool,0,.042,0,1.99,1.37)
  const vase=group(p,2.63,0,.94)
  cyl(vase,porcelain,0,.9,0,.24,1.61,.34)
  for(const [y,r] of [[.274,.338],[1.524,.263]])ring(vase,brass,0,y,0,r,.023)
  for(const y of [.13,1.66])cyl(vase,brass,0,y,0,.49,.111)
  ball(vase,porcelain,0,2.17,0,.45,.56,.42,28)
  ring(vase,brass,0,1.81,0,.347,.021).scale.y=.94
  ring(vase,gold,0,2.5,0,.36,.057)
  bouquet(vase,0,3.06,0,.91)
  contact(vase,0,.041,0,1.45,1)
  return mirror
}
export function furnish(p,front,kind){
  if(kind==='salon')return salon(p,front)
  if(kind==='attic')return attic(p,front)
  if(kind==='terrace')return terrace(p,front)
  const added=kind==='bedroom'||kind==='study'
  const left=kind==='vanity'||kind==='study'
  if(added){
    if(left)libraryWindow(p)
    else gardenWindow(p)
    const rug=kind==='bedroom'?bedroom(p,front):study(p,front)
    carpet(p,kind,rug)
    return
  }
  box(p,plaster,0,2.79,0,7.71,5.56,.08)
  for(const s of [-1,1]){
    box(p,ivory,0,3.32+s*1.84,.059,2.72,.043,.025)
    box(p,ivory,s*1.35,3.32,.059,.043,3.68,.025)
    for(let k=0;k<5;k++){
      box(p,k===2?gold:ivory,0,.055+k*.049,.094,7.5,.037,.09)
    }
  }
  for(const x of [-3.64,-1.49,1.49,3.64]){
    box(p,ivory,x,2.82,.07,.12,5.61,.09)
    box(p,gold,x,2.82,.121,.021,5.6,.02)
  }
  for(const y of [.16,1.19,5.26])box(p,cream,0,y,.11,7.52,.12,.128)
  windowBay(p,left?-2.55:2.55,left?null:gauze())
  sconce(p,left?1.84:-1.5)
  carpet(p,kind)
  return left?vanity(p,front):lounge(p,front)
}
function carpet(p,kind,cloth=brocade){
  const rug=group(p,0,.024,1.373)
  for(const [r,c,y] of [[2.57,cloth===brocade?'#ad655b':cloth,.001],[2.44,ivory,.004],[2.36,cloth,.006]]){
    const layer=cyl(rug,c,0,y,0,r,.009,undefined,52)
    layer.scale.z=.402
    layer.material=layer.material.clone()
    layer.material.name=kind+'/floor'
  }
  for(const [a,b] of [[2.44,.984],[2.24,.888]]){
    ring(rug,ivory,0,.014,0,a,.013,true,64).scale.y=b/a
  }
}
