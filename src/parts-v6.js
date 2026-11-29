import * as THREE from 'three';
import { flatPrintedLabel } from './component-labels-v5.js';
import { PREPARED_18650_HOUSING_V7 } from './battery-holder-prepared-v7.js';

// Display reconstructions of purchased components. Sources and dimensional
// assumptions are recorded separately; these are not printable electronics.
export const COMPONENT_DATUMS_V6 = {
  'sensor-hcsr04': {pcb:{width:.045,height:.020,thickness:.0016}, holes:[[-.0205,.0015],[.0205,.0185]],holeDiameter:.002,pinLength:.006,source:'assets/cad/HC-SR04.step'},
  'sensor-ping3': {pcb:{width:.04572,height:.02134,thickness:.0016},holes:[[-.02032,.00254],[.02032,.018796]],holeDiameter:.0031,pinLength:.006,source:'https://www.parallax.com/product/ping-ultrasonic-distance-sensor/'},
  'breadboard-mini170': {width:.035,depth:.047,height:.010,pitch:.00254,rows:17,columnsPerBank:5,mountingHoles:[[0,-.0203],[0,.0203]],holeDiameter:.0022},
  'caster-swivel-21': {width:.038,depth:.032,height:.033,wheelDiameter:.021,wheelWidth:.0142,mountingHoles:[[-.015,-.0115],[.015,-.0115],[-.015,.0115],[.015,.0115]],holeDiameter:.004},
  'power-switch-kcd1': {width:.015,depth:.021,height:.025,mountingPlaneY:.019,body:[.013,.0185],cutout:[.0132,.0192]},
};
// The 18650 pair is measured from the preserved Makers Pet STEP body. These
// bores are under the removable cells; the holder is fastened before loading.
export const BATTERY_MOUNT_DATUMS_V7 = {
 'battery-2x18650': {mountingHoles:[-.009925,.009925].map(x=>({center:[x,0,0],diameter:.0031,axis:'Y',through:true})),headTopY:.00115,screwDiameter:.002,screwLength:.008,washerOuter:.006,source:'assets/cad/Holder-2x18650.step',mountingSequence:'countersink-empty-holder-fasten-then-cells',preparation:'Two 90-degree countersinks in existing bores; purchased housing requires preparation',preparedSource:'assets/cad/Holder-2x18650-prepared-v7.step'},
 ...Object.fromEntries([3,4,6,8].map(n=>['battery-'+n+'aa',{mountingHoles:[-.017,.017].map(z=>({center:[0,0,z],diameter:.0032,axis:'Y',through:true})),headTopY:.0015,screwDiameter:.002,screwLength:.008,washerOuter:.006,source:'dimensioned-holder-family-not-vendor-CAD',mountingSequence:'empty-holder-then-cells'}]))
};
/** The source CAD is kept untouched. This prepared housing contains actual
 * machined countersinks; its cells, contacts and springs retain source meshes. */
