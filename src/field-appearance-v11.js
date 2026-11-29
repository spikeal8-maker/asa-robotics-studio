import * as THREE from 'three';
import {resolveFieldAppearance} from './field-palette-v12.js';
export {resolveFieldAppearance} from './field-palette-v12.js';

const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const noise=(x,y,seed=0)=>{const n=Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453123;return n-Math.floor(n);};
const smoothNoise=(x,y,seed=0)=>{
  const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b,s=u*u*(3-2*u),t=v*v*(3-2*v);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(noise(a,b,seed),noise(a+1,b,seed),s),THREE.MathUtils.lerp(noise(a,b+1,seed),noise(a+1,b+1,seed),s),t);
};
/** Small procedural textures are generated from physical surface cues. No
 * network image request or large embedded bitmap is needed by the HTML file. */
export function createFieldMaterialTexture(type,color,{pattern=null,size=128,span=[.15,.15]}={}) {
  const base=new THREE.Color(color),rgb=base.getRGB(new THREE.Color(),THREE.SRGBColorSpace),data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,n=noise(x,y,7),n2=smoothNoise(x/5,y/5,19),px=u*Math.max(.01,span[0]),py=v*Math.max(.01,span[1]);let shade=1;
    if(type==='wood'){
      // Irregular fibres, not equally spaced high-contrast zebra stripes. The
      // grain has a millimetre scale and remains restrained when a board grows.
      const bend=(smoothNoise(px*13,py*9,11)-.5)*1.4;
      const grain=smoothNoise(px*760+bend,py*7,3),broad=smoothNoise(px*90,py*12,4);
      shade=1+(grain-.5)*.075+(broad-.5)*.065+(n-.5)*.016;
    }else if(type==='plastic')shade=1+(Math.sin(py/.00028*TAU)*.005)+(n-.5)*.015;
    else if(type==='rubber'){
      const row=Math.floor(py/.0016),cx=(px/.0016+(row%2)*.5)%1-.5,cy=(py/.0016)%1-.5,grain=Math.max(0,1-Math.hypot(cx,cy)*2.1);
      shade=.985+grain*.045+(n-.5)*.025;
    }else if(type==='felt'){
      shade=1+(n-.5)*.11+(n2-.5)*.035;
      if(Math.abs(Math.sin((x+y*.7)*2.9))>.96)shade+=.035;
    }else if(type==='aluminium')shade=1+(noise(0,y,2)-.5)*.032+(n-.5)*.012;
    else if(type==='paper')shade=1+(n-.5)*.028+(n2-.5)*.018;
    else if(type==='clay')shade=1+(n-.5)*.075+(n2-.5)*.045;
    else if(type==='ceramic')shade=1+(n-.5)*.018;
    if(pattern==='basketball')shade*=.97+Math.max(0,1-Math.hypot((u*58)%1-.5,(v*58)%1-.5)*2)*.065;
    if(pattern==='tennis')shade*=1+(n-.5)*.045;
    // A quiet, unbranded label band identifies the drawn aluminium shell. It
    // is part of the surface texture and adds no transparent geometry or text.
    if(pattern==='can-painted'){
      const shoulder=Math.abs(v-.5)>.34;
      if(shoulder)shade*=1.045;
      else shade*=1+(smoothNoise(u*8,v*2,21)-.5)*.018;
    }
    const i=(y*size+x)*4;data[i]=clamp(Math.round(rgb.r*255*shade),0,255);data[i+1]=clamp(Math.round(rgb.g*255*shade),0,255);data[i+2]=clamp(Math.round(rgb.b*255*shade),0,255);data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;texture.anisotropy=4;texture.name=`field-${type}${pattern?'-'+pattern:''}`;return texture;
}

