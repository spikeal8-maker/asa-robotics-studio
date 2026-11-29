import * as THREE from 'three';
import {FIELD_MATERIAL_PROFILES} from './field-properties-v10.js';

const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const noise=(x,y,seed=0)=>{const n=Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453123;return n-Math.floor(n);};

/** Small procedural textures are generated from physical surface cues. No
 * network image request or large embedded bitmap is needed by the HTML file. */
export function createFieldMaterialTexture(type,color,{pattern=null,size=128}={}) {
  const base=new THREE.Color(color),rgb=base.getRGB(new THREE.Color(),THREE.SRGBColorSpace),data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,n=noise(x,y,7),n2=noise(Math.floor(x/3),Math.floor(y/3),19);let shade=1;
    if(type==='wood'){
      const grain=Math.sin(u*TAU*22+Math.sin(v*TAU*1.7)*1.2+Math.sin(v*TAU*.45)*2.8);
      const fine=Math.sin(u*TAU*67+Math.sin(v*TAU*2.2)*2);shade=1+grain*.055+fine*.025+(n-.5)*.045;
    }else if(type==='plastic')shade=.98+(Math.sin(v*TAU*40)*.032)+(n-.5)*.018;
    else if(type==='rubber'){
      const row=Math.floor(v*34),cx=(u*34+(row%2)*.5)%1-.5,cy=(v*34)%1-.5,grain=Math.max(0,1-Math.hypot(cx,cy)*2.1);
      shade=.89+grain*.18+(n-.5)*.035;
    }else if(type==='felt'){
      shade=.89+(n-.5)*.19+(n2-.5)*.10;
      if(Math.abs(Math.sin((x+y*.7)*2.9))>.94)shade+=.09;
    }else if(type==='aluminium')shade=.92+noise(0,y,2)*.11+Math.sin(v*TAU*57)*.015+(n-.5)*.025;
    else if(type==='paper')shade=.96+(n-.5)*.055+(n2-.5)*.035;
    else if(type==='clay')shade=.92+(n-.5)*.16+(n2-.5)*.09;
    else if(type==='ceramic')shade=.98+(n-.5)*.022;
    if(pattern==='basketball')shade*=.91+Math.max(0,1-Math.hypot((u*58)%1-.5,(v*58)%1-.5)*2)*.16;
    if(pattern==='tennis')shade*=.93+(n-.5)*.11;
    const i=(y*size+x)*4;data[i]=clamp(Math.round(rgb.r*255*shade),0,255);data[i+1]=clamp(Math.round(rgb.g*255*shade),0,255);data[i+2]=clamp(Math.round(rgb.b*255*shade),0,255);data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;texture.anisotropy=4;texture.name=`field-${type}${pattern?'-'+pattern:''}`;return texture;
}

export function fieldSurfaceMaterialV11(def={}) {
  const type=def.material||({can:'aluminium',book:'paper'}[def.type])||'plastic',profile=FIELD_MATERIAL_PROFILES[type]||FIELD_MATERIAL_PROFILES.plastic;
  const color=def.color||profile.color,map=createFieldMaterialTexture(type,color,{pattern:def.surfacePattern});
  const m=new THREE.MeshStandardMaterial({color:'#ffffff',map,roughness:profile.roughness,metalness:profile.metalness,bumpMap:map,bumpScale:{wood:.0003,plastic:.00012,rubber:.0004,felt:.00065,aluminium:.00005,paper:.00008,clay:.00025,ceramic:.00004}[type]||.0001});
  m.name=`material-${type}`;m.userData.fieldMaterial=type;return m;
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
      for(const normal of [new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)]){const axis=Math.abs(normal.y)>.9?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0),u=axis.cross(normal).normalize(),v=normal.clone().cross(u);const points=Array.from({length:64},(_,i)=>u.clone().multiplyScalar(Math.cos(i/64*TAU)).addScaledVector(v,Math.sin(i/64*TAU)));group.add(seam(sphereSurface(points,r*1.001),r,r*.009,'#36414a'));}
      const points=Array.from({length:96},(_,i)=>{const t=i/96*TAU;return new THREE.Vector3(Math.cos(t),Math.sin(t),Math.sin(t*2)*.64).normalize();});group.add(seam(sphereSurface(points,r*1.001),r,r*.009,'#36414a'));
    }
  }
  group.position.y=r;return group;
}
