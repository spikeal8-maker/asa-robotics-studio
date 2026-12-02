import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties,createRobotModel} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts,getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {createFieldPresetV9,makeFieldObject,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {normalizeFieldImage,fieldImageStatus,ensureFieldImage} from '../src/field-image-v13.js';
import {normalizeProgramV14,resetProgramV14,stepProgramV14,generateProgramCodeV14,createProgramBlockV14} from '../src/program-runtime-v14.js';
import {createManipulatorConfig,MANIPULATOR_LIMITS,MANIPULATOR_DIMENSIONS,getManipulatorToolPose} from '../src/manipulator-v15.js';
import {manipulatorTaskLayoutV19} from '../src/manipulator-task-v17.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {createConstructorUI} from '../src/constructor-ui.js';

import {resetSimulation,stepSimulation,invalidateSimulation,getPhysicsDiagnostics} from '../src/physics.js';
import {createCircuitV14,circuitLayoutV14} from '../src/electronics-view-v14.js';
import {observationSnapshotV23} from '../src/observation-panels-v23.js';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'..');
const source=readFileSync(path.join(root,'src/main.js'),'utf8');
const checks=[],measurements={lifecycleCases:[],importCases:[],powerCases:[],armCases:[],toolCases:[],sourceCases:[],domCases:[]};
const plain=value=>JSON.parse(JSON.stringify(value));
const noop=()=>{};
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
const connections=['powered','motorLeft','motorRight','sensorConnected','lineSensorConnected'];
const flags=state=>({circuit:plain(state.circuit),powerSwitchOn:state.robot.powerSwitchOn,accessoryPowerOn:state.robot.accessoryPowerOn});
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
function actualFunction(name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
  for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
    const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
  }
  throw Error('Cannot extract '+name);
}
function application({arm=null,mode='blocks',control='simple'}={}){
  const messages=[];
  const context=vm.createContext({...MAIN_DEPENDENCIES_V17,structuredClone,SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,readAssemblySettings,migrateStarterLayoutV8,createFieldPresetV9,makeFieldObject,normalizeFieldObject,normalizeFieldMark,normalizeFieldImage,fieldImageStatus,ensureFieldImage,normalizeProgramV14,resetProgramV14,stepProgramV14,createManipulatorConfig,MANIPULATOR_LIMITS,invalidateSimulation,
    ...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus'].map(name=>[name,noop])),toast:message=>messages.push(message),window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation}}});
  const names=['normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','togglePause','play','reset','programDriveStep','commands','togglePowerSwitch','markDirty','validateProject'];
  if(source.includes('function updateProjectDirtyV25('))names.push('updateProjectDirtyV25');
  vm.runInContext(names.map(actualFunction).join('\n')+'\n'+source.slice(source.indexOf('const clone='),source.indexOf('function button(')),context);
  const state=vm.runInContext('state',context);
  if(arm)state.robot.manipulator=createManipulatorConfig(arm);
  state.field={...state.field,width:3,depth:3,border:false,start:{x:0,z:0,yaw:0}};
  state.program=normalizeProgramV14({mode,control,workspace:{version:1,setup:[],loop:[wait(30)]}});
  if(mode!=='blocks')setSource(state,generateProgramCodeV14(state.program,state.robot,mode));
  resetSimulation(state);
  return {context,state,messages,call:(name,...args)=>context[name](...args),setLexical(name,value){context.fixtureValue=value;vm.runInContext(name+'=fixtureValue',context);delete context.fixtureValue;},reopen(project){context.fixtureValue=project;vm.runInContext('Object.assign(state,validateProject(fixtureValue));baselineObjects=clone(state.objects);state.sim=defaultSim();window.Robotics3D.resetSimulation(state)',context);delete context.fixtureValue;}};
}
function wait(seconds){const block=createProgramBlockV14('asa_wait');block.inputs.TIME=number(seconds);return block;}
function number(value){return{type:'asa_number',fields:{VALUE:value}};}
function block(type,inputs={},fields={}){return{...createProgramBlockV14(type),inputs,fields};}
function setSource(state,text){state.program.codeDrafts={...state.program.codeDrafts,[programCodeKeyV17(state.program,state.robot,state.program.mode)]:{text,origin:'custom'}};}
function run(state,seconds,commands=idle){for(let i=0;i<Math.round(seconds*120);i++)stepSimulation(state,1/120,commands);}
function pureProject({arm=null,objects=[],...settings}={}){
  const state={robot:normalizeCatalogRobot({parts:defaultRobotParts(),placements:{},...settings}),sim:{},objects:plain(objects),field:{width:3,depth:3,start:{x:0,z:0,yaw:0},border:false},lines:[],circuit:Object.fromEntries(connections.map(k=>[k,true]))};
  if(arm)state.robot.manipulator=createManipulatorConfig(arm);
  resetSimulation(state);return state;
}
async function check(name,run){try{await run();checks.push({name,passed:true});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,error:error.message,stack:error.stack});console.log('FAIL '+name+': '+error.message);}}

