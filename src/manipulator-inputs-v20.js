/** Installed sensor capabilities and ephemeral human input for the teaching VM.
 * No text, events, mouse buttons or runtime samples are saved in the project.
 * Field coordinates use metres internally; the public teaching API uses cm. */
const labels={distance:'датчик расстояния',color:'датчик цвета',keyboard:'клавиатура',pointer:'указатель',reflection:'датчик линии',line:'датчик линии',motor:'датчик колёсного привода'};
const installed=value=>typeof value==='string'&&value.length>0&&value!=='none';
export function programSensorCapabilitiesV20(robot={}){
  if(robot.manipulator){const sensors=robot.manipulator.sensors||{};return Object.freeze({distance:sensors.distance===true,color:sensors.color===true,keyboard:sensors.keyboard===true,pointer:sensors.pointer===true,reflection:false,line:false,motor:false});}
  const line=installed(robot.parts?.lineSensor)&&robot.lineSensorCount!==0;
  return Object.freeze({distance:installed(robot.parts?.sensor),reflection:line,line,color:false,keyboard:false,pointer:false,motor:true});
}
export function requireProgramSensorV20(capabilities,name){if(!capabilities?.[name])throw new Error('Не установлен '+(labels[name]||name));}
export function programHardwareDistanceAvailableV20(robot={}){return !robot.manipulator&&programSensorCapabilitiesV20(robot).distance;}
export function requireProgramHardwareDistanceV20(available){if(available!==true)throw new Error('Аппаратный дальномер не установлен: виртуальному датчику манипулятора не назначена распиновка TRIG/ECHO');}
export const PROGRAM_SENSOR_BLOCKS_V20=Object.freeze({robot_distance:'distance',robot_reflectance:'reflection',robot_line:'line',robot_color:'color',robot_key_pressed:'keyboard',robot_pointer_x:'pointer',robot_pointer_y:'pointer',robot_motor_angle:'motor',robot_motor_turns:'motor',robot_motor_power:'motor'});
export function programSensorBlockAvailableV20(type,robot){const capability=PROGRAM_SENSOR_BLOCKS_V20[type];return !capability||programSensorCapabilitiesV20(robot)[capability];}

const specialKeys=[['Пробел','Space','space'],['↑','ArrowUp','up'],['↓','ArrowDown','down'],['←','ArrowLeft','left'],['→','ArrowRight','right'],['Enter','Enter','enter'],['Escape','Escape','escape']];
export const PROGRAM_KEYS_V20=Object.freeze([...specialKeys,...Array.from({length:26},(_,i)=>{const letter=String.fromCharCode(65+i);return [letter,'Key'+letter,letter.toLowerCase()];}),...Array.from({length:10},(_,i)=>[String(i),'Digit'+i,String(i)])].map(([label,code,name],index)=>Object.freeze({label,code,name,index})));
export function programKeyIndexV20(value){
  if(Number.isInteger(value)&&value>=0&&value<PROGRAM_KEYS_V20.length)return value;
  const text=String(value??''),lower=text.toLowerCase(),key=PROGRAM_KEYS_V20.find(item=>item.code===text||item.name===lower||item.label.toLowerCase()===lower||(item.code==='Space'&&text===' '));
  if(!key)throw new Error('Неизвестная учебная клавиша: '+text);
  return key.index;
}
const snapshots=new WeakMap();
function snapshot(state){let value=snapshots.get(state);if(!value){value={pressed:new Map(),pointer:null,pointerOwner:null};snapshots.set(state,value);}return value;}
export function clearManipulatorInputsV20(state){if(state&&typeof state==='object')snapshots.delete(state);}
export function manipulatorInputSnapshotV20(state){
  const value=state&&snapshots.get(state),capabilities=programSensorCapabilitiesV20(state?.robot);
  if(value){
    if(!capabilities.keyboard||!state.sim?.running)value.pressed.clear();
    for(const [key,owners] of value.pressed){for(const owner of owners)if(!owner.active(state))owners.delete(owner);if(!owners.size)value.pressed.delete(key);}
    if(!capabilities.pointer||!value.pointerOwner?.active(state)){value.pointer=null;value.pointerOwner=null;}
  }
  return {keys:capabilities.keyboard&&value?[...value.pressed.keys()]:[],pointer:capabilities.pointer&&value?.pointer?{...value.pointer}:null};
}
export function programSensorObservationV20(state){return {capabilities:programSensorCapabilitiesV20(state?.robot),hardwareDistance:programHardwareDistanceAvailableV20(state?.robot),manipulatorSensors:state?.sim?.manipulatorSensors||null,input:manipulatorInputSnapshotV20(state)};}
function finite(value,message){if(typeof value!=='number'||!Number.isFinite(value))throw new Error(message);return value;}
export function readProgramSensorValueV20(observation,name,arg){
  const capabilities=observation?.capabilities;
  if(name==='color'){
    requireProgramSensorV20(capabilities,'color');
    const channel=typeof arg==='number'?['r','g','b'][arg]:String(arg||'').toLowerCase();
    if(!['r','g','b'].includes(channel))throw new Error('Канал цвета: r, g или b');
    const value=finite(observation.manipulatorSensors?.color?.[channel],'Датчик цвета не видит поверхность');
    if(value<0||value>255)throw new Error('Показание цвета вне диапазона 0–255');
    return value;
  }
  if(name==='distance'){
    requireProgramSensorV20(capabilities,'distance');
    const value=finite(observation.manipulatorSensors?.distanceCm,'Показание датчика расстояния ещё не готово');
    if(value<0)throw new Error('Некорректное показание датчика расстояния');
    return value;
  }
  if(name==='keyboard'){
    requireProgramSensorV20(capabilities,'keyboard');
    return observation.input?.keys?.includes(programKeyIndexV20(arg))?1:0;
  }
  if(name==='pointerX'||name==='pointerY'){
    requireProgramSensorV20(capabilities,'pointer');
    return finite(observation.input?.pointer?.[name==='pointerX'?'x':'y'],'Наведите указатель на поле, чтобы получить координаты');
  }
  throw new Error('Неизвестное показание датчика: '+name);
}
export function readManipulatorInputV20(state,name,arg){return readProgramSensorValueV20(programSensorObservationV20(state),name,arg);}