export function applyPreparedBatteryHousingV7(root,spec={}){
 if(spec.id!=='battery-2x18650'||root.userData.preparedBatteryHousingV7)return root;
 const housing=root.children.find(o=>o.isMesh&&o.name.startsWith('CAD solid 1 /'));
 if(!housing)return root;
 const p=PREPARED_18650_HOUSING_V7.part,geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(p.positions,3));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(p.normals,3));
 geometry.setIndex(p.indices);housing.geometry.dispose();housing.geometry=geometry;
 housing.userData.purchasedPreparation=PREPARED_18650_HOUSING_V7.metadata;
 root.userData.preparedBatteryHousingV7=true;
 return root;
}
const M=(color,metalness=0,roughness=.62)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
function box(g,w,h,d,color,x=0,y=0,z=0,metalness=0){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),M(color,metalness));m.position.set(x,y,z);g.add(m);return m;}
function cylinder(g,r,h,color,x=0,y=0,z=0,axis='Y',metalness=.2,segments=40){const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,segments),M(color,metalness,.45));if(axis==='Z')m.rotation.x=Math.PI/2;if(axis==='X')m.rotation.z=Math.PI/2;m.position.set(x,y,z);g.add(m);return m;}
function outline(w,d,r=.001){const s=new THREE.Shape(),x=w/2,z=d/2;s.moveTo(-x+r,-z);s.lineTo(x-r,-z);s.quadraticCurveTo(x,-z,x,-z+r);s.lineTo(x,z-r);s.quadraticCurveTo(x,z,x-r,z);s.lineTo(-x+r,z);s.quadraticCurveTo(-x,z,-x,z-r);s.lineTo(-x,-z+r);s.quadraticCurveTo(-x,-z,-x+r,-z);return s;}
function hole(s,x,y,r){const h=new THREE.Path();h.absarc(x,y,r,0,Math.PI*2,true);s.holes.push(h);}
function rectHole(s,x,y,w,d){const h=new THREE.Path();h.moveTo(x-w/2,y-d/2);h.lineTo(x-w/2,y+d/2);h.lineTo(x+w/2,y+d/2);h.lineTo(x+w/2,y-d/2);h.closePath();s.holes.push(h);}
function flat(g,s,depth,color,y=0){const geo=new THREE.ExtrudeGeometry(s,{depth,curveSegments:12,bevelEnabled:false});geo.rotateX(-Math.PI/2);const m=new THREE.Mesh(geo,M(color));m.position.y=y;g.add(m);return m;}
function ring(g,outer,inner,depth,color,x,y,z){const s=new THREE.Shape();s.absarc(0,0,outer,0,Math.PI*2);hole(s,0,0,inner);const m=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth,curveSegments:32,bevelEnabled:false}),M(color,.24,.38));m.position.set(x,y,z);g.add(m);return m;}
function frontLabel(g,text,w,h,x,y,z,color='#effcff'){const t=flatPrintedLabel(text,w,h,color);t.rotation.y=Math.PI;t.position.set(x,y,z);g.add(t);return t;}
function topLabel(g,text,w,h,x,y,z,color='#f0faf5'){const t=flatPrintedLabel(text,w,h,color);t.rotation.x=-Math.PI/2;t.position.set(x,y,z);g.add(t);return t;}
function smd(g,x,y,z,w,h,color='#75818d'){box(g,w,h,.0014,color,x,y,z);for(const sx of [-1,1])box(g,.00045,h+.0001,.00145,'#d0d8dc',x+sx*w*.45,y,z,.22);}

