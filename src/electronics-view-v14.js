import {electronicsArtV14} from './electronics-art-v14.js';
import {ROBOT_PIN_MAP} from './program-runtime-v14.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
let serial=0;
const UNO={width:78.74,height:58.816875,pins:{'5':[58.6581,5.08],'6':[56.1181,5.08],'4':[61.1981,5.08],'7':[53.5781,5.08],'8':[49.6094,5.08],'12':[39.4494,5.08],'9':[47.0694,5.08],'10':[44.5294,5.08],'3':[63.7381,5.08],A0:[58.6581,53.2606],A1:[61.1981,53.2606],A2:[63.7381,53.2606],VCC:[46.0375,53.2606],GND:[48.5775,53.2606],VIN:[53.6575,53.2606]}};
const DRIVER={width:43,height:43,pins:{VIN:[5.23,8.38],GND:[5.23,13.46],VCC:[5.23,18.54],OUT1:[10.85,4.07],OUT2:[15.93,4.07],OUT3:[11.7,38.78],OUT4:[16.78,38.78],IN1:[4.84,24.58],IN2:[4.84,27.12],IN3:[4.84,29.66],IN4:[4.84,32.2],ENA:[4.84,22.04],ENB:[4.84,34.74]}};
const slots={board:'controller',driver:'driver',battery:'battery','motor-left':'motorLeft','motor-right':'motorRight',sensor:'sensor','line-sensor':'lineSensor',servo:'servo'};
const installed=(state,id)=>state.robot?.parts?!!state.robot.parts[slots[id]]:true;

export function circuitLayoutV14(state={}) {
  const b=state.robot?.specs?.battery||{},single=/ping/i.test(state.robot?.parts?.sensor||'');
  let battery=b.batteryType==='9v'?'battery-9v':b.batteryType==='aa'?'battery-holder-aa-'+([2,3,4,6,8].includes(b.count)?b.count:2):'battery-2x18650';
  const batteryCount=b.batteryType==='aa'&&[2,3,4,6,8].includes(b.count)?b.count:2,batteryViewWidth=battery==='battery-9v'?295:485+(batteryCount-2)*202,batteryViewHeight=battery==='battery-9v'?659:843,batteryAspect=battery==='battery-2x18650'?42/77:batteryViewWidth/batteryViewHeight,batteryWidth=Math.min(235,165*batteryAspect),batteryHeight=batteryWidth/batteryAspect;
  const board={id:'board',asset:'arduino-uno',label:'Arduino Uno',x:350,y:240,w:275,h:205};
  const driver={id:'driver',asset:'l298n-motor-driver',label:'Драйвер L298N',x:690,y:320,w:158,h:158};
  const components=[board,driver,{id:'sensor',asset:single?'ultrasonic-sensor':'ultrasonic-hc-sr04',label:single?'PING))) · D9':'HC-SR04 · D9 / D10',x:120,y:100,w:175,h:single?103:98},{id:'motor-left',asset:'gearmotor',label:'Левый мотор',x:920,y:180,w:84,h:132},{id:'motor-right',asset:'gearmotor',label:'Правый мотор',x:920,y:475,w:84,h:132},{id:'battery',asset:battery,label:(b.voltage||7.4).toLocaleString('ru-RU')+' В · '+(b.batteryType==='9v'?'Крона':b.batteryType==='aa'?(b.count||2)+' × AA':'2 × 18650'),x:65,y:475,w:batteryWidth,h:batteryHeight},{id:'servo',asset:'servo-motor',label:'Сервопривод · D3',x:505,y:535,w:42,h:108}];
  const count=Math.round(clamp(state.robot?.lineSensorCount||2,1,3));
  for(let i=0;i<count;i++)components.push({id:'line-sensor',instance:i,asset:'line-sensor-ky033',label:'Линия · A'+i,x:60+i*64,y:310,w:36,h:90});
  function point(id,pin){const c=components.find(c=>c.id===id),meta=id==='board'?UNO:DRIVER;const p=meta.pins[pin];return [c.x+c.w*p[0]/meta.width,c.y+c.h*p[1]/meta.height];}
  const wires=[];const wire=(id,from,to,via,color='#6472b4',owners=[])=>wires.push({id,from,to,via,color,owners});
  const upperPins=['5','6','4','7','8','12'];const destinations=['ENA','ENB','IN1','IN2','IN3','IN4'];
  upperPins.forEach((p,i)=>{const a=point('board',p),b=point('driver',destinations[i]),lane=205-i*11,side=650+i*5;wire('D'+p,a,b,[[a[0],lane],[side,lane],[side,b[1]]],['#5577c4','#429e8b','#af8c44','#9571b8','#778693','#ba7758'][i],['board','driver']);});
  const sensor=components.find(c=>c.id==='sensor');
  const sPoint=name=>{const mm=single?{GND:19.87,VCC:22.41,TRIG:24.95,ECHO:24.95}:{VCC:18.57,TRIG:21.11,ECHO:23.65,GND:26.19};return [sensor.x+sensor.w*mm[name]/(single?44.83:44.63),sensor.y+sensor.h*(single?1:25.04/25.1)];};
  for(const [p,name,lane]of [['9','TRIG',63],['10','ECHO',76]]){if(single&&name==='ECHO')continue;const a=point('board',p),b=sPoint(name);wire('D'+p,a,b,[[a[0],lane],[b[0],lane]],name==='TRIG'?'#3195a4':'#8769c1',['board','sensor']);}
  const vcc=point('board','VCC'),gnd=point('board','GND'),vin=point('board','VIN');
  wire('range-5v',vcc,sPoint('VCC'),[[vcc[0],466],[310,466],[310,218],[sPoint('VCC')[0],218]],'#d56769',['board','sensor']);
  wire('range-gnd',gnd,sPoint('GND'),[[gnd[0],680],[325,680],[325,225],[sPoint('GND')[0],225]],'#71818c',['board','sensor']);
  for(let i=0;i<count;i++){const c=components.find(c=>c.id==='line-sensor'&&c.instance===i),out=[c.x+26,c.y],lp=point('board','A'+i);wire('line-'+i,lp,out,[[lp[0],493+i*9],[249+i*15,493+i*9],[249+i*15,284-i*8],[out[0],284-i*8]],['#518cad','#ab7aba','#459b8d'][i],['board','line-sensor']);wire('line-power-'+i,vcc,[c.x+18,c.y],[[vcc[0],466],[30,466],[30,273],[c.x+18,273]],'#d56769',['board','line-sensor']);wire('line-ground-'+i,gnd,[c.x+10,c.y],[[gnd[0],680],[20,680],[20,263],[c.x+10,263]],'#71818c',['board','line-sensor']);}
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
  return {components,wires,point,pinMap:ROBOT_PIN_MAP};
}

