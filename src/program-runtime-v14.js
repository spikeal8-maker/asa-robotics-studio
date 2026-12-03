import {distanceProgramCodeV29,lineProgramCodeV29,spatialArduinoDistanceSupportV29} from './sensor-program-v29.js';
import {sensorRangeChannelV27,sensorRangeReadingV27,sensorRangePinChannelV27,normalizeSensorPinV27,sensorLinePinChannelV27} from './sensor-layout-v27.js';
import {qtr1aReadingV18,simpleLineReadingV18,lineSensorAvailableV18,lineSensorPoweredV18} from './line-sensor-v18.js';
import {isAnalogLineSensorV19} from './line-sensor-v19.js';
/* Bounded robotics adapter for ASA Lab block definitions. No eval, worker or network.
 * This is a logical pin/actuator executor, not an AVR or analogue-circuit emulator.
 * Public state is serializable; execution stacks live outside project documents. */
import {ASA_BLOCK_DEFINITIONS} from './program-definitions-v14.js';
import {ASA_ALL_BLOCK_DEFINITIONS} from './program-definitions-v15.js';
import {scratchStateToProgramV15} from './program-scratch-adapter-v15.js';
import {SIMPLE_ALLOWED_TYPES_V16,SIMPLE_MOTOR_TYPES_V16,SIMPLE_MOTOR_SENSOR_TYPES_V19,SIMPLE_INPUT_TYPES_V20,ROBOT_LIFECYCLE_TYPES_V16,readMotorTelemetryV19} from './program-simple-v16.js';
import {simpleCppSupportV16} from './program-simple-code-v16.js';
import {normalizeProgramUiV17} from './program-ui-state-v17.js';
import {readManipulatorInputV20,programKeyIndexV20,PROGRAM_KEYS_V20,PROGRAM_SENSOR_BLOCKS_V20,programSensorCapabilitiesV20,requireProgramSensorV20,programHardwareDistanceAvailableV20,requireProgramHardwareDistanceV20} from './manipulator-inputs-v20.js';
import {foamTaskLayoutV17} from './manipulator-task-v17.js';

export const ROBOT_PIN_MAP = Object.freeze({leftPwm:5,rightPwm:6,leftIn1:4,leftIn2:7,rightIn1:8,rightIn2:12,trig:9,echo:10,servo:3,line:['A0','A1','A2']});
export const PROGRAM_LIMITS = Object.freeze({nodes:256,depth:8,instructionsPerStep:128,waitSeconds:600,repeat:1000});
export const SIMPLE_BLOCK_TYPES = Object.freeze(['robot_motor','robot_motors','robot_turn','robot_motor_stop','robot_wheels','robot_stop','robot_servo','asa_wait','asa_if_else','asa_repeat','asa_serial_print']);
export const ARDUINO_BLOCK_TYPES = Object.freeze(['robot_pin_mode','asa_digital_write','asa_analog_write','asa_servo_write','asa_wait','asa_if_else','asa_repeat','asa_serial_print']);
const statementTypes=new Set([...SIMPLE_BLOCK_TYPES,...ARDUINO_BLOCK_TYPES,...Object.values(ASA_ALL_BLOCK_DEFINITIONS).filter(d=>!('output' in d)&&!['asa_setup','asa_loop'].includes(d.type)).map(d=>d.type),'asa_robot_joint_set','asa_robot_gripper','asa_robot_tool','asa_robot_tool_active']);
const expressionTypes=new Set(['asa_number','asa_level','asa_text','asa_pin','asa_pwm_pin','asa_analog_pin','asa_digital_read','asa_analog_read','asa_ultrasonic','asa_millis','asa_compare_lt','asa_compare_gt','asa_compare_eq','asa_logic_and','asa_logic_or','asa_logic_not','robot_distance','robot_line','robot_reflectance','robot_boolean',...SIMPLE_MOTOR_SENSOR_TYPES_V19,...SIMPLE_INPUT_TYPES_V20]);
const simpleAllowed=new Set(SIMPLE_ALLOWED_TYPES_V16);
function validateModeType(type,control){
  if(control==='simple'&&!simpleAllowed.has(type))throw Error('Команды выводов и модулей доступны в режиме Arduino: '+type);
  if(control==='arduino'&&(SIMPLE_MOTOR_TYPES_V16.includes(type)||SIMPLE_INPUT_TYPES_V20.includes(type))&&type!=='robot_boolean')throw Error('В режиме Arduino используйте команды выводов');
}
for(const definition of Object.values(ASA_ALL_BLOCK_DEFINITIONS))if('output' in definition)expressionTypes.add(definition.type);
export const ARM_JOINT_LIMITS_V15=Object.freeze([[-90,90],[0,85],[-60,85],[-90,90]]);
export const ARM_JOINT_LIMITS_V19=Object.freeze([...ARM_JOINT_LIMITS_V15,[-90,90]]);
export const armJointLimitsV19=robot=>robot?.manipulator?.kind==='articulated'?ARM_JOINT_LIMITS_V19:ARM_JOINT_LIMITS_V15;
const digitalPins=new Set([...Array.from({length:14},(_,i)=>String(i)),'A0','A1','A2','A3','A4','A5']);
const pwmPins=new Set(['3','5','6','9','10','11']);
const contexts=new WeakMap();
let sequence=0;
const number=(value,min=-1e6,max=1e6,fallback=0)=>{const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;};
const clone=value=>structuredClone(value);
const id=()=>`b${Date.now().toString(36)}${(++sequence).toString(36)}`;
const val=n=>({type:'asa_number',fields:{VALUE:n}});
const pin=p=>({type:String(p).startsWith('A')?'asa_analog_pin':'asa_pin',fields:{VALUE:String(p)}});
const level=high=>({type:'asa_level',fields:{LEVEL:high?'HIGH':'LOW'}});
const node=(type,inputs={},fields={},body=[],elseBody=[])=>({id:id(),type,fields,inputs,body,elseBody});
const distance=control=>control==='arduino'?{type:'asa_ultrasonic',inputs:{TRIG:pin(9),ECHO:pin(10)}}:{type:'robot_distance'};
const compare=(type,a,b)=>({type,inputs:{A:a,B:b}});
const write=(p,high)=>node('asa_digital_write',{PIN:pin(p),LEVEL:level(high)});
const pwm=(p,n)=>node('asa_analog_write',{PIN:pin(p),VALUE:val(n)});
const wait=seconds=>node('asa_wait',{TIME:val(seconds)},{UNIT:'SECONDS'});

export function createProgramBlockV14(type,control='simple') {
  if(type==='robot_motor')return node(type,{SPEED:val(45)},{MOTOR:'LEFT',DIRECTION:'FORWARD'});
  if(type==='robot_motors')return node(type,{SPEED:val(45)},{DIRECTION:'FORWARD'});
  if(type==='robot_turn')return node(type,{SPEED:val(35)},{DIRECTION:'LEFT'});
  if(SIMPLE_MOTOR_SENSOR_TYPES_V19.includes(type))return {type,fields:{MOTOR:'LEFT'}};
  if(type==='robot_color')return {type,fields:{CHANNEL:'r'}};
  if(type==='robot_key_pressed')return {type,fields:{KEY:'Space'}};
  if(['robot_pointer_available','robot_pointer_x','robot_pointer_y'].includes(type))return {type,fields:{}};
  if(type==='robot_motor_stop')return node(type,{},{MOTOR:'ALL'});
  if(type==='robot_wheels')return node(type,{LEFT:val(45),RIGHT:val(45)});
  if(type==='robot_stop')return node(type);
  if(type==='robot_servo')return node(type,{ANGLE:val(90)});
  if(type==='robot_pin_mode')return node(type,{PIN:pin(5)},{MODE:'OUTPUT'});
  if(type==='asa_digital_write')return write(4,true);
  if(type==='asa_analog_write')return pwm(5,150);
  if(type==='asa_servo_write')return node(type,{PIN:pin(3),ANGLE:val(90)});
  if(type==='asa_wait')return wait(1);
  if(type==='asa_repeat')return node(type,{COUNT:val(4)},{},[wait(.2)]);
  if(type==='asa_if_else'||type==='asa_if')return node(type,{CONDITION:compare('asa_compare_lt',distance(control),val(20))},{},[],[]);
  if(type==='asa_serial_print')return node(type,{TEXT:distance(control)});
  if(type==='asa_forever')return node(type,{},{},[wait(.02)]);
  if(type==='asa_robot_joint_set')return node(type,{ANGLE:val(0)},{JOINT:'1'});
  if(type==='asa_robot_gripper')return node(type,{GRIPPER:val(100)});
  if(type==='asa_robot_tool')return node(type,{},{TOOL:'gripper'});
  if(type==='asa_robot_tool_active')return node(type,{},{ACTIVE:'ON'});
  throw Error('Этот блок не поддерживается: '+type);
}

