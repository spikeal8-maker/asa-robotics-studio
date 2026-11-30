import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const animatedNames=new Set(['spin','servo-hinge','switch-rocker','mount-orientation']);

function triangleCount(root) {
  let triangles=0,meshes=0;
  root.traverse(node=>{if(node.isMesh&&node.geometry?.attributes.position){meshes++;triangles+=(node.geometry.index?.count??node.geometry.attributes.position.count)/3;}});
  return {triangles,meshes};
}

/** A local quadric fit preserves the planes meeting at a CAD vertex. The old
 * average-in-a-4-mm-cell pass moved thin faces off their plane and welded
 * neighbouring parts together, generating artificial triangular creases.
 * Reduction runs per source solid before batching; narrow features cap the
 * tolerance. Manufacturing meshes and constructor geometry remain untouched. */
export function reduceRobotSurfaceV17(source, tolerance) {
  const position=source.attributes.position,normal=source.attributes.normal;
  if(!normal||position.count<180)return source;
  source.computeBoundingBox();const size=source.boundingBox.getSize(new THREE.Vector3());
  const thickness=Math.min(...size.toArray().filter(v=>v>1e-7));
  tolerance=Math.min(tolerance,thickness*1.0);
  if(!(tolerance>1e-6))return source;
  const map=new Map(),ids=new Uint32Array(position.count),clusters=[];
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i),nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
    const cell=(value,min,max)=>Math.abs(value-min)<1e-7?'min':Math.abs(value-max)<1e-7?'max':Math.round(value/tolerance);
    const bounds=source.boundingBox,key=[cell(x,bounds.min.x,bounds.max.x),cell(y,bounds.min.y,bounds.max.y),cell(z,bounds.min.z,bounds.max.z)].join(',');
    let id=map.get(key);
    if(id===undefined){id=clusters.length;map.set(key,id);clusters.push({sum:[0,0,0],count:0,q:[0,0,0,0,0,0],rhs:[0,0,0],min:[x,y,z],max:[x,y,z]});}
    ids[i]=id;const c=clusters[id],d=nx*x+ny*y+nz*z;c.count++;
    for(let k=0;k<3;k++){const v=[x,y,z][k];c.sum[k]+=v;c.min[k]=Math.min(c.min[k],v);c.max[k]=Math.max(c.max[k],v);}
    c.q[0]+=nx*nx;c.q[1]+=nx*ny;c.q[2]+=nx*nz;c.q[3]+=ny*ny;c.q[4]+=ny*nz;c.q[5]+=nz*nz;
    c.rhs[0]+=nx*d;c.rhs[1]+=ny*d;c.rhs[2]+=nz*d;
  }
  const positions=[];
  for(const c of clusters){
    const center=c.sum.map(v=>v/c.count),lambda=c.count*1e-7;
    const [aa,ab,ac,bb,bc,cc]=c.q,a=aa+lambda,b=ab,d=ac,e=bb+lambda,f=bc,g=cc+lambda;
    const x=c.rhs[0]+lambda*center[0],y=c.rhs[1]+lambda*center[1],z=c.rhs[2]+lambda*center[2];
    const A=e*g-f*f,B=d*f-b*g,C=b*f-d*e,D=a*g-d*d,E=b*d-a*f,F=a*e-b*b,det=a*A+b*B+d*C;
    const solved=Math.abs(det)>1e-20?[(A*x+B*y+C*z)/det,(B*x+D*y+E*z)/det,(C*x+E*y+F*z)/det]:center;
    for(let k=0;k<3;k++)positions.push(Math.max(c.min[k],Math.min(c.max[k],solved[k])));
  }
  const indices=[],sourceIndices=source.index?.array,total=sourceIndices?.length??position.count,unique=new Set();
  for(let i=0;i+2<total;i+=3){
    const a=ids[sourceIndices?sourceIndices[i]:i],b=ids[sourceIndices?sourceIndices[i+1]:i+1],c=ids[sourceIndices?sourceIndices[i+2]:i+2];
    if(a===b||b===c||a===c)continue;
    const ordered=a<b&&a<c?[a,b,c]:b<c?[b,c,a]:[c,a,b],key=ordered.join(',');
    if(unique.has(key))continue;unique.add(key);indices.push(a,b,c);
  }
  if(indices.length>=total*.95)return source;
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);
  const unindexed=toCreasedNormals(geometry,Math.PI/4),shaded=mergeVertices(unindexed,1e-7);unindexed.dispose();geometry.dispose();source.dispose();
  shaded.userData.surfaceReductionV17={tolerance,sourceTriangles:total/3,triangles:indices.length/3};return shaded;
}

