import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),temporary=mkdtempSync(path.join(tmpdir(),'asa-duplicate-v26-'));
const files=['src/scratch-duplicate-v26.js','src/scratch-workspace-v15.js','src/program-student-policy-v17.js','src/program-simple-v16.js','src/program-scratch-adapter-v15.js','src/asa-scratch-definitions-v15.js','src/project-shortcuts-v17.js','src/scratch-tap-insert-v24.js','assets/asa-lab-v15/source/arduino-block-ui.ts','qa/scratch-dom-harness-v17.mjs','qa/program-duplicate-v26.test.mjs','package-lock.json'];
const sha=value=>createHash('sha256').update(value).digest('hex'),fileHash=file=>sha(readFileSync(path.join(root,file)));
const sourceSha256=Object.fromEntries(files.map(file=>[file,fileHash(file)])),checks=[],baselineOverrides={};
const baseline=process.env.N1_BASELINE||null;
const baselinePlugin={name:'exact-released-counterfactual',setup(build){build.onLoad({filter:/src\/(scratch-workspace-v15|program-student-policy-v17)\.js$/},args=>{
 if(!baseline)return null;
 const file=path.relative(root,args.path).replaceAll(path.sep,'/'),contents=execFileSync('git',['show',baseline+':'+file],{cwd:root,encoding:'utf8'});
 baselineOverrides[file]=sha(contents);return {contents,loader:'js',resolveDir:path.dirname(args.path)};
});}};
await build({stdin:{contents:"export {createScratchWorkspaceV15} from './src/scratch-workspace-v15.js';export * as S from 'scratch-blocks';",resolveDir:root},bundle:true,format:'esm',platform:'node',outfile:path.join(temporary,'native.mjs'),plugins:[baselinePlugin]});

const h=scratchDomHarnessV17(readFileSync(path.join(root,'src/program-input-v24.css'),'utf8'),{width:1100,height:760});
// Current browsers supply checkVisibility; JSDOM supplies no layout engine.
h.window.Element.prototype.checkVisibility=function(){return this.isConnected&&!this.closest('[hidden]');};
const types=['FocusEvent','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','PointerEvent'],previous=Object.fromEntries(types.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
class TestPointerEvent extends h.window.MouseEvent{constructor(type,options={}){super(type,options);Object.defineProperties(this,{pointerId:{value:options.pointerId??1},pointerType:{value:options.pointerType||'mouse'},isPrimary:{value:options.isPrimary!==false}});}}
h.window.PointerEvent=TestPointerEvent;
for(const key of types)Object.defineProperty(globalThis,key,{value:h.window[key],writable:true,configurable:true});
const {S,createScratchWorkspaceV15}=await import(pathToFileURL(path.join(temporary,'native.mjs')).href);
S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
const browserErrors=[];h.window.addEventListener('error',event=>browserErrors.push(event.error?.message||event.message));
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const number=value=>({shadow:{type:'asa_number',fields:{VALUE:String(value)}}});
const fragment={type:'asa_repeat',inputs:{COUNT:number(3),DO:{block:{type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:number(.37)}}}},next:{block:{type:'asa_comment',fields:{TEXT:'Продолжение — кириллица'}}}};
function normalized(value){if(Array.isArray(value))return value.map(normalized);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!['id','x','y'].includes(key)).map(([key,v])=>[key,normalized(v)]));return value;}
const blockState=block=>S.serialization.blocks.save(block,{saveIds:true,addCoordinates:true,addNextBlocks:true});
const workspaceState=workspace=>S.serialization.workspaces.save(workspace);
const eventState=stack=>stack.map(event=>event.toJson());

