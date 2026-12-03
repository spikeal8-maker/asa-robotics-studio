import {isAnalogLineSensorV19,isSmartAnalogLineSensorV19} from './line-sensor-v19.js';
import {isQtr1aV18,lineSensorCountV18,lineSensorPoweredV18} from './line-sensor-v18.js';
import {electronicsArtV14} from './electronics-art-v14.js';
import {ROBOT_PIN_MAP} from './program-runtime-v14.js';
import {routeCircuitWiresV15} from './circuit-routing-v15.js';
import {getSensorLayoutV27,normalizeSensorPinV27,sensorLayoutKeyV27} from './sensor-layout-v27.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
let serial=0;
const UNO={width:78.74,height:58.816875,pins:{'5':[58.6581,5.08],'6':[56.1181,5.08],'4':[61.1981,5.08],'7':[53.5781,5.08],'8':[49.6094,5.08],'12':[39.4494,5.08],'9':[47.0694,5.08],'10':[44.5294,5.08],'3':[63.7381,5.08],'2':[66.2781,5.08],'11':[41.9894,5.08],A0:[58.6581,53.2606],A1:[61.1981,53.2606],A2:[63.7381,53.2606],A3:[66.2781,53.2606],A4:[68.8181,53.2606],A5:[71.3581,53.2606],VCC:[46.0375,53.2606],GND:[48.5775,53.2606],VIN:[53.6575,53.2606]}};
const DRIVER={width:43,height:43,pins:{VIN:[5.23,8.38],GND:[5.23,13.46],VCC:[5.23,18.54],OUT1:[10.85,4.07],OUT2:[15.93,4.07],OUT3:[11.7,38.78],OUT4:[16.78,38.78],IN1:[4.84,24.58],IN2:[4.84,27.12],IN3:[4.84,29.66],IN4:[4.84,32.2],ENA:[4.84,22.04],ENB:[4.84,34.74]}};
const slots={board:'controller',driver:'driver',battery:'battery','motor-left':'motorLeft','motor-right':'motorRight',sensor:'sensor','line-sensor':'lineSensor',servo:'servo'};
const sensorChannel=(state,id)=>/^(?:range-(?:front|left|right|rear)-[12]|line-front-[123]|line-rear-[12])$/.test(id)&&state.robot?.sensorLayoutV27!==undefined?[...getSensorLayoutV27(state.robot).ranges,...getSensorLayoutV27(state.robot).lines].find(channel=>channel.id===id):null;
const installed=(state,id)=>state.robot?.manipulator?['board','arm-power','joint-1','joint-2','joint-3','joint-4','gripper'].includes(id):sensorChannel(state,id)?true:state.robot?.parts?!!state.robot.parts[slots[id]]:true;
const connectionFlag=id=>id.startsWith('range-')?'sensorConnected':/^line-(?:front|rear)-/.test(id)?'lineSensorConnected':{'motor-left':'motorLeft','motor-right':'motorRight',sensor:'sensorConnected','line-sensor':'lineSensorConnected'}[id];
const pinLabel=pin=>pin==null?'не назначен':String(pin).startsWith('A')?String(pin):'D'+pin;

