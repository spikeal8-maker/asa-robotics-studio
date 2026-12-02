import {fileURLToPath,pathToFileURL} from 'node:url';
import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import * as THREE from 'three';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {createManipulatorConfig,normalizeManipulator,createManipulatorModel,getManipulatorPose,getManipulatorToolPose,stepManipulator,MANIPULATOR_LIMITS,MANIPULATOR_DIMENSIONS,manipulatorJointCount} from '../src/manipulator-v15.js';
import {manipulatorControlsHTML,updateManipulatorControls} from '../src/manipulator-ui-v15.js';
import {manipulatorTaskLayoutV19,manipulatorTaskProgramV19,solveManipulatorTopPoseV19} from '../src/manipulator-task-v17.js';
import {resetManipulatorTaskV17} from '../src/manipulator-task-runtime-v17.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,PROGRAM_LIMITS} from '../src/program-runtime-v14.js';
import {programToScratchStateV15} from '../src/program-scratch-adapter-v15.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,getAssemblyIssues,normalizeRobot as normalizeCatalogRobot} from '../src/catalog.js';
import {validateCustomParts,getCustomComponent} from '../src/custom-parts-v8.js';
import {readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {createFieldPresetV9,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {normalizeFieldImage} from '../src/field-image-v13.js';
import {fieldQuaternion} from '../src/field-properties-v10.js';
import {resetSimulation,stepSimulation,invalidateSimulation,getPhysicsDiagnostics} from '../src/physics.js';

const checks=[],measurements={programs:[],nativeEditors:[],tasks:[],drawing:[]};
const taskArms=['articulated','parallel','arm-articulated-long'];
const root=path.resolve(fileURLToPath(new URL('../',import.meta.url))),temporary=mkdtempSync(path.join(os.tmpdir(),'asa-arm-editor-v21-'));
let nativePromise;
const test=(name,run)=>nodeTest(name,async()=>{try{await run();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const near=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const vectorNear=(a,b,tolerance=1e-7)=>assert.ok(a.distanceTo(b)<=tolerance,`${a.toArray()} != ${b.toArray()}`);
const plain=value=>JSON.parse(JSON.stringify(value));
const idle={speed:0,pattern:'straight',powered:true};
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualFunction(name){
 const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const candidate=source.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
 throw Error('Cannot extract production function '+name);
}

// These are the actual main.js handlers, production VM, normalizers and rigid
// physics. Only rendering, notifications and the history UI are boundaries.
function application(kind='articulated'){
 const robot=normalizeCatalogRobot({parts:defaultRobotParts()});robot.manipulator=createManipulatorConfig(kind);
 const state={name:'Manipulator QA',tab:'field',robot,robotProgramBank:{},sim:{},objects:[],lines:[],field:{width:1,depth:.8,border:false,start:{x:0,z:0,yaw:0}},circuit:{},program:normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[]}}),view:{},layout:{previews:{program:['field','robot']}}};
 resetSimulation(state);const noop=()=>{};
 const context={...MAIN_DEPENDENCIES_V17,state,views:[],baselineObjects:[],clone:structuredClone,clamp:(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0)),labels:{field:'Поле',robot:'Робот',electronics:'Электроника',program:'Программа'},
  normalizeManipulator,createManipulatorConfig,MANIPULATOR_LIMITS,normalizeProgramV14,stepProgramV14,resetProgramV14,SLOT_LABELS,defaultRobotParts,kitParts,getComponent,getAssemblyIssues,normalizeCatalogRobot,validateCustomParts,getCustomComponent,readAssemblySettings,migrateStarterLayoutV8,createFieldPresetV9,normalizeFieldObject,normalizeFieldMark,normalizeFieldImage,invalidateSimulation,
  checkpoint:noop,refreshViews:noop,renderToolbar:noop,renderInspector:noop,renderWorkspace:noop,updateMetrics:noop,markDirty:noop,toast:noop,pressed:new Set(),manual:{},fieldAudio:null,fieldUI:null,fieldManager:null,mainView:null,fieldCamera:'perspective',window:{Robotics3D:{resetSimulation}},uid:prefix=>prefix+'-fixture'};
 vm.createContext(context);
 const defaults=source.split('\n').filter(line=>line.startsWith('const defaultField=')||line.startsWith('const defaultLayout=')||line.startsWith('const defaultSim=')).join('\n');
 vm.runInContext(defaults+'\n'+['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','adaptRearSupport','compactRobot','projectData','validateProject','pause','stop','play','reset','programDriveStep','editManipulatorControlV18','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset'].map(actualFunction).join('\n'),context);
 return context;
}
function taskApplication(kind,task){const app=application(kind);app.loadFieldPreset((kind.startsWith('arm-')?kind:'arm-'+kind)+(task==='transfer'?'':'-'+task),{confirmed:true,intent:'lesson'});return app;}
function executeTask(app,{beforeStep=()=>{},afterStep=()=>{},maxSteps=7200}={}){
 app.play();assert.equal(app.state.sim.running,true);
 for(let step=0;step<maxSteps&&app.state.sim.running;step++){
  beforeStep(step);stepSimulation(app.state,1/120,{...idle,programStep:dt=>app.programDriveStep(dt)});afterStep(step);
 }
 assert.equal(app.state.sim.programRuntime?.error,null);assert.equal(app.state.sim.programRuntime?.done,true);assert.equal(app.state.sim.running,false);
}
const countNodes=value=>value&&typeof value==='object'?(value.type?1:0)+Object.values(value).reduce((total,item)=>total+countNodes(item),0):0;
const semanticGraph=workspace=>JSON.parse(JSON.stringify({setup:workspace.setup,loop:workspace.loop},(key,value)=>{
 if(key==='id')return undefined;
 if(value?.type)return {...value,inputs:value.inputs||{},...(value.type==='asa_number'?{fields:{...value.fields,VALUE:Number(value.fields.VALUE)}}:{})};
 return value;
}));
async function openTaskInNativeEditor(app,label){
 if(!nativePromise)nativePromise=(async()=>{const outfile=path.join(temporary,'native.mjs');await build({stdin:{contents:"import * as S from 'scratch-blocks';export {S};export {createProgramV14} from './src/program-editor-v14.js';",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile});return import(pathToFileURL(outfile).href);})();
 const native=await nativePromise,h=scratchDomHarnessV17('',{width:1100,height:650});
 native.S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
 const expected=semanticGraph(app.state.program.workspace),editor=native.createProgramV14(h.container,{state:app.state,onChange:patch=>{app.state.program=normalizeProgramV14({...app.state.program,...patch.program});}});
 try{
  for(let attempt=0;attempt<15&&!h.container.querySelector('.blocklySvg');attempt++)await h.frames();await h.frames();
  assert.ok(h.container.querySelector('.blocklySvg'),label+' mounts the actual native editor: '+h.container.textContent);
  assert.ok(!h.container.textContent.includes('Не удалось открыть'),label+' has no editor load error');
  const workspace=native.S.Workspace.getAll().find(item=>!item.isFlyout&&item.getInjectionDiv?.()?.isConnected);
  assert.ok(workspace,label+' has a live Scratch workspace');
  const first=workspace.getTopBlocks(false)[0],position=first.getRelativeToSurfaceXY();first.moveBy(18,11);await h.frames();assert.equal(editor.flush(),true);
  const reopened=app.validateProject(plain(app.projectData()));
  assert.ok(reopened.program.workspace.scratch,label+' persists actual native serialization');
  assert.deepEqual(semanticGraph(reopened.program.workspace),expected,label+' preserves every executable command after editor roundtrip');
  const saved=reopened.program.workspace.scratch.blocks.blocks.find(block=>block.id===first.id);near(saved.x,position.x+18);near(saved.y,position.y+11);
  app.state.program=normalizeProgramV14(reopened.program);
  measurements.nativeEditors.push({label,statements:app.state.program.workspace.setup.length,nodes:countNodes({setup:app.state.program.workspace.setup,loop:app.state.program.workspace.loop}),nativeSerialization:true,positionPersisted:true});
 }finally{editor.dispose();h.dispose();}
}
function distanceToSegment(point,a,b){const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.z-a.z)*dz)/(dx*dx+dz*dz)));return Math.hypot(point.x-a.x-t*dx,point.z-a.z-t*dz);}

