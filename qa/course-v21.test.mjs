import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createFieldPresetV9,makeFieldObject,FIELD_PRESETS} from '../src/field-catalog-v9.js';
import {createInkSurfaceSamplerV19} from '../src/field-surfaces-v19.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {resetCourse,updateCourse,fieldZoneContainsPoint} from '../src/field-runtime-v9.js';
import {observeCourseMotionV21,recordCourseStopV21,courseResultSnapshotV21,courseResultsMarkupV21,updateCourseResultsV21} from '../src/course-results-v21.js';
import {createFieldDocument,parseFieldDocument} from '../src/field-library-v12.js';

const checks=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function project(stopAtFinish=true){const state={robot:robotPresetConfig('user'),field:{width:4,depth:4,border:false,color:'#ffffff',start:{x:0,z:.7,yaw:0},stopAtFinish},objects:[makeFieldObject('zone-finish','finish',{x:0,z:.3,inkEnabled:false})],lines:[],sim:{},circuit:{}};state.robot.driveModel={mode:'ideal'};resetSimulation(state);return state;}

check('legacy automatic-finish flags never stop the real drive or freeze the simulation clock',()=>{
  measurements.finish=[];
  for(const value of [true,false]){
    const state=project(value);state.sim.running=true;
    for(let i=0;i<240;i++)stepSimulation(state,1/60,{powered:true,programDrive:{left:.4,right:.4}});
    assert.equal(state.sim.course.finished,true);assert.equal(state.sim.running,true);assert.ok(state.sim.z<.15);assert.ok(state.sim.time>state.sim.course.finishTime+1);
    assert.equal(state.sim.course.stop,undefined);assert.match(courseResultSnapshotV21(state).outcome,/движение продолжается/);
    measurements.finish.push({legacyStopFlag:value,finishTime:state.sim.course.finishTime,simTime:state.sim.time,z:state.sim.z,running:state.sim.running});
  }
});

check('results distinguish program, manual and paused stops, and keep finish timing independent',()=>{
  const state=project();state.sim.running=true;
  updateCourse(state,{x:0,z:.7,y:0},{x:0,z:.3,y:0},1);state.sim.z=.3;state.sim.time=1;
  observeCourseMotionV21(state,{dt:.1,speed:.1,left:.3,right:.3});
  for(let i=0;i<4;i++)observeCourseMotionV21(state,{dt:.1,speed:0,left:0,right:0});
  assert.equal(state.sim.course.stop.source,'program');assert.equal(state.sim.course.stop.insideFinish,true);assert.equal(courseResultSnapshotV21(state).tone,'success');
  const elapsed=state.sim.course.elapsed;
  observeCourseMotionV21(state,{dt:.1,speed:.1,left:.3,right:.3});state.sim.z=-.8;state.sim.time=2;
  for(let i=0;i<4;i++)observeCourseMotionV21(state,{dt:.1,speed:0,left:0,right:0});
  assert.equal(state.sim.course.stop.insideFinish,false);assert.match(courseResultSnapshotV21(state).outcome,/вне финиша/);assert.equal(state.sim.course.elapsed,elapsed);
  recordCourseStopV21(state,'manual');state.sim.running=false;assert.match(courseResultSnapshotV21(state).outcome,/Ручная остановка/);
  state.sim.paused=true;assert.equal(courseResultSnapshotV21(state).outcome,'Пауза');
  resetCourse(state);assert.equal(state.sim.course.stop,undefined);
});

check('initial idle, a stalled powered wheel and a manual command cannot count as a program stop',()=>{
  const state=project();state.sim.running=true;
  for(let i=0;i<20;i++)observeCourseMotionV21(state,{dt:.1});assert.equal(state.sim.course.stop,undefined);
  observeCourseMotionV21(state,{dt:.1,speed:.2,left:.3,right:.3});
  for(let i=0;i<20;i++)observeCourseMotionV21(state,{dt:.1,speed:0,left:.3,right:.3});assert.equal(state.sim.course.stop,undefined);
  for(let i=0;i<20;i++)observeCourseMotionV21(state,{dt:.1,speed:0,left:0,right:0,manual:true});assert.equal(state.sim.course.stop,undefined);
});

check('resuming a drive invalidates its old stop even when the robot subsequently stalls',()=>{
  const state=project();state.sim.running=true;
  updateCourse(state,{x:0,z:.7,y:0},{x:0,z:.3,y:0},1);state.sim.z=.3;
  observeCourseMotionV21(state,{dt:.1,speed:.1,left:.3,right:.3});
  for(let i=0;i<4;i++)observeCourseMotionV21(state,{dt:.1,left:0,right:0});
  assert.equal(courseResultSnapshotV21(state).tone,'success');
  const history=state.sim.course.events.filter(event=>event.type==='stop').length;
  observeCourseMotionV21(state,{dt:.1,speed:.1,left:.3,right:.3});state.sim.z=-.8;
  observeCourseMotionV21(state,{dt:.1,speed:0,left:.3,right:.3});
  assert.equal(state.sim.course.stop,undefined);assert.notEqual(courseResultSnapshotV21(state).tone,'success');
  assert.equal(state.sim.course.events.filter(event=>event.type==='stop').length,history);
  // A new nonzero command also invalidates a receipt if movement is blocked
  // from the very first tick, without waiting for measured displacement.
  recordCourseStopV21(state,'program');
  observeCourseMotionV21(state,{dt:.1,speed:0,left:.3,right:.3});
  assert.equal(state.sim.course.stop,undefined);assert.notEqual(courseResultSnapshotV21(state).tone,'success');
});