export function circuitLayoutV14(state={}) {
  if(state.robot?.manipulator)return manipulatorCircuitLayoutV15(state);
  if(state.robot?.sensorLayoutV27!==undefined)return spatialCircuitLayoutV29(state);
  return fixedRobotCircuitLayoutV14(state);
}
function fixedRobotCircuitLayoutV14(state,route=true){
  const b=state.robot?.specs?.battery||{},single=/ping/i.test(state.robot?.parts?.sensor||'');
  let battery=b.batteryType==='9v'?'battery-9v':b.batteryType==='aa'?'battery-holder-aa-'+([2,3,4,6,8].includes(b.count)?b.count:2):'battery-2x18650';
  const batteryCount=b.batteryType==='aa'&&[2,3,4,6,8].includes(b.count)?b.count:2,batteryViewWidth=battery==='battery-9v'?295:485+(batteryCount-2)*202,batteryViewHeight=battery==='battery-9v'?659:843,batteryAspect=battery==='battery-2x18650'?42/77:batteryViewWidth/batteryViewHeight,batteryWidth=Math.min(235,165*batteryAspect),batteryHeight=batteryWidth/batteryAspect;
  const board={id:'board',asset:'arduino-uno',label:'Arduino Uno',x:350,y:240,w:275,h:205};
  const driver={id:'driver',asset:'l298n-motor-driver',label:'Драйвер L298N',x:690,y:320,w:158,h:158};
  const components=[board,driver,{id:'sensor',asset:single?'ultrasonic-sensor':'ultrasonic-hc-sr04',label:single?'PING))) · D9':'HC-SR04 · D9 / D10',x:120,y:100,w:175,h:single?103:98},{id:'motor-left',asset:'gearmotor',label:'Левый мотор',x:920,y:180,w:84,h:132},{id:'motor-right',asset:'gearmotor',label:'Правый мотор',x:920,y:475,w:84,h:132},{id:'battery',asset:battery,label:(b.voltage||7.4).toLocaleString('ru-RU')+' В · '+(b.batteryType==='9v'?'Крона':b.batteryType==='aa'?(b.count||2)+' × AA':'2 × 18650'),x:65,y:475,w:batteryWidth,h:batteryHeight},{id:'servo',asset:'servo-motor',label:'Сервопривод · D3',x:505,y:535,w:42,h:108}];
  const count=lineSensorCountV18(state.robot),analog=isAnalogLineSensorV19(state.robot?.parts?.lineSensor),smart=isSmartAnalogLineSensorV19(state.robot?.parts?.lineSensor),analogLabel=smart?'TCRT5000 AO':'QTR-1A';
  for(let i=0;i<count;i++)components.push(analog?{id:'line-sensor',instance:i,kind:smart?'smart-tcrt-ao':'qtr-1a',output:'AO',label:analogLabel+' · A'+i,x:55+i*82,y:310,w:44,h:74}:{id:'line-sensor',instance:i,asset:'line-sensor-ky033',output:'DO',label:'KY-033 · A'+i,x:60+i*64,y:310,w:36,h:90});
  function point(id,pin){const c=components.find(c=>c.id===id),meta=id==='board'?UNO:DRIVER;const p=meta.pins[pin];return [c.x+c.w*p[0]/meta.width,c.y+c.h*p[1]/meta.height];}
  const wires=[];const wire=(id,from,to,via,color='#6472b4',owners=[])=>wires.push({id,from,to,via,color,owners,net:/gnd|ground/.test(id)?'GND':/battery-vin|arduino-vin/.test(id)?'VIN':/power|5v/.test(id)?'5V':id});
  const upperPins=['5','6','4','7','8','12'];const destinations=['ENA','ENB','IN1','IN2','IN3','IN4'];
  upperPins.forEach((p,i)=>{const a=point('board',p),b=point('driver',destinations[i]),lane=205-i*11,side=650+i*5;wire('D'+p,a,b,[[a[0],lane],[side,lane],[side,b[1]]],['#5577c4','#429e8b','#af8c44','#9571b8','#778693','#ba7758'][i],['board','driver']);});
  const sensor=components.find(c=>c.id==='sensor');
  const sPoint=name=>{const mm=single?{GND:19.87,VCC:22.41,TRIG:24.95,ECHO:24.95}:{VCC:18.57,TRIG:21.11,ECHO:23.65,GND:26.19};return [sensor.x+sensor.w*mm[name]/(single?44.83:44.63),sensor.y+sensor.h*(single?1:25.04/25.1)];};
  for(const [p,name,lane]of [['9','TRIG',63],['10','ECHO',76]]){if(single&&name==='ECHO')continue;const a=point('board',p),b=sPoint(name);wire('D'+p,a,b,[[a[0],lane],[b[0],lane]],name==='TRIG'?'#3195a4':'#8769c1',['board','sensor']);}
  const vcc=point('board','VCC'),gnd=point('board','GND'),vin=point('board','VIN');
  wire('range-5v',vcc,sPoint('VCC'),[[vcc[0],466],[310,466],[310,218],[sPoint('VCC')[0],218]],'#d56769',['board','sensor']);
  wire('range-gnd',gnd,sPoint('GND'),[[gnd[0],680],[325,680],[325,225],[sPoint('GND')[0],225]],'#71818c',['board','sensor']);
  for(let i=0;i<count;i++){
    const c=components.find(c=>c.id==='line-sensor'&&c.instance===i),out=[c.x+(analog?c.w*5/6:26),c.y],power=[c.x+(analog?c.w/2:18),c.y],ground=[c.x+(analog?c.w/6:10),c.y],lp=point('board','A'+i);
    c.terminals={GND:ground,VIN:power,[c.output]:out};
    wire('line-'+i,lp,out,[[lp[0],493+i*9],[249+i*15,493+i*9],[249+i*15,284-i*8],[out[0],284-i*8]],['#518cad','#ab7aba','#459b8d'][i],['board','line-sensor']);
    Object.assign(wires.at(-1),{output:c.output,fromRef:['board','A'+i],toRef:['line-sensor',i,c.output],label:(analog?analogLabel+' · AO':'KY-033 · DO')+' → Arduino A'+i});
    wire('line-power-'+i,vcc,power,[[vcc[0],466],[30,466],[30,273],[power[0],273]],'#d56769',['board','line-sensor']);
    Object.assign(wires.at(-1),{fromRef:['board','5V'],toRef:['line-sensor',i,'VIN']});
    wire('line-ground-'+i,gnd,ground,[[gnd[0],680],[20,680],[20,263],[ground[0],263]],'#71818c',['board','line-sensor']);
    Object.assign(wires.at(-1),{fromRef:['board','GND'],toRef:['line-sensor',i,'GND']});
  }
  const batteryComponent=components.find(c=>c.id==='battery');
  const batteryScale=Math.min(batteryComponent.w/batteryViewWidth,batteryComponent.h/batteryViewHeight),batteryOffsetX=(batteryComponent.w-batteryViewWidth*batteryScale)/2,batteryOffsetY=(batteryComponent.h-batteryViewHeight*batteryScale)/2;
  const batteryPoint=(x,y)=>[batteryComponent.x+batteryOffsetX+x*batteryScale,batteryComponent.y+batteryOffsetY+y*batteryScale];
  const batteryPositive=batteryPoint(battery==='battery-9v'?133:260.5+(batteryCount-2)*101,battery==='battery-9v'?5:16.25);
  const batteryNegative=batteryPoint(battery==='battery-9v'?162:224.5+(batteryCount-2)*101,battery==='battery-9v'?5:16.25);
  wire('battery-vin',batteryPositive,point('driver','VIN'),[[batteryPositive[0],455],[674,455],[674,point('driver','VIN')[1]]],'#d56769',['battery','driver']);
  wire('battery-gnd',batteryNegative,point('driver','GND'),[[batteryNegative[0],680],[665,680],[665,point('driver','GND')[1]]],'#71818c',['battery','driver']);
  wire('arduino-vin',vin,batteryPositive,[[vin[0],455],[batteryPositive[0],455]],'#d56769',['board','battery']);
  wire('arduino-gnd',gnd,batteryNegative,[[gnd[0],680],[batteryNegative[0],680]],'#71818c',['board','battery']);
  wire('logic-5v',vcc,point('driver','VCC'),[[vcc[0],466],[661,466],[661,point('driver','VCC')[1]]],'#d56769',['board','driver']);
  for(const [id,out1,out2]of [['motor-left','OUT1','OUT2'],['motor-right','OUT3','OUT4']]){const c=components.find(c=>c.id===id);[out1,out2].forEach((pin,k)=>{const a=point('driver',pin),b=[c.x+c.w*10.33/43.52,c.y+c.h*(k?50.42:47.88)/68.58],lane=id==='motor-left'?275+k*10:530+k*10;wire(id+'-'+k,a,b,[[a[0],lane],[886+k*9,lane],[886+k*9,b[1]]],k?'#71818c':'#d56769',['driver',id]);});}
  const servo=components.find(c=>c.id==='servo'),servoPoint=x=>[servo.x+servo.w*x/15.2,servo.y+servo.h*3.2797/39.1668];
  wire('servo-signal',point('board','3'),servoPoint(9.1452),[[point('board','3')[0],126],[631,126],[631,522],[servoPoint(9.1452)[0],522]],'#c39843',['board','servo']);
  wire('servo-power',vcc,servoPoint(7.2531),[[vcc[0],466],[servoPoint(7.2531)[0],466]],'#d56769',['board','servo']);
  wire('servo-ground',gnd,servoPoint(5.361),[[gnd[0],680],[servoPoint(5.361)[0],680]],'#71818c',['board','servo']);
  return {components,wires:route?routeCircuitWiresV15(components,wires):wires,point,pinMap:ROBOT_PIN_MAP,mode:'robot'};
}

