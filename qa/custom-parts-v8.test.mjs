import assert from 'node:assert/strict';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { importCustomPart,validateCustomParts,makeCustomPrimitive,buildCustomPartModel,customPartPose,customPartMassRecords,exportCustomSTL,customGeometryWarnings,attachCustomParts,updateCustomPartNodes } from '../src/custom-parts-v8.js';

const checks=[];
async function test(name,fn){await fn();checks.push(name);}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const obj='v 0 0 0\nv 100 0 0\nv 0 20 0\nv 0 0 80\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n';
const file=(name,text)=>({name,size:new TextEncoder().encode(text).length,text:async()=>text});
let imported;
await test('OBJ imports every triangle in selected millimetres, centred in XZ and seated at Y=0',async()=>{
  imported=await importCustomPart(file('mount.obj',obj),'mm','custom-import');
  imported.size.forEach((n,i)=>near(n,[.1,.02,.08][i]));
  const model=buildCustomPartModel(imported),b=new THREE.Box3().setFromObject(model);
  near(b.min.x,-.05);near(b.min.y,0);near(b.min.z,-.04);near(b.max.y,.02);assert.equal(model.children[0].geometry.attributes.position.count,12);
});
await test('centimetres and metres convert explicitly and oversized/invalid files are rejected',async()=>{
  const cm=await importCustomPart(file('cm.obj',obj.replace(/100/g,'10').replace(/20/g,'2').replace(/80/g,'8')),'cm');
  cm.size.forEach((n,i)=>near(n,imported.size[i]));
  const m=await importCustomPart(file('m.obj',obj.replace(/100/g,'0.1').replace(/20/g,'0.02').replace(/80/g,'0.08')),'m');
  m.size.forEach((n,i)=>near(n,imported.size[i]));
  await assert.rejects(()=>importCustomPart(file('large.obj',obj),'m'),/Габариты/);
  await assert.rejects(()=>importCustomPart(file('bad.step',obj),'mm'),/STL и OBJ/);
});
await test('binary STL export uses millimetres and reimport preserves all mesh vertices',async()=>{
  const data=exportCustomSTL(imported),geometry=new STLLoader().parse(data.buffer);geometry.computeBoundingBox();
  near(geometry.boundingBox.max.x-geometry.boundingBox.min.x,100);near(geometry.boundingBox.max.y,20);
  const back=await importCustomPart({name:'back.stl',size:data.byteLength,arrayBuffer:async()=>data.buffer},'mm','custom-back');
  back.size.forEach((n,i)=>near(n,imported.size[i]));assert.equal(back.vertices,imported.vertices);
});
await test('JSON preserves binary geometry, rotations, mass and explicit placement overrides',()=>{
  imported.rotation=[.1,.2,.3];imported.mass=.11;
  const parts=validateCustomParts(JSON.parse(JSON.stringify([imported])));assert.equal(parts[0].vertices,imported.vertices);assert.deepEqual(parts[0].rotation,[.1,.2,.3]);
  const config={builderMode:'custom',customParts:parts,placements:{'custom-import':{x:.02,y:.6,z:.03,rotation:.4}}};
  assert.deepEqual(customPartPose(config,parts[0]),{position:[.02,.6,.03],rotation:[.1,.4,.3]});
  const record=customPartMassRecords(config)[0];assert.equal(record.mass,.11);assert.ok(record.y>.6);
});
await test('cylinders remain circular, duplicate IDs and malformed or excessive parts fail',()=>{
  const p=makeCustomPrimitive('cylinder','custom-cylinder');p.size[2]=.08;
  const valid=validateCustomParts([p])[0];assert.equal(valid.size[0],valid.size[2]);
  assert.throws(()=>validateCustomParts([imported,imported]),/идентификатор/);
  assert.throws(()=>validateCustomParts([{...imported,vertices:'incorrect'}]),/Геометрия|геометрия/);
  assert.throws(()=>validateCustomParts(Array.from({length:9},(_,i)=>({...p,id:'custom-'+i}))),/8/);
});
await test('own model transforms and manually entered mass use the same origin',()=>{
  const p=makeCustomPrimitive('box','custom-mass');p.size=[.2,.01,.1];p.position=[.02,.05,-.03];p.mass=.08;
  const cfg={builderMode:'custom',customParts:[p]},r={group:new THREE.Group(),parts:new Map()};attachCustomParts(r,cfg);
  const b=new THREE.Box3().setFromObject(r.parts.get(p.id)),record=customPartMassRecords(cfg)[0];
  near(record.x,b.getCenter(new THREE.Vector3()).x);near(record.y,b.getCenter(new THREE.Vector3()).y);near(record.z,b.getCenter(new THREE.Vector3()).z);assert.equal(record.mass,.08);
});
await test('below-floor geometry produces an error while a correctly seated part does not',()=>{
  const p=makeCustomPrimitive('box','custom-floor');p.position[1]=-.01;
  assert.ok(customGeometryWarnings({builderMode:'custom',customParts:[p]}).some(r=>r.severity==='error'));
  p.position[1]=.05;assert.equal(customGeometryWarnings({builderMode:'custom',customParts:[p]}).filter(r=>r.severity==='error').length,0);
});
await test('drag metadata is present immediately and stays synchronized with pose overrides',()=>{
  const p=makeCustomPrimitive('box','custom-drag');p.rotation=[.1,.2,.3];
  const cfg={builderMode:'custom',customParts:[p],placements:{}},r={group:new THREE.Group(),parts:new Map()};attachCustomParts(r,cfg);
  const node=r.parts.get(p.id);assert.equal(node.userData.placement.movable,true);assert.equal(node.userData.placement.deck,'ground');near(node.userData.placement.y,.081);assert.equal(node.userData.placement.bounds.maxX,1);
  cfg.placements[p.id]={x:.025,y:.6,z:-.03,rotation:.4,deck:'ground'};updateCustomPartNodes(r.parts,cfg,0);
  near(node.position.x,.025);near(node.position.y,.6);near(node.position.z,-.03);
  near(node.userData.placement.x,.025);near(node.userData.placement.y,.6);near(node.userData.placement.z,-.03);
  near(node.rotation.x,.1);near(node.rotation.y,.4);near(node.rotation.z,.3);
});
console.log(JSON.stringify({passed:checks.length,checks}));