test('old four-value serial poses append neutral J5 while parallel imports remain four axes',()=>{
 const old={kind:'articulated',angles:[23,31,42,-17],targets:[-12,29,51,13],tool:'suction',toolActive:true};
 const arm=normalizeManipulator(old);assert.deepEqual(arm.angles,[...old.angles,0]);assert.deepEqual(arm.targets,[...old.targets,0]);assert.equal(arm.toolActive,true);
 const bounded=normalizeManipulator({...old,angles:[...old.angles,300],targets:[...old.targets,-300]});assert.equal(bounded.angles[4],90);assert.equal(bounded.targets[4],-90);
 const parallel=normalizeManipulator({...old,kind:'parallel',angles:[...old.angles,80],targets:[...old.targets,80]});assert.equal(parallel.angles.length,4);assert.equal(parallel.targets.length,4);
 assert.equal(manipulatorJointCount('articulated'),5);assert.equal(manipulatorJointCount({manipulator:parallel}),4);
 const state={robot:{manipulator:{...old}},sim:{}};stepManipulator(state,1/120);assert.equal(state.robot.manipulator.angles.length,5);assert.equal(state.robot.manipulator.targets.length,5);
 assert.deepEqual(normalizeManipulator(JSON.parse(JSON.stringify(arm))),arm);
});

