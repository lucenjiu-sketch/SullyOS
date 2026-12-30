import type { LibraryFrame, LibraryPortrait } from '../../types'

export const neutral = {x:0,y:0,zoom:1}
export const frameSize = (slot:LibraryFrame) => slot==='mirror' ? [512,598] : [416,498]
const clamp=(v:number,max:number)=>Math.max(-max,Math.min(max,Number.isFinite(v)?v:0))

// A crop is measured relative to the aperture, so the small stage texture
// and the enlarged preview have exactly the same visible rectangle.
export function cropRect(slot:LibraryFrame, image:Pick<HTMLImageElement,'naturalWidth'|'naturalHeight'>, crop:LibraryPortrait){
  const [w,h]=frameSize(slot)
  const zoom=Math.max(1,clamp(crop.zoom,5))
  const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight)*zoom
  const width=image.naturalWidth*scale,height=image.naturalHeight*scale
  const x=clamp(crop.x,Math.max(0,(width/w-1)/2))
  const y=clamp(crop.y,Math.max(0,(height/h-1)/2))
  return {width,height,left:(w-width)/2+x*w,top:(h-height)/2+y*h,x,y,zoom}
}

export function drawPortrait(canvas:HTMLCanvasElement,slot:LibraryFrame,image:HTMLImageElement,crop:LibraryPortrait){
  const [w,h]=frameSize(slot)
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#f9eedb'
  ctx.fillRect(0,0,w,h)
  const {left,top,width,height}=cropRect(slot,image,crop)
  ctx.drawImage(image,left,top,width,height)
}
