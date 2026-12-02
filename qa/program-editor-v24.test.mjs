import {fileURLToPath,pathToFileURL} from 'node:url';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {build} from 'esbuild';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeProgramV14,stepProgramV14,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {normalizeProgramUiV17,programCodeKeyV17,programSourceFingerprintV17} from '../src/program-ui-state-v17.js';
import {programCommandReferenceV17,groupProgramReferenceV24,PROGRAM_SNIPPET_MIME_V17} from '../src/program-code-reference-v17.js';
import {programToScratchStateV15,scratchStateToProgramV15} from '../src/program-scratch-adapter-v15.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {installManipulatorInputsV20} from '../src/manipulator-inputs-v20.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {scratchDomHarnessV17} from './scratch-dom-harness-v17.mjs';
import {flushProgramEditorsV25} from '../src/project-shortcuts-v17.js';

const mainFixtureModules=['robot-presets-v14','catalog','manipulator-v15','drive-model-v17','robot-model','custom-parts-v8','compatibility-v8','manipulator-fields-v21','lesson-campus-v24','program-lessons-v24','field-catalog-v9','program-runtime-v14','program-ui-state-v17','program-source-runtime-v17','motor-telemetry-v19','physics','layout-settings-v6','field-image-v13','field-annotations-v11'];
const mainFixtureExports=Object.assign({},...await Promise.all(mainFixtureModules.map(name=>import('../src/'+name+'.js'))));
const files=[...new Set(['src/main.js','src/program-editor-v14.js','src/program-ui-v24.css','src/program-ui-state-v17.js','src/program-code-reference-v17.js','src/program-text-editor-v18.js','src/program-scratch-adapter-v15.js','src/scratch-workspace-v15.js','src/program-source-compiler-v17.js','src/program-source-runtime-v17.js','src/program-example-library-v24.js','src/program-runtime-v14.js','src/program-examples-v21.js','src/program-lessons-v24.js','src/lesson-campus-v24.js',...mainFixtureModules.map(name=>'src/'+name+'.js'),'qa/program-editor-v24.test.mjs'])];
const sha=file=>createHash('sha256').update(readFileSync(new URL('../'+file,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)])),checks=[],metrics={nativeHatPaths:{},migratedOuterChains:0,insertedAndExecuted:0,keyRuns:0,campusDraftIsolation:{representations:[],executed:[],familyRoundTrips:0,projectRoundTrips:0,atomicRejections:[]}};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function model(mode='python',control='simple',text='def setup():\n    wait(0.02)\n'){
 const robot=robotPresetConfig('user'),program=normalizeProgramV14({mode,control,textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}});
 if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text,generatedFrom:''};
 return {robot,program,circuit:{},sim:{running:false,time:0,distance:.42,lineAnalog:[512,512],lineSignals:[false,false],lineReflectance:[.5,.5],motorTelemetry:{left:{angleDeg:0,revolutions:0,powerW:0},right:{angleDeg:0,revolutions:0,powerW:0}}}};
}
function harness({mode='python',control='simple',text,layout,onLoadExample,onPatch}={}){
 const dom=new JSDOM('<main id="editor"></main><div id="field"><canvas></canvas></div><button id="outside">Outside</button>',{pretendToBeVisual:true,virtualConsole:new VirtualConsole()}),container=dom.window.document.querySelector('#editor'),state=model(mode,control,text),patches=[];
 if(layout)state.program=normalizeProgramV14({...state.program,editorLayout:layout});
 let width=900;Object.defineProperties(container,{clientWidth:{get:()=>width},clientHeight:{value:600}});
 const style=dom.window.document.createElement('style');style.textContent=readFileSync(new URL('../src/program-ui-v24.css',import.meta.url),'utf8');dom.window.document.head.append(style);
 const editor=createProgramV14(container,{state,mountScratch:false,onLoadExample,onChange:patch=>{if(onPatch?.(patch,state)===false)return false;patches.push(patch);state.program=normalizeProgramV14({...state.program,...patch.program});return true;}});
 const h={dom,container,state,editor,patches,$:selector=>container.querySelector(selector),click(selector){h.$(selector).click();},change(selector,value){h.$(selector).value=value;h.$(selector).dispatchEvent(new dom.window.Event('change',{bubbles:true}));},resize(value){width=value;editor.setState(state);},close(){editor.dispose();dom.window.close();}};return h;
}

const mainSource=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualMainFunction(name){
 const start=mainSource.indexOf('function '+name+'(');assert.ok(start>=0,'Missing actual main.js function '+name);
 for(let end=mainSource.indexOf('\n',start);end>=0;end=mainSource.indexOf('\n',end+1)){
  const candidate=mainSource.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 throw Error('Cannot extract actual main.js function '+name);
}
const plain=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
function ownerWorkspace(id){return {version:1,setup:[{id,type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:{type:'asa_number',fields:{VALUE:.02}}},body:[],elseBody:[]}],loop:[]};}
function ownerProgram(family='mobile',mode='python',control='simple',font='menlo'){
 const codeDrafts={};
 for(const savedControl of ['simple','arduino'])for(const language of ['python','cpp']){
  const marker=family+' '+savedControl+' '+language,text=language==='python'?'# Owner '+marker+'\ndef setup():\n    print("'+marker+'")\n':'// Owner '+marker+'\nvoid setup() {\n  Serial.println("'+marker+'");\n}\n';
  codeDrafts[family+':'+savedControl+':'+language]={text,generatedFrom:'owner-fingerprint'};
 }
 return normalizeProgramV14({mode,control,textStartMode:'blank',cppCustom:'// Owner legacy C++\nvoid setup() { Serial.println("legacy"); }\n',editorLayout:{codeFontSize:20,codeFont:font},workspace:ownerWorkspace('active-'+family+'-'+control),workspaces:{simple:ownerWorkspace('saved-'+family+'-simple'),arduino:ownerWorkspace('saved-'+family+'-arduino')},codeDrafts});
}
/** Execute the real application handlers, not a second implementation of their
 * merge logic. Only view/history notifications are stubbed; scene preparation,
 * program normalization, generated code, physics reset and project parsing use
 * their production modules. This boundary does not assert browser hit-testing. */
