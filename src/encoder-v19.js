import * as THREE from 'three';
import {MOTOR_ENCODER_PPR_V19} from './motor-telemetry-v19.js';
import {ENCODER_PATTERN_V20} from './encoder-pattern-v20.js';
import {WHEEL_MOUNTS_V21} from './wheel-parts-v21.js';

const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.65,metalness:.08,...extra});
function box(group,size,position,material,name){const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),material);mesh.position.fromArray(position);mesh.name=name;group.add(mesh);return mesh;}
function plate(group,points,holes,height,y,material,name){
  const shape=new THREE.Shape();points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  for(const [x,z,r]of holes){const hole=new THREE.Path();hole.absarc(x,-z,r,0,Math.PI*2,true);shape.holes.push(hole);}
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,curveSegments:16});geometry.rotateX(-Math.PI/2);
  const mesh=new THREE.Mesh(geometry,material);mesh.position.y=y;mesh.name=name;group.add(mesh);return mesh;
}
function cylinder(group,radius,height,position,material,name){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,16),material);mesh.position.fromArray(position);mesh.name=name;group.add(mesh);return mesh;}
function mountBolts(sensor,holes,plateY){
  const metal=mat('#a9bac8',{metalness:.6}),hardware=new THREE.Group();hardware.name='encoder-carrier-fasteners-v21';sensor.add(hardware);
  for(const [x,z]of holes){
    cylinder(hardware,.00095,.007,[x,plateY+.0005,z],metal,'encoder-M2-shank');
    cylinder(hardware,.0019,.0014,[x,plateY+.0047,z],metal,'encoder-M2-head');
    const points=Array.from({length:6},(_,i)=>[x+Math.cos(i*Math.PI/3)*.00231,z+Math.sin(i*Math.PI/3)*.00231]);
    plate(hardware,points,[[x,z,.001]],.0016,plateY-.0032,metal,'encoder-M2-nut');
  }
}
function wire(sensor,points,color){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,5,.00035,4,false),mat(color));mesh.name='encoder-signal-lead';sensor.add(mesh);}

/** A TT reader belongs on the inner second output shaft, opposite the wheel.
 * The 22 x 1 mm rotor and its 3 mm fork are authored reference geometry. The
 * Adafruit opposite-shaft example is 25.75 x 2.55 mm, not this part's CAD.
 * A single optical channel counts apertures; signed direction is simulator
 * information, not an extra physical quadrature channel.
 */
export function createEncoderV19({side=1,wheelWidth=.015,compact=false,axleToWheel=.0263,innerBody=.0113,plateY=compact ? .0052 : .0105}={}){
  if(compact)return createWheelApertureReaderV20({side,wheelWidth,plateY});
  const dimensions=WHEEL_MOUNTS_V21.tt,radius=dimensions.diskRadius,thickness=dimensions.diskThickness;
  const axleX=-side*(axleToWheel+innerBody+dimensions.diskOffsetFromInnerCase);
  const shape=new THREE.Shape();shape.absarc(0,0,radius,0,Math.PI*2,false);
  const bore=new THREE.Path();bore.absarc(0,0,dimensions.diskBoreDiameter/2,0,Math.PI*2,true);shape.holes.push(bore);
  for(let i=0;i<MOTOR_ENCODER_PPR_V19;i++){
    const theta=i*Math.PI*2/MOTOR_ENCODER_PPR_V19,a=theta-.065,b=theta+.065,inner=radius*.60,outer=radius*.87,slot=new THREE.Path();
    slot.moveTo(inner*Math.cos(a),inner*Math.sin(a));slot.lineTo(outer*Math.cos(a),outer*Math.sin(a));slot.lineTo(outer*Math.cos(b),outer*Math.sin(b));slot.lineTo(inner*Math.cos(b),inner*Math.sin(b));slot.closePath();shape.holes.push(slot);
  }
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:24});geometry.translate(0,0,-thickness/2);geometry.rotateY(Math.PI/2);
  const disk=new THREE.Mesh(geometry,mat('#414b54',{metalness:.16}));disk.position.x=axleX;disk.name='output-shaft-encoder-disk-v19';
  disk.userData={pulsesPerRevolution:MOTOR_ENCODER_PPR_V19,sourceRole:'studio-authored-reference',manufacturable:false,physicalTest:false,shaftEnd:'inner-second-output',diameter:radius*2,thickness};
  const rotor=new THREE.Group();rotor.name='encoder-rotor-v19';rotor.add(disk);
  const collarShape=new THREE.Shape();collarShape.absarc(0,0,.004,0,Math.PI*2,false);const collarBore=new THREE.Path();collarBore.absarc(0,0,.0028,0,Math.PI*2,true);collarShape.holes.push(collarBore);
  const collarGeometry=new THREE.ExtrudeGeometry(collarShape,{depth:.0018,bevelEnabled:false,curveSegments:16});collarGeometry.translate(0,0,-.0009);collarGeometry.rotateY(Math.PI/2);
  const collar=new THREE.Mesh(collarGeometry,mat('#9ba5ac',{metalness:.55}));collar.position.x=axleX-side*.0014;collar.name='encoder-inner-shaft-clamp-collar-v21';rotor.add(collar);
  const setScrew=cylinder(rotor,.00065,.0016,[collar.position.x,.0035,0],mat('#72818c',{metalness:.6}),'encoder-collar-set-screw-v21');setScrew.userData.role='illustrative clamp; physical bore/torque unverified';

  const sensor=new THREE.Group();sensor.name='optical-encoder-reader-v19';const black=mat('#26343e'),green=mat('#397b6e'),carrier=mat('#b8c7d2');
  const sensingZ=-radius*.76,prongOffset=dimensions.forkGap/2+.0006;
  for(const x of [axleX-prongOffset,axleX+prongOffset])box(sensor,[.0012,.005,.006],[x,0,sensingZ],black,'encoder-fork-prong');
  // At the front rim the bridge is outside the entire swept disk volume.
  box(sensor,[.0054,.008,.003],[axleX,.0015,-.0132],black,'encoder-fork-bridge');
  box(sensor,[.0016,.006,.004],[axleX,.0049,-.0174],green,'encoder-vertical-pcb');
  const carrierBottom=plateY-.0016,postHeight=Math.max(.0005,carrierBottom-.0055);
  box(sensor,[.0054,postHeight,.003],[axleX,.0055+postHeight/2,-.0132],carrier,'encoder-fixed-mount-post');
  const anchorX=-side*(axleToWheel+dimensions.carrierAnchorFromMotor),mountZ=dimensions.carrierZ.map(z=>z-dimensions.nominalWheelZ);
  const outline=[[-.0027,-.0169],[.0028,-.0169],[.0028,-.0239],[.0088,-.0239],[.0088,-.0114],[-.0027,-.0114]].map(([u,z])=>[axleX-side*u,z]);
  const holes=mountZ.map(z=>[anchorX,z]);
  plate(sensor,outline,holes.map(([x,z])=>[x,z,.00115]),.0016,carrierBottom,carrier,'inner-shaft-reader-carrier-v21');
  mountBolts(sensor,holes,plateY);
  for(const [i,color]of ['#c66c62','#39424d','#d8bf69'].entries())wire(sensor,[[axleX,.0058+(i-1)*.001,-.0185],[anchorX,.007,-.0205],[anchorX-side*.008,plateY-.003,-.025]],color);
  sensor.userData={sourceRole:'studio-authored-reference',manufacturable:false,physicalTest:false,channels:1,directionSource:'simulator',reference:'https://www.adafruit.com/product/3782',shaftEnd:'inner-second-output',pulsesPerRevolution:MOTOR_ENCODER_PPR_V19,
    sensingOrigin:[axleX-side*(dimensions.forkGap/2-.0001),0,sensingZ],sensingDirection:[side,0,0],
    mountingHoles:holes.map(([x,z])=>({center:[x,plateY,z],diameter:.0023,axis:'Y'})),forkGap:dimensions.forkGap,diskThickness:thickness};
  return {disk:rotor,sensor,massKg:.006};
}

