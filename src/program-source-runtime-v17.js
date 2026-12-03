import {legacyProgramRobotV29,spatialSensorObservationV29} from './sensor-program-v29.js';
import {programSensorObservationV20} from './manipulator-inputs-v20.js';
import {simpleLineReadingV18} from './line-sensor-v18.js';
/** Simulation-time adapter for edited C++/Python, using the ASA Lab interpreter.
 * The runtime never reads the block graph after selecting the source. Neither
 * compilation nor stepping uses eval, network, filesystem, DOM or wall-clock time.
 * The host calls this at its fixed physics step. Runtime state stays outside the
 * saved project, as in ASA Lab; drafts remain the only persisted source authority. */
import {advanceArduinoRuntime} from './asa-runtime-v17/arduino-program-runtime.js';
import {compileSourceProgramV17,sourceDiagnosticV17} from './program-source-compiler-v17.js';
import {programCodeKeyV17,programSourceFingerprintV17} from './program-ui-state-v17.js';
import {generateProgramCodeV14,templateProgramV19,readProgramPinV17,armJointLimitsV19} from './program-runtime-v14.js';

import {enqueueArduinoSerialRx} from './asa-runtime-v17/arduino-serial-runtime.js';
export function sendSourceSerialV29(state,text){
  const ctx=contexts.get(state),serial=ctx?.runtime?.serial;
  if(state.program?.control!=='simple'||!serial?.begun||ctx.done||ctx.error||(serial.rx?.length||0)+new TextEncoder().encode(text).length>256)return false;
  ctx.runtime.serial=enqueueArduinoSerialRx(serial,Math.round(ctx.clock*1e6),text);
  return true;
}
export function clearSourceSerialV29(state){
  const ctx=contexts.get(state);
  if(state.program?.control==='simple'&&ctx?.runtime?.serial)ctx.runtime.serial={...ctx.runtime.serial,tx:[]};
}
// Editable or observed simple programs use the high-level simulator API.
export function generateStudioEditorSourceV29(program,robot,language){
 const runtimeOnly=program.control==='simple';
 return generateProgramCodeV14(program,robot,language,{runtimeOnly});
}
const prepared=new WeakMap(),contexts=new WeakMap();
const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(value))?Number(value):0));
const canonicalPin=terminal=>/^a[0-5]$/.test(terminal)?terminal.toUpperCase():/^d\d+$/.test(terminal)?terminal.slice(1):null;
const textMode=program=>program?.mode==='cpp'||program?.mode==='python';

export function prepareSourceProgramV17(state){
 const p=state?.program;
 if(!textMode(p))return {ok:true,language:'blocks',source:null};
 const language=p.mode,key=programCodeKeyV17(p,state.robot,language),draft=p.codeDrafts?.[key]?.text;
 const signature=JSON.stringify([key,p.pattern,p.speed,p.threshold,p.turn,p.avoid,p.textStartMode,state.robot?.inputs,state.robot?.manipulator?.sensors,state.robot?.parts?.sensor,state.robot?.parts?.lineSensor,state.robot?.lineSensorCount,p.control==='simple'?state.robot?.sensorLayoutV27:undefined]);
 let prior=prepared.get(state);
 if(prior&&prior.signature===signature&&prior.workspace===p.workspace&&prior.draft===draft)return prior.compilation;
 let source;
 try{
  const workspace=p.workspace||templateProgramV19(state.robot?.manipulator?'empty':p.pattern,p.control,p);
  source=draft??(p.textStartMode==='blank'?'':generateStudioEditorSourceV29({...p,workspace},state.robot,language));
  const compilation=compileSourceProgramV17(source,language,{robot:state.robot,control:p.control});
  prepared.set(state,{signature,workspace:p.workspace,draft,compilation});
  return compilation;
 }catch(error){return {ok:false,source,language,error:error.message||'Не удалось подготовить текстовую программу'};}
}
/** Read-only source snapshot for an editor mounted after execution has begun.
 * Never compile or expose the mutable runtime/compilation object to the view. */
