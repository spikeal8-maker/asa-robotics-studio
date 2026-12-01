import {fieldObjectDimensions} from './field-geometry-v8.js';
import {fieldQuaternion,rotateFieldVector} from './field-properties-v10.js';
import {zoneDistanceV17} from './field-zones-v17.js';
import {emitFieldExperienceEvent} from './field-experience-v12.js';

const contexts=new WeakMap();
const number=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
function taskCount(state){
 if(!state.robot?.manipulator)return 0;
 const preset=state.field?.preset||'',match=/^arm-(?:articulated(?:-long)?|parallel)(-sort)?$/.exec(preset);if(match)return match[1]?3:2;
 if(!/^campus-arm-(?:articulated|parallel)-v24$/.test(preset))return 0;
 // Explicit campus lessons use the same physical capture/release observer.
 // Their real, paired objects determine the count: joint and drawing lessons
 // contain no cubes and therefore cannot claim a completed placement task.
 let count=0;while(count<3&&(state.objects||[]).some(object=>object.id==='arm-cube-'+count&&object.material==='foam')&&(state.objects||[]).some(object=>object.id==='arm-place-'+count&&object.type==='zone'))count++;return count;
}
function isTask(state){return taskCount(state)>0;}
function context(state){let value=contexts.get(state);if(!value){value={held:null,picked:new Set(),released:new Set(),settling:new Map()};contexts.set(state,value);}return value;}

export function resetManipulatorTaskV17(state){
 contexts.delete(state);
 if(!isTask(state)){delete state.sim.manipulatorTask;return null;}
 state.sim.manipulatorTask={completed:[],completedZoneIds:[],total:taskCount(state),started:false,finished:false};
 return state.sim.manipulatorTask;
}

/** Moving a cube with the editor cannot count as a completed grasp or place,
 * including an edit after a previous valid grasp. The student must pick it up. */
export function invalidateManipulatorTaskCubeV17(state,id){
 const ctx=contexts.get(state);if(!ctx)return;
 ctx.picked.delete(id);ctx.released.delete(id);ctx.settling.delete(id);
 if(ctx.held===id)ctx.held=null;
 const task=state.sim?.manipulatorTask;if(!task)return;
 const index=task.completed.indexOf(id);if(index>=0){task.completed.splice(index,1);task.completedZoneIds.splice(index,1);task.finished=false;delete task.finishTime;}
}

function seatedInGoal(object,goal,body){
 const d=fieldObjectDimensions(object),q=body?[body.quaternion.x,body.quaternion.y,body.quaternion.z,body.quaternion.w]:fieldQuaternion(object);
 const center=body?body.position:{x:number(object.x),y:number(object.y)+d.height/2,z:number(object.z)};
 const velocity=body?body.velocity:{x:number(object.vx),y:number(object.vy),z:number(object.vz)};
 if(Math.hypot(velocity.x,velocity.y,velocity.z)>.025)return false;
 let bottom=Infinity;
 for(const x of [-d.width/2,d.width/2])for(const y of [-d.height/2,d.height/2])for(const z of [-d.depth/2,d.depth/2]){
  const p=rotateFieldVector([x,y,z],q);bottom=Math.min(bottom,center.y+p[1]);
  if(zoneDistanceV17(goal,center.x+p[0],center.z+p[2])>.0005)return false;
 }
 // Targets lie on the floor. Merely flying above a target is not placement.
 return Math.abs(bottom-number(goal.y))<=.003;
}

/** Called on the fixed physics clock, after tool contacts. Never called on an
 * editor-only frame. A grasp while running, release, full footprint, floor
 * support, and 0.2 seconds of settling are all required before acceptance. */
export function updateManipulatorTaskV17(state,dt,{bodyFor=()=>null,editedIds=null}={}){
 if(!isTask(state)){delete state.sim.manipulatorTask;contexts.delete(state);return null;}
 const task=state.sim.manipulatorTask||resetManipulatorTaskV17(state);
 if(!state.sim.running||task.finished)return task;
 const ctx=context(state),held=state.sim.manipulatorTool?.heldObjectId||null;
 if(held&&Array.from({length:task.total},(_,index)=>'arm-cube-'+index).includes(held)&&!editedIds?.has(held)){ctx.picked.add(held);ctx.released.delete(held);task.started=true;}
 if(ctx.held&&ctx.held!==held&&ctx.picked.has(ctx.held))ctx.released.add(ctx.held);
 ctx.held=held;
 for(let i=0;i<task.total;i++){
  const id='arm-cube-'+i,goalId='arm-place-'+i;
  if(task.completed.includes(id))continue;
  const object=state.objects?.find(o=>o.id===id),goal=state.objects?.find(o=>o.id===goalId&&o.type==='zone');
  if(!object||!goal||object.material!=='foam'||editedIds?.has(id)||held===id||!ctx.released.has(id)||!seatedInGoal(object,goal,bodyFor(id))){ctx.settling.delete(id);continue;}
  const stable=(ctx.settling.get(id)||0)+Math.max(0,number(dt));ctx.settling.set(id,stable);
  if(stable>=.2-1e-9){task.completed.push(id);task.completedZoneIds.push(goalId);}
 }
 if(task.completed.length===task.total){
  task.finished=true;task.finishTime=number(state.sim.time)+Math.max(0,number(dt));
  const goal=state.objects?.find(o=>o.id===task.completedZoneIds.at(-1));
  emitFieldExperienceEvent(state,'finish',{strength:1,position:[number(goal?.x),number(goal?.y)+.003,number(goal?.z)],objectId:goal?.id||null,key:'arm-task-finish',interval:0});
 }
 return task;
}
