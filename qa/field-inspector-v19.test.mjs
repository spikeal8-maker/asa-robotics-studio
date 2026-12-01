import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createFieldUI} from '../src/field-ui-v9.js';
import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';
import {FIELD_PRESETS,FIELD_LINE_COLORS,makeFieldObject,normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,rotateFieldObject,fieldQuaternion,getFieldObjectExtents,FIELD_MATERIAL_PROFILES} from '../src/field-properties-v10.js';
import {terrainSlopeDegrees} from '../src/field-geometry-v8.js';
import {checkpointInkAt,zoneInkEnabledV17} from '../src/field-zones-v17.js';
import {resetCourse,updateCourse} from '../src/field-runtime-v9.js';
import {createFieldDocument,parseFieldDocument,createFieldLibrary} from '../src/field-library-v12.js';
import {normalizeFieldImage,fieldImageUV} from '../src/field-image-v13.js';
import {patchFieldImage} from '../src/field-image-controls-v13.js';
import {isRobotPoseLockedV19} from '../src/field-lock-v19.js';
import {closeFieldInspectorPopupsV19} from '../src/field-inspector-v19.js';

const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const clone=value=>structuredClone(value);
const bottom=object=>{const extent=getFieldObjectExtents(object);return object.y+extent.halfHeight-extent.y;};
const comparePose=(a,b)=>{for(const key of ['x','y','z'])near(a[key]||0,b[key]||0);fieldQuaternion(a).forEach((value,index)=>near(value,fieldQuaternion(b)[index]));};
const checks=[];
const sources=['src/field-ui-v9.js','src/field-inspector-v19.js','src/field-inspector-v19.css','src/field-controls-v14.js','src/field-manager-ui-v12.js','src/field-image-controls-v13.js','src/field-properties-v10.js','src/field-geometry-v8.js','src/field-catalog-v9.js','src/field-zones-v17.js','src/field-runtime-v9.js','src/field-library-v12.js','src/field-image-v13.js','src/field-lock-v19.js','qa/field-inspector-v19.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)]));
function test(name,fn){return nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{
 const staleSources=sources.filter(path=>sourceSha256[path]!==sha(path)),passed=checks.filter(check=>check.passed).length;
 writeFileSync(new URL('../assets/validation/field-inspector-v19.json',import.meta.url),JSON.stringify({revision:19,suite:'field-inspector',passed,failed:checks.length-passed,checks,sourceSha256,staleSources,scope:'Actual field UI DOM events with production geometry, material, zone ink, course trigger, image transform and portable field schema. Pointer scrub/dial transactions, keyboard selection, cancellation and actual gallery metadata. Application callbacks are a state/history boundary; main.js integration and browser layout are separate checks.',browserLayoutTest:false,physicalDeviceTest:false},null,2)+'\n');
 assert.deepEqual(staleSources,[],'Tested sources must remain unchanged during the run');
});

// The DOM is real jsdom. Callbacks are the application boundary: the production
// geometry/material patcher, normalizer, image transform and field schema run.
// Undo records are inspected as model snapshots, not as emitted button strings.
function fixture({objects=[],lines=[],robotEditLocked=true,reentrantEnd=false}={}){
 const dom=new JSDOM('<div id="app"><aside id="sidebar"></aside><main id="field"></main></div>',{pretendToBeVisual:true,url:'https://studio.invalid/'}),doc=dom.window.document;
 const globals=['window','document','localStorage','matchMedia','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'],previous=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 Object.assign(globalThis,{window:dom.window,document:doc,localStorage:dom.window.localStorage,matchMedia:()=>({matches:false}),IntersectionObserver:class{observe(){}disconnect(){}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 const state={...createFieldPresetV9('empty'),objects:clone(objects),lines:clone(lines),robot:{parts:{},mass:1},sim:{x:0,z:0,yaw:0,time:0,running:false},view:{grid:true,checkpoints:true,checkpointNumbers:true},tool:'select'};
 state.field.robotEditLocked=robotEditLocked;const history=[],calls=[];let ui;
 const record=()=>{history.push(clone({objects:state.objects,lines:state.lines,field:state.field,view:state.view,sim:state.sim}));state.sim.running=false;};
 const refresh=options=>{if(options.refreshPanel!==false)ui?.refreshPanel();};
 ui=createFieldUI({getState:()=>state,getFieldSummary:()=>({name:'Рабочее поле',dimensions:state.field.width+' × '+state.field.depth+' м',dirty:true}),onBeginObjectEdit:record,onBeginLineEdit:record,onBeginRobotPose:record,
  onEndObjectEdit:()=>{if(reentrantEnd)ui.render(doc.querySelector('#sidebar'),doc.querySelector('#field'));},onEndLineEdit:()=>{if(reentrantEnd)ui.render(doc.querySelector('#sidebar'),doc.querySelector('#field'));},
  onEditObject:(id,patch,options={})=>{if(options.record!==false)record();const index=state.objects.findIndex(object=>object.id===id);assert.ok(index>=0);state.objects[index]=normalizeFieldObject(applyFieldPropertyPatch(state.objects[index],patch,{snap:false}),id,state.field);refresh(options);},
  onLineEdit:(id,key,value,options={})=>{if(options.record!==false)record();const line=state.lines.find(item=>item.id===id);if(key==='lineColor')line.color=value;else if(key==='lineWidth')line.width=Math.max(5,Math.min(80,Number(value)))/1000;else if(key==='fontSize')line.fontSize=Number(value)/100;else if(key==='textRotation')line.rotation=Number(value)*Math.PI/180;refresh(options);},
  onRobotPose:(patch,options={})=>{if(isRobotPoseLockedV19(state))return;if(options.record!==false)record();Object.assign(state.sim,patch);refresh(options);},
  onRobotStart:()=>{calls.push('robot-start');},
  onFieldSetting:(key,value)=>{record();if(['grid','checkpoints','checkpointNumbers','rays','lineSensors','trail','sound','finishEffects'].includes(key))state.view[key]=value;else if(key==='lineWidth')state.field.lineWidth=Number(value)/1000;else state.field[key]=value;ui.refreshSidebar();ui.refreshPanel();},
  onFieldImageAction:action=>calls.push('image-'+action),
  onFieldImageChange:(key,value)=>{record();state.field.image=patchFieldImage(state.field.image,key,value,state.field);ui.refreshSidebar();},
  onTool:tool=>{state.tool=tool;ui.refreshSidebar();},
 });
 ui.render(doc.querySelector('#sidebar'),doc.querySelector('#field'));
 const pointer=(target,type,x,y=60,extra={})=>{const event=new dom.window.MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y,...extra});Object.defineProperties(event,{pointerId:{value:17},isPrimary:{value:true}});target.dispatchEvent(event);};
 const change=(selector,value)=>{const input=doc.querySelector(selector);assert.ok(input,selector);input.focus();if(input.type==='checkbox')input.checked=!!value;else input.value=String(value);input.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
 return{dom,doc,state,history,calls,ui,pointer,change,object:id=>state.objects.find(object=>object.id===id),select:id=>ui.select({kind:'object',id}),close(){closeFieldInspectorPopupsV19();ui.disposeViews();dom.window.close();for(const[key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}};
}

test('terminal cards show the final 30 cm default and exact custom zone sizes survive export',()=>{
 const f=fixture({objects:[makeFieldObject('zone-start','start'),makeFieldObject('zone-finish','finish')]});
 try{
  for(const id of ['start','finish']){f.select(id);const size=f.doc.querySelector('[data-fu-property="zoneDiameter"]');assert.equal(Number(size.value),30);near(f.object(id).width,.3);near(f.object(id).depth,.3);}
  f.select('start');f.change('[data-fu-property="zoneDiameter"]',42);near(f.object('start').width,.42);near(f.object('start').depth,.42);
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));near(reopened.objects.find(object=>object.id==='start').width,.42);near(reopened.objects.find(object=>object.id==='finish').width,.3);
 }finally{f.close();}
});

test('a zone optical checkbox changes real rim reflectance independently of hidden-course triggers',()=>{
 const f=fixture({objects:[makeFieldObject('zone-start','start',{z:.5}),makeFieldObject('zone-checkpoint','checkpoint',{z:0}),makeFieldObject('zone-finish','finish',{z:-.5})]});
 try{
  f.select('checkpoint');assert.equal(f.doc.querySelector('[data-fu-property="inkEnabled"]').checked,false);
  const x=f.object('checkpoint').width/2-.0005;assert.equal(checkpointInkAt(f.state.field,f.state.objects,x,0),null);
  f.change('[data-fu-property="inkEnabled"]',true);assert.equal(zoneInkEnabledV17(f.object('checkpoint')),true);assert.ok(Number.isFinite(checkpointInkAt(f.state.field,f.state.objects,x,0)));
  f.ui.setMode('settings');f.change('[data-fu-setting="checkpoints"]',false);assert.equal(f.state.view.checkpoints,false);assert.ok(Number.isFinite(checkpointInkAt(f.state.field,f.state.objects,x,0)));
  f.select('checkpoint');f.change('[data-fu-property="inkEnabled"]',false);assert.equal(checkpointInkAt(f.state.field,f.state.objects,x,0),null);
  f.state.sim.z=1;resetCourse(f.state);updateCourse(f.state,{x:0,z:1},{x:0,z:-1},1);assert.equal(f.state.sim.course.finished,true);assert.deepEqual(f.state.sim.course.passed,['checkpoint']);
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));assert.equal(reopened.objects.find(object=>object.id==='checkpoint').inkEnabled,false);assert.equal(reopened.view.checkpoints,false);
 }finally{f.close();}
});

test('whole colour selectors display samples and labels with keyboard selection',()=>{
 const f=fixture({lines:[{id:'line',points:[[0,0],[.1,.1]],width:.02,color:'#252d3d'}]});
 try{
  f.ui.select({kind:'line',id:'line'});const trigger=f.doc.querySelector('[data-fu-palette]');assert.ok(trigger.querySelector('[data-fu-selected-label]')?.textContent.trim());assert.equal(trigger.getAttribute('aria-haspopup'),'dialog');assert.equal(f.doc.querySelector('select[data-fu-property="lineColor"]').tabIndex,-1);trigger.querySelector('[data-fu-selected-label]').click();let popup=f.doc.querySelector('.fu-palette-popup');assert.ok(popup);assert.equal(popup.querySelectorAll('[role="option"] i').length,FIELD_LINE_COLORS.length);
  const selected=f.doc.activeElement;selected.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));assert.notEqual(f.doc.activeElement,selected);
  const choice=popup.querySelectorAll('[data-fu-choice]')[2],value=choice.dataset.fuChoice;choice.click();assert.equal(f.doc.querySelector('.fu-palette-popup'),null);assert.equal(f.state.lines[0].color,value);assert.equal(f.doc.querySelector('select[data-fu-property="lineColor"]').value,value);
  f.ui.setMode('tracks');f.change('[data-fu-setting="lineColor"]','#ffffff');assert.equal(f.state.field.lineColor,'#ffffff');assert.equal(f.doc.querySelector('[data-fu-setting="lineColor"]').closest('.fu-color-input').style.getPropertyValue('--selected-ink'),'#ffffff');
  f.state.tool='draw';f.ui.refreshSidebar();assert.ok(f.doc.querySelector('.fu-track-tools-v22 [data-fu-palette]'));assert.equal(f.doc.querySelector('.fu-drawing-panel'),null);f.ui.setMode('objects');assert.ok(f.doc.querySelector('.fu-drawing-panel [data-fu-palette]'));
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));assert.equal(reopened.lines[0].color,value);assert.equal(reopened.field.lineColor,'#ffffff');
 }finally{f.close();}
});

