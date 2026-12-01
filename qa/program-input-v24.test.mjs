import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {programPairEditV24} from '../src/program-text-editor-v18.js';
import {normalizeProgramV14,stepProgramV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';

const files=['src/program-editor-v14.js','src/program-text-editor-v18.js','src/program-input-v24.css','src/scratch-tap-insert-v24.js','src/scratch-workspace-v15.js','src/program-student-policy-v17.js','src/program-ui-state-v17.js','src/program-code-reference-v17.js','src/program-scratch-adapter-v15.js','src/program-runtime-v14.js','src/program-source-compiler-v17.js','src/program-source-runtime-v17.js','qa/scratch-dom-harness-v17.mjs','qa/program-input-v24.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(new URL('../'+file,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)])),checks=[],metrics={textTransactions:0,pairedLanguages:[],nativeInsertions:0,nativeFieldEdits:0,nativeUndoRedo:0};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const applied=(source,change)=>source.slice(0,change.from)+change.text+source.slice(change.to);
function model(mode='python',text=''){
 const robot=robotPresetConfig('user'),program=normalizeProgramV14({mode,control:'simple',textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}});
 if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text,generatedFrom:''};
 return {robot,program,circuit:{},sim:{running:false,time:0,distance:.42,lineAnalog:[512,512],lineSignals:[false,false],lineReflectance:[.5,.5],motorTelemetry:{left:{angleDeg:0,revolutions:0,powerW:0},right:{angleDeg:0,revolutions:0,powerW:0}}}};
}
function editorHarness(language='python',text=''){
 const dom=new JSDOM('<main id="editor"></main><button id="outside">Outside</button>',{pretendToBeVisual:true,virtualConsole:new VirtualConsole()}),container=dom.window.document.querySelector('#editor'),state=model(language,text),patches=[],history=[],redo=[];
 Object.defineProperties(container,{clientWidth:{value:390},clientHeight:{value:600}});
 const editor=createProgramV14(container,{state,mountScratch:false,onChange:patch=>{patches.push(patch);state.program=normalizeProgramV14({...state.program,...patch.program});}}),area=container.querySelector('.ps-code');
 // Model the public native edit boundary, including its synchronous input
 // event. Real browser undo is a separate release journey.
 dom.window.document.execCommand=(command,showUi,value)=>{
  const snapshot=()=>({value:area.value,start:area.selectionStart,end:area.selectionEnd});
  assert.equal(dom.window.document.activeElement,area,'native edit commands operate on the source textarea');
  if(command==='insertText'){
   history.push(snapshot());redo.length=0;metrics.textTransactions++;
   area.setRangeText(value,area.selectionStart,area.selectionEnd,'end');
  }else{
   assert.ok(['undo','redo'].includes(command));const from=command==='undo'?history:redo,to=command==='undo'?redo:history,previous=from.pop();if(!previous)return false;
   to.push(snapshot());area.value=previous.value;area.setSelectionRange(previous.start,previous.end);
  }
  area.dispatchEvent(new dom.window.InputEvent('input',{bubbles:true,inputType:command==='insertText'?'insertText':command==='undo'?'historyUndo':'historyRedo',data:value}));
  return true;
 };
 const h={dom,container,state,editor,area,patches,history,$:selector=>container.querySelector(selector),
  input(source,start=source.length,end=start){area.value=source;area.setSelectionRange(start,end);area.dispatchEvent(new dom.window.InputEvent('input',{bubbles:true,inputType:'insertText'}));},
  key(key,extra={}){const event=new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra});area.dispatchEvent(event);return event;},
  beforeinput(inputType,data=null,extra={}){const event=new dom.window.InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType,data,...extra});area.dispatchEvent(event);return event;},
  click(selector){h.$(selector).click();},
  popupAction(action){h.click('[data-action="code-settings"]');h.click('[data-code-edit="'+action+'"]');},
  close(){editor.dispose();dom.window.close();}};
 return h;
}

