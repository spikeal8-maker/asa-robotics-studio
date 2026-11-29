/* Bounded robotics adapter for ASA Lab block definitions. No eval, worker or network.
 * This is a logical pin/actuator executor, not an AVR or analogue-circuit emulator.
 * Public state is serializable; execution stacks live outside project documents. */
import {ASA_BLOCK_DEFINITIONS} from './program-definitions-v14.js';

export const ROBOT_PIN_MAP = Object.freeze({leftPwm:5,rightPwm:6,leftIn1:4,leftIn2:7,rightIn1:8,rightIn2:12,trig:9,echo:10,servo:3,line:['A0','A1','A2']});
export const PROGRAM_LIMITS = Object.freeze({nodes:256,depth:8,instructionsPerStep:128,waitSeconds:600,repeat:1000});
export const SIMPLE_BLOCK_TYPES = Object.freeze(['robot_wheels','robot_stop','robot_servo','asa_wait','asa_if_else','asa_repeat','asa_serial_print']);
export const ARDUINO_BLOCK_TYPES = Object.freeze(['robot_pin_mode','asa_digital_write','asa_analog_write','asa_servo_write','asa_wait','asa_if_else','asa_repeat','asa_serial_print']);
const statementTypes=new Set([...SIMPLE_BLOCK_TYPES,...ARDUINO_BLOCK_TYPES,'asa_if','asa_forever']);
const expressionTypes=new Set(['asa_number','asa_level','asa_text','asa_pin','asa_pwm_pin','asa_analog_pin','asa_digital_read','asa_analog_read','asa_ultrasonic','asa_millis','asa_compare_lt','asa_compare_gt','asa_compare_eq','asa_logic_and','asa_logic_or','asa_logic_not','robot_distance','robot_line']);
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
  throw Error('Этот блок не поддерживается: '+type);
}

function validateWorkspace(raw,control) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Неверный формат программы из блоков');
  let count=0;const seen=new Set();
  function clean(n,depth=0,expression=false){
    if(!n||typeof n!=='object'||Array.isArray(n)||++count>PROGRAM_LIMITS.nodes||depth>PROGRAM_LIMITS.depth)throw Error('Программа слишком сложная: до 256 блоков и 8 уровней');
    const type=String(n.type||'');if(!(expression?expressionTypes:statementTypes).has(type))throw Error('Неизвестный блок: '+type);
    if(control==='simple'&&['robot_pin_mode','asa_digital_write','asa_analog_write','asa_servo_write','asa_digital_read','asa_analog_read','asa_ultrasonic','asa_pin','asa_pwm_pin','asa_analog_pin'].includes(type))throw Error('Команды выводов доступны в режиме Arduino');
    if(control==='arduino'&&['robot_wheels','robot_stop','robot_servo','robot_distance','robot_line'].includes(type))throw Error('В режиме Arduino используйте команды выводов');
    const fields={};for(const [key,value]of Object.entries(n.fields||{})){if(!/^[A-Z_]{1,20}$/.test(key))continue;if(typeof value==='number'&&Number.isFinite(value))fields[key]=number(value);else if(typeof value==='string')fields[key]=value.slice(0,160);}
    const inputs={};for(const [key,value]of Object.entries(n.inputs||{})){if(!/^[A-Z_]{1,20}$/.test(key))continue;inputs[key]=clean(typeof value==='number'?val(value):value,depth+1,true);}
    const out={type,fields,inputs};
    if(!expression){let key=typeof n.id==='string'&&/^[\w-]{1,80}$/.test(n.id)?n.id:id();if(seen.has(key))key=id();seen.add(key);out.id=key;out.body=cleanList(n.body??[],depth+1);out.elseBody=cleanList(n.elseBody??[],depth+1);}
    return out;
  }
  function cleanList(list,depth){if(!Array.isArray(list))throw Error('Неверная последовательность блоков');return list.map(n=>clean(n,depth));}
  return {version:1,setup:cleanList(raw.setup||[],0),loop:cleanList(raw.loop||[],0)};
}