await check('Run, Pause/Resume and Stop/Run preserve all five connections and both installed switches across visible sources and robot families',()=>{
  for(const arm of [null,'articulated','parallel','arm-articulated-long'])for(const control of ['simple','arduino'])for(const mode of ['blocks','python','cpp']){
    const h=application({arm,mode,control}),s=h.state;
    for(const key of connections)s.circuit[key]=false;
    s.robot.powerSwitchOn=false;s.robot.accessoryPowerOn=false;
    const before=flags(s);
    for(const action of ['play','pause','togglePause','stop','play']){h.call(action);assert.deepEqual(flags(s),before,`${arm||'mobile'}/${control}/${mode}/${action}`);}
    assert.equal(s.sim.running,true,h.messages.join('; '));
    measurements.lifecycleCases.push({arm:arm||'mobile',control,mode,actions:5});
  }
});

await check('each imported false connection and installed switch survives actual project validation, Run, save and reopen',()=>{
  for(const key of [...connections,'powerSwitchOn','accessoryPowerOn']){
    const h=application(),saved=h.call('projectData');
    if(connections.includes(key))saved.circuit[key]=false;else saved.robot[key]=false;
    h.reopen(JSON.parse(JSON.stringify(saved)));const before=flags(h.state);
    assert.equal(connections.includes(key)?h.state.circuit[key]:h.state.robot[key],false,key);
    h.call('play');assert.deepEqual(flags(h.state),before,key+' Run');
    const next=h.call('projectData');h.reopen(JSON.parse(JSON.stringify(next)));assert.deepEqual(flags(h.state),before,key+' reopened');
    measurements.importCases.push(key);
  }
});

await check('actual wheel physics respects main supply, individual motor links and auxiliary-only servo power',()=>{
  for(const disabled of ['powered','powerSwitchOn','motorLeft','motorRight','bothMotors','accessoryPowerOn']){
    const h=application(),s=h.state;
    s.program=normalizeProgramV14({mode:'blocks',control:'simple',workspace:{setup:[block('robot_wheels',{LEFT:number(70),RIGHT:number(70)}),block('robot_servo',{ANGLE:number(90)}),wait(30)],loop:[]}});
    if(disabled==='bothMotors')s.circuit.motorLeft=s.circuit.motorRight=false;
    else if(connections.includes(disabled))s.circuit[disabled]=false;else s.robot[disabled]=false;
    h.call('play');const before=flags(s);run(s,1,h.call('commands'));
    assert.deepEqual(flags(s),before,disabled);
    if(['powered','powerSwitchOn','bothMotors'].includes(disabled)){near(s.sim.wheelAngleL,0);near(s.sim.wheelAngleR,0);near(s.sim.x,0);near(s.sim.z,0);}
    if(disabled==='motorLeft'){near(s.sim.wheelAngleL,0);assert.ok(Math.abs(s.sim.wheelAngleR)>.1);}
    if(disabled==='motorRight'){near(s.sim.wheelAngleR,0);assert.ok(Math.abs(s.sim.wheelAngleL)>.1);}
    if(['powered','powerSwitchOn','accessoryPowerOn'].includes(disabled))near(s.sim.servoAngle,0);
    if(disabled==='accessoryPowerOn'){assert.ok(Math.abs(s.sim.wheelAngleL)>.1);assert.ok(Math.abs(s.sim.wheelAngleR)>.1);}
    measurements.powerCases.push({disabled,left:s.sim.wheelAngleL,right:s.sim.wheelAngleR,servo:s.sim.servoAngle});
  }
});

