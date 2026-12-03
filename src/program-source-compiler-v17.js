/** Checked source adapters into the ASA Lab bounded Arduino interpreter.
 * This is a documented educational subset, with no eval or access to the DOM.
 * The source algorithm is authoritative. Exact generated hardware support is
 * recognized as the fixed Studio host API; edited support fails closed. */
import {generateProgramCodeV14,templateArmProgramV15,templateProgramV17,createProgramBlockV14} from './program-runtime-v14.js';
import {PROGRAM_KEYS_V20,programSensorCapabilitiesV20,requireProgramSensorV20,programHardwareDistanceAvailableV20,requireProgramHardwareDistanceV20} from './manipulator-inputs-v20.js';
import {analyseArduinoProgramSyntax} from './asa-runtime-v17/arduino-program-runtime.js';
import {RANGE_PROGRAM_CHANNELS_V29,LINE_PROGRAM_CHANNELS_V29,RANGE_PROGRAM_ARGUMENTS_V29,LINE_PROGRAM_ARGUMENTS_V29,spatialArduinoDistanceSupportV29} from './sensor-program-v29.js';
import {simpleCppSupportV16} from './program-simple-code-v16.js';
import {getSensorLayoutV27,sensorLayoutKeyV27} from './sensor-layout-v27.js';