function validateWorkspace(raw,control) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Неверный формат программы из блоков');
  let scratch=null;
  if(raw.scratch){const text=JSON.stringify(raw.scratch);if(text.length>650000)throw Error('Рабочая область Scratch превышает 650 КБ');const doc=JSON.parse(text);let items=0;function check(value,depth=0){if(depth>1100||++items>24000)throw Error('Рабочая область Scratch слишком сложная');if(value&&typeof value==='object'){if(typeof value.type==='string'&&value.type){if(!ASA_ALL_BLOCK_DEFINITIONS[value.type]&&!statementTypes.has(value.type)&&!expressionTypes.has(value.type)&&!ROBOT_LIFECYCLE_TYPES_V16.includes(value.type))throw Error('Неизвестный блок Scratch: '+value.type);validateModeType(value.type,control);}for(const v of Object.values(value))check(v,depth+1);}}check(doc);scratch=doc;raw=scratchStateToProgramV15(doc);}
  let count=0;const seen=new Set();
  function clean(n,depth=0,expression=false){
    if(!n||typeof n!=='object'||Array.isArray(n)||++count>PROGRAM_LIMITS.nodes||depth>PROGRAM_LIMITS.depth)throw Error('Программа слишком сложная: до 256 блоков и 8 уровней');
    const type=String(n.type||'');if(!(expression?expressionTypes:statementTypes).has(type))throw Error('Неизвестный блок: '+type);
    validateModeType(type,control);
    if(control==='arduino'&&type==='asa_robot_joint_set'&&Number(n.fields?.JOINT)===5)throw Error('Пятый сустав доступен в простом управлении; аппаратная распиновка для Arduino не назначена');
    const fields={};for(const [key,value]of Object.entries(n.fields||{})){if(!/^[A-Z][A-Z0-9_]{0,31}$/.test(key))continue;if(typeof value==='number'&&Number.isFinite(value))fields[key]=number(value);else if(typeof value==='string')fields[key]=value.slice(0,160);}
    const inputs={};for(const [key,value]of Object.entries(n.inputs||{})){if(!/^[A-Z][A-Z0-9_]{0,31}$/.test(key))continue;inputs[key]=clean(typeof value==='number'?val(value):value,depth+1,true);}
    const out={type,fields,inputs};
    if(!expression){let key=typeof n.id==='string'&&n.id.length>0&&n.id.length<=80&&!/[\u0000-\u001f]/.test(n.id)?n.id:id();if(seen.has(key))key=id();seen.add(key);out.id=key;out.body=cleanList(n.body??[],depth+1);out.elseBody=cleanList(n.elseBody??[],depth+1);}
    return out;
  }
  function cleanList(list,depth){if(!Array.isArray(list))throw Error('Неверная последовательность блоков');return list.map(n=>clean(n,depth));}
  const result={version:raw.scratch?2:1,setup:cleanList(raw.setup||[],0),loop:cleanList(raw.loop||[],0)};
  if(scratch)result.scratch=scratch;
  return result;
}

export function normalizeProgramV14(raw={}) {
  const control=raw.control==='arduino'?'arduino':'simple';
  if(typeof raw.cppCustom==='string'&&raw.cppCustom.length>1000000)throw Error('Прежний C++ превышает 1 000 000 символов; исходный файл не изменён');
  const workspaces={};for(const mode of ['simple','arduino'])if(raw.workspaces?.[mode])workspaces[mode]=validateWorkspace(raw.workspaces[mode],mode);
  return {...normalizeProgramUiV17(raw),...(/^[a-z][a-z0-9-]{0,79}$/.test(raw.exampleId||'')?{exampleId:raw.exampleId}:{}),mode:['cpp','python'].includes(raw.mode)?raw.mode:'blocks',control,speed:number(raw.speed,0,100,35),threshold:number(raw.threshold,5,150,20),turn:number(raw.turn,15,180,90),avoid:raw.avoid!==false,pattern:['empty','avoid','straight','square','line','line-analog-one','line-digital'].includes(raw.pattern)?raw.pattern:'empty',cppCustom:typeof raw.cppCustom==='string'?raw.cppCustom:null,workspace:raw.workspace==null?null:validateWorkspace(raw.workspace,control),workspaces};
}

export function templateProgramV14(pattern='avoid',control='simple',settings={}) {
  const speed=number(settings.speed,0,100,45),threshold=number(settings.threshold,5,150,20),arduino=control==='arduino';
  function wheels(l,r){return arduino?[write(4,l>=0),write(7,l<0),write(8,r>=0),write(12,r<0),pwm(5,Math.round(Math.abs(l)*255/100)),pwm(6,Math.round(Math.abs(r)*255/100))]:[node('robot_wheels',{LEFT:val(l),RIGHT:val(r)})];}
  const stop=()=>arduino?[pwm(5,0),pwm(6,0)]:[node('robot_stop')];
  const setup=arduino?[5,6,4,7,8,12,9,3].map(p=>node('robot_pin_mode',{PIN:pin(p)},{MODE:'OUTPUT'})):[];
  if(arduino)setup.push(...[10,'A0','A1','A2'].map(p=>node('robot_pin_mode',{PIN:pin(p)},{MODE:'INPUT'})));
  let loop=[];
  if(pattern==='straight')loop=[...wheels(speed,speed),wait(.02)];
  else if(pattern==='square')loop=[node('asa_repeat',{COUNT:val(4)},{},[...wheels(speed,speed),wait(2),...wheels(speed,-speed),wait(.52)]),...stop(),wait(1)];
  else if(pattern==='line'){
    const lineSpeed=Math.round(speed*.35*100)/100;
    const lineRead=i=>arduino?{type:'asa_digital_read',inputs:{PIN:pin('A'+i)}}:{type:'robot_line',fields:{INDEX:i}};
    loop=[node('asa_if_else',{CONDITION:lineRead(0)},{},wheels(lineSpeed,speed),[node('asa_if_else',{CONDITION:lineRead(1)},{},wheels(speed,lineSpeed),wheels(speed,speed))]),wait(.02)];
  } else if(pattern==='empty')loop=[];
  else loop=[node('asa_if_else',{CONDITION:compare('asa_compare_lt',distance(control),val(threshold))},{},[...stop(),wait(.12),...wheels(speed,-speed),wait(.45)],wheels(speed,speed)),wait(.02)];
  return {version:1,setup,loop};
}

export function templateProgramV16(pattern='avoid',control='simple',settings={}) {
  const legacy=templateProgramV14(pattern,control,settings);
  if(control==='arduino')return legacy;
  function convert(list){return list.flatMap(n=>{
    if(n.type==='robot_wheels')return ['LEFT','RIGHT'].map(side=>{
      const speed=Number(n.inputs[side].fields.VALUE);
      return node('robot_motor',{SPEED:val(Math.abs(speed))},{MOTOR:side,DIRECTION:speed<0?'BACKWARD':'FORWARD'});
    });
    if(n.type==='robot_stop')return [node('robot_motor_stop',{},{MOTOR:'ALL'})];
    return [{...n,body:convert(n.body||[]),elseBody:convert(n.elseBody||[])}];
  });}
  return {...legacy,setup:convert(legacy.setup),loop:convert(legacy.loop)};
}

/** Two optical probes, without knowledge of the route geometry. White between
 * the probes continues forward; the darker probe chooses the inside wheel.
 * Deep black invokes a reverse pivot, an edge reading brakes that wheel.
 * The explicit blocks remain inspectable and editable by the student. */