await check('SG90 already uses main and auxiliary gates while direct paused actuation resumes from its held physical angle',()=>{
  const s=pureProject({accessoryPowerOn:false});s.robot.servoAngle=90;run(s,.5);near(s.sim.servoAngle,0);near(s.sim.time,0);
  s.robot.accessoryPowerOn=true;run(s,.5);near(s.sim.servoAngle,60);near(s.sim.time,0);
  s.robot.powerSwitchOn=false;run(s,.5);near(s.sim.servoAngle,60);s.robot.powerSwitchOn=true;run(s,.5);near(s.sim.servoAngle,90);
});

await check('all arm variants honor main, circuit and caller power in running and paused physics without stopping passive bodies',()=>{
  for(const arm of ['articulated','parallel','arm-articulated-long'])for(const gate of ['switch','circuit','commands'])for(const running of [false,true]){
    const s=pureProject({arm,objects:[{id:'falling',type:'block',material:'foam',width:.04,depth:.04,height:.04,x:.8,z:.8,y:.3,color:'#6485d9'}]}),a=s.robot.manipulator;
    const before=plain(a.angles),gripper=a.gripper,initialHeight=s.objects[0].y;
    a.targets[0]=30;a.targetGripper=.2;s.sim.running=running;
    if(gate==='switch')s.robot.powerSwitchOn=false;if(gate==='circuit')s.circuit.powered=false;
    const command={...idle,powered:gate!=='commands'};
    run(s,.6,command);assert.deepEqual(a.angles,before,arm+'/'+gate+'/'+running);near(a.gripper,gripper);
    assert.ok(s.objects[0].y<initialHeight-.15,'passive body must settle while arm supply is off');
    if(!running)near(s.sim.time,0);else assert.ok(s.sim.time>.59);
    s.robot.powerSwitchOn=true;s.circuit.powered=true;run(s,.2,idle);assert.ok(Math.abs(a.angles[0]-before[0])>1,'re-enabled physical joint moves');
    measurements.armCases.push({arm,gate,running,settledY:s.objects[0].y,resumedJoint:a.angles[0]});
  }
});

await check('the separate auxiliary switch does not invent an arm supply connection absent from the existing fixed diagram',()=>{
  const s=pureProject({arm:'articulated',accessoryPowerOn:false});s.robot.manipulator.targets[0]=20;s.sim.running=true;run(s,.3);assert.ok(s.robot.manipulator.angles[0]>1);
  const diagram=circuitLayoutV14(s);assert.equal(diagram.mode,'manipulator');assert.ok(diagram.wires.some(w=>w.owners.includes('arm-power')));assert.ok(!diagram.wires.some(w=>w.owners.includes('auxSwitch')));
});

await check('program dispatch cannot mutate unpowered arm actuator requests or SG90, in Blocks, Python and C++',()=>{
  for(const mode of ['blocks','python','cpp'])for(const arm of [null,'articulated']){
    const h=application({arm,mode}),s=h.state;
    const setup=arm?[block('asa_robot_joint_set',{ANGLE:number(25)},{JOINT:'1'}),block('asa_robot_tool',{}, {TOOL:'pen'}),block('asa_robot_tool_active',{}, {ACTIVE:'ON'}),block('asa_robot_gripper',{GRIPPER:number(10)})]:[block('robot_servo',{ANGLE:number(125)})];
    s.program=normalizeProgramV14({mode,control:'simple',workspace:{setup:[...setup,wait(30)],loop:[]}});if(mode!=='blocks')setSource(s,generateProgramCodeV14(s.program,s.robot,mode));
    s.robot.powerSwitchOn=false;h.call('play');const before=arm?plain(s.robot.manipulator):s.robot.servoAngle;
    h.call('programDriveStep',1/120);assert.equal(s.sim.running,true,h.messages.join('; '));assert.deepEqual(arm?plain(s.robot.manipulator):s.robot.servoAngle,before,mode+'/'+arm);
    measurements.sourceCases.push({mode,arm:arm||'mobile',gate:'main'});
  }
});

