import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import * as THREE from 'three';
import {createManipulatorConfig,normalizeManipulator,getManipulatorPose,getManipulatorCollisionBoxes,stepManipulator,createManipulatorModel,MANIPULATOR_LIMITS,MANIPULATOR_PRESETS} from '../src/manipulator-v15.js';
import {normalizeProgramV14,templateArmProgramV15,templateProgramV14,templateProgramV16,resetProgramV14} from '../src/program-runtime-v14.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {normalizeRobot as normalizeCatalogRobot,getAssemblyIssues,kitParts} from '../src/catalog.js';
import {readAssemblySettings} from '../src/layout-settings-v6.js';
import {getRobotMechanics,getRobotMassProperties} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {customGeometryWarnings} from '../src/custom-parts-v8.js';
import {invalidateSimulation,resetSimulation} from '../src/physics.js';
const checks=[],failures=[];
function check(name,fn){test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){failures.push({name,error:error.message});throw error;}});}
const close=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
for(const kind of ['articulated','parallel']){
 check(`${kind}: links keep their actual lengths across a joint sweep`,()=>{
  const robot={manipulator:createManipulatorConfig(kind)};
  for(const shoulder of [0,25,50,75])for(const elbow of [-20,20,50,75]){
   robot.manipulator.angles=[20,shoulder,elbow,15];const p=getManipulatorPose(robot);
   close(p.base.distanceTo(p.elbow),.135);close(p.elbow.distanceTo(p.wrist),.147);
   close(p.toolMount.distanceTo(p.tcp),.066);assert.ok(p.tcp.toArray().every(Number.isFinite));
  }
 });
 check(`${kind}: every joint and gripper move at bounded rates`,()=>{
  const arm=createManipulatorConfig(kind),state={robot:{manipulator:arm},sim:{left:.5,right:.5,speed:.2}};
  arm.targets=kind==='parallel'?[25,25,10,30]:[25,25,45,10,35];arm.targetGripper=.1;
  for(let n=0;n<240;n++){const old=[...arm.angles];stepManipulator(state,1/120);arm.angles.forEach((angle,i)=>assert.ok(Math.abs(angle-old[i])<=arm.speed/120+1e-8));}
  arm.angles.forEach((angle,i)=>close(angle,arm.targets[i]));close(arm.gripper,.1);assert.equal(state.sim.speed,0);assert.equal(state.sim.left,0);assert.equal(state.sim.right,0);
 });
 check(`${kind}: rendered link solids match the collision boxes after movement`,()=>{
  const robot={manipulator:createManipulatorConfig(kind)},model=createManipulatorModel(robot);
  robot.manipulator.angles=kind==='parallel'?[35,30,15,40]:[35,30,50,15];model.update({robot,sim:{}});model.group.updateMatrixWorld(true);
  for(const box of getManipulatorCollisionBoxes(robot).filter(b=>b.id!=='arm-base')){
   const frame=model.group.getObjectByName(box.id);assert.ok(frame,box.id);box.center.forEach((c,i)=>close(frame.position.toArray()[i],c));
   const expected=new THREE.Quaternion().fromArray(box.quaternion);close(Math.abs(frame.quaternion.dot(expected)),1);
   // v16 housings contain bearings, chamfers and fasteners, rather than one
   // BoxGeometry. Measure their actual mesh vertices in the collision frame.
   const bounds=new THREE.Box3(),inverse=frame.matrixWorld.clone().invert();
   frame.traverse(mesh=>{if(!mesh.isMesh||mesh.userData.decorative)return;mesh.geometry.computeBoundingBox();bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));});
   const min=bounds.min.toArray(),max=bounds.max.toArray();box.size.forEach((size,i)=>{assert.ok(min[i]>=-size/2-1e-6&&max[i]<=size/2+1e-6,box.id+' mesh stays within its contact envelope');assert.ok(max[i]-min[i]>=size*.70,box.id+' contact envelope follows the visible solid');});
  }
  let triangles=0;model.group.traverse(n=>{if(n.isMesh)triangles+=(n.geometry.index?.count||n.geometry.attributes.position.count)/3;});assert.ok(triangles<20000,'complete mechanisms remain within the v16 mobile/field geometry budget');
 });
 check(`${kind}: serialization keeps current and target poses separately`,()=>{
  const a=createManipulatorConfig(kind);a.targets[0]=47;a.angles[0]=12;a.gripper=.3;a.targetGripper=.7;
  assert.deepEqual(normalizeManipulator(JSON.parse(JSON.stringify(a))),a);
 });
}
check('parallel wrist stays vertical while shoulder/elbow move; J4 rotates only yaw',()=>{
 const robot={manipulator:createManipulatorConfig('parallel')};
 for(const shoulder of [5,30,60])for(const elbow of [-30,10,45])for(const wrist of [-60,0,60]){
  robot.manipulator.angles=[35,shoulder,elbow,wrist];const p=getManipulatorPose(robot);close(p.axis.x,0);close(p.axis.y,-1);close(p.axis.z,0);
 }
});
check('moving below the mounting plane stops at last valid pose',()=>{
 const arm=createManipulatorConfig('articulated'),state={robot:{manipulator:arm},sim:{}};arm.targets=[0,85,85,0];
 for(let i=0;i<300;i++)stepManipulator(state,1/120);
 assert.equal(state.sim.armBlocked,true);assert.notDeepEqual(arm.angles,arm.targets);
 for(const box of getManipulatorCollisionBoxes(state.robot).filter(b=>b.id!=='arm-base')){
  const m=new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().fromArray(box.quaternion)).elements;
  const halfY=Math.abs(m[1])*box.size[0]/2+Math.abs(m[5])*box.size[1]/2+Math.abs(m[9])*box.size[2]/2;
  assert.ok(box.center[1]-halfY>=.002-1e-8);
 }
});
check('joint limits and malformed imported configuration are bounded',()=>{
 const a=normalizeManipulator({kind:'parallel',angles:[1000,-1000,1000,-1000],targets:[1000,-1000,1000,-1000],gripper:20,speed:1e5});
 a.angles.forEach((v,i)=>assert.ok(v>=MANIPULATOR_LIMITS[i][0]&&v<=MANIPULATOR_LIMITS[i][1]));assert.equal(a.gripper,1);assert.equal(a.speed,120);assert.equal(normalizeManipulator({kind:'unknown'}),null);
});

