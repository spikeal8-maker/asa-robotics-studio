import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import jsdomUtils from 'jsdom/lib/jsdom/living/generated/utils.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),temporary=mkdtempSync(path.join(tmpdir(),'asa-lifecycle-v29-'));
const bundled=await build({stdin:{contents:"export {injectScratchWorkspaceV29,disposeScratchWorkspaceV29} from './src/scratch-lifecycle-v29.js';export {createScratchWorkspaceV15} from './src/scratch-workspace-v15.js';export {createProgramObserverV29} from './src/program-observer-v29.js';export {normalizeProgramV14,templateProgramV19} from './src/program-runtime-v14.js';export * as S from 'scratch-blocks';",resolveDir:root},bundle:true,format:'esm',platform:'node',metafile:true,outfile:path.join(temporary,'native.mjs')});
const files=[...new Set([...Object.keys(bundled.metafile.inputs).filter(file=>file.startsWith('src/')||file.startsWith('assets/')),'qa/scratch-lifecycle-v29.test.mjs','qa/scratch-dom-harness-v17.mjs','package-lock.json'])].sort();
const sourceSha256=Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex')])),checks=[];
const h=scratchDomHarnessV17('',{width:1280,height:800});
h.window.Element.prototype.checkVisibility=function(){return this.isConnected&&!this.closest('[hidden]');};
const globals=['FocusEvent','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','IntersectionObserver'],previous=Object.fromEntries(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
for(const key of globals.slice(0,4))Object.defineProperty(globalThis,key,{value:h.window[key],writable:true,configurable:true});
globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
const {S,injectScratchWorkspaceV29,disposeScratchWorkspaceV29,createScratchWorkspaceV15,createProgramObserverV29,normalizeProgramV14,templateProgramV19}=await import(pathToFileURL(path.join(temporary,'native.mjs')).href);
S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
const errors=[];h.window.addEventListener('error',event=>errors.push(event.error?.message||event.message));
const original={eventAdd:h.window.EventTarget.prototype.addEventListener,eventRemove:h.window.EventTarget.prototype.removeEventListener,inject:S.inject,dispose:S.WorkspaceSvg.prototype.dispose,widgetCreate:S.WidgetDiv.createDom};
const check=(name,fn)=>test(name,async()=>{try{await fn();assert.deepEqual(errors,[]);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const ids=()=>S.common.getAllWorkspaces().map(workspace=>workspace.id).sort();
const listeners=(node,type)=>jsdomUtils.implForWrapper(node)._eventListeners[type]?.length||0;
const widgetListeners=()=>listeners(S.WidgetDiv.getDiv(),'keydown');
const host=()=>{const element=h.document.createElement('div');h.container.append(element);return element;};
async function editor(){const element=host(),engine=createScratchWorkspaceV15(element,{control:'simple',program:templateProgramV19('square','simple')});await h.frames(3);return {element,engine,workspace:engine.workspace,async close(){engine.dispose();element.remove();await h.frames(2);}};}
async function observer(){const element=host(),state={robot:{parts:{}},program:normalizeProgramV14({mode:'blocks',control:'simple',workspace:templateProgramV19('empty','simple')}),sim:{running:false,paused:false}},errors=[];
 const view=createProgramObserverV29(element,state,{onError:error=>errors.push(error.message)});await h.frames(8);assert.ok(view.getRenderStats().workspaceId);return {element,state,view,errors,async close(){view.dispose();element.remove();await h.frames(2);assert.deepEqual(errors,[]);}};
}
const serialize=workspace=>S.serialization.workspaces.save(workspace);
const history=workspace=>[workspace.getUndoStack(),workspace.getRedoStack()].map(events=>events.map(event=>event.toJson()));

check('six simple editor lifetimes unregister the real trash flyout and every owned WorkspaceSvg',async()=>{
 const initial=ids();assert.deepEqual(initial,[]);
 for(let cycle=0;cycle<6;cycle++){
  const a=await editor(),trash=a.workspace.trashcan.flyout.getWorkspace();
  assert.equal(trash.targetWorkspace,a.workspace);assert.equal(S.Workspace.getById(trash.id),trash);assert.equal(ids().length,3);assert.equal(widgetListeners(),1);
  await a.close();assert.equal(S.Workspace.getById(trash.id),null);assert.deepEqual(ids(),initial);assert.equal(widgetListeners(),1);
 }
});

check('an opened native trash history is disposed through its actual flyout lifecycle',async()=>{
 const a=await editor(),trashcan=a.workspace.trashcan,flyout=trashcan.flyout,trashId=flyout.getWorkspace().id;
 const block=a.workspace.newBlock('asa_number');block.initSvg();block.render();await h.frames();block.dispose(false);await h.frames();
 assert.ok(trashcan.contents.length>0);trashcan.openFlyout();await h.frames();assert.equal(trashcan.contentsIsOpen(),true);assert.ok(flyout.getWorkspace().getAllBlocks(false).length>0);
 await a.close();assert.equal(S.Workspace.getById(trashId),null);assert.deepEqual(ids(),[]);
});

check('the real replacement Scratch zoom component loses its handlers on disposal',async()=>{
 const a=await editor(),zoom=a.workspace.getComponentManager().getComponent('zoomControls');assert.ok(zoom instanceof S.ScratchZoomControls);assert.notEqual(zoom,a.workspace.zoomControls_);
 const buttons=[...a.element.querySelectorAll('.blocklyZoom')];assert.equal(buttons.length,3);assert.ok(buttons.every(button=>listeners(button,'pointerdown')===1));
 await a.close();assert.ok(buttons.every(button=>listeners(button,'pointerdown')===0));assert.equal(zoom.boundEvents.length,0);assert.deepEqual(ids(),[]);
});

check('disposing one editor preserves a second editor graph, focus and undo/redo history',async()=>{
 const a=await editor(),b=await editor(),number=b.workspace.getAllBlocks(false).find(block=>block.type==='asa_number');
 number.setFieldValue('19','VALUE');await h.frames();b.engine.undo();await h.frames();number.select();S.getFocusManager().focusNode(number);
 const before={ids:ids().filter(id=>id!==a.workspace.id&&S.Workspace.getById(id).options.parentWorkspace!==a.workspace),graph:serialize(b.workspace),history:history(b.workspace),focus:S.getFocusManager().getFocusedNode(),main:S.getMainWorkspace(),scale:b.workspace.scale};
 await a.close();assert.deepEqual(ids(),before.ids);assert.deepEqual(serialize(b.workspace),before.graph);assert.deepEqual(history(b.workspace),before.history);assert.equal(S.getFocusManager().getFocusedNode(),before.focus);assert.equal(S.getMainWorkspace(),before.main);assert.equal(b.workspace.scale,before.scale);
 b.engine.undo(true);await h.frames();assert.equal(number.getFieldValue('VALUE'),'19');await b.close();assert.deepEqual(ids(),[]);
});

check('six observer visits keep one native shortcut and preserve an unfinished live numeric field',async()=>{
 const a=await editor(),field=a.workspace.getAllBlocks(false).find(block=>block.type==='asa_number').getField('VALUE');field.showEditor();await h.frames();
 const input=h.document.querySelector('.blocklyHtmlInput');assert.ok(input);input.value='23';input.dispatchEvent(new h.window.Event('input',{bubbles:true}));
 const before={ids:ids(),graph:serialize(a.workspace),history:history(a.workspace),main:S.getMainWorkspace(),descriptor:Object.getOwnPropertyDescriptor(S.WidgetDiv.getDiv(),'addEventListener')};
 for(let cycle=0;cycle<6;cycle++){
  const b=await observer();assert.equal(ids().length,before.ids.length+1);assert.equal(widgetListeners(),1);await b.close();assert.deepEqual(ids(),before.ids);assert.equal(widgetListeners(),1);assert.equal(h.document.querySelector('.blocklyHtmlInput'),input);assert.equal(input.value,'23');assert.equal(field.isBeingEdited_,true);assert.equal(S.getMainWorkspace(),before.main);
 }
 assert.deepEqual(serialize(a.workspace),before.graph);assert.deepEqual(history(a.workspace),before.history);assert.deepEqual(Object.getOwnPropertyDescriptor(S.WidgetDiv.getDiv(),'addEventListener'),before.descriptor);
 input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true,cancelable:true}));await h.frames();assert.equal(field.getValue(),'23');S.WidgetDiv.hide();await a.close();assert.deepEqual(ids(),[]);
});

check('the canonical native WidgetDiv shortcut executes once after repeated injections',async()=>{
 const a=await editor(),widget=S.WidgetDiv.getDiv();let calls=0;const name='studio-lifecycle-test-f9';
 S.ShortcutRegistry.registry.register({name,keyCodes:[120],callback(workspace){assert.equal(workspace,a.workspace);calls++;return true;}});
 try{
  for(let cycle=0;cycle<3;cycle++){const b=await observer();await b.close();}
  a.workspace.markFocused();widget.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'F9',keyCode:120,bubbles:true,cancelable:true}));assert.equal(calls,1);assert.equal(widgetListeners(),1);
 }finally{S.ShortcutRegistry.registry.unregister(name);await a.close();}
});