await check('visible Python and C++ execute their own drive and servo commands while the independent Blocks graph stays unchanged',()=>{
  for(const mode of ['python','cpp']){
    const h=application({mode}),s=h.state;
    s.program=normalizeProgramV14({mode,control:'simple',workspace:{setup:[block('robot_wheels',{LEFT:number(-60),RIGHT:number(-60)}),block('robot_servo',{ANGLE:number(20)}),wait(30)],loop:[]}});
    const other=normalizeProgramV14({control:'simple',workspace:{setup:[block('robot_wheels',{LEFT:number(60),RIGHT:number(60)}),block('robot_servo',{ANGLE:number(100)}),wait(30)],loop:[]}});
    setSource(s,generateProgramCodeV14(other,s.robot,mode));const graph=plain(s.program.workspace);h.call('play');run(s,.5,h.call('commands'));
    assert.equal(s.sim.programRuntime?.sourceAuthority,'text');assert.ok(s.sim.wheelAngleL>0);assert.ok(s.sim.wheelAngleR>0);assert.ok(s.sim.servoAngle>20);assert.deepEqual(plain(s.program.workspace),graph);assert.equal(s.robot.servoAngle,100);
  }
});

await check('a malformed visible source fails closed without running the independent moving graph or altering switch flags',()=>{
  for(const mode of ['python','cpp']){
    const h=application({mode}),s=h.state;
    s.program=normalizeProgramV14({mode,control:'simple',workspace:{setup:[block('robot_wheels',{LEFT:number(80),RIGHT:number(80)}),wait(30)],loop:[]}});setSource(s,mode==='python'?'def setup(\n    robot.wheels(80, 80)':'void setup( { robot.wheels(80, 80);');
    s.circuit.motorRight=false;s.robot.accessoryPowerOn=false;const before=flags(s);h.call('play');assert.equal(s.sim.running,false);assert.ok(s.sim.programRuntime?.error);assert.deepEqual(flags(s),before);run(s,.25,h.call('commands'));near(s.sim.wheelAngleL,0);near(s.sim.wheelAngleR,0);
  }
});

await check('an actual Blocks runtime error safely stops motor commands and keeps power choices',()=>{
  const h=application(),s=h.state;s.program=normalizeProgramV14({mode:'blocks',control:'simple',workspace:{setup:[block('robot_wheels',{LEFT:number(60),RIGHT:number(60)}),wait(.1),block('asa_robot_joint_set',{ANGLE:number(10)},{JOINT:'1'})],loop:[]}});
  s.robot.accessoryPowerOn=false;const before=flags(s);h.call('play');run(s,.5,h.call('commands'));assert.equal(s.sim.running,false);assert.ok(s.sim.programRuntime?.error);near(s.sim.left,0);near(s.sim.right,0);assert.deepEqual(flags(s),before);
});

await check('a finish records the crossing while the visible program continues and later performs its own stop',()=>{
  const h=application(),s=h.state;s.objects=[normalizeFieldObject({id:'s5-finish',type:'zone',zoneType:'finish',x:0,z:-.35,width:.3,depth:.3},'s5-finish',s.field)];
  s.field.stopAtFinish=true;
  s.program=normalizeProgramV14({mode:'blocks',control:'simple',workspace:{setup:[block('robot_wheels',{LEFT:number(65),RIGHT:number(65)}),wait(4),block('robot_stop')],loop:[]}});
  resetSimulation(s);h.call('play');const command=h.call('commands');
  for(let i=0;i<480&&!s.sim.course?.finished;i++)stepSimulation(s,1/120,command);
  assert.equal(s.sim.course?.finished,true);assert.equal(s.sim.running,true);assert.ok(s.sim.left>0&&s.sim.right>0);const finishTime=s.sim.course.finishTime;
  for(let i=0;i<600&&s.sim.running;i++)stepSimulation(s,1/120,command);
  assert.equal(s.sim.running,false);assert.equal(s.sim.programRuntime?.done,true);assert.equal(s.sim.course.stop?.source,'program');assert.ok(s.sim.time>finishTime);near(s.sim.left,0);near(s.sim.right,0);
  measurements.sourceCases.push({finishTime,stopTime:s.sim.time,stopSource:s.sim.course.stop.source});
});

