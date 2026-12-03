import {getSensorLayoutV27,normalizeSensorPinV27,sensorRangeReadingV27,sensorRangeChannelV27} from './sensor-layout-v27.js';
import {simpleLineReadingV18} from './line-sensor-v18.js';

/** Stable program numbers do not depend on installation order or live values. */
export const RANGE_PROGRAM_CHANNELS_V29=Object.freeze([
  ['front',1,'Front'],['front',2,'Front2'],['left',1,'Left'],['left',2,'Left2'],
  ['right',1,'Right'],['right',2,'Right2'],['rear',1,'Rear'],['rear',2,'Rear2']
].map(([side,ordinal,cpp],index)=>Object.freeze({id:`range-${side}-${ordinal}`,index,side,ordinal,cpp,name:side+(ordinal===2?'2':'')})));
export const LINE_PROGRAM_CHANNELS_V29=Object.freeze([
  ['line-front-1','left','Left'],['line-front-2','right','Right'],['line-front-3','third','Third'],
  ['line-rear-1','rear_left','RearLeft'],['line-rear-2','rear_right','RearRight']
].map(([id,name,cpp],index)=>Object.freeze({id,name,cpp,index})));
export const RANGE_PROGRAM_ARGUMENTS_V29=Object.freeze({primary:8,...Object.fromEntries(RANGE_PROGRAM_CHANNELS_V29.flatMap(c=>[[c.id,c.index],[c.name,c.index]]))});
export const LINE_PROGRAM_ARGUMENTS_V29=Object.freeze(Object.fromEntries(LINE_PROGRAM_CHANNELS_V29.flatMap(c=>[[c.id,c.index],[c.name,c.index]])));
export function rangeProgramIndexV29(value){
  if(value===undefined||value===null||value==='')return 8;
  if(typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=8)return value;
  if(typeof value==='string'&&Object.hasOwn(RANGE_PROGRAM_ARGUMENTS_V29,value))return RANGE_PROGRAM_ARGUMENTS_V29[value];
  throw Error('Выберите установленный дальномер: спереди, слева, справа или сзади.');
}
export function rangeProgramIdV29(value,robot){const index=rangeProgramIndexV29(value);return index===8?getSensorLayoutV27(robot).primaryRangeId:RANGE_PROGRAM_CHANNELS_V29[index].id;}
export function lineProgramIndexV29(value){
  if(typeof value==='string'&&Object.hasOwn(LINE_PROGRAM_ARGUMENTS_V29,value))return LINE_PROGRAM_ARGUMENTS_V29[value];
  const index=Number(value);if(!Number.isInteger(index)||index<0||index>4)throw Error('Датчик линии: left, right, third, rear_left или rear_right.');return index;
}
export function distanceProgramCodeV29(value,python=false){const index=rangeProgramIndexV29(value),arg=index===8?'':python?JSON.stringify(RANGE_PROGRAM_CHANNELS_V29[index].name):'RangeSensor::'+RANGE_PROGRAM_CHANNELS_V29[index].cpp;return (python?'sensors.distance_cm':'sensors.distanceCm')+'('+arg+')';}
export function lineProgramCodeV29(value,kind='reflection',python=false){if(!['line','reflection'].includes(kind))throw Error('Неизвестный запрос датчика линии.');const channel=LINE_PROGRAM_CHANNELS_V29[lineProgramIndexV29(value)];return 'sensors.'+kind+'('+(python?JSON.stringify(channel.name):'LineSensor::'+channel.cpp)+')';}
export function sensorProgramPinNumberV29(pin){const normalized=normalizeSensorPinV27(pin);return normalized===null?null:normalized.startsWith('A')?14+Number(normalized.slice(1)):Number(normalized);}

/** Host-only observations. No scene queries, sensor stepping, timers or writes.
 * The existing manipulator observation contract is deliberately untouched. */
