import * as THREE from 'three';
import { getRobotPusherPose } from './robot-model.js';
import { icon } from './ui-kit.js';

const vec = p => p?.isVector3 ? p.clone() : new THREE.Vector3(p.x, p.y, p.z);
const mm = m => (m * 1000).toLocaleString('ru-RU', {maximumFractionDigits: 1, minimumFractionDigits: 1});
const finite = p => p && [p.x, p.y, p.z].every(Number.isFinite);

/** Distances are computed from model-space surface hits, never screen pixels. */
export function measurePoints(a, b) {
  if (!finite(a) || !finite(b)) return null;
  return {distance: Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z), dx:b.x-a.x, dy:b.y-a.y, dz:b.z-a.z};
}

/** The arm is a capsule: its round end extends half its width past its centre. */
export function measurePusherReach(pose, frontZ) {
  if (!pose?.active || !Number.isFinite(frontZ)) return null;
  const radius = pose.arm.halfExtents.x;
  const endZ=pose.pivot.z-Math.cos(pose.yaw)*pose.length,atEnd=endZ<=pose.pivot.z;
  const tip = {
    x: atEnd?pose.pivot.x-Math.sin(pose.yaw)*pose.length:pose.pivot.x,
    y: pose.arm.center.y,
    z: Math.min(endZ,pose.pivot.z)-radius
  };
  const reach = Math.max(0,frontZ-tip.z);
  return {reach, height:pose.arm.center.y, thickness:pose.arm.halfExtents.y*2,
    tip, edge:{x:tip.x,y:tip.y,z:frontZ}, pivot:pose.pivot};
}

function visibleMeshBounds(root) {
  const bounds = new THREE.Box3();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const a=mesh.geometry.attributes.position, p=new THREE.Vector3();
    for (let i=0;i<a.count;i++) bounds.expandByPoint(p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld));
  });
  return bounds;
}

/** Only installed hardware contributes to dimensions; shadows and UI helpers do not. */
export function measureAssemblyBounds(robot) {
  const bounds = new THREE.Box3();
  for (const part of robot.parts.values()) {
    if (part.visible) bounds.union(visibleMeshBounds(part));
  }
  return bounds;
}

