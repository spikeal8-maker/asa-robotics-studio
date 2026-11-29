import test from 'node:test';
import assert from 'node:assert/strict';
import {FIELD_OBJECT_CATALOG,makeFieldObject,normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {normalizeAssemblySettings,readAssemblySettings} from '../src/layout-settings-v6.js';
import {kitParts,getComponent,defaultRobotParts} from '../src/catalog.js';
import {getInstallationCompatibility,getStandardCompatibilityIssues} from '../src/compatibility-v8.js';

test('catalogue variants keep their real dimensions, mass, polarity and identity through JSON',()=>{
 for(const spec of FIELD_OBJECT_CATALOG){
  const original=makeFieldObject(spec,spec.id+'-test',{x:.23,z:-.17,y:.04});
  const restored=normalizeFieldObject(JSON.parse(JSON.stringify(original)),original.id,{width:5,depth:5});
  for(const key of ['variantId','type','label','radius','height','width','depth','mass','material','locked','lineColor','inverted','filled'])assert.deepEqual(restored[key],original[key],spec.id+': '+key);
  assert.deepEqual([restored.x,restored.y,restored.z],[.23,.04,-.17]);
 }
});

test('edited checkpoint direction, tolerance and order survive project interchange',()=>{
 const zone=makeFieldObject('zone-checkpoint','cp',{x:-.42,z:.61,width:.45,depth:.24,direction:-Math.PI/2,directionTolerance:20,sequence:7});
 const restored=normalizeFieldObject(JSON.parse(JSON.stringify(zone)),'cp',{width:2,depth:2});
 for(const key of ['x','z','width','depth','direction','directionTolerance','sequence'])assert.equal(restored[key],zone[key]);
 assert.equal(restored.mass,0);assert.equal(restored.locked,true);
});

test('invalid rotations cannot poison a reopened scene with NaN geometry',()=>{
 const raw=makeFieldObject('can-330-empty','can',{quaternion:[0,0,0,0],physicsPosition:[0,.1,0]});
 const restored=normalizeFieldObject(raw,'can',{width:2,depth:2});assert.equal(restored.quaternion,undefined);assert.ok(Number.isFinite(restored.y));
 raw.quaternion=[0,0,Math.sqrt(2),Math.sqrt(2)];const valid=normalizeFieldObject(raw,'can',{});assert.ok(Math.abs(Math.hypot(...valid.quaternion)-1)<1e-10);
});

test('round range and line mounting choices persist independently of author mounting',()=>{
 for(const range of ['upper','under'])for(const line of ['front','wide','near']){
  const robot=normalizeAssemblySettings({parts:kitParts('round'),roundRangeMount:range,roundLineLayout:line,lineSensorLayout:'wide'});
  const settings=readAssemblySettings(JSON.parse(JSON.stringify(robot)),9);
  assert.equal(settings.roundRangeMount,range);assert.equal(settings.roundLineLayout,line);assert.equal(settings.lineSensorLayout,'wide');
 }
 assert.equal(readAssemblySettings({},8).roundRangeMount,'under');assert.equal(readAssemblySettings({},8).roundLineLayout,'front');
});

test('round battery choices are the two rear mounts; wrong holders and unfinished pusher are blocked',()=>{
 const round={builderMode:'standard',parts:kitParts('round')};
 for(const id of ['battery-2x18650-longmount','battery-holder-9v-open'])assert.equal(getInstallationCompatibility(round,getComponent(id)).allowed,true,id);
 for(const id of ['battery-2x18650','battery-3aa','battery-4aa','battery-6aa','battery-8aa','servo-sg90']){
  const result=getInstallationCompatibility(round,getComponent(id));assert.equal(result.allowed,false,id);assert.ok(result.reason.length>20);
 }
 assert.deepEqual(getStandardCompatibilityIssues(round),[]);
 assert.deepEqual(getStandardCompatibilityIssues({builderMode:'standard',parts:defaultRobotParts()}),[]);
});

test('preset courses keep real props, an open marked ring and ordered invisible checkpoints',()=>{
 const lab=createFieldPresetV9('lab');assert.equal(lab.field.width,2.4);assert.equal(lab.objects.find(o=>o.type==='ball').radius,.035);assert.equal(lab.objects.find(o=>o.type==='can').height,.1152);
 const ring=createFieldPresetV9('kegelring');assert.equal(ring.field.diameter,1);assert.equal(ring.field.border,true);assert.equal(ring.field.width,3);assert.equal(ring.field.shape,'rectangle');assert.equal(ring.objects.filter(o=>o.type==='can').length,8);
 assert.equal(createFieldPresetV9('sumo'),null);
 const s=createFieldPresetV9('s-line');assert.deepEqual(s.objects.filter(o=>o.zoneType==='checkpoint').map(o=>o.sequence),[1,2,3,4]);assert.equal(s.program.pattern,'line');assert.deepEqual(s.lines[0].points[0],s.lines[0].points.at(-1));
});