export function normalizeProgramV14(raw={}) {
  const control=raw.control==='arduino'?'arduino':'simple';
  if(typeof raw.cppCustom==='string'&&raw.cppCustom.length>1000000)throw Error('Прежний C++ превышает 1 000 000 символов; исходный файл не изменён');
  const workspaces={};for(const mode of ['simple','arduino'])if(raw.workspaces?.[mode])workspaces[mode]=validateWorkspace(raw.workspaces[mode],mode);
  return {mode:['cpp','python'].includes(raw.mode)?raw.mode:'blocks',control,speed:number(raw.speed,0,100,35),threshold:number(raw.threshold,5,150,20),turn:number(raw.turn,15,180,90),avoid:raw.avoid!==false,pattern:['avoid','straight','square','line'].includes(raw.pattern)?raw.pattern:'avoid',cppCustom:typeof raw.cppCustom==='string'?raw.cppCustom:null,workspace:raw.workspace==null?null:validateWorkspace(raw.workspace,control),workspaces};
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
    const lineRead=i=>arduino?{type:'asa_digital_read',inputs:{PIN:pin('A'+i)}}:{type:'robot_line',fields:{INDEX:i}};
    loop=[node('asa_if_else',{CONDITION:lineRead(0)},{},wheels(speed*.35,speed),[node('asa_if_else',{CONDITION:lineRead(1)},{},wheels(speed,speed*.35),wheels(speed,speed))]),wait(.02)];
  } else if(pattern==='empty')loop=[];
  else loop=[node('asa_if_else',{CONDITION:compare('asa_compare_lt',distance(control),val(threshold))},{},[...stop(),wait(.12),...wheels(speed,-speed),wait(.45)],wheels(speed,speed)),wait(.02)];
  return {version:1,setup,loop};
}

export function programBlockCountV14(workspace){let total=0;function visit(list){for(const n of list||[]){total++;visit(n.body);visit(n.elseBody);}}visit(workspace?.setup);visit(workspace?.loop);return total;}
export function resetProgramV14(state){contexts.delete(state);if(state?.sim)delete state.sim.programRuntime;}
function initialContext(p){return {program:p,workspace:p.workspace,control:p.control,stack:[{list:p.workspace.setup,index:0,repeats:1}],phase:'setup',pins:{},pinModes:{},left:0,right:0,servoAngle:null,clock:0,wait:0,activeId:null,error:null,serial:[],done:false};}
function readPin(ctx,state,p,analog=false){
  const name=String(p);if(!digitalPins.has(name))throw Error('Неизвестный вывод '+name);
  const pullup=ctx.pinModes[name]==='INPUT_PULLUP';
  const m=/^A([0-2])$/.exec(name);if(m){const i=Number(m[1]),present=state.robot?.parts?.lineSensor&&state.circuit?.lineSensorConnected!==false&&i<(state.robot?.lineSensorCount||2);if(!present)return pullup?(analog?1023:1):0;return analog?Math.round((1-number(state.sim?.lineReflectance?.[i],0,1,1))*1023):(state.sim?.lineSignals?.[i]?1:0);}
  const raw=Object.prototype.hasOwnProperty.call(ctx.pins,name)?ctx.pins[name]:(pullup?255:0);
  return analog?number(raw,0,1023):(raw?1:0);
}
function evaluate(expr,ctx,state){
  if(!expr)return 0;const f=expr.fields||{},i=expr.inputs||{},get=name=>evaluate(i[name],ctx,state);
  switch(expr.type){
    case 'asa_number':return number(f.VALUE);
    case 'asa_text':return String(f.VALUE||'');
    case 'asa_level':return f.LEVEL==='HIGH'?1:0;
    case 'asa_pin':case 'asa_pwm_pin':case 'asa_analog_pin':return String(f.VALUE??'0');
    case 'asa_digital_read':return readPin(ctx,state,get('PIN'));
    case 'asa_analog_read':return readPin(ctx,state,get('PIN'),true);
    case 'robot_distance':case 'asa_ultrasonic':{
      if(expr.type==='asa_ultrasonic'&&(String(get('TRIG'))!=='9'||(!/ping/i.test(state.robot?.parts?.sensor||'')&&String(get('ECHO'))!=='10')))throw Error('Дальномер стандартной схемы: TRIG D9, ECHO D10');
      if(state.circuit?.sensorConnected===false||!state.robot?.parts?.sensor)return 999;
      return Number.isFinite(state.sim?.distance)?Math.max(0,state.sim.distance*100):999;
    }
    case 'robot_line':return !!state.sim?.lineSignals?.[Math.round(number(f.INDEX,0,2))];
    case 'asa_millis':return Math.round(ctx.clock*1000);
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
    case 'asa_serial_print':ctx.serial.push(String(get('TEXT')).slice(0,160));if(ctx.serial.length>40)ctx.serial.shift();break;
    default:throw Error('Блок не выполняется: '+n.type);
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
        if(frame.index>=frame.list.length){if(--frame.repeats>0){frame.index=0;}else ctx.stack.pop();continue;}
        execute(frame.list[frame.index++],ctx,state);
      }
    }catch(error){ctx.error=error.message;ctx.left=ctx.right=0;}
  }
  const status=ctx.error?'Программа: '+ctx.error:ctx.done?'Программа завершена':ctx.wait>0?'Ожидание':p.control==='arduino'?'Выполняются команды Arduino':'Выполняются блоки';
  state.sim.programRuntime={activeId:ctx.activeId||null,status,error:ctx.error||null,clock:ctx.clock,serial:ctx.serial,pins:{...ctx.pins},waiting:Math.max(0,ctx.wait||0),done:!!ctx.done};
  return {left:state.sim.running&&!ctx.error?ctx.left:0,right:state.sim.running&&!ctx.error?ctx.right:0,servoAngle:state.sim.running&&!ctx.error?ctx.servoAngle:null,status,error:ctx.error||null,done:!!ctx.done};
}

