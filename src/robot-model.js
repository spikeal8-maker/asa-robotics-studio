import {createEncoderV19} from './encoder-v19.js';
import {buildWheelPlateV21} from './wheel-parts-v21.js';
import {encoderPatternV20} from './encoder-pattern-v20.js';
import {SMART_TCRT_AO_V19,isSmartAnalogLineSensorV19,smartAnalogLinePlacementsV19} from './line-sensor-v19.js';
import {QTR_1A_V18,isQtr1aV18,qtr1aPlacementsV18} from './line-sensor-v18.js';
import {buildRoundPart,buildRoundSupports,getRoundPlacementOptions,getRoundLinePlacements} from './round-platform-v8.js';
import {buildCustomPartModel,getCustomPlacementOptions,attachCustomParts,updateCustomPartNodes,customPartMassRecords} from './custom-parts-v8.js';
import * as THREE from 'three';
import { importedCadModels } from './asset-data.js';
import { getComponent, defaultRobotParts } from './catalog.js';
import { fabricationModels } from './fabrication.js';
import { userChassisModels } from './user-chassis.js';
import { buildDetailedComponent, applyReadableComponentMaterials, addComponentDetails } from './component-assets-v4.js';
import { buildStandardTTWheel } from './standard-wheels-v5.js';
import { getRobotMechanics, getMechanicalPlacementOptions, MECHANICAL_MOVABLE_SLOTS } from './mechanics-v5.js';
import { ASSEMBLY_V6, componentPlacementDefaultsV6, lineSensorPlacementsV6 } from './assembly-layout-v6.js';
import {getSensorLayoutV27,sensorLayoutKeyV27,SENSOR_MOUNT_NOTICE_V27} from './sensor-layout-v27.js';
import * as partsV7 from './parts-v6.js';
export { getRobotMechanics } from './mechanics-v5.js';

const number = (v, fallback = 0) => Number.isFinite(+v) ? +v : fallback;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const isUnderside = deck => deck === 'underside' || deck === 'underUpper';
const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .66, metalness: .04, ...extra });
const palette = () => ({
  metal: material('#bac8d3', { metalness: .6, roughness: .38 }),
  black: material('#29323c'), rubber: material('#30363c', { roughness: .94 }),
  yellow: material('#eac338'), brass: material('#c3a362', { metalness: .5 }),
  board: material('#278675'), ivory: material('#e3e8e8'), blue: material('#537da3')
});
const FALLBACK_CAD = { 'motor-tt': 'adafruit-tt-3777', 'motor-tt-metal': 'adafruit-tt-metal-3802', 'motor-n20': 'sparkfun-n20-12125', 'motor-rover': 'adafruit-servo-motor-2941', 'controller-uno': 'arduino-uno-r3-pcb', 'controller-metro': 'adafruit-metro-2488', 'driver-l298n': 'freecad-l298n', 'driver-tb6612': 'sparkfun-tb6612-9457', 'battery-4aa': 'adafruit-4aa-830', 'battery-9v': 'adafruit-9v-1321', 'chassis-jetbot': 'nvidia-jetbot-chassis' };

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}
function cylinder(r, h, mat, x = 0, y = 0, z = 0, segments = 32) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, segments), mat);
  mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}
function roundedOutline(w, d, radius) {
  const s = new THREE.Shape(), x = -w / 2, z = -d / 2, r = Math.min(radius, w / 3, d / 3);
  s.moveTo(x + r, z); s.lineTo(x + w - r, z); s.quadraticCurveTo(x + w, z, x + w, z + r);
  s.lineTo(x + w, z + d - r); s.quadraticCurveTo(x + w, z + d, x + w - r, z + d);
  s.lineTo(x + r, z + d); s.quadraticCurveTo(x, z + d, x, z + d - r);
  s.lineTo(x, z + r); s.quadraticCurveTo(x, z, x + r, z); return s;
}
function extrudeXZ(shape, height, mat) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 20 });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, mat); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}
function hole(shape, x, z, r) { const p = new THREE.Path(); p.absarc(x, z, r, 0, Math.PI * 2, true); shape.holes.push(p); }
function annulus(outer, inner, thickness, mat) {
  const shape = new THREE.Shape(); shape.absarc(0, 0, outer, 0, Math.PI * 2, false); hole(shape, 0, 0, inner);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 32 });
  geometry.translate(0, 0, -thickness / 2); geometry.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, mat); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

function meshDataGroup(data, id) {
  if (!data?.parts?.length) return null;
  const group = new THREE.Group(); group.userData.cadId = id; group.userData.sourceUrl = data.sourceUrl;
  for (const part of data.parts) {
    if (!part.positions?.length || !part.indices?.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3)); geometry.setIndex(part.indices);
    if (part.normals?.length === part.positions.length) geometry.setAttribute('normal', new THREE.Float32BufferAttribute(part.normals, 3));
    else geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material(part.color || '#aab8c6', { side: THREE.DoubleSide, metalness: /steel|metal|silver/i.test(part.name || '') ? .48 : .04 }));
    mesh.name = part.name || data.name || id; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  group.userData.sourceData = { shaftCenter: data.shaftCenter, shaftAxis: data.shaftAxis, mountingHoles: data.mountingHoles, boardThickness: data.boardThickness };
  return group;
}

function referenceWheel(spec, colors) {
  const root = new THREE.Group(), radius = number(spec.diameter, .065) / 2, width = number(spec.width, .015);
  // These are explicitly dimension-based illustrations. Openings are real voids,
  // never black painted rectangles masquerading as holes.
  const treadHeight = Math.min(.0014, radius * .045);
  root.add(annulus(radius - treadHeight * .65, radius * .77, width, colors.rubber));
  // Separate rubber tread blocks produce an actual relief and cast shadows.
  // The dimensions remain the selected wheel's outer diameter and tyre width.
  const count = radius > .022 ? 36 : 28;
  for (let row = 0; row < 2; row++) for (let i = 0; i < count; i++) {
    const angle = (i + row * .5) / count * Math.PI * 2;
    const tangentLength = 2 * Math.PI * radius / count * .63;
    const treadRadius = Math.sqrt(radius * radius - tangentLength * tangentLength / 4) - treadHeight / 2;
    const block = box(width * .42, treadHeight, tangentLength, colors.rubber,
      (row ? 1 : -1) * width * .24, Math.cos(angle) * treadRadius, Math.sin(angle) * treadRadius);
    block.rotation.x = angle; root.add(block);
  }
  const hubShape = new THREE.Shape(); hubShape.absarc(0, 0, radius * .8, 0, Math.PI * 2, false);
  const bore = spec.shaft === 'tt' ? .00275 : .00155;
  hole(hubShape, 0, 0, bore);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; hole(hubShape, Math.cos(a) * radius * .47, Math.sin(a) * radius * .47, radius * .145); }
  const geometry = new THREE.ExtrudeGeometry(hubShape, { depth: width * .5, bevelEnabled: false, curveSegments: 20 });
  geometry.translate(0, 0, -width * .25); geometry.rotateY(Math.PI / 2);
  root.add(new THREE.Mesh(geometry, spec.shaft === 'tt' ? colors.yellow : colors.ivory));
  return root;
}
function referenceMotor(spec, colors) {
  const root = new THREE.Group();
  if (spec.motorType === 'microservo') {
    root.add(box(.012, .023, .023, colors.black, 0, .0115, 0));
    root.add(box(.012, .003, .032, colors.black, 0, .020, 0));
    const shaft = cylinder(.0025, .008, colors.ivory, .01, .018, -.006, 24); shaft.rotation.z = Math.PI / 2; root.add(shaft);
    root.userData.referenceShaft = [0, .018, -.006];
  } else {
    root.add(box(.020, .020, .029, colors.yellow, 0, .010, .007));
    const motor = cylinder(.009, .022, colors.metal, 0, .010, -.018, 24); motor.rotation.x = Math.PI / 2; root.add(motor);
    const shaft = cylinder(.0015, .032, colors.metal, 0, .010, .013, 20); shaft.rotation.z = Math.PI / 2; root.add(shaft);
    root.userData.referenceShaft = [0, .010, .013];
  }
  return root;
}
function referenceBattery(spec, colors) {
  const root = new THREE.Group(), lithium = spec.batteryType === '18650', count = number(spec.count, 2), radius = lithium ? .009 : .00725, length = lithium ? .065 : .0505;
  const width = number(spec.width, .042), depth = number(spec.depth, .078);
  root.add(box(width, .003, depth, colors.black, 0, .0015, 0));
  const across = Math.min(count, Math.max(1, Math.floor((width - .004) / (radius * 2))));
  for (let i = 0; i < count; i++) {
    const x = (i % across - (across - 1) / 2) * (radius * 2 + .001), z = (Math.floor(i / across) - (Math.ceil(count / across) - 1) / 2) * (length + .002);
    const cell = cylinder(radius, length, material(lithium ? '#61958a' : '#bdc7ce'), x, radius + .003, z, 28); cell.rotation.x = Math.PI / 2; root.add(cell);
  }
  for (const side of [-1, 1]) root.add(box(width, radius * 1.6, .002, colors.black, 0, radius * .8 + .003, side * (depth / 2 - .001)));
  return root;
}
function referenceSensor(spec, colors) {
  const root = new THREE.Group();
  if (isSmartAnalogLineSensorV19(spec.id)) {
    const q=SMART_TCRT_AO_V19,outline=roundedOutline(q.width,q.depth,.0006);
    const pcb=extrudeXZ(outline,q.boardThickness,material('#237d5f'));pcb.name='smart-tcrt5000-analog-pcb';root.add(pcb);
    const optical=box(.0102,.007,.0058,colors.black,0,q.boardThickness+.0035,q.opticalZ);optical.name='tcrt5000-ir-pair';root.add(optical);
    for(const x of [-.0023,.0023])root.add(cylinder(.00125,.00008,x<0?material('#465571',{roughness:.25}):material('#182126',{roughness:.2}),x,q.opticalHeight-.00004,q.opticalZ,16));
    for(const x of [-q.terminalPitch,0,q.terminalPitch]){
      root.add(box(.0023,.0025,.0023,colors.black,x,q.boardThickness+.00125,q.terminalZ));
      const pin=box(.00064,q.height-q.boardThickness,.00064,colors.brass,x,(q.height+q.boardThickness)/2,q.terminalZ);pin.name='smart-ao-header-pin';root.add(pin);
    }
    for(const z of [-.004,.003,.009]){
      root.add(box(.0032,.0008,.0016,colors.black,0,q.boardThickness+.0004,z));
      for(const x of [-.0017,.0017])root.add(box(.0006,.00065,.0016,colors.metal,x,q.boardThickness+.000325,z));
    }
    root.userData.opticalOrigin=[0,q.opticalHeight,q.opticalZ];root.userData.opticalDirection=[0,1,0];
    root.userData.mountingPlaneY=0;root.userData.sourceRole='studio-authored-reference';root.userData.mountingMethod='external-clip-no-assumed-pcb-hole';
  } else if (isQtr1aV18(spec.id)) {
    // Original dimension-based model, with a real #2 bore and three pin bores.
    // extrudeXZ reverses shape Y into model Z, hence the negative hole Z here.
    const q=QTR_1A_V18,outline=roundedOutline(q.width,q.depth,.00035);
    hole(outline,0,-q.holeZ,q.holeDiameter/2);
    for(const x of [-q.terminalPitch,0,q.terminalPitch])hole(outline,x,-q.terminalZ,.00051);
    const pcb=extrudeXZ(outline,q.boardThickness,material('#a92e38'));pcb.name='qtr1a-pcb';root.add(pcb);
    const optical=box(.004,.00152,.003,colors.black,0,q.boardThickness+.00076,q.opticalZ);optical.name='qtr1a-reflectance-package';root.add(optical);
    for(const x of [-.001,.001])root.add(cylinder(.00048,.00006,x<0?colors.ivory:colors.black,x,q.height-.00003,q.opticalZ,20));
    for(const x of [-q.terminalPitch,0,q.terminalPitch]){
      const ring=new THREE.Shape();ring.absarc(0,0,.00083,0,Math.PI*2);hole(ring,0,0,.00051);
      const pad=extrudeXZ(ring,.00002,colors.brass);pad.position.set(x,q.boardThickness-.00002,q.terminalZ);root.add(pad);
    }
    root.userData.mountingHoles=[{center:[0,0,q.holeZ],diameter:q.holeDiameter,fastener:'#2'}];
    root.userData.opticalOrigin=[0,q.height,q.opticalZ];root.userData.opticalDirection=[0,1,0];
    root.userData.mountingPlaneY=0;root.userData.sourceRole='studio-authored-reference';
  } else if (spec.id?.includes('qtr') || spec.slots?.includes('lineSensor')) {
    root.add(box(.032, .0016, .008, colors.board, 0, .0016, 0));
    for (let i = -1; i <= 1; i++) root.add(box(.004, .003, .004, colors.black, i * .010, .004, 0));
  } else {
    root.add(box(.045, .020, .0016, material('#27789c'), 0, .010, 0));
    for (const x of [-.013, .013]) {
      const shell = cylinder(.008, .012, colors.metal, x, .010, -.006, 40); shell.rotation.x = Math.PI / 2; root.add(shell);
      const face = cylinder(.0068, .0006, material('#54636d'), x, .010, -.0122, 32); face.rotation.x = Math.PI / 2; root.add(face);
    }
  }
  return root;
}
function referenceCaster(spec, colors) {
  const root = new THREE.Group();
  if (spec.shape === 'swivel') {
    // Adafruit 2942: Ø32.4 × 14.2 mm wheel, 42 mm overall height,
    // 32 × 38 mm plate, 24.3 × 30 mm mounting-hole centres.
    const plate = roundedOutline(.032, .038, .003);
    for (const x of [-.01215, .01215]) for (const z of [-.015, .015]) hole(plate, x, z, .0021);
    const top = extrudeXZ(plate, .002, colors.metal); top.position.y = .040; root.add(top);
    root.add(cylinder(.010, .004, colors.metal, 0, .038, 0, 40));
    root.add(cylinder(.0076, .003, colors.black, 0, .0345, 0, 40));
    for (const x of [-.0087, .0087]) {
      const fork = box(.0016, .021, .009, colors.metal, x, .0245, .003);
      fork.rotation.x = -.23; root.add(fork);
    }
    const wheel = cylinder(.0162, .0142, colors.ivory, 0, .0162, .006, 48); wheel.rotation.z = Math.PI / 2; root.add(wheel);
    for (const x of [-.0073, .0073]) {
      const hub = cylinder(.0063, .0008, colors.metal, x, .0162, .006, 32); hub.rotation.z = Math.PI / 2; root.add(hub);
    }
    const axle = cylinder(.002, .021, colors.metal, 0, .0162, .006, 20); axle.rotation.z = Math.PI / 2; root.add(axle);
    root.userData.mountingHoles = [-.01215, .01215].flatMap(x => [-.015, .015].map(z => ({ center: [x, .042, z], diameter: .0042 })));
  } else {
    // Pololu 953 drawing: Ø12.7 metal ball, 20.3 × 15.2 mm body,
    // 13.5 mm height and M2 / #2 holes at 14.7 mm spacing.
    const radius = .00635;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 24), material('#c8d0d5', { metalness: .82, roughness: .26 })); ball.position.y = radius; root.add(ball);
    const shape = roundedOutline(.0203, .0152, .0028);
    hole(shape, 0, 0, .0060); for (const x of [-.00735, .00735]) hole(shape, x, 0, .00115);
    const shell = extrudeXZ(shape, .0059, colors.ivory); shell.position.y = .0076; root.add(shell);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.00625, .0011, 10, 40), colors.ivory); rim.rotation.x = Math.PI / 2; rim.position.y = .0077; root.add(rim);
    root.userData.mountingHoles = [-.00735, .00735].map(x => ({ center: [x, .0135, 0], diameter: .0023 }));
  }
  return root;
}

