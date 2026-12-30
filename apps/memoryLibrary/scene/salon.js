import * as T from 'three'
import {pi,material,group,mesh,box,ball,cyl,pipe,ring,plane,ivory,cream,gold} from './geometry.js'
import {texture,woven,brass,pearl,glow,contact} from './finishes.js'

// A private, windowless listening room. The star chart is framed artwork.
import {surface,edgeShade,tuft} from './atelier.js'

function constellation(p){
  const map=texture(480,228,(c,w,h)=>{
    const g=c.createRadialGradient(220,138,8,240,100,266)
    g.addColorStop(0,'#6389af');g.addColorStop(1,'#14264d')
    c.fillStyle=g;c.fillRect(0,0,w,h)
    c.lineWidth=1;c.strokeStyle='#f4dbac75'
    for(let r=46;r<248;r+=36){
      c.beginPath();c.arc(240,123,r,0,2*pi);c.stroke()
    }
    for(let j=0;j<170;j++){
      c.fillStyle=j%3?'#ffe4ace8':'#e7faff'
      c.beginPath();c.arc((j*97.4)%w,(j*j*18.87)%h,.8+j%4*.34,0,pi*2);c.fill()
    }
    c.strokeStyle='#ffe8ab';c.lineWidth=2.4
    c.stroke(new Path2D('M46 138L102 66 175 91 239 68 289 123 389 91 423 164 323 185 289 123'))
    for(const [x,y] of [[46,138],[102,66],[175,91],[239,68],[289,123],[389,91],[423,164],[323,185]]){
      c.save();c.translate(x,y);c.fillStyle='#fff1c6'
      c.fill(new Path2D('M0 -17 Q1 -2 13 0 Q1 2 0 17 Q-1 2 -13 0 Q-1 -2 0 -17'));c.restore()
    }
  })
  const g=group(p,-.91,3.89,.126)
  box(g,brass,0,0,0,3.17,1.66,.096,.035)
  box(g,'#172439',0,0,.051,3.049,1.55,.043)
  box(g,gold,0,0,.085,2.976,1.48,.041)
  plane(g,new T.MeshBasicMaterial({map}),0,0,.111,2.92,1.416)
  for(const s of [-1,1])for(const t of [-1,1])ball(g,brass,1.52*s,.773*t,.11,.064,.064,.043,8)
}
function piano(p,front){
  const g=group(p,-.91,0,.142)
  const lacquer=surface(256,144,'#293c64',(c,w,h)=>{
    edgeShade(c,w,h,'#0a071ba6')
    for(let j=0;j<h;j+=2){
      c.strokeStyle=j%6?'#08071a16':'#a1bff421'
      c.beginPath();c.moveTo(0,j);c.bezierCurveTo(84,j+4,142,j-7,256,j);c.stroke()
    }
  },{roughness:.31,metalness:.22,grain:5})
  const ebony=material('#151422',{roughness:.32})
  const gilt=material('#eed39c',{roughness:.39,metalness:.55})
  contact(g,0,.021,.61,4.58,1.91,.75)
  box(g,lacquer,0,1.374,.344,3.856,2.53,.626,.069)
  for(const y of [.179,1.362,2.597]){
    box(g,ebony,0,y,.393,3.986,.127,.771,.029)
    box(g,gilt,0,y+.039,.79,3.956,.022,.026)
  }
  for(const s of [-1,1]){
    box(g,lacquer,1.861*s,1.41,.743,.172,2.342,.27,.036)
    box(g,gilt,1.861*s,1.96,.882,.034,1.01,.02)
    cyl(g,lacquer,s*1.752,.714,1.135,.096,1.218,.069,16)
    for(const y of [.139,1.125,1.259])cyl(g,brass,s*1.752,y,1.135,.114,.079,undefined,14)
    ball(g,lacquer,s*1.752,1.012,1.135,.148,.153,.148)
    box(g,lacquer,1.815*s,1.483,1.011,.17,.29,.662,.045)
    for(const y of [1.79,2.389])box(g,gilt,1.211*s,y,.686,.894,.021,.026)
    for(const x of [.77,1.655])box(g,gilt,x*s,2.09,.686,.021,.611,.024)
    const arabesque=ring(g,gilt,s*1.21,2.09,.704,.17,.019,false,24)
    arabesque.scale.x=1.61
    // Rays sit inside the oval mouldings and catch light as the stage turns.
    for(let i=0;i<8;i++){
      const t=i*pi/4
      ball(g,gilt,s*1.21+.116*Math.cos(t),2.09+.079*Math.sin(t),.695,.076,.017,.013,8).rotation.z=t
    }
    ball(g,brass,s*1.21,2.09,.716,.055)
    pipe(g,gilt,[[s*.29,.469,.67],[s*.66,.589,.67],[s*1.152,.759,.67],
      [s*1.48,.721,.67],[s*1.453,.569,.67],[s*1.328,.613,.67]],.016,20)
  }
  box(g,lacquer,0,1.354,1.011,3.811,.155,.765,.043)
  box(g,brass,0,1.322,1.391,3.704,.032,.019)
  for(let i=0;i<28;i++){
    const x=(i-13.5)*.122
    box(g,cream,x,1.465,1.012,.117,.097,.636)
    if(![2,6].includes(i%7))box(g,ebony,x+.061,1.552,.89,.065,.101,.394)
  }
  for(const s of [-1,0,1])box(g,brass,s*.169,.173,.921,.098,.084,.393,.036)
  const frames={}
  for(const s of [-1,1]){
    const f=group(g,s*.327,2.027,.75)
    f.rotation.z=s*.089
    box(f,ivory,0,0,0,.584,.792,.033)
    const postcard=texture(96,116,(c,w,h)=>{
      const sky=c.createLinearGradient(0,0,0,h)
      sky.addColorStop(0,s>0?'#865b95':'#5997bb')
      sky.addColorStop(.67,s>0?'#ffc590':'#e5faff')
      c.fillStyle=sky;c.fillRect(0,0,w,h)
      c.fillStyle='#fff4ce';c.beginPath();c.arc(48+16*s,36,17,0,2*pi);c.fill()
      c.fillStyle=s>0?'#8a5670':'#5d9089'
      c.fill(new Path2D('M0 81 L36 47 L93 96 L96 116 H0Z'))
      c.fillStyle=s>0?'#58345a':'#375475'
      c.fill(new Path2D('M0 100 L69 66 L96 82 V116 H0Z'))
    })
    const photo=plane(f,new T.MeshBasicMaterial({map:postcard}),0,.044,.024,.489,.585)
    photo.userData.live=true
    frames[s<0?'character':'user']=photo
    ball(f,brass,0,.351,.06,.037)
  }
  const bench=group(front,-.91,0,1.987)
  contact(bench,0,.035,0,2.42,1.11,.7)
  for(const x of [-.763,.763])for(const z of [-.241,.241]){
    cyl(bench,lacquer,x,.341,z,.066,.59,.042,10)
    ball(bench,brass,x,.087,z,.062)
  }
  box(bench,gilt,0,.644,0,1.868,.115,.711,.046)
  const velvet=surface(384,56,'#5979a3',(c,w,h)=>{
    edgeShade(c,w,h)
    for(let i=-3;i<=3;i++)tuft(c,192+i*50,31,26,.57)
  },{grain:16,roughness:.9,relief:.021})
  box(bench,velvet,0,.793,0,1.977,.266,.83,.128)
  for(let j=-3;j<=3;j++)ball(bench,pearl,j*.251,.781,.415,.029)
  return frames
}
function phonograph(p){
  const g=group(p,2.318,0,.91)
  g.rotation.y=-.19
  const oak='#744431'
  contact(g,0,.02,0,2.23,1.461,.69)
  for(const x of [-.63,.63])for(const z of [-.39,.39])cyl(g,brass,x,.227,z,.093,.398,.048,12)
  box(g,oak,0,.957,0,1.59,1.245,1.014,.068)
  for(const y of [.434,1.548])box(g,gold,0,y,0,1.647,.066,1.071,.018)
  box(g,'#42283a',0,.97,.517,1.346,.889,.048)
  for(let j=-5;j<=5;j++)box(g,'#a36a43',j*.113,.96,.563,.048,.836,.047,.018)
  ring(g,brass,0,.967,.615,.29,.031,false)
  ball(g,brass,0,.967,.614,.081)
  cyl(g,'#191824',0,1.629,.033,.483,.072)
  cyl(g,brass,0,1.669,.033,.15,.026)
  pipe(g,brass,[[.51,1.605,-.3],[.55,2.16,-.32],[.38,2.45,-.314],[.171,2.574,-.176]],.082)
  pipe(g,brass,[[.51,1.91,-.3],[.282,1.875,.126],[.196,1.68,.231]],.033)
  // Fluted brass horn with a recessed throat and a rolled, scalloped lip.
  const horn=group(g,.191,2.556,-.173)
  horn.rotation.set(-.83,-.353,0)
  const geo=new T.PlaneGeometry(1,1,72,18),{position,uv}=geo.attributes
  const colors=[]
  const profile=(u,t)=>{
    const a=u*2*pi,r=.087+.225*t+.527*t**3+.039*t*t*Math.sin(a*12)
    return [r*Math.cos(a),r*Math.sin(a),1.194*t]
  }
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i),v=uv.getY(i)
    position.setXYZ(i,...profile(u,v))
    const color=new T.Color('#48221d').lerp(new T.Color('#ffcf73'),v*v)
    color.multiplyScalar(.79+.26*Math.sin(24*pi*u))
    colors.push(color.r,color.g,color.b)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  mesh(horn,geo,material('white',{vertexColors:true,metalness:.49,roughness:.35,side:T.DoubleSide}))
  pipe(horn,brass,Array.from({length:73},(_,i)=>profile(i/72,1)),.034,96)
  ball(horn,'#2a1521',0,0,.15,.143,.143,.032)
}
export function salon(p,front){
  const blue=material('white',{map:woven('#425980','#b3cff537',10)})
  box(p,blue,0,2.78,0,7.71,5.56,.08)
  for(const x of [-3.48,-2.737,.925,3.41])box(p,brass,x,2.623,.074,.035,5.055,.055)
  for(const y of [.16,2.87,4.971])box(p,gold,0,y,.082,7.48,.056,.062)
  box(p,'#34446b',0,1.456,.054,7.415,2.678,.043)
  constellation(p)
  const frames=piano(p,front)
  phonograph(p)
  for(const [x,h,r] of [[-3.103,3.468,.256],[1.503,4.208,.286],[2.358,4.474,.166],[3.072,3.951,.218]]){
    cyl(p,brass,x,(5.41+h)/2,.416,.018,5.41-h,undefined,8)
    cyl(p,brass,x,h+r*.942,.416,.118,.139)
    ball(p,new T.MeshBasicMaterial({color:'#fff0bf'}),x,h,.416,r,r*1.18,r,18)
    ring(p,brass,x,h,.416,r+.014,.02)
    glow(p,x,h,.128,r*6.55,r*7.14,'#ffcb75',.57)
  }
  return frames
}
