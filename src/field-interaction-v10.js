import * as THREE from 'three';

const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/** Mouse actions are deliberately independent of whichever object happens to be
 * under the pointer. The selected object only changes the camera pivot. */
export function fieldMouseAction(button,tool='select') {
  if(button===2)return 'orbit';
  if(button===1)return 'pan';
  if(button===0)return tool==='camera'?'orbit':'edit';
  return null;
}

export function selectionPivot(state,selected=state.selected,bounds=null) {
  if(bounds && ['object','robot','line'].includes(selected?.kind)) {
    const center=bounds.getCenter?bounds.getCenter(new THREE.Vector3()):{
      x:(bounds.min.x+bounds.max.x)/2,y:(bounds.min.y+bounds.max.y)/2,z:(bounds.min.z+bounds.max.z)/2};
    if([center.x,center.y,center.z].every(Number.isFinite))return {x:center.x,y:center.y,z:center.z};
  }
  if(selected?.kind==='robot')return {x:finite(state.sim?.x),y:finite(state.sim?.y)+.06,z:finite(state.sim?.z)};
  if(selected?.kind==='object'){
    const o=state.objects?.find(item=>item.id===selected.id);
    if(o)return {x:finite(o.x),y:Array.isArray(o.physicsPosition)?finite(o.physicsPosition[1]):finite(o.y)+(o.type==='ball'?finite(o.radius,.025):finite(o.height,.03)/2),z:finite(o.z)};
  }
  return {x:0,y:0,z:0};
}

/** Closest point of a pointer ray on the selected world-space sizing axis.
 * Returning null for parallel rays avoids exploding sizes near a top view. */
export function pointerAxisCoordinate(origin,direction,axisOrigin,axisDirection) {
  const d=new THREE.Vector3(direction.x,direction.y,direction.z).normalize();
  const a=new THREE.Vector3(axisDirection.x,axisDirection.y,axisDirection.z).normalize();
  const r=new THREE.Vector3(origin.x-axisOrigin.x,origin.y-axisOrigin.y,origin.z-axisOrigin.z);
  const b=a.dot(d),denominator=1-b*b;
  if(denominator<1e-5)return null;
  const value=(a.dot(r)-b*d.dot(r))/denominator;
  return Number.isFinite(value)?value:null;
}

export function resizedDimension(original,axisDelta,{sign=1,symmetric=true,snap=false,step=.01,min=.005,max=.3}={}) {
  let value=finite(original,min)+finite(axisDelta)*sign*(symmetric?2:1);
  if(snap)value=Math.round(value/Math.max(.001,finite(step,.01)))*Math.max(.001,finite(step,.01));
  return clamp(value,min,max);
}

export function rotationDragAngle(startPoint,endPoint,center,axis,{snap=false,step=Math.PI/12}={}) {
  const normal=new THREE.Vector3(axis.x,axis.y,axis.z).normalize();
  const a=new THREE.Vector3(startPoint.x-center.x,startPoint.y-center.y,startPoint.z-center.z).projectOnPlane(normal);
  const b=new THREE.Vector3(endPoint.x-center.x,endPoint.y-center.y,endPoint.z-center.z).projectOnPlane(normal);
  if(a.lengthSq()<1e-10||b.lengthSq()<1e-10)return 0;
  a.normalize();b.normalize();
  let angle=Math.atan2(new THREE.Vector3().crossVectors(a,b).dot(normal),clamp(a.dot(b),-1,1));
  if(snap)angle=Math.round(angle/step)*step;
  return angle;
}

export function canBeginFieldEdit({object,button=0,tool='select',touchCount=0}={}) {
  return button===0&&tool!=='camera'&&touchCount<2&&!object?.editLocked;
}

/** A selection click does not create an edit transaction. A second finger or
 * cancellation closes an already-started transaction exactly once. */
export function advanceFieldGesture(gesture,event) {
  const next={...gesture};
  if(next.finished)return {...next,begin:false,end:false};
  next.begin=false;next.end=false;
  if(event.type==='cancel'||event.type==='up'||event.touchCount>1){next.end=!!next.editing;next.editing=false;next.finished=true;return next;}
  if(event.type==='move'&&!next.locked&&Math.hypot(finite(event.x)-finite(next.startX),finite(event.y)-finite(next.startY))>finite(next.threshold,3)){
    next.moved=true;if(!next.editing){next.editing=true;next.begin=true;}
  }
  return next;
}
