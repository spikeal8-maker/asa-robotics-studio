import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),temporary=mkdtempSync(path.join(tmpdir(),'asa-observer-v29-'));
const bundled=await build({stdin:{contents:"export {createProgramObserverV29,programObserverSourceV29} from './src/program-observer-v29.js';export {createScratchWorkspaceV15} from './src/scratch-workspace-v15.js';export {normalizeProgramV14,templateProgramV19,generateProgramCodeV14} from './src/program-runtime-v14.js';export {programToScratchStateV15,scratchStateToProgramV15} from './src/program-scratch-adapter-v15.js';export {programCodeKeyV17,PROGRAM_CODE_FONTS_V24} from './src/program-ui-state-v17.js';export {prepareSourceProgramV17} from './src/program-source-runtime-v17.js';export * as S from 'scratch-blocks';",resolveDir:root},bundle:true,format:'esm',platform:'node',metafile:true,outfile:path.join(temporary,'native.mjs')});
const sourceFiles=[...new Set([...Object.keys(bundled.metafile.inputs).filter(file=>file.startsWith('src/')||file.startsWith('assets/')), 'src/program-observer-v29.css','qa/program-observer-v29.test.mjs','qa/scratch-dom-harness-v17.mjs','package-lock.json'])].sort();
const sha=value=>createHash('sha256').update(value).digest('hex'),fileHash=file=>sha(readFileSync(path.join(root,file))),sourceSha256=Object.fromEntries(sourceFiles.map(file=>[file,fileHash(file)])),checks=[];
const h=scratchDomHarnessV17(readFileSync(path.join(root,'src/program-observer-v29.css'),'utf8'),{width:420,height:600});
h.window.Element.prototype.checkVisibility=function(){return this.isConnected&&!this.closest('[hidden]');};
const types=['FocusEvent','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','PointerEvent','IntersectionObserver'],previous=Object.fromEntries(types.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
class TestPointerEvent extends h.window.MouseEvent{constructor(type,options={}){super(type,options);Object.defineProperties(this,{pointerId:{value:options.pointerId??1},pointerType:{value:options.pointerType||'mouse'},isPrimary:{value:true}});}}
h.window.PointerEvent=TestPointerEvent;for(const key of types.slice(0,5))Object.defineProperty(globalThis,key,{value:h.window[key],writable:true,configurable:true});
const intersections=[];globalThis.IntersectionObserver=class{constructor(callback){this.callback=callback;this.disconnected=false;intersections.push(this);}observe(target){this.target=target;}disconnect(){this.disconnected=true;}visible(value){this.callback([{target:this.target,isIntersecting:value}]);}};
const {S,createProgramObserverV29,programObserverSourceV29,createScratchWorkspaceV15,normalizeProgramV14,templateProgramV19,generateProgramCodeV14,programToScratchStateV15,scratchStateToProgramV15,programCodeKeyV17,PROGRAM_CODE_FONTS_V24,prepareSourceProgramV17}=await import(pathToFileURL(path.join(temporary,'native.mjs')).href);
S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
const browserErrors=[];h.window.addEventListener('error',event=>browserErrors.push(event.error?.message||event.message));
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const empty=()=>templateProgramV19('empty','simple'),stateFor=(raw={},robot={parts:{}})=>({robot,program:normalizeProgramV14({mode:'blocks',control:'simple',workspace:empty(),...raw}),sim:{running:false,paused:false}});
const serialized=workspace=>S.serialization.workspaces.save(workspace),history=workspace=>[workspace.getUndoStack(),workspace.getRedoStack()].map(events=>events.map(event=>event.toJson()));
async function app(state=stateFor(),options={}){
 h.setWidth(420);const host=h.document.createElement('div');h.container.append(host);const errors=[],observer=createProgramObserverV29(host,state,{...options,onError:error=>errors.push(error.message)});await h.frames(9);
 return {host,state,observer,errors,workspace:()=>S.Workspace.getById(observer.getRenderStats().workspaceId),async close(){observer.dispose();await h.frames(2);host.remove();assert.deepEqual(errors,[]);assert.deepEqual(browserErrors,[]);assert.equal(S.Events.isEnabled(),true);}};
}
function fitted(observer){
 const fit=observer.getRenderStats().fit;assert.ok(fit);const {bounds,scale,scroll:[x,y],width,height}=fit;
 assert.ok(bounds.left*scale+x>=11.9,'leftmost block must remain inside the preview');assert.ok(bounds.right*scale+x<=width-11.9,'rightmost block must remain inside the preview');
 assert.ok(bounds.top*scale+y>=11.9,'topmost block must remain inside the preview');assert.ok(bounds.bottom*scale+y<=height-11.9,'bottommost block must remain inside the preview');return fit;
}
function authored(control='simple'){
 const graph=templateProgramV19('square',control),scratch=programToScratchStateV15(graph,control);
 scratch.blocks.blocks[0].inputs.DO.block.icons={comment:{text:'Комментарий автора — сохранить',collapsed:false,x:220,y:0,width:160,height:80}};
 scratch.blocks.blocks[0].x=-1600;scratch.blocks.blocks[0].y=-900;scratch.blocks.blocks[1].x=2400;scratch.blocks.blocks[1].y=1300;
 scratch.blocks.blocks.push({type:'asa_comment',id:'detached-comment',x:1700,y:-800,fields:{TEXT:'Авторская заметка — продолжение'}});
 return scratchStateToProgramV15(scratch);
}

for(const control of ['simple','arduino'])check(control+' shows the real native graph read-only, preserving IDs, detached blocks and authored positions',async()=>{
 const state=stateFor({control,workspace:authored(control)}),before=structuredClone(state),a=await app(state);
 try{
  const workspace=a.workspace();assert.ok(workspace);assert.equal(workspace.options.readOnly,true);assert.equal(a.observer.readOnly,true);assert.equal(a.observer.flush(),true);
  assert.equal(workspace.getFlyout(),null);assert.equal(a.host.querySelector('.blocklyToolboxDiv,.blocklyTrash,.blocklyZoom,button,textarea:not([readonly]),select,input,[contenteditable="true"]'),null);
  const expected=programToScratchStateV15(state.program.workspace,control),ids=[];function collect(value){if(value&&typeof value==='object'){if(value.id)ids.push(value.id);Object.values(value).forEach(collect);}}collect(expected);
  for(const id of ids)assert.ok(workspace.getBlockById(id),'native ID '+id+' is preserved');
  assert.equal(workspace.getBlockById('detached-comment').getFieldValue('TEXT'),'Авторская заметка — продолжение');
  assert.equal(workspace.getBlockById(expected.blocks.blocks[0].inputs.DO.block.id).getCommentText(),'Комментарий автора — сохранить');
  const bubble=workspace.getBlockById(expected.blocks.blocks[0].inputs.DO.block.id).getIcon(S.icons.IconType.COMMENT).getBubble();assert.equal(bubble.isEditable(),false);assert.equal(bubble.isMovable(),false);assert.equal(a.host.querySelector('textarea').readOnly,true);
  for(const block of workspace.getAllBlocks(false)){assert.equal(block.isEditable(),false);assert.equal(block.isMovable(),false);assert.equal(block.isDeletable(),false);}
  for(const block of expected.blocks.blocks)assert.deepEqual({...workspace.getBlockById(block.id).getRelativeToSurfaceXY()},{x:block.x,y:block.y});
  assert.equal(workspace.getUndoStack().length,0);assert.deepEqual(state,before);
 }finally{await a.close();}
});

check('whole off-origin native graph fits on opening and resize without moving authored blocks',async()=>{
 const state=stateFor({workspace:authored()}),before=structuredClone(state),a=await app(state);
 try{fitted(a.observer);const nativeBefore=serialized(a.workspace());h.setWidth(180);a.observer.resize();await h.frames();const fit=fitted(a.observer);assert.ok(fit.scale<.1);assert.deepEqual(serialized(a.workspace()),nativeBefore);assert.deepEqual(state,before);}finally{await a.close();}
});

check('tall connected fragments fit below the editable workspace minimum zoom and empty containers stay visible',async()=>{
 const graph=empty();graph.loop=Array.from({length:70},(_,index)=>({id:'wait-'+index,type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:{type:'asa_number',fields:{VALUE:.1+index/100}}},body:[],elseBody:[]}));
 const a=await app(stateFor({workspace:graph}));try{const fit=fitted(a.observer);assert.ok(fit.scale<.3);assert.equal(a.workspace().getTopBlocks(false).length,2);assert.equal(a.workspace().getAllBlocks(false).filter(block=>block.type==='asa_wait').length,70);}finally{await a.close();}
 const b=await app();try{assert.deepEqual(b.workspace().getTopBlocks(false).map(block=>block.type).sort(),['robot_forever','robot_start']);fitted(b.observer);}finally{await b.close();}
});

