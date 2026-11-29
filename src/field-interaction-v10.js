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

/** Attraction is limited to a small neighbourhood of a grid intersection or
 * a cell centre. Between those targets the pointer keeps its exact position. */
export function softSnapFieldPoint(point,{gridStep=.3,distance=.015,enabled=true,altKey=false,edgeTargets=[]}={}) {
  const x=finite(point.x),z=finite(point.z),step=clamp(finite(gridStep,.3),.05,1),reach=clamp(finite(distance,.015),.002,.025);
  if(!enabled||altKey)return {x,z,snapped:false,target:null};
  let nearest=null,best=reach+1e-10;
  for(const [offset,target] of [[0,'cell-centre'],[step/2,'grid-intersection']]){
    const sx=Math.round((x-offset)/step)*step+offset,sz=Math.round((z-offset)/step)*step+offset,d=Math.hypot(x-sx,z-sz);
    if(d<=best){nearest={x:sx,z:sz,snapped:true,target};best=d;}
  }
  if(nearest)return nearest;
  let out={x,z,snapped:false,target:null};
  for(const axis of ['x','z']){
    let closest=reach+1e-10,value=null;
    for(const target of edgeTargets){if(target.axis!==axis)continue;const cross=axis==='x'?z:x;if(cross<target.min||cross>target.max)continue;const d=Math.abs((axis==='x'?x:z)-target.value);if(d<closest){closest=d;value=target.value;}}
    if(value!==null){out[axis]=value;out.snapped=true;out.target='object-edge';}
  }
  return out;
}

export function fieldLineBounds(line={}) {
  if(typeof line.text==='string'){
    const size=clamp(finite(line.fontSize,.08),.02,.3),width=Math.max(size*.6,Array.from(line.text.slice(0,80)).length*size*.59),height=size*1.35,angle=finite(line.rotation);
    const halfX=Math.abs(Math.cos(angle))*width/2+Math.abs(Math.sin(angle))*height/2,halfZ=Math.abs(Math.sin(angle))*width/2+Math.abs(Math.cos(angle))*height/2;
    return {x:finite(line.x),z:finite(line.z),width,height,minX:finite(line.x)-halfX,maxX:finite(line.x)+halfX,minZ:finite(line.z)-halfZ,maxZ:finite(line.z)+halfZ};
  }
  const pts=(line.points||[]).filter(p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite));
  if(!pts.length)return {x:0,z:0,width:0,height:0,minX:0,maxX:0,minZ:0,maxZ:0};
  const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  return {x:(minX+maxX)/2,z:(minZ+maxZ)/2,width:maxX-minX,height:maxZ-minZ,minX,maxX,minZ,maxZ};
}

/** Whole strokes and labels are floor markings; moving them never creates a
 * rigid body or changes their individual control points. */
export function translatedFieldLine(line,dx,dz) {
  if(typeof line.text==='string')return {x:finite(line.x)+finite(dx),z:finite(line.z)+finite(dz)};
  return {points:(line.points||[]).map(p=>[p[0]+finite(dx),p[1]+finite(dz)])};
}

export function rotatedFieldLine(line,angle) {
  if(typeof line.text==='string')return {rotation:finite(line.rotation)+angle};
  const center=fieldLineBounds(line),c=Math.cos(angle),s=Math.sin(angle);
  return {points:(line.points||[]).map(p=>{const x=p[0]-center.x,z=p[1]-center.z;return [center.x+c*x+s*z,center.z-s*x+c*z];})};
}