export const SOURCE_LIMITS_V17=Object.freeze({characters:100000,tokens:18000,nesting:48,continuousStatements:512,statementsPerAdvance:16384});
const knownCalls=Object.freeze({
 'sensors.color':'_asaColor','input.keyPressed':'_asaKeyPressed','input.key_pressed':'_asaKeyPressed',
 'input.pointerX':'_asaPointerX','input.pointer_x':'_asaPointerX','input.pointerY':'_asaPointerY','input.pointer_y':'_asaPointerY',
  'input.pointerAvailable':'_asaPointerAvailable','input.pointer_available':'_asaPointerAvailable',
 'motors.set':'_asaMotor','motors.turn':'_asaTurn','motors.stop':'_asaStop','motors.wheels':'_asaWheels',
 'motors.begin':'_asaBegin','sensors.begin':'_asaSensorsBegin',
 'sensors.distanceCm':'_asaDistance','sensors.distance_cm':'_asaDistance',
 'sensors.reflection':'_asaReflection','sensors.line':'_asaLine',
 'sensors.motorAngle':'_asaMotorAngle','sensors.motor_angle':'_asaMotorAngle',
 'sensors.motorTurns':'_asaMotorTurns','sensors.motor_turns':'_asaMotorTurns',
 'sensors.motorPower':'_asaMotorPower','sensors.motor_power':'_asaMotorPower',
 'pusher.angle':'_asaServo',servoWrite:'_asaServo',servoRead:'_asaServoRead',
 'robotServo.read':'_asaServoRead',distanceCm:'_asaDistance',wheels:'_asaWheels',
 armJoint:'_asaJoint','robot.joint':'_asaJoint',armGripper:'_asaGripper','robot.gripper':'_asaGripper',
 armTool:'_asaTool','robot.tool':'_asaTool',armToolActive:'_asaToolActive','robot.tool_active':'_asaToolActive',
 wait:'_asaWait',pulseIn:'_asaPulse',fmod:'_asaFmod','math.fmod':'_asaFmod',
});
const enums=Object.freeze({
 'ColorChannel::Red':'0','ColorChannel::Green':'1','ColorChannel::Blue':'2',
 ...Object.fromEntries(PROGRAM_KEYS_V20.map(key=>['Key::'+(key.code.startsWith('Key')?key.code.slice(3):key.code.startsWith('Arrow')?key.code.slice(5):key.code),String(key.index)])),
 'Motor::Left':'0','Motor::Right':'1','Motor::All':'2','Direction::Forward':'0','Direction::Backward':'1',
 'Turn::Left':'0','Turn::Right':'1',
 'LineSensor::Left':'0','LineSensor::Right':'1','LineSensor::Third':'2',
 ...Object.fromEntries(LINE_PROGRAM_CHANNELS_V29.map(c=>['LineSensor::'+c.cpp,String(c.index)])),
 ...Object.fromEntries(RANGE_PROGRAM_CHANNELS_V29.map(c=>['RangeSensor::'+c.cpp,String(c.index)])),
 'RangeSensor::Primary':'8',
 'ArmTool::Gripper':'0','ArmTool::Suction':'1','ArmTool::Pen':'2',
});
const enumArguments=Object.freeze({
 _asaColor:[{r:0,g:1,b:2,red:0,green:1,blue:2}],
 _asaKeyPressed:[Object.fromEntries(PROGRAM_KEYS_V20.flatMap(key=>[[key.name,key.index],[key.code,key.index],[key.label,key.index]]))],
 _asaMotor:[{left:0,right:1,all:2},{forward:0,backward:1}],
 _asaTurn:[{left:0,right:1}],
 _asaStop:[{left:0,right:1,all:2}],
 _asaMotorAngle:[{left:0,right:1}],_asaMotorTurns:[{left:0,right:1}],_asaMotorPower:[{left:0,right:1}],
 _asaDistance:[RANGE_PROGRAM_ARGUMENTS_V29],_asaReflection:[LINE_PROGRAM_ARGUMENTS_V29],_asaLine:[LINE_PROGRAM_ARGUMENTS_V29],
 _asaTool:[{gripper:0,suction:1,pen:2}],
});
const reservedBindings=new Set(['motors','sensors','robot','input','pusher','math','random','Serial','robotServo','wait','print','range','int','float','True','False','None','true','false','and','or','not','if','elif','else','for','while','def','return','pass','break','continue','in','is','lambda','class','global','nonlocal','yield','await','async',...Object.keys(knownCalls).filter(name=>!name.includes('.'))]);
const lineAt=(source,offset)=>1+(source.slice(0,Math.max(0,offset)).match(/\n/g)?.length||0);
function fail(message,line,start){const error=new SyntaxError((line?'Строка '+line+': ':'')+message);if(line)error.line=line;if(Number.isFinite(start))error.start=start;throw error;}
function quotedEnd(source,start){const quote=source[start];for(let i=start+1;i<source.length;i++){if(source[i]==='\\')i++;else if(source[i]===quote)return i+1;else if(source[i]==='\n'||source[i]==='\r')fail('Не закрыта строка',lineAt(source,start),start);}fail('Не закрыта строка',lineAt(source,start),start);}
function stripComments(source,python=false){
 let out='',i=0;
 while(i<source.length){const c=source[i];
  if(c==='"'||c==="'"){const end=quotedEnd(source,i);out+=source.slice(i,end);i=end;continue;}
  if(python&&c==='#'||!python&&source.slice(i,i+2)==='//'){const end=source.indexOf('\n',i);if(end<0)break;out+=' '.repeat(end-i);i=end;continue;}
  if(!python&&source.slice(i,i+2)==='/*'){const end=source.indexOf('*/',i+2);if(end<0)fail('Не закрыт комментарий',lineAt(source,i),i);out+=source.slice(i,end+2).replace(/[^\n]/g,' ');i=end+2;continue;}
  out+=c;i++;
 }
 return out;
}
function tokens(source){
 const out=[];let i=0;
 while(i<source.length){if(/\s/.test(source[i])){i++;continue;}
  const start=i,c=source[i];
  if(c==='"'||c==="'"){i=quotedEnd(source,i);out.push({kind:'string',text:source.slice(start,i),start,end:i});continue;}
  const match=/^(?:0[xX][0-9a-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)[fFlLuU]*/.exec(source.slice(i));
  if(match){i+=match[0].length;out.push({kind:'number',text:match[0],start,end:i});continue;}
  const word=/^[A-Za-z_]\w*(?:(?:\.|::)[A-Za-z_]\w*)*/.exec(source.slice(i));
  if(word){i+=word[0].length;out.push({kind:'word',text:word[0],start,end:i});continue;}
  const op=/^(?:==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|%=|\/\/|\*\*|<<|>>|->)/.exec(source.slice(i));
  i+=op?op[0].length:1;out.push({kind:'op',text:op?op[0]:c,start,end:i});
 }
 if(out.length>SOURCE_LIMITS_V17.tokens)fail('Программа слишком велика: предел '+SOURCE_LIMITS_V17.tokens+' элементов');
 return out;
}
function canonical(source){return tokens(stripComments(source)).map(t=>t.text).join(' ');}
function topUnits(source){
 const ts=tokens(source),out=[],open=[];let start=0,braces=0,parens=0,brackets=0;
 for(let i=0;i<ts.length;i++){
  const t=ts[i].text;if(t==='{')braces++;if(t==='}')braces--;if(t==='(')parens++;if(t===')')parens--;if(t==='[')brackets++;if(t===']')brackets--;
  if(['{','(','['].includes(t))open.push(ts[i]);
  if(['}',')',']'].includes(t)){const expected={'}':'{',')':'(',']':'['}[t];if(open.at(-1)?.text!==expected)fail('Лишняя или неверная закрывающая скобка «'+t+'»',lineAt(source,ts[i].start),ts[i].start);open.pop();}
  if(Math.max(braces,parens,brackets)>SOURCE_LIMITS_V17.nesting)fail('Превышена вложенность исходного кода',lineAt(source,ts[i].start),ts[i].start);
  if(braces<0||parens<0||brackets<0)fail('Лишняя закрывающая скобка',lineAt(source,ts[i].start),ts[i].start);
  if(!braces&&!parens&&!brackets&&(t===';'||t==='}'&&ts[i+1]?.text!==';')){
   out.push({text:source.slice(start,ts[i].end),start,end:ts[i].end});start=ts[i].end;
  }
 }
 if(braces||parens||brackets)fail('Не закрыта скобка «'+open.at(-1)?.text+'»',lineAt(source,open.at(-1)?.start||0),open.at(-1)?.start);
 if(source.slice(start).trim())out.push({text:source.slice(start),start,end:source.length});
 return out;
}
const supportNames=/\b(?:AsaMotors|AsaSensors|AsaPusher|Motor|Direction|Turn|LineSensor|RangeSensor|ArmTool|Servo|armPins|armOffsets|armMinimum|armMaximum|activeTool)\b/;
const helperDefinition=/\b(?:void|float|int|bool)\s+(?:servoWrite|armJoint|armGripper|armTool|armToolActive|wait|wheels|distanceCm|AsaMotors::\w+|AsaSensors::\w+|AsaPusher::\w+)\s*\(/;
const supportCache=new Map();
function supportUnits(robot={}){
 const sensor=robot.parts?.sensor||'sensor-hcsr04',kind=robot.manipulator?.kind||'mobile',tool=robot.manipulator?.tool||'gripper',lineSensor=robot.parts?.lineSensor||'lineSensor-tcrt5000',lineSensorCount=robot.lineSensorCount||2,key=JSON.stringify([sensor,kind,tool,lineSensor,lineSensorCount,sensorLayoutKeyV27(robot)]);
 if(supportCache.has(key))return supportCache.get(key);
 const allowed=new Set();
 // Both known helper forms remain valid when a saved draft changes sensor.
 for(const control of ['simple','arduino'])for(const lineId of new Set([lineSensor,'lineSensor-tcrt5000','lineSensor-qtr1a','lineSensor-tcrt5000-analog']))for(const withTurn of control==='simple'&&kind==='mobile'?[false,true]:[false]){
  const fixture={parts:{sensor,lineSensor:lineId},lineSensorCount,...(kind!=='mobile'?{manipulator:{kind,tool}}:{})};
  const workspace=kind==='mobile'?templateProgramV17('straight',control):templateArmProgramV15(fixture);
  if(kind==='mobile')workspace.setup.push(createProgramBlockV14(control==='simple'?'robot_servo':'asa_servo_write',control));
  if(withTurn)workspace.setup.push(createProgramBlockV14('robot_turn','simple'));
  const generated=stripComments(generateProgramCodeV14({control,workspace},fixture,'cpp')).replace(/^\s*#include\s*<[^>]+>\s*$/gm,'');
  for(const unit of topUnits(generated))if(!/\bvoid\s+(?:setup|loop)\s*\(/.test(unit.text))allowed.add(canonical(unit.text));
 }
 if(robot.sensorLayoutV27!==undefined&&!robot.manipulator){
  for(const lineId of new Set([lineSensor,'lineSensor-tcrt5000','lineSensor-qtr1a','lineSensor-tcrt5000-analog']))for(const turn of [false,true]){
   const fixture={...robot,parts:{...robot.parts,lineSensor:lineId}};if(!getSensorLayoutV27(fixture).valid)continue;
   const api=simpleCppSupportV16({single:sensor==='sensor-ping3',servo:true,lineAnalog:lineId!=='lineSensor-tcrt5000',turn,robot:fixture});
   for(const unit of topUnits(stripComments(api.declarations+'\n'+api.implementation+'\n'+spatialArduinoDistanceSupportV29(fixture))))allowed.add(canonical(unit.text));
  }
 }
 if(supportCache.size>=32)supportCache.delete(supportCache.keys().next().value);supportCache.set(key,allowed);return allowed;
}
function removeSupport(source,robot){
 let clean=stripComments(source);
 clean=clean.replace(/^[ \t]*#[^\n]*$/gm,(line,offset)=>{
  if(!/^[ \t]*#include\s*<(?:Servo\.h|math\.h)>[ \t]*$/.test(line))fail('Этот препроцессор или заголовок не поддерживается: '+line.trim(),lineAt(source,offset),offset);
  return ' '.repeat(line.length);
 });
 const allowed=supportUnits(robot);let out='',hasEntry=false,initialTool=null;
 for(const unit of topUnits(clean)){
  const head=unit.text.trim(),position=unit.start+unit.text.search(/\S/),unitLine=lineAt(source,position);
  if(!head)continue;
  const tool=/^ArmTool\s+activeTool\s*=\s*ArmTool::(Gripper|Suction|Pen)\s*;$/.exec(head);
  if(tool){if(initialTool!==null)fail('activeTool объявлен повторно');initialTool=tool[1];out+=unit.text.replace(/[^\n]/g,' ');continue;}
  if(allowed.has(canonical(unit.text))){out+=unit.text.replace(/[^\n]/g,' ');continue;}
  const fn=/^void\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*\{/.exec(head);
  if(fn&&!['servoWrite','armJoint','armGripper','armTool','armToolActive','wait','wheels','distanceCm'].includes(fn[1])){
   if(/^void\s+(?:setup|loop)\s*\(/.test(head))hasEntry=true;
  }else if(helperDefinition.test(unit.text)||supportNames.test(unit.text)){
   fail('Изменён или не поддерживается служебный C++ адаптер. Редактируйте алгоритм setup()/loop(); нестандартную библиотеку нужно подключать отдельно.',unitLine,position);
  }else if(!/^(?:const\s+)?(?:unsigned\s+(?:long|int)|int|long|float|double|bool|boolean|byte)\s+[A-Za-z_]\w*\s*(?:=[\s\S]+)?;$/.test(head)){
   fail('Не поддерживается верхнеуровневая конструкция C++. Допустимы числовые переменные и функции void setup()/loop()/помощники.',unitLine,position);
  }
  out+=unit.text;
 }
 if(!hasEntry)fail('Добавьте void setup() или void loop() для запуска C++');
 if(initialTool!==null){
  let initialized=false;
  out=topUnits(out).map(unit=>{
   const match=/^(\s*void\s+setup\s*\([^)]*\)\s*\{)/.exec(unit.text);
   if(!match)return unit.text;
   initialized=true;return match[0]+'armTool(ArmTool::'+initialTool+');'+unit.text.slice(match[0].length);
  }).join('');
  if(!initialized)out+=' void setup(){armTool(ArmTool::'+initialTool+');}';
 }
 return out;
}
function stringValue(text){
 let out='';
 for(let i=1;i<text.length-1;i++){
  let c=text[i];if(c!=='\\'){out+=c;continue;}
  c=text[++i];const simple={'\\':'\\','"':'"',"'":"'",n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v',a:'\x07'};
  if(Object.hasOwn(simple,c)){out+=simple[c];continue;}
  if(c==='x'||c==='u'||c==='U'){
   const length=c==='x'?2:c==='u'?4:8,digits=text.slice(i+1,i+1+length);
   if(digits.length!==length||!/^[0-9a-fA-F]+$/.test(digits)||parseInt(digits,16)>0x10ffff)fail('Некорректная Unicode escape-последовательность');
   out+=String.fromCodePoint(parseInt(digits,16));i+=length;continue;
  }
  if(/[0-7]/.test(c)){let digits=c;while(digits.length<3&&/[0-7]/.test(text[i+1]||'')&&i+1<text.length-1)digits+=text[++i];out+=String.fromCodePoint(parseInt(digits,8));continue;}
  fail('Не поддерживается escape-последовательность \\' + c);
 }
 return out;
}
function renderCall(name,args,python=false,callSpace=''){
 const argumentCount=args.filter(value=>value.trim()).length;
 if(name==='distanceCm'&&argumentCount!==0&&argumentCount!==2)fail('distanceCm принимает либо 0 аргументов, либо TRIG и ECHO/SIG.');
 const mapped=(name==='distanceCm'&&argumentCount===2?'_asaDistancePins':null)||(python?{min:'_asaMinimum',max:'_asaMaximum',abs:'_asaAbsolute'}[name]:null)||knownCalls[name]||({print:'Serial.println',serialAvailable:'Serial.available',serialRead:'Serial.read'}[name])||name;
 const values=args.map((arg,i)=>{
  const table=enumArguments[mapped]?.[i];
  if(table&&/^["']/.test(arg.trim())){const trimmed=arg.trim(),value=stringValue(trimmed);if(!Object.hasOwn(table,value))fail('Неверный аргумент '+name+': '+value);const start=arg.indexOf(trimmed);return arg.slice(0,start)+String(table[value])+arg.slice(start+trimmed.length);}
  return arg;
 });
 if(name==='robotServo.read'){if(values.length===1&&!values[0].trim())values[0]+='3';else values.push('3');}
 if(python&&name==='random.randint')return '_asaRandomInt('+values.join(', ')+')';
 if(python&&name==='int')return '_asaInt('+values.join(', ')+')';
 if(python&&name==='float')return '(1.0 * ('+values.join(', ')+'))';
 if(!python&&['int','long','double','float','bool','boolean','byte'].includes(name)){if(values.length!==1)fail('Приведение типа принимает один аргумент');return '('+(name==='boolean'?'bool':name)+')'+callSpace+'('+values[0]+')';}
 return mapped+callSpace+'('+values.join(python?', ':',')+')';
}
function rewriteCpp(source,depth=0,offset=0,original=source){
 if(depth>SOURCE_LIMITS_V17.nesting)fail('Превышена вложенность выражения');
 const ts=tokens(source);let out='',cursor=0;
 for(let i=0;i<ts.length;i++){
  const token=ts[i];out+=source.slice(cursor,token.start);
  if(token.kind==='word'&&ts[i+1]?.text==='('){
   const opening=ts[++i],args=[];let start=opening.end,nested=0,closed=false;
   for(i++;i<ts.length;i++){
    const part=ts[i];
    if(part.text===')'&&nested===0){if(part.start>start||args.length)args.push({text:source.slice(start,part.start),start});closed=true;break;}
    if(part.text==='('||part.text==='[')nested++;
    if(part.text===')'||part.text===']')nested--;
    if(part.text===','&&nested===0){args.push({text:source.slice(start,part.start),start});start=part.end;}
   }
   if(!closed)fail('Не закрыт вызов '+token.text,lineAt(original,offset+token.start),offset+token.start);
   // Keep every original newline, including multiline arguments. The native
   // runtime's statement locations then still refer to the author's C++ lines.
   try{out+=renderCall(token.text,args.map(arg=>rewriteCpp(arg.text,depth+1,offset+arg.start,original)),false,source.slice(token.end,opening.start));}
   catch(error){if(!error.line)fail(error.message,lineAt(original,offset+token.start),offset+token.start);throw error;}
   cursor=ts[i].end;
  }else{out+=enums[token.text]??token.text;cursor=token.end;}
 }
 return out+source.slice(cursor);
}
const pyPrecedence={or:1,and:2,'==':4,'!=':4,'<':4,'<=':4,'>':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'//':6,'%':6};
function pyExpression(source,varMap){
 const ts=tokens(source);let i=0,depth=0;
 const take=value=>ts[i]?.text===value?(i++,true):false;
 function expr(min=0){
  if(++depth>SOURCE_LIMITS_V17.nesting)fail('Превышена вложенность выражения');
  let left;const t=ts[i++];if(!t)fail('Пустое выражение Python');
  if(['+','-','not'].includes(t.text))left='('+({not:'!'}[t.text]||t.text)+expr(t.text==='not'?3:7)+')';
  else if(t.text==='('){left='('+expr(0)+')';if(!take(')'))fail('Не закрыто выражение');}
  else if(t.kind==='number'){
   if(!/^(?:0[xX][0-9a-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/.test(t.text)||!Number.isFinite(Number(t.text)))fail('Не поддерживается числовой литерал Python');
   left=String(Number(t.text));if(!/[.eE]/.test(left))left+='.0';
  }else if(t.kind==='string')left=JSON.stringify(stringValue(t.text));
  else if(t.kind==='word'){
   if(t.text==='_vars'&&take('[')){const key=ts[i++];if(key?.kind!=='string'||!take(']'))fail('_vars принимает только строковое имя');const value=stringValue(key.text),name='_pyvar_'+Array.from(value).map(c=>c.codePointAt(0).toString(16)).join('_');varMap.set(value,name);left=name;}
   else if(take('(')){const args=[];if(!take(')')){do{args.push(expr(0));}while(take(','));if(!take(')'))fail('Не закрыт вызов '+t.text);}left=renderCall(t.text,args,true);}
   else left={True:'true',False:'false'}[t.text]||t.text;
  }else fail('Не поддерживается Python-выражение «'+t.text+'»');
  while(i<ts.length){const op=ts[i].text,p=pyPrecedence[op];if(p===undefined||p<min)break;i++;const right=expr(p+1);
   if(p===4&&pyPrecedence[ts[i]?.text]===4)fail('Цепочку сравнений разделите через and');
   if(op==='or'||op==='and')left=(op==='or'?'_asaPyOr':'_asaPyAnd')+'('+left+', '+right+')';
   else if(op==='//')left='_asaFloorDiv('+left+', '+right+')';
   else if(op==='%')left='_asaModulo('+left+', '+right+')';
   else if(op==='/')left='(1.0 * ('+left+') / ('+right+'))';
   else left='('+left+' '+({or:'||',and:'&&'}[op]||op)+' '+right+')';
  }
  depth--;return left;
 }
 const result=expr();if(i!==ts.length)fail('Неподдерживаемое выражение Python возле «'+ts[i].text+'»');return result;
}
function pythonNodes(source){
 const lines=stripComments(source,true).split(/\r?\n/).map((text,index)=>({text,line:index+1})).filter(x=>x.text.trim());
 const tabbed=lines.find(x=>/^\s*\t/.test(x.text));if(tabbed)fail('Для отступов Python используйте пробелы',tabbed.line);
 let at=0;
 function block(indent,depth=0){
  if(depth>SOURCE_LIMITS_V17.nesting)fail('Превышена вложенность Python');const result=[];
  while(at<lines.length){
   const entry=lines[at],n=entry.text.length-entry.text.trimStart().length;
   if(n<indent)break;if(n>indent)fail('Неожиданный отступ',entry.line);
   at++;const text=entry.text.trim();const item={text,line:entry.line,body:[]};
   if(text.endsWith(':')){if(!lines[at]||lines[at].text.length-lines[at].text.trimStart().length<=indent)fail('Ожидается тело конструкции',entry.line);item.body=block(lines[at].text.length-lines[at].text.trimStart().length,depth+1);}
   result.push(item);
  }
  return result;
 }
 return block(0);
}
function pythonAssignment(source){
 const ts=tokens(source);let depth=0;
 for(const t of ts){if(t.text==='('||t.text==='[')depth++;if(t.text===')'||t.text===']')depth--;if(!depth&&['=','+=','-=','*=','/=','%='].includes(t.text))return [source.slice(0,t.start).trim(),t.text,source.slice(t.end).trim()];}
 return null;
}
function pythonToCpp(source){
 const nodes=pythonNodes(source),vars=new Map(),functions=[],top=[],functionNames=new Set();let rangeSequence=0;
 const allowedImports=/^(?:import (?:math|random)|from collections import defaultdict|from asa_robot import (?:\([A-Za-z0-9_, ]+\)|[A-Za-z0-9_, ]+))$/;
 const asaExports=new Set(['motors','sensors','input','wait','millis','micros','pusher','robot','pinMode','digitalWrite','analogWrite','digitalRead','analogRead','servoWrite','distanceCm','delay','delayMicroseconds','INPUT','OUTPUT','INPUT_PULLUP','HIGH','LOW','A0','A1','A2','A3','A4','A5','pulseIn','servoRead','serialAvailable','serialRead']);
 for(const n of nodes){
  if(/^import |^from /.test(n.text)){
   if(!allowedImports.test(n.text))fail('В Studio доступны только math, random и asa_robot',n.line);
   if(n.text.startsWith('from asa_robot import ')){
    const names=n.text.slice('from asa_robot import '.length).replace(/^\(|\)$/g,'').split(',').map(x=>x.trim()).filter(Boolean);
    if(!names.length||names.some(name=>!asaExports.has(name)))fail('Не поддерживается импорт asa_robot: '+names.filter(name=>!asaExports.has(name)).join(', '),n.line);
   }
   continue;
  }
  if(n.text==='_vars = defaultdict(float)')continue;
  const def=/^def ([A-Za-z_]\w*)\(([^)]*)\):$/.exec(n.text);
  if(def){if(functionNames.has(def[1]))fail('Функция объявлена повторно: '+def[1],n.line);functionNames.add(def[1]);const params=def[2].trim()?def[2].split(',').map(x=>x.trim()):[];if(params.some(x=>!/^[A-Za-z_]\w*$/.test(x)))fail('Параметры функции должны быть простыми именами',n.line);functions.push({name:def[1],params,body:n.body,line:n.line});}
  else top.push(n);
 }
 // The generator's exact entrypoint is owned by the host's simulation clock.
 // Other top-level code is executed once; it is never silently discarded.
 if(top.length>=2&&top.at(-2).text==='setup()'&&top.at(-1).text==='while True:'&&top.at(-1).body.length===1&&top.at(-1).body[0].text==='loop()'&&functionNames.has('setup')&&functionNames.has('loop'))top.splice(-2);
 if(top.length&&functionNames.has('setup'))fail('Поместите начальные команды внутрь setup(); поддерживается один явный вход',top[0].line);
 if(top.length)functions.push({name:'setup',params:[],body:top});
 if(!functions.some(f=>f.name==='setup'))functions.push({name:'setup',params:[],body:[]});
 if(!functions.some(f=>f.name==='loop'))functions.push({name:'loop',params:[],body:[]});
 const output=[];
 for(const fn of functions){
  const locals=new Set(),params=new Set(fn.params);
  function expression(s){return pyExpression(s,vars);}
  function target(s,line){const out=expression(s);if(!/^[A-Za-z_]\w*$/.test(out))fail('Присваивать можно числовой переменной',line);if(reservedBindings.has(out))fail('Имя занято API Studio: '+out,line);if(!out.startsWith('_pyvar_')&&!params.has(out))locals.add(out);return out;}
  function body(list,depth=1){
   let out='';const pad='  '.repeat(depth);
   for(let n=0;n<list.length;n++){
    const item=list[n],text=item.text;
    out+=pad+'// @studio-source-line '+item.line+'\n';
    try{
     if(text==='pass'){out+=pad+';\n';continue;}
     if(text==='break'||text==='continue'||text==='return'){out+=pad+text+';\n';continue;}
     let m;
     if((m=/^(if|elif|while) (.+):$/.exec(text))){out+=pad+(m[1]==='elif'?'else if':m[1])+' ('+expression(m[2])+') {\n'+body(item.body,depth+1)+pad+'}\n';continue;}
     if(text==='else:'){out+=pad+'else {\n'+body(item.body,depth+1)+pad+'}\n';continue;}
     if((m=/^for ([A-Za-z_]\w*) in range\((.*)\):$/.exec(text))){
      const args=tokens(m[2]),parts=[];let begin=0,nesting=0;
      for(let j=0;j<=args.length;j++){const t=args[j]?.text;if(t==='(')nesting++;if(t===')')nesting--;if(j===args.length||t===','&&!nesting){parts.push(args.slice(begin,j).map(x=>x.text).join(' '));begin=j+1;}}
      if(parts.length<1||parts.length>3||parts.some(x=>!x))fail('range принимает от одного до трёх аргументов');
      const start=parts.length===1?'0':expression(parts[0]),stop=expression(parts[parts.length===1?0:1]),step=parts.length===3?expression(parts[2]):'1',id=++rangeSequence,name=target(m[1],item.line),bound='_py_range_stop_'+id,delta='_py_range_step_'+id,current='_py_range_current_'+id,first='_py_range_first_'+id;
      out+=pad+'{ double '+first+' = _asaRangeInt('+start+'); double '+bound+' = _asaRangeInt('+stop+'); double '+delta+' = _asaRangeStep('+step+');\n'+pad+'for (double '+current+' = '+first+'; '+delta+' > 0 ? '+current+' < '+bound+' : '+current+' > '+bound+'; '+current+' += '+delta+') {\n'+pad+'  '+name+' = '+current+';\n'+body(item.body,depth+1)+pad+'}}\n';continue;
     }
     if((m=pythonAssignment(text))){const name=target(m[0],item.line),value=expression(m[2]);out+=pad+name+(m[1]==='%='?' = _asaModulo('+name+', '+value+')':' '+m[1]+' '+value)+';\n';continue;}
     if(text.startsWith('return '))fail('Функции с возвращаемым значением пока не поддерживаются');
     if(item.body.length)fail('Эта конструкция Python не поддерживается: '+text);
     out+=pad+expression(text)+';\n';
    }catch(error){if(!error.line)fail(error.message.replace(/^Строка \d+:\s*/,''),item.line);throw error;}
   }
   return out;
  }
  const statements=body(fn.body),declarations=[...locals].map(name=>'  double '+name+';\n').join('');
  if(['setup','loop'].includes(fn.name)&&fn.params.length)fail(fn.name+'() не принимает аргументы',fn.line);
  if(reservedBindings.has(fn.name)||fn.params.some(p=>reservedBindings.has(p)))fail('Имя функции или параметра занято API Studio',fn.line);
  output.push('void '+fn.name+'('+fn.params.map(p=>'double '+p).join(', ')+') {\n'+(fn.name==='setup'?'  Serial.begin(9600);\n':'')+declarations+statements+'}\n');
 }
 const code=[...vars.values()].map(name=>'double '+name+' = 0;\n').join('')+output.join('\n');let currentLine=1;
 const lineMap=code.split('\n').map(line=>{const marker=/@studio-source-line (\d+)/.exec(line);if(marker)currentLine=Number(marker[1]);return currentLine;});
 return {code,finite:!functionNames.has('loop'),lineMap};
}
export function sourceDiagnosticV17(compilation,diagnostic){
 const requested=Number(diagnostic.line)||Number(/^Строка (\d+):/.exec(diagnostic.message||'')?.[1]);
 const line=requested?(compilation.lineMap?.[requested-1]||requested):undefined;
 const message=String(diagnostic.message||'Ошибка программы').replace(/^Ошибка программы Arduino:\s*/,'').replace(/^Строка \d+:\s*/,'');
 const result={...diagnostic,message:line?'Строка '+line+': '+message:message};
 if(line){
  result.line=line;
  // Highlight the original source line. Rewritten API identifiers can differ
  // in length, so translated columns must never be shown as author columns.
  if(typeof compilation.source==='string'){
   const lines=compilation.source.split('\n');result.start=lines.slice(0,line-1).reduce((sum,text)=>sum+text.length+1,0);result.column=1;result.length=Math.max(1,lines[line-1]?.length||0);
  }
 }
 return result;
}
export function compileSourceProgramV17(source,language='cpp',{robot={},control='simple'}={}){
 try{
  if(typeof source!=='string'||source.length>SOURCE_LIMITS_V17.characters)fail('Текст программы должен содержать не более '+SOURCE_LIMITS_V17.characters+' символов');
  if(!source.trim())fail('Программа пуста');
  const plain=stripComments(source,language==='python');
  const sourceTokens=tokens(plain);
  const virtualEncoder=control==='arduino'&&sourceTokens.find(t=>['_asaMotorAngle','_asaMotorTurns','_asaMotorPower'].includes(knownCalls[t.text]));
  if(virtualEncoder)fail('Виртуальный энкодер и расчётная мощность доступны только в простом управлении. В Arduino используйте реальные датчики своей схемы.',lineAt(source,virtualEncoder.start),virtualEncoder.start);
  const reserved=sourceTokens.find(t=>t.kind==='word'&&/^_(?:asa|pyvar_|py_range_)/.test(t.text));
  if(reserved)fail('Имена с префиксом _asa и _py зарезервированы исполнителем',lineAt(source,reserved.start),reserved.start);
  const unsupported=sourceTokens.find((t,i)=>['tone','noTone','readUltrasonicCm'].includes(t.text)&&sourceTokens[i+1]?.text==='(');
  if(unsupported)fail('Этот модуль не подключён к исполнителю Studio. Для дальномера используйте distanceCm()/sensors.distance_cm(); звуковой модуль не установлен.',lineAt(source,unsupported.start),unsupported.start);
  let clean;
  if(language!=='python'){
   clean=removeSupport(source,robot);
   const declarations=tokens(clean);
   for(let i=1;i<declarations.length;i++)if(reservedBindings.has(declarations[i].text)&&['int','long','float','double','bool','boolean','byte','char','String'].includes(declarations[i-1].text))fail('Имя занято API Studio: '+declarations[i].text,lineAt(source,declarations[i].start),declarations[i].start);
  }
  const executableTokens=language==='python'?sourceTokens:tokens(clean),capabilities=programSensorCapabilitiesV20(robot);
  const installedCalls={_asaColor:'color',_asaKeyPressed:'keyboard',_asaPointerAvailable:'pointer',_asaPointerX:'pointer',_asaPointerY:'pointer',_asaDistance:'distance',_asaReflection:'reflection',_asaLine:'line',_asaMotorAngle:'motor',_asaMotorTurns:'motor',_asaMotorPower:'motor'};
  const simpleOnly=new Set(['_asaColor','_asaKeyPressed','_asaPointerAvailable','_asaPointerX','_asaPointerY']);
  for(let i=0;i<executableTokens.length;i++){
   const token=executableTokens[i],mapped=knownCalls[token.text],capability=installedCalls[mapped];if(executableTokens[i+1]?.text!=='(')continue;
   try{if(mapped==='_asaPulse')requireProgramHardwareDistanceV20(programHardwareDistanceAvailableV20(robot));if(!capability)continue;if(control==='arduino'&&(simpleOnly.has(mapped)||robot.manipulator))fail('Виртуальные датчики манипулятора и ввод доступны только в простом управлении; аппаратная распиновка не назначена');requireProgramSensorV20(capabilities,capability);}
   catch(error){fail(error.message,lineAt(source,token.start),token.start);}
  }
  const converted=language==='python'?pythonToCpp(source):{code:rewriteCpp(clean),finite:false},code=converted.code;
  const diagnostics=analyseArduinoProgramSyntax(code).map(d=>sourceDiagnosticV17({...converted,source},d));
  if(diagnostics.length)return {ok:false,error:diagnostics[0].message,diagnostics,language,source,code};
  return {ok:true,source,code,language,finite:converted.finite,lineMap:converted.lineMap};
 }catch(error){const diagnostic=sourceDiagnosticV17({source},{code:'compile_error',severity:'error',message:error.message||'Не удалось разобрать программу',...(error.line?{line:error.line}:{}),...(Number.isFinite(error.start)?{start:error.start}:{})});return {ok:false,error:diagnostic.message,diagnostics:[diagnostic],language,source};}
}