function campusLoaderHarness(program=ownerProgram(),bank={}){
 const noop=()=>{},notifications={checkpoints:0,pauses:0},scope={...mainFixtureExports,structuredClone,clone:structuredClone,normalizeCatalogRobot:mainFixtureExports.normalizeRobot,clamp:(value,min,max)=>Math.min(max,Math.max(min,Number(value)||0)),pause:()=>{notifications.pauses++;},checkpoint:()=>{notifications.checkpoints++;},notifications,fieldUI:null,fieldManager:null,constructorUI:null,renderWorkspace:noop,renderToolbar:noop,renderInspector:noop,refreshViews:noop,markDirty:noop,mainView:null,fieldCamera:'perspective',toast:noop,baselineObjects:[],window:{Robotics3D:{resetSimulation:mainFixtureExports.resetSimulation}}};
 vm.createContext(scope);
 const declarations=['const labels=','const previewLabels=','const defaultLayout=','const defaultField=','const defaultSim='].map(prefix=>{const line=mainSource.split('\n').find(candidate=>candidate.startsWith(prefix));assert.ok(line,'Missing actual declaration '+prefix);return line;});
 vm.runInContext(declarations.concat(['normalizeRobot','adaptRearSupport','compactRobot','projectData','validateProject','loadKit','loadCampusLessonV24'].map(actualMainFunction)).join('\n'),scope);
 scope.state={name:'Owner draft recovery',tab:'program',robot:robotPresetConfig('user'),program:structuredClone(program),sim:{},circuit:{},view:{},layout:vm.runInContext('defaultLayout()',scope),robotProgramBank:structuredClone(bank)};
 return scope;
}

for(const mode of ['blocks','python','cpp'])check('actual campus loader preserves independent drafts when selecting a '+mode+' example',()=>{
 const h=campusLoaderHarness(ownerProgram('mobile',mode)),before=plain(h.state.program);
 assert.equal(h.loadCampusLessonV24('v24-forward-time',mode),true);
 const after=h.state.program,selected=mode==='blocks'?null:programCodeKeyV17(after,h.state.robot);
 assert.equal(after.mode,mode);assert.equal(after.control,'simple');assert.equal(after.exampleId,'v24-forward-time');
 assert.notDeepEqual(plain(after.workspace),before.workspace,'the chosen example replaces the active block graph');
 for(const [key,draft]of Object.entries(before.codeDrafts))if(key!==selected)assert.deepEqual(plain(after.codeDrafts[key]),draft,'unselected draft '+key+' survives example loading');
 assert.deepEqual(plain(after.workspaces.arduino),before.workspaces.arduino,'inactive Arduino blocks survive');
 assert.equal(after.cppCustom,before.cppCustom,'legacy authored C++ survives');assert.deepEqual(plain(after.editorLayout),before.editorLayout);
 if(selected){
  const generated=generateProgramCodeV14(after,h.state.robot,mode,{runtimeOnly:true});
  assert.equal(after.codeDrafts[selected].text,generated);assert.notEqual(generated,before.codeDrafts[selected].text);
  assert.equal(after.codeDrafts[selected].generatedFrom,programSourceFingerprintV17(generateProgramCodeV14(after,h.state.robot,mode)));
  const compiled=compileSourceProgramV17(generated,mode,{robot:h.state.robot,control:after.control});assert.equal(compiled.ok,true,compiled.error);
  h.state.sim.running=true;let sawMovement=false,last;
  for(let index=0;index<500;index++){last=stepSourceProgramV17(h.state,.01);assert.equal(last.error,null,last.error);sawMovement||=last.left>0&&last.right>0;h.state.sim.time+=.01;}
  assert.ok(sawMovement,'the loaded draft executes motor commands rather than the previous owner source');assert.equal(last.left,0);assert.equal(last.right,0);assert.ok(h.state.sim.programRuntime.serial.includes('Программа завершена: v24-forward-time'));
  metrics.campusDraftIsolation.executed.push(mode);
 }
 const loadedProgram=plain(h.state.program),serialized=JSON.stringify(h.projectData()),restored=h.validateProject(JSON.parse(serialized));
 assert.deepEqual(plain(restored.program),loadedProgram,'actual project serialization and validation retain every draft and saved graph');
 metrics.campusDraftIsolation.representations.push(mode);metrics.campusDraftIsolation.projectRoundTrips++;
});

check('actual campus loader preserves the active Arduino graph before opening a simple field lesson',()=>{
 const h=campusLoaderHarness(ownerProgram('mobile','python','arduino')),before=plain(h.state.program);
 assert.notDeepEqual(before.workspace,before.workspaces.arduino,'fixture includes edits newer than the saved Arduino workspace');
 assert.equal(h.loadCampusLessonV24('campus-v24','blocks'),true);
 assert.deepEqual(plain(h.state.program.workspaces.arduino),before.workspace,'latest active Arduino edits, not a stale saved graph, are retained');
 assert.deepEqual(plain(h.state.program.codeDrafts),before.codeDrafts);assert.equal(h.state.program.cppCustom,before.cppCustom);assert.equal(h.state.program.control,'simple');assert.equal(h.state.program.mode,'blocks');
 const restored=h.validateProject(JSON.parse(JSON.stringify(h.projectData())));assert.deepEqual(plain(restored.program.workspaces.arduino),before.workspace);metrics.campusDraftIsolation.projectRoundTrips++;
});

