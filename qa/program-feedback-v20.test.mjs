import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {createProgramV14,programCategoriesV16} from '../src/program-editor-v14.js';
import {normalizeProgramV14,templateProgramV19,stepProgramV14,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {programCommandReferenceV17} from '../src/program-code-reference-v17.js';
import {programSensorCapabilitiesV20,installManipulatorInputsV20,manipulatorInputSnapshotV20,readManipulatorInputV20,clearManipulatorInputsV20,programKeyIndexV20} from '../src/manipulator-inputs-v20.js';
import {studentProgramTransportV17} from '../src/program-student-policy-v17.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const checks=[],failures=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const root=path.resolve(new URL('../',import.meta.url).pathname),temporary=fs.mkdtempSync(path.join(os.tmpdir(),'asa-program-v20-'));
const reportFiles=['src/manipulator-inputs-v20.js','src/program-editor-v14.js','src/program-runtime-v14.js','src/program-simple-v16.js','src/program-source-bridge-v17.js','src/program-source-compiler-v17.js','src/program-source-runtime-v17.js','src/program-ui-state-v17.js','src/program-code-reference-v17.js','src/program-student-policy-v17.js','src/scratch-workspace-v15.js','qa/program-feedback-v20.test.mjs'];
const fileSha=file=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex'),sourceSha256=Object.fromEntries(reportFiles.map(file=>[file,fileSha(file)]));
const arm=(sensors={})=>({manipulator:{kind:'articulated',angles:[0,35,20,0,0],targets:[0,35,20,0,0],tool:'gripper',sensors}});
const mobile=()=>({parts:{sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000-analog'},lineSensorCount:2});
const empty=()=>templateProgramV19('empty');
function state({mode='blocks',sensors={},workspace=empty(),robot=arm(sensors),blank=false,control='simple'}={}){return {robot,program:normalizeProgramV14({mode,control,workspace,...(blank?{textStartMode:'blank'}:{})}),sim:{time:0,running:true,distance:1,manipulatorSensors:{distanceCm:12.5,distanceHit:true,maxDistanceCm:200,color:{r:42,g:82,b:121},colorHit:true}},circuit:{}};}
let sequence=0;const print=expr=>({id:'input-v20-'+(++sequence),type:'asa_serial_print',fields:{},inputs:{TEXT:expr},body:[],elseBody:[]});
const read=(type,fields={})=>({type,fields});
function run(s){if(s.program.mode!=='blocks'){const compilation=prepareSourceProgramV17(s);if(!compilation.ok)return {error:compilation.error};}return s.program.mode==='blocks'?stepProgramV14(s,.01):stepSourceProgramV17(s,.01);}
function sourceEditor(s){const dom=new JSDOM('<main></main>',{pretendToBeVisual:true}),container=dom.window.document.querySelector('main');Object.defineProperty(container,'clientWidth',{value:1000});const editor=createProgramV14(container,{state:s,mountScratch:false,onChange:patch=>{s.program=normalizeProgramV14({...s.program,...patch.program});}});return {dom,container,editor,area:container.querySelector('.ps-code'),dispose(){editor.dispose();dom.window.close();}};}
function inputHarness(s){const dom=new JSDOM('<div id="field"></div><textarea></textarea><div contenteditable="true"></div>',{pretendToBeVisual:true}),target=dom.window.document.querySelector('#field'),controller=installManipulatorInputsV20({target,getState:()=>s,toField:(x,y)=>({x:x/100,z:-y/100})});return {dom,target,controller,key(type,code,extra={}){const event=new dom.window.KeyboardEvent(type,{code,key:code==='KeyW'?'ц':' ',bubbles:true,cancelable:true,...extra});dom.window.dispatchEvent(event);return event;},move(x,y){target.dispatchEvent(new dom.window.MouseEvent('pointermove',{clientX:x,clientY:y,bubbles:true}));},dispose(){controller.dispose();dom.window.close();}};}

await build({stdin:{contents:"import * as S from 'scratch-blocks';export {S};export {createScratchWorkspaceV15,scratchCategoryTypesV16} from './src/scratch-workspace-v15.js';",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:path.join(temporary,'native.mjs')});
const native=await import(path.join(temporary,'native.mjs'));
after(()=>{
 const staleSources=reportFiles.filter(file=>sourceSha256[file]!==fileSha(file));
 fs.mkdirSync(path.join(root,'assets/validation'),{recursive:true});
 fs.writeFileSync(path.join(root,'assets/validation/program-feedback-v20.json'),JSON.stringify({revision:20,suite:'program-feedback',passed:checks.length,failed:failures.length,checks,failures,sourceSha256,staleSources,actualBlockAndAsaTextExecution:true,nativeScratchRenderedDom:true,actualDomKeyboardAndPointerEvents:true,svgGeometryBoundaryDouble:true,browserPaintingAndPointerHitTest:false,physicalSensorTest:false},null,2)+'\n');
 fs.rmSync(temporary,{recursive:true,force:true});
 assert.deepEqual(staleSources,[],'Tested sources must remain unchanged during the run');
});

check('new C++ and Python editors begin empty for both modes and do not secretly run blocks',()=>{
 for(const robot of [mobile(),arm(),{manipulator:{...arm().manipulator,kind:'parallel'}}])for(const mode of ['cpp','python'])for(const control of ['simple','arduino']){
  const s=state({robot,mode,control,blank:true});s.sim.running=false;const h=sourceEditor(s);
  try{assert.equal(h.area.value,'');assert.equal(h.editor.getCode(),'');const result=prepareSourceProgramV17(s);assert.equal(result.ok,false);assert.match(result.error,/Программа пуста/);assert.deepEqual(s.program.workspace,normalizeProgramV14({workspace:empty()}).workspace);assert.equal(s.program.textStartMode,'blank');}finally{h.dispose();}
 }
});

check('explicit code generation fills a new editor and preserves its text after block edits and reload',()=>{
 for(const mode of ['cpp','python']){
  const s=state({robot:mobile(),mode,blank:true,workspace:templateProgramV19('square')});s.sim.running=false;const h=sourceEditor(s);
  try{
   assert.equal(h.area.value,'');const button=h.container.querySelector('[data-action="regenerate"]');assert.equal(button.hidden,false);button.click();const source=h.area.value;assert.ok(source.includes(mode==='cpp'?'void setup':'def setup'));assert.equal(s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)].text,source);assert.equal(prepareSourceProgramV17(s).source,source);
   s.program=normalizeProgramV14({...s.program,workspace:empty()});h.editor.setState(s);assert.equal(h.area.value,source);const saved=JSON.parse(JSON.stringify(s.program));s.program=normalizeProgramV14(saved);assert.equal(s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)].text,source);
  }finally{h.dispose();}
 }
});

check('legacy source fallback and saved drafts, including deliberately empty drafts, remain intact',()=>{
 for(const mode of ['cpp','python'])for(const blank of [false,true]){
  const s=state({mode,robot:mobile(),blank,workspace:templateProgramV19('square')});s.sim.running=false;
  if(!blank){const legacy=sourceEditor(s);try{assert.equal(legacy.area.value,generateProgramCodeV14(s.program,s.robot,mode,{runtimeOnly:true}));}finally{legacy.dispose();}}
  for(const text of ['',mode==='cpp'?'void setup(){Serial.println(731);}':'print(731)']){s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text,generatedFrom:'owner'};const h=sourceEditor(s);try{assert.equal(h.area.value,text);assert.equal(prepareSourceProgramV17(s).source,text);h.editor.flush();assert.equal(s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)].text,text);}finally{h.dispose();}}
 }
});

