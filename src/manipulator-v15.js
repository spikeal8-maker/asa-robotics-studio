import * as THREE from 'three';

export const MANIPULATOR_PRESETS=Object.freeze([
  {id:'arm-articulated',kind:'articulated',label:'Угловой',description:'4 оси · захват'},
  {id:'arm-parallel',kind:'parallel',label:'Плоскопараллельный',description:'4 оси · параллелограмм'},
]);
export const MANIPULATOR_LIMITS=Object.freeze([[-90,90],[0,85],[-60,85],[-90,90]]);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number.isFinite(+n)?+n:a));
const radians=degrees=>degrees*Math.PI/180;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);

export function normalizeManipulator(raw){
  if(!raw||!['articulated','parallel'].includes(raw.kind))return null;
  const defaults=raw.kind==='parallel'?[0,35,20,0]:[0,35,70,0];
  const angles=defaults.map((fallback,i)=>clamp(raw.angles?.[i]??fallback,...MANIPULATOR_LIMITS[i]));
  const targets=angles.map((a,i)=>clamp(raw.targets?.[i]??a,...MANIPULATOR_LIMITS[i]));
  return {kind:raw.kind,angles,targets,gripper:clamp(raw.gripper??.65,0,1),targetGripper:clamp(raw.targetGripper??raw.gripper??.65,0,1),speed:clamp(raw.speed??60,5,120)};
}

export function createManipulatorConfig(kind){return normalizeManipulator({kind});}

/** Four measured joint coordinates. Lengths are metres; angles are degrees. */
export function getManipulatorPose(robot){
  const arm=normalizeManipulator(robot?.manipulator);if(!arm)return null;
  const [yaw,shoulder,elbow,wrist]=arm.angles.map(radians),base=v(0,.085,0),upperLength=.135,foreLength=.147;
  const rotation=new THREE.Quaternion().setFromAxisAngle(v(0,1,0),yaw);
  const localElbow=v(0,.085+upperLength*Math.cos(shoulder),-upperLength*Math.sin(shoulder));
  const foreAngle=arm.kind==='parallel'?Math.PI/2+elbow:shoulder+elbow;
  const localWrist=localElbow.clone().add(v(0,foreLength*Math.cos(foreAngle),-foreLength*Math.sin(foreAngle)));
  const toolPitch=arm.kind==='parallel'?0:foreAngle-Math.PI/2+wrist;
  const toolRotation=rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(1,0,0),toolPitch));
  if(arm.kind==='parallel')toolRotation.multiply(new THREE.Quaternion().setFromAxisAngle(v(0,1,0),wrist));
  const elbowPoint=localElbow.applyQuaternion(rotation),wristPoint=localWrist.applyQuaternion(rotation),axis=v(0,-1,0).applyQuaternion(toolRotation);
  const tcp=wristPoint.clone().addScaledVector(axis,.066);
  return {arm,base,elbow:elbowPoint,wrist:wristPoint,tcp,axis,rotation,toolRotation,upperLength,foreLength};
}

function segment(id,a,b,width=.025,depth=.029){
  const direction=b.clone().sub(a),length=direction.length();
  return {id,center:a.clone().add(b).multiplyScalar(.5).toArray(),size:[width,length,depth],quaternion:new THREE.Quaternion().setFromUnitVectors(v(0,1,0),direction.normalize()).toArray()};
}

export function getManipulatorCollisionBoxes(robot){
  const p=getManipulatorPose(robot);if(!p)return [];
  const result=[{id:'arm-base',center:[0,.022,0],size:[.13,.044,.13],quaternion:[0,0,0,1]},segment('arm-upper',p.base,p.elbow),segment('arm-fore',p.elbow,p.wrist,.023,.027)];
  const q=p.toolRotation,toolPoint=(x,y,z)=>v(x,y,z).applyQuaternion(q).add(p.wrist).toArray();
  result.push({id:'arm-tool',center:toolPoint(0,-.021,0),size:[.041,.034,.03],quaternion:q.toArray()});
  const opening=.009+p.arm.gripper*.031;
  for(const side of [-1,1])result.push({id:side<0?'arm-finger-left':'arm-finger-right',center:toolPoint(side*opening,-.056,0),size:[.009,.036,.016],quaternion:q.toArray()});
  return result;
}

export function stepManipulator(state,dt){
  const raw=state.robot?.manipulator;if(!raw)return;
  const arm=normalizeManipulator(raw),time=clamp(dt,0,.25),amount=arm.speed*time;
  arm.angles=arm.angles.map((a,i)=>a+clamp(arm.targets[i]-a,-amount,amount));
  arm.gripper+=clamp(arm.targetGripper-arm.gripper,-time*1.5,time*1.5);
  // The tool cannot be driven through the mounting surface. Stop that attempted
  // movement at the last valid pose instead of letting it reappear below ground.
  const candidate={...state.robot,manipulator:arm},boxes=getManipulatorCollisionBoxes(candidate);
  const lowest=boxes.filter(b=>b.id!=='arm-base').every(b=>{
    const rotation=new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().fromArray(b.quaternion)).elements;
    const halfY=Math.abs(rotation[1])*b.size[0]/2+Math.abs(rotation[5])*b.size[1]/2+Math.abs(rotation[9])*b.size[2]/2;
    return b.center[1]-halfY>=.002;
  });
  if(lowest){raw.angles=arm.angles;raw.gripper=arm.gripper;state.sim.armBlocked=false;}
  else state.sim.armBlocked=true;
  state.sim.left=0;state.sim.right=0;state.sim.speed=0;
}