check('actual campus loader restores the target robot bank and loadKit returns both families without draft loss',()=>{
 const outgoing=ownerProgram('mobile','python'),target=ownerProgram('arm-parallel','cpp','arduino','courier'),h=campusLoaderHarness(outgoing,{'arm-parallel':target}),before=plain(h.state);
 assert.equal(h.loadCampusLessonV24('campus-arm-parallel-v24','blocks'),true);
 assert.equal(mainFixtureExports.robotProgramFamilyV21(h.state.robot),'arm-parallel');assert.deepEqual(plain(h.state.robotProgramBank.mobile),before.program,'outgoing robot program is banked unchanged');
 assert.deepEqual(plain(h.state.program.codeDrafts),plain(target.codeDrafts),'the destination bank supplies its own independent drafts');
 assert.deepEqual(plain(h.state.program.workspaces.arduino),plain(target.workspace),'latest destination Arduino graph is banked before simple example selection');
 assert.equal(h.state.program.cppCustom,target.cppCustom);
 // Selecting a paired field preserves current presentation preferences. The
 // robot bank supplies authored code and graphs, not a surprise font change.
 assert.deepEqual(plain(h.state.program.editorLayout),before.program.editorLayout);
 const chosenArmProgram=plain(h.state.program),restored=h.validateProject(JSON.parse(JSON.stringify(h.projectData())));
 assert.deepEqual(plain(restored.robotProgramBank.mobile),before.program);assert.deepEqual(plain(restored.program),chosenArmProgram);metrics.campusDraftIsolation.projectRoundTrips++;
 h.loadKit('user');assert.equal(mainFixtureExports.robotProgramFamilyV21(h.state.robot),'mobile');assert.deepEqual(plain(h.state.program),before.program,'return to wheeled robot restores exact prior program');
 assert.deepEqual(plain(h.state.robotProgramBank['arm-parallel']),chosenArmProgram);
 h.loadKit('arm-parallel');assert.deepEqual(plain(h.state.program),chosenArmProgram,'return to arm restores its selected lesson and independent drafts');metrics.campusDraftIsolation.familyRoundTrips++;
});

check('actual campus loader creates an independent program for a robot family with no saved bank',()=>{
 const outgoing=ownerProgram('mobile','cpp'),h=campusLoaderHarness(outgoing);
 assert.equal(h.loadCampusLessonV24('campus-arm-parallel-v24','python'),true);
 assert.deepEqual(plain(h.state.robotProgramBank.mobile),plain(outgoing));assert.deepEqual(Object.keys(h.state.program.codeDrafts),['arm-parallel:simple:python'],'new robot receives only its explicitly selected example source');
 assert.equal(h.state.program.cppCustom,null);assert.equal(h.state.program.workspaces.arduino,undefined);assert.doesNotMatch(h.state.program.codeDrafts['arm-parallel:simple:python'].text,/Owner mobile/);
 h.loadKit('user');assert.deepEqual(plain(h.state.program),plain(outgoing));metrics.campusDraftIsolation.familyRoundTrips++;
});

for(const destination of ['same-family','saved-arm-family'])check('actual campus loader rejects an oversized generated draft atomically for '+destination,()=>{
 const h=campusLoaderHarness();assert.equal(h.loadCampusLessonV24('v24-reverse-time','blocks'),true);
 const keys=['mobile:simple:cpp','mobile:arduino:cpp','mobile:arduino:python','arm-parallel:simple:cpp','arm-parallel:arduino:cpp','arm-parallel:arduino:python'],text='x'.repeat(1_000_000),codeDrafts=Object.fromEntries(keys.map(key=>[key,{text,generatedFrom:''}]));
 const saturated=normalizeProgramV14({...ownerProgram(destination==='same-family'?'mobile':'arm-parallel','blocks'),codeDrafts});
 assert.equal(Object.values(saturated.codeDrafts).reduce((total,draft)=>total+draft.text.length,0),6_000_000,'the preexisting program is accepted at the documented total limit');
 const name=destination==='same-family'?'v24-forward-time':'campus-arm-parallel-v24',selected=(destination==='same-family'?'mobile':'arm-parallel')+':simple:python';
 assert.equal(saturated.codeDrafts[selected],undefined,'new example source must increase the total rather than replace an existing draft');
 if(destination==='same-family')h.state.program=saturated;else h.state.robotProgramBank['arm-parallel']=saturated;
 Object.assign(h.state.sim,{running:true,time:9.25,left:.42,right:.39,programRuntime:{clock:9.25,serial:['owner run'],status:'Выполняется'}});
 Object.assign(h.notifications,{checkpoints:0,pauses:0});
 const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),snapshot=()=>Object.fromEntries(Object.keys(h.state).map(key=>[key,digest(h.state[key])])),before=snapshot(),authoredBefore=digest(h.projectData()),baselineBefore=digest(h.baselineObjects);
 assert.doesNotThrow(()=>h.validateProject(JSON.parse(JSON.stringify(h.projectData()))),'the owner project can be reopened before the attempted replacement');
 assert.throws(()=>h.loadCampusLessonV24(name,'python'),/Текст программы превышает допустимый размер/,'the completed candidate including generated source is validated before replacement');
 assert.deepEqual(h.notifications,{checkpoints:0,pauses:0},'a rejected candidate creates no history entry and does not pause the current run');
 assert.deepEqual(snapshot(),before,'all current state sections, including scene, robot, program bank and running simulation, remain byte-equivalent');
 assert.equal(digest(h.projectData()),authoredBefore);assert.equal(digest(h.baselineObjects),baselineBefore,'the authored reset baseline is unchanged');
 const restored=h.validateProject(JSON.parse(JSON.stringify(h.projectData()))),retained=destination==='same-family'?restored.program:restored.robotProgramBank['arm-parallel'];
 assert.equal(digest(retained.codeDrafts),digest(saturated.codeDrafts),'reopening retains every original byte; no draft is truncated to make the example fit');
 metrics.campusDraftIsolation.atomicRejections.push(destination);metrics.campusDraftIsolation.projectRoundTrips++;
});

