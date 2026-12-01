import {fieldZoneContainsPoint} from './field-runtime-v9.js';

const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const finishZones=state=>(state.objects||[]).filter(object=>object.type==='zone'&&object.zoneType==='finish');
function appendStop(state,source){
  const sim=state.sim,course=sim.course;if(!course||(!course.motionObserved&&!course.finished))return null;
  const point={x:finite(sim.x),y:finite(sim.y),z:finite(sim.z)};
  const insideFinish=finishZones(state).some(zone=>fieldZoneContainsPoint(point,zone,state.objects));
  const stop={source,insideFinish,finishAccepted:course.finished===true,time:finite(sim.time),...point};
  course.stop=stop;course.moving=false;
  course.events.push({type:'stop',label:source==='program'?'Программная остановка':source==='error'?'Остановка из-за ошибки':'Ручная остановка',time:stop.time,insideFinish,source});
  if(course.events.length>100)course.events.splice(0,course.events.length-100);
  return stop;
}

/** Observer only: never writes motors, velocity, running or a program value. */
export function observeCourseMotionV21(state,{dt=0,speed=0,angularSpeed=0,left=0,right=0,manual=false}={}){
  const course=state.sim?.course;if(!course)return;
  const moving=Math.abs(speed)>.008||Math.abs(angularSpeed)>.06;
  const zeroCommand=Math.abs(left)<.001&&Math.abs(right)<.001;
  course.moving=moving;
  if(moving||!zeroCommand){
    if(moving)course.motionObserved=true;
    // Keep the event history, but a resumed drive (including a powered stall)
    // invalidates the previous stop as a statement about the current robot.
    delete course.stop;course.stationaryFor=0;course.stopLatched=false;return;
  }
  if(manual||!course.motionObserved){course.stationaryFor=0;return;}
  course.stationaryFor=finite(course.stationaryFor)+Math.max(0,dt);
  if(course.stationaryFor>=.3&&!course.stopLatched){course.stopLatched=true;appendStop(state,'program');}
}

/** Explicit VM completion and the user's Stop button have separate receipts.
 * Pause does not enter this function and cannot masquerade as a program stop. */
export function recordCourseStopV21(state,source='manual'){
  if(!['program','manual','error'].includes(source))return null;
  const course=state.sim?.course;if(course)course.stopLatched=true;
  return appendStop(state,source);
}

/** Gravity and contacts remain active after VM completion. A receipt describes
 * the stopped pose, so passive displacement must invalidate current success. */
export function invalidateDisplacedCourseStopV21(state){
  const course=state.sim?.course,stop=course?.stop;if(!stop)return false;
  const sim=state.sim,displacement=Math.hypot(finite(sim.x)-stop.x,finite(sim.y)-stop.y,finite(sim.z)-stop.z);
  const inside=finishZones(state).some(zone=>fieldZoneContainsPoint(sim,zone,state.objects));
  if(displacement<=.008&&inside===stop.insideFinish)return false;
  delete course.stop;course.stopLatched=false;course.stationaryFor=0;return true;
}

