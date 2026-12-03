import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {compileSourceProgramV17,SOURCE_LIMITS_V17} from '../src/program-source-compiler-v17.js';
import {prepareSourceProgramV17,getPreparedSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {normalizeProgramV14,templateProgramV17,templateProgramV19,templateArmProgramV15,templateFoamTaskV17,generateProgramCodeV14,stepProgramV14,resetProgramV14,createProgramBlockV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {normalizeManipulator,setManipulatorTool,setManipulatorToolActive} from '../src/manipulator-v15.js';
import {resetSimulation,stepSimulation,getPhysicsDiagnostics} from '../src/physics.js';
import {foamTaskLayoutV17} from '../src/manipulator-task-v17.js';

const root=path.resolve(import.meta.dirname,'..'),checks=[],failures=[],metrics={};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
function state({mode='cpp',control='simple',kind='mobile',pattern='straight',text,workspace,lineSensor='lineSensor-tcrt5000-analog'}={}){
 const robot={parts:{sensor:'sensor-hcsr04',lineSensor},lineSensorCount:2,servoAngle:0,...(kind!=='mobile'?{manipulator:{kind,angles:kind==='parallel'?[0,35,20,0]:[0,35,70,0],targets:kind==='parallel'?[0,35,20,0]:[0,35,70,0],tool:'gripper'}}:{})};
 const program=normalizeProgramV14({mode,control,pattern,workspace:workspace===null?null:workspace||(kind==='mobile'?templateProgramV17(pattern,control):templateArmProgramV15(robot))});
 if(text!==undefined)program.codeDrafts[programCodeKeyV17(program,robot)]={text,generatedFrom:''};
 return {robot,program,sim:{running:true,time:0,distance:1,lineAnalog:[1023,1023],lineReflectance:[1,1],lineSignals:[0,0]},circuit:{}};
}
function step(s,dt=1/120){s.sim.time+=dt;return s.program.mode==='blocks'?stepProgramV14(s,dt):stepSourceProgramV17(s,dt);}
function run(s,seconds=.05){let out;for(let n=0;n<Math.ceil(seconds*120);n++){out=step(s);if(out.error||out.done)break;}return out;}
function outputs(drive){return {left:drive.left,right:drive.right,servoAngle:drive.servoAngle,armTargets:drive.armTargets,armGripper:drive.armGripper,armTool:drive.armTool,armToolActive:drive.armToolActive};}
function near(a,b,tolerance=1e-4){if(typeof a==='number'&&typeof b==='number')assert.ok(Math.abs(a-b)<=tolerance,String(a)+' vs '+String(b));else if(Array.isArray(a)){assert.equal(a.length,b.length);a.forEach((x,i)=>near(x,b[i],tolerance));}else if(a&&typeof a==='object')for(const key of Object.keys(a))near(a[key],b[key],tolerance);else assert.equal(a,b);}
function transitions(s,seconds,observe){
 const events=[];let last='';
 for(let i=0;i<seconds*120;i++){observe?.(s,i);const d=step(s);assert.equal(d.error,null,d.error);const out=outputs(d),signature=JSON.stringify(out,(_,value)=>typeof value==='number'?Math.round(value*10000)/10000:value);if(signature!==last){events.push({at:(i+1)/120,out});last=signature;}if(d.done)break;}
 return events;
}
function foamWorkspace(kind,control){
 const workspace=templateFoamTaskV17(kind);
 if(kind!=='articulated'||control!=='arduino')return workspace;
 // Keep the former four-axis Arduino exercise. The current inverse layout
 // appends a neutral wrist roll; it has no assigned Arduino pin and must not
 // be silently emitted as a fifth hardware joint. Every move/wait/tool action
 // for the original four joints remains unchanged in this explicit fixture.
 const isRoll=node=>node.type==='asa_robot_joint_set'&&node.fields.JOINT==='5';
 const rolls=workspace.setup.filter(isRoll);assert.equal(rolls.length,12);
 for(const roll of rolls)assert.equal(roll.inputs.ANGLE.fields.VALUE,0);
 const setup=workspace.setup.filter(node=>!isRoll(node));
 assert.deepEqual([...new Set(setup.filter(node=>node.type==='asa_robot_joint_set').map(node=>node.fields.JOINT))],['1','2','3','4']);
 return {...workspace,setup};
}
check('ASA Lab sources match upstream Git blobs and the reproducible JavaScript port',()=>{
 execFileSync(process.execPath,['qa/build-text-runtime-v17.mjs','--check'],{cwd:root});
 const upstream=JSON.parse(fs.readFileSync(path.join(root,'assets/asa-lab-v17/text-runtime/upstream-files.json'),'utf8'));
 assert.equal(upstream.commit,'c63d19de69e63bcc9cb51e64ea35f3cabe600679');
 assert.equal(Object.keys(upstream.files).length,13);
 metrics.upstreamModules=13;
});
check('all generated mobile examples execute C++ and Python with the same timed drive transitions as blocks',()=>{
 let cases=0,transitionsCompared=0;
 for(const control of ['simple','arduino'])for(const pattern of ['straight','avoid','line','square']){
  const observe=(s,i)=>{s.sim.distance=i<80?.12:1;const signals=i<50?[1,0]:i<100?[0,1]:i<150?[1,1]:[0,0];s.sim.lineSignals=signals;s.sim.lineAnalog=signals.map(v=>v?100:950);s.sim.lineReflectance=s.sim.lineAnalog.map(v=>v/1023);};
  const expected=transitions(state({mode:'blocks',control,pattern}),3,observe);
  for(const mode of ['cpp','python']){
   const s=state({mode,control,pattern}),actual=transitions(s,3,observe);
   assert.equal(actual.length,expected.length,control+'/'+mode+'/'+pattern+' transition count');
   actual.forEach((entry,i)=>{near(entry.out,expected[i].out);assert.ok(Math.abs(entry.at-expected[i].at)<=1/120+.000001,'timing '+control+'/'+mode+'/'+pattern+' '+i);});
   cases++;transitionsCompared+=actual.length;
  }
 }
 metrics.mobileParityCases=cases;metrics.mobileTransitionsCompared=transitionsCompared;
});
check('both manipulator families run the complete foam command sequence in both languages and controls',()=>{
 let cases=0,totalTransitions=0;
 for(const kind of ['parallel','articulated'])for(const control of ['simple','arduino']){
  const workspace=foamWorkspace(kind,control),expected=transitions(state({kind,control,mode:'blocks',workspace}),25);
  assert.ok(expected.at(-1).at>15);
  for(const mode of ['cpp','python']){
   const actual=transitions(state({kind,control,mode,workspace}),25);assert.equal(actual.length,expected.length,kind+'/'+mode+'/'+control);
   actual.forEach((entry,i)=>{near(entry.out,expected[i].out);assert.ok(Math.abs(entry.at-expected[i].at)<=1/120+.000001);});
   cases++;totalTransitions+=actual.length;
  }
 }
 metrics.manipulatorParityCases=cases;metrics.manipulatorTransitionsCompared=totalTransitions;
});
check('fifth-joint foam commands remain simple-only and edited Arduino text fails without moving the arm',()=>{
 const workspace=templateFoamTaskV17('articulated');
 assert.ok(workspace.setup.some(node=>node.type==='asa_robot_joint_set'&&node.fields.JOINT==='5'));
 assert.throws(()=>normalizeProgramV14({control:'arduino',workspace}),/аппаратная распиновка/);
 for(const [mode,text]of [['cpp','void setup(){armJoint(5,35);}void loop(){}'],['python','def setup():\n  robot.joint(5, 35)\ndef loop():\n  pass\n']]){
  const s=state({kind:'articulated',control:'arduino',mode,text,workspace:foamWorkspace('articulated','arduino')}),before=structuredClone(s.robot.manipulator),d=step(s);
  assert.match(d.error,/аппаратная распиновка/);assert.equal(d.armTargets,null);assert.deepEqual(s.robot.manipulator,before);
 }
 metrics.arduinoArmAxes=[1,2,3,4];metrics.arduinoFifthJointRejected={blocks:true,cpp:true,python:true};
});
check('edited source is authoritative even when the hidden blocks command another direction',()=>{
 for(const control of ['simple','arduino'])for(const mode of ['cpp','python']){
  const text=mode==='cpp'?'void setup(){ motors.wheels(-17,63); } void loop(){ wait(1); }':'def setup():\n  motors.wheels(-17, 63)\ndef loop():\n  wait(1)\n';
  const s=state({mode,control,text}),before=structuredClone(s.program.workspace),d=run(s);
  assert.equal(d.error,null);near(d.left,-.17);near(d.right,.63);assert.deepEqual(s.program.workspace,before);
  assert.equal(s.sim.programRuntime.sourceAuthority,'text');
 }
});
check('workspace-null execution uses the displayed lesson source and keeps new arms empty',()=>{
 for(const kind of ['mobile','parallel','articulated'])for(const mode of ['cpp','python']){
  const s=state({kind,mode,pattern:'line',workspace:null}),workspace=templateProgramV19(kind==='mobile'?'line':'empty','simple',s.program);
  const expected=generateProgramCodeV14({...s.program,workspace},s.robot,mode,{runtimeOnly:true}),compiled=prepareSourceProgramV17(s);
  if(mode==='cpp')assert.doesNotMatch(compiled.source,/Arduino Uno R3|void AsaMotors::apply/);
  assert.equal(compiled.ok,true,compiled.error);assert.equal(compiled.source,expected);assert.equal(run(s).error,null);
 }
});
check('dead unsupported source rejects before any actuator action and never falls back to blocks',()=>{
 for(const [mode,text]of [['cpp','void setup(){motors.wheels(90,90); if(false){fetch(1);} } void loop(){}'],['python','def setup():\n  motors.wheels(90, 90)\n  if False:\n    open("file")\ndef loop():\n  pass\n']]){
  const s=state({mode,text}),compiled=prepareSourceProgramV17(s);assert.equal(compiled.ok,false);const d=step(s);assert.ok(d.error);assert.equal(d.left,0);assert.equal(d.right,0);assert.deepEqual(s.sim.programRuntime.trace,[]);
 }
});
check('source compiler rejects arbitrary imports, host access, unsupported libraries and excessive nesting',()=>{
 for(const [language,source]of [['python','import os\nos.system("echo hello")'],['python','from urllib import request\nrequest.get("x")'],['cpp','#include <WiFi.h>\nvoid setup(){} void loop(){}'],['cpp','void setup(){window.alert(1);} void loop(){}'],['cpp','void setup(){ motors.wheels('+ '('.repeat(60)+'1'+')'.repeat(60)+', 2); } void loop(){}']])assert.equal(compileSourceProgramV17(source,language).ok,false,source);
 assert.equal(compileSourceProgramV17('x'.repeat(SOURCE_LIMITS_V17.characters+1),'cpp').ok,false);
 for(const extra of ['garbage garbage;','class X {public: int x;};','int x[2]={1,2};','extern int x;','int another(){return 2;}'])assert.equal(compileSourceProgramV17('void setup(){} void loop(){} '+extra).ok,false,extra);
});
check('edited generated C++ hardware helpers fail closed while whitespace and comments remain editable',()=>{
 const s=state(),source=generateProgramCodeV14(s.program,s.robot,'cpp');
 assert.equal(compileSourceProgramV17(source.replace('left_ = constrain(left, -100, 100);','left_ = 100;'),'cpp').ok,false);
 assert.equal(compileSourceProgramV17(source.replace('void AsaMotors::begin() {','// мой комментарий\nvoid AsaMotors::begin() \n {'),'cpp').ok,true);
 assert.equal(compileSourceProgramV17('void setup(){int motors=1;motors.set(0,0,50);} void loop(){}','cpp').ok,false);
 assert.equal(compileSourceProgramV17('def setup():\n  motors = 1\n  motors.wheels(20, 20)\ndef loop():\n  pass','python').ok,false);
 const arm=state({kind:'parallel'}),armSource=generateProgramCodeV14(arm.program,arm.robot,'cpp');
 const selectedSource=armSource.replace('activeTool = ArmTool::Gripper','activeTool = ArmTool::Suction');
 assert.equal(compileSourceProgramV17(selectedSource,'cpp',{robot:arm.robot}).ok,true);
 const selected=state({kind:'parallel',text:selectedSource});assert.equal(step(selected).armTool,'suction');
});
check('runaway loops are bounded by the ASA interpreter and stop actuators',()=>{
 for(const [mode,text]of [['cpp','void setup(){motors.wheels(80,80);while(true){} } void loop(){}'],['python','def setup():\n  motors.wheels(80, 80)\n  while True:\n    pass\ndef loop():\n  pass\n']]){
  const s=state({mode,text}),d=step(s);assert.match(d.error,/лимит 512/);assert.equal(d.left,0);assert.equal(d.right,0);assert.deepEqual(s.sim.programRuntime.trace,[]);
 }
});
check('pause, resume, reset, source edits and simulation rewinds preserve the intended execution state',()=>{
 const s=state({text:'void setup(){motors.wheels(20,30);wait(.2);motors.wheels(-40,50);}void loop(){wait(1);}'});
 near(run(s,.1).left,.2);const clock=s.sim.programRuntime.clock;s.sim.running=false;stepSourceProgramV17(s,.25);assert.equal(s.sim.programRuntime.clock,clock);
 assert.equal(prepareSourceProgramV17(s).ok,true);s.sim.running=true;near(run(s,.15).left,-.4);
 resetSourceProgramV17(s);s.sim.time=0;near(step(s).left,.2);
 s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text:'void setup(){motors.wheels(7,9);} void loop(){wait(1);}'};
 near(step(s).left,.07);s.sim.time=0;near(stepSourceProgramV17(s,1/120).left,.07);
});
check('installed DO reads digital levels and only zero or 1023 through ADC in edited source',()=>{
 const s=state({control:'arduino',lineSensor:'lineSensor-tcrt5000',text:'void setup(){Serial.begin(9600);} void loop(){Serial.println(digitalRead(A0));Serial.println(analogRead(A0));delay(1000);}'});
 s.sim.lineSignals=[0,0];s.sim.lineReflectance=[.25,.7];s.sim.lineAnalog=[256,716];assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['0','0']);
 resetSourceProgramV17(s);s.sim.time=0;s.sim.lineSignals=[1,0];assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['1','1023']);
 metrics.digitalLineReadings=[[0,0],[1,1023]];
});
check('installed AO supplies continuous reflection through the actual edited text runtime',()=>{
 const s=state({control:'arduino',lineSensor:'lineSensor-tcrt5000-analog',text:'void setup(){Serial.begin(9600);} void loop(){Serial.println(analogRead(A0));Serial.println(sensors.reflection(LineSensor::Left));delay(1000);}'});
 s.sim.lineSignals=[0,0];s.sim.lineReflectance=[.25,.7];s.sim.lineAnalog=[256,716];assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['767','256']);
 resetSourceProgramV17(s);s.sim.time=0;s.sim.lineAnalog=[716,256];s.sim.lineReflectance=[.7,.25];assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['307','716']);
 metrics.analogLineReadings={columns:['rawAdc','normalizedReflection'],samples:[[767,256],[307,716]]};
});
check('DO plus analog reflection rejects before preceding actuator commands can execute',()=>{
 const results=[];
 for(const mode of ['cpp','python'])for(const control of ['simple','arduino']){
  const text=mode==='cpp'?'void setup(){analogWrite(5,120);Serial.println(sensors.reflection(LineSensor::Left));}void loop(){}':'from asa_robot import sensors\ndef setup():\n  print(sensors.reflection("left"))\n';
  const s=state({mode,control,lineSensor:'lineSensor-tcrt5000',text}),drive=step(s);
  assert.match(drive.error,/аналоговый датчик линии \(AO\)/);assert.equal(drive.left,0);assert.equal(drive.right,0);assert.deepEqual(s.sim.programRuntime.serial,[]);
  results.push({mode,control,error:drive.error,motors:[drive.left,drive.right]});
 }
 metrics.digitalReflectionRejected=results;
});
check('edited Python executes variables, precedence, strings, descending range and numeric helpers',()=>{
 const text='def setup():\n  x = 2\n  print("a=b")\n  print(not x == 3)\n  print(-7 // 3)\n  print(-7 % 3)\n  print(5 / 2)\n  for i in range(2, -1, -1):\n    print(i)\n    wait(.01)\n  x %= 2\n  print(x)\n',s=state({mode:'python',text});
 assert.equal(run(s,.2).error,null);assert.deepEqual(s.sim.programRuntime.serial,['a=b','1','-3','2','2.5','2','1','0','0']);assert.equal(s.sim.programRuntime.done,true);
});
check('Python numeric helper functions and generated shared variables execute across simulation waits',()=>{
 const text='def drive(speed):\n  motors.wheels(speed, -speed)\n  wait(.02)\ndef setup():\n  _vars["скорость"] = 12\n  drive(_vars["скорость"])\n  _vars["скорость"] += 3\n  drive(_vars["скорость"])\ndef loop():\n  wait(1)\n',s=state({mode:'python',text});
 near(step(s).left,.12);near(run(s,.04).left,.15);assert.equal(s.sim.programRuntime.error,null);
});
check('invalid arithmetic and range arguments stop the text program with a visible error',()=>{
 for(const text of ['def setup():\n  x = 0\n  print(1 / x)\ndef loop():\n  pass','def setup():\n  for i in range(0, 4, 0):\n    motors.wheels(30, 30)\ndef loop():\n  pass']){
  const s=state({mode:'python',text}),d=step(s);assert.ok(d.error);assert.equal(d.left,0);assert.equal(d.right,0);
 }
});
check('text servo read-after-write and arm tool commands share the actual host actuator contract',()=>{
 const s=state({text:'void setup(){Serial.begin(9600);pusher.angle(73);Serial.println(servoRead(3));}void loop(){wait(1);}'});
 const d=step(s);assert.equal(d.error,null);near(d.servoAngle,73);assert.deepEqual(s.sim.programRuntime.serial,['73']);
 const arm=state({kind:'parallel',text:'void setup(){armTool(ArmTool::Suction);armJoint(1,35);armToolActive(true);wait(1);}void loop(){wait(1);}'});
 const result=step(arm);assert.equal(result.error,null);assert.equal(result.armTool,'suction');assert.equal(result.armToolActive,true);near(result.armTargets[0],35);
});
check('two simultaneous text sessions remain isolated and deterministic',()=>{
 const a=state({text:'void setup(){motors.wheels(11,22);}void loop(){wait(.1);}'});
 const b=state({text:'void setup(){motors.wheels(-55,-66);}void loop(){wait(.1);}'});
 for(let i=0;i<100;i++){near(step(a).left,.11);near(step(b).left,-.55);}
 const c=state({text:a.program.codeDrafts[programCodeKeyV17(a.program,a.robot)].text});for(let i=0;i<100;i++)step(c);
 assert.deepEqual(a.sim.programRuntime,c.sim.programRuntime);
});
check('an explicitly empty Arduino loop remains idle and keeps the last motor command',()=>{
 for(const [mode,text]of [['cpp','void setup(){motors.wheels(24,36);}void loop(){}'],['python','def setup():\n  motors.wheels(24, 36)\ndef loop():\n  pass']]){
  const s=state({mode,text}),d=run(s,.3);assert.equal(d.done,false);near(d.left,.24);near(d.right,.36);
 }
});
check('C++ casts use ASA AVR conversions and Python min/max evaluate one expression once',()=>{
 const cpp=state({text:'void setup(){Serial.begin(9600);int n=(int)3.9;Serial.println(n);Serial.println((long)5/2);}void loop(){}'});assert.equal(step(cpp).error,null);assert.deepEqual(cpp.sim.programRuntime.serial,['3','2']);
 const py=state({mode:'python',text:'def setup():\n  print(min(2.5, 1.5))\n  print(max(-3, -1))\n  print(abs(-2.5))\n'});
 assert.equal(step(py).error,null);assert.deepEqual(py.sim.programRuntime.serial,['1.5','-1','2.5']);
});
check('Python range retains the last assigned value and body assignment cannot alter its iterator',()=>{
 const s=state({mode:'python',text:'def setup():\n  for i in range(3):\n    print(i)\n    i = 99\n  print(i)\n  for j in range(3):\n    pass\n  print(j)\n  for j in range(0):\n    pass\n  print(j)\n'});
 assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['0','1','2','99','2','2']);
 const unbound=state({mode:'python',text:'def setup():\n  for i in range(0):\n    pass\n  print(i)\n'});assert.ok(step(unbound).error);
});
check('Python logical operators keep numeric operands and short circuit without AVR int16 literal overflow',()=>{
 const s=state({mode:'python',text:'def setup():\n  print(3 or 7)\n  print(3 and 7)\n  print(0 and (1 / 0))\n  print(3 or (1 / 0))\n  print(500 * 500)\n'});
 assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['3','7','0','3','250000']);
});
check('Python rejects keyword bindings and fractional or inverted random bounds',()=>{
 for(const source of ['def setup():\n  True = 2\n','def f(True):\n  print(True)\ndef setup():\n  f(1)\n'])assert.equal(compileSourceProgramV17(source,'python').ok,false);
 for(const bounds of ['1.5, 4','4, 1']){
  const s=state({mode:'python',text:'def setup():\n  print(random.randint('+bounds+'))\n'});assert.match(step(s).error,/целые границы/);
 }
 assert.equal(compileSourceProgramV17('from asa_robot import nonexistent\n\ndef setup():\n  motors.wheels(90, 90)\n  wait(.1)\n','python').ok,false);
});
check('an unchanged generated manipulator draft restarts after its own tool switch',()=>{
 for(const control of ['simple','arduino']){
  const s=state({kind:'parallel',control,workspace:templateFoamTaskV17('parallel')});
  const text=generateProgramCodeV14(s.program,s.robot,'cpp');s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text};
  for(let i=0;i<36;i++){const d=step(s);assert.equal(d.error,null);if(d.armTool)s.robot.manipulator.tool=d.armTool;}
  assert.equal(s.robot.manipulator.tool,'suction');resetSourceProgramV17(s);
  assert.equal(prepareSourceProgramV17(s).ok,true);assert.equal(prepareSourceProgramV17(s).source,text);
  const d=step(s);assert.equal(d.error,null);assert.equal(d.armTool,'suction');assert.ok(s.sim.programRuntime.clock<.01);
 }
});
check('prepared source getter is read-only, survives tool feedback and rejects stale editor identities',()=>{
 const s=state({kind:'parallel',workspace:templateFoamTaskV17('parallel')});
 const initialState=structuredClone(s);
 assert.equal(getPreparedSourceProgramV17(s),null);
 assert.deepEqual(s,initialState);
 const compilation=prepareSourceProgramV17(s),view=getPreparedSourceProgramV17(s);
 assert.deepEqual(view,{language:'cpp',source:compilation.source});
 assert.equal(Object.isFrozen(view),true);
 assert.throws(()=>{view.source='changed';},TypeError);
 assert.equal(prepareSourceProgramV17(s),compilation);
 const d=step(s);s.robot.manipulator.tool=d.armTool;
 assert.equal(s.robot.manipulator.tool,'suction');
 const afterStep=structuredClone(s);
 for(let i=0;i<10;i++)assert.equal(getPreparedSourceProgramV17(s).source,compilation.source);
 assert.deepEqual(s,afterStep);
 s.sim.running=false;s.sim.paused=true;
 assert.equal(getPreparedSourceProgramV17(s).source,compilation.source);
 const original=s.program;
 s.program={...original,mode:'python'};assert.equal(getPreparedSourceProgramV17(s),null);
 s.program={...original,control:'arduino'};assert.equal(getPreparedSourceProgramV17(s),null);
 s.program={...original,workspace:structuredClone(original.workspace)};assert.equal(getPreparedSourceProgramV17(s),null);
 s.program={...original,codeDrafts:{[programCodeKeyV17(original,s.robot)]:{text:'void setup(){}void loop(){}'}}};assert.equal(getPreparedSourceProgramV17(s),null);
 s.program=original;assert.equal(getPreparedSourceProgramV17(s).source,compilation.source);
 assert.equal(prepareSourceProgramV17(s),compilation,'getter cannot evict prepared code');
 resetSourceProgramV17(s);assert.equal(getPreparedSourceProgramV17(s),null);
 const bad=state({text:'void setup(){unsupported();}void loop(){}'});assert.equal(prepareSourceProgramV17(bad).ok,false);assert.equal(getPreparedSourceProgramV17(bad),null);
});
check('Python quoted Unicode strings share dictionary keys and runtime diagnostics name the original source line',()=>{
 const source='def setup():\n  _vars[\'\\u0430\'] = 17\n  print(_vars["а"])\n  print(\'hello\')\n';
 const s=state({mode:'python',text:source});assert.equal(step(s).error,null);assert.deepEqual(s.sim.programRuntime.serial,['17','hello']);
 const fault=state({mode:'python',text:'def setup():\n  if False:\n    x = 4\n  print(x)\n'});
 assert.match(step(fault).error,/Строка 4:/);
 assert.equal(compileSourceProgramV17('def setup():\n  print("\\q")\n','python').ok,false);
});
check('unconnected sound and raw circuit ultrasonic commands reject before movement',()=>{
 for(const command of ['tone(3,440)','noTone(3)','readUltrasonicCm(9,10)']){
  const s=state({text:'void setup(){motors.wheels(50,50);'+command+';}void loop(){}'});
  assert.equal(prepareSourceProgramV17(s).ok,false);assert.equal(step(s).left,0);
 }
});
check('source-driven physics picks and places both cubes for both arms, languages and controls after real tool feedback',()=>{
 const results=[];
 for(const kind of ['parallel','articulated'])for(const control of ['simple','arduino'])for(const mode of ['cpp','python']){
  const preset=createFieldPresetV9('arm-'+kind),s={robot:normalizeRobot({parts:defaultRobotParts()}),sim:{},objects:preset.objects,lines:[],field:preset.field,circuit:{}};
  s.robot.manipulator=normalizeManipulator({kind,tool:'gripper'});resetSimulation(s);
  s.program=normalizeProgramV14({control,mode,workspace:foamWorkspace(kind,control)});
  // Exercise both generated source and a persisted source draft.
  if(control==='arduino')s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text:generateProgramCodeV14(s.program,s.robot,mode),generatedFrom:''};
  const before=prepareSourceProgramV17(s);assert.equal(before.ok,true,before.error);s.sim.running=true;
  const cubes=s.objects.filter(o=>o.material==='foam'),picked=new Set(),peaks=new Map(),layout=foamTaskLayoutV17(kind);
  const programStep=dt=>{
   const d=stepSourceProgramV17(s,dt);assert.equal(d.error,null,d.error);
   if(d.armTargets)s.robot.manipulator.targets=[...d.armTargets];
   if(d.armTool&&d.armTool!==s.robot.manipulator.tool)setManipulatorTool(s.robot,d.armTool);
   if(typeof d.armToolActive==='boolean')setManipulatorToolActive(s.robot,d.armToolActive);
   if(Number.isFinite(d.armGripper))s.robot.manipulator.targetGripper=d.armGripper;
   return d;
  };
  for(let i=0;i<2760;i++){
   stepSimulation(s,1/120,{speed:0,pattern:'straight',powered:true,programStep});
   if(s.sim.manipulatorTool?.heldObjectId)picked.add(s.sim.manipulatorTool.heldObjectId);
   for(const o of cubes)peaks.set(o.id,Math.max(peaks.get(o.id)||0,o.y));
  }
  assert.equal(prepareSourceProgramV17(s),before,'actuator tool changes must not invalidate source');
  assert.equal(s.robot.manipulator.tool,'suction');assert.equal(s.sim.manipulatorTask.finished,true);
  assert.deepEqual(s.sim.manipulatorTask.completed,cubes.map(o=>o.id));assert.equal(picked.size,2);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);
  assert.ok(s.sim.programRuntime.clock>22);assert.equal(s.sim.experienceEvents.filter(e=>e.type==='finish').length,1);
  const placements=cubes.map((o,i)=>{const error=Math.hypot(o.x-layout[i].target.x,o.z-layout[i].target.z);assert.ok(error<.005);assert.ok(Math.abs(o.y)<.003);assert.ok(peaks.get(o.id)>.05);return {id:o.id,error,peak:peaks.get(o.id)};});
  results.push({kind,control,mode,finishTime:s.sim.manipulatorTask.finishTime,completed:2,placements});
 }
 metrics.sourcePhysicsFoamTasks=results;
});
after(()=>{
 const files=['src/program-source-compiler-v17.js','src/program-source-runtime-v17.js','src/program-source-bridge-v17.js','src/program-runtime-v14.js','src/program-simple-code-v16.js','src/program-ui-state-v17.js','src/program-definitions-v14.js','src/program-definitions-v15.js','src/program-simple-v16.js','src/program-scratch-adapter-v15.js','src/manipulator-task-v17.js','src/catalog.js','src/field-catalog-v9.js','src/manipulator-v15.js','src/manipulator-physics-v16.js','src/manipulator-task-runtime-v17.js','src/physics.js','src/drive-model-v17.js','src/robot-model.js','src/field-zones-v17.js','qa/build-text-runtime-v17.mjs','qa/text-runtime-v17.test.mjs','assets/asa-lab-v17/text-runtime/upstream-files.json','assets/asa-lab-v17/text-runtime/provenance.json'];
 function visit(dir){for(const entry of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){const p=dir+'/'+entry.name;if(entry.isDirectory())visit(p);else files.push(p);}}
 visit('src/asa-runtime-v17');visit('assets/asa-lab-v17/text-runtime/source');
 const sourceSha256=Object.fromEntries(files.sort().map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
 fs.writeFileSync(path.join(root,'assets/validation/text-runtime-v17.json'),JSON.stringify({revision:17,suite:'text-runtime',passed:checks.length,failed:failures.length,checks,failures,metrics,sourceSha256,sourceAuthority:'edited text; no block fallback',cppRuntime:'ASA Lab bounded interpreter, legacy-ms-v1',pythonRuntime:'checked educational numeric/API subset lowered to the same interpreter',fullCppCompiler:false,fullPythonInterpreter:false,physicalArduino:false},null,2)+'\n');
});
