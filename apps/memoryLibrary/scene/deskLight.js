import * as T from 'three'
import {brass,pearl,silk,leaf,pageEdge,highlightRollOff} from './finishes.js'
import {mat,gold} from './geometry.js'
import {foilReflection,leatherColor,leatherResponse} from './bookFinish.js'

// Direction expressed in the fixed tabletop frame. The same line is used
// to aim the shadow camera and to intersect the soft window pattern.
export const towardWindow=new T.Vector3(-.51,1,-.39)
export const windowGLSL=`
  float paneFalloff(float x){return exp(-x*x);}
  float windowPatch(vec3 p){
    vec2 uv=p.xz-p.y*windowSlope;
    vec2 q=mat2(.871,.491,-.491,.871)*(uv-vec2(-.32,3.65));
    float bevel=smoothstep(-6.2,-3.5,q.x)*(1.-smoothstep(2.25,5.8,q.x));
    float bars=1.-.67*paneFalloff((q.x+2.52)/.46)
                 -.76*paneFalloff((q.x-1.42)/.47);
    float mullions=1.-.65*paneFalloff((q.y+1.95)/.46)
                     -.72*paneFalloff((q.y-3.28)/.54);
    float field=bevel*(.8+.2*paneFalloff((q.y+1.)*.2));
    return max(0.,bars*mullions*field);
  }
`
const common=`
  uniform mat4 toDesk;
  uniform vec2 windowSlope;
  varying vec3 deskPoint;
`

