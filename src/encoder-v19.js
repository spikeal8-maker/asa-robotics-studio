import * as THREE from 'three';
import {MOTOR_ENCODER_PPR_V19} from './motor-telemetry-v19.js';

/** Original illustrative 20-slot output-shaft encoder. DFRobot SEN0038 is a
 * reference for the optical principle/20 PPR, not an asserted fit to these
 * chassis. The N20 adapter is a Studio concept, not a purchasable SEN0038 kit.
 */
export function createEncoderV19({side = 1, wheelWidth = .015, compact = false} = {}) {
  const radius = compact ? .0085 : .012;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, compact ? .0016 : .0027, 0, Math.PI * 2, true);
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
  const axleX = side * (wheelWidth / 2 + .0065);
  disk.position.x = axleX - .00035;
  disk.name = 'output-shaft-encoder-disk-v19';
  disk.userData = {pulsesPerRevolution:MOTOR_ENCODER_PPR_V19,sourceRole:'studio-authored-reference',manufacturable:false};
  const sensor = new THREE.Group(); sensor.name = 'optical-encoder-reader-v19';
  const black = new THREE.MeshStandardMaterial({color:'#222c36',roughness:.7});
  const green = new THREE.MeshStandardMaterial({color:'#397b6e',roughness:.8});
  const part = (w,h,d,x,y,z,material) => {const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);sensor.add(m);};
  const sensingZ = radius * .76;
  part(.011,.002,.013,axleX,.006,sensingZ,green);
  for (const x of [axleX-.0025,axleX+.0025]) part(.003,.008,.004,x,.001,sensingZ,black);
  part(.008,.002,.004,axleX,.005,sensingZ,black);
  // A short, visible three-wire lead ends at the mounting area; it is not an
  // Arduino pin assignment. Virtual encoder reporters are simple-mode only.
  for (const [i,color] of ['#cc665f','#333d48','#d5bd62'].entries()) {
    const points = [new THREE.Vector3(axleX+(i-1)*.0015,.007,sensingZ+.006),new THREE.Vector3(axleX+(i-1)*.0015,.014,sensingZ+.010),new THREE.Vector3(axleX-side*.007,.018,sensingZ+.012)];
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),6,.00045,4,false),new THREE.MeshStandardMaterial({color,roughness:.7}));sensor.add(cable);
  }
  sensor.userData = {sourceRole:'studio-authored-reference',manufacturable:false,channels:1,directionSource:'simulator',reference:'https://wiki.dfrobot.com/sen0038/'};
  const rotor = new THREE.Group(); rotor.name = 'encoder-rotor-v19'; rotor.add(disk);
  const coupling = new THREE.Mesh(new THREE.CylinderGeometry(compact?.0025:.0035,compact?.0025:.0035,.006,12),new THREE.MeshStandardMaterial({color:'#9ba5ac',metalness:.55,roughness:.4}));
  coupling.rotation.z = Math.PI / 2; coupling.position.x = side * (wheelWidth / 2 + .003); coupling.name = 'encoder-wheel-hub-adapter-v19'; rotor.add(coupling);
  return {disk:rotor,sensor,massKg:compact?.004:.006};
}