function taskState(arm,task){const preset=createFieldPresetV9((arm.startsWith('arm-')?arm:'arm-'+arm)+(task==='transfer'?'':'-'+task));const state=pureProject({arm});state.field=preset.field;state.objects=plain(preset.objects);state.lines=plain(preset.lines);state.robot.manipulator.tool=manipulatorTaskLayoutV19(arm,task).tool;resetSimulation(state);return state;}

await check('unpowered suction cannot create a contact constraint',()=>{
  const s=taskState('articulated','sort'),item=manipulatorTaskLayoutV19('articulated','sort').items[0],a=s.robot.manipulator;
  a.angles=[...item.pickup];a.targets=[...item.pickup];a.toolActive=true;s.robot.powerSwitchOn=false;resetSimulation(s);s.sim.running=true;run(s,.25);
  assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.equal(s.sim.manipulatorTool?.heldObjectId,null);assert.equal(s.sim.manipulatorTool?.status,'power-off');
});

await check('cutting vacuum power releases a real raised cube into unchanged passive physics and holds the arm pose',()=>{
  const s=taskState('articulated','sort'),item=manipulatorTaskLayoutV19('articulated','sort').items[0],a=s.robot.manipulator;
  a.angles=[...item.pickup];a.targets=[...item.pickup];resetSimulation(s);a.toolActive=true;s.sim.running=true;run(s,.25);assert.equal(s.sim.manipulatorTool?.heldObjectId,item.cubeId);assert.equal(getPhysicsDiagnostics(s).activeConstraints,1);
  a.targets=[...item.approach];run(s,1.5);const object=s.objects.find(o=>o.id===item.cubeId),height=object.y;assert.ok(height>.05);const pose=plain(a.angles);
  s.robot.powerSwitchOn=false;run(s,.8);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.equal(s.sim.manipulatorTool?.heldObjectId,null);assert.ok(object.y<height-.03);assert.deepEqual(a.angles,pose);assert.equal(a.toolActive,true,'requested activation survives; supply determines actual attachment');
  measurements.toolCases.push({tool:'suction',heightBefore:height,heightAfter:object.y});
});

await check('a powered-off gripper keeps its frozen physical jaw hold until power permits an actual opening',()=>{
  const s=pureProject({arm:'parallel'}),a=s.robot.manipulator,tool=getManipulatorToolPose(s.robot);
  s.objects=[{id:'held-ball',type:'ball',x:tool.gripCenter.x,z:tool.gripCenter.z,y:tool.gripCenter.y-.02,radius:.02,mass:.01,material:'plastic'}];
  resetSimulation(s);a.targetGripper=0;run(s,.1);assert.equal(getPhysicsDiagnostics(s).activeConstraints,1);a.targets[2]=-5;run(s,1);assert.ok(s.objects[0].y>.05);
  const pose=plain(a.angles),opening=a.gripper;s.robot.powerSwitchOn=false;a.targetGripper=1;run(s,.3);assert.equal(getPhysicsDiagnostics(s).activeConstraints,1);assert.equal(s.sim.manipulatorTool.heldObjectId,'held-ball');near(a.gripper,opening);assert.deepEqual(a.angles,pose);
  s.robot.powerSwitchOn=true;run(s,.6);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.equal(s.sim.manipulatorTool.heldObjectId,null);assert.ok(s.objects[0].y<.003);
});