check('opening, fitting and disposing the observer preserve the active editor focus, graph, scale and undo/redo',async()=>{
 h.setWidth(1100);const editorHost=h.document.createElement('div');editorHost.className='ps-scratch';h.container.append(editorHost);const saved=[],engine=createScratchWorkspaceV15(editorHost,{control:'simple',program:templateProgramV19('square','simple'),onChange:value=>saved.push(value)});
 await h.frames();engine.workspace.setScale(1.2);const value=engine.workspace.getAllBlocks(false).find(block=>block.type==='asa_number');value.setFieldValue('9','VALUE');await h.frames();engine.undo();await h.frames();
 value.select();S.getFocusManager().focusNode(value);const before={graph:serialized(engine.workspace),scale:engine.workspace.scale,x:engine.workspace.scrollX,y:engine.workspace.scrollY,history:history(engine.workspace),focus:S.getFocusManager().getFocusedNode(),selection:S.getSelected()?.id,main:S.getMainWorkspace(),saved:saved.length};assert.equal(before.selection,value.id);
 const a=await app(stateFor({workspace:authored()}));try{
  assert.equal(S.getMainWorkspace()?.id,before.main?.id);assert.equal(S.getFocusManager().getFocusedNode()?.id,before.focus?.id);assert.equal(S.getSelected()?.id,before.selection);a.observer.resize();await h.frames();assert.equal(a.observer.flush(),true);
  assert.deepEqual(serialized(engine.workspace),before.graph);assert.equal(engine.workspace.scale,before.scale);assert.equal(engine.workspace.scrollX,before.x);assert.equal(engine.workspace.scrollY,before.y);assert.deepEqual(history(engine.workspace),before.history);assert.equal(saved.length,before.saved);a.observer.dispose();await h.frames();assert.equal(S.getSelected()?.id,before.selection);assert.equal(S.getMainWorkspace()?.id,before.main?.id);
 }finally{await a.close();engine.dispose();editorHost.remove();await h.frames();}
});