export function templateProgramV17(pattern='avoid',control='simple',settings={}){
 if(pattern!=='line'||control==='arduino')return templateProgramV16(pattern,control,settings);
 const speed=number(settings.speed,8,60,30),read=index=>({type:'robot_reflectance',fields:{INDEX:index}});
 const motor=(side,direction,amount)=>node('robot_motor',{SPEED:val(Math.round(amount*100)/100)},{MOTOR:side,DIRECTION:direction});
 const drive=(left,right)=>[motor('LEFT',left<0?'BACKWARD':'FORWARD',Math.abs(left)),motor('RIGHT',right<0?'BACKWARD':'FORWARD',Math.abs(right))];
 const edge=(index,left)=>node('asa_if_else',{CONDITION:compare('asa_compare_lt',read(index),val(200))},{},drive(left?-Math.max(12,speed*.35):speed,left?speed:-Math.max(12,speed*.35)),drive(left?0:speed,left?speed:0));
 const dark=index=>compare('asa_compare_lt',read(index),val(500));
 return {version:1,setup:[],loop:[node('asa_if_else',{CONDITION:dark(0)},{},[node('asa_if_else',{CONDITION:dark(1)},{},drive(speed*.7,speed*.7),[edge(0,true)])],[node('asa_if_else',{CONDITION:dark(1)},{},[edge(1,false)],drive(speed*.7,speed*.7))]),wait(.015)]};
}

/** Visible lesson examples. Creating a project deliberately starts with two
 * empty entry hats; these programs are inserted only by choosing an example. */
export function templateProgramV19(pattern='empty',control='simple',settings={}){
  if(pattern==='empty')return {version:1,setup:[],loop:[]};
  if(control==='arduino')return templateProgramV17(pattern==='line-digital'||pattern==='line-analog-one'?'line':pattern,control,settings);
  const speed=number(settings.speed,8,60,30),threshold=number(settings.threshold,5,150,20);
  const both=(direction='FORWARD',amount=speed)=>node('robot_motors',{SPEED:val(amount)},{DIRECTION:direction});
  const turn=direction=>node('robot_turn',{SPEED:val(speed)},{DIRECTION:direction});
  const stop=()=>node('robot_motor_stop',{},{MOTOR:'ALL'});
  const comment=text=>node('asa_comment',{},{TEXT:text});
  if(pattern==='avoid')return {version:1,setup:[],loop:[node('asa_if_else',{CONDITION:compare('asa_compare_lt',{type:'robot_distance'},val(threshold))},{},[stop(),wait(.12),both('BACKWARD'),wait(.3),turn('RIGHT'),wait(.45)],[both()]),wait(.02)]};
  if(pattern==='square')return {version:1,setup:[comment('Четыре стороны. Подберите время поворота и движения для своей сборки.'),node('asa_repeat',{COUNT:val(4)},{},[both(),wait(2),turn('RIGHT'),wait(.52)]),stop()],loop:[]};
  if(pattern==='line-digital')return templateProgramV16('line','simple',settings);
  if(pattern==='line-analog-one'){
    const correction={type:'asa_constrain',inputs:{VALUE:{type:'asa_math_multiply',inputs:{A:{type:'asa_math_minus',inputs:{A:{type:'robot_reflectance',fields:{INDEX:0}},B:val(500)}},B:val(.055)}},MIN:val(-speed*.8),MAX:val(speed*.8)}};
    return {version:1,setup:[comment('Один аналоговый датчик: поставьте левый датчик на правую кромку тёмной линии. 500 — порог между светлым и тёмным.')],loop:[node('robot_wheels',{LEFT:{type:'asa_math_minus',inputs:{A:val(speed),B:clone(correction)}},RIGHT:{type:'asa_math_add',inputs:{A:val(speed),B:clone(correction)}}}),wait(.015)]};
  }
  return templateProgramV17(pattern,'simple',settings);
}

/** One finite, inspectable pick/place exercise for the dedicated foam field.
 * Joint commands are open loop, with settling waits for the default 60°/s arm.
 * Tool attachment still requires real contact; the program cannot teleport a cube. */
export function templateFoamTaskV17(kind='parallel'){
 const joint=(index,angle)=>node('asa_robot_joint_set',{ANGLE:val(Math.round(angle*100000)/100000)},{JOINT:String(index)});
 const move=(angles,seconds=2)=>[...angles.map((angle,index)=>joint(index+1,angle)),wait(seconds)];
 const active=value=>node('asa_robot_tool_active',{},{ACTIVE:value?'ON':'OFF'});
 const setup=[node('asa_robot_tool',{},{TOOL:'suction'}),active(false)];
 for(const item of foamTaskLayoutV17(kind))setup.push(...move(item.approach),...move(item.pickup,1.5),active(true),wait(.35),...move(item.approach,1.5),...move(item.aboveTarget),...move(item.release,1.5),active(false),wait(.4),...move(item.aboveTarget,1.5));
 return {version:1,setup,loop:[]};
}

export function templateArmProgramV15(robotOrKind='articulated') {
  const kind=typeof robotOrKind==='string'?robotOrKind:robotOrKind?.manipulator?.kind||robotOrKind?.kind;
  const rest=kind==='parallel'?[0,35,20,0]:[0,35,70,0];
  const joint=(index,angle)=>node('asa_robot_joint_set',{ANGLE:val(angle)},{JOINT:String(index)});
  const grip=amount=>node('asa_robot_gripper',{GRIPPER:val(amount)});
  return {version:1,setup:[...rest.map((angle,index)=>joint(index+1,angle)),grip(100),wait(1)],loop:[joint(1,-35),wait(1),grip(0),wait(.5),joint(1,35),wait(1),grip(100),wait(.5)]};
}

export function programBlockCountV14(workspace){let total=0;function visit(list){for(const n of list||[]){total++;visit(n.body);visit(n.elseBody);}}visit(workspace?.setup);visit(workspace?.loop);return total;}
export function resetProgramV14(state){contexts.delete(state);if(state?.sim)delete state.sim.programRuntime;}
export function sendBlockSerialV29(state,text){
  const ctx=contexts.get(state);
  if(!ctx?.rx||ctx.done||ctx.error)return false;
  const bytes=new TextEncoder().encode(text);
  if(ctx.rx.length+bytes.length>256)return false;
  ctx.rx.push(...bytes);return true;
}
export function clearBlockSerialV29(state){const ctx=contexts.get(state);if(ctx)ctx.serial.length=0;}
function initialContext(p){return {program:p,workspace:p.workspace,control:p.control,stack:[{list:p.workspace.setup,index:0,repeats:1}],phase:'setup',pins:{},pinModes:{},left:0,right:0,servoAngle:null,clock:0,wait:0,activeId:null,error:null,rx:[],serial:[],done:false,variables:{},randomSeed:0x61c88647,armTargets:null,armGripper:null,armTool:null,armToolActive:null};}
/** Fixed Uno wiring shared by block and source executors. Reading a comparator
 * DO with the ADC measures a digital voltage: it cannot reveal hidden optics.
 * QTR-1A has its own inverse-polarity AO model; QTR-3A stays a legacy ID. */
