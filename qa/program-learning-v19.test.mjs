import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {normalizeProgramV14,templateProgramV19,createProgramBlockV14,generateProgramCodeV14,stepProgramV14,readProgramPinV17} from '../src/program-runtime-v14.js';
import {programToScratchStateV15,scratchStateToProgramV15} from '../src/program-scratch-adapter-v15.js';
import {programCategoriesV16,createProgramV14} from '../src/program-editor-v14.js';
import {programLearningSourceV19,executableScratchIdsV19} from '../src/program-learning-v19.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCommandReferenceV17} from '../src/program-code-reference-v17.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const root=path.resolve(new URL('../',import.meta.url).pathname),temporary=fs.mkdtempSync(path.join(os.tmpdir(),'asa-learning-v19-'));
const checks=[],failures=[],metrics={};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
let sequence=0;
const value=n=>({type:'asa_number',fields:{VALUE:n}});
const node=(type,inputs={},fields={},body=[],elseBody=[])=>({id:'lesson-'+(++sequence),type,inputs,fields,body,elseBody});
const wait=seconds=>node('asa_wait',{TIME:value(seconds)},{UNIT:'SECONDS'});
const sensor=(type,motor='LEFT')=>({type,fields:{MOTOR:motor}});
const print=expression=>node('asa_serial_print',{TEXT:expression});
const telemetry=()=>({left:{angleDeg:-720,revolutions:-2,powerW:1.25},right:{angleDeg:450,revolutions:1.25,powerW:2.5}});
function state(workspace=templateProgramV19('empty'),mode='blocks',robot={}){
  return {program:normalizeProgramV14({workspace,mode,control:'simple'}),robot:{parts:{sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000-analog'},lineSensorCount:2,...robot},sim:{running:true,time:0,distance:1,lineAnalog:[512,512],lineReflectance:[.5,.5],lineSignals:[0,0],motorTelemetry:telemetry()},circuit:{}};
}
function sourceRun(s,count=8){const compilation=prepareSourceProgramV17(s);assert.equal(compilation.ok,true,compilation.error);let drive;for(let i=0;i<count;i++){drive=stepSourceProgramV17(s,.01);s.sim.time+=.01;if(drive?.error)break;}return drive;}
await build({stdin:{contents:"import * as S from 'scratch-blocks';export {S};export {createProgramV14} from './src/program-editor-v14.js';export {createScratchWorkspaceV15,scratchCategoryTypesV16} from './src/scratch-workspace-v15.js';",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:path.join(temporary,'native.mjs')});
const native=await import(path.join(temporary,'native.mjs'));

check('new projects expose exactly two empty hats and cannot start an example implicitly',()=>{
  const normalized=normalizeProgramV14();assert.equal(normalized.pattern,'empty');assert.equal(normalized.workspace,null);
  for(const control of ['simple','arduino']){
    const workspace=templateProgramV19('empty',control),saved=programToScratchStateV15(workspace,control);
    assert.deepEqual(workspace,{version:1,setup:[],loop:[]});assert.equal(saved.blocks.blocks.length,2);assert.ok(saved.blocks.blocks.every(block=>!block.inputs?.DO?.block));
    const s=state(workspace);s.program=normalizeProgramV14({control,workspace});const result=stepProgramV14(s,.01);assert.equal(result.left,0);assert.equal(result.right,0);assert.equal(result.error,null);
  }
  assert.deepEqual(programCategoriesV16('simple'),['motion','sensors','control','data','variables','comment']);
  assert.deepEqual(native.scratchCategoryTypesV16('control','simple').slice(0,2),['robot_start','robot_forever']);
  assert.deepEqual(native.scratchCategoryTypesV16('events','arduino'),['asa_setup','asa_loop']);
});

check('actual native Scratch marks detached stacks inactive, preserves them and executes only after connection',async()=>{
  const h=scratchDomHarnessV17(fs.readFileSync(path.join(root,'src/program-scratch-v15.css'),'utf8'),{width:1100,height:650});
  native.S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
  const s=state();s.sim.running=false;
  const editor=native.createProgramV14(h.container,{state:s,onChange:patch=>{s.program=normalizeProgramV14({...s.program,...patch.program});}});
  try{
    await h.frames(10);
    const workspace=native.S.common.getAllWorkspaces().find(w=>w.rendered&&!w.isFlyout&&h.container.contains(w.getParentSvg()));assert.ok(workspace);
    assert.deepEqual(workspace.getTopBlocks(false).map(b=>b.type).sort(),['robot_forever','robot_start']);
    assert.equal(h.container.querySelector('[data-category].is-active').dataset.category,'motion');
    assert.equal(h.container.querySelector('[data-category="events"]'),null);
    assert.equal(workspace.getFlyout().getWorkspace().getTopBlocks(false)[0].type,'robot_motors');
    const detached=workspace.newBlock('robot_motors','saved-detached'),pause=workspace.newBlock('asa_wait','saved-pause');
    detached.initSvg();pause.initSvg();detached.setFieldValue('BACKWARD','DIRECTION');detached.getInput('SPEED').connection.setShadowState({type:'asa_number',fields:{VALUE:63}});pause.getInput('TIME').connection.setShadowState({type:'asa_number',fields:{VALUE:10}});pause.setFieldValue('SECONDS','UNIT');detached.nextConnection.connect(pause.previousConnection);detached.moveBy(340,250);detached.render();pause.render();
    await h.frames();editor.flush();
    assert.equal(detached.getSvgRoot().classList.contains('ps-stack-inactive'),true);assert.equal(detached.getSvgRoot().getAttribute('data-program-active'),'false');
    const saved=structuredClone(s.program.workspace.scratch);assert.ok(saved.blocks.blocks.some(block=>block.id==='saved-detached'));assert.ok(!executableScratchIdsV19(saved).has('saved-detached'));
    s.sim.running=true;let drive=stepProgramV14(s,.01);assert.equal(drive.left,0);assert.equal(drive.right,0);assert.ok(!programLearningSourceV19(s.program,s.robot,'python').includes('"backward", 63'));
    const loop=workspace.getTopBlocks(false).find(b=>b.type==='robot_forever');loop.getInput('DO').connection.connect(detached.previousConnection);await h.frames();editor.flush();
    assert.equal(detached.getSvgRoot().classList.contains('ps-stack-inactive'),false);assert.equal(detached.getSvgRoot().getAttribute('data-program-active'),'true');drive=stepProgramV14(s,.01);assert.equal(drive.left,-.63);assert.equal(drive.right,-.63);
    detached.unplug();await h.frames();editor.flush();drive=stepProgramV14(s,.01);assert.equal(drive.left,0);assert.equal(drive.right,0);assert.equal(detached.getSvgRoot().classList.contains('ps-stack-inactive'),true);
    const restored=programToScratchStateV15(scratchStateToProgramV15(saved),'simple');assert.deepEqual(restored,saved);assert.equal(saved.blocks.blocks.find(b=>b.id==='saved-detached').enabled,undefined);
    metrics.nativeScratchConnectionAndInactiveStyle=true;
  }finally{editor.dispose();h.dispose();}
});

check('combined motors and pivot commands execute with matching C++ and Python meanings',()=>{
  for(const [type,fields,expected]of [['robot_motors',{DIRECTION:'BACKWARD'},[-.6,-.6]],['robot_turn',{DIRECTION:'LEFT'},[-.6,.6]],['robot_turn',{DIRECTION:'RIGHT'},[.6,-.6]]]){
    const workspace={setup:[node(type,{SPEED:value(60)},fields)],loop:[wait(10)]};
    for(const mode of ['blocks','cpp','python']){const s=state(workspace,mode),drive=mode==='blocks'?stepProgramV14(s,.01):sourceRun(s);assert.equal(drive.error,null);assert.deepEqual([drive.left,drive.right],expected,mode+' '+type);}
  }
  const workspace={setup:[node('robot_turn',{SPEED:value(130)},{DIRECTION:'LEFT'})],loop:[wait(10)]};
  for(const mode of ['blocks','cpp','python']){const s=state(workspace,mode),drive=mode==='blocks'?stepProgramV14(s,.01):sourceRun(s);assert.deepEqual([drive.left,drive.right],[-1,1]);}
});

check('motor reporters read the host values in blocks and in the actual ASA text interpreter',()=>{
  const workspace={setup:[print(sensor('robot_motor_angle')),print(sensor('robot_motor_turns','RIGHT')),print(sensor('robot_motor_power','RIGHT')),node('robot_motors',{SPEED:sensor('robot_motor_power','RIGHT')},{DIRECTION:'FORWARD'})],loop:[wait(10)]};
  for(const mode of ['blocks','cpp','python']){
    const s=state(workspace,mode),drive=mode==='blocks'?stepProgramV14(s,.01):sourceRun(s);assert.equal(drive.error,null,mode);assert.equal(drive.left,.025);assert.equal(drive.right,.025);assert.deepEqual(s.sim.programRuntime.serial,['-720','1.25','2.5']);
  }
  metrics.actualAsaTelemetryExecution=true;
});

check('unavailable or invalid motor telemetry stops execution instead of manufacturing zero',()=>{
  for(const [type,field,bad]of [['robot_motor_angle','angleDeg',undefined],['robot_motor_turns','revolutions',NaN],['robot_motor_power','powerW',-1]]){
    const workspace={setup:[node('robot_motors',{SPEED:value(80)},{DIRECTION:'FORWARD'}),print(sensor(type))],loop:[wait(10)]};
    for(const mode of ['blocks','cpp','python']){const s=state(workspace,mode);s.sim.motorTelemetry.left[field]=bad;const drive=mode==='blocks'?stepProgramV14(s,.01):sourceRun(s);assert.match(drive.error,/Недоступно показание мотора/,type+' '+mode);assert.equal(drive.left,0);assert.equal(drive.right,0);assert.deepEqual(s.sim.programRuntime.serial,[]);}
  }
});

check('virtual encoder and power API stay outside the Arduino profile',()=>{
  for(const type of ['robot_motor_angle','robot_motor_turns','robot_motor_power'])assert.throws(()=>normalizeProgramV14({control:'arduino',workspace:{setup:[],loop:[print(sensor(type))]}}),/команды выводов/);
  for(const language of ['cpp','python'])for(const name of language==='cpp'?['motorAngle','motorTurns','motorPower']:['motor_angle','motor_turns','motor_power']){
    const source=language==='cpp'?`void setup(){Serial.println(sensors.${name}(Motor::Left));} void loop(){}`:`def setup():\n    print(sensors.${name}("left"))\ndef loop():\n    pass`;
    const compilation=compileSourceProgramV17(source,language,{control:'arduino'});assert.equal(compilation.ok,false);assert.match(compilation.error,/только в простом управлении/);
  }
  for(const language of ['cpp','python'])assert.ok(!programCommandReferenceV17('arduino',language).some(entry=>/^motor_(angle|turns|power)$/.test(entry.id)));
});

check('lesson templates respond to sensor observations and their generated programs really execute',()=>{
  for(const pattern of ['avoid','line','line-analog-one','line-digital','square'])for(const mode of ['blocks','cpp','python']){
    const s=state(templateProgramV19(pattern,'simple',{speed:30}),mode),drive=mode==='blocks'?stepProgramV14(s,.01):sourceRun(s);assert.equal(drive.error,null,pattern+' '+mode);assert.ok(Number.isFinite(drive.left)&&Number.isFinite(drive.right));
  }
  const analog=templateProgramV19('line-analog-one','simple',{speed:30});
  for(const brightness of [200,800]){const s=state(analog);s.sim.lineReflectance=[brightness/1023,.5];s.sim.lineAnalog=[1023-brightness,512];const drive=stepProgramV14(s,.01);assert.equal(brightness<500?drive.left>drive.right:drive.left<drive.right,true);}
  const digital=templateProgramV19('line-digital','simple',{speed:30}),dark=state(digital),light=state(digital);dark.sim.lineReflectance=[.1,.9];light.sim.lineReflectance=[.9,.9];assert.notDeepEqual(stepProgramV14(dark,.01),stepProgramV14(light,.01));
  const square=state(templateProgramV19('square','simple',{speed:30}));let drive;for(let i=0;i<1200;i++){drive=stepProgramV14(square,.01);square.sim.time+=.01;}assert.equal(drive.done,true);assert.equal(drive.left,0);assert.equal(drive.right,0);
});

check('learning pane switches derived Python/C++ without modifying editable source drafts',()=>{
  const dom=new JSDOM('<main></main>'),container=dom.window.document.querySelector('main');Object.defineProperty(container,'clientWidth',{get:()=>1100});
  const workspace={setup:[createProgramBlockV14('robot_motors')],loop:[wait(10)]},s=state(workspace,'blocks',robotPresetConfig('user'));s.sim.running=false;s.program.codeDrafts['mobile:simple:python']={text:'print(987)\n',generatedFrom:'own'};
  const original=structuredClone(s.program.codeDrafts),editor=createProgramV14(container,{state:s,mountScratch:false,onChange:patch=>{s.program=normalizeProgramV14({...s.program,...patch.program});}}),click=selector=>container.querySelector(selector).dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
  try{
    click('.ps-block-tools [data-action="learning"]');assert.equal(container.querySelector('.ps-learning').hidden,false);assert.match(container.querySelector('.ps-learning-code').textContent,/motors\.set\("all", "forward", 45\)/);assert.ok(!container.querySelector('.ps-learning-code').textContent.includes('987'));
    const select=container.querySelector('[data-learning-language]');select.value='cpp';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.equal(s.program.editorLayout.learningLanguage,'cpp');assert.match(container.querySelector('.ps-learning-code').textContent,/motors\.set\(Motor::All, Direction::Forward, 45\)/);
    assert.equal(compileSourceProgramV17(container.querySelector('.ps-learning-code').textContent,'cpp').ok,true);assert.deepEqual(s.program.codeDrafts,original);assert.deepEqual(s.program.workspace,normalizeProgramV14({workspace}).workspace);
    s.program=normalizeProgramV14({...s.program,workspace:{setup:[node('robot_motors',{SPEED:value(27)},{DIRECTION:'BACKWARD'})],loop:[wait(10)]}});editor.setState(s);assert.match(container.querySelector('.ps-learning-code').textContent,/Direction::Backward, 27/);assert.deepEqual(s.program.codeDrafts,original);
    const mutation=new dom.window.MutationObserver(()=>{});mutation.observe(container,{subtree:true,childList:true,attributes:true,characterData:true});for(let i=0;i<100;i++)editor.setState(s);assert.equal(mutation.takeRecords().length,0);mutation.disconnect();
    const representation=container.querySelector('[data-representation]');representation.value='arduino:blocks';representation.dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.equal(container.querySelector('.ps-learning').hidden,true);assert.equal(container.querySelector('.ps-block-tools [data-action="learning"]').hidden,true);assert.deepEqual(s.program.codeDrafts,original);
    const values=[...container.querySelectorAll('[data-example]')].map(button=>button.dataset.example);assert.equal(values.length,61);assert.ok(!values.includes('straight')&&!values.includes('empty'));assert.ok(values.includes('avoid')&&values.includes('line')&&values.includes('square')&&values.includes('drive-ramp')&&values.includes('led-blink'));
    assert.ok(values.includes('line-analog-one')&&values.includes('line-digital'));
    const beforeDescription=JSON.stringify(s.program);click('[data-action="examples"]');click('[data-example="line-analog-one"]');assert.equal(container.querySelector('[data-example-action="program"]').disabled,true);assert.match(container.querySelector('.ps-example-incompatible').textContent,/Простое управление/);assert.equal(JSON.stringify(s.program),beforeDescription);click('[data-action="example-close"]');
    representation.value='simple:blocks';representation.dispatchEvent(new dom.window.Event('change',{bubbles:true}));const simpleValues=[...container.querySelectorAll('[data-example]')].map(button=>button.dataset.example);for(const id of ['line-analog-one','line-digital','keyboard-drive','pointer-drive','line-stop'])assert.ok(simpleValues.includes(id),id);
    click('[data-action="examples"]');click('[data-example="line-analog-one"]');assert.equal(container.querySelector('[data-example-action="program"]').disabled,false);assert.deepEqual(s.program.codeDrafts,original);
    metrics.learningPaneDomAndDraftPreservation=true;
  }finally{editor.dispose();dom.window.close();}
});

check('articulated fifth joint has real bounded runtime targets and parallel arms reject it',()=>{
  const workspace={setup:[node('asa_robot_joint_set',{ANGLE:value(170)},{JOINT:'5'})],loop:[wait(10)]};
  for(const mode of ['blocks','cpp','python']){
    const robot={manipulator:{kind:'articulated',angles:[0,35,70,0,0],targets:[0,35,70,0,0],tool:'gripper'}},s=state(workspace,mode,robot),drive=mode==='blocks'?stepProgramV14(s,.01):sourceRun(s);assert.equal(drive.error,null);assert.equal(drive.armTargets[4],90);assert.equal(s.robot.manipulator.angles[4],0);
    const parallel=state(workspace,mode,{manipulator:{kind:'parallel',angles:[0,35,70,0],targets:[0,35,70,0]}}),rejected=mode==='blocks'?stepProgramV14(parallel,.01):sourceRun(parallel);assert.match(rejected.error,/суставы от 1 до 4/);
  }
  assert.throws(()=>normalizeProgramV14({control:'arduino',workspace}),/аппаратная распиновка/);
});

check('native joint selectors offer five articulated axes and four parallel axes',async()=>{
  const h=scratchDomHarnessV17('',{width:1000,height:600});native.S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
  let engine;
  try{for(const kind of ['articulated','parallel']){
    const host=h.document.createElement('div');host.className='ps-scratch';h.container.append(host);engine=native.createScratchWorkspaceV15(host,{category:'arm',control:'simple',robot:{manipulator:{kind}},program:templateProgramV19('empty')});await h.frames();
    const block=engine.workspace.newBlock('asa_robot_joint_set');block.initSvg();block.render();const options=block.getField('JOINT').getOptions(false);assert.equal(options.length,kind==='articulated'?5:4);assert.equal(options.some(option=>option[1]==='5'),kind==='articulated');engine.dispose();engine=null;host.remove();
  }}finally{engine?.dispose();h.dispose();}
});

check('new analog AO board uses the same real input polarity in blocks and generated hardware helpers',()=>{
  const s=state();s.sim.lineReflectance=[.25,.75];s.sim.lineAnalog=[767,256];assert.equal(readProgramPinV17(s,'A0',{analog:true}),767);assert.equal(readProgramPinV17(s,'A1',{analog:true}),256);
  const cpp=generateProgramCodeV14({workspace:templateProgramV19('line','simple')},s.robot,'cpp');assert.equal(compileSourceProgramV17(cpp,'cpp',{robot:s.robot}).ok,true);
  assert.match(cpp,/return analogRead\(pins\[\(int\)sensor\]\) >= 512/);
});

check('generated two-motor and pivot hardware helpers compile and drive actual stubbed pins',()=>{
  const stub='#include <cassert>\n#include <algorithm>\n#include <cstdlib>\nusing byte=unsigned char;using std::abs;const byte A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,HIGH=1,LOW=0,INPUT=0,OUTPUT=1,INPUT_PULLUP=2;int levels[24]={0},pwm[24]={0};void pinMode(byte,byte){}void digitalWrite(byte p,bool v){levels[p]=v;}void analogWrite(byte p,int v){pwm[p]=v;}void delay(unsigned long){}void delayMicroseconds(unsigned int){}int digitalRead(byte p){return levels[p];}int analogRead(byte){return 512;}unsigned long pulseIn(byte,byte,unsigned long){return 1160;}unsigned long millis(){return 0;}template<class A,class B,class C>A constrain(A a,B b,C c){return a<b?b:a>c?c:a;}struct S{void begin(int){}template<class T>void println(T){}}Serial;\n';
  fs.writeFileSync(path.join(temporary,'Servo.h'),'class Servo{bool ready=false;public:bool attached(){return ready;}void attach(int){ready=true;}void write(int){}int read(){return 90;}};');
  const cpp=generateProgramCodeV14({workspace:{setup:[],loop:[node('robot_turn',{SPEED:value(40)},{DIRECTION:'LEFT'})]}},{},'cpp');
  const main='int main(){setup();motors.set(Motor::All,Direction::Backward,50);assert(levels[4]==0&&levels[7]==1&&levels[8]==0&&levels[12]==1&&pwm[5]==127&&pwm[6]==127);loop();assert(levels[4]==0&&levels[7]==1&&levels[8]==1&&levels[12]==0&&pwm[5]==102&&pwm[6]==102);motors.turn(Turn::Right,200);assert(levels[4]==1&&levels[8]==0&&pwm[5]==255&&pwm[6]==255);return 0;}';
  const file=path.join(temporary,'motors.cpp'),binary=path.join(temporary,'motors');fs.writeFileSync(file,stub+cpp+main);execFileSync('g++',['-std=c++11','-I'+temporary,file,'-o',binary]);execFileSync(binary);metrics.hardwareHelperCppCompiledAndExecuted=true;
});

after(()=>{
  const files=['src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/program-learning-v19.js','src/program-simple-v16.js','src/program-simple-code-v16.js','src/program-runtime-v14.js','src/program-source-bridge-v17.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-editor-v14.js','src/program-ui-state-v17.js','src/program-code-reference-v17.js','src/scratch-workspace-v15.js','src/program-scratch-v15.css','src/line-sensor-v19.js','qa/program-learning-v19.test.mjs'];
  const sourceSha256=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
  fs.writeFileSync(path.join(root,'assets/validation/program-learning-v19.json'),JSON.stringify({revision:19,suite:'program-learning',passed:checks.length,failed:failures.length,checks,failures,metrics,sourceSha256,actualBlockAndAsaTextExecution:true,nativeScratchRenderedDom:true,svgGeometryBoundaryDouble:true,browserPaintingAndPointerHitTest:false,hardwareMotorMeasurement:false,physicalTrajectoryCoverage:'covered separately by the motor and field physics suites'},null,2)+'\n');
  fs.rmSync(temporary,{recursive:true,force:true});
});
