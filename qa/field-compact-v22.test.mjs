import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createFieldUI} from '../src/field-ui-v9.js';
import {createFieldPresetV9,FIELD_LINE_COLORS} from '../src/field-catalog-v9.js';
import {applyCourseWidth,courseLineMarks} from '../src/field-controls-v14.js';
import {normalizeFieldImage} from '../src/field-image-v13.js';
import {patchFieldImage} from '../src/field-image-controls-v13.js';
import {createFieldDocument,parseFieldDocument} from '../src/field-library-v12.js';
import {closeFieldInspectorPopupsV19} from '../src/field-inspector-v19.js';

const checks=[],sources=['src/field-ui-v9.js','src/field-compact-v22.css','src/field-image-controls-v13.js','src/field-inspector-v19.js','src/field-controls-v14.js','src/field-catalog-v9.js','src/field-library-v12.js','src/field-image-v13.js','qa/field-compact-v22.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)]));
const clone=value=>structuredClone(value);
function test(name,fn){return nodeTest(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{
 const sourceChangedDuringRun=sources.filter(path=>sourceSha256[path]!==sha(path)),passed=checks.filter(c=>c.passed).length;
 writeFileSync(new URL('../assets/validation/field-compact-v22.json',import.meta.url),JSON.stringify({revision:22,suite:'compact-field-authoring',passed,failed:checks.length-passed,checks,sourceSha256,sourceChangedDuringRun,browserLayoutTest:false,scope:'Real field UI DOM events, production course-width patch, named palette, image transform and field document round trip. Callback snapshots verify one edit transaction. Pixel layout and physical touch devices are separate checks.'},null,2)+'\n');
 assert.deepEqual(sourceChangedDuringRun,[],'Sources changed during the UI test');
});

function fixture(preset='lab',extraCallbacks={}){
 const dom=new JSDOM('<div id="app"><aside id="sidebar"></aside><main id="field"></main></div>',{pretendToBeVisual:true,url:'https://studio.invalid/'}),doc=dom.window.document;
 const globals=['window','document','matchMedia','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'],previous=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 Object.assign(globalThis,{window:dom.window,document:doc,matchMedia:()=>({matches:false}),IntersectionObserver:class{observe(){}disconnect(){}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 const state={...createFieldPresetV9(preset),robot:{parts:{},mass:1},sim:{x:0,z:0,yaw:0,time:0,running:false},view:{grid:true,checkpoints:true,checkpointNumbers:true},tool:'select',layout:{inspectorHidden:false}},calls=[],history=[];
 let ui;
 const record=()=>history.push(clone({field:state.field,lines:state.lines,view:state.view}));
 ui=createFieldUI({...extraCallbacks,getState:()=>state,getFieldSummary:()=>({name:'Полигон',dimensions:'2,4 × 2,4 м'}),
  onOpenFields:()=>calls.push('gallery'),onSaveField:()=>calls.push('save'),onExportField:()=>calls.push('export'),onImportField:()=>calls.push('import'),onPreset:()=>calls.push('preset'),
  onFieldSetting:(key,value)=>{record();if(key==='courseLineWidth'){state.lines=applyCourseWidth(state.lines,value);state.field.lineWidth=Math.max(5,Math.min(80,Number(value)))/1000;}else if(key==='lineWidth')state.field.lineWidth=Number(value)/1000;else if(['grid','checkpoints','checkpointNumbers','rays','lineSensors','trail','sound','finishEffects'].includes(key))state.view[key]=value;else state.field[key]=value;ui.refreshSidebar();},
  onFieldImageAction:action=>calls.push('image-'+action),onFieldImageChange:(key,value)=>{record();state.field.image=patchFieldImage(state.field.image,key,value,state.field);ui.refreshSidebar();},
  onTool:tool=>{state.tool=tool;ui.refreshSidebar();},onAddText:()=>calls.push('text')
 });
 ui.render(doc.querySelector('#sidebar'),doc.querySelector('#field'));
 const change=(selector,value)=>{const input=doc.querySelector(selector);assert.ok(input,selector);if(input.type==='checkbox')input.checked=value;else input.value=String(value);input.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
 return {dom,doc,state,calls,history,ui,change,close(){closeFieldInspectorPopupsV19();ui.disposeViews();dom.window.close();for(const[key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}};
}

function attachedImage(){
 const png=readFileSync(new URL('../assets/reference-fields-v13/short-track-reference.png',import.meta.url)),pixelWidth=png.readUInt32BE(16),pixelHeight=png.readUInt32BE(20);
 return normalizeFieldImage({version:1,name:'Контрольная трасса.png',dataUrl:'data:image/png;base64,'+png.toString('base64'),pixelWidth,pixelHeight,width:2,depth:2*pixelHeight/pixelWidth,x:0,z:0,rotation:0,opacity:1,sensors:true});
}

test('field header keeps gallery and three labelled icon actions in one group without random regeneration',()=>{
 const f=fixture();try{
  const head=f.doc.querySelector('.fu-preset-head'),buttons=[...head.querySelectorAll('.fu-file-actions button')];assert.equal(buttons.length,3);
  for(const button of buttons){assert.ok(button.title);assert.equal(button.getAttribute('aria-label'),button.title);assert.equal(button.textContent.trim(),'');button.click();}
  assert.deepEqual(f.calls,['save','export','import']);head.querySelector('.fu-field-selector').click();assert.deepEqual(f.calls,['save','export','import','gallery']);
  assert.equal(f.doc.querySelector('[data-fu-action="regenerate"]'),null);assert.equal(f.doc.querySelector('[data-fu-action="preset-reset"]'),null);
  const legacy=f.doc.createElement('button');legacy.dataset.fuAction='regenerate';f.doc.querySelector('#sidebar').append(legacy);legacy.click();assert.equal(f.calls.includes('preset'),false);
 }finally{f.close();}
});

test('one explicit width edit updates the route and future brush while preserving terminal stripes and undo source',()=>{
 const f=fixture();try{
  const before=clone(f.state.lines),oldBrush=f.state.field.lineWidth;f.ui.setMode('tracks');assert.deepEqual(f.state.lines,before);assert.equal(f.state.field.lineWidth,oldBrush);assert.equal(f.history.length,0);
  const row=f.doc.querySelector('.fu-track-tools-v22');assert.equal(row.querySelectorAll('input[type="number"]').length,1);assert.equal(f.doc.querySelector('.fu-course-width'),null);assert.equal(f.doc.querySelector('.fu-track-palette'),null);assert.equal(row.querySelector('.fu-track-width-v22>span').textContent,'мм');
  f.change('.fu-track-tools-v22 [data-fu-setting="courseLineWidth"]',27);assert.equal(f.history.length,1);assert.deepEqual(f.history[0].lines,before);assert.equal(f.state.field.lineWidth,.027);
  const affected=new Set(courseLineMarks(before).map(line=>line.id));assert.ok(affected.size);for(const line of f.state.lines){const old=before.find(item=>item.id===line.id);if(affected.has(line.id)){assert.equal(line.width,.027);assert.deepEqual(line.points,old.points);}else assert.deepEqual(line,old);}
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));assert.equal(reopened.field.lineWidth,.027);assert.deepEqual(reopened.lines,f.state.lines);
 }finally{f.close();}
});

test('compact track controls open the named colour palette and keep one tool configuration',()=>{
 const f=fixture();try{
  f.ui.setMode('tracks');f.doc.querySelector('.fu-track-tools-v22 [data-fu-palette]').click();const choices=[...f.doc.querySelectorAll('.fu-palette-popup [data-fu-choice]')];assert.equal(choices.length,FIELD_LINE_COLORS.length);for(const choice of choices){assert.ok(choice.querySelector('i'));assert.ok(choice.querySelector('span').textContent.trim());}
  const selected=choices[2].dataset.fuChoice;choices[2].click();assert.equal(f.state.field.lineColor,selected);assert.equal(f.doc.querySelector('.fu-palette-popup'),null);
  f.doc.querySelector('.fu-track-tools-v22 [data-fu-action="draw"]').click();assert.equal(f.state.tool,'draw');assert.equal(f.doc.querySelector('.fu-drawing-panel'),null);
  f.ui.setMode('objects');assert.ok(f.doc.querySelector('.fu-drawing-panel'));f.doc.querySelector('[data-fu-action="draw-done"]').click();assert.equal(f.state.tool,'select');assert.equal(f.doc.querySelector('.fu-drawing-panel'),null);
 }finally{f.close();}
});

test('folding the mobile track dock reveals drawing controls without rebuilding inline controls or changing desktop preferences',()=>{
 let sidebarVisible=true;const f=fixture('lab',{isSidebarVisible:()=>sidebarVisible});
 try{
  f.ui.setMode('tracks');f.state.tool='draw';f.ui.refreshSidebar();
  const inline=f.doc.querySelector('.fu-track-tools-v22'),catalogue=f.doc.querySelector('.fu-card-grid');
  assert.equal(f.doc.querySelector('.fu-drawing-panel'),null);
  sidebarVisible=false;f.state.layout.mobileFieldDockCollapsed=true;f.ui.setActive(false);f.ui.refreshLayout();
  const widthInput=f.doc.querySelector('.fu-drawing-panel [data-fu-setting="lineWidth"]');assert.ok(widthInput);
  widthInput.focus();widthInput.value='';f.ui.refreshLayout();
  assert.equal(f.doc.activeElement,widthInput);assert.equal(widthInput.value,'');
  assert.equal(f.doc.querySelector('.fu-drawing-panel [data-fu-setting="lineWidth"]'),widthInput,'keyboard viewport resize must retain an unfinished numeric edit');
  assert.equal(f.doc.querySelector('.fu-track-tools-v22'),inline);assert.equal(f.doc.querySelector('.fu-card-grid'),catalogue);
  assert.equal(f.state.layout.inspectorHidden,false);
  sidebarVisible=true;f.state.layout.mobileFieldDockCollapsed=false;f.state.layout.inspectorHidden=true;f.ui.setActive(true);f.ui.refreshLayout();
  assert.equal(f.doc.querySelector('.fu-drawing-panel'),null,'an open mobile dock wins over the desktop hidden flag');
  assert.equal(f.doc.querySelector('.fu-track-tools-v22'),inline);assert.equal(f.doc.querySelector('.fu-card-grid'),catalogue);
  assert.equal(f.state.layout.inspectorHidden,true);assert.equal(f.history.length,0);
 }finally{f.close();}
});

test('image card follows Finish in the scrolling catalogue and edits a selected object without replacing the catalogue',()=>{
 const f=fixture();try{
  f.ui.setMode('tracks');const grid=f.doc.querySelector('.fu-card-grid'),upload=grid.lastElementChild;
  assert.equal(upload.dataset.fuAction,'image-upload');assert.equal(upload.previousElementSibling.dataset.fuVariant,'zone-finish');assert.equal(f.doc.querySelector('.fu-image-dock-v22'),null);
  upload.click();assert.deepEqual(f.calls,['image-upload']);f.state.field.image=attachedImage();f.ui.refreshSidebar();assert.equal(f.doc.querySelector('[data-fu-image="width"]'),null);
  const depth=f.state.field.image.depth;f.doc.querySelector('.fu-image-preview-v22').click();assert.equal(f.calls.at(-1),'image-select');assert.ok(f.doc.querySelector('.fu-detail-panel.is-image'));assert.equal(f.doc.querySelector('[data-fu-image="x"]'),null);
  f.change('[data-fu-image="width"]',1.2);assert.equal(f.state.field.image.width,1.2);assert.equal(f.state.field.image.depth,depth);f.change('[data-fu-image="rotation"]',23.5);f.doc.querySelector('[data-fu-action="image-more"]').click();
  f.change('[data-fu-image="x"]',17);f.change('[data-fu-image="z"]',-12);f.change('[data-fu-image="opacity"]',75);f.change('[data-fu-image="sensors"]',false);
  assert.equal(f.state.field.image.x,.17);assert.equal(f.state.field.image.z,-.12);assert.equal(f.state.field.image.opacity,.75);assert.equal(f.state.field.image.sensors,false);assert.ok(Math.abs(f.state.field.image.rotation-23.5*Math.PI/180)<1e-8);assert.equal(f.state.field.image.projection,'surface');
  const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(f.state)));assert.deepEqual(reopened.field.image,f.state.field.image);
  assert.ok(f.doc.querySelector('.fu-card-grid [data-fu-variant="zone-finish"]'));assert.equal(f.doc.querySelector('.fu-sidebar').hasAttribute('data-image-open'),false);
  f.doc.querySelector('.fu-detail-panel [data-fu-action="close"]').click();assert.equal(f.doc.querySelector('.fu-detail-panel'),null);f.ui.showImageSettings();assert.ok(f.doc.querySelector('[data-fu-image="width"]'));
  f.doc.querySelector('[data-fu-action="image-remove"]').click();assert.equal(f.calls.at(-1),'image-remove');
 }finally{f.close();}
});

test('settings groups retain disclosure state while toggles and image navigation remain distinct',()=>{
 const f=fixture();try{
  f.ui.setMode('settings');assert.equal(f.doc.querySelector('[data-fu-action="image-upload"]'),null);assert.equal(f.doc.querySelector('[data-fu-settings-group="grid"]').open,true);assert.equal(f.doc.querySelector('[data-fu-settings-group="display"]').open,false);
  f.doc.querySelector('[data-fu-settings-group="display"] summary').click();assert.equal(f.doc.querySelector('[data-fu-settings-group="display"]').open,true);f.change('[data-fu-setting="checkpoints"]',false);assert.equal(f.state.view.checkpoints,false);assert.equal(f.doc.querySelector('[data-fu-settings-group="display"]').open,true);
  f.doc.querySelector('[data-fu-settings-group="grid"] summary').click();f.ui.refreshSidebar();assert.equal(f.doc.querySelector('[data-fu-settings-group="grid"]').open,false);
  f.ui.showImageSettings();assert.equal(f.doc.querySelector('.fu-sidebar').dataset.fuMode,'tracks');assert.ok(f.doc.querySelector('.fu-card-grid [data-fu-action="image-upload"]'));
 }finally{f.close();}
});