test('serial J5 rotates the real output flange about the tilted tool axis without changing TCP or J4 housing',()=>{
 const robot={manipulator:createManipulatorConfig('articulated')},model=createManipulatorModel(robot);
 for(const yaw of [-50,0,65])for(const tilt of [-35,0,40]){
  robot.manipulator.angles=[yaw,25,45,tilt,0];model.update({robot,sim:{}});model.group.updateMatrixWorld(true);
  const original=getManipulatorPose(robot),housing=model.parts.get('arm-wrist-roll'),output=model.parts.get('arm-wrist-output'),housingRotation=housing.quaternion.clone(),outputRotation=output.quaternion.clone();
  const marker=output.children.at(-1),markerBefore=marker.getWorldPosition(new THREE.Vector3());
  robot.manipulator.angles[4]=60;model.update({robot,sim:{}});model.group.updateMatrixWorld(true);const rotated=getManipulatorPose(robot);
  vectorNear(original.tcp,rotated.tcp);vectorNear(original.axis,rotated.axis);vectorNear(original.toolMount,rotated.toolMount);near(original.wrist.distanceTo(original.toolMount),MANIPULATOR_DIMENSIONS.wristExtension);
  const delta=original.toolRotation.clone().invert().multiply(rotated.toolRotation),expected=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/3);near(Math.abs(delta.dot(expected)),1);
  near(Math.abs(housing.quaternion.dot(housingRotation)),1);near(output.quaternion.angleTo(outputRotation),Math.PI/3);assert.ok(markerBefore.distanceTo(marker.getWorldPosition(new THREE.Vector3()))>.009);
 }
 measurements.rollAxis={sweepCases:9,wristExtensionMetres:MANIPULATOR_DIMENSIONS.wristExtension,rollDegrees:60};
});

test('real control DOM shows and updates J5, retains focused input, and binds manual J5 to main',()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document'),dom=new JSDOM('<main></main>');Object.defineProperty(globalThis,'document',{value:dom.window.document,configurable:true,writable:true});
 try{for(const kind of ['articulated','parallel']){
  const app=taskApplication(kind,'transfer'),root=dom.window.document.querySelector('main');root.innerHTML=manipulatorControlsHTML(app.state.robot);
  const controls=root.querySelectorAll('[data-arm-joint]');assert.equal(controls.length,kind==='articulated'?5:4);
  root.addEventListener('input',event=>{if(event.target.matches('[data-arm-joint]'))app.editManipulatorControlV18('joint',Number(event.target.dataset.armJoint),event.target.value);},{once:true});
  if(kind==='articulated'){
   const roll=controls[4];assert.equal(roll.getAttribute('aria-label'),'J5: Вращение кисти');assert.equal(roll.min,'-90');assert.equal(roll.max,'90');roll.value='37';roll.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(app.state.robot.manipulator.targets[4],37);assert.equal(app.projectData().robot.manipulator.angles[4],37);
   app.state.robot.manipulator.angles[4]=23;updateManipulatorControls(root,app.state);assert.equal(root.querySelector('[data-arm-angle-output="4"]').textContent,'23°');assert.equal(roll.value,'37');
   roll.focus();roll.value='12';app.state.robot.manipulator.targets[4]=49;updateManipulatorControls(root,app.state);assert.equal(roll.value,'12','runtime updates preserve an actively edited slider');roll.blur();updateManipulatorControls(root,app.state);assert.equal(roll.value,'49');
  }else assert.equal(app.editManipulatorControlV18('joint',4,40),false);
 }}finally{dom.window.close();if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;}
});

