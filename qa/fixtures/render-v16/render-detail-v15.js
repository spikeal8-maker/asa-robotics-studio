import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const animatedNames=new Set(['spin','servo-hinge','switch-rocker','mount-orientation']);

function triangleCount(root) {
  let triangles=0,meshes=0;
  root.traverse(node=>{if(node.isMesh&&node.geometry?.attributes.position){meshes++;triangles+=(node.geometry.index?.count??node.geometry.attributes.position.count)/3;}});
  return {triangles,meshes};
}

/** Weld subpixel CAD tessellation only within a small positional cell. Crease normals are
 * reconstructed afterwards. Material boundaries and the source
 * manufacturing model are retained. The constructor never calls this pass. */
function clusteredGeometry(source, tolerance) {
  const position=source.attributes.position,normal=source.attributes.normal;
  if(!normal||position.count<180)return source;
  const map=new Map(),ids=new Uint32Array(position.count),clusters=[];
  source.computeBoundingBox();const bounds=source.boundingBox;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i),nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
    // Extreme planes are pinned so the reduced view has the same outer size.
    const cell=(v,min,max)=>Math.abs(v-min)<1e-7?'min':Math.abs(v-max)<1e-7?'max':Math.round(v/tolerance);
    const key=[cell(x,bounds.min.x,bounds.max.x),cell(y,bounds.min.y,bounds.max.y),cell(z,bounds.min.z,bounds.max.z)].join(',');
    let id=map.get(key);
    if(id===undefined){id=clusters.length;map.set(key,id);clusters.push([0,0,0,0,0,0,0]);}
    ids[i]=id;const c=clusters[id];c[0]+=x;c[1]+=y;c[2]+=z;c[3]+=nx;c[4]+=ny;c[5]+=nz;c[6]++;
  }
  const positions=[],normals=[];
  for(const [x,y,z,nx,ny,nz,count] of clusters){positions.push(x/count,y/count,z/count);const n=Math.hypot(nx,ny,nz)||1;normals.push(nx/n,ny/n,nz/n);}
  const indices=[],sourceIndices=source.index?.array,total=sourceIndices?.length??position.count,unique=new Set();
  for(let i=0;i+2<total;i+=3){
    const a=ids[sourceIndices?sourceIndices[i]:i],b=ids[sourceIndices?sourceIndices[i+1]:i+1],c=ids[sourceIndices?sourceIndices[i+2]:i+2];
    if(a===b||b===c||a===c)continue;
    const ordered=a<b&&a<c?[a,b,c]:b<c?[b,c,a]:[c,a,b],key=ordered.join(',');
    if(unique.has(key))continue;unique.add(key);indices.push(a,b,c);
  }
  if(indices.length>=total*.95)return source;
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setIndex(indices);source.dispose();const shaded=toCreasedNormals(geometry,Math.PI/4);geometry.dispose();return shaded;
}

function materialKey(material,node) {
  return JSON.stringify([material.type,material.color?.getHex(),material.roughness,material.metalness,material.side,material.opacity,material.transparent,material.depthTest,material.depthWrite,material.toneMapped,material.map?.uuid,material.alphaMap?.uuid,material.emissive?.getHex(),material.emissiveIntensity,material.vertexColors,node.visible,node.renderOrder,node.castShadow,node.receiveShadow,!!node.userData.noFeatureEdges,node.userData.cpuLayer]);
}

/** Field and observer views use a smaller copy of the same measured CAD. This
 * is a visual LOD, not a different robot or a collision shape. Moving nodes and
 * their parent transforms survive batching, including each wheel and pusher. */
export function optimizeRobotViewV15(robot,{mini=false}={}) {
  const root=robot.group;if(root.userData.renderDetailV15)return robot;
  const before=triangleCount(root),tolerance=mini?.004:.002,anchors=new Set([root,...robot.parts.values()]);
  root.traverse(node=>{if(animatedNames.has(node.name)||!node.visible)anchors.add(node);});
  // These assemblies contain follower groups captured by createRobotModel's
  // update closure. Keep every group rather than guessing which one moves.
  for(const slot of ['fasteners','motorMounts'])robot.parts.get(slot)?.traverse(node=>{if(node.isGroup)anchors.add(node);});
  for(const part of robot.parts.values())if(part.userData.customPart)part.traverse(node=>anchors.add(node));
  root.updateMatrixWorld(true);
  const batches=new Map(),originalGeometries=new Set(),originalMaterials=new Set(),sources=[];
  root.traverse(node=>{if(node.isMesh&&node.geometry&&node.children.length===0&&!anchors.has(node)&&!node.isInstancedMesh&&!Array.isArray(node.material)&&!node.material?.vertexColors)sources.push(node);});
  for(const node of sources){
    let anchor=node.parent;while(anchor&&!anchors.has(anchor))anchor=anchor.parent;
    if(!anchor)continue;
    const transform=anchor.matrixWorld.clone().invert().multiply(node.matrixWorld);
    let geometry=node.geometry.clone().applyMatrix4(transform);
    const textured=!!(node.material.map||node.material.alphaMap);
    if(!textured){for(const name of Object.keys(geometry.attributes))if(name!=='position'&&name!=='normal')geometry.deleteAttribute(name);}
    if(!geometry.index){const index=Array.from({length:geometry.attributes.position.count},(_,i)=>i);geometry.setIndex(index);}
    const key=materialKey(node.material,node)+'|'+Object.keys(geometry.attributes).sort().join(',');
    let byMaterial=batches.get(anchor);if(!byMaterial){byMaterial=new Map();batches.set(anchor,byMaterial);}
    let batch=byMaterial.get(key);if(!batch){batch={geometries:[],source:node};byMaterial.set(key,batch);}
    batch.geometries.push(geometry);originalGeometries.add(node.geometry);originalMaterials.add(node.material);node.removeFromParent();
  }
  for(const [anchor,byMaterial]of batches)for(const batch of byMaterial.values()){
    let geometry=batch.geometries.length===1?batch.geometries[0]:mergeGeometries(batch.geometries,false);
    if(!geometry)throw Error('Robot view geometry could not be batched');
    if(batch.geometries.length>1)batch.geometries.forEach(part=>part.dispose());
    const source=batch.source;if(!source.material.map&&!source.material.alphaMap)geometry=clusteredGeometry(geometry,tolerance);const mesh=new THREE.Mesh(geometry,source.material);mesh.name='view-detail';mesh.userData={...source.userData};mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;mesh.renderOrder=source.renderOrder;mesh.visible=source.visible;anchor.add(mesh);
  }
  const usedGeometries=new Set(),usedMaterials=new Set();root.traverse(node=>{if(node.geometry)usedGeometries.add(node.geometry);for(const material of [].concat(node.material||[]))usedMaterials.add(material);});
  originalGeometries.forEach(geometry=>{if(!usedGeometries.has(geometry))geometry.dispose();});
  originalMaterials.forEach(material=>{if(!usedMaterials.has(material))material.dispose();});
  root.userData.renderDetailV15={mode:mini?'observer':'field',tolerance,...triangleCount(root),sourceTriangles:before.triangles,sourceMeshes:before.meshes};
  return robot;
}
