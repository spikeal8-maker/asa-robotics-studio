import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {getRobotPusherPose} from '../src/robot-model.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {resetCourse,updateCourse} from '../src/field-runtime-v9.js';
import {fieldObjectEdgeTargets,softSnapFieldPoint} from '../src/field-interaction-v10.js';
import {resetFieldExperience,stepFieldExperience,emitFieldExperienceEvent,FIELD_EXPERIENCE_LIMITS} from '../src/field-experience-v12.js';

const checks=[],measurements={};
const near=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
function test(name,fn){return nodeTest(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
function run(state,seconds,commands=idle,dt=1/120){for(let i=0;i<Math.round(seconds/dt);i++)stepSimulation(state,dt,commands);}
function authorRobot(servoLevel='upper'){return normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel,servoAngle:0});}
function stateWith(robot,objects=[],field={}){
 const state={robot,objects,field:{width:2,depth:2,border:true,start:{x:0,z:0,yaw:0},...field},sim:{},lines:[],view:{trail:true,sound:true,lineSensors:false},circuit:{}};
 resetSimulation(state);return state;
}
function thinWall(patch={}){return {id:'wall',type:'wall',x:.03,y:0,z:-.13,width:.16,depth:.012,height:.14,locked:true,material:'wood',mass:.09,...patch};}
function simpleRobot(){return {wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:1,placements:{sensor:{x:0,y:.12,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}}};}
function zone(id,kind,z,sequence=0,extra={}){return {id,type:'zone',zoneType:kind,x:0,z,y:0,width:.25,depth:.1,sequence,...extra};}

test('a fixed thin wall stalls the actual servo on both levels without moving the robot',()=>{
 measurements.fixedWall={};
 for(const level of ['lower','upper']){
  const wall=thinWall(),state=stateWith(authorRobot(level),[wall]);run(state,2);state.robot.servoAngle=180;run(state,2);
  assert.equal(state.sim.servoBlocked,true);assert.equal(state.sim.servoBlockedBy,'wall');assert.equal(state.sim.servoRequestedAngle,180);assert.ok(state.sim.servoAngle>10&&state.sim.servoAngle<90);
  const angle=state.sim.servoAngle,pose=getRobotPusherPose(state.robot,angle),half=pose.arm.halfExtents;
  const front=pose.arm.center.z-Math.abs(Math.sin(pose.yaw))*half.x-Math.abs(Math.cos(pose.yaw))*half.z;
  assert.ok(front>=wall.z+wall.depth/2-.000006,'the arm cannot creep through the wall face');
  run(state,8);near(state.sim.servoAngle,angle,1e-6);near(state.sim.x,0);near(state.sim.z,0);near(wall.z,-.13);
  assert.equal(state.sim.experienceEvents.filter(event=>event.type==='impact').length,1,'one contact must not buzz every physics step');
  state.robot.servoAngle=0;run(state,2);near(state.sim.servoAngle,0);assert.equal(state.sim.servoBlocked,false);
  measurements.fixedWall[level]={stoppedAngle:angle,frontFaceGap:front-(wall.z+wall.depth/2),blockedDurationSeconds:8};
 }
});

test('swept collision respects a rotated five-millimetre wall and frame rate',()=>{
 const angles=[];
 for(const dt of [1/120,1/30,.1,.25]){
  const state=stateWith(authorRobot(),[thinWall({depth:.005,rotation:Math.PI/6})]);state.robot.servoAngle=180;run(state,2,idle,dt);
  assert.equal(state.sim.servoBlocked,true);assert.ok(state.sim.servoAngle<90);angles.push(state.sim.servoAngle);
 }
 angles.forEach(angle=>near(angle,angles[0],1e-8));measurements.rotatedWallAngles=angles;
});

