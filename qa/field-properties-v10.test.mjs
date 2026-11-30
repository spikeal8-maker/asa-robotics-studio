import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {FIELD_OBJECT_CATALOG,makeFieldObject,normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {fieldObjectDimensions,terrainSurfaceAt,createTerrainSampler} from '../src/field-geometry-v8.js';
import {canResizeFieldObject,applyFieldPropertyPatch,estimateFieldMass,rotateFieldObjectQuarter,getFieldObjectExtents,fieldSupportSurfaceAt,cupCollisionParts} from '../src/field-properties-v10.js';
import {isMovableFieldObject} from '../src/field-runtime-v9.js';
import {placeFieldObject,resetSimulation,stepSimulation,invalidateSimulation} from '../src/physics.js';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';

const checks=[],measurements={};
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,`${a} vs ${b}`);
const test=(name,fn)=>{fn();checks.push(name);};
const command={speed:.35,pattern:'straight',powered:true,motorLeft:true,motorRight:true,avoid:false};
// Collider/material/edit-lock comparisons preserve the same ideal commanded
// trajectory. V17 separately checks finite torque, inertia and motor mismatch.
function project(objects=[],realRobot=false){const s={robot:realRobot?normalizeRobot({parts:defaultRobotParts(),placements:{}}):{wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:1,placements:{sensor:{x:0,y:.12,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}}},sim:{},objects,field:{width:3,depth:3,border:false,start:{x:0,z:.4,yaw:0}},circuit:{},lines:[]};s.robot.driveModel={mode:'ideal'};resetSimulation(s,{preserveObjectPose:true});return s;}
function run(s,seconds,running=false){s.sim.running=running;for(let i=0;i<seconds*120;i++)stepSimulation(s,1/120,command);return s;}

