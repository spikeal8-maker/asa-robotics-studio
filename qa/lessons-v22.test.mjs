import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {LESSON_FIELDS_V22,lessonDefinitionV22,prepareLessonRobotV22,lessonProgramWorkspaceV22} from '../src/lesson-fields-v22.js';
import {FIELD_PRESETS,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint} from '../src/field-library-v12.js';
import {getFieldObjectExtents} from '../src/field-properties-v10.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {getRobotMassProperties,getRobotMechanics} from '../src/robot-model.js';
import {PROGRAM_EXAMPLES_V21,programExampleWorkspaceV21,programExamplesV21} from '../src/program-examples-v21.js';
import {normalizeProgramV14,stepProgramV14,generateProgramCodeV14,PROGRAM_LIMITS} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

const files=['src/lesson-fields-v22.js','src/program-examples-v21.js','src/field-catalog-v9.js','src/field-library-v12.js','src/field-properties-v10.js','src/field-geometry-v8.js','src/field-runtime-v9.js','src/field-zones-v17.js','src/robot-presets-v14.js','src/robot-model.js','src/robot-contact-v15.js','src/mechanics-v5.js','src/drive-model-v17.js','src/catalog.js','src/physics.js','src/program-runtime-v14.js','src/program-simple-v16.js','src/program-ui-state-v17.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/manipulator-inputs-v20.js','src/motor-telemetry-v19.js','qa/lessons-v22.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)])),checks=[],measurements={programs:[],runs:[],unpoweredControls:[],representationParity:[]};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const serialEnd='Задание завершено';
const countNodes=value=>!value||typeof value!=='object'?0:(value.type?1:0)+Object.values(value).reduce((sum,child)=>sum+countNodes(child),0);
function stateFor(id,robotId,mode='blocks'){
  const preset=createFieldPresetV9(id),robot=prepareLessonRobotV22(robotPresetConfig(robotId),id);
  // Match main's normalization, including manufactured assembly mass/axle data.
  const mechanics=getRobotMechanics(robot);robot.trackWidth=mechanics.track;robot.wheelZ=mechanics.wheelZ;robot.baseY=mechanics.baseY;robot.mass=getRobotMassProperties(robot).totalMass;
  const program=normalizeProgramV14({...preset.program,mode,control:'simple',textStartMode:'blank',workspace:programExampleWorkspaceV21(id,{robot,control:'simple'})});
  if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text:generateProgramCodeV14(program,robot,mode,{runtimeOnly:true}),generatedFrom:''};
  const state={...preset,robot,program,sim:{},circuit:{sensorConnected:true},view:{trail:true,sound:true}};
  if(mode!=='blocks')assert.equal(prepareSourceProgramV17(state).ok,true);
  resetSimulation(state);state.sim.running=true;return state;
}
function execute(state,{limit=50,disabled=false}={}){
  const initial=structuredClone(state.objects),fixed=initial.filter(o=>o.locked&&o.type!=='zone'),id=state.field.preset,mode=state.program.mode;
  let command,completeAt=null,travel=0,zeroAfterCompletion=0,travelAtFinish=null;const propEvents=new Map(),shuttleReturns=[];
  let shuttleAway=false;
  const drive=dt=>(command=disabled?{left:0,right:0,servoAngle:null}:mode==='blocks'?stepProgramV14(state,dt):stepSourceProgramV17(state,dt));
  for(let i=0;i<120*limit;i++){
    const before=[state.sim.x,state.sim.z];stepSimulation(state,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});
    travel+=Math.hypot(state.sim.x-before[0],state.sim.z-before[1]);assert.equal(command?.error??null,null);
    if(id==='lesson-shuttle'){
      // Observe completed physical return legs, independently of program counters.
      if(state.sim.z<state.field.start.z-.50)shuttleAway=true;
      if(shuttleAway&&Math.hypot(state.sim.x-state.field.start.x,state.sim.z-state.field.start.z)<.04&&command.left===0&&command.right===0){
        assert.equal(state.sim.course.finished,false,'each return must precede the separate final finish');
        shuttleReturns.push({time:state.sim.time,travel,x:state.sim.x,z:state.sim.z});shuttleAway=false;
      }
      if(shuttleReturns.length<3)assert.equal(state.sim.course.finished,false,'finish must not be accepted before all three return legs');
    }
    if(travelAtFinish===null&&state.sim.course.finished)travelAtFinish=travel;
    for(const event of state.sim.experienceEvents||[])if(event.objectId?.endsWith('-payload')&&['impact','slide'].includes(event.type))propEvents.set(event.id,event.type);
    if(!disabled&&completeAt===null&&state.sim.programRuntime?.serial?.includes(serialEnd))completeAt=state.sim.time;
    if(completeAt!==null){assert.equal(command.left,0);assert.equal(command.right,0);zeroAfterCompletion++;if(state.sim.time-completeAt>=.75)break;}
  }
  for(const prior of fixed){const current=state.objects.find(o=>o.id===prior.id);for(const key of ['x','y','z','rotation'])assert.equal(current[key],prior[key],'fixed object moved: '+prior.id);}
  return{state,initial,command,completeAt,travel,travelAtFinish,shuttleReturns,zeroAfterCompletion,propEvents:[...propEvents.values()]};
}
function assertOutcome(result){
  const {state:s,initial,completeAt,travel,command}=result,id=s.field.preset;
  assert.notEqual(completeAt,null,'final program statement not reached: '+id);
  assert.ok(result.zeroAfterCompletion>=80,'final zero commands must persist');
  assert.ok(completeAt<45,'lesson must finish within 45 simulation seconds');
  assert.equal(command.left,0);assert.equal(command.right,0);
  if(s.program.mode==='blocks')assert.equal(command.done,true);
  assert.equal(s.sim.course.finished,true);assert.ok(s.sim.course.inside.includes(id+'-finish'),'robot must stop inside its finish');
  const payload=s.objects.find(o=>o.id===id+'-payload');
  if(id==='lesson-distance'){
    assert.ok(s.sim.distance>=.10&&s.sim.distance<=.151,'actual range must be close to programmed 15 cm');
    assert.ok(travel>.70&&travel<1.0);assert.ok(s.sim.z>-.33,'robot must clear the fixed wall');
  }else if(payload){
    const before=initial.find(o=>o.id===payload.id),extents=getFieldObjectExtents(payload),target=s.lines.find(line=>line.id===id+'-target');
    const xs=target.points.map(p=>p[0]),zs=target.points.map(p=>p[1]);
    assert.ok(Math.hypot(payload.x-before.x,payload.z-before.z)>.45,'a real movable object must be pushed');
    assert.ok(payload.x-extents.x>=Math.min(...xs)&&payload.x+extents.x<=Math.max(...xs),'payload must fit horizontally in target');
    assert.ok(payload.z-extents.z>=Math.min(...zs)&&payload.z+extents.z<=Math.max(...zs),'entire payload must fit in target');
    assert.equal(payload.outOfArena,false);assert.ok(Math.abs(payload.y)<.002,'payload rests on the floor');
    assert.ok(result.propEvents.length>0,'Cannon must emit actual contact events for pushed object');
    if(id==='lesson-ball-gate'){const gate=s.objects.find(o=>o.id===id+'-gate');assert.ok(payload.z+extents.z<gate.z-gate.depth/2,'the whole ball must pass the gate');}
  }else if(id==='lesson-shuttle'){
    const finish=s.objects.find(o=>o.id===id+'-finish'),start=s.objects.find(o=>o.id===id+'-start');
    assert.ok(start.z+start.depth/2<finish.z-finish.depth/2,'start and separate finish must not overlap');
    assert.equal(result.shuttleReturns.length,3,'all three physical returns must be observed');
    assert.ok(s.sim.course.finishTime>result.shuttleReturns[2].time,'finishTime must follow the third completed return');
    assert.ok(result.travelAtFinish>3.45,'finish must occur on the final exit after all six shuttle legs');
    assert.ok(travel>3.50&&travel<3.75,'six shuttle legs and the visible 28 cm final reverse exit must execute');
    assert.ok(Math.hypot(s.sim.x-finish.x,s.sim.z-finish.z)<.04,'shuttle must stop at its separate finish');
    assert.deepEqual(s.sim.course.passed,[id+'-station']);assert.ok((s.sim.trace?.stops?.length||0)>=6,'the programmed pauses must be physically visible');
  }else if(id==='lesson-square'){
    assert.ok(travel>2.50&&travel<2.75,'all four route sides must execute');
    assert.ok(Math.hypot(s.sim.x-s.field.start.x,s.sim.z-s.field.start.z)<.12,'route must return into start/finish area');
    assert.ok(Math.abs(Math.atan2(Math.sin(s.sim.yaw),Math.cos(s.sim.yaw)))<.25,'heading must return near initial direction');
    assert.deepEqual(s.sim.course.passed,[0,1,2].map(index=>id+'-station-'+index));
  }
  return{id,robot:s.robot.parts.chassis,mode:s.program.mode,completeAt,stoppedAt:s.sim.time,interpreterDone:!!command.done,travel,finishTime:s.sim.course.finishTime,travelAtFinish:result.travelAtFinish,shuttleReturns:result.shuttleReturns,pose:[s.sim.x,s.sim.y,s.sim.z,s.sim.yaw],distance:s.sim.distance,passed:[...s.sim.course.passed],inside:[...s.sim.course.inside],payload:payload?{x:payload.x,y:payload.y,z:payload.z,contactEvents:result.propEvents.length}:null};
}