await check('power-off prevents new pen strokes without deleting existing physical ink',()=>{
  const s=taskState('articulated','draw'),drawing=manipulatorTaskLayoutV19('articulated','draw').drawing,a=s.robot.manipulator;
  a.angles=[...drawing.poses[0]];a.targets=[...a.angles];a.toolActive=true;resetSimulation(s);s.sim.running=true;s.robot.powerSwitchOn=false;run(s,.1);assert.equal(s.sim.penStrokes?.length||0,0);
  s.robot.powerSwitchOn=true;a.targets=[...drawing.poses[1]];run(s,.2);assert.ok(s.sim.penStrokes?.length>0,'real pen contact should write');const ink=plain(s.sim.penStrokes);
  s.robot.powerSwitchOn=false;a.targets=[...drawing.poses[2]];run(s,.3);assert.deepEqual(s.sim.penStrokes,ink);measurements.toolCases.push({tool:'pen',strokes:ink.length,points:ink.reduce((n,x)=>n+x.points.length,0),tcpY:getManipulatorToolPose(s.robot).tcp.y});
});

await check('existing absent-switch migration remains a bypass instead of inventing an inaccessible off control',()=>{
  const s=normalizeCatalogRobot({parts:{...defaultRobotParts(),powerSwitch:null,auxSwitch:null},powerSwitchOn:false,accessoryPowerOn:false});assert.equal(s.powerSwitchOn,true);assert.equal(s.accessoryPowerOn,true);
});

function domEnvironment(){
  const dom=new JSDOM('<div id="constructor"></div><div id="circuit"></div>',{pretendToBeVisual:true});const observer=class{observe(){}disconnect(){}};
  const values={window:dom.window,document:dom.window.document,ResizeObserver:observer,IntersectionObserver:observer,requestAnimationFrame:()=>1,cancelAnimationFrame:noop};const original={};
  for(const [key,value]of Object.entries(values)){original[key]=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});}
  dom.window.HTMLCanvasElement.prototype.getContext=kind=>kind==='2d'?{createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData:noop}:null;
  return{dom,document:dom.window.document,dispose(){dom.window.close();for(const key of Object.keys(values)){if(original[key])Object.defineProperty(globalThis,key,original[key]);else delete globalThis[key];}}};
}

await check('the real switch card, circuit, observation and 3D rocker agree after switch clicks and Run transitions',()=>{
  const env=domEnvironment();let ui,circuit;try{
    const h=application(),s=h.state;s.tab='robot';const host=env.document.querySelector('#constructor'),view=env.document.querySelector('#circuit');
    circuit=createCircuitV14(view,{state:s});const model=createRobotModel(s.robot);h.context.refreshViews=()=>{circuit.setState(s);model.update(s);};
    ui=createConstructorUI({getState:()=>s,onPowerSwitch:slot=>h.call('togglePowerSwitch',slot)});h.setLexical('constructorUI',ui);ui.render(null,host);
    for(const slot of ['powerSwitch','auxSwitch']){
      ui.chooseComponent(s.robot.parts[slot],slot);let button=host.querySelector('[data-cu-action="power-switch"]');assert.ok(button);button.click();
      const key=slot==='auxSwitch'?'accessoryPowerOn':'powerSwitchOn';assert.equal(s.robot[key],false);const before=flags(s);
      for(const action of ['play','pause','togglePause','stop','play']){h.call(action);assert.deepEqual(flags(s),before,slot+'/'+action);button=host.querySelector('[data-cu-action="power-switch"]');assert.equal(button.getAttribute('aria-pressed'),'false');assert.match(button.textContent,/выключен/);}
      const rocker=model.parts.get(slot)?.getObjectByName('switch-rocker');assert.ok(rocker);assert.ok(rocker.rotation.x<0);
      if(slot==='powerSwitch'){assert.equal(view.querySelector('.circuit-power-label b').textContent,'Питание отключено');assert.equal(observationSnapshotV23('electronics',s)[0].text,'Пит. —');}
      else {assert.equal(view.querySelector('[data-servo-readout]').textContent,'Пит. —');assert.equal(view.querySelector('[data-servo-readout]').getAttribute('aria-label'),'Питание сервопривода отключено');}
      h.call('stop');button.click();assert.equal(s.robot[key],true);measurements.domCases.push(slot);
    }
  }finally{ui?.disposeViews();circuit?.dispose?.();env.dispose();}
});