check('all four native Scratch hats render a closed exterior and retain a connected inner stack',async()=>{
 const root=path.resolve(fileURLToPath(new URL('../',import.meta.url))),temporary=mkdtempSync(path.join(tmpdir(),'asa-editor-v24-'));
 const h=scratchDomHarnessV17('',{width:900,height:600});let engine;
 try{
  await build({stdin:{contents:"export {createScratchWorkspaceV15} from './src/scratch-workspace-v15.js';export * as ScratchBlocks from 'scratch-blocks';",resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:path.join(temporary,'native.mjs')});
  const {createScratchWorkspaceV15,ScratchBlocks:S}=await import(pathToFileURL(path.join(temporary,'native.mjs')).href);
  S.utils.xml.injectDependencies({document:h.document,DOMParser:h.window.DOMParser,XMLSerializer:h.window.XMLSerializer});
  h.container.innerHTML='<div class="ps-scratch"></div>';engine=createScratchWorkspaceV15(h.container.firstChild,{control:'simple',robot:robotPresetConfig('user')});
  await h.frames();
  for(const type of ['asa_setup','asa_loop','robot_start','robot_forever']){
   const hat=engine.workspace.newBlock(type),wait=engine.workspace.newBlock('asa_wait');hat.initSvg();wait.initSvg();
   assert.equal(hat.nextConnection,null,type+' must not create an exterior connection during extension init');
   hat.getInput('DO').connection.connect(wait.previousConnection);wait.render();hat.render();
   const pathElement=hat.getSvgRoot().querySelector('.blocklyPath'),closed=pathElement.getAttribute('d');
   assert.ok(closed.length>30);assert.equal(hat.getInputTargetBlock('DO'),wait);assert.ok(hat.getHeightWidth().height>0);
   hat.setNextStatement(true);hat.render();const notched=pathElement.getAttribute('d');assert.notEqual(closed,notched,'native renderer must distinguish the removed exterior notch');
   hat.setNextStatement(false);hat.render();assert.equal(pathElement.getAttribute('d'),closed);assert.equal(hat.nextConnection,null);
   metrics.nativeHatPaths[type]={closedPath:closed,previousNotchedPath:notched,innerConnected:true};
   const saved=S.serialization.workspaces.save(engine.workspace),savedHat=saved.blocks.blocks.find(block=>block.id===hat.id),spareId=type+'-historic-spare';
   savedHat.next={block:{type:'asa_serial_print',id:spareId,inputs:{TEXT:{shadow:{type:'asa_number',fields:{VALUE:999}}}}}};
   const innerId=wait.id,hatId=hat.id;engine.load({scratch:saved});
   const restoredHat=engine.workspace.getBlockById(hatId),restoredSpare=engine.workspace.getBlockById(spareId);assert.equal(restoredHat.nextConnection,null);assert.equal(restoredHat.getInputTargetBlock('DO').id,innerId);assert.equal(restoredSpare.getParent(),null);assert.ok(engine.save().scratch.blocks.blocks.some(block=>block.id===spareId));
   engine.workspace.clear();
  }
  await h.frames();
 }finally{engine?.dispose();h.dispose();rmSync(temporary,{recursive:true,force:true});}
});

check('historic external hat chains survive as detached blocks and never start executing',()=>{
 for(const type of ['asa_setup','asa_loop','robot_start','robot_forever']){
  const inner={type:'asa_serial_print',id:type+'-inner',inputs:{TEXT:{shadow:{type:'asa_number',fields:{VALUE:7}}}}},outer={type:'asa_serial_print',id:type+'-outer',inputs:{TEXT:{shadow:{type:'asa_number',fields:{VALUE:999}}}},next:{block:{type:'asa_wait',id:type+'-spare-wait',inputs:{TIME:{shadow:{type:'asa_number',fields:{VALUE:1}}}},fields:{UNIT:'SECONDS'}}}};
  const scratch={blocks:{languageVersion:0,blocks:[{type,id:type+'-hat',x:20,y:30,inputs:{DO:{block:inner}},next:{block:outer}}]}},before=JSON.stringify(scratch);
  const migrated=programToScratchStateV15({scratch},type.startsWith('robot_')?'simple':'arduino');
  assert.equal(JSON.stringify(scratch),before);assert.equal(migrated.blocks.blocks.length,2);assert.equal(migrated.blocks.blocks[0].next,undefined);assert.equal(migrated.blocks.blocks[1].id,outer.id);assert.deepEqual(migrated.blocks.blocks[1].next,outer.next);
  const workspace=scratchStateToProgramV15(migrated),state=model('blocks',type.startsWith('robot_')?'simple':'arduino');state.program=normalizeProgramV14({...state.program,workspace});state.sim.running=true;
  for(let index=0;index<3;index++){const result=stepProgramV14(state,.01);assert.equal(result.error,null,result.error);state.sim.time+=.01;}
  assert.ok(state.sim.programRuntime.serial.includes('7'));assert.ok(!state.sim.programRuntime.serial.includes('999'));metrics.migratedOuterChains++;
 }
});

check('rejected aggregate draft budget keeps the visible source, selection and failed flush through view changes',()=>{
 const h=harness();try{
  const area=h.$('.ps-code'),key=programCodeKeyV17(h.state.program,h.state.robot),original=area.value,keys=['mobile:simple:cpp','mobile:arduino:python','mobile:arduino:cpp','arm-articulated:simple:python','arm-articulated:simple:cpp','arm-parallel:simple:python'];
  const codeDrafts={...h.state.program.codeDrafts};
  keys.forEach((key,index)=>{codeDrafts[key]={text:'#'.repeat(index===keys.length-1?1_000_000-original.length:1_000_000),generatedFrom:'kept-'+index};});
  h.state.program=normalizeProgramV14({...h.state.program,codeDrafts});h.editor.setState(h.state);
  assert.equal(Object.values(h.state.program.codeDrafts).reduce((sum,draft)=>sum+draft.text.length,0),6_000_000);
  const accepted=h.state.program,source=original+'\n# Кириллица\tи несохранённый ввод\n',selection=[source.indexOf('Кириллица'),source.indexOf('ввод')+4,'backward'];
  area.value=source;area.setSelectionRange(...selection);area.scrollTop=42;area.scrollLeft=18;
  area.dispatchEvent(new h.dom.window.InputEvent('input',{bubbles:true,inputType:'insertText'}));
  assert.equal(h.editor.flush(),false,'the rejected text must never be treated as an accepted draft');
  assert.equal(h.patches.length,0,'validation must reject before invoking the host mutation');
  assert.equal(h.state.program,accepted,'the accepted model remains usable');
  assert.match(h.$('.ps-status').textContent,/размер/);
  h.change('[data-code-font]','menlo');h.change('[data-code-font-size]',20);h.resize(390);h.editor.setState(h.state);
  assert.equal(area.value,source);assert.equal(h.editor.getCode(),source);assert.deepEqual([area.selectionStart,area.selectionEnd,area.selectionDirection],selection);
  assert.deepEqual([area.scrollTop,area.scrollLeft],[42,18]);
  assert.equal(h.$('.ps-code-highlight').textContent,source+'\n','highlight follows the visible buffer even while the model rejects it');
  assert.equal(h.$('.ps-code-lines').textContent,source.split('\n').map((_,i)=>i+1).join('\n')+'\n');
  h.change('[data-representation]','arduino:cpp');assert.equal(h.state.program.mode,'python');assert.equal(h.state.program.control,'simple');assert.equal(area.value,source);
  for(const [draftKey,draft]of Object.entries(accepted.codeDrafts))assert.equal(h.state.program.codeDrafts[draftKey].text,draft.text,'unrelated drafts remain exact');
  area.value='print(1)\n';area.setSelectionRange(8,8);assert.equal(h.editor.flush(),true,'a smaller correction can be accepted without recreating the editor');
  assert.equal(h.state.program.codeDrafts[key].text,'print(1)\n');assert.equal(h.$('.ps-status').textContent,'');
 }finally{h.close();}
});
check('project view recreation and language round trips retain only the matching source selection and scroll',()=>{
 const h=harness({text:'# Кириллица\nprint("контроль")\n'});let reopened;
 try{
  const area=h.$('.ps-code');area.setSelectionRange(2,11,'backward');area.scrollTop=24;area.scrollLeft=18;
  h.change('[data-representation]','simple:cpp');h.change('[data-representation]','simple:python');
  assert.deepEqual([area.selectionStart,area.selectionEnd,area.selectionDirection],[2,11,'backward']);assert.deepEqual([area.scrollTop,area.scrollLeft],[24,18]);
  h.editor.dispose();reopened=createProgramV14(h.container,{state:h.state,mountScratch:false,onChange:patch=>{h.state.program=normalizeProgramV14({...h.state.program,...patch.program});}});
  const next=h.$('.ps-code');assert.equal(next.value,'# Кириллица\nprint("контроль")\n');assert.deepEqual([next.selectionStart,next.selectionEnd,next.selectionDirection],[2,11,'backward']);assert.deepEqual([next.scrollTop,next.scrollLeft],[24,18]);
  reopened.dispose();h.state.program.codeDrafts['mobile:simple:python']={text:'print(123)\n',generatedFrom:''};reopened=createProgramV14(h.container,{state:h.state,mountScratch:false});
  assert.equal(h.$('.ps-code').value,'print(123)\n');assert.notDeepEqual([h.$('.ps-code').selectionStart,h.$('.ps-code').selectionEnd],[2,11]);
 }finally{reopened?.dispose();h.close();}
});

for(const failure of ['false','throw'])check('host '+failure+' rejection preserves the pending text and retries flush after recovery',()=>{
 let rejected=true;const h=harness({onPatch:patch=>{if(rejected&&patch.program.codeDrafts){if(failure==='throw')throw Error('Источник временно недоступен');return false;}return true;}});
 try{
  const area=h.$('.ps-code'),key=programCodeKeyV17(h.state.program,h.state.robot),original=area.value,source=original+'\n# Рабочий черновик\n';
  area.value=source;area.setSelectionRange(2,8,'backward');area.scrollTop=25;
  area.dispatchEvent(new h.dom.window.InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));
  assert.equal(h.editor.flush(),false);assert.equal(h.state.program.codeDrafts[key].text,original);assert.ok(h.$('.ps-status').textContent);
  h.change('[data-code-font]','courier');h.resize(620);
  assert.equal(area.value,source);assert.deepEqual([area.selectionStart,area.selectionEnd,area.selectionDirection],[2,8,'backward']);assert.equal(area.scrollTop,25);
  assert.equal(h.$('.ps-code-highlight').textContent,source+'\n');
  rejected=false;assert.equal(h.editor.flush(),true);assert.equal(h.state.program.codeDrafts[key].text,source);assert.equal(h.$('.ps-status').textContent,'');
 }finally{h.close();}
});
for(const failure of ['false','throw'])check('regenerate never replaces a pending visible source when the host '+failure+' rejects it',()=>{
 const h=harness({text:'# accepted\n',onPatch(){if(failure==='throw')throw Error('host rejected');return false;}});
 try{
  const area=h.$('.ps-code');area.value='# pending source\n';area.setSelectionRange(2,9);h.click('[data-action="regenerate"]');
  assert.equal(area.value,'# pending source\n');assert.deepEqual([area.selectionStart,area.selectionEnd],[2,9]);assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# accepted\n');assert.ok(h.$('.ps-status').textContent);assert.equal(h.editor.flush(),false);
 }finally{h.close();}
});
check('rejected native block commits keep their retry signature and do not claim a successful flush',()=>{
 const editorSource=readFileSync(new URL('../src/program-editor-v14.js',import.meta.url),'utf8'),start=editorSource.indexOf('  function commit(workspace)'),end=editorSource.indexOf('\n  function setPaletteChrome',start),original=ownerWorkspace('original'),next=ownerWorkspace('next');
 for(const failure of ['false','throw']){
  let reject=true,calls=0;const context=vm.createContext({lastNativeSignature:JSON.stringify(original),loadedSignature:JSON.stringify(original),keyFor:JSON.stringify,program:()=>normalizeProgramV14({workspace:original}),normalizeProgramV14,notice:'',updateTelemetry(){},emit(){calls++;if(reject){if(failure==='throw')throw Error('Rejected');return false;}return true;}});
  vm.runInContext(editorSource.slice(start,end),context);const signature=context.lastNativeSignature;
  assert.equal(context.commit(next),false);assert.equal(context.lastNativeSignature,signature);assert.equal(context.loadedSignature,signature);
  assert.equal(context.commit(next),false);assert.equal(calls,2,'a rejected graph must be retried');reject=false;assert.equal(context.commit(next),true);assert.equal(calls,3);assert.notEqual(context.lastNativeSignature,signature);
 }
});
check('hidden rejected source survives semantic normalization and blocks disposal until the buffer is accepted',()=>{
 let rejected=true;const h=harness({text:'# accepted\n',onPatch:()=>!rejected});try{
  const area=h.$('.ps-code');area.value='# pending source\n';assert.equal(h.editor.flush(),false);
  h.state.program=normalizeProgramV14({...h.state.program,editorLayout:{codeFontSize:20}});
  assert.equal(h.editor.flush(),false,'a new draft object is not a changed source');
  const views=[{kind:'program',active:false,api:h.editor}];assert.equal(flushProgramEditorsV25(views,{includeHidden:true}),false);assert.equal(area.value,'# pending source\n');
  rejected=false;assert.equal(flushProgramEditorsV25(views,{includeHidden:true}),true);assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# pending source\n');
 }finally{h.close();}
});
check('pending native graph in a hidden editor blocks disposal even after another view selects text',()=>{
 const editorSource=readFileSync(new URL('../src/program-editor-v14.js',import.meta.url),'utf8'),start=editorSource.indexOf('  function flush()'),end=editorSource.indexOf('\n  return {setState,flush',start),original=ownerWorkspace('accepted'),pending=ownerWorkspace('pending');
 let commits=0;const context=vm.createContext({disposed:false,program:()=>({mode:'python'}),previousMode:'blocks',textArea:{value:''},sourceText:'',engine:{save:()=>pending},lastNativeSignature:JSON.stringify(original),loadedSignature:JSON.stringify(original),keyFor:JSON.stringify,notice:'',updateTelemetry(){},commit(){commits++;return true;}});
 vm.runInContext(editorSource.slice(start,end),context);assert.equal(context.flush(),false);assert.equal(commits,0);assert.match(context.notice,/Блоки/);
});

