import {fieldBounds} from './field-runtime-v9.js';
import {fieldObjectDimensions,subdivideFieldLine} from './field-geometry-v8.js';
import {fieldLineBounds} from './field-interaction-v10.js';
import {inkWorldPointsV19,createInkSurfaceSamplerV19} from './field-surfaces-v19.js';
import {decalSurfaceSamplerV23} from './field-decal-projection-v23.js';

const number=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;

/** Named field views always frame the board. Selection only controls manual
 * orbit/zoom; it must not turn the field overview buttons into robot views. */
export function fieldOverviewBoundsV24(field,objects=[]){
 const {width,depth}=fieldBounds(field),highest=Math.max(.16,...objects.map(object=>number(object.y)+fieldObjectDimensions(object).height));
 return {min:[-width/2-.025,-.025,-depth/2-.025],max:[width/2+.025,highest+.02,depth/2+.025]};
}

/** A square placement guide is editor geometry only. Its sides follow the
 * same support as the transparent ink and never enter the optical model. */
export function trackPlacementOutlineV24(object,objects=[]){
 const d=fieldObjectDimensions(object),c=Math.cos(number(object.rotation)),s=Math.sin(number(object.rotation)),sample=decalSurfaceSamplerV23(objects,object);
 const corners=[[-d.width/2,-d.depth/2],[d.width/2,-d.depth/2],[d.width/2,d.depth/2],[-d.width/2,d.depth/2]],points=[];
 for(let i=0;i<4;i++){
  const a=corners[i],b=corners[(i+1)%4],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.015));
  for(let j=0;j<steps;j++){
   const x=a[0]+(b[0]-a[0])*j/steps,z=a[1]+(b[1]-a[1])*j/steps,wx=number(object.x)+c*x+s*z,wz=number(object.z)-s*x+c*z;
   points.push([wx,(sample(wx,wz)??number(object.y))+.0005,wz]);
  }
 }
 return points;
}

/** A tight, square-ended ribbon follows an authored stroke. Unlike an ellipse
 * around the whole stroke it identifies both its width and its actual route. */
export function lineSelectionOutlineV24(line,objects=[]){
 const sample=createInkSurfaceSamplerV19(objects,line),lift=(x,z)=>[x,(sample(x,z)??0)+.0005,z];
 if(typeof line.text==='string'){
  const bounds=fieldLineBounds(line),c=Math.cos(number(line.rotation)),s=Math.sin(number(line.rotation));
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sz])=>{const x=sx*(bounds.width/2+.004),z=sz*(bounds.height/2+.004);return lift(number(line.x)+c*x+s*z,number(line.z)-s*x+c*z);});
 }
 const points=subdivideFieldLine(inkWorldPointsV19(line,objects)).filter((point,index,all)=>!index||Math.hypot(point[0]-all[index-1][0],point[1]-all[index-1][1])>1e-8);
 if(!points.length)return [];
 const half=Math.max(.005,Math.min(.12,number(line.width,.02)))/2+.004,left=[],right=[];
 if(points.length===1)return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>lift(points[0][0]+x*half,points[0][1]+z*half));
 for(let i=0;i<points.length;i++){
  const previous=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)],dx=next[0]-previous[0],dz=next[1]-previous[1],length=Math.hypot(dx,dz)||1;
  const nx=dz/length*half,nz=-dx/length*half,cap=i===0?-half:i===points.length-1?half:0,x=points[i][0]+dx/length*cap,z=points[i][1]+dz/length*cap;
  left.push(lift(x+nx,z+nz));right.push(lift(x-nx,z-nz));
 }
 return left.concat(right.reverse());
}
