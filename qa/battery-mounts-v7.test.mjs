import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { buildComponentModel } from '../src/robot-model.js';
import { importedCadModels } from '../src/asset-data.js';
import { BATTERY_MOUNT_DATUMS_V7 } from '../src/parts-v6.js';
import { PREPARED_BATTERY_FILES_V7 } from '../src/battery-holder-prepared-v7.js';
import { getComponentFabricationFiles } from '../src/fabrication-selection-v6.js';

const ray=new THREE.Raycaster(), checks=[];
function hits(root,x,z){root.updateMatrixWorld(true);ray.set(new THREE.Vector3(x,.003,z),new THREE.Vector3(0,-1,0));return ray.intersectObject(root,true).filter(h=>h.point.y>-.000001&&h.point.y<.003);}
function doubleSides(root){root.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])m.side=THREE.DoubleSide;});}
const source=JSON.parse(readFileSync('assets/cad/component-sources-v4.json','utf8'))['makerspet-2x18650'];
const download=PREPARED_BATTERY_FILES_V7[0],decoded=gunzipSync(Buffer.from(download.gzipBase64,'base64'));
assert.equal(download.printable,false);assert.equal(download.label,'STEP · подготовленный держатель');
assert.ok(decoded.equals(readFileSync('assets/cad/'+download.filename)));
assert.equal(createHash('sha256').update(decoded).digest('hex'),download.sha256);
assert.deepEqual(getComponentFabricationFiles('battery-2x18650'),PREPARED_BATTERY_FILES_V7);
assert.equal(createHash('sha256').update(readFileSync('assets/cad/Holder-2x18650.step')).digest('hex'),source.sourceSHA256);
const pack=buildComponentModel('battery-2x18650'),content=pack.children[0],housing=content.children.find(o=>o.name.startsWith('CAD solid 1 /'));
assert.equal(content.userData.preparedBatteryHousingV7,true);
doubleSides(housing);
for(let i=1;i<11;i++){
 const mesh=content.children.find(o=>o.name.startsWith(`CAD solid ${i+1} /`));
 assert.ok(mesh);
 assert.deepEqual(Array.from(mesh.geometry.attributes.position.array),Array.from(new Float32Array(importedCadModels['makerspet-2x18650'].parts[i].positions)),'Source contacts/cells geometry must remain unchanged');
}
for(const h of BATTERY_MOUNT_DATUMS_V7['battery-2x18650'].mountingHoles){
 const[x,,z]=h.center;
 for(let i=0;i<24;i++){
  const a=i*Math.PI/12;
  assert.equal(hits(housing,x+.0014*Math.cos(a),z+.0014*Math.sin(a)).length,0,'The M2 shank envelope must clear the original bore');
 }
 let maxSeatError=0;
 for(const r of[.00175,.00185])for(let i=0;i<24;i++){
  const a=i*Math.PI/12,found=hits(housing,x+r*Math.cos(a),z+r*Math.sin(a));assert.ok(found.length);
  const actual=Math.max(...found.map(v=>v.point.y)),nominal=r-.00075;
  maxSeatError=Math.max(maxSeatError,Math.abs(actual-nominal));
  assert.ok(Math.abs(actual-nominal)<.000015,`Prepared 90 degree seat differs at ${r}/${a}: ${actual} vs ${nominal}`);
 }
 checks.push({id:'battery-2x18650',centerMm:h.center.map(x=>x*1000),boreSamples:24,conicalSeatSamples:48,maxMeshSeatErrorMm:maxSeatError*1000});
}
for(const n of[3,4,6,8]){
 const id=`battery-${n}aa`,model=buildComponentModel(id);doubleSides(model);
 for(const h of BATTERY_MOUNT_DATUMS_V7[id].mountingHoles){
  const[x,,z]=h.center;
  for(let i=0;i<24;i++){
   const a=i*Math.PI/12;
   assert.equal(hits(model,x+.0014*Math.cos(a),z+.0014*Math.sin(a)).filter(v=>v.point.y<=.0015).length,0,'AA mounting bore is filled by a floor or divider');
  }
  const seats=hits(model,x+.00175,z).filter(v=>v.object.name==='aa-mount-countersink');
  assert.ok(seats.length);const seat=Math.max(...seats.map(v=>v.point.y));
  assert.ok(Math.abs(seat-.00135)<.000002,'AA head must meet a real 90-degree seat');
  checks.push({id,centerMm:h.center.map(x=>x*1000),boreSamples:24,seatYmm:seat*1000,headTopYmm:1.5,nominalCellBottomYmm:1.65,geometrySource:'dimensioned-family-not-vendor-CAD'});
 }
}
const report={revision:7,source18650Unchanged:true,sourceSha256:source.sourceSHA256,sourceCellsAndContactsUnchanged:10,
 preparedHousing:'Two real 90 degree countersinks, original STEP kept',preparedStepDownload:{filename:download.filename,bytes:decoded.length,embeddedIdentical:true,printable:false},checks,
 separateExactBrepReport:'assets/cad/battery-mount-validation-v7.json',physicalFabricationPerformed:false};
writeFileSync('assets/cad/battery-display-validation-v7.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,mountingPoints:checks.length,boreRays:checks.reduce((n,c)=>n+c.boreSamples,0),preparedSeatRays:96,sourceOtherSolidsPreserved:10},null,2));
