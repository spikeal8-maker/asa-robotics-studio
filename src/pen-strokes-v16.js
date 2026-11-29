import * as THREE from 'three';
import {fieldInkDepthV16} from './field-decals-v16.js';

/** Physical pen contacts supply world-space points. This layer never projects
 * a hovering pen onto the floor and never alters authored field/sensor lines. */
export function createPenStrokeMeshV16(stroke) {
  const points=(stroke.points||[]).filter(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)).slice(0,4096);
  const half=Math.max(.00025,Math.min(.005,Number(stroke.width)||.002))/2,vertices=[];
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