export function readProgramPinV17(state,p,{analog=false,pinModes={},pins={}}={}){
  let name=String(p);
  if(/^\d+$/.test(name)){
    const n=Number(name);
    if(n>=14&&n<=19)name='A'+(n-14);
    else if(analog&&n>=0&&n<=5)name='A'+n;
  }
  if(!digitalPins.has(name))throw Error('Неизвестный вывод '+name);
  const pullup=pinModes[name]==='INPUT_PULLUP';
  const m=/^A([0-2])$/.exec(name);
  if(m||(state.robot?.sensorLayoutV27&&sensorLinePinChannelV27(state.robot,name))){
    const i=Number(name.slice(1)),sensor=state.robot?.parts?.lineSensor,present=lineSensorAvailableV18(state,i);
    if(!lineSensorPoweredV18(state))return 0;
    if(!present)return pullup?(analog?1023:1):0;
    if(isAnalogLineSensorV19(sensor)){const reading=qtr1aReadingV18(state,i);return analog?reading.adc:reading.digital;}
    if(sensor!=='lineSensor-tcrt5000'&&sensor!=='lineSensor-qtr')throw Error('Электрическая модель датчика линии не поддерживается: '+sensor);
    const high=!!state.sim?.lineSignals?.[i];
    if(!analog)return high?1:0;
    return sensor==='lineSensor-tcrt5000'?(high?1023:0):Math.round((1-number(state.sim?.lineReflectance?.[i],0,1,1))*1023);
  }
  const raw=Object.prototype.hasOwnProperty.call(pins,name)?pins[name]:(pullup?255:0);
  return analog?Math.round(number(raw,0,255)*1023/255):(raw?1:0);
}
function readPin(ctx,state,p,analog=false){return readProgramPinV17(state,p,{analog,pinModes:ctx.pinModes,pins:ctx.pins});}
function evaluate(expr,ctx,state){
  if(!expr)return 0;const f=expr.fields||{},i=expr.inputs||{},get=name=>evaluate(i[name],ctx,state);
  const capability=PROGRAM_SENSOR_BLOCKS_V20[expr.type];if(capability)requireProgramSensorV20(programSensorCapabilitiesV20(state.robot),capability);
  switch(expr.type){
    case 'asa_number':return number(f.VALUE);
    case 'asa_text':return String(f.VALUE||'');
    case 'asa_level':return f.LEVEL==='HIGH'?1:0;
    case 'robot_boolean':return f.VALUE==='TRUE';
    case 'asa_pin':case 'asa_pwm_pin':case 'asa_analog_pin':return String(f.VALUE??'0');
    case 'asa_digital_read':return readPin(ctx,state,get('PIN'));
    case 'asa_analog_read':return readPin(ctx,state,get('PIN'),true);
    case 'robot_color':return readManipulatorInputV20(state,'color',f.CHANNEL);
    case 'robot_key_pressed':return !!readManipulatorInputV20(state,'keyboard',f.KEY);
    case 'robot_pointer_available':return !!readManipulatorInputV20(state,'pointerAvailable');
    case 'robot_pointer_x':return readManipulatorInputV20(state,'pointerX');
    case 'robot_pointer_y':return readManipulatorInputV20(state,'pointerY');
    case 'robot_distance':case 'asa_ultrasonic':{
      if(expr.type==='robot_distance'&&state.robot?.manipulator){
        if(f.CHANNEL&&f.CHANNEL!=='primary')throw Error('Для манипулятора выберите штатный дальномер.');
        return readManipulatorInputV20(state,'distance');
      }
      if(expr.type==='robot_distance'&&!state.robot?.sensorLayoutV27&&f.CHANNEL&&f.CHANNEL!=='primary'&&f.CHANNEL!=='range-front-1')throw Error('Выбранный дальномер не установлен.');
      if(state.robot?.sensorLayoutV27){
        const trig=expr.type==='asa_ultrasonic'?normalizeSensorPinV27(get('TRIG')):null;
        const signal=trig&&sensorRangePinChannelV27(state.robot,trig);
        const id=expr.type==='robot_distance'?(f.CHANNEL==='primary'?undefined:f.CHANNEL):signal?.part==='sensor-ping3'?signal.id:sensorRangePinChannelV27(state.robot,get('ECHO'),{echoOnly:true})?.id;
        const channel=sensorRangeChannelV27(state.robot,id);
        if(expr.type==='asa_ultrasonic'&&(!id||normalizeSensorPinV27(get('TRIG'))!==(channel.pins.signal??channel.pins.trig)))throw Error('Выберите выводы одного установленного дальномера.');
        if(!channel)throw Error('Выбранный дальномер отсутствует в сборке.');
        return sensorRangeReadingV27(state,channel.id).distanceCm;
      }
      if(expr.type==='asa_ultrasonic')requireProgramHardwareDistanceV20(programHardwareDistanceAvailableV20(state.robot));
      if(expr.type==='asa_ultrasonic'&&(String(get('TRIG'))!=='9'||(!/ping/i.test(state.robot?.parts?.sensor||'')&&String(get('ECHO'))!=='10')))throw Error('Дальномер стандартной схемы: TRIG D9, ECHO D10');
      if(state.circuit?.sensorConnected===false||!state.robot?.parts?.sensor)return 999;
      return Number.isFinite(state.sim?.distance)?Math.max(0,state.sim.distance*100):999;
    }
    case 'robot_reflectance':return simpleLineReadingV18(state,Math.round(number(f.INDEX,0,4))).reflection;
    case 'robot_line':return simpleLineReadingV18(state,Math.round(number(f.INDEX,0,4))).line;
    case 'robot_motor_angle':return readMotorTelemetryV19(state.sim?.motorTelemetry,f.MOTOR,'angleDeg');
    case 'robot_motor_turns':return readMotorTelemetryV19(state.sim?.motorTelemetry,f.MOTOR,'revolutions');
    case 'robot_motor_power':return readMotorTelemetryV19(state.sim?.motorTelemetry,f.MOTOR,'powerW');
    case 'asa_millis':return Math.round(ctx.clock*1000);
    case 'asa_math_add':return number(get('A'))+number(get('B'));
    case 'asa_math_minus':return number(get('A'))-number(get('B'));
    case 'asa_math_multiply':return number(get('A'))*number(get('B'));
    case 'asa_math_divide':{const divisor=number(get('B'));if(!divisor)throw Error('Деление на ноль');return number(get('A'))/divisor;}
    case 'asa_math_modulo':{const divisor=number(get('B'));if(!divisor)throw Error('Остаток от деления на ноль');return number(get('A'))%divisor;}
    case 'asa_var_get':return ctx.variables[String(f.NAME||'variable')]??0;
    case 'asa_random':{ctx.randomSeed=(Math.imul(ctx.randomSeed,1664525)+1013904223)>>>0;const low=Math.ceil(Math.min(get('MIN'),get('MAX'))),high=Math.floor(Math.max(get('MIN'),get('MAX')));return low+Math.floor(ctx.randomSeed/4294967296*(high-low+1));}
    case 'asa_map':{const a=number(get('FROM_LOW')),b=number(get('FROM_HIGH'));if(a===b)throw Error('Диапазон map не может быть нулевым');return number(get('TO_LOW'))+(number(get('VALUE'))-a)*(number(get('TO_HIGH'))-number(get('TO_LOW')))/(b-a);}
    case 'asa_constrain':return number(get('VALUE'),Math.min(get('MIN'),get('MAX')),Math.max(get('MIN'),get('MAX')));
    case 'asa_abs':return Math.abs(number(get('VALUE')));
    case 'asa_servo_read':if(String(get('PIN'))!=='3')throw Error('В этой сборке сервопривод подключён к D3');return ctx.servoAngle??state.robot.servoAngle??0;
    case 'asa_pulse_in':if(state.robot?.sensorLayoutV27){
      const ch=sensorRangePinChannelV27(state.robot,get('PIN'),{echoOnly:true});if(!ch)throw Error('К этому выводу не подключён эхо-сигнал дальномера.');
      const reading=sensorRangeReadingV27(state,ch.id);return get('LEVEL')&&reading.available?Math.round(reading.distanceCm*58):0;
    }requireProgramHardwareDistanceV20(programHardwareDistanceAvailableV20(state.robot));if(String(get('PIN'))!=='10')throw Error('В стандартной схеме импульс дальномера считывается с D10');return get('LEVEL')?Math.round((state.sim.distance||0)*5800):0;
    case 'asa_serial_available':return ctx.rx.length;
    case 'asa_serial_read':return ctx.rx.shift()??-1;
    case 'asa_temperature':throw Error('Датчик температуры не установлен в стандартной сборке');
    case 'asa_ir_read':throw Error('ИК-приёмник не установлен в стандартной сборке');
    case 'asa_compare_lt':return get('A')<get('B');
    case 'asa_compare_gt':return get('A')>get('B');
    case 'asa_compare_eq':return get('A')==get('B');
    case 'asa_logic_and':return !!get('A')&&!!get('B');
    case 'asa_logic_or':return !!get('A')||!!get('B');
    case 'asa_logic_not':return !get('VALUE');
    default:throw Error('Выражение не поддерживается: '+expr.type);
  }
}
function commandPin(n,ctx,state,key='PIN'){const p=String(evaluate(n.inputs?.[key],ctx,state));if(!digitalPins.has(p))throw Error('Неизвестный вывод '+p);return p;}
function pinsToWheels(ctx){const wheel=(pwm,a,b)=>{const va=!!ctx.pins[String(a)],vb=!!ctx.pins[String(b)],power=number(ctx.pins[String(pwm)],0,255)/255;return va===vb?0:(va?1:-1)*power;};ctx.left=wheel(5,4,7);ctx.right=wheel(6,8,12);}
function execute(n,ctx,state){const get=name=>evaluate(n.inputs?.[name],ctx,state);ctx.activeId=n.id;
  switch(n.type){
    case 'robot_motor':{const side=n.fields.MOTOR==='RIGHT'?'right':'left';ctx[side]=number(get('SPEED'),0,100)/100*(n.fields.DIRECTION==='BACKWARD'?-1:1);break;}
    case 'robot_motors':ctx.left=ctx.right=number(get('SPEED'),0,100)/100*(n.fields.DIRECTION==='BACKWARD'?-1:1);break;
    case 'robot_turn':{const speed=number(get('SPEED'),0,100)/100;ctx.left=n.fields.DIRECTION==='RIGHT'?speed:-speed;ctx.right=-ctx.left;break;}
    case 'robot_motor_stop':{const side=n.fields.MOTOR;if(side!=='RIGHT')ctx.left=0;if(side!=='LEFT')ctx.right=0;break;}
    case 'robot_wheels':ctx.left=number(get('LEFT'),-100,100)/100;ctx.right=number(get('RIGHT'),-100,100)/100;break;
    case 'robot_stop':ctx.left=ctx.right=0;break;
    case 'robot_servo':ctx.servoAngle=number(get('ANGLE'),0,180);break;
    case 'robot_pin_mode':ctx.pinModes[commandPin(n,ctx,state)]=['INPUT','INPUT_PULLUP'].includes(n.fields.MODE)?n.fields.MODE:'OUTPUT';break;
    case 'asa_digital_write':{const p=commandPin(n,ctx,state);if(ctx.pinModes[p]!=='OUTPUT')throw Error(`Вывод ${p}: сначала задайте режим OUTPUT`);ctx.pins[p]=get('LEVEL')?255:0;pinsToWheels(ctx);break;}
    case 'asa_analog_write':{const p=commandPin(n,ctx,state);if(!pwmPins.has(p))throw Error(`Вывод ${p} не поддерживает ШИМ`);if(ctx.pinModes[p]!=='OUTPUT')throw Error(`Вывод ${p}: сначала задайте режим OUTPUT`);ctx.pins[p]=Math.round(number(get('VALUE'),0,255));pinsToWheels(ctx);break;}
    case 'asa_servo_write':if(commandPin(n,ctx,state)!=='3')throw Error('Сервопривод стандартной схемы подключён к D3');ctx.servoAngle=number(get('ANGLE'),0,180);break;
    case 'asa_wait':ctx.wait=number(get('TIME'),0,6e8)/(n.fields.UNIT==='MILLISECONDS'?1000:n.fields.UNIT==='MICROSECONDS'?1e6:1);ctx.wait=Math.min(PROGRAM_LIMITS.waitSeconds,ctx.wait);break;
    case 'asa_repeat':{const repeats=Math.floor(number(get('COUNT'),0,PROGRAM_LIMITS.repeat));if(repeats&&n.body.length)ctx.stack.push({list:n.body,index:0,repeats});break;}
    case 'asa_forever':if(n.body.length)ctx.stack.push({list:n.body,index:0,repeats:Infinity});break;
    case 'asa_if':case 'asa_if_else':{const list=get('CONDITION')?n.body:n.elseBody;if(list.length)ctx.stack.push({list,index:0,repeats:1});break;}
    case 'asa_while':if(get('CONDITION'))ctx.stack.push({list:n.body,index:0,repeats:1,whileNode:n});break;
    case 'asa_for':{const name=String(n.fields.NAME||'i'),step=Math.abs(number(get('STEP')));if(!step)throw Error('Шаг цикла не может быть нулевым');ctx.variables[name]=number(get('FROM'));const direction=n.fields.DIRECTION==='DOWN'?-1:1;if((direction>0?ctx.variables[name]<=number(get('TO')):ctx.variables[name]>=number(get('TO'))))ctx.stack.push({list:n.body,index:0,repeats:1,forNode:n,variable:name,direction});break;}
    case 'asa_var_set':{const value=get('VALUE');ctx.variables[String(n.fields.NAME||'variable')]=typeof value==='string'?value.slice(0,1024):number(value);break;}
    case 'asa_var_change':{const key=String(n.fields.NAME||'variable');ctx.variables[key]=number(ctx.variables[key]||0)+number(get('VALUE'));break;}
    case 'asa_builtin_led':ctx.pinModes['13']='OUTPUT';ctx.pins['13']=get('LEVEL')?255:0;break;
    case 'asa_comment':break;
    case 'asa_robot_joint_set':{if(!state.robot.manipulator)throw Error('Выберите стационарный манипулятор');const index=Number(n.fields.JOINT),all=armJointLimitsV19(state.robot);if(!Number.isInteger(index)||index<1||index>all.length)throw Error('У этого манипулятора суставы от 1 до '+all.length);const joint=index-1,limits=all[joint];ctx.armTargets||=[...(state.robot.manipulator.targets||state.robot.manipulator.angles)];ctx.armTargets[joint]=number(get('ANGLE'),limits[0],limits[1]);break;}
    case 'asa_robot_gripper':if(!state.robot.manipulator)throw Error('Выберите стационарный манипулятор');ctx.armGripper=number(get('GRIPPER'),0,100)/100;break;
    case 'asa_robot_tool':if(!state.robot.manipulator)throw Error('Выберите стационарный манипулятор');ctx.armTool=['gripper','suction','pen'].includes(n.fields.TOOL)?n.fields.TOOL:'gripper';ctx.armToolActive=false;break;
    case 'asa_robot_tool_active':if(!state.robot.manipulator)throw Error('Выберите стационарный манипулятор');ctx.armToolActive=n.fields.ACTIVE==='ON';if((ctx.armTool||state.robot.manipulator.tool||'gripper')==='gripper')ctx.armGripper=ctx.armToolActive?0:1;break;
    case 'asa_serial_print':ctx.serial.push(String(get('TEXT')).slice(0,160));if(ctx.serial.length>40)ctx.serial.shift();break;
    default:throw Error('Для блока «'+(ASA_ALL_BLOCK_DEFINITIONS[n.type]?.message0?.replace(/%\d+/g,'')?.trim()||n.type)+'» нет подключённого модуля в этой сборке');
  }
}