test('actual main saves authored J5 through manual preview, program execution, pause, stop, reset and import',()=>{
 const app=taskApplication('articulated','transfer'),state=app.state;assert.equal(app.editManipulatorControlV18('joint',4,37),true);
 for(let i=0;i<100;i++)stepSimulation(state,1/120,idle);near(state.robot.manipulator.angles[4],37);
 state.program=normalizeProgramV14({control:'simple',workspace:{setup:[{id:'j5',type:'asa_robot_joint_set',fields:{JOINT:'5'},inputs:{ANGLE:{type:'asa_number',fields:{VALUE:-50}}}},{id:'hold',type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:{type:'asa_number',fields:{VALUE:5}}}}],loop:[]}});
 app.play();for(let i=0;i<40;i++)stepSimulation(state,1/120,{...idle,programStep:dt=>app.programDriveStep(dt)});assert.ok(state.robot.manipulator.angles[4]<30);near(state.robot.manipulator.targets[4],-50);
 const assertSaved=()=>{const live=plain(state.robot.manipulator),saved=app.projectData();near(saved.robot.manipulator.angles[4],37);near(saved.robot.manipulator.targets[4],37);const reopened=app.validateProject(plain(saved));assert.equal(reopened.robot.manipulator.angles.length,5);near(reopened.robot.manipulator.angles[4],37);assert.deepEqual(plain(state.robot.manipulator),live);};
 assertSaved();app.pause();const held=state.robot.manipulator.angles[4];for(let i=0;i<30;i++)stepSimulation(state,1/120,idle);near(state.robot.manipulator.angles[4],held);assertSaved();app.play();near(state.robot.manipulator.targets[4],-50);app.stop();near(state.robot.manipulator.targets[4],state.robot.manipulator.angles[4]);assertSaved();app.reset();near(state.robot.manipulator.angles[4],37);assertSaved();
});

test('all task poses have exact vertical tool solutions and unreachable requests fail explicitly',()=>{
 let poses=0,maxHeightDeviation=0;
 for(const kind of taskArms){
  assert.equal(solveManipulatorTopPoseV19(kind,{x:2,z:-2,height:.02}),null);assert.equal(solveManipulatorTopPoseV19(kind,{x:0,z:-.2,height:-1}),null);assert.equal(solveManipulatorTopPoseV19(kind,{x:0,z:-.2,height:NaN}),null);
  for(const task of ['transfer','sort','draw']){
   const layout=manipulatorTaskLayoutV19(kind,task),robot={manipulator:{...createManipulatorConfig(kind),tool:layout.tool}};
   const verify=(angles,target,height)=>{robot.manipulator.angles=angles;const pose=getManipulatorPose(robot);vectorNear(pose.axis,new THREE.Vector3(0,-1,0));near(pose.tcp.x,target.x);near(pose.tcp.z,target.z);near(pose.tcp.y,height);assert.equal(angles.length,layout.kind==='articulated'?5:4);angles.forEach((angle,index)=>assert.ok(angle>=MANIPULATOR_LIMITS[index][0]&&angle<=MANIPULATOR_LIMITS[index][1]));poses++;};
   for(const item of layout.items){verify(item.pickup,item.source,item.size);verify(item.release,item.target,item.size);verify(item.approach,item.source,item.size+(task==='sort'?.06:.065));verify(item.aboveTarget,item.target,item.size+(task==='sort'?.06:.065));}
   if(layout.drawing){const drawing=layout.drawing;drawing.poses.forEach((pose,index)=>verify(pose,drawing.points[index],drawing.height));for(let index=1;index<drawing.poses.length;index++)for(let step=0;step<=20;step++){robot.manipulator.angles=drawing.poses[index].map((angle,j)=>drawing.poses[index-1][j]+(angle-drawing.poses[index-1][j])*step/20);const pose=getManipulatorPose(robot);maxHeightDeviation=Math.max(maxHeightDeviation,Math.abs(pose.tcp.y-drawing.height));assert.ok(pose.tcp.y>=.0002&&pose.tcp.y<=.003,'continuous motion stays in the real pen contact band');}}
  }
 }
 assert.ok(maxHeightDeviation<.00007);measurements.inverseKinematics={poses,maxHeightDeviationMetres:maxHeightDeviation};
});