function materialKey(material,node) {
  return JSON.stringify([material.type,material.color?.getHex(),material.roughness,material.metalness,material.side,material.opacity,material.transparent,material.depthTest,material.depthWrite,material.toneMapped,material.map?.uuid,material.alphaMap?.uuid,material.emissive?.getHex(),material.emissiveIntensity,material.vertexColors,node.visible,node.renderOrder,node.castShadow,node.receiveShadow,!!node.userData.noFeatureEdges,node.userData.cpuLayer]);
}

/** The observer needs fewer facets on sub-6-mm pins and screw heads, not
 * larger CAD welding cells. Twelve smooth sides retain the exact axial and
 * cardinal bounds; the maximum radial chord error is 0.103 mm at 6 mm diameter.
 * Parameters can outlive edits to BufferGeometry, so verify the complete stock
 * mesh before rebuilding it. A transformed, cut, open or textured part keeps
 * the existing surface path, including every authored hole. */
function miniatureCylinderCopy(source) {
  const p=source.parameters;
  if(source.type!=='CylinderGeometry'||!p||!(p.radiusTop>0&&p.radiusTop<=.003)||p.radiusTop!==p.radiusBottom||!(p.height>0)||p.radialSegments<=12||p.radialSegments%4!==0||p.heightSegments!==1||p.openEnded||p.thetaStart!==0||p.thetaLength!==Math.PI*2||source.drawRange.start!==0||source.drawRange.count!==Infinity||Object.keys(source.morphAttributes).length)return null;
  const reference=new THREE.CylinderGeometry(p.radiusTop,p.radiusBottom,p.height,p.radialSegments,1,false,0,Math.PI*2);
  const sameArray=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((value,i)=>value===b[i]);
  const unchanged=['position','normal'].every(name=>sameArray(source.attributes[name]?.array,reference.attributes[name]?.array))&&sameArray(source.index?.array,reference.index?.array);
  reference.dispose();
  return unchanged?new THREE.CylinderGeometry(p.radiusTop,p.radiusBottom,p.height,12,1,false,0,Math.PI*2):null;
}

/** Field and observer views use a smaller copy of the same measured CAD. This
 * is a visual LOD, not a different robot or a collision shape. Moving nodes and
 * their parent transforms survive batching, including each wheel and pusher. */
export function optimizeRobotViewV15(robot,{mini=false}={}) {
  const root=robot.group;if(root.userData.renderDetailV15)return robot;
  // Cell boundaries make triangle counts non-monotonic. This measured field
  // tolerance preserves the fine features while keeping both kits below 30%.
  const before=triangleCount(root),tolerance=mini?.002:.00124,anchors=new Set([root,...robot.parts.values()]);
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
    const textured=!!(node.material.map||node.material.alphaMap);
    let geometry=(mini&&!textured?miniatureCylinderCopy(node.geometry):null)??node.geometry.clone();
    geometry.applyMatrix4(transform);
    if(!textured){for(const name of Object.keys(geometry.attributes))if(name!=='position'&&name!=='normal')geometry.deleteAttribute(name);geometry=reduceRobotSurfaceV17(geometry,tolerance);}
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
    const source=batch.source;const mesh=new THREE.Mesh(geometry,source.material);mesh.name='view-detail';mesh.userData={...source.userData};mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;mesh.renderOrder=source.renderOrder;mesh.visible=source.visible;anchor.add(mesh);
  }
  const usedGeometries=new Set(),usedMaterials=new Set();root.traverse(node=>{if(node.geometry)usedGeometries.add(node.geometry);for(const material of [].concat(node.material||[]))usedMaterials.add(material);});
  originalGeometries.forEach(geometry=>{if(!usedGeometries.has(geometry))geometry.dispose();});
  originalMaterials.forEach(material=>{if(!usedMaterials.has(material))material.dispose();});
  root.userData.renderDetailV15={mode:mini?'observer':'field',tolerance,...triangleCount(root),sourceTriangles:before.triangles,sourceMeshes:before.meshes};
  return robot;
}