/** Additional channels extend the existing fixed diagram. Components remain
 * ASA artwork and every signal terminates at the corresponding visible pad;
 * neither a free-form circuit nor an electrical solver is introduced. */
function spatialCircuitLayoutV29(state){
  const layout=getSensorLayoutV27(state.robot),legacyRobot={...state.robot};delete legacyRobot.sensorLayoutV27;
  const base=fixedRobotCircuitLayoutV14({...state,robot:legacyRobot},false),shift=240,height=1010;
  const kept=id=>id!=='sensor'&&id!=='line-sensor',move=p=>[p[0],p[1]+shift];
  const components=base.components.filter(c=>kept(c.id)).map(c=>({...c,y:c.y+shift}));
  const wires=base.wires.filter(w=>w.owners.every(kept)).map(w=>({...w,from:move(w.from),to:move(w.to),via:w.via.map(move)}));
  function point(id,pin){const c=components.find(c=>c.id===id),meta=id==='board'?UNO:DRIVER,p=meta.pins[id==='board'?normalizeSensorPinV27(pin)||pin:pin];return c&&p?[c.x+c.w*p[0]/meta.width,c.y+c.h*p[1]/meta.height]:null;}
  const vcc=point('board','VCC'),gnd=point('board','GND');
  const wire=(id,from,to,color,channel,role,net=id)=>{if(!from||!to)return;wires.push({id,from,to,via:[],color,net,owners:['board',channel.id],enabled:channel.usable&&channel.connected,channelId:channel.id,sensorKind:channel.id.startsWith('range-')?'range':'line',role});};
  for(const [index,channel] of layout.ranges.entries()){
    const single=channel.part==='sensor-ping3',pins=Object.entries(channel.pins),name=(single?'PING)))':'HC-SR04'),label=channel.label+' · '+name,component={id:channel.id,channelId:channel.id,selectionId:'sensor',asset:single?'ultrasonic-sensor':'ultrasonic-hc-sr04',label,description:label+' · '+pins.map(([role,pin])=>(role==='signal'?'SIG':role.toUpperCase())+' '+pinLabel(pin)).join(' / ')+(channel.connected?'':' · отключён'),labelLines:[label,pins.map(([role,pin])=>(role==='signal'?'SIG':role.toUpperCase())+' '+pinLabel(pin)).join(' / ')],x:65+(index%4)*250,y:60+Math.floor(index/4)*145,w:145,h:145*(single?103:98)/175};
    const terminal=name=>{const mm=single?{GND:19.87,VCC:22.41,SIG:24.95}:{VCC:18.57,TRIG:21.11,ECHO:23.65,GND:26.19};return [component.x+component.w*mm[name]/(single?44.83:44.63),component.y+component.h*(single?1:25.04/25.1)];};
    component.terminals=Object.fromEntries((single?['GND','VCC','SIG']:['GND','VCC','TRIG','ECHO']).map(name=>[name,terminal(name)]));components.push(component);
    for(const [role,pin] of pins){const from=point('board',pin),output=role==='signal'?'SIG':role.toUpperCase(),to=component.terminals[output];if(!channel.usable||!from)continue;wire(channel.id+'-'+role,from,to,role==='echo'?'#8769c1':'#3195a4',channel,output);Object.assign(wires.at(-1),{signal:true,fromRef:['board',pin],toRef:[channel.id,output],shortLabel:pinLabel(pin)+' → '+output,label:'Arduino '+pinLabel(pin)+' → '+label+' · '+output});}
    for(const [role,from,to,color,net]of [['power',vcc,component.terminals.VCC,'#d56769','5V'],['ground',gnd,component.terminals.GND,'#71818c','GND']]){wire(channel.id+'-'+role,from,to,color,channel,role,net);Object.assign(wires.at(-1),{fromRef:['board',net],toRef:[channel.id,role==='power'?'VCC':'GND'],label:net+' → '+label});}
  }
  for(const channel of layout.lines){
    const analog=isAnalogLineSensorV19(channel.part),smart=isSmartAnalogLineSensorV19(channel.part),type=analog?smart?'TCRT5000 AO':'QTR-1A':'KY-033',label=(channel.side==='rear'?'Задний':'Передний')+' '+channel.ordinal+' · '+channel.pin,component={id:channel.id,channelId:channel.id,selectionId:'line-sensor',instance:channel.index,side:channel.side,output:analog?'AO':'DO',label,description:label+' · '+type,labelLines:[label,type+' · '+(analog?'AO':'DO')],x:55+(channel.ordinal-1)*100,y:channel.side==='rear'?575:430,w:analog?44:36,h:analog?74:90,...(analog?{kind:smart?'smart-tcrt-ao':'qtr-1a'}:{asset:'line-sensor-ky033'})};
    const out=[component.x+(analog?component.w*5/6:26),component.y],power=[component.x+(analog?component.w/2:18),component.y],ground=[component.x+(analog?component.w/6:10),component.y];component.terminals={GND:ground,VIN:power,[component.output]:out};components.push(component);
    const from=point('board',channel.pin);if(channel.usable&&from){wire(channel.id+'-signal',from,out,['#518cad','#ab7aba','#459b8d','#b47946','#6077ad'][channel.index],channel,component.output);Object.assign(wires.at(-1),{signal:true,output:component.output,fromRef:['board',channel.pin],toRef:[channel.id,component.output],shortLabel:channel.pin+' → '+component.output,label:'Arduino '+channel.pin+' → '+label+' · '+component.output});}
    for(const [role,from,to,color,net]of [['power',vcc,power,'#d56769','5V'],['ground',gnd,ground,'#71818c','GND']]){wire(channel.id+'-'+role,from,to,color,channel,role,net);Object.assign(wires.at(-1),{fromRef:['board',net],toRef:[channel.id,role==='power'?'VIN':'GND'],label:net+' → '+label});}
  }
  const primary=layout.ranges.find(c=>c.id===layout.primaryRangeId),pin=role=>primary?.pins[primary.part==='sensor-ping3'?'signal':role]??null,line=Array.from({length:layout.lineArrayLength},(_,i)=>layout.lines.find(c=>c.index===i)?.pin??null);
  return {components,wires:routeCircuitWiresV15(components,wires,{height}),point,pinMap:{...ROBOT_PIN_MAP,trig:pin('trig'),echo:pin('echo'),line,ranges:Object.fromEntries(layout.ranges.map(c=>[c.id,{...c.pins}]))},mode:'robot',spatial:true,sensorIssues:layout.issues,viewBox:'0 32 1040 '+(height-32),height,centerY:32+(height-32)/2};
}
function sensorConnectionInfoV29(robot){
  const layout=getSensorLayoutV27(robot),ranges=layout.ranges.map(c=>c.label+' '+(c.part==='sensor-ping3'?'PING)))':'HC-SR04')+': '+Object.entries(c.pins).map(([role,pin])=>(role==='signal'?'SIG':role.toUpperCase())+' '+pinLabel(pin)).join(', ')+(c.connected?'':' (отключён)')).join('; '),lines=layout.lines.map(c=>c.label+': '+c.pin+' '+(isAnalogLineSensorV19(c.part)?'AO':'DO')).join('; ');
  return 'Дальномеры: '+(ranges||'не установлены')+'. Линия: '+(lines||'не установлена')+'.';
}
function componentLabelV29(c){return c.labelLines?c.labelLines.map((text,index)=>`<tspan x="${c.x+c.w/2}" dy="${index?15:0}">${esc(text)}</tspan>`).join(''):esc(c.label);}

