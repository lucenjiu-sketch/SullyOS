import * as T from 'three'
import {pi,group,mesh,box,ball,cyl,ring,pipe,ivory,gold,cream,pink,wine,plane,batch} from './geometry.js'
import {rose,brass,pearl,leaf,brocade,contact,glow} from './finishes.js'

export function binding(table,rim,cover){
  const base=group(table)
  for(let j=0;j<6;j++){
    box(base,j%2?'#c9905f':'#f4cd96',0,-.09-.055*j,3.26,7.97-.03*(j%3),.047,6.413,.02)
  }
  for(let j=0;j<7;j++){
    box(base,[pink,'#d5a282','#e7c9a2','#cd8283','#dec29f','#c98b70','#b8a49e'][j],3.982,-.12,1.33+j*.668,.52,.065,.48,.031)
  }
  for(const s of [-1,1]){
    const x=s*3.87
    for(const y of [.17,5.49]){
      const sy=y>3?-1:1
      for(let k=0;k<3;k++){
        pipe(rim,brass,[[x-s*(.11+k*.13),y,.17],[x-s*.07,y+sy*.078,.195],[x,y+sy*(.127+k*.126),.17]],.035,7)
      }
      ball(rim,brass,x,y,.19,.093)
    }
    for(const y of [.24,5.45]){
      for(let k=0;k<7;k++)ball(rim,pearl,x-s*(.15+k*.11),y,.143,.052,.044,.048,7)
    }
    for(let j=0;j<4;j++){
      const x1=s*(3.88-j*.093),a=5.58-j*.065
      pipe(rim,j===1?brass:ivory,[[x1,.27,.089],[x1,3.9,.091],[x1-s*.13,4.69,.1],[x1-s*.72,a-.29,.103],[s*1.76,a-.13,.11],[0,a,.118]],.064,36)
    }
    const outer=new T.Shape()
    outer.moveTo(s*3.95,5.58);outer.lineTo(s*3.95,3.84);outer.lineTo(s*3.54,3.84)
    outer.bezierCurveTo(s*3.48,5.28,s*2.98,5.06,0,5.35)
    outer.lineTo(0,5.58);outer.closePath()
    mesh(rim,new T.ExtrudeGeometry(outer,{depth:.115,bevelEnabled:false}),ivory)
    for(let i=0;i<9;i++){
      const a=i*pi/17
      const x2=s*(2.33+1.266*Math.cos(a)),y=4.15+.98*Math.sin(a)
      const sprig=ball(rim,i%2?leaf:cream,x2,y,.187,.067,.169,.059,8)
      sprig.rotation.z=s*(a+.61)
    }
    for(const y of [.38,.521,.659]){
      ball(rim,brass,x,y,.12,.037,.061,.041)
    }
    pipe(rim,gold,[[0,5.31,.16],[s*.45,5.21,.16],[s*.77,5.34,.16],[s*.61,5.38,.16],[s*.54,5.32,.16]],.025)
    for(const z of [.06,6.34]){
      const sign=z>3?-1:1
      pipe(base,brass,[[s*3.31,-.013,z],[s*3.916,-.014,z+.08*sign],[s*3.952,-.016,z+.56*sign]],.051)
    }
    for(const j of [0,1,2]){
      const z=-.886
      pipe(cover,brass,[[s*(3.79-j*.2),.131,z],[s*3.894,.139,z],[s*3.94,.22+j*.22,z]],.029)
    }
  }
  for(const [x,y,r] of [[-3.26,4.96,.292],[-3.5,4.56,.175],[-2.95,5.19,.176],[3.51,.56,.168],[3.29,.331,.129]]){
    rose(rim,x,y,.234,r)
  }
  ball(rim,brass,0,5.31,.147,.218,.176,.069)
  ball(rim,pearl,0,5.315,.197,.122,.103,.061)
  for(let j=0;j<4;j++)box(rim,j%2?gold:cream,0,.042+j*.061,.132,7.99,.046,.089,.019)
  for(const grp of [rim,base,cover])batch(grp)
  return base
}