await check('the fixed diagram removes all explicitly disconnected imported motor and sensor links and restores them on reconnection',()=>{
  const env=domEnvironment();let circuit;try{
    const h=application(),s=h.state,host=env.document.querySelector('#circuit');circuit=createCircuitV14(host,{state:s});
    const layout=circuitLayoutV14(s),mapping={motorLeft:'motor-left',motorRight:'motor-right',sensorConnected:'sensor',lineSensorConnected:'line-sensor'};
    for(const [flag,owner]of Object.entries(mapping)){
      const ids=layout.wires.filter(w=>w.owners.includes(owner)).map(w=>w.id);assert.ok(ids.length,owner);assert.ok(ids.every(id=>host.querySelector('[data-wire="'+id+'"]')),owner+' initial');
      s.circuit[flag]=false;circuit.setState(s);assert.ok(ids.every(id=>!host.querySelector('[data-wire="'+id+'"]')),flag+' disconnected');
      s.circuit[flag]=true;circuit.setState(s);assert.ok(ids.every(id=>host.querySelector('[data-wire="'+id+'"]')),flag+' restored');
    }
  }finally{circuit?.dispose?.();env.dispose();}
});

await check('an unpowered arm observation reports actual stopped supply rather than pending-target motion or energized vacuum',()=>{
  const s=pureProject({arm:'articulated',powerSwitchOn:false});s.robot.manipulator.targets[0]=30;s.robot.manipulator.tool='suction';s.robot.manipulator.toolActive=true;
  const facts=observationSnapshotV23('robot',s);assert.equal(facts[0].text,'Пит. —');assert.match(facts[0].detail,/Питание приводов отключено/);assert.equal(facts[1].detail,'Присоска без питания');assert.equal(observationSnapshotV23('electronics',s)[0].text,'Пит. —');
});

await check('power transitions do not change authored masses, mechanism dimensions, field geometry or contact parameters',()=>{
  const s=pureProject({arm:'articulated'}),before={mass:plain(getRobotMassProperties(s.robot)),dimensions:plain(MANIPULATOR_DIMENSIONS),field:plain(s.field)};
  s.robot.manipulator.targets[0]=30;s.robot.powerSwitchOn=false;s.sim.running=true;run(s,.2);s.robot.powerSwitchOn=true;run(s,.2);
  assert.deepEqual(plain(getRobotMassProperties(s.robot)),before.mass);assert.deepEqual(plain(MANIPULATOR_DIMENSIONS),before.dimensions);assert.deepEqual(plain(s.field),before.field);
});

const sha=filename=>createHash('sha256').update(readFileSync(filename)).digest('hex');
const productFiles=['main.js','physics.js','manipulator-physics-v16.js','electronics-view-v14.js','observation-panels-v23.js'];
const dependencies=['catalog.js','robot-model.js','manipulator-v15.js','field-properties-v10.js','drive-model-v17.js','line-sensor-v18.js','line-sensor-v19.js','program-runtime-v14.js','program-source-runtime-v17.js','program-source-compiler-v17.js','layout-settings-v6.js','constructor-ui.js','manipulator-task-v17.js'];
const report={revision:25,suite:'power',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256:Object.fromEntries(productFiles.map(name=>['src/'+name,sha(path.join(root,'src',name))])),dependencySha256:{...Object.fromEntries(dependencies.map(name=>['src/'+name,sha(path.join(root,'src',name))])), 'qa/main-dependencies-v17.mjs':sha(path.join(root,'qa/main-dependencies-v17.mjs'))},testSha256:sha(fileURLToPath(import.meta.url)),scope:'Actual main functions extracted without rewriting; real production block/source runtimes, migrations, CANNON physics, optical sampling and DOM controls. Only browser rendering/notification boundaries are doubled. Live cloud UI, browser layout and graphics hardware are separate checks.'};
writeFileSync(path.join(root,'assets/validation/power-v25.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({suite:'power',passed:report.passed,failed:report.failed,measurements:Object.fromEntries(Object.entries(measurements).map(([k,v])=>[k,v.length]))},null,2));
if(report.failed)process.exitCode=1;