check('native delete, field activation, external clipboard and duplication cannot edit the observer',async()=>{
 const a=await app(stateFor({workspace:authored()}));try{
  const workspace=a.workspace(),before=serialized(workspace),block=workspace.getBlockById('detached-comment');S.getFocusManager().focusNode(block);
  for(const key of ['Delete','Backspace','ArrowRight','Enter'])a.host.dispatchEvent(new h.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  block.getSvgRoot().dispatchEvent(new TestPointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:60,clientY:100}));block.getSvgRoot().dispatchEvent(new h.window.MouseEvent('dblclick',{bubbles:true,cancelable:true}));
  for(const name of ['copy','cut','paste'])assert.equal(S.ShortcutRegistry.registry.getRegistry()[name].preconditionFn(workspace),false);
  const duplicate=S.ContextMenuRegistry.registry.getItem('blockDuplicate');assert.notEqual(duplicate?.preconditionFn({block}),'enabled');await h.frames();assert.equal(h.document.querySelector('.blocklyHtmlInput'),null);assert.deepEqual(serialized(workspace),before);assert.deepEqual(history(workspace),[[],[]]);
 }finally{await a.close();}
});

check('rendering a second workspace does not close an unfinished numeric field in the main editor',async()=>{
 h.setWidth(1100);const editorHost=h.document.createElement('div');editorHost.className='ps-scratch';h.container.append(editorHost);const engine=createScratchWorkspaceV15(editorHost,{control:'simple',program:templateProgramV19('square','simple')});await h.frames();
 const field=engine.workspace.getAllBlocks(false).find(block=>block.type==='asa_number').getField('VALUE');field.showEditor();await h.frames();const input=h.document.querySelector('.blocklyHtmlInput');assert.ok(input);input.value='23';input.dispatchEvent(new h.window.Event('input',{bubbles:true}));
 const a=await app();try{assert.equal(field.isBeingEdited_,true);assert.equal(S.WidgetDiv.isVisible(),true);assert.equal(h.document.querySelector('.blocklyHtmlInput')===input,true);assert.equal(input.value,'23');a.observer.dispose();await h.frames();assert.equal(field.isBeingEdited_,true);assert.equal(h.document.querySelector('.blocklyHtmlInput')===input,true);}finally{await a.close();S.WidgetDiv.hide();engine.dispose();editorHost.remove();await h.frames();}
});

