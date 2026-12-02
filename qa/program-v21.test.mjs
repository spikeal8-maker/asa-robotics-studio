import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {programSensorCapabilitiesV20,programSensorBlockAvailableV20,installManipulatorInputsV20,manipulatorInputSnapshotV20,readManipulatorInputV20} from '../src/manipulator-inputs-v20.js';
import {createStudioInputControlsV21} from '../src/studio-input-controls-v21.js';
import {PROGRAM_EXAMPLES_V21,programExamplesV21,programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {normalizeProgramV14,stepProgramV14,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {studentProjectTransportV17} from '../src/program-student-policy-v17.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCommandReferenceV17} from '../src/program-code-reference-v17.js';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {createManipulatorConfig,getManipulatorPose,setManipulatorTool,setManipulatorToolActive,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const root=path.resolve(new URL('../',import.meta.url).pathname),temporary=fs.mkdtempSync(path.join(os.tmpdir(),'asa-program-v21-'));
const files=['src/robot-presets-v14.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/manipulator-inputs-v20.js','src/studio-input-controls-v21.js','src/studio-input-controls-v21.css','src/program-examples-v21.js','src/program-editor-v14.js','src/program-runtime-v14.js','src/program-ui-state-v17.js','src/program-student-policy-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/program-source-runtime-v17.js','src/program-code-reference-v17.js','src/program-simple-v16.js','src/scratch-workspace-v15.js','src/physics.js','src/manipulator-v15.js','src/manipulator-physics-v16.js','src/robot-model.js','src/field-catalog-v9.js','src/course-lab-v21.js','src/field-zones-v17.js','src/main.js','qa/program-v21.test.mjs'];
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex'),sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)]));
const checks=[],failures=[],measurements={};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const wheel=()=>({parts:{sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000-analog'},lineSensorCount:2,inputs:{keyboard:true,pointer:true}});
const armConfigurations=['articulated','parallel',{kind:'articulated',profile:'long-reach'}];
const arm=kind=>({manipulator:{...createManipulatorConfig(kind),sensors:{keyboard:true,pointer:true,distance:true,color:true}}});
function state(robot=wheel(),mode='blocks',id='keyboard-drive',control='simple'){
  const workspace=programExampleWorkspaceV21(id,{robot,control}),program=normalizeProgramV14({mode,control,workspace,textStartMode:'blank'});
  if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text:generateProgramCodeV14(program,robot,mode,{runtimeOnly:true}),generatedFrom:''};
  return{robot,program,sim:{running:true,time:0,distance:1,lineReflectance:[.9,.9],lineAnalog:[921,921],lineSignals:[false,false],manipulatorSensors:{distanceCm:40,color:{r:40,g:80,b:120}},motorTelemetry:{left:{angleDeg:0,revolutions:0,powerW:0},right:{angleDeg:0,revolutions:0,powerW:0}}},circuit:{}};
}
function advance(s,dt=.01){const result=s.program.mode==='blocks'?stepProgramV14(s,dt):stepSourceProgramV17(s,dt);s.sim.time+=dt;return result;}
function applicationDrive(s){
  const source=fs.readFileSync(path.join(root,'src/main.js'),'utf8'),start=source.indexOf('function programDriveStep(');assert.ok(start>=0);let actual;
  for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const candidate=source.slice(start,end);try{new vm.Script('('+candidate+')');actual=candidate;break;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
  assert.ok(actual);return vm.runInNewContext('('+actual+')',{state:s,stepProgramV14,stepSourceProgramV17,MANIPULATOR_LIMITS,setManipulatorTool,setManipulatorToolActive,clamp:(n,min,max)=>Math.max(min,Math.min(max,n)),diagnostics:null,toast:()=>{},stop:()=>{s.sim.running=false;s.sim.paused=false;}});
}
function harness(s){
  const dom=new JSDOM('<div id="field"><canvas></canvas></div><textarea></textarea>',{pretendToBeVisual:true}),target=dom.window.document.getElementById('field');let active=true;
  dom.window.matchMedia=query=>({media:query,matches:true,addEventListener(){},removeEventListener(){}});
  const input=installManipulatorInputsV20({target,getState:()=>s,toField:(x,y)=>({x:x/100,z:y/100}),isActive:()=>active});
  const controls=createStudioInputControlsV21({container:target,input,getState:()=>s,isActive:()=>active});if(controls.element.querySelector('[data-screen-toggle]').getAttribute('aria-expanded')==='false')controls.element.querySelector('[data-screen-toggle]').click();
  function pointer(type,element,x=20,y=30,id=1,pointerType='touch'){const event=new dom.window.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:pointerType}});element.dispatchEvent(event);return event;}
  function key(type,code,element=dom.window,modifiers={}){const event=new dom.window.KeyboardEvent(type,{code,key:code==='KeyW'?'ц':' ',bubbles:true,cancelable:true,...modifiers});element.dispatchEvent(event);return event;}
  return{dom,target,input,controls,pointer,key,inactive(){active=false;controls.refresh();},dispose(){controls.dispose();input.dispose();dom.window.close();}};
}
await build({stdin:{contents:"import * as S from 'scratch-blocks';export {S};export {createScratchWorkspaceV15,scratchCategoryTypesV16} from './src/scratch-workspace-v15.js';",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:path.join(temporary,'scratch.mjs')});
const native=await import(path.join(temporary,'scratch.mjs'));

check('wheel and both arm families expose installed keyboard and pointer in blocks and both text languages',()=>{
  for(const robot of [wheel(),...armConfigurations.map(arm)]){
    assert.equal(programSensorCapabilitiesV20(robot).keyboard,true);assert.equal(programSensorCapabilitiesV20(robot).pointer,true);
    for(const language of ['cpp','python']){const refs=programCommandReferenceV17('simple',language,robot);for(const id of ['key_pressed','pointer_available','pointer_x','pointer_y'])assert.ok(refs.some(item=>item.id===id));}
    const source=robot.manipulator?robot.manipulator.sensors:robot.inputs;source.keyboard=false;source.pointer=false;
    for(const type of ['robot_key_pressed','robot_pointer_available','robot_pointer_x','robot_pointer_y'])assert.equal(programSensorBlockAvailableV20(type,robot),false);
  }
});

check('AO reflection is hidden and rejected for digital DO while logical line remains valid for both',async()=>{
  const h=scratchDomHarnessV17('',{width:1100,height:650});native.S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
  const host=h.document.createElement('div');host.className='ps-scratch';h.container.append(host);const robot=wheel(),engine=native.createScratchWorkspaceV15(host,{category:'sensors',control:'simple',robot,program:{version:1,setup:[],loop:[]}});
  try{
    await h.frames();const types=()=>engine.workspace.getFlyout().getWorkspace().getTopBlocks(false).map(block=>block.type);assert.ok(types().includes('robot_reflectance'));
    robot.parts.lineSensor='lineSensor-tcrt5000';engine.setRobot(robot);await h.frames();assert.ok(!types().includes('robot_reflectance'));assert.ok(types().includes('robot_line'));
    for(const language of ['cpp','python']){
      const reflection=language==='cpp'?'void setup(){Serial.println(sensors.reflection(LineSensor::Left));}':'print(sensors.reflection("left"))',logical=language==='cpp'?'void setup(){Serial.println(sensors.line(LineSensor::Left));}':'print(sensors.line("left"))';
      assert.match(compileSourceProgramV17(reflection,language,{robot}).error,/AO/);assert.equal(compileSourceProgramV17(logical,language,{robot}).ok,true);assert.ok(!programCommandReferenceV17('simple',language,robot).some(item=>item.id==='reflection'));
    }
    robot.parts.lineSensor=null;engine.setRobot(robot);await h.frames();assert.ok(!types().includes('robot_line'));
  }finally{engine.dispose();h.dispose();}
});

check('physical keys reach wheel and arm programs while text focus and modifiers release them',()=>{
  for(const robot of [wheel(),...armConfigurations.map(arm)]){
    const s=state(robot,'blocks',robot.manipulator?'arm-keyboard':'keyboard-drive'),h=harness(s);
    try{h.key('keydown','KeyW');assert.equal(readManipulatorInputV20(s,'keyboard','w'),1);h.dom.window.document.querySelector('textarea').focus();assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);h.key('keydown','KeyW');assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);h.dom.window.document.activeElement.blur();h.key('keydown','KeyW',h.dom.window,{ctrlKey:true});assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);h.key('keydown','KeyW');h.dom.window.dispatchEvent(new h.dom.window.Event('blur'));assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);}finally{h.dispose();}
  }
});