export function spatialSensorObservationV29(state={}){
  if(state.robot?.manipulator)return {};
  const layout=getSensorLayoutV27(state.robot),readings=Array.from({length:5},(_,i)=>simpleLineReadingV18(state,i)),rangeDistancesCmV29=[],rangeInstalledV29=[],rangeEchoCmV29={},rangeWiringV29=[];
  for(const channel of RANGE_PROGRAM_CHANNELS_V29){
    const installed=layout.ranges.find(c=>c.id===channel.id),reading=sensorRangeReadingV27(state,channel.id);
    rangeDistancesCmV29[channel.index]=reading.distanceCm;rangeInstalledV29[channel.index]=!!installed;
    if(!installed?.usable)continue;
    const single=installed.part==='sensor-ping3',trig=sensorProgramPinNumberV29(single?installed.pins.signal:installed.pins.trig),echo=sensorProgramPinNumberV29(single?installed.pins.signal:installed.pins.echo);
    rangeEchoCmV29[echo]={id:channel.id,distanceCm:reading.distanceCm};
    rangeWiringV29.push({id:channel.id,index:channel.index,single,trig,echo,distanceCm:reading.distanceCm});
  }
  return {distanceCm:sensorRangeReadingV27(state).distanceCm,reflection:readings.map(r=>r.reflection),line:readings.map(r=>r.line),rangeDistancesCmV29,rangeInstalledV29,rangeEchoCmV29,rangeWiringV29,primaryRangeIndexV29:layout.primaryRangeId?rangeProgramIndexV29(layout.primaryRangeId):null};
}
export function readRangeProgramValueV29(state,value){const id=rangeProgramIdV29(value,state.robot);if(!sensorRangeChannelV27(state.robot,id))throw Error('Выбранный дальномер не установлен: '+(id||'основной'));return sensorRangeReadingV27(state,id).distanceCm;}

const cppPin=pin=>{const normalized=normalizeSensorPinV27(pin);if(normalized===null)throw Error('Неверный вывод дальномера.');return normalized;};
function layoutForCode(robot){const layout=getSensorLayoutV27(robot);if(!layout.valid)throw Error(layout.issues.filter(i=>i.severity==='error').map(i=>i.message).join(' '));return layout;}
function rangePins(channel){const single=channel.part==='sensor-ping3';return {trig:cppPin(single?channel.pins.signal:channel.pins.trig),echo:cppPin(single?channel.pins.signal:channel.pins.echo),single};}
function distanceBody(trig='trig',echo='echo',single='single'){
  return `  pinMode(${trig}, OUTPUT);\n  if (!${single}) pinMode(${echo}, INPUT);\n  digitalWrite(${trig}, LOW); delayMicroseconds(2);\n  digitalWrite(${trig}, HIGH); delayMicroseconds(10); digitalWrite(${trig}, LOW);\n  if (${single}) pinMode(${echo}, INPUT);\n  unsigned long pulse = pulseIn(${echo}, HIGH, 30000);\n  return pulse ? pulse / 58.0f : 999.0f;`;
}
/** Complete portable fixed-wiring C++ for the selected layout. Ultrasonic
 * calls are sequential; real multi-transducer crosstalk still needs calibration. */
