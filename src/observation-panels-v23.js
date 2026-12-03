import {getSensorLayoutV27,sensorRangeReadingV27} from './sensor-layout-v27.js';
import {lineSensorPoweredV18,lineSensorCountV18,simpleLineReadingV18} from './line-sensor-v18.js';
import {isAnalogLineSensorV19} from './line-sensor-v19.js';
import {programSensorCapabilitiesV20,manipulatorInputSnapshotV20,PROGRAM_KEYS_V20} from './manipulator-inputs-v20.js';
import {readProgramPinV17} from './program-runtime-v14.js';
import {icon} from './ui-kit.js';
import {courseResultSnapshotV21} from './course-results-v21.js';

export const OBSERVATION_KINDS_V23 = Object.freeze([
  {id:'field',label:'Поле',icon:'field'}, {id:'robot',label:'Робот',icon:'robot'},
  {id:'electronics',label:'Электроника',icon:'chip'}, {id:'program',label:'Код',icon:'code'},
  {id:'drawing',label:'Рисунок',icon:'pencil'},
]);
const finite = (value,fallback=0) => Number.isFinite(value)?value:fallback;
const decimal = (value,digits=1) => finite(value).toFixed(digits).replace('.',',');
const item = (key,text,detail,tone='idle') => ({key,text,detail,tone});
const installed=value=>typeof value==='string'&&value.length>0&&value!=='none';
function reading(key,label,value,unit,detail,{digits=0,reason='',tone='idle'}={}){
  const available=!reason&&typeof value==='number'&&Number.isFinite(value);
  const rounded=available?Number(value.toFixed(digits)):null;
  const text=label+' '+(available?String(Object.is(rounded,-0)?0:rounded).replace('.',','):'—')+(unit?' '+unit:'');
  return {...item(key,text,detail+' Значение: '+(available?String(rounded).replace('.',',')+(unit?' '+unit:''):'недоступно')+'.'+(!available?' '+(reason||'Показание модели ещё не готово.'):''),available?tone:'attention'),value:available?value:null,unit,available};
}
function wheelFacts(state,compact){
  const facts=[],robot=state.robot||{},parts=robot.parts||{},telemetry=state.sim?.motorTelemetry||{};
  const powered=lineSensorPoweredV18(state);
  for(const [side,suffix,label,name] of [['left','Left','Л','Левое'],['right','Right','П','Правое']]){
    if(!installed(parts['wheel'+suffix])||!installed(parts['motor'+suffix]))continue;
    const data=telemetry[side],connected=state.circuit?.['motor'+suffix]!==false;
    const stateNote=!powered?' Питание приводов выключено; это сохранённая позиция виртуального вала.':!connected?' Соединение мотора отключено; это позиция виртуального вала, а не сигнал подключённого аппаратного энкодера.':'';
    if(!compact&&(!powered||!connected))facts.push(item(side+'-drive',label+' привод выкл.',name+' привод: '+(!powered?'питание выключено.':'мотор отключён от схемы.')+' Накопленная позиция модели сохраняется.','attention'));
    facts.push(reading(side+'-turns',label,data?.revolutions,'об',name+' колесо: накопленные обороты выходного вала со знаком, от последнего сброса симуляции. Pause и Stop их не обнуляют.'+stateNote,{digits:2}));
    if(compact)continue;
    facts.push(reading(side+'-angle',label,data?.angleDeg,'°',name+' колесо: накопленный угол выходного вала со знаком; 360° = 1 оборот.'+stateNote,{digits:1}));
    facts.push(reading(side+'-pulses',label,data?.pulses,'имп',name+' виртуальный энкодер: знаковая позиция в импульсах; '+(Number.isFinite(data?.pulsesPerRevolution)?data.pulsesPerRevolution+' импульсов за оборот. ':'число импульсов за оборот ещё не известно. ')+'Направление известно симулятору, а не одноканальному оптическому датчику.'+stateNote));
    facts.push(reading(side+'-rpm',label,data?.rpm,'об/мин',name+' колесо: текущая скорость вращения со знаком. Это скорость, а не накопленное число оборотов.'+stateNote,{digits:1}));
    facts.push(reading(side+'-power',label,data?.powerIsEstimate===true&&data.powerW>=0?data.powerW:null,'Вт ≈',name+' мотор: оценка электрической мощности учебной DC-модели. Это не измерение физического датчика тока.',{digits:2}));
  }
  return facts;
}