check('screen keys support independent owners, release, cancel, lost capture, pause and inactive views',()=>{
  const s=state(),h=harness(s),button=h.controls.element.querySelector('[data-screen-key="ArrowUp"]');
  try{
    h.key('keydown','ArrowUp');h.pointer('pointerdown',button,0,0,3);h.key('keyup','ArrowUp');assert.equal(readManipulatorInputV20(s,'keyboard','up'),1,'physical release must preserve held screen input');h.pointer('pointerup',button,0,0,3);assert.equal(readManipulatorInputV20(s,'keyboard','up'),0);
    for(const type of ['pointercancel','lostpointercapture']){h.pointer('pointerdown',button,0,0,4);assert.equal(readManipulatorInputV20(s,'keyboard','up'),1);h.pointer(type,button,0,0,4);assert.equal(readManipulatorInputV20(s,'keyboard','up'),0);}
    h.pointer('pointerdown',button,0,0,5);s.sim.running=false;h.controls.refresh();assert.equal(readManipulatorInputV20(s,'keyboard','up'),0);s.sim.running=true;h.controls.refresh();assert.equal(readManipulatorInputV20(s,'keyboard','up'),0);
    h.pointer('pointerdown',button,0,0,6);h.inactive();assert.equal(readManipulatorInputV20(s,'keyboard','up'),0);
  }finally{h.dispose();}
});