async function app(control='simple',width=1100){
 h.setWidth(width);h.container.innerHTML='<div class="ps-scratch"></div>';
 const host=h.container.firstChild,saved=[],errors=[],engine=createScratchWorkspaceV15(host,{control,program:{version:1,setup:[],loop:[]},onChange:value=>saved.push(value),onError:error=>errors.push(error.message)});
 await h.frames();
 const workspace=engine.workspace,hat=workspace.getTopBlocks(false).find(block=>block.type===(control==='simple'?'robot_start':'asa_setup')),otherHat=workspace.getTopBlocks(false).find(block=>block.type===(control==='simple'?'robot_forever':'asa_loop'));
 assert.ok(hat);assert.ok(otherHat);
 let original,anchor;
 S.Events.disable();try{
  original=S.serialization.blocks.append(structuredClone(fragment),workspace);hat.getInput('DO').connection.connect(original.previousConnection);original.setCommentText('Комментарий автора — не менять');
  anchor=S.serialization.blocks.append({type:'asa_comment',fields:{TEXT:'Место для копии'}},workspace);otherHat.getInput('DO').connection.connect(anchor.previousConnection);
 }finally{S.Events.enable();}
 await h.frames();workspace.clearUndo();saved.length=0;
 // JSDOM has no layout. Give the native flyout/trash a bounded geometry;
 // all serialization, drag, connection selection and history remain real.
  host.querySelectorAll('.blocklyFlyout').forEach(element=>{element.getBoundingClientRect=()=>({left:0,top:0,right:240,bottom:760,x:0,y:0,width:240,height:760});});
 host.querySelectorAll('.blocklyTrash').forEach(element=>{element.getBoundingClientRect=()=>({left:950,top:680,right:1000,bottom:730,x:950,y:680,width:50,height:50});});
 const menu=()=>S.ContextMenuRegistry.registry.getItem('blockDuplicate');
 const pointer=(type,x,y,{target=host,pointerType='mouse',pointerId=1,button=0,...rest}={})=>{const event=new TestPointerEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType,pointerId,button,...rest});target.dispatchEvent(event);return event;};
 const key=(name,options={})=>{const event=new h.window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...options});host.dispatchEvent(event);return event;};
 const begin=(block=original,options={})=>{
  const before=new Set(workspace.getAllBlocks(false).map(item=>item.id)),event=options.keyboard?new h.window.KeyboardEvent('keydown',{key:'Enter'}):new TestPointerEvent('pointerup',{clientX:440,clientY:180,pointerType:options.touch?'touch':'mouse',pointerId:8});
  const result=menu().callback({block},event,event,new S.utils.Coordinate(440,180));
  const copy=workspace.getTopBlocks(false).find(item=>!before.has(item.id));return {result,copy,before};
 };
 return {engine,workspace,host,hat,otherHat,original,anchor,saved,errors,menu,pointer,key,begin,async close(){engine.dispose();await h.frames();assert.deepEqual(errors,[]);assert.deepEqual(browserErrors,[]);assert.equal(S.Events.getGroup(),'');h.container.innerHTML='';}};
}

check('context menu exposes internal fragment duplication and retains external clipboard restrictions',async()=>{
 const a=await app();try{
  assert.equal(a.menu().preconditionFn({block:a.original}),'enabled');
  assert.equal(a.menu().displayText({block:a.original}).textContent,'Дублировать фрагмент');
  assert.match(a.menu().displayText({block:a.original}).title,/вложенные блоки и продолжение/);
  for(const name of ['copy','cut','paste']){const item=S.ShortcutRegistry.registry.getRegistry()[name];assert.equal(item.preconditionFn(a.workspace),false);assert.equal(item.callback(a.workspace),false);}
  const paste=S.ContextMenuRegistry.registry.getItem('workspacePaste');if(paste)assert.equal(paste.preconditionFn({workspace:a.workspace}),'hidden');
 }finally{await a.close();}
});

for(const control of ['simple','arduino'])check(control+' fragment keeps nested values, following stack, comments and fresh IDs without touching the original',async()=>{
 const a=await app(control);try{
  const original=blockState(a.original),before=workspaceState(a.workspace),{copy,result,before:ids}=a.begin();assert.equal(result,true);assert.ok(copy);
  assert.deepEqual(normalized(blockState(copy)),normalized(original));assert.deepEqual(blockState(a.original),original);
  for(const block of copy.getDescendants(false))assert.equal(ids.has(block.id),false,block.type+' must have a fresh id');
  assert.equal(copy.getInputTargetBlock('COUNT').isShadow(),true);assert.equal(Number(copy.getInputTargetBlock('DO').getInputTargetBlock('TIME').getFieldValue('VALUE')),.37);
  assert.equal(copy.getNextBlock().getFieldValue('TEXT'),'Продолжение — кириллица');assert.equal(copy.getCommentText(),'Комментарий автора — не менять');
  await h.frames();assert.equal(a.workspace.getUndoStack().length,0,'an unplaced copy is not an edit');
  assert.ok(a.saved.every(value=>!JSON.stringify(value).includes(copy.id)),'auto flush cannot publish a pending copy');
  a.key('Escape');await h.frames();assert.deepEqual(workspaceState(a.workspace),before);assert.equal(a.workspace.getRedoStack().length,0);
 }finally{await a.close();}
});

