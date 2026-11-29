import { fieldObjectDimensions, fieldLocalPoint, terrainSurfaceAt } from './field-geometry-v8.js';

const n=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const forcedDynamic=new Set(['ball','can']);
const defaultDynamic=new Set(['block','book']);
const solidTypes=new Set(['ball','can','block','book','wall','ramp','platform','hill','arch']);

/** Physical locking does not prevent an author from dragging a prop in the editor. */
export function isMovableFieldObject(object={}) {
  if(forcedDynamic.has(object.type))return true;
  if(!solidTypes.has(object.type))return false;
  return object.locked===false || (object.locked!==true&&defaultDynamic.has(object.type));
}
export function isFieldZone(object={}) {return object.type==='zone';}
export function fieldHasBorders(field={}) {return field.border!==false&&field.borders!==false;}
export function fieldBounds(field={}) {
  const circle=field.shape==='circle',diameter=clamp(n(field.diameter,n(field.width,1)),.3,20);
  return {circle,diameter,width:circle?diameter:clamp(n(field.width,5),.3,20),depth:circle?diameter:clamp(n(field.depth,5),.3,20)};
}
export function insideField(field,x,z,margin=0) {
  const b=fieldBounds(field);
  return b.circle?Math.hypot(x,z)<=b.diameter/2-margin:Math.abs(x)<=b.width/2-margin&&Math.abs(z)<=b.depth/2-margin;
}

/** Fresh support query deliberately excludes the selected object. This avoids
 * repeatedly adding a ramp's own height while dragging it. y is always bottom. */
export function supportHeightForObject(objects,x,z,excludeId=null,referenceY=Infinity) {
  let height=0;
  for(const object of objects||[]){
    if(object.id===excludeId||isFieldZone(object)||object.type?.startsWith('track-'))continue;
    const surface=terrainSurfaceAt(object,x,z);
    if(surface&&surface.bottom<=referenceY+1e-8){height=Math.max(height,surface.top);continue;}
    if(!['wall','block','book'].includes(object.type))continue;
    // A tilted dynamic box is not represented by its original upright top.
    // Its actual body contact is resolved by the rigid-body world after release.
    if(Array.isArray(object.quaternion)&&Math.abs(n(object.quaternion[0]))+Math.abs(n(object.quaternion[2]))>.02)continue;
    const p=fieldLocalPoint(x,z,object),d=fieldObjectDimensions(object),bottom=n(object.y);
    if(Math.abs(p.x)<=d.width/2&&Math.abs(p.z)<=d.depth/2&&bottom<=referenceY+1e-8)height=Math.max(height,bottom+d.height);
  }
  return height;
}
export function seatedObjectPosition(state,object,x,z,{preserveElevation=false}={}) {
  const objects=state.objects||[],d=fieldObjectDimensions(object),rotation=n(object.rotation),c=Math.cos(rotation),s=Math.sin(rotation);
  let y=supportHeightForObject(objects,x,z,object.id);
  if(!['ball','can'].includes(object.type))for(const [lx,lz] of [[-d.width/2,-d.depth/2],[d.width/2,-d.depth/2],[-d.width/2,d.depth/2],[d.width/2,d.depth/2]]){
    y=Math.max(y,supportHeightForObject(objects,x+c*lx+s*lz,z-s*lx+c*lz,object.id));
  }
  if(preserveElevation)y=Math.max(y,n(object.y));
  return {x,y,z};
}

/** Intersect a world-space pointer ray with one fixed drag plane. A selected
 * mesh is never used as the next plane, so depth cannot accumulate per move. */
export function pointerPlanePoint(origin,direction,height=0) {
  if(Math.abs(n(direction.y))<1e-9)return null;
  const t=(height-n(origin.y))/direction.y;
  if(t<0||!Number.isFinite(t))return null;
  return {x:n(origin.x)+direction.x*t,y:height,z:n(origin.z)+direction.z*t};
}
export function pointerInsideCanvas(clientX,clientY,rect){
  return Number.isFinite(clientX)&&Number.isFinite(clientY)&&rect?.width>0&&rect?.height>0&&clientX>=rect.left&&clientX<rect.left+rect.width&&clientY>=rect.top&&clientY<rect.top+rect.height;
}

