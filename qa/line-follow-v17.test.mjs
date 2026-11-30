import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {normalizeProgramV14,templateProgramV17,stepProgramV14} from '../src/program-runtime-v14.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {labProgramSettingsV21} from '../src/course-lab-v21.js';
import {programExampleWorkspaceV21} from '../src/program-examples-v21.js';

const files=['src/physics.js','src/drive-model-v17.js','src/program-runtime-v14.js','src/program-examples-v21.js','src/course-lab-v21.js','src/robot-model.js','src/robot-presets-v14.js','src/wheel-parts-v21.js','assets/wheel-v21/generated.js','src/line-sensor-v19.js','src/field-catalog-v9.js','src/field-zones-v17.js','src/field-runtime-v9.js','qa/line-follow-v17.test.mjs'];
const digest=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const testedSources=Object.fromEntries(files.map(path=>[path,digest(path)]));
const checks=[],measurements={};
function check(name,fn){test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
function project(preset,kit='default'){
 const lab=preset.field?.preset==='lab',robot=lab?robotPresetConfig(kit==='default'?'user':kit):normalizeRobot({parts:kitParts(kit)});
 const state={...preset,robot,sim:{},circuit:{}};
 if(lab){
  // Same supported assembly and visible lesson as explicit guided lab loading.
  // Other course fixtures deliberately keep their previous robot/program setup.
  assert.equal(robot.parts.lineSensor,'lineSensor-tcrt5000-analog');assert.equal(robot.lineSensorCount,2);assert.equal(robot.lineSensorLayout,'terrain');assert.equal(robot.roundLineLayout,'terrain');
  const settings=labProgramSettingsV21(robot);state.program=normalizeProgramV14({...settings,control:'simple',workspace:programExampleWorkspaceV21('line-stop',{robot,control:'simple',settings})});
 }else state.program=normalizeProgramV14({control:'simple',workspace:templateProgramV17('line','simple',preset.program)});
 resetSimulation(state);state.sim.running=true;return state;
}
// A straight physics fallback makes accidental use of the historical vector
// guide impossible: every wheel command must come from the visible block VM.
function commands(state){return {pattern:'straight',speed:0,powered:true,programStep:dt=>stepProgramV14(state,dt)};}

for(const id of ['lab','short-track'])check(`the default ${id} field completes from its actual analog blocks and realistic motors`,()=>{
 const preset=createFieldPresetV9(id),state=project(preset),cmd=commands(state),expected=state.objects.filter(o=>o.type==='zone'&&o.zoneType==='checkpoint').sort((a,b)=>a.sequence-b.sequence).map(o=>o.id);
 const started=performance.now();let travel=0,turnSteps=0,reverseSteps=0,largestStep=0,maximumHeight=0;
 for(let i=0;i<120*260&&!state.sim.course.finished;i++){
  const old=[state.sim.x,state.sim.z];stepSimulation(state,1/120,cmd);
  const moved=Math.hypot(state.sim.x-old[0],state.sim.z-old[1]);travel+=moved;largestStep=Math.max(largestStep,moved);maximumHeight=Math.max(maximumHeight,state.sim.y||0);
  if(state.sim.left!==state.sim.right)turnSteps++;if(state.sim.left<0||state.sim.right<0)reverseSteps++;
 }
 const result={kit:'default',requestedSpeed:preset.program.speed,mode:state.sim.motorTelemetry?.mode,elapsed:state.sim.time,travel,largestStep,maximumHeight,turnSteps,reverseSteps,course:structuredClone(state.sim.course),finalPose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw],runtimeError:state.sim.programRuntime.error,wallSeconds:(performance.now()-started)/1000,legacyVectorGuideUsed:false};
 measurements[id]=result;
 assert.equal(result.mode,'realistic');assert.equal(result.runtimeError,null);assert.equal(state.sim.course.finished,true);
 assert.deepEqual(state.sim.course.passed,expected);assert.equal(state.sim.running,true);assert.ok(Math.abs(state.sim.left)+Math.abs(state.sim.right)>.01,'finish crossing must retain the VM motor command');
 assert.equal(state.sim.course.events.filter(event=>event.type==='finish').length,1);assert.ok(turnSteps>100);assert.ok(largestStep<.003,'contact-free movement stays continuous');
 assert.ok(travel>(id==='lab'?5.6:13.5));assert.ok(travel<(id==='lab'?6.1:14.5));
 const finishTime=state.sim.course.finishTime,finishElapsed=state.sim.course.elapsed,finishEvents=structuredClone(state.sim.course.events.filter(event=>event.type==='finish'));
 let continuedTravel=0;const advance=()=>{const before=[state.sim.x,state.sim.z];stepSimulation(state,1/120,cmd);const moved=Math.hypot(state.sim.x-before[0],state.sim.z-before[1]);continuedTravel+=moved;assert.ok(moved<.003,'movement after crossing stays continuous');};
 for(let i=0;i<(id==='lab'?12:120);i++)advance();
 assert.equal(state.sim.running,true);assert.ok(Math.abs(state.sim.left)+Math.abs(state.sim.right)>.01);assert.ok(continuedTravel>.001,'the crossing must be followed by physical movement');assert.equal(state.sim.programRuntime.error,null);
 result.afterFinish={continuedTravel,running:state.sim.running,motors:[state.sim.left,state.sim.right],pose:[state.sim.x,state.sim.y,state.sim.z]};
 if(id==='lab'){
  assert.ok(Math.abs(maximumHeight-.03)<.002,'the real optical controller must cross the podium');
  result.authoredRouteLength=preset.lines.filter(mark=>mark.role!=='stop-stripe').reduce((total,line)=>total+line.points.slice(1).reduce((sum,point,i)=>sum+Math.hypot(point[0]-line.points[i][0],point[1]-line.points[i][1]),0),0);assert.ok(result.authoredRouteLength>6&&result.authoredRouteLength<6.2);
  for(let i=0;i<480&&!state.sim.programRuntime.done;i++)advance();
  assert.equal(state.sim.programRuntime.done,true,'the visible stripe lesson must complete independently of the finish zone');
  const stoppedAt=state.sim.time;for(let i=0;i<60;i++)advance();assert.equal(state.sim.left,0);assert.equal(state.sim.right,0);assert.ok(state.sim.course.inside.includes('lab-finish'));assert.ok(stoppedAt>finishTime);
  result.programStop={at:stoppedAt,done:state.sim.programRuntime.done,motors:[state.sim.left,state.sim.right],pose:[state.sim.x,state.sim.y,state.sim.z],insideFinish:true,travelAfterCrossing:continuedTravel};
 }
 assert.equal(state.sim.course.finishTime,finishTime);assert.equal(state.sim.course.elapsed,finishElapsed);assert.deepEqual(state.sim.course.events.filter(event=>event.type==='finish'),finishEvents);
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
 const changed=files.filter(path=>digest(path)!==testedSources[path]);checks.push({name:'focused source files remained unchanged during the run',passed:changed.length===0,...(changed.length?{changed}: {})});
 const report={revision:17,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,scope:'Visible block VM and numerical optical probes with deterministic realistic drive; v21 guided line-stop lesson for lab and unchanged legacy programs for other courses. No route geometry is supplied to the controller. VM completion is observed directly; application play/stop UI, hardware calibration and arbitrary junction navigation are outside this check.',physicalDeviceTest:false,sourceSha256:testedSources,sourceChangedDuringRun:changed};
 writeFileSync(new URL('../assets/validation/line-follow-v17.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 assert.deepEqual(changed,[],'Source changed during focused checks; rerun after the controller freezes inputs.');
});
