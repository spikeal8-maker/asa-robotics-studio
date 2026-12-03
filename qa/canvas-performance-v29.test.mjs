import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {CanvasSceneRenderer as ReferenceRenderer} from './fixtures/render-v28/canvas-renderer.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {createView} from '../src/scene.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createRobotModel} from '../src/robot-model.js';
import {optimizeRobotViewV15} from '../src/render-detail-v15.js';
import {addModelEdges,updateModelEdges} from '../src/model-edges.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {resetSimulation} from '../src/physics.js';

const checks=[],measurements={};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifest=JSON.parse(readFileSync(new URL('./fixtures/render-v28/manifest.json',import.meta.url),'utf8'));
const sources=['src/canvas-renderer.js','src/scene.js','src/robot-model.js','src/robot-presets-v14.js','src/model-edges.js','src/render-detail-v15.js','src/field-catalog-v9.js','src/physics.js','src/catalog-visual-v20.js','qa/dom-harness-v16.mjs','qa/canvas-performance-v29.test.mjs','qa/fixtures/render-v28/canvas-renderer.js','qa/fixtures/render-v28/manifest.json'];
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const pair=(width=64,height=48)=>[ReferenceRenderer,CanvasSceneRenderer].map(Renderer=>{const r=new Renderer({maxPixels:width*height*4});r.setSize(width,height);return r;});
const same=(before,after,message)=>{assert.deepEqual(after.pixels,before.pixels,message+' RGBA');assert.deepEqual(after.depth,before.depth,message+' depth');};
const dispose=root=>root.traverse(node=>{node.geometry?.dispose();for(const material of [].concat(node.material||[])){material.map?.dispose();material.dispose();}});
function randomGenerator(seed=29){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};}
function initialize(r){r.pixels32.fill(r.pack(143,164,188));for(let i=0;i<r.depth.length;i++)r.depth[i]=(i%13===0?-.3:i%7===0?.1:Infinity);}
function line(values={}){return{x0:4.2,y0:3.1,z0:.3,x1:58.7,y1:40.8,z1:-.2,r:22,g:47,b:83,width:.9,opacity:.74,depthTest:true,tolerance:.0000004,bias:.0000006,depthPlane:null,...values};}

check('accepted v28 renderer oracle is the exact preserved Git source',()=>{
 const raw=readFileSync(new URL('./fixtures/render-v28/canvas-renderer.js',import.meta.url));
 assert.equal(manifest.commit,'bc944c4827e3ddc0b57444752cc4628d5f1a9dc2');assert.equal(manifest.sourcePath,'src/canvas-renderer.js');
 assert.equal(sha(raw),manifest.sha256);assert.equal(raw.length,manifest.bytes);
 assert.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),manifest.gitBlob);
});

check('seeded AA strokes preserve every RGBA/depth byte across clipping, occlusion, width and planar depth',()=>{
 const dom=fakeDom(),[before,current]=pair(),random=randomGenerator();let samples=0;
 try{
  for(let i=0;i<800;i++){
   const value=line({x0:(random()*3-1)*64,y0:(random()*3-1)*48,x1:(random()*3-1)*64,y1:(random()*3-1)*48,z0:random()*2-1,z1:random()*2-1,width:random()*5,opacity:random(),depthTest:i%4!==0,depthPlane:i%3===0?{dx:(random()-.5)*.03,dy:(random()-.5)*.03,offset:random()-.5}:null});
   initialize(before);initialize(current);before.rasterLine(value);current.rasterLine(value);same(before,current,'seeded line '+i);samples++;
  }measurements.exactLineCases=samples;
 }finally{before.dispose();current.dispose();dom.restore();}
});

check('zero-length, axis-aligned and distant clipped lines preserve endpoint coverage',()=>{
 const dom=fakeDom(),[before,current]=pair();
 try{
  const cases=[{x0:10,y0:10,x1:10,y1:10},{x0:0,y0:0,x1:63,y1:0},{x0:0,y0:0,x1:0,y1:47},{x0:-1e6,y0:24,x1:1e6,y1:24},{x0:32,y0:-1e6,x1:32,y1:1e6},{x0:-50,y0:-50,x1:-1,y1:-1},{x0:63,y0:47,x1:0,y1:0}];
  for(const options of cases)for(const width of [.1,.9,2,6]){initialize(before);initialize(current);const value=line({...options,width});before.rasterLine(value);current.rasterLine(value);same(before,current,JSON.stringify(options));}
  measurements.endpointCases=cases.length*4;
 }finally{before.dispose();current.dispose();dom.restore();}
});