check('unchanged screen-control refreshes do not rewrite the DOM or release a held key',()=>{
  const s=state(),h=harness(s),button=h.controls.element.querySelector('[data-screen-key="ArrowUp"]');
  try{h.pointer('pointerdown',button,0,0,5);const observer=new h.dom.window.MutationObserver(()=>{});observer.observe(h.controls.element,{subtree:true,attributes:true,childList:true,characterData:true});for(let i=0;i<500;i++)h.controls.refresh();assert.equal(observer.takeRecords().length,0);observer.disconnect();assert.equal(readManipulatorInputV20(s,'keyboard','up'),1);h.pointer('pointerup',button,0,0,5);}finally{h.dispose();}
});

check('explicit phone pointer mode owns field gestures and clears coordinates on release or cancel',()=>{
  const s=state(wheel(),'blocks','pointer-drive'),h=harness(s),canvas=h.target.querySelector('canvas');let cameraGestures=0;h.target.addEventListener('pointerdown',()=>cameraGestures++);
  try{
    h.pointer('pointerdown',canvas);h.pointer('pointermove',canvas);assert.equal(cameraGestures,1);assert.equal(readManipulatorInputV20(s,'pointerAvailable'),0,'ordinary camera touch is not program input');
    h.controls.element.querySelector('[data-pointer-mode]').click();
    for(const release of ['pointerup','pointercancel']){h.pointer('pointerdown',canvas,12,34,9);assert.equal(cameraGestures,1);assert.deepEqual(manipulatorInputSnapshotV20(s).pointer,{x:12,y:34});h.pointer('pointermove',canvas,20,40,9);assert.deepEqual(manipulatorInputSnapshotV20(s).pointer,{x:20,y:40});h.pointer(release,canvas,20,40,9);assert.equal(readManipulatorInputV20(s,'pointerAvailable'),0);}
    const before=manipulatorInputSnapshotV20(s);canvas.dispatchEvent(new h.dom.window.MouseEvent('mousedown',{button:0,bubbles:true}));assert.deepEqual(manipulatorInputSnapshotV20(s),before);
  }finally{h.dispose();}
});

check('pointer availability safely guards coordinates in all runtimes and both families',()=>{
  for(const mode of ['blocks','cpp','python'])for(const robot of [wheel(),...armConfigurations.map(arm)]){
    const s=state(robot,mode,robot.manipulator?'arm-pointer':'pointer-drive'),h=harness(s);
    try{assert.equal(advance(s).error,null);h.input.setPointerFromClient(20,-30);let command;for(let i=0;i<8;i++)command=advance(s);assert.equal(command.error,null);if(robot.manipulator)assert.ok(command.armTargets[0]>0);else assert.ok(command.left>0);h.input.clearPointer();for(let i=0;i<8;i++)command=advance(s);assert.equal(command.error,null);if(!robot.manipulator)assert.equal(command.left,0);}finally{h.dispose();}
  }
});

check('the 23 legacy examples still normalize and execute in every available family mode and text representation',()=>{
  assert.equal(PROGRAM_EXAMPLES_V21.filter(item=>!item.id.startsWith('v24-')).length,23);let count=0;
  for(const robot of [wheel(),...armConfigurations.map(arm)])for(const control of ['simple','arduino'])for(const item of programExamplesV21({robot,control}).filter(item=>!item.id.startsWith('v24-')))for(const mode of ['blocks','cpp','python']){
    const s=state(robot,mode,item.id,control),result=advance(s);assert.equal(result.error,null,[robot.manipulator?.kind||'wheel',control,item.id,mode,result.error].join(' '));count++;
  }
  measurements.exampleExecutionCases=count;
});

