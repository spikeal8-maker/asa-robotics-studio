import {getSensorLayoutV27,makeSensorLayoutV27,SENSOR_SIDES_V27,SENSOR_SIDE_LABELS_V27} from './sensor-layout-v27.js';
import {getRobotSensorMountCheckV27} from './robot-model.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const pinLabel=pin=>pin===null||pin===undefined?'не назначен':/^\d+$/.test(String(pin))?'D'+pin:pin;
const counts=robot=>Object.fromEntries(SENSOR_SIDES_V27.map(side=>[side,getSensorLayoutV27(robot).ranges.filter(c=>c.side===side).length]));
const options=(values,current)=>values.map(([value,label])=>`<option value="${esc(value)}"${String(current)===String(value)?' selected':''}>${esc(label)}</option>`).join('');
const uniqueIssues=issues=>issues.filter((issue,index)=>issues.findIndex(other=>other.code===issue.code&&other.message===issue.message&&String(other.ids)===String(issue.ids))===index);
function inspectProposal(robot,proposal){
  if(!proposal.valid)return {...proposal,mountCheck:null};
  const mountCheck=getRobotSensorMountCheckV27({...robot,sensorLayoutV27:proposal.layout});
  return {...proposal,valid:proposal.valid&&mountCheck.valid,issues:uniqueIssues([...proposal.issues,...mountCheck.issues]),mountCheck};
}
function previewMarkup(proposal){
  const ranges=proposal.layout?.ranges||[],rear=proposal.layout?.rearLineCount||0;
  const rows=ranges.map(channel=>`<li><b>${esc(SENSOR_SIDE_LABELS_V27[channel.id.split('-')[1]]||channel.id)} ${esc(channel.id.split('-').at(-1))}</b> · ${channel.part==='sensor-ping3'?'PING)))':'HC-SR04'} · ${Object.entries(channel.pins).map(([role,pin])=>`${esc(role==='signal'?'SIG':role.toUpperCase())} ${esc(pinLabel(pin))}`).join(' / ')}${channel.connected===false?' · отключён':''}</li>`).join('');
  const issues=proposal.issues.map(issue=>`<li class="${issue.severity==='error'?'sensor-layout-error':'sensor-layout-warning'}">${esc(issue.message)}</li>`).join('');
  return `<p><b>${proposal.valid?'Размещение проверено в модели':'Размещение требует исправления'}</b></p><ul>${rows||'<li>Дальномеры не установлены.</li>'}${rear?`<li>Задняя линия: ${rear===1?'A3':'A3 / A4'}. Передние каналы сохраняют свои номера.</li>`:''}</ul>${issues?`<ul aria-label="Результат проверки размещения">${issues}</ul>`:''}<p class="muted">5 В и общая земля — фиксированная логическая схема Studio. Проверка габаритов не подтверждает изготовление, прочность крепления или калибровку настоящего датчика.</p>`;
}

/** Markup only. The constructor's existing delegation owns events and applies
 * the returned proposal through its own undo/dirty/project transition path. */
export function sensorLayoutMarkupV29(robot={}){
  if(robot.manipulator)return '';
  const layout=getSensorLayoutV27(robot),rangeCounts=counts(robot),parts=new Set(layout.ranges.map(c=>c.part)),part=parts.size>1?'mixed':layout.ranges[0]?.part||robot.parts?.sensor||'sensor-hcsr04';
  const proposal=inspectProposal(robot,{layout:{version:1,ranges:layout.ranges.map(({id,part,pins,connected})=>({id,part,pins:{...pins},connected})),rearLineCount:layout.rearLineCount},valid:layout.valid,issues:layout.issues});
  return `<section class="cu-sensor-layout" data-sensor-layout aria-label="Размещение датчиков"><h3>Размещение датчиков</h3><label class="cu-layout-select"><span>Тип дальномеров</span><select data-sensor-range-part aria-label="Тип дальномеров">${options([...(part==='mixed'?[['mixed','Сохранить разные типы']]:[]),['sensor-hcsr04','HC-SR04 · TRIG / ECHO'],['sensor-ping3','PING))) · один SIG']],part)}</select></label>${SENSOR_SIDES_V27.map(side=>`<label class="cu-layout-select"><span>${esc(SENSOR_SIDE_LABELS_V27[side])}</span><select data-sensor-range-count="${side}" aria-label="Дальномеры: ${esc(SENSOR_SIDE_LABELS_V27[side].toLowerCase())}">${options([[0,'Нет'],[1,'Один'],[2,'Два — если допускает сборка']],rangeCounts[side])}</select></label>`).join('')}<label class="cu-layout-select"><span>Датчики линии сзади</span><select data-sensor-rear-line-count aria-label="Число задних датчиков линии">${options([[0,'Нет'],[1,'Один · A3'],[2,'Два · A3 / A4']],layout.rearLineCount)}</select></label><p class="muted">Новый набор применяется отдельной кнопкой. Существующие типы и выводы сохраняются, пока это совместимо с выбранным набором; итоговые подключения показаны ниже.</p><div data-sensor-layout-preview role="status" aria-live="polite">${previewMarkup(proposal)}</div><button type="button" class="primary" data-action="sensor-layout-apply"${proposal.valid?'':' disabled'}>Применить размещение</button></section>`;
}

export function readSensorLayoutProposalV29(container,robot={}){
  const host=container?.matches?.('[data-sensor-layout]')?container:container?.querySelector?.('[data-sensor-layout]');
  if(!host)return {layout:null,valid:false,issues:[{code:'missing-controls',severity:'error',ids:[],message:'Панель размещения датчиков закрыта.'}],mountCheck:null};
  const selectors=[...SENSOR_SIDES_V27.map(side=>`[data-sensor-range-count="${side}"]`),'[data-sensor-range-part]','[data-sensor-rear-line-count]'];
  if(selectors.some(selector=>!host.querySelector(selector)))return {layout:null,valid:false,issues:[{code:'missing-controls',severity:'error',ids:[],message:'Панель размещения датчиков неполна. Откройте её заново.'}],mountCheck:null};
  const countValues=SENSOR_SIDES_V27.map(side=>host.querySelector(`[data-sensor-range-count="${side}"]`).value),part=host.querySelector('[data-sensor-range-part]').value,rearValue=host.querySelector('[data-sensor-rear-line-count]').value;
  if([...countValues,rearValue].some(value=>!['0','1','2'].includes(value))||!['mixed','sensor-hcsr04','sensor-ping3'].includes(part))return {layout:null,valid:false,issues:[{code:'invalid-controls',severity:'error',ids:[],message:'Выберите допустимое число и тип датчиков.'}],mountCheck:null};
  const rangeCounts=Object.fromEntries(SENSOR_SIDES_V27.map((side,index)=>[side,Number(countValues[index])])),rearLineCount=Number(rearValue);
  return inspectProposal(robot,makeSensorLayoutV27(robot,{rangeCounts,...(part==='mixed'?{}:{rangePart:part}),rearLineCount}));
}
export function refreshSensorLayoutProposalV29(container,robot={}){
  const proposal=readSensorLayoutProposalV29(container,robot),host=container?.matches?.('[data-sensor-layout]')?container:container?.querySelector?.('[data-sensor-layout]');
  const preview=host?.querySelector('[data-sensor-layout-preview]'),apply=host?.querySelector('[data-action="sensor-layout-apply"]');
  if(preview)preview.innerHTML=previewMarkup(proposal);if(apply)apply.disabled=!proposal.valid;return proposal;
}