check('five explicit paired lessons preserve the original 18 examples and use visible bounded graphs',()=>{
  assert.equal(LESSON_FIELDS_V22.length,5);assert.equal(PROGRAM_EXAMPLES_V21.filter(item=>!item.id.startsWith('v24-')).length,23);
  const original=['avoid','line','line-analog-one','line-digital','square','keyboard-drive','pointer-drive','distance-stop','encoder-one-turn','drive-ramp','line-stop','led-blink','arm','arm-wave','arm-grip','arm-keyboard','arm-pointer','arm-distance'];
  for(const id of original)assert.ok(PROGRAM_EXAMPLES_V21.some(item=>item.id===id));
  for(const lesson of LESSON_FIELDS_V22){
    assert.equal(FIELD_PRESETS.filter(item=>item.id===lesson.id).length,1);assert.equal(lessonDefinitionV22(lesson.id),lesson);
    for(const robotId of ['user','round']){
      const robot=robotPresetConfig(robotId),workspace=lessonProgramWorkspaceV22(lesson.id,{robot}),nodes=countNodes(workspace);
      const validated=normalizeProgramV14({control:'simple',workspace});assert.ok(nodes<=PROGRAM_LIMITS.nodes);assert.equal(validated.workspace.loop.length,0);
      assert.ok(programExamplesV21({robot,control:'simple'}).some(item=>item.id===lesson.id));assert.ok(!programExamplesV21({robot,control:'arduino'}).some(item=>item.id===lesson.id));
      measurements.programs.push({id:lesson.id,robotId,nodes,loopBlocks:workspace.loop.length});
    }
  }
  assert.ok(measurements.programs.some(item=>item.nodes<20));assert.ok(measurements.programs.some(item=>item.nodes>=150));
});