function hexOutline(acrossFlats) {
  const shape = new THREE.Shape(), radius = acrossFlats / Math.sqrt(3);
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI / 6 + i * Math.PI / 3, x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    if (i) shape.lineTo(x, z); else shape.moveTo(x, z);
  }
  return shape;
}
function hexStandoff(height, colors) {
  const group = new THREE.Group(), shape = hexOutline(.0055); hole(shape, 0, 0, .00135);
  group.add(extrudeXZ(shape, height, colors.brass));
  // Both ends of the bought female/female M3 spacer are tapped. The printed
  // source spacer is a separate CAD part with a plain clearance bore.
  class Thread extends THREE.Curve {
    constructor(offset, length) { super(); this.offset = offset; this.length = length; }
    getPoint(t, target = new THREE.Vector3()) {
      const angle = t * this.length / .0005 * Math.PI * 2;
      return target.set(Math.cos(angle) * .00130, this.offset + t * this.length, Math.sin(angle) * .00130);
    }
  }
  const tapLength = Math.max(.00015, Math.min(.006, height / 2) - .0003), threadMaterial = material('#8f7849', { metalness: .48 });
  for (const offset of [.00015, height - tapLength - .00015]) group.add(new THREE.Mesh(new THREE.TubeGeometry(new Thread(offset, tapLength), 72, .00010, 4, false), threadMaterial));
  group.userData.mountingHoles = [{ center: [0, 0, 0], diameter: .003, threaded: true }];
  group.userData.fastenerType = 'M3 female-female';
  return group;
}
function screwM3(length, colors, { nut = true, nutOffset = .0005 } = {}) {
  const group = new THREE.Group();
  group.add(cylinder(.00142, length, colors.metal, 0, length / 2, 0, 20));
  const head = new THREE.Shape(); head.absarc(0, 0, .00275, 0, Math.PI * 2);
  const socket = hexOutline(.0025); head.holes.push(new THREE.Path(socket.getPoints()));
  const cap = extrudeXZ(head, .0028, colors.metal); cap.position.y = length; group.add(cap);
  if (nut) {
    const outline = hexOutline(.0055); hole(outline, 0, 0, .00145); const mesh = extrudeXZ(outline, .0024, colors.metal); mesh.position.y = nutOffset; group.add(mesh);
  }
  return group;
}
function fastenerKit(colors) {
  const group = new THREE.Group();
  const short = screwM3(.008, colors); short.position.x = -.006; group.add(short);
  const long = screwM3(.030, colors); long.position.x = .006; group.add(long);
  return group;
}
function referenceBoard(spec, colors) {
  const root = new THREE.Group(), w = number(spec.width, .054), d = number(spec.depth, .069);
  root.add(box(w, .0016, d, spec.slots?.includes('driver') ? material('#ac4843') : colors.board, 0, .0008, 0));
  if (spec.slots?.includes('driver')) {
    root.add(box(w * .5, .016, d * .4, colors.black, 0, .0096, -.005));
    for (const x of [-w * .38, w * .38]) root.add(box(w * .17, .010, d * .48, colors.blue, x, .0066, .006));
  } else {
    for (const x of [-w * .43, w * .43]) root.add(box(.005, .009, d * .65, colors.black, x, .0061, .004));
    root.add(box(.010, .005, .025, colors.black, 0, .0041, .008));
    root.add(box(.012, .010, .014, colors.metal, -w * .25, .0066, -d * .42));
  }
  return root;
}
function referenceChassis(spec, colors) {
  const root = new THREE.Group(), width = number(spec.width, .13), depth = number(spec.depth, .18), thickness = number(spec.height, .003);
  const shape = spec.shape === 'round' ? new THREE.Shape().absarc(0, 0, Math.min(width, depth) / 2, 0, Math.PI * 2, false) : roundedOutline(width, depth, .009);
  // The legacy dimension-only frame does not invent precise mounting holes.
  root.add(extrudeXZ(shape, Math.min(thickness, .004), colors.ivory)); return root;
}

/** Independent meshes/materials per call. Safe to dispose a preview separately. */
export function buildComponentModel(componentOrId) {
  const spec = typeof componentOrId === 'string' ? getComponent(componentOrId) || { id: componentOrId } : componentOrId || {};
  if(spec.customPart)return buildCustomPartModel(spec.customPart);
  const colors = palette(), cadId = spec.cadId || FALLBACK_CAD[spec.id], detailed = buildWheelPlateV21(spec) || buildRoundPart(spec) || buildDetailedComponent(spec);
  const data = detailed ? null : userChassisModels[spec.id] || fabricationModels[spec.fabricationId || spec.id] || importedCadModels[cadId];
  let content = detailed || (data ? meshDataGroup(data, cadId || spec.id) : null);
  if (!content) {
    const slot = spec.slots?.[0] || '';
    if (spec.id?.startsWith('standoffs-hex-')) content = hexStandoff(number(spec.height, Number(spec.id.split('-').at(-1)) / 1000), colors);
    else if (spec.id === 'fasteners-m3-kit') content = fastenerKit(colors);
    else if (spec.category === 'wheel' || slot.startsWith('wheel')) content = buildStandardTTWheel(spec) || referenceWheel(spec, colors);
    else if (spec.category === 'motor' || slot.startsWith('motor')) content = referenceMotor(spec, colors);
    else if (spec.category === 'battery' || slot === 'battery') content = referenceBattery(spec, colors);
    else if (spec.category === 'sensor' || ['sensor', 'lineSensor'].includes(slot)) content = referenceSensor(spec, colors);
    else if (slot === 'caster') content = referenceCaster(spec, colors);
    else if (spec.category === 'electronics' || ['controller', 'driver'].includes(slot)) content = referenceBoard(spec, colors);
    else content = referenceChassis(spec, colors);
  }
  applyReadableComponentMaterials(content, spec); addComponentDetails(content, spec);
  const root = new THREE.Group(); root.name = spec.label || data?.name || spec.id || 'Деталь'; root.add(content);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(content), center = bounds.getCenter(new THREE.Vector3());
  const shift = new THREE.Vector3(-center.x, -bounds.min.y, -center.z); content.position.add(shift);
  root.updateMatrixWorld(true); bounds.setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3()), rawShaft = data?.shaftCenter || content.userData.shaftCenter || content.userData.referenceShaft;
  root.userData.componentId = spec.id; root.userData.cadId = detailed ? null : cadId; root.userData.modelKind = content.userData.geometryRole==='authored-fabrication'?'fabrication':data ? data.fabrication ? 'fabrication' : 'cad' : 'reference';
  root.userData.dimensions = [size.x, size.y, size.z]; root.userData.cadSize = size.clone(); root.userData.bounds = { min: bounds.min.toArray(), max: bounds.max.toArray() };
  root.userData.originShift = shift.toArray(); root.userData.shaftAxis = data?.shaftAxis || 'X';
  root.userData.shaftCenter = rawShaft ? new THREE.Vector3(...rawShaft).add(shift).toArray() : [0, size.y / 2, 0];
  if (content.userData.opticalOrigin) root.userData.opticalOrigin = new THREE.Vector3(...content.userData.opticalOrigin).add(shift).toArray();
  if (content.userData.opticalDirection) root.userData.opticalDirection = [...content.userData.opticalDirection];
  if (Number.isFinite(content.userData.mountingPlaneY)) root.userData.mountingPlaneY = content.userData.mountingPlaneY + shift.y;
  const batteryDatum = partsV7.BATTERY_MOUNT_DATUMS_V7?.[spec.id];
  root.userData.mountingHoles = (batteryDatum?.mountingHoles || content.userData.mountingHoles || data?.mountingHoles || spec.mountingHoles || []).map(h => {
    const center = Array.isArray(h) ? [h[0], 0, h[1]] : h.center;
    return { ...h, center: new THREE.Vector3(...center).add(shift).toArray(), diameter: Array.isArray(h) ? h[2] : h.diameter };
  });
  if (batteryDatum) root.userData.batteryMountDatum = batteryDatum;
  root.traverse(obj => { if (obj.isMesh) { obj.castShadow = obj.receiveShadow = true; } });
  return root;
}

