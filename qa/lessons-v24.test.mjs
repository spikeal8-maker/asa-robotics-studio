import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {JSDOM} from 'jsdom';
import {CAMPUS_LESSONS_V24,CAMPUS_PRESETS_V24,CAMPUS_STARTS_V24,campusArmLayoutV24,campusLinePointsV24,campusLessonDefinitionV24,createCampusPresetV24,createCampusLessonSceneV24,prepareCampusRobotV24} from '../src/lesson-campus-v24.js';
import {programLessonWorkspaceV24} from '../src/program-lessons-v24.js';
import {exampleLibraryMarkupV24,visibleExampleButtonsV24,setExampleFoldersExpandedV24} from '../src/program-example-library-v24.js';
import {makeFieldObject} from '../src/field-catalog-v9.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint} from '../src/field-library-v12.js';
import {getFieldObjectExtents} from '../src/field-properties-v10.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {getRobotMassProperties,getRobotMechanics} from '../src/robot-model.js';
import {createManipulatorConfig,MANIPULATOR_LIMITS,setManipulatorTool,setManipulatorToolActive} from '../src/manipulator-v15.js';
import {PROGRAM_EXAMPLES_V21,programExamplesV21,programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {normalizeProgramV14,stepProgramV14,generateProgramCodeV14,PROGRAM_LIMITS} from '../src/program-runtime-v14.js';
import {programToScratchStateV15} from '../src/program-scratch-adapter-v15.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {recordCourseStopV21} from '../src/course-results-v21.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

const files=['src/lesson-campus-v24.js','src/program-lessons-v24.js','src/program-example-library-v24.js','src/program-example-library-v24.css','src/program-examples-v21.js','src/field-catalog-v9.js','src/field-library-v12.js','src/field-properties-v10.js','src/field-geometry-v8.js','src/field-surfaces-v19.js','src/field-runtime-v9.js','src/field-zones-v17.js','src/robot-presets-v14.js','src/robot-model.js','src/robot-contact-v15.js','src/drive-model-v17.js','src/catalog.js','src/physics.js','src/program-runtime-v14.js','src/program-simple-v16.js','src/program-ui-state-v17.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/program-scratch-adapter-v15.js','src/manipulator-inputs-v20.js','src/manipulator-v15.js','src/manipulator-task-v17.js','src/manipulator-task-runtime-v17.js','src/motor-telemetry-v19.js','src/course-results-v21.js','qa/lessons-v24.test.mjs'];
const hash=value=>createHash('sha256').update(value).digest('hex'),sha=file=>hash(readFileSync(new URL('../'+file,import.meta.url)));
const sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)])),mainSource=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualFunction(name){const start=mainSource.indexOf('function '+name+'(');assert.ok(start>=0,name);for(let end=mainSource.indexOf('\n',start);end>=0;end=mainSource.indexOf('\n',end+1)){const candidate=mainSource.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}throw Error('Cannot extract production '+name);}
const actualDrive=actualFunction('programDriveStep'),productionDriverSha256=hash(actualDrive);
const armConfigurations=['articulated','parallel','arm-articulated-long'];
const matrixCount=CAMPUS_LESSONS_V24.reduce((sum,item)=>sum+(item.family==='arm'?armConfigurations.length:2)*3,0);
const countNodes=value=>!value||typeof value!=='object'?0:(value.type?1:0)+Object.values(value).reduce((sum,child)=>sum+countNodes(child),0);
const semantic=value=>JSON.parse(JSON.stringify(value,(key,child)=>key==='id'||key==='scratch'||key==='version'?undefined:key==='INDEX'?Number(child):child));
function stateFor(id,kind,mode='blocks'){
 const definition=campusLessonDefinitionV24(id);let robot=robotPresetConfig(definition.family==='arm'?'user':kind);
 if(definition.family==='arm')robot.manipulator=createManipulatorConfig(kind);robot=prepareCampusRobotV24(robot,id);
 const mechanics=getRobotMechanics(robot);robot.trackWidth=mechanics.track;robot.wheelZ=mechanics.wheelZ;robot.baseY=mechanics.baseY;robot.mass=getRobotMassProperties(robot).totalMass;
 const scene=createCampusLessonSceneV24(id,makeFieldObject,{robot}),program=normalizeProgramV14({...scene.program,mode,control:'simple',textStartMode:'blank',workspace:programLessonWorkspaceV24(id,{robot})});
 if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text:generateProgramCodeV14(program,robot,mode,{runtimeOnly:true}),generatedFrom:''};
 const state={...scene,robot,program,sim:{},circuit:{powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true},view:{trail:true}};
 if(mode!=='blocks')assert.equal(prepareSourceProgramV17(state).ok,true,id+' compiles '+mode);
 resetSimulation(state);state.sim.running=true;return state;
}

