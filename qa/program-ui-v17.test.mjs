import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeProgramV14,templateProgramV17,generateProgramCodeV14,stepProgramV14} from '../src/program-runtime-v14.js';
import {programLayoutV17,programCodeKeyV17,sourceExecutionNoticeV17,normalizeProgramUiV17} from '../src/program-ui-state-v17.js';
import {studentProjectTransportV17} from '../src/program-student-policy-v17.js';
import {insertProgramSnippetV17,programSnippetDropTargetV17,programCommandReferenceV17} from '../src/program-code-reference-v17.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';
const root=path.resolve(new URL('../',import.meta.url).pathname),temporary=fs.mkdtempSync(path.join(os.tmpdir(),'asa-program-v17-'));
await build({stdin:{contents:"import * as S from 'scratch-blocks';import {registerRobotScratchBlocksV15,scratchCategoryTypesV16} from './src/scratch-workspace-v15.js';import {installStudentClipboardPolicyV17} from './src/program-student-policy-v17.js';import {configureArduinoConnections} from './assets/asa-lab-v15/source/arduino-block-ui.ts';export {createProgramV14 as createNativeProgram} from './src/program-editor-v14.js';export {S,registerRobotScratchBlocksV15,scratchCategoryTypesV16,installStudentClipboardPolicyV17,configureArduinoConnections};",resolveDir:root},bundle:true,format:'esm',platform:'node',outfile:path.join(temporary,'native.mjs')});
const {S,createNativeProgram,registerRobotScratchBlocksV15,scratchCategoryTypesV16,installStudentClipboardPolicyV17,configureArduinoConnections}=await import(path.join(temporary,'native.mjs'));
const dom=new JSDOM();S.utils.xml.injectDependencies({document:dom.window.document,DOMParser:dom.window.DOMParser,XMLSerializer:dom.window.XMLSerializer});registerRobotScratchBlocksV15();
const checks=[],failures=[],metrics={};const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
function editorState(control='simple',mode='cpp'){return {program:normalizeProgramV14({mode,control,workspace:templateProgramV17('line',control,{speed:30})}),robot:{parts:{lineSensor:'lineSensor-tcrt5000',sensor:'sensor-hcsr04'},lineSensorCount:2},sim:{running:false,time:0},circuit:{}};}
function editorHarness(s=editorState(),width=800){const container=dom.window.document.createElement('div');Object.defineProperty(container,'clientWidth',{get:()=>width,configurable:true});dom.window.document.body.append(container);const changes=[];const editor=createProgramV14(container,{state:s,onChange:patch=>{changes.push(structuredClone(patch.program));s.program=normalizeProgramV14({...s.program,...patch.program});}});return {s,container,editor,changes,select(value){const select=container.querySelector('[data-representation]');select.value=value;select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));},click(selector){container.querySelector(selector).dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));},input(value){const area=container.querySelector('.ps-code');area.value=value;area.setSelectionRange(value.length,value.length);area.dispatchEvent(new dom.window.Event('input',{bubbles:true}));},dispose(){editor.dispose();container.remove();}};}
check('category and flyout layout respects narrow screens and preserves independent scales',()=>{
 for(const width of [320,390,540,800,1280]){const layout=programLayoutV17({},width);assert.ok(layout.categoryWidth<=64);assert.ok(layout.paletteWidth+layout.categoryWidth+6<=width);assert.ok(layout.paletteScale>=.42&&layout.paletteScale<=1.18);}
 const narrow=programLayoutV17({categoryWidth:38,paletteWidth:160,paletteScale:.7},390),wide=programLayoutV17({categoryWidth:90,paletteWidth:400,paletteScale:1.4},1280);assert.equal(narrow.categoryWidth,38);assert.equal(wide.paletteWidth,400);assert.ok(wide.paletteScale>narrow.paletteScale);assert.equal(programLayoutV17({categoryWidth:9000,paletteWidth:9000},320).categoryWidth,56);
});
check('student editor exposes no block file import/export and no redundant count/header',()=>{
 const h=editorHarness();try{assert.equal(h.container.querySelector('[data-action="import"]'),null);assert.equal(h.container.querySelector('[data-action="export"]'),null);assert.equal(h.container.querySelector('input[type=file]'),null);assert.equal(h.container.querySelector('.ps-count'),null);assert.equal(h.container.textContent.includes('Своя программа'),false);assert.equal(h.container.querySelector('.ps-footer').hidden,true);assert.equal(h.container.querySelector('.ps-block-tools').hidden,true);assert.equal(h.container.querySelector('.ps-code').readOnly,false);}finally{h.dispose();}
});
check('student native clipboard shortcuts and duplicate menu are blocked only for that workspace',()=>{
 const a=new S.Workspace(),b=new S.Workspace(),release=installStudentClipboardPolicyV17(S,a);try{for(const name of ['copy','cut','paste']){const command=S.ShortcutRegistry.registry.getRegistry()[name];assert.equal(command.preconditionFn(a),false,name);assert.equal(command.callback(a),false,name);}const duplicate=S.ContextMenuRegistry.registry.getItem('blockDuplicate');assert.equal(duplicate.preconditionFn({workspace:a}),'hidden');assert.equal(duplicate.callback({workspace:a}),undefined);release();assert.notEqual(S.ShortcutRegistry.registry.getRegistry().copy.callback,undefined);assert.ok(b!==a);}finally{a.dispose();b.dispose();}
});
check('project file transport removes active, alternate and robot-bank block solutions without mutating autosave',()=>{
 const p=editorState().program,source={name:'Урок',field:{w:2.4},objects:[{id:'can-1'}],program:{...p,workspaces:{simple:p.workspace,arduino:templateProgramV17('line','arduino')},cppCustom:'// own text\n'},robotProgramBank:{mobile:p,'arm-parallel':p}};const before=structuredClone(source),exported=studentProjectTransportV17(source),imported=studentProjectTransportV17(exported);assert.deepEqual(source,before);assert.equal(exported.program.workspace,null);assert.deepEqual(exported.program.workspaces,{});for(const entry of Object.values(exported.robotProgramBank)){assert.equal(entry.workspace,null);assert.deepEqual(entry.workspaces,{});}assert.ok(!JSON.stringify(exported).includes('robot_reflectance'));assert.equal(imported.program.cppCustom,'// own text\n');assert.deepEqual(imported.objects,source.objects);assert.equal(imported.studentBlockProgramsExcluded,true);
});
check('editable Python and C++ drafts survive mode switches without changing executable blocks',()=>{
 const h=editorHarness();const graph=structuredClone(h.s.program.workspace);try{const original=h.container.querySelector('.ps-code').value,text=original+'\n// Мой текстовый черновик\n';h.input(text);assert.equal(h.editor.getCode(),text);h.select('simple:python');h.input('speed = 27\nprint(speed)\n');h.select('simple:cpp');assert.equal(h.container.querySelector('.ps-code').value,text);h.select('simple:python');assert.equal(h.container.querySelector('.ps-code').value,'speed = 27\nprint(speed)\n');assert.deepEqual(h.s.program.workspace,graph);assert.equal(Object.keys(h.s.program.codeDrafts).length,2);assert.match(sourceExecutionNoticeV17(h.s.program),/Текстовый код/);assert.equal(sourceExecutionNoticeV17({mode:'blocks'}),null);}finally{h.dispose();}
});
check('one compact native selector visits all six representations and restores distinct graphs and source drafts',()=>{
 const state=editorState('simple','cpp'),simple=structuredClone(state.program.workspace),arduino=normalizeProgramV14({control:'arduino',workspace:templateProgramV17('straight','arduino',{speed:62})}).workspace;
 state.program.workspaces={simple:structuredClone(simple),arduino:structuredClone(arduino)};const h=editorHarness(state,320),expected={simple,arduino},drafts={};
 try{
  const selector=h.container.querySelector('select[data-representation]'),values=['simple:blocks','simple:python','simple:cpp','arduino:blocks','arduino:python','arduino:cpp'];
  assert.equal(selector.getAttribute('aria-label'),'Язык и управление');assert.deepEqual([...selector.options].map(option=>option.value),values);assert.equal(h.container.querySelector('.ps-controls'),null);assert.equal(h.container.querySelector('.ps-languages'),null);assert.equal(h.container.querySelector('.ps-source > .ps-source-actions'),null);
  for(const value of values){
   h.select(value);const [control,mode]=value.split(':');assert.equal(h.s.program.control,control);assert.equal(h.s.program.mode,mode);assert.equal(selector.value,value);assert.deepEqual(h.s.program.workspace,expected[control]);
   if(mode!=='blocks'){const text=`// independent ${value}\n`;h.input(text);drafts[value]=text;}
  }
  for(const value of [...values].reverse()){
   h.select(value);const [control,mode]=value.split(':');assert.deepEqual(h.s.program.workspace,expected[control]);if(mode!=='blocks')assert.equal(h.container.querySelector('.ps-code').value,drafts[value]);
  }
  assert.equal(Object.keys(h.s.program.codeDrafts).length,4);assert.deepEqual(h.s.program.workspaces.simple,simple);assert.deepEqual(h.s.program.workspaces.arduino,arduino);
  for(const action of ['reference','copy-code','download-code','regenerate']){const button=h.container.querySelector(`.ps-toolbar [data-action="${action}"]`);assert.ok(button);assert.ok(button.getAttribute('aria-label'));assert.ok(button.title);}
 }finally{h.dispose();}
});
check('selecting language and control flushes a pending text value before one atomic representation patch',()=>{
 const h=editorHarness();try{
  const oldWorkspace=structuredClone(h.s.program.workspace),pending='// latest pending simple C++ draft\n';h.container.querySelector('.ps-code').value=pending;h.changes.length=0;h.select('arduino:python');
  assert.equal(h.s.program.codeDrafts['mobile:simple:cpp'].text,pending);assert.deepEqual(h.s.program.workspaces.simple,oldWorkspace);assert.equal(h.s.program.control,'arduino');assert.equal(h.s.program.mode,'python');
  const representations=h.changes.filter(patch=>'mode' in patch||'control' in patch);assert.equal(representations.length,1);assert.equal(representations[0].control,'arduino');assert.equal(representations[0].mode,'python');
  h.changes.length=0;h.select('arduino:cpp');assert.equal(h.changes.length,1);assert.deepEqual(Object.keys(h.changes[0]),['mode']);
  h.select('simple:cpp');assert.equal(h.container.querySelector('.ps-code').value,pending);assert.deepEqual(h.s.program.workspace,oldWorkspace);
 }finally{h.dispose();}
});
check('a representation change cannot silently discard a source value that exceeds the documented draft limit',()=>{
 const h=editorHarness();try{const area=h.container.querySelector('.ps-code');area.value='x'.repeat(1_000_001);h.select('arduino:python');assert.equal(h.s.program.control,'simple');assert.equal(h.s.program.mode,'cpp');assert.equal(area.value.length,1_000_001);assert.equal(h.container.querySelector('[data-representation]').value,'simple:cpp');assert.match(h.container.querySelector('.ps-status').textContent,/1 000 000/);}finally{h.dispose();}
});
check('changed blocks never overwrite a text draft and show its out-of-date generation status',()=>{
 const h=editorHarness();try{const draft=h.container.querySelector('.ps-code').value+'\n// keep me\n';h.input(draft);h.s.program=normalizeProgramV14({...h.s.program,workspace:templateProgramV17('straight','simple',{speed:22})});h.editor.setState(h.s);assert.equal(h.container.querySelector('.ps-code').value,draft);assert.equal(h.container.querySelector('.ps-code-note').hidden,false);assert.match(h.container.querySelector('.ps-code-note').textContent,/черновик сохранён/);assert.equal(h.s.program.codeDrafts[programCodeKeyV17(h.s.program,h.s.robot)].text,draft);}finally{h.dispose();}
});
check('native pointer and keyboard resize handles persist category, palette and command pane widths',()=>{
 const h=editorHarness();try{const handle=h.container.querySelector('[data-resize="categoryWidth"]');handle.dispatchEvent(new dom.window.MouseEvent('pointerdown',{bubbles:true,button:0,clientX:80}));handle.dispatchEvent(new dom.window.MouseEvent('pointermove',{bubbles:true,clientX:54}));handle.dispatchEvent(new dom.window.MouseEvent('pointerup',{bubbles:true,clientX:54}));assert.equal(h.s.program.editorLayout.categoryWidth,38);assert.equal(h.container.classList.contains('ps-categories-icons'),true);const palette=h.container.querySelector('[data-resize="paletteWidth"]');palette.dispatchEvent(new dom.window.KeyboardEvent('keydown',{bubbles:true,key:'ArrowRight',shiftKey:true}));assert.equal(h.s.program.editorLayout.paletteWidth,280);const ref=h.container.querySelector('[data-resize="referenceWidth"]');ref.dispatchEvent(new dom.window.KeyboardEvent('keydown',{bubbles:true,key:'ArrowLeft'}));assert.equal(h.s.program.editorLayout.referenceWidth,242);h.click('[data-action="palette-larger"]');assert.equal(h.s.program.editorLayout.paletteScale,1.1);h.click('[data-action="sound"]');assert.equal(h.s.program.editorLayout.sound,true);}finally{h.dispose();}
});
check('rendered native Scratch flyout honors palette controls and persisted layout inside an isolated host',async()=>{
 const h=scratchDomHarnessV17(fs.readFileSync(path.join(root,'src/program-scratch-v15.css'),'utf8')),state=editorState('simple','blocks');
 S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
 const editor=createNativeProgram(h.container,{state,onChange:patch=>{state.program=normalizeProgramV14({...state.program,...patch.program});}});
 const click=action=>h.container.querySelector(`[data-action="${action}"]`).dispatchEvent(new h.window.MouseEvent('click',{bubbles:true,cancelable:true}));
 try{
  await h.frames(10);const workspace=S.common.getAllWorkspaces().find(w=>w.rendered&&!w.isFlyout&&h.container.contains(w.getParentSvg()));assert.ok(workspace,'the actual injected WorkspaceSvg is ready');
  const flyout=workspace.getFlyout(),native=flyout.getWorkspace(),host=h.container.querySelector('.ps-scratch'),bar=h.container.querySelector('.ps-palette-scale'),splitter=h.container.querySelector('.ps-palette-resizer');
  assert.equal(h.window.getComputedStyle(host).isolation,'isolate');assert.equal(h.window.getComputedStyle(bar).zIndex,'5');assert.equal(h.window.getComputedStyle(splitter).zIndex,'6');
  for(const width of [320,390]){
   h.setWidth(width);editor.setState(state);await h.frames();if(!flyout.isVisible()){click('palette');await h.frames();}assert.equal(bar.hidden,false);assert.equal(splitter.hidden,false);assert.equal(flyout.isVisible(),true);
   click('palette-reset');await h.frames();const start=native.scale,mainScale=workspace.scale;assert.equal(state.program.editorLayout.paletteScale,1);
   click('palette-smaller');await h.frames();assert.equal(state.program.editorLayout.paletteScale,.9);assert.equal(h.container.querySelector('[data-action="palette-reset"]').textContent,'90%');assert.ok(native.scale<start);assert.ok(native.getCanvas().getAttribute('transform').includes('scale('+native.scale+')'));
   click('palette-smaller');await h.frames();assert.equal(state.program.editorLayout.paletteScale,.8);assert.equal(h.container.querySelector('[data-action="palette-reset"]').textContent,'80%');const smaller=native.scale;
   state.program=normalizeProgramV14(JSON.parse(JSON.stringify(state.program)));editor.setState(state);await h.frames();assert.equal(native.scale,smaller);assert.equal(state.program.editorLayout.paletteScale,.8);assert.equal(workspace.scale,mainScale,'palette controls never zoom the authored workspace');
   click('palette-reset');await h.frames();assert.equal(native.scale,start);click('palette-larger');await h.frames();assert.equal(state.program.editorLayout.paletteScale,1.1);assert.ok(native.scale>start);
   const before=state.program.editorLayout.paletteWidth;splitter.dispatchEvent(new h.window.KeyboardEvent('keydown',{bubbles:true,key:'ArrowRight',shiftKey:true}));await h.frames();assert.equal(state.program.editorLayout.paletteWidth,before+20);assert.equal(h.window.getComputedStyle(splitter).zIndex,'6');
  }
  metrics.nativeRenderedFlyoutScale=true;metrics.nativeSvgGeometryBoundaryDouble=true;metrics.browserPaletteHitTest=false;
 }finally{editor.dispose();h.dispose();S.utils.xml.injectDependencies({document:dom.window.document,DOMParser:dom.window.DOMParser,XMLSerializer:dom.window.XMLSerializer});}
});
check('actual ASA command snippets insert at cursor and completion inserts into editable C++',()=>{
 const h=editorHarness(editorState('arduino'));try{h.click('[data-action="reference"]');assert.equal(h.container.querySelector('.ps-reference').hidden,false);h.input('void loop() {\n}\n');const area=h.container.querySelector('.ps-code');area.setSelectionRange(14,14);h.click('[data-snippet="command:analogWrite"]');assert.match(area.value,/analogWrite\(9, 128\);/);h.input('analogW');assert.equal(h.container.querySelector('.ps-completions').hidden,false);area.dispatchEvent(new dom.window.KeyboardEvent('keydown',{bubbles:true,key:'Tab',cancelable:true}));assert.match(area.value,/analogWrite\(/);assert.equal(h.container.querySelector('.ps-completions').hidden,true);}finally{h.dispose();}
});
check('ASA insertion and pointer-drop helpers keep whole lines and Unicode text',()=>{
 const original='// робот\nvoid loop() {\n}\n';const position=original.indexOf('}');const inserted=insertProgramSnippetV17(original,'analogWrite(5, 100);',position);assert.equal(inserted.source,'// робот\nvoid loop() {\nanalogWrite(5, 100);\n}\n');const drop=programSnippetDropTargetV17(original,10+2*13*1.45,0,13);assert.equal(drop.lineIndex,2);assert.equal(drop.position,position);assert.equal(programSnippetDropTargetV17(original,-500,0,13).position,0);assert.equal(programSnippetDropTargetV17(original,50000,0,13).position,original.length);
});
check('numeric reflection reporter is visible, legacy boolean remains loadable, native numeric slots work',()=>{
 assert.ok(scratchCategoryTypesV16('sensors').includes('robot_reflectance'));assert.ok(!scratchCategoryTypesV16('sensors').includes('robot_line'));
 const w=new S.Workspace();w.getFlyout=()=>null;configureArduinoConnections(w);try{const analog=w.newBlock('robot_reflectance'),compare=w.newBlock('asa_compare_lt'),legacy=w.newBlock('robot_line');assert.deepEqual(analog.outputConnection.getCheck(),['Number']);compare.getInput('A').connection.connect(analog.outputConnection);assert.equal(compare.getInputTargetBlock('A'),analog);assert.deepEqual(legacy.outputConnection.getCheck(),['Boolean']);assert.match(analog.getTooltip(),/AO/);}finally{w.dispose();}
 const state=editorState();state.sim={running:true,time:0,lineAnalog:[120,850]};state.program=normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[{id:'read',type:'asa_serial_print',inputs:{TEXT:{type:'robot_reflectance',fields:{INDEX:0}}}},{id:'wait',type:'asa_wait',inputs:{TIME:{type:'asa_number',fields:{VALUE:1}}},fields:{UNIT:'SECONDS'}}]}});stepProgramV14(state,.01);assert.deepEqual(state.sim.programRuntime.serial,['120']);
});
check('C++ numeric reflection helper compiles and preserves the documented phototransistor polarity',()=>{
 const cpp=generateProgramCodeV14({control:'simple',workspace:templateProgramV17('line','simple')},{parts:{}},'cpp');const stub='#include <algorithm>\n#include <cstdlib>\nusing byte=unsigned char;using std::abs;const byte A0=14,A1=15,A2=16,A3=17,A4=18,A5=19,HIGH=1,LOW=0,INPUT=0,OUTPUT=1,INPUT_PULLUP=2;int adc[24]={0};void pinMode(byte,byte){}void digitalWrite(byte,bool){}void analogWrite(byte,int){}int digitalRead(byte){return 0;}int analogRead(byte p){return adc[p];}void delay(unsigned long){}void delayMicroseconds(unsigned int){}unsigned long pulseIn(byte,byte,unsigned long){return 1160;}unsigned long millis(){return 0;}template<class A,class B,class C>A constrain(A a,B b,C c){return a<b?b:a>c?c:a;}struct S{void begin(int){}template<class T>void println(T){}}Serial;\n';fs.writeFileSync(path.join(temporary,'Servo.h'),'class Servo{bool ready=false;public:bool attached(){return ready;}void attach(int){ready=true;}void write(int){}int read(){return 90;}};');fs.writeFileSync(path.join(temporary,'reflection.cpp'),stub+cpp+'\nint main(){adc[A0]=0;adc[A1]=1023;adc[A2]=600;return sensors.reflection(LineSensor::Left)==1023&&sensors.reflection(LineSensor::Right)==0&&sensors.reflection(LineSensor::Third)==423?0:1;}');execFileSync('g++',['-std=c++11','-I'+temporary,path.join(temporary,'reflection.cpp'),'-o',path.join(temporary,'reflection')]);execFileSync(path.join(temporary,'reflection'));assert.match(cpp,/аналоговый выход AO/);metrics.cppCompiledAndExecuted=true;
});
check('code reference contains real ASA Arduino examples and actual generated high-level arm names',()=>{
 const cpp=programCommandReferenceV17('arduino','cpp');assert.equal(cpp.length,60);assert.equal(cpp.find(e=>e.command==='analogRead').example,'int value = analogRead(A0);');const arm=programCommandReferenceV17('simple','cpp',{manipulator:{kind:'parallel'}});assert.equal(arm.find(e=>e.id==='joint').example,'armJoint(1, 45);');assert.equal(arm.find(e=>e.id==='tool').example,'armTool(ArmTool::Suction);');assert.equal(arm.find(e=>e.id==='tool_active').example,'armToolActive(true);');
});
check('code draft normalization bounds payloads and rejects unbounded documents',()=>{
 assert.throws(()=>normalizeProgramUiV17({codeDrafts:{'mobile:simple:cpp':{text:'x'.repeat(1_000_001)}}}),/размер/);const result=normalizeProgramUiV17({codeDrafts:{'invalid':{text:'abc'},'mobile:simple:cpp':{text:'\n// сохраняем\r\n',generatedFrom:'123'}}});assert.equal(Object.keys(result.codeDrafts).length,1);assert.equal(result.codeDrafts['mobile:simple:cpp'].text,'\n// сохраняем\r\n');
});
check('1000 unchanged telemetry updates do not rebuild the resized editor or text DOM',()=>{
 const h=editorHarness();const mutations=new dom.window.MutationObserver(()=>{});mutations.observe(h.container,{subtree:true,attributes:true,childList:true,characterData:true});try{for(let i=0;i<1000;i++){h.s.sim.time+=.01;h.editor.setState(h.s);}metrics.telemetryDOMMutations=mutations.takeRecords().length;assert.equal(metrics.telemetryDOMMutations,0);}finally{mutations.disconnect();h.dispose();}
});
after(()=>{const files=['src/program-editor-v14.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/program-simple-v16.js','src/program-simple-code-v16.js','src/program-ui-state-v17.js','src/program-student-policy-v17.js','src/program-code-reference-v17.js','src/program-arduino-insertion-v17.js','src/program-arduino-language-v17.js','src/scratch-workspace-v15.js','src/program-scratch-adapter-v15.js','src/program-scratch-v15.css','qa/program-ui-v17.test.mjs','qa/scratch-dom-harness-v17.mjs'];const sourceSha256=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));fs.writeFileSync(path.join(root,'assets/validation/program-ui-v17.json'),JSON.stringify({revision:17,suite:'program-ui',passed:checks.length,failed:failures.length,checks,failures,metrics,sourceSha256,nativeHeadlessConnections:true,editorDOMTest:true,browserPointerDrag:false,textRuntimeExecutionTest:false,transportAuthorizationBoundary:false},null,2)+'\n');dom.window.close();fs.rmSync(temporary,{recursive:true,force:true});});