check('runtime highlighting follows actual block IDs without reloading or fitting on each frame',async()=>{
 const a=await app(stateFor({workspace:authored()}));try{
  const block=a.workspace().getAllBlocks(false).find(item=>item.type==='asa_wait');a.state.sim.running=true;a.state.sim.programRuntime={activeId:block.id};a.observer.setState(a.state);await h.frames();
  assert.match(block.getSvgRoot().getAttribute('class'),/blocklyHighlighted/);const before=a.observer.getRenderStats();
  for(let i=0;i<80;i++){a.state.sim.time=i/60;a.state.sim.distance=i;a.state.sim.motorTelemetry={left:{turns:i}};a.observer.setState(a.state);}await h.frames();assert.deepEqual(a.observer.getRenderStats(),before);
  a.state.sim.paused=true;a.state.sim.running=false;a.observer.setState(a.state);await h.frames();assert.match(block.getSvgRoot().getAttribute('class'),/blocklyHighlighted/);
  a.state.sim.paused=false;a.observer.setState(a.state);await h.frames();assert.doesNotMatch(block.getSvgRoot().getAttribute('class'),/blocklyHighlighted/);assert.equal(a.observer.getRenderStats().nativeLoads,1);
 }finally{await a.close();}
});

check('robot capabilities refresh independently of sensor telemetry, including changed sensor configuration',async()=>{
 const state=stateFor({}, {manipulator:{kind:'articulated',sensors:{distance:false}}}),a=await app(state);try{
  assert.equal(a.workspace().asaCapabilitiesV20.distance,false);state.robot.manipulator.sensors.distance=true;a.observer.setState(state);await h.frames();assert.equal(a.workspace().asaCapabilitiesV20.distance,true);assert.equal(a.observer.getRenderStats().nativeLoads,2);
  state.robot.sensorLayoutV27={version:1,ranges:[{id:'range-front-1',part:'sensor-hcsr04',pins:{trig:9,echo:10},connected:true}],rearLineCount:0};a.observer.setState(state);await h.frames();assert.equal(a.observer.getRenderStats().nativeLoads,3);const stats=a.observer.getRenderStats();
  for(let i=0;i<30;i++){state.sim.rangeSensorsV27={'range-front-1':{distanceCm:i}};a.observer.setState(state);}await h.frames();assert.deepEqual(a.observer.getRenderStats(),stats);
 }finally{await a.close();}
});

check('all sixteen independent family/control/language drafts are selected without generating or rewriting them',async()=>{
 const families=[['mobile',{parts:{}}],['arm-articulated',{manipulator:{kind:'articulated'}}],['arm-articulated-long',{manipulator:{kind:'articulated',profile:'long-reach'}}],['arm-parallel',{manipulator:{kind:'parallel'}}]],drafts={};
 for(const [family]of families)for(const control of ['simple','arduino'])for(const mode of ['python','cpp'])drafts[family+':'+control+':'+mode]={text:'// '+family+' '+control+' '+mode+'\nНеисправный текст — сохранить',generatedFrom:'independent'};
 const before=structuredClone(drafts),a=await app(stateFor({mode:'python',codeDrafts:drafts,textStartMode:'blank'}));try{
  for(const [family,robot]of families)for(const control of ['simple','arduino'])for(const mode of ['python','cpp']){
   const state=stateFor({mode,control,codeDrafts:drafts,textStartMode:'blank'},robot),key=family+':'+control+':'+mode;assert.equal(programObserverSourceV29(state).source,drafts[key].text);a.observer.setState(state);await h.frames(2);assert.equal(a.host.querySelector('.po-code').textContent,drafts[key].text);assert.equal(a.host.querySelector('.po-source').getAttribute('aria-label'),(mode==='python'?'Python':'C++')+', только просмотр');assert.equal(a.host.querySelector('.po-blocks').hidden,true);
  }assert.deepEqual(drafts,before);assert.equal(a.observer.getRenderStats().nativeLoads,0);
 }finally{await a.close();}
});