/** The real main.js programDriveStep, both production interpreters and the
 * complete 10 × 10 m scene run at the app's fixed 120 Hz physics step.
 * Rendering/history are omitted; stop records the real observer receipt.
 * Empty Arduino-style text loop() intentionally remains alive, so completion
 * is the reached final print plus sustained zero commands, separately from
 * interpreterDone. This preserves the existing empty-loop language contract. */
function execute(state,{limit=115,powered=true}={}){
 const initial=structuredClone(state.objects),initialArm=state.robot.manipulator?structuredClone(state.robot.manipulator):null,trace=[],contacts=new Set(),held=new Set(),jointMin=[],jointMax=[];
 const context={state,stepProgramV14,stepSourceProgramV17,MANIPULATOR_LIMITS,setManipulatorTool,setManipulatorToolActive,diagnostics:null,toast:()=>{},clamp:(value,min,max)=>Math.max(min,Math.min(max,value))};
 context.stop=source=>{recordCourseStopV21(state,source);state.sim.running=false;state.sim.paused=false;state.sim.left=state.sim.right=0;if(state.robot.manipulator){state.robot.manipulator.targets=[...state.robot.manipulator.angles];state.robot.manipulator.targetGripper=state.robot.manipulator.gripper;}};
 vm.createContext(context);vm.runInContext(actualDrive,context);
 let command,travel=0,minY=Infinity,maxY=-Infinity,completeAt=null,zeroFor=0,travelAtFinish=null,gripMin=Infinity,gripMax=-Infinity,gripOpenSeen=false,gripCycles=0,steps=0;
 for(;steps<limit*120;steps++){
  const previous=[state.sim.x,state.sim.z];
  stepSimulation(state,1/120,{powered,sensorConnected:true,lineSensorConnected:true,speed:0,pattern:'straight',programStep:dt=>(command=context.programDriveStep(dt))});
  travel+=Math.hypot(state.sim.x-previous[0],state.sim.z-previous[1]);minY=Math.min(minY,state.sim.y);maxY=Math.max(maxY,state.sim.y);assert.equal(command?.error??null,null,'runtime error');
  if(steps%30===0)trace.push({time:state.sim.time,x:state.sim.x,y:state.sim.y,z:state.sim.z,yaw:state.sim.yaw,range:state.sim.distance,left:command?.left||0,right:command?.right||0});
  if(travelAtFinish===null&&state.sim.course?.finished)travelAtFinish=travel;
  for(const event of state.sim.experienceEvents||[])if(event.objectId&&['impact','slide'].includes(event.type))contacts.add(event.objectId);
  if(state.sim.manipulatorTool?.heldObjectId)held.add(state.sim.manipulatorTool.heldObjectId);
  if(state.robot.manipulator){const arm=state.robot.manipulator;arm.angles.forEach((angle,index)=>{jointMin[index]=Math.min(jointMin[index]??Infinity,angle);jointMax[index]=Math.max(jointMax[index]??-Infinity,angle);});gripMin=Math.min(gripMin,arm.gripper);gripMax=Math.max(gripMax,arm.gripper);if(arm.gripper>.95)gripOpenSeen=true;else if(arm.gripper<.05&&gripOpenSeen){gripCycles++;gripOpenSeen=false;}}
  if(completeAt===null&&state.sim.programRuntime?.serial?.includes('Программа завершена: '+state.program.exampleId))completeAt=state.sim.time;
  if(completeAt!==null){assert.ok(Math.abs(command?.left||0)<1e-9&&Math.abs(command?.right||0)<1e-9,'terminal commands must be zero');zeroFor+=1/120;if(zeroFor>=.5)break;}
 }
 for(const previous of initial.filter(object=>object.locked&&object.type!=='zone')){const current=state.objects.find(object=>object.id===previous.id);for(const key of ['x','y','z','rotation'])assert.equal(current[key],previous[key],'fixed obstacle moved: '+previous.id);}
 return{state,initial,initialArm,trace,command,travel,minY,maxY,completeAt,zeroFor,travelAtFinish,contacts:[...contacts],held:[...held],jointMin,jointMax,gripMin,gripMax,gripCycles,steps};
}
function lineDeviation(point){let best=Infinity;const points=campusLinePointsV24();for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((point.x-a[0])*dx+(point.z-a[1])*dz)/(dx*dx+dz*dz)));best=Math.min(best,Math.hypot(point.x-a[0]-t*dx,point.z-a[1]-t*dz));}return best;}
function assertOutcome(result){
 const {state:s,trace,initial}=result,id=s.program.exampleId,definition=campusLessonDefinitionV24(id),start=s.field.start;
 assert.notEqual(result.completeAt,null,id+' did not reach its final program statement');assert.ok(result.zeroFor>=.5,'zero commands must persist for 0.5 s');assert.ok(result.minY>=-.003,'robot must not fall under field');
 if(s.program.mode==='blocks')assert.equal(s.sim.programRuntime.done,true);
 if(definition.family==='mobile'){
  assert.equal(s.sim.course.finished,!definition.stress,'course observer result');
  if(!definition.stress){assert.ok(s.sim.course.inside.includes('campus-active-finish'),'stop inside chosen finish');assert.equal(s.sim.course.stop?.source,'program');assert.equal(s.sim.course.stop?.insideFinish,true);}
  if(id==='v24-forward-time')assert.ok(Math.abs(result.travel-.5)<.025&&Math.abs(s.sim.x-start.x)<.002);
  if(id==='v24-reverse-time')assert.ok(Math.abs(result.travel-.4)<.025&&s.sim.z>start.z+.375);
  if(id.startsWith('v24-pivot')){assert.ok(Math.abs(result.travel-.3)<.025);const desired=id==='v24-pivot-time'?Math.PI/2:-Math.PI/2;assert.ok(Math.abs(s.sim.yaw-desired)<.09,'quarter-turn heading');}
  if(id.startsWith('v24-square')){assert.ok(result.travel>3.15&&result.travel<3.35);assert.ok(Math.hypot(s.sim.x-start.x,s.sim.z-start.z)<.12,'return to square start');assert.ok(Math.abs(s.sim.yaw)<.2);assert.deepEqual(s.sim.course.passed,[0,1,2].map(index=>'campus-square-checkpoint-'+index));assert.ok(result.travelAtFinish>2.9,'finish only after the three other corners');}
  if(id.startsWith('v24-straight')){assert.ok(Math.abs(result.travel-5)<.035);assert.ok(Math.abs(s.sim.x-start.x)<.005);assert.ok(Math.abs(s.sim.yaw)<.01);}
  if(id.startsWith('v24-line')){assert.ok(result.travel>2.9&&result.travel<3.2);assert.ok(Math.max(...trace.map(lineDeviation))<.1,'body follows actual S-line');assert.ok(Math.max(...trace.map(point=>point.x))>.07&&Math.min(...trace.map(point=>point.x))<-.035,'both bends must be physically followed');}
  if(id.startsWith('v24-range')){assert.ok(s.sim.distance>.11&&s.sim.distance<.155);assert.ok(result.travel>2.25&&result.travel<2.4);if(id==='v24-range-slow')assert.ok(new Set(trace.filter(point=>point.left>0).map(point=>point.left)).size>=2,'actual speed changes before stop');}
  if(id.startsWith('v24-wall')){assert.ok(result.travel>2.7&&result.travel<2.9);assert.ok(start.z-s.sim.z>2.7,'translation along wall, not a scan');assert.ok(s.sim.distance>.23&&s.sim.distance<.31);assert.ok(trace.some(point=>Math.abs(point.left-point.right)>.001),'controller must react to real wall clearance');assert.ok(trace.every(point=>point.range>.22&&point.range<.34),'stay in wall corridor');}
  if(id==='v24-obstacle-bypass'){assert.ok(result.travel>2.9&&result.travel<3.3);assert.ok(Math.max(...trace.map(point=>point.x))>2.60);assert.ok(!result.contacts.includes('campus-bypass-wall'),'clear the obstacle');}
  if(definition.station.startsWith('E')){
   const payloadId=id==='v24-push-cube'?'campus-cube':id.startsWith('v24-ball-')?'campus-ball':'campus-can',payload=s.objects.find(object=>object.id===payloadId),before=initial.find(object=>object.id===payloadId),extents=getFieldObjectExtents(payload),target=s.lines.find(line=>line.id==='campus-target-'+payloadId.replace('campus-',''));
   assert.ok(before.z-payload.z>.45,'actual contact must push the object at least 45 cm');assert.ok(result.contacts.includes(payloadId),'physics contact evidence');
   const xs=target.points.map(p=>p[0]),zs=target.points.map(p=>p[1]);assert.ok(payload.x-extents.x>=Math.min(...xs)&&payload.x+extents.x<=Math.max(...xs),'payload fits target width');assert.ok(payload.z-extents.z>=Math.min(...zs)&&payload.z+extents.z<=Math.max(...zs),'payload fits target depth');assert.ok(Math.abs(payload.y)<.005,'object settles after robot withdraws');
   if(id.startsWith('v24-ball-')){const gate=s.objects.find(object=>object.id==='campus-gate');assert.ok(payload.z+extents.z<gate.z-gate.depth/2,'whole ball passes the gate');}
  }
  if(definition.station==='G1'){
   assert.deepEqual(s.sim.course.passed,[0,1].map(index=>'campus-maze-checkpoint-'+index));
   assert.ok(s.sim.x-start.x>1.3&&start.z-s.sim.z>1.5,'maze traverses three corridors');
   assert.ok(s.sim.distance>.20&&s.sim.distance<.26,'front sensor stops at the last wall');
   assert.ok(!result.contacts.some(objectId=>objectId.startsWith('campus-maze-')),'maze walls are cleared without collision');
  }
  if(definition.station==='H1'){
   assert.deepEqual(s.sim.course.passed,[0,1,2].map(index=>'campus-level-checkpoint-'+index));
   assert.ok(result.maxY>.195&&result.maxY<.225,'both real levels reached');assert.ok(Math.abs(s.sim.y)<.004,'returns to floor after both descents');
   assert.ok(trace.some(point=>point.y>.09&&point.y<.115)&&trace.some(point=>point.y>.19),'visible trace includes each level');
   const cargo=s.objects.find(object=>object.id==='campus-level-cargo'),before=initial.find(object=>object.id===cargo.id);
   if(id==='v24-campus-mission'){
    assert.ok(before.z-cargo.z>.65,'compound mission pushes cargo through real contact');assert.ok(result.contacts.includes(cargo.id));
    const target=s.lines.find(line=>line.id==='campus-level-cargo-target'),xs=target.points.map(point=>point[0]),zs=target.points.map(point=>point[1]),extents=getFieldObjectExtents(cargo);
    assert.ok(cargo.x-extents.x>=Math.min(...xs)&&cargo.x+extents.x<=Math.max(...xs)&&cargo.z-extents.z>=Math.min(...zs)&&cargo.z+extents.z<=Math.max(...zs),'complete cargo footprint in target');
    assert.ok(s.sim.distance>.14&&s.sim.distance<.185,'mission stops from real range reading');
    for(const stage of ['Этап 1:','Этап 2:','Этап 3:'])assert.ok(s.sim.programRuntime.serial.some(message=>message.startsWith(stage)),stage+' executed');
   }else assert.ok(Math.abs(cargo.z-before.z)<.002,'shorter terrain lesson stops before cargo');
  }
  if(definition.degrees&&!definition.stress){assert.ok(result.travel>2.75&&result.travel<2.85);assert.ok(result.maxY>.7*Math.tan(definition.degrees*Math.PI/180)*.95);assert.ok(Math.abs(s.sim.y)<.003);assert.ok(Math.abs(s.sim.x-start.x)<.005);}
  if(definition.stress){assert.ok(result.travel>.35&&result.travel<.65,'honest blocked entrance');assert.ok(s.sim.z> -1.75);assert.ok(result.maxY<.03);assert.notEqual(s.sim.course.stop?.insideFinish,true);}
 }else if(['one','transfer','sort'].includes(definition.task)){
  const layout=campusArmLayoutV24(id,s.robot.manipulator);assert.equal(s.sim.manipulatorTask?.finished,true);assert.equal(s.sim.manipulatorTask.completed.length,layout.items.length);assert.deepEqual(result.held.sort(),layout.items.map(item=>item.cubeId).sort());assert.equal(s.sim.manipulatorTool?.heldObjectId??null,null,'release each object');
  for(const item of layout.items){const object=s.objects.find(object=>object.id===item.cubeId);assert.ok(Math.hypot(object.x-item.target.x,object.z-item.target.z)<.005);assert.ok(Math.abs(object.y)<.003);}
 }else if(definition.task==='joints'){assert.ok(result.jointMax[0]-result.jointMin[0]>49);assert.ok(result.jointMax[1]-result.jointMin[1]>9);assert.ok(s.robot.manipulator.angles.every((angle,index)=>Math.abs(angle-result.initialArm.angles[index])<.1),'return to the actual initial pose');assert.equal(s.sim.manipulatorTask,undefined);}
 else if(definition.task==='grip'){assert.ok(result.gripMin<.05&&result.gripMax>.95);assert.equal(result.gripCycles,3,'three complete physical open-close cycles');assert.ok(s.robot.manipulator.gripper>.95,'finish open');assert.equal(s.sim.manipulatorTask,undefined);}
 else if(definition.task==='draw'){
  const points=(s.sim.penStrokes||[]).flatMap(stroke=>stroke.points||[]);assert.ok(points.length>30,'real contact produces a visible pen stroke');const xs=points.map(p=>Array.isArray(p)?p[0]:p.x);assert.ok(Math.max(...xs)-Math.min(...xs)>.075);assert.equal(s.sim.manipulatorTask,undefined);
 }
 return{id,kind:s.robot.manipulator?.profile==='long-reach'?'arm-articulated-long':s.robot.manipulator?.kind||s.robot.parts.chassis,mode:s.program.mode,completeAt:result.completeAt,stoppedAfter:result.zeroFor,interpreterDone:s.sim.programRuntime.done===true,travel:result.travel,pose:[s.sim.x,s.sim.y,s.sim.z,s.sim.yaw],range:s.sim.distance,minHeight:result.minY,maxHeight:result.maxY,finish:s.sim.course?.finished||false,finishTime:s.sim.course?.finishTime,travelAtFinish:result.travelAtFinish,stop:s.sim.course?.stop||null,passed:s.sim.course?.passed||[],held:result.held,placements:s.sim.manipulatorTask?.completed||[],gripCycles:result.gripCycles,contacts:result.contacts,traceSamples:trace.length,traceSha256:hash(JSON.stringify(trace)),sourceSha256:s.program.mode==='blocks'?null:hash(s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)].text),payloads:s.objects.filter(object=>['campus-cube','campus-ball','campus-can'].includes(object.id)||object.id.startsWith('arm-cube-')).map(object=>({id:object.id,x:object.x,y:object.y,z:object.z})),drawPoints:(s.sim.penStrokes||[]).reduce((sum,stroke)=>sum+(stroke.points?.length||0),0)};
}