/** Values come from the same observation/pin contracts used by the programs.
 * Unavailable hardware fallbacks are explained, never displayed as a measured
 * colour or range. Geometry and shaft position remain explicitly model data. */
export function sensorObservationSnapshotV26(state={},compact=false){
  const robot=state.robot||{},sim=state.sim||{},arm=robot.manipulator,caps=programSensorCapabilitiesV20(robot),facts=arm?[]:wheelFacts(state,compact);
  const powered=arm?state.circuit?.powered!==false&&robot.powerSwitchOn!==false:lineSensorPoweredV18(state);
  if(caps.distance&&robot.sensorLayoutV27&&!arm){
    const layout=getSensorLayoutV27(robot);
    for(const channel of layout.ranges){
      if(compact&&channel.id!==layout.primaryRangeId)continue;
      const sample=sensorRangeReadingV27(state,channel.id);
      facts.push(reading(channel.id,'Д '+channel.label,sample.distanceCm,'см',(sample.powered?'':'Питание выключено; расстояние вычислено геометрически. ')+channel.label+' · '+channel.id+' · '+channel.part+' · '+Object.entries(channel.pins).map(([name,pin])=>name+' '+pin).join(', '),{digits:1,reason:sample.available?'':'Нет показания модели ('+sample.reason+').'}));
    }
    if(!powered)facts.push(item('distance-model-status','Д: модель · пит. выкл.','Питание приводов выключено. Расстояния вычисляет геометрическая модель Studio.','attention'));
  }else if(caps.distance){
    const disconnected=!arm&&(state.circuit?.sensorConnected===false||robot.sensor===false||sim.sensorConnected===false);
    const distance=arm?sim.manipulatorSensors?.distanceCm:typeof sim.distance==='number'?sim.distance*100:null;
    const valid=typeof distance==='number'&&Number.isFinite(distance)&&distance>=0;
    const reason=disconnected?'Сигнал дальномера отключён. Программный запасной ответ 999 см не является измерением.':!valid?(arm?'Геометрическое показание ещё не готово.':'Нет конечного показания; программный запасной ответ 999 см не является измерением.'):'';
    facts.push(reading('distance','Д',distance,'см','Дальномер: расстояние геометрической модели в сантиметрах.'+(!powered?' Питание приводов выключено; существующий программный API продолжает читать геометрию модели.':''),{digits:1,reason}));
    if(!powered)facts.push(item('distance-model-status','Д: модель · пит. выкл.','Расстояние продолжает вычисляться геометрически при выключенном питании приводов. Это поведение виртуального API, а не работа обесточенного физического дальномера.','attention'));
  }
  if(caps.line){
    const sensor=robot.parts.lineSensor,analog=isAnalogLineSensorV19(sensor)||sensor==='lineSensor-qtr';
    const supported=analog||sensor==='lineSensor-tcrt5000';
    const channels=robot.sensorLayoutV27?getSensorLayoutV27(robot).lines:Array.from({length:lineSensorCountV18(robot)},(_,index)=>({index}));
    for(const channel of channels){
      const i=channel.index;
      const sample=simpleLineReadingV18(state,i),label='Лин'+(i+1),name='Датчик линии '+(channel.label||i+1)+' (A'+i+')';
      const reason=!supported?'Электрическая модель этого модуля не поддерживается.':!powered?'Питание датчика выключено; программные 1023 / false являются запасными ответами.':state.circuit?.lineSensorConnected===false?'Сигнал датчика отключён; программные 1023 / false являются запасными ответами.':!sample.readable?'Поверхность вне рабочего расстояния или оптика ещё не готова; запасной ответ не является измерением белого.':'';
      if(analog&&!compact){
        facts.push(reading('line-'+i+'-reflection',label+' R',sample.reflection,'/1023',name+': отражение R для sensors.reflection — 0 тёмное, 1023 светлое. Это учебная оптическая модель.',{reason}));
        const adc=supported?readProgramPinV17(state,'A'+i,{analog:true}):null;
        facts.push(reading('line-'+i+'-analog',label+' AO',adc,'/1023',name+': выход AO как код 10-битного АЦП analogRead. Его полярность обратна отражению; это не измеренное напряжение.',{reason}));
      }
      facts.push(reading('line-'+i+'-digital',label+(analog?' линия':' DO'),sample.line?1:0,'',name+(analog?': логическое sensors.line, 1 — линия, 0 — линия не найдена.':': цифровой DO и sensors.line: 1 — линия, 0 — линия не найдена. Непрерывное отражение этот модуль не передаёт.'),{reason}));
    }
  }
  if(caps.color&&!compact){
    for(const [channel,label] of [['r','R'],['g','G'],['b','B']]){
      const value=sim.manipulatorSensors?.color?.[channel],valid=typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=255;
      facts.push(reading('color-'+channel,label,value,'/255','Датчик цвета: канал '+label+' модели поверхности, 0–255. Нет поверхности в пределах 10 см — показание недоступно.'+(!powered?' Приводы выключены; виртуальный датчик продолжает наблюдать геометрию.':''),{reason:valid?'':'Датчик не видит поверхность или показание ещё не готово.'}));
    }
    if(!powered)facts.push(item('color-model-status','RGB: модель · пит. выкл.','Цвет — виртуальное наблюдение геометрии; питание приводов выключено. Физическая электрическая схема этого модуля не моделируется.','attention'));
  }
  if(!compact&&(caps.keyboard||caps.pointer)){
    const input=manipulatorInputSnapshotV20(state);
    if(caps.keyboard){const keys=input.keys.map(index=>PROGRAM_KEYS_V20[index]?.label).filter(Boolean);facts.push(item('keyboard','Клавиши: '+(keys.length?keys.join(' + '):'нет'),'Виртуальный клавиатурный вход программы. Нажаты: '+(keys.length?keys.join(', '):'ни одной')+'. Ввод кода и сочетания браузера не передаются.'));}
    if(caps.pointer){
      facts.push(item('pointer-available','Указатель: '+(input.pointer?'да':'нет'),'Виртуальный sensors.pointer_available: '+(input.pointer?'указатель находится на поле.':'координаты недоступны; сначала наведите указатель или включите сенсорный ввод на поле.')));
      for(const [axis,label] of [['x','X'],['y','Y']])facts.push(reading('pointer-'+axis,'Ук '+label,input.pointer?.[axis],'см','Виртуальный указатель: '+label+' поля в сантиметрах от центра. Мировой Z отображается как Y поля.',{digits:1,reason:input.pointer?'':'Указатель вне поля; чтение координат программой сообщит ошибку.'}));
    }
  }
  return facts;
}