check('physical and virtual keyboards pair, wrap and remove delimiters without duplicate save transactions',()=>{
 for(const language of ['python','cpp']){
  const h=editorHarness(language);try{
   const before=h.patches.length;
   assert.equal(h.key('(').defaultPrevented,true);assert.equal(h.area.value,'()');assert.equal(h.area.selectionStart,1);
   assert.equal(h.patches.length,before+1);assert.equal(h.history.length,1,'the synchronous native input is saved once');
   assert.equal(h.beforeinput('deleteContentBackward').defaultPrevented,true);assert.equal(h.area.value,'');
   assert.equal(h.beforeinput('insertText','"').defaultPrevented,true);assert.equal(h.area.value,'""');assert.equal(h.area.selectionStart,1);
   const saves=h.patches.length,transactions=h.history.length;
   assert.equal(h.key('"').defaultPrevented,true);assert.equal(h.area.value,'""');assert.equal(h.area.selectionStart,2);
   assert.equal(h.patches.length,saves,'stepping over an existing closer is not a program change');assert.equal(h.history.length,transactions);
   h.input('speed = 35',8,10);assert.equal(h.beforeinput('insertText','(').defaultPrevented,true);
   assert.equal(h.area.value,'speed = (35)');assert.equal(h.area.value.slice(h.area.selectionStart,h.area.selectionEnd),'35');
   metrics.pairedLanguages.push(language);
  }finally{h.close();}
 }
});

check('comments, strings, paste, IME composition and native undo remain ordinary input',()=>{
 for(const language of ['python','cpp']){
  const h=editorHarness(language);try{
   for(const source of [language==='python'?'# note ':'// note ','print("word','value /* text']){
    if(language==='python'&&source.includes('/*'))continue;
    h.input(source);assert.equal(h.key('(').defaultPrevented,false);
   }
   h.input('');assert.equal(h.beforeinput('insertCompositionText','(',{isComposing:true}).defaultPrevented,false);
   assert.equal(h.beforeinput('insertText','(',{isComposing:true}).defaultPrevented,false);
   assert.equal(h.key('(',{isComposing:true}).defaultPrevented,false);
   assert.equal(h.beforeinput('insertFromPaste','(pasted)').defaultPrevented,false);
   assert.equal(h.beforeinput('insertText','(',{cancelable:false}).defaultPrevented,false);
   assert.equal(h.key('z',{ctrlKey:true}).defaultPrevented,false);assert.equal(h.key('z',{metaKey:true,shiftKey:true}).defaultPrevented,false);
   assert.equal(h.key('ArrowLeft').defaultPrevented,false);
   assert.equal(h.history.length,0);
  }finally{h.close();}
 }
 // An even number of preceding backslashes does not escape the closer.
 const source='"a\\\\"';assert.equal(programPairEditV24(source,source.length-1,source.length-1,'"','python').selectionStart,source.length);
});

check('screen-keyboard Enter and Backspace retain Python nesting and C++ brace layout',()=>{
 const py=editorHarness('python','def setup():');try{
  assert.equal(py.beforeinput('insertLineBreak').defaultPrevented,true);assert.equal(py.area.value,'def setup():\n    ');
  assert.equal(py.beforeinput('deleteContentBackward').defaultPrevented,true);assert.equal(py.area.value,'def setup():\n');
  py.input('def setup():\n    if True: # branch');py.beforeinput('insertParagraph');assert.equal(py.area.value,'def setup():\n    if True: # branch\n        ');
 }finally{py.close();}
 const cpp=editorHarness('cpp','void setup() {}');try{
  cpp.area.setSelectionRange(14,14);cpp.beforeinput('insertLineBreak');assert.equal(cpp.area.value,'void setup() {\n  \n}');assert.equal(cpp.area.selectionStart,17);
 }finally{cpp.close();}
});