// The broad shadow map handles moving silhouettes. These short-range
// occlusion terms follow the book and props in their own local frames.
const contactGLSL=`
  uniform float leafLength;
  uniform mat4 deskToBook,deskToCover,deskToLens,deskToLetters,deskToCharm,deskToCase;
  float nearby(vec2 d,float gap){
    return exp(-length(max(d,vec2(0.)))/(.117+.42*gap)-gap*4.8);
  }
  float tabletopAO(vec3 point){
    vec4 p=vec4(point,1.);
    vec3 base=(deskToBook*p).xyz;
    vec2 dist=abs(base.xz-vec2(0.,3.25*leafLength))-vec2(4.06,3.25*leafLength);
    float lift=max(0.,-base.y-.59);
    float shade=1.-.65*nearby(dist,lift);
    shade*=1.-.32*exp(-length(max(dist,vec2(0.)))*1.62);
    // The raised lid also occludes the broad sky on the window side.
    // Trace a soft footprint back to the actual cover as the hinge opens.
    vec3 start=(deskToCover*p).xyz;
    vec3 ray=mat3(deskToCover)*vec3(windowSlope.x*.44,1.,windowSlope.y*.44);
    float height=-start.z/max(.001,ray.z);
    vec2 edge=abs(start.xy+height*ray.xy)-vec2(4.04,2.82);
    float penumbra=.07+.24*max(0.,height);
    float occlusion=1.-smoothstep(-penumbra,penumbra,length(max(edge,vec2(0.)))+min(max(edge.x,edge.y),0.));
    shade*=1.-.62*occlusion*smoothstep(.08,.54,ray.z)*smoothstep(0.,.3,height);
    if(p.z<5.9)return shade;
    vec3 lens=(deskToLens*p).xyz;
    float ringDist=abs(length(lens.xz)-.952);
    shade*=1.-.68*nearby(vec2(ringDist-.05,0.),abs(lens.y+.071));
    vec2 h=mat2(.873,.488,-.488,.873)*lens.xz;
    shade*=1.-.57*nearby(abs(h-vec2(2.04,0.))-vec2(1.1,.107),abs(lens.y+.12));
    vec3 mail=(deskToLetters*p).xyz;
    vec2 paper=mat2(.965,.262,-.262,.965)*mail.xz;
    shade*=1.-.58*nearby(abs(paper)-vec2(1.23,.74),abs(mail.y));
    vec3 charm=(deskToCharm*p).xyz;
    shade*=1.-.64*nearby(abs(charm.xz-vec2(.2,1.61))-vec2(.3,.27),abs(charm.y+.43));
    vec3 jewel=(deskToCase*p).xyz;
    float footprint=length(jewel.xz*vec2(.93,1.18));
    shade*=1.-.52*exp(-footprint*footprint*1.5);
    shade*=1.-.51*nearby(abs(abs(jewel.xz)-vec2(.64,.44)),abs(jewel.y+.23));
    return shade;
  }
`
function surfaceLighting(surface,kind,toDesk,contacts,paper){
  const leather=kind==='leather'
  surface.customProgramCacheKey=()=> 'afternoon-'+kind
  surface.onBeforeCompile=s=>{
    s.uniforms.toDesk={value:toDesk}
    if(kind==='silk')Object.assign(s.uniforms,contacts,{leafLength:paper.length})
    s.uniforms.windowSlope={value:new T.Vector2(towardWindow.x,towardWindow.z)}
    s.vertexShader=common+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      deskPoint=(toDesk*modelMatrix*vec4(transformed,1.)).xyz;
    `)
    // Keep stock physical shading, environment reflections and PCF occlusion.
    const lights=T.ShaderChunk.lights_fragment_begin.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= .31 + .94*sunPatch;')
    let finish=''
    if(kind==='silk'){
      finish=`
        float roll=.5+.5*sin(deskPoint.x*2.91+deskPoint.z*1.76+.71*sin(deskPoint.z*.96));
        outgoingLight*=.79+.16*roll+.18*sunPatch;
        outgoingLight+=vec3(.073,.067,.043)*sunPatch*pow(roll,3.);
        outgoingLight*=tabletopAO(deskPoint);
      `
    }else if(kind==='metal'||kind==='pearl'){
      finish=`
        vec3 reflected=transformNormalByInverseViewMatrix(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec3 rd=mat3(toDesk)*reflected;
        float gloss=exp(-pow2((rd.x+.49)*5.5)-pow2((rd.z+.33)*4.5));
        outgoingLight+=vec3(1.,.90,.69)*gloss*(.45+sunPatch);
      `
    }else if(kind==='paper'){
      finish=`
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*vec3(1.,.995,.985),.52*erasure);
        float gutter=1.-.33*exp(-abs(deskPoint.z-.39)*3.);
        outgoingLight=mix(outgoingLight, diffuseColor.rgb*vec3(1.,.985,.96),.50)*gutter;
      `
    }else if(kind==='edge'){
      finish=`
        float fold=abs(vMapUv.y-.5)*2.;
        outgoingLight*=.76+.23*sin(3.14159*vMapUv.y)-.16*pow(fold,8.);
      `
    }
    s.fragmentShader=common+(kind==='silk'?contactGLSL:'')+s.fragmentShader
      .replace('void main() {',windowGLSL+'\nvoid main() {\n float sunPatch=windowPatch(deskPoint);')
      .replace('#include <lights_fragment_begin>',lights)
      .replace('#include <opaque_fragment>',`
        outgoingLight *= vec3(.85,.87,.915)+sunPatch*vec3(.18,.145,.102);
        ${leather?foilReflection:finish}
        ${highlightRollOff}
        #include <opaque_fragment>
      `)
    if(kind==='paper'){
      Object.assign(s.uniforms,{blankPage:paper.blank,erasure:paper.erase,leafLength:paper.length})
      s.fragmentShader='uniform sampler2D blankPage; uniform float erasure, leafLength;\n'+s.fragmentShader
        .replace('#include <map_fragment>',`
          #include <map_fragment>
          if(erasure>0.){
            vec2 p=vMapUv;
            // Keep the rose corners at their original scale as the middle unfolds.
            float d=min(p.y,1.-p.y)*leafLength;
            float v=d<.25?d:.25+.5*(d-.25)/(leafLength-.5);
            vec2 paperUV=vec2(p.x,p.y<.5?v:1.-v);
            float grain=sin(p.y*104.)*.012+sin(p.y*307.+p.x*24.)*.007;
            float sweep=.73*(1.-p.x)+.27*(1.-p.y)+grain;
            float wiped=smoothstep(sweep-.09,sweep+.09,erasure*1.24-.12);
            diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(blankPage,paperUV).rgb,wiped);
          }
        `)
    }
    if(leather)s.fragmentShader=s.fragmentShader
      .replace('#include <map_fragment>',leatherColor)
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+leatherResponse)
  }
}

// Two light sets share one depth buffer and camera. The miniature keeps its
// original interior lighting. Its bulbs cannot tint the desk or the book.
export function daylightRig(renderer,world,camera,model){
  const {deskFrame,drum,leather,linen,page}=model
  const toDesk=deskFrame.matrixWorld.clone().invert()
  const parts=model.props.parts
  const anchors={deskToBook:model.table,deskToCover:leather,deskToLens:parts.lens,deskToLetters:parts.letters,
    deskToCharm:parts.charm,deskToCase:parts.box}
  const contacts={}
  for(const name of Object.keys(anchors))contacts[name]={value:new T.Matrix4()}
  const exterior=new Map()
  const core=new Set()
  drum.traverse(o=>core.add(o))
  deskFrame.traverse(obj=>{
    if(!obj.isMesh||core.has(obj))return
    obj.layers.set(1)
    const src=obj.material
    if(!src.isMeshStandardMaterial)return
    if(!exterior.has(src)){
      const m=src.clone()
      let kind='base'
      if(obj===leather)kind='leather'
      else if(obj===linen||src===silk)kind='silk'
      else if(obj===page)kind='paper'
      else if(src===pageEdge)kind='edge'
      else if(src===brass||src===leaf||src===mat(gold)){
        kind='metal'
        m.metalness=.82;m.roughness=.25
      }else if(src===pearl){
        kind='pearl';m.metalness=.075;m.roughness=.21
      }
      surfaceLighting(m,kind,toDesk,contacts,model.paper)
      exterior.set(src,m)
    }
    obj.material=exterior.get(src)
    obj.receiveShadow=true
    obj.castShadow=obj!==linen&&obj!==leather&&obj!==page
  })
  // The top trim still interrupts the original room light. Share only its
  // geometry with that pass, leaving colour and camera depth to the exterior.
  const shadowOnly=new T.MeshBasicMaterial({depthWrite:false,colorWrite:false})
  for(const trim of [...model.foreEdge.children]){
    const caster=new T.Mesh(trim.geometry,shadowOnly)
    caster.castShadow=true
    trim.add(caster)
  }
  const sun=new T.DirectionalLight(0xffeed6,2.04)
  const fill=new T.HemisphereLight(0xe9f2ff,0xb7abb5,1.11)
  sun.layers.set(1);fill.layers.set(1)
  sun.target.position.set(0,0,2.15).applyMatrix4(deskFrame.matrixWorld)
  sun.position.copy(towardWindow).transformDirection(deskFrame.matrixWorld).multiplyScalar(17).add(sun.target.position)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-9,right:9,top:10,bottom:-10,near:.5,far:34})
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.radius=5.4
  sun.shadow.normalBias=.015
  sun.shadow.bias=-.00034
  sun.shadow.intensity=.83
  sun.shadow.autoUpdate=false
  world.add(sun,sun.target,fill)
  renderer.setClearColor(world.background)
  world.background=null
  renderer.autoClear=false
  renderer.info.autoReset=false
  let lastShadow='',lastContact=''
  let prepare=renderer.extensions.has('KHR_parallel_shader_compile')
  renderer.domElement.addEventListener('webglcontextrestored',()=>{lastShadow='';lastContact=''})
  function render(open,tilt,held,pressure){
    const shadowKey=[model.travel,open,model.paper.length.value,model.foreEdge.scale.z,held,pressure].join(',')
    const contactKey=shadowKey+','+tilt.x.value+','+tilt.y.value
    if(lastShadow!==shadowKey){
      sun.shadow.needsUpdate=true
      lastShadow=shadowKey
    }
    if(lastContact!==contactKey){
      lastContact=contactKey
      for(const [name,anchor] of Object.entries(anchors)){
        anchor.updateWorldMatrix(true,false)
        contacts[name].value.copy(anchor.matrixWorld).invert().multiply(deskFrame.matrixWorld)
      }
    }
    renderer.info.reset()
    renderer.clear()
    camera.layers.set(0)
    if(open>.15){
      renderer.render(world,camera)
      // Submit variants while the room lights and clipping planes are active.
      // Never wait for the driver or render hidden wedges to warm them.
      if(prepare){
        prepare=false
        renderer.compileAsync(drum,camera,world).catch(error=>console.warn('[藏书室] 房间预热失败',error))
      }
    }
    camera.layers.set(1)
    renderer.render(world,camera)
    camera.layers.set(0)
  }
  render.warm=()=>{
    if(!prepare)return
    prepare=false
    const wasVisible=model.table.visible
    model.table.visible=true
    camera.layers.set(1)
    const exteriorWarm=Promise.all([
      renderer.compileAsync(leather,camera,world),
      renderer.compileAsync(page,camera,world),
    ])
    camera.layers.set(0)
    const interiorWarm=renderer.compileAsync(drum,camera,world)
    model.table.visible=wasVisible
    Promise.all([exteriorWarm,interiorWarm]).catch(error=>console.warn('[藏书室] 场景预热失败',error))
  }
  return render
}
