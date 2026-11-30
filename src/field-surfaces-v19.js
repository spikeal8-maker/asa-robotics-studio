import {fieldObjectDimensions,terrainSurfaceAt,getTerrainPolyhedron,isTerrainType} from './field-geometry-v8.js';
import {fieldSupportSurfaceAt,fieldQuaternion,rotateFieldVector} from './field-properties-v10.js';
import {createTrackSurfaceSamplerV15} from './track-surface-v15.js';

const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const solidTypes=new Set(['wall','block','book','brick','cup','can','ramp','platform','hill','arch']);
export const isFieldSupportV19=object=>solidTypes.has(object?.type);

/** A vertical surface query is shared by ink, placement and drive support.
 * It returns geometry, not a suggested path or an inferred robot position. */
export function fieldSurfaceAtV19(object,x,z){
  return terrainSurfaceAt(object,x,z)||fieldSupportSurfaceAt(object,x,z);
}

/** A wheel may reach an incline from its low edge, or a horizontal surface
 * already at its own level. A roof above the wheel is never a support. This
 * keeps a block/arch on a bridge from pulling a robot out of the passage. */
export function createFieldSurfaceSamplerV19(objects=[]){
  // Most low-body probes are nowhere near a module. A conservative radial
  // broad phase avoids repeating oriented solid intersections for all of a
  // large field's structures at every contact vertex.
  const entries=objects.filter(isFieldSupportV19).map(object=>{const d=fieldObjectDimensions(object);return {object,radius:Math.hypot(d.width,d.depth,d.height)/2+1e-6};});
  return (x,z,referenceY=Infinity)=>{
    let height=0;
    for(const {object,radius} of entries){
      if(Math.abs(x-finite(object.x))>radius||Math.abs(z-finite(object.z))>radius)continue;
      const surface=fieldSurfaceAtV19(object,x,z);
      if(!surface||surface.bottom>referenceY+1e-8)continue;
      const incline=object.type==='ramp'||object.type==='hill';
      if(!incline&&surface.top>referenceY+1e-8)continue;
      height=Math.max(height,surface.top);
    }
    return height;
  };
}

export function normalizeInkSurfaceV19(surface){
  if(surface?.kind==='ground')return {kind:'ground'};
  if(surface?.kind!=='object'||typeof surface.objectId!=='string'||!surface.objectId)return undefined;
  const binding={kind:'object',objectId:surface.objectId.slice(0,160)};
  if(surface.anchor&&['x','z','rotation'].every(key=>Number.isFinite(surface.anchor[key])))binding.anchor={x:surface.anchor.x,z:surface.anchor.z,rotation:surface.anchor.rotation};
  return binding;
}
function planarRotation(object){const forward=rotateFieldVector([0,0,-1],fieldQuaternion(object)),angle=Math.hypot(forward[0],forward[2])>1e-8?Math.atan2(-forward[0],-forward[2]):finite(object.rotation);return angle===0?0:angle;}
export function objectInkSurfaceV19(object){return {kind:'object',objectId:object.id,anchor:{x:finite(object.x),z:finite(object.z),rotation:planarRotation(object)}};}

/** Authored points remain world X/Z. An optional anchor makes painted marks
 * follow subsequent planar motion of their support without rewriting them. */
export function inkWorldPointsV19(line,objects=[]){
  const points=line.points||[],binding=normalizeInkSurfaceV19(line.surface);
  if(binding?.kind!=='object'||!binding.anchor)return points;
  const object=objects.find(item=>item.id===binding.objectId);if(!object)return [];
  const anchor=binding.anchor,angle=planarRotation(object)-anchor.rotation,c=Math.cos(angle),s=Math.sin(angle);
  return points.map(point=>{const x=finite(point[0])-anchor.x,z=finite(point[1])-anchor.z;return[finite(object.x)+c*x+s*z,finite(object.z)-s*x+c*z];});
}

/** Explicit ground marks stay on the ground. Old projects without a binding
 * retain their existing ground-mounted-ramp convention. Object-bound marks
 * disappear with a removed support instead of leaking onto a lower floor. */
export function createInkSurfaceSamplerV19(objects=[],line={}){
  const binding=normalizeInkSurfaceV19(line.surface);
  if(binding?.kind==='ground')return ()=>0;
  if(binding?.kind==='object'){
    const object=objects.find(item=>item.id===binding.objectId);
    return object?(x,z)=>fieldSurfaceAtV19(object,x,z)?.top??null:()=>null;
  }
  return createTrackSurfaceSamplerV15(objects);
}

/** Screen-space picking uses the visible meshes; this pure helper produces
 * the matching contour used by the scene and deterministic geometry checks. */
export function fieldSelectionContourV19(object={},segments=64){
  const d=fieldObjectDimensions(object),width=d.width,depth=d.depth;
  if(['ball','can','cup'].includes(object.type)||object.type==='zone'&&!['start','finish'].includes(object.zoneType)){
    return Array.from({length:segments},(_,i)=>[Math.cos(i*Math.PI*2/segments)*width/2,Math.sin(i*Math.PI*2/segments)*depth/2]);
  }
  if(object.type==='zone'){
    const radius=Math.min(width,depth)*.22,points=[];
    for(const [cx,cz,start]of [[width/2-radius,depth/2-radius,0],[-width/2+radius,depth/2-radius,Math.PI/2],[-width/2+radius,-depth/2+radius,Math.PI],[width/2-radius,-depth/2+radius,Math.PI*1.5]]){
      for(let i=0;i<=8;i++){const angle=start+i*Math.PI/16;points.push([cx+Math.cos(angle)*radius,cz+Math.sin(angle)*radius]);}
    }
    return points;
  }
  // Project a rotated solid's actual vertices. In a side-on pose the contour
  // follows its footprint, rather than a circle enclosing an empty corner.
  const q=fieldQuaternion(object),raw=[];
  if(isTerrainType(object.type))for(const vertex of getTerrainPolyhedron(object).vertices){const p=rotateFieldVector([vertex[0],vertex[1]-d.height/2,vertex[2]],q);raw.push([p[0],p[2]]);}
  else for(const x of [-width/2,width/2])for(const y of [-d.height/2,d.height/2])for(const z of [-depth/2,depth/2]){const p=rotateFieldVector([x,y,z],q);raw.push([p[0],p[2]]);}
  const sorted=raw.sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),lower=[],upper=[];
  for(const point of sorted){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),point)<=1e-12)lower.pop();lower.push(point);}
  for(const point of sorted.slice().reverse()){while(upper.length>1&&cross(upper.at(-2),upper.at(-1),point)<=1e-12)upper.pop();upper.push(point);}
  return lower.slice(0,-1).concat(upper.slice(0,-1));
}
