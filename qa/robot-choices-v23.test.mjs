import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM,VirtualConsole} from 'jsdom';
import * as THREE from 'three';
import {createConstructorUI} from '../src/constructor-ui.js';
import {ROBOT_PRESETS_V14,robotPresetConfig} from '../src/robot-presets-v14.js';
import {MANIPULATOR_PRESETS,createManipulatorConfig,normalizeManipulator,createManipulatorModel,getManipulatorPose} from '../src/manipulator-v15.js';
import {MANIPULATOR_READY_PRESETS_V23,manipulatorSelectionPresetsV23,manipulatorCardsHTML} from '../src/manipulator-ui-v15.js';
import {manipulatorPresetComponentV23,buildManipulatorPresetModelV23,createManipulatorPresetPreviewV23} from '../src/manipulator-preset-preview-v23.js';
import {componentSolidBoundsV21} from '../src/component-preview.js';

const files=['src/constructor-ui.js','src/manipulator-ui-v15.js','src/manipulator-preset-preview-v23.js','src/robot-choices-v23.css','src/manipulator-v15.js','src/component-preview.js','src/canvas-renderer.js','src/robot-presets-v14.js','src/robot-preset-preview-v14.js','qa/robot-choices-v23.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[],measurements={models:{},raster:{}};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const expectedReady=['arm-articulated','arm-parallel'];
function disposeModel(group){const gs=new Set(),ms=new Set();group.traverse(n=>{if(n.geometry)gs.add(n.geometry);for(const m of [].concat(n.material||[]))ms.add(m);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}

/** DOM events, observer boundaries and a real software depth-buffer render.
 * CSS layout/physical phones remain separate browser acceptance checks. */
function harness({arm=null,hover=true,reduced=false}={}){
 const dom=new JSDOM('<aside id="sidebar"></aside><div id="details"></div><button id="outside">Outside</button>',{pretendToBeVisual:true,virtualConsole:new VirtualConsole()}),doc=dom.window.document;
 const keys=['document','window','ResizeObserver','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame','matchMedia'],before=new Map(keys.map(k=>[k,{own:Object.hasOwn(globalThis,k),value:globalThis[k]}]));
 const frames=new Map(),observers=[],resizers=[],contexts=new Map(),media=new Set();let seq=0,now=performance.now()+1000,hidden=false;
 Object.defineProperty(doc,'hidden',{get:()=>hidden});
 Object.defineProperties(dom.window.HTMLElement.prototype,{clientWidth:{get(){return this.id==='sidebar'?280:this.hasAttribute('data-cu-arm-preview')?126:144;}},clientHeight:{get(){return this.id==='sidebar'?700:this.hasAttribute('data-cu-arm-preview')?72:100;}}});
 dom.window.HTMLElement.prototype.scrollTo=function(options){this.scrollTop=options?.top||0;};
 dom.window.HTMLCanvasElement.prototype.getContext=function(kind){
  assert.equal(kind,'2d','miniatures must not allocate per-card WebGL contexts');
  if(!contexts.has(this))contexts.set(this,{calls:0,image:null,createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)};},putImageData(data){this.calls++;this.image={width:data.width,height:data.height,data:Uint8ClampedArray.from(data.data)};}});
  return contexts.get(this);
 };
 function matchMedia(query){const entry={query,listeners:new Set(),get matches(){return query.includes('prefers-reduced-motion')?query.includes('no-preference')?!reduced:reduced:query.includes('hover')?hover:false;},addEventListener(type,fn){if(type==='change')this.listeners.add(fn);},removeEventListener(type,fn){if(type==='change')this.listeners.delete(fn);}};media.add(entry);return entry;}
 Object.assign(globalThis,{document:doc,window:dom.window,matchMedia,requestAnimationFrame:fn=>{const id=++seq;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:class{constructor(fn){this.fn=fn;this.targets=new Set();resizers.push(this);}observe(target){this.targets.add(target);}disconnect(){this.disconnected=true;this.targets.clear();}},IntersectionObserver:class{constructor(fn,options){this.fn=fn;this.options=options;this.targets=new Set();observers.push(this);}observe(target){this.targets.add(target);}disconnect(){this.disconnected=true;this.targets.clear();}}});
 dom.window.matchMedia=matchMedia;
 const sidebar=doc.querySelector('#sidebar'),details=doc.querySelector('#details'),robot=robotPresetConfig('user'),calls=[];
 if(arm)robot.manipulator=createManipulatorConfig(arm);
 const state={tab:'robot',robot},ui=createConstructorUI({getState:()=>state,onKit:id=>calls.push(id)});ui.render(sidebar,details);
 return {dom,doc,sidebar,details,state,ui,calls,frames,observers,resizers,contexts,
  $(selector){return sidebar.querySelector(selector);},
  visibility(element,value){for(const observer of observers)if(observer.targets.has(element))observer.fn([{target:element,isIntersecting:value}]);},
  ready(){for(const element of sidebar.querySelectorAll('[data-cu-robot-preview],[data-cu-arm-preview]'))this.visibility(element,true);},
  step(count=1){const times=[];for(let i=0;i<count;i++){now+=100;const work=[...frames.values()];frames.clear();const start=performance.now();for(const fn of work)fn(now);times.push(performance.now()-start);}return times;},
  pointer(element,type='pointerenter',pointerType='mouse'){const event=new dom.window.Event(type,{bubbles:false});Object.defineProperty(event,'pointerType',{value:pointerType});element.dispatchEvent(event);},
  motion(value){reduced=value;for(const entry of media)for(const fn of entry.listeners)fn({matches:entry.matches});},
  hover(value){hover=value;},
  hidden(value){hidden=value;doc.dispatchEvent(new dom.window.Event('visibilitychange'));},
  listeners(){return [...media].reduce((n,m)=>n+m.listeners.size,0);},
  close(){ui.disposeViews();dom.window.close();for(const[k,v]of before){if(v.own)globalThis[k]=v.value;else delete globalThis[k];}}
 };
}

check('ready choices contain TT, N20 and exactly two standard arms while all legacy configurations still load',()=>{
 assert.deepEqual(ROBOT_PRESETS_V14.map(p=>p.id),['user','round']);
 assert.deepEqual(MANIPULATOR_READY_PRESETS_V23.map(p=>p.id),expectedReady);
 assert.deepEqual(manipulatorSelectionPresetsV23().map(p=>p.id),expectedReady);
 assert.equal(MANIPULATOR_PRESETS.length,3);
 for(const preset of MANIPULATOR_PRESETS){
  const arm=createManipulatorConfig(preset.id),robot={manipulator:JSON.parse(JSON.stringify(arm))},before=JSON.stringify(robot);
  assert.deepEqual(normalizeManipulator(robot.manipulator),arm);assert.equal(arm.profile,preset.profile);
  const selection=manipulatorSelectionPresetsV23(robot);assert.equal(selection.filter(p=>p.kind===arm.kind&&p.profile===arm.profile).length,1);
  assert.equal(selection.length,preset.profile==='standard'?2:3);
  const dom=new JSDOM(manipulatorCardsHTML(robot));
  assert.deepEqual([...dom.window.document.querySelectorAll('[data-cu-action]')].map(e=>e.dataset.cuAction),expectedReady.map(id=>'kit-'+id));
  assert.equal(dom.window.document.querySelectorAll('[aria-pressed=true]').length,preset.profile==='standard'?1:0);
  assert.equal(dom.window.document.querySelectorAll('[data-cu-arm-preview]').length,2);assert.equal(JSON.stringify(robot),before);dom.window.close();
 }
});

check('miniatures retain the real joints, gripper and dimensions of both standard manipulators',()=>{
 for(const id of expectedReady){
  const component=manipulatorPresetComponentV23(id),robot={manipulator:createManipulatorConfig(id)},preview=buildManipulatorPresetModelV23(component),actual=createManipulatorModel(robot,false,{decorative:false}).group;
  try{
   assert.equal(preview.userData.manipulator,true);assert.equal(preview.userData.manipulatorProfile,'standard');
   const parts=preview.children.filter(n=>n.userData.collisionId);assert.ok(parts.length>=10);assert.ok(preview.getObjectByName('arm-base'));assert.ok(preview.getObjectByName('arm-elbow'));
   const p=componentSolidBoundsV21(preview),a=componentSolidBoundsV21(actual);assert.deepEqual(p.min.toArray(),a.min.toArray());assert.deepEqual(p.max.toArray(),a.max.toArray());
   const tcp=getManipulatorPose(robot).tcp;assert.ok(p.clone().expandByScalar(.03).containsPoint(tcp),'actual gripper includes its tool working point');
   let meshes=0,triangles=0;preview.traverse(n=>{if(n.isMesh){meshes++;triangles+=(n.geometry.index?.count||n.geometry.attributes.position.count)/3;}});
   assert.ok(meshes>100&&triangles<20000,'bounded genuine mechanism geometry');
   measurements.models[id]={meshes,triangles,dimensionsMetres:p.getSize(new THREE.Vector3()).toArray()};
  }finally{disposeModel(preview);disposeModel(actual);}
 }
 assert.equal(manipulatorPresetComponentV23('absent'),null);assert.throws(()=>buildManipulatorPresetModelV23({id:'absent'}),/Неизвестная сборка/);
});

check('actual CPU-rendered arm frames change perspective on hover without any idle render loop',()=>{
 const h=harness();try{
  assert.equal(h.contexts.size,0,'offscreen catalog lazily creates no renderer');assert.equal(h.frames.size,0);
  for(const id of expectedReady){
   const host=h.$('[data-cu-arm-preview="'+id+'"]'),button=host.closest('button');h.visibility(host,true);h.step();
   const context=h.contexts.get(host.querySelector('canvas'));assert.ok(context.image);assert.equal(h.frames.size,0);
   const initial=context.image.data,initialHash=hash(initial),idle=context.calls;h.step(5);assert.equal(context.calls,idle);
   assert.ok(context.image.width*context.image.height<=80000);assert.equal(host.dataset.previewRenderer,'depth-buffer');
   h.pointer(button);const times=h.step(16),rotated=context.image.data;let changed=0;for(let i=0;i<initial.length;i+=4)if(initial[i]!==rotated[i]||initial[i+1]!==rotated[i+1]||initial[i+2]!==rotated[i+2])changed++;
   assert.notEqual(hash(rotated),initialHash);assert.ok(changed>500,'real depth-buffer projection changes substantially');assert.equal(h.frames.size,1);
   h.pointer(button,'pointerleave');h.step();const ended=context.calls;h.step(5);assert.equal(context.calls,ended);assert.equal(h.frames.size,0);
   measurements.raster[id]={width:context.image.width,height:context.image.height,changedPixels:changed,initialSha256:initialHash,rotatedSha256:hash(rotated),sampleFrames:times.length,meanFrameMs:times.reduce((a,b)=>a+b,0)/times.length,maxFrameMs:Math.max(...times)};
  }
 }finally{h.close();}
});

check('keyboard focus animates arms even without hover capability and each visible card yields to the next',()=>{
 const h=harness({hover:false});try{
  h.ready();h.step();const first=h.$('[data-cu-action="kit-arm-articulated"]'),second=h.$('[data-cu-action="kit-arm-parallel"]'),wheel=h.$('[data-cu-action="kit-user"]');
  h.pointer(first,'pointerenter','touch');h.step();assert.equal(h.frames.size,0,'touch does not start a hover loop');
  first.focus();h.step(2);assert.equal(h.frames.size,1);const firstContext=h.contexts.get(first.querySelector('canvas')),before=firstContext.calls;h.step();assert.ok(firstContext.calls>before);
  second.focus();h.step(2);const settled=firstContext.calls;h.step(3);assert.equal(firstContext.calls,settled);assert.equal(h.frames.size,1);
  wheel.focus();h.step(2);const armContext=h.contexts.get(second.querySelector('canvas')),armEnded=armContext.calls;h.step(3);assert.equal(armContext.calls,armEnded);assert.equal(h.frames.size,1,'only cached wheel animation remains');
  h.doc.querySelector('#outside').focus();h.step();assert.equal(h.frames.size,0);
 }finally{h.close();}
});

check('clipping, hidden documents, reduced motion and disposal suspend actual arm preview work',()=>{
 const h=harness();try{
  const host=h.$('[data-cu-arm-preview="arm-articulated"]'),button=host.closest('button');h.visibility(host,true);h.step();h.pointer(button);h.step();assert.equal(h.frames.size,1);
  h.visibility(host,false);assert.equal(h.frames.size,0);h.step(4);h.visibility(host,true);h.step();assert.equal(h.frames.size,0,'scrolling back does not restart hover');
  h.pointer(button);h.step();h.hidden(true);assert.equal(h.frames.size,0);h.step(4);h.hidden(false);h.step();
  h.motion(true);h.step();assert.equal(h.frames.size,0);h.pointer(button);h.step(2);assert.equal(h.frames.size,0);h.motion(false);h.pointer(button);h.step();assert.equal(h.frames.size,1);
  assert.equal(h.listeners(),1);h.ui.disposeViews();assert.equal(h.frames.size,0);assert.equal(h.listeners(),0);assert.ok(h.observers.every(o=>o.disconnected));assert.ok(h.resizers.every(o=>o.disconnected));
  h.pointer(button);button.dispatchEvent(new h.dom.window.FocusEvent('focusin'));h.step(2);assert.equal(h.frames.size,0);assert.equal(host.querySelector('canvas'),null);
 }finally{h.close();}
});

check('sidebar refresh reuses ready arm canvases and never changes a loaded legacy or custom robot',()=>{
 const h=harness({arm:'arm-articulated-long'});try{
  const before=JSON.stringify(h.state.robot);h.ready();h.step();const host=h.$('[data-cu-arm-preview="arm-articulated"]'),canvas=host.querySelector('canvas'),context=h.contexts.get(canvas),oldButton=host.closest('button');
  assert.equal(h.sidebar.querySelectorAll('.arm-ready-card').length,2);assert.equal(h.sidebar.querySelectorAll('.arm-ready-card[aria-pressed=true]').length,0);
  h.ui.render(h.sidebar,h.details);h.ready();h.step();assert.equal(h.$('[data-cu-arm-preview="arm-articulated"] canvas'),canvas);assert.equal(h.contexts.get(canvas),context);assert.equal(JSON.stringify(h.state.robot),before);
  h.pointer(oldButton);h.step();assert.equal(h.frames.size,0,'detached card listeners are removed');
  h.$('[data-cu-action="kit-arm-parallel"]').click();assert.deepEqual(h.calls,['arm-parallel']);
  h.state.robot={...robotPresetConfig('user'),builderMode:'custom',customParts:[]};const custom=JSON.stringify(h.state.robot);h.ui.render(h.sidebar,h.details);h.ready();h.step();assert.ok(h.$('.cu-custom-tools'));assert.equal(JSON.stringify(h.state.robot),custom);
  assert.equal(h.$('[data-cu-arm-preview="arm-articulated"] canvas'),canvas,'catalog changes keep unchanged ready model resources');
 }finally{h.close();}
});

check('standalone preview calls preserve reduced-motion preference and idempotent disposal',()=>{
 const h=harness({reduced:true});let preview;try{
  const host=h.doc.createElement('div');h.doc.body.appendChild(host);preview=createManipulatorPresetPreviewV23(host,{component:manipulatorPresetComponentV23('arm-parallel')});h.visibility(host,true);h.step();preview.setAutoRotate(true);h.step(3);assert.equal(h.frames.size,0);
  h.motion(false);preview.setAutoRotate(true);h.step();assert.equal(h.frames.size,1);preview.setActive(false);assert.equal(h.frames.size,0);preview.setActive(true);h.step();assert.equal(h.frames.size,0);
  preview.dispose();preview.dispose();preview.setAutoRotate(true);assert.equal(h.frames.size,0);assert.equal(host.childElementCount,0);
 }finally{preview?.dispose();h.close();}
});

after(()=>{
 const changed=files.filter(path=>sourceSha256[path]!==sha(path));
 writeFileSync(new URL('../assets/validation/robot-choices-v23.json',import.meta.url),JSON.stringify({revision:23,suite:'robot-choices-v23',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,sourceChangedDuringRun:changed,verification:'JSDOM UI events and actual CPU depth-buffer rasterization; no browser WebGL, physical phone or hardware test.',physicalDeviceTest:false},null,2)+'\n');
 assert.deepEqual(changed,[],'source files must remain unchanged during this focused run');
});