test('material swatches change the model and expose real hollow-wall mass controls',()=>{
 const f=fixture({objects:[makeFieldObject('block-wood','block',{width:.5,depth:.4,height:.3})]});
 try{
  f.select('block');f.doc.querySelector('.fu-material-cell [data-fu-palette]').click();const pvc=f.doc.querySelector('[data-fu-choice="pvc"]');assert.ok(pvc);assert.equal(pvc.querySelector('i').style.getPropertyValue('--swatch'),FIELD_MATERIAL_PROFILES.pvc.color);pvc.click();
  assert.equal(f.object('block').material,'pvc');assert.equal(f.object('block').color,FIELD_MATERIAL_PROFILES.pvc.color);
  f.doc.querySelector('[data-fu-action="expand"]').click();assert.ok(f.doc.querySelector('[data-fu-property="shellThickness"]'));const previousMass=f.object('block').mass;
  f.change('[data-fu-property="shellThickness"]',6);near(f.object('block').shellThickness,.006);assert.ok(f.object('block').mass>previousMass);
  f.change('[data-fu-property="material"]','wood');assert.equal(f.doc.querySelector('[data-fu-property="shellThickness"]'),null);
  f.change('[data-fu-property="material"]','paper');assert.ok(f.doc.querySelector('[data-fu-property="shellThickness"]'));assert.equal(f.doc.querySelector('.fu-material-cell select').value,'paper');
 }finally{f.close();}
});