test('an unlocked wall receives the real arm impulse and tips after a long idle',()=>{
 const wall=thinWall({locked:false}),state=stateWith(authorRobot(),[wall]);run(state,4);const before=[wall.x,wall.z];state.robot.servoAngle=180;run(state,3);
 const travel=Math.hypot(wall.x-before[0],wall.z-before[1]);assert.ok(travel>.035);assert.ok(Math.hypot(wall.quaternion[0],wall.quaternion[2])>.25);
 near(state.sim.servoAngle,180);assert.equal(state.sim.servoBlocked,false);near(state.sim.x,0);near(state.sim.z,0);
 assert.ok(state.sim.experienceEvents.some(event=>event.type==='impact'&&event.objectId==='wall'));
 assert.ok(state.sim.experienceEvents.some(event=>event.type==='slide'&&event.objectId==='wall'));
 measurements.movableWall={travel,quaternion:wall.quaternion.slice()};
});

test('an unobstructed powered servo reaches its target and the unpowered servo stays still',()=>{
 const state=stateWith(authorRobot());state.robot.servoAngle=180;run(state,2,{...idle,powered:false});near(state.sim.servoAngle,0);
 run(state,2);near(state.sim.servoAngle,180);assert.equal(state.sim.servoBlocked,false);near(state.sim.x,0);near(state.sim.z,0);
});

test('the pusher is constrained by the actual field border, not only named props',()=>{
 const state=stateWith(authorRobot(),[],{width:.3,depth:.3,start:{x:0,z:-.02,yaw:0}});state.robot.servoAngle=90;run(state,2);
 assert.equal(state.sim.servoBlocked,true);assert.equal(state.sim.servoBlockedBy,'field-border');assert.ok(state.sim.servoAngle<90);near(state.sim.z,-.02);
});

test('a trace follows actual running motion and records one stop during a pause',()=>{
 const state=stateWith(simpleRobot(),[],{width:3,depth:3});state.sim.running=true;run(state,2,{...idle,speed:.35});
 const trace=state.sim.trace;assert.ok(trace.points.length>10);assert.ok(trace.points.every(point=>point.length===4&&point.every(Number.isFinite)));
 assert.ok(Math.abs(trace.points.at(-1)[2]-state.sim.z)<.009);near(trace.points.at(-1)[1],.002);
 state.sim.running=false;run(state,.5);assert.equal(trace.stops.length,1);near(trace.stops[0][2],state.sim.z,.001);
 run(state,1);assert.equal(trace.stops.length,1);const version=trace.version;resetSimulation(state);assert.equal(state.sim.trace.points.length,0);assert.equal(state.sim.trace.stops.length,0);assert.ok(state.sim.trace.version>version);
});

test('disabled trace stops sampling and re-enabling never bridges the unrecorded interval',()=>{
 const state=stateWith(simpleRobot(),[],{width:4,depth:4});state.sim.running=true;run(state,.5,{...idle,speed:.4});
 state.view.trail=false;const snapshot=JSON.stringify(state.sim.trace);run(state,1,{...idle,speed:.4});assert.equal(JSON.stringify(state.sim.trace),snapshot);
 state.view.trail=true;const resumedZ=state.sim.z;run(state,.5,{...idle,speed:.4});assert.ok(state.sim.trace.points.every(point=>point[2]<resumedZ+.003));
});

test('route points, stopped markers and event notifications stay bounded and reset together',()=>{
 const state={sim:{x:0,y:0,z:0,time:0},view:{trail:true}};resetFieldExperience(state);
 for(let i=0;i<2200;i++){state.sim.x+=.01;state.sim.time+=.02;stepFieldExperience(state,.02,{running:true});}
 assert.equal(state.sim.trace.points.length,FIELD_EXPERIENCE_LIMITS.points);
 for(let i=0;i<150;i++){state.sim.x+=.02;stepFieldExperience(state,.02,{running:true});stepFieldExperience(state,.25,{running:false});}
 assert.equal(state.sim.trace.stops.length,FIELD_EXPERIENCE_LIMITS.stops);
 for(let i=0;i<200;i++){stepFieldExperience(state,.1,{running:false});emitFieldExperienceEvent(state,'impact',{objectId:`prop-${i}`,strength:3});}
 assert.equal(state.sim.experienceEvents.length,FIELD_EXPERIENCE_LIMITS.events);assert.ok(state.sim.experienceEvents.every(event=>event.strength<=1));
 const id=state.sim.experienceEvents.at(-1).id;resetFieldExperience(state);assert.equal(state.sim.experienceEvents.length,0);assert.equal(state.sim.trace.points.length,0);
 assert.ok(emitFieldExperienceEvent(state,'finish').id>id);
});