if(!isMainThread){
 let state;
 try{state=stateFor(workerData.id,workerData.kind,workerData.mode);const execution=execute(state);const result=assertOutcome(execution);parentPort.postMessage({ok:true,result});}catch(error){parentPort.postMessage({ok:false,error:error.message,stack:error.stack,diagnostic:state?{pose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw],time:state.sim.time,range:state.sim.distance,course:state.sim.course,serial:state.sim.programRuntime?.serial,objects:state.objects.filter(object=>['campus-ball','campus-level-cargo'].includes(object.id)).map(object=>({id:object.id,x:object.x,y:object.y,z:object.z}))}:null});}
}else{
 const checks=[],measurements={programs:[],runs:[],negativeControls:[],parity:[]};
 const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
 check('38 distinct paired lessons preserve all 23 previous programs and roundtrip editable graphs',()=>{
  assert.equal(CAMPUS_LESSONS_V24.length,38);assert.equal(PROGRAM_EXAMPLES_V21.length,61);assert.equal(new Set(PROGRAM_EXAMPLES_V21.map(item=>item.id)).size,61);
  const legacy=['avoid','line','line-analog-one','line-digital','square','keyboard-drive','pointer-drive','distance-stop','encoder-one-turn','drive-ramp','line-stop','led-blink','lesson-distance','lesson-push-block','lesson-ball-gate','lesson-shuttle','lesson-square','arm','arm-wave','arm-grip','arm-keyboard','arm-pointer','arm-distance'];for(const id of legacy)assert.ok(PROGRAM_EXAMPLES_V21.some(item=>item.id===id),id);
  for(const example of PROGRAM_EXAMPLES_V21){assert.ok(example.compatibleFields.length>0&&example.preparation.length>0,example.id+' field and start are explicit');for(const field of example.compatibleFields)assert.ok(example.description.includes(field.label),example.id+' names '+field.label);}
  for(const definition of CAMPUS_LESSONS_V24)for(const kind of definition.family==='arm'?armConfigurations:['user','round']){
   const state=stateFor(definition.id,kind),workspace=programLessonWorkspaceV24(definition.id,{robot:state.robot}),nodes=countNodes(workspace);assert.ok(nodes<=PROGRAM_LIMITS.nodes);assert.ok(workspace.setup[0].fields.TEXT.length<=160);assert.equal(state.program.exampleId,definition.id);assert.equal(state.program.workspace.loop.length,0);
   assert.ok(programExamplesV21({robot:state.robot}).some(item=>item.id===definition.id));assert.deepEqual(programExampleWorkspaceV21(definition.id,{robot:state.robot}),workspace);
   const native=normalizeProgramV14({control:'simple',workspace:{scratch:programToScratchStateV15(workspace,'simple')}}).workspace;assert.deepEqual(semantic(native),semantic(state.program.workspace),'native block graph preserves every action');
   measurements.programs.push({id:definition.id,kind,nodes,category:definition.categoryPath,level:definition.level,station:definition.station});
  }
  assert.ok(measurements.programs.some(item=>item.nodes<15));assert.ok(measurements.programs.some(item=>item.nodes>200));
 });
 check('all new presets and 38 selected scenes survive strict file schema roundtrip',()=>{
  for(const row of [...CAMPUS_PRESETS_V24,...CAMPUS_LESSONS_V24]){const scene=createCampusPresetV24(row.id,makeFieldObject),document=createFieldDocument(scene,{name:row.title||row.label}),restored=parseFieldDocument(JSON.stringify(document));assert.equal(fieldDocumentFingerprint(document),fieldDocumentFingerprint(restored));assert.equal(restored.field.stopAtFinish,false);assert.ok(restored.lines.every(line=>/^[A-Za-z0-9_-]+$/.test(line.id)));}
  for(const [name,pose]of Object.entries(CAMPUS_STARTS_V24)){assert.ok(Math.abs(pose.x)<4.5&&Math.abs(pose.z)<4.5,name);}
 });
 check('campus solids do not penetrate each other and ramps meet at matching endpoints',()=>{
  const scene=createCampusPresetV24('campus-v24',makeFieldObject),solids=scene.objects.filter(object=>object.type!=='zone');assert.equal(scene.field.width,10);assert.equal(scene.field.depth,10);
  for(let i=0;i<solids.length;i++){const a=solids[i],ea=getFieldObjectExtents(a);assert.ok(Math.abs(a.x)+ea.x<5&&Math.abs(a.z)+ea.z<5,a.id+' remains on field');for(const b of solids.slice(i+1)){const eb=getFieldObjectExtents(b),overlapX=ea.x+eb.x-Math.abs(a.x-b.x),overlapZ=ea.z+eb.z-Math.abs(a.z-b.z);assert.ok(overlapX<=1e-8||overlapZ<=1e-8,a.id+' overlaps '+b.id);}}
  for(const degrees of [7,10,15,20]){const up=solids.find(o=>o.id==='campus-up-'+degrees),top=solids.find(o=>o.id==='campus-top-'+degrees),down=solids.find(o=>o.id==='campus-down-'+degrees);assert.ok(Math.abs(Math.atan(up.height/up.depth)*180/Math.PI-degrees)<1e-10);assert.equal(up.height,top.height);assert.equal(top.height,down.height);assert.ok(Math.abs(up.z-up.depth/2-(top.z+top.depth/2))<1e-10);assert.ok(Math.abs(top.z-top.depth/2-(down.z+down.depth/2))<1e-10);}
 });
 check('explicit lesson preparation calibrates only motor mismatch and shows the required sensors',()=>{
  const robot=robotPresetConfig('round');robot.driveModel={mode:'realistic',mismatchPercent:2.4,voltage:7.4};const original=structuredClone(robot);const saved=createFieldDocument(createCampusPresetV24('campus-v24',makeFieldObject));parseFieldDocument(JSON.stringify(saved));assert.deepEqual(robot,original,'reading a field cannot recalibrate the current robot');prepareCampusRobotV24(robot,'v24-wall-p');assert.equal(robot.driveModel.mismatchPercent,0);assert.equal(robot.driveModel.voltage,7.4);assert.equal(robot.placements.sensor.rotation,-Math.PI/2);prepareCampusRobotV24(robot,'v24-range-stop');assert.equal(robot.placements.sensor.rotation,0);prepareCampusRobotV24(robot,'v24-line-p');assert.equal(robot.parts.lineSensor,'lineSensor-tcrt5000-analog');assert.equal(robot.lineSensorCount,2);
 });
 check('example folders are closed by default, expandable and retain accessible descriptions',()=>{
  const dom=new JSDOM('<main></main>'),host=dom.window.document.querySelector('main');host.innerHTML=exampleLibraryMarkupV24(PROGRAM_EXAMPLES_V21,{descriptionId:'example-tooltip'});assert.equal(host.querySelectorAll('[data-example]').length,61);assert.equal(visibleExampleButtonsV24(host).length,0);setExampleFoldersExpandedV24(host,true);assert.equal(visibleExampleButtonsV24(host).length,61);setExampleFoldersExpandedV24(host,false);assert.equal(visibleExampleButtonsV24(host).length,0);host.innerHTML=exampleLibraryMarkupV24(PROGRAM_EXAMPLES_V21,{descriptionId:'example-tooltip',selectedId:'v24-wall-p'});assert.ok(visibleExampleButtonsV24(host).some(button=>button.dataset.example==='v24-wall-p'));const button=host.querySelector('[data-example="v24-wall-p"]');assert.ok(button.dataset.description.includes('Старт D1'));assert.equal(button.getAttribute('aria-describedby'),'example-tooltip');dom.window.close();
 });
 check('negative controls cannot manufacture movement, line arrival or a manipulator placement',()=>{
  const idle=execute(stateFor('v24-forward-time','user'),{powered:false,limit:5});assert.notEqual(idle.completeAt,null);assert.ok(idle.travel<.001);assert.equal(idle.state.sim.course.finished,false);measurements.negativeControls.push({case:'motors-unpowered',travel:idle.travel,finish:false});
  const noLine=stateFor('v24-line-stripe','round');noLine.lines=[];resetSimulation(noLine);noLine.sim.running=true;const missing=execute(noLine,{limit:5});assert.equal(missing.completeAt,null);assert.equal(missing.state.sim.course.finished,false);measurements.negativeControls.push({case:'line-removed',elapsed:missing.state.sim.time,completed:false});
  const arm=stateFor('v24-arm-one','articulated');const strip=value=>{if(!value||typeof value!=='object')return;if(value.type==='asa_robot_tool_active')value.fields.ACTIVE='OFF';for(const child of Object.values(value))strip(child);};strip(arm.program.workspace);const noGrip=execute(arm);assert.equal(noGrip.held.length,0);assert.equal(noGrip.state.sim.manipulatorTask.finished,false);const cube=noGrip.state.objects.find(o=>o.id==='arm-cube-0'),before=noGrip.initial.find(o=>o.id===cube.id);assert.ok(Math.hypot(cube.x-before.x,cube.z-before.z)<.003);measurements.negativeControls.push({case:'vacuum-disabled',held:0,placements:0});
 });
 test(matrixCount+' complete physical executions: every new example × all stock assemblies × blocks/C++/Python',{concurrency:4},async t=>{
  const tasks=[];
  for(const definition of CAMPUS_LESSONS_V24)for(const kind of definition.family==='arm'?armConfigurations:['user','round'])for(const mode of ['blocks','cpp','python'])tasks.push(t.test(definition.id+' / '+kind+' / '+mode,async()=>{
   const name=definition.id+' / '+kind+' / '+mode;
   try{const result=await new Promise((resolve,reject)=>{const worker=new Worker(new URL(import.meta.url),{workerData:{id:definition.id,kind,mode}});worker.once('message',message=>message.ok?resolve(message.result):reject(Error(message.error+'\n'+message.stack)));worker.once('error',reject);worker.once('exit',code=>{if(code)reject(Error('lesson worker exited '+code));});});measurements.runs.push(result);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}
  }));
  await Promise.all(tasks);
 });
 check('all three representations reach equivalent physical outcomes',()=>{
  assert.equal(measurements.runs.length,matrixCount);
  for(const definition of CAMPUS_LESSONS_V24)for(const kind of definition.family==='arm'?armConfigurations:['chassis-user-platform-wide','chassis-round-160']){
   const runs=measurements.runs.filter(row=>row.id===definition.id&&row.kind===kind);assert.equal(runs.length,3,definition.id+' '+kind);const reference=runs.find(row=>row.mode==='blocks');for(const result of runs){assert.ok(Math.hypot(result.pose[0]-reference.pose[0],result.pose[2]-reference.pose[2])<.06);assert.ok(Math.abs(result.travel-reference.travel)<.07);assert.equal(result.finish,reference.finish);assert.deepEqual(result.placements,reference.placements);}measurements.parity.push({id:definition.id,kind,modes:3});
  }
 });
 after(()=>{
  const changed=files.filter(file=>sha(file)!==sourceSha256[file]);if(changed.length)checks.push({name:'source-files-stayed-stable',passed:false,error:changed.join(', ')});
  const matrixComplete=measurements.runs.length===matrixCount,allChecksExecuted=checks.length===matrixCount+7,passed=matrixComplete&&allChecksExecuted&&checks.every(check=>check.passed)&&changed.length===0;
  measurements.runs.sort((a,b)=>(a.id+a.kind+a.mode).localeCompare(b.id+b.kind+b.mode));
  writeFileSync(new URL('../assets/validation/lessons-v24.json',import.meta.url),JSON.stringify({version:24,generatedAt:new Date().toISOString(),sourceSha256,productionDriverSha256,passed,matrixComplete,allChecksExecuted,scope:'38 new paired examples, 32 wheel lessons × TT/N20 and 6 arm lessons × articulated/parallel/long-reach, each in Blocks/C++/Python; complete field and real fixed-step physics',limits:{physicalHardwareTested:false,emptyTextLoopRemainsActive:true,twentyDegreeOutcome:'blocked entrance, never successful finish',arbitraryCustomAssembliesCertified:false},checks,measurements},null,2)+'\n');
  assert.equal(changed.length,0,'source files changed during lessons validation: '+changed.join(', '));
 });
}
