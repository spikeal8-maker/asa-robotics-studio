import {decalSurfaceSamplerV23,isDecalSupportV23} from './field-decal-projection-v23.js';
import {zoneShapeV17,zoneDistanceV17,zoneScaleV17} from './field-zones-v17.js';
import { fieldObjectDimensions, fieldLocalPoint, terrainSurfaceAt } from './field-geometry-v8.js';
import {fieldSupportSurfaceAt,getFieldObjectExtents,fieldQuaternion,rotateFieldVector} from './field-properties-v10.js';

const n=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const forcedDynamic=new Set(['ball','can']);
const defaultDynamic=new Set(['block','book','brick','cup','ramp','platform','hill','arch','brick','cup']);
const solidTypes=new Set(['ball','can','block','book','wall','ramp','platform','hill','arch','brick','cup']);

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
 let height=0;for(const object of objects||[]){if(object.id===excludeId||isFieldZone(object)||object.type?.startsWith('track-'))continue;
  const surface=terrainSurfaceAt(object,x,z)||fieldSupportSurfaceAt(object,x,z);
  if(surface&&surface.bottom<=referenceY+1e-8)height=Math.max(height,surface.top);
 }return height;
}
function polygonArea(points){return Math.abs(points.reduce((sum,p,i)=>{const next=points[(i+1)%points.length];return sum+p[0]*next[1]-next[0]*p[1];},0))/2;}
function convexHull(points){
 const sorted=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const lower=[],upper=[];for(const p of sorted){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=1e-12)lower.pop();lower.push(p);}for(const p of sorted.slice().reverse()){while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=1e-12)upper.pop();upper.push(p);}return lower.slice(0,-1).concat(upper.slice(0,-1));
}
/** Project the actual orientation instead of testing the corners of its world
 * bounding box. A corner touching a neighbouring module is not a support. */