function contactShadow(width, depth) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(Math.max(width, depth) * .55, 48), new THREE.MeshBasicMaterial({ color: '#718297', transparent: true, opacity: .06, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2; mesh.scale.y = depth / Math.max(width, depth); mesh.position.y = .001; mesh.userData.cpuLayer = -9; return mesh;
}
function boardSupports(model, rotation, height, colors) {
  const root = new THREE.Group(), holes = model.userData.mountingHoles;
  for (const h of holes) {
    const point = new THREE.Vector3(...h.center); point.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotation);
    const shape = new THREE.Shape(); shape.absarc(0, 0, .0028, 0, Math.PI * 2); hole(shape, 0, 0, .0016);
    const support = extrudeXZ(shape, height, colors.brass); support.position.set(point.x, 0, point.z); root.add(support);
  }
  return root;
}

function manufactured(id, rawFrame = false) {
  if (!userChassisModels[id]) return null;
  const node = buildComponentModel({id});
  if (rawFrame) node.position.sub(new THREE.Vector3(...node.userData.originShift));
  return node;
}
function plainSpacer(height, colors, radius = .0031, bore = .0016) {
  const shape = hexOutline(radius*Math.sqrt(3)); hole(shape,0,0,bore);
  return extrudeXZ(shape,height,colors.ivory);
}
function lowHeadScrew(length, colors, diameter = .003, nut = true, nutTop = null) {
  const g=new THREE.Group(),small=diameter<.0025;
  g.add(cylinder(diameter*.47,length,colors.metal,0,length/2,0,16));
  g.add(cylinder(small?.0019:.00285,small?.0014:.00165,colors.metal,0,length+(small?.0007:.000825),0,24));
  if(nut){const s=hexOutline(small?.004:.0055);hole(s,0,0,diameter*.50);const h=small?.0016:.0024,n=extrudeXZ(s,h,colors.metal);n.position.y=nutTop===null?.0004:nutTop-h;g.add(n);}
  return g;
}

/** A bought 90-degree countersunk screw. y=0 is the flush head face;
 * shaft points downward. Washers and nuts are positioned explicitly. */
function countersunkScrew(length, colors, diameter = .003, headDiameter = .006, headHeight = .0015) {
  const group = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(headDiameter / 2, diameter / 2, headHeight, 32), colors.metal);
  head.position.y = -headHeight / 2; group.add(head);
  group.add(cylinder(diameter * .47, length - headHeight, colors.metal, 0, -(length + headHeight) / 2, 0, 20));
  group.userData.fastenerType = `M${diameter * 1000} countersunk`;
  return group;
}
function flatWasher(colors, outer, inner, thickness) {
  const shape = new THREE.Shape(); shape.absarc(0, 0, outer / 2, 0, Math.PI * 2); hole(shape, 0, 0, inner / 2);
  return extrudeXZ(shape, thickness, colors.metal);
}
function hexNut(colors, diameter = .003, height = .0024) {
  const shape = hexOutline(diameter < .0025 ? .004 : .0055); hole(shape, 0, 0, diameter / 2);
  return extrudeXZ(shape, height, colors.metal);
}

const MOVABLE_SLOTS = new Set(['battery', 'controller', 'driver', 'sensor', 'lineSensor', 'servo', 'auxServo', 'breadboard', ...MECHANICAL_MOVABLE_SLOTS]);
function configurationParts(config) { return config.parts || defaultRobotParts(); }
function componentSpec(config, slot) {
  const id = configurationParts(config)[slot];
  return id ? { ...(getComponent(id) || {}), ...(config.specs?.[slot] || {}), id } : null;
}
function linePlacements(config,count){const points=config.parts?.chassis==='chassis-round-160'?getRoundLinePlacements(config):lineSensorPlacementsV6(count,config.lineSensorLayout,config.parts?.chassis);return isQtr1aV18(config.parts?.lineSensor)?qtr1aPlacementsV18(points):isSmartAnalogLineSensorV19(config.parts?.lineSensor)?smartAnalogLinePlacementsV19(points):points;}
function robotLayout(config) {
  return getRobotMechanics(config);
}

/** Cheap configuration arithmetic only. Coordinates are robot-local metres.
 * y is an offset from deck.y, rotation is radians about +Y.
 * No arbitrary hole is advertised as a valid mounting centre for a whole part.
 */
export function getRobotPlacementOptions(config, slot) {
  const custom=getCustomPlacementOptions(config,slot);if(custom)return custom;
  if(config.parts?.chassis==='chassis-round-160')return getRoundPlacementOptions(config,slot,getComponent);
  if (MECHANICAL_MOVABLE_SLOTS.has(slot)) return getMechanicalPlacementOptions(config, slot);
  if (!MOVABLE_SLOTS.has(slot) || !config?.parts?.[slot] || !getComponent(config.parts[slot])) return null;
  const l = robotLayout(config), part = componentSpec(config, slot), hasUpper = !!l.p.topPlate;
  const deck = hasUpper ? 'upper' : 'base', upperServo = hasUpper && config.servoLevel === 'upper';
  const top = componentSpec(config, 'topPlate');
  const decks = [{ id: 'base', label: 'Нижняя пластина', y: l.baseY + l.thickness }];
  if (hasUpper) decks.push({ id: 'upper', label: 'Верхняя пластина', y: l.topY + l.topThickness });
  if (hasUpper && slot === 'sensor') decks.push({ id: 'underUpper', label: 'Снизу верхней пластины', y: l.topY });
  decks.push({ id: 'underside', label: 'Снизу основания', y: l.baseY });
  const defaults = componentPlacementDefaultsV6(config, l);
  const selected = { ...defaults[slot], ...config.placements?.[slot] };
  if (!decks.some(d => d.id === selected.deck)) selected.deck = defaults[slot].deck;
  const dw = selected.deck === 'upper' ? number(top?.width, l.width) : l.width;
  const dd = selected.deck === 'upper' ? number(top?.depth, l.depth) : l.depth;
  const angle = number(selected.rotation), c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const w = number(part.width,.04)*c + number(part.depth,.04)*s, d = number(part.width,.04)*s + number(part.depth,.04)*c;
  const ex = Math.max(0, (dw-w)/2-.002), ez = Math.max(0,(dd-d)/2-.002);
  let bounds = {minX:-ex,maxX:ex,minZ:-ez,maxZ:ez,minY:-.080,maxY:.080};
  let presets = [{id:'default',label:l.v6Profile?'По монтажным отверстиям':'Исходная компоновка',...defaults[slot]}];
  if (slot === 'controller') presets = [
    {id:'usb-left',label:'USB слева · отверстия Uno',...defaults.controller},
    {id:'usb-right',label:'USB справа · отверстия Uno',...defaults.controller,z:.020,rotation:Math.PI/2}
  ];
  if (slot === 'servo') presets = [{id:'default',label:upperServo?'Под верхней пластиной · вал вверх':'Под нижней пластиной · вал вверх',...defaults.servo}];
  if (slot === 'sensor') {
    bounds.minZ = Math.min(bounds.minZ, -.120);
    presets = [{id:'default',label:upperServo?'Между ярусами · передний подвес':'Верхний ярус · кронштейн',...defaults.sensor}];
  }
  if (slot === 'lineSensor') {
    const analog=isQtr1aV18(part.id);
    bounds=analog?{minX:0,maxX:0,minZ:0,maxZ:0,minY:defaults.lineSensor.y,maxY:defaults.lineSensor.y+.003}:{minX:-.012,maxX:.012,minZ:-.012,maxZ:.012,minY:defaults.lineSensor.y-.003,maxY:defaults.lineSensor.y+.008};
    presets=[{id:'default',label:analog?'Держатель QTR-1A · M3 → #2 · зазор 3 мм':'По отверстиям выбранной раскладки',...defaults.lineSensor}];
    if(analog)decks.splice(1);
  }
  if (slot === 'battery'&&config.builderMode==='custom') presets=[{id:'default',label:'Нижняя пластина · сзади',...defaults.battery},
    {id:'upper',label:'На верхнем ярусе · ручная компоновка',...defaults.battery,deck,z:0}];
  const datum=defaults[slot]; bounds.minX=Math.min(bounds.minX,datum.x);bounds.maxX=Math.max(bounds.maxX,datum.x);bounds.minZ=Math.min(bounds.minZ,datum.z);bounds.maxZ=Math.max(bounds.maxZ,datum.z);
  return {default:defaults[slot],presets,bounds,decks,mountPoints:[],gridStep:.001,placementKind:'measured-layout-v7'};
}

function resolvedPlacement(config, slot) {
  const options = getRobotPlacementOptions(config, slot);
  if (!options) return null;
  const value = { ...options.default, ...config.placements?.[slot] };
  const deck = options.decks.find(d => d.id === value.deck) || options.decks[0];
  return { x: number(value.x), y: deck.y + number(value.y), z: number(value.z), rotation: number(value.rotation), deck: deck.id, offsetY: number(value.y), movable: true, bounds: options.bounds };
}

/** Collision geometry for the same articulated pusher drawn below. Coordinates
 * are robot-local metres. angle is in degrees, matching the editor control.
 */
export function getRobotPusherPose(config, angle = config?.servoAngle) {
  const l = robotLayout(config), placement = resolvedPlacement(config, 'servo');
  const degrees = clamp(number(angle), 0, 180), radians = (degrees - 90) * Math.PI / 180;
  const orientation = isUnderside(placement?.deck) ? -1 : 1;
  const baseRotation = placement?.rotation || 0, yaw = baseRotation + radians * orientation;
  const shaftZ = ASSEMBLY_V6.servo.shaftZ, shaftY = ASSEMBLY_V6.servo.shaftY - ASSEMBLY_V6.servo.mountFace;
  const pivot = {
    x: (placement?.x || 0) + Math.sin(baseRotation) * shaftZ,
    y: (placement?.y ?? l.servoMount.y) + shaftY * orientation,
    z: (placement?.z ?? l.servoMount.z) + Math.cos(baseRotation) * shaftZ
  };
  const length = ASSEMBLY_V6.servo.armLength;
  return {
    active: l.p.servo === 'servo-sg90' && l.mechanicalProfile.verifiedProfile,
    angleDegrees: degrees, angleRadians: radians, pivot, yaw, length, bar: null,
    arm: {center:{x:pivot.x-Math.sin(yaw)*length/2,y:pivot.y+.0035*orientation,z:pivot.z-Math.cos(yaw)*length/2},
      halfExtents:{x:.004,y:.0015,z:length/2+.004},yaw}
  };
}