export function stepProgramV14(state,dt=0) {
  const p=state?.program;if(!p?.workspace){if(contexts.has(state))resetProgramV14(state);return null;}
  let ctx=contexts.get(state);if(!ctx||ctx.workspace!==p.workspace||ctx.control!==p.control||state.sim.time<ctx.lastSimTime){try{const clean=normalizeProgramV14(p);ctx=initialContext({...p,workspace:clean.workspace});ctx.workspace=p.workspace;contexts.set(state,ctx);}catch(error){ctx={workspace:p.workspace,control:p.control,left:0,right:0,error:error.message,serial:[],clock:0,stack:[],lastSimTime:state.sim.time};contexts.set(state,ctx);}}
  ctx.lastSimTime=state.sim?.time||0;
  if(state.sim?.running&&!ctx.error){let remaining=number(dt,0,.25);ctx.clock+=remaining;let budget=PROGRAM_LIMITS.instructionsPerStep;
    try{
      while(budget-->0){
        if(ctx.wait>0){const used=Math.min(remaining,ctx.wait);ctx.wait-=used;remaining-=used;if(ctx.wait>1e-9||remaining<=1e-9)break;}
        if(!ctx.stack.length){ctx.phase='loop';if(!ctx.program.workspace.loop.length){ctx.left=ctx.right=0;ctx.done=true;break;}ctx.stack.push({list:ctx.program.workspace.loop,index:0,repeats:1});}
        const frame=ctx.stack.at(-1);
        if(frame.index>=frame.list.length){
          if(frame.whileNode){if(evaluate(frame.whileNode.inputs.CONDITION,ctx,state))frame.index=0;else ctx.stack.pop();}
          else if(frame.forNode){const n=frame.forNode,step=Math.abs(number(evaluate(n.inputs.STEP,ctx,state)));if(!step)throw Error('Шаг цикла не может быть нулевым');ctx.variables[frame.variable]+=step*frame.direction;const bound=number(evaluate(n.inputs.TO,ctx,state));if(frame.direction>0?ctx.variables[frame.variable]<=bound:ctx.variables[frame.variable]>=bound)frame.index=0;else ctx.stack.pop();}
          else if(--frame.repeats>0){frame.index=0;}else ctx.stack.pop();continue;}

        execute(frame.list[frame.index++],ctx,state);
      }
    }catch(error){ctx.error=error.message;ctx.left=ctx.right=0;}
  }
  const status=ctx.error?'Программа: '+ctx.error:ctx.done?'Программа завершена':ctx.wait>0?'Ожидание':p.control==='arduino'?'Выполняются команды Arduino':'Выполняются блоки';
  state.sim.programRuntime={activeId:ctx.activeId||null,status,error:ctx.error||null,clock:ctx.clock,serial:ctx.serial,pins:{...ctx.pins},variables:{...ctx.variables},waiting:Math.max(0,ctx.wait||0),done:!!ctx.done};
  return {left:state.sim.running&&!ctx.error?ctx.left:0,right:state.sim.running&&!ctx.error?ctx.right:0,servoAngle:state.sim.running&&!ctx.error?ctx.servoAngle:null,armTargets:state.sim.running&&!ctx.error?ctx.armTargets:null,armGripper:state.sim.running&&!ctx.error?ctx.armGripper:null,armTool:state.sim.running&&!ctx.error?ctx.armTool:null,armToolActive:state.sim.running&&!ctx.error?ctx.armToolActive:null,status,error:ctx.error||null,done:!!ctx.done};
}