/** Fixed reflective reader for the five real N20 hub apertures. The carrier
 * bolts through the revised plate ahead of the motor; no invented extra rotor. */
function createWheelApertureReaderV20({side,wheelWidth,plateY}){
  const pattern=ENCODER_PATTERN_V20.n20,dimensions=WHEEL_MOUNTS_V21.n20,sensor=new THREE.Group();sensor.name='optical-encoder-reader-v19';
  const board=mat('#397b6e'),black=mat('#26343e'),lens=mat('#466c83'),bracket=mat('#aebdc9');
  const x=-side*(wheelWidth/2+.0025),z=-pattern.radius,boardX=-side*(wheelWidth/2+.0033);
  box(sensor,[.0016,.010,.012],[boardX,-.0003,z-.007],board,'wheel-encoder-pcb');
  box(sensor,[.0025,.007,.0052],[x,0,z],black,'wheel-aperture-optical-pair');
  for(const y of [-.0017,.0017]){const eye=cylinder(sensor,.0011,.0003,[x+side*.00135,y,z],lens,'wheel-aperture-optical-window');eye.rotation.z=Math.PI/2;}
  const anchorX=-side*(dimensions.nominalWheelX-dimensions.carrierX),mountZ=dimensions.carrierZ.map(v=>v-dimensions.nominalWheelZ),holes=mountZ.map(v=>[anchorX,v]);
  const z0=-.039-dimensions.nominalWheelZ,z1=-.025-dimensions.nominalWheelZ;
  plate(sensor,[[anchorX-.0025,z0],[anchorX+.0025,z0],[anchorX+.0025,z1],[anchorX-.0025,z1]],holes.map(([a,b])=>[a,b,.00115]),.0016,plateY-.0016,bracket,'inboard-encoder-bracket');
  // Edge clip meets the PCB's inner face without filling its volume.
  box(sensor,[.0004,.0044,.003],[-side*(wheelWidth/2+.0043),plateY-.0038,mountZ[0]],bracket,'wheel-encoder-pcb-edge-clip');
  mountBolts(sensor,holes,plateY);
  for(const [i,color]of ['#c66c62','#39424d','#d8bf69'].entries())wire(sensor,[[boardX,-.0003+(i-1)*.001,z-.012],[anchorX,.003,mountZ[1]],[anchorX-side*.006,plateY-.003,mountZ[1]-.003]],color);
  sensor.userData={sourceRole:'studio-authored-reference',manufacturable:false,physicalTest:false,channels:1,directionSource:'simulator',pattern:'wheel-apertures',pulsesPerRevolution:pattern.pulsesPerRevolution,apertureRadius:pattern.radius,apertureHoleRadius:pattern.holeRadius,
    sensingOrigin:[x+side*.0015,0,z],sensingDirection:[side,0,0],mountingHoles:holes.map(([a,b])=>({center:[a,plateY,b],diameter:.0023,axis:'Y'}))};
  const disk=new THREE.Group();disk.name='encoder-rotor-v19';disk.userData.pattern='existing-wheel-apertures';return {disk,sensor,massKg:.003};
}
