import {Box3} from 'three';
import {createRobotModel,getRobotMechanics,getRobotMassProperties} from './robot-model.js';

// Contact geometry is deliberately much smaller than the CAD render geometry.
// Each plate/module keeps its own measured envelope; the empty space between
// decks and beneath the chassis is not replaced by one invisible solid box.
const cache=new Map();
const finite=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
function measuredBounds(node,{excludeHinge=false}={}){
 const box=new Box3();node.traverse(mesh=>{
  if(!mesh.isMesh||mesh.userData.printedLabel||mesh.material?.transparent)return;
  if(excludeHinge){for(let p=mesh;p&&p!==node;p=p.parent)if(p.name==='servo-hinge')return;}
  mesh.geometry.computeBoundingBox();box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
 });return box;
}
export function robotContactKey(config={}){
 return JSON.stringify([config.parts,config.specs,config.placements,config.lineSensorCount,config.lineSensorLayout,config.servoLevel,config.builderMode,config.customRevision,config.customBaseId,(config.customParts||[]).map(p=>[p.id,p.size,p.position,p.rotation]),config.sensorLayoutV27]);
}
export function getRobotContactGeometry(config={},key=robotContactKey(config)){
 if(cache.has(key))return cache.get(key);
 if(!config.parts?.chassis)return null;
 const clean={...config,explode:0,servoAngle:0},mechanics=getRobotMechanics(clean);
 // Unresolved/custom legacy identifiers retain the simple chassis collider.
 if(!mechanics.mechanicalProfile?.verifiedProfile){cache.set(key,null);return null;}
 const model=createRobotModel(clean),mass=getRobotMassProperties(clean);
 model.update({robot:clean,sim:{servoAngle:0}},false);model.group.updateMatrixWorld(true);
 const parts=[],bounds=new Box3(),excluded=new Set(['wheelLeft','wheelRight','caster','fasteners','motorMounts','standoffs','casterRiser']);
 for(const [slot,node] of model.parts){
  const box=measuredBounds(node);
  if(box.isEmpty())continue;bounds.union(box);
  if(excluded.has(slot))continue;
  // Preserve the actual selected deck, local offset and rotation of the motor
  // case. Only the moving horn/arm is handled by a separate kinematic body.
  if(slot==='servo')box.copy(measuredBounds(node,{excludeHinge:true}));
  if(box.isEmpty())continue;
  const center=['x','y','z'].map(a=>(box.min[a]+box.max[a])/2),size=['x','y','z'].map(a=>Math.max(.001,box.max[a]-box.min[a]));
  parts.push({slot:slot==='servo'?'servo-case':slot,kind:'box',center,size});
 }
 for(const slot of ['wheelLeft','wheelRight']){
  const p=mechanics.wheels?.[slot];if(!p||!config.parts?.[slot])continue;
  parts.push({slot,kind:'wheel',center:[p.x,p.y,p.z],radius:p.radius,width:finite(config.specs?.[slot]?.width,.02),yaw:finite(p.rotation)});
 }
 const caster=mechanics.caster;
 if(config.parts?.caster&&caster){
  const radius=caster.shape==='swivel'?.0105:.00635,angle=finite(caster.rotation)+finite(caster.swivelRotation),offset=caster.shape==='swivel'?.005:0;
  parts.push({slot:'caster',kind:'sphere',radius,center:[caster.x+Math.sin(angle)*offset,caster.y+radius,caster.z+Math.cos(angle)*offset]});
 }
 const center=mass.totalMass>0?[mass.center.x,mass.center.y,mass.center.z]:[0,.04,0];
 const result={key,parts,center,mass:Math.max(.05,finite(mass.totalMass,.5)),envelope:bounds.isEmpty()?null:{min:{x:bounds.min.x,y:bounds.min.y,z:bounds.min.z},max:{x:bounds.max.x,y:bounds.max.y,z:bounds.max.z}},method:'measured-component-envelopes-and-real-wheel-centres'};
 const geometries=new Set(),materials=new Set();model.group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[]))materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
 if(cache.size>=16)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
}
