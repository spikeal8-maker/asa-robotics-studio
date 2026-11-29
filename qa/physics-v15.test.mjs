import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as CANNON from 'cannon-es';
import {normalizeRobot,defaultRobotParts,kitParts} from '../src/catalog.js';
import {normalizeManipulator,getManipulatorCollisionBoxes} from '../src/manipulator-v15.js';
import {getRobotContactGeometry} from '../src/robot-contact-v15.js';
import {createTrackSurfaceSamplerV15} from '../src/track-surface-v15.js';
import {modularRampCourse} from '../src/field-geometry-v8.js';
import {createFieldDocument,parseFieldDocument} from '../src/field-library-v12.js';
import {resetSimulation,stepSimulation,invalidateSimulation,placeRobotOnSurface,beginRobotDrag,endRobotDrag,getTerrainClearance} from '../src/physics.js';

const checks=[],measurements={};
const test=(name,fn)=>{fn();checks.push(name);};
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} versus ${b}`);
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true};
const drive={...idle,speed:.5};
function project(objects=[],kind='author',field={}){
 const robot=normalizeRobot({parts:kind==='round'?kitParts('round'):defaultRobotParts(),placements:{}});
 const state={robot,sim:{},objects:structuredClone(objects),lines:[],field:{width:3,depth:3,border:false,start:{x:0,z:.7,yaw:0},...field},circuit:{}};
 resetSimulation(state);return state;
}
function run(s,seconds,commands=idle,observe=()=>{},fps=120){for(let i=0;i<Math.round(seconds*fps);i++){stepSimulation(s,1/fps,commands);observe(s,i);}}
function floorClearance(state){
 const geometry=getRobotContactGeometry(state.robot),q=new CANNON.Quaternion();q.setFromEuler(state.sim.pitch,state.sim.yaw,state.sim.roll,'YXZ');let min=Infinity;
 for(const part of geometry.parts){
  const center=q.vmult(new CANNON.Vec3(...part.center));let half;
  if(part.kind==='sphere')half=part.radius;
  else if(part.kind==='wheel'){const axis=q.vmult(new CANNON.Vec3(Math.cos(part.yaw||0),0,-Math.sin(part.yaw||0)));half=Math.abs(axis.y)*part.width/2+Math.sqrt(Math.max(0,1-axis.y**2))*part.radius;}
  else{const axes=[new CANNON.Vec3(1,0,0),new CANNON.Vec3(0,1,0),new CANNON.Vec3(0,0,1)];half=axes.reduce((sum,a,i)=>sum+Math.abs(q.vmult(a).y)*part.size[i]/2,0);}
  min=Math.min(min,state.sim.y+center.y-half);
 }
 return min;
}

test('robot collider keeps real wheel axes, rear support and separate upper components',()=>{
 for(const kind of ['author','round']){
  const s=project([],kind),g=getRobotContactGeometry(s.robot);
  for(const slot of ['chassis','topPlate','controller','driver','battery','wheelLeft','wheelRight','caster'])assert.ok(g.parts.some(p=>p.slot===slot),`${kind}: ${slot}`);
  assert.ok(g.mass>.2&&g.mass<1.5);assert.ok(g.parts.length<25,'CAD triangles are not used as collision triangles');
  const wheels=g.parts.filter(p=>p.kind==='wheel');assert.equal(wheels.length,2);near(wheels[0].center[1],wheels[0].radius);near(wheels[1].center[1],wheels[1].radius);
 }
});
test('servo case collider follows its real upper or lower mounting deck independently from the arm',()=>{
 const lower=project().robot,upper={...lower,servoLevel:'upper'},a=getRobotContactGeometry(lower).parts.find(p=>p.slot==='servo-case'),b=getRobotContactGeometry(upper).parts.find(p=>p.slot==='servo-case');
 assert.ok(a&&b);near(b.center[1]-a.center[1],.034);near(a.center[0],b.center[0]);near(a.center[2],b.center[2]);
 assert.ok(a.size[2]<.04,'moving arm must not remain in the static case collider');
});
test('both standards remain on a 30 cm podium during pause, release and reset',()=>{
 measurements.podium={};for(const kind of ['author','round']){
  const s=project([{id:'podium',type:'platform',x:0,z:0,width:.3,depth:.3,height:.3,locked:true}],kind);
  beginRobotDrag(s);placeRobotOnSurface(s,0,0,0,{drag:true});run(s,.6);endRobotDrag(s);run(s,1);
  near(s.sim.y,.3);near(s.sim.pitch,0);near(s.sim.roll,0);assert.equal(s.sim.grounded,true);
  s.field.start={x:s.sim.x,y:s.sim.y,z:s.sim.z,yaw:s.sim.yaw,pitch:s.sim.pitch,roll:s.sim.roll};resetSimulation(s);near(s.sim.y,.3);
  assert.ok(getTerrainClearance(s).clearance>=-.00026);measurements.podium[kind]={height:s.sim.y,clearance:getTerrainClearance(s).clearance};
 }
});
test('placed ramp starts preserve support and can drive down to the field',()=>{
 measurements.rampStarts={};for(const kind of ['author','round']){
  const s=project(modularRampCourse(),kind);placeRobotOnSurface(s,0,.30,Math.PI);const height=s.sim.y;
  assert.ok(height>.008&&height<.025);assert.ok(s.sim.pitch<-.05);run(s,.3);near(s.sim.y,height);
  s.sim.running=true;let clearance=Infinity;run(s,4,drive,()=>{clearance=Math.min(clearance,getTerrainClearance(s).clearance);});
  assert.ok(s.sim.z>.5,s.sim.status);near(s.sim.y,0);assert.ok(clearance>=-.00026);measurements.rampStarts[kind]={initialHeight:height,endZ:s.sim.z,minimumClearance:clearance};
 }
});
test('raised support placement is explicit; the lower passage remains available',()=>{
 const s=project([{id:'bridge',type:'platform',x:0,z:0,y:.2,width:.5,depth:.5,height:.03,locked:true}]);
 placeRobotOnSurface(s,0,0,0);near(s.sim.y,.23);s.field.start={x:0,z:0,y:.23,yaw:0};resetSimulation(s);near(s.sim.y,.23);
 placeRobotOnSurface(s,0,0,0,{referenceY:0});near(s.sim.y,0);run(s,.2);near(s.sim.y,0);
});
test('portable field export and import preserve an elevated start and its inclination',()=>{
 const s=project([{id:'platform',type:'platform',x:0,z:0,y:.18,width:.3,depth:.3,height:.12,locked:true}]);placeRobotOnSurface(s,0,0,.25);
 s.field.start={x:s.sim.x,y:s.sim.y,z:s.sim.z,yaw:s.sim.yaw,pitch:s.sim.pitch,roll:s.sim.roll};
 const saved=createFieldDocument(s,{name:'Старт на подиуме'}),loaded=parseFieldDocument(JSON.stringify(saved));near(loaded.field.start.y,.3);near(loaded.field.start.yaw,.25);near(loaded.field.start.pitch,0);near(loaded.field.start.roll,0);
 const restored={...s,field:loaded.field,objects:loaded.objects,lines:loaded.lines,sim:{}};resetSimulation(restored);near(restored.sim.y,.3);run(restored,.3);near(restored.sim.y,.3);
});
test('removing a support in pause produces gradual gravity and a solid landing',()=>{
 const s=project([{id:'platform',type:'platform',x:0,z:0,width:.3,depth:.3,height:.3,locked:true}]);placeRobotOnSurface(s,0,0,0);
 s.objects=[];invalidateSimulation(s);let airborne=false,min=Infinity,maxStep=0,previous=s.sim.y;
 run(s,2,idle,()=>{airborne||=!s.sim.grounded;maxStep=Math.max(maxStep,Math.abs(s.sim.y-previous));previous=s.sim.y;min=Math.min(min,floorClearance(s));});
 assert.ok(airborne);assert.ok(maxStep<.025,`single vertical step ${maxStep}`);assert.ok(min>-.004,`floor penetration ${min}`);assert.equal(s.sim.grounded,true);assert.ok(floorClearance(s)>-.0015);
 measurements.passiveDrop={maximumVerticalStep:maxStep,minimumColliderClearance:min,finalClearance:floorClearance(s),height:s.sim.y};
});
test('real robots drive off an unguarded 30 cm ledge, fall and can overturn',()=>{
 measurements.ledge={};for(const kind of ['author','round']){
  const s=project([{id:'platform',type:'platform',x:0,z:0,width:.3,depth:.3,height:.3,locked:true}],kind);placeRobotOnSurface(s,0,0,0);s.sim.running=true;
  let airborne=false,tilt=0,min=Infinity;run(s,4,drive,()=>{airborne||=!s.sim.grounded;tilt=Math.max(tilt,Math.abs(s.sim.pitch),Math.abs(s.sim.roll));min=Math.min(min,floorClearance(s));});
  assert.ok(airborne,`${kind} never leaves support`);assert.ok(s.sim.z<-.2,`${kind} remains stuck at ${s.sim.z}`);assert.ok(tilt>.3);assert.ok(s.sim.y<.16);assert.ok(min>-.005,`penetration ${min}`);assert.equal(s.sim.grounded,true);
  measurements.ledge[kind]={endZ:s.sim.z,endY:s.sim.y,maximumTilt:tilt,minimumColliderClearance:min,fallen:s.sim.fallen};
 }
});
test('dragging either robot sideways pushes differently sized balls and a can without launching the can',()=>{
 measurements.sidePush=[];for(const kind of ['author','round'])for(const variant of [{type:'ball',radius:.02,mass:.0027,material:'plastic'},{type:'ball',radius:.0335,mass:.057,material:'felt'},{type:'ball',radius:.11,mass:.43,material:'rubber'},{type:'can',radius:.033,mass:.02,material:'aluminium'}]){
  const s=project([{id:'target',x:.28,z:0,height:.115,...variant}],kind);placeRobotOnSurface(s,0,0,0);beginRobotDrag(s);let peak=0;
  for(let i=0;i<120;i++){placeRobotOnSurface(s,.4*i/120,0,0,{drag:true});stepSimulation(s,1/120,idle);peak=Math.max(peak,s.objects[0].y);}
  endRobotDrag(s);run(s,.5);const object=s.objects[0];assert.ok(object.x>.42,`${kind}/${variant.type}/${variant.radius}: ${object.x}`);assert.ok([object.x,object.y,object.z,...object.quaternion].every(Number.isFinite));
  if(variant.type==='can')assert.ok(peak<.015,`can launched ${peak}`);measurements.sidePush.push({kind,type:variant.type,radius:variant.radius,displacement:object.x-.28,peakBottom:peak});
 }
});
test('a rolling ball can return and collide with a stationary robot side',()=>{
 const s=project([{id:'ball',type:'ball',x:.3,z:0,radius:.0335,mass:.057,material:'rubber'}]);placeRobotOnSurface(s,0,0,0);s.objects[0].vx=-.8;invalidateSimulation(s);
 let rebound=false,min=Infinity;run(s,1,idle,()=>{const ball=s.objects[0];min=Math.min(min,ball.x);rebound||=ball.vx>.05;});assert.ok(rebound);assert.ok(min>.07,`sphere crossed the body ${min}`);measurements.returnBall={closestX:min,endX:s.objects[0].x};
});
test('a quick released drag finishes at the pointer target through contacts before a program starts',()=>{
 const s=project([{id:'ball',type:'ball',x:.28,z:0,radius:.0335,mass:.057,material:'rubber'}]);placeRobotOnSurface(s,0,0,0);
 beginRobotDrag(s);placeRobotOnSurface(s,.45,0,0,{drag:true});const target=endRobotDrag(s);near(target.x,.45);s.field.start={...target};s.sim.running=true;let firstProgramPose=null;
 run(s,1,{...idle,programStep:()=>{firstProgramPose??={x:s.sim.x,z:s.sim.z};return {left:0,right:0};}});
 near(s.sim.x,.45);near(firstProgramPose.x,.45);assert.ok(s.objects[0].x>.48,`fast sweep missed sphere ${s.objects[0].x}`);assert.ok(s.sim.time<.9,'program clock must wait for placement');
});
test('a can dropped on the upper assembly hits real components instead of passing through the robot',()=>{
 const s=project([{id:'can',type:'can',x:0,z:.01,y:.4,radius:.033,height:.115,mass:.02,material:'aluminium',editLocked:true}]);placeRobotOnSurface(s,0,0,0);let min=Infinity,rebound=false;
 run(s,2,idle,()=>{const can=s.objects[0];min=Math.min(min,can.y);rebound||=can.vy>.1;});assert.ok(min>.07,`can passed below upper assembly ${min}`);assert.ok(s.objects[0].y>.075);assert.ok(rebound);measurements.fallingCan={minimumBottom:min,finalBottom:s.objects[0].y,rebound};
});
test('stationary articulated and parallel arms move joints in pause and run without driving the base',()=>{
 measurements.manipulators={};for(const kind of ['articulated','parallel']){
  const s=project([]);s.robot.manipulator=normalizeManipulator({kind});resetSimulation(s);placeRobotOnSurface(s,.2,.1,.3);const base={x:s.sim.x,y:s.sim.y,z:s.sim.z,yaw:s.sim.yaw};
  const before=getManipulatorCollisionBoxes(s.robot).find(b=>b.id==='arm-tool').center;s.robot.manipulator.targets[0]=40;run(s,.5);
  assert.ok(s.robot.manipulator.angles[0]>20);s.sim.running=true;run(s,.5,{...drive,programStep:()=>({left:1,right:-1})});
  for(const key of Object.keys(base))near(s.sim[key],base[key]);near(s.sim.left,0);near(s.sim.right,0);
  const after=getManipulatorCollisionBoxes(s.robot).find(b=>b.id==='arm-tool').center;assert.ok(Math.hypot(...after.map((v,i)=>v-before[i]))>.05);measurements.manipulators[kind]={angles:s.robot.manipulator.angles,base};
 }
});
test('ground ink does not rise onto a ramp placed on an arch roof',()=>{
 const objects=[{id:'arch',type:'arch',x:0,z:0,width:.3,depth:.3,height:.18,locked:true},{id:'raised-ramp',type:'ramp',x:0,z:0,y:.18,width:.3,depth:.3,height:.03,locked:true}];
 const sample=createTrackSurfaceSamplerV15(objects);near(sample(0,0),0);near(createTrackSurfaceSamplerV15([{...objects[1],y:0}])(0,0),.015);
 const s=project(objects,'author',{start:{x:0,z:0,yaw:0}});s.robot.lineSensorCount=1;s.lines=[{points:[[0,-.3],[0,.3]],width:.03}];stepSimulation(s,0,idle);assert.deepEqual(s.sim.lineSignals,[true]);
 placeRobotOnSurface(s,0,0,0);stepSimulation(s,0,idle);assert.deepEqual(s.sim.lineSignals,[false]);
});
const sources=['src/physics.js','src/robot-contact-v15.js','src/track-surface-v15.js','src/manipulator-v15.js','src/field-library-v12.js','qa/physics-v15.test.mjs'];
const report={revision:15,passed:checks.length,failed:0,checks,failures:[],measurements,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')])),physicalDeviceTest:false,model:'Measured primitive compound contacts, fixed 120 Hz drive/support integration, rigid-body falling; no motor torque or electrical certification'};
writeFileSync(new URL('../assets/validation/physics-v15.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
