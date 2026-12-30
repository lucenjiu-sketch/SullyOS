import * as T from 'three'
import {material} from './geometry.js'
import {texture,highlightRollOff} from './finishes.js'

// A translucent woven border on the existing pleats. Texture coordinates
// travel with the curtain, so the openwork is visible from the side too.
export function gauze(){
  const map=texture(192,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0)
    for(const stop of [0,.2,.4,.6,.8,1]){
      g.addColorStop(stop,'#fcfdffbd')
      if(stop<1)g.addColorStop(stop+.1,'#fffef848')
    }
    c.fillStyle=g;c.fillRect(0,0,w,h)
    c.strokeStyle='#fffdfac9'
    c.lineWidth=1.9
    for(const edge of [0,w]){
      c.save();c.translate(edge,0);c.scale(edge?-1:1,1)
      for(let i=0;i<=h;i+=32){
        c.beginPath();c.moveTo(4,i);c.quadraticCurveTo(42,i+16,4,i+32);c.stroke()
        c.beginPath();c.ellipse(22,i+16,5,12,.7,0,2*Math.PI);c.stroke()
      }
      c.restore()
    }
    c.fillStyle='#fffffdbf'
    for(const y of [h-5,h-13,h-26])c.fillRect(0,y,w,3)
    for(let y=16;y<h;y+=24)for(let x=0;x<4;x++){
      c.beginPath();c.arc(45+x*33,y+(x%2)*11,2.5,0,Math.PI*2);c.fill()
    }
  })
  return material('white',{map,transparent:true,side:T.DoubleSide,depthWrite:false,roughness:1})
}

