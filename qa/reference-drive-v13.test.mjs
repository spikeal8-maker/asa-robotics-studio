import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {resetSimulation,stepSimulation,getTerrainClearance} from '../src/physics.js';

const checks=[],measurements={};
function test(name,fn){return nodeTest(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
function drive(id,kit){
 const preset=createFieldPresetV9(id),state={...preset,robot:normalizeRobot({parts:kitParts(kit),placements:{}}),sim:{},circuit:{},view:{lineSensors:true,trail:false,sound:false}};
 // Geometry/course qualification retains its exact original ideal-drive oracle.
 state.robot.driveModel={mode:'ideal'};
 resetSimulation(state);assert.equal(state.sim.course.finished,false);assert.deepEqual(state.sim.course.passed,[]);state.sim.running=true;
 const commands={...preset.program,speed:preset.program.speed/100,powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
 const expected=state.objects.filter(object=>object.type==='zone'&&object.zoneType==='checkpoint').sort((a,b)=>a.sequence-b.sequence).map(object=>object.id);
 let peak=0,minClearance=Infinity,maxGap=0,maxPitch=0,stalled=0,unreadableFrames=0,travel=0,frames=0;
 for(;frames<Math.round(480*60)&&!state.sim.course.finished;frames++){
  const old=[state.sim.x,state.sim.z];stepSimulation(state,1/60,commands);
  const moved=Math.hypot(state.sim.x-old[0],state.sim.z-old[1]);assert.ok(moved<.008,'the robot must move continuously between frames');travel+=moved;
  stalled=moved<1e-9?stalled+1:0;if(stalled>180)break;
  peak=Math.max(peak,state.sim.y);maxPitch=Math.max(maxPitch,Math.abs(state.sim.pitch));
  if(state.sim.lineReflectance.some(value=>value===null))unreadableFrames++;
  for(const ray of state.sim.lineSensorRays)if(ray.readable)maxGap=Math.max(maxGap,ray.origin[1]-ray.end[1]);
  if(id==='modular-course')minClearance=Math.min(minClearance,getTerrainClearance(state).clearance);
 }
 const result={kit,chassis:state.robot.parts.chassis,time:state.sim.time,elapsed:state.sim.course.elapsed,frames,travel,finished:state.sim.course.finished,passed:state.sim.course.passed.slice(),events:state.sim.course.events.map(({id,type,time})=>({id,type,time})),peakHeight:peak,maximumPitchRadians:maxPitch,minimumLowComponentClearance:Number.isFinite(minClearance)?minClearance:null,maximumOpticalGap:maxGap,unreadableFrames,finalPose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw],status:state.sim.status};
 measurements[id]||={};measurements[id][kit]=result;
 assert.equal(state.sim.course.finished,true,`${id}/${kit}: ${state.sim.status} at ${state.sim.x}, ${state.sim.z}`);
 assert.deepEqual(state.sim.course.passed,expected);assert.equal(unreadableFrames,0,'actual TCRT5000 probes must remain within the configured 15 mm range');
 assert.ok(maxGap<=.015001);assert.equal(state.sim.running,true);assert.ok(Math.abs(state.sim.left)+Math.abs(state.sim.right)>0,'finish must not replace the drive commands');
 assert.equal(state.sim.course.events.filter(event=>event.type==='start').length,1);assert.equal(state.sim.course.events.filter(event=>event.type==='finish').length,1);assert.equal(state.sim.experienceEvents.filter(event=>event.type==='finish').length,1);
 const pose=[state.sim.x,state.sim.z],finishTime=state.sim.course.finishTime;stepSimulation(state,.1,commands);assert.ok(Math.hypot(state.sim.x-pose[0],state.sim.z-pose[1])>.0001,'the active drive must continue after the finish');assert.equal(state.sim.course.finishTime,finishTime);assert.equal(state.sim.experienceEvents.filter(event=>event.type==='finish').length,1);
 if(id==='s-line'){
  assert.equal(preset.field.width,3.8);assert.equal(preset.field.depth,2.4);assert.equal(preset.lines[0].width,.05);assert.ok(travel>11.5&&travel<13.5);assert.equal(peak,0);
 }else{
  assert.ok(peak>=.0119&&peak<=.0121,'the robot must physically climb the 12 mm deck');assert.ok(maxPitch>.025);assert.ok(minClearance>.007,'low components must stay above the ramp surface');assert.ok(travel>7);
 }
 return result;
}

for(const kit of ['default','round'])test(`the ${kit} robot completes the dimensioned S, four checkpoints and one finish`,()=>drive('s-line',kit));
for(const kit of ['default','round'])test(`the ${kit} robot completes the modular route, ramp, turns, arch and finish`,()=>drive('modular-course',kit));

after(()=>{
 const sources=['src/physics.js','src/reference-courses-v13.js','src/field-catalog-v9.js','qa/reference-drive-v13.test.mjs'];
 const report={revision:13,passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,measurements,physicalDeviceTest:false,
  scope:'Actual standard assemblies run with the existing vector-guided line demonstration, real support poses, component clearance, 15 mm optical range, ordered checkpoints and finish registration while the drive continues. This validates simulator traversability, not a hardware line algorithm, torque, traction or universal junction navigation. The v21 program-stop acceptance uses the real optical stripe in separate program-v21 scenarios.',
  sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/reference-drive-v13.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