check('installed capabilities select only actual sensor commands and both reference languages',()=>{
 const none=arm(),all=arm({distance:true,color:true,keyboard:true,pointer:true}),distance=arm({distance:true});
 assert.deepEqual(programSensorCapabilitiesV20(none),{distance:false,color:false,keyboard:false,pointer:false,reflection:false,line:false,motor:false});
 assert.ok(!programCategoriesV16('simple',none).includes('sensors'));assert.ok(programCategoriesV16('simple',all).includes('sensors'));
 assert.deepEqual(native.scratchCategoryTypesV16('sensors','simple',none),['asa_millis','asa_serial_print','asa_serial_available','asa_serial_read']);
 assert.deepEqual(native.scratchCategoryTypesV16('sensors','simple',distance),['robot_distance','asa_millis','asa_serial_print','asa_serial_available','asa_serial_read']);
 for(const mode of ['cpp','python']){
  const installed=programCommandReferenceV17('simple',mode,all),absent=programCommandReferenceV17('simple',mode,none);
  for(const id of ['distance','color','key_pressed','pointer_x','pointer_y']){assert.ok(installed.some(entry=>entry.id===id),id);assert.ok(!absent.some(entry=>entry.id===id),id);}
  assert.ok(!installed.some(entry=>['reflection','line','motor_angle'].includes(entry.id)));
  assert.ok(!absent.some(entry=>/sensors\./.test(entry.example)),'generic language examples do not invoke absent sensors');
  assert.ok(!programCommandReferenceV17('arduino',mode,all).some(entry=>['color','key_pressed','pointer_x','pointer_y'].includes(entry.id)));
  assert.ok(!programCommandReferenceV17('simple',mode,{parts:{sensor:null,lineSensor:null},lineSensorCount:0}).some(entry=>['distance','reflection','line'].includes(entry.id)));
 }
});