for(const scale of [.5,1.25])check('native pointer placement respects zoom '+scale+' and is one undoable transaction',async()=>{
 const a=await app();try{
  a.workspace.setScale(scale);await h.frames();const before=workspaceState(a.workspace),original=blockState(a.original),{copy}=a.begin(),start=copy.getRelativeToSurfaceXY();
  a.pointer('pointermove',500,230);const moved=copy.getRelativeToSurfaceXY();assert.ok(Math.abs((moved.x-start.x)-60/scale)<.001);assert.ok(Math.abs((moved.y-start.y)-50/scale)<.001);
  assert.equal(a.workspace.getUndoStack().length,0);
  a.pointer('pointerdown',500,230);a.pointer('pointerup',500,230);await h.frames();assert.ok(a.workspace.getBlockById(copy.id),'placed copy survives');
  assert.deepEqual(blockState(a.original),original);assert.equal(new Set(a.workspace.getUndoStack().map(e=>e.group)).size,1);assert.ok(a.workspace.getUndoStack().length>=1);
  const after=workspaceState(a.workspace);a.engine.undo();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
  a.engine.undo(true);await h.frames();assert.deepEqual(workspaceState(a.workspace),after);
 }finally{await a.close();}
});

check('native connection preview snaps the copied fragment and undo restores the destination chain',async()=>{
 const a=await app();try{
  a.otherHat.moveBy(850,450);await h.frames();a.workspace.scroll(0,0);await h.frames();a.workspace.clearUndo();
  const before=workspaceState(a.workspace),original=blockState(a.original),{copy}=a.begin();await h.frames();
  // The target is a separate, visible script. Use the native local connection
  // offset: during drag its database world coordinate is intentionally cached.
  const target=a.anchor.nextConnection,from=copy.previousConnection,offset=from.getOffsetInBlock();
  const point=S.utils.svgMath.wsToScreenCoordinates(a.workspace,new S.utils.Coordinate(target.x-offset.x,target.y-offset.y));
  assert.ok(point.x>260&&point.x<1000&&point.y>30&&point.y<700);
  a.pointer('pointermove',point.x-12,point.y-12);a.pointer('pointerdown',point.x-12,point.y-12);a.pointer('pointerup',point.x-12,point.y-12);await h.frames();
  assert.equal(a.anchor.getNextBlock()?.id,copy.id);
  // Connected child coordinates are renderer-derived, not stored authorship.
  // Native rerender may update them; graph IDs/values/comments and parent must
  // remain exact, and the complete authored document is checked after Undo.
  const {x:oldX,y:oldY,...authoredOriginal}=original,{x:newX,y:newY,...authoredAfter}=blockState(a.original);void oldX;void oldY;void newX;void newY;
  assert.deepEqual(authoredAfter,authoredOriginal);assert.equal(a.original.getParent(),a.hat);
  a.engine.undo();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
  a.engine.undo(true);await h.frames();assert.equal(a.anchor.getNextBlock()?.id,copy.id);
 }finally{await a.close();}
});

check('cancelling preserves an existing redo history and never groups a later edit with the copy',async()=>{
 const a=await app();try{
  a.original.getInputTargetBlock('COUNT').setFieldValue(7,'VALUE');await h.frames();a.engine.undo();await h.frames();
  const before=workspaceState(a.workspace),undo=eventState(a.workspace.getUndoStack()),redo=eventState(a.workspace.getRedoStack());assert.ok(redo.length);
  const {copy}=a.begin();a.pointer('pointermove',530,280);a.key('Escape');await h.frames();assert.equal(a.workspace.getBlockById(copy.id),null);
  assert.deepEqual(workspaceState(a.workspace),before);assert.deepEqual(eventState(a.workspace.getUndoStack()),undo);assert.deepEqual(eventState(a.workspace.getRedoStack()),redo);
  a.engine.undo(true);await h.frames();assert.equal(Number(a.original.getInputTargetBlock('COUNT').getFieldValue('VALUE')),7);
 }finally{await a.close();}
});

