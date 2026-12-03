import {SMART_TCRT_AO_V19,isAnalogLineSensorV19,isSmartAnalogLineSensorV19} from './line-sensor-v19.js';
import {getSensorLayoutV27,sensorLineChannelV27} from './sensor-layout-v27.js';
/** Standalone optical/pin contract, not an electrical solver.
 * QTR-1A dimensions: Pololu product 2458 and drawing 0J1287. SI units.
 * Original Studio geometry/holder/schematic; no owner or manufacturer CAD.
 */
export const QTR_1A_V18 = Object.freeze({
  id:'lineSensor-qtr1a', width:.00762, depth:.0127, height:.00254,
  boardThickness:.00102, mass:.0002, voltage:5, current:.017,
  holeDiameter:.00218, holeZ:-.004191, screwDiameter:.0021844,
  opticalZ:.00185, terminalZ:.00508, terminalPitch:.00254,
  defaultGap:.003, maximumGap:.006, holderOffsetZ:-.016,
  holderThickness:.002, holderMass:.0012,
  source:'https://www.pololu.com/product/2458',
  drawing:'https://www.pololu.com/file/0J1287/qtr-1x-reflectance-sensor-dimensions.pdf',
});
export const isQtr1aV18 = id => id === QTR_1A_V18.id;
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
export function lineSensorCountV18(robot={}) {
  if(robot.sensorLayoutV27!==undefined)return getSensorLayoutV27(robot).lineArrayLength;
  const value=Number(robot.lineSensorCount);
  return clamp(Number.isFinite(value)&&value>0?Math.round(value):2,1,3);
}
/** Omitted fields keep lightweight/legacy fixtures usable. Explicit absence of
 * the controller, battery or power disables the fixed 5 V sensor rail. */
export function lineSensorPoweredV18(state={},commands={}) {
  const robot=state.robot||{},parts=robot.parts||{};
  if(commands.powered===false||state.circuit?.powered===false||robot.powerSwitchOn===false)return false;
  if(Object.hasOwn(parts,'controller')&&!parts.controller)return false;
  if(Object.hasOwn(parts,'battery')&&!parts.battery)return false;
  if(Object.hasOwn(robot,'batteryVoltage')&&!(Number(robot.batteryVoltage)>0))return false;
  return true;
}
export function lineSensorAvailableV18(state={},index=0,commands={}) {
  if(state.robot?.sensorLayoutV27!==undefined){const channel=sensorLineChannelV27(state.robot,index);return !!channel&&channel.usable&&channel.connected&&state.circuit?.lineSensorConnected!==false&&commands.lineSensorConnected!==false&&lineSensorPoweredV18(state,commands);}
  return !!state.robot?.parts?.lineSensor&&index>=0&&index<lineSensorCountV18(state.robot)
    &&state.circuit?.lineSensorConnected!==false&&commands.lineSensorConnected!==false
    &&lineSensorPoweredV18(state,commands);
}
export function lineSensorMaxDistanceV18(id) {
  return isQtr1aV18(id)?QTR_1A_V18.maximumGap:isSmartAnalogLineSensorV19(id)?SMART_TCRT_AO_V19.maximumGap:id==='lineSensor-tcrt5000'?.015:.04;
}
export function qtr1aPlacementsV18(anchors) {
  return anchors.map(a=>{
    const shift=QTR_1A_V18.holderOffsetZ,c=Math.cos(a.rotation),s=Math.sin(a.rotation);
    const x=a.hole[0]+s*shift,z=a.hole[1]+c*shift;
    return {...a,x,z,boardHole:[x+s*QTR_1A_V18.holeZ,z+c*QTR_1A_V18.holeZ]};
  });
}
/** ADC is a linear educational transfer of optical reflection, inverse in
 * polarity like the real phototransistor. No distance/IR/material calibration.
 * Invalid optics is no reflected light (AO at rail), not a valid black line. */
export function qtr1aReadingV18(state,index=0) {
  const available=lineSensorAvailableV18(state,index),value=state.sim?.lineReflectance?.[index];
  const readable=available&&typeof value==='number'&&Number.isFinite(value);
  const reflection=readable?Math.round(clamp(value,0,1)*1023):1023;
  const adc=available?(readable?1023-reflection:1023):0;
  return {available,readable,reflection,adc,digital:adc>=512?1:0,line:readable&&adc>=512};
}
/** High-level API preserves 0=dark / 1023=bright. An absent/unreadable probe
 * uses the existing safe 1023 fallback; callers must not treat it as a colour
 * measurement. Low-level AO still reports saturation for missing reflection. */
export function simpleLineReadingV18(state,index=0) {
  if(isAnalogLineSensorV19(state.robot?.parts?.lineSensor))return qtr1aReadingV18(state,index);
  if(!lineSensorAvailableV18(state,index))return {available:false,readable:false,reflection:1023,line:false};
  const raw=state.sim?.lineAnalog?.[index],optical=state.sim?.lineReflectance?.[index];
  const value=typeof raw==='number'&&Number.isFinite(raw)?raw:typeof optical==='number'&&Number.isFinite(optical)?optical*1023:1023;
  return {available:true,readable:Number.isFinite(raw)||Number.isFinite(optical),reflection:clamp(value,0,1023),line:!!state.sim?.lineSignals?.[index]};
}