export function fieldSurfaceMaterialV11(def={}) {
  const {type,color,profile,paintedCan}=resolveFieldAppearance(def);
  const span=[Math.max(.01,Number(def.width)||Number(def.radius)*TAU||.15),Math.max(.01,Number(def.height)||Number(def.depth)||.15)];
  const map=createFieldMaterialTexture(type,color,{pattern:paintedCan?'can-painted':def.surfacePattern,span});
  const m=new THREE.MeshStandardMaterial({color:'#ffffff',map,roughness:paintedCan?.43:profile.roughness,metalness:paintedCan?.18:type==='aluminium'?.38:profile.metalness,bumpMap:map,bumpScale:{wood:.00012,plastic:.00006,rubber:.00016,felt:.00028,aluminium:.000025,paper:.00005,clay:.00013,ceramic:.00002}[type]||.0001});
  m.name=`material-${type}`;m.userData.fieldMaterial=type;m.userData.surfaceColor=color;m.userData.surfaceSpan=span;return m;
}

/** A single U-shaped extrusion leaves an actual opening and no seams where
 * the uprights join the lintel. Its silhouette matches the compound collider. */
export function createContinuousArchGeometry(width,height,depth) {
  const w=width,h=height,d=depth,t=Math.min(.035,w*.2),beam=h*.22,r=Math.min(.004,t/4),inner=h-beam,s=new THREE.Shape();
  s.moveTo(-w/2,0);s.lineTo(-w/2,h-r);s.quadraticCurveTo(-w/2,h,-w/2+r,h);s.lineTo(w/2-r,h);s.quadraticCurveTo(w/2,h,w/2,h-r);s.lineTo(w/2,0);s.lineTo(w/2-t,0);s.lineTo(w/2-t,inner-r);s.quadraticCurveTo(w/2-t,inner,w/2-t-r,inner);s.lineTo(-w/2+t+r,inner);s.quadraticCurveTo(-w/2+t,inner,-w/2+t,inner-r);s.lineTo(-w/2+t,0);s.closePath();
  const geometry=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:6,steps:1});geometry.translate(0,0,-d/2);
  const pos=geometry.attributes.position,uv=[];for(let i=0;i<pos.count;i++)uv.push(pos.getX(i)/w+.5,(pos.getY(i)+pos.getZ(i))/Math.max(h,d));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeBoundingBox();return geometry;
}

function seam(curve,radius,tube,color){const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,96,tube,5,true),new THREE.MeshStandardMaterial({color,roughness:.88}));mesh.userData.noFeatureEdges=true;mesh.name='ball-seam';return mesh;}
function sphereSurface(points,r){return new THREE.CatmullRomCurve3(points.map(p=>p.clone().normalize().multiplyScalar(r)),true,'centripetal');}

function footballGeometry(r) {
  const ico=new THREE.IcosahedronGeometry(1,0),position=ico.attributes.position,vertices=[],index=new Map(),faces=[];
  for(let i=0;i<position.count;i+=3){const face=[];for(let k=0;k<3;k++){const v=new THREE.Vector3().fromBufferAttribute(position,i+k).normalize(),key=v.toArray().map(n=>n.toFixed(5)).join(',');if(!index.has(key)){index.set(key,vertices.length);vertices.push(v);}face.push(index.get(key));}faces.push(face);}ico.dispose();
  const neighbours=vertices.map(()=>new Set());for(const f of faces)for(let i=0;i<3;i++){neighbours[f[i]].add(f[(i+1)%3]);neighbours[f[i]].add(f[(i+2)%3]);}
  const split=(a,b)=>vertices[a].clone().multiplyScalar(2).add(vertices[b]).normalize();
  const panels=[];
  for(let i=0;i<vertices.length;i++){
    const normal=vertices[i],axis=new THREE.Vector3(0,1,0);if(Math.abs(normal.y)>.9)axis.set(1,0,0);const u=axis.cross(normal).normalize(),v=normal.clone().cross(u).normalize();
    const points=[...neighbours[i]].map(j=>split(i,j)).sort((a,b)=>Math.atan2(a.dot(v),a.dot(u))-Math.atan2(b.dot(v),b.dot(u)));panels.push({points,black:true});
  }
  for(const [a,b,c] of faces)panels.push({points:[split(a,b),split(b,a),split(b,c),split(c,b),split(c,a),split(a,c)],black:false});
  const positions=[],normals=[],uv=[],groups=[];
  const emit=(a,b,c)=>{for(const p of [a,b,c]){const v=p.clone().normalize();positions.push(v.x*r,v.y*r,v.z*r);normals.push(v.x,v.y,v.z);uv.push(Math.atan2(v.z,v.x)/TAU+.5,Math.asin(v.y)/Math.PI+.5);}};
  for(const panel of panels){const start=positions.length/3,center=panel.points.reduce((a,v)=>a.add(v),new THREE.Vector3()).normalize();for(let j=0;j<panel.points.length;j++){
      const a=center,b=panel.points[j],c=panel.points[(j+1)%panel.points.length],steps=5;
      const p=(i,k)=>a.clone().multiplyScalar(1-(i+k)/steps).addScaledVector(b,i/steps).addScaledVector(c,k/steps).normalize();
      for(let i=0;i<steps;i++)for(let k=0;k<steps-i;k++){emit(p(i,k),p(i+1,k),p(i,k+1));if(i+k<steps-1)emit(p(i+1,k),p(i+1,k+1),p(i,k+1));}
    }groups.push({start,count:positions.length/3-start,materialIndex:panel.black?1:0});}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));for(const g of groups)geometry.addGroup(g.start,g.count,g.materialIndex);return {geometry,panels};
}

