import nodeTest, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {normalizeProgramV14,templateProgramV14,createProgramBlockV14,stepProgramV14,resetProgramV14,generateProgramCodeV14,PROGRAM_LIMITS} from '../src/program-runtime-v14.js';
import {circuitLayoutV14} from '../src/electronics-view-v14.js';
import {ASA_BLOCK_DEFINITIONS} from '../src/program-definitions-v14.js';
import {findBlockV14,setProgramBlockNumberV14,switchProgramControlV14,legacyProgramCodeV14} from '../src/program-editor-v14.js';

const evidence=[];
function test(name,fn){return nodeTest(name,async()=>{try{await fn();evidence.push({name,passed:true});}catch(error){evidence.push({name,passed:false,error:error.message});throw error;}});}
const reportPath=new URL('../assets/validation/program-v14.json',import.meta.url);
if(fs.existsSync(reportPath))fs.unlinkSync(reportPath);
after(()=>{
 const root=new URL('../',import.meta.url),sourceFiles=['src/editors.js','src/editors.css','src/program-runtime-v14.js','src/program-editor-v14.js','src/program-definitions-v14.js','src/electronics-art-v14.js','src/electronics-view-v14.js','qa/program-v14.test.mjs','qa/build-asa-assets-v14.mjs','docs/asa-lab-integration-v14.md'];
 function addAssets(base){for(const name of fs.readdirSync(new URL(base+'/',root))){const file=base+'/'+name;if(fs.statSync(new URL(file,root)).isDirectory())addAssets(file);else sourceFiles.push(file);}}
 addAssets('assets/asa-lab-v14');
 const sourceSha256=Object.fromEntries(sourceFiles.sort().map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(new URL(file,root))).digest('hex')]));
 const report={revision:14,suite:'program',passed:evidence.filter(x=>x.passed).length,failed:evidence.filter(x=>!x.passed).length,checks:evidence.filter(x=>x.passed).map(x=>x.name),failures:evidence.filter(x=>!x.passed),sourceSha256,hardwareTest:false,pythonExecution:false};
 fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
});

const v=n=>({type:'asa_number',fields:{VALUE:n}});
const make=(control='simple',pattern='straight')=>({program:normalizeProgramV14({control,workspace:templateProgramV14(pattern,control,{speed:50})}),sim:{running:true,time:0,distance:1,lineSignals:[0,1],lineReflectance:[.9,.1]},robot:{parts:{controller:'controller-uno',driver:'driver-l298n',battery:'battery-2x18650',motorLeft:'motor-tt',motorRight:'motor-tt',lineSensor:'lineSensor-tcrt5000',sensor:'sensor-hcsr04',servo:'servo-sg90'},lineSensorCount:2},circuit:{powered:true,lineSensorConnected:true,sensorConnected:true}});
function step(s,dt=.01){const r=stepProgramV14(s,dt);s.sim.time+=dt;return r;}

