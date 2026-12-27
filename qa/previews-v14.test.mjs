import {assetInputSha256} from '../scripts/asset-input.mjs';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {ROBOT_PRESETS_V14,robotPresetConfig,robotPresetComponent,buildRobotPresetModel,chassisPresetId} from '../src/robot-presets-v14.js';
import {ROBOT_PRESET_SPRITES_V14,ROBOT_PRESET_SPRITE_GEOMETRY_V14} from '../src/robot-preset-sprites-v14.js';
import {createRobotPresetPreview} from '../src/robot-preset-preview-v14.js';
import {createComponentPreview,previewFramingRadius} from '../src/component-preview.js';
import {createConstructorUI} from '../src/constructor-ui.js';
import {getComponent,kitParts,getAssemblyIssues} from '../src/catalog.js';
import {FIELD_OBJECT_CATALOG} from '../src/field-catalog-v9.js';

const measurements={},checks=[],failures=[];
function checked(name,fn){test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,message:error.message});throw error;}});}
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);

checked('two ready cards represent complete compatible real assemblies, while chassis are single parts',()=>{
 assert.deepEqual(ROBOT_PRESETS_V14.map(p=>p.id),['user','round']);
 for(const preset of ROBOT_PRESETS_V14){
  const config=robotPresetConfig(preset.id);assert.deepEqual(config.parts,kitParts(preset.id));
  assert.equal(getAssemblyIssues(config).filter(i=>i.severity==='error').length,0);
  const model=buildRobotPresetModel(robotPresetComponent(preset.id));
  const expected=Object.entries(config.parts).filter(([,id])=>id);
  assert.equal(model.children.length,expected.length);
  for(const [slot]of expected)assert.ok(model.getObjectByName(slot),preset.id+' includes '+slot);
  for(const hidden of ['contact-shadow','estimated-centre-of-mass'])assert.equal(model.getObjectByName(hidden),undefined);
  const size=new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  assert.ok(size.y>.08&&size.y<.15);assert.ok(size.x>.14&&size.x<.18);
  assert.equal(getComponent(preset.chassis).category,'chassis');assert.equal(chassisPresetId(getComponent(preset.chassis)),preset.id);
  measurements[preset.id]={partCount:expected.length,dimensions:size.toArray()};
 }
 assert.equal(robotPresetConfig('unknown'),null);assert.equal(robotPresetComponent('unknown'),null);
});
checked('ready preset creation never shares mutable placements or part choices',()=>{
 const a=robotPresetConfig('user'),b=robotPresetConfig('user');a.parts.motorLeft=null;a.placements.sensor={x:.04};
 assert.equal(b.parts.motorLeft,'motor-tt');assert.deepEqual(b.placements,{});assert.equal(b.lineSensorCount,2);assert.equal(b.explode,0);
 assert.equal(robotPresetConfig('round').parts.wheelLeft,'wheel-n20-42');
});
checked('turntable provenance rejects a changed dependency even after a Studio version bump',()=>{
 const path='package-lock.json';
 const expected=JSON.parse(readFileSync('assets/previews/robot-presets-v14.json')).sourceSha256[path];
 const lock=JSON.parse(readFileSync(path));
 lock.packages['node_modules/three'].version='0.0.0-test';
 assert.notEqual(assetInputSha256(path,Buffer.from(JSON.stringify(lock,null,2)+'\n'),expected),expected);
});
checked('cached turntables are byte-identical to checked-in images rendered from the actual model sources',()=>{
 const proof=JSON.parse(readFileSync('assets/previews/robot-presets-v14.json','utf8'));
 assert.equal(proof.frameCount,24);assert.deepEqual(ROBOT_PRESET_SPRITE_GEOMETRY_V14,{count:24,width:160,height:108});
 for(const file of ['src/wheel-parts-v21.js','assets/wheel-v21/generated.js','src/encoder-pattern-v20.js','src/encoder-v19.js','qa/render-robot-presets-v14.mjs'])assert.ok(proof.sourceSha256[file],'Turntable provenance must include '+file);
 for(const id of ['user','round']){
  const bytes=readFileSync('assets/previews/robot-'+id+'-v14.webp');
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(Buffer.from(ROBOT_PRESET_SPRITES_V14[id].split(',')[1],'base64').equals(bytes),true);
  assert.equal(proof.models[id].bytes,bytes.length);assert.ok(bytes.length<60000);
 }
 for(const[path,digest]of Object.entries(proof.sourceSha256))assert.equal(assetInputSha256(path,readFileSync(path),digest),digest,path);
 measurements.atlasBytes=proof.models.user.bytes+proof.models.round.bytes;
});
checked('ball thumbnails give every ball enough area to recognize its texture and seam',()=>{
 const balls=FIELD_OBJECT_CATALOG.filter(p=>p.type==='ball');
 const fills=Object.fromEntries(balls.map(p=>{
  const frame=previewFramingRadius(p,p.radius*Math.sqrt(3),true),cameraDistance=frame/Math.sin(16*Math.PI/180)*1.06;
  return [p.id,p.radius/Math.sqrt(cameraDistance*cameraDistance-p.radius*p.radius)/Math.tan(16*Math.PI/180)];
 }));
 for(const [id,fill] of Object.entries(fills))assert.ok(fill>.42&&fill<.9,id+': '+fill);
 const ordered=balls.slice().sort((a,b)=>a.radius-b.radius);for(let i=1;i<ordered.length;i++)assert.ok(fills[ordered[i].id]>fills[ordered[i-1].id],ordered[i].id+' must be visibly larger');
 near(previewFramingRadius(balls[0],.043,false),.043);
 near(previewFramingRadius({type:'block'},.12,true),.12);
 measurements.ballFrameCoverage=fills;
});