// Project the existing window grid onto the actual receiving surfaces in
// room space. No screen-space overlay or additional shadow-map render.
const daylight=`
  vec3 p=roomPosition;
  float travel=max(0.,p.z-.185);
  #if defined(VANITY) || defined(STUDY)
    const float windowSide=-1.;
  #else
    const float windowSide=1.;
  #endif
  vec2 pane=vec2(windowSide*p.x,p.y)+travel*vec2(.81,1.43)-vec2(2.55,2.64);
  float haze=.032+.034*travel;
  #if defined(SALON)
  // The salon is windowless. Pool warm pendant light beside the piano.
  vec2 lampDelta=p.xz-vec2(-3.06,.51);
  float light=.27*exp(-dot(lampDelta,lampDelta)*.72);
  #elif defined(ATTIC)
  vec2 skylight=p.xy+travel*vec2(.32,1.852)-vec2(0.,3.743);
  float light=(1.-smoothstep(.84,1.06,length(skylight)))*
              smoothstep(.0,.114,min(abs(skylight.x),abs(skylight.y)));
  #elif defined(TERRACE)
  vec2 bay=p.xy+travel*vec2(.52,1.58);
  float light=smoothstep(1.35,1.6,bay.y)*(1.-smoothstep(3.49,3.78,abs(bay.x)));
  light*=smoothstep(.013,.124,abs(abs(bay.x)-2.4))*smoothstep(.007,.108,abs(bay.x));
  #elif defined(BEDROOM) || defined(STUDY)
  vec2 sash=vec2(pane.x,pane.y+2.64);
  float aperture,barDistance;
  #ifdef BEDROOM
    // Round head above the spring line, diamond lead below.
    aperture=min(sash.y-1.22,.94-length(vec2(sash.x,max(0.,sash.y-3.72))));
    vec2 lattice=sash.y-2.47+vec2(1.5,-1.5)*sash.x;
    vec2 wires=abs(mod(lattice+.488,.976)-.488);
    barDistance=sash.y<3.72?min(wires.x,wires.y)/1.803-.014:
      abs(length(sash-vec2(0.,4.071))-.23)-.056;
    barDistance=min(barDistance,abs(sash.y-3.72)-.026);
  #else
    aperture=min(.96-abs(sash.x),1.76-abs(sash.y-3.03));
    vec2 fan=sash-vec2(0.,3.865);
    float radius=length(fan);
    float spoke=abs(sin(8.*atan(fan.y,fan.x)))*radius*.125;
    barDistance=sash.y<3.805?min(abs(sash.x)-.042,abs(sash.y-2.54)-.031):
      min(min(abs(radius-.29),abs(radius-.836))-.032,radius>.29&&radius<.84?spoke-.022:1.);
    barDistance=min(barDistance,abs(sash.y-3.805)-.058);
  #endif
  float light=smoothstep(-haze,haze,aperture)*smoothstep(-haze*.58,haze,barDistance);
  #else
  vec2 edge=vec2(.98,2.42)-abs(pane);
  vec2 frame=smoothstep(vec2(-haze),vec2(haze),edge);
  vec2 pitch=vec2(.53,.74);
  vec2 bar=abs(mod(pane+pitch*.5,pitch)-pitch*.5);
  vec2 trans=smoothstep(vec2(-haze*.58),vec2(haze),bar-vec2(.036,.04));
  float light=frame.x*frame.y*trans.x*trans.y;
  #endif
  float hazeLight=exp(-.94*dot(vec2(pane.x,pane.y*.53),vec2(pane.x,pane.y*.53)));
  #if defined(ATTIC) || defined(SALON)
    hazeLight=0.;
  #endif
  float shade=1.;
  #ifdef ROOM_FLOOR
    #ifdef SALON
    vec2 bench=p.xz-vec2(-.91,1.987+slide);
    shade*=.39+.61*smoothstep(.18,.75,length(max(abs(bench)-vec2(.72,.16),vec2(0.))));
    shade*=.36+.64*smoothstep(.12,1.,length(max(abs(p.xz-vec2(-.91,.71))-vec2(1.78,.51),vec2(0.))));
    shade*=.28+.72*smoothstep(.4,1.22,length(p.xz-vec2(2.318,.91)));
    outgoingLight*=vec3(.65,.72,.87);
    #elif defined(ATTIC)
    vec2 trunk=abs(p.xz-vec2(-.426,1.682+slide))-vec2(1.37,.58);
    shade*=.31+.69*smoothstep(.01,.51,length(max(trunk,vec2(0.))));
    shade*=.34+.66*smoothstep(.73,1.38,length(p.xz-vec2(2.105,1.388)));
    outgoingLight*=vec3(.71,.61,.53);
    #elif defined(TERRACE)
    shade*=.28+.72*smoothstep(.0,.61,length(max(abs(p.xz-vec2(0.,.835))-vec2(2.39,.64),vec2(0.))));
    shade*=.37+.63*smoothstep(.37,.75,length(vec2(abs(p.x)-2.95,p.z-1.12)));
    light*=smoothstep(1.76,2.19,p.z);
    #elif defined(BEDROOM)
    vec2 bed=p.xz-vec2(-.62,1.36);
    vec2 dist=max(abs(bed)-vec2(1.62,.97),vec2(0.));
    shade*=1.-.78*exp(-dot(dist,dist)*6.);
    light*=smoothstep(1.69,2.14,abs(bed.x));
    vec2 nightstand=p.xz-vec2(-2.97,.75);
    shade*=1.-.73*exp(-dot(nightstand,nightstand)*2.3);
    #elif defined(STUDY)
    vec2 desk=p.xz-vec2(.03,1.96+slide);
    light*=1.-smoothstep(-2.45,-1.94,desk.x);
    vec2 dist=max(abs(desk)-vec2(1.5,.26),vec2(0.));
    shade*=1.-.51*exp(-dot(dist,dist)*5.6);
    vec2 feet=(abs(desk)-vec2(1.53,.34))/vec2(.21,.14);
    shade*=1.-.73*exp(-dot(feet,feet));
    shade*=.42+.58*smoothstep(.6,1.02,p.z);
    shade*=.34+.66*smoothstep(.3,.86,length(p.xz-vec2(2.69,1.42)));
    #elif defined(VANITY)
    vec2 stool=p.xz-vec2(.13,1.89+slide);
    vec2 feet=(abs(stool)-vec2(.38,.27))/vec2(.15,.105);
    shade*=1.-.7*exp(-dot(feet,feet));
    shade*=.44+.56*smoothstep(.22,.93,length(stool));
    light*=smoothstep(.51,.86,length(stool-vec2(.54,.61)));
    vec2 legs=(abs(p.xz-vec2(.19,.635))-vec2(1.64,.345))/vec2(.16,.13);
    shade*=1.-.72*exp(-dot(legs,legs));
    shade*=.48+.52*smoothstep(.22,1.38,length((p.xz-vec2(.19,.6))/vec2(2.22,.72)));
    shade*=.29+.71*smoothstep(.32,.79,length(p.xz-vec2(2.63,.94)));
    #else
    vec2 tea=vec2(p.x-.7,p.z-1.94-slide);
    vec2 tableShadow=(tea+vec2(.52,-.64))/vec2(1.23,.62);
    light*=smoothstep(.71,1.14,length(tableShadow));
    vec2 below=tea/vec2(1.12,.61);
    shade-=.62*exp(-dot(below,below)*1.35);
    vec2 legs=(abs(tea)-vec2(.78,.31))/vec2(.17,.11);
    shade*=1.-.78*exp(-dot(legs,legs));
    vec2 sofa=mat2(.949,.315,-.315,.949)*(p.xz-vec2(-2.29,1.39));
    vec2 foot=(abs(sofa)-vec2(1.09,.46))/vec2(.18,.14);
    shade*=1.-.73*exp(-dot(foot,foot));
    shade*=.32+.68*smoothstep(.63,1.26,length(sofa/vec2(1.54,.83)));
    #endif
    shade*=.6+.4*smoothstep(.0,.47,p.z);
    outgoingLight*=vec3(.83,.86,.92);
  #endif
  #ifdef LOUNGE_FURNITURE
    // Local ambient occlusion where wood meets the floor and the seat
    // meets the backrest. The pillow recesses are part of the textile map.
    shade*=.45+.55*smoothstep(.01,.48,p.y);
    if(p.x<-.7){
      vec2 seat=mat2(.949,.315,-.315,.949)*(p.xz-vec2(-2.29,1.39));
      float crease=exp(-26.*abs(p.y-1.02)-3.2*abs(seat.y+.18));
      shade*=1.-.35*crease;
      shade*=.88+.12*smoothstep(-1.55,1.43,seat.x);
      float bounce=smoothstep(-1.4,1.35,seat.x)*smoothstep(.19,1.3,p.y);
      outgoingLight+=diffuseColor.rgb*vec3(.38,.31,.22)*bounce;
      shade*=1.-.29*exp(-12.*abs(p.y-.69));
    }else{
      shade*=1.-.36*exp(-9.*abs(p.y-.61));
    }
  #endif
  // Glancing, warm light on upper faces, very little on vertical fronts.
  vec3 ray=normalize(mat3(viewMatrix)*mat3(roomMatrix)*vec3(windowSide*.81,1.43,-1.));
  float facing=max(0.,dot(normal,ray));
  vec3 sunTint=vec3(1.,.84,.60);
  #ifdef ROOM_FLOOR
    #ifdef TERRACE
      light*=.47;
    #endif
    outgoingLight+=diffuseColor.rgb*sunTint*(light*(.15+1.92*facing)+hazeLight*.16)*dayStrength;
  #else
    // Compress only the added light on polished surfaces to retain the inlay.
    vec3 lightRoom=max(vec3(.0),vec3(1.04,.96,.92)-outgoingLight);
    vec3 highlight=(light*(.13+1.23*facing)+hazeLight*.12)*sunTint*diffuseColor.rgb;
    outgoingLight+=lightRoom*highlight*dayStrength;
  #endif
  outgoingLight*=shade;
`

