import * as THREE from 'three';
import {fieldObjectDimensions,getTerrainPolyhedron,isTerrainType} from './field-geometry-v8.js';
import {fieldQuaternion,rotateFieldVector} from './field-properties-v10.js';
import {fieldSurfaceAtV19} from './field-surfaces-v19.js';

const number=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const supported=new Set(['wall','block','book','brick','ramp','platform','hill','arch']);
export const isDecalSupportV23=object=>supported.has(object?.type);
const boxFaces=[[0,3,2,1],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]];
const boxVertices=(w,h,d,y=0,x=0)=>[[-w/2,y,d/2],[w/2,y,d/2],[w/2,y,-d/2],[-w/2,y,-d/2],[-w/2,y+h,d/2],[w/2,y+h,d/2],[w/2,y+h,-d/2],[-w/2,y+h,-d/2]].map(p=>[p[0]+x,p[1],p[2]]);
const area=points=>points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[2]-q[0]*p[2];},0)/2;

/** Exact upward planar faces of the existing contact solids. Decals have no
 * thickness and create no bodies. The floor remains below a bridge roof. */
export function objectDecalFacesV23(object){
 if(!isDecalSupportV23(object))return [];
 const d=fieldObjectDimensions(object),q=fieldQuaternion(object),parts=[];
 if(isTerrainType(object.type))parts.push(getTerrainPolyhedron(object));
 else if(object.type==='arch'){
  const t=Math.min(.035*d.scale,d.width*.2);
  parts.push({vertices:boxVertices(d.width,d.height*.22,d.depth,d.height*.78),faces:boxFaces});
  for(const sign of [-1,1])parts.push({vertices:boxVertices(t,d.height*.78,d.depth,0,sign*(d.width-t)/2),faces:boxFaces});
 }else parts.push({vertices:boxVertices(d.width,d.height,d.depth),faces:boxFaces});
 const faces=[];
 for(const part of parts){
  const vertices=part.vertices.map(p=>{const v=rotateFieldVector([p[0],p[1]-d.height/2,p[2]],q);return [v[0]+number(object.x),v[1]+number(object.y)+d.height/2,v[2]+number(object.z)];});
  for(const indices of part.faces){
   const polygon=indices.map(i=>vertices[i]),a=new THREE.Vector3(...polygon[0]),b=new THREE.Vector3(...polygon[1]),c=new THREE.Vector3(...polygon[2]),normal=b.sub(a).cross(c.sub(a));
   if(normal.lengthSq()<1e-16||normal.normalize().y<=.15||Math.abs(area(polygon))<1e-10)continue;
   faces.push({objectId:object.id,polygon:area(polygon)>0?polygon:[...polygon].reverse(),normal,point:a});
  }
 }
 return faces;
}

function selectedSupports(objects,decal){
 const candidates=objects.filter(isDecalSupportV23);
 if(decal.projection==='surface')return {floor:true,objects:candidates};
 const y=number(decal.y),center=candidates.map(object=>({object,surface:fieldSurfaceAtV19(object,number(decal.x),number(decal.z))})).filter(item=>item.surface).sort((a,b)=>Math.abs(a.surface.top-y)-Math.abs(b.surface.top-y));
 // An elevated decal remains on the nearest authored support when its
 // height is edited. Ground decals still preserve the lower bridge level.
 if(y>.003&&center.length)return {floor:false,objects:[center[0].object]};
 // Existing floor-mounted route pieces climb a ground-mounted ramp. Raised
 // roofs are a separate level and cannot move a route out of the passage.
 if(y<=.003)return {floor:true,objects:candidates.filter(object=>isTerrainType(object.type)&&number(object.y)<=.003)};
 return {floor:true,floorY:y,objects:[]};
}

export function decalSurfaceSamplerV23(objects=[],decal={}){
 const selected=selectedSupports(objects,decal),base=selected.floor?number(selected.floorY):null;
 return (x,z)=>{
  let height=base;
  for(const object of selected.objects){const sample=fieldSurfaceAtV19(object,x,z);if(sample&&(height===null||sample.top>height))height=sample.top;}
  return height;
 };
}

function halfPlanePolygon(polygon,a,b,inside=true){
 const side=p=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]),output=[];
 for(let i=0;i<polygon.length;i++){
  const p=polygon[i],q=polygon[(i+1)%polygon.length],pd=side(p),qd=side(q),pi=inside?pd>=-1e-10:pd<=1e-10,qi=inside?qd>=-1e-10:qd<=1e-10;
  if(pi)output.push(p);
  if(pi!==qi){const t=pd/(pd-qd);output.push(p.map((value,index)=>value+(q[index]-value)*t));}
 }
 return output;
}

/** Subtract a convex footprint as disjoint convex pieces. Keeping each
 * outside half-plane, then continuing with the inside remainder, partitions
 * the polygon without overlapping triangles along another support's edge. */
function subtractFootprint(polygon,boundary){
 const pieces=[];let remaining=polygon;
 for(let i=0;i<boundary.length&&remaining.length>=3;i++){
  const a=boundary[i],b=boundary[(i+1)%boundary.length],outside=halfPlanePolygon(remaining,a,b,false);
  if(outside.length>=3&&Math.abs(area(outside))>1e-10)pieces.push(outside);
  remaining=halfPlanePolygon(remaining,a,b,true);
 }
 return pieces;
}