test('all nine fields load and roundtrip finite programs with the right arm, tool and unchanged 256-node budget',()=>{
 for(const kind of taskArms)for(const task of ['transfer','sort','draw']){
  const app=taskApplication(kind,task),layout=manipulatorTaskLayoutV19(kind,task),program=normalizeProgramV14(app.state.program),nodes=countNodes(program.workspace);
  assert.ok(nodes<=PROGRAM_LIMITS.nodes);assert.deepEqual(plain(program.workspace),plain(normalizeProgramV14({workspace:manipulatorTaskProgramV19(kind,task)}).workspace));assert.equal(program.workspace.loop.length,0);
  const roundtrip=normalizeProgramV14({control:'simple',workspace:{scratch:programToScratchStateV15(program.workspace,'simple')}});assert.deepEqual(semanticGraph(roundtrip.workspace),semanticGraph(program.workspace));
  assert.equal(PROGRAM_LIMITS.nodes,256);assert.equal(PROGRAM_LIMITS.depth,8);assert.equal(app.state.robot.manipulator.tool,layout.tool);assert.equal(app.state.robot.manipulator.kind,layout.kind);assert.equal(app.state.robot.manipulator.profile,layout.profile);assert.equal(app.state.robot.manipulator.angles.length,layout.kind==='articulated'?5:4);assert.equal(program.control,'simple');assert.equal(program.mode,'blocks');assert.ok(app.state.field.courseNote.startsWith(layout.instruction));assert.equal(app.state.field.shape,'circle');assert.equal(app.state.field.border,true);assert.ok(app.state.field.width>=1.2);
  assert.equal(app.state.objects.filter(object=>object.material==='foam').length,layout.items.length);if(task==='draw'){assert.equal(app.state.objects.filter(object=>object.type==='zone').length,0);assert.equal(app.state.lines.filter(line=>line.role==='arm-draw-guide').length,1);}
  measurements.programs.push({kind,task,nodes,statements:program.workspace.setup.length,points:layout.drawing?.points.length||0});
 }
});

for(const kind of taskArms)for(const task of ['transfer','sort'])test(`${kind}/${task}: native editor roundtrip, actual main and VM grasp, lift, rotate, release and settle every cube`,async()=>{
 const app=taskApplication(kind,task),state=app.state,layout=manipulatorTaskLayoutV19(kind,task),picked=new Set(),peaks=new Map(),previous=new Map();let blocked=0,maxTravelPerStep=0,maxHeldRoll=0;
 await openTaskInNativeEditor(app,kind+'/'+task);
 const cubes=layout.items.map(item=>state.objects.find(object=>object.id===item.cubeId));for(const object of cubes)previous.set(object.id,[object.x,object.y,object.z]);
 executeTask(app,{afterStep:()=>{
  const held=state.sim.manipulatorTool?.heldObjectId;if(held){picked.add(held);maxHeldRoll=Math.max(maxHeldRoll,Math.abs(state.robot.manipulator.angles.at(-1)));}if(state.sim.armBlocked)blocked++;
  for(const object of cubes){peaks.set(object.id,Math.max(peaks.get(object.id)||0,object.y));const p=previous.get(object.id);maxTravelPerStep=Math.max(maxTravelPerStep,Math.hypot(object.x-p[0],object.y-p[1],object.z-p[2]));previous.set(object.id,[object.x,object.y,object.z]);}
 }});
 assert.equal(blocked,0);assert.equal(picked.size,layout.items.length);assert.equal(getPhysicsDiagnostics(state).activeConstraints,0);assert.equal(state.sim.manipulatorTask.finished,true);assert.equal(state.sim.manipulatorTask.total,layout.items.length);assert.deepEqual(state.sim.manipulatorTask.completed,cubes.map(object=>object.id));assert.ok(state.sim.manipulatorTask.finishTime<state.sim.time);assert.equal(state.sim.experienceEvents.filter(event=>event.type==='finish').length,1);assert.ok(maxTravelPerStep<.01,'small continuous rigid-body steps, no placement teleport');if(task==='sort')assert.ok(maxHeldRoll>40,'wrist rotation carries a held object');
 const results=cubes.map((object,index)=>{const target=layout.items[index].target,error=Math.hypot(object.x-target.x,object.z-target.z);assert.ok(error<.001);assert.ok(Math.abs(object.y)<.003);assert.ok(peaks.get(object.id)>.05);return{id:object.id,targetErrorMetres:error,peakHeightMetres:peaks.get(object.id)};});
 measurements.tasks.push({kind,task,timeSeconds:state.sim.time,picked:[...picked],maxTravelPerStep,maxHeldRoll,results});
 app.reset();assert.equal(state.sim.manipulatorTask.finished,false);assert.equal(state.sim.manipulatorTask.total,layout.items.length);assert.deepEqual(state.sim.manipulatorTask.completed,[]);
});