function projectedFootprint(o,x=n(o.x),z=n(o.z)){
 const d=fieldObjectDimensions(o),q=fieldQuaternion(o),points=[];
 if(o.type==='ball')return Array.from({length:20},(_,i)=>[x+Math.cos(i*Math.PI/10)*d.radius,z+Math.sin(i*Math.PI/10)*d.radius]);
 for(const px of [-d.width/2,d.width/2])for(const py of [-d.height/2,d.height/2])for(const pz of [-d.depth/2,d.depth/2]){const p=rotateFieldVector([px,py,pz],q);points.push([x+p[0],z+p[2]]);}return convexHull(points);
}
function intersectPolygons(subject,clip){
 let out=subject;for(let i=0;i<clip.length&&out.length;i++){
  const a=clip[i],b=clip[(i+1)%clip.length],side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);const input=out;out=[];
  for(let j=0;j<input.length;j++){const p=input[j],previous=input[(j+input.length-1)%input.length],s=side(p),t=side(previous);if((s>=-1e-12)!==(t>=-1e-12)){const u=t/(t-s);out.push([previous[0]+(p[0]-previous[0])*u,previous[1]+(p[1]-previous[1])*u]);}if(s>=-1e-12)out.push(p);}
 }return out;
}
function placementSupport(objects,object,x,z,referenceY=Infinity){
 // A round prop is seated on the surface directly below its centre. Sampling
 // a cup's raised foot rim would make a centred ball float above the recess.
 if(['ball','can','cup'].includes(object.type))return supportHeightForObject(objects,x,z,object.id,referenceY);
 const footprint=projectedFootprint(object,x,z),area=polygonArea(footprint);let bottom=0;
 for(const support of objects){
  if(support.id===object.id||isFieldZone(support)||support.type?.startsWith('track-')||support.type==='ball')continue;
  const supportFootprint=projectedFootprint(support),overlap=intersectPolygons(footprint,supportFootprint);if(overlap.length<3)continue;
  const overlapArea=polygonArea(overlap),supportArea=polygonArea(supportFootprint);
  // Require real overlap, not a seam, floating point noise, or a tiny caught
  // corner. Once dropped, Cannon decides whether an overhang tips or falls.
  if(overlapArea<Math.min(area,supportArea)*.2||overlapArea<1e-6)continue;
  const spanX=Math.max(...overlap.map(p=>p[0]))-Math.min(...overlap.map(p=>p[0])),spanZ=Math.max(...overlap.map(p=>p[1]))-Math.min(...overlap.map(p=>p[1]));if(Math.min(spanX,spanZ)<.003)continue;
  const center=overlap.reduce((sum,p)=>[sum[0]+p[0]/overlap.length,sum[1]+p[1]/overlap.length],[0,0]);
  const probes=[center,...overlap.map(p=>[p[0]*.995+center[0]*.005,p[1]*.995+center[1]*.005])];
  for(const [px,pz]of probes){const surface=terrainSurfaceAt(support,px,pz)||fieldSupportSurfaceAt(support,px,pz);if(surface&&surface.bottom<=referenceY+1e-8)bottom=Math.max(bottom,surface.top);}
 }return bottom;
}
export function seatedObjectPosition(state,object,x,z,{preserveElevation=false,preserveBottom=false}={}) {
 const objects=state.objects||[];
 if(object.type==='zone'||object.type?.startsWith('track-')){const y=preserveBottom?n(object.y):supportHeightForObject(objects.filter(isDecalSupportV23),x,z,object.id,preserveElevation?n(object.y):Infinity);return {x,y,z};}
 const d=fieldObjectDimensions(object),extent=getFieldObjectExtents(object),existingBottom=Math.max(0,n(object.y)+d.height/2-extent.y);
 let bottom=preserveBottom?existingBottom:placementSupport(objects,object,x,z,preserveElevation?existingBottom+d.height:Infinity);
 if(preserveElevation)bottom=Math.max(bottom,existingBottom);
 const centerY=bottom+extent.y,p={x,y:centerY-d.height/2,z};
 if(Array.isArray(object.quaternion))p.physicsPosition=[x,centerY,z];return p;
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

export function fieldZoneSegmentEntry(from,to,zone,objects=null){
  if(objects&&Number.isFinite(from.y)&&Number.isFinite(to.y)){
    const t=fieldZoneSegmentEntry({x:from.x,z:from.z},{x:to.x,z:to.z},zone);if(t===null)return null;
    const x=from.x+(to.x-from.x)*t,z=from.z+(to.z-from.z)*t,y=from.y+(to.y-from.y)*t,height=decalSurfaceSamplerV23(objects,zone)(x,z);
    return height!==null&&Math.abs(y-height)<=.04?t:null;
  }
  // A crossing in plan is not a crossing on another floor. Legacy callers
  // without an altitude keep their original planar interpretation.
  if(Number.isFinite(from.y)&&Number.isFinite(to.y)&&Math.min(Math.abs(from.y-n(zone.y)),Math.abs(to.y-n(zone.y)))>.04&&((from.y-n(zone.y))*(to.y-n(zone.y))>0))return null;
  if(zone.zoneType==='start'||zone.zoneType==='finish')return roundedZoneEntryV17(from,to,zone);
  const a=fieldLocalPoint(from.x,from.z,zone),b=fieldLocalPoint(to.x,to.z,zone),d=fieldObjectDimensions(zone);
  const x=a.x/(d.width/2),z=a.z/(d.depth/2),vx=(b.x-a.x)/(d.width/2),vz=(b.z-a.z)/(d.depth/2);
  const c=x*x+z*z-1;if(c<=1e-10)return 0;
  const aa=vx*vx+vz*vz;if(aa<1e-20)return null;
  const bb=2*(x*vx+z*vz),discriminant=bb*bb-4*aa*c;if(discriminant<0)return null;
  const entry=(-bb-Math.sqrt(discriminant))/(2*aa);
  return entry>=-1e-10&&entry<=1+1e-10?clamp(entry,0,1):null;
}
/** Checkpoints are circles (legacy unequal axes remain ellipses);
 * start and finish use the same rounded rectangle for visuals and triggers. */
export function fieldZoneContainsPoint(point,zone,objects=null){const height=objects?decalSurfaceSamplerV23(objects,zone)(point.x,point.z):n(zone.y);if(Number.isFinite(point.y)&&(height===null||Math.abs(point.y-height)>.04))return false;if(zone.zoneType==='start'||zone.zoneType==='finish')return zoneDistanceV17(zone,point.x,point.z)<=1e-10;const p=fieldLocalPoint(point.x,point.z,zone),d=fieldObjectDimensions(zone);return (p.x/(d.width/2))**2+(p.z/(d.depth/2))**2<=1+1e-10;}
const inZone=fieldZoneContainsPoint;
export function resetCourse(state){
  const zones=(state.objects||[]).filter(isFieldZone),position={x:n(state.sim?.x),y:n(state.sim?.y),z:n(state.sim?.z)};
  const start=zones.find(z=>z.zoneType==='start'&&inZone(position,z,state.objects));
  state.sim.course={passed:[],events:[],started:!!start||!zones.some(z=>z.zoneType==='start'),startTime:0,finished:false,elapsed:0,inside:zones.filter(z=>inZone(position,z,state.objects)).map(z=>z.id),next:null};
  if(start)state.sim.course.events.push({id:start.id,label:start.label||'Старт',type:'start',time:0,directionAccepted:true});
  return state.sim.course;
}
export function updateCourse(state,from,to,dt=0){
  const zones=(state.objects||[]).filter(isFieldZone),sim=state.sim,course=sim.course||resetCourse(state);
  const checkpointZones=zones.filter(z=>(z.zoneType||'checkpoint')==='checkpoint').sort((a,b)=>n(a.sequence)-n(b.sequence));
  const explicitFinish=zones.some(zone=>zone.zoneType==='finish');
  const inside=new Set(course.inside||[]),dx=to.x-from.x,dz=to.z-from.z,moved=Math.hypot(dx,dz)>1e-8,time=n(sim.time)+Math.max(0,dt);
  if(!moved){if(course.started&&!course.finished)course.elapsed=Math.max(0,time-course.startTime);return course;}
  const yaw=Math.atan2(-dx,-dz),crossed=zones.map(zone=>({zone,t:inside.has(zone.id)?null:fieldZoneSegmentEntry(from,to,zone,state.objects)})).filter(x=>x.t!==null).sort((a,b)=>a.t-b.t);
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
      // With a dedicated finish zone it alone ends the run. A course made of
      // checkpoints only completes on entering its last accepted checkpoint,
      // never merely because the robot was initially placed in a zone.
      if(!explicitFinish&&checkpointZones.length&&checkpointZones.every(z=>course.passed.includes(z.id))){
        course.finished=true;course.finishTime=eventTime;course.elapsed=Math.max(0,eventTime-course.startTime);course.completion='last-checkpoint';
        append({id:zone.id,label:zone.label||'Последний чекпойнт',type:'finish',time:eventTime,directionAccepted:true});
      }
    }else if(course.started&&!course.finished&&type==='finish'){
      if(checkpointZones.every(z=>course.passed.includes(z.id))){course.finished=true;course.finishTime=eventTime;course.elapsed=eventTime-course.startTime;course.completion='finish-zone';append({id:zone.id,label:zone.label||'Финиш',type,time:eventTime,directionAccepted:true});}
      else append({id:zone.id,label:zone.label||'Финиш',type:'rejected',reason:'checkpoints',time:eventTime,directionAccepted:true});
    }
  }
  course.inside=zones.filter(z=>inZone(to,z,state.objects)).map(z=>z.id);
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

