import assert from 'node:assert/strict';
import { normalizeRobot, defaultRobotParts } from '../src/catalog.js';
import { getRobotPusherPose, getRobotLineSensorPoints, getRobotRangeSensorPose } from '../src/robot-model.js';
import { resetSimulation, stepSimulation } from '../src/physics.js';
import { createPusherExperiment } from '../src/pusher-experiment-v6.js';

const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
function project(settings={},objects=[]){
  const state={robot:normalizeRobot({parts:defaultRobotParts(),placements:{},...settings}),sim:{},objects,field:{width:3,depth:3,start:{x:0,z:0,yaw:0}},lines:[],circuit:{}};
  resetSimulation(state);return state;
}
function run(state,seconds,commands=idle,fps=120){for(let i=0;i<Math.round(seconds*fps);i++)stepSimulation(state,1/fps,commands);}
const checks=[];
function test(name,fn){fn();checks.push(name);}

test('paused servo travels from 0 to 180 gradually without advancing the field',()=>{
  const s=project();s.robot.servoAngle=180;run(s,.25);
  assert.ok(Math.abs(s.sim.servoAngle-30)<1e-8);
  assert.equal(s.sim.time,0);assert.equal(s.sim.x,0);assert.equal(s.sim.z,0);
  run(s,2);assert.equal(s.sim.servoAngle,180);
  assert.equal(getRobotPusherPose(s.robot).bar,null);
});
test('the main switch stops drive and servo, accessory switch only holds servo',()=>{
  const s=project({powerSwitchOn:false});s.robot.servoAngle=90;s.sim.running=true;
  run(s,1,{...idle,speed:.7});assert.equal(s.sim.servoAngle,0);assert.equal(s.sim.z,0);
  s.robot.powerSwitchOn=true;s.robot.accessoryPowerOn=false;
  run(s,.5,{...idle,speed:.7});assert.equal(s.sim.servoAngle,0);assert.ok(s.sim.z<-.01);
  s.robot.accessoryPowerOn=true;run(s,.75);assert.equal(s.sim.servoAngle,90);
});
test('servo trajectory stays stable at 30, 60 and 144 fps',()=>{
  const results=[30,60,144].map(fps=>{const s=project({servoAngle:0});s.robot.servoAngle=180;s.sim.running=true;run(s,.5,idle,fps);return s.sim.servoAngle;});
  for(const angle of results)assert.ok(Math.abs(angle-60)<1e-8,JSON.stringify(results));
});
for(const servoLevel of ['lower','upper'])test(`${servoLevel} arm knocks a stable ball off its pedestal with stationary drive`,()=>{
  const s=project({servoLevel}),experiment=createPusherExperiment(s.robot);
  s.field=experiment.field;s.objects=structuredClone(experiment.objects);resetSimulation(s);s.sim.running=true;
  run(s,.4);const before={...s.objects[1]};
  assert.ok(Math.hypot(before.x-experiment.objects[1].x,before.z-experiment.objects[1].z)<.001,'ball must stay on its pedestal before actuation');
  s.robot.servoAngle=90;run(s,1.8);
  const displacement=Math.hypot(s.objects[1].x-before.x,s.objects[1].z-before.z);
  assert.ok(displacement>.025,`${servoLevel}: displacement ${displacement}`);
  assert.ok(s.objects[1].y<experiment.pedestalHeight-.01,`${servoLevel}: ball must leave pedestal`);
  assert.equal(s.sim.x,0);assert.equal(s.sim.z,0);
  const control=project({servoLevel,accessoryPowerOn:false},structuredClone(experiment.objects));control.sim.running=true;control.robot.servoAngle=90;run(control,2.2);
  assert.ok(Math.hypot(control.objects[1].x-before.x,control.objects[1].z-before.z)<.001,'unpowered control ball must not move');
});
for(const variant of [
  {base:'chassis-user-platform',top:'topPlate-user-copy',narrowX:-.0165,wideX:-.0565},
  {base:'chassis-user-platform-wide',top:'topPlate-user-wide-copy',narrowX:-.0215,wideX:-.0615}
])test(`${variant.base}: line reading follows narrow and wide optical positions`,()=>{
  const s=project({parts:{...defaultRobotParts(),chassis:variant.base,topPlate:variant.top,lineSensor:'lineSensor-tcrt5000'},lineSensorCount:2,lineSensorLayout:'narrow'});
  s.lines=[{points:[[variant.narrowX,-.13],[variant.narrowX,-.06]],width:.006}];stepSimulation(s,0,idle);
  assert.deepEqual(s.sim.lineSignals,[true,false]);
  s.robot.lineSensorLayout='wide';stepSimulation(s,0,idle);assert.deepEqual(s.sim.lineSignals,[false,false]);
  const points=getRobotLineSensorPoints(s.robot);assert.ok(Math.abs(points[0].x-variant.wideX)<1e-8);assert.ok(Math.abs(points[1].x+variant.wideX)<1e-8);
  s.lines=[{points:[[variant.wideX,-.10],[variant.wideX,-.05]],width:.006}];stepSimulation(s,0,idle);
  assert.deepEqual(s.sim.lineSignals,[true,false]);
});
test('range ray follows actual capsule faces above and below the upper plate',()=>{
  for(const servoLevel of ['lower','upper'])for(const sensor of ['sensor-hcsr04','sensor-ping3']){
    const s=project({servoLevel,parts:{...defaultRobotParts(),sensor}}),expected=getRobotRangeSensorPose(s.robot);
    stepSimulation(s,0,idle);
    for(const [i,k]of ['x','y','z'].entries())assert.ok(Math.abs(s.sim.sensorRay.origin[i]-expected.origin[k])<1e-9);
    assert.equal(s.sim.sensorRay.direction[2],-1);
  }
});
test('v7 inset pair reads two independent tracks at the real optical centres',()=>{
  const s=project({parts:{...defaultRobotParts(),lineSensor:'lineSensor-tcrt5000'},lineSensorCount:2,lineSensorLayout:'inset'});
  const optics=getRobotLineSensorPoints(s.robot);
  assert.ok(Math.abs(optics[0].x+.0215)<1e-8);
  assert.ok(Math.abs(optics[0].z+.0195)<1e-8);
  assert.ok(optics.every(p=>p.y>.004&&p.y<.006));
  s.lines=[{points:[[-.0215,-.045],[-.0215,-.015]],width:.006}];
  stepSimulation(s,0,idle);assert.deepEqual(s.sim.lineSignals,[true,false]);
  s.lines.push({points:[[.0215,-.045],[.0215,-.015]],width:.006});
  stepSimulation(s,0,idle);assert.deepEqual(s.sim.lineSignals,[true,true]);
});
console.log(JSON.stringify({passed:checks.length,checks},null,2));
