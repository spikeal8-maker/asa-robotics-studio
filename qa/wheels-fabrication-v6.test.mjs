import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {WHEEL_FABRICATION_FILES} from '../src/wheel-fabrication-v6.js';

const checks=[],metrics={},dir=new URL('../assets/wheels-v6/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('validation.json',dir)));
const approx=(a,b,tol=1e-4)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const loaded=new Map();
function load(name){
 if(loaded.has(name))return loaded.get(name);
 const data=readFileSync(new URL(name,dir)),count=data.readUInt32LE(80);assert.equal(data.length,84+count*50,'binary STL byte count');
 const verts=[],faces=[],keys=new Map(),edges=new Map(),parent=[];let volume=0;
 const index=p=>{const key=p.join(',');if(!keys.has(key)){keys.set(key,verts.length);parent.push(verts.length);verts.push(p);}return keys.get(key);};
 const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const join=(a,b)=>{parent[find(a)]=find(b);};
 for(let n=0;n<count;n++){
  const points=[];for(let j=0;j<3;j++){const p=[];for(let k=0;k<3;k++)p.push(data.readFloatLE(84+n*50+12+j*12+k*4));points.push(p);}
  const [a,b,c]=points,ids=points.map(index);assert.equal(new Set(ids).size,3,'STL must not contain a collapsed triangle');faces.push(ids);
  const ab=new THREE.Vector3().subVectors(new THREE.Vector3(...b),new THREE.Vector3(...a)),ac=new THREE.Vector3().subVectors(new THREE.Vector3(...c),new THREE.Vector3(...a));assert.ok(ab.cross(ac).lengthSq()>1e-18,'STL triangle has positive area');
  volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
  for(let j=0;j<3;j++){const u=ids[j],v=ids[(j+1)%3],key=u<v?`${u}/${v}`:`${v}/${u}`,e=edges.get(key)||{count:0,winding:0};e.count++;e.winding+=u<v?1:-1;edges.set(key,e);join(u,v);}
 }
 for(const e of edges.values()){assert.equal(e.count,2,`${name}: every edge has exactly two faces`);assert.equal(e.winding,0,`${name}: paired edge orientations disagree`);}
 const bodies=new Set(verts.map((_,i)=>find(i))).size;assert.equal(bodies,1,`${name}: no disconnected overlapped render primitives`);assert.ok(volume>0);
 const min=[0,1,2].map(k=>Math.min(...verts.map(p=>p[k]))),max=[0,1,2].map(k=>Math.max(...verts.map(p=>p[k])));approx(min[2],0);
 const geometry=new STLLoader().parse(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.updateMatrixWorld(true);
 const result={data,mesh,vertices:verts.length,triangles:faces.length,edges:edges.size,bodies,volume,dimensions:max.map((x,i)=>x-min[i]),min,max};loaded.set(name,result);
 metrics[name]={triangles:result.triangles,vertices:result.vertices,edges:result.edges,connectedBodies:bodies,volumeMM3:volume,dimensionsMM:result.dimensions};return result;
}
const ray=(mesh,origin,dir)=>new THREE.Raycaster(new THREE.Vector3(...origin),new THREE.Vector3(...dir),0,1000).intersectObject(mesh,false);
const axialHit=(mesh,x,y)=>ray(mesh,[x,y,-20],[0,0,1]).length>0;
for(const[id,files]of Object.entries(WHEEL_FABRICATION_FILES)){
 assert.ok(['wheel-tt65','wheel-tt60'].includes(id));assert.equal(files.length,4);
 for(const file of files){
  assert.equal(file.mime,'model/stl');assert.ok(file.label&&file.description);const m=load(file.filename),unpacked=gunzipSync(Buffer.from(file.gzipBase64,'base64'));
  assert.deepEqual(unpacked,m.data,`${file.filename}: one-file HTML download differs from the on-disk STL`);assert.equal(createHash('sha256').update(unpacked).digest('hex'),file.sha256);
 }
 checks.push(`${id}: all four gzip downloads match independently parsed closed, correctly oriented, single-body STLs`);
}
for(const[prefix,diameter]of[['TT65',65],['TT60',59.8]]){
 for(const suffix of['whole-wheel','hub']){
  const {mesh}=load(`${prefix}-${suffix}.stl`);
  for(const p of[[0,0],[1.95,0],[-1.95,0],[0,2.75],[0,-2.75]])assert.equal(axialHit(mesh,...p),false,`${prefix} must have an open double-D socket at ${p}`);
  for(const p of[[2.05,0],[-2.05,0],[0,2.85],[0,-2.85]])assert.equal(axialHit(mesh,...p),true,`${prefix} socket wall must exist at ${p}`);
  assert.equal(axialHit(mesh,17*Math.cos(Math.PI/5),-17*Math.sin(Math.PI/5)),false,'large spoke window must stay open after union');
 }
 const whole=load(`${prefix}-whole-wheel.stl`);approx(whole.dimensions[0],diameter,.03);approx(whole.dimensions[1],diameter,.03);
 const tyreName=`${prefix}-TPU-tyre.stl`,hubName=`${prefix}-hub.stl`,tyre=load(tyreName),hub=load(hubName);
 const tyreZ=-manifest.files[tyreName].assemblyOffsetZMm,hubZ=-manifest.files[hubName].assemblyOffsetZMm;
 const inner=ray(tyre.mesh,[0,0,tyreZ],[1,0,0])[0].point.x,rim=ray(hub.mesh,[40,0,hubZ],[-1,0,0])[0].point.x;
 approx(rim-inner,prefix==='TT65'?.2:.3,.001);assert.ok(tyre.volume>1000);
 // This is the small radial stretch for an elastic tyre. The separate part
 // is intentionally not declared to be a rigid, clearance-fit annulus.
 metrics[tyreName].measuredRadialInterferenceMM=rim-inner;
 const assembly=manifest.assemblies[prefix==='TT65'?'wheel-tt65':'wheel-tt60'];
 approx(hub.volume+tyre.volume-whole.volume,assembly.intersectionHubTyreMm3,.003);
 assert.equal(assembly.printSocket.bossExtensionFromDisplayEntryMM,3);
 checks.push(`${prefix}: real double-D bore, open windows, intended diameter, united overlap and measured TPU tyre fit`);
}
{
 const thick=load('TT65-whole-wheel.stl').mesh,thin=load('TT60-whole-wheel.stl').mesh;
 assert.equal(axialHit(thick,17,0),true);assert.equal(axialHit(thin,17,0),false,'thin wheel has a genuine long slot through each narrow spoke');
 for(let i=0;i<4;i++){const a=(i+.5)*Math.PI/2;assert.equal(axialHit(thin,Math.sin(a)*6.6,-Math.cos(a)*6.6),false);}
 checks.push('thin TT60 has its own five slotted spokes and four hub holes, not a scaled TT65');
}
{
 const {mesh}=load('TT-shaft-fit-coupon.stl');
 assert.equal(axialHit(mesh,-20,8),false,'corner notch identifies the end with the smallest socket');
 assert.equal(axialHit(mesh,20,8),true,'opposite end remains a full corner');
 for(const[x,d,f]of[[-12,5.5,3.8],[0,5.6,4.0],[12,5.7,4.2]]){
  assert.equal(axialHit(mesh,x+f/2-.04,0),false);assert.equal(axialHit(mesh,x+f/2+.04,0),true);
  assert.equal(axialHit(mesh,x,d/2-.04),false);assert.equal(axialHit(mesh,x,d/2+.04),true);
 }
 checks.push('fit coupon contains three distinct real sockets: 5.5×3.8, 5.6×4.0 and 5.7×4.2 mm');
}
assert.equal(manifest.printedAndPhysicallyTested,false);
writeFileSync(new URL('qa-results.json',dir),JSON.stringify({passed:checks.length,checks,files:metrics,printedAndPhysicallyTested:false},null,2)+'\n');
console.log(JSON.stringify({passed:checks.length,checks,closedFiles:loaded.size}));
