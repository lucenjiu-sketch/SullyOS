import {material,pi} from './geometry.js'
import {texture} from './finishes.js'

// The weave and grain are baked into the small colour maps once. Use a
// private sequence so that a change in stitching never moves a desk rose.
export function surface(w,h,base,paint,{grain=12,roughness=.76,relief=0,...options}={}){
  const map=texture(w,h,(c,w,h)=>{
    c.fillStyle=base;c.fillRect(0,0,w,h)
    c.lineCap=c.lineJoin='round'
    paint(c,w,h)
    if(!grain)return
    const pixels=c.getImageData(0,0,w,h),a=pixels.data
    let seed=131
    for(let i=0;i<a.length;i+=4){
      seed=Math.imul(seed,1664525)+1013904223>>>0
      const d=grain*((seed>>>24)/128-1)
      a[i]+=d;a[i+1]+=d;a[i+2]+=d
    }
    c.putImageData(pixels,0,0)
  })
  return material('white',{map,roughness,...(relief?{bumpMap:map,bumpScale:relief}:{}),...options})
}

export function edgeShade(c,w,h,shadow='#35162d65'){
  for(const horizontal of [true,false]){
    const g=c.createLinearGradient(0,0,horizontal?w:0,horizontal?0:h)
    for(const t of [0,1]){
      g.addColorStop(t,shadow)
      g.addColorStop(t ? .85 : .15,'transparent')
    }
    c.fillStyle=g;c.fillRect(0,0,w,h)
  }
}

export function seam(c,w,h,inset,color,weight=2,r=9){
  c.lineWidth=weight;c.strokeStyle=color
  c.beginPath();c.roundRect(inset,inset,w-2*inset,h-2*inset,r);c.stroke()
}

// Padded button well and the four shorter creases that pull towards it.
export function tuft(c,x,y,r,strength=1){
  c.save();c.globalAlpha*=strength;c.translate(x,y)
  const g=c.createRadialGradient(0,0,0,0,0,r)
  g.addColorStop(0,'#170e23ca');g.addColorStop(.46,'#24091a49')
  g.addColorStop(.81,'#ffefd916');g.addColorStop(1,'transparent')
  c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r)
  c.rotate(pi/4)
  for(let i=0;i<4;i++){
    c.fillStyle='#220e243f'
    c.beginPath();c.moveTo(0,-r*.1);c.lineTo(r,0);c.lineTo(0,r*.06);c.fill()
    c.rotate(pi/2)
  }
  c.restore()
}

export function sprig(c,x,y,angle,size,leaves,petals){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size)
  c.lineWidth=2;c.strokeStyle=c.fillStyle=leaves
  c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(21,-6,30,-39);c.stroke()
  for(const [a,b,t] of [[11,-6,-1.57],[13,-7,.17],[21,-17,-1.86],[24,-22,-.32]]){
    c.save();c.translate(a,b);c.rotate(t)
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(7,-9,17,0);c.quadraticCurveTo(8,7,0,0);c.fill();c.restore()
  }
  c.translate(30,-39)
  for(let i=0;i<5;i++){
    c.rotate(pi*.4);c.fillStyle=petals
    c.beginPath();c.ellipse(0,-7,4.6,7,0,0,2*pi);c.fill()
  }
  c.fillStyle='#ecb35f';c.beginPath();c.arc(0,0,4,0,2*pi);c.fill();c.restore()
}

// Decorative face inset behind a physical handle. Mirrored flourishes
// leave the middle clear so the handle remains readable on a small screen.
export function inlay(base,trim,petal){
  return surface(256,88,base,(c,w,h)=>{
    edgeShade(c,w,h)
    seam(c,w,h,8,trim,4);seam(c,w,h,14,trim,1)
    for(const side of [-1,1]){
      c.save();c.translate(w/2,h/2);c.scale(side,1)
      sprig(c,21,4,.74,1.14,trim,petal)
      c.restore()
    }
  },{grain:5,roughness:.39,relief:.018})
}

export function pottery(base,leaf,flower){
  return surface(384,128,base,(c,w,h)=>{
    for(let i=0;i<32;i++){
      const g=c.createLinearGradient(i*12,0,i*12+12,0)
      g.addColorStop(0,'#4f202426');g.addColorStop(.47,'#fff6ea20');g.addColorStop(1,'#4f202426')
      c.fillStyle=g;c.fillRect(i*12,0,12,h)
    }
    c.fillStyle=leaf
    for(const y of [17,24,102,109])c.fillRect(0,y,w,3)
    for(let x=0;x<w;x+=64)sprig(c,x+5,82,.32,1.06,leaf,flower)
  },{grain:4,roughness:.29,relief:.014})
}