check('live native palette changes with installed sensors while saved block positions stay editable',async()=>{
 const h=scratchDomHarnessV17('',{width:1100,height:650});native.S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});const host=h.document.createElement('div');host.className='ps-scratch';h.container.append(host);
 const robot=arm({distance:true}),engine=native.createScratchWorkspaceV15(host,{category:'sensors',control:'simple',robot,program:empty()});
 try{
  await h.frames();let types=engine.workspace.getFlyout().getWorkspace().getTopBlocks(false).map(block=>block.type);assert.ok(types.includes('robot_distance'));assert.ok(!types.includes('robot_color'));
  robot.manipulator.sensors={color:true,keyboard:true,pointer:true};engine.setRobot(robot);await h.frames();types=engine.workspace.getFlyout().getWorkspace().getTopBlocks(false).map(block=>block.type);assert.ok(!types.includes('robot_distance'));assert.ok(types.includes('robot_color')&&types.includes('robot_key_pressed')&&types.includes('robot_pointer_x'));
  const block=engine.workspace.getTopBlocks(false)[0],before=block.getRelativeToSurfaceXY();assert.equal(block.isMovable(),true);block.moveBy(113,71);const saved=engine.save();assert.equal(saved.scratch.blocks.blocks.find(item=>item.id===block.id).x,before.x+113);engine.load(saved);await h.frames();assert.equal(engine.workspace.getBlockById(block.id).getRelativeToSurfaceXY().x,before.x+113);
 }finally{engine.dispose();h.dispose();}
});

check('new native Scratch programs open at the upper-left without centering their hats',async()=>{
 for(const width of [390,1100]){
  const h=scratchDomHarnessV17('',{width,height:650});Object.defineProperty(h.window.HTMLElement.prototype,'offsetWidth',{get(){return this.clientWidth;},configurable:true});Object.defineProperty(h.window.HTMLElement.prototype,'offsetHeight',{get(){return this.clientHeight;},configurable:true});native.S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});const host=h.document.createElement('div');host.className='ps-scratch';h.container.append(host);const engine=native.createScratchWorkspaceV15(host,{control:'simple',robot:mobile(),program:empty()});
  try{await h.frames();const bounds=engine.workspace.getBlocksBoundingBox(),palette=engine.workspace.getFlyout().isVisible()?engine.workspace.getFlyout().getWidth():0;assert.ok(Math.abs(engine.workspace.scrollY+bounds.top*engine.workspace.scale-24)<2,JSON.stringify({width,scrollX:engine.workspace.scrollX,scrollY:engine.workspace.scrollY,scale:engine.workspace.scale,bounds,palette,metrics:engine.workspace.getMetrics()}));assert.ok(Math.abs(engine.workspace.scrollX+bounds.left*engine.workspace.scale-(palette+24))<2);assert.ok(engine.workspace.getTopBlocks(false).every(block=>block.isMovable()));}finally{engine.dispose();h.dispose();}
 }
});

check('distance and RGB execute through blocks, generated C++ and generated Python with live observations',()=>{
 const workspace={setup:[print(read('robot_distance')),print(read('robot_color',{CHANNEL:'r'})),print(read('robot_color',{CHANNEL:'g'})),print(read('robot_color',{CHANNEL:'b'}))],loop:[]};
 for(const mode of ['blocks','cpp','python']){const s=state({mode,sensors:{distance:true,color:true},workspace}),result=run(s);assert.equal(result.error,null,mode+' '+result.error);assert.deepEqual(s.sim.programRuntime.serial,['12.5','42','82','121']);}
});