check('font and 12–22px size are persisted, normalized and applied without changing source or simulation',()=>{
 assert.equal(normalizeProgramUiV17({editorLayout:{codeFontSize:100,codeFont:'web-font'}}).editorLayout.codeFontSize,22);
 assert.equal(normalizeProgramUiV17({editorLayout:{codeFontSize:3,codeFont:'web-font'}}).editorLayout.codeFontSize,12);
 assert.equal(normalizeProgramUiV17({editorLayout:{codeFont:'web-font'}}).editorLayout.codeFont,'system');
 const h=harness();let saved;
 try{
  const source=h.editor.getCode(),sim=structuredClone(h.state.sim);h.click('[data-action="code-settings"]');
  assert.equal(h.$('.ps-code-settings').hidden,false);assert.equal(h.dom.window.getComputedStyle(h.$('.ps-code-settings')).position,'absolute');
  h.change('[data-code-font-size]',22);h.change('[data-code-font]','menlo');
  assert.equal(h.container.style.getPropertyValue('--ps-code-font-size'),'22px');assert.equal(h.container.style.getPropertyValue('--ps-code-line-height'),'35.2px');assert.match(h.container.style.getPropertyValue('--ps-code-font-family'),/^Menlo/);
  saved=JSON.parse(JSON.stringify(h.state.program));assert.equal(saved.editorLayout.codeFontSize,22);assert.equal(saved.editorLayout.codeFont,'menlo');assert.equal(h.editor.getCode(),source);assert.deepEqual(h.state.sim,sim);
  h.$('[data-code-font]').dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(h.$('.ps-code-settings').hidden,true);assert.equal(h.dom.window.document.activeElement,h.$('[data-action="code-settings"]'));
 }finally{h.close();}
 const restored=harness({layout:saved.editorLayout});try{assert.equal(restored.$('[data-code-font-size]').value,'22');assert.equal(restored.$('[data-code-font]').value,'menlo');}finally{restored.close();}
});

