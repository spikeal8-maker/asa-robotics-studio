/** Independent sensor channels for the existing fixed Uno model.
 * This is a wiring allocation/geometry contract, not an electrical solver.
 * Pin functions: https://docs.arduino.cc/hardware/uno-rev3/
 * PING uses one bidirectional SIG: https://www.parallax.com/products/ping-ultrasonic-distance-sensor/
 * Additional edge adapters are Studio reference geometry, not approved CAD.
 */
export const SENSOR_SIDES_V27=Object.freeze(['front','left','right','rear']);
export const SENSOR_SIDE_LABELS_V27=Object.freeze({front:'Спереди',left:'Слева',right:'Справа',rear:'Сзади'});
export const SENSOR_RANGE_PARTS_V27=Object.freeze(['sensor-hcsr04','sensor-ping3']);
export const SENSOR_MOUNT_NOTICE_V27='Дополнительный краевой адаптер — размерная модель Studio. Посадка, зазоры, прочность и изготовление на реальном роботе не подтверждены; новые отверстия штатной пластине не приписываются.';
const cache=new WeakMap();
const count=(value,max,fallback=0)=>Number.isFinite(Number(value))?Math.max(0,Math.min(max,Math.round(Number(value)))):fallback;
const frontCount=robot=>Math.max(1,count(robot?.lineSensorCount,3,2)||2);
const rangeId=/^range-(front|left|right|rear)-([12])$/;
const rangeOrder=id=>{const m=rangeId.exec(id);return m?SENSOR_SIDES_V27.indexOf(m[1])*2+Number(m[2])-1:99;};
const freeze=o=>{for(const v of Object.values(o))if(v&&typeof v==='object')freeze(v);return Object.freeze(o);};