test('legacy field scenarios remain explicitly outside the block executor',()=>{const s=make();s.program.workspace=null;assert.equal(step(s),null);assert.equal(s.sim.programRuntime,undefined);});
test('simple wheel blocks drive independent signed wheels',()=>{const s=make();const n=s.program.workspace.loop[0];n.inputs.LEFT=v(-25);n.inputs.RIGHT=v(60);const r=step(s);assert.equal(r.left,-.25);assert.equal(r.right,.6);assert.equal(r.error,null);});
test('Arduino pin outputs map to the same differential drivetrain',()=>{const s=make('arduino');const r=step(s);assert.ok(Math.abs(r.left-.502)<.002);assert.ok(Math.abs(r.right-.502)<.002);assert.equal(s.sim.programRuntime.pins['4'],255);assert.equal(s.sim.programRuntime.pins['7'],0);});
test('missing pinMode fails closed with stopped motors and a readable error',()=>{const s=make('arduino');s.program.workspace.setup=[];const r=step(s);assert.equal(r.left,0);assert.equal(r.right,0);assert.match(r.error,/OUTPUT/);});
test('invalid PWM pin fails closed',()=>{const s=make('arduino');const n=s.program.workspace.loop.find(n=>n.type==='asa_analog_write');n.inputs.PIN={type:'asa_pin',fields:{VALUE:'4'}};const r=step(s);assert.match(r.error,/ШИМ/);assert.equal(r.left,0);});
test('wait uses simulation time and pause preserves its remaining duration',()=>{const s=make();const wait=createProgramBlockV14('asa_wait');wait.inputs.TIME=v(.1);const stop=createProgramBlockV14('robot_stop');s.program.workspace.loop=[s.program.workspace.loop[0],wait,stop,createProgramBlockV14('asa_forever')];let r=step(s,.04);assert.equal(r.left,.5);s.sim.running=false;r=step(s,.1);assert.equal(r.left,0);s.sim.running=true;r=step(s,.04);assert.equal(r.left,.5);r=step(s,.04);assert.equal(r.left,0);});
test('distance conditions select the configured branch from live sensor values',()=>{const s=make('simple','avoid');s.sim.distance=.1;step(s,.1);let r=step(s,.1);assert.equal(r.left,.5);assert.equal(r.right,-.5);const other=make('simple','avoid');other.sim.distance=1;r=step(other);assert.equal(r.left,.5);assert.equal(r.right,.5);});
test('two line sensors are read independently in the Arduino template',()=>{const s=make('arduino','line');s.sim.lineSignals=[1,0];const a=step(s);assert.ok(a.left<a.right);resetProgramV14(s);s.sim.lineSignals=[0,1];const b=step(s);assert.ok(b.left>b.right);});
test('servo blocks expose a target without mutating authored robot placement',()=>{const s=make();const servo=createProgramBlockV14('robot_servo');servo.inputs.ANGLE=v(110);s.program.workspace.loop.unshift(servo);const r=step(s);assert.equal(r.servoAngle,110);assert.equal(s.robot.servoAngle,undefined);});
test('empty loop finishes at zero speed',()=>{const s=make();s.program.workspace.loop=[];const r=step(s);assert.equal(r.done,true);assert.equal(r.left,0);assert.equal(r.right,0);});
test('no-wait forever loop is bounded per frame and serial log is bounded',()=>{const s=make();const repeat=createProgramBlockV14('asa_forever'),print=createProgramBlockV14('asa_serial_print');repeat.body=[print];s.program.workspace.loop=[repeat];for(let i=0;i<20;i++)step(s);assert.equal(s.sim.programRuntime.serial.length,40);assert.equal(s.sim.programRuntime.error,null);assert.equal(PROGRAM_LIMITS.instructionsPerStep,128);});
test('new workspace reference, reset, and time rollback restart execution',()=>{const s=make();step(s,.1);step(s,.1);assert.ok(s.sim.programRuntime.clock>0);s.sim.time=0;step(s,.01);assert.ok(s.sim.programRuntime.clock<=.01);resetProgramV14(s);assert.equal(s.sim.programRuntime,undefined);s.program.workspace=templateProgramV14('straight','simple',{speed:30});assert.equal(step(s).left,.3);});
test('workspace import preserves separate modes and refuses unsupported blocks',()=>{const p=normalizeProgramV14({control:'simple',workspaces:{simple:templateProgramV14('straight','simple'),arduino:templateProgramV14('straight','arduino')},workspace:templateProgramV14('avoid','simple'),mode:'python'});const copy=normalizeProgramV14(JSON.parse(JSON.stringify(p)));assert.deepEqual(copy,p);assert.throws(()=>normalizeProgramV14({workspace:{setup:[],loop:[{type:'eval',fields:{VALUE:'alert(1)'}}]}}),/Неизвестный/);assert.throws(()=>normalizeProgramV14({control:'simple',workspace:templateProgramV14('straight','arduino')}),/режиме Arduino/);});
test('oversized workspaces are refused before execution',()=>{assert.throws(()=>normalizeProgramV14({workspace:{setup:[],loop:Array.from({length:300},()=>createProgramBlockV14('robot_stop'))}}),/256/);});
test('all original ASA Lab SVG are byte exact against acquired source manifest',()=>{const root=new URL('../assets/asa-lab-v14/',import.meta.url),manifest=JSON.parse(fs.readFileSync(new URL('provenance.json',root),'utf8'));for(const asset of manifest.files){const data=fs.readFileSync(new URL(asset.path,root));assert.equal(crypto.createHash('sha256').update(data).digest('hex'),asset.sha256,asset.path);}assert.equal(manifest.files.length,12);});
test('definitions use actual ASA Lab IDs, colours, messages and input names',()=>{assert.equal(ASA_BLOCK_DEFINITIONS.asa_analog_write.colour,'#4c97ff');assert.equal(ASA_BLOCK_DEFINITIONS.asa_analog_write.message0,'назначить ШИМ-вывод %1 на %2');assert.equal(ASA_BLOCK_DEFINITIONS.asa_ultrasonic.args0[0].name,'TRIG');assert.match(ASA_BLOCK_DEFINITIONS.asa_wait.tooltip,/Ждёт/);});
test('circuit wires terminate at asset pin coordinates, no zero endpoints',()=>{const s=make(),layout=circuitLayoutV14(s);assert.ok(layout.wires.length>=25);for(const w of layout.wires){assert.ok([...w.from,...w.to,...w.via.flat()].every(Number.isFinite));}const left=layout.wires.find(w=>w.id==='D5');assert.deepEqual(left.from,layout.point('board','5'));assert.deepEqual(left.to,layout.point('driver','ENA'));assert.equal(layout.components.find(c=>c.id==='battery').asset,'battery-2x18650');});
test('block lookup finds nested sequence for reorder/delete without changing other trees',()=>{const w=templateProgramV14('avoid','simple'),n=w.loop[0].body[1],r=findBlockV14(w,n.id);assert.equal(r.node,n);assert.equal(r.list,w.loop[0].body);assert.equal(r.index,1);});