check('the command reference groups every supported entry and defaults to closed native categories',async()=>{
 const h=harness();try{
  h.click('[data-action="reference"]');const groups=()=>[...h.container.querySelectorAll('[data-reference-category]')];
  assert.ok(groups().length>=9);assert.ok(groups().every(group=>!group.open));assert.equal(h.container.querySelectorAll('[data-snippet]').length,programCommandReferenceV17('simple','python',h.state.robot).length);
  groups()[1].open=true;groups()[1].dispatchEvent(new h.dom.window.Event('toggle'));await tick();assert.deepEqual(h.state.program.editorLayout.referenceExpanded,['robot']);
  h.click('[data-action="reference-expand"]');await tick();assert.ok(groups().every(group=>group.open));
  h.click('[data-action="reference-collapse"]');await tick();assert.ok(groups().every(group=>!group.open));assert.deepEqual(h.state.program.editorLayout.referenceExpanded,[]);
  const search=h.$('.ps-reference-search input');search.value='удерж';search.dispatchEvent(new h.dom.window.Event('input',{bubbles:true}));await tick();assert.ok(groups().length);assert.ok(groups().every(group=>group.open));assert.ok(h.$('[data-snippet="key_pressed"]'));assert.deepEqual(h.state.program.editorLayout.referenceExpanded,[]);
  search.value='';search.dispatchEvent(new h.dom.window.Event('input',{bubbles:true}));await tick();assert.ok(groups().every(group=>!group.open));
  const entries=programCommandReferenceV17('arduino','cpp',h.state.robot);assert.equal(groupProgramReferenceV24(entries).reduce((sum,group)=>sum+group.entries.length,0),entries.length);
 }finally{h.close();}
});