export function createCircuitV14(container,options={}){
  let state=options.state,signature='',scale=1,offset={x:0,y:0},pan=null;const uid=++serial,mini=!!options.mini;
  container.classList.add('circuit-view','circuit-v14');if(mini)container.classList.add('circuit-view--mini');
  function draw(){const {components,wires}=circuitLayoutV14(state);
    const visible=c=>installed(state,c.id);
    container.innerHTML=`<svg class="circuit-svg" viewBox="0 40 1040 675" role="img" aria-label="Стандартная схема: Arduino Uno, L298N, моторы, дальномер и датчики линии"><defs><pattern id="cgrid${uid}" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#d2dbe7"/></pattern></defs><rect x="0" y="0" width="1040" height="750" fill="url(#cgrid${uid})"/><g class="circuit-scene">${components.map(c=>`<g class="circuit-part ${visible(c)?'':'is-missing'}" data-part="${c.id}" role="button" tabindex="0" aria-label="${esc(c.label)}"><rect class="circuit-selection" x="${c.x-7}" y="${c.y-7}" width="${c.w+14}" height="${c.h+14}" rx="7"/>${visible(c)?`<image x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" href="${electronicsArtV14(c.asset)}"/>`:`<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="6" fill="#eff3f7" stroke="#aab7c7" stroke-dasharray="5 4"/><text x="${c.x+c.w/2}" y="${c.y+c.h/2}" text-anchor="middle" class="circuit-meta">Не установлен</text>`}<text x="${c.x+c.w/2}" y="${c.y+c.h+22}" text-anchor="middle" class="circuit-meta">${esc(c.id==='line-sensor'?'A'+c.instance:c.label)}</text>${c.id==='motor-left'||c.id==='motor-right'?`<text x="${c.x+c.w/2}" y="${c.y-12}" text-anchor="middle" data-motor-readout="${c.id}" class="circuit-motor-readout">0%</text>`:''}</g>`).join('')}${wires.filter(w=>w.owners.every(id=>installed(state,id))).map(w=>{const points=[w.from,...w.via,w.to],d=points.map((p,i)=>(i?'L':'M')+p.map(v=>v.toFixed(2)).join(' ')).join(' ');return `<g class="circuit-wire-group" data-wire="${w.id}"><path d="${d}" fill="none" stroke="#fff" stroke-width="4.8" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${w.color}" stroke-width="1.9" stroke-linejoin="round" opacity=".9"/><circle cx="${w.from[0]}" cy="${w.from[1]}" r="2.3" fill="${w.color}"/><circle cx="${w.to[0]}" cy="${w.to[1]}" r="2.3" fill="${w.color}"/></g>`;}).join('')}</g></svg><div class="circuit-power-label"><span></span><b>Стандартная схема</b></div>${mini?'':`<div class="circuit-v14-caption"><span data-circuit-mode></span><button type="button" data-circuit-fit aria-label="Показать схему целиком" title="Показать схему целиком">Вписать</button></div><details class="circuit-info"><summary>Подключения</summary><p>Схема фиксирована. Детали соответствуют сборке робота.</p><p>ENA D5 · ENB D6 · IN1 D4 · IN2 D7 · IN3 D8 · IN4 D12. Дальномер D9 / D10. Линия A0 / A1 / A2. Сервопривод D3. Общая земля объединяет все модули.</p><p>Это логическая модель сигналов: токи и просадка напряжения не рассчитываются. Питание сервопривода в реальной сборке требует источника 5 В с подходящим током.</p><p>SVG компонентов — ASA Lab. 18650 адаптирован из держателя 2×AA; датчик линии создан для этой сборки.</p></details>`}`;transform();
  }
  function transform(){container.querySelector('.circuit-scene')?.setAttribute('transform',`translate(${offset.x+520} ${offset.y+355}) scale(${scale}) translate(-520 -355)`);}
  function setState(next){state=next;const key=JSON.stringify([state.robot?.parts,state.robot?.lineSensorCount,state.robot?.specs?.battery]);if(key!==signature){signature=key;draw();}const active=state.circuit?.powered!==false&&state.robot?.powerSwitchOn!==false;container.classList.toggle('circuit-is-powered',active);const label=container.querySelector('.circuit-power-label b');if(label)label.textContent=active?(state.sim?.running?'Схема работает':'Стандартная схема'):'Питание отключено';const mode=container.querySelector('[data-circuit-mode]');if(mode)mode.textContent=state.program?.control==='arduino'?'Arduino · управление выводами':'Упрощённый режим · схема фиксирована';container.querySelectorAll('[data-motor-readout]').forEach(el=>{const speed=state.sim?.[el.dataset.motorReadout==='motor-left'?'left':'right']||0;el.textContent=Math.round(speed*100)+'%';});}
  function click(e){if(pan?.moved)return;if(e.target.closest('[data-circuit-fit]')){fit();return;}const part=e.target.closest('[data-part]');if(part)options.onSelect?.({kind:'part',id:part.dataset.part});}
  function keydown(e){if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-part]')){e.preventDefault();options.onSelect?.({kind:'part',id:e.target.closest('[data-part]').dataset.part});}}
  function down(e){if(e.button!==0||!e.target.closest('.circuit-svg'))return;pan={x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y,moved:false};container.setPointerCapture?.(e.pointerId);}
  function move(e){if(!pan)return;const dx=e.clientX-pan.x,dy=e.clientY-pan.y;if(Math.abs(dx)+Math.abs(dy)>5)pan.moved=true;const ratio=1040/Math.max(1,container.getBoundingClientRect().width);offset={x:pan.ox+dx*ratio,y:pan.oy+dy*ratio};transform();}
  function up(){setTimeout(()=>{pan=null;},0);}
  function wheel(e){if(!e.target.closest('.circuit-svg'))return;e.preventDefault();zoom(-e.deltaY/180);}
  function zoom(amount){scale=clamp(scale*Math.exp(amount*.18),.5,4);transform();}
  function fit(){scale=1;offset={x:0,y:0};transform();}
  const listeners={click,keydown,pointerdown:down,pointermove:move,pointerup:up,pointercancel:up};for(const [name,fn]of Object.entries(listeners))container.addEventListener(name,fn);container.addEventListener('wheel',wheel,{passive:false});setState(state);
  return {setState,zoom,fit,dispose(){for(const [name,fn]of Object.entries(listeners))container.removeEventListener(name,fn);container.removeEventListener('wheel',wheel);container.innerHTML='';container.classList.remove('circuit-view','circuit-view--mini','circuit-v14');}};
}
