import test from 'node:test';
import * as THREE from 'three';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {ROUND_V8_DEFAULT_PARTS,ROUND_V8_COMPATIBLE_BATTERIES,getRoundMechanics,getRoundPlacementOptions,getRoundLinePlacements,buildRoundPart} from '../src/round-platform-v8.js';
import {ROUND_V9_FILES} from '../assets/round-v9/generated.js';
import {importedCadModels} from '../src/asset-data.js';
import {getComponent,normalizeRobot} from '../src/catalog.js';
import {getRobotRangeSensorPose,getRobotLineSensorPoints,getRobotMassProperties,createRobotModel} from '../src/robot-model.js';
const root=new URL('../',import.meta.url),config=normalizeRobot({parts:{...ROUND_V8_DEFAULT_PARTS},roundRangeMount:'under',roundLineLayout:'front',lineSensorCount:2,placements:{}});
const map=JSON.parse(readFileSync(new URL('assets/round-v9/mounting-map.json',root)));
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} ≠ ${b}`);
const drilled=(x,z,d=3.2)=>map.holes.some(h=>Math.hypot(h.x-x*1000,h.z-z*1000)<1e-6&&h.diameter>=d);

test('active round fabrication files are the exact checked STL / DXF / SVG bytes',()=>{
 const manifest=JSON.parse(readFileSync(new URL('assets/round-v9/manifest.json',root))),seen=new Set();
 for(const files of Object.values(ROUND_V9_FILES))for(const f of files){
  const bytes=gunzipSync(Buffer.from(f.gzipBase64,'base64')),original=readFileSync(new URL('assets/round-v9/'+f.filename,root));
  assert.deepEqual(bytes,original);assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);assert.equal(f.sha256,manifest.files.find(x=>x.filename===f.filename).sha256);assert.match(f.filename,/-v9\./);seen.add(f.filename);
 }
 assert.equal(seen.size,9);assert.equal(manifest.physicalTest,false);
});

test('the chassis closes the saddle directly and all three rolling contacts meet the ground',()=>{
 const l=getRoundMechanics(config,getComponent);near(l.baseY,.0262);near(l.topY,.0652);near(l.topY-l.baseY-l.thickness,.035);near(l.track,.114);
 near(l.wheels.wheelLeft.y,l.wheels.wheelLeft.radius);near(l.wheels.wheelRight.y,l.wheels.wheelRight.radius);near(l.caster.height+l.caster.spacerHeight,l.baseY);assert.equal(l.issues.length,0);
 const motorTop=.021+.01002374-.00501187;near((l.baseY-motorTop)*1000,.18813);
 near((.021-.00501187)-(map.n20Saddle.bottomY+1.6)/1000,.00018813);
});

test('all six declared Uno poses match actual manufactured bores; arbitrary edits remain disclosed',()=>{
 const options=getRoundPlacementOptions(config,'controller',getComponent);assert.equal(options.presets.length,6);
 const raw=[[24.13,17.145],[-24.13,17.145],[-8.89,-34.925],[19.05,-34.925]];
 for(const p of options.presets){
  const c=Math.cos(p.rotation),s=Math.sin(p.rotation);for(const[x,z]of raw)assert.ok(drilled(p.x+(x*c+z*s)/1000,p.z+(-x*s+z*c)/1000));
  const changed={...config,placements:{controller:p}};assert.ok(!getRoundMechanics(changed,getComponent).issues.some(x=>x.slot==='controller'));
 }
 assert.ok(getRoundMechanics({...config,placements:{battery:{x:.005}}},getComponent).issues.some(x=>x.slot==='battery'&&x.severity==='info'));
});

test('round accepts the two compact power options and matches longitudinal 18650 mounting axes',()=>{
 assert.deepEqual([...ROUND_V8_COMPATIBLE_BATTERIES],['battery-2x18650-longmount','battery-holder-9v-open']);
 assert.equal(config.parts.battery,'battery-2x18650-longmount');const model=buildRoundPart(getComponent(config.parts.battery));
 const holes=model.userData.mountingHoles;assert.equal(holes.length,2);assert.equal(model.userData.locatingFeatures.length,3);for(const pin of model.userData.locatingFeatures)assert.ok(drilled(pin.z/1000,.031-pin.x/1000,pin.clearanceDiameter-.001));for(const h of holes){near(h.center[0],0);near(Math.abs(h.center[2]),.027625);near(h.diameter,.00318);assert.ok(drilled(h.center[2],.031));}
 assert.equal(getComponent(config.parts.battery).manufacturable,false);
 for(const id of ['battery-2x18650','battery-3aa','battery-4aa','battery-6aa','battery-8aa'])assert.ok(getRoundMechanics({...config,parts:{...config.parts,battery:id}},getComponent).issues.some(x=>x.slot==='battery'&&x.severity==='error'));
});

test('front / wide / near line layouts have drilled holes for every supported count',()=>{
 for(const roundLineLayout of ['front','wide','near'])for(const lineSensorCount of [1,2,3]){
  const c={...config,roundLineLayout,lineSensorCount},nodes=getRoundLinePlacements(c);assert.equal(nodes.length,lineSensorCount);
  for(const node of nodes){assert.ok(node.hole[1]<-.0085);assert.ok(drilled(...node.hole));}
 }
 const points=getRobotLineSensorPoints(config);assert.equal(points.length,2);for(const p of points){near(p.y,.01215);near(p.z,-.069);near(Math.abs(p.x),.012);}
});

test('range upper and underside placements expose real acoustic height and a through-wire window',()=>{
 for(const [id,offset]of [['sensor-hcsr04',.017],['sensor-ping3',.0176]])for(const roundRangeMount of ['upper','under']){
  const c=normalizeRobot({...config,parts:{...config.parts,sensor:id},specs:undefined,roundRangeMount}),pose=getRobotRangeSensorPose(c),o=getRoundPlacementOptions(c,'sensor',getComponent);
  assert.equal(o.default.deck,roundRangeMount==='upper'?'upper':'underUpper');near(pose.origin.y,roundRangeMount==='upper'?.0692+offset:.0652-offset);
 }
 const cut=map.cutouts.find(x=>x.kind==='range connector and wires');assert.ok(cut);near(cut.width,13.6);near(cut.depth,8);
});

test('the reserved SG90 body window does not masquerade as a completed servo mount',()=>{
 assert.ok(map.cutouts.some(x=>x.kind.startsWith('SG90 reserve')));assert.equal(map.servoReserve.earHolesDrilled,false);assert.equal(map.servoReserve.assemblyEnabled,false);
 assert.ok(getRoundMechanics({...config,parts:{...config.parts,servo:'servo-sg90'}},getComponent).issues.some(x=>x.slot==='servo'&&x.severity==='error'));
});

test('N20 uses untouched manufacturer triangles; both gearbox axial stops use measured shoulders',()=>{
 const built=buildRoundPart({id:'motor-n20'}),source=importedCadModels['sparkfun-n20-12125'];assert.equal(built.children.length,source.parts.length);assert.deepEqual(built.userData.shaftCenter,[-.00811923,.00501187,0]);
 source.parts.forEach((p,i)=>{const geometry=built.children[i].geometry;assert.deepEqual(Array.from(geometry.attributes.position.array),Array.from(new Float32Array(p.positions)));assert.deepEqual(Array.from(geometry.index.array),p.indices);});
 const rawCenter=-3.257615,frontStop=rawCenter+map.n20Saddle.frontVoid.x[1],rearStop=rawCenter+map.n20Saddle.rearVoid.x[0];near(-7.41757-frontStop,.2);near(rearStop-1.6038,.2001);assert.equal(built.userData.sourceMeshClosed,false);
});

test('N20 reference mass centres track actual motor boxes under manual translations and yaw',()=>{
 for(const side of ['Left','Right'])for(const rotation of [0,.37,-.52]){
  const slot='motor'+side,sign=side==='Left'?-1:1;
  const c=normalizeRobot({...config,parts:{...config.parts},placements:{[slot]:{x:sign*.043+.004,z:-.0055,y:.002,rotation}}});
  const model=createRobotModel(c);model.update({robot:c,sim:{servoAngle:0}},false);model.group.updateMatrixWorld(true);
  const box=new THREE.Box3();model.parts.get(slot).traverse(o=>{if(o.isMesh&&!o.userData.printedLabel){o.geometry.computeBoundingBox();box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}});
  const actual=box.getCenter(new THREE.Vector3()),mass=getRobotMassProperties(c).parts.find(p=>p.slot===slot);
  near(mass.x,actual.x,3e-6);near(mass.y,actual.y,3e-6);near(mass.z,actual.z,3e-6);
 }
});