check('native save and load cancel a pending copy before serializing or replacing the graph',async()=>{
 const a=await app();try{
  const before=a.engine.save(),{copy}=a.begin();a.pointer('pointermove',530,260);assert.deepEqual(a.engine.save(),before);assert.equal(a.workspace.getBlockById(copy.id),null);assert.match(a.host.querySelector('.ps-duplicate-placement').textContent,/отменена перед сохранением/);
  a.begin();a.engine.load(before);await h.frames();assert.deepEqual(a.engine.save(),before);assert.equal(a.workspace.getUndoStack().length,0);
 }finally{await a.close();}
});

check('touch menu selection release does not place; the next tap or drag places exactly once on a narrow workspace',async()=>{
 const a=await app('simple',390);try{
  const before=workspaceState(a.workspace),{copy}=a.begin(a.original,{touch:true});assert.ok(copy);
  a.pointer('pointerup',270,180,{pointerType:'touch',pointerId:8});await h.frames();assert.equal(a.workspace.getUndoStack().length,0);
  a.pointer('pointerdown',270,250,{pointerType:'touch',pointerId:21});a.pointer('pointermove',285,290,{pointerType:'touch',pointerId:21});a.pointer('pointerup',285,290,{pointerType:'touch',pointerId:21});await h.frames();
  assert.ok(a.workspace.getBlockById(copy.id));assert.equal(new Set(a.workspace.getUndoStack().map(e=>e.group)).size,1);
  a.engine.undo();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
 }finally{await a.close();}
});

check('pointercancel and outside release discard only the pending fragment',async()=>{
 const a=await app();try{
  const before=workspaceState(a.workspace);a.begin(a.original,{touch:true});a.pointer('pointerdown',500,240,{pointerType:'touch',pointerId:21});a.pointer('pointercancel',550,260,{pointerType:'touch',pointerId:21});await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
  a.begin();a.pointer('pointerdown',500,240);a.pointer('pointerup',1500,1000);await h.frames();assert.deepEqual(workspaceState(a.workspace),before);assert.equal(a.workspace.getUndoStack().length,0);
 }finally{await a.close();}
});

check('keyboard opens the actual context menu and arrows Enter and Escape control placement',async()=>{
 const a=await app();try{
  S.getFocusManager().focusNode(a.original);a.key('F10',{shiftKey:true});await h.frames();assert.match(h.document.querySelector('.blocklyContextMenu')?.textContent||'',/Дублировать фрагмент/);S.ContextMenu.hide();
  const before=workspaceState(a.workspace),{copy}=a.begin(a.original,{keyboard:true}),start=copy.getRelativeToSurfaceXY();a.key('ArrowRight');a.key('ArrowDown',{shiftKey:true});assert.ok(Math.abs(copy.getRelativeToSurfaceXY().x-start.x-10/a.workspace.scale)<.001);assert.ok(Math.abs(copy.getRelativeToSurfaceXY().y-start.y-1/a.workspace.scale)<.001);
  a.key('Enter');await h.frames();assert.ok(a.workspace.getBlockById(copy.id));a.engine.undo();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
  a.begin(a.original,{keyboard:true});a.key('Escape');await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
 }finally{await a.close();}
});

check('hats shadows and locked blocks cannot be duplicated',async()=>{
 const a=await app();try{
  const before=workspaceState(a.workspace);
  for(const block of [a.hat,a.otherHat,a.original.getInputTargetBlock('COUNT')]){assert.equal(a.menu().preconditionFn({block}),'hidden');assert.equal(a.menu().callback({block}),false);}
  a.original.setMovable(false);assert.equal(a.menu().callback({block:a.original}),false);a.original.setMovable(true);
  a.original.setDeletable(false);assert.equal(a.menu().callback({block:a.original}),false);a.original.setDeletable(true);
  assert.deepEqual(workspaceState(a.workspace),before);assert.equal(a.hat.nextConnection,null);assert.equal(a.otherHat.nextConnection,null);
 }finally{await a.close();}
});