// Exercise the actual application lifecycle functions. Only drawing, history
// UI and notification side effects are replaced; configuration normalization,
// templates, program reset and physics reset are their production functions.
function applicationFixture(kind='articulated'){
 const source=readFileSync('src/main.js','utf8'),extract=name=>{const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name+' exists');const end=source.indexOf('\nfunction ',start+5);return source.slice(start,end<0?undefined:end);};
 const robot=robotPresetConfig('user');if(kind)robot.manipulator=createManipulatorConfig(kind);
 const state={robot,program:normalizeProgramV14({control:'simple',workspace:kind?templateArmProgramV15(robot):templateProgramV14('straight','simple',{speed:17})}),robotProgramBank:{},sim:{running:false,paused:false,time:0,x:0,y:0,z:0,yaw:0},field:{width:2,depth:2,start:{x:0,z:0,yaw:0}},objects:[],lines:[],circuit:{powered:true},view:{},layout:{programSecondaryAuto:true,previews:{program:['field','robot']}},tab:'program'};
 const noop=()=>{};let renders=0,resets=0;
 const context={...MAIN_DEPENDENCIES_V17,state,views:[],MANIPULATOR_PRESETS,normalizeManipulator,createManipulatorConfig,normalizeProgramV14,templateArmProgramV15,templateProgramV14,templateProgramV16,normalizeCatalogRobot,getAssemblyIssues,kitParts,readAssemblySettings,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,customGeometryWarnings,invalidateSimulation,resetProgramV14:s=>{resets++;resetProgramV14(s);},clone:structuredClone,clamp:(n,a,b)=>Math.max(a,Math.min(b,Number(n)||0)),checkpoint:noop,renderToolbar:noop,updateMetrics:noop,constructorUI:null,refreshViews:noop,renderInspector:noop,renderWorkspace:()=>{renders++;},markDirty:noop,toast:noop,mainView:null,selectedSlot:null,robotPane:null,pressed:new Set(),manual:{},fieldAudio:null,baselineObjects:[],window:{Robotics3D:{resetSimulation}}};
 vm.createContext(context);vm.runInContext(['normalizeRobot','adaptRearSupport','pause','stop','loadKit','play','reset'].map(extract).join('\n'),context);
 return {...context,get renders(){return renders;},get resets(){return resets;}};
}
const plain=value=>JSON.parse(JSON.stringify(value));

check('switching and reloading an arm clears old resume/start poses before play and reset',()=>{
 const app=applicationFixture('articulated'),s=app.state;s.sim.running=true;s.sim.time=3;s.robot.manipulator.targets=[30,60,20,40];s.sim.armStartPose=createManipulatorConfig('articulated');
 app.loadKit('arm-parallel');assert.equal(s.robot.manipulator.kind,'parallel');assert.equal(s.sim.paused,false);assert.equal(s.sim.time,0);assert.equal(s.sim.armResumeTargets,undefined);assert.equal(s.sim.armStartPose.kind,'parallel');
 const original=plain(s.robot.manipulator);app.play();assert.deepEqual(plain(s.robot.manipulator.targets),original.targets);s.robot.manipulator.angles[0]=41;s.sim.time=2;app.reset();assert.equal(s.robot.manipulator.kind,'parallel');assert.deepEqual(plain(s.robot.manipulator.angles),original.angles);
 const workspace=plain(s.program);s.sim.running=true;s.sim.time=4;s.robot.manipulator.targets[0]=55;s.sim.armStartPose.angles[0]=-24;
 app.loadKit('arm-parallel');assert.equal(s.sim.paused,false);assert.equal(s.sim.armResumeTargets,undefined);assert.equal(s.sim.time,0);assert.deepEqual(plain(s.program),workspace,'same-kind reload keeps the authored program');
 s.robot.manipulator.angles[0]=26;app.reset();assert.equal(s.robot.manipulator.angles[0],0,'same-kind Reset uses the newly loaded assembly pose');
});

