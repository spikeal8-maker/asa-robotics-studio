import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as THREE from 'three';
import {JSDOM} from 'jsdom';
import {QTR_1A_V18 as Q,isQtr1aV18,qtr1aReadingV18,simpleLineReadingV18} from '../src/line-sensor-v18.js';
import {normalizeRobot,defaultRobotParts,kitParts,getComponent} from '../src/catalog.js';
import {getInstallationCompatibility} from '../src/compatibility-v8.js';
import {buildComponentModel,createRobotModel,getRobotLineSensorPoints,getRobotPlacementOptions,getRobotMassProperties} from '../src/robot-model.js';
import {circuitLayoutV14,createCircuitV14} from '../src/electronics-view-v14.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {normalizeProgramV14,readProgramPinV17,stepProgramV14,generateProgramCodeV14,templateProgramV17} from '../src/program-runtime-v14.js';
import {prepareSourceProgramV17,getPreparedSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {createConstructorUI} from '../src/constructor-ui.js';

const checks=[],measurements={languageMatrix:[]},idle={speed:0,powered:true,pattern:'straight'};
const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
function check(name,fn){test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
function robot(count=3){return normalizeRobot({parts:{...defaultRobotParts(),lineSensor:Q.id},lineSensorCount:count});}
function project(color='#ffffff',count=3){const state={robot:robot(count),field:{width:5,depth:5,border:false,color,start:{x:0,z:0,yaw:0}},circuit:{powered:true,lineSensorConnected:true},objects:[],lines:[],sim:{}};resetSimulation(state);stepSimulation(state,0,idle);return state;}
const number=value=>({type:'asa_number',fields:{VALUE:value}}),pin=value=>({type:'asa_analog_pin',fields:{VALUE:value}});
const print=expression=>({type:'asa_serial_print',inputs:{TEXT:expression}});
const wait={type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:number(1)}};
function workspace(control){return {setup:[],loop:[...[0,1,2].map(i=>print(control==='simple'?{type:'robot_reflectance',fields:{INDEX:i}}:{type:'asa_analog_read',inputs:{PIN:pin('A'+i)}})),wait]};}
function execute(state,mode,control,source,expectedError=null){
  state.program=normalizeProgramV14({mode,control,workspace:workspace(control)});
  if(source!==undefined)state.program.codeDrafts[programCodeKeyV17(state.program,state.robot)]={text:source,generatedFrom:''};
  state.sim.running=true;state.sim.time=0;
  let result;
  for(let i=0;i<8&&!state.sim.programRuntime?.serial?.length;i++){
    state.sim.time+=1/120;
    result=mode==='blocks'?stepProgramV14(state,1/120):stepSourceProgramV17(state,1/120);
    if(result.error!==null)break;
  }
  if(expectedError===null)assert.equal(result?.error,null,result?.error);
  else{
    let locatedError=expectedError;
    if(mode!=='blocks'){
      const diagnostic=state.sim.programRuntime.diagnostics[0];
      assert.ok(Number.isInteger(diagnostic?.line)&&diagnostic.line>0,'a source sensor error must identify the original line');
      const preparedSource=prepareSourceProgramV17(state);
      assert.match(preparedSource.source.split('\n')[diagnostic.line-1],/\bsensors\.reflection\s*\(/,'the diagnostic must point to the unavailable sensor call');
      locatedError='Строка '+diagnostic.line+': '+expectedError;
    }
    assert.equal(result?.error,locatedError);
    assert.equal(state.sim.programRuntime.error,locatedError);
    assert.equal(result.left,0);assert.equal(result.right,0);
    assert.deepEqual(state.sim.programRuntime.serial,[],'an absent high-level sensor must not fabricate readings');
  }
  return state.sim.programRuntime.serial;
}
function dispose(group){group.traverse(node=>{node.geometry?.dispose();for(const material of Array.isArray(node.material)?node.material:[node.material])material?.dispose();});}

check('QTR-1A is separate AO hardware; the existing KY-033 project remains DO',()=>{
  const q=getComponent(Q.id),legacy=normalizeRobot({parts:{...defaultRobotParts(),lineSensor:'lineSensor-tcrt5000'},placements:{lineSensor:{x:.001,y:-.029,z:.002,deck:'base',rotation:0}}});
  assert.equal(q.output,'AO');assert.equal(q.interface,'analog');assert.equal(q.mountingThread,'#2');near(q.mass,.0002);
  assert.equal(legacy.parts.lineSensor,'lineSensor-tcrt5000');assert.equal(getComponent(legacy.parts.lineSensor).output,'DO');
  assert.deepEqual(legacy.placements.lineSensor,{x:.001,y:-.029,z:.002,deck:'base',rotation:0});
  const normal=normalizeRobot({parts:{...defaultRobotParts(),lineSensor:'lineSensor-tcrt5000'},lineSensorLayout:'front'});for(const p of getRobotLineSensorPoints(normal))near(p.y,.00995);
  assert.equal(getInstallationCompatibility(robot(),Q.id).allowed,true);
  assert.equal(getInstallationCompatibility(normalizeRobot({parts:kitParts('round')}),Q.id).allowed,false);
});

check('constructor card labels QTR clearance honestly and preserves existing KY layouts',()=>{
  const dom=new JSDOM('<div id="constructor"></div>'),state={tab:'robot',robot:robot()},host=dom.window.document.querySelector('#constructor');
  const observer=class{observe(){}disconnect(){}};
  const environment={window:dom.window,document:dom.window.document,ResizeObserver:observer,IntersectionObserver:observer,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}};
  const originals=Object.fromEntries(Object.keys(environment).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  let ui;
  try{
    for(const [key,value] of Object.entries(environment))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    // The DOM controls are real; this test does not claim a browser GPU render.
    dom.window.HTMLCanvasElement.prototype.getContext=kind=>kind==='2d'?{createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(){}}:null;
    ui=createConstructorUI({getState:()=>state,onAssemblySetting:(key,value)=>{state.robot[key]=value;}});
    ui.render(null,host);ui.chooseComponent(Q.id,'lineSensor');
    let select=host.querySelector('[data-cu-assembly-setting="lineSensorLayout"]');
    assert.equal(select.value,'terrain');assert.equal(select.selectedOptions[0].textContent,'Для подъёмов · ближе к колёсам');
    select.value='front';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));ui.refreshPanel();
    select=host.querySelector('[data-cu-assembly-setting="lineSensorLayout"]');
    assert.equal(select.value,'front');assert.equal(select.selectedOptions[0].textContent,'Спереди · зазор 3–6 мм');
    const placements=JSON.stringify(state.robot.placements);
    select.value='wide';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    assert.equal(state.robot.lineSensorLayout,'wide');ui.refreshPanel();
    select=host.querySelector('[data-cu-assembly-setting="lineSensorLayout"]');
    assert.equal(select.value,'wide');assert.equal(select.selectedOptions[0].textContent,'Широко · по краям');
    assert.equal(JSON.stringify(state.robot.placements),placements,'opening and refreshing the label do not alter placement');
    state.robot.parts.lineSensor='lineSensor-tcrt5000';state.robot.lineSensorLayout='front';ui.chooseComponent(state.robot.parts.lineSensor,'lineSensor');
    select=host.querySelector('[data-cu-assembly-setting="lineSensorLayout"]');
    assert.equal(select.selectedOptions[0].textContent,'Спереди · просвет 10 мм');
    state.robot=normalizeRobot({parts:{...kitParts('round'),lineSensor:'lineSensor-tcrt5000'},roundLineLayout:'front'});ui.chooseComponent(state.robot.parts.lineSensor,'lineSensor');
    select=host.querySelector('[data-cu-assembly-setting="roundLineLayout"]');
    assert.equal(select.selectedOptions[0].textContent,'Спереди · просвет 12 мм');
    measurements.constructorLabels={qtr:'3–6 mm',kyAuthor:'10 mm',kyRound:'12 mm',layoutSelectionPreserved:true,domOnly:true};
  }finally{
    ui?.disposeViews();dom.window.close();
    for(const [key,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
  }
});

check('original QTR geometry has manufacturer dimensions and a real #2 hole, not M3',()=>{
  const model=buildComponentModel(Q.id);try{
    model.userData.dimensions.forEach((n,i)=>near(n,[.00762,.00254,.0127][i]));
    const [mount]=model.userData.mountingHoles;assert.equal(mount.fastener,'#2');near(mount.diameter,.00218);
    const ray=new THREE.Raycaster(new THREE.Vector3(0,.02,Q.holeZ),new THREE.Vector3(0,-1,0));
    model.updateMatrixWorld(true);assert.equal(ray.intersectObject(model,true).length,0,'the mounting bore is open');
    ray.set(new THREE.Vector3(.0015,.02,Q.holeZ),new THREE.Vector3(0,-1,0));assert.ok(ray.intersectObject(model,true).length>0,'PCB remains outside the #2 bore');
    assert.deepEqual(model.userData.opticalDirection,[0,1,0]);
  }finally{dispose(model);}
});

check('every standard layout keeps 3–6 mm optical clearance and its own M3 to #2 holder',()=>{
  for(const count of [1,2,3])for(const layout of ['front','inset','narrow','wide']){
    const r=robot(count);r.lineSensorLayout=layout;const options=getRobotPlacementOptions(r,'lineSensor');
    assert.equal(options.decks.length,1);assert.equal(options.default.deck,'base');
    for(const delta of [0,.003]){r.placements={lineSensor:{...options.default,y:options.default.y+delta}};const points=getRobotLineSensorPoints(r);assert.equal(points.length,count);points.forEach(p=>near(p.y,.003+delta));}
  }
  for(const layout of ['front','wide']){
    const r=robot(3);r.lineSensorLayout=layout;const model=createRobotModel(r,true),points=getRobotLineSensorPoints(r),sensors=[],holders=[],screws=[];
    try{
      model.update({robot:r,sim:{}},true);model.group.updateMatrixWorld(true);
      model.group.traverse(node=>{if(isQtr1aV18(node.userData.componentId))sensors.push(node);if(node.name==='qtr1a-m3-to-number2-holder')holders.push(node);if(node.name==='qtr1a-number2-screw')screws.push(node);});
      assert.equal(holders.length,3);assert.equal(screws.length,3);assert.equal(sensors.length,3);
      sensors.forEach((node,i)=>{const optical=node.localToWorld(new THREE.Vector3(...node.userData.opticalOrigin));near(optical.x,points[i].x);near(optical.y,points[i].y);near(optical.z,points[i].z);const mount=node.localToWorld(new THREE.Vector3(...node.userData.mountingHoles[0].center)),screw=screws[i].getWorldPosition(new THREE.Vector3());near(screw.x,mount.x);near(screw.z,mount.z);});
      holders.forEach(holder=>{assert.equal(holder.userData.sensorFastener,'#2');assert.equal(holder.userData.plateFastener,'M3');near(holder.userData.sensorHoleDiameter,.00218);assert.equal(holder.userData.manufacturable,false);});
      assert.equal(getRobotMassProperties(r).parts.filter(p=>p.slot.startsWith('qtr1aHolder')).length,3);
    }finally{dispose(model.group);}
  }
});

check('the visible schematic routes three labelled AO outputs to A0/A1/A2 and preserves KY DO',()=>{
  const state=project(),layout=circuitLayoutV14(state),parts=layout.components.filter(c=>c.id==='line-sensor');
  assert.equal(parts.length,3);
  for(let i=0;i<3;i++){
    assert.equal(parts[i].kind,'qtr-1a');assert.equal(parts[i].output,'AO');
    const signal=layout.wires.find(w=>w.id==='line-'+i);assert.deepEqual(signal.fromRef,['board','A'+i]);assert.deepEqual(signal.toRef,['line-sensor',i,'AO']);assert.deepEqual(signal.to,parts[i].terminals.AO);
    assert.deepEqual(layout.wires.find(w=>w.id==='line-power-'+i).toRef,['line-sensor',i,'VIN']);
    assert.deepEqual(layout.wires.find(w=>w.id==='line-ground-'+i).toRef,['line-sensor',i,'GND']);
  }
  const dom=new JSDOM('<div id="circuit"></div>'),container=dom.window.document.querySelector('#circuit'),view=createCircuitV14(container,{state});
  try{assert.equal(container.querySelectorAll('[data-art-origin="studio-authored-symbol"]').length,3);assert.match(container.textContent,/QTR-1A · A2/);state.circuit.lineSensorConnected=false;view.setState(state);assert.equal(container.querySelectorAll('[data-wire^="line-"]').length,0);state.robot.parts.lineSensor='lineSensor-tcrt5000';state.circuit.lineSensorConnected=true;view.setState(state);assert.equal(container.querySelectorAll('[data-art-origin="studio-authored-symbol"]').length,0);assert.equal(circuitLayoutV14(state).wires.find(w=>w.id==='line-0').output,'DO');state.robot.parts.battery=null;view.setState(state);assert.equal(container.classList.contains('circuit-is-powered'),false);assert.match(container.textContent,/Питание отключено/);}finally{view.dispose();dom.window.close();}
});

check('real optical samples produce continuous inverse AO, finite partial edges, and digital threshold only',()=>{
  const samples=[];
  for(const color of ['#000000','#202020','#606060','#808080','#b0b0b0','#ffffff']){
    const s=project(color),adc=readProgramPinV17(s,'A0',{analog:true}),reflection=s.sim.lineAnalog[0];
    assert.equal(adc,1023-reflection);assert.equal(readProgramPinV17(s,'A0'),adc>=512?1:0);assert.ok(Number.isFinite(adc));samples.push({color,adc,reflection});
  }
  for(let i=1;i<samples.length;i++)assert.ok(samples[i].adc<samples[i-1].adc);
  const s=project(),p=getRobotLineSensorPoints(s.robot)[0],edge=[];
  for(const offset of [0,.008,.009,.01,.011,.012,.02]){s.lines=[{color:'#000000',width:.02,points:[[p.x+offset,-1],[p.x+offset,1]]}];stepSimulation(s,0,idle);edge.push(readProgramPinV17(s,'A0',{analog:true}));}
  assert.equal(edge[0],1023);assert.equal(edge.at(-1),0);assert.ok(edge.some(n=>n>0&&n<1023));
  measurements.optics={samples,edge};
});

check('blocks and edited C++/Python execute actual optical ADC or reflection in both control modes',()=>{
  for(const mode of ['blocks','cpp','python'])for(const control of ['simple','arduino'])for(const color of ['#202020','#808080','#eeeeee']){
    const s=project(color),expected=control==='simple'?s.sim.lineAnalog[0]:1023-s.sim.lineAnalog[0],serial=execute(s,mode,control);
    assert.deepEqual(serial,[String(expected),String(expected),String(expected)],mode+'/'+control+'/'+color);
    measurements.languageMatrix.push({mode,control,color,value:expected});
  }
});

check('AO values control real source motor commands rather than returning a canned Boolean',()=>{
  const cpp='void setup(){Serial.begin(9600);int value=analogRead(A0);if(value>700){motors.wheels(31,-17);}else{motors.wheels(8,9);}Serial.println(value);}void loop(){delay(1000);}',python='def setup():\n  value = analogRead(A0)\n  if value > 700:\n    motors.wheels(31, -17)\n  else:\n    motors.wheels(8, 9)\n  print(value)\ndef loop():\n  delay(1000)\n';
  for(const mode of ['cpp','python'])for(const control of ['simple','arduino'])for(const color of ['#202020','#cccccc']){
    const s=project(color),expected=readProgramPinV17(s,'A0',{analog:true});execute(s,mode,control,mode==='cpp'?cpp:python);
    const drive=stepSourceProgramV17(s,1/120);assert.equal(drive.error,null);near(drive.left,expected>700?.31:.08);near(drive.right,expected>700?-.17:.09);assert.equal(s.sim.programRuntime.serial[0],String(expected));
  }
});

check('raw ADC stays finite across unavailable inputs while absent simple sensors fail closed',()=>{
  const scenarios=[['disconnected',s=>s.circuit.lineSensorConnected=false,0,1023],['power-off',s=>s.circuit.powered=false,0,0],['switch-off',s=>s.robot.powerSwitchOn=false,0,0],['no-battery',s=>s.robot.parts.battery=null,0,0],['no-controller',s=>s.robot.parts.controller=null,0,0],['no-sensor',s=>s.robot.parts.lineSensor=null,0,1023],['unreadable',s=>{s.sim.lineReflectance=[null,null,null];s.sim.lineAnalog=[null,null,null];s.sim.lineSignals=[false,false,false];},1023,1023],['nonfinite',s=>{s.sim.lineReflectance=[NaN,Infinity,-Infinity];},1023,1023]];
  for(const [name,mutate,adc,pullup]of scenarios)for(const mode of ['blocks','cpp','python'])for(const control of ['simple','arduino']){
    const s=project('#000000');mutate(s);const expected=control==='simple'?1023:adc,expectedError=name==='no-sensor'&&control==='simple'?'Не установлен аналоговый датчик линии (AO)':null;
    assert.equal(readProgramPinV17(s,'A0',{analog:true}),adc,name);assert.equal(readProgramPinV17(s,'A0',{analog:true,pinModes:{A0:'INPUT_PULLUP'}}),pullup,name);
    assert.equal(simpleLineReadingV18(s,0).line,false,name);assert.deepEqual(execute(s,mode,control,undefined,expectedError),expectedError?[]:[String(expected),String(expected),String(expected)],name+'/'+mode+'/'+control);
  }
  const raised=project('#000000');raised.robot.placements={lineSensor:{...getRobotPlacementOptions(raised.robot,'lineSensor').default,y:.2}};stepSimulation(raised,0,idle);assert.deepEqual(raised.sim.lineReflectance,[null,null,null]);assert.deepEqual(raised.sim.lineSignals,[false,false,false]);assert.equal(qtr1aReadingV18(raised,0).adc,1023);
  const powered=project('#000000');stepSimulation(powered,0,{...idle,powered:false});assert.deepEqual(powered.sim.lineAnalog,[]);
});

check('edited source uses the same 511/512 digital boundary without claiming a physical input threshold',()=>{
  const cpp='void setup(){Serial.begin(9600);Serial.println(analogRead(A0));Serial.println(digitalRead(A0));}void loop(){delay(1000);}',python='def setup():\n  print(analogRead(A0))\n  print(digitalRead(A0))\ndef loop():\n  delay(1000)\n';
  for(const mode of ['cpp','python'])for(const control of ['simple','arduino'])for(const adc of [511,512]){
    const s=project();s.sim.lineReflectance[0]=(1023-adc)/1023;s.sim.lineAnalog[0]=1023-adc;
    assert.equal(readProgramPinV17(s,'A0'),adc>=512?1:0);assert.deepEqual(execute(s,mode,control,mode==='cpp'?cpp:python),[String(adc),adc>=512?'1':'0']);
  }
});

check('A0–A2 and Uno numeric aliases respect the installed count; KY-033 stays digital',()=>{
  const s=project();s.sim.lineReflectance=[.1,.45,.9];s.sim.lineAnalog=s.sim.lineReflectance.map(n=>Math.round(n*1023));
  for(let i=0;i<3;i++){const expected=1023-Math.round(s.sim.lineReflectance[i]*1023);for(const name of ['A'+i,i,i+14])assert.equal(readProgramPinV17(s,name,{analog:true}),expected);}
  s.robot.lineSensorCount=1;assert.equal(readProgramPinV17(s,'A1',{analog:true}),0);assert.equal(simpleLineReadingV18(s,1).reflection,1023);
  s.robot.parts.lineSensor='lineSensor-tcrt5000';s.robot.lineSensorCount=3;s.sim.lineSignals=[false,true,false];assert.deepEqual([0,1,2].map(i=>readProgramPinV17(s,'A'+i,{analog:true})),[0,1023,0]);assert.equal(simpleLineReadingV18(s,1).reflection,s.sim.lineAnalog[1]);
});

check('sensor changes invalidate prepared generated source while retaining an explicit saved draft',()=>{
  const s=project();s.robot.parts.lineSensor='lineSensor-tcrt5000';s.sim.lineSignals=[false,true,false];s.program=normalizeProgramV14({mode:'cpp',control:'simple',workspace:{setup:[],loop:[print({type:'robot_line',fields:{INDEX:0}}),wait]}});
  const legacy=prepareSourceProgramV17(s);assert.equal(legacy.ok,true);s.sim.running=true;assert.equal(stepSourceProgramV17(s,1/120).error,null);assert.deepEqual(s.sim.programRuntime.serial,['0']);
  s.robot.parts.lineSensor=Q.id;s.sim.lineReflectance[0]=.1;s.sim.lineAnalog[0]=102;assert.equal(getPreparedSourceProgramV17(s),null);const analog=prepareSourceProgramV17(s);assert.equal(analog.ok,true);assert.notEqual(analog,legacy);assert.equal(analog.source,legacy.source);assert.match(analog.source,/sensors\.line\(LineSensor::Left\)/);assert.equal(stepSourceProgramV17(s,1/120).error,null);assert.deepEqual(s.sim.programRuntime.serial,['1']);
  s.robot.lineSensorCount=1;assert.equal(getPreparedSourceProgramV17(s),null);assert.notEqual(prepareSourceProgramV17(s),analog);
  const key=programCodeKeyV17(s.program,s.robot);s.program.codeDrafts[key]={text:legacy.source,generatedFrom:''};assert.equal(prepareSourceProgramV17(s).source,legacy.source);
  assert.equal(compileSourceProgramV17(legacy.source,'cpp',{robot:s.robot}).ok,true);assert.equal(stepSourceProgramV17(s,1/120).error,null);assert.deepEqual(s.sim.programRuntime.serial,['1']);
  assert.equal(compileSourceProgramV17(analog.source.replace('sensors.line(', 'sensors.unknownLine('),'cpp',{robot:s.robot}).ok,false,'an unsupported sensor command must fail closed');

  const numeric=project();numeric.program=normalizeProgramV14({mode:'cpp',control:'simple',workspace:workspace('simple')});numeric.sim.lineReflectance[0]=.25;numeric.sim.lineAnalog[0]=256;numeric.sim.running=true;
  const reflection=prepareSourceProgramV17(numeric);assert.equal(reflection.ok,true);assert.equal(stepSourceProgramV17(numeric,1/120).error,null);assert.equal(numeric.sim.programRuntime.serial[0],'256');
  const numericKey=programCodeKeyV17(numeric.program,numeric.robot);numeric.program.codeDrafts[numericKey]={text:reflection.source,generatedFrom:''};numeric.robot.parts.lineSensor='lineSensor-tcrt5000';assert.equal(getPreparedSourceProgramV17(numeric),null);
  const rejected=prepareSourceProgramV17(numeric),stopped=stepSourceProgramV17(numeric,1/120);assert.equal(rejected.ok,false);assert.match(rejected.error,/аналоговый датчик линии \(AO\)/);assert.match(stopped.error,/аналоговый датчик линии \(AO\)/);assert.equal(stopped.left,0);assert.equal(stopped.right,0);assert.equal(numeric.program.codeDrafts[numericKey].text,reflection.source,'saved text survives removal of the required AO module');
  numeric.robot.parts.lineSensor=Q.id;assert.equal(prepareSourceProgramV17(numeric).ok,true);assert.equal(stepSourceProgramV17(numeric,1/120).error,null);assert.equal(numeric.sim.programRuntime.serial[0],'256');
  measurements.sensorSwitch={logicalDo:'0',logicalAo:'1',continuousAo:'256',savedReflectionRejectedWithDo:true,savedTextRestoredWithAo:true};
});

check('generated QTR C++ compiles and executes its ADC helpers with an actual C++ compiler',()=>{
  const directory=mkdtempSync(join(tmpdir(),'asa-qtr-v18-'));
  try{
    const generated=generateProgramCodeV14({control:'simple',workspace:templateProgramV17('line','simple')},robot(),'cpp');
    const stub='#include <algorithm>\n#include <cstdlib>\nusing byte=unsigned char;using std::abs;const byte A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,HIGH=1,LOW=0,INPUT=0,OUTPUT=1,INPUT_PULLUP=2;int adc[24]={0};void pinMode(byte,byte){}void digitalWrite(byte,bool){}void analogWrite(byte,int){}int digitalRead(byte){return 0;}int analogRead(byte p){return adc[p];}void delay(unsigned long){}void delayMicroseconds(unsigned int){}unsigned long pulseIn(byte,byte,unsigned long){return 1160;}unsigned long millis(){return 0;}template<class A,class B,class C>A constrain(A a,B b,C c){return a<b?b:a>c?c:a;}struct S{void begin(int){}template<class T>void println(T){}}Serial;\n';
    const main='\nint main(){adc[A0]=200;adc[A1]=511;adc[A2]=512;if(sensors.reflection(LineSensor::Left)!=823||sensors.reflection(LineSensor::Right)!=512||sensors.reflection(LineSensor::Third)!=511)return 1;if(sensors.line(LineSensor::Left)||sensors.line(LineSensor::Right)||!sensors.line(LineSensor::Third))return 2;adc[A0]=800;return sensors.reflection(LineSensor::Left)==223&&sensors.line(LineSensor::Left)?0:3;}\n';
    writeFileSync(join(directory,'Servo.h'),'class Servo { bool ready=false; public: bool attached(){return ready;} void attach(int){ready=true;} void write(int){} int read(){return 90;} };');
    writeFileSync(join(directory,'qtr.cpp'),stub+generated+main);execFileSync('g++',['-std=c++11','-I'+directory,join(directory,'qtr.cpp'),'-o',join(directory,'qtr')]);execFileSync(join(directory,'qtr'));measurements.nativeCpp={compiled:true,executed:true,adcSamples:[200,511,512,800],physicalBoard:false};
  }finally{rmSync(directory,{recursive:true,force:true});}
});

after(()=>{
  const files=['src/line-sensor-v18.js','src/catalog.js','src/compatibility-v8.js','src/assembly-layout-v6.js','src/robot-model.js','src/physics.js','src/electronics-view-v14.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/manipulator-inputs-v20.js','src/program-simple-code-v16.js','src/constructor-ui.js','qa/analog-sensor-v18.test.mjs'];
  const sourceSha256=Object.fromEntries(files.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]));
  writeFileSync(new URL('../assets/validation/analog-sensor-v18.json',import.meta.url),JSON.stringify({revision:18,suite:'analog-sensor',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,sourceAuthority:'optical scene samples and actual bounded source execution',manufacturerCalibration:false,physicalDeviceTest:false,holderManufactureTest:false,asaHostIntegration:false},null,2)+'\n');
});
