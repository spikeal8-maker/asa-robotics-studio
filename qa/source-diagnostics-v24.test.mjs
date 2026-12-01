import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {stepSourceProgramV17,prepareSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {normalizeProgramV14,generateProgramCodeV14,templateProgramV17} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {programCommandReferenceV17,groupProgramReferenceV24} from '../src/program-code-reference-v17.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createManipulatorConfig} from '../src/manipulator-v15.js';

const files=['src/program-source-compiler-v17.js','src/program-source-runtime-v17.js','src/program-ui-state-v17.js','src/program-code-reference-v17.js','src/program-runtime-v14.js','src/manipulator-inputs-v20.js','src/asa-runtime-v17/arduino-program-runtime.js','qa/source-diagnostics-v24.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(new URL('../'+file,import.meta.url))).digest('hex'),sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)]));
const checks=[],metrics={diagnosticCases:[],referenceExecutions:0,referenceByProfile:{},budgetStops:[],generatorRuns:0};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function robotFor(kind='user'){
 if(['user','round'].includes(kind)){const robot=robotPresetConfig(kind);robot.parts.lineSensor='lineSensor-tcrt5000-analog';return robot;}
 return {parts:{},manipulator:createManipulatorConfig({kind,sensors:{distance:true,color:true,keyboard:true,pointer:true}})};
}
function stateFor(source,language='cpp',control='simple',kind='user'){
 const robot=robotFor(kind),program=normalizeProgramV14({mode:language,control,textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}});
 program.codeDrafts[programCodeKeyV17(program,robot)]={text:source,generatedFrom:''};
 return {robot,program,circuit:{},sim:{running:true,time:0,distance:.42,lineAnalog:[256,716],lineSignals:[true,false],lineReflectance:[.25,.7],manipulatorSensors:{distanceCm:42,color:{r:120,g:50,b:90}},motorTelemetry:{left:{angleDeg:180,revolutions:.5,powerW:1.2},right:{angleDeg:-90,revolutions:-.25,powerW:.8}}}};
}
function advance(state,count=30){let result;for(let index=0;index<count;index++){result=stepSourceProgramV17(state,.01);state.sim.time+=.01;if(result.error||result.done)break;}return result;}
function exampleProgram(entry,language){
 if(entry.placement==='program'){
  const helper=language==='cpp'?/^void (pauseFor|pauseIfPositive)\(/.exec(entry.example):/^def (pause_for|pause_if_positive)\(/.exec(entry.example);
  if(helper)return entry.example+(language==='cpp'?'\nvoid setup(){'+helper[1]+'(0);'+helper[1]+'(0.02);}\nvoid loop(){wait(0.02);}':'\ndef setup():\n    '+helper[1]+'(0)\n    '+helper[1]+'(0.02)\ndef loop():\n    wait(0.02)');
  return entry.example;
 }
 return language==='cpp'?'void setup(){\n'+entry.example+'\n}\nvoid loop(){wait(0.02);}':'def setup():\n'+entry.example.split('\n').map(line=>'    '+line).join('\n')+'\ndef loop():\n    wait(0.02)';
}
function expectDiagnostic(source,language,line,pattern){
 const compilation=compileSourceProgramV17(source,language,{robot:robotFor()});assert.equal(compilation.ok,false,source);assert.equal(compilation.diagnostics[0].line,line,compilation.error);assert.match(compilation.error,new RegExp('^Строка '+line+':'));assert.match(compilation.error,pattern);
 const diagnostic=compilation.diagnostics[0],originalLine=source.split('\n')[line-1];assert.equal(source.slice(diagnostic.start,diagnostic.start+diagnostic.length),originalLine);metrics.diagnosticCases.push({language,line,message:diagnostic.message});
 const state=stateFor(source,language),result=advance(state,1);assert.equal(result.left,0);assert.equal(result.right,0);assert.equal(state.sim.programRuntime.diagnostics[0].line,line);
}

check('C++ diagnostics preserve original lines through comments, multiline calls and helper functions',()=>{
 expectDiagnostic('// Заголовок\n\nvoid setup() {\n  wait(\n    0.02\n  );\n  missingCall();\n}\n','cpp',7,/missingCall/);
 expectDiagnostic('/* Первая\n   вторая */\nvoid helper() {\n  wait(0.02);\n  missingCall();\n}\nvoid setup(){helper();}\n','cpp',5,/missingCall/);
 expectDiagnostic('// Заголовок\nvoid setup() {\n  wait(0.02);\n\n  motors.stop()\n}\n','cpp',5,/точк.*запятой/);
 expectDiagnostic('// Заголовок\nvoid setup() {\n  wait(0.02);\n','cpp',2,/Не закрыта скобка/);
 expectDiagnostic('// Заголовок\nvoid setup() {\n  Serial.println("не закрыта);\n}\n','cpp',3,/Не закрыта строка/);
 expectDiagnostic('// Заголовок\nvoid setup() {\n  motors.set(Motor::All, Direction::Forward, 35);\n  motors.set(\n    "unknown",\n    "forward",\n    30\n  );\n}\n','cpp',4,/Неверный аргумент/);
});

check('Python parser and compiled diagnostics agree on the original line and readable message',()=>{
 expectDiagnostic('# Заголовок\n\ndef setup():\n    wait(0.02)\n    if True:\n        missingCall()\n','python',6,/missingCall/);
 expectDiagnostic('# Заголовок\n\ndef setup():\n    value = 1 +\n','python',4,/Пустое выражение/);
 expectDiagnostic('# Заголовок\n\ndef setup():\n    print("не закрыта)\n','python',4,/Не закрыта строка/);
 expectDiagnostic('# Заголовок\nimport os\n','python',2,/math, random и asa_robot/);
 expectDiagnostic('# Заголовок\ndef setup(value):\n    wait(0.02)\n','python',2,/не принимает аргументы/);
 expectDiagnostic('# Заголовок\ndef setup():\n    wait(0.02)\n      wait(0.02)\n','python',4,/Неожиданный отступ/);
 expectDiagnostic('# Заголовок\ndef setup():\n    pass\nprint(42)\n','python',4,/внутрь setup/);
});

check('runtime arithmetic faults stop already moving motors and retain the authored source line',()=>{
 for(const language of ['cpp','python']){
  const source=language==='cpp'?'// a\nvoid setup(){\n motors.wheels(35,35);\n wait(.03);\n int zero=0;\n float ratio=1.0/zero;\n}\nvoid loop(){wait(.02);}':'# a\ndef setup():\n    motors.wheels(35,35)\n    wait(0.03)\n    zero=0\n    ratio=1/zero\ndef loop():\n    wait(0.02)',state=stateFor(source,language);
  assert.equal(prepareSourceProgramV17(state).ok,true);assert.equal(advance(state,1).left,.35);const result=advance(state,10);assert.equal(result.left,0);assert.equal(result.right,0);assert.match(result.error,/^Строка 6:.*ноль/);assert.equal(state.sim.programRuntime.diagnostics[0].line,6);assert.equal(state.sim.programRuntime.diagnostics[0].code,'arithmetic_error');
  assert.equal(advance(state,10).left,0);assert.equal(state.sim.programRuntime.trace.filter(entry=>entry.command==='_asaWheels').length,1);metrics.diagnosticCases.push({language,line:6,message:result.error,runtime:true});
 }
});

check('infinite no-wait loops fail within the bounded runtime and cannot leave previous motor commands active',()=>{
 for(const language of ['cpp','python'])for(const body of ['empty','assignment']){
  const source=language==='cpp'?'void setup(){\n motors.wheels(35,35);\n wait(0.03);\n int count=0;\n while(true){'+(body==='assignment'?'count++;':'')+'}\n}\nvoid loop(){wait(0.02);}':'def setup():\n    motors.wheels(35,35)\n    wait(0.03)\n    count=0\n    while True:\n        '+(body==='assignment'?'count += 1':'pass')+'\ndef loop():\n    wait(0.02)',state=stateFor(source,language);
  assert.equal(advance(state,1).left,.35);const before=performance.now(),result=advance(state,10),milliseconds=performance.now()-before;
  assert.ok(milliseconds<2000,'bounded execution must return promptly');assert.equal(result.left,0);assert.equal(result.right,0);assert.match(result.error,/лимит|не успела/);assert.match(result.error,/wait\(0.02\).*delay\(20\)/);assert.ok(state.sim.programRuntime.diagnostics.length);assert.equal(advance(state,10).left,0);metrics.budgetStops.push({language,body,milliseconds,code:state.sim.programRuntime.diagnostics[0].code,message:result.error});
 }
});

check('Arduino faults zero exposed GPIO outputs as well as the motor command',()=>{
 for(const language of ['cpp','python']){
  const statements=['pinMode(4, OUTPUT)','pinMode(7, OUTPUT)','pinMode(5, OUTPUT)','digitalWrite(4, HIGH)','digitalWrite(7, LOW)','analogWrite(5, 128)','wait(0.03)'],source=language==='cpp'?'void setup(){\n'+statements.map(line=>line+';').join('\n')+'\nint zero=0;\nSerial.println(1/zero);\n}\nvoid loop(){delay(20);}':'def setup():\n'+statements.map(line=>'    '+line).join('\n')+'\n    zero=0\n    print(1/zero)\ndef loop():\n    delay(20)',state=stateFor(source,language,'arduino');
  assert.ok(advance(state,1).left>.49);assert.equal(state.sim.programRuntime.pins['5'],128);const result=advance(state,10);assert.ok(result.error);assert.equal(result.left,0);assert.equal(result.right,0);assert.ok(Object.values(state.sim.programRuntime.pins).every(value=>value===0));
 }
});

check('every reference snippet compiles and runs with the actual language, robot and installed capability profile',()=>{
 for(const kind of ['user','round','parallel','articulated'])for(const control of ['simple','arduino'])for(const language of ['cpp','python']){
  const entries=programCommandReferenceV17(control,language,robotFor(kind)),profile=[kind,control,language].join(':');metrics.referenceByProfile[profile]=0;
  assert.equal(groupProgramReferenceV24(entries).flatMap(group=>group.entries).length,entries.length);assert.equal(new Set(entries.map(entry=>entry.id)).size,entries.length);
  for(const entry of entries){
   const source=exampleProgram(entry,language),state=stateFor(source,language,control,kind),compiled=prepareSourceProgramV17(state);assert.equal(compiled.ok,true,profile+' / '+entry.id+' / '+compiled.error);
   const result=advance(state,35);assert.equal(result.error,null,profile+' / '+entry.id+' / '+result.error);metrics.referenceExecutions++;metrics.referenceByProfile[profile]++;
  }
 }
 assert.ok(metrics.referenceExecutions>600);
});

check('unavailable sensor/input APIs and unsupported full-language features fail explicitly before movement',()=>{
 const unavailable=['sensors.reflection("left")','input.key_pressed("space")'];
 for(const expression of unavailable){const source='def setup():\n    value = '+expression+'\n',robot=robotFor();robot.parts.lineSensor=null;robot.inputs={keyboard:false,pointer:false};const compiled=compileSourceProgramV17(source,'python',{robot});assert.equal(compiled.ok,false);assert.equal(compiled.diagnostics[0].line,2);assert.match(compiled.error,/датчик|клавиатур/);}
 for(const [language,source] of [['python','import os\nos.system("touch file")'],['python','def setup():\n    values = [1, 2, 3]'],['python','def setup():\n    value = 2 ** 3'],['cpp','#include <vector>\nvoid setup(){}'],['cpp','void setup(){tone(8,440,500);}']]){
  const state=stateFor(source,language),compiled=prepareSourceProgramV17(state);assert.equal(compiled.ok,false,source);const result=advance(state,1);assert.ok(result.error);assert.equal(result.left,0);assert.equal(result.right,0);
 }
});

check('existing generated algorithms retain executable meaning after C++ line preservation',()=>{
 for(const kind of ['user','round'])for(const control of ['simple','arduino'])for(const language of ['cpp','python']){
  const robot=robotFor(kind),workspace=templateProgramV17('straight',control,{speed:37}),source=generateProgramCodeV14({mode:language,control,workspace,speed:37},robot,language),state=stateFor(source,language,control,kind);
  const compiled=prepareSourceProgramV17(state);assert.equal(compiled.ok,true,compiled.error);const result=advance(state,5);assert.equal(result.error,null,result.error);assert.ok(result.left>0);assert.ok(result.right>0);metrics.generatorRuns++;
 }
});

after(()=>{
 const sourceChangedDuringRun=files.filter(file=>sha(file)!==sourceSha256[file]),report={revision:24,suite:'source-diagnostics-v24',passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,metrics,sourceSha256,sourceChangedDuringRun,scope:'Actual Studio compiler plus frozen ASA bounded runtime. Original line locations are checked for syntax/capability/arithmetic errors. Native statement-budget diagnostics do not expose a line; the UI reports the exact budget fault and a repair hint without inventing a source location. GPIO and motor safety are checked in the runtime adapter; physical mechanics and browser painting are separate.'};
 writeFileSync(new URL('../assets/validation/source-diagnostics-v24.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 const editorPath=new URL('../assets/validation/program-editor-v24.json',import.meta.url),editor=existsSync(editorPath)?JSON.parse(readFileSync(editorPath,'utf8')):null;
 if(editor){
  const staleEditor=Object.entries(editor.sourceSha256).filter(([file,value])=>sha(file)!==value).map(([file])=>file);
  writeFileSync(new URL('../assets/validation/editor-v24.json',import.meta.url),JSON.stringify({revision:24,suite:'editor-v24',passed:editor.passed+report.passed,failed:editor.failed+report.failed,reports:['assets/validation/program-editor-v24.json','assets/validation/source-diagnostics-v24.json'],checks:[...editor.checks,...report.checks],sourceSha256:{...editor.sourceSha256,...sourceSha256},sourceChangedDuringRun,staleEditorEvidence:staleEditor,metrics:{...editor.metrics,...metrics},scope:'Bounded editor/runtime slice; no full repository gate or deployment is claimed. See the two underlying reports for renderer, DOM, language and safety boundaries.'},null,2)+'\n');
 }
 assert.deepEqual(sourceChangedDuringRun,[],'Sources changed during focused verification');
});