test('contact sound events have per-pair and global throttles rather than frame-rate spam',()=>{
 const state={sim:{},view:{trail:false}};resetFieldExperience(state);
 for(let i=0;i<1000;i++)emitFieldExperienceEvent(state,'slide',{objectId:'can',interval:.28});assert.equal(state.sim.experienceEvents.length,1);
 stepFieldExperience(state,.2);assert.equal(emitFieldExperienceEvent(state,'slide',{objectId:'can',interval:.28}),null);
 stepFieldExperience(state,.1);assert.ok(emitFieldExperienceEvent(state,'slide',{objectId:'can',interval:.28}));
 assert.equal(emitFieldExperienceEvent(state,'impact',{objectId:'book'}),null);stepFieldExperience(state,.05);assert.ok(emitFieldExperienceEvent(state,'impact',{objectId:'book'}));
});

test('checkpoint-only courses finish on the last accepted entry, never on initial placement',()=>{
 const state={field:{checkpointOrder:true},sim:{x:0,z:.4,time:0},objects:[zone('start','start',.4),zone('one','checkpoint',0,1),zone('two','checkpoint',-.4,2)]};resetCourse(state);
 assert.equal(state.sim.course.finished,false);assert.equal(state.sim.course.events.filter(event=>event.type==='start').length,1);
 updateCourse(state,{x:0,z:.4},{x:0,z:-.6},1);assert.deepEqual(state.sim.course.passed,['one','two']);assert.equal(state.sim.course.finished,true);assert.equal(state.sim.course.completion,'last-checkpoint');
 updateCourse(state,{x:0,z:-.6},{x:0,z:.6},1);assert.equal(state.sim.course.events.filter(event=>event.type==='finish').length,1);assert.equal(state.sim.course.events.filter(event=>event.type==='start').length,1);
 const initiallyInside={field:{},sim:{x:0,z:0,time:0},objects:[zone('only','checkpoint',0,1)]};resetCourse(initiallyInside);updateCourse(initiallyInside,{x:0,z:0},{x:0,z:0},1);assert.equal(initiallyInside.sim.course.finished,false);
});

test('an explicit finish waits for checkpoint order and produces one completion',()=>{
 const state={field:{checkpointOrder:true},sim:{x:0,z:.6,time:0},objects:[zone('one','checkpoint',.3,1),zone('two','checkpoint',0,2),zone('finish','finish',-.4)]};resetCourse(state);
 updateCourse(state,{x:0,z:.2},{x:0,z:-.6},1);assert.equal(state.sim.course.finished,false);assert.ok(state.sim.course.events.some(event=>event.reason==='order'));assert.ok(state.sim.course.events.some(event=>event.reason==='checkpoints'));
 updateCourse(state,{x:0,z:.6},{x:0,z:.2},1);assert.deepEqual(state.sim.course.passed,['one']);
 updateCourse(state,{x:0,z:.2},{x:0,z:-.2},1);assert.deepEqual(state.sim.course.passed,['one','two']);assert.equal(state.sim.course.finished,false);
 updateCourse(state,{x:0,z:-.2},{x:0,z:-.6},1);assert.equal(state.sim.course.finished,true);assert.equal(state.sim.course.completion,'finish-zone');assert.equal(state.sim.course.events.filter(event=>event.type==='finish').length,1);
});