function disjointCoplanarLayers(layers){
 const previous=[],output=[];
 for(const layer of layers){
  const xs=layer.polygon.map(p=>p[0]),zs=layer.polygon.map(p=>p[2]),bounds={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  let pieces=[layer.polygon];
  for(const {layer:other,bounds:otherBounds} of previous){
   if(bounds.maxX<=otherBounds.minX+1e-10||bounds.minX>=otherBounds.maxX-1e-10||bounds.maxZ<=otherBounds.minZ+1e-10||bounds.minZ>=otherBounds.maxZ-1e-10)continue;
   if(layer.normal.dot(other.normal)<1-1e-9||Math.abs(layer.normal.dot(layer.point)-layer.normal.dot(other.point))>1e-8)continue;
   pieces=pieces.flatMap(polygon=>subtractFootprint(polygon,other.polygon));if(!pieces.length)break;
  }
  for(const polygon of pieces)output.push({...layer,polygon});previous.push({layer,bounds});
 }
 return output;
}

export function decalSurfaceLayersV23(objects=[],decal={},field=null){
 const selected=selectedSupports(objects,decal),layers=[];
 if(selected.floor){
  const circle=field?.shape==='circle',w=number(circle?field.diameter||field.width:field?.width,24),d=circle?w:number(field?.depth,24),y=number(selected.floorY);
  const polygon=circle?Array.from({length:128},(_,i)=>{const a=i*Math.PI/64;return[Math.cos(a)*w/2,y,Math.sin(a)*w/2];}):[[-w/2,y,-d/2],[w/2,y,-d/2],[w/2,y,d/2],[-w/2,y,d/2]];
  layers.push({objectId:null,polygon,point:new THREE.Vector3(0,y,0),normal:new THREE.Vector3(0,1,0)});
 }
 for(const object of selected.objects)layers.push(...objectDecalFacesV23(object));
 // Two overlapping platforms can share one top plane. Transparent paint is
 // composited once over that plane, just as the optical sampler applies it
 // once; depthWrite=false must not darken the overlap with a second alpha pass.
 return disjointCoplanarLayers(layers);
}

function clipPolygon(subject,boundary){
 let out=subject;
 for(let i=0;i<boundary.length&&out.length;i++){
  const a=boundary[i],b=boundary[(i+1)%boundary.length],side=p=>(b[0]-a[0])*(p.z-a[2])-(b[2]-a[2])*(p.x-a[0]),input=out;out=[];
  for(let j=0;j<input.length;j++){
   const p=input[j],q=input[(j+1)%input.length],pd=side(p),qd=side(q),inside=pd>=-1e-10,nextInside=qd>=-1e-10;
   if(inside)out.push(p);
   if(inside!==nextInside){const t=pd/(pd-qd),point={};for(const key of ['x','y','z','u','v'])point[key]=p[key]+(q[key]-p[key])*t;out.push(point);}
  }
 }
 return out;
}

/** Clip each original triangle to real top faces, then project it vertically.
 * No coarse grid joins different heights across a step or cuts through solids.
 * UV interpolation keeps exactly the same raster transform as optical probes. */
export function projectDecalGeometryV23(geometry,matrix,layers,{offset=.00001}={}){
 const position=geometry.attributes.position,tex=geometry.attributes.uv,index=geometry.index,positions=[],uv=[],inverse=matrix.clone().invert();
 const count=index?index.count:position.count;
 for(let i=0;i+2<count;i+=3){
  const triangle=[];
  for(let j=0;j<3;j++){const n=index?index.getX(i+j):i+j,p=new THREE.Vector3().fromBufferAttribute(position,n).applyMatrix4(matrix);triangle.push({x:p.x,y:p.y,z:p.z,u:tex?.getX(n)||0,v:tex?.getY(n)||0});}
  for(const layer of layers){
   const polygon=clipPolygon(triangle,layer.polygon);if(polygon.length<3)continue;
   for(let j=1;j+1<polygon.length;j++)for(const point of [polygon[0],polygon[j],polygon[j+1]]){
    const height=layer.point.y-(layer.normal.x*(point.x-layer.point.x)+layer.normal.z*(point.z-layer.point.z))/layer.normal.y;
    const p=new THREE.Vector3(point.x,height+offset,point.z).applyMatrix4(inverse);positions.push(p.x,p.y,p.z);uv.push(point.u,point.v);
   }
  }
 }
 const output=new THREE.BufferGeometry();output.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));output.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));output.computeVertexNormals();return output;
}

export function conformFieldDecalV23(group,definition,state){
 if(!state)return group;
 const scale=Math.max(.1,Math.min(5,number(definition.scale,1)));
 group.position.set(number(definition.x),number(definition.y),number(definition.z));group.rotation.y=number(definition.rotation);group.scale.setScalar(scale);group.updateWorldMatrix(true,true);
 const layers=decalSurfaceLayersV23(state.objects||[],definition,state.field),sample=decalSurfaceSamplerV23(state.objects||[],definition);
 group.traverse(node=>{
  if(node.isMesh&&node.geometry){const old=node.geometry;node.geometry=projectDecalGeometryV23(old,node.matrixWorld,layers,{offset:definition.type==='zone'?.000025:.00001});old.dispose();
   // The CPU renderer's optional thin-ring shortcut is planar. A projected
   // zone uses its actual triangles in both renderers.
   delete node.userData.cpuLineGeometry;delete node.userData.cpuLinePlanar;
  }else if(node.isLine&&node.geometry?.attributes.position){const values=node.geometry.attributes.position,inv=node.matrixWorld.clone().invert();for(let i=0;i<values.count;i++){const p=new THREE.Vector3().fromBufferAttribute(values,i).applyMatrix4(node.matrixWorld),height=sample(p.x,p.z);if(height!==null)p.y=height+.000026;p.applyMatrix4(inv);values.setXYZ(i,p.x,p.y,p.z);}values.needsUpdate=true;}
 });
 return group;
}