export const MANIPULATOR_PIN_MAP_V15=Object.freeze({joints:Object.freeze([3,5,6,9]),gripper:10});

function manipulatorCircuitLayoutV15(state){
  const board={id:'board',asset:'arduino-uno',label:'Arduino Uno',x:130,y:375,w:300,h:300*UNO.height/UNO.width};
  const supply={id:'arm-power',kind:'regulated-power',label:'Источник питания приводов',x:140,y:120,w:170,h:95};
  const jointLabels=['J1 · основание','J2 · плечо',state.robot.manipulator.kind==='parallel'?'J3 · параллелограмм':'J3 · локоть','J4 · кисть','Захват'];
  const components=[board,supply,...Array.from({length:5},(_,i)=>({id:i===4?'gripper':'joint-'+(i+1),asset:'servo-motor',label:jointLabels[i],x:465+i*110,y:350,w:48,h:48*39.1668/15.2,joint:i===4?'gripper':i}))];
  const point=(id,pin)=>{
    const component=components.find(c=>c.id===id);
    if(id==='board'){const p=UNO.pins[pin];return[component.x+component.w*p[0]/UNO.width,component.y+component.h*p[1]/UNO.height];}
    if(id==='arm-power')return[component.x+(pin==='VCC'?60:110),component.y+component.h-10];
    const x={SIGNAL:9.1452,VCC:7.2531,GND:5.361}[pin];return[component.x+component.w*x/15.2,component.y+component.h*3.2797/39.1668];
  };
  const wires=[],wire=(id,fromRef,toRef,color,net,label,shortLabel)=>wires.push({id,from:point(...fromRef),to:point(...toRef),via:[],color,net,label,shortLabel,fromRef,toRef,owners:[fromRef[0],toRef[0]]});
  components.slice(2).forEach((component,i)=>{
    const pin=i===4?MANIPULATOR_PIN_MAP_V15.gripper:MANIPULATOR_PIN_MAP_V15.joints[i],name=i===4?'Захват':'J'+(i+1);
    wire(component.id+'-signal',['board',String(pin)],[component.id,'SIGNAL'],['#c09843','#5577c4','#429e8b','#8769c1','#3195a4'][i],'D'+pin,'Arduino D'+pin+' → '+name+' · сигнал','D'+pin+' → '+name);
    wire(component.id+'-power',['arm-power','VCC'],[component.id,'VCC'],'#d56769','5V','Внешние 5 В → '+name+' · питание');
    wire(component.id+'-ground',['arm-power','GND'],[component.id,'GND'],'#71818c','GND','Общая земля → '+name+' · GND');
  });
  wire('arduino-external-5v',['arm-power','VCC'],['board','VCC'],'#d56769','5V','Внешние 5 В → Arduino 5V');
  wire('arduino-common-ground',['arm-power','GND'],['board','GND'],'#71818c','GND','Общая земля источника и Arduino');
  return{components,wires:routeCircuitWiresV15(components,wires),point,pinMap:MANIPULATOR_PIN_MAP_V15,mode:'manipulator'};
}

