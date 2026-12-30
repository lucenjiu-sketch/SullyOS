import * as T from 'three'
import {pi,material} from './geometry.js'

// Monochrome artwork for the die. The ink coverage is also used for the
// edges of the impression. Colour and reflections are evaluated on the book.
export function foilDie(c,rotation){
  c.fillStyle='#000'
  c.fillRect(0,0,1280,1024)
  c.lineJoin=c.lineCap='round'
  c.fillStyle=c.strokeStyle='#fff'
  function stroke(path,width=3){
    c.lineWidth=width
    c.stroke(new Path2D(path))
  }
  function drop(x,y,w,h,a=0){
    c.beginPath();c.ellipse(x,y,w,h,a,0,2*pi);c.fill()
  }
  function leaf(x,y,r,a){
    c.save();c.translate(x,y);c.rotate(a);c.scale(r/50,r/50)
    stroke('M0 0 Q-25 -26 2 -52 Q23 -22 0 0 M0 0 L2 -39',3.5)
    for(let j=0;j<3;j++){
      c.beginPath();c.moveTo(0,-9-j*7);c.lineTo(8,-18-j*7);c.stroke()
    }
    c.restore()
  }
  function rose(x,y,r){
    c.save();c.translate(x,y);c.rotate(rotation()*pi)
    c.scale(r/48,r/48)
    c.fillStyle='#000';drop(0,0,47,47)
    c.fillStyle='#fff'
    for(let j=0;j<4;j++){
      const petals=7-j
      c.rotate(.49)
      for(let k=0;k<petals;k++){
        c.rotate(2*pi/petals)
        stroke('M-24 -31 C-28 -56 -4 -45 7 -49 Q25 -47 24 -32 Q4 -43 -18 -30',3.6+j*.8)
      }
      c.scale(.72,.72)
    }
    drop(0,0,16,12)
    c.restore()
  }
  for(const [d,w] of [[23,2],[31,5],[42,2.5],[68,3]]){
    c.lineWidth=w;c.beginPath();c.roundRect(d,d,1280-d*2,1024-d*2,42);c.stroke()
  }
  c.setLineDash([2,10])
  c.lineWidth=3;c.beginPath();c.roundRect(55,55,1170,914,38);c.stroke()
  c.setLineDash([])
  for(const sx of [-1,1])for(const sy of [-1,1]){
    c.save();c.translate(sx<0?1212:68,sy<0?956:68);c.scale(sx,sy)
    for(let j=0;j<2;j++){
      stroke('M0 325 Q6 251 56 212 C147 136 65 81 38 121 C15 156 68 173 64 139 Q62 127 51 136',4)
      stroke('M7 307 Q17 244 76 204 C110 179 117 140 98 120 M2 386 Q8 274 112 202 Q189 151 135 112',2.4)
      for(let k=0;k<4;k++){
        leaf(14+k*20,278-k*22,42-k*3,.95)
        drop(6,321+k*13,4-k*.5,4-k*.5)
      }
      leaf(142,183,39,.87)
      leaf(106,97,40,1.81)
      c.transform(0,1,1,0,0,0)
    }
    stroke('M18 115 Q56 54 116 18 M0 180 Q60 12 180 0')
    for(const [x,y,r] of [[56,56,48],[115,24,27],[24,115,27],[18,178,19],[178,18,19]])rose(x,y,r)
    c.restore()
  }
  for(const s of [-1,1]){
    c.save();c.translate(640,0);c.scale(s,1)
    stroke('M0 353 C62 289 102 338 176 277 Q212 247 190 221 Q175 209 166 220 Q156 236 176 238')
    stroke('M36 316 C112 238 157 325 262 221 M0 351 Q33 319 65 333 Q153 348 223 281',2.3)
    for(let j=0;j<5;j++)leaf(85+j*26,307-j*j*3,36-j,1.3-j*.28)
    leaf(41,280,69,.37)
    leaf(71,278,48,.74)
    for(let j=0;j<9;j++)drop(195+j*11,280-4*j,4-j*.3,4-j*.3)
    for(const y of [396,638]){
      stroke('M76 '+y+' h329',2.5)
      for(let j=0;j<3;j++)drop(61-14*j,y,3.4,6+j*4,.52)
      drop(413,y,13,4)
    }
    stroke('M0 738 C25 724 27 686 78 694 C110 698 94 729 77 718 Q64 707 80 704 M0 738 Q42 777 101 743 Q138 723 188 737')
    for(let k=0;k<4;k++)leaf(18+24*k,748-k*1.8,30,2.24)
    leaf(123,733,39,.8)
    c.restore()
  }
  for(const [x,y,r] of [[521,279,27],[759,279,27],[572,288,38],[708,288,38],[640,263,63]])rose(x,y,r)
  for(const y of [396,638,741])drop(640,y,11,18)
  c.textAlign='center'
  c.font='bold 101px "Songti SC",SimSun,serif'
  c.fillText('记 忆 之 书',640,551)
}

