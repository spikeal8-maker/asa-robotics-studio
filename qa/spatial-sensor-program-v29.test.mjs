import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {getSensorLayoutV27,makeSensorLayoutV27} from '../src/sensor-layout-v27.js';
import {RANGE_PROGRAM_CHANNELS_V29,spatialSensorObservationV29,rangeProgramIndexV29,rangeProgramIdV29,distanceProgramCodeV29,lineProgramCodeV29,readRangeProgramValueV29,spatialArduinoDistanceSupportV29} from '../src/sensor-program-v29.js';
import {simpleCppSupportV16} from '../src/program-simple-code-v16.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {studioValueV17} from '../src/program-source-bridge-v17.js';
import {advanceArduinoRuntime} from '../src/asa-runtime-v17/arduino-program-runtime.js';
import {programSensorObservationV20} from '../src/manipulator-inputs-v20.js';
import {normalizeProgramV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {getRobotLineSensorPoints} from '../src/robot-model.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

const checks=[],measurements={languageRuns:[],cpp:[],preservation:[]};
const sourcePaths=['src/sensor-program-v29.js','src/sensor-layout-v27.js','src/program-simple-code-v16.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/line-sensor-v18.js','src/robot-model.js','src/physics.js','src/asa-runtime-v17/arduino-program-runtime.js','qa/spatial-sensor-program-v29.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(sourcePaths.map(path=>[path,sha(path)]));
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function robot(kit='user',part='sensor-ping3'){const r=normalizeRobot({parts:kitParts(kit),lineSensorCount:2,lineSensorLayout:'terrain',roundLineLayout:'terrain'});const p=makeSensorLayoutV27(r,{rangeCounts:{front:1,left:1,right:1,rear:1},rangePart:part,rearLineCount:part==='sensor-ping3'?2:0});assert.equal(p.valid,true);r.sensorLayoutV27=p.layout;return r;}
function project(kit='user',part='sensor-ping3'){
 const r=robot(kit,part),s={robot:r,field:{width:5,depth:5,border:false,color:'#ffffff',start:{x:0,z:0,yaw:0}},objects:[{id:'front',type:'block',locked:true,width:.8,depth:.1,height:.3,x:0,z:-.6},{id:'left',type:'block',locked:true,width:.1,depth:.8,height:.3,x:-.8,z:0},{id:'right',type:'block',locked:true,width:.1,depth:.8,height:.3,x:1,z:0},{id:'rear',type:'block',locked:true,width:.8,depth:.1,height:.3,x:0,z:1.2}],lines:[],sim:{},circuit:{powered:true,sensorConnected:true,lineSensorConnected:true}};
 resetSimulation(s);const p=getRobotLineSensorPoints(r).find(p=>p.index===3);if(p)s.lines=[{id:'back',width:.018,color:'#000000',points:[[p.x,p.z-.04],[p.x,p.z+.04]]}];stepSimulation(s,0,{powered:true});return s;
}
function execute(source,language,state,control='simple'){
 const compilation=compileSourceProgramV17(source,language,{robot:state.robot,control});assert.equal(compilation.ok,true,compilation.error);
 const observation={...programSensorObservationV20(state),isManipulator:false,...spatialSensorObservationV29(state)},inputs={gnd:0,v5:5,__studio:observation};let runtime;
 for(const at of [0,20,50]){const result=advanceArduinoRuntime(compilation.code,{},at,runtime,()=>inputs);if(result.diagnostics.some(d=>d.severity==='error'))throw Error(result.diagnostics.map(d=>d.message).join('; '));runtime=result.state;}
 return {values:(runtime.serial?.tx||[]).map(x=>x.text).join('').trim().split('\n').filter(Boolean).map(Number),compilation,observation};
}

check('stable program names and enum indices retain the old API and identify all eight range positions',()=>{
 assert.equal(distanceProgramCodeV29(undefined,false),'sensors.distanceCm()');assert.equal(distanceProgramCodeV29('range-left-1',false),'sensors.distanceCm(RangeSensor::Left)');assert.equal(distanceProgramCodeV29('range-rear-2',true),'sensors.distance_cm("rear2")');assert.equal(lineProgramCodeV29(3,'reflection',false),'sensors.reflection(LineSensor::RearLeft)');assert.equal(lineProgramCodeV29(4,'line',true),'sensors.line("rear_right")');assert.equal(lineProgramCodeV29(0,'line',true),'sensors.line("left")');
 for(const c of RANGE_PROGRAM_CHANNELS_V29){assert.equal(rangeProgramIndexV29(c.id),c.index);assert.equal(rangeProgramIndexV29(c.name),c.index);assert.equal(rangeProgramIdV29(c.index,{}),c.id);}assert.throws(()=>rangeProgramIndexV29('not-installed-id'));assert.throws(()=>lineProgramCodeV29(8));
});

check('host observations read the actual model once without mutating state or inventing a missing channel',()=>{
 const s=project(),before=JSON.stringify(s),observation=spatialSensorObservationV29(s);assert.equal(JSON.stringify(s),before);assert.deepEqual(observation.rangeInstalledV29,[true,false,true,false,true,false,true,false]);assert.equal(observation.reflection[3],0);assert.equal(observation.reflection[4],1023);assert.equal(observation.reflection[2],1023);for(const index of [0,2,4,6])near(observation.rangeDistancesCmV29[index],s.sim.rangeSensorsV27[RANGE_PROGRAM_CHANNELS_V29[index].id].distance*100);for(const index of [1,3,5,7])assert.equal(observation.rangeDistancesCmV29[index],999);assert.deepEqual(spatialSensorObservationV29({...s,robot:{manipulator:{kind:'parallel'}}}),{});assert.throws(()=>readRangeProgramValueV29(s,'rear2'),/не установлен/);
});

check('real C++ and Python source engines read four distinct directions and both rear line channels on TT/N20',()=>{
 for(const kit of ['user','round'])for(const language of ['cpp','python']){const s=project(kit),expressions=['front','left','right','rear'].map(side=>distanceProgramCodeV29(side,language==='python'));expressions.push(lineProgramCodeV29(3,'reflection',language==='python'),lineProgramCodeV29(4,'reflection',language==='python'),lineProgramCodeV29(3,'line',language==='python'));
 const source=language==='cpp'?'void setup(){Serial.begin(9600);'+expressions.map(e=>'Serial.println('+e+');').join('')+'}\nvoid loop(){}':expressions.map(e=>'print('+e+')').join('\n');
 const result=execute(source,language,s),expected=[0,2,4,6].map(i=>result.observation.rangeDistancesCmV29[i]).concat([0,1023,1]);assert.equal(result.values.length,expected.length);result.values.forEach((v,i)=>near(v,expected[i],.001));measurements.languageRuns.push({kit,language,actual:result.values,expected});}
});

check('source pulseIn and explicit Arduino pin pairs select their own HC-SR04 channel',()=>{
 for(const language of ['cpp','python']){const s=project('user','sensor-hcsr04'),layout=getSensorLayoutV27(s.robot),channels=layout.ranges,expressions=channels.map(c=>`distanceCm(${c.pins.trig}, ${c.pins.echo})`);expressions.push(...channels.map(c=>`pulseIn(${c.pins.echo}, HIGH, 30000)`));
 const source=language==='cpp'?'void setup(){Serial.begin(9600);'+expressions.map(e=>'Serial.println('+e+');').join('')+'}\nvoid loop(){}':expressions.map(e=>'print('+e+')').join('\n');const result=execute(source,language,s,'arduino'),expected=channels.map(c=>s.sim.rangeSensorsV27[c.id].distance*100);expected.push(...expected.map(cm=>Math.round(cm*58)));assert.equal(result.values.length,8);result.values.forEach((v,i)=>near(v,expected[i],.001));measurements.languageRuns.push({language,control:'arduino',actual:result.values,expected});}
});

check('all eight position enums and a non-front primary alias execute in both source languages',()=>{
 for(const language of ['cpp','python']){const s=project(),proposal=makeSensorLayoutV27(s.robot,{rangeCounts:{front:2,left:2,right:2,rear:2},rangePart:'sensor-ping3',rearLineCount:0});assert.equal(proposal.valid,true);s.robot.sensorLayoutV27=proposal.layout;stepSimulation(s,0,{powered:true});
  const expressions=RANGE_PROGRAM_CHANNELS_V29.map(c=>distanceProgramCodeV29(c.id,language==='python')),source=language==='cpp'?'void setup(){Serial.begin(9600);'+expressions.map(e=>'Serial.println('+e+');').join('')+'}\nvoid loop(){}':expressions.map(e=>'print('+e+')').join('\n'),result=execute(source,language,s),expected=RANGE_PROGRAM_CHANNELS_V29.map(c=>s.sim.rangeSensorsV27[c.id].distance*100);assert.equal(result.values.length,8);result.values.forEach((value,i)=>near(value,expected[i],.001));measurements.languageRuns.push({language,positions:'all-eight',actual:result.values,expected});
  s.robot.sensorLayoutV27.ranges=s.robot.sensorLayoutV27.ranges.filter(c=>c.id==='range-left-1');stepSimulation(s,0,{powered:true});const code=language==='cpp'?'void setup(){Serial.begin(9600);Serial.println(sensors.distanceCm());}\nvoid loop(){}':'print(sensors.distance_cm())',primary=execute(code,language,s);near(primary.values[0],s.sim.rangeSensorsV27['range-left-1'].distance*100,.001);
 }
});

check('missing sensors, wrong pins and manipulator side requests fail without returning a different range',()=>{
 const s=project(),observation={...programSensorObservationV20(s),...spatialSensorObservationV29(s)},inputs={__studio:observation};assert.throws(()=>studioValueV17('_asaDistance',[1],inputs),/не установлен/);assert.throws(()=>studioValueV17('_asaDistance',[9],inputs),/0 до 7/);assert.throws(()=>studioValueV17('_asaPulse',[5,1],inputs),/ECHO\/SIG/);assert.throws(()=>studioValueV17('_asaDistancePins',[9,7],{__studio:{...observation,rangeWiringV29:[{trig:9,echo:10,single:false,distanceCm:15}]}}),/пара выводов/);assert.throws(()=>studioValueV17('_asaDistance',[0],{__studio:{isManipulator:true,capabilities:{distance:true}}}),/манипулятора/);
 const old={__studio:{capabilities:{distance:true},distanceCm:31,hardwareDistance:true,echoPin:10}};assert.equal(studioValueV17('_asaDistance',[],old),31);assert.equal(studioValueV17('_asaPulse',[10,1],old),1798);assert.equal(compileSourceProgramV17('void setup(){Serial.println(distanceCm(1));}', 'cpp',{robot:s.robot}).ok,false);
 s.robot.sensorLayoutV27.ranges[1].connected=false;stepSimulation(s,0,{powered:true});const disconnected={__studio:{...programSensorObservationV20(s),...spatialSensorObservationV29(s)}};assert.equal(studioValueV17('_asaDistance',[2],disconnected),999);assert.equal(studioValueV17('_asaPulse',[10,1],disconnected),0);
});

check('actual legacy source host accepts only its real front alias and fixed HC/PING pins without spatial observations',()=>{
 for(const part of ['sensor-hcsr04','sensor-ping3'])for(const language of ['cpp','python']){
  const s=project();delete s.robot.sensorLayoutV27;s.robot.parts.sensor=part;resetSimulation(s);stepSimulation(s,0,{powered:true});const expected=s.sim.distance*100,pins=part==='sensor-ping3'?'9,9':'9,10',source=language==='cpp'?`void setup(){Serial.begin(9600);Serial.println(sensors.distanceCm(RangeSensor::Front));Serial.println(distanceCm(${pins}));}\nvoid loop(){}`:`print(sensors.distance_cm("front"))\nprint(distanceCm(${pins}))`;
  s.program=normalizeProgramV14({mode:language,control:'arduino',workspace:null});s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text:source,generatedFrom:''};s.sim.running=true;const drive=stepSourceProgramV17(s,1/120);assert.equal(drive.error,null);assert.equal(s.sim.programRuntime.serial.length,2);s.sim.programRuntime.serial.map(Number).forEach(value=>near(value,expected,.001));assert.equal(Object.hasOwn(s.robot,'sensorLayoutV27'),false);
  const bad=language==='cpp'?'void setup(){motors.wheels(20,20);Serial.println(sensors.distanceCm(RangeSensor::Rear));}\nvoid loop(){}':'motors.wheels(20,20)\nprint(sensors.distance_cm("rear"))';s.program.codeDrafts[programCodeKeyV17(s.program,s.robot)]={text:bad,generatedFrom:''};const error=stepSourceProgramV17(s,1/120);assert.match(error.error,/не установлен/);assert.equal(error.left,0);assert.equal(error.right,0);
 }
 const legacy={capabilities:{distance:true},distanceCm:31,hardwareDistance:true,echoPin:10};assert.throws(()=>studioValueV17('_asaDistancePins',[9,9],{__studio:legacy}),/пара выводов/);assert.throws(()=>studioValueV17('_asaDistancePins',[2,10],{__studio:legacy}),/пара выводов/);assert.throws(()=>studioValueV17('_asaDistance',[1],{__studio:legacy}),/не установлен/);
 assert.throws(()=>studioValueV17('_asaDistance',[0],{__studio:{...legacy,rangeInstalledV29:[]}}),/не установлен/);assert.throws(()=>studioValueV17('_asaDistancePins',[9,10],{__studio:{...legacy,rangeWiringV29:[]}}),/пара выводов/);
});

check('source recognition accepts exact spatial helpers and rejects edited hardware bodies',()=>{
 const r=robot(),base=simpleCppSupportV16({robot:r,lineAnalog:true}),source=base.declarations+'\nvoid setup(){Serial.println(sensors.distanceCm(RangeSensor::Rear));}\nvoid loop(){}\n'+base.implementation;
 assert.equal(compileSourceProgramV17(source,'cpp',{robot:r}).ok,true);const tampered=source.replace('digitalWrite(trig, HIGH)','digitalWrite(5, HIGH)');assert.notEqual(tampered,source);assert.equal(compileSourceProgramV17(tampered,'cpp',{robot:r}).ok,false);
 const low=spatialArduinoDistanceSupportV29(r)+'\nvoid setup(){Serial.println(distanceCm(9,9));}\nvoid loop(){}';assert.equal(compileSourceProgramV17(low,'cpp',{robot:r,control:'arduino'}).ok,true);
});

check('a source helper cache cannot authorize a different in-place pin assignment',()=>{
 const r=robot(),old=simpleCppSupportV16({robot:r,lineAnalog:true}),body='\nvoid setup(){Serial.println(sensors.distanceCm(RangeSensor::Rear));}\nvoid loop(){}\n',source=old.declarations+body+old.implementation;assert.equal(compileSourceProgramV17(source,'cpp',{robot:r}).ok,true);r.sensorLayoutV27.ranges[1].pins.signal='A2';assert.equal(getSensorLayoutV27(r).valid,true);assert.equal(compileSourceProgramV17(source,'cpp',{robot:r}).ok,false);const current=simpleCppSupportV16({robot:r,lineAnalog:true});assert.equal(compileSourceProgramV17(current.declarations+body+current.implementation,'cpp',{robot:r}).ok,true);
});

check('updating rear count preserves mixed sensor types, surviving IDs and still-free custom wiring',()=>{
 const r=normalizeRobot({parts:kitParts('user'),lineSensorCount:2}),layout={version:1,rearLineCount:0,ranges:[{id:'range-left-1',part:'sensor-ping3',pins:{signal:'9'},connected:true},{id:'range-right-1',part:'sensor-hcsr04',pins:{trig:'2',echo:'11'},connected:false}]};r.sensorLayoutV27=structuredClone(layout);assert.equal(getSensorLayoutV27(r).valid,true);
 const rear=makeSensorLayoutV27(r,{rearLineCount:2});assert.equal(rear.valid,true);assert.deepEqual(rear.layout.ranges,layout.ranges);const add=makeSensorLayoutV27(r,{rangeCounts:{front:1,left:1,right:1},rearLineCount:0});assert.equal(add.valid,true);assert.deepEqual(add.layout.ranges.find(c=>c.id==='range-left-1'),layout.ranges[0]);assert.deepEqual(add.layout.ranges.find(c=>c.id==='range-right-1'),layout.ranges[1]);assert.ok(!Object.values(add.layout.ranges[0].pins).includes('9'));assert.equal(JSON.stringify(r.sensorLayoutV27),JSON.stringify(layout));measurements.preservation.push({before:layout,after:rear.layout,insertedFront:add.layout});
});

check('complete generated C++ actually uses each assigned pin and protects uninstalled line indices',()=>{
 const r=robot(),api=simpleCppSupportV16({robot:r,lineAnalog:true}),layout=getSensorLayoutV27(r),directory=mkdtempSync(join(tmpdir(),'studio-spatial-cpp-'));
 try{
  const channels=layout.ranges.map(c=>({id:c.id,pin:Number(c.pins.signal),index:rangeProgramIndexV29(c.id)}));
  const stubs=`#include <algorithm>\n#include <cmath>\n#include <cassert>\n#include <iostream>\nusing byte=unsigned char;\nusing std::abs;\nconstexpr int A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,INPUT=0,OUTPUT=1,HIGH=1,LOW=0;\ntemplate<class T>T constrain(T x,T a,T b){return std::max(a,std::min(b,x));}\nint lastPulse=-1;\nvoid pinMode(int,int){}\nvoid digitalWrite(int,int){}\nvoid analogWrite(int,int){}\nvoid delay(unsigned long){}\nvoid delayMicroseconds(unsigned long){}\nint digitalRead(int p){return p==A3?1:0;}\nint analogRead(int p){return p==A3?900:p==A4?100:0;}\nunsigned long pulseIn(int p,int,unsigned long){lastPulse=p;return (p+1)*580UL;}\n`;
  const assertions=channels.map(c=>`assert(std::abs(sensors.distanceCm((RangeSensor)${c.index})-${(c.pin+1)*10}.0f)<.001f);assert(lastPulse==${c.pin});`).join('\n');
  const source=stubs+api.declarations+'\n'+api.implementation+'\n'+spatialArduinoDistanceSupportV29(r)+`\nint main(){sensors.begin();${assertions}\nassert(sensors.reflection(LineSensor::RearLeft)==123);assert(sensors.reflection(LineSensor::RearRight)==923);assert(sensors.line(LineSensor::RearLeft));assert(!sensors.line(LineSensor::RearRight));assert(sensors.reflection(LineSensor::Third)==1023);assert(!sensors.line(LineSensor::Third));assert(sensors.distanceCm(RangeSensor::Front2)==999);assert(distanceCm(5,6)==999);std::cout<<"PASS";}\n`;
  const file=join(directory,'main.cpp'),binary=join(directory,'check');writeFileSync(file,source);execFileSync('g++',['-std=c++17','-O0',file,'-o',binary],{timeout:15000,stdio:'pipe'});assert.equal(execFileSync(binary,{timeout:5000,encoding:'utf8'}),'PASS');measurements.cpp.push({compiler:'g++ -std=c++17 -O0',channels,missingLineFallback:1023,result:'PASS'});
 }finally{rmSync(directory,{recursive:true,force:true});}
});

after(()=>{const staleSources=sourcePaths.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);writeFileSync('assets/validation/spatial-sensor-program-v29.json',JSON.stringify({revision:29,suite:'spatial-sensor-program',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,scope:'Real bounded C++/Python interpreter with actual production sensor observations and portable generated C++ compiled by g++; root Blocks/source-runtime/UI wiring is separately integrated and tested. Original upstream runtime is not edited.',sourceSha256,staleSources},null,2)+'\n');});