test('finish records the result and keeps driving for both values of the legacy stopAtFinish flag',()=>{
 for(const stopAtFinish of [true,false]){
  const state=stateWith(simpleRobot(),[zone('finish','finish',-.3)],{stopAtFinish,width:5,depth:5,border:false});state.sim.running=true;run(state,2,{...idle,speed:.6});
  assert.equal(state.sim.course.finished,true);assert.equal(state.sim.running,true);assert.equal(state.sim.experienceEvents.filter(event=>event.type==='finish').length,1);
  assert.ok(state.sim.z<-.35);assert.ok(state.sim.left>0);assert.ok(state.sim.right>0);
  const position=state.sim.z,finishTime=state.sim.course.finishTime;
  run(state,1,{...idle,speed:.6});assert.ok(state.sim.z<position-.1);assert.equal(state.sim.course.finishTime,finishTime);assert.equal(state.sim.experienceEvents.filter(event=>event.type==='finish').length,1);
 }
});

test('line sensor light descriptors reflect actual probes and disappear when disabled or disconnected',()=>{
 const state=stateWith(simpleRobot());state.view.lineSensors=true;state.lines=[{id:'line',points:[[-.2,0],[.2,0]],width:.02,color:'#101010'}];stepSimulation(state,0,idle);
 assert.equal(state.sim.lineSensorRays.length,1);const ray=state.sim.lineSensorRays[0];near(ray.origin[1],.008);near(ray.end[1],0);assert.equal(ray.readable,true);assert.equal(ray.signal,true);
 state.view.lineSensors=false;stepSimulation(state,0,idle);assert.equal(state.sim.lineSensorRays.length,0);
 state.view.lineSensors=true;stepSimulation(state,0,{...idle,lineSensorConnected:false});assert.equal(state.sim.lineSensorRays.length,0);assert.equal(state.sim.lineReflectance.length,0);
});

test('thin walls join flush at 0, 45 and 90 degrees using their actual oriented faces',()=>{
 for(const rotation of [0,Math.PI/4,Math.PI/2]){
  const fixed={id:'fixed',type:'wall',x:0,z:0,width:.01,depth:.3,height:.15,rotation},moving={...fixed,id:'moving'};
  const nx=Math.cos(rotation),nz=-Math.sin(rotation),tx=Math.sin(rotation),tz=Math.cos(rotation),point={x:nx*.014+tx*.071,z:nz*.014+tz*.071};
  const snapped=softSnapFieldPoint(point,{edgeTargets:fieldObjectEdgeTargets(moving,[fixed]),distance:.015});
  assert.equal(snapped.target,'object-edge');near(snapped.x*nx+snapped.z*nz,.01,1e-8);near(snapped.x*tx+snapped.z*tz,.071,1e-8);
 }
});

test('an object face closer than the grid wins, while free placement and Alt remain exact',()=>{
 const fixed={id:'fixed',type:'wall',x:-.004,z:0,width:.01,depth:.3,height:.15},moving={...fixed,id:'moving'},targets=fieldObjectEdgeTargets(moving,[fixed]);
 const snapped=softSnapFieldPoint({x:.005,z:0},{edgeTargets:targets});near(snapped.x,.006);assert.equal(snapped.target,'object-edge');
 const free={x:.073,z:.097};assert.deepEqual(softSnapFieldPoint(free,{edgeTargets:targets}),{...free,snapped:false,target:null});
 assert.deepEqual(softSnapFieldPoint({x:.005,z:0},{edgeTargets:targets,altKey:true}),{x:.005,z:0,snapped:false,target:null});
 const shortCap=softSnapFieldPoint({x:0,z:.304},{edgeTargets:fieldObjectEdgeTargets({...moving,x:0},[{...fixed,x:0}])});near(shortCap.z,.3);near(shortCap.x,0);
});

after(()=>{
 const sources=['src/physics.js','src/field-runtime-v9.js','src/field-interaction-v10.js','src/field-experience-v12.js','qa/physics-v12.test.mjs'];
 const report={revision:12,passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,measurements,physicalDeviceTest:false,
  scope:'Collision-constrained kinematic servo against fixed bodies; Cannon contacts for movable props; bounded route/events; checkpoint completion; oriented soft snapping. No motor torque, chassis recoil, suspension or acoustic calibration.',
  sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/physics-v12.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