export function spatialArduinoDistanceSupportV29(robot){
  const layout=layoutForCode(robot),channels=layout.ranges.filter(c=>c.connected),primary=channels.find(c=>c.id===layout.primaryRangeId);
  const pairs=channels.filter(c=>c.part!=='sensor-ping3').map(c=>{const p=rangePins(c);return `(trig == ${p.trig} && echo == ${p.echo})`;});
  const singles=channels.filter(c=>c.part==='sensor-ping3').map(c=>`trig == ${rangePins(c).trig}`);
  const p=primary?rangePins(primary):null;
  return `// Только выводы выбранных модулей; PING использует один SIG.\nfloat distanceCm(int trig, int echo) {\n  bool single = ${singles.join(' || ')||'false'};\n  if (single) echo = trig;\n  else if (!(${pairs.join(' || ')||'false'})) return 999.0f;\n${distanceBody()}\n}\nfloat distanceCm() {\n  ${p?`return distanceCm(${p.trig}, ${p.echo});`:'return 999.0f;'}\n}\n`;
}
function replaceOne(source,pattern,replacement){const matches=source.match(new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g'));if(matches?.length!==1)throw Error('Шаблон Arduino API изменился: требуется проверка генератора.');return source.replace(pattern,replacement);}
export function spatialCppSensorSupportV29(base,robot){
  if(robot?.sensorLayoutV27===undefined)return base;
  const layout=layoutForCode(robot),rangeEnum='enum class RangeSensor { '+RANGE_PROGRAM_CHANNELS_V29.map(c=>c.cpp).join(', ')+', Primary };';
  let declarations=replaceOne(base.declarations,/enum class LineSensor \{ Left, Right, Third \};/,'enum class LineSensor { '+LINE_PROGRAM_CHANNELS_V29.map(c=>c.cpp).join(', ')+' };\n'+rangeEnum);
  declarations=replaceOne(declarations,/float distanceCm\(\);/,'float distanceCm(RangeSensor sensor = RangeSensor::Primary);');
  let implementation=base.implementation;
  const wiring=layout.ranges.map(c=>c.id+' '+Object.entries(c.pins).map(([role,pin])=>role+' '+pin).join('/')).join('; ');
  implementation=replaceOne(implementation,/\/\/ Дальномер [^\n]*/,'// Дальномеры: '+(wiring||'не установлены')+'. Линия: '+layout.lines.map(c=>c.id+' '+c.pin).join(', ')+'.');
  const setup=[];for(const c of layout.ranges.filter(c=>c.connected)){const p=rangePins(c);setup.push(`  pinMode(${p.trig}, OUTPUT);`);if(!p.single)setup.push(`  pinMode(${p.echo}, INPUT);`);}for(const c of layout.lines)setup.push(`  pinMode(${c.pin}, INPUT);`);
  implementation=replaceOne(implementation,/void AsaSensors::begin\(\) \{[\s\S]*?\n\}/,'void AsaSensors::begin() {\n'+setup.join('\n')+'\n}');
  const primary=layout.primaryRangeId?rangeProgramIndexV29(layout.primaryRangeId):-1;
  const cases=layout.ranges.filter(c=>c.connected).map(c=>{const p=rangePins(c);return `    case ${rangeProgramIndexV29(c.id)}: trig = ${p.trig}; echo = ${p.echo}; single = ${p.single?'true':'false'}; break;`;}).join('\n');
  const distance=`float AsaSensors::distanceCm(RangeSensor sensor) {\n  int channel = (int)sensor;\n  if (channel == 8) channel = ${primary};\n  int trig = -1, echo = -1; bool single = false;\n  switch (channel) {\n${cases}\n    default: return 999.0f;\n  }\n${distanceBody()}\n}`;
  implementation=replaceOne(implementation,/float AsaSensors::distanceCm\(\) \{[\s\S]*?\n\}/,distance);
  const linePins=LINE_PROGRAM_CHANNELS_V29.map(channel=>layout.lines.find(c=>c.index===channel.index)?.pin||'-1'),analog=['lineSensor-qtr1a','lineSensor-tcrt5000-analog','lineSensor-qtr'].includes(robot.parts?.lineSensor);
  implementation=replaceOne(implementation,/bool AsaSensors::line\(LineSensor sensor\) \{[\s\S]*?\n\}/,`bool AsaSensors::line(LineSensor sensor) {\n  const int pins[] = {${linePins.join(', ')}};\n  int channel = (int)sensor;\n  if (channel < 0 || channel > 4 || pins[channel] < 0) return false;\n  return ${analog?'analogRead(pins[channel]) >= 512':'digitalRead(pins[channel]) == HIGH'};\n}`);
  implementation=replaceOne(implementation,/int AsaSensors::reflection\(LineSensor sensor\) \{[\s\S]*?\n\}/,`int AsaSensors::reflection(LineSensor sensor) {\n  const int pins[] = {${linePins.join(', ')}};\n  int channel = (int)sensor;\n  if (channel < 0 || channel > 4 || pins[channel] < 0) return 1023;\n  return 1023 - constrain(analogRead(pins[channel]), 0, 1023);\n}`);
  return {declarations,implementation};
}