test('physical variants keep fixed dimensions while primitive edits accept metre-sized structures',()=>{
 const block=makeFieldObject('block-wood','block');near(block.height,.12);near(block.width,.12);near(block.depth,.06);
 const edited=applyFieldPropertyPatch(block,{width:.9,depth:.064,height:.005},{snap:true});near(edited.width,.9);near(edited.depth,.06);near(edited.height,.01);
 for(const variant of ['book-ozhegov','brick-solid','can-330-empty','ball-pool-50','cup-inverted']){const o=makeFieldObject(variant,'test');assert.equal(canResizeFieldObject(o),false);assert.equal(applyFieldPropertyPatch(o,{height:.3,width:.3,radius:.15}).height,o.height);}
});
test('material edits change actual estimated mass and colour; printed PLA respects shell and infill',()=>{
 const o=makeFieldObject('block-wood','block');near(o.mass,.12*.06*.12*600);
 const aluminium=applyFieldPropertyPatch(o,{material:'aluminium'});near(aluminium.mass,.12*.06*.12*2700);assert.notEqual(aluminium.color,o.color);
 const low=applyFieldPropertyPatch(o,{material:'plastic',infillPercent:10}),high=applyFieldPropertyPatch(low,{infillPercent:100});assert.ok(low.mass>0&&low.mass<high.mass*.5);near(high.mass,.12*.06*.12*1240);
 const custom=applyFieldPropertyPatch(high,{mass:.123});near(custom.mass,.123);assert.equal(custom.massMode,'manual');near(applyFieldPropertyPatch(custom,{width:.2}).mass,.123);assert.ok(estimateFieldMass(custom).method.includes('вручную'));
 measurements.printedMass={infill10:low.mass,infill100:high.mass};
});
test('applying a complete transform twice keeps custom colour and manual mass',()=>{
 const original=makeFieldObject('block-wood','block',{color:'#ff0000',mass:.432,massMode:'manual'}),rotated=rotateFieldObjectQuarter(original,'x'),twice=applyFieldPropertyPatch(original,rotated);
 assert.equal(twice.color,'#ff0000');near(twice.mass,.432);assert.equal(twice.massMode,'manual');assert.deepEqual(twice.quaternion,rotated.quaternion);
});
test('an explicit catalogue variant replacement adopts physical dimensions without bypassing edit lock',()=>{
 const small=makeFieldObject('can-330-empty','can'),large=makeFieldObject('can-500-full','can');
 const replaced=applyFieldPropertyPatch(small,large,{replaceVariant:true});near(replaced.radius,.0662/2);near(replaced.height,.168);assert.equal(replaced.variantId,'can-500-full');near(replaced.mass,.517);
 const locked=applyFieldPropertyPatch({...small,editLocked:true},large,{replaceVariant:true});assert.equal(locked.variantId,small.variantId);near(locked.height,small.height);
});
test('editor locking prevents transforms and variant replacement independently from physical mobility',()=>{
 const ball=makeFieldObject('ball-pool-50','ball',{editLocked:true});const edit=applyFieldPropertyPatch(ball,{x:2,rotation:Math.PI,variantId:'book-a5',type:'book',color:'#ff6600',material:'rubber'});
 near(edit.x,0);near(edit.rotation,0);assert.equal(edit.variantId,ball.variantId);assert.equal(edit.type,'ball');assert.equal(isMovableFieldObject(edit),true);assert.notEqual(edit.material,ball.material);
 const wall=makeFieldObject('wall-board','wall');assert.equal(wall.editLocked,false);assert.equal(isMovableFieldObject(wall),false);assert.equal(applyFieldPropertyPatch(wall,{x:.2}).x,.2);
 for(const id of ['ramp-30','hill-30','platform-30','arch-garage','book-ozhegov'])assert.equal(isMovableFieldObject(makeFieldObject(id,id)),true,id);
});
test('a book rotated onto its edge seats by rotated geometry and survives JSON and reset',()=>{
 const original=makeFieldObject('book-ozhegov','book',{x:.7,z:0});let book=rotateFieldObjectQuarter(original,'x');const d=fieldObjectDimensions(book),e=getFieldObjectExtents(book);
 near(e.height,.205);near(book.y+d.height/2-e.y,0);near(fieldSupportSurfaceAt(book,.7,0).top,.205);
 const state=project([book]);placeFieldObject(state,book,.8,.1);assert.ok(Math.abs(book.quaternion[0])>.7);near(book.y+d.height/2-e.y,0);
 const restored=normalizeFieldObject(JSON.parse(JSON.stringify(book)),book.id,state.field);assert.deepEqual(restored.quaternion,book.quaternion);
 state.objects=[restored];resetSimulation(state,{preserveObjectPose:true});run(state,1);near(restored.y+d.height/2-getFieldObjectExtents(restored).y,0,.003);
});
test('rotating and moving fixed terrain keeps the same physical roof and live support sampler',()=>{
 let ramp=makeFieldObject('ramp-30','ramp',{locked:true,x:.6,z:0});ramp=rotateFieldObjectQuarter(ramp,'y');const sampler=createTerrainSampler([ramp]);
 near(terrainSurfaceAt(ramp,.6,0).top,.015);near(sampler(.6,0),.015);near(sampler(.74,0),.001,.00001);
 ramp.x=1;near(sampler(.6,0),0);near(sampler(1,0),.015);
 const flipped=rotateFieldObjectQuarter(makeFieldObject('platform-30','platform',{locked:true,x:.7}),'z');near(getFieldObjectExtents(flipped).height,.3);near(terrainSurfaceAt(flipped,.7,0).top,.3);
});
test('a taller default block is detected by the actual author range sensor',()=>{
 const block=makeFieldObject('block-wood','block',{x:0,z:-.1});const s=project([block],true);stepSimulation(s,0,command);assert.equal(s.sim.sensorRay.hitObjectId,'block');assert.ok(s.sim.distance<.7);measurements.authorBlockRange=s.sim.distance;
});
test('actual author drive pushes movable blocks and books while a fixed wall stays put',()=>{
 const out={};for(const variant of ['block-wood','book-ozhegov']){const prop=makeFieldObject(variant,'prop',{x:0,z:0});const s=project([prop],true);run(s,4,true);assert.ok(prop.z<-.1,`${variant}: ${prop.z}`);out[variant]={propZ:prop.z,robotZ:s.sim.z};}
 const wall=makeFieldObject('wall-board','wall',{x:0,z:0});const s=project([wall],true);run(s,4,true);near(wall.z,0);assert.ok(s.sim.z>.1);measurements.push=out;
});
test('editor lock does not change a moving prop physical trajectory',()=>{
 const results=[];for(const editLocked of [false,true]){const block=makeFieldObject('block-wood','prop',{x:0,z:0,editLocked});const s=project([block],true);run(s,2.5,true);results.push([block.x,block.y,block.z,s.sim.z]);}
 results[0].forEach((n,i)=>near(n,results[1][i],1e-9));
});
test('a movable ramp is pushed from its high end without a stale terrain sampler holding the robot',()=>{
 const ramp=makeFieldObject('ramp-30','ramp',{rotation:Math.PI,locked:false});const s=project([ramp],true);s.field.start.z=.6;resetSimulation(s,{preserveObjectPose:true});run(s,6,true);
 assert.ok(ramp.z<-.3);assert.ok(s.sim.z<-.1);measurements.push.ramp={propZ:ramp.z,robotZ:s.sim.z};
});
test('inverted cup has a real recessed foot and supports a ball through its compound collider',()=>{
 const cup=makeFieldObject('cup-inverted','cup',{x:.6,z:0,locked:true}),ball=makeFieldObject('ball-pool-50','ball',{x:.585,z:0});
 assert.ok(cupCollisionParts(cup).length>60);near(fieldSupportSurfaceAt(cup,.585,0).top,.052);near(fieldSupportSurfaceAt(cup,.61,0).top,.055);
 const s=project([cup,ball]);placeFieldObject(s,ball,.585,0);near(ball.y,.052);invalidateSimulation(s);run(s,3);
 near(ball.y,.052,.0015);assert.ok(Math.hypot(ball.x-.585,ball.z)<.008);measurements.cupBall={x:ball.x,y:ball.y,z:ball.z};
});
test('new default teaching field includes visible line/start/checkpoint and fixed assembled relief',()=>{
 const preset=createFieldPresetV9('lab');assert.ok(preset.lines.length);assert.ok(preset.objects.some(o=>o.zoneType==='start'));assert.ok(preset.objects.some(o=>o.zoneType==='checkpoint'));assert.ok(preset.objects.filter(o=>['ramp','platform'].includes(o.type)).every(o=>o.locked===true));
 for(const spec of FIELD_OBJECT_CATALOG){const o=makeFieldObject(spec,spec.id);const restored=normalizeFieldObject(JSON.parse(JSON.stringify(o)),o.id,{});near(restored.mass,o.mass);assert.equal(restored.editLocked,o.editLocked);assert.equal(restored.massMode,o.massMode);}
});

const sources=['src/field-catalog-v9.js','src/field-properties-v10.js','src/field-runtime-v9.js','src/field-geometry-v8.js','src/physics.js','qa/field-properties-v10.test.mjs'];
const report={revision:10,passed:checks.length,checks,measurements,physicalDeviceTest:false,driveModel:'ideal',sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
writeFileSync(new URL('../assets/validation/field-properties-v10.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