test('a real suction constraint transmits pure serial J5 rotation to its raised cube',()=>{
 const app=taskApplication('articulated','sort'),state=app.state,item=manipulatorTaskLayoutV19('articulated','sort').items[0],arm=state.robot.manipulator;
 arm.angles=[...item.pickup];arm.targets=[...item.pickup];resetSimulation(state);arm.toolActive=true;state.sim.running=true;
 for(let i=0;i<30;i++)stepSimulation(state,1/120,idle);assert.equal(state.sim.manipulatorTool.heldObjectId,item.cubeId);arm.targets=[...item.approach];for(let i=0;i<180;i++)stepSimulation(state,1/120,idle);
 const object=state.objects.find(object=>object.id===item.cubeId),position=new THREE.Vector3(object.x,object.y,object.z),before=new THREE.Quaternion().fromArray(fieldQuaternion(object)),tcp=getManipulatorPose(state.robot).tcp.clone();assert.ok(object.y>.05);
 arm.targets[4]=60;for(let i=0;i<180;i++)stepSimulation(state,1/120,idle);const afterRotation=new THREE.Quaternion().fromArray(fieldQuaternion(object));near(arm.angles[4],60);assert.equal(state.sim.manipulatorTool.heldObjectId,item.cubeId);assert.equal(getPhysicsDiagnostics(state).activeConstraints,1);vectorNear(getManipulatorPose(state.robot).tcp,tcp);vectorNear(new THREE.Vector3(object.x,object.y,object.z),position,.001);near(before.angleTo(afterRotation),Math.PI/3,.02);
 measurements.heldJ5={requestedDegrees:60,measuredDegrees:before.angleTo(afterRotation)*180/Math.PI,positionErrorMetres:position.distanceTo(new THREE.Vector3(object.x,object.y,object.z))};
});

for(const kind of taskArms)test(`${kind}/draw: native editor roundtrip and physical pen write one continuous contour, then lift without a fabricated score`,async()=>{
 const app=taskApplication(kind,'draw'),state=app.state,drawing=manipulatorTaskLayoutV19(kind,'draw').drawing;let blocked=0;
 await openTaskInNativeEditor(app,kind+'/draw');
 executeTask(app,{afterStep:()=>{if(state.sim.armBlocked)blocked++;}});assert.equal(blocked,0);assert.equal(state.sim.manipulatorTask,undefined);assert.equal(state.sim.penStrokes.length,1);assert.equal(state.robot.manipulator.toolActive,false);assert.ok(getManipulatorToolPose(state.robot).tcp.y>.05);
 const stroke=state.sim.penStrokes[0],points=stroke.points.map(point=>({x:point[0],z:point[2]}));assert.equal(stroke.surfaceId,'field-floor');assert.ok(points.length>70);let maxError=0,maxGap=0;
 for(const [index,point]of points.entries()){const error=Math.min(...drawing.vertices.slice(1).map((b,i)=>distanceToSegment(point,drawing.vertices[i],b)));maxError=Math.max(maxError,error);near(stroke.points[index][1],.0005);if(index)maxGap=Math.max(maxGap,Math.hypot(point.x-points[index-1].x,point.z-points[index-1].z));}
 assert.ok(maxError<.0005,`physical contour deviation ${maxError}`);assert.ok(maxGap<.004,'continuous raster samples');assert.ok(Math.hypot(points[0].x-points.at(-1).x,points[0].z-points.at(-1).z)<.0015);
 for(const vertex of drawing.vertices)assert.ok(Math.min(...points.map(point=>Math.hypot(point.x-vertex.x,point.z-vertex.z)))<.0015,'every contour corner is reached');
 assert.equal(state.sim.experienceEvents.filter(event=>event.type==='finish').length,0);measurements.drawing.push({kind,timeSeconds:state.sim.time,points:points.length,maxContourErrorMetres:maxError,maxSampleGapMetres:maxGap});
 app.reset();assert.deepEqual(state.sim.penStrokes,[]);
});

