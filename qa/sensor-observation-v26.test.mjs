import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {sensorObservationSnapshotV26,observationHeaderMarkupV23,updateObservationPanelsV23} from '../src/observation-panels-v23.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {normalizeRobot as normalizeCatalogRobot,getAssemblyIssues,getComponent} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {customGeometryWarnings} from '../src/custom-parts-v8.js';
import {createManipulatorConfig} from '../src/manipulator-v15.js';
import {installManipulatorInputsV20,clearManipulatorInputsV20} from '../src/manipulator-inputs-v20.js';
import {lineSensorCountV18} from '../src/line-sensor-v18.js';
import {resetMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {normalizeProgramV14,generateProgramCodeV14,stepProgramV14,resetProgramV14,readProgramPinV17} from '../src/program-runtime-v14.js';
import {stepSourceProgramV17,resetSourceProgramV17,prepareSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';

const files=['src/observation-panels-v23.js','src/observation-panels-v23.css','src/program-simple-v16.js','src/main.js','src/physics.js','src/drive-model-v17.js','src/motor-telemetry-v19.js','src/encoder-pattern-v20.js','src/encoder-v19.js','src/catalog.js','src/robot-model.js','src/robot-presets-v14.js','src/line-sensor-v18.js','src/line-sensor-v19.js','src/manipulator-v15.js','src/manipulator-inputs-v20.js','src/manipulator-sensors-v20.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/program-ui-state-v17.js','src/project-shortcuts-v17.js','src/asa-runtime-v17/arduino-program-runtime.js','src/asa-runtime-v17/arduino-values.js','qa/main-dependencies-v17.mjs','qa/sensor-observation-v26.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const sourceSha256=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[],measurements={sensorMatrix:[],longDrive:[]};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const near=(actual,expected,tolerance=1e-8)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
const numeric=value=>value==='true'?1:value==='false'?0:Number(value);
const modes=['blocks','python','cpp'];
let sequence=0;
const number=value=>({type:'asa_number',fields:{VALUE:value}});
const expr=(type,fields={},inputs={})=>({type,fields,inputs});
const node=(type,inputs={},fields={})=>({id:'sensor-v26-'+(++sequence),type,inputs,fields,body:[],elseBody:[]});
const print=value=>node('asa_serial_print',{TEXT:value});
const wait=seconds=>node('asa_wait',{TIME:number(seconds)},{UNIT:'SECONDS'});
const pin=index=>expr('asa_analog_pin',{VALUE:'A'+index});
function project(preset='user'){
  return {tab:'field',robot:{...robotPresetConfig(preset),inputs:{keyboard:false,pointer:false}},field:{width:10,depth:10,color:'#fff',border:false,start:{x:0,z:0,yaw:0}},objects:[],lines:[],view:{},circuit:{powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true},sim:{time:0,running:true,distance:.425,lineReflectance:[.1,.7,.4],lineAnalog:[102,716,409],lineSignals:[true,false,true]}};
}
function selectProgram(state,mode,workspace,control='simple'){
  resetProgramV14(state);resetSourceProgramV17(state);
  state.program=normalizeProgramV14({mode,control,workspace,textStartMode:'blank'});
  if(mode!=='blocks')state.program.codeDrafts[programCodeKeyV17(state.program,state.robot)]={text:generateProgramCodeV14(state.program,state.robot,mode,{runtimeOnly:true}),origin:'generated-explicit-test'};
}
function runReads(state,mode,expressions,control='simple'){
  selectProgram(state,mode,{version:1,setup:expressions.map(print),loop:[]},control);state.sim.running=true;
  let result;
  for(let i=0;i<8;i++){result=mode==='blocks'?stepProgramV14(state,.01):stepSourceProgramV17(state,.01);state.sim.time+=.01;if(result?.error||state.sim.programRuntime?.serial?.length>=expressions.length)break;}
  return {error:result?.error??null,values:(state.sim.programRuntime?.serial||[]).map(numeric),result};
}
const facts=state=>new Map(sensorObservationSnapshotV26(state).map(fact=>[fact.key,fact]));
function assertReadAgreement(state,expressions,expected,control='simple'){
  for(const mode of modes){const read=runReads(state,mode,expressions,control);assert.equal(read.error,null,mode+' '+read.error);assert.equal(read.values.length,expected.length);read.values.forEach((value,i)=>near(value,expected[i]));}
}

check('wheel facts distinguish signed revolutions, degrees, impulses and rpm; unknown is not a fabricated zero',()=>{
  const state=project();state.sim.wheelAngleL=state.sim.wheelAngleR=0;resetMotorTelemetryV19(state.robot,state.sim);
  let view=facts(state);assert.equal(view.get('left-turns').value,0);assert.equal(view.get('right-pulses').value,0);
  for(const [key,unit] of [['turns','об'],['angle','°'],['pulses','имп'],['rpm','об/мин']]){assert.equal(view.get('left-'+key).unit,unit);assert.ok(view.get('left-'+key).detail.length>40);}
  delete state.sim.motorTelemetry.left.revolutions;state.sim.motorTelemetry.right.rpm=NaN;view=facts(state);assert.equal(view.get('left-turns').value,null);assert.equal(view.get('right-rpm').value,null);assert.match(view.get('left-turns').text,/—/);
  state.circuit.powered=false;state.circuit.motorRight=false;view=facts(state);assert.match(view.get('left-drive').text,/выкл/);assert.match(view.get('right-angle').detail,/позиция виртуального/);
  state.robot.parts={};state.robot.lineSensorCount=0;view=facts(state);assert.equal(view.size,0);
});

check('default two and supported one/three line probes expose per-index AO/reflection/logic in all three interpreters',()=>{
  const state=project();assert.equal(state.robot.lineSensorCount,2);
  for(const sensor of ['lineSensor-tcrt5000-analog','lineSensor-qtr1a','lineSensor-qtr'])for(const count of [1,2,3]){
    assert.equal(getComponent(sensor)?.id,sensor,'use actual preserved catalog ID');
    state.robot.parts.lineSensor=sensor;state.robot.lineSensorCount=count;const view=facts(state),reflection=[102,716,409].slice(0,count),adc=[921,307,614].slice(0,count),line=[1,0,1].slice(0,count);
    assert.equal([...view.keys()].filter(key=>/^line-\d+-reflection$/.test(key)).length,count);
    for(let i=0;i<count;i++){near(view.get('line-'+i+'-reflection').value,reflection[i]);near(view.get('line-'+i+'-analog').value,adc[i]);near(view.get('line-'+i+'-digital').value,line[i]);}
    assertReadAgreement(state,Array.from({length:count},(_,i)=>expr('robot_reflectance',{INDEX:i})),reflection);
    assertReadAgreement(state,Array.from({length:count},(_,i)=>expr('robot_line',{INDEX:i})),line);
    assertReadAgreement(state,Array.from({length:count},(_,i)=>expr('asa_analog_read',{}, {PIN:pin(i)})),adc,'arduino');
    measurements.sensorMatrix.push({sensor,count,languages:modes,reflection,adc,line});
  }
  state.robot.lineSensorCount=4;normalizeCatalogRobot(state.robot);assert.equal(state.robot.lineSensorCount,3);assert.equal(lineSensorCountV18(state.robot),3);assert.equal(facts(state).has('line-3-reflection'),false);
});

check('digital KY-033 remains DO only; unsupported and missing line readings are explicitly unavailable',()=>{
  const state=project();state.robot.parts.lineSensor='lineSensor-tcrt5000';state.robot.lineSensorCount=3;let view=facts(state);
  for(let i=0;i<3;i++){assert.equal(view.has('line-'+i+'-reflection'),false);assert.equal(view.has('line-'+i+'-analog'),false);near(view.get('line-'+i+'-digital').value,[1,0,1][i]);}
  assertReadAgreement(state,[0,1,2].map(i=>expr('robot_line',{INDEX:i})),[1,0,1]);
  assertReadAgreement(state,[0,1,2].map(i=>expr('asa_digital_read',{}, {PIN:pin(i)})),[1,0,1],'arduino');
  for(const mode of modes)assert.match(runReads(state,mode,[expr('robot_reflectance',{INDEX:0})]).error,/Не установлен|не установлен|аналоговый/i);
  state.robot.parts.lineSensor='unsupported-fixture';view=facts(state);assert.equal(view.get('line-0-digital').available,false);assert.match(view.get('line-0-digital').detail,/не поддерживается/);
  for(const unavailable of ['power','connection','optics']){
    const s=project();s.robot.parts.lineSensor='lineSensor-tcrt5000-analog';if(unavailable==='power')s.circuit.powered=false;else if(unavailable==='connection')s.circuit.lineSensorConnected=false;else{s.sim.lineReflectance=[null,null];s.sim.lineAnalog=[null,null];s.sim.lineSignals=[null,null];}
    view=facts(s);for(const suffix of ['reflection','analog','digital'])assert.equal(view.get('line-0-'+suffix).available,false,unavailable+'/'+suffix);
    assertReadAgreement(s,[expr('robot_reflectance',{INDEX:0}),expr('robot_line',{INDEX:0})],[1023,0]);
    const fallback=unavailable==='optics'?1023:0;assert.equal(readProgramPinV17(s,'A0',{analog:true}),fallback);assertReadAgreement(s,[expr('asa_analog_read',{}, {PIN:pin(0)})],[fallback],'arduino');
    measurements.sensorMatrix.push({unavailable,hud:'unavailable',simpleFallback:[1023,false],arduinoAdcFallback:fallback});
  }
});

check('HC-SR04 and three-pin distance retain the runtime geometry contract while disconnected 999 is explained as fallback',()=>{
  for(const sensor of ['sensor-hcsr04','sensor-ping3']){
    assert.equal(getComponent(sensor)?.id,sensor,'use actual installed catalog ID');
    const state=project();state.robot.parts.sensor=sensor;
    for(const powered of [true,false]){
      state.circuit.powered=powered;const view=facts(state);near(view.get('distance').value,42.5);if(!powered){assert.match(view.get('distance').detail,/геометри/);assert.ok(view.has('distance-model-status'));}
      assertReadAgreement(state,[expr('robot_distance')],[42.5]);
      assertReadAgreement(state,[expr('asa_ultrasonic',{}, {TRIG:expr('asa_pin',{VALUE:9}),ECHO:expr('asa_pin',{VALUE:sensor==='sensor-ping3'?9:10})})],[42.5],'arduino');
    }
    state.circuit.sensorConnected=false;assert.equal(facts(state).get('distance').value,null);assert.match(facts(state).get('distance').detail,/999.*не является измерением/);assertReadAgreement(state,[expr('robot_distance')],[999]);
    state.circuit.sensorConnected=true;state.sim.distance=Infinity;assert.equal(facts(state).get('distance').available,false);assertReadAgreement(state,[expr('robot_distance')],[999]);
    delete state.robot.parts.sensor;assert.equal(facts(state).has('distance'),false);for(const mode of modes)assert.match(runReads(state,mode,[expr('robot_distance')]).error,/Не установлен|не установлен/i);
    measurements.sensorMatrix.push({sensor,languages:modes,poweredGeometryCm:42.5,unpoweredGeometryCm:42.5,disconnectedProgramFallbackCm:999,disconnectedHud:'unavailable'});
  }
});

check('both arm mechanisms and long serial arm expose installed RGB/distance with identical language semantics',()=>{
  for(const kind of ['articulated','parallel','arm-articulated-long']){
    const state=project();state.robot.manipulator=createManipulatorConfig(kind);state.robot.manipulator.sensors={distance:true,color:true,keyboard:false,pointer:false};state.sim.manipulatorSensors={distanceCm:37.25,color:{r:32,g:128,b:245},colorHit:true};
    for(const powered of [true,false]){
      state.circuit.powered=powered;const view=facts(state);assert.equal(view.has('left-turns'),false);near(view.get('distance').value,37.25);for(const [channel,value] of [['r',32],['g',128],['b',245]])near(view.get('color-'+channel).value,value);
      assertReadAgreement(state,[expr('robot_distance'),...['r','g','b'].map(channel=>expr('robot_color',{CHANNEL:channel}))],[37.25,32,128,245]);
      if(!powered){assert.ok(view.has('color-model-status'));assert.ok(view.has('distance-model-status'));}
    }
    state.sim.manipulatorSensors.color=null;for(const channel of ['r','g','b'])assert.equal(facts(state).get('color-'+channel).available,false);for(const mode of modes)assert.match(runReads(state,mode,[expr('robot_color',{CHANNEL:'r'})]).error,/не видит поверхность/);
    state.robot.manipulator.sensors={};assert.equal(facts(state).size,0);measurements.sensorMatrix.push({arm:kind,languages:modes,installed:['distance','color'],readings:[37.25,32,128,245],physicalElectricalModel:false});
  }
});

check('native keyboard/pointer events agree with the HUD and interpreters, then release on blur or unavailable pointer',()=>{
  for(const kind of ['mobile','articulated','parallel']){
    const state=project();if(kind==='mobile')state.robot.inputs={keyboard:true,pointer:true};else{state.robot.manipulator=createManipulatorConfig(kind);state.robot.manipulator.sensors={keyboard:true,pointer:true};}
    const dom=new JSDOM('<div id="field"></div><textarea></textarea>',{pretendToBeVisual:true}),target=dom.window.document.querySelector('#field'),controller=installManipulatorInputsV20({target,getState:()=>state,toField:(x,y)=>({x:x/100,z:y/100})});
    try{
      state.sim.running=true;dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{code:'KeyW',key:'ц',bubbles:true}));target.dispatchEvent(new dom.window.MouseEvent('pointermove',{clientX:12,clientY:34,bubbles:true}));
      const view=facts(state);assert.match(view.get('keyboard').text,/W/);near(view.get('pointer-x').value,12);near(view.get('pointer-y').value,34);
      assertReadAgreement(state,[expr('robot_key_pressed',{KEY:'KeyW'}),expr('robot_pointer_available'),expr('robot_pointer_x'),expr('robot_pointer_y')],[1,1,12,34]);
      dom.window.dispatchEvent(new dom.window.Event('blur'));assert.equal(facts(state).get('pointer-x').value,null);assertReadAgreement(state,[expr('robot_key_pressed',{KEY:'KeyW'}),expr('robot_pointer_available')],[0,0]);for(const mode of modes)assert.match(runReads(state,mode,[expr('robot_pointer_x')]).error,/Наведите указатель/);
      state.sim.running=true;dom.window.document.querySelector('textarea').focus();dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{code:'KeyW',bubbles:true}));assert.equal(facts(state).get('keyboard').text,'Клавиши: нет');
    }finally{controller.dispose();clearManipulatorInputsV20(state);dom.window.close();}
  }
});