function codeVariable(name,python=false){const text=String(name||'variable');if(python)return `_vars[${JSON.stringify(text)}]`;let hash=2166136261;for(const char of text){hash^=char.codePointAt(0);hash=Math.imul(hash,16777619);}return 'asa_'+text.replace(/[^a-zA-Z0-9_]/g,'_').slice(0,30)+'_'+(hash>>>0).toString(36);}
function codeExpression(expr,python=false,simple=false,spatial=false){if(!expr)return '0';const f=expr.fields||{},i=expr.inputs||{},get=k=>codeExpression(i[k],python,simple,spatial);
  switch(expr.type){
    case 'asa_number':return String(number(f.VALUE));
    case 'asa_text':return JSON.stringify(String(f.VALUE||''));
    case 'asa_level':return simple?(f.LEVEL==='HIGH'?(python?'True':'true'):(python?'False':'false')):(f.LEVEL==='HIGH'?'HIGH':'LOW');
    case 'robot_boolean':return f.VALUE==='TRUE'?(python?'True':'true'):(python?'False':'false');
    case 'asa_pin':case 'asa_pwm_pin':case 'asa_analog_pin':return /^A[0-5]$/.test(String(f.VALUE))||/^\d{1,2}$/.test(String(f.VALUE))?String(f.VALUE):'0';
    case 'asa_digital_read':return `digitalRead(${get('PIN')})`;
    case 'asa_analog_read':return `analogRead(${get('PIN')})`;
    case 'asa_ultrasonic':return !spatial?'distanceCm()':'distanceCm('+get('TRIG')+', '+get('ECHO')+')';
    case 'robot_color':{const channel=String(f.CHANNEL||'r').toLowerCase();if(!['r','g','b'].includes(channel))throw Error('Канал цвета: r, g или b');return 'sensors.color('+(python?JSON.stringify(channel):'ColorChannel::'+({r:'Red',g:'Green',b:'Blue'}[channel]))+')';}
    case 'robot_key_pressed':{const key=PROGRAM_KEYS_V20[programKeyIndexV20(f.KEY)];return python?'input.key_pressed('+JSON.stringify(key.name)+')':'input.keyPressed('+key.index+')';}
    case 'robot_pointer_available':return python?'input.pointer_available()':'input.pointerAvailable()';
    case 'robot_pointer_x':return python?'input.pointer_x()':'input.pointerX()';
    case 'robot_pointer_y':return python?'input.pointer_y()':'input.pointerY()';
    case 'robot_distance':return distanceProgramCodeV29(!spatial&&f.CHANNEL==='range-front-1'?undefined:f.CHANNEL,python);
    case 'robot_reflectance':return lineProgramCodeV29(f.INDEX??0,'reflection',python);
    case 'robot_line':return lineProgramCodeV29(f.INDEX??0,'line',python);
    case 'robot_motor_angle':case 'robot_motor_turns':case 'robot_motor_power':{const side=String(f.MOTOR||'').toLowerCase();if(!['left','right'].includes(side))throw Error('Выберите левый или правый мотор');const name={robot_motor_angle:['motor_angle','motorAngle'],robot_motor_turns:['motor_turns','motorTurns'],robot_motor_power:['motor_power','motorPower']}[expr.type];return 'sensors.'+name[python?0:1]+'('+(python?JSON.stringify(side):'Motor::'+side[0].toUpperCase()+side.slice(1))+')';}
    case 'asa_millis':return 'millis()';
    case 'asa_math_divide':return `(${python?'':'1.0 * '}${get('A')} / ${get('B')})`;
    case 'asa_math_add':case 'asa_math_minus':case 'asa_math_multiply':return `(${get('A')} ${{asa_math_add:'+',asa_math_minus:'-',asa_math_multiply:'*',asa_math_divide:'/'}[expr.type]} ${get('B')})`;
    case 'asa_math_modulo':return python?`math.fmod(${get('A')}, ${get('B')})`:`fmod(${get('A')}, ${get('B')})`;
    case 'asa_var_get':return codeVariable(f.NAME,python);
    case 'asa_random':return python?`random.randint(int(min(${get('MIN')}, ${get('MAX')})), int(max(${get('MIN')}, ${get('MAX')})))`:`random((long)min(${get('MIN')}, ${get('MAX')}), (long)max(${get('MIN')}, ${get('MAX')}) + 1)`;
    case 'asa_map':return `(${get('TO_LOW')} + (${get('VALUE')} - ${get('FROM_LOW')}) * (${get('TO_HIGH')} - ${get('TO_LOW')}) / (${get('FROM_HIGH')} - ${get('FROM_LOW')}))`;
    case 'asa_constrain':return python?`min(max(${get('VALUE')}, min(${get('MIN')}, ${get('MAX')})), max(${get('MIN')}, ${get('MAX')}))`:`constrain(${get('VALUE')}, min(${get('MIN')}, ${get('MAX')}), max(${get('MIN')}, ${get('MAX')}))`;
    case 'asa_abs':return `abs(${get('VALUE')})`;
    case 'asa_servo_read':return python?`servoRead(${get('PIN')})`:'robotServo.read()';
    case 'asa_pulse_in':return `pulseIn(${get('PIN')}, ${get('LEVEL')}, 30000)`;
    case 'asa_serial_available':return python?'serialAvailable()':'Serial.available()';
    case 'asa_serial_read':return python?'serialRead()':'Serial.read()';
    case 'asa_compare_lt':case 'asa_compare_gt':case 'asa_compare_eq':return `(${get('A')} ${{asa_compare_lt:'<',asa_compare_gt:'>',asa_compare_eq:'=='}[expr.type]} ${get('B')})`;
    case 'asa_logic_and':return `(${get('A')} ${python?'and':'&&'} ${get('B')})`;
    case 'asa_logic_or':return `(${get('A')} ${python?'or':'||'} ${get('B')})`;
    case 'asa_logic_not':return `(${python?'not ':'!'}${get('VALUE')})`;
    case 'asa_temperature':return `((analogRead(${get('PIN')}) * 5.0 / 1023.0 - 0.5) * 100.0)`;
    default:return python?`unsupportedModule(${JSON.stringify(expr.type)})`:`unsupportedModule_${expr.type}()`;
  }
}
function generatedBody(list,python=false,depth=1,simple=false,spatial=false){const space='  '.repeat(depth),ending=python?'':';';let result='';
  const emit=line=>{result+=space+line+'\n';};const nested=n=>generatedBody(n.body||[],python,depth+1,simple,spatial)||(python?space+'  pass\n':'');
  for(const n of list){const get=name=>codeExpression(n.inputs?.[name],python,simple,spatial);switch(n.type){
    case 'robot_motor':{const side=n.fields.MOTOR==='RIGHT'?'right':'left',direction=n.fields.DIRECTION==='BACKWARD'?'backward':'forward';emit('motors.set('+(python?JSON.stringify(side):'Motor::'+side[0].toUpperCase()+side.slice(1))+', '+(python?JSON.stringify(direction):'Direction::'+direction[0].toUpperCase()+direction.slice(1))+', '+get('SPEED')+')'+ending);break;}
    case 'robot_motors':{const direction=n.fields.DIRECTION==='BACKWARD'?'backward':'forward';emit('motors.set('+(python?'"all"':'Motor::All')+', '+(python?JSON.stringify(direction):'Direction::'+direction[0].toUpperCase()+direction.slice(1))+', '+get('SPEED')+')'+ending);break;}
    case 'robot_turn':{const direction=n.fields.DIRECTION==='RIGHT'?'right':'left';emit('motors.turn('+(python?JSON.stringify(direction):'Turn::'+direction[0].toUpperCase()+direction.slice(1))+', '+get('SPEED')+')'+ending);break;}
    case 'robot_motor_stop':{const side=n.fields.MOTOR==='LEFT'?'left':n.fields.MOTOR==='RIGHT'?'right':'all';emit('motors.stop('+(python?JSON.stringify(side):'Motor::'+side[0].toUpperCase()+side.slice(1))+')'+ending);break;}
    case 'robot_wheels':emit(`motors.wheels(${get('LEFT')}, ${get('RIGHT')})${ending}`);break;
    case 'robot_stop':emit(`motors.stop()${ending}`);break;
    case 'robot_servo':emit(`pusher.angle(${get('ANGLE')})${ending}`);break;
    case 'asa_servo_write':emit(`servoWrite(${get('PIN')}, ${get('ANGLE')})${ending}`);break;
    case 'robot_pin_mode':emit(`pinMode(${get('PIN')}, ${['INPUT','INPUT_PULLUP'].includes(n.fields.MODE)?n.fields.MODE:'OUTPUT'})${ending}`);break;
    case 'asa_builtin_led':emit(`pinMode(13, OUTPUT)${ending}`);emit(`digitalWrite(13, ${get('LEVEL')})${ending}`);break;
    case 'asa_digital_write':emit(`digitalWrite(${get('PIN')}, ${get('LEVEL')})${ending}`);break;
    case 'asa_analog_write':emit(`analogWrite(${get('PIN')}, ${get('VALUE')})${ending}`);break;
    case 'asa_serial_print':emit(`${python?'print':'Serial.println'}(${get('TEXT')})${ending}`);break;
    case 'asa_comment':for(const line of String(n.fields.TEXT||'').split(/[\n\r]/))emit((python?'# ':'// ')+line);break;
    case 'asa_var_set':emit(`${codeVariable(n.fields.NAME,python)} = ${get('VALUE')}${ending}`);break;
    case 'asa_var_change':emit(`${codeVariable(n.fields.NAME,python)} += ${get('VALUE')}${ending}`);break;
    case 'asa_wait':{const t=get('TIME');if(simple){const time=n.fields.UNIT==='MICROSECONDS'?'('+t+') / 1000000.0':n.fields.UNIT==='MILLISECONDS'?'('+t+') / 1000.0':t;emit('wait('+time+')'+ending);break;}if(n.fields.UNIT==='MICROSECONDS')emit(`delayMicroseconds(${t})${ending}`);else emit(`delay(${n.fields.UNIT==='MILLISECONDS'?t:`(${t}) * 1000`})${ending}`);break;}
    case 'asa_if':case 'asa_if_else':emit(`if ${python?get('CONDITION'):`(${get('CONDITION')})`}${python?':':' {'}`);result+=nested(n);if(!python)emit('}');if(n.elseBody?.length){emit(python?'else:':'else {');result+=generatedBody(n.elseBody,python,depth+1,simple,spatial);if(!python)emit('}');}break;
    case 'asa_repeat':emit(python?`for repeat_${depth} in range(max(0, min(1000, int(${get('COUNT')})))):`:`for (int repeat_${depth} = 0; repeat_${depth} < constrain((int)(${get('COUNT')}), 0, 1000); ++repeat_${depth}) {`);result+=nested(n);if(!python)emit('}');break;
    case 'asa_forever':emit(python?'while True:':'while (true) {');result+=nested(n);if(!python)emit('}');break;
    case 'asa_while':emit(python?`while ${get('CONDITION')}:`:`while (${get('CONDITION')}) {`);result+=nested(n);if(!python)emit('}');break;
    case 'asa_for':{const name=codeVariable(n.fields.NAME,python),down=n.fields.DIRECTION==='DOWN',operator=down?'>=':'<=',increment=down?'-=':'+=';if(python){emit(`${name} = ${get('FROM')}`);emit(`while ${name} ${operator} ${get('TO')}:`);result+=nested(n);result+=space+`  ${name} ${increment} abs(${get('STEP')})\n`;}else{emit(`for (${name} = ${get('FROM')}; ${name} ${operator} ${get('TO')}; ${name} ${increment} abs(${get('STEP')})) {`);result+=nested(n);emit('}');}break;}
    case 'asa_robot_joint_set':emit(`${python?'robot.joint':'armJoint'}(${Math.round(number(n.fields.JOINT,1,5,1))}, ${get('ANGLE')})${ending}`);break;
    case 'asa_robot_gripper':emit(`${python?'robot.gripper':'armGripper'}(${get('GRIPPER')})${ending}`);break;
    case 'asa_robot_tool':{const tool=['gripper','suction','pen'].includes(n.fields.TOOL)?n.fields.TOOL:'gripper';emit(python?'robot.tool('+JSON.stringify(tool)+')':'armTool(ArmTool::'+tool[0].toUpperCase()+tool.slice(1)+');');break;}
    case 'asa_robot_tool_active':emit(python?'robot.tool_active('+(n.fields.ACTIVE==='ON'?'True':'False')+')':'armToolActive('+(n.fields.ACTIVE==='ON'?'true':'false')+');');break;
    case 'asa_tone':emit(`tone(${get('PIN')}, ${get('FREQUENCY')})${ending}`);break;
    case 'asa_play_note':emit(`tone(${get('PIN')}, ${get('FREQUENCY')}, (${get('DURATION')}) * 1000)${ending}`);break;
    case 'asa_no_tone':emit(`noTone(${get('PIN')})${ending}`);break;
    default:emit(python?`raise RuntimeError(${JSON.stringify('Требуется подключение модуля для '+n.type)})`:`#error "Connect and implement module for ${n.type}"`);
  }}if(python&&list.length&&!result.split('\n').some(line=>line.trim()&&!line.trim().startsWith('#')))result+=space+'pass\n';return result;
}