export function courseResultSnapshotV21(state){
  const task=state.sim?.manipulatorTask;
  if(state.robot?.manipulator){
    if(!task?.total)return null;
    const complete=task.completed?.length||0;
    return {startLabel:'Задание',zonesLabel:'Предметы '+complete+'/'+task.total,finishLabel:task.finished?'Готово ✓':'Укладка —',elapsed:Math.floor(finite(task.elapsed,state.sim.time)*10)/10,outcome:task.finished?'Предметы отпущены в своих зонах':state.sim.paused?'Пауза':'Захватите, перенесите и отпустите предметы',tone:task.finished?'success':'idle'};
  }
  if(state.field?.preset==='kegelring'){
    const cans=(state.objects||[]).filter(object=>object.type==='can'),outside=cans.filter(object=>Math.hypot(object.x,object.z)>(state.field.ringDiameter||1)/2+(object.radius||.033)).length;
    return {startLabel:'Кегельринг',zonesLabel:'Кегли '+outside+'/'+cans.length,finishLabel:outside===cans.length&&cans.length?'Готово ✓':'За кругом',elapsed:Math.floor(finite(state.sim?.time)*10)/10,outcome:'Банка засчитывается после полного выхода за круг',tone:outside===cans.length&&cans.length?'success':'idle'};
  }
  const course=state.sim?.course,checkpoints=(state.objects||[]).filter(object=>object.type==='zone'&&object.zoneType==='checkpoint');
  if(!course||!finishZones(state).length&&!checkpoints.length)return null;
  const stop=course.stop,currentStop=stop&&!course.moving;
  let outcome='',tone='idle';
  if(state.sim.running)outcome=course.finished?'Финиш пройден · движение продолжается':'Заезд идёт';
  else if(state.sim.paused)outcome='Пауза';
  if(currentStop&&!state.sim.paused){
    const location=stop.insideFinish?'на финише':'вне финиша';
    outcome=stop.source==='program'?'Программа остановила '+location:stop.source==='error'?'Остановка из-за ошибки':'Ручная остановка '+location;
    tone=stop.source==='program'&&stop.insideFinish&&stop.finishAccepted?'success':'attention';
  }else if(course.finished){tone='attention';if(!state.sim.running&&!state.sim.paused)outcome='Финиш пройден · остановка не подтверждена';}
  return {started:course.started===true,passed:course.passed?.length||0,total:checkpoints.length,finished:course.finished===true,elapsed:Math.floor(finite(course.elapsed)*10)/10,outcome,tone};
}

export function courseResultsMarkupV21(){return '<section class="course-results-v21" data-course-results aria-label="Результаты заезда" tabindex="0" hidden><div class="course-results-facts"><span data-course-start>Старт —</span><span data-course-zones>Зоны 0/0</span><span data-course-finish>Финиш —</span><time data-course-time>0,0 с</time></div><span class="course-results-outcome" data-course-outcome role="status" aria-live="polite"></span></section>';}

/** A stable snapshot avoids rebuilding nodes on every physics/UI tick. */
export function updateCourseResultsV21(container,state){
  if(!container)return false;
  const value=courseResultSnapshotV21(state);
  container.hidden=!value;if(!value)return false;
  const key=JSON.stringify(value);if(container.dataset.resultKey===key)return false;
  container.dataset.resultKey=key;container.dataset.tone=value.tone;
  const set=(selector,text)=>{const node=container.querySelector(selector);if(node&&node.textContent!==text)node.textContent=text;};
  set('[data-course-start]',value.startLabel||(value.started?'Старт ✓':'Старт —'));set('[data-course-zones]',value.zonesLabel||'Зоны '+value.passed+'/'+value.total);
  set('[data-course-finish]',value.finishLabel||(value.finished?'Финиш ✓':'Финиш —'));set('[data-course-time]',value.elapsed.toFixed(1).replace('.',',')+' с');
  const detail=value.outcome||'';
  const facts=[value.startLabel||(value.started?'Старт ✓':'Старт —'),value.zonesLabel||'Зоны '+value.passed+'/'+value.total,value.finishLabel||(value.finished?'Финиш ✓':'Финиш —'),value.elapsed.toFixed(1).replace('.',',')+' с'];
  container.title=facts.join(' · ')+(detail?' — '+detail:'');
  container.setAttribute('aria-description',detail||facts.join(', '));
  if(detail)container.dataset.detail=detail;else delete container.dataset.detail;
  const short=detail.startsWith('Программа остановила')?(value.tone==='success'?'Стоп ✓':'Стоп !'):detail.startsWith('Ручная остановка')?'Вручную':detail.includes('ошибки')?'Ошибка':detail==='Пауза'?'Пауза':detail.includes('движение продолжается')?'Движение':detail.includes('не подтверждена')?'Стоп ?':'';
  set('[data-course-outcome]',short);
  const outcome=container.querySelector('[data-course-outcome]');if(outcome){outcome.hidden=!short;outcome.setAttribute('aria-label',detail);}
  return true;
}