check('lesson preparation preserves mechanics and installed settings, adding only a missing requested range input',()=>{
  const robot=robotPresetConfig('round');robot.parts.sensor=null;robot.placements.lineSensor={x:.018,z:-.027};robot.driveModel={mode:'realistic',mismatchPercent:5};
  const before=structuredClone(robot);prepareLessonRobotV22(robot,'lesson-distance');
  assert.equal(robot.parts.sensor,'sensor-hcsr04');for(const key of Object.keys(before.parts))if(key!=='sensor')assert.equal(robot.parts[key],before.parts[key]);
  assert.deepEqual(robot.placements,before.placements);assert.deepEqual(robot.driveModel,before.driveModel);
  robot.parts.sensor='sensor-ping3';prepareLessonRobotV22(robot,'lesson-distance');assert.equal(robot.parts.sensor,'sensor-ping3');
});

check('all five authored fields survive file round-trip and leave local graphs intact without hidden runtime state',()=>{
  for(const {id} of LESSON_FIELDS_V22){
    const preset=createFieldPresetV9(id),doc=createFieldDocument(preset,{name:id}),restored=parseFieldDocument(JSON.stringify(doc));
    assert.equal(fieldDocumentFingerprint(doc),fieldDocumentFingerprint(restored));assert.equal(restored.field.preset,id);
    assert.equal(restored.field.stopAtFinish,false);assert.deepEqual(restored.objects.map(o=>o.id),doc.objects.map(o=>o.id));
    const robot=robotPresetConfig('user'),workspace=programExampleWorkspaceV21(id,{robot}),localProgram=normalizeProgramV14({control:'simple',workspace});
    assert.deepEqual(normalizeProgramV14(JSON.parse(JSON.stringify(localProgram))).workspace,localProgram.workspace);
    assert.equal(Object.hasOwn(doc,'program'),false);assert.equal(Object.hasOwn(doc,'sim'),false);
  }
});

