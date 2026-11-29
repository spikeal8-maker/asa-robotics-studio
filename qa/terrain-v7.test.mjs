import assert from 'node:assert/strict';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {resetSimulation,stepSimulation,getTerrainClearance} from '../src/physics.js';
import {getRobotGroundClearance} from '../src/robot-model.js';

const command={speed:.7,pattern:'straight',powered:true,lineSensorConnected:true};
const results=[];
const test=(name,fn)=>{fn();results.push(name);};
function project(layout='inset',height=.26){
  const state={robot:normalizeRobot({parts:defaultRobotParts(),placements:{},lineSensorLayout:layout}),sim:{},objects:[{id:'ramp',type:'ramp',x:0,z:0,width:.72,depth:1,height}],lines:[],field:{width:3,depth:3,start:{x:0,z:.8,yaw:0}},circuit:{}};
  resetSimulation(state);state.sim.running=true;return state;
}
test('actual default assembly climbs the 14.57 degree ramp without penetrating terrain',()=>{
  const s=project();let minimum=Infinity,peak=0;
  for(let i=0;i<900&&s.sim.z>-.35;i++){
    stepSimulation(s,1/120,command);minimum=Math.min(minimum,getTerrainClearance(s).clearance);peak=Math.max(peak,s.sim.y);
  }
  assert.ok(s.sim.z<-.35,`stopped at ${s.sim.z}: ${s.sim.status}`);
  assert.ok(peak>.20,`height ${peak}`);assert.ok(minimum>=-.00026,`penetration ${minimum}`);
});
test('a steeper 35 degree ramp stops a low component before mesh penetration',()=>{
  const s=project('inset',.7);let minimum=Infinity;
  for(let i=0;i<360;i++){stepSimulation(s,1/120,command);minimum=Math.min(minimum,getTerrainClearance(s).clearance);}
  assert.match(s.sim.status,/упирается в рельеф/);assert.ok(s.sim.z>.45);assert.ok(s.sim.y<.01);assert.ok(minimum>=-.00026);
});
test('the old front sensor row remains an explicit option with its reduced approach clearance',()=>{
  const s=project('narrow');for(let i=0;i<360;i++)stepSimulation(s,1/120,command);
  assert.match(s.sim.status,/Датчик линии упирается/);assert.ok(s.sim.z>.5);assert.equal(s.sim.y,0);
  const a=getRobotGroundClearance(s.robot),b=getRobotGroundClearance(project().robot);
  assert.ok(b.frontApproachDegrees>a.frontApproachDegrees+10);
});
test('an elevated KY033 does not see a line or run the line follower from 30 mm',()=>{
  const s=project();s.objects=[];s.field.start={x:0,z:0,yaw:0};
  s.robot.lineSensorCount=1;s.robot.placements.lineSensor={x:0,z:0,y:-.009,deck:'base',rotation:0};
  s.lines=[{points:[[0,-.4],[0,.4]],width:.02}];resetSimulation(s);s.sim.running=true;
  for(let i=0;i<30;i++)stepSimulation(s,1/120,{...command,pattern:'line'});
  assert.deepEqual(s.sim.lineSignals,[false]);assert.equal(s.sim.z,0);assert.match(s.sim.status,/вне рабочего расстояния/);
});
console.log(JSON.stringify({passed:results.length,checks:results},null,2));