test('numeric drag updates real ramp geometry and slope live while recording only one undo snapshot',()=>{
 const f=fixture({objects:[makeFieldObject('ramp-30','ramp')]});
 try{
  f.select('ramp');const original=clone(f.object('ramp')),input=f.doc.querySelector('[data-fu-property="height"]'),handle=input.parentElement.querySelector('[data-fu-number-scrub]');assert.ok(handle);
  f.pointer(handle,'pointerdown',100);f.pointer(f.doc,'pointermove',140);assert.equal(f.history.length,1);near(f.object('ramp').height,original.height+.05);assert.equal(Number.parseFloat(f.doc.querySelector('[data-fu-slope]').textContent),Number(terrainSlopeDegrees(f.object('ramp')).toFixed(2)));
  f.pointer(f.doc,'pointermove',180);near(f.object('ramp').height,original.height+.1);assert.equal(f.history.length,1);assert.equal(f.doc.activeElement,input);f.pointer(f.doc,'pointerup',180);
  near(f.history[0].objects[0].height,original.height);near(f.object('ramp').height,original.height+.1);near(bottom(f.object('ramp')),bottom(original));
  f.change('[data-fu-property="depth"]',175.25);near(f.object('ramp').depth,1.7525);assert.equal(f.history.length,2);assert.equal(Number.parseFloat(f.doc.querySelector('[data-fu-slope]').textContent),Number(terrainSlopeDegrees(f.object('ramp')).toFixed(2)));
  f.change('[data-fu-property="depth"]','');near(f.object('ramp').depth,1.7525);assert.equal(f.history.length,2);
 }finally{f.close();}
});

