import * as T from 'three'
import {group,box,ball,cyl,ring,mesh,pipe,plane,ivory,cream,gold,dark,wine,pi,pink,batch,material} from './geometry.js'
import {rose,pearl,brass,silk,contact,glow,brocade} from './finishes.js'
import {windowGLSL,towardWindow} from './deskLight.js'

function envelope(parent){
  // Pivot along the rotated top envelope's back crease. In the resting
  // pose the seal and braid keep their original table coordinates.
  const pivot=group(parent,0,.214,0)
  pivot.rotation.y=.38
  pivot.translateZ(-.706)
  const crease=group(pivot)
  const lift=group(crease,0,0,.706)
  const seal=group(lift,0,-.214,0)
  seal.rotation.y=-.38
  for(let j=0;j<3;j++){
    const g=group(parent,0,.04+j*.062,0)
    g.rotation.y=.1+j*.14
    box(g,j===1?ivory:cream,0,0,0,2.54,.054,1.5,.025)
    for(const s of [-1,1]){
      pipe(g,'#b77952',[[1.22*s,.04,-.7],[0,.041,.1],[-1.2*s,.04,.7]],.014,8)
      box(j===2?lift:g,'#c1766a',s*.62,j===2?0:.05,-.31,1.49,.02,.094).rotation.y=s*.58
    }
  }
  cyl(seal,wine,0,.285,0,.3,.106,.285)
  ring(seal,'#da7771',0,.342,0,.23,.024)
  rose(seal,0,.36,0,.17,1).rotation.x=-pi/2
  const flap=new T.BufferGeometry()
  flap.setAttribute('position',new T.Float32BufferAttribute([-1.23,0,-.704,0,0,.106,1.23,0,-.704],3))
  flap.computeVertexNormals()
  const fold=mesh(lift,flap,material(cream,{side:T.DoubleSide}),0,-.009,0)
  // Batch the stationery, leaving the moving flap on its own hinge.
  parent.remove(pivot)
  batch(parent)
  parent.add(pivot)
  batch(lift)
  return amount=>{
    fold.visible=amount>0
    crease.rotation.x=-.38*amount
  }
}
function jewel(parent){
  for(const x of [-.64,.64])for(const z of [-.44,.44]){
    ball(parent,gold,x,.179,z,.095,.19,.092)
    ball(parent,brass,x,.05,z,.107,.061,.094)
  }
  const tier=(g,c,y,r,h)=>{const m=cyl(g,c,0,y,0,r,h,undefined,54);m.scale.z=.8;return m}
  tier(parent,pearl,.484,.966,.546)
  for(const y of [.235,.735])tier(parent,brass,y,.989,.072)
  for(let j=0;j<18;j++){
    const a=pi*j/9
    const g=group(parent,.957*Math.sin(a),.473,.775*Math.cos(a))
    g.rotation.y=a
    ring(g,brass,0,0,0,.144,.017,false).scale.y=1.26
    ball(g,pink,0,0,0,.082,.124,.065,9)
  }
  batch(parent)
  const lid=group(parent,0,.778,-.704)
  tier(lid,brass,.06,1,.12).position.z=.704
  ball(lid,pearl,0,.118,.704,.982,.206,.78,32)
  for(let j=0;j<28;j++){
    const a=j*pi/14
    ball(lid,brass,.85*Math.cos(a),.222,.704+.67*Math.sin(a),.042,undefined,undefined,7)
  }
  ring(lid,brass,0,.293,.704,.57,.035).scale.y=.77
  rose(lid,0,.326,.704,.46).rotation.x=-1.27
  for(const s of [-1,1]){
    const leaf=ball(lid,brass,s*.393,.349,.704,.29,.069,.102)
    leaf.rotation.y=s*.61
  }
  const catchPlate=group(lid,0,0,1.504)
  ball(catchPlate,brass,0,-.069,0,.185,.221,.061)
  ball(catchPlate,dark,0,-.077,.064,.041,.085,.021)
  batch(lid)
  return lid
}
function lookingGlass(parent){
  ring(parent,brass,0,0,0,.952,.083,true,64)
  ring(parent,gold,0,.052,0,.866,.035,true,64)
  const handle=group(parent)
  handle.rotation.y=.51
  for(const [x,r,len,c] of [[1.12,.101,.431,brass],[2.13,.154,1.79,pearl],[1.37,.187,.3,brass],[2.97,.159,.21,gold]]){
    const piece=cyl(handle,c,x,0,0,r,len,r*.83)
    piece.rotation.z=-pi/2
    for(const edge of [-1,1])ring(handle,brass,x+edge*len*.38,0,0,r,.028,false,16).rotation.y=pi/2
  }
  ball(handle,brass,3.12,0,0,.16,.155,.155)
  batch(parent)
  // Re-sample the actual woven table in world space through a curved lens.
  const glass=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{tilt:{value:0},sweep:{value:0},cloth:{value:silk.map},inverseTable:{value:new T.Matrix4()},
      windowSlope:{value:new T.Vector2(towardWindow.x,towardWindow.z)}},
    vertexShader:`varying vec2 p; varying vec2 center; varying vec2 point; varying vec3 eye;
      uniform mat4 inverseTable;
      void main(){
        p=position.xy;
        mat4 relative=inverseTable*modelMatrix;
        center=relative[3].xz;
        eye=normalize((inverseTable*vec4(cameraPosition,1.)).xyz-relative[3].xyz);
        point=(relative*vec4(position,1.)).xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`uniform sampler2D cloth;uniform float tilt,sweep;
      uniform vec2 windowSlope;
      varying vec2 p; varying vec2 center; varying vec2 point; varying vec3 eye;
      ${windowGLSL}
      void main(){
        float radius=length(p);
        vec2 at=center+(point-center)*(.69+.26*radius*radius);
        vec3 c=texture2D(cloth,vec2(at.x,-at.y)*.4).rgb;
        c*=mix(vec3(.61,.65,.73),vec3(1.25,1.2,1.06),windowPatch(vec3(at.x,-.6,at.y)));
        c+=vec3(.09,.082,.068)*paneFalloff((p.x*.8+p.y*.42+.31-eye.z*.54+tilt*.1)*6.);
        float stroke=p.x*.87-p.y*.49-mix(-1.12,1.12,sweep);
        c+=vec3(.58,.47,.33)*sin(3.14159*sweep)*paneFalloff(7.*stroke)*(1.-radius*.55);
        float rim=smoothstep(.68,.87,radius);
        float shine=(1.-smoothstep(.019,.072,abs(radius-.749+tilt*.09)))*smoothstep(.21,.55,p.y*.69-p.x*.58+tilt*.14);
        gl_FragColor=vec4(c*vec3(1.06,1.07,1.055)+.024+rim*.125+shine*.72,.88);
        #include <colorspace_fragment>
      }`})
  mesh(parent,new T.CircleGeometry(.865,64),glass,0,.044,0).rotation.x=-pi/2
  return glass
}
function pendant(g){
  box(g,ivory,0,-.33,0,.6,.21,.51,.04)
  for(const x of [-.17,.17])box(g,pink,x,-.33,-.276,.44,.19,.13,.035).rotation.y=-Math.sign(x)*.658
  box(g,brass,0,-.216,.102,.136,.049,.211,.022)
  for(const x of [-.193,.193])box(g,'#83a0aa',x,-.215,.013,.107,.056,.115)
  ring(g,brass,0,-.32,-.444,.125,.036)
  batch(g)
}
export function desk(table){
  const surface=group(table,0,-.595,6.5)
  const letters=group(surface,-3.06,.024,2.57)
  const boxFoot=group(surface,-3.08,.276,1.04)
  const lens=group(surface,1.159,.124,2.51)
  const charm=group(surface,-1.15,.48,1.105)
  const parts={letters,box:boxFoot,lens,charm}
  const openFlap=envelope(letters)
  const cap=jewel(boxFoot),glass=lookingGlass(lens)
  const ribbon=group(surface,-1.26,.425,.347)
  box(ribbon,brocade,0,0,0,.612,.057,1.871,.02)
  for(const x of [-.27,.27])box(ribbon,brass,x,.032,0,.019,.02,1.844)
  for(let i=0;i<11;i++){
    const link=ring(charm,brass,.171*Math.sin(-i*.44),-.04-i*.032,.11*i,.076,.019,true,12)
    link.rotation.z=i%2?.81:.12
  }
  pendant(group(charm,.2,0,1.61))
  const accents=group(surface)
  rose(accents,2.10,.059,.823,.533).rotation.x=-1.12
  for(const [x,z,r] of [[1.43,1,.128],[1.17,.88,.079],[.03,1.31,.136],[-.34,3.18,.099],[-.48,3.35,.069],[3.48,2.92,.156]]){
    ball(accents,pearl,x,r,z,r)
    contact(accents,x,.015,z,r*3,r*3)
  }
  for(let i=0;i<6;i++){
    const a=i*pi/3
    const b=ball(accents,i%2?'#8e996a':brass,2.1+.39*Math.cos(a),.08,.823+.39*Math.sin(a),.269,.056,.106)
    b.rotation.y=-a
  }
  contact(accents,2.1,.012,.823,1.41,1.33)
  batch(accents)
  return {parts,surface,
    pose(name,press,sweep=0){
      const value=id=>id===name?press:0
      const a=value('letters'),b=value('box'),c=value('lens'),d=value('charm')
      glass.uniforms.sweep.value=sweep
      openFlap(a)
      letters.rotation.x=-a*.047;letters.position.y=.039+a*.059
      cap.rotation.x=-b*.203;boxFoot.position.y=.276-.027*b
      lens.rotation.z=.044*c;lens.position.y=.124+.07*c;lens.rotation.x=.043*c
      charm.rotation.y=.122*d
      glass.uniforms.tilt.value=c
      glass.uniforms.inverseTable.value.copy(table.matrixWorld).invert()
    }}
}