/** The host supplies its real scene ray-to-field conversion. Keyboard handlers
 * only observe whitelisted control keys and never cancel native browser actions. */
export function installManipulatorInputsV20({target,getState,toField,isActive=()=>true,window:hostWindow=target?.ownerDocument?.defaultView}={}){
  if(!target?.addEventListener||typeof getState!=='function'||typeof toField!=='function'||!hostWindow)throw new Error('Для ввода нужны поле, состояние и преобразование координат');
  const document=target.ownerDocument;let lastState=null,disposed=false;
  const editable=element=>!!element?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
  const owner={active:state=>!disposed&&!document.hidden&&getState()===state&&isActive()};
  function releasePointer(state){const value=state&&snapshots.get(state);if(value?.pointerOwner===owner){value.pointer=null;value.pointerOwner=null;}}
  function release(state){const value=state&&snapshots.get(state);if(value)for(const [key,owners] of value.pressed){owners.delete(owner);if(!owners.size)value.pressed.delete(key);}releasePointer(state);}
  function current(){const state=getState();if(state!==lastState){release(lastState);lastState=state;}return state&&typeof state==='object'?state:null;}
  function clear(){release(lastState);release(current());}
  function clearAll(){clearManipulatorInputsV20(lastState);clearManipulatorInputsV20(current());}
  function keydown(event){
    const state=current();if(!state)return;
    if(!isActive())return;
    if(document.hidden||editable(event.target)||editable(document.activeElement)||event.isComposing||event.ctrlKey||event.altKey||event.metaKey){clearAll();return;}
    if(!state.sim?.running||!programSensorCapabilitiesV20(state.robot).keyboard){snapshots.get(state)?.pressed.clear();return;}
    const key=PROGRAM_KEYS_V20.find(item=>item.code===event.code);if(key){const value=snapshot(state);if(!value.pressed.has(key.index))value.pressed.set(key.index,new Set());value.pressed.get(key.index).add(owner);}
  }
  function keyup(event){const state=current(),key=PROGRAM_KEYS_V20.find(item=>item.code===event.code);if(state&&key)snapshots.get(state)?.pressed.delete(key.index);}
  function focusin(event){if(editable(event.target))clearAll();}
  function pointermove(event){
    const state=current();if(!state)return;
    if(!isActive())return;
    if(document.hidden||editable(event.target)||!programSensorCapabilitiesV20(state.robot).pointer){releasePointer(state);return;}
    const point=toField(event.clientX,event.clientY),x=point?.x,y=point?.z??point?.y;
    const value=snapshot(state);value.pointer=Number.isFinite(x)&&Number.isFinite(y)?{x:x*100,y:y*100}:null;value.pointerOwner=value.pointer?owner:null;
  }
  function pointerleave(){releasePointer(current());}
  function visibility(){if(document.hidden)clearAll();}
  hostWindow.addEventListener('keydown',keydown);hostWindow.addEventListener('keyup',keyup);hostWindow.addEventListener('blur',clearAll);
  document.addEventListener('focusin',focusin);document.addEventListener('visibilitychange',visibility);
  target.addEventListener('pointermove',pointermove);target.addEventListener('pointerleave',pointerleave);
  return {clear,dispose(){if(disposed)return;disposed=true;clear();hostWindow.removeEventListener('keydown',keydown);hostWindow.removeEventListener('keyup',keyup);hostWindow.removeEventListener('blur',clearAll);document.removeEventListener('focusin',focusin);document.removeEventListener('visibilitychange',visibility);target.removeEventListener('pointermove',pointermove);target.removeEventListener('pointerleave',pointerleave);}};
}