check('instance interception restores an existing descriptor and retains unrelated handlers',async()=>{
 const a=await editor(),widget=S.WidgetDiv.getDiv(),native=widget.addEventListener;let userKeys=0,custom=0;
 const own=function(){return Reflect.apply(native,this,arguments);};Object.defineProperty(widget,'addEventListener',{value:own,writable:true,configurable:true,enumerable:true});const descriptor=Object.getOwnPropertyDescriptor(widget,'addEventListener');
 const user=()=>userKeys++,customHandler=()=>custom++;widget.addEventListener('keydown',user);const before=widgetListeners();
 const fake={...S,inject(element,options){assert.equal(element,h.container);assert.deepEqual(options,{purpose:'sync-instance-test'});widget.addEventListener('keydown',()=>{}, {capture:false});widget.addEventListener('studio-event',customHandler);return 'result';}};
 try{
  assert.equal(injectScratchWorkspaceV29(fake,h.container,{purpose:'sync-instance-test'}),'result');assert.deepEqual(Object.getOwnPropertyDescriptor(widget,'addEventListener'),descriptor);assert.equal(widgetListeners(),before);
  widget.dispatchEvent(new h.window.Event('studio-event'));widget.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'F8',keyCode:119}));assert.equal(custom,1);assert.equal(userKeys,1);
 }finally{widget.removeEventListener('keydown',user);widget.removeEventListener('studio-event',customHandler);delete widget.addEventListener;await a.close();}
});