check('no-hit distance is the explicit sensor range, color no-hit and nonfinite data fail closed',()=>{
 for(const mode of ['blocks','cpp','python']){
  const distance=state({mode,sensors:{distance:true},workspace:{setup:[print(read('robot_distance'))],loop:[]}});distance.sim.manipulatorSensors.distanceCm=200;distance.sim.manipulatorSensors.distanceHit=false;assert.equal(run(distance).error,null);assert.deepEqual(distance.sim.programRuntime.serial,['200']);
  for(const color of [null,{r:NaN,g:2,b:3},{r:256,g:2,b:3}]){const s=state({mode,sensors:{color:true},workspace:{setup:[print(read('robot_color',{CHANNEL:'r'}))],loop:[]}});s.sim.manipulatorSensors.color=color;const result=run(s);assert.match(result.error,/не видит поверхность|вне диапазона/);assert.equal(result.left,0);assert.equal(result.right,0);}
 }
});

check('removed sensors preserve saved code and blocks but reject execution',()=>{
 const expressions=[read('robot_distance'),read('robot_color',{CHANNEL:'r'}),read('robot_key_pressed',{KEY:'Space'}),read('robot_pointer_x'),read('robot_pointer_y')];
 for(const expr of expressions)for(const mode of ['blocks','cpp','python']){const s=state({mode,sensors:{},workspace:{setup:[print(expr)],loop:[]}}),saved=JSON.stringify(s.program);const result=run(s);assert.match(result.error,/Не установлен/);assert.equal(JSON.stringify(s.program),saved);}
 for(const language of ['cpp','python']){const source=language==='cpp'?'void setup(){Serial.println(input.keyPressed(Key::Space));}':'print(input.key_pressed("space"))';const result=compileSourceProgramV17(source,language,{robot:arm({keyboard:true}),control:'arduino'});assert.equal(result.ok,false);assert.match(result.error,/только в простом управлении/);}
});

check('real keyboard and pointer events reach all three runtimes without logging text or mouse buttons',()=>{
 const workspace={setup:[print(read('robot_key_pressed',{KEY:'KeyW'})),print(read('robot_pointer_x')),print(read('robot_pointer_y'))],loop:[]};
 for(const mode of ['blocks','cpp','python']){
  const s=state({mode,sensors:{keyboard:true,pointer:true},workspace}),h=inputHarness(s);
  try{const before=JSON.stringify(s),event=h.key('keydown','KeyW');h.move(125,40);assert.equal(event.defaultPrevented,false);assert.equal(JSON.stringify(s),before);assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[programKeyIndexV20('w')],pointer:{x:125,y:-40}});const result=run(s);assert.equal(result.error,null,result.error);assert.deepEqual(s.sim.programRuntime.serial,[mode==='blocks'?'true':'1','125','-40']);const snapshot=manipulatorInputSnapshotV20(s);h.target.dispatchEvent(new h.dom.window.MouseEvent('mousedown',{button:0,bubbles:true}));assert.deepEqual(manipulatorInputSnapshotV20(s),snapshot);h.key('keyup','KeyW');assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);}finally{h.dispose();}
 }
});

check('editor focus, modifiers, blur, reset and disposal clear ephemeral keyboard input',()=>{
 const s=state({sensors:{keyboard:true,pointer:true}}),h=inputHarness(s);
 try{
  h.key('keydown','KeyW');assert.equal(readManipulatorInputV20(s,'keyboard','w'),1);const area=h.dom.window.document.querySelector('textarea');area.focus();assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);h.key('keydown','KeyW');assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);area.blur();
  for(const modifiers of [{ctrlKey:true},{altKey:true},{metaKey:true}]){h.key('keydown','KeyW',modifiers);assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);}
  h.key('keydown','KeyW');h.dom.window.dispatchEvent(new h.dom.window.Event('blur'));assert.equal(readManipulatorInputV20(s,'keyboard','w'),0);
  h.move(10,20);h.key('keydown','KeyW');clearManipulatorInputsV20(s);assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null});h.key('keydown','KeyW');h.controller.dispose();h.key('keydown','KeyW');assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null});
 }finally{h.dispose();}
});

