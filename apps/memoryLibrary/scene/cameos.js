import {leatherColor,foilReflection} from './bookFinish.js'

// The four rose dies come from the closed book. Keep the original mask intact.
function corners(die){
  const plate=document.createElement('canvas')
  plate.width=1280;plate.height=1024
  const c=plate.getContext('2d')
  c.drawImage(die,0,0,1280,1024)
  const pixels=c.getImageData(0,0,1280,1024)
  const p=pixels.data
  for(let i=0;i<p.length;i+=4){
    const x=Math.abs((i/4)%1280-640),y=Math.abs(Math.floor(i/5120)-512)
    p[i+3]=(x>440||y>431||x+y>680)?p[i]:0
  }
  c.putImageData(pixels,0,0)
  return plate
}
const hair=[
  'M-82 -45 C-168 -125 -39 -206 54 -137 Q118 -116 105 -39 Q73 -100 28 -79 Q-2 -53 3 -9 Q-21 -46 -42 -17 Q-61 11 -37 50 Q-85 31 -95 -27Z',
  'M-84 29 Q-126 -29 -95 -91 L-119 -77 Q-96 -137 -36 -145 L-59 -164 Q-11 -167 14 -149 Q96 -153 115 -92 L130 -107 Q132 -40 77 -32 L89 -69 Q64 -22 24 -13 L37 -46 Q-5 -40 -6 27 Q-25 -25 -43 -2 L-52 65Z',
  'M-53 28 Q-117 53 -111 -60 Q-107 -154 -15 -150 Q90 -166 106 -66 Q64 -81 45 -120 Q53 -71 70 -51 Q25 -60 18 -106 Q29 -29 -21 -11 Q-47 18 -48 132Z',
  'M-77 24 Q-149 -63 -94 -88 Q-121 -128 -65 -131 Q-55 -183 -8 -151 Q36 -186 54 -137 Q115 -158 100 -104 Q147 -93 98 -43 Q105 -85 64 -69 Q13 -89 3 -28 Q-32 -55 -45 -16 L-34 49Z'
]
function cameo(c,index,ink,gilt){
  const ellipse=(x,y,w,h,color,a=0)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,a,0,2*Math.PI);c.fill()
  }
  const path=(d,color)=>{c.fillStyle=color;c.fill(new Path2D(d))}
  const line=(d,color,width)=>{c.lineWidth=width;c.strokeStyle=color;c.stroke(new Path2D(d))}
  const style=index%4
  for(const [r,color] of [[28,'#2c242a66'],[24,gilt],[14,ink],[8,gilt],[0,ink]]){
    ellipse(0,0,194+r,238+r,color)
  }
  for(let i=0;i<72;i++){
    const a=2*Math.PI*i/72
    ellipse(212*Math.cos(a),256*Math.sin(a),3.6,3.6,'#fbf5e6')
  }
  c.save()
  const sky=c.createLinearGradient(0,-240,55,232)
  sky.addColorStop(0,'#b3815b');sky.addColorStop(.38,'#f7d79e');sky.addColorStop(.7,'#fff5d5');sky.addColorStop(1,'#d49060')
  ellipse(0,0,194,238,sky)
  c.clip()
  c.scale(index%2?-1:1,1)
  ellipse(74,-53,96,96,'#fff9dd99')
  for(const [x,y,r] of [[-108,-130,14],[124,42,15],[58,-172,12],[-148,73,9]]){
    c.save();c.translate(x,y);c.scale(r,r)
    path('M0 -1.6Q0 0 1 0Q0 0 0 1.6Q0 0 -1 0Q0 0 0 -1.6','#fffcec');c.restore()
  }
  const dark='#35252c'
  if(style===0){
    ellipse(-102,-51,56,59,dark)
    ellipse(-119,-92,37,36,dark)
    line('M-91 -42 C-179 47 -31 37 -99 114 M-80 -31 Q-125 0 -82 54',dark,6)
  }
  if(style===2)path('M-103 -59 Q-145 73 -73 94 Q-120 70 -113 43 Q-79 139 -162 182 L-10 186 L3 -37Z',dark)
  path('M-193 248 Q-170 171 -94 141 Q-9 115 -67 41 C-178 -73 -52 -186 48 -119 Q85 -101 78 -44 L75 -25 Q76 -17 98 8 Q103 18 82 20 L81 31 Q84 36 73 40 Q82 47 76 52 L71 54 Q82 85 57 83 L26 80 Q10 111 52 141 Q162 177 170 249Z',ink)
  path(hair[style],dark)
  line('M-87 -106 Q-52 -161 14 -134 M-91 -86 Q-74 -122 -26 -132 M-67 4 Q-88 -24 -57 -67','#fde4a453',4)
  path('M68 -14 L89 -20 L72 -8Z',ink)
  path('M-59 102 Q-10 139 38 107 L65 145 L144 187 L156 244 H-178 L-141 176 L-71 140Z',dark)
  line('M-65 119 Q-5 148 43 119 M-103 153 Q-29 166 16 228 M33 154 L44 199 L69 152','#deb177',5)
  if(style%2===0){
    for(let j=0;j<6;j++){
      const a=j*Math.PI/3
      ellipse(-84+19*Math.cos(a),-58+19*Math.sin(a),18,10,'#dfae70',a)
    }
    ellipse(-84,-58,11,11,'#fff5c9')
    line('M-12 26 V54','#edc791',3)
    ellipse(-12,55,7,10,'#fff9de')
  }else{
    path('M6 141L61 171L63 141L10 169Z','#a16041')
    ellipse(37,155,9,10,'#f2cf84')
  }
  c.restore()
  for(const s of [-1,1]){
    c.save();c.scale(s,1)
    line('M53 261 Q284 218 268 -52 M242 138 Q281 60 352 78 C433 98 375 163 355 135 Q343 113 368 113',gilt,6)
    for(let j=0;j<9;j++){
      const a=.28+j*.18,x=270*Math.cos(a-.48),y=260*Math.sin(a-.48)
      ellipse(x+19,y,12,33,gilt,a+.3)
      if(j<7)ellipse(x-11,y+30,8,24,gilt,a-1.28)
    }
    for(let i=0;i<5;i++)ellipse(334+i*23,-12,8-i,8-i,gilt)
    c.restore()
  }
}