test('cancelled scrub restores the actual model; modifier precision, bounds and click-only actions are stable',()=>{
 const f=fixture({objects:[makeFieldObject('ramp-30','ramp')]});
 try{
  f.select('ramp');let input=f.doc.querySelector('[data-fu-property="height"]'),handle=input.parentElement.querySelector('[data-fu-number-scrub]');const original=clone(f.object('ramp'));
  f.pointer(handle,'pointerdown',50);f.pointer(f.doc,'pointermove',52);f.pointer(f.doc,'pointerup',52);assert.equal(f.history.length,0);
  f.pointer(handle,'pointerdown',50);f.pointer(f.doc,'pointermove',90,60,{shiftKey:true});near(f.object('ramp').height,original.height+.005);f.pointer(f.doc,'pointercancel',90);near(f.object('ramp').height,original.height);comparePose(f.object('ramp'),original);
  input=f.doc.querySelector('[data-fu-property="height"]');handle=input.parentElement.querySelector('[data-fu-number-scrub]');f.pointer(handle,'pointerdown',50);f.pointer(f.doc,'pointermove',100000);near(f.object('ramp').height,3);f.pointer(f.doc,'pointerup',100000);assert.equal(f.history.length,2);
 }finally{f.close();}
});

test('text and stroke numeric scrub commits model units without duplicate checkpoints',()=>{
 const f=fixture({lines:[{id:'line',points:[[0,0],[.1,.1]],width:.02,color:'#252d3d'},{id:'text',text:'Старт',x:0,z:0,fontSize:.08,rotation:0,color:'#252d3d'}]});
 try{
  f.ui.select({kind:'line',id:'line'});let handle=f.doc.querySelector('[data-fu-property="lineWidth"]').parentElement.querySelector('[data-fu-number-scrub]');f.pointer(handle,'pointerdown',100);f.pointer(f.doc,'pointermove',140);f.pointer(f.doc,'pointerup',140);near(f.state.lines[0].width,.03);assert.equal(f.history.length,1);
  f.ui.select({kind:'line',id:'text'});handle=f.doc.querySelector('[data-fu-property="fontSize"]').parentElement.querySelector('[data-fu-number-scrub]');f.pointer(handle,'pointerdown',100);f.pointer(f.doc,'pointermove',120);near(f.state.lines[1].fontSize,.13);f.doc.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));near(f.state.lines[1].fontSize,.08);assert.equal(f.history.length,2);
 }finally{f.close();}
});

