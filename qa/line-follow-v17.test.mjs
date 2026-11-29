import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {normalizeProgramV14,templateProgramV17,stepProgramV14} from '../src/program-runtime-v14.js';

const checks=[],measurements={};
function check(name,fn){test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
function project(preset,kit='default'){
 const state={...preset,robot:normalizeRobot({parts:kitParts(kit)}),sim:{},circuit:{}};
 state.program=normalizeProgramV14({control:'simple',workspace:templateProgramV17('line','simple',preset.program)});
 resetSimulation(state);state.sim.running=true;return state;
}
// A straight physics fallback makes accidental use of the historical vector
// guide impossible: every wheel command must come from the visible block VM.
function commands(state){return {pattern:'straight',speed:0,powered:true,programStep:dt=>stepProgramV14(state,dt)};}

for(const id of ['lab','short-track'])check(`the default ${id} field completes from its actual analog blocks and realistic motors`,()=>{
 const preset=createFieldPresetV9(id),state=project(preset),cmd=commands(state),expected=state.objects.filter(o=>o.type==='zone'&&o.zoneType==='checkpoint').sort((a,b)=>a.sequence-b.sequence).map(o=>o.id);
 const started=performance.now();let travel=0,turnSteps=0,reverseSteps=0,largestStep=0;
 for(let i=0;i<120*260&&!state.sim.course.finished;i++){
  const old=[state.sim.x,state.sim.z];stepSimulation(state,1/120,cmd);
  const moved=Math.hypot(state.sim.x-old[0],state.sim.z-old[1]);travel+=moved;largestStep=Math.max(largestStep,moved);
  if(state.sim.left!==state.sim.right)turnSteps++;if(state.sim.left<0||state.sim.right<0)reverseSteps++;
 }
 const result={kit:'default',requestedSpeed:preset.program.speed,mode:state.sim.motorTelemetry?.mode,elapsed:state.sim.time,travel,largestStep,turnSteps,reverseSteps,course:structuredClone(state.sim.course),finalPose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw],runtimeError:state.sim.programRuntime.error,wallSeconds:(performance.now()-started)/1000,legacyVectorGuideUsed:false};
 measurements[id]=result;
 assert.equal(result.mode,'realistic');assert.equal(result.runtimeError,null);assert.equal(state.sim.course.finished,true);
 assert.deepEqual(state.sim.course.passed,expected);assert.equal(state.sim.running,false);
 assert.equal(state.sim.course.events.filter(event=>event.type==='finish').length,1);assert.ok(turnSteps>100);assert.ok(largestStep<.003,'contact-free movement stays continuous');
 assert.ok(travel>(id==='lab'?3.6:13.5));assert.ok(travel<(id==='lab'?4.1:14.5));
});

check('the compact N20 assembly follows a circle using its own analog probes and drive characteristics',()=>{
 const radius=.4,points=Array.from({length:241},(_,i)=>{const a=i*Math.PI*2/240;return [radius*Math.cos(a),radius*Math.sin(a)];});
 const state=project({field:{width:2,depth:2,border:false,color:'#ffffff',start:{x:-radius,z:0,yaw:0}},objects:[],lines:[{id:'circle',points,width:.02,color:'#222222',closed:true}],program:{speed:30}},'round'),cmd=commands(state);
 let travel=0,minRadius=Infinity,maxRadius=0,corrections=0;
 for(let i=0;i<120*90;i++){const old=[state.sim.x,state.sim.z];stepSimulation(state,1/120,cmd);travel+=Math.hypot(state.sim.x-old[0],state.sim.z-old[1]);const current=Math.hypot(state.sim.x,state.sim.z);minRadius=Math.min(minRadius,current);maxRadius=Math.max(maxRadius,current);if(state.sim.left!==state.sim.right)corrections++;}
 measurements.compactCircle={elapsed:state.sim.time,travel,minRadius,maxRadius,corrections,mode:state.sim.motorTelemetry.mode,motor:state.robot.parts.motorLeft,runtimeError:state.sim.programRuntime.error,legacyVectorGuideUsed:false};
 assert.equal(state.robot.parts.motorLeft,'motor-n20');assert.equal(state.sim.programRuntime.error,null);assert.equal(state.sim.motorTelemetry.mode,'realistic');
 assert.ok(travel>.8,'the compact robot must make substantial progress');assert.ok(corrections>100,'its own probes must cause correction commands');assert.ok(minRadius>.385&&maxRadius<.415,`radial bounds ${minRadius}..${maxRadius}`);
});

after(()=>{
 const files=['src/physics.js','src/drive-model-v17.js','src/program-runtime-v14.js','src/field-catalog-v9.js','src/field-zones-v17.js','src/field-runtime-v9.js','qa/line-follow-v17.test.mjs'];
 const report={revision:17,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,scope:'Visible V17 block program, numerical optical probes, deterministic realistic drive; no route geometry supplied to the controller. These are simulator checks, not hardware calibration or a guarantee of arbitrary junction navigation.',physicalDeviceTest:false,sourceSha256:Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(new URL('../'+p,import.meta.url))).digest('hex')]))};
 writeFileSync(new URL('../assets/validation/line-follow-v17.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