check('distance encoder and speed lessons stop from their own observations and commands',()=>{
  for(const mode of ['blocks','cpp','python']){
    for(const id of ['distance-stop','encoder-one-turn']){
      const s=state(wheel(),mode,id);let command;
      for(let i=0;i<40;i++)command=advance(s);assert.ok(command.left>0);
      if(id==='distance-stop')s.sim.distance=.14;else s.sim.motorTelemetry.left.revolutions=1.01;
      for(let i=0;i<10;i++)command=advance(s);assert.equal(command.error,null);assert.equal(command.left,0);assert.equal(command.right,0);
    }
    for(const control of ['simple','arduino']){
      const s=state(wheel(),mode,'drive-ramp',control),speeds=new Set();let command;
      for(let i=0;i<310;i++){command=advance(s);if(command.left>0)speeds.add(Math.round(command.left*100));}
      assert.ok(speeds.size>=4);assert.equal(command.error,null);assert.equal(command.left,0);assert.equal(command.right,0);
    }
  }
});

check('new editors stay empty through example description and explicit program opening preserves Blocks and the other language',async()=>{
  let count=0;
  for(const robot of [robotPresetConfig('user'),...armConfigurations.map(arm)])for(const mode of ['cpp','python'])for(const control of ['simple','arduino']){
    const s={robot,sim:{running:false},program:normalizeProgramV14({mode,control,textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}})};
    const other=programCodeKeyV17(s.program,robot,mode==='cpp'?'python':'cpp');s.program.codeDrafts[other]={text:'owner saved text',generatedFrom:''};
    const dom=new JSDOM('<main></main>',{pretendToBeVisual:true}),container=dom.window.document.querySelector('main'),editor=createProgramV14(container,{state:s,mountScratch:false,onChange:patch=>{s.program=normalizeProgramV14({...s.program,...patch.program});}});
    try{
      assert.equal(editor.getCode(),'');assert.match(prepareSourceProgramV17(s).error,/Программа пуста/);
      const before=JSON.stringify(s.program),blocks=structuredClone(s.program.workspace);
      container.querySelector('[data-action="examples"]').click();assert.equal(container.querySelector('.ps-examples').hidden,false);const choice=robot.manipulator?'arm-wave':'drive-ramp';container.querySelector('[data-example="'+choice+'"]').click();
      assert.equal(JSON.stringify(s.program),before);assert.equal(editor.getCode(),'');assert.equal(container.querySelector('.ps-example-details').hidden,false);
      container.querySelector('[data-example-action="program"]').click();await new Promise(resolve=>setTimeout(resolve,0));
      assert.ok(editor.getCode().length>20);assert.equal(prepareSourceProgramV17(s).ok,true);assert.deepEqual(s.program.workspace,blocks);assert.equal(s.program.codeDrafts[other].text,'owner saved text');count++;
    }finally{editor.dispose();dom.window.close();}
  }
  measurements.emptyAndExplicitEditors=count;
});

check('long reach and standard manipulators keep distinct source drafts in student file transport',()=>{
  const standard=arm('articulated'),long=arm({kind:'articulated',profile:'long-reach'}),program=normalizeProgramV14({mode:'python',textStartMode:'blank'}),ordinaryKey=programCodeKeyV17(program,standard),longKey=programCodeKeyV17(program,long);
  assert.notEqual(ordinaryKey,longKey);program.codeDrafts[longKey]={text:'print(211)',generatedFrom:''};const ordinary=normalizeProgramV14({...program,codeDrafts:{[ordinaryKey]:{text:'print(210)',generatedFrom:''}}});
  const result=studentProjectTransportV17({robot:long,program,robotProgramBank:{'arm-articulated':ordinary,'arm-articulated-long':program}});
  assert.equal(result.program.codeDrafts[longKey].text,'print(211)');assert.equal(result.robotProgramBank['arm-articulated-long'].codeDrafts[longKey].text,'print(211)');assert.equal(result.robotProgramBank['arm-articulated'].codeDrafts[ordinaryKey].text,'print(210)');assert.equal(normalizeProgramV14(result.program).textStartMode,'blank');
});