for(const action of ['refresh','select'])test('interrupted scrub cleanup is reentrant-safe during '+action+' and installs one new transaction listener',()=>{
 const f=fixture({objects:[makeFieldObject('ramp-30','ramp'),makeFieldObject('block-wood','block')],reentrantEnd:true});
 try{
  f.select('ramp');const rampHeight=f.object('ramp').height;let handle=f.doc.querySelector('[data-fu-property="height"]').parentElement.querySelector('[data-fu-number-scrub]');
  f.pointer(handle,'pointerdown',100);f.pointer(f.doc,'pointermove',140);near(f.object('ramp').height,rampHeight+.05);
  if(action==='refresh')f.ui.refreshPanel();else f.select('block');
  near(f.object('ramp').height,rampHeight);assert.equal(f.history.length,1);const id=action==='refresh'?'ramp':'block',initial=f.object(id).height;
  handle=f.doc.querySelector('[data-fu-property="height"]').parentElement.querySelector('[data-fu-number-scrub]');f.pointer(handle,'pointerdown',100);f.pointer(f.doc,'pointermove',140);f.pointer(f.doc,'pointerup',140);
  assert.equal(f.history.length,2,'the replacement control starts exactly one transaction');near(f.object(id).height,initial+.05);near(f.history[1].objects.find(object=>object.id===id).height,initial);
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));near(reopened.objects.find(object=>object.id===id).height,initial+.05);
 }finally{f.close();}
});

test('arbitrary typed rotation composes with legacy 90 degrees and keeps physical contact',()=>{
 const f=fixture({objects:[makeFieldObject('block-wood','block',{y:.2})]});
 try{
  f.select('block');f.doc.querySelector('[data-fu-action="expand"]').click();let original=clone(f.object('block'));
  f.change('[data-fu-rotation-axis]','x');let input=f.doc.querySelector('[data-fu-rotation-angle]');input.value='37.5';input.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  comparePose(f.object('block'),rotateFieldObject(original,'x',37.5));near(bottom(f.object('block')),bottom(original));assert.equal(f.history.length,1);
  original=clone(f.object('block'));f.doc.querySelector('[data-fu-action="rotate-z"]').click();comparePose(f.object('block'),rotateFieldObject(original,'z',90));assert.equal(f.history.length,2);
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));comparePose(reopened.objects[0],f.object('block'));
 }finally{f.close();}
});

test('the circular dial previews from the original pose, supports keyboard and cancels without accumulated error',()=>{
 const f=fixture({objects:[makeFieldObject('block-wood','block',{y:.1})]});
 try{
  f.select('block');const original=clone(f.object('block'));f.doc.querySelector('[data-fu-action="rotation-dial"]').click();const dial=f.doc.querySelector('[data-rotation-dial]');dial.getBoundingClientRect=()=>({left:10,top:10,width:200,height:200});
  f.pointer(dial,'pointerdown',110,25);f.pointer(f.doc,'pointermove',195,110);comparePose(f.object('block'),rotateFieldObject(original,'y',90));f.pointer(f.doc,'pointermove',110,195);comparePose(f.object('block'),rotateFieldObject(original,'y',180));f.pointer(f.doc,'pointermove',25,110);comparePose(f.object('block'),rotateFieldObject(original,'y',270));f.pointer(f.doc,'pointerup',25,110);
  assert.equal(f.history.length,1);dial.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,bubbles:true,cancelable:true}));comparePose(f.object('block'),rotateFieldObject(original,'y',255));
  const input=f.doc.querySelector('[data-rotation-value]');input.value='22.25';input.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));comparePose(f.object('block'),rotateFieldObject(original,'y',22.25));assert.equal(f.history.length,1);
  f.doc.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(f.doc.querySelector('[data-rotation-dial]'),null);comparePose(f.object('block'),original);assert.equal(f.doc.activeElement.dataset.fuAction,'rotation-dial');
 }finally{f.close();}
});