export function createRulerOverlay({container,camera,getRobot,getState,onChange,onClose}) {
  const layer=document.createElement('div');layer.className='robot-ruler';layer.hidden=true;
  layer.innerHTML='<svg class="ruler-drawing" aria-hidden="true"></svg><div class="ruler-controls"><select aria-label="Режим линейки"><option value="reach">Вылет толкателя</option><option value="size">Габариты</option><option value="points">Две точки</option></select><button type="button" class="ruler-clear" title="Очистить измерение" aria-label="Очистить измерение">'+icon('reset',16)+'</button><button type="button" title="Закрыть линейку" aria-label="Закрыть линейку">'+icon('close',16)+'</button><output aria-live="polite"></output></div>';
  container.appendChild(layer);
  const drawing=layer.querySelector('svg.ruler-drawing'),select=layer.querySelector('select'),output=layer.querySelector('output'),buttons=layer.querySelectorAll('button');
  let enabled=false,mode='reach',points=[],cachedKey='',cachedRobot=null,bounds=null,plateBounds=null;
  const notify=()=>{cachedKey='';onChange?.();};
  select.addEventListener('change',()=>{mode=select.value;points=[];notify();});
  buttons[0].addEventListener('click',()=>{points=[];notify();});
  buttons[1].addEventListener('click',()=>onClose?.());
  layer.querySelector('.ruler-controls').addEventListener('pointerdown',e=>e.stopPropagation());
  function projection(p,w,h) {
    const v=vec(p).project(camera);
    return {x:(v.x+1)*w/2,y:(1-v.y)*h/2,visible:v.z>-1&&v.z<1};
  }
  function segment(a,b,label,w,h,color='#3646aa',offset=18) {
    const p=projection(a,w,h),q=projection(b,w,h);if(!p.visible||!q.visible)return '';
    const dx=q.x-p.x,dy=q.y-p.y,length=Math.hypot(dx,dy),nx=length>1?-dy/length:0,ny=length>1?dx/length:-1;
    const x1=p.x+nx*offset,y1=p.y+ny*offset,x2=q.x+nx*offset,y2=q.y+ny*offset;
    const textWidth=Math.min(w-16,Math.max(60,label.length*6.5+18));
    const tx=Math.max(textWidth/2+4,Math.min(w-textWidth/2-4,(x1+x2)/2)),ty=Math.max(86,Math.min(h-20,(y1+y2)/2));
    return '<g stroke="'+color+'" fill="none" stroke-width="1.25"><path opacity=".55" d="M'+p.x+','+p.y+' L'+(x1+nx*5)+','+(y1+ny*5)+' M'+q.x+','+q.y+' L'+(x2+nx*5)+','+(y2+ny*5)+'"/><path d="M'+x1+','+y1+' L'+x2+','+y2+' M'+(x1-nx*4)+','+(y1-ny*4)+' L'+(x1+nx*4)+','+(y1+ny*4)+' M'+(x2-nx*4)+','+(y2-ny*4)+' L'+(x2+nx*4)+','+(y2+ny*4)+'"/><circle cx="'+p.x+'" cy="'+p.y+'" r="2.4" fill="'+color+'"/><circle cx="'+q.x+'" cy="'+q.y+'" r="2.4" fill="'+color+'"/></g><rect x="'+(tx-textWidth/2)+'" y="'+(ty-10)+'" width="'+textWidth+'" height="20" rx="5" fill="#ffffff" fill-opacity=".96"/><text x="'+tx+'" y="'+(ty+4)+'" text-anchor="middle" fill="#19233a" font-size="12" font-family="Arial,sans-serif">'+label+'</text>';
  }
  function update() {
    if(!enabled)return;
    const robot=getRobot(),state=getState();if(!robot)return;
    const w=container.clientWidth,h=container.clientHeight;
    drawing.setAttribute('viewBox','0 0 '+w+' '+h);
    if(mode!=='points'&&Number(state.robot.explode)>.01){output.textContent='Сверните разнесённую сборку для измерения';drawing.innerHTML='';return;}
    const key=JSON.stringify([state.robot.parts,state.robot.placements,state.robot.explode,state.robot.servoLevel,state.robot.lineSensorLayout,state.robot.lineSensorCount,state.robot.rangeMount,mode==='size'?state.sim.servoAngle:0]);
    if(robot!==cachedRobot&&cachedRobot)points=[];
    if(robot!==cachedRobot||key!==cachedKey){
      cachedRobot=robot;cachedKey=key;
      bounds=mode==='size'?measureAssemblyBounds(robot):null;
      const plate=robot.parts.get('chassis');plateBounds=plate?visibleMeshBounds(plate):null;
    }
    buttons[0].hidden=mode!=='points';
    const surfacePoints=points.map(p=>p.object?p.object.localToWorld(p.local.clone()):p.point);
    let html='';
    if(mode==='points'){
      if(surfacePoints.length===2){const d=measurePoints(...surfacePoints);output.textContent=mm(d.distance)+' мм · ΔX '+mm(Math.abs(d.dx))+' · ΔY '+mm(Math.abs(d.dy))+' · ΔZ '+mm(Math.abs(d.dz));html=segment(surfacePoints[0],surfacePoints[1],mm(d.distance)+' мм',w,h);}
      else {output.textContent=surfacePoints.length?'Выберите вторую точку':'Выберите две точки на модели';if(surfacePoints.length){const p=projection(surfacePoints[0],w,h);html='<circle cx="'+p.x+'" cy="'+p.y+'" r="4" fill="#5263df" stroke="#fff" stroke-width="2"/>';}}
    } else if(mode==='reach'){
      const data=measurePusherReach(getRobotPusherPose(state.robot,state.sim.servoAngle),plateBounds?.min.z);
      if(!data){output.textContent='Установите основание и SG90';}
      else {
        const forward=measurePusherReach(getRobotPusherPose(state.robot,90),plateBounds.min.z);
        const reference=Math.abs(Number(state.sim.servoAngle)-90)>1&&forward?' · при 90° '+mm(forward.reach)+' мм':'';
        output.textContent='Вылет '+mm(data.reach)+' мм'+reference+' · высота '+mm(data.height)+' мм';
        html=segment(data.edge,data.tip,'Вылет '+mm(data.reach)+' мм',w,h,'#4355c4',24);
        const bottom={x:data.tip.x,y:0,z:data.tip.z};html+=segment(bottom,data.tip,mm(data.height)+' мм',w,h,'#526072',-20);
      }
    } else if(bounds&&!bounds.isEmpty()) {
      const a=bounds.min,b=bounds.max,size=bounds.getSize(new THREE.Vector3());
      output.textContent=mm(size.x)+' × '+mm(size.z)+' × '+mm(size.y)+' мм';
      html=segment({x:a.x,y:a.y,z:b.z},{x:b.x,y:a.y,z:b.z},mm(size.x)+' мм',w,h,'#4355c4',22)
        +segment({x:b.x,y:a.y,z:a.z},{x:b.x,y:a.y,z:b.z},mm(size.z)+' мм',w,h,'#4355c4',-24)
        +segment({x:a.x,y:a.y,z:b.z},{x:a.x,y:b.y,z:b.z},mm(size.y)+' мм',w,h,'#526072',-20);
    }
    drawing.innerHTML=html;
  }
  return {
    setEnabled(value){enabled=!!value;layer.hidden=!enabled;notify();},
    addPoint(point,object){if(!enabled||mode!=='points'||!finite(point))return false;if(points.length===2)points=[];points.push({point:vec(point),object,local:object?object.worldToLocal(vec(point)):null});notify();return true;},
    isPointMode(){return enabled&&mode==='points';},
    update,
    dispose(){layer.remove();}
  };
}