function codeExpression(expr,python=false){if(!expr)return '0';const f=expr.fields||{},i=expr.inputs||{},get=k=>codeExpression(i[k],python);
  switch(expr.type){
    case 'asa_number':return String(number(f.VALUE));
    case 'asa_text':return JSON.stringify(String(f.VALUE||''));
    case 'asa_level':return f.LEVEL==='HIGH'?'HIGH':'LOW';
    case 'asa_pin':case 'asa_pwm_pin':case 'asa_analog_pin':return /^A[0-5]$/.test(String(f.VALUE))||/^\d{1,2}$/.test(String(f.VALUE))?String(f.VALUE):'0';
    case 'asa_digital_read':return `digitalRead(${get('PIN')})`;
    case 'asa_analog_read':return `analogRead(${get('PIN')})`;
    case 'asa_ultrasonic':case 'robot_distance':return 'distanceCm()';
    case 'robot_line':return `digitalRead(A${Math.round(number(f.INDEX,0,2))})`;
    case 'asa_millis':return 'millis()';
    case 'asa_compare_lt':case 'asa_compare_gt':case 'asa_compare_eq':return `(${get('A')} ${{asa_compare_lt:'<',asa_compare_gt:'>',asa_compare_eq:'=='}[expr.type]} ${get('B')})`;
    case 'asa_logic_and':return `(${get('A')} ${python?'and':'&&'} ${get('B')})`;
    case 'asa_logic_or':return `(${get('A')} ${python?'or':'||'} ${get('B')})`;
    case 'asa_logic_not':return `(${python?'not ':'!'}${get('VALUE')})`;
    default:return '0';
  }
}
function generatedBody(list,python=false,depth=1){const space='  '.repeat(depth),ending=python?'':';';let result='';
  const emit=line=>{result+=space+line+'\n';};
  for(const n of list){const get=name=>codeExpression(n.inputs?.[name],python);switch(n.type){
    case 'robot_wheels':emit(`wheels(${get('LEFT')}, ${get('RIGHT')})${ending}`);break;
    case 'robot_stop':emit(`wheels(0, 0)${ending}`);break;
    case 'robot_servo':case 'asa_servo_write':emit(`servoWrite(${n.type==='robot_servo'?'3':get('PIN')}, ${get('ANGLE')})${ending}`);break;
    case 'robot_pin_mode':emit(`pinMode(${get('PIN')}, ${['INPUT','INPUT_PULLUP'].includes(n.fields.MODE)?n.fields.MODE:'OUTPUT'})${ending}`);break;
    case 'asa_digital_write':emit(`digitalWrite(${get('PIN')}, ${get('LEVEL')})${ending}`);break;
    case 'asa_analog_write':emit(`analogWrite(${get('PIN')}, ${get('VALUE')})${ending}`);break;
    case 'asa_serial_print':emit(`${python?'print':'Serial.println'}(${get('TEXT')})${ending}`);break;
    case 'asa_wait':{const t=get('TIME');if(n.fields.UNIT==='MICROSECONDS')emit(`delayMicroseconds(${t})${ending}`);else emit(`delay(${n.fields.UNIT==='MILLISECONDS'?t:`(${t}) * 1000`})${ending}`);break;}
    case 'asa_if':case 'asa_if_else':emit(`if ${python?get('CONDITION'):`(${get('CONDITION')})`}${python?':':' {'}`);result+=generatedBody(n.body,python,depth+1)||(python?space+'  pass\n':'');if(!python)emit('}');if(n.elseBody?.length){emit(python?'else:':'else {');result+=generatedBody(n.elseBody,python,depth+1);if(!python)emit('}');}break;
    case 'asa_repeat':emit(python?`for repeat_${depth} in range(int(${get('COUNT')})):`:`for (int repeat_${depth} = 0; repeat_${depth} < (int)(${get('COUNT')}); ++repeat_${depth}) {`);result+=generatedBody(n.body,python,depth+1)||(python?space+'  pass\n':'');if(!python)emit('}');break;
    case 'asa_forever':emit(python?'while True:':'while (true) {');result+=generatedBody(n.body,python,depth+1)||(python?space+'  pass\n':'');if(!python)emit('}');break;
  }}return result;
}