test('dial apply preserves a chosen axis and zone exact rotation remains editable and serializable',()=>{
 const f=fixture({objects:[makeFieldObject('block-wood','block'),makeFieldObject('zone-start','start')]});
 try{
  f.select('block');const original=clone(f.object('block'));f.doc.querySelector('[data-fu-action="rotation-dial"]').click();f.change('[data-rotation-axis]','z');const input=f.doc.querySelector('[data-rotation-value]');input.value='-18.75';input.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));f.doc.querySelector('[data-rotation-apply]').click();comparePose(f.object('block'),rotateFieldObject(original,'z',-18.75));assert.equal(f.history.length,1);
  f.select('start');f.doc.querySelector('[data-fu-action="expand"]').click();f.doc.querySelector('[data-fu-rotation-angle]').value='33.5';f.doc.querySelector('[data-fu-action="rotation-apply"]').click();near(f.object('start').rotation,33.5*Math.PI/180);
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));near(reopened.objects.find(object=>object.id==='start').rotation,33.5*Math.PI/180);
 }finally{f.close();}
});

test('robot protection updates live: stopped and paused controls edit, running controls reject changes',()=>{
 const f=fixture();
 try{
  f.ui.select({kind:'robot',id:'robot'});assert.equal(f.doc.querySelector('[data-fu-robot="x"]').disabled,false);f.change('[data-fu-robot="x"]',25);near(f.state.sim.x,.25);
  f.state.sim.running=true;f.ui.updateRuntime();assert.equal(f.doc.querySelector('[data-fu-robot="x"]').disabled,true);assert.equal(f.doc.querySelector('[data-fu-action="robot-start"]').disabled,true);const count=f.history.length;f.change('[data-fu-robot="x"]',50);near(f.state.sim.x,.25);assert.equal(f.history.length,count);
  f.state.sim.running=false;f.state.sim.paused=true;f.ui.updateRuntime();assert.equal(f.doc.querySelector('[data-fu-robot="x"]').disabled,false);f.change('[data-fu-robot="x"]',40);near(f.state.sim.x,.4);f.doc.querySelector('[data-fu-action="robot-start"]').click();assert.ok(f.calls.includes('robot-start'));
  const handle=f.doc.querySelector('[data-fu-robot="yaw"]').parentElement.querySelector('[data-fu-number-scrub]');f.pointer(handle,'pointerdown',100);f.pointer(f.doc,'pointermove',140);f.pointer(f.doc,'pointerup',140);near(f.state.sim.yaw,10*Math.PI/180);
 }finally{f.close();}
});