/** Read-only summaries: neither scoring nor pane rendering can control a motor. */
export function observationSnapshotV23(kind,state={},compact=false){
  const sim=state.sim||{},robot=state.robot||{},runtime=sim.programRuntime||{},telemetry=sim.motorTelemetry||{};
  if(kind==='field'){
    const result=courseResultSnapshotV21(state),course=sim.course;
    if(result){
      const stop=course?.stop&&!course?.moving&&!sim.paused?course.stop:null;
      const stopText=stop?(stop.source==='program'&&stop.insideFinish&&stop.finishAccepted?'Стоп ✓':stop.source==='manual'?'Ручн.':stop.source==='error'?'Ошибка':'Стоп !'):sim.paused?'Пауза':'Стоп —';
      return [item('zones',result.zonesLabel||'З '+result.passed+'/'+result.total,result.zonesLabel||'Контрольные зоны: '+result.passed+' из '+result.total),
        item('finish',result.finishLabel||(result.finished?'Ф ✓':'Ф —'),result.finishLabel||(result.finished?'Финиш зарегистрирован':'Финиш не зарегистрирован'),result.finished?'success':'idle'),
        item('stop',robot.manipulator?(result.tone==='success'?'Готово':'Задание'):stopText,result.outcome||'Остановка программы ещё не зарегистрирована',result.tone)];
    }
    return [item('objects',(state.objects?.length||0)+' предм.','Предметов на поле: '+(state.objects?.length||0)),item('state',sim.running?'Идёт':sim.paused?'Пауза':'Готово','Состояние опыта'),item('clock',decimal(sim.time)+' с','Время симуляции')];
  }
  if(kind==='robot'){
    if(robot.manipulator){
      const powered=state.circuit?.powered!==false&&robot.powerSwitchOn!==false,angles=robot.manipulator.angles||[],targets=robot.manipulator.targets||[],moving=powered&&angles.some((a,i)=>Math.abs(a-finite(targets[i],a))>.3);
      return [item('arm',!powered?'Пит. —':moving?'Движение':'Поза',(!powered?'Питание приводов отключено. ':'')+'Углы суставов: '+angles.map(a=>Math.round(a)+'°').join(' · ')),item('tool',robot.manipulator.tool==='pen'?'Перо':robot.manipulator.tool==='suction'?'Вакуум':'Схват',robot.manipulator.tool==='pen'?'Рисование физическим пером':robot.manipulator.tool==='suction'?(!powered?'Присоска без питания':robot.manipulator.toolActive?'Присоска включена':'Присоска выключена'):'Открытие схвата: '+Math.round(finite(robot.manipulator.gripper)*100)+'%'),...sensorObservationSnapshotV26(state,compact)];
    }
    const facts=sensorObservationSnapshotV26(state,compact);
    return facts.length?facts:[item('sensors','Датчики —','Поддерживаемые датчики и виртуальные входы не установлены.')];
  }
  if(kind==='electronics'){
    const powered=robot.manipulator?state.circuit?.powered!==false&&robot.powerSwitchOn!==false:lineSensorPoweredV18(state);
    const known=telemetry.powerModel==='educational-dc-v19'&&telemetry.left?.powerIsEstimate&&telemetry.right?.powerIsEstimate&&!robot.manipulator;
    const watts=powered?finite(telemetry.left?.powerW)+finite(telemetry.right?.powerW):0;
    return [item('power',powered?'Пит. ✓':'Пит. —',powered?'Питание модели включено':'Питание модели отключено',powered?'success':'idle'),
      item('watts',known?'≈'+decimal(watts,1)+' Вт':'— Вт',known?'Оценка потребления двух двигателей по учебной DC-модели. Потребление контроллера и разряд аккумулятора сюда не входят.':'Электрическое потребление этой сборки не рассчитывается'),
      item('angles',robot.manipulator?'Серво':'Л'+Math.round(finite(telemetry.left?.angleDeg))+'° П'+Math.round(finite(telemetry.right?.angleDeg))+'°',robot.manipulator?'Углы сервоприводов показаны на схеме':'Углы левого и правого выходных валов модели')];
  }
  if(kind==='program'){
    const language=state.program?.mode==='python'?'Python':state.program?.mode==='cpp'?'C++':'Блоки';
    const status=runtime.error?'Ошибка':sim.paused?'Пауза':sim.running?(runtime.waiting>0?'Ожид.':'Работает'):runtime.done?'Готово':sim.time>0?'Стоп':'Готово';
    return [item('language',language,'Исполняемый вид программы: '+language),item('state',status,runtime.error||runtime.status||'Программа готова к запуску',runtime.error?'attention':sim.running?'success':'idle'),item('clock',decimal(runtime.clock??sim.time)+' с','Время исполнения; строк в мониторе: '+(runtime.serial?.length||0))];
  }
  const strokes=sim.penStrokes||[],points=strokes.reduce((sum,s)=>sum+(s.points?.length||0),0);
  return [item('strokes',strokes.length+' штр.','Реальных штрихов пера: '+strokes.length),item('points',points+' точ.','Точек фактического следа: '+points)];
}

