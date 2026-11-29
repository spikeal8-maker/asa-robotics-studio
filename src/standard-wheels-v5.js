import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Dimensioned display reconstructions, not files supplied by a manufacturer.
// TT65: DFRobot FIT0003, 65 × 26 mm; five-spoke moulding photographed by 4tronix.
// TT60: Adafruit 3757, 59.8 mm tyre / 55.9 mm rim, its own thin slotted spokes.
export const WHEEL_REFERENCES_V5 = {
  'wheel-tt65': ['https://www.dfrobot.com/product-352.html', 'https://shop.4tronix.co.uk/products/65mm-yellow-wheel-for-robot-vehicle'],
  'wheel-tt60': ['https://www.adafruit.com/product/3757'],
  shaft: ['https://github.com/adafruit/Adafruit_CAD_Parts/tree/main/3777%20TT%20Motor'],
};
const material = (color, roughness = .68) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .02 });
function circle(radius) { const shape = new THREE.Shape(); shape.absarc(0, 0, radius, 0, Math.PI * 2, false); return shape; }
function circleHole(shape, x, y, radius) { const h = new THREE.Path(); h.absarc(x, y, radius, 0, Math.PI * 2, true); shape.holes.push(h); }
function extrudeX(shape, length, x, mat, bevel = 0) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, steps: 1, curveSegments: 20, bevelEnabled: bevel > 0, bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel });
  geometry.rotateY(Math.PI / 2); geometry.translate(x, 0, 0);
  return new THREE.Mesh(geometry, mat);
}
function latheX(profile, mat, segments = 72) {
  const geometry = new THREE.LatheGeometry(profile.map(([r,x]) => new THREE.Vector2(r,x)), segments);
  geometry.rotateZ(-Math.PI / 2);
  return new THREE.Mesh(geometry, mat);
}
function doubleD(shape, diameter = .0055, flats = .0038) {
  // The source Adafruit TT shaft is Ø5.4 mm / 3.7 mm between its two flats.
  // One tenth millimetre display clearance leaves a visible, genuine socket.
  const radius = diameter / 2, halfFlat = flats / 2, a = Math.asin(halfFlat / radius);
  const h = new THREE.Path();
  h.moveTo(Math.cos(a) * radius, halfFlat); h.lineTo(-Math.cos(a) * radius, halfFlat);
  h.absarc(0, 0, radius, Math.PI - a, Math.PI + a, false);
  h.lineTo(Math.cos(a) * radius, -halfFlat);
  h.absarc(0, 0, radius, Math.PI * 2 - a, Math.PI * 2 + a, false); h.closePath();
  shape.holes.push(h);
}
function rotatedWindow(shape, radius, inner, angle, wide) {
  const spread = wide ? .58 : .51;
  const transform = (r,a) => [Math.sin(a+angle)*r, Math.cos(a+angle)*r];
  const [sx,sy]=transform(inner,-spread*.57), p = new THREE.Path(); p.moveTo(sx,sy);
  const q=(r,a)=>transform(r,a);
  p.bezierCurveTo(...q(inner*1.07,-spread),...q(radius*.84,-spread),...q(radius,-spread*.82));
  p.quadraticCurveTo(...q(radius*1.03,0),...q(radius,spread*.82));
  p.bezierCurveTo(...q(radius*.84,spread),...q(inner*1.07,spread),...q(inner,spread*.57));
  p.quadraticCurveTo(...q(inner*.83,0),sx,sy);p.closePath();shape.holes.push(p);
}
function spokeSlot(shape, angle, start, end, width) {
  const p=new THREE.Path(), c=Math.cos(angle),s=Math.sin(angle), rot=(x,y)=>[x*c-y*s,x*s+y*c];
  p.moveTo(...rot(-width/2,start));p.lineTo(...rot(-width/2,end));p.quadraticCurveTo(...rot(0,end+width*.45),...rot(width/2,end));p.lineTo(...rot(width/2,start));p.quadraticCurveTo(...rot(0,start-width*.45),...rot(-width/2,start));p.closePath();shape.holes.push(p);
}