check('a failed injection forwards the original exception and removes only its duplicate registration',async()=>{
 const a=await editor(),widget=S.WidgetDiv.getDiv(),before=widgetListeners(),descriptor=Object.getOwnPropertyDescriptor(widget,'addEventListener'),error=new Error('controlled injection failure');
 const fake={...S,inject(){widget.addEventListener('keydown',()=>{}, {capture:false});throw error;}};
 assert.throws(()=>injectScratchWorkspaceV29(fake,h.container,{}),value=>value===error);assert.equal(widgetListeners(),before);assert.deepEqual(Object.getOwnPropertyDescriptor(widget,'addEventListener'),descriptor);await a.close();
});

check('plain read-only workspaces and repeated disposal leave no registry entries',async()=>{
 const element=host();const workspace=injectScratchWorkspaceV29(S,element,{readOnly:true,media:'data:,',toolbox:null,trashcan:false,sounds:false,scrollbars:false,zoom:{controls:false,wheel:false},move:{scrollbars:false,drag:false,wheel:false}});
 assert.equal(ids().length,1);disposeScratchWorkspaceV29(S,workspace);disposeScratchWorkspaceV29(S,workspace);disposeScratchWorkspaceV29(S,null);assert.deepEqual(ids(),[]);assert.equal(widgetListeners(),1);element.remove();await h.frames();
});

check('no global prototype, upstream injection or native workspace method is replaced',()=>{
 assert.equal(h.window.EventTarget.prototype.addEventListener,original.eventAdd);assert.equal(h.window.EventTarget.prototype.removeEventListener,original.eventRemove);assert.equal(S.inject,original.inject);assert.equal(S.WorkspaceSvg.prototype.dispose,original.dispose);assert.equal(S.WidgetDiv.createDom,original.widgetCreate);assert.equal(Object.hasOwn(S.WidgetDiv.getDiv(),'addEventListener'),false);assert.equal(S.Events.isEnabled(),true);assert.deepEqual(ids(),[]);
});

after(()=>{
 const report={version:29,suite:'Scratch lifecycle',sourceSha256,checks,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,environment:'Node / real Scratch 2.1.19 + Blockly 12.5.1 WorkspaceSvg in JSDOM; simple Blocks only',limits:['SVG geometry is a boundary double, not native layout.','This suite checks owned lifecycle, registry removal, handlers, focus, history and field editing; no language/compiler or physics changes.','Full native tab-cycle counters are recorded separately.']};
 writeFileSync(path.join(root,'assets/validation/scratch-lifecycle-v29.json'),JSON.stringify(report,null,2)+'\n');h.dispose();for(const [key,descriptor]of Object.entries(previous))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];rmSync(temporary,{recursive:true});
});
