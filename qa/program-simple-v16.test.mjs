import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {normalizeProgramV14,templateProgramV14,templateProgramV16,createProgramBlockV14,stepProgramV14,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {createProgramV14,switchProgramControlV14,programCategoriesV16} from '../src/program-editor-v14.js';
import {programToScratchStateV15,scratchStateToProgramV15} from '../src/program-scratch-adapter-v15.js';
import {SIMPLE_ALLOWED_TYPES_V16} from '../src/program-simple-v16.js';

const root=path.resolve(new URL('../',import.meta.url).pathname),dir=fs.mkdtempSync(path.join(os.tmpdir(),'asa-simple-v16-'));
await build({stdin:{contents:"import * as S from 'scratch-blocks';import {registerRobotScratchBlocksV15,scratchCategoryTypesV16} from './src/scratch-workspace-v15.js';import {configureArduinoConnections} from './assets/asa-lab-v15/source/arduino-block-ui.ts';export {S,registerRobotScratchBlocksV15,scratchCategoryTypesV16,configureArduinoConnections};",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:path.join(dir,'native.mjs')});
const {S,registerRobotScratchBlocksV15:register,scratchCategoryTypesV16,configureArduinoConnections}=await import(path.join(dir,'native.mjs'));
const dom=new JSDOM();S.utils.xml.injectDependencies({document:dom.window.document,DOMParser:dom.window.DOMParser,XMLSerializer:dom.window.XMLSerializer});register();
const checks=[],failures=[],metrics={};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const native=()=>{const w=new S.Workspace();w.getFlyout=()=>null;configureArduinoConnections(w);return w;};
const v=value=>({type:'asa_number',fields:{VALUE:value}});
let sequence=0;
const n=(type,inputs={},fields={},body=[],elseBody=[])=>({type,id:'v16-'+(++sequence),inputs,fields,body,elseBody});
const motor=(side,direction,speed)=>n('robot_motor',{SPEED:typeof speed==='number'?v(speed):speed},{MOTOR:side,DIRECTION:direction});
const stop=side=>n('robot_motor_stop',{},{MOTOR:side});
const wait=seconds=>n('asa_wait',{TIME:v(seconds)},{UNIT:'SECONDS'});
const state=(workspace,control='simple')=>({program:normalizeProgramV14({control,workspace}),robot:{parts:{sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000'},lineSensorCount:2},sim:{running:true,time:0,distance:.2,lineSignals:[false,true]},circuit:{sensorConnected:true,lineSensorConnected:true}});
const step=(s,dt=.01)=>{const output=stepProgramV14(s,dt);s.sim.time+=dt;return output;};

check('simple palette includes lifecycle, motors, sensors, operators and variables without pin IO',()=>{
 const keys=programCategoriesV16('simple');
 assert.deepEqual(keys,['motion','sensors','control','data','variables','comment']);
 const types=keys.flatMap(key=>scratchCategoryTypesV16(key,'simple'));
 assert.ok(types.includes('robot_start')&&types.includes('robot_forever')&&types.includes('robot_motor')&&types.includes('robot_motor_stop'));
 for(const type of types)assert.ok(SIMPLE_ALLOWED_TYPES_V16.includes(type),type);
 assert.ok(!types.some(type=>/pin|digital|analog|ultrasonic|temperature|lcd|tone|neopixel|builtin/.test(type)));
 assert.deepEqual(scratchCategoryTypesV16('control','simple').slice(0,2),['robot_start','robot_forever']);
 assert.deepEqual(scratchCategoryTypesV16('events','arduino'),['asa_setup','asa_loop']);
});
check('blank native workspace accepts both lifecycle hats and connected individual motors',()=>{
 const w=native();
 try{
  const start=w.newBlock('robot_start'),loop=w.newBlock('robot_forever'),left=w.newBlock('robot_motor'),right=w.newBlock('robot_motor'),delay=w.newBlock('asa_wait');
  left.setFieldValue('LEFT','MOTOR');left.setFieldValue('FORWARD','DIRECTION');left.getInput('SPEED').connection.setShadowState({type:'asa_number',fields:{VALUE:34}});
  right.setFieldValue('RIGHT','MOTOR');right.setFieldValue('BACKWARD','DIRECTION');right.getInput('SPEED').connection.setShadowState({type:'asa_number',fields:{VALUE:61}});
  delay.getInput('TIME').connection.setShadowState({type:'asa_number',fields:{VALUE:1}});
  loop.getInput('DO').connection.connect(left.previousConnection);left.nextConnection.connect(right.previousConnection);right.nextConnection.connect(delay.previousConnection);
  assert.equal(start.previousConnection,null);assert.equal(loop.previousConnection,null);
  assert.equal(loop.getInputTargetBlock('DO'),left);
  const s=state(scratchStateToProgramV15(S.serialization.workspaces.save(w))),drive=step(s);
  assert.equal(drive.left,.34);assert.equal(drive.right,-.61);assert.equal(drive.error,null);
  assert.equal(loop.toString().includes('повторять всегда'),true);
 }finally{w.dispose();}
});
check('individual stop preserves the other motor until an explicit all-stop',()=>{
 const s=state({setup:[],loop:[motor('LEFT','FORWARD',30),motor('RIGHT','BACKWARD',65),wait(.1),stop('LEFT'),wait(.1),stop('RIGHT'),wait(.1),motor('LEFT','BACKWARD',20),stop('ALL'),wait(10)]});
 let drive=step(s,.05);assert.equal(drive.left,.3);assert.equal(drive.right,-.65);
 drive=step(s,.06);assert.equal(drive.left,0);assert.equal(drive.right,-.65);
 drive=step(s,.1);assert.equal(drive.left,0);assert.equal(drive.right,0);
 drive=step(s,.1);assert.equal(drive.left,0);assert.equal(drive.right,0);
});
check('variable expressions, direction and speed clamping execute in the simple runtime',()=>{
 const s=state({setup:[n('asa_var_set',{VALUE:v(55)},{NAME:'speed'})],loop:[motor('LEFT','BACKWARD',{type:'asa_math_add',inputs:{A:{type:'asa_var_get',fields:{NAME:'speed'}},B:v(70)}}),motor('RIGHT','FORWARD',-4),wait(1)]});
 const drive=step(s);assert.equal(drive.left,-1);assert.equal(drive.right,0);assert.equal(s.sim.programRuntime.variables.speed,55);
});
check('simple distance and line reporters use live connected sensors',()=>{
 const loop=[n('asa_serial_print',{TEXT:{type:'robot_distance'}}),n('asa_serial_print',{TEXT:{type:'robot_line',fields:{INDEX:1}}}),wait(1)];
 const a=state({setup:[],loop});step(a);assert.deepEqual(a.sim.programRuntime.serial,['20','true']);
 const b=state({setup:[],loop});b.circuit.sensorConnected=false;b.circuit.lineSensorConnected=false;step(b);assert.deepEqual(b.sim.programRuntime.serial,['999','false']);
});
check('simple import rejects raw pin or peripheral blocks even when detached from hats',()=>{
 const raw={blocks:{languageVersion:0,blocks:[{type:'asa_setup',id:'start',x:0,y:0},{type:'asa_digital_write',id:'raw',x:20,y:80}]}};
 assert.throws(()=>normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[],scratch:raw}}),/режиме Arduino/);
 for(const type of ['asa_builtin_led','asa_lcd_clear','asa_tone'])assert.throws(()=>normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[n(type)]}}),/режиме Arduino/);
 assert.throws(()=>normalizeProgramV14({control:'arduino',workspace:{setup:[],loop:[motor('LEFT','FORWARD',30)]}}),/команды выводов/);
});
check('new simple templates use individual motors and retain existing scenario commands',()=>{
 const rounded=templateProgramV16('line','simple',{speed:24});
 assert.ok(JSON.stringify(rounded).includes('"VALUE":8.4'));
 assert.ok(!generateProgramCodeV14({control:'simple',workspace:rounded},{},'python').includes('8.399999'));
 const exactUserSpeed=8.399999999999999,user=normalizeProgramV14({workspace:{setup:[],loop:[motor('LEFT','FORWARD',exactUserSpeed),wait(1)]}});
 assert.equal(user.workspace.loop[0].inputs.SPEED.fields.VALUE,exactUserSpeed);
 for(const pattern of ['straight','avoid','line','square','empty']){
  const old=state(templateProgramV14(pattern,'simple',{speed:37})),fresh=state(templateProgramV16(pattern,'simple',{speed:37}));
  assert.ok(!JSON.stringify(fresh.program.workspace).includes('robot_wheels'));
  for(let i=0;i<80;i++){const a=step(old,.02),b=step(fresh,.02);assert.equal(b.left,a.left,pattern);assert.equal(b.right,a.right,pattern);assert.equal(b.error,null);}
 }
});
check('native simple lifecycle migration retains IDs, coordinates, connections and old documents',()=>{
 const w=native(),old=programToScratchStateV15(templateProgramV14('straight','simple'));
 try{
  old.blocks.blocks[0].x=123;old.blocks.blocks[1].y=321;
  const before=structuredClone(old),display=programToScratchStateV15({scratch:old},'simple');
  assert.deepEqual(old,before);assert.equal(display.blocks.blocks[0].type,'robot_start');assert.equal(display.blocks.blocks[1].type,'robot_forever');
  assert.equal(display.blocks.blocks[0].id,old.blocks.blocks[0].id);assert.equal(display.blocks.blocks[0].x,123);assert.equal(display.blocks.blocks[1].y,321);
  S.serialization.workspaces.load(display,w);
  const result=step(state(scratchStateToProgramV15(S.serialization.workspaces.save(w))));assert.equal(result.left,.45);assert.equal(result.right,.45);
 }finally{w.dispose();}
});
check('separate banks preserve native positions, variables and prior C++ over repeated mode switches',()=>{
 const w=native();
 try{
  S.serialization.workspaces.load(programToScratchStateV15(templateProgramV16('straight','simple'),'simple'),w);
  w.getVariableMap().createVariable('моя скорость','','own-speed');
  const spare=w.newBlock('asa_var_get','keep-this-id');spare.setFieldValue('own-speed','NAME');spare.moveBy(92,213);
  const workspace=scratchStateToProgramV15(S.serialization.workspaces.save(w)),source=structuredClone(workspace);
  let p=normalizeProgramV14({control:'simple',workspace,cppCustom:'// прежний код\r\n'});
  for(let i=0;i<3;i++){p=normalizeProgramV14({...p,...switchProgramControlV14(p,'arduino')});assert.deepEqual(p.workspace.setup,[]);assert.deepEqual(p.workspace.loop,[]);p=normalizeProgramV14({...p,...switchProgramControlV14(p,'simple')});}
  assert.deepEqual(p.workspace,normalizeProgramV14({control:'simple',workspace:source}).workspace);assert.equal(p.cppCustom,'// прежний код\r\n');assert.equal(p.workspace.scratch.blocks.blocks.find(b=>b.id==='keep-this-id').x,92);
 }finally{w.dispose();}
});
check('editor compact language/control selector restores each real program bank in one change',()=>{
 const document=dom.window.document,container=document.createElement('div');document.body.append(container);
 const old=templateProgramV16('straight','arduino',{speed:62}),s=state(old,'arduino');s.program.mode='python';s.program.pattern='straight';s.sim.running=false;let changes=0;
 const editor=createProgramV14(container,{state:s,onChange:patch=>{changes++;s.program=normalizeProgramV14({...s.program,...patch.program});}});
 try{
  const select=container.querySelector('select[data-representation]');assert.ok(select);assert.equal(select.getAttribute('aria-label'),'Язык и управление');assert.equal(select.options.length,6);
  assert.deepEqual([...select.querySelectorAll('optgroup')].map(group=>group.label),['Простое управление','Arduino']);assert.equal(container.querySelector('[data-control-value]'),null);
  const choose=value=>{select.value=value;select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
  choose('simple:python');assert.equal(s.program.control,'simple');assert.equal(select.value,'simple:python');
  assert.ok(s.program.workspace.loop[0].type==='robot_motor');assert.ok(!container.querySelector('.ps-code').value.includes('pinMode'));
  const stored=structuredClone(s.program.workspace);
  choose('arduino:python');assert.equal(s.program.control,'arduino');assert.deepEqual(s.program.workspace,normalizeProgramV14({control:'arduino',workspace:old}).workspace);
  choose('simple:python');assert.deepEqual(s.program.workspace,stored);assert.equal(changes,3);
 }finally{editor.dispose();container.remove();}
});

check('unchanged telemetry updates do not rebuild palette, code, counts or mode DOM',()=>{
 const document=dom.window.document,container=document.createElement('div');document.body.append(container);
 const s=state(templateProgramV16('line','simple'));s.program.mode='cpp';s.sim.running=false;
 const editor=createProgramV14(container,{state:s}),first=container.querySelector('[data-category]'),code=container.querySelector('.ps-code');
 const mutations=new dom.window.MutationObserver(()=>{});mutations.observe(container,{subtree:true,childList:true,attributes:true,characterData:true});
 const started=performance.now();
 try{
  for(let i=0;i<1000;i++){s.sim.time+=.01;editor.setState(s);}
  const records=mutations.takeRecords();metrics.telemetry1000Milliseconds=Number((performance.now()-started).toFixed(2));metrics.telemetryDOMMutations=records.length;
  assert.equal(records.length,0);assert.equal(container.querySelector('[data-category]'),first);assert.equal(container.querySelector('.ps-code'),code);
 }finally{mutations.disconnect();editor.dispose();container.remove();}
});

const stub='#include <cassert>\n#include <algorithm>\n#include <cstdlib>\n#include <cmath>\nusing byte=unsigned char;using std::abs;const byte A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,HIGH=1,LOW=0,INPUT=0,OUTPUT=1,INPUT_PULLUP=2;int levels[24]={0},pwm[24]={0};void pinMode(byte,byte){}void digitalWrite(byte p,bool v){levels[p]=v;}void analogWrite(byte p,int v){pwm[p]=v;}void delay(unsigned long){}void delayMicroseconds(unsigned int){}int digitalRead(byte p){return levels[p];}int analogRead(byte p){return levels[p]?1023:0;}unsigned long pulseIn(byte,byte,unsigned long){return 1160;}unsigned long millis(){return 0;}template<class A,class B,class C>A constrain(A a,B b,C c){return a<b?b:a>c?c:a;}struct S{void begin(int){}template<class T>void println(T){}}Serial;\n';
fs.writeFileSync(path.join(dir,'Servo.h'),'class Servo{bool ready=false;public:bool attached(){return ready;}void attach(int){ready=true;}void write(int){}int read(){return 90;}};');
check('generated simple C++ has complete helpers and drives actual stubbed Arduino outputs',()=>{
 const p={control:'simple',workspace:templateProgramV16('straight','simple',{speed:40})},cpp=generateProgramCodeV14({...p,workspace:{...p.workspace,setup:[n('robot_servo',{ANGLE:v(90)})]}},{},'cpp');
 const algorithm=cpp.slice(cpp.indexOf('// Алгоритм из блоков.'),cpp.indexOf('// Реализация простого API'));
 assert.ok(!/pinMode|digitalRead|digitalWrite|analogWrite|A0|A1/.test(algorithm));assert.match(algorithm,/motors.set\(Motor::Left, Direction::Forward, 40\)/);
 const main='int main(){setup();loop();assert(pwm[5]==102&&pwm[6]==102);motors.set(Motor::Left,Direction::Backward,70);assert(levels[4]==0&&levels[7]==1&&pwm[5]==178&&pwm[6]==102);motors.stop(Motor::Left);assert(pwm[5]==0&&pwm[6]==102);motors.stop();assert(pwm[5]==0&&pwm[6]==0);levels[A1]=HIGH;assert(sensors.line(LineSensor::Right));assert(!sensors.line(LineSensor::Left));assert(sensors.distanceCm()==20);return 0;}';
 const file=path.join(dir,'simple.cpp'),binary=path.join(dir,'simple');fs.writeFileSync(file,stub+cpp+main);execFileSync('g++',['-std=c++11','-I'+dir,file,'-o',binary]);execFileSync(binary);
});
check('simple Python uses only high-level motors/sensors API and every new template parses',()=>{
 for(const pattern of ['straight','avoid','line','square','empty']){
  const py=generateProgramCodeV14({control:'simple',workspace:templateProgramV16(pattern,'simple')},{},'python');
  assert.ok(!/pinMode|digitalRead|digitalWrite|analogWrite|analogRead|INPUT_PULLUP|A0|A1/.test(py));assert.match(py,/from asa_robot import \(motors, sensors, wait, millis/);
  const file=path.join(dir,pattern+'.py');fs.writeFileSync(file,py);execFileSync('python',['-m','py_compile',file]);
 }
});
check('tool selection resets activation, grip activation maps to closure and pause emits no tool change',()=>{
 const s=state({setup:[],loop:[n('asa_robot_tool',{},{TOOL:'suction'}),n('asa_robot_tool_active',{},{ACTIVE:'ON'}),wait(.1),n('asa_robot_tool',{},{TOOL:'gripper'}),wait(.1),n('asa_robot_tool_active',{},{ACTIVE:'ON'}),wait(5)]});
 s.robot.manipulator={kind:'articulated',tool:'gripper',toolActive:false,angles:[0,35,70,0],targets:[0,35,70,0]};
 let drive=step(s,.05);assert.equal(drive.armTool,'suction');assert.equal(drive.armToolActive,true);assert.equal(s.robot.manipulator.tool,'gripper');
 drive=step(s,.06);assert.equal(drive.armTool,'gripper');assert.equal(drive.armToolActive,false);
 drive=step(s,.1);assert.equal(drive.armGripper,0);assert.equal(drive.armToolActive,true);
 s.sim.running=false;drive=step(s,.1);assert.equal(drive.armTool,null);assert.equal(drive.armToolActive,null);assert.equal(drive.armGripper,null);
});
check('tool blocks survive native serialization and generate compilable teaching C++/Python',()=>{
 const w=native();
 try{
  const program={setup:[],loop:[n('asa_robot_tool',{},{TOOL:'pen'}),n('asa_robot_tool_active',{},{ACTIVE:'ON'}),wait(1)]};
  S.serialization.workspaces.load(programToScratchStateV15(program,'simple'),w);const workspace=scratchStateToProgramV15(S.serialization.workspaces.save(w));
  const cpp=generateProgramCodeV14({control:'simple',workspace},{manipulator:{kind:'parallel',tool:'pen'}},'cpp'),py=generateProgramCodeV14({control:'simple',workspace},{manipulator:{kind:'parallel',tool:'pen'}},'python');
  fs.writeFileSync(path.join(dir,'tools.cpp'),stub+cpp);fs.writeFileSync(path.join(dir,'tools.py'),py);
  execFileSync('g++',['-std=c++11','-fsyntax-only','-I'+dir,path.join(dir,'tools.cpp')]);execFileSync('python',['-m','py_compile',path.join(dir,'tools.py')]);assert.match(py,/robot.tool\("pen"\)/);assert.match(py,/robot.tool_active\(True\)/);assert.match(cpp,/не прошивка Dobot/);
 }finally{w.dispose();}
});
after(()=>{
 const files=['src/program-editor-v14.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/program-simple-v16.js','src/program-simple-code-v16.js','src/program-scratch-adapter-v15.js','src/scratch-workspace-v15.js','src/program-scratch-v15.css','qa/program-simple-v16.test.mjs'];
 const sourceSha256=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
 fs.writeFileSync(path.join(root,'assets/validation/program-simple-v16.json'),JSON.stringify({revision:16,suite:'program-simple',passed:checks.length,failed:failures.length,checks,failures,metrics,sourceSha256,nativeConnections:true,editorDOMTest:true,browserDragTest:false,cppCompiledAndHelpersExecuted:true,pythonSyntaxOnly:true,hardwareTest:false},null,2)+'\n');
 dom.window.close();fs.rmSync(dir,{recursive:true,force:true});
});