export function normalizeSensorPinV27(value){
  const text=String(value??'').trim().toUpperCase().replace(/^D(?=\d)/,'');
  if(/^A[0-5]$/.test(text))return text;
  if(!/^\d+$/.test(text))return null;
  const pin=Number(text);return pin>=14&&pin<=19?'A'+(pin-14):pin>=0&&pin<=13?String(pin):null;
}
export function sensorLayoutKeyV27(robot={}){
  return JSON.stringify([robot.parts?.chassis,robot.parts?.topPlate,robot.parts?.controller,robot.parts?.sensor,robot.parts?.lineSensor,robot.parts?.servo,robot.parts?.auxServo,robot.lineSensorCount,robot.sensorLayoutV27,robot.specs?.topPlate?.width,robot.specs?.topPlate?.depth,robot.specs?.chassis?.width,robot.specs?.chassis?.depth,robot.bodyWidth,robot.bodyDepth,!!robot.manipulator]);
}
/** No write/migration occurs on read. Old projects retain their original bytes. */
export function getSensorLayoutV27(robot={}){
  const key=sensorLayoutKeyV27(robot),previous=cache.get(robot);if(previous?.key===key)return previous.value;
  const explicit=robot.sensorLayoutV27!==undefined,raw=explicit?robot.sensorLayoutV27:null,issues=[],ranges=[],lines=[];
  const issue=(code,message,ids=[],severity='error')=>issues.push({code,message,ids,severity});
  if(explicit&&(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.version!==1))issue('layout-version','Неизвестный формат размещения датчиков.');
  if(explicit&&robot.manipulator)issue('wheel-model-required','Размещение дальномеров и задних датчиков линии относится к колёсной модели.');
  if(explicit&&robot.parts?.controller!=='controller-uno')issue('controller-unsupported','Для дополнительных каналов подтверждена только фиксированная схема Arduino Uno.');
  if(explicit&&!robot.parts?.chassis)issue('chassis-required','Для дополнительных датчиков нужно шасси.');
  const input=explicit?raw?.ranges:robot.parts?.sensor?[{id:'range-front-1',part:robot.parts.sensor,pins:robot.parts.sensor==='sensor-ping3'?{signal:'9'}:{trig:'9',echo:'10'}}]:[];
  if(!Array.isArray(input))issue('range-list','Список дальномеров должен быть массивом.');
  const seen=new Set();
  for(const entry of Array.isArray(input)?input.slice(0,9):[]){
    const id=typeof entry?.id==='string'?entry.id:'',match=rangeId.exec(id);
    if(!match){issue('range-id','Неизвестный стабильный ID дальномера: '+id);continue;}
    if(seen.has(id)){issue('range-id-duplicate','ID дальномера повторяется: '+id,[id]);continue;}seen.add(id);
    const part=entry.part||robot.parts?.sensor,side=match[1],ordinal=Number(match[2]);
    if(explicit&&!SENSOR_RANGE_PARTS_V27.includes(part))issue('range-part','Тип дальномера не поддерживается: '+part,[id]);
    const names=part==='sensor-ping3'?['signal']:['trig','echo'],pins=Object.fromEntries(names.map(name=>[name,normalizeSensorPinV27(entry.pins?.[name])]));
    ranges.push({id,side,ordinal,part,pins,connected:entry.connected!==false,legacy:!explicit,label:SENSOR_SIDE_LABELS_V27[side]+' · '+ordinal});
  }
  if(Array.isArray(input)&&input.length>8)issue('range-limit','Не более двух дальномеров с каждой из четырёх сторон.');
  ranges.sort((a,b)=>rangeOrder(a.id)-rangeOrder(b.id));
  if(explicit){
    const width=Number(robot.specs?.topPlate?.width||robot.specs?.chassis?.width||robot.bodyWidth),depth=Number(robot.specs?.topPlate?.depth||robot.specs?.chassis?.depth||robot.bodyDepth);
    for(const side of SENSOR_SIDES_V27){const sideChannels=ranges.filter(c=>c.side===side),span=side==='front'||side==='rear'?width:depth,needed=sideChannels.length>1?.106:.048;if(sideChannels.length&&(!Number.isFinite(span)||span<needed))issue('mount-span','На выбранной пластине недостаточно места для '+sideChannels.length+' дальномера: '+SENSOR_SIDE_LABELS_V27[side]+'.',sideChannels.map(c=>c.id));}
  }
  let rear=explicit?count(raw?.rearLineCount,2):0;
  if(explicit&&raw?.rearLineCount!==undefined&&(!Number.isInteger(raw.rearLineCount)||raw.rearLineCount<0||raw.rearLineCount>2))issue('rear-line-count','Сзади допускается 0, 1 или 2 датчика линии.');
  if(rear&&!robot.parts?.lineSensor)issue('line-part-required','Для задних каналов выберите модуль датчика линии.');
  if(rear&&robot.parts?.chassis==='chassis-round-160'&&robot.parts?.lineSensor==='lineSensor-qtr1a')issue('line-holder-unsupported','Посадка QTR-1A на круглой платформе не подтверждена.',['line-rear-1','line-rear-2']);
  if(robot.parts?.lineSensor){
    for(let i=0;i<frontCount(robot);i++)lines.push({id:'line-front-'+(i+1),index:i,side:'front',ordinal:i+1,part:robot.parts.lineSensor,pin:'A'+i,connected:true,label:'Спереди · '+(i+1)});
    for(let i=0;i<rear;i++)lines.push({id:'line-rear-'+(i+1),index:i+3,side:'rear',ordinal:i+1,part:robot.parts.lineSensor,pin:'A'+(i+3),connected:true,label:'Сзади · '+(i+1)});
  }
  // D0/1 preserve Serial. D13 preserves the installed LED. The fixed drive
  // uses six pins even when a motor is unplugged; adding a sensor never rewires it.
  const pinUse=Object.fromEntries([['0','Serial RX'],['1','Serial TX'],['4','IN1'],['5','ENA'],['6','ENB'],['7','IN2'],['8','IN3'],['12','IN4'],['13','Встроенный LED']].map(([pin,owner])=>[pin,{owner,kind:'fixed'}]));
  if(robot.parts?.servo)pinUse['3']={owner:'Сервопривод',kind:'fixed'};
  if(explicit&&robot.parts?.auxServo)issue('aux-servo-unmapped','Дополнительный сервопривод не имеет подтверждённого вывода в фиксированной схеме; размещение новых каналов требует отдельной схемы.');
  function use(pin,id,role){
    if(pin===null){issue('pin-invalid','У канала '+id+' не указан допустимый вывод Uno для '+role+'.',[id]);return;}
    const old=pinUse[pin];if(old){issue('pin-conflict','Вывод '+(/^[0-9]/.test(pin)?'D':'')+pin+' уже занят: '+old.owner+'.',[id,...(old.id?[old.id]:[])]);return;}
    pinUse[pin]={owner:id,id,role,kind:'sensor'};
  }
  for(const line of lines)use(line.pin,line.id,'line');
  for(const range of ranges)for(const [role,pin]of Object.entries(range.pins))use(pin,range.id,role);
  if(explicit&&(ranges.some(r=>r.id!=='range-front-1'||r.part!==robot.parts?.sensor)||rear||ranges.filter(r=>r.side==='front').length>1))issue('reference-mount',SENSOR_MOUNT_NOTICE_V27,[], 'warning');
  const errors=issues.filter(x=>x.severity==='error');
  for(const channel of [...ranges,...lines])channel.usable=!errors.some(x=>x.ids.length===0||x.ids.includes(channel.id));
  const value=freeze({version:1,explicit,ranges,lines,primaryRangeId:ranges.find(r=>r.id==='range-front-1')?.id||ranges[0]?.id||null,frontLineCount:robot.parts?.lineSensor?frontCount(robot):0,rearLineCount:rear,lineArrayLength:rear?3+rear:robot.parts?.lineSensor?frontCount(robot):0,pinUse,issues,valid:errors.length===0});
  cache.set(robot,{key,value});return value;
}

/** Explicit UI proposal. Never silently drops a requested channel or steals a
 * pin. The caller must display issues and keep the old layout on !valid. */