check('indent and outdent preserve single-line selections and roundtrip whole selected lines',()=>{
 const original='def setup():\n    print(35)\n    wait(1)\ndef loop():\n    pass',start=original.indexOf('print'),end=start+'print(35)'.length;
 const h=editorHarness('python',original);try{
  h.area.setSelectionRange(start,end);h.key('Tab');assert.equal(h.area.value,original.replace('    print','        print'));
  assert.equal(h.area.value.slice(h.area.selectionStart,h.area.selectionEnd),'print(35)');
  h.key('Tab',{shiftKey:true});assert.equal(h.area.value,original);
  const from=original.indexOf('    print'),to=original.indexOf('def loop');h.area.setSelectionRange(from,to);
  h.popupAction('indent');assert.match(h.area.value,/        print\(35\)\n        wait\(1\)\ndef loop/);
  assert.equal(h.$('.ps-code-settings').hidden,true);assert.equal(h.dom.window.document.activeElement,h.area);
  h.popupAction('outdent');assert.equal(h.area.value,original);
  assert.equal(h.area.value.slice(h.area.selectionStart,h.area.selectionEnd),'    print(35)\n    wait(1)\n');
  assert.equal(h.$('.ps-toolbar [data-code-edit]'),null,'editing actions do not add a second toolbar');
 }finally{h.close();}
});

check('line comments roundtrip a real executable program with blank lines and preserve its line mapping',()=>{
 for(const language of ['python','cpp']){
  const source=language==='python'?'def setup():\n    print(35)\n\n    wait(0.02)\ndef loop():\n    pass':'void setup() {\n  Serial.begin(9600);\n  Serial.println(35);\n\n  wait(0.02);\n}\nvoid loop() {}',h=editorHarness(language,source);
  try{
   const from=source.indexOf('\n')+1,to=source.indexOf(language==='python'?'def loop':'\n}')+(language==='python'?0:1);
   h.area.setSelectionRange(from,to);h.key('/',{ctrlKey:true,code:'Slash'});
   assert.equal(h.area.value.split('\n').length,source.split('\n').length);assert.ok(h.area.value.includes(language==='python'?'    # print(35)':'  // Serial.println(35);'));
   h.popupAction('comment');assert.equal(h.area.value,source);
   const result=compileSourceProgramV17(h.area.value,language,{robot:h.state.robot});assert.equal(result.ok,true,result.error);
   h.state.sim.running=true;for(let index=0;index<8;index++){assert.equal(stepSourceProgramV17(h.state,.01).error,null);h.state.sim.time+=.01;}assert.deepEqual(h.state.sim.programRuntime.serial,['35'],language);
   assert.equal(h.state.program.codeDrafts[programCodeKeyV17(h.state.program,h.state.robot)].text,source);
  }finally{h.close();}
 }
});

check('touch command insertion retains the caret, drafts, and font choice across language switches',()=>{
 const source='def setup():\n    if True:\n        \ndef loop():\n    pass',h=editorHarness('python',source);try{
  const at=source.indexOf('\ndef loop');h.area.setSelectionRange(at,at);h.popupAction('command');
  assert.equal(h.$('.ps-reference').hidden,false);assert.equal(h.dom.window.document.activeElement,h.$('.ps-reference-search input'));
  h.click('[data-action="reference-expand"]');h.click('[data-snippet="wheels"]');
  assert.match(h.area.value,/if True:\n        motors.wheels\(40, 60\)\ndef loop/);assert.equal(h.$('.ps-reference').hidden,true);
  const edited=h.area.value;h.click('[data-action="code-settings"]');h.$('[data-code-font]').value='menlo';h.$('[data-code-font]').dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));h.click('[data-action="code-settings-close"]');
  const select=h.$('[data-representation]');select.value='simple:cpp';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));
  h.input('void setup() {\n  wait(0.02);\n}\nvoid loop() {}');const cpp=h.area.value;
  select.value='simple:python';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(h.area.value,edited);
  select.value='simple:cpp';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(h.area.value,cpp);
  assert.equal(h.state.program.editorLayout.codeFont,'menlo');
  select.value='simple:blocks';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(h.$('[data-code-edit-actions]').hidden,true);
 }finally{h.close();}
});