test('editor placement and a removed cube cannot complete sorting; drawing without activation produces no ink',()=>{
 const app=taskApplication('parallel','sort'),state=app.state,layout=manipulatorTaskLayoutV19('parallel','sort');
 for(const item of layout.items){const object=state.objects.find(object=>object.id===item.cubeId);object.x=item.target.x;object.z=item.target.z;}
 resetSimulation(state);state.sim.running=true;for(let i=0;i<120;i++)stepSimulation(state,1/120,idle);assert.equal(state.sim.manipulatorTask.finished,false);assert.deepEqual(state.sim.manipulatorTask.completed,[]);
 state.objects=state.objects.filter(object=>object.id!=='arm-cube-2');resetSimulation(state);resetManipulatorTaskV17(state);assert.equal(state.sim.manipulatorTask.total,3);assert.equal(state.sim.manipulatorTask.finished,false);
 const draw=taskApplication('articulated','draw');draw.state.program.workspace.setup=draw.state.program.workspace.setup.filter(node=>node.type!=='asa_robot_tool_active'||node.fields.ACTIVE!=='ON');executeTask(draw);assert.deepEqual(draw.state.sim.penStrokes,[]);assert.equal(draw.state.sim.manipulatorTask,undefined);
});

const sources=['src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/manipulator-v15.js','src/manipulator-ui-v15.js','src/manipulator-v16.css','src/manipulator-task-v17.js','src/manipulator-task-runtime-v17.js','src/manipulator-physics-v16.js','src/manipulator-fields-v21.js','src/field-catalog-v9.js','src/physics.js','src/main.js','src/program-runtime-v14.js','src/program-editor-v14.js','src/program-scratch-adapter-v15.js','src/scratch-workspace-v15.js','src/field-properties-v10.js','qa/main-dependencies-v17.mjs','qa/scratch-dom-harness-v17.mjs','qa/manipulator-v19.test.mjs','package-lock.json'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)]));
after(()=>{
 const staleSources=sources.filter(path=>sourceSha256[path]!==sha(path));
 writeFileSync(new URL('../assets/validation/manipulator-v19.json',import.meta.url),JSON.stringify({revision:19,suite:'manipulator',passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,measurements,sourceSha256,staleSources,references:[{url:'https://docs.trossenrobotics.com/interbotix_xsarms_docs/specifications/rx150.html',usedFor:'Five-axis arrangement with independent wrist tilt and wrist rotation. Authored teaching dimensions and limits, no imported CAD.'},{url:'https://www.dobot-robots.com/products/education/magician.html',usedFor:'Four-axis educational parallel mechanism and interchangeable tools. Authored closed linkage geometry.'}],scope:'Actual production main handlers, five-axis migration, physical output flange, DOM controls, persistence and pause/reset, inverse geometry, nine finite programs under the unchanged shared node budget, actual native editor open and saved Scratch roundtrip, real rigid contacts and suction constraints, placement settling and real contact pen strokes. SVG geometry is a DOM boundary double; browser painting and physical hardware are separate checks.',nativeScratchRenderedDom:true,svgGeometryBoundaryDouble:true,browserLayoutTest:false,physicalDeviceTest:false},null,2)+'\n');
 rmSync(temporary,{recursive:true,force:true});
 assert.deepEqual(staleSources,[],'Tested sources must remain unchanged during the run');
});