export function makeSensorLayoutV27(robot={},options={}){
  const current=getSensorLayoutV27(robot),rangePart=options.rangePart||robot.parts?.sensor||'sensor-hcsr04';
  const counts=options.rangeCounts||Object.fromEntries(SENSOR_SIDES_V27.map(side=>[side,current.ranges.filter(r=>r.side===side).length]));
  const rearLineCount=options.rearLineCount??current.rearLineCount,ranges=[];
  for(const side of SENSOR_SIDES_V27)for(let i=1;i<=count(counts[side],2);i++){
    const id=`range-${side}-${i}`,previous=current.ranges.find(r=>r.id===id);
    ranges.push({id,part:options.rangePart||previous?.part||rangePart,pins:{},connected:previous?.connected!==false});
  }
  const draft={version:1,ranges:[],rearLineCount},reserved=getSensorLayoutV27({...robot,sensorLayoutV27:draft}).pinUse;
  const used=new Set(Object.keys(reserved)),pool=['9','10','2','11','A2','A3','A4','A5','A1','A0','3'];
  const allocate=()=>{const p=pool.find(p=>!used.has(p));if(p!==undefined)used.add(p);return p??null;};
  // Keep still-free pins of surviving IDs before allocating new channels.
  // Inserting a front channel must not take a side channel's existing pins.
  for(const channel of ranges){
    const previous=current.ranges.find(c=>c.id===channel.id&&c.part===channel.part),names=channel.part==='sensor-ping3'?['signal']:['trig','echo'];
    for(const name of names){const pin=previous?.pins?.[name];if(pin!==null&&pin!==undefined&&!used.has(pin)){channel.pins[name]=pin;used.add(pin);}}
  }
  for(const channel of ranges){
    const names=channel.part==='sensor-ping3'?['signal']:['trig','echo'];
    channel.pins=Object.fromEntries(names.map(name=>[name,channel.pins[name]??allocate()]));
  }
  const layout={version:1,ranges,rearLineCount},result=getSensorLayoutV27({...robot,sensorLayoutV27:layout});
  const requestErrors=SENSOR_SIDES_V27.filter(side=>counts[side]!==undefined&&(!Number.isInteger(counts[side])||counts[side]<0||counts[side]>2)).map(side=>({code:'range-count',severity:'error',ids:[],message:'На стороне «'+SENSOR_SIDE_LABELS_V27[side]+'» допускается 0, 1 или 2 дальномера.'}));
  return {layout,valid:result.valid&&requestErrors.length===0,issues:[...result.issues,...requestErrors]};
}
export function sensorLineChannelV27(robot,indexOrId){
  const lines=getSensorLayoutV27(robot).lines;return typeof indexOrId==='string'&&indexOrId.startsWith('line-')?lines.find(c=>c.id===indexOrId)||null:lines.find(c=>c.index===Number(indexOrId))||null;
}
export function sensorLinePinChannelV27(robot,pin){const normalized=normalizeSensorPinV27(pin);return getSensorLayoutV27(robot).lines.find(c=>c.pin===normalized)||null;}
export function sensorRangeChannelV27(robot,id){
  const layout=getSensorLayoutV27(robot),key=id===undefined||id===null||id===''?layout.primaryRangeId:String(id);
  return layout.ranges.find(c=>c.id===key)||null;
}
export function sensorRangePinChannelV27(robot,pin,{echoOnly=false}={}){
  const normalized=normalizeSensorPinV27(pin);if(normalized===null)return null;
  return getSensorLayoutV27(robot).ranges.find(c=>(c.part==='sensor-ping3'?c.pins.signal:c.pins.echo)===normalized||!echoOnly&&c.pins.trig===normalized)||null;
}
/** Geometric Studio reading remains available without supply, as in the
 * original simple distance API; that status is explicit, never a voltmeter. */
export function sensorRangeReadingV27(state={},id){
  const layout=getSensorLayoutV27(state.robot),channel=sensorRangeChannelV27(state.robot,id),legacy=!layout.explicit;
  const connected=channel?.connected!==false&&state.circuit?.sensorConnected!==false&&state.sim?.sensorConnected!==false;
  const sample=channel?state.sim?.rangeSensorsV27?.[channel.id]:null;
  const distance=sample?.distance??(legacy&&channel?.id===layout.primaryRangeId?state.sim?.distance:Infinity);
  const available=!!channel&&channel.usable&&connected&&Number.isFinite(distance);
  const powered=state.circuit?.powered!==false&&state.robot?.powerSwitchOn!==false;
  return {id:channel?.id||id||null,available,readable:available,distanceM:available?distance:null,distanceCm:available?distance*100:999,model:true,powered,legacy,reason:!channel?'not-installed':!channel.usable?'invalid-wiring':!connected?'disconnected':!Number.isFinite(distance)?'no-sample':!powered?'geometric-without-power':'geometric',ray:available?sample?.ray||(legacy?state.sim?.sensorRay:null)||null:null};
}