function protectHighlights(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
    highlightRollOff+'\n#include <opaque_fragment>')
}

export function installDaylight({wedge,front,kind}){
  const toLocal={value:new T.Matrix4()},roomMatrix={value:new T.Matrix4()}
  const slide={value:0},dayStrength={value:1}
  const seen=new Set()
  // Called after the theatre has cloned its clipped materials. Only surfaces
  // created for this room participate. Adjacent scenes keep their own light.
  wedge.traverse(m=>{
    if(!m.isMesh)return
    const surface=m.material
    if(!surface.isMeshStandardMaterial||seen.has(surface))return
    seen.add(surface)
    const floor=surface.name.endsWith('/floor')
    if(!floor&&!surface.name.startsWith('lounge/')&&!surface.name.endsWith('/sunlit')){
      surface.onBeforeCompile=protectHighlights
      return
    }
    surface.defines={...surface.defines,[kind.toUpperCase()]:1}
    if(floor)surface.defines.ROOM_FLOOR=1
    else if(kind==='lounge')surface.defines.LOUNGE_FURNITURE=1
    surface.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{toLocal,roomMatrix,slide,dayStrength})
      shader.vertexShader='uniform mat4 toLocal; varying vec3 roomPosition;\n'+shader.vertexShader
        .replace('#include <project_vertex>',`#include <project_vertex>
          roomPosition=(toLocal*modelMatrix*vec4(transformed,1.)).xyz;`)
      shader.fragmentShader='varying vec3 roomPosition; uniform mat4 roomMatrix; uniform float slide,dayStrength;\n'+shader.fragmentShader
        .replace('#include <opaque_fragment>',daylight+'\n#include <opaque_fragment>')
      protectHighlights(shader)
    }
  })
  return deploy=>{
    // The tea shelf and stool slide relative to their own window wall.
    front.parent.updateWorldMatrix(true,false)
    roomMatrix.value.copy(front.parent.matrixWorld)
    toLocal.value.copy(roomMatrix.value).invert()
    slide.value=front.position.z
    dayStrength.value=.22+.78*deploy
  }
}
