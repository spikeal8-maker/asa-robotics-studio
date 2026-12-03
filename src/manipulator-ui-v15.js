import {MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,MANIPULATOR_TOOLS,normalizeManipulator,getManipulatorPose,getManipulatorToolPose,manipulatorJointLabels} from './manipulator-v15.js';

const toolIcons={
 gripper:'<path d="M7 3h10v5H7zM5 9h14M6 10v8h3m9-8v8h-3M9 18v3m6-3v3"/>',
 suction:'<path d="M9 3h6v7H9zM12 10v4m-3 0  -5 6h16l-5-6zM7 20v1m10-1v1"/>',
 pen:'<path d="m9 3 6 0 0 14-3 4-3-4zM9 7h6M9 17h6M5 10h3m8 0h3"/>',
};
const icon=kind=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${toolIcons[kind]}</svg>`;
const jointDescriptions=kind=>['Поворот всей руки вокруг вертикальной оси','Подъём основного звена',kind==='parallel'?'Поворот второго звена относительно вертикального рычага':'Поворот предплечья относительно плеча',kind==='parallel'?'Вращение инструмента вокруг вертикальной оси; наклон сохраняется':'Наклон кисти относительно предплечья','Независимое вращение инструмента вокруг его собственной оси'];

export const MANIPULATOR_READY_PRESETS_V23=Object.freeze(MANIPULATOR_PRESETS.filter(p=>p.profile==='standard'));

/** The larger v21 arm remains a valid saved assembly. Only a loaded assembly
 * adds its legacy option to the selector; it is not a third new ready robot. */
export function manipulatorSelectionPresetsV23(robot){
 const arm=normalizeManipulator(robot?.manipulator);
 return MANIPULATOR_PRESETS.filter(p=>p.profile==='standard'||(arm?.kind===p.kind&&arm?.profile===p.profile));
}

export function manipulatorCardsHTML(robot){
 const arm=normalizeManipulator(robot?.manipulator),selected=p=>arm?.kind===p.kind&&arm?.profile===p.profile;
 return `<div class="arm-ready-cards" role="group" aria-label="Стационарные манипуляторы">${MANIPULATOR_READY_PRESETS_V23.map(p=>`<button type="button" class="arm-ready-card${selected(p)?' selected':''}" data-cu-action="kit-${p.id}" aria-pressed="${selected(p)}" title="${p.label} · ${p.description}" aria-label="Загрузить манипулятор: ${p.label}"><span class="arm-ready-preview" data-cu-arm-preview="${p.id}" aria-hidden="true"></span><strong>${p.label}</strong><small>${p.description}</small>${selected(p)?'<span class="cu-ready-selected" aria-hidden="true">✓</span>':''}</button>`).join('')}</div>`;
}
export function manipulatorControlsHTML(robot){
 const a=normalizeManipulator(robot.manipulator);if(!a)return '';
 const labels=manipulatorJointLabels(a.kind),descriptions=jointDescriptions(a.kind);
 return `<section class="arm-inspector arm-inspector-v16" aria-label="Управление манипулятором">
  <header class="arm-heading"><div><h3>${a.kind==='parallel'?'Параллелограмм':a.profile==='long-reach'?'Большой угловой':'Угловой манипулятор'}</h3><span>${a.profile==='long-reach'?'Звенья 180 / 190 мм':'Неподвижное основание'}</span></div><span class="arm-axis-count">${a.angles.length===5?'5 осей':'4 оси'}</span></header>
  <div class="arm-tool-picker" role="group" aria-label="Рабочий инструмент">${MANIPULATOR_TOOLS.map(t=>`<button type="button" data-arm-tool="${t.id}" aria-pressed="${a.tool===t.id}" class="${a.tool===t.id?'selected':''}" title="Установить: ${t.label}">${icon(t.id)}<span>${t.label}</span></button>`).join('')}</div>
  <section class="arm-tool-operation" aria-label="Действие инструмента">
   <div data-arm-tool-settings="gripper"${a.tool!=='gripper'?' hidden':''}><label class="arm-joint-row arm-grip-row"><span>Раскрытие</span><output data-arm-gripper-output>${Math.round(a.gripper*100)}%</output><input type="range" data-arm-gripper min="0" max="100" step="1" value="${a.targetGripper*100}" aria-label="Раскрытие захвата"></label><div class="arm-grip-scale"><span>Закрыт</span><span>Открыт</span></div></div>
   <div class="arm-tool-toggle-row" data-arm-tool-settings="suction"${a.tool!=='suction'?' hidden':''}><span>Вакуум<span class="arm-operation-hint">Контакт с поверхностью</span></span><button type="button" data-arm-tool-active="${!a.toolActive}" aria-pressed="${a.toolActive}">${a.toolActive?'Выключить':'Включить'}</button></div>
   <div class="arm-tool-toggle-row" data-arm-tool-settings="pen"${a.tool!=='pen'?' hidden':''}><span><i class="arm-ink-dot"></i>Рисование<span class="arm-operation-hint">След при касании</span></span><button type="button" data-arm-tool-active="${!a.toolActive}" aria-pressed="${a.toolActive}">${a.toolActive?'Выключить':'Включить'}</button></div>
   <p class="arm-tool-status" data-arm-tool-status role="status">${a.tool==='gripper'?'Перемещайте губки до контакта с предметом.':a.tool==='suction'?'Подведите присоску к ровной поверхности.':'Подведите кончик ручки к полю.'}</p>
  </section>
  <section class="arm-sensors-v20" aria-label="Датчики и управление"><h4>Датчики и управление</h4><div class="arm-sensor-options">${[['distance','Расстояние'],['color','Цвет'],['keyboard','Клавиатура'],['pointer','Указатель']].map(([key,label])=>`<label><input type="checkbox" data-arm-sensor="${key}"${a.sensors[key]?' checked':''}><span>${label}</span></label>`).join('')}</div><div class="arm-sensor-readings"><output data-arm-sensor-distance${a.sensors.distance?'':' hidden'}>—</output><output data-arm-sensor-color${a.sensors.color?'':' hidden'}>—</output></div></section>
  <section class="arm-joints" aria-label="Оси манипулятора"><h4>Положение</h4>${a.targets.map((value,i)=>`<label class="arm-joint-row${i===4?' arm-wrist-roll-row':''}" title="${descriptions[i]}"><span><b class="arm-joint-id">J${i+1}</b>${labels[i]}</span><output data-arm-angle-output="${i}">${Math.round(a.angles[i])}°</output><input type="range" data-arm-joint="${i}" min="${MANIPULATOR_LIMITS[i][0]}" max="${MANIPULATOR_LIMITS[i][1]}" step="1" value="${value}" aria-label="J${i+1}: ${labels[i]}"></label>`).join('')}</section>
  <label class="arm-joint-row arm-speed-row"><span>Скорость</span><output data-arm-speed-output>${a.speed}°/с</output><input type="range" data-arm-speed min="5" max="120" step="5" value="${a.speed}" aria-label="Скорость суставов"></label>
  <div class="arm-actions"><button type="button" data-action="arm-home" title="Плавно вернуться в исходную позу"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 9a6 6 0 1 1 1 5M4 4v5h5"/></svg>Исходная поза</button><button type="button" data-action="arm-hold" title="Остановить суставы в текущем положении"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M7 4v12M13 4v12"/></svg>Удерживать</button></div>
  <div class="arm-tcp"><span>Инструмент от основания <small>мм</small></span><output data-arm-tcp></output><div class="arm-coordinate-grid">${['X','Y','Z'].map((axis,i)=>`<div><span>${axis}</span><strong data-arm-coordinate="${i}">—</strong></div>`).join('')}</div><small data-arm-status>Ручное управление</small></div>
  <details class="arm-mechanics-info"><summary>Как устроено</summary><p>${a.kind==='parallel'?'Две пары равных рычагов образуют замкнутые параллелограммы. Вертикальные соединительные рычаги удерживают инструмент направленным вниз. J1 поворачивает руку, J2 поднимает первое звено, J3 меняет вылет, J4 вращает инструмент вокруг вертикальной оси.':'Открытые парные пластины соединены поперечными втулками и шарнирами. J1 поворачивает основание, J2 поднимает плечо, J3 поворачивает предплечье. J4 наклоняет обойму кисти; отдельный привод J5 вращает выходной фланец и инструмент, сохраняя выбранный наклон.'}</p><p>Захват удерживает предмет между губками; присоска требует контакта; ручка оставляет след только у поверхности. Ограничение нагрузки в этой модели: захват 180 г, присоска 120 г.</p><p>Авторская учебная геометрия по принципам сервоманипуляторов и Dobot Magician. Не копия CAD и не размеры для изготовления.</p></details>
 </section>`;
}
export function updateManipulatorControls(root,state){
 const a=normalizeManipulator(state.robot?.manipulator);if(!a)return;
 root.querySelectorAll('[data-arm-sensor]').forEach(e=>e.checked=a.sensors[e.dataset.armSensor]===true);
 const sensors=state.sim.manipulatorSensors,distance=root.querySelector('[data-arm-sensor-distance]'),color=root.querySelector('[data-arm-sensor-color]');
 if(distance){distance.hidden=!a.sensors.distance;distance.textContent=sensors?.distanceCm===null||!sensors?'Расстояние: —':sensors.distanceHit?`Расстояние: ${sensors.distanceCm.toFixed(1)} см`:'Дальше 200 см';}
 if(color){color.hidden=!a.sensors.color;const c=sensors?.color;color.textContent=c?`Цвет: ${c.r}, ${c.g}, ${c.b}`:'Цвет: нет поверхности';color.style.borderLeft=c?`10px solid rgb(${c.r},${c.g},${c.b})`:'';}
 root.querySelectorAll('[data-arm-angle-output]').forEach(e=>e.textContent=Math.round(a.angles[+e.dataset.armAngleOutput])+'°');
 root.querySelectorAll('[data-arm-joint]').forEach(e=>{if(e!==document.activeElement)e.value=a.targets[+e.dataset.armJoint];});
 const grip=root.querySelector('[data-arm-gripper-output]');if(grip)grip.textContent=Math.round(a.gripper*100)+'%';
 root.querySelectorAll('[data-arm-gripper]').forEach(e=>{if(e!==document.activeElement)e.value=a.targetGripper*100;});
 const speed=root.querySelector('[data-arm-speed-output]');if(speed)speed.textContent=a.speed+'°/с';
 root.querySelectorAll('[data-arm-speed]').forEach(e=>{if(e!==document.activeElement)e.value=a.speed;});
 root.querySelectorAll('[data-arm-tool]').forEach(e=>{const selected=e.dataset.armTool===a.tool;e.classList.toggle('selected',selected);e.setAttribute('aria-pressed',String(selected));});
 root.querySelectorAll('[data-arm-tool-settings]').forEach(e=>e.hidden=e.dataset.armToolSettings!==a.tool);
 root.querySelectorAll('[data-arm-tool-active]').forEach(e=>{e.dataset.armToolActive=String(!a.toolActive);e.setAttribute('aria-pressed',String(a.toolActive));e.textContent=a.toolActive?'Выключить':'Включить';});
 const p=getManipulatorPose(state.robot),coordinates=p.tcp.toArray().map(n=>Math.round(n*1000));
 const tcp=root.querySelector('[data-arm-tcp]');if(tcp)tcp.textContent=coordinates.join(' / ');
 root.querySelectorAll('[data-arm-coordinate]').forEach(e=>e.textContent=coordinates[+e.dataset.armCoordinate]);
 const status=root.querySelector('[data-arm-status]');if(status)status.textContent=state.sim.armBlocked?(String(state.sim.armBlockedBy||'').startsWith('self:')?'Части руки соприкоснулись. Отведите сустав.':'Достигнута поверхность. Измените угол.'):state.sim.running?'Выполняется программа':'Ручное управление';
 const toolStatus=root.querySelector('[data-arm-tool-status]'),physicalStatus=state.sim.armToolStatus||state.sim.manipulatorTool?.message;
 if(toolStatus)toolStatus.textContent=(typeof physicalStatus==='string'?physicalStatus:physicalStatus?.message)||(a.tool==='gripper'?`Просвет между губками ${Math.round(getManipulatorToolPose(state.robot).opening*1000)} мм`:a.tool==='suction'?(a.toolActive?'Вакуум включён · ожидает контакт':'Вакуум выключен'):(a.toolActive?'Рисование включено · ожидает касание':'Рисование выключено'));
}