export function getRobotLineSensorPoints(config) {
  if (!config.parts?.lineSensor) return [];
  const p = resolvedPlacement(config, 'lineSensor'); if (!p) return [];
  const count=clamp(Math.round(number(config.lineSensorCount,1)),1,3),c=Math.cos(p.rotation),s=Math.sin(p.rotation),orientation=isUnderside(p.deck)?-1:1;
  const points=linePlacements(config,count).map(a=>{
    const analog=isQtr1aV18(config.parts.lineSensor),smart=isSmartAnalogLineSensorV19(config.parts.lineSensor),offset=analog?QTR_1A_V18.opticalZ:smart?SMART_TCRT_AO_V19.opticalZ:-.017,height=analog?QTR_1A_V18.height:smart?SMART_TCRT_AO_V19.opticalHeight:.00805;
    const x=(a.x+Math.sin(a.rotation)*offset)*orientation,z=a.z+Math.cos(a.rotation)*offset;
    return {x:p.x+x*c+z*s,y:p.y-height*orientation,z:p.z-x*s+z*c};
  });
  if(config.sensorLayoutV27===undefined)return points;
  const layout=getSensorLayoutV27(config),rear=getRobotRearLineMountsV27(config);
  return [...points.map((point,index)=>({...point,...layout.lines.find(c=>c.index===index)})),...rear.map(mount=>({...mount.optical,...mount.channel}))];
}

export function getRobotRangeSensorPose(config) {
  if(config.sensorLayoutV27!==undefined){const layout=getSensorLayoutV27(config);return getRobotRangeSensorPosesV27(config).find(p=>p.id===layout.primaryRangeId)||null;}
  return legacyRangeSensorPose(config);
}
function legacyRangeSensorPose(config){
  const p=resolvedPlacement(config,'sensor'); if(!p || !config.parts?.sensor)return null;
  const ping=config.parts.sensor==='sensor-ping3',z=-.0125;
  const y=(ping?.0106:.010)+ASSEMBLY_V6.range.rawSensorY;
  return {origin:{x:p.x+Math.sin(p.rotation)*z,y:p.y+y*(isUnderside(p.deck)?-1:1),z:p.z+Math.cos(p.rotation)*z},yaw:p.rotation};
}

/** Additional assemblies use dimensioned edge adapters, not invented bores in
 * the supplied plate. Their own measured nodes participate in contacts/mass.
 * Fit/manufacturing remains explicitly unconfirmed, including custom chassis. */
export function getRobotRangeSensorPosesV27(config){
  const channels=getSensorLayoutV27(config).ranges,l=robotLayout(config),top=componentSpec(config,'topPlate');
  const width=number(top?.width,l.width),depth=number(top?.depth,l.depth),round=config.parts?.chassis==='chassis-round-160';
  return channels.map(channel=>{
    const siblings=channels.filter(c=>c.side===channel.side),singleFront=channel.id==='range-front-1'&&siblings.length===1;
    if(singleFront&&config.parts?.sensor){const placement=resolvedPlacement(config,'sensor');if(placement){const z=-.0125,y=(channel.part==='sensor-ping3'?.0106:.010)+ASSEMBLY_V6.range.rawSensorY;return {...channel,origin:{x:placement.x+Math.sin(placement.rotation)*z,y:placement.y+y*(isUnderside(placement.deck)?-1:1),z:placement.z+Math.cos(placement.rotation)*z},yaw:placement.rotation,placement,mountKind:'existing-front'};}}
    const lateral=channel.ordinal===1?-1:1,offset=siblings.length>1?lateral*.029:0;
    const side=channel.side,yaw={front:0,left:Math.PI/2,right:-Math.PI/2,rear:Math.PI}[side];
    const along=side==='front'||side==='rear'?width:depth,cross=side==='front'||side==='rear'?depth:width;
    const edge=round?Math.sqrt(Math.max(.001,(cross/2)**2-offset**2)):cross/2;
    const radial=edge+.004,placement={x:side==='left'?-radial:side==='right'?radial:offset,z:side==='front'?-radial:side==='rear'?radial:offset,y:(top?l.topY+l.topThickness:l.baseY+l.thickness)+.006,rotation:yaw,deck:top?'upper':'base'};
    const z=-.0125,y=(channel.part==='sensor-ping3'?.0106:.010)+ASSEMBLY_V6.range.rawSensorY;
    return {...channel,origin:{x:placement.x+Math.sin(yaw)*z,y:placement.y+y,z:placement.z+Math.cos(yaw)*z},yaw,placement,mountKind:'reference-edge-adapter',mountVerified:false,manufacturable:false,notice:SENSOR_MOUNT_NOTICE_V27,clearanceAlongEdge:along-(siblings.length>1?.058:0)-.048};
  });
}

export function getRobotRearLineMountsV27(config){
  const channels=getSensorLayoutV27(config).lines.filter(c=>c.side==='rear');if(!channels.length)return [];
  const l=robotLayout(config),p=resolvedPlacement(config,'lineSensor');if(!p)return [];
  const part=config.parts.lineSensor,analog=isQtr1aV18(part),smart=isSmartAnalogLineSensorV19(part),offset=analog?QTR_1A_V18.opticalZ:smart?SMART_TCRT_AO_V19.opticalZ:-.017,height=analog?QTR_1A_V18.height:smart?SMART_TCRT_AO_V19.opticalHeight:.00805;
  return channels.map(channel=>{
    const x=channels.length>1?(channel.ordinal===1?-.028:.028):0,z=l.depth/2+.012;
    return {channel,placement:{x,y:p.y,z,rotation:Math.PI,deck:'base'},optical:{x,y:p.y-height,z:z-offset},supportTop:l.baseY+l.thickness,plateThickness:l.thickness,mountKind:'reference-rear-edge-adapter',manufacturable:false,mountVerified:false,notice:SENSOR_MOUNT_NOTICE_V27};
  });
}

function servoPusherAssembly(config, colors) {
  const l=robotLayout(config),root=new THREE.Group(),model=buildComponentModel(componentSpec(config,'servo'));
  // Upright purchased servo is supported from BELOW the chosen plate. No
  // negative scale, virtual hole or body shrink is used to force the fit.
  model.position.y=-ASSEMBLY_V6.servo.mountFace;root.add(model);
  const adapterId=l.p.chassis==='chassis-user-oval'?'servo-adapter-oval-v6':'servo-adapter-user-v6';
  const fallback=l.p.chassis==='chassis-user-oval'?'servo-adapter-oval-v5':'servo-adapter-user-v5';
  const data=userChassisModels[adapterId]||userChassisModels[fallback];
  if(data && !l.v6Profile){
    const adapter=buildComponentModel({id:userChassisModels[adapterId]?adapterId:fallback});
    const centre=data.assemblyCenter||[0,0,-.052],dz=centre[2]-l.servoMount.z;
    adapter.position.set(centre[0]-l.servoMount.x,-.002,dz);root.add(adapter);
    for(const h of data.mountingHoles||[])if(h.role==='chassis'){
      const stand=hexStandoff(.005,colors);stand.position.set(h.center[0]+adapter.position.x,0,h.center[2]+dz);root.add(stand);
      const screw=screwM3(.016,colors,{nutOffset:.0066-l.thickness});screw.position.set(stand.position.x,.005+l.thickness-.016,stand.position.z);root.add(screw);
    }
  }
  for(const z of[-.01335,.01385]){
    if(l.v6Profile){
      const thickness = config.servoLevel === 'upper' && l.p.topPlate ? l.topThickness : l.thickness;
      const bolt=lowHeadScrew(.010,colors,.002,true,.010-thickness-.0026);bolt.name='servo-ear-bolt';
      bolt.position.set(0,thickness-.010,z);root.add(bolt);
    }else{
      root.add(cylinder(.00095,.006,colors.metal,0,-.001,z,16));root.add(cylinder(.0018,.0012,colors.metal,0,.0026,z,20));
    }
  }
  const pose=getRobotPusherPose(config),hinge=new THREE.Group();hinge.name='servo-hinge';
  hinge.position.set(0,ASSEMBLY_V6.servo.shaftY-ASSEMBLY_V6.servo.mountFace,ASSEMBLY_V6.servo.shaftZ);root.add(hinge);
  const hornShape=new THREE.Shape();hornShape.absarc(0,0,.005,0,Math.PI*2);hole(hornShape,0,0,.0011);
  hinge.add(extrudeXZ(hornShape,.002,colors.ivory));
  const armShape=roundedOutline(.008,pose.length+.008,.004);
  for(const distance of[0,.008,.016,.028,.042,.056,.066])if(distance<pose.length)hole(armShape,0,distance-pose.length/2,.0011);
  const printedArm=manufactured('pusher-arm-v6',true);
  const arm=printedArm||extrudeXZ(armShape,.003,material('#dfe6eb'));
  if(printedArm)arm.position.y+=.002;else arm.position.set(0,.002,-pose.length/2);
  arm.name='pusher-arm';hinge.add(arm);
  root.userData.mountingMode='shaft-up-from-below';root.userData.mountFaceY=ASSEMBLY_V6.servo.mountFace;
  return root;
}

/** An estimate using catalogue masses and component envelope centres.
 * It is not a density-based CAD mass-property calculation. Units: kg, metres.
 */
