import {lineSensorPoweredV18} from './line-sensor-v18.js';
import {icon} from './ui-kit.js';
import {courseResultSnapshotV21} from './course-results-v21.js';

export const OBSERVATION_KINDS_V23 = Object.freeze([
  {id:'field',label:'Поле',icon:'field'}, {id:'robot',label:'Робот',icon:'robot'},
  {id:'electronics',label:'Электроника',icon:'chip'}, {id:'program',label:'Программа',icon:'code'},
  {id:'drawing',label:'Рисунок',icon:'pencil'},
]);
const escape = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite = (value,fallback=0) => Number.isFinite(value)?value:fallback;
const decimal = (value,digits=1) => finite(value).toFixed(digits).replace('.',',');
const item = (key,text,detail,tone='idle') => ({key,text,detail,tone});
function motorDirection(rpm){return Math.abs(rpm)<.5?'·':rpm>0?'↑':'↓';}
function motorFact(side,data){
  const rpm=finite(data?.rpm),name=side==='left'?'Левое':'Правое';
  return item(side,(side==='left'?'Л':'П')+motorDirection(rpm)+Math.round(Math.abs(rpm)),name+' колесо: '+decimal(rpm,0)+' об/мин; угол '+decimal(data?.angleDeg,0)+'°; направление по фактическому валу модели');
}

/** Read-only summaries: neither scoring nor pane rendering can control a motor. */
export function observationSnapshotV23(kind,state={}){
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
      const sensors=sim.manipulatorSensors||{};
      return [item('arm',!powered?'Пит. —':moving?'Движение':'Поза',(!powered?'Питание приводов отключено. ':'')+'Углы суставов: '+angles.map(a=>Math.round(a)+'°').join(' · ')),item('tool',robot.manipulator.tool==='pen'?'Перо':robot.manipulator.tool==='suction'?'Вакуум':'Схват',robot.manipulator.tool==='pen'?'Рисование физическим пером':robot.manipulator.tool==='suction'?(!powered?'Присоска без питания':robot.manipulator.toolActive?'Присоска включена':'Присоска выключена'):'Открытие схвата: '+Math.round(finite(robot.manipulator.gripper)*100)+'%'),item('sensor',Number.isFinite(sensors.distanceCm)?decimal(sensors.distanceCm)+' см':sensors.colorHit?'RGB':'—',Number.isFinite(sensors.distanceCm)?'Дальномер: '+decimal(sensors.distanceCm)+' см'+(sensors.colorHit?'; цвет RGB '+[sensors.color.r,sensors.color.g,sensors.color.b].join(', '):''):sensors.colorHit?'Цвет RGB '+[sensors.color.r,sensors.color.g,sensors.color.b].join(', '):'Показания установленных датчиков пока отсутствуют')];
    }
    const distance=state.circuit?.sensorConnected!==false&&robot.sensor&&Number.isFinite(sim.distance)?Math.round(sim.distance*100)+' см':'—';
    return [motorFact('left',telemetry.left),motorFact('right',telemetry.right),item('distance',distance,'Дальномер: '+distance+(Array.isArray(sim.lineReflectance)?'; отражение: '+sim.lineReflectance.map(v=>Number.isFinite(v)?decimal(v,2):'—').join(' / '):''))];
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

export function observationHeaderMarkupV23(kind,index){
  const type=OBSERVATION_KINDS_V23.find(x=>x.id===kind)||OBSERVATION_KINDS_V23[0];
  return '<header class="observation-header-v23"><button type="button" class="observation-picker-v23" data-preview-picker="'+index+'" aria-label="Содержимое окна: '+type.label+'" aria-haspopup="menu" aria-expanded="false" title="'+type.label+' · выбрать содержимое">'+icon(type.icon,17)+'<span aria-hidden="true">⌄</span></button><div class="observation-summary-v23" data-preview-summary="'+kind+'" aria-label="Показатели: '+type.label+'"></div><button type="button" class="icon-button" '+(kind==='drawing'?'hidden ':'')+'data-expand-view="'+kind+'" title="Сделать главным" aria-label="Сделать главным">'+icon('expand',14)+'</button><button type="button" class="icon-button" data-collapse-preview="'+index+'" aria-expanded="true" title="Свернуть окно" aria-label="Свернуть окно">'+icon('minus',14)+'</button></header>';
}

export function updateObservationPanelsV23(root,state){
  for(const element of root?.querySelectorAll?.('[data-preview-summary]')||[]){
    const facts=observationSnapshotV23(element.dataset.previewSummary,state),key=JSON.stringify(facts);
    if(element.dataset.summaryKey===key)continue;
    element.dataset.summaryKey=key;
    element.innerHTML=facts.map(f=>'<span class="observation-fact-v23" data-fact="'+f.key+'" data-tone="'+f.tone+'" title="'+escape(f.detail)+'" aria-label="'+escape(f.detail)+'">'+escape(f.text)+'</span>').join('');
    element.title=facts.map(f=>f.detail).join(' · ');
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