for(const robotId of ['user','round'])for(const mode of ['blocks','python','cpp'])for(const {id} of LESSON_FIELDS_V22){
  check(`${robotId}, ${mode}, ${id}: full production physics reaches the final command and verifies its physical outcome`,()=>{
    const result=execute(stateFor(id,robotId,mode));measurements.runs.push({...assertOutcome(result),robotId});
  });
}

for(const id of ['lesson-push-block','lesson-ball-gate'])check(`${id}: an idle robot cannot move the lesson payload to its target`,()=>{
  const state=stateFor(id,'user'),before=structuredClone(state.objects.find(o=>o.id.endsWith('-payload'))),result=execute(state,{limit:10,disabled:true}),after=state.objects.find(o=>o.id===before.id),distance=Math.hypot(after.x-before.x,after.z-before.z);
  assert.ok(distance<.001);assert.equal(result.travel,0);measurements.unpoweredControls.push({id,payloadDisplacement:distance});
});

check('Python and C++ execute the same complete routes and contacts as the visible block programs',()=>{
  for(const robotId of ['user','round'])for(const {id} of LESSON_FIELDS_V22){
    const base=measurements.runs.find(item=>item.robotId===robotId&&item.id===id&&item.mode==='blocks');assert.ok(base);
    for(const mode of ['python','cpp']){
      const actual=measurements.runs.find(item=>item.robotId===robotId&&item.id===id&&item.mode===mode);assert.ok(actual);
      const distance=Math.hypot(base.pose[0]-actual.pose[0],base.pose[2]-actual.pose[2]),heading=Math.abs(base.pose[3]-actual.pose[3]);
      assert.ok(distance<.006,'text/block position drift '+distance);assert.ok(heading<.01,'text/block heading drift '+heading);assert.ok(Math.abs(base.completeAt-actual.completeAt)<.15);
      if(base.payload)assert.ok(Math.hypot(base.payload.x-actual.payload.x,base.payload.z-actual.payload.z)<.006);
      measurements.representationParity.push({id,robotId,mode,positionDifference:distance,headingDifference:heading});
    }
  }
});

after(()=>{
  const staleSources=files.filter(file=>sourceSha256[file]!==sha(file));
  writeFileSync('assets/validation/lessons-v22.json',JSON.stringify({revision:22,suite:'paired-lessons-v22',passed:checks.filter(item=>item.passed).length,failed:checks.filter(item=>!item.passed).length,checks,measurements,sourceSha256,staleSources,actualWheelPhysics:true,physicalDeviceTest:false,scope:'Five authored fields, two standard wheel assemblies, three actual interpreters; final serial statement, persistent zero motor commands, complete routes, shuttle finish only after three observed returns and its separate final exit, payload contact/placement, stationary obstacles, authored-field round-trip. Generated C++/Python retain their ordinary idle loop after setup; this is motor stop, not an invented interpreter termination. Arbitrary custom assemblies and physical robots are not covered.'},null,2)+'\n');
  assert.deepEqual(staleSources,[],'Source changed during paired lesson acceptance');
});