function segmentZoneEntry(from,to,zone){
  const a=fieldLocalPoint(from.x,from.z,zone),b=fieldLocalPoint(to.x,to.z,zone),d=fieldObjectDimensions(zone);
  let enter=0,leave=1;
  for(const [p,v,half] of [[a.x,b.x-a.x,d.width/2],[a.z,b.z-a.z,d.depth/2]]){
    if(Math.abs(v)<1e-12){if(Math.abs(p)>half)return null;continue;}
    let t0=(-half-p)/v,t1=(half-p)/v;if(t0>t1)[t0,t1]=[t1,t0];enter=Math.max(enter,t0);leave=Math.min(leave,t1);if(enter>leave)return null;
  }
  return enter>=0&&enter<=1?enter:null;
}
function inZone(point,zone){const p=fieldLocalPoint(point.x,point.z,zone),d=fieldObjectDimensions(zone);return Math.abs(p.x)<=d.width/2&&Math.abs(p.z)<=d.depth/2;}
export function resetCourse(state){
  const zones=(state.objects||[]).filter(isFieldZone),position={x:n(state.sim?.x),z:n(state.sim?.z)};
  const start=zones.find(z=>z.zoneType==='start'&&inZone(position,z));
  state.sim.course={passed:[],events:[],started:!!start||!zones.some(z=>z.zoneType==='start'),startTime:0,finished:false,elapsed:0,inside:zones.filter(z=>inZone(position,z)).map(z=>z.id),next:null};
  if(start)state.sim.course.events.push({id:start.id,label:start.label||'Старт',type:'start',time:0,directionAccepted:true});
  return state.sim.course;
}
export function updateCourse(state,from,to,dt=0){
  const zones=(state.objects||[]).filter(isFieldZone),sim=state.sim,course=sim.course||resetCourse(state);
  const checkpointZones=zones.filter(z=>(z.zoneType||'checkpoint')==='checkpoint').sort((a,b)=>n(a.sequence)-n(b.sequence));
  const inside=new Set(course.inside||[]),dx=to.x-from.x,dz=to.z-from.z,moved=Math.hypot(dx,dz)>1e-8,time=n(sim.time)+Math.max(0,dt);
  if(!moved){if(course.started&&!course.finished)course.elapsed=Math.max(0,time-course.startTime);return course;}
  const yaw=Math.atan2(-dx,-dz),crossed=zones.map(zone=>({zone,t:inside.has(zone.id)?null:segmentZoneEntry(from,to,zone)})).filter(x=>x.t!==null).sort((a,b)=>a.t-b.t);
  const append=e=>{course.events.push(e);if(course.events.length>100)course.events.splice(0,course.events.length-100);};
  for(const {zone,t} of crossed){
    const type=zone.zoneType||'checkpoint',eventTime=time-dt+dt*t;
    const constrained=zone.direction!==null&&zone.direction!==undefined&&zone.direction!=='';
    const correct=!constrained||Math.abs(wrap(yaw-n(zone.direction)))<=clamp(n(zone.directionTolerance,45),1,180)*Math.PI/180;
    const next=checkpointZones.find(z=>!course.passed.includes(z.id));
    const sequenceOkay=state.field?.checkpointOrder===false||type!=='checkpoint'||!next||next.id===zone.id;
    if(!correct||!sequenceOkay){append({id:zone.id,label:zone.label||'Зона',type:'rejected',reason:!correct?'direction':'order',time:eventTime,directionAccepted:correct});continue;}
    if(type==='start'){
      if(!course.started){course.started=true;course.startTime=eventTime;append({id:zone.id,label:zone.label||'Старт',type,time:eventTime,directionAccepted:true});}
    }else if(course.started&&!course.finished&&type==='checkpoint'&&!course.passed.includes(zone.id)){
      course.passed.push(zone.id);append({id:zone.id,label:zone.label||`Чекпойнт ${course.passed.length}`,type,time:eventTime,directionAccepted:true});
    }else if(course.started&&!course.finished&&type==='finish'){
      if(checkpointZones.every(z=>course.passed.includes(z.id))){course.finished=true;course.finishTime=eventTime;course.elapsed=eventTime-course.startTime;append({id:zone.id,label:zone.label||'Финиш',type,time:eventTime,directionAccepted:true});}
      else append({id:zone.id,label:zone.label||'Финиш',type:'rejected',reason:'checkpoints',time:eventTime,directionAccepted:true});
    }
  }
  course.inside=zones.filter(z=>inZone(to,z)).map(z=>z.id);
  course.next=checkpointZones.find(z=>!course.passed.includes(z.id))?.id||null;
  if(course.started&&!course.finished)course.elapsed=Math.max(0,time-course.startTime);
  return course;
}
export function getCourseSummary(state){
  const course=state.sim?.course||{passed:[],events:[],started:false,finished:false,elapsed:0};
  return {...course,total:(state.objects||[]).filter(o=>isFieldZone(o)&&(o.zoneType||'checkpoint')==='checkpoint').length};
}

export function colorReflectance(color,fallback=1){
  if(typeof color!=='string')return fallback;
  const hex=color.replace('#','');if(!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex))return fallback;
  const rgb=(hex.length===3?hex.split('').map(c=>c+c):[hex.slice(0,2),hex.slice(2,4),hex.slice(4,6)]).map(c=>parseInt(c,16)/255);
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