check('line-stop ignores initial black and brief noise, then latches an observed transverse stripe',()=>{
  const outcomes=[];
  for(const mode of ['blocks','cpp','python']){
    const s=state(wheel(),mode,'line-stop');let firstStop=null,last;
    for(let i=0;i<320;i++){
      const t=i*.01,dark=t<.9||(t>=1.7&&t<1.73)||t>=2.1;
      s.sim.lineReflectance=[dark?.05:.9,dark?.05:.9];s.sim.lineAnalog=s.sim.lineReflectance.map(v=>Math.round(v*1023));s.sim.lineSignals=[dark,dark];last=advance(s);
      assert.equal(last.error,null,mode+' '+last.error);if(last.left===0&&last.right===0&&firstStop===null)firstStop=t;
      if(t<2.1)assert.ok(last.left!==0||last.right!==0,mode+' must not stop on start/noise at '+t);
    }
    assert.ok(firstStop>=2.23&&firstStop<=2.45,mode+' stopped at '+firstStop);assert.equal(last.left,0);assert.equal(last.right,0);outcomes.push({mode,firstStop,done:last.done});
  }
  measurements.stripeSignalLifecycle=outcomes;
});

check('screen keyboard examples cause real wheel travel and zero drive after release in all runtimes',()=>{
  const outcomes=[];
  for(const mode of ['blocks','cpp','python']){
    const robot=normalizeRobot({parts:kitParts('default')}),s=state(robot,mode,'keyboard-drive');Object.assign(s,{field:{width:2,depth:2,border:false,color:'#ffffff',start:{x:0,z:.4,yaw:0}},objects:[],lines:[]});resetSimulation(s);s.sim.running=true;const h=harness(s),button=h.controls.element.querySelector('[data-screen-key="ArrowUp"]'),initial=[s.sim.x,s.sim.z];
    const commands={pattern:'straight',speed:0,powered:true,programStep:dt=>mode==='blocks'?stepProgramV14(s,dt):stepSourceProgramV17(s,dt)};
    try{h.pointer('pointerdown',button,0,0,2);for(let i=0;i<120;i++)stepSimulation(s,1/120,commands);const travel=Math.hypot(s.sim.x-initial[0],s.sim.z-initial[1]);assert.ok(travel>.02,mode+' travel '+travel);h.pointer('pointerup',button,0,0,2);for(let i=0;i<60;i++)stepSimulation(s,1/120,commands);assert.equal(s.sim.programRuntime.error,null);assert.equal(s.sim.left,0);assert.equal(s.sim.right,0);outcomes.push({mode,travel,afterRelease:[s.sim.left,s.sim.right]});}finally{h.dispose();}
  }
  measurements.actualWheelKeyboard=outcomes;
});

check('new wave examples move both actual manipulators in blocks C++ and Python',()=>{
  const outcomes=[];
  for(const config of armConfigurations)for(const mode of ['blocks','cpp','python']){
    const kind=typeof config==='string'?config:'articulated-long',robot=normalizeRobot({parts:kitParts('default')});robot.manipulator=arm(config).manipulator;
    const s=state(robot,mode,'arm-wave');Object.assign(s,{field:{width:1,depth:1,border:false,color:'#ffffff',start:{x:0,z:0,yaw:0}},objects:[],lines:[]});resetSimulation(s);s.sim.running=true;
    const initial=getManipulatorPose(robot).tcp.clone(),drive=applicationDrive(s);let min=0,max=0,maxTravel=0;
    for(let i=0;i<120*7;i++){stepSimulation(s,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});min=Math.min(min,robot.manipulator.angles[0]);max=Math.max(max,robot.manipulator.angles[0]);maxTravel=Math.max(maxTravel,initial.distanceTo(getManipulatorPose(robot).tcp));assert.equal(s.sim.programRuntime.error,null);}
    assert.ok(min< -15&&max>15,kind+' '+mode+' actual yaw '+min+'..'+max);assert.ok(maxTravel>.025);outcomes.push({kind,mode,yaw:[min,max],maxTcpTravel:maxTravel});
  }
  measurements.actualManipulatorWave=outcomes;
});