check('text undo and redo in the existing popup target the native edit transaction and save once',()=>{
 const h=editorHarness('python','print');try{
  h.area.setSelectionRange(5,5);h.key('(');assert.equal(h.area.value,'print()');
  const patches=h.patches.length;h.popupAction('undo');assert.equal(h.area.value,'print');assert.equal(h.area.selectionStart,5);assert.equal(h.patches.length,patches+1);
  h.popupAction('redo');assert.equal(h.area.value,'print()');assert.equal(h.area.selectionStart,6);assert.equal(h.patches.length,patches+2);
  assert.equal(h.state.program.codeDrafts[programCodeKeyV17(h.state.program,h.state.robot)].text,'print()');
  delete h.dom.window.document.execCommand;h.click('[data-action="code-settings"]');assert.equal(h.$('[data-code-edit="undo"]').disabled,true);assert.equal(h.$('[data-code-edit="redo"]').disabled,true);
 }finally{h.close();}
});

check('native palette activation preserves fields, chain connectivity and grouped undo/redo',async()=>{
 const root=path.resolve(new URL('../',import.meta.url).pathname),temporary=mkdtempSync(path.join(tmpdir(),'asa-input-v24-')),h=scratchDomHarnessV17(readFileSync(new URL('../src/program-input-v24.css',import.meta.url),'utf8'),{width:500,height:600}),errors=[],saved=[];
 const browserTypes=['FocusEvent','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement'],previousTypes=Object.fromEntries(browserTypes.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const key of browserTypes)Object.defineProperty(globalThis,key,{value:h.window[key],writable:true,configurable:true});
 h.window.addEventListener('error',event=>errors.push(event.error?.message||event.message));
 let engine;
 try{
  await build({stdin:{contents:"export {createScratchWorkspaceV15} from './src/scratch-workspace-v15.js';export * as ScratchBlocks from 'scratch-blocks';",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:path.join(temporary,'native.mjs')});
  const {createScratchWorkspaceV15,ScratchBlocks:S}=await import(path.join(temporary,'native.mjs'));
  S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
  h.container.innerHTML='<div class="ps-scratch"></div>';const host=h.container.firstChild,state=model('blocks');
  engine=createScratchWorkspaceV15(host,{control:'simple',robot:state.robot,program:state.program.workspace,onChange:value=>saved.push(value),onError:error=>errors.push(error.message)});
  await h.frames();
  const workspace=engine.workspace,palette=workspace.getFlyout().getWorkspace(),hat=workspace.getTopBlocks(false).find(block=>block.type==='robot_start');
  assert.ok(hat);assert.equal(workspace.getFlyout().autoClose,false);
  const template=type=>palette.getTopBlocks(false).find(block=>block.type===type);
  const tap=async type=>{const block=template(type);assert.ok(block,type+' must be visible in palette');S.Events.fire(new S.Events.Click(block,null,'block'));await h.frames();metrics.nativeInsertions++;};
  engine.setCategory('motion');await h.frames();const original=template('robot_motors'),templateId=original.id;
  await tap('robot_motors');
  const first=hat.getInputTargetBlock('DO');assert.equal(first.type,'robot_motors');assert.notEqual(first.id,templateId);
  assert.equal(Number(first.getInputTargetBlock('SPEED').getFieldValue('VALUE')),45);
  assert.equal(workspace.getFlyout().isVisible(),false,'a narrow screen reveals the inserted block after a tap');
  assert.ok(saved.length);assert.ok(host.querySelector('[role="status"]').textContent.includes('Добавлен блок'));
  engine.setCategory('control');await h.frames();await tap('asa_wait');const following=first.getNextBlock();assert.equal(following.type,'asa_wait');
  state.program=normalizeProgramV14({...state.program,workspace:engine.save()});state.sim.running=true;
  const runtime=stepProgramV14(state,.01);assert.equal(runtime.error,null);assert.equal(runtime.left,.45);assert.equal(runtime.right,.45);
  first.select();await h.frames();engine.setCategory('motion');await h.frames();workspace.clearUndo();
  await tap('robot_turn');const inserted=first.getNextBlock(),insertedId=inserted.id;
  assert.equal(inserted.type,'robot_turn');assert.equal(inserted.getNextBlock(),following);
  engine.undo();await h.frames();assert.equal(workspace.getBlockById(insertedId),null);assert.equal(first.getNextBlock(),following);
  engine.undo(true);await h.frames();assert.equal(first.getNextBlock().id,insertedId);assert.equal(first.getNextBlock().getNextBlock(),following);metrics.nativeUndoRedo++;

  engine.setCategory('motion');await h.frames();const flyoutMotor=template('robot_motors'),field=flyoutMotor.getInputTargetBlock('SPEED').getField('VALUE'),count=workspace.getAllBlocks(false).length;
  assert.equal(field.isClickableInFlyout(false),true,'native field gestures must remain edits rather than block clicks');
  field.showEditor();await h.frames();const input=h.document.querySelector('.blocklyHtmlInput');assert.ok(input,'native numeric editor opens');
  input.value='23';input.dispatchEvent(new h.window.Event('input',{bubbles:true}));
  input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true,cancelable:true}));S.WidgetDiv.hide();await h.frames();
  assert.equal(Number(field.getValue()),23);assert.equal(workspace.getAllBlocks(false).length,count,'editing a flyout number cannot add a block');metrics.nativeFieldEdits++;
  hat.select();await h.frames();const rootCard=flyoutMotor.getSvgRoot();assert.equal(rootCard.getAttribute('role'),'button');assert.equal(rootCard.getAttribute('tabindex'),'0');
  rootCard.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await h.frames();metrics.nativeInsertions++;
  let tail=hat.getInputTargetBlock('DO');while(tail.getNextBlock())tail=tail.getNextBlock();
  assert.equal(tail.type,'robot_motors');assert.equal(Number(tail.getInputTargetBlock('SPEED').getFieldValue('VALUE')),23);

  // Clicking an expression is never permission to replace the selected value.
  const number=first.getInputTargetBlock('SPEED'),numberId=number.id;number.select();await h.frames();engine.setCategory('data');await h.frames();
  const beforeIds=new Set(workspace.getAllBlocks(false).map(block=>block.id));await tap('asa_number');
  assert.equal(first.getInputTargetBlock('SPEED').id,numberId);assert.equal(Number(first.getInputTargetBlock('SPEED').getFieldValue('VALUE')),45);
  const detached=workspace.getTopBlocks(false).find(block=>!beforeIds.has(block.id));assert.equal(detached.type,'asa_number');assert.equal(detached.getParent(),null);
  const afterTap=workspace.getAllBlocks(false).length;S.Events.fire(new S.Events.Click(first,null,'block'));await h.frames();assert.equal(workspace.getAllBlocks(false).length,afterTap,'main-workspace clicks do not copy blocks');
  assert.deepEqual(errors,[]);
  engine.dispose();engine=null;assert.equal(host.querySelector('.ps-block-insert-announcement'),null);
 }finally{engine?.dispose();h.dispose();for(const [key,descriptor]of Object.entries(previousTypes))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];rmSync(temporary,{recursive:true,force:true});}
});

after(()=>{
 const sourceChangedDuringRun=files.filter(file=>sha(file)!==sourceSha256[file]);
 writeFileSync(new URL('../assets/validation/program-input-v24.json',import.meta.url),JSON.stringify({revision:24,suite:'program-input-v24',passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,metrics,sourceSha256,sourceChangedDuringRun,scope:'Editor DOM events with physical and virtual keyboard input paths; real pinned Scratch WorkspaceSvg, public serialization, connections, native numeric editor and grouped undo/redo under the JSDOM geometry boundary. Native CLICK events are dispatched at the gesture boundary. Browser hit-testing, browser text undo, on-screen keyboard UI, pixels and physical touch devices require separate browser/device journeys.'},null,2)+'\n');
 assert.deepEqual(sourceChangedDuringRun,[],'Sources changed during focused verification');
});