check('source fallback respects blank and legacy modes, and prepared source remains the visible authority',async()=>{
 const state=stateFor({mode:'python',workspace:templateProgramV19('straight'),textStartMode:'blank'}),before=structuredClone(state);assert.equal(programObserverSourceV29(state).source,'');assert.deepEqual(state,before);
 state.program.textStartMode='legacy-generated';assert.equal(programObserverSourceV29(state).source,generateProgramCodeV14(state.program,state.robot,'python'));
 const compiled=prepareSourceProgramV17(state);assert.equal(compiled.ok,true);state.sim.running=true;assert.equal(programObserverSourceV29(state).source,compiled.source);
 const key=programCodeKeyV17(state.program,state.robot);state.program.codeDrafts[key]={text:'if ??? Нельзя запустить',generatedFrom:''};assert.equal(programObserverSourceV29(state).source,'if ??? Нельзя запустить');
 const a=await app(state);try{assert.equal(a.host.querySelector('.po-code').textContent,'if ??? Нельзя запустить');assert.equal(a.observer.getRenderStats().nativeLoads,0);assert.equal(a.host.querySelector('.po-blocks').hidden,true);}finally{await a.close();}
});

check('Cyrillic, tabs, long and empty lines stay exact, escaped and numbered with existing font preferences',async()=>{
 const text='print("<img src=x onerror=alert(1)> — Кириллица")\n\n\t# '+('длинная строка '.repeat(400))+'\n',state=stateFor({mode:'python',editorLayout:{codeFont:'courier',codeFontSize:22},codeDrafts:{'mobile:simple:python':{text}}}),before=structuredClone(state),a=await app(state);
 try{assert.equal(a.host.querySelector('.po-code').textContent,text);assert.equal(a.host.querySelector('.po-line-numbers').textContent,'1\n2\n3\n4');assert.equal(a.host.querySelectorAll('.po-code-line').length,4);assert.ok(a.host.querySelector('.po-token-string'));assert.ok(a.host.querySelector('.po-token-comment'));assert.equal(a.host.querySelector('img,script,textarea,input'),null);assert.equal(a.host.style.getPropertyValue('--po-code-size'),'22px');assert.equal(a.host.style.getPropertyValue('--po-code-font'),PROGRAM_CODE_FONTS_V24.find(font=>font.id==='courier').family);assert.deepEqual(state,before);}finally{await a.close();}
});

check('text scroll and selection survive runtime updates and resize, with diagnostic lines highlighted only when known',async()=>{
 const state=stateFor({mode:'cpp',codeDrafts:{'mobile:simple:cpp':{text:'void setup() {\n\twrong();\n}\nvoid loop() {}\n'}}}),a=await app(state);
 try{
  const host=a.host.querySelector('.po-source'),code=a.host.querySelector('.po-code'),first=code.firstChild;host.scrollTop=88;host.scrollLeft=72;const range=h.document.createRange();range.selectNodeContents(first);h.window.getSelection().addRange(range);const selection=h.window.getSelection().toString();
  state.sim.programRuntime={error:'Неизвестная команда',diagnostics:[{line:2,message:'Неизвестная команда'}]};a.observer.setState(state);a.observer.resize();await h.frames();assert.equal(code.firstChild,first);assert.equal(h.window.getSelection().toString(),selection);assert.equal(host.scrollTop,88);assert.equal(host.scrollLeft,72);assert.equal(code.querySelector('.is-error').dataset.line,'2');
  state.sim.programRuntime.diagnostics=[];a.observer.setState(state);await h.frames();assert.equal(code.querySelector('.is-error'),null);assert.equal(a.observer.getRenderStats().textRenders,1);h.window.getSelection().removeAllRanges();
 }finally{await a.close();}
});

check('inactive views defer latest source work and resume once without changing stored drafts',async()=>{
 const state=stateFor(),a=await app(state,{active:false});try{
  assert.equal(a.observer.getRenderStats().nativeLoads,0);const text=stateFor({mode:'python',codeDrafts:{'mobile:simple:python':{text:'print("последний источник")'}}}),before=structuredClone(text);for(let i=0;i<50;i++)a.observer.setState(text);a.observer.resize();await h.frames();assert.equal(a.observer.getRenderStats().textRenders,0);assert.equal(a.observer.getRenderStats().renders,0);
  a.observer.setActive(true);await h.frames();assert.equal(a.host.querySelector('.po-code').textContent,'print("последний источник")');assert.equal(a.observer.getRenderStats().textRenders,1);assert.equal(a.observer.getRenderStats().nativeLoads,0);assert.deepEqual(text,before);
 }finally{await a.close();}
});

