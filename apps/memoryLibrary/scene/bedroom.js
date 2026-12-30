import * as T from 'three'
import {pi,material,group,mesh,box,ball,cyl,pipe,ring,ivory,gold,cream} from './geometry.js'
import {pearl,brass,rose,glow,texture,woven,contact} from './finishes.js'

import {surface,edgeShade,sprig,tuft,inlay} from './atelier.js'

function bedSilk(){
  const silk=surface(512,288,'#c3a7de',(c,w,h)=>{
    // Rhombus quilting on the folded top and drop, with a separate hem.
    for(let y=0;y<263;y+=36)for(let x=(y/36%2)*32;x<=w;x+=64){
      tuft(c,x,y,18,.42)
      c.strokeStyle='#fff6eec4';c.lineWidth=1.6;c.setLineDash([3,3])
      c.beginPath();c.moveTo(x-32,y-36);c.lineTo(x,y);c.lineTo(x+32,y-36);c.stroke()
    }
    c.setLineDash([])
    c.fillStyle='#9170af';c.fillRect(0,253,w,35)
    c.fillStyle='#ffeac8';c.fillRect(0,252,w,3)
    for(let x=0;x<w;x+=32)sprig(c,x,276,.56,.54,'#f4d3ae','#fffcf3')
    edgeShade(c,w,h,'#59296547')
  },{relief:.03,roughness:.69,side:T.DoubleSide})
  silk.name='bedroom/sunlit'
  return silk
}
function fabric(color,ink,n=4){
  const f=material('white',{map:woven(color,ink,n),roughness:.86,side:T.DoubleSide})
  f.name='bedroom/sunlit'
  return f
}
// Sample the warp and weft over an actual hanging surface. Trims follow
// the same curves as the cloth, including the turned hem at the foot.
function drape(g,cloth,nu,nv,shape){
  const geo=new T.PlaneGeometry(1,1,nu,nv)
  const {position,uv}=geo.attributes
  for(let i=0;i<position.count;i++)position.setXYZ(i,...shape(uv.getX(i),uv.getY(i)))
  geo.computeVertexNormals()
  return mesh(g,geo,cloth)
}
function braid(g,m,r,n,point){
  pipe(g,m,Array.from({length:n+1},(_,i)=>point(i/n)),r,n*2)
}
function canopy(g,satin){
  // Crescent suspended in the opening of the two gathered curtains.
  const crescent=new T.Shape()
  crescent.absarc(0,0,.39,.82,2*pi-.82,false)
  crescent.absarc(.273,0,.39*Math.sin(.82),-pi/2,pi/2,true)
  const moon=mesh(g,new T.ExtrudeGeometry(crescent,{depth:.046,bevelThickness:.018,bevelSize:.017,bevelSegments:2}),
    material('#ffcf76',{metalness:.64,roughness:.25,emissive:'#ffb345',emissiveIntensity:.39}),0,3.48,.32)
  moon.rotation.z=-.29
  glow(g,-.08,3.49,.245,1.78,1.78,'#ffe5a3',.39)
  cyl(g,brass,0,4.35,.4,.011,1.09,undefined,8)
  for(const [x,y] of [[-.62,3.23],[.47,3.37],[.75,3.047]]){
    cyl(g,brass,x,(4.71+y)/2,.39,.009,4.71-y,undefined,6)
    for(const a of [0,pi/2])ball(g,brass,x,y,.39,.043,.177,.041,8).rotation.z=a
    ball(g,pearl,x,y+.21,.39,.037)
  }
  for(const s of [-1,1]){
    // A tied lower panel and a fan of folds cascading from the crown.
    const tail=(u,v)=>[s*(1.65+.08*Math.sin(v*pi)+(u-.5)*(.25+.53*(1-v))),
      .28+2.51*v+.044*Math.sin(30*u)*(1-v),.54+.087*Math.sin(31*u)+.13*(1-v)]
    const swag=(u,v)=>{
      const x=(.14+.33*u)*(1-v)+(1.51+.31*u)*v+.35*u*Math.sin(v*pi)
      return [s*x,4.97-2.22*v-(.54-.92*u)*Math.sin(v*pi),.63+.1*Math.cos(29*u)*Math.sin(v*pi)+.18*Math.sin(pi*v)+.12*(1-u)]
    }
    drape(g,satin,42,10,tail)
    drape(g,satin,46,20,swag)
    braid(g,brass,.022,26,t=>swag(.004,t))
    braid(g,ivory,.026,26,t=>swag(.045,t))
    for(let i=0;i<20;i++)ball(g,pearl,...swag(.02,i/20),.035,.044,.035,7)
    for(let i=0;i<3;i++)ring(g,brass,s*1.67,2.76+i*.048,.61,.203,.02,true,20)
    pipe(g,brass,[[s*1.67,2.79,.82],[s*1.48,2.59,.86],[s*1.52,2.36,.91]],.018,9)
    cyl(g,brass,s*1.52,2.27,.91,.046,.24,.102,14)
    ball(g,pearl,s*1.52,2.43,.91,.079)
    rose(g,s*1.66,2.78,.84,.158)
  }
  for(const y of [4.695,4.84])ring(g,brass,0,y,.57,.723,.041).scale.y=.75
  cyl(g,ivory,0,4.769,.57,.697,.14,.721).scale.z=.75
  for(let i=-4;i<=4;i++)ball(g,brass,.685*Math.sin(i*.32),4.9+.08*Math.cos(i*.74),.57+.538*Math.cos(i*.32),.042,.102,.045)
  rose(g,0,4.74,1.139,.157)
}
function bedding(g){
  const lilac=surface(224,136,'#ae8bcc',(c,w,h)=>{
    edgeShade(c,w,h)
    for(const s of [-1,1]){
      c.save();c.translate(w/2,h/2);c.scale(s,1)
      sprig(c,20,0,.32,1.05,'#ffdfae','#fffaf4')
      sprig(c,19,2,1.29,.83,'#f3d4b4','#f9ddd7')
      c.restore()
    }
    tuft(c,112,68,44)
  },{relief:.026})
  lilac.name='bedroom/sunlit'
  const white=fabric('#fffaf6','#dfb5db57',7)
  const plum=material('#896398',{roughness:.65})
  const padded=material('white',{map:texture(384,192,(c,w,h)=>{
    c.fillStyle='#c1a7d8';c.fillRect(0,0,w,h)
    for(let j=0;j<5;j++)for(let i=0;i<9;i++){
      const x=(i+j%2*.5)*48,y=j*48
      const shade=c.createRadialGradient(x,y,0,x,y,29)
      shade.addColorStop(0,'#522756c8');shade.addColorStop(.55,'#82509520');shade.addColorStop(1,'#ecaaf400')
      c.fillStyle=shade;c.fillRect(x-29,y-29,58,58)
    }
  })})
  for(const s of [-1,1])for(const z of [.34,2.27]){
    cyl(g,ivory,s*1.46,.27,z,.102,.49,.066,12)
    ball(g,brass,s*1.46,.09,z,.078)
  }
  box(g,ivory,0,.46,1.35,3.31,.36,2.22,.094)
  box(g,brass,0,.351,1.35,3.332,.049,2.237,.019)
  box(g,white,0,.87,1.36,3.28,.577,2.16,.16)
  box(g,ivory,0,1.42,.36,3.14,2,.3,.148)
  box(g,padded,0,1.65,.51,2.93,1.43,.29,.143)
  ball(g,ivory,0,2.23,.347,1.44,.52,.154,30)
  ball(g,plum,0,2.179,.478,1.36,.446,.156,26)
  for(let j=0;j<2;j++)for(let i=-3;i<=3;i++){
    ball(g,pearl,(i+.5*(j-1))*.366,2.004+j*.179,.661,.035,.035,.031,7)
  }
  for(const r of [.044,.093]){
    braid(g,r>.05?ivory:brass,r,28,t=>[(t-.5)*3,2.29+.457*Math.sin(pi*t)**2,.59-(r>.05?.061:0)])
  }
  rose(g,0,2.73,.667,.162)
  for(const s of [-1,1]){
    box(g,white,s*.697,1.663,.828,1.367,.972,.451,.212).rotation.z=s*.098
    const pillow=group(g,s*.68,1.598,1.119)
    pillow.rotation.z=-s*.138
    box(pillow,lilac,0,0,0,1.107,.69,.463,.217)
    braid(pillow,cream,.014,32,t=>[.458*Math.sign(Math.cos(2*pi*t))*Math.abs(Math.cos(2*pi*t))**.63,
      .246*Math.sign(Math.sin(2*pi*t))*Math.abs(Math.sin(2*pi*t))**.63,.207])
    rose(pillow,0,0,.24,.144)
  }
  // Quilt runs over the top of the mattress, curls and hangs down its front.
  const quilt=(u,v)=>{
    const a=Math.min(1,v/.41),x=(u-.5)*3.43
    const edge=Math.max(0,(Math.abs(x)-1.52)/.195)
    const fold=.032*Math.cos(u*45)+.023*Math.cos(u*82+v*4)
    return [x,1.244-.63*(1-a)**1.48-.33*edge**2+.38*fold+.03*Math.sin(v*13),
      2.515-.062*a*a-Math.max(0,v-.41)*1.84+fold*(1-a)]
  }
  drape(g,bedSilk(),88,30,quilt)
  for(const [v,m,r] of [[.013,ivory,.038],[.081,brass,.016],[.7,cream,.023]])braid(g,m,r,68,u=>quilt(u,v))
  for(let i=0;i<19;i++){
    braid(g,cream,.016,7,t=>{
      const [x,y,z]=quilt((i+t)/19,.006)
      return [x,y-.074*Math.sin(pi*t),z+.02]
    })
  }
  box(g,white,0,1.266,1.589,3.35,.196,.43,.095)
  pipe(g,plum,[[-1.6,1.287,1.8],[0,1.275,1.811],[1.59,1.287,1.8]],.013)
}
function bedside(p){
  const g=group(p,-2.97,0,.81)
  contact(g,0,.047,0,1.41,1.23,.68)
  for(const s of [-1,1])for(const z of [-.3,.3])ball(g,brass,s*.361,.173,z,.075,.158,.075)
  box(g,ivory,0,.671,0,.946,.782,.813,.06)
  const drawer=inlay('#fff9eb','#bd9157','#ad80b8')
  for(const y of [.5,.854]){
    box(g,drawer,0,y,.409,.825,.298,.084,.031)
    ball(g,brass,0,y,.49,.069)
  }
  box(g,brass,0,1.07,0,1.012,.058,.87,.026)
  box(g,cream,0,1.128,0,1.058,.082,.918,.038)
  cyl(g,brass,0,1.212,0,.228,.085)
  ball(g,pearl,0,1.478,0,.187,.26,.187)
  for(const y of [1.31,1.65])ring(g,brass,0,y,0,.146,.015)
  cyl(g,brass,0,1.81,0,.039,.45)
  const linen=material('#fff5e0',{emissive:'#ffcd87',emissiveIntensity:.54,side:T.DoubleSide})
  drape(g,linen,72,4,(u,v)=>{
    const r=.434-.183*v+.021*Math.cos(u*36*pi)
    return [Math.cos(u*2*pi)*r,1.89+.55*v,Math.sin(u*2*pi)*r]
  })
  for(const [y,r] of [[1.89,.439],[2.44,.256]])ring(g,brass,0,y,0,r,.024)
  ball(g,brass,0,2.493,0,.065)
  glow(g,0,2.045,-.54,2.25,2.67,'#ffd593',.65)
}
export function bedroom(p,front){
  box(p,fabric('#e4dcf5','#b18fce42',11),0,2.79,0,7.71,5.56,.08)
  for(const y of [.19,4.93,5.085])box(p,ivory,0,y,.067,7.53,.083,.06)
  for(const x of [-3.56,-2.43,1.376,3.56])box(p,brass,x,2.68,.067,.031,4.9,.026)
  canopy(group(p,-.62,0,0),fabric('#ac8acb','#fff0ff4e',8))
  bedding(group(p,-.62,0,0))
  bedside(p)
  const basket=group(front,2.41,0,1.33)
  contact(basket,0,.04,0,1.38,.89)
  const fluted=surface(288,96,'#fffaf5',(c,w,h)=>{
    for(let x=0;x<w;x+=12){
      c.fillStyle='#b091a755';c.fillRect(x,0,3,h)
      c.fillStyle='#ffffff';c.fillRect(x+3,0,2,h)
    }
    c.fillStyle='#9974b4';c.fillRect(0,12,w,7)
    c.fillStyle='#e9bf83';c.fillRect(0,22,w,2)
  },{grain:3,relief:.018,roughness:.32})
  cyl(basket,fluted,0,.423,0,.51,.767,.363)
  for(const y of [.084,.775])ring(basket,brass,0,y,0,y<.1?.373:.504,.029)
  for(let j=0;j<9;j++){
    const a=j*2.4,r=.151*Math.sqrt(j)
    const x=r*Math.cos(a),z=r*Math.sin(a),y=1.67-.34*r-.066*(j%3)
    pipe(basket,'#719379',[[0,.56,0],[x*.67,1,z*.7],[x,y,z]],.021,8)
    ball(basket,'#739982',x*.79,1.09,z*.78,.075,.28,.061).rotation.z=-x*1.53
    const flower=group(basket,x,y,z)
    flower.rotation.z=-x*.78
    for(let i=0;i<5;i++){
      const petal=group(flower)
      petal.rotation.y=2*pi*i/5
      ball(petal,i%2?'#edccfa':j%2?'#b38ad8':'#dfb6ed',0,.012,.072,.093,.206,.045,9).rotation.x=.13+i*.031
    }
    ball(flower,'#b787d8',0,.035,0,.09,.157,.09,9)
  }
  return fabric('#bdb1d9','#fff8eb99',6)
}