export function getPreparedSourceProgramV17(state){
 const p=state?.program,record=prepared.get(state);
 if(!textMode(p)||!record?.compilation?.ok)return null;
 const language=p.mode,key=programCodeKeyV17(p,state.robot,language);
 const signature=JSON.stringify([key,p.pattern,p.speed,p.threshold,p.turn,p.avoid,p.textStartMode,state.robot?.inputs,state.robot?.manipulator?.sensors,state.robot?.parts?.sensor,state.robot?.parts?.lineSensor,state.robot?.lineSensorCount,p.control==='simple'?state.robot?.sensorLayoutV27:undefined]);
 if(record.signature!==signature||record.workspace!==p.workspace||record.draft!==p.codeDrafts?.[key]?.text)return null;
 return Object.freeze({language:record.compilation.language,source:record.compilation.source});
}
export function resetSourceProgramV17(state){contexts.delete(state);prepared.delete(state);if(state?.sim?.programRuntime?.sourceAuthority==='text')delete state.sim.programRuntime;}
function initial(compilation,state){return {compilation,source:compilation.source,clock:0,lastSimTime:state.sim?.time||0,runtime:null,left:0,right:0,pins:{},servoAngle:null,armTargets:null,armGripper:null,armTool:null,armToolActive:null,error:null,diagnostics:[],done:false,trace:[]};}
function observations(state,ctx){
 if(state.program?.control==='arduino'){
  const robot=legacyProgramRobotV29(state.robot);
  if(robot!==state.robot)state={...state,robot};
 }
 const readings=[0,1,2].map(i=>simpleLineReadingV18(state,i)),reflection=readings.map(reading=>reading.reflection);
 return {...programSensorObservationV20(state),isManipulator:!!state.robot?.manipulator,distanceCm:state.circuit?.sensorConnected!==false&&state.robot?.parts?.sensor&&Number.isFinite(state.sim?.distance)?Math.max(0,state.sim.distance*100):999,reflection,line:readings.map(reading=>reading.line),motorTelemetry:state.sim?.motorTelemetry,echoPin:/ping/i.test(state.robot?.parts?.sensor||'')?9:10,servoAngle:ctx.servoAngle??state.robot?.servoAngle??0,...(state.program?.control==='simple'&&state.robot?.sensorLayoutV27?spatialSensorObservationV29(state):{})};
}
function inputReader(state,observation){
 return electrical=>{
  const modes={},pins={};
  for(const [terminal,mode]of electrical.pinModes){const pin=canonicalPin(terminal);if(pin!==null)modes[pin]=mode;}
  for(const [terminal,volts]of electrical.outputVoltages){const pin=canonicalPin(terminal);if(pin!==null)pins[pin]=clamp(volts,0,5)*51;}
  const inputs={gnd:0,v5:5,vcc:5,__studio:observation};
  for(let i=0;i<14;i++)inputs['d'+i]=readProgramPinV17(state,String(i),{pinModes:modes,pins})*5;
  for(let i=0;i<6;i++)inputs['a'+i]=readProgramPinV17(state,'A'+i,{analog:true,pinModes:modes,pins})*5/1023;
  return inputs;
 };
}
function gpioDrive(ctx){
 const wheel=(p,a,b)=>{const av=(ctx.pins[a]||0)>2.5,bv=(ctx.pins[b]||0)>2.5;return av===bv?0:(av?1:-1)*clamp(ctx.pins[p]||0,0,5)/5;};
 ctx.left=wheel('5','4','7');ctx.right=wheel('6','8','12');
}
function applyAction(action,ctx,state){
 if(action.kind==='write'){const pin=canonicalPin(action.terminal);if(pin!==null)ctx.pins[pin]=action.targetVoltage;if(['4','5','6','7','8','12'].includes(pin))gpioDrive(ctx);return;}
 if(action.kind==='pin-mode'){const pin=canonicalPin(action.terminal);if(pin!==null&&action.mode!=='OUTPUT')ctx.pins[pin]=action.mode==='INPUT_PULLUP'?5:0;if(['4','5','6','7','8','12'].includes(pin))gpioDrive(ctx);return;}
 if(action.kind!=='studio-command')return;
 const a=action.args,name=action.name;
 const requireArm=()=>{if(!state.robot?.manipulator)throw new SyntaxError('Выберите стационарный манипулятор');};
 if(name==='_asaMotor'){const amount=clamp(a[2],0,100)/100*(a[1]===1?-1:1);if(a[0]!==1)ctx.left=amount;if(a[0]!==0)ctx.right=amount;}
 else if(name==='_asaTurn'){const speed=clamp(a[1],0,100)/100;ctx.left=a[0]===1?speed:-speed;ctx.right=-ctx.left;}
 else if(name==='_asaStop'){if(a[0]!==1)ctx.left=0;if(a[0]!==0)ctx.right=0;}
 else if(name==='_asaWheels'){ctx.left=clamp(a[0],-100,100)/100;ctx.right=clamp(a[1],-100,100)/100;}
 else if(name==='_asaBegin')ctx.left=ctx.right=0;
 else if(name==='_asaServo')ctx.servoAngle=clamp(a.at(-1),0,180);
 else if(name==='_asaJoint'){requireArm();const limits=armJointLimitsV19(state.robot);if(a[0]>limits.length)throw new SyntaxError('У этого манипулятора суставы от 1 до '+limits.length);if(a[0]===5&&state.program.control==='arduino')throw new SyntaxError('Пятый сустав доступен в простом управлении; аппаратная распиновка для Arduino не назначена');ctx.armTargets||=[...(state.robot.manipulator.targets||state.robot.manipulator.angles)];ctx.armTargets[a[0]-1]=clamp(a[1],...limits[a[0]-1]);}
 else if(name==='_asaGripper'){requireArm();ctx.armGripper=clamp(a[0],0,100)/100;}
 else if(name==='_asaTool'){requireArm();ctx.armTool=['gripper','suction','pen'][a[0]];ctx.armToolActive=false;}
 else if(name==='_asaToolActive'){requireArm();ctx.armToolActive=!!a[0];if((ctx.armTool||state.robot.manipulator.tool||'gripper')==='gripper')ctx.armGripper=ctx.armToolActive?0:1;}
 ctx.trace.push({at:action.atMs/1000,command:name,args:[...a]});if(ctx.trace.length>64)ctx.trace.splice(0,ctx.trace.length-64);
}
export function stepSourceProgramV17(state,dt=0){
 if(!textMode(state?.program))return null;
 const compilation=prepareSourceProgramV17(state);
 let ctx=contexts.get(state);
 if(!ctx||ctx.compilation!==compilation||(state.sim?.time||0)<ctx.lastSimTime){ctx=initial(compilation,state);contexts.set(state,ctx);}
 ctx.lastSimTime=state.sim?.time||0;
 if(!compilation.ok){ctx.error=compilation.error;ctx.diagnostics=(compilation.diagnostics||[]).map(diagnostic=>({...diagnostic}));}
 if(state.sim?.running&&!ctx.error&&!ctx.done){
  ctx.clock+=clamp(dt,0,.25);
  try{
   const observation=observations(state,ctx);
   // ASA Lab's legacy-ms-v1 clock owns loop scheduling, delays and its hard
   // 512-continuous / 16,384-per-advance statement bounds. It advances only to
   // this fixed simulation horizon, never Date.now()/requestAnimationFrame().
   const result=advanceArduinoRuntime(compilation.code,{},ctx.clock*1000,ctx.runtime||undefined,inputReader(state,observation));
   ctx.runtime=result.state;
   if(result.diagnostics.length){
    ctx.diagnostics=result.diagnostics.map(diagnostic=>{
     const mapped=sourceDiagnosticV17(compilation,diagnostic);
     if(['statement_budget_exceeded','loop_advance_budget_exceeded'].includes(mapped.code))mapped.message+=' Проверьте условие цикла и добавьте wait(0.02) или delay(20), чтобы дать симуляции продолжить работу.';
     return mapped;
    });
    throw new SyntaxError(ctx.diagnostics[0].message);
   }
   for(const action of [...result.setupActions,...result.loopActions])applyAction(action,ctx,state);
   if(compilation.finite&&ctx.runtime.phase==='loop'){ctx.done=true;ctx.left=ctx.right=0;}
  }catch(error){ctx.error=error.message||'Ошибка исполнения текста';if(!ctx.diagnostics.length)ctx.diagnostics=[sourceDiagnosticV17(compilation,{code:'runtime_error',severity:'error',message:ctx.error,...(error.line?{line:error.line}:{})})];ctx.left=ctx.right=0;for(const pin of Object.keys(ctx.pins))ctx.pins[pin]=0;ctx.servoAngle=ctx.armTargets=ctx.armGripper=ctx.armTool=ctx.armToolActive=null;}
 }
 const error=ctx.error||null,waiting=Math.max(0,(ctx.runtime?.resumeAtMs||0)/1000-ctx.clock);
 const status=error?'Программа: '+error:ctx.done?'Программа завершена':waiting>1e-6?'Ожидание':'Выполняется '+(compilation.language==='python'?'Python':'C++');
 const serial=(ctx.runtime?.serial?.tx||[]).map(entry=>entry.text).join('').split('\n').filter(Boolean).slice(-40);
 state.sim.programRuntime={activeId:null,status,error,diagnostics:ctx.diagnostics.map(diagnostic=>({...diagnostic})),clock:ctx.clock,serial,pins:Object.fromEntries(Object.entries(ctx.pins).map(([p,v])=>[p,Math.round(v*51)])),variables:{...ctx.runtime?.variables,...ctx.runtime?.locals},waiting,done:ctx.done,sourceAuthority:'text',language:compilation.language,sourceFingerprint:programSourceFingerprintV17(compilation.source||''),engine:'ASA Lab bounded Arduino runtime / Studio adapters',trace:ctx.trace.map(x=>({...x,args:[...x.args]}))};
 const active=!!state.sim?.running&&!error;
 return {left:active?ctx.left:0,right:active?ctx.right:0,servoAngle:active?ctx.servoAngle:null,armTargets:active?ctx.armTargets:null,armGripper:active?ctx.armGripper:null,armTool:active?ctx.armTool:null,armToolActive:active?ctx.armToolActive:null,status,error,done:ctx.done};
}