// One canvas per binding, shared by the scrolling button and the single 3D lid.
export function bindings(model){
  const mat=model.leather.material
  const plate=corners(mat.map.image)
  const goldPlate=document.createElement('canvas')
  goldPlate.width=960;goldPlate.height=768
  const gp=goldPlate.getContext('2d')
  gp.scale(960/1280,960/1280)
  const plateGild=gp.createLinearGradient(50,110,1200,850)
  ;['#c9ad82','#f3e5c8','#d2b78e','#efe0c1','#f7edd6','#ccb085','#f1e2c4'].forEach((v,i)=>plateGild.addColorStop(i/6,v))
  gp.drawImage(plate,0,0)
  gp.globalCompositeOperation='source-in'
  gp.fillStyle=plateGild;gp.fillRect(0,0,1280,1024)
  const grainTile=document.createElement('canvas')
  grainTile.width=256;grainTile.height=256
  const gc=grainTile.getContext('2d')
  const gimg=gc.createImageData(256,256)
  let grainSeed=1
  for(let i=0;i<gimg.data.length;i+=4){
    grainSeed=Math.imul(grainSeed,1664525)+1013904223>>>0
    const delta=(grainSeed/4294967296-.5)*24
    const v=delta>=0?255:0
    gimg.data[i]=v;gimg.data[i+1]=v;gimg.data[i+2]=v
    gimg.data[i+3]=Math.min(255,Math.round(Math.abs(delta)*2))
  }
  gc.putImageData(gimg,0,0)
  const compile=mat.onBeforeCompile
  mat.onBeforeCompile=shader=>{
    compile(shader)
    shader.fragmentShader=shader.fragmentShader.replace(leatherColor,`
      vec3 printColor=texture2D(map,vMapUv).rgb;
      vec2 skin=texture2D(bumpMap,vBumpMapUv).rg;
      float goldLeaf=smoothstep(.32,.76,printColor.r)*smoothstep(.08,.25,printColor.g-printColor.b);
      float lip=(texture2D(map,vMapUv+vec2(.001,-.001)).r-texture2D(map,vMapUv-vec2(.001,-.001)).r);
      diffuseColor.rgb=printColor*(.84+.19*skin.x-.15*lip);
    `).replace(foilReflection,foilReflection+`
      outgoingLight=mix(printColor,outgoingLight,.28+.44*goldLeaf);
    `)
  }
  return (name,[dark,light],index,portrait,large=false)=>{
    const el=document.createElement('canvas')
    el.width=large?960:480;el.height=large?768:384
    const c=el.getContext('2d')
    c.scale(el.width/1280,el.width/1280)
    const dye=c.createRadialGradient(600,420,90,640,512,860)
    dye.addColorStop(0,light);dye.addColorStop(.72,dark);dye.addColorStop(1,dark)
    c.fillStyle=dye;c.fillRect(0,0,1280,1024)
    const ridge=c.createLinearGradient(0,0,0,122)
    for(const [s,color] of [[0,'#1c161e52'],[.16,'#ffffff26'],[.6,'#ffe8cc10'],[.78,'#1c161e30'],[.87,'#ffe4cc18'],[1,'#0000']])ridge.addColorStop(s,color)
    c.fillStyle=ridge;c.fillRect(0,0,1280,122)
    const gild=c.createLinearGradient(50,110,1200,850)
    ;['#c9ad82','#f3e5c8','#d2b78e','#efe0c1','#f7edd6','#ccb085','#f1e2c4'].forEach((v,i)=>gild.addColorStop(i/6,v))
    c.shadowColor='#1a141d55';c.shadowOffsetY=2;c.shadowBlur=2
    c.save();c.globalAlpha=.86
    c.drawImage(goldPlate,0,0,1280,1024)
    c.restore()
    c.save();c.translate(640,403)
    cameo(c,index,dark,gild)
    if(portrait){
      c.beginPath()
      c.ellipse(0,0,194,238,0,0,Math.PI*2)
      c.clip()
      const scale=Math.max(388/portrait.naturalWidth,476/portrait.naturalHeight)
      const w=portrait.naturalWidth*scale,h=portrait.naturalHeight*scale
      c.drawImage(portrait,-w/2,-h/2,w,h)
    }
    c.restore()
    c.textAlign='center'
    c.font='500 136px "Songti SC",SimSun,serif'
    c.fillStyle=gild
    const letters=Array.from(name)
    c.fillText(letters.length>8?letters.slice(0,7).join('')+'…':letters.join(' '),640,845,644)
    for(const sign of [-1,1]){
      c.save();c.translate(640,794);c.scale(sign,1)
      const start=Math.min(360,106+letters.length*72)
      c.fillRect(start,0,386-start,5)
      c.beginPath();c.ellipse(start-25,2,16,10,0,0,2*Math.PI);c.fill()
      c.restore()
    }
    c.save()
    c.setTransform(1,0,0,1,0,0)
    c.shadowColor='transparent';c.shadowOffsetY=0;c.shadowBlur=0
    const pat=c.createPattern(grainTile,'repeat')
    if(pat){c.fillStyle=pat;c.fillRect(0,0,el.width,el.height)}
    c.restore()
    el.setAttribute('aria-hidden','true')
    return el
  }
}
