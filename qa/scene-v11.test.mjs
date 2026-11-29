import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {softSnapFieldPoint,fieldLineBounds,translatedFieldLine,rotatedFieldLine} from '../src/field-interaction-v10.js';
import {createFieldMaterialTexture,fieldSurfaceMaterialV11} from '../src/field-appearance-v11.js';
import {litTextureChannel} from '../src/canvas-renderer.js';
import {buildFieldObject,buildFieldAnnotation} from '../src/scene.js';

const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`),checks=[];
function test(name,fn){return nodeTest(name,async context=>{try{await fn(context);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{const sources=['src/scene.js','src/field-interaction-v10.js','src/field-appearance-v11.js','src/component-preview.js','src/canvas-renderer.js','qa/scene-v11.test.mjs'],report={revision:11,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,physicalDeviceTest:false,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/scene-v11.json',import.meta.url),JSON.stringify(report,null,2)+'\n');});

test('placement is free outside the 15 mm attraction neighbourhood',()=>{
 const point={x:.08137,z:-.06381},result=softSnapFieldPoint(point);near(result.x,point.x);near(result.z,point.z);assert.equal(result.snapped,false);
 // A coordinate near a grid line alone is not a two-dimensional intersection.
 const lineOnly=softSnapFieldPoint({x:.15,z:.07});near(lineOnly.x,.15);near(lineOnly.z,.07);assert.equal(lineOnly.snapped,false);
});
test('nearby grid intersections and cell centres attract; Alt and toggle release them',()=>{
 const center=softSnapFieldPoint({x:.309,z:-.006});near(center.x,.3);near(center.z,0);assert.equal(center.target,'cell-centre');
 const corner=softSnapFieldPoint({x:.156,z:.145});near(corner.x,.15);near(corner.z,.15);assert.equal(corner.target,'grid-intersection');
 for(const settings of [{enabled:false},{altKey:true}]){const result=softSnapFieldPoint({x:.156,z:.145},settings);near(result.x,.156);near(result.z,.145);assert.equal(result.snapped,false);}
});
test('edge attraction applies only where object footprints genuinely face each other',()=>{
 const edgeTargets=[{axis:'x',value:.4,min:-.1,max:.1}],nearby=softSnapFieldPoint({x:.391,z:.05},{edgeTargets});near(nearby.x,.4);near(nearby.z,.05);
 const away=softSnapFieldPoint({x:.391,z:.121},{edgeTargets});near(away.x,.391);near(away.z,.121);assert.equal(away.snapped,false);
});
test('whole stroke translation preserves every segment and the original source',()=>{
 const line={id:'stroke',points:[[-.2,.1],[-.03,-.04],[.2,-.1]],color:'#29343d',width:.02},before=JSON.stringify(line),moved=translatedFieldLine(line,.37,-.12);
 for(let i=0;i<line.points.length;i++){near(moved.points[i][0]-line.points[i][0],.37);near(moved.points[i][1]-line.points[i][1],-.12);}assert.equal(JSON.stringify(line),before);
 const rotated=rotatedFieldLine(line,Math.PI/2),bounds=fieldLineBounds(line),nextBounds=fieldLineBounds(rotated);near(bounds.x,nextBounds.x);near(bounds.z,nextBounds.z);
 const segment=pts=>Math.hypot(pts[1][0]-pts[0][0],pts[1][1]-pts[0][1]);near(segment(line.points),segment(rotated.points));
});
test('text labels have selectable dimensions and move without a physical collider',()=>{
 const text={id:'note',text:'СТАРТ',fontSize:.08,x:.4,z:-.2,color:'#29343d'},bounds=fieldLineBounds(text),mesh=buildFieldAnnotation(text);mesh.updateMatrixWorld(true);
 const visible=new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());near(visible.x,bounds.width);near(visible.z,bounds.height);assert.equal(mesh.children[0].userData.selection.kind,'line');assert.equal(mesh.children[0].name,'field-text');
 assert.deepEqual(translatedFieldLine(text,.1,.2),{x:.5,z:0});near(rotatedFieldLine(text,Math.PI/2).rotation,Math.PI/2);
});
test('each material has a real deterministic texture and a distinct surface pattern',()=>{
 const hashes=new Set();
 for(const type of ['wood','plastic','rubber','felt','aluminium','paper','clay','ceramic']){
   const texture=createFieldMaterialTexture(type,'#9ba9b4'),data=texture.image.data,values=new Set();for(let i=0;i<data.length;i+=4){values.add(data[i]);assert.equal(data[i+3],255);}assert.ok(values.size>=3,type+' varies across the surface');
   const hash=createHash('sha256').update(data).digest('hex');hashes.add(hash);assert.equal(hash,createHash('sha256').update(createFieldMaterialTexture(type,'#9ba9b4').image.data).digest('hex'));
   const mat=fieldSurfaceMaterialV11({material:type});assert.ok(mat.map?.isDataTexture);assert.equal(mat.bumpMap,mat.map);assert.ok(mat.bumpScale>0);
 }assert.equal(hashes.size,8);
});
test('arch is one continuous solid with a clear opening and exact overall dimensions',()=>{
 const model=buildFieldObject({id:'arch',type:'arch',width:.3,height:.2,depth:.12,material:'wood'});model.updateMatrixWorld(true);
 const body=model.getObjectByName('rigid-visual'),solids=[];body.traverse(n=>{if(n.isMesh)solids.push(n);});assert.equal(solids.length,1);assert.equal(solids[0].name,'continuous-arch');
 const size=new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());near(size.x,.3,1e-6);near(size.y,.2,1e-6);near(size.z,.12,1e-6);
 const cast=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,1),new THREE.Vector3(0,0,-1)).intersectObject(body,true);assert.equal(cast(0,.12).length,0);assert.ok(cast(0,.18).length>0);assert.ok(cast(.14,.1).length>0);
});
test('tennis ball has felt texture and one curved seam, basketball has actual groove geometry',()=>{
 const tennis=buildFieldObject({id:'tennis',type:'ball',variantId:'ball-tennis',radius:.0335,material:'felt',color:'#c3d443'}),basket=buildFieldObject({id:'basket',type:'ball',surfacePattern:'basketball',radius:.121,material:'rubber',color:'#ca743d'});
 let ts=0,bs=0;tennis.traverse(n=>{if(n.name==='ball-seam')ts++;});basket.traverse(n=>{if(n.name==='ball-seam')bs++;});assert.equal(ts,1);assert.equal(bs,3,'two great circles plus the bowed channel, without an extra equator');near(basket.getObjectByName('ball-seam').geometry.parameters.width,.121*.046);assert.equal(basket.getObjectByName('ball-seam').geometry.parameters.profile,'surface-channel');assert.equal(tennis.getObjectByName('tennis-surface').material.map.name,'field-felt');
});
test('football has the 12 pentagons and 20 hexagons of a sewn 32-panel ball',()=>{
 const model=buildFieldObject({id:'football',type:'ball',surfacePattern:'football',radius:.11,material:'rubber'}),mesh=model.getObjectByName('football-32-panels');assert.ok(mesh);assert.equal(mesh.geometry.groups.filter(g=>g.materialIndex===1).length,12);assert.equal(mesh.geometry.groups.filter(g=>g.materialIndex===0).length,20);
 const p=mesh.geometry.attributes.position;for(let i=0;i<p.count;i+=37)near(Math.hypot(p.getX(i),p.getY(i),p.getZ(i)),.11,1e-7);
 model.updateMatrixWorld(true);const hit=new THREE.Raycaster(new THREE.Vector3(0,.11,1),new THREE.Vector3(0,0,-1)).intersectObject(mesh,true);assert.ok(hit.length>0,'sphere faces point outward and can be selected');
});

test('software texture shading preserves visible dark-material detail in linear light',()=>{
 const shade=litTextureChannel(100,.5);assert.ok(shade>=70&&shade<=73,'half linear light remains approximately 71 display units, not 50');
 near(litTextureChannel(128,1),128,1.1);assert.equal(litTextureChannel(0,1),0);assert.equal(litTextureChannel(255,1.1),255);
 const a=litTextureChannel(83,.48),b=litTextureChannel(99,.48);assert.ok(b>a+8,'surface grain remains separated on a shaded face');
});
