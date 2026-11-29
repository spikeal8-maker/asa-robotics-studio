import {MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,normalizeManipulator,manipulatorPreviewSVG,getManipulatorPose} from './manipulator-v15.js';

export function manipulatorCardsHTML(robot){
  return `<div class="arm-ready-cards" role="group" aria-label="Стационарные манипуляторы">${MANIPULATOR_PRESETS.map(p=>`<button type="button" class="arm-ready-card${robot.manipulator?.kind===p.kind?' selected':''}" data-cu-action="kit-${p.id}" aria-pressed="${robot.manipulator?.kind===p.kind}" title="${p.label} · ${p.description}">${manipulatorPreviewSVG(p.kind)}<strong>${p.label}</strong><small>${p.description}</small></button>`).join('')}</div>`;
}
export function manipulatorControlsHTML(robot){
  const a=normalizeManipulator(robot.manipulator);if(!a)return '';
  const labels=['Основание','Плечо',a.kind==='parallel'?'Параллелограмм':'Локоть',a.kind==='parallel'?'Поворот инструмента':'Наклон кисти'];
  return `<section class="arm-inspector" aria-label="Управление манипулятором"><header><h3>Суставы</h3><span>4 оси · неподвижное основание</span></header>${a.targets.map((value,i)=>`<label class="arm-joint-row"><span>J${i+1} · ${labels[i]}</span><output data-arm-angle-output="${i}">${Math.round(a.angles[i])}°</output><input type="range" data-arm-joint="${i}" min="${MANIPULATOR_LIMITS[i][0]}" max="${MANIPULATOR_LIMITS[i][1]}" step="1" value="${value}" aria-label="J${i+1}: ${labels[i]}"></label>`).join('')}<label class="arm-joint-row"><span>Захват</span><output data-arm-gripper-output>${Math.round(a.gripper*100)}%</output><input type="range" data-arm-gripper min="0" max="100" step="1" value="${a.targetGripper*100}" aria-label="Раскрытие захвата"></label><label class="arm-joint-row"><span>Скорость суставов</span><output data-arm-speed-output>${a.speed}°/с</output><input type="range" data-arm-speed min="5" max="120" step="5" value="${a.speed}" aria-label="Скорость суставов"></label><div class="arm-actions"><button type="button" class="button outlined" data-action="arm-home">Исходная поза</button><button type="button" class="button outlined" data-action="arm-hold">Удерживать</button></div><div class="arm-tcp"><span>Инструмент · X / Y / Z, мм</span><output data-arm-tcp></output><small data-arm-status>Двигайте ползунки или запустите программу.</small></div><details class="cu-balance"><summary>Как управлять</summary><p class="cu-note">J1 поворачивает основание. J2 и J3 перемещают звенья. J4 меняет положение инструмента. В плоскопараллельной модели захват сохраняет вертикальное положение при движении плеча и предплечья.</p><p class="cu-note">Это учебные кинематические модели с физическими контактами звеньев. Они не являются точной CAD-копией Dobot. Команды перемещения суставов и захвата находятся в разделе «Программа».</p></details></section>`;
}
export function updateManipulatorControls(root,state){
  const a=state.robot?.manipulator;if(!a)return;
  root.querySelectorAll('[data-arm-angle-output]').forEach(e=>e.textContent=Math.round(a.angles[+e.dataset.armAngleOutput])+'°');
  root.querySelectorAll('[data-arm-joint]').forEach(e=>{if(e!==document.activeElement)e.value=a.targets[+e.dataset.armJoint];});
  const grip=root.querySelector('[data-arm-gripper-output]');if(grip)grip.textContent=Math.round(a.gripper*100)+'%';
  const speed=root.querySelector('[data-arm-speed-output]');if(speed)speed.textContent=a.speed+'°/с';
  const tcp=root.querySelector('[data-arm-tcp]');if(tcp)tcp.textContent=getManipulatorPose(state.robot).tcp.toArray().map(v=>Math.round(v*1000)).join(' / ');
  const status=root.querySelector('[data-arm-status]');if(status)status.textContent=state.sim.armBlocked?'Достигнута поверхность основания. Измените целевой угол.':state.sim.running?'Программа выполняется':'Ручное управление';
}