function fakeDom(){
 const keys=['document','window','ResizeObserver','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame','matchMedia'],before=new Map(keys.map(k=>[k,{own:Object.hasOwn(globalThis,k),value:globalThis[k]}]));
 const frames=new Map(),intersections=[],resizes=[],events=new Map();let seq=0,putCount=0,reduced=false;
 class Node{
  constructor(){this.style={};this.dataset={};this.clientWidth=144;this.clientHeight=100;this.isConnected=true;this.children=[];this.attrs={};this.events=new Map();this.scrollTop=0;}
  setAttribute(k,v){this.attrs[k]=v;}
  appendChild(n){this.children.push(n);n.parent=this;return n;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.isConnected=false;}
  addEventListener(t,f){if(!this.events.has(t))this.events.set(t,new Set());this.events.get(t).add(f);}
  removeEventListener(t,f){this.events.get(t)?.delete(f);}
  getContext(){return{createImageData(w,h){return{width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},putImageData(){putCount++;}};}
  querySelector(){return null;}querySelectorAll(){return [];}scrollTo(){}
 }
 const doc={hidden:false,createElement:()=>new Node(),activeElement:null,addEventListener(t,f){if(!events.has(t))events.set(t,new Set());events.get(t).add(f);},removeEventListener(t,f){events.get(t)?.delete(f);}};
 Object.assign(globalThis,{document:doc,window:{devicePixelRatio:1},matchMedia:()=>({matches:reduced}),requestAnimationFrame:fn=>{const id=++seq;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:class{constructor(fn){this.fn=fn;resizes.push(this)}observe(){}disconnect(){this.disconnected=true;}},IntersectionObserver:class{constructor(fn){this.fn=fn;intersections.push(this)}observe(){}disconnect(){this.disconnected=true;}}});
 return{Node,doc,frames,intersections,resizes,events,get putCount(){return putCount},reduce(v){reduced=v;},visible(index,on){intersections[index].fn([{isIntersecting:on}]);},step(now=1e6){const work=[...frames.values()];frames.clear();for(const fn of work)fn(now);},emit(type){for(const fn of events.get(type)||[])fn();},restore(){for(const[k,v]of before){if(v.own)globalThis[k]=v.value;else delete globalThis[k];}}};
}
checked('only one visible hovered robot turntable animates; leaving, hiding and disposal cancel all work',()=>{
 const d=fakeDom();try{
  const aHost=new d.Node(),bHost=new d.Node(),a=createRobotPresetPreview(aHost,{component:robotPresetComponent('user')}),b=createRobotPresetPreview(bHost,{component:robotPresetComponent('round')});
  assert.equal(d.frames.size,0,'initial cards are static');
  a.setAutoRotate(true);assert.equal(d.frames.size,0,'offscreen hover cannot schedule');
  d.visible(0,true);assert.equal(d.frames.size,1);const initial=aHost.children[0].style.backgroundPosition;d.step();assert.notEqual(aHost.children[0].style.backgroundPosition,initial);
  d.visible(1,true);b.setAutoRotate(true);assert.equal(d.frames.size,1,'second hover cancels first');
  d.visible(1,false);assert.equal(d.frames.size,0);b.setActive(false);b.setActive(true);assert.equal(d.frames.size,0,'reactivation does not restart offscreen animation');
  d.visible(0,true);a.setAutoRotate(true);d.doc.hidden=true;d.emit('visibilitychange');assert.equal(d.frames.size,0);
  d.doc.hidden=false;d.reduce(true);a.setAutoRotate(true);assert.equal(d.frames.size,0,'reduced-motion preference');
  a.dispose();b.dispose();assert.equal(aHost.children.length,0);assert.equal(bHost.children.length,0);assert.equal(d.frames.size,0);assert.ok(d.intersections.every(o=>o.disconnected));
 }finally{d.restore();}
});
checked('real 3D card activation never overrides clipping or continuously resets and redraws the camera',()=>{
 const d=fakeDom();try{
  const host=new d.Node(),view=createComponentPreview(host,{component:{type:'ball',label:'Тест',radius:.02},mini:true,modelFactory:()=>new THREE.Mesh(new THREE.SphereGeometry(.02,12,8),new THREE.MeshStandardMaterial({color:'#ef9f61'}))});
  d.visible(0,false);assert.equal(d.frames.size,0);
  view.setActive(false);view.setActive(true);view.setActive(true);assert.equal(d.frames.size,0,'a nonzero DOM rectangle does not mean intersection');
  d.visible(0,true);d.step();const count=d.putCount;assert.ok(count>0);
  view.setActive(true);view.setActive(true);assert.equal(d.frames.size,0);assert.equal(d.putCount,count,'unchanged activation is a no-op');
  view.setAutoRotate(true);assert.equal(d.frames.size,1);d.visible(0,false);assert.equal(d.frames.size,0);
  view.dispose();assert.equal(d.frames.size,0);assert.equal(host.children.length,0);
 }finally{d.restore();}
});
checked('constructor exposes two ready robots ahead of separate chassis cards and selects through explicit kit actions',()=>{
 const d=fakeDom();try{
  const calls=[],state={tab:'robot',robot:robotPresetConfig('user')},sidebar=new d.Node(),host=new d.Node();
  const ui=createConstructorUI({getState:()=>state,onKit:id=>calls.push(['kit',id]),onInstall:(...a)=>calls.push(['part',...a])});
  ui.render(sidebar,host);
  const html=sidebar.innerHTML;assert.ok(html.indexOf('cu-ready-robots')<html.indexOf('cu-tabs'));
  assert.ok(html.includes('data-cu-robot-preview="user"'));assert.ok(html.includes('data-cu-robot-preview="round"'));
  assert.ok(html.includes('data-cu-component="chassis-user-platform-wide"'));assert.ok(html.includes('data-cu-component="chassis-round-160"'));
  for(const fn of d.events.get('click'))fn({target:{closest:()=>({dataset:{cuAction:'kit-round'}})}});
  assert.deepEqual(calls,[['kit','round']]);ui.disposeViews();
 }finally{d.restore();}
});
after(()=>{
 const sources=['src/constructor-ui.js','src/component-preview.js','src/constructor-v3.css','src/ui-kit.js','src/robot-presets-v14.js','src/robot-preset-preview-v14.js','src/robot-preset-sprites-v14.js','assets/previews/robot-presets-v14.json','assets/previews/robot-user-v14.webp','assets/previews/robot-round-v14.webp','qa/previews-v14.test.mjs'];
 writeFileSync('assets/validation/previews-v14.json',JSON.stringify({revision:14,passed:checks.length,failed:failures.length,checks,failures,measurements,physicalDeviceTest:false,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))},null,2)+'\n');
});