check('cancel button, blur and undo remove pending copies without modifying authored state',async()=>{
 const a=await app();try{
  const before=workspaceState(a.workspace);
  a.begin();a.host.querySelector('[aria-label="Отменить дублирование"]').click();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
  a.begin();h.window.dispatchEvent(new h.window.Event('blur'));await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
  a.begin();a.engine.undo();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);assert.equal(a.workspace.getUndoStack().length,0);
  for(const key of ['Delete','Backspace']){a.begin();a.key(key);await h.frames();assert.deepEqual(workspaceState(a.workspace),before);}
 }finally{await a.close();}
});

check('real native context menu activation starts placement after its deferred UI callback',async()=>{
 const a=await app();try{
  const before=workspaceState(a.workspace),ids=new Set(a.workspace.getAllBlocks(false).map(block=>block.id));
  S.getFocusManager().focusNode(a.original);a.key('F10',{shiftKey:true});await h.frames();
  const item=[...h.document.querySelectorAll('.blocklyMenuItem')].find(item=>item.textContent==='Дублировать фрагмент');assert.ok(item);
  item.dispatchEvent(new TestPointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:440,clientY:180}));await h.frames();
  const copy=a.workspace.getTopBlocks(false).find(block=>!ids.has(block.id));assert.ok(copy);assert.equal(a.workspace.isDragging(),true);assert.equal(a.workspace.getUndoStack().length,0);
  a.pointer('pointerdown',510,260);a.pointer('pointerup',510,260);await h.frames();assert.ok(a.workspace.getBlockById(copy.id));assert.equal(a.workspace.isDragging(),false);
  a.engine.undo();await h.frames();assert.deepEqual(workspaceState(a.workspace),before);
 }finally{await a.close();}
});

check('stale deferred menu activation cannot recreate a fragment after its workspace is disposed',async()=>{
 const a=await app(),item=a.menu(),stale=a.original;
 S.getFocusManager().focusNode(a.original);a.key('F10',{shiftKey:true});await h.frames();
 const button=[...h.document.querySelectorAll('.blocklyMenuItem')].find(item=>item.textContent==='Дублировать фрагмент');assert.ok(button);
 button.dispatchEvent(new TestPointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:440,clientY:180}));
 await a.close();assert.equal(item.callback({block:stale}),false);assert.equal(h.document.querySelector('.ps-duplicate-placement'),null);
});

check('disposing a pending drag releases native resources and all placement listeners before another workspace opens',async()=>{
 const a=await app(),{copy}=a.begin();a.pointer('pointermove',510,270);await a.close();
 assert.equal(h.document.querySelector('.ps-duplicate-placement'),null);assert.equal(copy.isDeadOrDying(),true);
 h.document.dispatchEvent(new TestPointerEvent('pointermove',{clientX:550,clientY:300,bubbles:true}));h.document.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await h.frames();
 const b=await app();try{const before=workspaceState(b.workspace);b.pointer('pointerup',550,300);b.key('Enter');await h.frames();assert.deepEqual(workspaceState(b.workspace),before);assert.equal(b.workspace.getUndoStack().length,0);}finally{await b.close();}
});

after(()=>{
 const sourceChangedDuringRun=files.filter(file=>fileHash(file)!==sourceSha256[file]);
 const report={revision:26,suite:'program-duplicate-v26',passed:checks.filter(item=>item.passed).length,failed:checks.filter(item=>!item.passed).length,checks,sourceSha256,sourceChangedDuringRun,baseline,baselineOverrides,scope:'Real pinned Scratch WorkspaceSvg, context menu, serializer and Scratch ID utility, connection checker/preview, native dragger and native undo/redo. DOM pointer and keyboard events under explicit JSDOM layout/geometry doubles. Browser painting/hit testing and physical touch hardware are NOT_RUN here.'};
 writeFileSync(process.env.N1_REPORT_PATH||path.join(root,'assets/validation/program-duplicate-v26.json'),JSON.stringify(report,null,2)+'\n');
 h.dispose();for(const [key,descriptor]of Object.entries(previous))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];rmSync(temporary,{recursive:true,force:true});
 assert.deepEqual(sourceChangedDuringRun,[],'Sources changed during verification');
});