// One seamless hide tile. The red channel carries grain height for bump
// mapping. Green supplies slower variation in the leather dye.
function hideGrain(){
  const side=256,buf=new Uint8Array(side*side*4)
  let seed=154
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const cells=44
  const points=Float32Array.from({length:cells*cells*2},()=>rand()*.84+.08)
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const u=x*cells/side,v=y*cells/side
    let first=10,next=10
    for(let j=Math.floor(v)-1;j<=Math.floor(v)+1;j++)for(let i=Math.floor(u)-1;i<=Math.floor(u)+1;i++){
      const k=2*((j+cells)%cells*cells+(i+cells)%cells)
      const d=(u-i-points[k])**2+(v-j-points[k+1])**2
      if(d<first){next=first;first=d}else if(d<next)next=d
    }
    const m=(x+y*side)*4
    buf[m]=52+136*Math.min(1,Math.sqrt(Math.max(0,next-first))*1.54)+rand()*54
    buf[m+1]=126+38*Math.sin(u*pi/4+Math.cos(v*pi/6))+17*Math.cos((v+u)*pi/3)+rand()*42
    buf[m+2]=0;buf[m+3]=255
  }
  const t=new T.DataTexture(buf,side,side)
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
  t.generateMipmaps=true;t.needsUpdate=true
  return t
}
export function leatherFinish(mask){
  mask.colorSpace=T.NoColorSpace
  const bumpMap=hideGrain()
  bumpMap.repeat.set(3.6,2.85)
  const hide=material('white',{map:mask,bumpMap,bumpScale:.014,roughness:.55})
  hide.name='book/leather'
  return hide
}

export const leatherColor=`
  float goldLeaf=smoothstep(.04,.96,texture2D(map,vMapUv).r);
  vec2 skin=texture2D(bumpMap,vBumpMapUv).rg;
  vec2 coarse=texture2D(bumpMap,vBumpMapUv*.54+vec2(.38,.07)).rg;
  vec2 side=min(vMapUv,1.-vMapUv)*vec2(1.25,1.);
  float margin=min(side.x,side.y);
  float piping=exp(-abs(margin-.017)*420.);
  float spineGroove=exp(-abs(vMapUv.y-.907)*280.);
  vec2 stepUV=vec2(.00087,-.0011);
  float lip=texture2D(map,vMapUv+stepUV).r-texture2D(map,vMapUv-stepUV).r;
  vec3 dye=mix(vec3(.069,.004,.014),vec3(.218,.015,.038),smoothstep(.00,.27,margin));
  dye*=.28+skin.x*.51+skin.y*.19+coarse.x*.38;
  dye*=1.-.17*exp(-abs(margin-.074)*680.);
  dye*=1.-.6*piping-.52*spineGroove;
  dye+=vec3(.039,.007,.005)*exp(-abs(vMapUv.y-.913)*230.);
  float seam=exp(-abs(margin-.076)*780.);
  dye+=vec3(.048,.016,.006)*seam;
  dye+=vec3(.09,.019,.01)*exp(-abs(margin-.020)*580.);
  // Rounded, burnished turn-in along the wrapped edge of the board.
  float facing=side.x<side.y?1.-2.*vMapUv.x:2.*vMapUv.y-1.;
  dye*=.41+.59*smoothstep(.0,.016,margin);
  dye+=vec3(.18,.056,.031)*max(0.,facing)*exp(-abs(margin-.006)*371.);
  dye*=1.-.47*lip;
  diffuseColor.rgb=mix(dye,vec3(1.,.634,.235),goldLeaf);
`
export const leatherResponse=`
  metalnessFactor=.89*goldLeaf;
  roughnessFactor=mix(.52+.16*skin.x,.27+.065*skin.y,goldLeaf);
`
export const foilReflection=`
  // A broad reflection of the window moves across the stamped recess
  // with the half-vector. It has no time input.
  vec3 reflectionRay=reflect(-normalize(vViewPosition),normal);
  vec3 reflected=transformNormalByInverseViewMatrix(reflectionRay,viewMatrix);
  vec3 rDesk=mat3(toDesk)*reflected;
  float band=dot(rDesk,vec3(.87,.05,.49))+.20;
  float flash=exp(-band*band*22.);
  vec3 gilt=vec3(1.,.67,.245)*(.26+.78*flash+.19*lip);
  outgoingLight=mix(outgoingLight,outgoingLight*.56+gilt*(.66+.62*sunPatch),goldLeaf);
`