function ultrasonic(id){
 const d=COMPONENT_DATUMS_V6[id],ping=id==='sensor-ping3',g=new THREE.Group();
 const board=outline(d.pcb.width,d.pcb.height,.0006);for(const [x,y]of d.holes)hole(board,x,y-d.pcb.height/2,d.holeDiameter/2);
 const pcb=new THREE.Mesh(new THREE.ExtrudeGeometry(board,{depth:.0016,curveSegments:12,bevelEnabled:false}),M(ping?'#319b6f':'#298ea9'));
 pcb.position.y=d.pcb.height/2;pcb.name='ultrasonic-pcb';g.add(pcb);
 // Source board hole positions are retained. Copper annuli are open rings,
 // so the mounting holes remain real voids rather than painted circles.
 for(const[x,y]of d.holes){const a=ring(g,d.holeDiameter/2+.00035,d.holeDiameter/2,.00006,'#d8bd70',x,y,-.00007);a.name='mount-annulus';}
 const capY=ping?.0106:.010,capX=ping?.0127:.013;
 for(const sign of [-1,1]){
  const x=sign*capX;
  ring(g,.008,.00705,.0118,'#c8d4dc',x,capY,-.0118);
  ring(g,.00815,.0069,.0007,'#dbe3e8',x,capY,-.0125);
  cylinder(g,.00685,.00035,'#748a96',x,capY,-.01165,'Z',.04,40).name='transducer-mesh-back';
  // Fine stainless mesh recessed behind the rolled aluminium lip.
  for(let k=-7;k<=7;k++){
   const a=k*.00085,half=Math.sqrt(Math.max(0,.0067**2-a*a));
   box(g,half*2,.00014,.00013,'#c6d5dd',x,capY+a,-.01195,.22);
   box(g,.00014,half*2,.00013,'#c6d5dd',x+a,capY,-.01201,.22);
  }
  frontLabel(g,sign<0?'T':'R',.0027,.0023,x,capY-.0060,-.01265,'#5b7180');
 }
 // Genuine back components remain distinct from the can walls.
 box(g,ping?.010:.012,.004,ping?.0014:.0018,'#7c8792',0,.010,ping?.0019:.0025);
 for(const side of [-1,1])for(let j=0;j<7;j++)box(g,.001,.00028,.00045,'#c9d3d8',side*(ping?.0056:.0066),.0075+j*.0008,ping?.0019:.0024,.15);
 for(const [x,y]of [[-.018,.005],[.018,.005],[-.008,.017],[.008,.017]])smd(g,x,y,ping?.00185:.0023,.003,.0014);
 cylinder(g,ping?.00075:.0015,.0035,'#c9d5df',0,.0165,ping?.0019:.00235,'X',.25,24);
 const count=ping?3:4,pitch=.00254;
 box(g,(count-1)*pitch+.0023,.0022,.0024,'#7a8690',0,.0011,ping?.0014:.0023);
 for(let i=0;i<count;i++){const x=(i-(count-1)/2)*pitch;box(g,.00064,.008,.00064,'#d3b66f',x,-.002,ping?.0014:.0024,.25);}
 frontLabel(g,ping?'PING':'HC-SR04',ping?.010:.012,.0017,0,ping?.0197:.0187,-.00008);
 frontLabel(g,ping?'G 5 S':'V T E G',ping?.009:.013,.0014,0,.0021,-.00008);
 g.userData.mountingHoles=d.holes.map(([x,y])=>({center:[x,y,.0008],diameter:d.holeDiameter,axis:'Z',through:true}));
 g.userData.pcbBackZ=.0016;g.userData.pcbFrontZ=0;g.userData.sourceGeometry=d.source;
 g.userData.geometryLevel='dimensioned-reference';g.userData.acousticCenters=[[-capX,capY,-.0125],[capX,capY,-.0125]];
 g.userData.opticalOrigin=[0,capY,-.0125];g.userData.opticalDirection=[0,0,-1];
 return g;
}
function miniBreadboard(){
 const d=COMPONENT_DATUMS_V6['breadboard-mini170'],g=new THREE.Group();
 const base=outline(d.width,d.depth,.0012);for(const[x,z]of d.mountingHoles)hole(base,x,-z,d.holeDiameter/2);flat(g,base,.008,'#dbe2e5');
 const upper=outline(d.width,d.depth,.0012);for(const[x,z]of d.mountingHoles)hole(upper,x,-z,d.holeDiameter/2);
 rectHole(upper,0,0,.0036,.038);
 const points=[];for(const sign of[-1,1])for(let c=0;c<5;c++)for(let r=0;r<17;r++){
  const x=sign*(.00381+c*.00254),z=(r-8)*.00254;rectHole(upper,x,-z,.00125,.00125);points.push([x,z]);
 }
 flat(g,upper,.002,'#f1f4f5',.008).name='170-contact-holes';
 // Metal contact springs are recessed, visible through real square openings.
 for(const[x,z]of points)box(g,.00092,.0002,.00032,'#a8b5bf',x,.0083,z,.2);
 g.userData.mountingHoles=d.mountingHoles.map(([x,z])=>({center:[x,0,z],diameter:d.holeDiameter,axis:'Y',through:true}));
 g.userData.contactCount=170;g.userData.contactPitch=.00254;g.userData.geometryLevel='dimensioned-reference';
 return g;
}
function pp3Holder(){
 const g=new THREE.Group(),base=outline(.0305,.055,.002);for(const z of[-.018,.018])hole(base,0,-z,.0016);flat(g,base,.0018,'#88929b');
 // Open frame leaves the complete labelled cell visible. Nominal cell body
 // 26.5 × 17.5 × 48.5 mm, laid lengthwise along Z, clips clear its contacts.
 for(const side of[-1,1])box(g,.0014,.012,.052,'#87949d',side*.01445,.0078,0);
 for(const z of[-.0265,.0265])box(g,.0275,.006,.0015,'#87949d',0,.0048,z);
 const cell=box(g,.0265,.0175,.0465,'#a8b3b8',0,.01055,0,.15);cell.name='pp3-visible-cell';
 box(g,.0265,.0045,.0466,'#d6b46b',0,.0171,0,.1);
 topLabel(g,'9V',.011,.007,0,.0194,0,'#5b6470');
 topLabel(g,'PP3',.010,.003,0,.01942,.013,'#5b6470');
 cylinder(g,.0023,.0015,'#d3dce2',-.006,.0105,-.024,'Z',.25,24);
 ring(g,.0035,.0026,.0015,'#c8d2d8',.006,.0105,-.0247);
 g.userData.mountingHoles=[-.018,.018].map(z=>({center:[0,0,z],diameter:.0032,axis:'Y',through:true}));
 g.userData.geometryLevel='dimensioned-reference';g.userData.containsBattery=true;return g;
}
function smallCaster(){
 const g=new THREE.Group(),d=COMPONENT_DATUMS_V6['caster-swivel-21'];
 const plate=outline(.038,.032,.003);for(const[x,z]of d.mountingHoles)hole(plate,x,-z,.002);flat(g,plate,.0012,'#cad4da',.0318).name='caster-mounting-plate';
 cylinder(g,.0105,.0027,'#b5c1ca',0,.0304,0);cylinder(g,.009,.004,'#c8d3da',0,.0278,0);
 const fork=new THREE.Group();fork.name='caster-swivel';g.add(fork);
 // Rounded nylon tread, not a square-edged scaled version of the old caster.
 const profile=[new THREE.Vector2(.0022,-.0071),new THREE.Vector2(.0089,-.0071),new THREE.Vector2(.0101,-.0061),new THREE.Vector2(.0105,-.0048),new THREE.Vector2(.0105,.0048),new THREE.Vector2(.0101,.0061),new THREE.Vector2(.0089,.0071),new THREE.Vector2(.0022,.0071),new THREE.Vector2(.0022,-.0071)];
 const geo=new THREE.LatheGeometry(profile,56);geo.rotateZ(-Math.PI/2);
 const wheel=new THREE.Mesh(geo,M('#d8dee2',.02,.62));wheel.position.set(0,.0105,.005);wheel.name='caster-wheel-roll';fork.add(wheel);
 cylinder(fork,.002,.0195,'#a4b2bd',0,.0105,.005,'X');
 for(const side of[-1,1]){
  const s=new THREE.Shape();s.moveTo(-.007,.028);s.lineTo(.006,.028);s.lineTo(.011,.014);s.quadraticCurveTo(.012,.007,.005,.0065);s.quadraticCurveTo(-.001,.007,-.002,.012);s.lineTo(-.007,.025);s.closePath();hole(s,.005,.0105,.00205);
  const f=new THREE.ExtrudeGeometry(s,{depth:.0012,curveSegments:10,bevelEnabled:false});f.rotateY(-Math.PI/2);f.translate(side<0?-.0083:.0095,0,0);
  const m=new THREE.Mesh(f,M('#becbd4',.3,.42));fork.add(m);
  cylinder(fork,.0032,.001,'#cbd7de',side*.0100,.0105,.005,'X',.28,6);
 }
 g.userData.mountingPlaneY=.033;g.userData.mountingHoles=d.mountingHoles.map(([x,z])=>({center:[x,.0324,z],diameter:.004,axis:'Y',through:true}));
 g.userData.wheelAxis='X';g.userData.wheelCenter=[0,.0105,.005];g.userData.geometryLevel='dimensioned-reference';return g;
}
function largerRocker(){
 const d=COMPONENT_DATUMS_V6['power-switch-kcd1'],g=new THREE.Group();
 box(g,.013,.0124,.0185,'#7f8b95',0,.0128,0);
 const bezel=outline(.015,.021,.001);rectHole(bezel,0,0,.0115,.0168);flat(g,bezel,.0018,'#75838e',.019);
 const rocker=new THREE.Group();rocker.name='switch-rocker';rocker.position.y=.0223;rocker.rotation.x=.14;g.add(rocker);
 box(rocker,.011,.002,.0156,'#a0abb4');
 topLabel(rocker,'I',.0035,.004,0,.00104,-.004);topLabel(rocker,'O',.0035,.004,0,.00104,.004);
 for(const z of[-.0035,.0035]){
  const s=new THREE.Shape();s.moveTo(-.0024,0);s.lineTo(.0024,0);s.lineTo(.0024,.0072);s.lineTo(-.0024,.0072);s.closePath();rectHole(s,0,.0024,.0013,.0026);
  const p=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:.0005,bevelEnabled:false}),M('#c9d4db',.25));p.position.z=z-.00025;g.add(p);
 }
 for(const side of[-1,1])box(g,.010,.0009,.0012,'#93a0aa',0,.012,side*.0095);
 g.userData.mountingPlaneY=.019;g.userData.mountingBody=d.body;g.userData.displayCutout=d.cutout;g.userData.geometryLevel='dimensioned-reference';return g;
}
export function buildV6DetailedComponent(spec={}){
 if(['sensor-hcsr04','sensor-ping3'].includes(spec.id))return ultrasonic(spec.id);
 if(spec.id==='breadboard-mini170')return miniBreadboard();
 if(spec.id==='battery-holder-9v-open')return pp3Holder();
 if(spec.id==='caster-swivel-21')return smallCaster();
 if(spec.id==='power-switch-kcd1')return largerRocker();
 return null;
}