export function getRobotMassProperties(config) {
  const l = robotLayout(config), parts = [];
  for (const [slot, id] of Object.entries(l.p)) {
    if (!id || (slot==='chassis'&&config.builderMode==='custom'&&config.customBaseId)) continue;
    if(slot==='sensor'&&config.sensorLayoutV27!==undefined)continue;
    const spec = slot === 'caster' ? { ...componentSpec(config, slot), ...getComponent(l.caster.effectiveId) } : componentSpec(config, slot); if (!spec) continue;
    const quantity = slot === 'lineSensor' ? clamp(Math.round(number(config.lineSensorCount, 3)), 1, 3) : number(spec.quantity, ['standoffs', 'motorMounts', 'casterRiser'].includes(slot) ? 4 : 1);
    const mass = number(spec.mass) * quantity; if (mass <= 0) continue;
    const placement = resolvedPlacement(config, slot), height = number(spec.height, .01);
    let x = 0, y = l.baseY, z = 0;
    if (/^motor(Left|Right)$/.test(slot)) {
      const motor = l.motors[slot], localX = (l.roundV8 ? motor.side : -motor.side) * motor.shaftCenter[0], localZ = motor.shaftCenter[2];
      const c = Math.cos(motor.rotation), s = Math.sin(motor.rotation);
      x = motor.x + localX * c + localZ * s; y = motor.y; z = motor.z - localX * s + localZ * c;
    } else if (slot === 'standoffs') {
      x = placement.x; z = placement.z + l.mounts.reduce((a, p) => a + p[1], 0) / l.mounts.length; y = placement.y + l.gap / 2;
    } else if (slot === 'motorMounts') {
      x = placement.x; y = (l.roundV8 ? l.baseY-height/2 : l.baseY + l.thickness - .027 + .0155) + placement.y; z = l.mechanicalProfile.bracketZ + placement.z;
    } else if (slot === 'caster') {
      x = placement.x; y = placement.y + l.caster.height / 2; z = placement.z + (l.caster.effectiveId === 'caster-swivel-21' ? .005 : 0);
    } else if (slot === 'powerSwitch' || slot === 'auxSwitch') {
      x = placement.x; y = placement.y + height / 2 - (slot === 'powerSwitch' ? .0151 : .019); z = placement.z;
    } else if (slot === 'servo' && id === 'servo-sg90' && l.mechanicalProfile.verifiedProfile) {
      x = placement.x; y = placement.y - ASSEMBLY_V6.servo.mountFace + height / 2; z = placement.z;
    } else if (slot === 'lineSensor') {
      const q=linePlacements(config,quantity),c=Math.cos(placement.rotation),s=Math.sin(placement.rotation);
      const mx=q.reduce((a,p)=>a+p.x,0)/q.length,mz=q.reduce((a,p)=>a+p.z,0)/q.length;
      x=placement.x+mx*c+mz*s;z=placement.z-mx*s+mz*c;y=placement.y-height/2;
    } else if (placement) {
      x = placement.x; z = placement.z;
      const offset = slot === 'controller' ? .00335 : slot === 'driver' ? ASSEMBLY_V6.driver.supportHeight - .0014 : slot === 'sensor' ? ASSEMBLY_V6.range.rawSensorY - .006 : 0;
      y = placement.y + (isUnderside(placement.deck) ? -1 : 1) * (height / 2 + offset);
    } else if (slot === 'chassis') y += l.thickness / 2;
    else if (slot === 'topPlate') y = l.topY + l.topThickness / 2;
    else if (/^wheel/.test(slot)) { const pose = l.wheels[slot]; x = pose.x; y = pose.y; z = pose.z; }
    else if (slot === 'casterRiser') { y = l.baseY - height / 2; z = l.casterZ; }
    parts.push({ slot, mass, quantity, x, y, z });
  }
  // Purchased mounting spacers and the two printed working pieces belong to
  // the robot too. Reference catalogue masses remain estimates; screws are
  // already represented by the existing fastener-kit mass, not counted twice.
  const sensorPlacement = resolvedPlacement(config, 'sensor');
  if (sensorPlacement&&config.sensorLayoutV27===undefined) {
    const data = userChassisModels[l.p.sensor === 'sensor-ping3' ? 'range-eye-holder-ping-v7' : 'range-eye-holder-hcsr04-v7'];
    const mass = number(data?.massEstimateKg, .005);
    parts.push({slot:'rangeHolder',mass,quantity:1,x:sensorPlacement.x,y:sensorPlacement.y+(isUnderside(sensorPlacement.deck)?-1:1)*.010,z:sensorPlacement.z+.005});
  }
  if(config.sensorLayoutV27!==undefined)for(const range of getRobotRangeSensorPosesV27(config)){
    const p=range.placement,spec=range.part===l.p.sensor?componentSpec(config,'sensor'):getComponent(range.part);if(!spec)continue;
    const sign=isUnderside(p.deck)?-1:1,data=userChassisModels[range.part==='sensor-ping3'?'range-eye-holder-ping-v7':'range-eye-holder-hcsr04-v7'];
    parts.push({slot:'sensor:'+range.id,mass:number(spec.mass),quantity:1,x:p.x,y:p.y+sign*(number(spec.height,.026)/2+ASSEMBLY_V6.range.rawSensorY-.006),z:p.z});
    parts.push({slot:'rangeHolder:'+range.id,mass:number(data?.massEstimateKg,.005),quantity:1,x:p.x+(range.mountKind==='existing-front'?0:Math.sin(p.rotation)*.005),y:p.y+sign*.010,z:p.z+(range.mountKind==='existing-front'?.005:Math.cos(p.rotation)*.005)});
    if(range.mountKind!=='existing-front')parts.push({slot:'rangeEdgeAdapter:'+range.id,mass:.0046,quantity:1,x:p.x,y:p.y-.003,z:p.z,estimated:true});
  }
  if (l.p.servo === 'servo-sg90') {
    const arm = getRobotPusherPose(config).arm, data = userChassisModels['pusher-arm-v6'];
    parts.push({slot:'pusherArm',mass:number(data?.massEstimateKg,.002),quantity:1,...arm.center});
  }
  if (l.p.lineSensor) {
    const p = resolvedPlacement(config,'lineSensor'), points = linePlacements(config,clamp(Math.round(number(config.lineSensorCount,2)),1,3));
    const height = Math.max(0,l.baseY-p.y), mass = .0066 * height / .030;
    for (const [i,a] of points.entries()) {
      const c=Math.cos(p.rotation),s=Math.sin(p.rotation),x=p.x+a.hole[0]*c+a.hole[1]*s,z=p.z-a.hole[0]*s+a.hole[1]*c;
      parts.push({slot:`lineSpacer${i+1}`,mass,quantity:1,x,y:p.y+height/2,z});
      if(isSmartAnalogLineSensorV19(l.p.lineSensor))parts.push({slot:`analogHolder${i+1}`,mass:SMART_TCRT_AO_V19.holderMass,quantity:1,x,y:p.y+.001,z});
      if(isQtr1aV18(l.p.lineSensor))parts.push({slot:`qtr1aHolder${i+1}`,mass:QTR_1A_V18.holderMass,quantity:1,x:p.x+(a.hole[0]+a.boardHole[0])/2*c+(a.hole[1]+a.boardHole[1])/2*s,y:p.y+.001,z:p.z-(a.hole[0]+a.boardHole[0])/2*s+(a.hole[1]+a.boardHole[1])/2*c});
    }
  }
  for(const mount of getRobotRearLineMountsV27(config)){
    const p=mount.placement,spec=componentSpec(config,'lineSensor'),height=Math.max(0,mount.supportTop-p.y);
    parts.push({slot:'lineSensor:'+mount.channel.id,mass:number(spec?.mass),quantity:1,x:p.x,y:p.y-number(spec?.height,.01)/2,z:p.z});
    parts.push({slot:'rearLineAdapter:'+mount.channel.id,mass:.002+.0066*height/.030,quantity:1,x:p.x,y:p.y+height/2,z:p.z,estimated:true});
  }
  if (l.p.controller) {const p=resolvedPlacement(config,'controller');parts.push({slot:'unoSpacers',mass:.00528,quantity:4,x:p.x,y:p.y+.003,z:p.z});}
  if (l.p.driver) {const p=resolvedPlacement(config,'driver');parts.push({slot:'driverInsulators',mass:4*number(userChassisModels['board-spacer-4-v7']?.massEstimateKg,.0001156),quantity:4,x:p.x,y:p.y-.002,z:p.z});}
  for(const side of [-1,1]){
    const suffix=side<0?'Left':'Right',wheel=l.wheels['wheel'+suffix];
    if(l.p['motor'+suffix]&&l.p['wheel'+suffix])parts.push({slot:'encoder'+suffix,mass:l.p['wheel'+suffix]==='wheel-n20-42'?.003:.006,quantity:1,x:wheel.x,y:wheel.y,z:wheel.z});
  }
  parts.push(...customPartMassRecords(config));
  const totalMass = parts.reduce((n, p) => n + p.mass, 0);
  const center = totalMass ? parts.reduce((c, p) => ({ x: c.x + p.x * p.mass / totalMass, y: c.y + p.y * p.mass / totalMass, z: c.z + p.z * p.mass / totalMass }), { x: 0, y: 0, z: 0 }) : { x: 0, y: 0, z: 0 };
  return { totalMass, center, parts, estimated: true, method: 'catalogue-masses-and-envelope-centres' };
}

/** The actual three contact positions, rather than a fictitious front caster.
 * Ground coordinates are robot-local metres; polygon order is CCW in X/Z. */
export function getRobotSupportPolygon(config) {
  const l = robotLayout(config), points = [];
  for (const slot of ['wheelLeft','wheelRight']) if (l.p[slot]) {
    const p=l.wheels[slot]; points.push({x:p.x,y:p.y-p.radius,z:p.z,slot});
  }
  if (l.p.caster) {
    // The small swivel wheel's contact is 5 mm behind its swivel axis in the
    // supplied native model. The ball's contact lies below its mounting axis.
    const offset=l.caster.effectiveId==='caster-swivel-21'?.005:0;
    const angle=l.caster.rotation+l.caster.swivelRotation;
    points.push({x:l.caster.x+Math.sin(angle)*offset,y:l.caster.y,z:l.caster.z+Math.cos(angle)*offset,slot:'caster'});
  }
  const area=points.length===3?points.reduce((sum,a,i)=>{const b=points[(i+1)%3];return sum+a.x*b.z-b.x*a.z;},0)/2:0;
  if(area<0)points.reverse();
  return {points,contacts:points,complete:points.length===3&&Math.abs(area)>1e-9,area:Math.abs(area),units:'m',method:'two-drive-wheel-contacts-and-rear-caster'};
}

/** Quasi-static gravity projection for a rigid robot on one planar surface.
 * No traction, acceleration, wheel lift, suspension or impact is simulated. */
export function getRobotStability(config) {
  const mass=getRobotMassProperties(config), support=getRobotSupportPolygon(config), c=mass.center;
  const edges=support.points.map((a,i)=>{
    const b=support.points[(i+1)%support.points.length],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    if(length<1e-9)return null;
    const nx=-dz/length,nz=dx/length;
    return {from:a.slot,to:b.slot,inward:{x:nx,z:nz},margin:(c.x-a.x)*nx+(c.z-a.z)*nz};
  }).filter(Boolean);
  const inside=support.complete&&edges.every(e=>e.margin>=0),minimumMargin=support.complete?Math.min(...edges.map(e=>e.margin)):0;
  const critical = (x,z) => {
    let run=Infinity;
    for (const e of edges) {const rate=x*e.inward.x+z*e.inward.z;if(rate< -1e-10)run=Math.min(run,e.margin/-rate);}
    return !inside?0:Math.atan2(run,Math.max(c.y,.000001))*180/Math.PI;
  };
  const criticalSlope={front:critical(0,-1),rear:critical(0,1),left:critical(-1,0),right:critical(1,0)};
  return {...mass,contacts:support.points,inside,minimumMargin,edges,criticalSlope,units:{length:'m',angle:'degrees',mass:'kg'},
    method:'reference-masses / three-contact support triangle / static gravity projection',
    limitations:'Estimated masses and component envelope centres; not a dynamic tipping or traction simulation.'};
}

const groundProbeCache = new Map();
function groundProbeKey(config) {
  return JSON.stringify([config.parts,config.specs,config.placements,config.lineSensorCount,config.lineSensorLayout,config.roundLineLayout,config.roundRangeMount,config.servoLevel,config.servoAngle,config.builderMode,config.customRevision,config.customBaseId,(config.customParts||[]).map(p=>[p.id,p.size,p.position,p.rotation]),config.sensorLayoutV27]);
}
/** Real mesh vertices reduced in 6 mm X/Z columns, preserving the lowest
 * and directional extremes for 15-degree and 45-degree terrain planes.
 * These are contact probes, not a solid-body physics solver. Wheels and the
 * intended rolling contact are excluded. Cached by assembly configuration. */
export function getRobotGroundProbes(config) {
  const key=groundProbeKey(config);if(groundProbeCache.has(key))return groundProbeCache.get(key);
  const clean={...config,explode:0},model=createRobotModel(clean);
  model.update({robot:clean,sim:{servoAngle:clean.servoAngle}},false);model.group.updateMatrixWorld(true);
  const probes=[];
  for (const slot of ['chassis','driver','lineSensor','servo','motorLeft','motorRight','motorMounts','sensor','wheelLeft','wheelRight',...[...model.parts.keys()].filter(slot=>slot.startsWith('sensor:')||slot.startsWith('lineSensor:')),...(config.builderMode==='custom'?(config.customParts||[]).map(p=>p.id):[])]) {
    // Fixed encoder carriers can touch terrain; rolling tyres remain excluded.
    const part=model.parts.get(slot),node=slot.startsWith('wheel')?part?.getObjectByName('optical-encoder-reader-v19'):part;if(!node)continue;
    const columns=new Map(),directions=[[0,0],[.27,0],[-.27,0],[0,.27],[0,-.27],[1,0],[-1,0],[0,1],[0,-1]];
    node.traverse(o=>{
      if(!o.isMesh||o.userData.printedLabel||o.material?.transparent)return;
      const p=o.geometry.attributes.position,v=new THREE.Vector3();
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
        const cell=`${Math.floor(v.x/.006)},${Math.floor(v.z/.006)}`,old=columns.get(cell)||[];
        for(let d=0;d<directions.length;d++){const [dx,dz]=directions[d],score=v.y+dx*v.x+dz*v.z;if(!old[d]||score<old[d].score)old[d]={x:v.x,y:v.y,z:v.z,slot,score};}
        columns.set(cell,old);
      }
    });
    const unique=new Map();for(const candidates of columns.values())for(const p of candidates){const {score,...point}=p;unique.set([p.x,p.y,p.z].map(v=>Math.round(v*1e8)).join(','),point);}
    probes.push(...unique.values());
  }
  // The transient model never reaches a renderer. Release its private meshes.
  const geometries=new Set(),materials=new Set();model.group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[]))materials.add(m);});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  if(groundProbeCache.size>=16)groundProbeCache.delete(groundProbeCache.keys().next().value);
  const result=Object.freeze(probes.map(p=>Object.freeze(p)));groundProbeCache.set(key,result);return result;
}