export function generateProgramCodeV14(program,robot={},language='cpp') {
  const p=normalizeProgramV14(program),workspace=p.workspace||templateProgramV14(p.pattern,p.control,p),python=language==='python';
  const single=/ping/i.test(robot.parts?.sensor||'');
  if(python)return `# ASA Robotics Studio — Python, виртуальный API симулятора.\n# Arduino Uno R3: для загрузки используйте вкладку C++.\n# Здесь показана программа блоков; Python не исполняется микроконтроллером Uno.\nfrom asa_robot import (pinMode, digitalWrite, analogWrite, digitalRead, analogRead,\n                      wheels, servoWrite, distanceCm, delay, delayMicroseconds, millis,\n                      INPUT, OUTPUT, INPUT_PULLUP, HIGH, LOW, A0, A1, A2, A3, A4, A5)\n\ndef setup():\n${generatedBody(workspace.setup,true)||'  pass\n'}\ndef loop():\n${generatedBody(workspace.loop,true)||'  pass\n'}\nsetup()\nwhile True:\n  loop()\n`;
  const usesServo=JSON.stringify(workspace).includes('servo'),simple=p.control==='simple';
  return `// ASA Robotics Studio · Arduino Uno R3 / L298N\n// ENA D5, ENB D6, IN1 D4, IN2 D7, IN3 D8, IN4 D12.\n// Дальномер ${single?'PING: SIG D9':'HC-SR04: TRIG D9, ECHO D10'}; линия A0/A1; сервопривод D3.\n// Время движения и пороги необходимо калибровать на реальном роботе.\n${usesServo?'#include <Servo.h>\nServo robotServo;\nvoid servoWrite(int pin, int angle) { if (!robotServo.attached()) robotServo.attach(pin); robotServo.write(constrain(angle, 0, 180)); }\n':''}
void wheels(int left, int right) {
  digitalWrite(4, left >= 0); digitalWrite(7, left < 0);
  digitalWrite(8, right >= 0); digitalWrite(12, right < 0);
  analogWrite(5, constrain(abs(left), 0, 100) * 255L / 100);
  analogWrite(6, constrain(abs(right), 0, 100) * 255L / 100);
}
float distanceCm() {
  ${single?'pinMode(9, OUTPUT); ':''}digitalWrite(9, LOW); delayMicroseconds(2);
  digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
  ${single?'pinMode(9, INPUT);\n  ':''}unsigned long duration = pulseIn(${single?'9':'10'}, HIGH, 30000);
  return duration ? duration / 58.0f : 999.0f;
}
void setup() {
  Serial.begin(9600);
${simple?'  const byte outputs[] = {3, 4, 5, 6, 7, 8, 9, 12};\n  for (byte pin : outputs) pinMode(pin, OUTPUT);\n  pinMode(10, INPUT); pinMode(A0, INPUT); pinMode(A1, INPUT);\n':''}${generatedBody(workspace.setup)}}
void loop() {
${generatedBody(workspace.loop)}}
`;
}

export const PROGRAM_BLOCK_HELP = Object.freeze(Object.fromEntries(Object.entries(ASA_BLOCK_DEFINITIONS).map(([type,definition])=>[type,definition.tooltip])));