check('pointer needs a real field observation and deactivated sensors cannot revive stale samples',()=>{
 const s=state({sensors:{keyboard:true,pointer:true}}),h=inputHarness(s);
 try{assert.throws(()=>readManipulatorInputV20(s,'pointerX'),/Наведите указатель/);h.move(1,2);h.key('keydown','KeyW');s.robot.manipulator.sensors={};assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null});s.robot.manipulator.sensors={keyboard:true,pointer:true};assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null});h.move(3,4);h.target.dispatchEvent(new h.dom.window.Event('pointerleave'));assert.throws(()=>readManipulatorInputV20(s,'pointerY'),/Наведите указатель/);assert.throws(()=>programKeyIndexV20('password'),/Неизвестная учебная клавиша/);}finally{h.dispose();}
});

check('new sensor and input command references compile and execute in both text languages',()=>{
 for(const language of ['cpp','python']){
  const robot=arm({distance:true,color:true,keyboard:true,pointer:true});for(const entry of programCommandReferenceV17('simple',language,robot).filter(item=>['distance','color','key_pressed','pointer_x','pointer_y'].includes(item.id))){
   const s=state({robot,mode:language,blank:true}),h=inputHarness(s),source=language==='cpp'?'void setup(){'+entry.example+'} void loop(){}':'def setup():\n'+entry.example.split('\n').map(line=>'    '+line).join('\n')+'\ndef loop():\n    pass';s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text:source,generatedFrom:''};try{h.move(13,27);assert.equal(run(s).error,null,entry.id+' '+language);}finally{h.dispose();}
  }
 }
});

check('new empty text policy survives permitted student file transport without injecting a lesson',()=>{
 const original=normalizeProgramV14({mode:'python',textStartMode:'blank',workspace:templateProgramV19('square')});
 const exported=studentProgramTransportV17(original);assert.equal(exported.textStartMode,'blank');assert.equal(exported.pattern,'empty');assert.equal(exported.workspace,null);assert.equal(original.workspace.setup.length>0,true);
 const restored=normalizeProgramV14(exported),s=state({mode:'python',robot:mobile()});s.program=restored;const result=prepareSourceProgramV17(s);assert.equal(result.source,'');assert.match(result.error,/Программа пуста/);
});

check('inactive scene listeners cannot erase active preview keyboard and pointer readings',()=>{
 const s=state({sensors:{keyboard:true,pointer:true}}),h=inputHarness(s),inactive=h.dom.window.document.createElement('div');h.dom.window.document.body.append(inactive);
 const controller=installManipulatorInputsV20({target:inactive,getState:()=>s,toField:()=>({x:9,z:9}),isActive:()=>false});
 try{h.move(20,30);h.key('keydown','KeyW');assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[programKeyIndexV20('w')],pointer:{x:20,y:-30}});inactive.dispatchEvent(new h.dom.window.MouseEvent('pointermove',{clientX:4,clientY:8,bubbles:true}));assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[programKeyIndexV20('w')],pointer:{x:20,y:-30}});s.sim.running=false;h.move(55,30);assert.ok(Math.abs(readManipulatorInputV20(s,'pointerX')-55)<1e-9);const plaintext=h.dom.window.document.createElement('div');plaintext.setAttribute('contenteditable','plaintext-only');h.dom.window.document.body.append(plaintext);plaintext.dispatchEvent(new h.dom.window.FocusEvent('focusin',{bubbles:true}));assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null});}finally{controller.dispose();h.dispose();}
});

check('inactive pointerleave and disposal cannot erase input owned by another scene',()=>{
 const s=state({sensors:{keyboard:true,pointer:true}}),h=inputHarness(s),inactive=h.dom.window.document.createElement('div');h.dom.window.document.body.append(inactive);
 const controller=installManipulatorInputsV20({target:inactive,getState:()=>s,toField:()=>({x:9,z:9}),isActive:()=>false});
 try{
  h.move(125,40);h.key('keydown','KeyW');const observed={keys:[programKeyIndexV20('w')],pointer:{x:125,y:-40}};
  inactive.dispatchEvent(new h.dom.window.Event('pointerleave'));assert.deepEqual(manipulatorInputSnapshotV20(s),observed,'inactive pointerleave must not clear the active scene');
  controller.dispose();assert.deepEqual(manipulatorInputSnapshotV20(s),observed,'inactive disposal must not clear the active scene');
 }finally{controller.dispose();h.dispose();}
});