check('typing a font size during execution survives telemetry, resizing, Tab and closing without depending on change',()=>{
 const h=harness();try{
  h.state.sim.running=true;h.state.sim.programRuntime={clock:2,status:'Выполняется Python',serial:[]};h.editor.setState(h.state);const source=h.editor.getCode();
  h.click('[data-action="code-settings"]');const input=h.$('[data-code-font-size]');assert.equal(h.dom.window.document.activeElement,input);
  const type=value=>{input.value=value;input.dispatchEvent(new h.dom.window.Event('input',{bubbles:true}));};
  type('18');assert.equal(h.state.program.editorLayout.codeFontSize,18,'valid input must persist before blur/change');assert.equal(h.container.style.getPropertyValue('--ps-code-font-size'),'18px');
  for(let index=0;index<60;index++){h.state.sim.time+=.01;h.state.sim.programRuntime.clock+=.01;h.editor.setState(h.state);}
  h.resize(620);assert.equal(input.value,'18');assert.equal(h.state.sim.running,true);assert.equal(h.editor.getCode(),source);
  input.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'Tab',bubbles:true}));h.$('[data-code-font]').focus();h.click('[data-action="code-settings-close"]');h.click('[data-action="code-settings"]');assert.equal(input.value,'18');
  type('');h.resize(650);assert.equal(input.value,'');assert.equal(h.state.program.editorLayout.codeFontSize,18);
  type('1');h.resize(680);assert.equal(input.value,'1','a refresh must preserve partial typing');assert.equal(h.state.program.editorLayout.codeFontSize,18);
  type('19');h.click('[data-action="code-settings-close"]');h.click('[data-action="code-settings"]');assert.equal(input.value,'19');assert.equal(h.container.style.getPropertyValue('--ps-code-font-size'),'19px');
  type('99');assert.equal(h.state.program.editorLayout.codeFontSize,19);h.click('[data-action="code-settings-close"]');h.click('[data-action="code-settings"]');assert.equal(input.value,'22');assert.equal(h.state.program.editorLayout.codeFontSize,22);
  assert.equal(h.state.sim.running,true);assert.equal(h.editor.getCode(),source);
 }finally{h.close();}
});

check('click and drag insert real defaults which compile and execute for Python and C++',()=>{
 for(const language of ['python','cpp'])for(const control of ['simple','arduino'])for(const via of ['click','drag']){
  const text=language==='python'?'def setup():\n    \n':'void setup() {\n  \n}\n',h=harness({mode:language,control,text});
  try{
   h.click('[data-action="reference"]');h.click('[data-action="reference-expand"]');const id=control==='simple'?'motors':language==='python'?'pinMode':'command:pinMode',entry=programCommandReferenceV17(control,language,h.state.robot).find(item=>item.id===id),area=h.$('.ps-code');area.setSelectionRange(text.indexOf('\n')+1,text.indexOf('\n')+1);
   if(via==='click')h.click('[data-snippet="'+id+'"]');
   else{
    const values=new Map(),transfer={effectAllowed:'',dropEffect:'',get types(){return [...values.keys()]},setData(key,value){values.set(key,value)},getData(key){return values.get(key)||''}},drag=new h.dom.window.Event('dragstart',{bubbles:true,cancelable:true});Object.defineProperty(drag,'dataTransfer',{value:transfer});h.$('[data-snippet="'+id+'"]').dispatchEvent(drag);assert.equal(values.get(PROGRAM_SNIPPET_MIME_V17),entry.example);
    const drop=new h.dom.window.MouseEvent('drop',{bubbles:true,cancelable:true,clientY:34});Object.defineProperty(drop,'dataTransfer',{value:transfer});area.dispatchEvent(drop);
   }
   const source=h.editor.getCode(),compiled=compileSourceProgramV17(source,language,{robot:h.state.robot,control});assert.equal(compiled.ok,true,compiled.error+'\n'+source);assert.ok(source.includes(control==='simple'?'35':'5, OUTPUT'));assert.doesNotMatch(source,/pin, mode|direction, speed/);
   h.state.sim.running=true;const result=stepSourceProgramV17(h.state,.01);assert.equal(result.error,null,result.error);if(control==='simple'&&language==='cpp')assert.equal(result.left,.35);metrics.insertedAndExecuted++;
  }finally{h.close();}
 }
});

check('function snippets are added at top level even when the caret is inside a body',()=>{
 for(const language of ['python','cpp']){
  const h=harness({mode:language,text:language==='python'?'def setup():\n    wait(0.02)\n':'void setup() {\n  wait(0.02);\n}\n'});try{
   h.click('[data-action="reference"]');h.click('[data-action="reference-expand"]');h.$('.ps-code').setSelectionRange(16,16);h.click('[data-snippet="'+(language==='python'?'function':'language:function')+'"]');
   const source=h.editor.getCode(),compiled=compileSourceProgramV17(source,language,{robot:h.state.robot});assert.equal(compiled.ok,true,compiled.error+'\n'+source);assert.match(source,language==='python'?/\ndef pause_for/:/\nvoid pauseFor/);
  }finally{h.close();}
 }
});

check('key-hold snippets command the motors only while the assigned key is held',()=>{
 for(const language of ['python','cpp']){
  const robot=robotPresetConfig('user'),snippet=programCommandReferenceV17('simple',language,robot).find(entry=>entry.id==='key_hold').example,source=language==='python'?'def loop():\n'+snippet.split('\n').map(line=>'    '+line).join('\n'):'void loop() {\n'+snippet+'\n}',h=harness({mode:language,text:source}),input=installManipulatorInputsV20({target:h.dom.window.document.querySelector('#field'),getState:()=>h.state,toField:()=>({x:0,z:0})});
  try{
   h.state.sim.running=true;const advance=()=>{let result;for(let i=0;i<6;i++){result=stepSourceProgramV17(h.state,.01);h.state.sim.time+=.01;assert.equal(result.error,null,result.error);}return result;};
   assert.equal(advance().left,0);input.pressKey('Space');assert.equal(advance().left,0);input.releaseKey('Space');input.pressKey('ArrowUp');assert.equal(advance().left,.35);assert.equal(advance().right,.35);input.releaseKey('ArrowUp');assert.equal(advance().left,0);metrics.keyRuns++;
  }finally{input.dispose();h.close();}
 }
});

