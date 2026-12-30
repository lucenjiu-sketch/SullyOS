import * as T from 'three'
import {pi,material,group,mesh,box,ball,cyl,pipe,ring,plane,cream,gold} from './geometry.js'
import {texture,brass,glow,contact} from './finishes.js'

import {surface,edgeShade,seam} from './atelier.js'

const beam='#663525',cedar='#ac6743',hide='#713427'
function rafters(p){
  const plank=material('white',{map:texture(256,196,(c,w,h)=>{
    c.fillStyle='#dd9d67';c.fillRect(0,0,w,h)
    for(let y=0;y<195;y+=3){
      c.strokeStyle=y%4?'#87412a2b':'#fff0bf5b';c.beginPath();c.moveTo(0,y)
      c.bezierCurveTo(56,y+4,112,y-6,256,y+2*Math.sin(y));c.stroke()
    }
  })})
  box(p,beam,0,2.76,-.012,7.78,5.55,.066)
  for(let i=0;i<15;i++)box(p,plank,0,.183+i*.365,.041,7.72,.357,.038)
  // Two roof planes meet above the round gable light. The triangular
  // recess behind each eave is closed so nothing leaks through on a turn.
  for(const s of [-1,1]){
    const end=new T.Shape()
    end.moveTo(0,5.351);end.lineTo(s*3.75,5.351);end.lineTo(s*3.75,2.835);end.closePath()
    mesh(p,new T.ExtrudeGeometry(end,{depth:1.875,bevelEnabled:false}),beam,0,0,.099)
    for(let j=1;j<=7;j++){
      const start=.49*j
      box(p,'#512822',s*(3.75+start)/2,5.35-start*.671,1.976,3.75-start,.022,.009)
    }
    const section=group(p,0,5.351,.117)
    section.rotation.z=-s*.591
    for(let i=0;i<5;i++){
      box(section,i%2?'#81442c':'#995334',2.259*s,-.012,.149+i*.387,4.518,.071,.374)
    }
    for(const z of [.174,1.803])box(section,beam,2.259*s,-.099,z,4.518,.224,.247,.027)
    box(section,cedar,s*2.259,-.063,1.943,4.518,.069,.028)
    for(const d of [1.67,3.451])box(section,beam,d*s,-.088,.984,.169,.16,1.78)
    box(p,beam,s*3.579,1.486,.165,.194,2.934,.242)
  }
  box(p,beam,0,.13,.119,7.65,.205,.16)
  const glass=texture(256,256,(c,w,h)=>{
    const sky=c.createLinearGradient(0,0,0,h)
    sky.addColorStop(0,'#659ada');sky.addColorStop(.57,'#d6e9ff');sky.addColorStop(1,'#ffe6ac')
    c.fillStyle=sky;c.fillRect(0,0,w,h)
    c.fillStyle='#fffff3'
    for(const [x,y] of [[54,127],[84,148],[31,134],[190,60],[220,86],[256,67]]){
      c.beginPath();c.ellipse(x,y,46,22,0,0,2*pi);c.fill()
    }
  })
  mesh(p,new T.CircleGeometry(.968,56),new T.MeshBasicMaterial({map:glass}),0,3.743,.083).castShadow=false
  for(const [r,t,m] of [[1.026,.133,beam],[1.124,.029,brass],[.928,.041,cedar]]){
    ring(p,m,0,3.743,.179,r,t,false,56)
  }
  for(const a of [0,pi*.5])box(p,beam,0,3.743,.208,.067,1.911,.089).rotation.z=a
  for(let i=0;i<12;i++)ball(p,brass,1.026*Math.sin(i*pi/6),3.743+1.026*Math.cos(i*pi/6),.31,.036)
  glow(p,0,3.75,.35,2.242,2.194,'#ffefc9',.15)
  const cord=t=>[(t-.5)*6.54,2.86+1.818*Math.sin(t*pi)-.37*Math.abs(Math.sin(2*pi*t)),1.794]
  pipe(p,'#48251b',Array.from({length:29},(_,j)=>cord(j/28)),.014,56)
  const bulb=new T.MeshBasicMaterial({color:'#fff5b3'})
  for(let j=0;j<=16;j++){
    const [x,y,z]=cord(j/16)
    cyl(p,brass,x,y-.044,z,.034,.095,undefined,8)
    ball(p,bulb,x,y-.136,z,.062,.085,.061,8)
    glow(p,x,y-.151,z-.118,.432,.461,'#ffbb5c',.55)
  }
}
function chest(front){
  const g=group(front,-.426,0,1.682)
  g.rotation.y=.151
  contact(g,0,.033,0,3.97,1.856,.74)
  const leather=surface(384,160,'#a55933',(c,w,h)=>{
    edgeShade(c,w,h,'#4519258b')
    c.setLineDash([4,4]);seam(c,w,h,14,'#f5c684',1.8)
    for(let i=0;i<80;i++){
      const x=i*157%w,y=i*83%h
      c.strokeStyle=i%3?'#5125232e':'#ffd8854a'
      c.beginPath();c.moveTo(x,y);c.lineTo(x+6*Math.cos(i),y+5*Math.sin(i));c.stroke()
    }
  },{grain:21,relief:.036,roughness:.56})
  const strap=surface(48,192,hide,(c,w,h)=>{
    edgeShade(c,w,h)
    c.fillStyle='#efbe83'
    for(let y=0;y<h;y+=12)for(const x of [6,39])c.fillRect(x,y,3,7)
  },{roughness:.54})
  box(g,leather,0,.556,0,2.863,.968,1.264,.089)
  for(const y of [.117,1.028])box(g,beam,0,y,0,2.918,.092,1.328,.041)
  // A barrel lid curved across the front and back, with two buckled belts.
  const top=new T.CylinderGeometry(.655,.655,2.883,32,1,false,0,pi)
  mesh(g,top,leather,0,1.066,0).rotation.z=pi/2
  for(const s of [-1,1]){
    for(const x of [.919,1.35]){
      const band=new T.CylinderGeometry(.682,.682,x>1?.143:.208,28,1,true,0,pi)
      mesh(g,band,x>1?brass:hide,s*x,1.052,0).rotation.z=pi/2
      box(g,x>1?brass:strap,s*x,.598,.657,x>1?.15:.215,.946,.057,.021)
      for(const y of [.244,.849])ball(g,gold,s*x,y,.695,.049)
    }
    for(const y of [.602,.785])box(g,brass,.92*s,y,.704,.303,.037,.048)
    for(const x of [.781,1.055])box(g,brass,x*s,.697,.707,.031,.221,.043)
  }
  box(g,brass,0,1.011,.703,.455,.493,.087,.042)
  ball(g,'#321923',0,1.032,.758,.077)
  box(g,'#321923',0,.963,.758,.067,.161,.041)
  pipe(g,hide,[[-.386,.522,.69],[-.232,.435,.855],[.232,.435,.855],[.386,.522,.69]],.052,12)
  for(const x of [-.386,.386])ball(g,brass,x,.522,.69,.083)
  // An enamel luggage label on a loop through the left buckle.
  const tag=group(g,-.86,.559,.74)
  tag.rotation.z=.43
  pipe(tag,hide,[[-.147,.098,-.015],[-.13,-.058,.044],[0,-.143,.045]],.018,9)
  box(tag,'#eed5a0',0,-.288,0,.268,.404,.05,.024)
  ring(tag,brass,0,-.146,.032,.032,.011,false,12)
  box(tag,'#ac3e38',0,-.32,.025,.213,.159,.015,.007)
  for(const angle of [.61,-.61])box(tag,cream,0,-.32,.038,.112,.023,.012).rotation.z=angle
}
function teddy(parent){
  const g=group(parent,2.18,1.041,1.532)
  g.rotation.y=-.24;g.rotation.z=.047
  const fur=surface(256,160,'#d99458',(c,w,h)=>{
    // Short directional tufts follow the bear's curved head and limbs.
    let seed=5831
    const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    for(let i=0;i<4600;i++){
      const x=next()*w,y=next()*h
      c.strokeStyle=i%3?'#78372b41':'#fff4c675'
      c.lineWidth=1.4;c.beginPath();c.moveTo(x,y);c.lineTo(x+1.8*Math.sin(i),y+3.1);c.stroke()
    }
    c.setLineDash([3,4]);c.strokeStyle='#7d4133';c.lineWidth=1.2
    c.beginPath();c.moveTo(w*.25,0);c.lineTo(w*.25,h);c.stroke()
  },{roughness:.96,grain:18,relief:.028})
  const paw='#f2bc8a',eye='#371e20',red='#963143'
  ball(g,fur,0,.646,0,.532,.686,.431,22)
  ball(g,paw,0,.625,.215,.404,.47,.251)
  for(const s of [-1,1]){
    ball(g,fur,.463*s,.306,.322,.282,.283,.468,17)
    ball(g,paw,.463*s,.32,.704,.218,.21,.106)
    ball(g,'#b76a50',.463*s,.279,.797,.101,.081,.023)
    for(let i=-1;i<=1;i++)ball(g,'#b76a50',.463*s+.092*i,.404-.016*i*i,.79,.031,.045,.021,8)
    ball(g,fur,.498*s,.774,.048,.189,.431,.204,15).rotation.z=s*.478
  }
  const head=group(g,0,1.539,0)
  head.rotation.z=.11
  ball(head,fur,0,0,0,.684,.615,.558,24)
  for(const s of [-1,1]){
    ball(head,fur,s*.51,.424,.019,.252,.245,.195,16)
    ball(head,paw,s*.511,.423,.128,.178,.174,.117,14)
    ball(head,eye,s*.241,.027,.523,.067,.078,.058)
    ball(head,cream,s*.241-.017,.052,.572,.021)
  }
  ball(head,paw,0,-.187,.498,.259,.186,.136)
  ball(head,eye,0,-.117,.622,.083,.064,.063)
  pipe(head,eye,[[0,-.122,.659],[0,-.19,.65],[0,-.23,.642]],.013,5)
  for(const s of [-1,1])ball(head,'#d97a57',s*.374,-.098,.46,.092,.044,.017).rotation.y=s*.54
  pipe(head,eye,[[-.069,-.252,.615],[0,-.23,.642],[.069,-.252,.615]],.012,7)
  ring(g,red,0,1.107,0,.349,.073)
  for(const s of [-1,1]){
    ball(g,red,.183*s,1.095,.411,.21,.131,.081).rotation.z=s*.238
    box(g,red,s*.09,.954,.41,.108,.284,.049).rotation.z=s*.34
  }
  ball(g,red,0,1.083,.484,.095)
}
function parcels(p){
  const g=group(p,2.105,0,1.388)
  g.rotation.y=-.116
  contact(g,0,.026,0,2.73,1.783,.73)
  for(const [y,w,h,m] of [[.296,2.016,.527,'#426468'],[.8,1.89,.468,'#b16b45']]){
    box(g,m,0,y,0,w,h,1.336,.098)
    for(const x of [-.694,.694])box(g,hide,x,y,0,.136,h+.019,1.358,.029)
    box(g,brass,0,y,.672,.39,.15,.05,.023)
    box(g,hide,0,y,.709,.247,.064,.042)
    for(const s of [-1,1])ball(g,brass,s*(w/2-.078),y+h/2-.081,.642,.081)
  }
  teddy(p)
  const ladder=group(p,-2.64,0,.994)
  ladder.rotation.z=-.211
  ladder.rotation.x=-.227
  for(const s of [-1,1])box(ladder,beam,.432*s,1.804,0,.131,3.74,.145,.031)
  for(let i=0;i<7;i++)box(ladder,cedar,0,.368+i*.485,.025,.871,.111,.144,.022)
  const frame=group(p,-1.28,1.358,.452)
  frame.rotation.z=-.182
  frame.rotation.x=-.13
  box(p,beam,-1.28,.23,.45,1.824,.43,.742,.062)
  box(frame,beam,0,0,0,1.649,1.932,.111,.042)
  box(frame,brass,0,0,.058,1.493,1.794,.061)
  const sepia=surface(168,208,'#f5dec0',(c,w,h)=>{
    edgeShade(c,w,h,'#71352160')
    seam(c,w,h,5,'#fff1d9',3)
    // A double silhouette cut into the sepia paper of the small portrait.
    for(const side of [-1,1]){
      c.save();c.translate(84,side===1?11:3);c.scale(side,1)
      c.fillStyle=side===1?'#894b3c':'#663b35'
      c.fill(new Path2D('M10 56 L12 49 Q-1 48 8 37 Q15 15 38 19 Q65 28 47 61 L42 71 Q72 82 72 114 L6 114 Q4 84 21 74 L21 66 Q10 69 12 59 L6 58 Z'))
      if(side===1){
        c.beginPath();c.arc(51,31,11,0,2*pi);c.fill()
      }
      c.strokeStyle='#ecbe8b';c.lineWidth=3
      c.beginPath();c.moveTo(18,73);c.quadraticCurveTo(32,92,45,72);c.stroke()
      c.restore()
    }
  },{grain:11})
  box(frame,sepia,0,0,.092,1.38,1.696,.021)
  const mail=group(p,-2.63,0,1.94)
  mail.rotation.y=.298
  contact(mail,0,.023,0,1.94,1.34)
  for(let i=0;i<5;i++)box(mail,i%2?cream:'#eac49d',0,.101+.134*i,0,1.302,.127,.895,.021).rotation.y=.043*i
  box(mail,'#9a3331',0,.382,0,.149,.731,1.092,.029)
  box(mail,'#9a3331',0,.384,0,1.44,.727,.124,.034)
  for(const s of [-1,1])ring(mail,'#9a3331',s*.139,.785,0,.152,.031,true,14).scale.y=.63
}
export function attic(p,front){
  rafters(p)
  parcels(p)
  chest(front)
}