check('passive falling after program completion invalidates the current stop and preserves its history',()=>{
  measurements.passiveStops=[];
  for(const x of [.25,.30]){
    const robot=robotPresetConfig('user'),platform=makeFieldObject('platform-30','ledge',{x:0,z:0,width:.4,depth:.4,height:.15,locked:true});
    const finish=makeFieldObject('zone-finish','finish',{x,z:0,y:.15,width:.3,depth:.3,direction:null,inkEnabled:false});
    const state={robot,field:{width:3,depth:3,border:false,start:{x,z:0,y:.15,yaw:0}},objects:[platform,finish],lines:[],sim:{},circuit:{}};
    resetSimulation(state);
    // Begin at an accepted finish pose with the chassis overhanging the edge.
    // VM completion removes the motor command, but does not remove gravity.
    Object.assign(state.sim,{x,y:.15,z:0,pitch:0,roll:0,running:true,time:2});
    Object.assign(state.sim.course,{motionObserved:true,moving:true,started:true,finished:true,elapsed:2,finishTime:2});
    assert.equal(fieldZoneContainsPoint(state.sim,finish),true);const before=[state.sim.x,state.sim.y,state.sim.z];
    recordCourseStopV21(state,'program');state.sim.running=false;
    assert.equal(courseResultSnapshotV21(state).tone,'success');const history=structuredClone(state.sim.course.events);
    for(let i=0;i<120*4;i++)stepSimulation(state,1/120,{powered:true,programDrive:{left:0,right:0}});
    assert.equal(fieldZoneContainsPoint(state.sim,finish),false,'actual gravity must carry this fixture away from its finish pose');
    assert.equal(state.sim.course.stop,undefined);assert.notEqual(courseResultSnapshotV21(state).tone,'success');assert.deepEqual(state.sim.course.events,history);
    assert.equal(state.sim.running,false);assert.equal(state.sim.left,0);assert.equal(state.sim.right,0);assert.equal(state.sim.course.finishTime,2);
    measurements.passiveStops.push({before,after:[state.sim.x,state.sim.y,state.sim.z],status:state.sim.status,outcome:courseResultSnapshotV21(state).outcome,historyPreserved:true});
  }
});

check('lab route reaches each actual ramp surface, keeps a physical stop stripe and mirrored finish',()=>{
  measurements.lab=[];
  for(const seed of [1,2]){
    const preset=createFieldPresetV9('lab',{seed}),finish=preset.objects.find(o=>o.zoneType==='finish'),stripe=preset.lines.find(line=>line.role==='stop-stripe');
    assert.equal(preset.program.speed,30);assert.equal(preset.objects.filter(o=>o.zoneType==='checkpoint').length,4);assert.equal(finish.z,-.80);assert.equal(Math.abs(finish.x),.78);
    assert.ok(stripe.width>=.04);assert.ok(stripe.points.every(point=>point[1]>finish.z));
    const painted=preset.lines.filter(line=>line.surface?.kind==='object');assert.equal(painted.length,3);
    for(const line of painted){const sample=createInkSurfaceSamplerV19(preset.objects,line);assert.ok(line.points.every(([x,z])=>Number.isFinite(sample(x,z))));assert.ok(line.points.some(([x,z])=>sample(x,z)>.02));}
    const ball=preset.objects.find(o=>o.variantId==='ball-tennis');assert.ok(Math.abs(ball.x-finish.x)>.2);
    measurements.lab.push({seed,finish:{x:finish.x,z:finish.z},stripe:stripe.points,attachedSurfaces:painted.map(line=>line.surface.objectId)});
  }
});

check('all nine arm worktables are circular, larger, rimmed and preserve their authored round trip',()=>{
  measurements.tables=[];
  for(const meta of FIELD_PRESETS.filter(p=>p.id.startsWith('arm-'))){
    const preset=createFieldPresetV9(meta.id);assert.equal(preset.field.shape,'circle');assert.equal(preset.field.border,true);assert.ok(preset.field.diameter>=1.2);assert.equal(preset.field.width,preset.field.depth);
    const doc=createFieldDocument({...preset,sim:{},robot:robotPresetConfig('user')},{name:meta.label});
    const restored=parseFieldDocument(JSON.stringify(doc));assert.equal(restored.field.diameter,preset.field.diameter);assert.equal(restored.field.shape,'circle');
    measurements.tables.push({id:meta.id,diameter:preset.field.diameter,objects:preset.objects.length});
  }
  assert.equal(measurements.tables.length,9);
});

check('toolbar result DOM updates only when visible information changes',()=>{
  const dom=new JSDOM(courseResultsMarkupV21()),container=dom.window.document.querySelector('[data-course-results]'),state=project();
  assert.equal(updateCourseResultsV21(container,state),true);const nodes=[...container.querySelectorAll('*')];
  assert.equal(updateCourseResultsV21(container,state),false);assert.deepEqual([...container.querySelectorAll('*')],nodes);
  state.sim.course.elapsed=.049;assert.equal(updateCourseResultsV21(container,state),false);
  state.sim.course.elapsed=.149;assert.equal(updateCourseResultsV21(container,state),true);assert.equal(container.querySelector('time').textContent,'0,1 с');dom.window.close();
});

after(()=>{const paths=['src/course-results-v21.js','src/course-results-v21.css','src/course-lab-v21.js','src/manipulator-fields-v21.js','src/main.js','src/physics.js','src/field-catalog-v9.js','src/field-runtime-v9.js','src/field-library-v12.js','src/scene.js','qa/course-v21.test.mjs'];writeFileSync('assets/validation/course-v21.json',JSON.stringify({revision:21,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256:Object.fromEntries(paths.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))},null,2)+'\n');});