check('one-press snippets execute once per press, including a long hold and a later second press',()=>{
 for(const language of ['python','cpp']){
  const robot=robotPresetConfig('user'),snippet=programCommandReferenceV17('simple',language,robot).find(entry=>entry.id==='key_press').example,source=language==='python'?'def loop():\n'+snippet.split('\n').map(line=>'    '+line).join('\n'):'void loop() {\n'+snippet+'\n}',h=harness({mode:language,text:source}),input=installManipulatorInputsV20({target:h.dom.window.document.querySelector('#field'),getState:()=>h.state,toField:()=>({x:0,z:0})});
  try{
   h.state.sim.running=true;const advance=(steps=10)=>{for(let i=0;i<steps;i++){const result=stepSourceProgramV17(h.state,.01);h.state.sim.time+=.01;assert.equal(result.error,null,result.error);}};
   advance();assert.deepEqual(h.state.sim.programRuntime.serial,[]);input.pressKey('Space');advance(40);assert.deepEqual(h.state.sim.programRuntime.serial,['1']);input.releaseKey('Space');advance();input.pressKey('Space');advance();assert.deepEqual(h.state.sim.programRuntime.serial,['1','1']);metrics.keyRuns++;
  }finally{input.dispose();h.close();}
 }
});

check('error diagnostics highlight the authored line and the jump button selects that exact line',()=>{
 const text='# first\n\ndef setup():\n    missingCall()\n',h=harness({text});try{
  const compiled=compileSourceProgramV17(text,'python',{robot:h.state.robot});assert.equal(compiled.ok,false);h.state.sim.programRuntime={error:compiled.error,diagnostics:compiled.diagnostics};h.editor.setState(h.state);
  assert.equal(h.$('[data-action="error-line"]').textContent,'Строка 4');assert.equal(h.$('[data-code-line="4"]').classList.contains('is-error'),true);h.click('[data-action="error-line"]');const area=h.$('.ps-code');assert.equal(area.value.slice(area.selectionStart,area.selectionEnd),'    missingCall()');assert.equal(h.dom.window.document.activeElement,area);
 }finally{h.close();}
});

check('the closed example tree opens with keyboard focus and paired loading is delegated before fallback generation',()=>{
 const calls=[],h=harness({onLoadExample:(id,context)=>{calls.push({id,context});return true;}});try{
  h.click('[data-action="examples"]');const folders=[...h.container.querySelectorAll('[data-example-folder]')];assert.ok(folders.length);assert.ok(folders.every(folder=>!folder.open));assert.equal(h.dom.window.document.activeElement,folders[0].querySelector('summary'));
  h.click('[data-example-expand="all"]');assert.ok(folders.every(folder=>folder.open));const example=h.$('[data-example]');example.focus();assert.equal(h.$('.ps-example-description').hidden,false);const source=h.editor.getCode(),patchCount=h.patches.length;example.click();assert.deepEqual(calls,[{id:example.dataset.example,context:{mode:'python',control:'simple'}}]);assert.equal(h.editor.getCode(),source);assert.equal(h.patches.length,patchCount);assert.equal(h.$('.ps-examples').hidden,true);
 }finally{h.close();}
});

check('example drafts stay fresh after loading short C++ code and become stale only after blocks change',()=>{
 for(const mode of ['cpp','python']){
  const h=harness({mode});try{
   h.click('[data-action="examples"]');h.click('[data-example-expand="all"]');h.click('[data-example="v24-forward-time"]');h.editor.setState(h.state);
   const p=h.state.program,key=programCodeKeyV17(p,h.state.robot),draft=p.codeDrafts[key],canonical=generateProgramCodeV14(p,h.state.robot,mode),runtime=generateProgramCodeV14(p,h.state.robot,mode,{runtimeOnly:true});
   assert.equal(draft.text,runtime);assert.equal(draft.generatedFrom,programSourceFingerprintV17(canonical));assert.equal(h.editor.getCode(),runtime);
   if(mode==='cpp'){assert.notEqual(runtime,canonical);assert.match(runtime,/^\/\/ ASA Robotics Studio · C\+\+ \/ API симулятора/);}
   assert.equal(h.$('[data-action="regenerate"]').title,'Заменить черновик кодом из блоков');assert.equal(compileSourceProgramV17(runtime,mode,{robot:h.state.robot}).ok,true);
   const workspace=structuredClone(p.workspace);workspace.setup.push({id:'new-visible-print',type:'asa_serial_print',fields:{},inputs:{TEXT:{type:'asa_number',fields:{VALUE:42}}},body:[],elseBody:[]});
   h.state.program=normalizeProgramV14({...p,workspace});h.editor.setState(h.state);
   assert.match(h.$('[data-action="regenerate"]').title,/^Блоки изменились\./);assert.equal(h.editor.getCode(),runtime,'changed blocks cannot replace the saved source implicitly');
  }finally{h.close();}
 }
});

after(()=>{
 const sourceChangedDuringRun=files.filter(file=>sha(file)!==sourceSha256[file]);
 writeFileSync(new URL('../assets/validation/program-editor-v24.json',import.meta.url),JSON.stringify({revision:24,suite:'program-editor-v24',passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,metrics,sourceSha256,sourceChangedDuringRun,scope:'Real Scratch WorkspaceSvg renderer and connections under a JSDOM geometry boundary; real editor DOM events and bounded runtimes; actual main.js campus-loader, robot-bank and project handlers with production models and stubbed view/history notifications. Browser pixels, drag hit-testing, OS font installation, native undo and physical devices require separate browser/device checks.'},null,2)+'\n');
 assert.deepEqual(sourceChangedDuringRun,[],'Sources changed during focused verification');
});