test('the final Tracks image card opens its object inspector and independent dimensions, translation and rotation survive reopening',()=>{
 const f=fixture();
 try{
  f.ui.setMode('tracks');const imageCard=()=>f.doc.querySelector('.fu-card-grid > .fu-image-card-v23'),upload=imageCard();assert.ok(upload);assert.equal(upload.dataset.fuAction,'image-upload');assert.equal(upload.parentElement.lastElementChild,upload);assert.equal(upload.previousElementSibling.dataset.fuVariant,'zone-finish');assert.equal(f.doc.querySelector('.fu-image-dock-v22'),null);
  upload.click();assert.deepEqual(f.calls,['image-upload']);assert.equal(f.doc.querySelector('.fu-sidebar').dataset.fuMode,'tracks');assert.equal(f.doc.querySelector('[data-fu-action="image-settings"]'),null);
  const png=readFileSync(new URL('../assets/reference-fields-v13/short-track-reference.png',import.meta.url)),pixelWidth=png.readUInt32BE(16),pixelHeight=png.readUInt32BE(20);
  f.state.field.image=normalizeFieldImage({version:1,name:'Трасса',dataUrl:'data:image/png;base64,'+png.toString('base64'),pixelWidth,pixelHeight,width:2,depth:2*pixelHeight/pixelWidth,x:0,z:0,rotation:0,opacity:1,sensors:true});f.ui.refreshSidebar();assert.equal(f.doc.querySelector('[data-fu-image="width"]'),null);
  const preview=imageCard();assert.equal(preview.dataset.fuAction,'image-select');assert.equal(preview.parentElement.lastElementChild,preview);assert.equal(preview.querySelector('img').getAttribute('src'),f.state.field.image.dataUrl);preview.click();assert.equal(f.calls.at(-1),'image-select');assert.ok(f.doc.querySelector('#field .fu-detail-panel.is-image'));assert.equal(f.doc.querySelector('#sidebar [data-fu-image]'),null);assert.equal(f.doc.querySelector('[data-fu-image="x"]'),null);
  f.doc.querySelector('.fu-detail-panel [data-fu-action="image-more"]').click();assert.equal(f.doc.querySelector('.fu-sidebar').dataset.fuMode,'tracks');assert.ok(f.doc.querySelector('.fu-detail-panel [data-fu-image="x"]'));
  const initialDepth=f.state.field.image.depth;f.doc.querySelector('.fu-card-grid').scrollTop=180;f.change('[data-fu-image="width"]',1.2);assert.equal(f.doc.querySelector('.fu-card-grid').scrollTop,180);near(f.state.field.image.width,1.2);near(f.state.field.image.depth,initialDepth);
  f.change('[data-fu-image="depth"]',.65);near(f.state.field.image.width,1.2);near(f.state.field.image.depth,.65);f.change('[data-fu-image="x"]',18.5);f.change('[data-fu-image="z"]',-12);f.change('[data-fu-image="rotation"]',17.5);
  near(f.state.field.image.x,.185);near(f.state.field.image.z,-.12);near(f.state.field.image.rotation,17.5*Math.PI/180);assert.equal(f.state.field.image.projection,'surface');assert.equal(f.history.length,5);const uv=fieldImageUV(f.state.field.image,.185,-.12);near(uv.u,.5);near(uv.v,.5);
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));assert.deepEqual(reopened.field.image,f.state.field.image);
  f.doc.querySelector('.fu-detail-panel [data-fu-action="close"]').click();assert.equal(f.doc.querySelector('.fu-detail-panel'),null);f.state.field=clone(reopened.field);f.ui.refreshSidebar();imageCard().click();
  for(const[key,value]of [['width',1.2],['depth',.65],['rotation',17.5]])near(Number(f.doc.querySelector('.fu-detail-panel [data-fu-image="'+key+'"]').value),value);
  f.doc.querySelector('.fu-detail-panel [data-fu-action="image-more"]').click();near(Number(f.doc.querySelector('[data-fu-image="x"]').value),18.5);near(Number(f.doc.querySelector('[data-fu-image="z"]').value),-12);assert.equal(f.history.length,5,'reopening the selected image does not record an edit');assert.equal(f.doc.querySelector('.fu-image-dock-v22'),null);
 }finally{f.close();}
});

test('every preset and saved field card displays actual dimensions, and dirty header keeps size metadata',()=>{
 const f=fixture();let manager;
 try{
  assert.match(f.doc.querySelector('.fu-current-field small').textContent,/\d.*×.*м/);assert.ok(f.doc.querySelector('.fu-current-field .fu-unsaved-dot'));
  manager=createFieldWorkspaceManager({getState:()=>f.state});manager.initialize();manager.openGallery();const cards=[...f.doc.querySelectorAll('[data-fm-preset]')];assert.equal(cards.length,FIELD_PRESETS.length);
  for(const card of cards){const field=createFieldPresetV9(card.dataset.fmPreset,{seed:1}).field,number=value=>Number(value).toLocaleString('ru-RU',{maximumFractionDigits:2}),expected=field.shape==='circle'?'Ø '+number(field.width)+' м':number(field.width)+' × '+number(field.depth)+' м';assert.equal(card.querySelector('.fm-field-size').textContent,expected);}
  manager.close();const custom=createFieldPresetV9('empty');custom.field.width=3.7;custom.field.depth=2.1;const saved=createFieldLibrary(f.dom.window.localStorage).save(createFieldDocument(custom,{name:'Моё поле'}));assert.equal(saved.ok,true);manager.openGallery('saved');const card=f.doc.querySelector('[data-fm-load="'+saved.entry.id+'"]');assert.equal(card.querySelector('.fm-field-size').textContent,'3,7 × 2,1 м');
 }finally{manager?.dispose();f.close();}
});
