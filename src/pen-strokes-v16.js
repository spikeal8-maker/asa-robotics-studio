import * as THREE from 'three';
import {fieldInkDepthV16} from './field-decals-v16.js';

/** Physical pen contacts supply world-space points. This layer never projects
 * a hovering pen onto the floor and never alters authored field/sensor lines. */
export function createPenStrokeMeshV16(stroke) {
  const points=(stroke.points||[]).filter(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)).slice(0,4096);
  const half=Math.max(.00025,Math.min(.005,Number(stroke.width)||.002))/2,vertices=[];
  const fan=(p,start,angle,steps)=>{
    const center=[p[0],p[1]+.00001,p[2]];
    for(let j=0;j<steps;j++){
      const a=start+angle*j/steps,b=start+angle*(j+1)/steps;
      vertices.push(...center,p[0]+Math.cos(a)*half,center[1],p[2]+Math.sin(a)*half,p[0]+Math.cos(b)*half,center[1],p[2]+Math.sin(b)*half);
    }
  };
  // A stationary physical contact leaves a visible dot. Moving contacts keep
  // round ends and fill only the outside wedge of a turn, so long strokes do
  // not allocate a full circle at every sample or leave open corners.
  if(points.length)fan(points[0],0,Math.PI*2,12);
  if(points.length>1)fan(points.at(-1),0,Math.PI*2,12);
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],p=points[i],b=points[i+1],ax=p[0]-a[0],az=p[2]-a[2],bx=b[0]-p[0],bz=b[2]-p[2],la=Math.hypot(ax,az),lb=Math.hypot(bx,bz);
    if(la<1e-7||lb<1e-7)continue;
    const cross=(ax*bz-az*bx)/(la*lb),dot=(ax*bx+az*bz)/(la*lb),angle=Math.atan2(cross,dot);
    if(Math.abs(angle)<1e-5)continue;
    const side=cross>=0?-1:1,start=Math.atan2(side*ax,-side*az);
    fan(p,start,angle,Math.max(1,Math.ceil(Math.abs(angle)/(Math.PI/6))));
  }
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    if(length<1e-7)continue;
    const ox=-dz/length*half,oz=dx/length*half;
    const p=[a[0]+ox,a[1]+.00001,a[2]+oz],q=[a[0]-ox,a[1]+.00001,a[2]-oz];
    const r=[b[0]+ox,b[1]+.00001,b[2]+oz],s=[b[0]-ox,b[1]+.00001,b[2]-oz];
    vertices.push(...p,...q,...r,...q,...s,...r);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const material=fieldInkDepthV16(new THREE.MeshBasicMaterial({color:stroke.color||'#4264d5',side:THREE.DoubleSide,toneMapped:false}),6);
  const mesh=new THREE.Mesh(geometry,material);mesh.name='physical-pen-stroke';mesh.renderOrder=6;mesh.userData.noFeatureEdges=true;mesh.userData.noPick=true;mesh.raycast=()=>{};return mesh;
}

/** Completed strokes keep their GPU buffers; only the current stroke changes. */
export function createPenStrokeLayerV16() {
  const group=new THREE.Group();group.name='physical-pen-history';const entries=new Map();let version=-1,source=null;
  const remove=entry=>{entry.mesh.removeFromParent();entry.mesh.geometry.dispose();entry.mesh.material.dispose();};
  return {group,update(sim={}){
    if(source===sim.penStrokes&&version===(sim.penStrokeVersion||0))return;
    source=sim.penStrokes;version=sim.penStrokeVersion||0;const strokes=(source||[]).slice(-128),ids=new Set(strokes.map(s=>s.id));
    for(const [id,entry]of entries)if(!ids.has(id)){remove(entry);entries.delete(id);}
    for(const stroke of strokes){const old=entries.get(stroke.id),count=stroke.points?.length||0,revision=stroke.revision||0;if(old?.count===count&&old.source===stroke&&old.revision===revision)continue;if(old)remove(old);const mesh=createPenStrokeMeshV16(stroke);group.add(mesh);entries.set(stroke.id,{mesh,count,revision,source:stroke});}
  },dispose(){for(const entry of entries.values())remove(entry);entries.clear();}};
}
