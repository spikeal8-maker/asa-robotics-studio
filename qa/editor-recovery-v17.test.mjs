import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import * as ScratchBlocks from 'scratch-blocks';
import {installProjectSaveShortcutV17,commitScratchFieldEditorsV17} from '../src/project-shortcuts-v17.js';
import {scratchStateToProgramV15} from '../src/program-scratch-adapter-v15.js';
import {installScratchDuplicationV26} from '../src/scratch-duplicate-v26.js';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeProgramV14,templateProgramV17,templateProgramV19,templateArmProgramV15,generateProgramCodeV14,stepProgramV14,resetProgramV14,readProgramPinV17} from '../src/program-runtime-v14.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {resetMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {programCodeKeyV17,programSourceFingerprintV17} from '../src/program-ui-state-v17.js';
import {createManipulatorConfig,setManipulatorTool,setManipulatorToolActive,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {studentProjectTransportV17} from '../src/program-student-policy-v17.js';
import {defaultRobotParts,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings} from '../src/layout-settings-v6.js';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {makeDirtyHarness,sourceFiles as dirtySourceFiles} from './project-dirty-harness-v25.mjs';
import {serializeProjectFileV26,parseProjectFileV26,projectFilenameV26,PROJECT_FILE_FORMAT_V26} from '../src/project-file-v26.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {normalizeFieldImage} from '../src/field-image-v13.js';
import {confirmProjectTransitionV25} from '../src/project-confirmation-v25.js';
import {icon} from '../src/ui-kit.js';

const checks=[],failures=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const source=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function productionFunction(name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0);
  for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
    const text=source.slice(start,end);
    try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
  }
  throw Error('Cannot extract production function '+name);
}
function makeState(mode='cpp',control='simple'){
  return {program:normalizeProgramV14({mode,control,workspace:templateProgramV17('straight',control,{speed:28})}),robot:normalizeCatalogRobot({parts:{...defaultRobotParts(),lineSensor:'lineSensor-tcrt5000'},lineSensorCount:2,powerSwitchOn:true,accessoryPowerOn:true}),sim:{running:false,time:0},circuit:{powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true}};
}
function saveHarness(){
  // Use the complete production initializer/projectData, normalizers and guard.
  // A four-property mock document cannot exercise the full-file Save contract.
  const h=makeDirtyHarness('empty',100),context=h.context,state=h.state,initial=makeState();
  state.program=initial.program;state.robot=context.normalizeRobot(initial.robot);
  const dom=new JSDOM('<div id="app"><div id="editor"></div><span id="saved-indicator"></span></div><div class="blocklyWidgetDiv"><input></div>',{url:'https://studio.invalid/'}),messages=[],downloads=[],timers=[];
  const container=dom.window.document.querySelector('#editor');
  const editor=createProgramV14(container,{state,onChange:patch=>{state.program=normalizeProgramV14({...state.program,...patch.program});}});
  Object.assign(context,MAIN_DEPENDENCIES_V17,{document:dom.window.document,$:selector=>dom.window.document.querySelector(selector),localStorage:dom.window.localStorage,
    normalizeFieldMark,normalizeFieldImage,serializeProjectFileV26,parseProjectFileV26,projectFilenameV26,confirmProjectTransitionV25,Blob,icon,
    toast:text=>messages.push(text),installProjectSaveShortcutV17,
    URL:{createObjectURL(blob){const url='blob:save-harness-'+downloads.length;downloads.push({blob,url});return url;},revokeObjectURL(url){const download=downloads.find(item=>item.url===url);if(download)download.revoked=true;}},
    setTimeout(callback,delay){timers.push({callback,delay});return timers.length;}
  });
  // Anchor activation and the browser URL registry are host boundaries. The
  // production downloadBlob, serializer and durable browser save run unchanged.
  dom.window.HTMLAnchorElement.prototype.click=function(){const item=downloads.find(download=>download.url===this.href);assert.ok(item);item.name=this.download;item.activated=true;};
  vm.runInContext(['adaptRearSupport','validateProject','flushProjectEditorsV25','saveProject','downloadBlob','downloadProjectFileV26','updateSaveStatus'].map(productionFunction).join('\n'),context);
  const guardSetup=source.split('\n').find(line=>line.startsWith('savedProjectGuardV25=createSavedProjectGuardV25('));assert.ok(guardSetup);vm.runInContext(guardSetup,context);
  // The initializer owns lexical application variables. Bridge test access to
  // those actual variables, rather than shadowing them with inert VM properties.
  for(const name of ['views','dirty','lastSaved','studioSettingsV26'])Object.defineProperty(context,name,{configurable:true,get:()=>vm.runInContext(name,context),set:value=>{context.saveHarnessValue=value;try{vm.runInContext(name+'=saveHarnessValue',context);}finally{delete context.saveHarnessValue;}}});
  context.views=[{kind:'program',active:true,api:editor}];context.dirty=true;
  // The exact production registration must route Ctrl/Cmd+S through full file
  // Save, while preserving modal guards and capture-phase native input flushing.
  const registration=source.split('\n').find(line=>line.startsWith('installProjectSaveShortcutV17('));assert.ok(registration);vm.runInContext(registration,context);
  const store=vm.runInContext('STORE',context);
  return {dom,state,editor,container,messages,downloads,context,read:()=>JSON.parse(dom.window.localStorage.getItem(store)),dispose(){context.studioSettingsV26?.dispose();editor.dispose();for(const timer of timers)timer.callback();dom.window.close();}};
}
async function assertDownloadedProject(h){
  assert.equal(h.downloads.length,1);const download=h.downloads[0];assert.equal(download.activated,true);assert.equal(download.name,projectFilenameV26(h.state.name));assert.equal(download.blob.type,'application/json;charset=utf-8');
  const text=await download.blob.text(),envelope=JSON.parse(text),parsed=parseProjectFileV26(text,{validateProject:h.context.validateProject});
  assert.equal(envelope.format,PROJECT_FILE_FORMAT_V26);assert.equal(envelope.version,1);assert.equal(parsed.complete,true);
  assert.deepEqual(envelope.project,JSON.parse(JSON.stringify(h.context.projectData())));assert.deepEqual(envelope.project,h.read());
  for(const key of ['robot','robotProgramBank','field','lines','objects','circuit','program','view','layout'])assert.ok(Object.hasOwn(envelope.project,key),key+' is in the full file');
  assert.equal(Object.hasOwn(envelope.project,'sim'),false);assert.equal(h.dom.window.document.querySelector('a[download]'),null);return envelope;
}
check('rejected editor buffers block actual Save, Play, tab changes and workspace destruction',()=>{
  for(const failure of ['false','throw']){
    const state=makeState('python'),messages=[],storage=new Map(),view={kind:'program',active:true,api:{flush(){if(failure==='throw')throw Error('Rejected input');return false;}}};
    const context=vm.createContext({...MAIN_DEPENDENCIES_V17,state,views:[view],labels:{field:'Поле',program:'Программа'},localStorage:{setItem:(key,value)=>storage.set(key,value)},STORE:'project',projectData:()=>structuredClone(state),dirty:true,lastSaved:'ранее',toast:message=>messages.push(message)});
    vm.runInContext(['saveProject','play','setTab','renderWorkspace'].map(productionFunction).join('\n'),context);
    state.tab='program';assert.equal(context.saveProject(),false);assert.equal(context.play(),false);assert.equal(context.setTab('field'),false);assert.equal(context.renderWorkspace(),false);
    assert.equal(storage.size,0);assert.equal(state.sim.running,false);assert.equal(state.tab,'program');assert.equal(context.dirty,true);assert.equal(context.lastSaved,'ранее');assert.equal(messages.length,3);
  }
});
check('actual Save reports failure without clearing dirty state and succeeds only after storage accepts it',()=>{
  const h=saveHarness();try{
    const original=h.context.localStorage;h.context.localStorage={setItem(){throw Error('QuotaExceededError');}};
    assert.equal(h.context.saveProject(),false);assert.equal(h.context.dirty,true);assert.equal(h.read(),null);assert.match(h.messages.at(-1),/изменения остаются/);
    h.context.localStorage=original;assert.equal(h.context.saveProject(),true);assert.equal(h.context.dirty,false);assert.ok(h.read());
  }finally{h.dispose();}
});
check('Ctrl/Cmd+S inside the real source editor saves the complete project and prevents browser Save As',async()=>{
  for(const modifier of ['ctrlKey','metaKey']){
    const h=saveHarness();try{
      const graph=structuredClone(h.state.program.workspace),area=h.container.querySelector('.ps-code'),text='// '+modifier+'\nvoid loop(){ delay(25); }\n';
      area.value=text;area.dispatchEvent(new h.dom.window.Event('input',{bubbles:true}));
      const event=new h.dom.window.KeyboardEvent('keydown',{key:'s',[modifier]:true,bubbles:true,cancelable:true});area.dispatchEvent(event);
      assert.equal(event.defaultPrevented,true);assert.equal(h.messages.length,1);
      const saved=h.read();assert.deepEqual(saved.program.workspace,graph);assert.equal(saved.program.codeDrafts[programCodeKeyV17(saved.program,saved.robot)].text,text);await assertDownloadedProject(h);
    }finally{h.dispose();}
  }
});
check('physical Ctrl/Cmd+S saves Russian-layout source and ignores composition and Alt',async()=>{
  for(const modifier of ['ctrlKey','metaKey']){
    const h=saveHarness();try{
      const area=h.container.querySelector('.ps-code'),text='// русский текст\nvoid loop(){wait(.02);}';area.value=text;
      const key=new h.dom.window.KeyboardEvent('keydown',{key:'ы',code:'KeyS',[modifier]:true,bubbles:true,cancelable:true});area.dispatchEvent(key);
      assert.equal(key.defaultPrevented,true);assert.equal(h.read().program.codeDrafts[programCodeKeyV17(h.state.program,h.state.robot)].text,text);
      for(const extra of [{isComposing:true},{altKey:true}]){const skipped=new h.dom.window.KeyboardEvent('keydown',{key:'ы',code:'KeyS',[modifier]:true,...extra,bubbles:true,cancelable:true});area.dispatchEvent(skipped);assert.equal(skipped.defaultPrevented,false);}
      assert.equal(h.messages.length,1);await assertDownloadedProject(h);
    }finally{h.dispose();}
  }
});
check('project Save flushes an uncommitted editor value before serializing local storage',async()=>{
  const h=saveHarness();try{
    const area=h.container.querySelector('.ps-code'),text='// latest native value\nvoid loop(){ delay(40); }\n';area.value=text;
    area.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'S',ctrlKey:true,bubbles:true,cancelable:true}));
    assert.equal(h.read().program.codeDrafts[programCodeKeyV17(h.state.program,h.state.robot)].text,text);await assertDownloadedProject(h);
  }finally{h.dispose();}
});
check('capture Save crosses a Blockly input stopPropagation boundary and retains block workspaces',async()=>{
  const h=saveHarness();try{
    const input=h.dom.window.document.querySelector('.blocklyWidgetDiv input');input.addEventListener('keydown',event=>event.stopPropagation());
    h.state.program.workspaces.arduino=templateProgramV17('line','arduino');
    const event=new h.dom.window.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true});input.dispatchEvent(event);
    assert.equal(event.defaultPrevented,true);assert.deepEqual(h.read().program.workspaces,h.state.program.workspaces);
    input.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'s',ctrlKey:true,repeat:true,bubbles:true,cancelable:true}));assert.equal(h.messages.length,1);
    const ordinary=new h.dom.window.KeyboardEvent('keydown',{key:'s',bubbles:true,cancelable:true});input.dispatchEvent(ordinary);assert.equal(ordinary.defaultPrevented,false);await assertDownloadedProject(h);
  }finally{h.dispose();}
});
check('Save stops before hidden views when a conflicting visible buffer rejects flush without overwriting a newer draft',()=>{
  const h=saveHarness();try{
    let hiddenFlushes=0;h.context.views.push({kind:'program',active:false,api:{flush(){hiddenFlushes++;h.state.program.workspace=null;}}});
    const key=programCodeKeyV17(h.state.program,h.state.robot),newer='// newer draft from another active view\n';
    h.container.querySelector('.ps-code').value='// stale pending value\n';
    h.state.program=normalizeProgramV14({...h.state.program,codeDrafts:{[key]:{text:newer,generatedFrom:'newer'}}});
    h.container.querySelector('.ps-code').dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));
    assert.equal(hiddenFlushes,0);assert.equal(h.read(),null);assert.equal(h.state.program.codeDrafts[key].text,newer);assert.equal(h.container.querySelector('.ps-code').value,'// stale pending value\n');assert.ok(h.state.program.workspace);assert.equal(h.context.dirty,true);
  }finally{h.dispose();}
});
check('native unfinished numeric field commits through the production Scratch save without closing a different workspace',async()=>{
  const h=saveHarness(),S=ScratchBlocks,previousGlobals=Object.fromEntries(['window','document','Element'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),previousMain=S.common.getMainWorkspace();
  const workspaces=[];let fragmentDuplication;
  try{
    for(const key of ['window','document','Element'])Object.defineProperty(globalThis,key,{value:key==='window'?h.dom.window:key==='document'?h.dom.window.document:h.dom.window.Element,configurable:true,writable:true});
    S.utils.xml.injectDependencies({document:h.dom.window.document,DOMParser:h.dom.window.DOMParser,XMLSerializer:h.dom.window.XMLSerializer});
    S.defineBlocksWithJsonArray([
      {type:'robot_start',message0:'старт %1',args0:[{type:'input_statement',name:'DO'}]},
      {type:'robot_wheels',message0:'колёса %1 %2',args0:[{type:'input_value',name:'LEFT'},{type:'input_value',name:'RIGHT'}],previousStatement:null,nextStatement:null},
      {type:'asa_number',message0:'%1',args0:[{type:'field_number',name:'VALUE',value:28}],output:'Number'},
    ]);
    function nativeWorkspace(){
      const w=new S.Workspace();workspaces.push(w);
      // Geometry/focus are DOM boundary doubles; native input validation,
      // input events, WidgetDiv disposal, connections and serialization execute.
      w.getRenderer=()=>({getClassName:()=>''});w.getTheme=()=>({getClassName:()=>''});w.markFocused=()=>{};
      const start=w.newBlock('robot_start'),drive=w.newBlock('robot_wheels'),left=w.newBlock('asa_number'),right=w.newBlock('asa_number');start.getInput('DO').connection.connect(drive.previousConnection);drive.getInput('LEFT').connection.connect(left.outputConnection);drive.getInput('RIGHT').connection.connect(right.outputConnection);
      return {w,field:left.getField('VALUE')};
    }
    function openField(w,field){
      S.common.setMainWorkspace(w);field.workspace_=w;const clickTarget=h.dom.window.document.createElementNS('http://www.w3.org/2000/svg','g');h.dom.window.document.body.append(clickTarget);field.getClickTarget_=()=>clickTarget;
      field.widgetCreate_=function(){const input=h.dom.window.document.createElement('input');input.value=String(this.getValue());S.WidgetDiv.getDiv().append(input);this.bindInputEvents_(input);return input;};field.showInlineEditor(false,false);return field.htmlInput_;
    }
    const own=nativeWorkspace(),other=nativeWorkspace();S.WidgetDiv.createDom();
    openField(other.w,other.field);commitScratchFieldEditorsV17(S,own.w);assert.equal(S.WidgetDiv.isVisible(),true);assert.equal(other.field.isBeingEdited_,true);commitScratchFieldEditorsV17(S,other.w);
    const area=openField(own.w,own.field);area.value='37';area.dispatchEvent(new h.dom.window.Event('input',{bubbles:true}));assert.equal(own.field.isBeingEdited_,true);assert.equal(S.WidgetDiv.isVisible(),true);
    const scratchSource=fs.readFileSync(new URL('../src/scratch-workspace-v15.js',import.meta.url),'utf8'),saveMethod=scratchSource.split('\n').find(line=>line.trimStart().startsWith('save(){'));assert.ok(saveMethod);
    // The extracted production method now cancels its pending fragment before
    // committing native fields. Supply the actual workspace-owned controller,
    // as createScratchWorkspaceV15 does; an absent closure would reject flush
    // before native field validation/disposal can execute.
    fragmentDuplication=installScratchDuplicationV26(S,own.w,{host:h.container});
    const engineSave=vm.runInNewContext('({'+saveMethod+'}).save',{ScratchBlocks:S,workspace:own.w,fragmentDuplication,commitScratchFieldEditorsV17,scratchStateToProgramV15,cancelAnimationFrame(){},changeFrame:0});
    h.state.program=normalizeProgramV14({...h.state.program,mode:'blocks'});h.context.views=[{kind:'program',active:true,api:{flush(){h.state.program=normalizeProgramV14({...h.state.program,workspace:engineSave()});}}}];
    area.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));
    assert.equal(own.field.isBeingEdited_,false);assert.equal(S.WidgetDiv.isVisible(),false);assert.equal(h.read().program.workspace.setup[0].inputs.LEFT.fields.VALUE,37);const downloaded=await assertDownloadedProject(h);assert.equal(downloaded.project.program.workspace.setup[0].inputs.LEFT.fields.VALUE,37);
  }finally{
    fragmentDuplication?.dispose();if(S.WidgetDiv.isVisible())S.WidgetDiv.hide();for(const w of workspaces)w.dispose();S.WidgetDiv.testOnly_setDiv(null);S.common.setMainWorkspace(previousMain);
    for(const [key,descriptor]of Object.entries(previousGlobals))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];h.dispose();
  }
});
check('actual shell renders the native settings avatar and disposes the open settings session before rebuilding',()=>{
  const h=saveHarness();try{
    vm.runInContext(['button','ib','closeMenu','renderShell'].map(productionFunction).join('\n'),h.context);
    h.context.renderShell();const avatar=h.dom.window.document.querySelector('.header [data-action="settings"]');assert.ok(avatar);assert.equal(avatar.getAttribute('aria-label'),'Настройки пользователя');assert.ok(avatar.querySelector('svg'));
    h.context.studioSettingsV26=h.context.createStudioSettingsV26({document:h.dom.window.document});h.context.studioSettingsV26.open({returnFocus:avatar});assert.equal(h.context.studioSettingsV26.isOpen,true);assert.ok(h.dom.window.document.querySelector('.studio-settings-backdrop-v26'));
    h.context.renderShell();assert.equal(h.context.studioSettingsV26.isOpen,false);assert.equal(h.dom.window.document.querySelector('.studio-settings-backdrop-v26'),null);assert.equal(h.dom.window.document.querySelector('[inert]'),null);assert.ok(h.dom.window.document.querySelector('.header [data-action="settings"]'));assert.equal(h.downloads.length,0);
  }finally{h.dispose();}
});
check('Save shortcut teardown and unrelated editor shortcuts preserve their event behavior',()=>{
  const dom=new JSDOM('<textarea></textarea>');let saves=0;
  const remove=installProjectSaveShortcutV17(dom.window.document,()=>saves++),area=dom.window.document.querySelector('textarea');
  try{
    for(const init of [{key:'z',ctrlKey:true},{key:'s',altKey:true,ctrlKey:true},{key:'s',ctrlKey:true,isComposing:true}]){const e=new dom.window.KeyboardEvent('keydown',{...init,bubbles:true,cancelable:true});area.dispatchEvent(e);assert.equal(e.defaultPrevented,false);}
    assert.equal(saves,0);remove();const e=new dom.window.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true});area.dispatchEvent(e);assert.equal(e.defaultPrevented,false);assert.equal(saves,0);
  }finally{dom.window.close();}
});
check('student file roundtrip retains both languages for all robot families while excluding every bank graph',()=>{
  const document={format:'ASA-Robotics-Studio',version:17,program:makeState().program,robotProgramBank:{},objects:[],field:{width:2.4}};
  for(const family of ['mobile','arm-articulated','arm-parallel']){
    const p=makeState('python').program;p.workspaces={simple:p.workspace,arduino:templateProgramV17('straight','arduino')};p.codeDrafts={};
    for(const control of ['simple','arduino'])for(const language of ['cpp','python'])p.codeDrafts[`${family}:${control}:${language}`]={text:`// ${family} ${control} ${language}\n`,generatedFrom:'previous'};
    p.cppCustom='// retained legacy '+family;p.hiddenGraph=p.workspace;p.workspaceBackup=p.workspace;document.robotProgramBank[family]=p;
  }
  document.robotProgramBank['not-a-family']={workspace:document.program.workspace};
  const before=structuredClone(document),exported=studentProjectTransportV17(document),imported=studentProjectTransportV17(JSON.parse(JSON.stringify(exported)));
  assert.deepEqual(document,before);assert.deepEqual(imported,exported);assert.equal(exported.program.workspace,null);assert.deepEqual(exported.program.workspaces,{});assert.equal(exported.robotProgramBank['not-a-family'],undefined);
  for(const family of ['mobile','arm-articulated','arm-parallel']){
    const p=normalizeProgramV14(imported.robotProgramBank[family]);assert.equal(p.workspace,null);assert.deepEqual(p.workspaces,{});assert.equal(Object.keys(p.codeDrafts).length,4);assert.deepEqual(p.codeDrafts,before.robotProgramBank[family].codeDrafts);assert.equal(p.cppCustom,before.robotProgramBank[family].cppCustom);
    assert.equal(exported.robotProgramBank[family].hiddenGraph,undefined);assert.equal(exported.robotProgramBank[family].workspaceBackup,undefined);
  }
});
const pin=value=>({type:'asa_analog_pin',fields:{VALUE:value}}),print=expression=>({type:'asa_serial_print',inputs:{TEXT:expression}}),wait={type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:{type:'asa_number',fields:{VALUE:1}}}};
function executeRead({digital,reflectance,analog=777,sensor='lineSensor-tcrt5000',connected=true,pullup=false}){
  const state=makeState('blocks','arduino');state.robot.parts.lineSensor=sensor;state.circuit.lineSensorConnected=connected;state.sim={running:true,time:0,lineSignals:[digital],lineReflectance:[reflectance],lineAnalog:[analog]};
  state.program=normalizeProgramV14({control:'arduino',workspace:{setup:pullup?[{type:'robot_pin_mode',fields:{MODE:'INPUT_PULLUP'},inputs:{PIN:pin('A0')}}]:[],loop:[print({type:'asa_digital_read',inputs:{PIN:pin('A0')}}),print({type:'asa_analog_read',inputs:{PIN:pin('A0')}}),wait]}});
  const result=stepProgramV14(state,.01);assert.equal(result.error,null);return state.sim.programRuntime.serial;
}
check('actual Arduino VM ADC reads KY-033 DO voltage rather than a fabricated continuous AO signal',()=>{
  for(const reflectance of [0,.25,.5,.75,1])for(const digital of [0,1])assert.deepEqual(executeRead({reflectance,digital}),[String(digital),String(digital?1023:0)]);
});
check('fixed-wiring input disconnection, pull-up, Uno aliases and legacy AO have explicit distinct semantics',()=>{
  assert.deepEqual(executeRead({digital:1,reflectance:.5,connected:false}),['0','0']);
  assert.deepEqual(executeRead({digital:0,reflectance:.5,connected:false,pullup:true}),['1','1023']);
  assert.deepEqual(executeRead({digital:0,reflectance:.25,sensor:'lineSensor-qtr'}),['0','767']);
  const state=makeState();state.sim.lineSignals=[1,0];for(const alias of ['A0',14,0])assert.equal(readProgramPinV17(state,alias,{analog:true}),1023);
  state.robot.parts.lineSensor='unknown-module';assert.throws(()=>readProgramPinV17(state,'A0',{analog:true}),/модель.*не поддерживается/);
});
check('installed AO reflection stays continuous while digital-only DO rejects the reflection command',()=>{
  for(const value of [0,120,500,850,1023]){
    const state=makeState('blocks');state.robot.parts.lineSensor='lineSensor-qtr';state.sim={running:true,time:0,lineSignals:[1],lineAnalog:[value],lineReflectance:[.25]};
    state.program=normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[print({type:'robot_reflectance',fields:{INDEX:0}}),wait]}});
    assert.equal(stepProgramV14(state,.01).error,null);assert.deepEqual(state.sim.programRuntime.serial,[String(value)]);
  }
  const digital=makeState('blocks');digital.sim={running:true,time:0,lineSignals:[1],lineAnalog:[500],lineReflectance:[.25]};
  digital.program=normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[print({type:'robot_reflectance',fields:{INDEX:0}}),wait]}});
  assert.equal(stepProgramV14(digital,.01).error,'Не установлен аналоговый датчик линии (AO)');
  assert.deepEqual(digital.sim.programRuntime.serial,[],'DO cannot fabricate a continuous reflection report');
});
function executionHarness(language='cpp'){
  const state=makeState(language),calls=[],messages=[];state.name='Проверка редактора';state.robotProgramBank={};state.field={};state.lines=[];state.objects=[];state.view={};state.layout={programSecondaryAuto:false};state.tab='program';state.sim.left=state.sim.right=0;
  const noop=name=>(()=>calls.push(name)),context=vm.createContext({...MAIN_DEPENDENCIES_V17,diagnostics:null,state,views:[],manual:{forward:0,turn:0},pressed:new Set(),dirty:false,clone:structuredClone,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17,stepProgramV14,resetProgramV14,normalizeProgramV14,templateProgramV17,templateProgramV19,templateArmProgramV15,resetMotorTelemetryV19,setManipulatorTool,setManipulatorToolActive,MANIPULATOR_LIMITS,
    normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,customGeometryWarnings,readAssemblySettings,baselineObjects:state.objects,fieldManager:null,fieldAudio:null,fieldImageStatus:()=>({status:'ready'}),toast:text=>messages.push(text),...Object.fromEntries(['renderToolbar','updateMetrics','refreshViews','renderInspector','updateSaveStatus','checkpoint'].map(name=>[name,noop(name)]))});
  // The actual save baseline and dirty helpers are dependencies of mergePatch.
  // UI render notifications remain boundary observations; robot normalization,
  // assembly validation and saved-source comparison execute production code.
  vm.runInContext(['normalizeRobot','compactRobot','projectData','markDirty','updateProjectDirtyV25','pause','stop','play','programDriveStep','commands','mergePatch'].map(productionFunction).join('\n'),context);
  context.normalizeRobot(state.robot);const normalize=context.normalizeRobot;
  context.normalizeRobot=robot=>{calls.push('normalizeRobot');return normalize(robot);};
  context.savedProjectGuardV25=context.createSavedProjectGuardV25({snapshot:context.projectData,save:()=>{throw Error('No save transition in execution harness');},choose:()=>{throw Error('No replacement transition in execution harness');}});
  const draft=speed=>{const text=generateProgramCodeV14({...state.program,workspace:templateProgramV17('straight','simple',{speed})},state.robot,language);return {[programCodeKeyV17(state.program,state.robot)]:{text,generatedFrom:'edited-source'}};};
  return {state,context,calls,messages,draft,step(dt=.01){const output=context.programDriveStep(dt);state.sim.time+=dt;return output;}};
}
check('actual text patch validation rejects an oversized draft set before changing execution or accepted state',()=>{
  const h=executionHarness('python'),drafts={};for(const key of ['mobile:simple:cpp','mobile:simple:python','mobile:arduino:cpp','mobile:arduino:python','arm-articulated:simple:cpp','arm-articulated:simple:python','arm-parallel:simple:cpp'])drafts[key]={text:'x'.repeat(999999),generatedFrom:''};
  const before=structuredClone(h.state.program);h.state.sim.running=true;h.state.sim.paused=true;h.state.sim.armResumeTargets={targets:[1,2,3],targetGripper:1};
  assert.equal(h.context.mergePatch({program:{codeDrafts:drafts}}),false);assert.deepEqual(h.state.program,before);assert.equal(h.state.sim.running,true);assert.equal(h.state.sim.paused,true);assert.ok(h.state.sim.armResumeTargets);assert.equal(h.calls.length,0);assert.ok(h.messages.length);
});
check('actual Play and physics dispatch execute the visible text with no hidden block workspace',()=>{
  for(const language of ['cpp','python']){
    const h=executionHarness(language);h.state.program.codeDrafts=h.draft(43);h.state.program.workspace=null;h.context.play();
    assert.equal(h.state.sim.running,true);assert.equal(h.state.program.workspace,null);assert.equal(typeof h.context.commands().programStep,'function');
    const drive=h.step();assert.equal(drive.error,null);assert.equal(drive.left,.43);assert.equal(drive.right,.43);assert.equal(h.state.sim.programRuntime.sourceAuthority,'text');assert.equal(h.state.sim.programRuntime.language,language);
  }
});
check('actual source pause/resume preserves time, while a text edit starts the newly visible program',()=>{
  const h=executionHarness();h.state.program.codeDrafts=h.draft(43);h.context.savedProjectGuardV25.markSaved();const saved=h.context.savedProjectGuardV25.saved();h.context.play();h.step(.01);h.step(.01);const clock=h.state.sim.programRuntime.clock;
  h.context.pause();assert.equal(h.state.sim.paused,true);h.context.play();h.step(.01);assert.ok(h.state.sim.programRuntime.clock>clock);
  h.calls.length=0;h.context.mergePatch({program:{codeDrafts:h.draft(61)}});assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);assert.equal(h.calls.includes('refreshViews'),false);assert.equal(h.calls.includes('normalizeRobot'),false);
  assert.equal(h.context.dirty,true);assert.deepEqual(h.context.savedProjectGuardV25.saved(),saved,'accepting editor text must not advance the durable save baseline');
  h.context.play();const result=h.step(.01);assert.equal(result.left,.61);assert.equal(result.right,.61);assert.equal(h.state.sim.programRuntime.clock,.01);
});
check('switching source to blocks resets execution authority and uses the current authored block graph',()=>{
  const h=executionHarness();h.state.program.codeDrafts=h.draft(43);h.context.play();assert.equal(h.step().left,.43);
  h.context.mergePatch({program:{mode:'blocks'}});assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);h.context.play();assert.equal(h.step().left,.28);assert.notEqual(h.state.sim.programRuntime.sourceAuthority,'text');
});
check('actual Play refuses invalid source before starting any otherwise valid block program',()=>{
  const h=executionHarness();h.state.program.codeDrafts={[programCodeKeyV17(h.state.program,h.state.robot)]:{text:'void setup(){} void loop(){ system("external command"); }',generatedFrom:''}};const before=structuredClone(h.state.program.workspace);
  h.context.play();assert.equal(h.state.sim.running,false);assert.ok(h.messages.length);assert.ok(h.state.sim.programRuntime.error);assert.deepEqual(h.state.program.workspace,before);assert.equal(h.state.sim.left,0);assert.equal(h.state.sim.right,0);
});
check('native representation selection atomically changes control/language and clears paused execution and stale arm resume targets',()=>{
 for(const running of [true,false]){
  const h=executionHarness(),dom=new JSDOM('<div id="editor"></div>');h.state.program.codeDrafts=h.draft(43);h.state.program.workspaces.arduino=templateProgramV17('straight','arduino',{speed:62});h.context.play();h.step();if(!running)h.context.pause();
  h.state.sim.armResumeTargets={targets:[-45,35,20,0],targetGripper:0};const changes=[],container=dom.window.document.querySelector('#editor');
  const editor=createProgramV14(container,{state:h.state,onChange:patch=>{changes.push(structuredClone(patch.program));h.context.mergePatch(patch);}});
  try{
   const selector=container.querySelector('[data-representation]');selector.value='arduino:python';selector.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
   assert.equal(changes.length,1);assert.equal(changes[0].control,'arduino');assert.equal(changes[0].mode,'python');assert.equal(h.state.program.control,'arduino');assert.equal(h.state.program.mode,'python');
   assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);assert.equal(h.state.sim.armResumeTargets,undefined);assert.equal(h.state.sim.programRuntime,undefined);assert.ok(h.state.program.codeDrafts['mobile:simple:cpp']);
   h.context.play();const drive=h.step(.01);assert.equal(drive.error,null);assert.ok(Math.abs(drive.left-158/255)<1e-9);assert.ok(Math.abs(drive.right-158/255)<1e-9);assert.equal(h.state.sim.programRuntime.clock,.01);assert.equal(h.state.sim.programRuntime.language,'python');
  }finally{editor.dispose();dom.window.close();}
 }
});
check('live arm tool feedback and editor recreation keep the running source stable while edits still restart actual execution',()=>{
 const h=executionHarness(),dom=new JSDOM('<div id="editor"></div>');h.state.robot.manipulator=createManipulatorConfig('parallel');h.state.program=normalizeProgramV14({mode:'cpp',control:'simple',workspace:{setup:[{type:'asa_robot_tool',fields:{TOOL:'suction'}},structuredClone(wait)],loop:[structuredClone(wait)]}});
 const container=dom.window.document.querySelector('#editor'),makeEditor=()=>createProgramV14(container,{state:h.state,onChange:patch=>h.context.mergePatch(patch)});let editor=makeEditor(),area=container.querySelector('.ps-code');h.context.views=[{kind:'program',active:true,api:editor}];h.context.refreshViews=()=>editor.setState(h.state);
 const recreate=()=>{editor.dispose();editor=makeEditor();area=container.querySelector('.ps-code');h.context.views[0].api=editor;};
 try{
  const initial=area.value;assert.match(initial,/armTool\(ArmTool::Suction\)/);assert.doesNotMatch(initial,/activeTool =/);h.context.play();assert.equal(h.step().error,null);assert.equal(h.state.robot.manipulator.tool,'suction');editor.setState(h.state);
  assert.equal(area.value,initial);assert.equal(h.state.sim.programRuntime.sourceFingerprint,programSourceFingerprintV17(area.value));recreate();assert.equal(area.value,initial,'a newly opened running editor shows the exact executing source');h.context.pause();editor.setState(h.state);assert.equal(h.state.sim.paused,true);assert.equal(area.value,initial);recreate();assert.equal(area.value,initial,'a newly opened paused editor keeps the same source');
  const clock=h.state.sim.programRuntime.clock;h.context.play();h.step();editor.setState(h.state);assert.ok(h.state.sim.programRuntime.clock>clock);assert.equal(area.value,initial);
  h.context.stop();editor.setState(h.state);assert.equal(area.value,initial);setManipulatorTool(h.state.robot,'pen');editor.setState(h.state);assert.equal(h.state.robot.manipulator.tool,'pen');assert.equal(area.value,initial,'selecting a tool does not rewrite the authored tool command');
  const next=area.value;h.context.play();assert.equal(h.step().error,null);editor.setState(h.state);assert.equal(area.value,next);const edited=next+'\n// independent edited text\n';area.value=edited;area.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);assert.equal(h.state.sim.armResumeTargets,undefined);assert.equal(h.state.program.codeDrafts[programCodeKeyV17(h.state.program,h.state.robot)].text,edited);assert.equal(area.value,edited);
  h.context.play();assert.equal(h.step().error,null);assert.equal(h.state.sim.programRuntime.clock,.01);assert.equal(h.state.sim.programRuntime.sourceFingerprint,programSourceFingerprintV17(edited));
 }finally{editor.dispose();dom.window.close();}
});
after(()=>{
  const files=[...new Set([...dirtySourceFiles,'src/project-file-v26.js','src/studio-settings-v26.js','src/ui-kit.js','src/field-camera-v17.js','src/field-annotations-v11.js','src/field-image-v13.js','src/project-confirmation-v25.js','src/main.js','src/motor-telemetry-v19.js','src/program-editor-v14.js','src/program-student-policy-v17.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/manipulator-v15.js','src/manipulator-inputs-v20.js','src/project-shortcuts-v17.js','src/scratch-workspace-v15.js','src/scratch-duplicate-v26.js','src/program-simple-v16.js','src/program-scratch-adapter-v15.js','src/project-saved-state-v25.js','src/catalog.js','src/robot-model.js','src/compatibility-v8.js','src/custom-parts-v8.js','src/layout-settings-v6.js','src/drive-model-v17.js','qa/main-dependencies-v17.mjs','qa/editor-recovery-v17.test.mjs'])];
  const sourceSha256=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(new URL('../'+file,import.meta.url))).digest('hex')]));
  fs.writeFileSync(new URL('../assets/validation/editor-recovery-v17.json',import.meta.url),JSON.stringify({revision:17,suite:'editor-recovery',passed:checks.length,failed:failures.length,checks,failures,sourceSha256,actualProductionSave:true,actualFullProjectSnapshot:true,actualFullFileSerializer:true,downloadBoundary:"Node Blob + JSDOM anchor activation; native browser Save As/disk completion not exercised",actualSettingsShellAndController:true,DOMKeyboardEvents:true,nativeNumericFieldInputAndDisposal:true,nativeFieldGeometryBoundaryDouble:true,blockVMExecuted:true,browserSaveAsDialog:false,physicalArduino:false},null,2)+'\n');
});
