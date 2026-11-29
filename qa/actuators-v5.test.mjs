import assert from 'node:assert/strict';
import { normalizeRobot, defaultRobotParts } from '../src/catalog.js';
import { getRobotPusherPose } from '../src/robot-model.js';
import { resetSimulation, stepSimulation } from '../src/physics.js';

const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true};
function project(angle=0,objects=[]){
  const state={robot:normalizeRobot({parts:defaultRobotParts(),servoAngle:angle,powerSwitchOn:true,placements:{}}),sim:{},objects,field:{width:3,depth:3,start:{x:0,z:0,yaw:0}},lines:[],circuit:{}};
  resetSimulation(state);return state;
}
function run(state,seconds,commands=idle,fps=120){for(let i=0;i<Math.round(seconds*fps);i++)stepSimulation(state,1/fps,commands);}
const checks=[];
function test(name,fn){fn();checks.push(name);}

test('paused servo moves gradually without advancing the field',()=>{
  const state=project();state.robot.servoAngle=60;
  run(state,.25);
  assert.ok(Math.abs(state.sim.servoAngle-30)<1e-8);
  assert.equal(state.sim.time,0);assert.equal(state.sim.x,0);assert.equal(state.sim.z,0);
  run(state,1);assert.equal(state.sim.servoAngle,60);
});

test('power switch stops drive and holds the physical servo angle',()=>{
  const state=project();state.robot.powerSwitchOn=false;state.robot.servoAngle=60;state.sim.running=true;
  run(state,1,{...idle,speed:.7});
  assert.equal(state.sim.servoAngle,0);assert.equal(state.sim.x,0);assert.equal(state.sim.z,0);
  assert.equal(state.sim.left,0);assert.equal(state.sim.right,0);
  state.robot.powerSwitchOn=true;run(state,.5);
  assert.equal(state.sim.servoAngle,60);
});

test('actuator trajectory is stable at different frame rates',()=>{
  const angles=[30,60,144].map(fps=>{const state=project(-45);state.robot.servoAngle=45;state.sim.running=true;run(state,.5,idle,fps);return state.sim.servoAngle;});
  for(const angle of angles)assert.ok(Math.abs(angle-15)<1e-8,JSON.stringify(angles));
});

test('sweeping paddle pushes a dynamic can while the drive is stopped',()=>{
  const seed=project(-50),centre=getRobotPusherPose(seed.robot,0).bar.center;
  const original={id:'can',type:'can',x:centre.x,z:centre.z,y:0,radius:.012,height:.045,mass:.025};
  const state=project(-50,[structuredClone(original)]);state.robot.servoAngle=50;state.sim.running=true;
  run(state,1.1);
  const distance=Math.hypot(state.objects[0].x-original.x,state.objects[0].z-original.z);
  assert.ok(distance>.008,`paddle displacement ${distance}`);
  assert.equal(state.sim.x,0);assert.equal(state.sim.z,0);
  const control=project(-50,[structuredClone(original)]);control.robot.parts.servo=null;resetSimulation(control);control.sim.running=true;run(control,1.1);
  const passive=Math.hypot(control.objects[0].x-original.x,control.objects[0].z-original.z);
  assert.ok(passive<.003,`control displacement ${passive}`);
});

console.log(JSON.stringify({passed:checks.length,checks}));