export function observationHeaderMarkupV23(kind,index,{camera='top',sensorDetailsExpanded=false}={}){
  const type=OBSERVATION_KINDS_V23.find(x=>x.id===kind)||OBSERVATION_KINDS_V23[0];
  const controls=[['top','topview','Всё поле сверху'],['perspective','cube','Всё поле в перспективе'],['robot','robot','Приблизиться к роботу'],['follow','target','Следовать за роботом'],['first-person','frontview','От первого лица']];
  const active=controls.some(([id])=>id===camera)?camera:'top';
  const toolbar=kind==='field'?'<div class="observation-preview-tools-v26" role="group" aria-label="Камера поля и старт робота">'+controls.map(([id,glyph,label])=>'<button type="button" class="icon-button" data-preview-camera="'+id+'" data-preview-index="'+index+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(active===id)+'">'+icon(glyph,17)+'</button>').join('')+'<button type="button" class="icon-button" data-preview-home="'+index+'" aria-label="Вернуть робота на старт" title="На старт · сохранить сдвинутые предметы">'+icon('flag',17)+'</button></div>':'';
  return '<header class="observation-header-v23" data-observation-kind="'+kind+'"><button type="button" class="observation-picker-v23" data-preview-picker="'+index+'" aria-label="Содержимое окна: '+type.label+'" aria-haspopup="menu" aria-expanded="false" title="'+type.label+' · выбрать содержимое">'+icon(type.icon,17)+'<span aria-hidden="true">⌄</span></button>'+(kind==='robot'?'<span class="observation-model-label-v26" title="Показания симуляции; физическая калибровка и полноценная электрическая схема датчиков сюда не входят">Модель</span><button type="button" class="icon-button" data-sensor-details aria-expanded="'+sensorDetailsExpanded+'" title="Все показания датчиков" aria-label="Все показания датчиков">'+icon('sensor',15)+'</button>':'')+'<div class="observation-summary-v23" data-preview-summary="'+kind+'"'+(kind==='robot'?' role="region" tabindex="0"':'')+' aria-label="Показатели: '+type.label+'"></div><button type="button" class="icon-button" '+(kind==='drawing'?'hidden ':'')+'data-expand-view="'+kind+'" title="Сделать главным" aria-label="Сделать главным">'+icon('expand',14)+'</button><button type="button" class="icon-button" data-collapse-preview="'+index+'" aria-expanded="true" title="Свернуть окно" aria-label="Свернуть окно">'+icon('minus',14)+'</button>'+toolbar+'</header>';
}