function roundedZoneEntryV17(from,to,zone){
  if(fieldZoneContainsPoint(from,zone))return 0;
  const a=fieldLocalPoint(from.x,from.z,zone),b=fieldLocalPoint(to.x,to.z,zone),dx=b.x-a.x,dz=b.z-a.z,base=zoneShapeV17(zone),scale=zoneScaleV17(zone),width=base.width*scale,depth=base.depth*scale,r=base.radius*scale,hits=[];
  const rect=(hx,hz)=>{let lo=0,hi=1;for(const [p,v,h] of [[a.x,dx,hx],[a.z,dz,hz]]){if(Math.abs(v)<1e-12){if(Math.abs(p)>h)return;}else{const p0=(-h-p)/v,p1=(h-p)/v;lo=Math.max(lo,Math.min(p0,p1));hi=Math.min(hi,Math.max(p0,p1));if(lo>hi)return;}}hits.push(lo);};
  rect(width/2-r,depth/2);rect(width/2,depth/2-r);
  for(const sx of [-1,1])for(const sz of [-1,1]){const x=a.x-sx*(width/2-r),z=a.z-sz*(depth/2-r),aa=dx*dx+dz*dz,bb=2*(x*dx+z*dz),cc=x*x+z*z-r*r,disc=bb*bb-4*aa*cc;if(aa<1e-20||disc<0)continue;const t=(-bb-Math.sqrt(disc))/(2*aa);if(t>=0&&t<=1)hits.push(t);}
  return hits.length?Math.min(...hits):null;
}