check('keyboard and pointer lessons move actual manipulator joints inside their advertised limits',()=>{
  const outcomes=[];
  for(const config of armConfigurations)for(const mode of ['blocks','cpp','python'])for(const id of ['arm-keyboard','arm-pointer']){
    const kind=typeof config==='string'?config:'articulated-long',robot=normalizeRobot({parts:kitParts('default')});robot.manipulator=arm(config).manipulator;
    const s=state(robot,mode,id);Object.assign(s,{field:{width:1,depth:1,border:false,color:'#ffffff',start:{x:0,z:0,yaw:0}},objects:[],lines:[]});resetSimulation(s);s.sim.running=true;const h=harness(s),button=h.controls.element.querySelector('[data-screen-key="ArrowRight"]'),initial=getManipulatorPose(robot).tcp.clone(),drive=applicationDrive(s);
    try{
      if(id==='arm-keyboard')h.pointer('pointerdown',button,0,0,7);else h.input.setPointerFromClient(20,-30);
      for(let i=0;i<120;i++)stepSimulation(s,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});
      assert.equal(s.sim.programRuntime.error,null);assert.ok(robot.manipulator.angles[0]>10&&robot.manipulator.angles[0]<=25);assert.ok(robot.manipulator.angles[1]>=30&&robot.manipulator.angles[1]<=40);const travel=initial.distanceTo(getManipulatorPose(robot).tcp);assert.ok(travel>.015);outcomes.push({kind,mode,id,joints:robot.manipulator.angles.slice(0,2),tcpTravel:travel});
    }finally{h.dispose();}
  }
  measurements.actualManipulatorInputs=outcomes;
});

check('actual lab optics carry the robot over the podium and stop at the stripe in blocks C++ and Python',()=>{
  const outcomes=[];
  for(const [seed,mode]of [[1,'blocks'],[2,'blocks'],[1,'cpp'],[1,'python']]){
    const preset=createFieldPresetV9('lab',{seed}),robot=normalizeRobot({parts:kitParts('default')}),s=state(robot,mode,'line-stop');Object.assign(s,{...preset,robot,sim:{},circuit:{}});
    s.program=normalizeProgramV14({...preset.program,mode,control:'simple',textStartMode:'blank',workspace:programExampleWorkspaceV21('line-stop',{robot,settings:preset.program})});
    if(mode!=='blocks')s.program.codeDrafts[programCodeKeyV17(s.program,robot)]={text:generateProgramCodeV14(s.program,robot,mode,{runtimeOnly:true}),generatedFrom:''};
    resetSimulation(s);s.sim.running=true;let maxY=0,travel=0,command,stoppedAt=null;
    const drive=dt=>{command=mode==='blocks'?stepProgramV14(s,dt):stepSourceProgramV17(s,dt);return command;};
    for(let i=0;i<120*125;i++){
      const before=[s.sim.x,s.sim.z];stepSimulation(s,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});travel+=Math.hypot(s.sim.x-before[0],s.sim.z-before[1]);maxY=Math.max(maxY,s.sim.y);assert.equal(s.sim.programRuntime.error,null,mode);
      if(command?.left===0&&command?.right===0&&travel>.1){stoppedAt=s.sim.time;break;}
    }
    assert.ok(stoppedAt!==null,mode+' did not stop');assert.equal(s.sim.course.finished,true,mode+' stopped before finish');assert.deepEqual(s.sim.course.passed,['lab-cp1','lab-cp2','lab-cp3','lab-cp4']);assert.ok(maxY>=.029);assert.ok(s.sim.course.inside.includes('lab-finish'));assert.ok(s.sim.course.finishTime<stoppedAt,'finish itself must not stop the program');
    const stopPose=[s.sim.x,s.sim.y,s.sim.z];for(let i=0;i<60;i++)stepSimulation(s,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});assert.equal(command.left,0);assert.equal(command.right,0);assert.ok(s.sim.course.inside.includes('lab-finish'));
    outcomes.push({seed,mode,requestedSpeed:preset.program.speed,stoppedAt,finishTime:s.sim.course.finishTime,stopPose,maxY,travel,checkpoints:s.sim.course.passed,done:command.done});
  }
  measurements.actualLabStripe=outcomes;
});

after(()=>{
  const staleSources=files.filter(file=>sourceSha256[file]!==sha(file));
  fs.writeFileSync(path.join(root,'assets/validation/program-v21.json'),JSON.stringify({revision:21,suite:'program-v21',passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256,staleSources,actualDomInput:true,nativeScratchPalette:true,actualBlockAndTextRuntime:true,actualWheelAndManipulatorPhysics:true,physicalDeviceTest:false,scope:'Program inputs, explicit touch-mode controls, strict AO/DO commands, visible examples and program-owned stripe stopping. Touch events use JSDOM; browser touch hit testing and the physical phone are separate.'},null,2)+'\n');
  fs.rmSync(temporary,{recursive:true,force:true});assert.deepEqual(staleSources,[],'Source changed during the focused run');
});
