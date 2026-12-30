import * as T from 'three'
import {clamp} from './geometry.js'

// The target is a displacement, not an animation to play on pointermove.
// Exact critically damped spring for a fixed target over dt seconds.
function advance(axis,dt,rate){
  const offset=axis.value-axis.target
  const b=axis.speed+rate*offset
  const decay=Math.exp(-rate*dt)
  axis.value=axis.target+(offset+b*dt)*decay
  axis.speed=(axis.speed-rate*b*dt)*decay
  if(Math.abs(axis.value)>axis.limit){
    axis.value=Math.sign(axis.value)*axis.limit
    axis.speed=0
  }
  if(Math.abs(axis.value-axis.target)<.001 && Math.abs(axis.speed)<.04){
    axis.value=axis.target
    axis.speed=0
    return false
  }
  return true
}
export function bookTilt(){
  const axis=limit=>({value:0,speed:0,target:0,limit})
  const x=axis(3.35),y=axis(1.84)
  let last=0,rate=0
  function step(now){
    if(!rate)return
    const dt=Math.max(0,now-last)/1000
    last=Math.max(now,last)
    const a=advance(x,dt,rate),b=advance(y,dt,rate)
    if(!a&&!b)rate=0
  }
  function follow(dx,dy){
    step(performance.now())
    x.target=x.limit*Math.tanh(dx)
    y.target=-y.limit*Math.tanh(dy)
    rate=66
    last=performance.now()
  }
  function release(){
    step(performance.now())
    for(const a of [x,y]){
      a.target=0
      // Keep the flick's direction without letting a fast reversal fling the camera.
      a.speed=Math.tanh(a.speed/(a.limit*13))*a.limit*3.4
    }
    rate=21
    last=performance.now()
  }
  function reset(horizontal=0,vertical=0){
    rate=0
    x.value=x.target=horizontal
    y.value=y.target=vertical
    x.speed=y.speed=0
  }
  return {x,y,step,follow,release,reset,get moving(){return rate!==0}}
}

export function bookCamera(camera,model){
  const {table,leather}=model
  // Measure the final hinge pose once. Tracking the moving outer edge instead
  // would make the optical axis pitch back and forth during the turn.
  model.pose(0,0)
  const center=leather.getWorldPosition(new T.Vector3())
  const normal=new T.Vector3(0,1,0).transformDirection(table.matrixWorld)
  const angle=Math.atan2(normal.y,normal.z)
  const coverWidth=leather.geometry.parameters.width
  const openAim=new T.Vector3(0,-.95,0),aim=new T.Vector3()
  let span,openHeight,openOffset,closedOffset,distance
  function resize(width,height,header){
    camera.aspect=width/height
    span=Math.max(16.9,9.22/camera.aspect)
    const compact=clamp((camera.aspect-.46)*10)
    openHeight=18.05+compact*.74
    openOffset=.009+compact*.018
    closedOffset=header/height
    distance=30*coverWidth/(span*camera.aspect*.9)
    camera.fov=2*Math.atan(span/60)*180/Math.PI
  }
  function pose(open,tilt){
    // open already contains the hinge easing. Reversing the hinge retraces
    // this same orbit. The small pullback clears the advancing fore edge.
    const t=1-open
    const radius=T.MathUtils.lerp(30,distance,t)+3.25*Math.sin(Math.PI*t)
    aim.lerpVectors(openAim,center,t)
    camera.position.set(tilt.x.value*open,radius*Math.sin(angle*t)+tilt.y.value*open,radius*Math.cos(angle*t)).add(aim)
    // Pivot around the raised book, so the near corners stay within the
    // portrait viewport without varying the focal length during a drag.
    aim.x-=tilt.x.value*.054*open
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    const projection=camera.projectionMatrix.elements
    // Preserve the original open framing. At rest above the cover both axes
    // use the same pixel scale, even on long phones.
    projection[5]*=T.MathUtils.lerp(span/openHeight,1,t)
    projection[9]=T.MathUtils.lerp(openOffset,closedOffset,t)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
  }
  const hinge=new T.Vector3(),eye=new T.Vector3(),ray=new T.Vector3()
  // Track the lip of the room in screen space. Only the off-axis projection
  // moves during scrolling, so furniture never changes size under the finger.
  function read(progress,top){
    const distance=48,pitch=.105
    hinge.set(0,0,.13).applyMatrix4(model.rim.matrixWorld)
    eye.set(0,distance*Math.sin(pitch),distance*Math.cos(pitch)).add(hinge)
    camera.position.lerp(eye,progress)
    aim.lerp(hinge,progress)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    const m=camera.projectionMatrix.elements
    const blend=(i,value)=>m[i]=T.MathUtils.lerp(m[i],value,progress)
    blend(0,2*distance/8.72)
    blend(5,2*distance*camera.aspect/10.12)
    blend(9,2*top-1)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    // Intersect the lower margin with the actual paper plane on every aspect.
    ray.set(0,-.98,0).unproject(camera)
    model.table.worldToLocal(ray)
    eye.copy(camera.position)
    model.table.worldToLocal(eye)
    const end=eye.z+(ray.z-eye.z)*eye.y/(eye.y-ray.y)
    return Math.max(0,end-6.43)*progress
  }
  return {resize,pose,read}
}