function componentArt(component){
  const c=component;
  if(c.kind==='smart-tcrt-ao')return `<g aria-label="TCRT5000 аналоговый: GND, питание 5 В, AO" data-art-origin="studio-authored-symbol"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3" fill="#267859" stroke="#185842"/><rect x="${c.x+6}" y="${c.y+c.h*.65}" width="${c.w-12}" height="16" rx="3" fill="#252b33"/><circle cx="${c.x+15}" cy="${c.y+c.h*.65+8}" r="4" fill="#60718a"/><circle cx="${c.x+29}" cy="${c.y+c.h*.65+8}" r="4" fill="#171e25"/><rect x="${c.x+c.w/2-4}" y="${c.y+30}" width="8" height="4" fill="#d5c2a2"/>${['GND','+','S'].map((name,i)=>`<circle cx="${c.x+c.w*(i+.5)/3}" cy="${c.y}" r="3" fill="#d8b96c"/><text x="${c.x+c.w*(i+.5)/3}" y="${c.y+13}" text-anchor="middle" fill="#fff" font-size="7">${name}</text>`).join('')}</g>`;
  if(c.kind==='qtr-1a')return `<g aria-label="QTR-1A: GND, VIN 5 В, аналоговый выход AO" data-art-origin="studio-authored-symbol"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3" fill="#ab3945" stroke="#792d37"/><circle cx="${c.x+c.w/2}" cy="${c.y+c.h*.36}" r="6" fill="#fff" stroke="#e3b970" stroke-width="2"/><rect x="${c.x+9}" y="${c.y+c.h*.57}" width="${c.w-18}" height="16" rx="3" fill="#252b33"/><circle cx="${c.x+17}" cy="${c.y+c.h*.57+8}" r="4" fill="#d0d8dc"/><circle cx="${c.x+28}" cy="${c.y+c.h*.57+8}" r="4" fill="#191d24"/>${['GND','VIN','AO'].map((name,i)=>`<circle cx="${c.x+c.w*(i+.5)/3}" cy="${c.y}" r="3" fill="#d8b96c"/><text x="${c.x+c.w*(i+.5)/3}" y="${c.y+13}" text-anchor="middle" fill="#fff" font-size="7">${name}</text>`).join('')}</g>`;
  if(c.kind!=='regulated-power')return `<image x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" href="${electronicsArtV14(c.asset)}"/>`;
  return `<g aria-label="Стабилизированный внешний источник 5 В"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="12" fill="#eff3f7" stroke="#9caec1" stroke-width="1.5"/><text x="${c.x+c.w/2}" y="${c.y+36}" text-anchor="middle" fill="#334961" font-family="Arial, sans-serif" font-size="22" font-weight="600">5 В DC</text><text x="${c.x+60}" y="${c.y+65}" text-anchor="middle" fill="#b35259" font-size="13">+</text><text x="${c.x+110}" y="${c.y+65}" text-anchor="middle" fill="#5c6f80" font-size="13">−</text><circle cx="${c.x+60}" cy="${c.y+c.h-10}" r="4" fill="#d56769"/><circle cx="${c.x+110}" cy="${c.y+c.h-10}" r="4" fill="#71818c"/></g>`;
}