check('work avoided is zero-coverage hypot work, while covered pixels retain the native computation',()=>{
 const dom=fakeDom(),[before,current]=pair(),original=Math.hypot,counts=[];
 try{
  for(const renderer of [before,current]){let calls=0;Math.hypot=(...args)=>{calls++;return original(...args);};initialize(renderer);renderer.rasterLine(line({depthTest:false}));counts.push(calls);}
  Math.hypot=original;same(before,current,'same covered AA pixels');assert.ok(counts[0]>500);assert.ok(counts[1]<counts[0]*.55,'skip only provably zero-coverage work');measurements.hypotCalls={before:counts[0],after:counts[1]};
 }finally{Math.hypot=original;before.dispose();current.dispose();dom.restore();}
});

check('opaque records are reused but deferred transparent and overlay faces remain independent',()=>{
 const dom=fakeDom(),[before,current]=pair(160,120),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(45,4/3,.01,20),identities=new Set();
 camera.position.set(1,1.2,2);camera.lookAt(0,0,0);
 const original=current.rasterTriangle;current.rasterTriangle=function(face){if(face.state.opacity===1&&face.state.depthTest)identities.add(face);return original.call(this,face);};
 try{
  for(let i=0;i<3;i++){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.4,.4,.4),new THREE.MeshStandardMaterial({color:['#ee9977','#aaccdd','#ddbb22'][i]}));mesh.position.x=(i-1)*.5;scene.add(mesh);}
  before.render(scene,camera);current.render(scene,camera);same(before,current,'opaque solids');assert.ok(current.info.render.triangles>10);assert.equal(identities.size,1,'only immediate opaque triangles share a record');
  for(const [x,opacity,depthTest] of [[-.25,.35,true],[.25,.65,true],[0,1,false]]){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.6,.5,.5),new THREE.MeshBasicMaterial({color:'#745ca7',transparent:opacity<1,opacity,depthTest}));mesh.position.set(x,.22,.35);scene.add(mesh);}
  before.render(scene,camera);current.render(scene,camera);same(before,current,'queued transparent and overlay solids');
  const queued=[...current.transparent,...current.overlay];assert.ok(current.transparent.length>4&&current.overlay.length>2);assert.equal(new Set(queued).size,queued.length);assert.ok(queued.every(face=>face!==current.opaqueTriangle));
  measurements.triangleRecords={opaqueTriangles:current.info.render.triangles-current.transparent.length-current.overlay.length,opaqueRecordCount:1,deferredCount:queued.length};
  current.dispose();assert.deepEqual(current.opaqueTriangle,{});assert.equal(current.transparent.length+current.overlay.length,0);
 }finally{current.rasterTriangle=original;before.dispose();current.dispose();dispose(scene);dom.restore();}
});

check('near clipping, texture alpha, mirrored transforms and a changed pose retain exact images',()=>{
 const dom=fakeDom(),[before,current]=pair(180,140),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(55,180/140,.1,10);
 const bytes=Uint8Array.from({length:8*8*4},(_,i)=>i%4===3?(i%16===3?0:180):(i*37)%256),texture=new THREE.DataTexture(bytes,8,8);texture.needsUpdate=true;texture.userData.fieldImage=true;
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,.7,.5),new THREE.MeshStandardMaterial({color:'#a9c7d8',map:texture,transparent:true,side:THREE.DoubleSide}));scene.add(mesh);
 const solid=new THREE.Mesh(new THREE.TorusGeometry(.23,.05,12,24),new THREE.MeshStandardMaterial({color:'#e4bb45'}));solid.position.set(.35,.25,-.2);scene.add(solid);addModelEdges(solid);
 try{
  for(let i=0;i<6;i++){
   camera.position.set(i===0?0:.45+i*.08,.2+i*.05,i===0?.2:1.6);camera.lookAt(0,.1,0);mesh.scale.x=i%2?-1:1;mesh.rotation.y=i*.31;solid.rotation.z=i*.22;updateModelEdges(solid,camera);
   before.render(scene,camera);current.render(scene,camera);same(before,current,'near/alpha/mirror pose '+i);
  }
  measurements.complexImageCases=6;
 }finally{before.dispose();current.dispose();dispose(scene);dom.restore();}
});