test('numeric block edit survives normalization, execution, code views and mode roundtrip',()=>{const s=make();s.program.workspace=templateProgramV14('straight','simple',{speed:30});s.program.workspaces={simple:structuredClone(s.program.workspace)};const edited=structuredClone(s.program.workspace);setProgramBlockNumberV14(edited,edited.loop[0].id,'LEFT',35,-100,100);s.program=normalizeProgramV14({...s.program,workspace:edited});assert.equal(step(s).left,.35);assert.equal(step(s).right,.3);assert.match(generateProgramCodeV14(s.program,{},'cpp'),/wheels\(35, 30\)/);assert.match(generateProgramCodeV14(s.program,{},'python'),/wheels\(35, 30\)/);s.program=normalizeProgramV14({...s.program,...switchProgramControlV14(s.program,'arduino')});s.program=normalizeProgramV14({...s.program,...switchProgramControlV14(s.program,'simple')});assert.equal(step(s).left,.35);assert.match(generateProgramCodeV14(s.program,{},'cpp'),/wheels\(35, 30\)/);});
test('unconnected INPUT_PULLUP reads HIGH while INPUT reads LOW',()=>{const s=make('arduino');const mode=createProgramBlockV14('robot_pin_mode','arduino');mode.inputs.PIN={type:'asa_pin',fields:{VALUE:'2'}};mode.fields.MODE='INPUT_PULLUP';const print=createProgramBlockV14('asa_serial_print','arduino');print.inputs.TEXT={type:'asa_digital_read',inputs:{PIN:{type:'asa_pin',fields:{VALUE:'2'}}}};s.program.workspace.setup.push(mode,print);step(s);assert.equal(s.sim.programRuntime.serial[0],'1');resetProgramV14(s);mode.fields.MODE='INPUT';step(s);assert.equal(s.sim.programRuntime.serial[0],'0');});
test('program clocks accept 200 ms frames and paused servo does not override manual preview',()=>{const s=make();const servo=createProgramBlockV14('robot_servo');s.program.workspace.loop.unshift(servo);step(s,.2);assert.equal(s.sim.programRuntime.clock,.2);s.sim.running=false;assert.equal(step(s,.2).servoAngle,null);assert.equal(s.sim.programRuntime.clock,.2);});
test('Arduino rejects high-level wheel bypass and simple mode rejects raw pin reporters',()=>{assert.throws(()=>normalizeProgramV14({control:'arduino',workspace:templateProgramV14('straight','simple')}),/команды выводов/);const w=templateProgramV14('empty','simple'),print=createProgramBlockV14('asa_serial_print');print.inputs.TEXT={type:'asa_digital_read',inputs:{PIN:{type:'asa_pin',fields:{VALUE:'2'}}}};w.loop.push(print);assert.throws(()=>normalizeProgramV14({workspace:w}),/режиме Arduino/);});