function wireLabel(wire){
  const mapped={D5:'D5 → ENA · скорость левого мотора',D6:'D6 → ENB · скорость правого мотора',D4:'D4 → IN1',D7:'D7 → IN2',D8:'D8 → IN3',D12:'D12 → IN4',D9:'D9 → TRIG / SIG · дальномер',D10:'D10 → ECHO · дальномер','servo-signal':'D3 → сигнал сервопривода'};
  return mapped[wire.id]||wire.net||wire.id;
}

export function createCircuitV14(container,options={}){
  let state=options.state,signature='',scale=1,offset={x:0,y:0},pan=null,centerY=355;const uid=++serial,mini=!!options.mini;
  container.classList.add('circuit-view','circuit-v14');if(mini)container.classList.add('circuit-view--mini');
  function draw(){const layout=circuitLayoutV14(state),{components,wires}=layout;centerY=layout.centerY||355;
    const visible=c=>installed(state,c.id),activeWires=wires.filter(w=>w.enabled!==false&&w.owners.every(id=>installed(state,id))&&w.owners.every(id=>state.circuit?.[connectionFlag(id)]!==false)),arm=layout.mode==='manipulator';
    const pathOf=w=>[w.from,...w.via,w.to].map((p,i)=>(i?'L':'M')+p.map(v=>v.toFixed(2)).join(' ')).join(' ');
    const wirePaths=activeWires.map(w=>`<g class="circuit-wire-group" data-wire="${w.id}"><title>${esc(w.label||wireLabel(w))}</title><path d="${pathOf(w)}" fill="none" stroke="#fff" stroke-width="5.4" stroke-linejoin="round"/><path d="${pathOf(w)}" fill="none" stroke="${w.color}" stroke-width="1.9" stroke-linejoin="round" opacity=".94"/></g>`).join('');
    const terminalMarks=activeWires.map(w=>`<g data-terminal-wire="${w.id}"><title>${esc(w.label||wireLabel(w))}</title><circle cx="${w.from[0]}" cy="${w.from[1]}" r="2.3" fill="${w.color}"/><circle cx="${w.to[0]}" cy="${w.to[1]}" r="2.3" fill="${w.color}"/></g>`).join('');
    const signalLabels=activeWires.filter(w=>w.signal||/^D\d+$/.test(w.id)||(/^joint-\d+-signal$/.test(w.id))||w.id==='gripper-signal').map(w=>{
      const pts=[w.from,...w.via,w.to],segments=pts.slice(1).map((b,i)=>({a:pts[i],b,length:Math.abs(b[0]-pts[i][0])})).filter(s=>s.length>54&&s.a[1]===s.b[1]).sort((a,b)=>b.length-a.length),s=segments[0];
      return s?`<text x="${(s.a[0]+s.b[0])/2}" y="${s.a[1]-4}" text-anchor="middle" fill="${w.color}" font-size="10" font-weight="600" stroke="#fff" stroke-width="3" paint-order="stroke" pointer-events="none">${esc(w.shortLabel||w.id)}</text>`:'';
    }).join('');
    const parts=components.map(c=>`<g class="circuit-part ${visible(c)?'':'is-missing'}" data-part="${c.selectionId||c.id}"${c.channelId?` data-sensor-channel="${c.channelId}"${c.instance!==undefined?` data-sensor-index="${c.instance}"`:""}`:""} role="button" tabindex="0" aria-label="${esc(c.description||c.label)}">${c.description?`<title>${esc(c.description)}</title>`:""}<rect class="circuit-selection" x="${c.x-7}" y="${c.y-7}" width="${c.w+14}" height="${c.h+14}" rx="7"/>${visible(c)?componentArt(c):`<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="6" fill="#eff3f7" stroke="#aab7c7" stroke-dasharray="5 4"/><text x="${c.x+c.w/2}" y="${c.y+c.h/2}" text-anchor="middle" class="circuit-meta">Не установлен</text>`}<text x="${c.x+c.w/2}" y="${c.y+c.h+22}" text-anchor="middle" class="circuit-meta" stroke="#fff" stroke-width="4" paint-order="stroke">${componentLabelV29(c)}</text>${c.id==='motor-left'||c.id==='motor-right'?`<text x="${c.x+c.w/2}" y="${c.y-12}" text-anchor="middle" data-motor-readout="${c.id}" class="circuit-motor-readout">0%</text>`:c.id==='servo'?`<text x="${c.x+c.w/2}" y="${c.y-12}" text-anchor="middle" data-servo-readout class="circuit-motor-readout">0°</text>`:c.joint!==undefined?`<text x="${c.x+c.w/2}" y="${c.y+c.h+39}" text-anchor="middle" data-joint-readout="${c.joint}" class="circuit-motor-readout">0°</text>`:''}</g>`).join('');
    const connectionInfo=arm?'J1 D3 · J2 D5 · J3 D6 · J4 D9 · захват D10. Все приводы получают 5 В от отдельного источника. GND Arduino соединён с общей землёй источника и приводов.':'ENA D5 · ENB D6 · IN1 D4 · IN2 D7 · IN3 D8 · IN4 D12. '+sensorConnectionInfoV29(state.robot)+' Сервопривод D3. Общая земля объединяет все модули.';
    container.innerHTML=`<svg class="circuit-svg" viewBox="${layout.viewBox||'0 32 1040 710'}" role="img" aria-label="${arm?'Схема манипулятора: Arduino Uno, пять сервоприводов и отдельное питание 5 В':'Стандартная схема: Arduino Uno, L298N, моторы, дальномер и датчики линии'}"><defs><pattern id="cgrid${uid}" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#d2dbe7"/></pattern></defs><rect x="0" y="0" width="1040" height="${layout.height||750}" fill="url(#cgrid${uid})"/><g class="circuit-scene"><g class="circuit-wires">${wirePaths}</g><g class="circuit-components">${parts}</g><g class="circuit-terminals">${terminalMarks}</g><g class="circuit-net-labels">${signalLabels}</g></g></svg><div class="circuit-power-label"><span></span><b>${arm?'Схема манипулятора':'Стандартная схема'}</b></div>${mini?'':`<div class="circuit-v14-caption"><span data-circuit-mode></span><button type="button" data-circuit-fit aria-label="Показать схему целиком" title="Показать схему целиком">Вписать</button></div><details class="circuit-info"><summary>Подключения</summary><p>Схема фиксирована. Детали соответствуют сборке робота.</p><p>${esc(connectionInfo)}</p>${layout.sensorIssues?.some(i=>i.severity==='error')?`<p role="alert">${layout.sensorIssues.filter(i=>i.severity==='error').map(i=>esc(i.message)).join(' ')}</p>`:''}<p>Пересечение с белым разрывом — это независимые провода. Цветные точки отмечают контакты компонентов.</p><p>Это логическая модель сигналов: токи и просадка напряжения не рассчитываются.${arm?'':' Питание сервопривода в реальной сборке требует источника 5 В с подходящим током.'}</p><p>SVG компонентов — ASA Lab.${arm?'':' 18650 адаптирован из держателя 2×AA; изображения KY-033 и QTR-1A созданы для Studio. QTR-1A показан условным символом с обозначенными контактами.'}</p></details>`}`;transform();
  }
  function transform(){container.querySelector('.circuit-scene')?.setAttribute('transform',`translate(${offset.x+520} ${offset.y+centerY}) scale(${scale}) translate(-520 ${-centerY})`);}
  function setState(next){state=next;const key=JSON.stringify([state.robot?.parts,state.robot?.lineSensorCount,state.robot?.sensorLayoutV27===undefined?null:sensorLayoutKeyV27(state.robot),state.robot?.specs?.battery,state.robot?.manipulator?.kind,state.circuit?.motorLeft,state.circuit?.motorRight,state.circuit?.sensorConnected,state.circuit?.lineSensorConnected]);if(key!==signature){signature=key;draw();}const active=state.robot?.manipulator?state.circuit?.powered!==false&&state.robot?.powerSwitchOn!==false:lineSensorPoweredV18(state);container.classList.toggle('circuit-is-powered',active);const label=container.querySelector('.circuit-power-label b');if(label)label.textContent=active?(state.sim?.running?'Схема работает':state.robot?.manipulator?'Схема манипулятора':'Стандартная схема'):'Питание отключено';const servoReadout=container.querySelector('[data-servo-readout]');if(servoReadout){const servoPowered=active&&state.robot?.accessoryPowerOn!==false;servoReadout.textContent=servoPowered?Math.round(state.sim?.servoAngle||0)+'°':'Пит. —';servoReadout.setAttribute('aria-label',servoPowered?'Угол сервопривода':'Питание сервопривода отключено');}const mode=container.querySelector('[data-circuit-mode]');if(mode)mode.textContent=state.program?.control==='arduino'?'Arduino · управление выводами':'Упрощённый режим · схема фиксирована';container.querySelectorAll('[data-motor-readout]').forEach(el=>{const speed=state.sim?.[el.dataset.motorReadout==='motor-left'?'left':'right']||0;el.textContent=Math.round(speed*100)+'%';});container.querySelectorAll('[data-joint-readout]').forEach(el=>{const key=el.dataset.jointReadout;el.textContent=key==='gripper'?Math.round((state.robot?.manipulator?.gripper||0)*100)+'%':Math.round(state.robot?.manipulator?.angles?.[+key]||0)+'°';});}
  function selectPart(part){options.onSelect?.({kind:'part',id:part.dataset.part,...(part.dataset.sensorChannel?{sensorChannelId:part.dataset.sensorChannel}:{}),...(part.dataset.sensorIndex!==undefined?{sensorIndex:Number(part.dataset.sensorIndex)}:{})});}
  function click(e){if(pan?.moved)return;if(e.target.closest('[data-circuit-fit]')){fit();return;}const part=e.target.closest('[data-part]');if(part)selectPart(part);}
  function keydown(e){if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-part]')){e.preventDefault();selectPart(e.target.closest('[data-part]'));}}
  function down(e){if(e.button!==0||!e.target.closest('.circuit-svg'))return;pan={x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y,moved:false};container.setPointerCapture?.(e.pointerId);}
  function move(e){if(!pan)return;const dx=e.clientX-pan.x,dy=e.clientY-pan.y;if(Math.abs(dx)+Math.abs(dy)>5)pan.moved=true;const ratio=1040/Math.max(1,container.getBoundingClientRect().width);offset={x:pan.ox+dx*ratio,y:pan.oy+dy*ratio};transform();}
  function up(){setTimeout(()=>{pan=null;},0);}
  function wheel(e){if(!e.target.closest('.circuit-svg'))return;e.preventDefault();zoom(-e.deltaY/180);}
  function zoom(amount){scale=clamp(scale*Math.exp(amount*.18),.5,4);transform();}
  function fit(){scale=1;offset={x:0,y:0};transform();}
  const listeners={click,keydown,pointerdown:down,pointermove:move,pointerup:up,pointercancel:up};for(const [name,fn]of Object.entries(listeners))container.addEventListener(name,fn);container.addEventListener('wheel',wheel,{passive:false});setState(state);
  return {setState,zoom,fit,dispose(){for(const [name,fn]of Object.entries(listeners))container.removeEventListener(name,fn);container.removeEventListener('wheel',wheel);container.innerHTML='';container.classList.remove('circuit-view','circuit-view--mini','circuit-v14');}};
}