export function updateObservationPanelsV23(root,state){
  for(const element of root?.querySelectorAll?.('[data-preview-summary]')||[]){
    const card=element.closest?.('.preview-card');
    if(card?.classList.contains('collapsed')||card?.closest('.hide-observer')||card?.hidden)continue;
    const kind=element.dataset.previewSummary,expanded=state.layout?.sensorDetailsExpanded===true;
    const facts=observationSnapshotV23(kind,state,kind==='robot'&&!expanded);
    if(kind==='robot'){
      card?.querySelector('[data-sensor-details]')?.setAttribute('aria-expanded',String(expanded));
      element.dataset.expanded=String(expanded);

    }
    const key=JSON.stringify(facts);
    if(element.dataset.summaryKey===key)continue;
    element.dataset.summaryKey=key;
    const existing=new Map([...element.children].map(node=>[node.dataset.fact,node]));
    for(const [index,fact] of facts.entries()){
      const node=existing.get(fact.key)||element.ownerDocument.createElement('span');existing.delete(fact.key);
      node.className='observation-fact-v23';node.dataset.fact=fact.key;node.dataset.tone=fact.tone;
      if(node.textContent!==fact.text)node.textContent=fact.text;
      node.title=fact.detail;node.setAttribute('aria-label',fact.detail);node.tabIndex=0;
      if(element.children[index]!==node)element.insertBefore(node,element.children[index]||null);
    }
    for(const node of existing.values())node.remove();
    element.removeAttribute('title');
  }
}