const mainSource=readFileSync('src/main.js','utf8');
function actualFunction(name){
  const start=mainSource.indexOf('function '+name+'(');assert.ok(start>=0,name);
  for(let end=mainSource.indexOf('\n',start);end>=0;end=mainSource.indexOf('\n',end+1)){const candidate=mainSource.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
  throw Error('Cannot extract actual '+name);
}
function application(state){
  const messages=[],noop=()=>{},context=vm.createContext({...MAIN_DEPENDENCIES_V17,state,structuredClone,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,customGeometryWarnings,resetProgramV14,stepProgramV14,fieldAudio:null,pressed:new Set(),manual:{forward:0,turn:0},clone:structuredClone,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),toast:message=>messages.push(message),...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','updateMetrics','markDirty'].map(name=>[name,noop]))});
  vm.runInContext(['normalizeRobot','pause','stop','play','programDriveStep','commands'].map(actualFunction).join('\n'),context);
  context.normalizeRobot(state.robot);resetSimulation(state);
  return {call:(name,...args)=>context[name](...args),messages};
}
function motorReads(){return ['robot_motor_turns','robot_motor_angle'].flatMap(type=>['LEFT','RIGHT'].map(MOTOR=>expr(type,{MOTOR})));}
function spinProgram(sign){return {version:1,setup:[node('robot_wheels',{LEFT:number(100*sign),RIGHT:number(-100*sign)})],loop:[...motorReads().map(print),wait(.05)]};}

for(const preset of ['user','round'])for(const mode of modes)check(`${preset==='user'?'TT':'N20'} ${mode}: >105 turns each direction through actual Run/Pause/Stop and continuous interpreter/HUD agreement`,()=>{
  const state=project(preset),h=application(state),dom=new JSDOM('<main>'+observationHeaderMarkupV23('robot',0)+'</main>'),host=dom.window.document.querySelector('main'),started=performance.now(),dt=1/120;
  state.layout={...state.layout,sensorDetailsExpanded:true};
  const report={preset,mode,dt,physicsModel:structuredClone(state.robot.driveModel),directions:[],lifecycle:[],agreementSamples:0,activeSteps:0,wallMs:null,numberContract:mode==='blocks'?'JavaScript finite number':'Existing ASA Arduino float32 conversion (arduino-values.js); compare the exact rounded observation, not an unexplained tolerance'};
  const circuitBefore=JSON.stringify(state.circuit),switchesBefore=[state.robot.powerSwitchOn,state.robot.accessoryPowerOn];
  try{
    for(const sign of [1,-1]){
      if(state.sim.running)h.call('stop');selectProgram(state,mode,spinProgram(sign));const origin=state.sim.motorTelemetry.left.revolutions;h.call('play');assert.equal(state.sim.running,true,h.messages.join('; '));
      const direction={sign,origin,samples:[]},targets=[5,20,50,100,105];let previousSerial='',paused=false,stopped=false;
      while(targets.length&&report.activeSteps<45000){
        const command=h.call('commands'),actualStep=command.programStep;
        command.programStep=duration=>{
          const before=state.sim.motorTelemetry,expected=[before.left.revolutions,before.right.revolutions,before.left.angleDeg,before.right.angleDeg],drive=actualStep(duration),serial=state.sim.programRuntime?.serial||[],signature=serial.join('|');
          assert.equal(drive.error,null,mode+' '+drive.error);
          if(signature!==previousSerial&&serial.length>=4){
            serial.slice(-4).map(numeric).forEach((value,i)=>near(value,mode==='blocks'?expected[i]:Math.fround(expected[i])));
            const view=facts(state);['left-turns','right-turns','left-angle','right-angle'].forEach((key,i)=>near(view.get(key).value,expected[i]));report.agreementSamples++;
          }
          previousSerial=signature;return drive;
        };
        stepSimulation(state,dt,command);report.activeSteps++;
        for(const [side,raw] of [['left','wheelAngleL'],['right','wheelAngleR']]){const value=state.sim.motorTelemetry[side];near(value.revolutions,state.sim[raw]/(Math.PI*2));near(value.angleDeg,value.revolutions*360);assert.equal(value.pulses,Math.trunc(value.revolutions*value.pulsesPerRevolution));assert.equal(value.pulsesPerRevolution,preset==='user'?20:5);assert.ok(Number.isFinite(value.rpm));}
        const progress=(state.sim.motorTelemetry.left.revolutions-origin)*sign;
        if(progress>=targets[0]){
          const target=targets.shift();updateObservationPanelsV23(host,state);const view=facts(state);for(const key of ['left-turns','right-turns','left-angle','right-angle','left-pulses','right-pulses','left-rpm','right-rpm']){assert.equal(host.querySelector('[data-fact="'+key+'"]').textContent,view.get(key).text);assert.match(host.querySelector('[data-fact="'+key+'"]').getAttribute('aria-label'),/Значение:/);}
          direction.samples.push({target,progress,left:structuredClone(state.sim.motorTelemetry.left),right:structuredClone(state.sim.motorTelemetry.right),visibleTurns:host.querySelector('[data-fact="left-turns"]').textContent});
        }
        if(sign===1&&((!paused&&progress>=20)||(!stopped&&progress>=50))){
          const action=!paused?'pause':'stop',before=[state.sim.motorTelemetry.left.revolutions,state.sim.motorTelemetry.right.revolutions];h.call(action);for(let n=0;n<30;n++)stepSimulation(state,dt,h.call('commands'));
          assert.deepEqual([state.sim.motorTelemetry.left.revolutions,state.sim.motorTelemetry.right.revolutions],before);assert.equal(state.sim.motorTelemetry.left.rpm,0);assert.equal(state.sim.motorTelemetry.right.rpm,0);h.call('play');assert.equal(state.sim.running,true,h.messages.join('; '));
          if(action==='pause')paused=true;else stopped=true;previousSerial=(state.sim.programRuntime?.serial||[]).join('|');report.lifecycle.push({action,passiveSteps:30,turnsPreserved:before});
        }
      }
      assert.deepEqual(targets,[],'long run must reach all milestones');assert.ok(direction.samples.at(-1).progress>=105);report.directions.push(direction);
    }
    assert.ok(report.agreementSamples>1000);assert.equal(JSON.stringify(state.circuit),circuitBefore);assert.deepEqual([state.robot.powerSwitchOn,state.robot.accessoryPowerOn],switchesBefore);h.call('stop');resetSimulation(state);assert.equal(state.sim.motorTelemetry.left.revolutions,0);assert.equal(facts(state).get('left-turns').value,0);report.wallMs=performance.now()-started;measurements.longDrive.push(report);
  }finally{dom.window.close();}
});

after(()=>{
  const staleSources=files.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);
  writeFileSync('assets/validation/sensor-observation-v26.json',JSON.stringify({revision:26,suite:'sensor-observation',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256,staleSources,measurements,scope:{actualPhysics:true,fixedStepUnchanged:true,actualBlockAndAsaTextExecution:true,actualMainLifecycleFunctions:true,nativeDomEvents:true,realBrowserLayout:false,physicalSensorCalibration:false,hardwareEncoderDirectionMeasurement:false,fullElectricalSolver:false,sourceProvenance:'Main functions parsed and executed byte-exact; rendering/storage/notifications doubled. Sensor matrix uses named controlled observations; long-drive loops obtain shaft values from production physics and the active interpreter each step.'}},null,2)+'\n');
});
