import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {createRobotModel,getRobotPusherPose} from '../src/robot-model.js';
import {normalizeFieldObject} from '../src/field-catalog-v9.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';

const checks=[],measurements={};
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
function test(name,fn){fn();checks.push(name);}
function near(a,b,e=1e-7){assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`);}
function project(servoLevel){
 const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel,servoAngle:0}),experiment=createPusherExperiment(robot);
 const state={robot,sim:{},field:experiment.field,objects:structuredClone(experiment.objects),lines:[],circuit:{}};resetSimulation(state);return{state,experiment};
}
function run(state,seconds){for(let i=0;i<Math.round(seconds*120);i++)stepSimulation(state,1/120,idle);}
function triangleDistanceToRobot(model,center){
 let minimum=Infinity;const box=new THREE.Box3(),nearest=new THREE.Vector3(),triangle=new THREE.Triangle(),v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
 model.group.updateMatrixWorld(true);
 model.group.traverse(mesh=>{
  if(!mesh.isMesh||mesh.userData.printedLabel||mesh.material?.transparent)return;
  box.setFromObject(mesh);if(box.clampPoint(center,nearest).distanceTo(center)>=minimum)return;
  const positions=mesh.geometry.attributes.position,index=mesh.geometry.index,count=index?.count||positions.count;
  for(let i=0;i<count;i+=3){
   for(let j=0;j<3;j++)v[j].fromBufferAttribute(positions,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld);
   triangle.set(...v);triangle.closestPointToPoint(center,nearest);minimum=Math.min(minimum,nearest.distanceTo(center));
  }
 });
 return minimum;
}
for(const level of ['lower','upper']){
 test(`${level}: fixed wooden support and actual 50 mm ball survive project normalization`,()=>{
  const {state:s,experiment}=project(level),[support,ball]=experiment.objects,pose=getRobotPusherPose(s.robot,90);
  assert.equal(s.robot.parts.chassis,'chassis-user-platform-wide');assert.equal(s.robot.parts.topPlate,'topPlate-user-wide-copy');
  assert.equal(support.locked,true);assert.equal(support.material,'wood');assert.equal(support.variantId,'block-wood');assert.ok(support.mass>0);
  assert.equal(ball.variantId,'ball-pool-50');assert.equal(ball.material,'plastic');near(ball.radius,.025);near(support.width,.03);near(support.depth,.03);near(ball.y+ball.radius,pose.arm.center.y);
  const restored=experiment.objects.map(o=>normalizeFieldObject(JSON.parse(JSON.stringify(o)),o.id,experiment.field));assert.equal(restored[0].locked,true);near(restored[1].radius,.025);near(restored[0].height,level==='lower'?.033:.067);
 });
 test(`${level}: ball initially clears actual installed robot triangles`,()=>{
  const {state:s,experiment}=project(level),ball=experiment.objects[1],model=createRobotModel(s.robot);model.update({robot:s.robot,sim:{servoAngle:0}},true);
  const clearance=triangleDistanceToRobot(model,new THREE.Vector3(ball.x,ball.y+ball.radius,ball.z))-ball.radius;
  assert.ok(clearance>.01,`${level}: actual mesh clearance ${clearance}`);measurements[level]={initialMeshClearance:clearance,pedestalHeight:experiment.pedestalHeight,ballDiameter:ball.radius*2};
 });
 for(const running of [false,true])test(`${level}: ${running?'running':'paused'} servo removes the ball while drive and pedestal remain stationary`,()=>{
  const {state:s,experiment}=project(level);s.sim.running=running;run(s,.5);const before=structuredClone(s.objects[1]);
  near(before.x,experiment.objects[1].x,.001);near(before.z,experiment.objects[1].z,.001);near(before.y,experiment.pedestalHeight,.001);
  s.robot.servoAngle=90;run(s,2);const displacement=Math.hypot(s.objects[1].x-before.x,s.objects[1].z-before.z);
  assert.ok(displacement>.025);assert.ok(s.objects[1].y<experiment.pedestalHeight-.01);near(s.sim.x,0);near(s.sim.z,0);
  for(const key of ['x','y','z'])near(s.objects[0][key],experiment.objects[0][key]);
  if(!running)near(s.sim.time,0);measurements[level][running?'runningDisplacement':'pausedDisplacement']=displacement;
 });
 test(`${level}: unpowered servo leaves the real ball and fixed support in place`,()=>{
  const {state:s,experiment}=project(level);s.robot.accessoryPowerOn=false;s.robot.servoAngle=90;s.sim.running=true;run(s,2.5);
  for(const key of ['x','z'])near(s.objects[1][key],experiment.objects[1][key],.001);near(s.objects[1].y,experiment.pedestalHeight,.001);near(s.sim.servoAngle,0);
 });
}
const files=['src/pusher-experiment-v6.js','src/physics.js','src/robot-model.js','src/field-catalog-v9.js','qa/pusher-v9.test.mjs'];
const sourceSha256=Object.fromEntries(files.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]));
const report={revision:9,passed:checks.length,checks,measurements,sourceSha256,scope:'Two-level author chassis, triangle clearance and Cannon simulation in pause/run modes; no physical robot test.',physicalDeviceTest:false};
writeFileSync('assets/validation/pusher-v9.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