export function createFieldBallModel(def,r,mat) {
  const group=new THREE.Group(),pattern=def.surfacePattern||(/basketball/.test(def.variantId||'')?'basketball':/football/.test(def.variantId||'')?'football':/tennis/.test(def.variantId||'')&&!/table|ping/.test(def.variantId||'')?'tennis':null);
  if(pattern==='football'){
    const {geometry,panels}=footballGeometry(r),white=fieldSurfaceMaterialV11({...def,color:'#eceee8',material:'rubber'}),black=fieldSurfaceMaterialV11({...def,color:'#384550',material:'rubber'}),mesh=new THREE.Mesh(geometry,[white,black]);mesh.castShadow=mesh.receiveShadow=true;mesh.userData.noFeatureEdges=true;mesh.name='football-32-panels';group.add(mesh);
    const lines=[];for(const panel of panels)for(let i=0;i<panel.points.length;i++){const a=panel.points[i],b=panel.points[(i+1)%panel.points.length];for(let j=0;j<6;j++){for(const t of [j/6,(j+1)/6])lines.push(...a.clone().lerp(b,t).normalize().multiplyScalar(r*1.0006).toArray());}}
    const line=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(lines,3)),new THREE.LineBasicMaterial({color:'#617079',transparent:true,opacity:.65}));line.userData.noPick=true;line.raycast=()=>{};line.name='football-panel-stitching';group.add(line);mat.dispose();mat.map?.dispose();
  }else{
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,48,28),mat);mesh.castShadow=mesh.receiveShadow=true;mesh.name=pattern?`${pattern}-surface`:'ball-surface';group.add(mesh);
    if(pattern==='tennis'){
      const points=Array.from({length:96},(_,i)=>{const t=i/96*TAU,lat=.48*Math.sin(2*t);return new THREE.Vector3(Math.cos(t)*Math.cos(lat),Math.sin(lat),Math.sin(t)*Math.cos(lat));});
      group.add(seam(sphereSurface(points,r*1.001),r,r*.023,'#f1f1d2'));
    }else if(pattern==='basketball'){
      // Two great circles and one bowed channel form the familiar panels;
      // the former third straight circle added a distracting extra division.
      // The dark channel is about 4.4 mm wide on the 242 mm ball, and remains
      // legible in the physically scaled thumbnail as well as on the field.
      const groove=.018*r;
      for(const normal of [new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0)]){const axis=Math.abs(normal.y)>.9?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0),u=axis.cross(normal).normalize(),v=normal.clone().cross(u);const points=Array.from({length:64},(_,i)=>u.clone().multiplyScalar(Math.cos(i/64*TAU)).addScaledVector(v,Math.sin(i/64*TAU)));group.add(seam(sphereSurface(points,r*.997),r,groove,'#283039'));}
      const points=Array.from({length:96},(_,i)=>{const t=i/96*TAU;return new THREE.Vector3(Math.cos(t),Math.sin(t),Math.sin(t*2)*.64).normalize();});group.add(seam(sphereSurface(points,r*.997),r,groove,'#283039'));
      group.userData.channelWidth=groove*2;
    }
  }
  group.position.y=r;return group;
}