export function getRobotGroundClearance(config) {
  const probes=getRobotGroundProbes(config),l=robotLayout(config),bySlot={};
  for(const p of probes){const q=bySlot[p.slot]||(bySlot[p.slot]={minimumY:Infinity,frontApproachDegrees:90});q.minimumY=Math.min(q.minimumY,p.y);
    const ahead=l.wheelZ-p.z;if(ahead>.000001)q.frontApproachDegrees=Math.min(q.frontApproachDegrees,Math.atan2(p.y,ahead)*180/Math.PI);}
  return {minimumY:Math.min(...probes.map(p=>p.y)),frontApproachDegrees:Math.min(...Object.values(bySlot).map(s=>s.frontApproachDegrees)),bySlot,units:{length:'m',angle:'degrees'},method:'actual low mesh vertices relative to drive-wheel ground-contact line'};
}

export function createRobotModel(config, onField = false) {
  const root = new THREE.Group(), parts = new Map(), colors = palette(), l = robotLayout(config), p = l.p;
  const { baseY, topY, track, wheelZ } = l;
  const motorFollowers = [], mountingFollowers = [];
  const spec = slot => componentSpec(config, slot);
  function addPart(slot, at, spread, content, spatialSensor=false) {
    if (!p[slot]&&!spatialSensor) return null;
    const node = new THREE.Group(); node.name = slot; node.position.fromArray(at);
    node.userData.base = new THREE.Vector3(...at); node.userData.explode = new THREE.Vector3(...spread); node.userData.slot = slot;
    if (content) node.add(content);
    node.traverse(child => { if (child.isMesh || child.isLine) child.userData.selection = { kind: 'part', id: slot }; });
    root.add(node); parts.set(slot, node); return node;
  }
  function addMovable(slot, content, spread) {
    const placement = resolvedPlacement(config, slot); if (!placement) return null;
    const orient = new THREE.Group(); orient.name = 'mount-orientation'; orient.add(content);
    const node = addPart(slot, [placement.x, placement.y, placement.z], spread, orient);
    node.rotation.y = placement.rotation; orient.rotation.z = isUnderside(placement.deck) ? Math.PI : 0;
    node.userData.placement = placement; return node;
  }
  if (p.chassis&&!(config.builderMode==='custom'&&config.customBaseId)) addPart('chassis', [0, baseY, 0], [0, .012, 0], buildComponentModel(spec('chassis')));
  if (p.topPlate) addPart('topPlate', [0, topY, 0], [0, .145, 0], buildComponentModel(spec('topPlate')));
  if (p.standoffs) {
    const supports = new THREE.Group();
    for (const [x, z] of l.mounts) { const tube = buildComponentModel(spec('standoffs')); tube.position.set(x, 0, z); supports.add(tube); }
    addMovable('standoffs', supports, [0, .065, 0]);
  }
  for (const side of [-1, 1]) {
    const motorSlot = side < 0 ? 'motorLeft' : 'motorRight', wheelSlot = side < 0 ? 'wheelLeft' : 'wheelRight';
    const motorPose = l.motors[motorSlot], wheelPose = l.wheels[wheelSlot];
    if (p[motorSlot]) {
      const model = buildComponentModel(spec(motorSlot)), axis = new THREE.Group();
      const shaft = new THREE.Vector3(...model.userData.shaftCenter);
      model.position.set(-shaft.x, -shaft.y, -shaft.z);
      axis.rotation.set(motorPose.fixedRotation.x, motorPose.fixedRotation.y, motorPose.fixedRotation.z); axis.add(model);
      const node = addMovable(motorSlot, axis, [side * .065, .050, .010]);
      node.userData.shaftOrigin = [0, 0, 0]; node.userData.fixedRotation = motorPose.fixedRotation;
    }
    if (p[wheelSlot]) {
      const wheel = buildComponentModel(spec(wheelSlot)), spin = new THREE.Group(); spin.name = 'spin';
      wheel.position.y = -wheel.userData.dimensions[1] / 2;
      if (side < 0) wheel.rotation.y = Math.PI; spin.add(wheel);
      const node = addPart(wheelSlot, [wheelPose.x, wheelPose.y, wheelPose.z], [side * .110, .022, 0], spin);
      node.rotation.y = wheelPose.rotation;
      if(p[motorSlot]){
        const pattern=encoderPatternV20({parts:p},side<0?'left':'right'),encoder=createEncoderV19({side,wheelWidth:number(spec(wheelSlot).width,.015),compact:pattern.kind==='wheel-apertures',axleToWheel:wheelPose.axleToWheel,innerBody:motorPose.envelope.innerBody,plateY:baseY-wheelPose.y});
        spin.add(encoder.disk);node.add(encoder.sensor);
        node.userData.encoderPpr=pattern.pulsesPerRevolution;
      }
    }
  }
  if(p.motorMounts&&l.roundV8){addMovable('motorMounts',buildRoundSupports(config,'motorMounts',l),[0,.10,.028]);}
  if (p.motorMounts&&!l.roundV8) {
    const mounts = new THREE.Group();
    for (const side of [-1, 1]) {
      if (!p[side < 0 ? 'motorLeft' : 'motorRight']) continue;
      const motorSlot = side < 0 ? 'motorLeft' : 'motorRight', anchor = l.motors[motorSlot];
      const pair = new THREE.Group(); pair.name = `${motorSlot}-brackets`; pair.position.set(anchor.x, anchor.y, anchor.z); pair.rotation.y = anchor.rotation; mounts.add(pair);
      motorFollowers.push({ node: pair, slot: motorSlot });
      if (p.motorMounts === 'mount-user-tt') {
        // Body 7 is not a saddle: one cheek passes through the measured inner
        // slot and the other clamps the case from the open outer edge.
        for (const offsetX of [anchor.innerBracketOffset, anchor.outerBracketOffset]) {
          const bracket = buildComponentModel(spec('motorMounts'));
          bracket.position.set(offsetX, anchor.bracketBottomOffsetY, anchor.bracketOffsetZ); pair.add(bracket);
        }
      } else {
        const bracket = buildComponentModel(spec('motorMounts')); bracket.position.set(0, baseY - anchor.y - number(spec('motorMounts')?.height, .027), .025); pair.add(bracket);
      }
    }
    addMovable('motorMounts', mounts, [0, .100, .028]);
  }
  if (p.fasteners) {
    const fasteners = new THREE.Group(), standBolts = new THREE.Group(), motorBolts = new THREE.Group(); fasteners.add(standBolts, motorBolts);
    mountingFollowers.push({ node: standBolts, slot: 'standoffs', originY: baseY + l.thickness });
    mountingFollowers.push({ node: motorBolts, slot: 'motorMounts', originY: 0 });
    for (const [x, z] of l.mounts) {
      const bottom = screwM3(.008, colors, { nut: false }); bottom.rotation.z = Math.PI; bottom.position.set(x, baseY + .008, z); standBolts.add(bottom);
      if (p.topPlate) { const upper = screwM3(.008, colors, { nut: false }); upper.position.set(x, topY + l.topThickness - .008, z); standBolts.add(upper); }
    }
    if (p.motorMounts === 'mount-user-tt') for (const side of [-1, 1]) {
      const slot = side < 0 ? 'motorLeft' : 'motorRight'; if (!p[slot]) continue;
      const anchor = l.motors[slot], pair = new THREE.Group(); pair.position.set(anchor.x, anchor.y, anchor.z); pair.rotation.y = anchor.rotation; motorBolts.add(pair); motorFollowers.push({ node: pair, slot });
      for (const y of [-.0088, .0088]) {
        const bolt = screwM3(.030, colors); bolt.rotation.z = -side * Math.PI / 2;
        bolt.position.set(anchor.outerBracketOffset + side * (.0015 - .030), y, anchor.bracketOffsetZ); pair.add(bolt);
      }
    }
    if(l.roundV8){const bolts=buildRoundSupports(config,'motorFasteners',l);if(bolts)fasteners.add(bolts);}
    addPart('fasteners', [0, 0, 0], [0, .115, .065], fasteners);
  }
  if (p.battery) {
    const holder=new THREE.Group(),model=buildComponentModel(spec('battery'));
    holder.add(model);
    const datum=model.userData.batteryMountDatum;
    if(p.fasteners&&l.roundV8){const hardware=buildRoundSupports(config,'batteryFasteners',l);if(hardware)holder.add(hardware);}
    if(p.fasteners && !l.roundV8 && model.userData.mountingHoles?.length)for(const h of model.userData.mountingHoles){
      const top=number(datum?.headTopY,p.battery==='battery-2x18650'?.00115:.0015);
      const thick=resolvedPlacement(config,'battery')?.deck==='upper'?l.topThickness:l.thickness;
      const bolt=countersunkScrew(.008,colors,.002,.0038,.0009);bolt.name='battery-mount-screw';bolt.position.set(h.center[0],top,h.center[2]);holder.add(bolt);
      const washer=flatWasher(colors,.006,.0022,.0005);washer.name='battery-mount-washer';washer.position.set(h.center[0],-thick-.0005,h.center[2]);holder.add(washer);
      const nut=hexNut(colors,.002,.0016);nut.name='battery-mount-nut';nut.position.set(h.center[0],-thick-.0021,h.center[2]);holder.add(nut);
    }
    addMovable('battery',holder,[0,.070,.145]);
  }
  for (const slot of ['controller', 'driver']) if (p[slot]) {
    const model=buildComponentModel(spec(slot)),holder=new THREE.Group(),support=slot==='controller'?.006:ASSEMBLY_V6.driver.supportHeight;
    const pcbBottom=slot==='controller'?.00265:.0014,pcbThickness=slot==='controller'?.00165:.0016;
    model.position.y=support-pcbBottom;holder.add(model);
    for(const h of model.userData.mountingHoles){
      const spacer=slot==='controller'?hexStandoff(support,colors):(manufactured('board-spacer-4-v7')||plainSpacer(support,colors,.0035,.00165));
      spacer.name=slot==='controller'?'uno-threaded-spacer':'driver-isolation-spacer';spacer.position.set(h.center[0],0,h.center[2]);holder.add(spacer);
      if(!p.fasteners)continue;
      const thick=resolvedPlacement(config,slot)?.deck==='upper'?l.topThickness:l.thickness;
      if(slot==='controller'){
        const top=lowHeadScrew(.004,colors,.003,false);top.name='uno-upper-short-screw';top.position.set(h.center[0],support+pcbThickness-.004,h.center[2]);holder.add(top);
        const bottom=lowHeadScrew(.006,colors,.003,false);bottom.name='uno-lower-short-screw';bottom.rotation.z=Math.PI;bottom.position.set(h.center[0],.006-thick,h.center[2]);holder.add(bottom);
      }else if(l.roundV8){
        const bolts=buildRoundSupports(config,'driverFasteners',l);if(bolts&&h===model.userData.mountingHoles[0])holder.add(bolts);
      }else{
        // The assembly is flipped below the plate. Flush top heads leave the
        // battery base unobstructed; nuts sit against the downward PCB face.
        const bolt=countersunkScrew(.012,colors,.003,.006,.0015);bolt.name='driver-flush-screw';bolt.rotation.z=Math.PI;bolt.position.set(h.center[0],-thick,h.center[2]);holder.add(bolt);
        const nut=hexNut(colors,.003,.0024);nut.name='driver-nut';nut.position.set(h.center[0],support+pcbThickness,h.center[2]);holder.add(nut);
      }
    }
    addMovable(slot,holder,slot==='controller'?[-.025,.150,-.040]:[.035,.125,.050]);
  }
  if(p.breadboard){
    const holder=new THREE.Group(),model=buildComponentModel(spec('breadboard'));holder.add(model);
    holder.userData.attachment = 'direct self-adhesive base';
    addMovable('breadboard',holder,[.035,.135,-.045]);
  }
  for (const slot of ['servo','auxServo']) if(p[slot]){
    const content=slot==='servo'&&p[slot]==='servo-sg90'&&l.mechanicalProfile.verifiedProfile?servoPusherAssembly(config,colors):buildComponentModel(spec(slot));
    addMovable(slot,content,[.045,.100,-.070]);
  }
  for(const slot of['powerSwitch','auxSwitch'])if(p[slot]){
    const model=buildComponentModel(spec(slot));model.position.y=-number(model.userData.mountingPlaneY,slot==='powerSwitch'?.0151:.019);
    addMovable(slot,model,[slot==='powerSwitch'?-.055:.055,.095,.060]);
  }
  for(const range of getRobotRangeSensorPosesV27(config)){
    if(!getComponent(range.part))continue;
    const holder=new THREE.Group(),sensorSpec=range.part===p.sensor?spec('sensor'):getComponent(range.part),model=buildComponentModel(sensorSpec),ping=range.part==='sensor-ping3';model.userData.rangeSensorIdV27=range.id;
    const bracketId=ping?'range-eye-holder-ping-v7':'range-eye-holder-hcsr04-v7';
    const bracket=manufactured(bracketId,true);if(bracket)holder.add(bracket);
    const rawPosition=new THREE.Vector3(0,ASSEMBLY_V6.range.rawSensorY,0);
    model.position.copy(rawPosition).sub(new THREE.Vector3(...model.userData.originShift));holder.add(model);
    if(p.fasteners){
      for(const h of model.userData.mountingHoles){
        const point=new THREE.Vector3(...h.center).add(model.position),headPlane=.0016+(ping?.0005:0),length=.008;
        if(ping){const washer=flatWasher(colors,.0045,.0022,.0005);washer.rotation.x=Math.PI/2;washer.position.set(point.x,point.y,.0016);washer.name='range-board-washer';holder.add(washer);}
        const bolt=lowHeadScrew(length,colors,.002,true,-.0033-headPlane+length);bolt.rotation.x=Math.PI/2;bolt.position.set(point.x,point.y,headPlane-length);bolt.name='range-board-bolt';holder.add(bolt);
      }
      for(const x of[-.015,.015]){
        const placement=range.placement,thick=placement.deck==='upper'||placement.deck==='underUpper'?l.topThickness:l.thickness;
        const length=range.mountKind==='existing-front'?.010:.006,bolt=lowHeadScrew(length,colors,.003,true,length-.003-(range.mountKind==='existing-front'?thick:.003));bolt.position.set(x,.003-length,.015);bolt.name=range.mountKind==='existing-front'?'range-direct-base-bolt':'range-reference-adapter-bolt';holder.add(bolt);
      }
    }
    holder.userData.mountingMode=range.mountKind==='existing-front'?'single-eye-holder-direct':'unconfirmed-edge-adapter';
    if(range.mountKind!=='existing-front'){
      const thickness=range.placement.deck==='upper'?l.topThickness:l.thickness,adapter=new THREE.Group();adapter.name='range-edge-adapter-v27';
      const shape=roundedOutline(.038,.034,.002);for(const x of[-.015,.015])hole(shape,x,0,.00165);
      const upper=extrudeXZ(shape,.003,colors.ivory);upper.position.set(0,-.003,.015);adapter.add(upper);
      adapter.add(box(.038,.002,.025,colors.ivory,0,-.006-thickness-.001,.015));
      adapter.add(box(.038,thickness+.006,.003,colors.ivory,0,-.003-thickness/2,-.001));
      adapter.userData={sourceRole:'studio-authored-reference',manufacturable:false,mountVerified:false,notice:SENSOR_MOUNT_NOTICE_V27};holder.add(adapter);
    }
    const primary=getSensorLayoutV27(config).primaryRangeId,slot=range.id===primary?'sensor':'sensor:'+range.id;
    if(range.mountKind==='existing-front'&&slot==='sensor')addMovable(slot,holder,[0,.065,-.135]);
    else {const placement=range.placement,node=addPart(slot,[placement.x,placement.y,placement.z],[Math.sin(placement.rotation)*.11,.065,-Math.cos(placement.rotation)*.11],holder,true);node.rotation.y=placement.rotation;node.userData.sensorChannelV27=range.id;node.userData.placement=placement;}
  }
  if(p.lineSensor){
    const sensors=new THREE.Group(),count=clamp(Math.round(number(config.lineSensorCount,2)),1,3),placement=resolvedPlacement(config,'lineSensor');
    const supportHeight=Math.max(0,baseY-placement.y);
    for(const [i,a]of linePlacements(config,count).entries()){
      const model=buildComponentModel(spec('lineSensor'));model.userData.lineSensorIndex=i;
      model.position.set(a.x,0,a.z);model.rotation.set(0,a.rotation,Math.PI);sensors.add(model);
      const analog=isQtr1aV18(p.lineSensor),smart=isSmartAnalogLineSensorV19(p.lineSensor),q=QTR_1A_V18;
      // QTR's #2 bore never receives the existing M3 spacer. A separate bridge
      // joins the plate anchor to the board. The pad makes a stock 5 mm-step
      // M3 spacer fit the chosen 3–6 mm optical clearance.
      const spacerHeight=analog||smart?Math.max(.005,Math.floor((supportHeight-(smart?.0012:q.holderThickness))/.005)*.005):supportHeight;
      const padHeight=analog||smart?Math.max(smart?.0012:q.holderThickness,supportHeight-spacerHeight):0;
      if(analog){
        const bridge=new THREE.Group(),distance=-(q.holderOffsetZ+q.holeZ),shape=roundedOutline(.0065,distance+.0065,.002);
        hole(shape,0,-distance/2,.00165);hole(shape,0,distance/2,q.holeDiameter/2);
        const plate=extrudeXZ(shape,q.holderThickness,colors.ivory);plate.position.z=-distance/2;bridge.add(plate);
        const pad=plainSpacer(padHeight,colors,.00325,.00165);bridge.add(pad);
        bridge.name='qtr1a-m3-to-number2-holder';bridge.position.set(a.hole[0],0,a.hole[1]);bridge.rotation.y=a.rotation;
        bridge.userData={sourceRole:'studio-authored-reference',manufacturable:false,plateFastener:'M3',sensorFastener:'#2',sensorHoleDiameter:q.holeDiameter,spacerHeight,padHeight};sensors.add(bridge);
        const screw=lowHeadScrew(.005,colors,q.screwDiameter,true,0);screw.name='qtr1a-number2-screw';screw.userData.fastenerType='#2';screw.position.set(a.boardHole[0],-q.boardThickness,a.boardHole[1]);sensors.add(screw);
      }
      if(smart){
        const clip=new THREE.Group(),shape=roundedOutline(a.holderBridgeSize?.[0]||.0152,a.holderBridgeSize?.[1]||.018,.0015);
        hole(shape,0,.005,.00165);
        const bridge=extrudeXZ(shape,.0012,colors.ivory);clip.add(bridge);if(padHeight>.0012){const pad=plainSpacer(padHeight-.0012,colors,.00325,.00165);pad.position.set(0,.0012,-.005);clip.add(pad);}
        for(const side of [-1,1]){
          clip.add(box(.0012,.0035,.014,colors.ivory,side*.0066,-.00055,0));
          clip.add(box(.002,.0007,.014,colors.ivory,side*.0062,-.002,0));
        }
        clip.position.set(a.x,0,a.z);clip.rotation.y=a.rotation;clip.name='smart-ao-clip-holder';
        clip.userData={sourceRole:'studio-authored-reference',manufacturable:false,plateFastener:'M3',mountingMethod:'edge-clip',spacerHeight,padHeight};sensors.add(clip);
      }
      const support=hexStandoff(spacerHeight,colors);support.name='line-threaded-spacer';support.position.set(a.hole[0],padHeight,a.hole[1]);sensors.add(support);
      if(p.fasteners){
        const upper=lowHeadScrew(.008,colors,.003,false);upper.name='line-upper-short-screw';upper.position.set(a.hole[0],supportHeight+l.thickness-.008,a.hole[1]);sensors.add(upper);
        const lower=lowHeadScrew(.006,colors,.003,false);lower.name='line-lower-short-screw';lower.rotation.z=Math.PI;lower.position.set(a.hole[0],analog||smart?.006:.006-.0016,a.hole[1]);sensors.add(lower);
      }
    }
    addMovable('lineSensor',sensors,[0,.040,-.100]);
  }
  for(const mount of getRobotRearLineMountsV27(config)){
    const holder=new THREE.Group(),placement=mount.placement,model=buildComponentModel(spec('lineSensor'));
    model.rotation.set(0,Math.PI,Math.PI);model.userData.lineSensorIndex=mount.channel.index;model.userData.sensorChannelV27=mount.channel.id;holder.add(model);
    // A reference edge clip and cantilever support the board behind the caster.
    // The PCB is not drilled and no existing plate hole is claimed here.
    const height=mount.supportTop-placement.y,adapter=new THREE.Group();adapter.name='rear-line-edge-adapter-v27';
    adapter.add(box(.014,.002,.030,colors.ivory,0,height+.001,-.003));
    adapter.add(box(.014,.002,.014,colors.ivory,0,height-mount.plateThickness-.001,-.011));
    adapter.add(box(.014,mount.plateThickness+.002,.002,colors.ivory,0,height-mount.plateThickness/2,-.004));
    adapter.add(box(.004,Math.max(.002,height),.004,colors.ivory,0,height/2,.006));
    adapter.add(box(.014,.0012,.012,colors.ivory,0,.0006,.006));
    adapter.userData={sourceRole:'studio-authored-reference',manufacturable:false,mountVerified:false,notice:SENSOR_MOUNT_NOTICE_V27};holder.add(adapter);
    const slot='lineSensor:'+mount.channel.id,node=addPart(slot,[placement.x,placement.y,placement.z],[placement.x,.040,.100],holder,true);node.userData.rearLineChannelV27=mount.channel.id;
  }
  if(p.caster&&l.roundV8){const holder=new THREE.Group();holder.add(buildComponentModel(l.caster.effectiveId));if(p.fasteners){const bolts=buildRoundSupports(config,'casterFasteners',l);if(bolts)holder.add(bolts);}addMovable('caster',holder,[0,.035,.14]);}
  if (p.caster&&!l.roundV8) {
    const model = buildComponentModel(l.caster.effectiveId), holder = new THREE.Group(); holder.add(model);
    const h = l.caster.height, printedHeight = p.casterRiser ? number(spec('casterRiser')?.height, .010) : 0;
    const bridgeHeight = Math.max(0, l.caster.spacerHeight - printedHeight);
    if (l.caster.shape === 'swivel') model.rotation.y = l.caster.swivelRotation;
    else if (userChassisModels['caster-adapter-v5']) {
      const adapter = buildComponentModel({ id: 'caster-adapter-v5' }); adapter.position.y = h; holder.add(adapter);
    }
    for (const x of [-.015, .015]) for (const side of [-1, 1]) {
      const z = side * (l.caster.shape === 'swivel' ? l.caster.swivelBoltOffsetZ : .0115);
      if (bridgeHeight > .0001) {
        const tube = hexStandoff(bridgeHeight, colors); tube.position.set(x, h + l.caster.adapterThickness, z); holder.add(tube);
      }
      if (p.fasteners) {
        const bottomFace = l.caster.shape === 'swivel' ? h - .002 : h;
        const stackHeight = baseY + l.thickness - bottomFace;
        const length = Math.ceil((stackHeight + .003) / .005) * .005;
        const bolt = screwM3(length, colors, { nutOffset: length - stackHeight - .0024 });
        bolt.position.set(x, baseY + l.thickness - length, z); holder.add(bolt);
      }
    }
    const node = addMovable('caster', holder, [0, .035, .140]); node.userData.effectiveComponentId = l.caster.effectiveId;
  }
  if(p.casterRiser&&l.roundV8)addMovable('casterRiser',buildComponentModel(spec('casterRiser')),[0,.08,.14]);
  if (p.casterRiser&&!l.roundV8) {
    const spacers = new THREE.Group();
    for (const x of [-.015, .015]) for (const z of [-.0115, .0115]) { const spacer = buildComponentModel(spec('casterRiser')); spacer.position.set(x, 0, z); spacers.add(spacer); }
    addMovable('casterRiser', spacers, [0, .080, .140]);
  }
  attachCustomParts({group:root,parts},config);
  const shadow = contactShadow(l.width * 1.4, l.depth * 1.3); root.add(shadow);
  const helper = new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3()), '#4b6fe6'); helper.material.transparent = true; helper.material.opacity = .85; helper.material.depthTest = false; helper.renderOrder = 30; helper.visible = false; helper.scale.setScalar(0); root.add(helper);
  const massMarker = new THREE.Group(); massMarker.name = 'estimated-centre-of-mass';
  const orange = new THREE.MeshBasicMaterial({ color: '#ee8a35', depthTest: false, transparent: true, opacity: .94 });
  massMarker.add(new THREE.Mesh(new THREE.SphereGeometry(.0028, 16, 10), orange));
  massMarker.add(box(.018, .00065, .00065, orange), box(.00065, .018, .00065, orange), box(.00065, .00065, .018, orange));
  massMarker.traverse(o => { o.renderOrder = 50; o.userData.cpuLayer = 50; }); massMarker.visible = false; root.add(massMarker);
  const massProjection = new THREE.Mesh(new THREE.RingGeometry(.005, .006, 32), new THREE.MeshBasicMaterial({ color: '#ee8a35', side: THREE.DoubleSide, depthTest: false }));
  massProjection.rotation.x = -Math.PI / 2; massProjection.renderOrder = 50; massProjection.visible = false; root.add(massProjection);
  root.updateMatrixWorld(true);
  for (const node of parts.values()) node.userData.minimumLocalY = new THREE.Box3().setFromObject(node).min.y - node.position.y;
  function update(state, assembly) {
    const next = state.robot || config, nextLayout = robotLayout(next), spread = assembly ? clamp(number(next.explode), 0, 1) : 0;
    const rangePlacements=next.sensorLayoutV27!==undefined?new Map(getRobotRangeSensorPosesV27(next).map(p=>[p.id,p.placement])):null,rearLinePlacements=next.sensorLayoutV27!==undefined?new Map(getRobotRearLineMountsV27(next).map(p=>[p.channel.id,p.placement])):null;
    for (const { node, slot } of motorFollowers) {
      const pose = nextLayout.motors[slot]; node.position.set(pose.x, pose.y, pose.z); node.rotation.y = pose.rotation;
    }
    for (const { node, slot, originY } of mountingFollowers) {
      const pose = nextLayout.mechanicalPlacements[slot];
      if (pose) { node.position.set(pose.x, pose.y - originY, pose.z); node.rotation.y = pose.rotation; }
    }
    updateCustomPartNodes(parts,next,spread);
    for (const [slot, node] of parts) {
      if(node.userData.customPart)continue;
      if(node.userData.sensorChannelV27){const placement=rangePlacements?.get(node.userData.sensorChannelV27);if(placement){node.userData.base.set(placement.x,placement.y,placement.z);node.rotation.y=placement.rotation;}}
      else if(node.userData.rearLineChannelV27){const placement=rearLinePlacements?.get(node.userData.rearLineChannelV27);if(placement)node.userData.base.set(placement.x,placement.y,placement.z);}
      else if (MOVABLE_SLOTS.has(slot)) {
        const placement = resolvedPlacement(next, slot);
        if (placement) {
          node.userData.base.set(placement.x, placement.y, placement.z); node.userData.placement = placement; node.rotation.y = placement.rotation;
          const orient = node.getObjectByName('mount-orientation'); if (orient) orient.rotation.z = isUnderside(placement.deck) ? Math.PI : 0;
        }
      } else if (slot === 'wheelLeft' || slot === 'wheelRight') {
        const pose = nextLayout.wheels[slot]; node.userData.base.set(pose.x, pose.y, pose.z); node.rotation.y = pose.rotation;
      }
      node.position.copy(node.userData.base).addScaledVector(node.userData.explode, spread);
      if (spread > 0 && node.position.y + node.userData.minimumLocalY < .002) node.position.y = .002 - node.userData.minimumLocalY;
    }
    const hinge = parts.get('servo')?.getObjectByName('servo-hinge');
    if (hinge) hinge.rotation.y = (clamp(number(state.sim?.servoAngle, number(next.servoAngle)), 0, 180) - 90) * Math.PI / 180;
    for(const slot of ['powerSwitch','auxSwitch']){const rocker=parts.get(slot)?.getObjectByName('switch-rocker');if(rocker)rocker.rotation.x=(slot==='powerSwitch'?next.powerSwitchOn:next.accessoryPowerOn)===false?-.16:.16;}
    const left = parts.get('wheelLeft')?.getObjectByName('spin'), right = parts.get('wheelRight')?.getObjectByName('spin');
    if (left) left.rotation.x = -number(state.sim?.wheelAngleL); if (right) right.rotation.x = -number(state.sim?.wheelAngleR);
    const aliases = { board: 'controller', 'wheel-left': 'wheelLeft', 'wheel-right': 'wheelRight', 'motor-left': 'motorLeft', 'motor-right': 'motorRight' };
    const selected = state.selected?.kind === 'part' ? aliases[state.selected.id] || state.selected.id : null, target = parts.get(selected);
    helper.visible = Boolean(target && assembly);
    if (target) { root.updateMatrixWorld(true); const inverse = root.matrixWorld.clone().invert(); helper.box.setFromObject(target).applyMatrix4(inverse); }
    massMarker.visible = massProjection.visible = !!(assembly && state.view?.centerMass && spread < .01);
    if (massMarker.visible) {
      const { center } = getRobotMassProperties(next); massMarker.position.set(center.x, center.y, center.z); massProjection.position.set(center.x, .002, center.z);
    }
  }
  root.userData.assembly = { baseY, topY, track, wheelZ, controllerZ: ASSEMBLY_V6.controller.z, driverZ: ASSEMBLY_V6.driver.z, fabrication: !!l.profile, sourceAssembly: 'measured-source-holes-v7', issues: l.issues };
  return { group: root, parts, update, shadow };
}