function addEdges(mesh){const edges=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry,32),new THREE.LineBasicMaterial({color:'#405166',transparent:true,opacity:.65}));mesh.add(edges);return mesh;}
function material(color,metalness=.12){return new THREE.MeshStandardMaterial({color,roughness:.55,metalness});}

export function createManipulatorModel(config,onField=false){
  const group=new THREE.Group(),parts=new Map(),nodes=new Map(),arm=normalizeManipulator(config.manipulator);
  const mats={base:material('#dce5ef'),link:material('#f1f4f7'),joint:material('#6785d5'),metal:material('#aabacb',.55),grip:material('#66788b')};
  const base=new THREE.Mesh(new THREE.CylinderGeometry(.069,.074,.044,32),mats.base);base.position.y=.022;addEdges(base);group.add(base);parts.set('chassis',base);
  const cap=new THREE.Mesh(new THREE.CylinderGeometry(.045,.05,.025,32),mats.joint);cap.position.y=.055;addEdges(cap);group.add(cap);
  for(const x of [-.044,.044])for(const z of [-.044,.044]){const bolt=new THREE.Mesh(new THREE.CylinderGeometry(.0035,.0035,.004,10),mats.metal);bolt.position.set(x,.046,z);group.add(bolt);}
  for(const box of getManipulatorCollisionBoxes(config).filter(b=>b.id!=='arm-base')){
    const mesh=addEdges(new THREE.Mesh(new THREE.BoxGeometry(...box.size),box.id.includes('finger')?mats.grip:box.id==='arm-tool'?mats.joint:mats.link));
    mesh.name=box.id;group.add(mesh);nodes.set(box.id,mesh);parts.set(box.id,mesh);
  }
  const joints=[];for(let i=0;i<3;i++){const joint=new THREE.Mesh(new THREE.CylinderGeometry(i? .022:.029,i?.022:.029,.036,24),mats.joint);joint.rotation.z=Math.PI/2;addEdges(joint);group.add(joint);joints.push(joint);}
  const parallels=[];
  if(arm.kind==='parallel')for(const side of [-1,1])for(let i=0;i<2;i++){const bar=addEdges(new THREE.Mesh(new THREE.BoxGeometry(.007,i? .147:.135,.009),mats.metal));group.add(bar);parallels.push({bar,side,section:i});}
  const marker=new THREE.Mesh(new THREE.SphereGeometry(.003,12,8),material('#eb9861'));group.add(marker);
  group.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;node.userData.selection={kind:'robot'};}});
  group.name='stationary-'+arm.kind;group.userData.manipulator=true;
  function update(state){
    const robot=state?.robot||config,p=getManipulatorPose(robot);if(!p)return;
    for(const box of getManipulatorCollisionBoxes(robot)){const mesh=nodes.get(box.id);if(mesh){mesh.position.fromArray(box.center);mesh.quaternion.fromArray(box.quaternion);}}
    [p.base,p.elbow,p.wrist].forEach((position,i)=>{joints[i].position.copy(position);joints[i].quaternion.copy(p.rotation).multiply(new THREE.Quaternion().setFromAxisAngle(v(0,0,1),Math.PI/2));});
    for(const {bar,side,section}of parallels){const offset=v(side*.021,.012,0).applyQuaternion(p.rotation),a=(section?p.elbow:p.base).clone().add(offset),b=(section?p.wrist:p.elbow).clone().add(offset),spec=segment('',a,b);bar.position.fromArray(spec.center);bar.quaternion.fromArray(spec.quaternion);}
    marker.position.copy(p.tcp);
    if(onField){group.position.set(state.sim?.x||0,state.sim?.y||0,state.sim?.z||0);group.rotation.y=state.sim?.yaw||0;}
  }
  update({robot:config,sim:{}});
  return {group,parts,update,layout:{baseY:0,topY:.35,track:.13,wheelZ:0},manipulator:true};
}

export function manipulatorPreviewSVG(kind){
  const parallel=kind==='parallel';
  return `<svg viewBox="0 0 160 104" role="img" aria-label="${parallel?'Плоскопараллельный':'Угловой'} манипулятор"><ellipse cx="76" cy="94" rx="47" ry="7" fill="#e5ebf4"/><path d="M45 79h49l8 14H37z" fill="#dbe5ef" stroke="#50627b"/><path d="M68 79V52l22-32 37 27" fill="none" stroke="#4c607a" stroke-width="14" stroke-linejoin="round"/><path d="M68 79V52l22-32 37 27" fill="none" stroke="#f0f3f7" stroke-width="10" stroke-linejoin="round"/>${parallel?'<path d="m78 53 19-29 36 25M64 49l20-31 37 29" fill="none" stroke="#8ca0ba" stroke-width="3"/>':''}<g fill="#6c88d8" stroke="#405b92"><circle cx="68" cy="52" r="8"/><circle cx="90" cy="20" r="8"/><circle cx="127" cy="47" r="7"/></g><path d="M127 53v10m-8 0h16m-16 0v15m16-15v15" fill="none" stroke="#61768d" stroke-width="5" stroke-linecap="round"/></svg>`;
}