check('offscreen and document-hidden observers do no presentation work and resume the latest source',async()=>{
 const a=await app(stateFor({mode:'python',codeDrafts:{'mobile:simple:python':{text:'first'}}}));try{
  const intersection=intersections.find(item=>item.target===a.host);intersection.visible(false);const before=a.observer.getRenderStats();a.state.program.codeDrafts['mobile:simple:python'].text='second';a.observer.setState(a.state);await h.frames();assert.equal(a.observer.getRenderStats().textRenders,before.textRenders);assert.equal(a.host.querySelector('.po-code').textContent,'first');intersection.visible(true);await h.frames();assert.equal(a.host.querySelector('.po-code').textContent,'second');
  Object.defineProperty(h.document,'hidden',{value:true,configurable:true});h.document.dispatchEvent(new h.window.Event('visibilitychange'));a.state.program.codeDrafts['mobile:simple:python'].text='third';a.observer.setState(a.state);await h.frames();assert.equal(a.host.querySelector('.po-code').textContent,'second');Object.defineProperty(h.document,'hidden',{value:false,configurable:true});h.document.dispatchEvent(new h.window.Event('visibilitychange'));await h.frames();assert.equal(a.host.querySelector('.po-code').textContent,'third');
 }finally{delete h.document.hidden;await a.close();}
});

check('dispose cancels queued mounts and releases native resources without resurrecting detached DOM',async()=>{
 const host=h.document.createElement('div');h.container.append(host);const observer=createProgramObserverV29(host,stateFor());observer.dispose();await h.frames();assert.equal(host.children.length,0);assert.equal(observer.getRenderStats().workspaceId,null);observer.setState(stateFor());observer.setActive(true);observer.resize();await h.frames();assert.equal(host.children.length,0);host.remove();
 const a=await app(),id=a.observer.getRenderStats().workspaceId,intersection=intersections.find(item=>item.target===a.host);await a.close();assert.equal(S.Workspace.getById(id),null);assert.equal(intersection.disconnected,true);intersection.visible(true);await h.frames();assert.equal(S.Workspace.getById(id),null);
});

check('a late native loader completion cannot resurrect a disposed observer',async()=>{
 const host=h.document.createElement('div');h.container.append(host);const request=globalThis.requestAnimationFrame;let observer,disposedInCallback=false;
 globalThis.requestAnimationFrame=callback=>request(time=>{callback(time);if(observer&&!disposedInCallback){disposedInCallback=true;observer.dispose();}});
 try{observer=createProgramObserverV29(host,stateFor());await h.frames();assert.equal(disposedInCallback,true);assert.equal(observer.getRenderStats().workspaceId,null);assert.equal(observer.getRenderStats().nativeLoads,0);assert.equal(host.children.length,0);}finally{globalThis.requestAnimationFrame=request;observer?.dispose();host.remove();}
});

check('source navigation is contained while save shortcuts remain available to the owning application',async()=>{
 const a=await app(stateFor({mode:'python'})),keys=[];const listener=event=>keys.push(event.key);h.document.addEventListener('keydown',listener);try{const target=a.host.querySelector('.po-source');for(const key of ['ArrowDown','Home','End','PageDown',' ','Delete','Backspace'])target.dispatchEvent(new h.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));target.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));assert.deepEqual(keys,['s']);assert.equal(a.observer.flush(),true);}finally{h.document.removeEventListener('keydown',listener);await a.close();}
});

after(()=>{
 const sourceChangedDuringRun=sourceFiles.filter(file=>fileHash(file)!==sourceSha256[file]);
 writeFileSync(process.env.OBSERVER_REPORT_PATH||path.join(root,'assets/validation/program-observer-v29.json'),JSON.stringify({revision:29,suite:'program-observer-v29',passed:checks.filter(item=>item.passed).length,failed:checks.filter(item=>!item.passed).length,checks,sourceSha256,sourceChangedDuringRun,scope:'Real pinned Scratch native workspace, serializer, rendering queue, bounds, fields, focus, history and clipboard policy; real program normalization, code selection and tokenizer. JSDOM supplies explicit DOM/SVG geometry doubles. Browser painting, physical touch, final integrated main callback and owner acceptance are NOT_RUN here.'},null,2)+'\n');
 h.dispose();for(const [key,descriptor]of Object.entries(previous))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];rmSync(temporary,{recursive:true,force:true});assert.deepEqual(sourceChangedDuringRun,[],'Sources changed during verification');
});