check('program banks preserve mobile and both arms independently and update only an automatic secondary preview',()=>{
 const app=applicationFixture(null),s=app.state;s.program.cppCustom='void setup() {}\nvoid loop() { delay(17); }\n';const mobile=plain(s.program);
 app.loadKit('arm-articulated');s.program=normalizeProgramV14({...s.program,control:'arduino',workspace:templateArmProgramV15(s.robot),cppCustom:'void setup() {}\nvoid loop() { delay(23); }\n'});const articulated=plain(s.program);
 app.loadKit('arm-parallel');s.program=normalizeProgramV14({...s.program,control:'simple',workspace:templateArmProgramV15(s.robot),cppCustom:'void setup() {}\nvoid loop() { delay(31); }\n'});const parallel=plain(s.program);
 app.loadKit('user');assert.deepEqual(plain(s.program),mobile);assert.equal(s.layout.previews.program[1],'robot');
 app.loadKit('arm-articulated');assert.deepEqual(plain(s.program),articulated);assert.equal(s.layout.previews.program[1],'electronics');
 app.loadKit('arm-parallel');assert.deepEqual(plain(s.program),parallel);assert.equal(s.layout.previews.program[1],'robot');assert.ok(app.renders>=5,'the native editor is rebuilt when its program family changes');
 s.layout.programSecondaryAuto=false;s.layout.previews.program[1]='field';app.loadKit('arm-articulated');assert.equal(s.layout.previews.program[1],'field','explicit user choice wins over mode defaults');
 assert.deepEqual(plain(s.robotProgramBank.mobile),mobile);assert.deepEqual(plain(s.robotProgramBank['arm-parallel']),parallel);
});

check('pause holds all joints and gripper, play resumes targets, and stop freezes running or manual motion',()=>{
 const app=applicationFixture('articulated'),s=app.state;s.robot.manipulator.targets=[25,25,45,10,35];s.robot.manipulator.targetGripper=.1;s.sim.running=true;s.sim.time=3;
 const goal=plain(s.robot.manipulator.targets),pose=plain(s.robot.manipulator.angles),grip=s.robot.manipulator.gripper,resetCount=app.resets;
 app.pause();assert.equal(s.sim.paused,true);assert.deepEqual(plain(s.robot.manipulator.targets),pose);close(s.robot.manipulator.targetGripper,grip);
 for(let i=0;i<30;i++)stepManipulator(s,1/120);assert.deepEqual(plain(s.robot.manipulator.angles),pose);
 app.play();assert.equal(app.resets,resetCount,'resume does not restart the program');assert.deepEqual(plain(s.robot.manipulator.targets),goal);close(s.robot.manipulator.targetGripper,.1);
 for(let i=0;i<30;i++)stepManipulator(s,1/120);app.stop();assert.equal(s.sim.paused,false);assert.equal(s.sim.armResumeTargets,undefined);assert.deepEqual(plain(s.robot.manipulator.targets),plain(s.robot.manipulator.angles));close(s.robot.manipulator.targetGripper,s.robot.manipulator.gripper);
 s.robot.manipulator.targets[0]=55;s.robot.manipulator.targetGripper=.95;assert.equal(s.sim.running,false);app.stop();const held=plain(s.robot.manipulator.angles),heldGrip=s.robot.manipulator.gripper;
 for(let i=0;i<60;i++)stepManipulator(s,1/120);assert.deepEqual(plain(s.robot.manipulator.angles),held,'Stop also cancels a manual preview movement');close(s.robot.manipulator.gripper,heldGrip);
});
after(()=>{
 const sourceSha256=Object.fromEntries(['src/manipulator-v15.js','src/manipulator-ui-v15.js','src/main.js','qa/manipulator-v15.test.mjs'].map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]));
 writeFileSync('assets/validation/manipulator-v15.json',JSON.stringify({revision:15,passed:checks.length,failed:failures.length,checks,failures,sourceSha256,scope:'Four-axis parallel and five-axis serial forward kinematics, rendering/collision agreement, gripper opening, joint bounds, speed, mounting-plane constraints, actual main.js pause/stop/play/reset lifecycle, family program banks and automatic observer choice. Physical hardware and full grasp stability not tested.',physicalDeviceTest:false},null,2)+'\n');
});
