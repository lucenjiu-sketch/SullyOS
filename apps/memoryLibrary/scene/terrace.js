import * as T from 'three'
import {pi,material,group,mesh,box,ball,cyl,pipe,ring,plane,cream,ivory,gold} from './geometry.js'
import {surface,edgeShade,tuft,pottery,sprig,seam} from './atelier.js'
import {texture,brass,pearl,glow,contact,rose} from './finishes.js'
const sage='#7ba494',trim='#416e65',honey='#dba765'
function landscape(){
  return texture(896,512,(c,w,h)=>{
    let seed=571
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    const sky=c.createLinearGradient(0,0,0,h)
    ;['#71b8e6','#aee1f5','#fff9df','#c8e6bb','#609470'].forEach((s,i)=>sky.addColorStop(i/4,s))
    c.fillStyle=sky;c.fillRect(0,0,w,h)
    function dot(col,x,y,r,s=r){
      c.fillStyle=col;c.beginPath();c.ellipse(x,y,r,s,0,0,pi*2);c.fill()
    }
    for(const [x,y] of [[291,146],[529,92],[759,213],[63,174]]){
      for(let i=0;i<14;i++)dot('#fffff3a1',x+rand()*156-78,y+rand()*18,26+rand()*57,rand()*36+9)
    }
    dot('#ffffed',605,158,34)
    for(let j=0;j<4;j++){
      c.fillStyle=['#a0c7d3','#90bdb7','#719c83','#a3bd73'][j]
      c.beginPath();c.moveTo(0,h)
      for(let x=0;x<=w;x++)c.lineTo(x,243+32*j+Math.sin(x*.009+j*1.8)*29+Math.cos(x*.021+j)*7)
      c.lineTo(w,h);c.fill()
    }
    for(const [x,y] of [[480,313],[574,296],[622,311]]){
      c.fillStyle='#fff2cc';c.fillRect(x-17,y-22,34,29)
      c.fillStyle='#ac6260';c.beginPath();c.moveTo(x-22,y-22);c.lineTo(x-2,y-41);c.lineTo(x+22,y-22);c.fill()
      c.fillStyle='#42685d';c.fillRect(x-8,y-16,6,8);c.fillRect(x+4,y-16,6,16)
    }
    for(let i=0;i<1650;i++){
      const x=rand()*w,y=343+rand()*213-144*(Math.abs(x-w*.5)/(w*.5))**2
      dot(['#56946992','#c0d87e94','#fff6c87a','#f7ac9985','#fff9d579'][i%5],x,y,5+rand()*18)
    }
  })
}
function bay(p){
  // A continuous garden view bends around two open casements.
  const glass=new T.MeshBasicMaterial({map:landscape(),side:T.DoubleSide})
  for(const i of [-1,0,1]){
    const side=i!==0
    const pane=new T.PlaneGeometry(side?1.573:4.82,5.46)
    const uv=pane.attributes.uv
    for(let j=0;j<uv.count;j++){
      const u=uv.getX(j)
      uv.setX(j,side?(i<0?0:.8)+u*.2:.2+u*.6)
    }
    const view=mesh(p,pane,glass,i*3.12,2.758,side?.327:.004)
    view.rotation.y=-i*.425;view.castShadow=false
    box(p,sage,i*2.4,3.17,.111,.113,4.305,.217,.024)
    box(p,cream,i*2.4,3.17,.229,.054,4.305,.026)
    if(!side)continue
    box(p,cream,i*3.119,3.011,.416,.076,4.671,.107)
    for(const y of [1.474,3.291,4.935])box(p,cream,i*3.109,y,.387,1.558,.068,.109).rotation.y=-i*.425
    for(const y of [2.225,3.685])ball(p,brass,2.404*i,y,.286,.057,.134,.051)
  }
  box(p,sage,0,1.247,.304,4.99,.11,.62,.041)
  box(p,cream,0,1.324,.364,5.1,.079,.641,.022)
  box(p,cream,0,4.864,.109,5.03,.12,.22)
  for(const s of [-1,1]){
    pipe(p,cream,[[s*1.209,4.852,.235],[s*1.814,4.763,.235],[s*2.252,4.374,.235],[s*2.414,3.793,.235]],.058,24)
    const casement=group(p,s*2.42,1.35,.31)
    casement.rotation.y=-s*.83
    for(const x of [0,s*1.365])box(casement,sage,x,1.707,0,.087,3.49,.135,.02)
    for(const y of [.033,1.226,2.676,3.401])box(casement,ivory,s*.686,y,0,1.345,.071,.082)
    ball(casement,brass,s*1.287,1.395,.088,.065,.134,.071)
  }
  glow(p,.75,3.498,.041,2.221,2.161,'#ffffc5',.27)
}
function hangingGarden(p){
  const vine=(t,s)=>[s*(3.644-2.81*t),4.852-.476*Math.sin(pi*t)+.16*Math.sin(7*t),.728+.17*Math.sin(12*t)]
  for(const s of [-1,1]){
    pipe(p,trim,Array.from({length:26},(_,i)=>vine(i/25,s)),.033,42)
    for(let j=0;j<24;j++){
      const [x,y,z]=vine(j/24,s)
      const a=ball(p,[trim,'#6f9b59','#92b55c'][j%3],x,y+(j%2?.118:-.118),z,.104,.24,.067,8)
      a.rotation.z=.92*Math.sin(j*4)
      if(j%5===2)rose(p,x,y-.132,z+.122,.161+(j%3)*.036,j%2)
    }
    for(let i=0;i<3;i++){
      const x=s*(3.416-.352*i),len=1.343-i*.348
      pipe(p,trim,[[x,4.655,.705],[x-.026,4.372,.773],[x,4.623-len,.829]],.018,10)
      for(let j=0;j<8;j++){
        ball(p,j%3?sage:'#a5bb66',x+(j%2?.069:-.069),4.635-len*j/7,.833,.068,.138,.039,8).rotation.z=j%2?.684:-.684
      }
    }
  }
}
// A small open swing for a visiting finch.
function swing(p){
  const g=group(p,-1.528,3.094,.744)
  for(const s of [-1,1]){
    pipe(g,brass,[[s*.598,-.432,0],[s*.598,.091,0],[s*.437,.548,0],[0,.864,0]],.026,18)
  }
  cyl(g,brass,0,1.266,0,.019,.806,undefined,8)
  ring(g,gold,0,.924,0,.123,.026,false)
  box(g,honey,0,-.399,0,1.365,.101,.211,.046)
  const bird=group(g,-.048,-.146,0)
  ball(bird,'#5484ac',0,.05,0,.302,.238,.198,16)
  ball(bird,cream,.124,-.016,.024,.184,.156,.178)
  ball(bird,'#36618a',.168,.217,0,.167,.167,.167)
  ball(bird,'#1f2735',.221,.244,.149,.032)
  ball(bird,'#709bcc',-.119,.068,.149,.22,.118,.059).rotation.z=.32
  ball(bird,'#386382',-.309,-.056,0,.209,.068,.076).rotation.z=.432
  cyl(bird,honey,.375,.203,0,.002,.149,.063,9).rotation.z=-pi/2
  for(const x of [-.082,.065])cyl(bird,gold,x,-.181,0,.02,.104,undefined,8)
}
function nook(p){
  const g=group(p,0,0,.835)
  box(g,trim,0,.424,0,4.692,.793,1.256,.069)
  for(const x of [-1.507,0,1.507]){
    box(g,sage,x,.42,.627,1.431,.647,.065,.035)
    box(g,ivory,x,.42,.664,1.32,.532,.054,.024)
    box(g,sage,x,.42,.701,1.256,.475,.039)
    ring(g,brass,x,.453,.758,.089,.022,false,18)
    ball(g,brass,x,.539,.747,.051)
  }
  const cushion=surface(480,72,'#fff0c8',(c,w,h)=>{
    for(let x=0;x<w;x+=24){
      c.fillStyle='#efb969';c.fillRect(x,0,8,h);c.fillRect(x+11,0,2,h)
    }
    edgeShade(c,w,h,'#8039155e')
  },{grain:11,relief:.013})
  cushion.name='terrace/sunlit'
  box(g,cream,0,.842,0,4.842,.128,1.39,.063)
  box(g,cushion,0,1.048,0,4.728,.327,1.365,.157)
  box(g,cream,0,1.052,.676,4.454,.021,.028,.009)
  const linen=base=>{
    const fabric=surface(192,176,base,(c,w,h)=>{
      edgeShade(c,w,h)
      seam(c,w,h,26,'#fff4cb',3,28)
      for(let i=0;i<4;i++){
        const t=i*pi/2
        sprig(c,96+19*Math.cos(t),88+19*Math.sin(t),t+.18,.84,'#e5efba','#fffdf0')
      }
      tuft(c,96,88,32)
    },{grain:14,roughness:.9,relief:.023})
    fabric.name='terrace/sunlit'
    return fabric
  }
  const mint=linen('#69a08a'),apricot=linen('#ef916b')
  for(const [x,y,angle,c] of [[-1.622,1.694,.19,mint],[1.62,1.705,-.184,mint],[.836,1.574,-.4,apricot]]){
    const f=group(g,x,y,.052)
    f.rotation.z=angle
    box(f,c,0,0,0,1.118,1.011,.486,.194)
    ball(f,cream,0,0,.24,.064)
  }
}
function daisies(p,x,z,r,clay){
  const g=group(p,x,0,z);g.scale.setScalar(r)
  contact(g,0,.036,0,1.198,1.199)
  cyl(g,clay,0,.425,0,.478,.786,.341,28)
  ring(g,'#d28765',0,.098,0,.352,.028,true,24)
  cyl(g,'#e19670',0,.762,0,.514,.146,.52,20)
  cyl(g,'#503526',0,.844,0,.449,.038)
  for(let i=0;i<7;i++){
    const a=2.395*i,dx=.17*Math.sqrt(i)*Math.cos(a),dz=.17*Math.sqrt(i)*Math.sin(a),h=1.337+.557*Math.cos(i*3.44)**2
    pipe(g,trim,[[0,.822,0],[dx*.74,h*.706,dz*.7],[dx,h,dz]],.022,8)
    for(const sign of [-1,1])ball(g,i%2?trim:'#79a752',dx+.108*sign,1.143,dz,.089,.229,.061,8).rotation.z=-sign*.759
    const bloom=group(g,dx,h,dz)
    bloom.rotation.y=dx
    bloom.rotation.x=-.44
    for(let j=0;j<8;j++){
      const b=j*pi/4
      ball(bloom,cream,.116*Math.cos(b),.116*Math.sin(b),0,.051,.108,.033,7).rotation.z=b-pi/2
    }
    ball(bloom,'#ffc440',0,0,.027,.084,.084,.061,8)
  }
}
export function terrace(p,front){
  bay(p)
  hangingGarden(p)
  swing(p)
  nook(p)
  const clay=pottery('#c47451','#ffeab6','#fffcf4')
  clay.roughness=.64
  daisies(p,-2.958,1.186,1.19,clay)
  daisies(front,-2.342,1.958,.73,clay)
  daisies(p,2.925,1.097,1.187,clay)
  const can=group(front,1.768,0,2.045)
  contact(can,0,.03,0,1.317,1.091)
  cyl(can,pottery(sage,'#f5dea2','#fffef7'),0,.405,0,.383,.727,.499,24)
  cyl(can,trim,0,.77,0,.355,.03)
  for(const [y,r] of [[.762,.389],[.061,.493]])ring(can,brass,0,y,0,r,.025)
  ring(can,trim,.462,.467,0,.304,.058,false,24)
  pipe(can,sage,[[-.3,.21,0],[-.621,.407,0],[-.988,.923,0]],.098)
  cyl(can,brass,-1.027,.993,0,.183,.196,.1,18).rotation.z=.628
}