check('real stock TT and N20 geometry and contours keep every rendered pixel at two camera angles',()=>{
 const dom=fakeDom(),[before,current]=pair(220,180),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,220/180,.01,10),results=[];
 try{
  for(const id of ['user','round']){
   const robot=createRobotModel(robotPresetConfig(id),true);optimizeRobotViewV15(robot,{mini:true});addModelEdges(robot.group);scene.add(robot.group);
   for(const angle of [.45,1.9]){camera.position.set(Math.sin(angle)*.5,.29,Math.cos(angle)*.5);camera.lookAt(0,.075,0);updateModelEdges(robot.group,camera);before.render(scene,camera);current.render(scene,camera);same(before,current,id+' camera '+angle);results.push({id,angle,rgbaSha256:sha(current.pixels),triangles:current.info.render.triangles});}
   scene.remove(robot.group);dispose(robot.group);
  }measurements.stockModels=results;
 }finally{before.dispose();current.dispose();dom.restore();}
});

function stateFixture(){
 const robot=robotPresetConfig('user'),preset=createFieldPresetV9('empty',{robot,seed:1});
 const state={robot,field:preset.field,objects:preset.objects,lines:preset.lines,circuit:{powered:true,sensorConnected:true,lineSensorConnected:true,motorLeft:true,motorRight:true},view:{grid:true,trail:false},selected:null,sim:{}};resetSimulation(state);return state;
}
check('field main and program preview share pixel density at DPR 1/1.5/2, then respond to DPR-only resize',()=>{
 const dom=fakeDom(),original=CanvasSceneRenderer.prototype.render,records=[];let last;
 CanvasSceneRenderer.prototype.render=function(scene,camera){last=this;return original.call(this,scene,camera);};
 try{
  const state=stateFixture();
  for(const mini of [false,true])for(const dpr of [1,1.5,2]){
   window.devicePixelRatio=dpr;const host=new dom.Node();host.clientWidth=420;host.clientHeight=620;const view=createView(host,{kind:'field',mini,state});
   try{
    view.setCamera('top');dom.step();const first={mini,dpr,width:last.renderWidth,height:last.renderHeight,scale:last.scale};
    assert.equal(first.width,420*Math.min(dpr,1.5));assert.equal(first.height,620*Math.min(dpr,1.5));assert.ok(last.renderWidth*last.renderHeight<=900000);assert.equal(last.width,420);assert.equal(last.height,620);assert.ok(view.getRenderStats().triangles>0);
    window.devicePixelRatio=dpr===1?2:1;view.resize();dom.step();assert.equal(last.renderWidth,420*Math.min(window.devicePixelRatio,1.5));assert.equal(last.renderHeight,620*Math.min(window.devicePixelRatio,1.5));
    records.push({...first,resizedDpr:window.devicePixelRatio,resizedBuffer:[last.renderWidth,last.renderHeight]});
   }finally{view.dispose();}
  }measurements.fieldPixelDensity=records;
 }finally{CanvasSceneRenderer.prototype.render=original;dom.restore();}
});

check('higher quality hidden fields still render zero frames and release all own scheduled callbacks',()=>{
 const dom=fakeDom(),host=new dom.Node();host.clientWidth=420;host.clientHeight=620;window.devicePixelRatio=2;
 const view=createView(host,{kind:'field',mini:true,state:stateFixture()});
 try{
  dom.step();const visible=view.getRenderStats().frames;assert.ok(visible>0);view.setActive(false);view.resize();for(let i=0;i<12;i++)dom.step();assert.equal(view.getRenderStats().frames,visible);assert.equal(dom.frames.size,0);
  view.setActive(true);dom.step();assert.ok(view.getRenderStats().frames>visible);view.dispose();assert.equal(dom.frames.size,0);assert.equal(host.children.length,0);assert.ok(dom.resizes.every(observer=>observer.disconnected));assert.ok(dom.intersections.every(observer=>observer.disconnected));
 }finally{view.dispose();dom.restore();}
});

after(()=>{
 mkdirSync('assets/validation',{recursive:true});
 writeFileSync('assets/validation/canvas-performance-v29.json',JSON.stringify({revision:29,suite:'canvas-performance-v29',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,reference:manifest,sourceSha256:Object.fromEntries(sources.map(path=>[path,sha(readFileSync(path))])),scope:'Actual Canvas renderer and native createView with DOM/canvas presentation boundary. Exact RGBA/depth differential and deterministic work counts; not browser, GPU, physical-device FPS or timing acceptance.',physicalDeviceTest:false},null,2)+'\n');
});
