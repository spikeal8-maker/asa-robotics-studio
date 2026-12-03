import {getSensorLayoutV27,sensorRangeReadingV27,sensorRangeChannelV27} from './sensor-layout-v27.js';
import {simpleLineReadingV18} from './line-sensor-v18.js';

const legacyRobots=new WeakMap();
/** Read-only v28 boundary: simulated spatial layout never changes the frozen
 * Arduino adapter. Shallow validation notices added/deleted/replaced fields;
 * nested authoring objects stay shared so their in-place edits remain visible.
 * No generated firmware or physical pin helpers belong to this module. */
export function legacyProgramRobotV29(robot={}){
  if(!robot||typeof robot!=='object'||robot.sensorLayoutV27===undefined||robot.manipulator)return robot;
  const previous=legacyRobots.get(robot),keys=Object.keys(robot).filter(key=>key!=='sensorLayoutV27');
  if(previous&&keys.length===Object.keys(previous).length&&keys.every(key=>Object.hasOwn(previous,key)&&previous[key]===robot[key]))return previous;
  const {sensorLayoutV27,...legacy}=robot,projection=Object.freeze(legacy);legacyRobots.set(robot,projection);return projection;
}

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

/** Host-only observations. No scene queries, sensor stepping, timers or writes.
 * The existing manipulator observation contract is deliberately untouched. */
export function spatialSensorObservationV29(state={}){
  if(state.robot?.manipulator)return {};
  const layout=getSensorLayoutV27(state.robot),readings=Array.from({length:5},(_,i)=>simpleLineReadingV18(state,i)),rangeDistancesCmV29=[],rangeInstalledV29=[];
  for(const channel of RANGE_PROGRAM_CHANNELS_V29){
    const installed=layout.ranges.find(c=>c.id===channel.id),reading=sensorRangeReadingV27(state,channel.id);
    rangeDistancesCmV29[channel.index]=reading.distanceCm;rangeInstalledV29[channel.index]=!!installed;

  }
  return {distanceCm:sensorRangeReadingV27(state).distanceCm,reflection:readings.map(r=>r.reflection),line:readings.map(r=>r.line),rangeDistancesCmV29,rangeInstalledV29,primaryRangeIndexV29:layout.primaryRangeId?rangeProgramIndexV29(layout.primaryRangeId):null};
}
export function readRangeProgramValueV29(state,value){const id=rangeProgramIdV29(value,state.robot);if(!sensorRangeChannelV27(state.robot,id))throw Error('Выбранный дальномер не установлен: '+(id||'основной'));return sensorRangeReadingV27(state,id).distanceCm;}