export function buildStandardTTWheel(spec = {}) {
  if (!['wheel-tt65','wheel-tt60'].includes(spec.id)) return null;
  const thin = spec.id === 'wheel-tt60', radius = (Number(spec.diameter) || (thin ? .0598 : .065)) / 2;
  const width = Number(spec.width) || (thin ? .013 : .026);
  const g = new THREE.Group(), hub = material(thin ? '#8c99a5' : '#f4ce40', .5), rubber = material('#414b56', .86);
  const rimR = thin ? .02795 : radius * .80, openingR = thin ? radius * .81 : radius * .70;
  const tyre = thin ? [
    [rimR-.0003,-width*.34],[radius-.0008,-width*.34],[radius,-width*.22],[radius,width*.22],[radius-.0008,width*.34],[rimR-.0003,width*.34],[rimR-.0003,-width*.34],
  ] : [
    [rimR-.0002,-width/2],[radius*.93,-width/2],[radius*.973,-width*.42],[radius*.975,width*.42],[radius*.93,width/2],[rimR-.0002,width/2],[rimR-.0002,-width/2],
  ];
  g.add(latheX(tyre,rubber));
  if (!thin) {
    const blocks=[];const count=38, rows=3, treadHeight=.0011, tangentLength=2*Math.PI*radius/count*.69;
    for(let row=0;row<rows;row++)for(let i=0;i<count;i++){
      const angle=(i+(row%2)*.5)/count*Math.PI*2, r=Math.sqrt(radius*radius-(tangentLength/2)**2)-treadHeight/2;
      const b=new THREE.BoxGeometry(width*.265,treadHeight,tangentLength);b.rotateX(angle);b.translate((row-1)*width*.285,Math.cos(angle)*r,Math.sin(angle)*r);blocks.push(b);
    }
    const relief = new THREE.Mesh(mergeGeometries(blocks),material('#4b5661',.9));
    relief.name='rubber-tread-blocks';g.add(relief);blocks.forEach(b=>b.dispose());
  }
  // A deep open barrel and two lips replace the previous solid disc. The
  // moulded spokes are one shallow plate; their rounded windows pass through.
  const faceX=thin?width*.13:width*.29, thickness=thin?.0018:.0028;
  g.add(latheX([[rimR-.0016,-width*.42],[rimR,-width*.42],[rimR,width*.40],[rimR-.0016,width*.40],[rimR-.0016,-width*.42]],hub));
  for(const side of [-1,1]){
    const ring=circle(rimR+.00025);circleHole(ring,0,0,rimR-.0017);
    g.add(extrudeX(ring,.001,side*width*.40-.0005,hub));
  }
  const spokes=circle(rimR-.0006);doubleD(spokes);
  for(let i=0;i<5;i++) rotatedWindow(spokes,openingR,thin?.0095:.0115,i*Math.PI*2/5+Math.PI/5,!thin);
  if(thin){
    for(let i=0;i<5;i++)spokeSlot(spokes,i*Math.PI*2/5,.0125,.0235,.0015);
    for(let i=0;i<4;i++){const a=(i+.5)*Math.PI/2;circleHole(spokes,Math.cos(a)*.0066,Math.sin(a)*.0066,.00155);}
  }
  // No generic whole-shape bevel here: it would shrink the precise double-D
  // socket by twice the bevel and make the real 3.7 mm shaft intersect the hub.
  g.add(extrudeX(spokes,thickness,faceX-thickness/2,hub));
  if(!thin){
    const centre=circle(.00925);doubleD(centre);
    g.add(extrudeX(centre,.001,faceX+thickness/2,hub));
  }
  const boss=circle(thin?.004:.0062);doubleD(boss);
  g.add(extrudeX(boss,faceX+width*.47,-width*.47,hub));
  // The lip makes the socket visible from the rear, while staying within the
  // selected tyre-width envelope for the motor placement arithmetic.
  const collar=circle(thin?.0046:.0068);doubleD(collar);
  g.add(extrudeX(collar,.0012,-width*.48,hub));
  g.name=thin?'Adafruit 3757 dimensional wheel':'Standard yellow TT65 dimensional wheel';
  g.traverse(o=>{if(o.isMesh)o.userData.wheelPart=['414b56','4b5661'].includes(o.material?.color?.getHexString())?'tyre':'hub';});
  g.userData.shaftAxis='X';g.userData.shaftCenter=[0,0,0];g.userData.referenceShaft=[0,0,0];
  g.userData.socket={diameter:.0055,acrossFlats:.0038,axis:'X',entryX:-width*.48};
  g.userData.geometryLevel='dimensioned-reference';g.userData.references=WHEEL_REFERENCES_V5[spec.id];
  return g;
}
