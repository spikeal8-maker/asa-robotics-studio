import * as THREE from 'three';
import {MOTOR_ENCODER_PPR_V19} from './motor-telemetry-v19.js';
import {ENCODER_PATTERN_V20} from './encoder-pattern-v20.js';

/** The TT optical encoder uses a 20-slot output-shaft disk. DFRobot SEN0038
 * is a reference for that principle/20 PPR, not an asserted mechanical fit.
 * The compact N20 reader observes the five existing wheel apertures instead.
 */
export function createEncoderV19({side = 1, wheelWidth = .015, compact = false} = {}) {
  if(compact)return createWheelApertureReaderV20({side,wheelWidth});
  const radius = .012;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, .0027, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  for (let i = 0; i < MOTOR_ENCODER_PPR_V19; i++) {
    const theta = i * Math.PI * 2 / MOTOR_ENCODER_PPR_V19;
    const a = theta - .065, b = theta + .065;
    const inner = radius * .60, outer = radius * .87;
    const slot = new THREE.Path();
    slot.moveTo(inner * Math.cos(a), inner * Math.sin(a));
    slot.lineTo(outer * Math.cos(a), outer * Math.sin(a));
    slot.lineTo(outer * Math.cos(b), outer * Math.sin(b));
    slot.lineTo(inner * Math.cos(b), inner * Math.sin(b));
    slot.closePath(); shape.holes.push(slot);
  }
  const disk = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {depth: .0007, bevelEnabled: false, curveSegments: 12}), new THREE.MeshStandardMaterial({color:'#414b54',roughness:.6,metalness:.16}));
  disk.rotation.y = Math.PI / 2;
  // Inboard of the tyre, between the wheel and the motor. The reader stays
  // fixed on the chassis while only the perforated disk turns with the shaft.
  const axleX = -side * (wheelWidth / 2 + .002);
  disk.position.x = axleX - .00035;
  disk.name = 'output-shaft-encoder-disk-v19';
  disk.userData = {pulsesPerRevolution:MOTOR_ENCODER_PPR_V19,sourceRole:'studio-authored-reference',manufacturable:false};
  const sensor = new THREE.Group(); sensor.name = 'optical-encoder-reader-v19';
  const black = new THREE.MeshStandardMaterial({color:'#222c36',roughness:.7});
  const green = new THREE.MeshStandardMaterial({color:'#397b6e',roughness:.8});
  const part = (w,h,d,x,y,z,material,name) => {const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.name=name||'';sensor.add(m);};
  const sensingZ = radius * .76;
  // The source TT assembly leaves 4 mm between the inner tyre face and the
  // gearbox shell. A narrow authored fork fits that gap; its vertical PCB
  // and bridge sit beyond the disk radius rather than cutting through it.
  part(.0016,.012,.013,axleX,.007,radius+.0085,green,'encoder-vertical-pcb');
  for (const x of [axleX-.00125,axleX+.00125]) part(.0012,.008,.008,x,.001,sensingZ,black,'encoder-fork-prong');
  part(.0037,.006,.004,axleX,.001,radius+.0025,black,'encoder-fork-bridge');
  // A short, visible three-wire lead ends at the mounting area; it is not an
  // Arduino pin assignment. Virtual encoder reporters are simple-mode only.
  for (const [i,color] of ['#cc665f','#333d48','#d5bd62'].entries()) {
    const points = [new THREE.Vector3(axleX+(i-1)*.0015,.007,sensingZ+.006),new THREE.Vector3(axleX+(i-1)*.0015,.014,sensingZ+.010),new THREE.Vector3(axleX-side*.007,.018,sensingZ+.012)];
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),4,.00045,4,false),new THREE.MeshStandardMaterial({color,roughness:.7}));sensor.add(cable);
  }
  sensor.userData = {sourceRole:'studio-authored-reference',manufacturable:false,channels:1,directionSource:'simulator',reference:'https://wiki.dfrobot.com/sen0038/'};
  const rotor = new THREE.Group(); rotor.name = 'encoder-rotor-v19'; rotor.add(disk);
  const coupling = new THREE.Mesh(new THREE.CylinderGeometry(.0035,.0035,.006,12),new THREE.MeshStandardMaterial({color:'#9ba5ac',metalness:.55,roughness:.4}));
  coupling.rotation.z = Math.PI / 2; coupling.position.x = -side * (wheelWidth / 2 + .0015); coupling.name = 'encoder-wheel-hub-adapter-v19'; rotor.add(coupling);
  return {disk:rotor,sensor,massKg:.006};
}

/** A small reflective reader watches the existing five holes from the
 * inboard face. It needs no fork outside the tyre and no additional rotor. */
function createWheelApertureReaderV20({side,wheelWidth}) {
  const pattern=ENCODER_PATTERN_V20.n20,sensor=new THREE.Group();
  sensor.name='optical-encoder-reader-v19';
  const mat=color=>new THREE.MeshStandardMaterial({color,roughness:.65,metalness:.08});
  const board=mat('#397b6e'),black=mat('#26343e'),lens=mat('#466c83'),bracket=mat('#aebdc9');
  const x=-side*(wheelWidth/2+.0025),z=-pattern.radius;
  const part=(size,position,material,name)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),material);mesh.position.fromArray(position);mesh.name=name;sensor.add(mesh);return mesh;};
  // The board sits ahead of the motor envelope; its mounting bridge passes
  // above the gearbox, leaving the lens alone opposite the existing holes.
  part([.0016,.011,.012],[x-side*.002,0,z-.007],board,'wheel-encoder-pcb');
  part([.0025,.007,.006],[x,0,z],black,'wheel-aperture-optical-pair');
  for(const y of [-.0017,.0017]){
    const eye=new THREE.Mesh(new THREE.CylinderGeometry(.0011,.0011,.0003,12),lens);
    eye.rotation.z=Math.PI/2;eye.position.set(x+side*.00135,y,z);eye.name='wheel-aperture-optical-window';sensor.add(eye);
  }
  part([.005,.003,.020],[x-side*.004,.0068,z+.006],bracket,'inboard-encoder-bracket');
  for(const [i,color] of ['#c66c62','#39424d','#d8bf69'].entries()){
    const cable=new THREE.Mesh(new THREE.CylinderGeometry(.00045,.00045,.015,6),mat(color));
    cable.position.set(x-side*.004,.009+(i-1)*.001,z+.004);cable.rotation.x=Math.PI/5;sensor.add(cable);
  }
  sensor.userData={sourceRole:'studio-authored-reference',manufacturable:false,channels:1,directionSource:'simulator',pattern:'wheel-apertures',pulsesPerRevolution:pattern.pulsesPerRevolution,apertureRadius:pattern.radius,apertureHoleRadius:pattern.holeRadius,sensingOrigin:[x+side*.0015,0,z],sensingDirection:[side,0,0]};
  const disk=new THREE.Group();disk.name='encoder-rotor-v19';disk.userData.pattern='existing-wheel-apertures';
  return {disk,sensor,massKg:.003};
}