export function generateProgramCodeV14(program,robot={},language='cpp',{runtimeOnly=false}={}) {
  const p=normalizeProgramV14(program),workspace=p.workspace||templateProgramV19(p.pattern,p.control,p),python=language==='python',simple=p.control==='simple',single=/ping/i.test(robot.parts?.sensor||''),arm=!!robot.manipulator;
  const vars=new Map(),types=new Set();let fifthJoint=false;function scan(value){if(!value||typeof value!=='object')return;if(value.type)types.add(value.type);if(value.type==='asa_robot_joint_set'&&Number(value.fields?.JOINT)===5)fifthJoint=true;if(['asa_var_get','asa_var_set','asa_var_change','asa_for'].includes(value.type)){const name=String(value.fields?.NAME||'variable');if(!vars.has(name))vars.set(name,value.inputs?.VALUE?.type==='asa_text'?'String':'double');}for(const [key,child]of Object.entries(value))if(key!=='scratch')scan(child);}scan(workspace);
  const usesArm=arm||['asa_robot_joint_set','asa_robot_gripper','asa_robot_tool','asa_robot_tool_active'].some(type=>types.has(type));
  const usesInputs=SIMPLE_INPUT_TYPES_V20.some(type=>types.has(type));
  const pythonExtra=[...(types.has('asa_pulse_in')?['pulseIn']:[]),...(types.has('asa_servo_read')?['servoRead']:[]),...(types.has('asa_serial_available')?['serialAvailable']:[]),...(types.has('asa_serial_read')?['serialRead']:[]),...(usesArm?['robot']:[])];
  if(python){
    const imports=simple?['motors','sensors','wait','millis',...(!usesArm?['pusher']:[]),...(usesArm?['robot']:[]),...(usesInputs?['input']:[]),...pythonExtra.filter(name=>['serialAvailable','serialRead'].includes(name))].join(', '):'pinMode, digitalWrite, analogWrite, digitalRead, analogRead, servoWrite, distanceCm, delay, delayMicroseconds, millis, INPUT, OUTPUT, INPUT_PULLUP, HIGH, LOW, A0, A1, A2, A3, A4, A5'+(pythonExtra.length?', '+pythonExtra.join(', '):'');
    return '# ASA Robotics Studio — Python, виртуальный API симулятора.\n# Программа выполняется в учебном интерпретаторе Studio; для Arduino Uno используйте C++.\nimport math\nimport random\nfrom collections import defaultdict\nfrom asa_robot import ('+imports+')\n'+([...types].some(t=>['asa_tone','asa_play_note','asa_no_tone'].includes(t))?'from asa_robot import tone, noTone\n':'')+'_vars = defaultdict(float)\n\ndef setup():\n'+(generatedBody(workspace.setup,true,1,simple,!!robot.sensorLayoutV27)||'  pass\n')+'\ndef loop():\n'+(generatedBody(workspace.loop,true,1,simple,!!robot.sensorLayoutV27)||'  pass\n')+'\nsetup()\nwhile True:\n  loop()\n';
  }
  if(simple&&(runtimeOnly||fifthJoint||usesInputs||(arm&&types.has('robot_distance'))||SIMPLE_MOTOR_SENSOR_TYPES_V19.some(type=>types.has(type)))){
    const declarations=[...vars].map(([name,type])=>`${type} ${codeVariable(name)} = ${type==='String'?'""':'0'};\n`).join('');
    const notice=fifthJoint?'// Сустав 5 — вращение кисти виртуального манипулятора; аппаратная распиновка не назначена.\n':'';
    const telemetryNotice=SIMPLE_MOTOR_SENSOR_TYPES_V19.some(type=>types.has(type))?'// Энкодер и расчётная мощность доступны из физической модели; для Arduino нужны реальные датчики.\n':'';
    return '// ASA Robotics Studio · C++ / API симулятора\n// Учебный код выполняется в Studio.\n'+telemetryNotice+notice+declarations+'\nvoid setup() {\n  Serial.begin(9600);\n'+generatedBody(workspace.setup,false,1,true,!!robot.sensorLayoutV27)+'}\nvoid loop() {\n'+generatedBody(workspace.loop,false,1,true,!!robot.sensorLayoutV27)+'}\n';
  }
  const usesServo=(simple&&!usesArm)||[...types].some(type=>type.includes('servo'));
  let header=`// ASA Robotics Studio · Arduino Uno R3${usesArm?' / учебный манипулятор':' / L298N'}\n`;
  if(!simple||usesArm)header+=usesArm?'// 4 Servo: D3, D5, D6, D9; захват D10. Это пример калибровки, не прошивка Dobot.\n// Проверьте нулевые положения, механические пределы и отдельное питание сервоприводов.\n':`// ENA D5, ENB D6, IN1 D4, IN2 D7, IN3 D8, IN4 D12.\n// Дальномер ${single?'PING: SIG D9':'HC-SR04: TRIG D9, ECHO D10'}; линия A0/A1; сервопривод D3.\n// Время движения и пороги необходимо калибровать на реальном роботе.\n`;
  if(types.has('asa_math_modulo'))header+='#include <math.h>\n';
  if(usesServo||usesArm)header+='#include <Servo.h>\n';
  if(usesServo)header+='Servo robotServo;\nvoid servoWrite(int pin, int angle) { if (!robotServo.attached()) robotServo.attach(pin); robotServo.write(constrain(angle, 0, 180)); }\n';
  if(usesArm)header+=`Servo armJoints[4];\nServo gripperServo;\nconst byte armPins[4] = {3, 5, 6, 9};\nconst int armOffsets[4] = {90, 0, 90, 90};\nconst int armMinimum[4] = {-90, 0, -60, -90};\nconst int armMaximum[4] = {90, 85, 85, 90};\nvoid armJoint(int index, int angle) {\n  if (index < 1 || index > 4) return;\n  int i = index - 1;\n  if (!armJoints[i].attached()) armJoints[i].attach(armPins[i]);\n  armJoints[i].write(constrain(constrain(angle, armMinimum[i], armMaximum[i]) + armOffsets[i], 0, 180));\n}\nvoid armGripper(int percent) {\n  if (!gripperServo.attached()) gripperServo.attach(10);\n  gripperServo.write(20 + constrain(percent, 0, 100) * 80 / 100);\n}\n`;
  for(const [name,type]of vars)header+=`${type} ${codeVariable(name)} = ${type==='String'?'""':'0'};\n`;
  if(simple&&!usesArm){
    const api=simpleCppSupportV16({robot,single,servo:usesServo,lineAnalog:isAnalogLineSensorV19(robot?.parts?.lineSensor),turn:types.has('robot_turn')});
    return header+'// Простое управление: направление и скорость каждого мотора.\n'+api.declarations+'\n// Алгоритм из блоков.\nvoid setup() {\n  Serial.begin(9600);\n  motors.begin(); sensors.begin();\n'+generatedBody(workspace.setup,false,1,true,!!robot.sensorLayoutV27)+'}\nvoid loop() {\n'+generatedBody(workspace.loop,false,1,true,!!robot.sensorLayoutV27)+'}\n\n'+api.implementation;
  }
  if(simple&&usesArm)header+='void wait(float seconds) { delay((unsigned long)(constrain(seconds, 0.0f, 600.0f) * 1000.0f)); }\n';
  if(usesArm){
    const initial=['suction','pen'].includes(robot.manipulator?.tool)?robot.manipulator.tool:'gripper';
    header+='enum class ArmTool { Gripper, Suction, Pen };\nArmTool activeTool = ArmTool::'+initial[0].toUpperCase()+initial.slice(1)+';\n';
    header+='// Учебная оснастка: драйвер насоса D11, сервоподъём пера D10 (углы 30/80).\n// Установите выбранный инструмент вручную и откалибруйте углы перед загрузкой.\n';
    header+='void armToolActive(bool active) {\n  if (activeTool == ArmTool::Gripper) armGripper(active ? 0 : 100);\n  else if (activeTool == ArmTool::Suction) { pinMode(11, OUTPUT); digitalWrite(11, active ? HIGH : LOW); }\n  else { if (!gripperServo.attached()) gripperServo.attach(10); gripperServo.write(active ? 30 : 80); }\n}\nvoid armTool(ArmTool tool) { armToolActive(false); activeTool = tool; armToolActive(false); }\n';
  }
  if(!usesArm)header+=`\nvoid wheels(int left, int right) {
  digitalWrite(4, left >= 0); digitalWrite(7, left < 0);
  digitalWrite(8, right >= 0); digitalWrite(12, right < 0);
  analogWrite(5, constrain(abs(left), 0, 100) * 255L / 100);
  analogWrite(6, constrain(abs(right), 0, 100) * 255L / 100);
}
${robot.sensorLayoutV27?spatialArduinoDistanceSupportV29(robot):`float distanceCm() {
  ${single?'pinMode(9, OUTPUT); ':''}digitalWrite(9, LOW); delayMicroseconds(2);
  digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
  ${single?'pinMode(9, INPUT);\n  ':''}unsigned long duration = pulseIn(${single?'9':'10'}, HIGH, 30000);
  return duration ? duration / 58.0f : 999.0f;
}`}
`;
  return header+`void setup() {\n  Serial.begin(9600);\n${simple&&!usesArm?'  const byte outputs[] = {3, 4, 5, 6, 7, 8, 9, 12};\n  for (byte pin : outputs) pinMode(pin, OUTPUT);\n  pinMode(10, INPUT); pinMode(A0, INPUT); pinMode(A1, INPUT);\n':''}${generatedBody(workspace.setup,false,1,simple,!!robot.sensorLayoutV27)}}\nvoid loop() {\n${generatedBody(workspace.loop,false,1,simple,!!robot.sensorLayoutV27)}}\n`;
}

export const PROGRAM_BLOCK_HELP = Object.freeze(Object.fromEntries(Object.entries(ASA_ALL_BLOCK_DEFINITIONS).map(([type,definition])=>[type,definition.tooltip])));
