import * as THREE from 'three';
import {getRobotStability} from './robot-model.js';

const mm=value=>(value*1000).toLocaleString('ru-RU',{maximumFractionDigits:1});
const degrees=value=>value.toLocaleString('ru-RU',{maximumFractionDigits:1});

/** A deliberately opt-in static support sketch, sharing the actual mount data. */
export function createBalanceOverlay({container,camera,getState}){
  const layer=document.createElement('div');layer.className='robot-balance';layer.hidden=true;
  layer.innerHTML='<svg aria-hidden="true"></svg><div class="balance-readout" role="status"></div>';
  container.appendChild(layer);
  const drawing=layer.querySelector('svg'),output=layer.querySelector('div');
  let key='',data=null;
  const project=(p,w,h)=>{
    const v=new THREE.Vector3(p.x,p.y,p.z).project(camera);
    return {x:(v.x+1)*w/2,y:(1-v.y)*h/2,visible:v.z>-1&&v.z<1};
  };
  return {
    update(){
      const state=getState(),enabled=state.view?.centerMass&&Number(state.robot.explode)<.01;
      layer.hidden=!enabled;if(!enabled)return;
      const next=JSON.stringify([state.robot.parts,state.robot.placements,state.robot.lineSensorCount,state.robot.lineSensorLayout,state.robot.servoLevel,state.robot.servoAngle]);
      if(next!==key){key=next;data=getRobotStability(state.robot);}
      const w=container.clientWidth,h=container.clientHeight;
      drawing.setAttribute('viewBox',`0 0 ${w} ${h}`);
      if(data.contacts.length!==3){drawing.innerHTML='';output.textContent='Для оценки нужны два колеса и задняя опора';return;}
      const contacts=data.contacts.map(p=>project({...p,y:.001},w,h));
      const c=project(data.center,w,h),ground=project({...data.center,y:.001},w,h);
      const color=data.inside?'#25866b':'#c26135';
      drawing.innerHTML=contacts.every(p=>p.visible)?`<polygon points="${contacts.map(p=>p.x+','+p.y).join(' ')}" fill="${color}" fill-opacity=".10" stroke="${color}" stroke-width="1.3"/>${contacts.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="3" fill="${color}" stroke="#fff"/>`).join('')}<path d="M${c.x},${c.y} L${ground.x},${ground.y}" stroke="#d27a2b" stroke-width="1.2" stroke-dasharray="4 3"/><circle cx="${ground.x}" cy="${ground.y}" r="4" fill="#ee8a35" stroke="#fff"/>`:'';
      output.innerHTML=`<strong>Баланс · оценка</strong><span>≈ ${Math.round(data.totalMass*1000)} г · центр на высоте ${mm(data.center.y)} мм</span><span>${data.inside?'Запас до края опоры':'Центр вне опор'}: ${mm(data.minimumMargin)} мм</span><small>Статический предел: вперёд ${degrees(data.criticalSlope.front)}°, назад ${degrees(data.criticalSlope.rear)}°</small>`;
    },
    dispose(){layer.remove();}
  };
}