test('legacy user C++ remains byte-exact through import, block edits, templates and mode changes',()=>{const old='// Личный код\r\nvoid setup() {}\r\nvoid loop() {}\r\n/*'+('а'.repeat(51000))+'*/\r\n';let p=normalizeProgramV14({cppCustom:old,workspace:templateProgramV14('straight','simple',{speed:30})});assert.equal(p.cppCustom,old);const w=structuredClone(p.workspace);setProgramBlockNumberV14(w,w.loop[0].id,'LEFT',35,-100,100);p=normalizeProgramV14({...p,workspace:w});p=normalizeProgramV14({...p,...switchProgramControlV14(p,'arduino')});p=normalizeProgramV14({...p,...switchProgramControlV14(p,'simple')});p=normalizeProgramV14({...p,workspace:templateProgramV14('line','simple'),mode:'python'});assert.equal(legacyProgramCodeV14(p),old);assert.deepEqual(Buffer.from(legacyProgramCodeV14(p)),Buffer.from(old));assert.ok(!generateProgramCodeV14(p,{},'cpp').includes('Личный код'));assert.throws(()=>normalizeProgramV14({cppCustom:'x'.repeat(1000001)}),/1 000 000/);});

test('C++ generated templates compile with Arduino stubs; Python parses for both modes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'asa-program-v14-'));
 const stub=`#include <algorithm>
#include <cstdlib>
using byte=unsigned char;using std::abs;
const byte A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,HIGH=1,LOW=0,INPUT=0,OUTPUT=1,INPUT_PULLUP=2;
void pinMode(byte,byte){}void digitalWrite(byte,bool){}void analogWrite(byte,int){}
void delay(unsigned long){}void delayMicroseconds(unsigned int){}
int digitalRead(byte){return 0;}int analogRead(byte){return 0;}
unsigned long pulseIn(byte,byte,unsigned long){return 0;}unsigned long millis(){return 0;}
template<class A,class B,class C>A constrain(A a,B b,C c){return a<b?b:a>c?c:a;}
struct S{void begin(int){}template<class T>void println(T){}}Serial;
`;
 // v17 emits the complete pusher API even before its first use. Resolve the
 // actual generated #include instead of stripping it from the code under test.
 const servoHeader=`#pragma once
class Servo {
  bool attached_ = false;
  int angle_ = 90;
public:
  bool attached() const { return attached_; }
  void attach(int) { attached_ = true; }
  void write(int degrees) { angle_ = degrees; }
  int read() const { return angle_; }
};
`;
 try{
  fs.writeFileSync(path.join(dir,'Servo.h'),servoHeader);
  for(const control of ['simple','arduino'])for(const pattern of ['straight','avoid','line','square','empty']){
   const p=normalizeProgramV14({control,workspace:templateProgramV14(pattern,control)});
   const cpp=generateProgramCodeV14(p,{},'cpp'),py=generateProgramCodeV14(p,{},'python');
   const cppPath=path.join(dir,control+'-'+pattern+'.cpp'),pyPath=path.join(dir,control+'-'+pattern+'.py');
   fs.writeFileSync(cppPath,stub+cpp);
   fs.writeFileSync(pyPath,py);
   execFileSync('g++',['-std=c++11','-fsyntax-only','-I',dir,cppPath],{stdio:'pipe'});
   execFileSync('python',['-m','py_compile',pyPath],{stdio:'pipe'});
   assert.match(py,/виртуальный API/);
   assert.match(cpp,/void setup/);
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
