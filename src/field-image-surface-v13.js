import * as THREE from 'three';
import {normalizeFieldImage,fieldImagePixels,fieldImageUV} from './field-image-v13.js';
import {fieldInkDepthV16} from './field-decals-v16.js';
import {decalSurfaceLayersV23,projectDecalGeometryV23} from './field-decal-projection-v23.js';

// A floor covering is ink, never a support surface. Keep it below checkpoint
// ink and vector markings, and preserve the depth of the actual solid floor.
const FLOOR_IMAGE_Y=.000008;
const side=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);

function clippedPolygon(polygon,boundary){
 for(let edge=0;edge<boundary.length&&polygon.length;edge++){
  const a=boundary[edge],b=boundary[(edge+1)%boundary.length],result=[];
  for(let index=0;index<polygon.length;index++){
   const p=polygon[index],q=polygon[(index+1)%polygon.length],pd=side(a,b,p),qd=side(a,b,q),pi=pd>=-1e-11,qi=qd>=-1e-11;
   if(pi)result.push(p);
   if(pi!==qi){const t=pd/(pd-qd);result.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);}
  }
  polygon=result;
 }
 return polygon.filter((point,index)=>{const previous=polygon[(index+polygon.length-1)%polygon.length];return Math.hypot(point[0]-previous[0],point[1]-previous[1])>1e-9;});
}

/** The original decoded raster is shared; changing its placement only rebuilds
 * a small clipped polygon. No full-field bitmap is generated on every edit. */
export function createFieldImageSurface(field,objects=[],sharedTexture=null){
 const image=normalizeFieldImage(field?.image),pixels=fieldImagePixels(image);if(!image||!pixels)return null;
 const circle=field.shape==='circle',width=Number(circle?field.diameter||field.width:field.width)||2.4,depth=circle?width:Number(field.depth)||2.4;
 const c=Math.cos(image.rotation),s=Math.sin(image.rotation);
 const corners=[[-image.width/2,-image.depth/2],[image.width/2,-image.depth/2],[image.width/2,image.depth/2],[-image.width/2,image.depth/2]].map(([x,z])=>[image.x+c*x+s*z,image.z-s*x+c*z]);
 const boundary=circle?Array.from({length:128},(_,index)=>{const a=index/128*Math.PI*2;return[Math.cos(a)*width/2,Math.sin(a)*width/2];}):[[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]];
 const polygon=clippedPolygon(corners,boundary);if(polygon.length<3)return null;
 const positions=[],uv=[];
 for(let index=1;index+1<polygon.length;index++)for(const point of [polygon[0],polygon[index+1],polygon[index]]){
  const coords=fieldImageUV(image,point[0],point[1]);
  positions.push(point[0],FLOOR_IMAGE_Y,point[1]);uv.push(coords.u,coords.v);
 }
 let geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
 if(image.projection==='surface'){const original=geometry;geometry=projectDecalGeometryV23(original,new THREE.Matrix4(),decalSurfaceLayersV23(objects,image,field),{offset:FLOOR_IMAGE_Y});original.dispose();}
 const texture=sharedTexture||new THREE.DataTexture(pixels.data,pixels.width,pixels.height,THREE.RGBAFormat,THREE.UnsignedByteType);
 texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.anisotropy=8;texture.userData.fieldImage=true;if(!sharedTexture)texture.needsUpdate=true;
 const material=fieldInkDepthV16(new THREE.MeshBasicMaterial({map:texture,color:'#ffffff',opacity:image.opacity,side:THREE.DoubleSide,toneMapped:false}),0);
 const mesh=new THREE.Mesh(geometry,material);mesh.name='field-image-surface';mesh.userData.noFeatureEdges=true;mesh.userData.selection={kind:'image',id:'field-image'};mesh.userData.cpuLayer=-18;mesh.renderOrder=0;mesh.castShadow=false;mesh.receiveShadow=false;
 return mesh;
}