/** A portal keeps the icon menu usable even when its pane is collapsed. */
export function createObservationPickerV23(root,{onSelect}={}){
  const doc=root.ownerDocument,win=doc.defaultView;let menu=null,anchor=null;
  const close=({focus=false}={})=>{const previous=anchor;menu?.remove();menu=null;anchor?.setAttribute('aria-expanded','false');anchor=null;if(focus&&previous?.isConnected)previous.focus();};
  function position(){if(!menu||!anchor)return;const rect=anchor.getBoundingClientRect(),width=182,height=menu.getBoundingClientRect().height||190;menu.style.left=Math.max(6,Math.min(rect.left,(win.innerWidth||doc.documentElement.clientWidth)-width-6))+'px';menu.style.top=Math.max(6,Math.min(rect.bottom+4,(win.innerHeight||doc.documentElement.clientHeight)-height-6))+'px';}
  function open(button){
    if(anchor===button){close();return;}close();anchor=button;anchor.setAttribute('aria-expanded','true');
    menu=doc.createElement('div');menu.className='observation-picker-menu-v23';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Содержимое окна наблюдения');
    const selected=button.closest('[data-preview-kind]')?.dataset.previewKind;
    menu.innerHTML=OBSERVATION_KINDS_V23.map(type=>'<button type="button" role="menuitemradio" aria-checked="'+(selected===type.id)+'" data-observer-kind="'+type.id+'">'+icon(type.icon,17)+'<span>'+type.label+'</span>'+(selected===type.id?icon('check',14):'')+'</button>').join('');
    doc.body.append(menu);position();menu.querySelector('[aria-checked="true"]')?.focus();
  }
  const click=event=>{
    const button=event.target.closest?.('[data-preview-picker]');if(button&&root.contains(button)){open(button);return;}
    const choice=event.target.closest?.('[data-observer-kind]');if(choice&&menu?.contains(choice)){const index=Number(anchor.dataset.previewPicker),kind=choice.dataset.observerKind;close();onSelect?.(index,kind);root.querySelector('[data-preview-picker="'+index+'"]')?.focus();return;}
    if(menu&&!menu.contains(event.target))close();
  };
  const key=event=>{
    const hud=event.target?.closest?.('[data-preview-summary="robot"]');
    if(hud&&root.contains(hud)&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','PageDown','PageUp','Home','End',' '].includes(event.key)){
      // Keep native scrolling while preventing these navigation keys from
      // becoming robot keyboard-sensor commands in the surrounding scene.
      event.stopPropagation();return;
    }
    if(!menu)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close({focus:true});return;}
    if(event.key==='Tab'){close({focus:true});return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const buttons=[...menu.querySelectorAll('button')],index=buttons.indexOf(doc.activeElement);
    buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
  };
  doc.addEventListener('click',click);doc.addEventListener('keydown',key,true);win?.addEventListener('resize',position);doc.addEventListener('scroll',position,true);
  return {close,dispose(){close();doc.removeEventListener('click',click);doc.removeEventListener('keydown',key,true);win?.removeEventListener('resize',position);doc.removeEventListener('scroll',position,true);}};
}