check('input ownership transfers across active views and expires when its view becomes hidden',()=>{
 const s=state({sensors:{keyboard:true,pointer:true}}),h=inputHarness(s),preview=h.dom.window.document.createElement('div');h.dom.window.document.body.append(preview);let active=true;
 const controller=installManipulatorInputsV20({target:preview,getState:()=>s,toField:()=>({x:2.4,z:.6}),isActive:()=>active});
 try{
  h.move(10,20);h.key('keydown','KeyW');preview.dispatchEvent(new h.dom.window.MouseEvent('pointermove',{bubbles:true}));const observed={keys:[programKeyIndexV20('w')],pointer:{x:240,y:60}};
  h.target.dispatchEvent(new h.dom.window.Event('pointerleave'));assert.deepEqual(manipulatorInputSnapshotV20(s),observed,'previous scene leave must not clear new pointer owner');
  h.controller.dispose();assert.deepEqual(manipulatorInputSnapshotV20(s),observed,'other active keyboard listener still owns its key');
  active=false;assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null},'hidden preview invalidates samples without needing another DOM event');
  active=true;assert.deepEqual(manipulatorInputSnapshotV20(s),{keys:[],pointer:null},'reactivating a scene must not revive stale input');
 }finally{controller.dispose();h.dispose();}
});

check('saved wheel and line sensor reporters fail explicitly on a manipulator in all runtimes',()=>{
 const expressions=[read('robot_reflectance',{INDEX:0}),read('robot_line',{INDEX:0}),...['robot_motor_angle','robot_motor_turns','robot_motor_power'].map(type=>read(type,{MOTOR:'LEFT'}))];
 for(const expr of expressions)for(const mode of ['blocks','cpp','python']){
  const s=state({mode,workspace:{setup:[print(expr)],loop:[]}});s.sim.motorTelemetry={left:{angleDeg:180,revolutions:.5,powerW:1.2},right:{angleDeg:90,revolutions:.25,powerW:.6}};
  const saved=JSON.stringify(s.program),result=run(s);assert.match(result.error,/Не установлен/,mode+' '+expr.type);assert.equal(JSON.stringify(s.program),saved);assert.deepEqual(s.sim.programRuntime?.serial||[],[]);
 }
});

check('virtual arm distance never exposes or executes unwired Arduino pulse and ultrasonic APIs',()=>{
 const pin=value=>({type:'asa_pin',fields:{VALUE:String(value)}}),expressions=[{type:'asa_ultrasonic',inputs:{TRIG:pin(9),ECHO:pin(10)}},{type:'asa_pulse_in',inputs:{PIN:pin(10),LEVEL:{type:'asa_level',fields:{LEVEL:'HIGH'}}}}];
 for(const installed of [false,true]){
  const robot=arm({distance:installed}),types=native.scratchCategoryTypesV16('input','arduino',robot);assert.ok(!types.includes('asa_ultrasonic')&&!types.includes('asa_pulse_in'));
  for(const mode of ['cpp','python'])assert.ok(!programCommandReferenceV17('arduino',mode,robot).some(entry=>entry.id==='command:pulseIn'||entry.id==='distanceCm'));
  for(const expr of expressions)for(const mode of ['blocks','cpp','python']){
   const s=state({mode,control:'arduino',robot,workspace:{setup:[print(expr)],loop:[]}}),saved=JSON.stringify(s.program),result=run(s);
   assert.match(result.error,/аппаратн|распиновка/i,mode+' '+expr.type);assert.equal(JSON.stringify(s.program),saved);assert.deepEqual(s.sim.programRuntime?.serial||[],[]);
  }
 }
 const available=native.scratchCategoryTypesV16('input','arduino',mobile());assert.ok(available.includes('asa_ultrasonic')&&available.includes('asa_pulse_in'));assert.ok(programCommandReferenceV17('arduino','cpp',mobile()).some(entry=>entry.id==='command:pulseIn'));
 for(const expr of expressions)for(const mode of ['blocks','cpp','python']){const s=state({mode,control:'arduino',robot:mobile(),workspace:{setup:[print(expr)],loop:[]}});s.sim.distance=.125;assert.equal(run(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,[expr.type==='asa_ultrasonic'?'12.5':'725']);}
});