const collisionEnvelopeCache=new Map();
const sensorMountCheckCacheV27=new Map();
/** Slow constructor/import check, never a per-frame sensor loop. Measured AABB
 * intersections reject an obvious clash; an empty list is not manufacturing
 * approval and cannot prove cable clearance, strength or every concave gap. */
export function getRobotSensorMountCheckV27(config){
 const layout=getSensorLayoutV27(config);if(!layout.explicit)return {valid:true,issues:[],method:'unchanged-legacy-mounts',manufacturingVerified:false};
 const key=groundProbeKey(config)+'|'+sensorLayoutKeyV27(config);if(sensorMountCheckCacheV27.has(key))return sensorMountCheckCacheV27.get(key);
 const model=createRobotModel({...config,explode:0}),issues=[...layout.issues],sensors=[];
 model.update({robot:{...config,explode:0},sim:{servoAngle:0}},false);model.group.updateMatrixWorld(true);
 const rangePoses=getRobotRangeSensorPosesV27(config),obstacleSlots=['controller','driver','battery','breadboard','servo','motorLeft','motorRight','wheelLeft','wheelRight','caster'];
 const obstacles=obstacleSlots.filter(slot=>model.parts.has(slot)).map(slot=>({slot,box:new THREE.Box3().setFromObject(model.parts.get(slot))}));
 model.group.traverse(node=>{const id=node.userData.rangeSensorIdV27||node.userData.sensorChannelV27;if(!id||!node.userData.componentId)return;const range=rangePoses.find(p=>p.id===id);sensors.push({id,added:!range||range.mountKind!=='existing-front',box:new THREE.Box3().setFromObject(node)});});
 const overlap=(a,b)=>{if(!a.intersectsBox(b))return false;const intersection=a.clone().intersect(b),size=intersection.getSize(new THREE.Vector3());return Math.min(size.x,size.y,size.z)>.0001;};
 for(const sensor of sensors){
   if(sensor.added)for(const obstacle of obstacles)if(overlap(sensor.box,obstacle.box))issues.push({severity:'error',code:'mount-collision',ids:[sensor.id],message:`Датчик ${sensor.id} пересекает габарит детали ${obstacle.slot}. Измените сборку или размещение; готовая посадка не подтверждена.`,obstacle:obstacle.slot});
   for(const other of sensors)if(sensor.id<other.id&&(sensor.added||other.added)&&overlap(sensor.box,other.box))issues.push({severity:'error',code:'sensor-collision',ids:[sensor.id,other.id],message:`Габариты датчиков ${sensor.id} и ${other.id} пересекаются.`});
 }
 const geometries=new Set(),materials=new Set();model.group.traverse(node=>{if(node.geometry)geometries.add(node.geometry);for(const material of[].concat(node.material||[]))materials.add(material);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
 const result={valid:!issues.some(i=>i.severity==='error'),issues,method:'measured-sensor-and-component-envelopes',manufacturingVerified:false};
 if(sensorMountCheckCacheV27.size>=16)sensorMountCheckCacheV27.delete(sensorMountCheckCacheV27.keys().next().value);sensorMountCheckCacheV27.set(key,result);return result;
}
export function getRobotCollisionEnvelope(config){
 const key=groundProbeKey(config);if(collisionEnvelopeCache.has(key))return collisionEnvelopeCache.get(key);
 const clean={...config,explode:0},model=createRobotModel(clean);model.update({robot:clean,sim:{servoAngle:clean.servoAngle}},false);model.group.updateMatrixWorld(true);
 const bounds=new THREE.Box3();for(const node of model.parts.values())node.traverse(o=>{if(o.isMesh&&!o.userData.printedLabel&&!o.material?.transparent){o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}});
 const result=bounds.isEmpty()?{min:{x:0,y:0,z:0},max:{x:0,y:0,z:0}}:{min:{x:bounds.min.x,y:bounds.min.y,z:bounds.min.z},max:{x:bounds.max.x,y:bounds.max.y,z:bounds.max.z}};
 const geometries=new Set(),materials=new Set();model.group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[]))materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
 if(collisionEnvelopeCache.size>=16)collisionEnvelopeCache.delete(collisionEnvelopeCache.keys().next().value);collisionEnvelopeCache.set(key,result);return result;
}
