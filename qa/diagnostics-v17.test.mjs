import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {createStudioDiagnosticsV17,classifyDiagnosticErrorV17,diagnosticEnvironmentV17} from '../src/studio-diagnostics-v17.js';
import {normalizeProgramV14,templateProgramV17,templateProgramV19,templateArmProgramV15,stepProgramV14,resetProgramV14} from '../src/program-runtime-v14.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {resetMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {createManipulatorConfig} from '../src/manipulator-v15.js';
import {manipulatorInputSnapshotV20,programKeyIndexV20} from '../src/manipulator-inputs-v20.js';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {icon} from '../src/ui-kit.js';

const studioVersion=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url))).version;
const versionMeta='<meta name="application-version" content="'+studioVersion+'">';
const checks=[],failures=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const source=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function productionFunction(name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'production '+name);
  for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
    const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
  }
  throw Error('Cannot extract '+name);
}
check('bounded ring keeps chronological recent events and reports losses without any timer recording',()=>{
  let now=100;const state={sim:{time:0},program:{mode:'blocks',control:'simple'},robot:{}};
  const log=createStudioDiagnosticsV17({getState:()=>state,now:()=>now,capacity:3});now=100000;assert.equal(log.snapshot().events.length,0);
  for(let i=1;i<=5;i++){now++;state.sim.time=i/10;log.record(i%2?'simulation.start':'simulation.pause',{resumed:i===5});}
  const result=log.snapshot();assert.equal(result.capacity,3);assert.equal(result.dropped,2);assert.deepEqual(result.events.map(x=>x.sequence),[3,4,5]);assert.deepEqual(result.events.map(x=>x.simulationTime),[.3,.4,.5]);assert.equal(result.events.at(-1).resumed,true);
  for(let i=0;i<10000;i++)log.record('simulation.stop');assert.equal(log.snapshot().events.length,3);assert.ok(log.serialize().length<3000);
});
check('exports contain only approved metadata and no project, student source, error text, stack, storage or URL data',()=>{
  const secret='PRIVATE_STUDENT_ANSWER_56e1',state={name:secret,sim:{time:2},program:{mode:'cpp',control:'simple'},robot:{manipulator:{kind:'parallel'}},field:{image:secret},robotProgramBank:{secret}};
  let forbiddenReads=0;for(const property of ['codeDrafts','workspace','workspaces'])Object.defineProperty(state.program,property,{get(){forbiddenReads++;throw Error(secret);}});
  const error=new TypeError('unexpected value '+secret);Object.defineProperty(error,'stack',{get(){forbiddenReads++;throw Error(secret);}});
  const environment={navigator:{userAgent:'Mozilla Chrome/123 '+secret},innerWidth:390,devicePixelRatio:2,location:{href:'https://example.invalid/'+secret+'?token='+secret},localStorage:{getItem(){forbiddenReads++;throw Error(secret);}},isSecureContext:true,WebAssembly:{}};
  const log=createStudioDiagnosticsV17({getState:()=>state,environment,now:()=>50});log.record('program.runtime_error',{error,source:secret,stack:secret,filename:secret,url:secret,project:state});
  assert.equal(log.record(secret,{error}),false);const exported=log.serialize();assert.equal(exported.includes(secret),false);assert.equal(forbiddenReads,0);assert.equal(exported.includes('https:'),false);assert.equal(exported.includes('codeDrafts'),false);
  assert.deepEqual(log.snapshot().environment,{browserFamily:'chromium',viewport:'narrow',pixelRatio:'2x',secureContext:true,webAssembly:true});assert.equal(log.snapshot().events[0].code,'type_error');assert.equal(log.snapshot().events[0].family,'parallel');
});
check('export snapshots are detached and cannot mutate retained events or build identity',()=>{
  const hash='a'.repeat(64),dom=new JSDOM(versionMeta+'<script id="asa-payload-v15" data-sha256="'+hash+'"></script>');
  try{const log=createStudioDiagnosticsV17({document:dom.window.document});log.record('app.ready');const a=log.snapshot();a.events[0].event='private';a.build.version='private';a.environment.browserFamily='private';assert.equal(log.snapshot().events[0].event,'app.ready');assert.equal(log.snapshot().build.version,studioVersion);assert.equal(log.snapshot().build.payloadSha256,hash);assert.equal(log.serialize().includes('private'),false);}finally{dom.window.close();}
});
check('malformed values, non-finite clocks and hostile getters never create invalid JSON or leak arbitrary strings',()=>{
  const state={sim:{time:Infinity},program:{mode:'secret',control:'secret'},robot:{manipulator:{kind:'secret'}}};
  const log=createStudioDiagnosticsV17({getState:()=>state,capacity:Infinity,version:'private-token',now:()=>{throw Error('clock');},document:{getElementById(){throw Error('document');}},environment:{innerWidth:NaN,devicePixelRatio:Infinity,navigator:{userAgent:'private'}}});
  const error={get name(){throw Error('name');},get message(){throw Error('message');}};
  log.record('program.runtime_error',{error});log.record('simulation.start',null);let result=JSON.parse(log.serialize());assert.equal(result.capacity,128);assert.deepEqual(result.build,{version:'unknown',payloadSha256:null});assert.equal(result.events[0].simulationTime,null);assert.equal(result.events[0].elapsedMs,0);assert.equal(result.events[0].name,'UnknownError');assert.equal(result.events[0].mode,'unknown');assert.equal(result.events[0].family,'unknown');
  state.sim.time=-10;log.record('simulation.pause');assert.equal(log.snapshot().events.at(-1).simulationTime,0);
  const hostile=createStudioDiagnosticsV17({getState:()=>new Proxy({},{get(){throw Error('state');}})});assert.doesNotThrow(()=>hostile.record('window.error',{error}));
  const invalidHash=createStudioDiagnosticsV17({document:{getElementById:()=>({getAttribute:()=>'<private-token>'})}});assert.equal(invalidHash.snapshot().build.payloadSha256,null);
});
check('error classifier uses a closed vocabulary instead of retaining caller messages',()=>{
  assert.deepEqual(classifyDiagnosticErrorV17({name:'QuotaExceededError',message:'secret'},'storage'),{category:'storage',code:'storage_quota',name:'QuotaExceededError'});
  assert.equal(classifyDiagnosticErrorV17({name:'SecurityError'},'storage').code,'storage_denied');assert.equal(classifyDiagnosticErrorV17('Деление на ноль: private variable','runtime').code,'division_by_zero');
  assert.equal(classifyDiagnosticErrorV17('Неподдерживаемая операция privateCode()','compile').code,'unsupported_operation');
  assert.equal(classifyDiagnosticErrorV17('Команда не поддерживается: privateCode()','compile').code,'unsupported_operation');
  assert.equal(classifyDiagnosticErrorV17('Превышен лимит инструкций 512','runtime').code,'execution_limit');assert.equal(classifyDiagnosticErrorV17('Выберите стационарный манипулятор','runtime').code,'hardware_capability');
  assert.deepEqual(classifyDiagnosticErrorV17({name:'student-name',message:'private'},'private'),{category:'runtime',code:'runtime_failure',name:'UnknownError'});
  assert.equal(diagnosticEnvironmentV17({navigator:{userAgent:'Firefox/128 private'},innerWidth:1500}).browserFamily,'firefox');
});
check('real window error/rejection listeners attach once, detach, and stop after disposal',()=>{
  const dom=new JSDOM('',{url:'https://diagnostics.invalid/?token=private'}),log=createStudioDiagnosticsV17({environment:dom.window});
  const reject=()=>{const event=new dom.window.Event('unhandledrejection');Object.defineProperty(event,'reason',{value:new RangeError('private rejection')});dom.window.dispatchEvent(event);};
  try{
    log.attach(dom.window);const detach=log.attach(dom.window);dom.window.dispatchEvent(new dom.window.ErrorEvent('error',{error:new TypeError('private exception'),filename:'private.js',lineno:71}));reject();
    assert.deepEqual(log.snapshot().events.map(x=>x.event),['window.error','window.rejection']);assert.equal(log.serialize().includes('private'),false);
    detach();reject();assert.equal(log.snapshot().events.length,2);log.attach(dom.window);log.dispose();reject();assert.equal(log.record('simulation.start'),false);assert.equal(log.snapshot().events.length,2);
  }finally{log.dispose();dom.window.close();}
});
check('production pagehide teardown keeps back-forward cache history and releases a closed page',()=>{
  const dom=new JSDOM('<div id="field"></div>',{pretendToBeVisual:true}),state={robot:{manipulator:createManipulatorConfig('parallel')},sim:{running:true,time:0},program:{mode:'blocks',control:'simple'}},target=dom.window.document.querySelector('#field');
  MAIN_DEPENDENCIES_V17.setManipulatorSensorV20(state.robot,'keyboard',true);MAIN_DEPENDENCIES_V17.setManipulatorSensorV20(state.robot,'pointer',true);
  const inputs=MAIN_DEPENDENCIES_V17.installManipulatorInputsV20({target,getState:()=>state,toField:(x,y)=>({x:x/100,z:y/100})});
  const log=createStudioDiagnosticsV17({environment:dom.window,getState:()=>state}),context=vm.createContext({...MAIN_DEPENDENCIES_V17,diagnostics:log,window:dom.window,state,views:[{kind:'field',active:true,inputs}]});
  const observeInput=()=>{dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:' ',code:'Space'}));target.dispatchEvent(new dom.window.MouseEvent('pointermove',{clientX:125,clientY:40}));};
  const populated={keys:[programKeyIndexV20('Space')],pointer:{x:125,y:40}},empty={keys:[],pointer:null};
  try{
    log.attach(dom.window);const registration=source.split('\n').find(x=>x.startsWith("diagnostics.record('app.ready');"));assert.ok(registration);vm.runInContext(registration,context);
    observeInput();assert.deepEqual(manipulatorInputSnapshotV20(state),populated);
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:true}));assert.deepEqual(manipulatorInputSnapshotV20(state),empty);
    dom.window.dispatchEvent(new dom.window.ErrorEvent('error',{error:new Error('private')}));assert.equal(log.snapshot().events.length,2);
    observeInput();assert.deepEqual(manipulatorInputSnapshotV20(state),populated,'bfcache retains the real input listeners');
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:false}));assert.deepEqual(manipulatorInputSnapshotV20(state),empty);
    dom.window.dispatchEvent(new dom.window.ErrorEvent('error',{error:new Error('private')}));assert.equal(log.snapshot().events.length,2);
    observeInput();assert.deepEqual(manipulatorInputSnapshotV20(state),empty,'closed page releases the real input listeners');
  }finally{inputs.dispose();log.dispose();dom.window.close();}
});
check('actual avatar settings exports diagnostics JSON and exposes the fixed Studio source link',async()=>{
  const dom=new JSDOM(versionMeta+'<div id="app"><header class="header">'+MAIN_DEPENDENCIES_V17.studioUserAvatarMarkupV26()+'</header></div><div id="modal-root"></div>',{url:'https://studio.invalid/'}),downloads=[],timers=[],errors=[],log=createStudioDiagnosticsV17({document:dom.window.document});
  dom.window.addEventListener('error',event=>{errors.push(event.error);event.preventDefault();});
  const context=vm.createContext({...MAIN_DEPENDENCIES_V17,document:dom.window.document,menuOpen:false,$:selector=>dom.window.document.querySelector(selector),diagnostics:log,Blob,icon,esc:value=>String(value),
    URL:{createObjectURL(blob){const url='blob:diagnostics-'+downloads.length;downloads.push({blob,url});return url;},revokeObjectURL(url){const item=downloads.find(download=>download.url===url);if(item)item.revoked=true;}},setTimeout(callback){timers.push(callback);return timers.length;}
  });
  dom.window.HTMLAnchorElement.prototype.click=function(){const download=downloads.find(item=>item.url===this.href);assert.ok(download);download.name=this.download;};
  try{
    const clickStart=source.indexOf("document.addEventListener('click',e=>{"),clickEnd=source.indexOf("\ndocument.addEventListener('dragstart'",clickStart);assert.ok(clickStart>0&&clickEnd>clickStart);
    // Execute the current delegated app click handler. Real settings owns its
    // tabs/action lifecycle; downloadBlob executes with only URL/anchor host
    // boundaries controlled. Other eager callback references are real extracts.
    vm.runInContext(['button','closeMenu','openMenu','downloadBlob','downloadDiagnostics','handleAction','removeSlot','showSlotCatalog','setTab'].map(productionFunction).join('\n')+'\n'+source.slice(clickStart,clickEnd),context);
    const avatar=dom.window.document.querySelector('.header [data-action="settings"]');assert.ok(avatar);avatar.click();assert.equal(context.studioSettingsV26.isOpen,true);assert.ok(dom.window.document.querySelector('.studio-settings-backdrop-v26'));
    const button=dom.window.document.querySelector('[data-settings-action="download-diagnostics"]');assert.equal(button.querySelector('strong').textContent,'Скачать диагностику');assert.equal(downloads.length,0);
    dom.window.document.querySelector('[data-settings-tab="developer"]').click();
    const link=dom.window.document.querySelector('[data-settings-panel="developer"] a[href="https://github.com/spikeal8-maker/asa-robotics-studio"]');assert.ok(link);assert.equal(link.getAttribute('href'),'https://github.com/spikeal8-maker/asa-robotics-studio');assert.equal(link.textContent,'Исходный код ASA Robotics Studio');assert.ok(link.rel.includes('noreferrer'));assert.equal(downloads.length,0);
    dom.window.document.querySelector('[data-settings-tab="settings"]').click();assert.equal(button.closest('[role="tabpanel"]').hidden,false);log.record('simulation.start');button.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
    assert.equal(downloads.length,1);assert.equal(downloads[0].name,'ASA-Robotics-Studio-diagnostics-v'+studioVersion+'.json');assert.equal(JSON.parse(await downloads[0].blob.text()).build.version,studioVersion);assert.match(downloads[0].blob.type,/application\/json/);assert.equal(JSON.parse(await downloads[0].blob.text()).events[0].event,'simulation.start');assert.equal(dom.window.document.querySelector('.menu-popover'),null);
    assert.deepEqual(errors,[]);assert.equal(context.studioSettingsV26.isOpen,false);assert.equal(dom.window.document.querySelector('.studio-settings-backdrop-v26'),null);assert.equal(dom.window.document.querySelector('[inert]'),null);assert.equal(dom.window.document.querySelector('a[download]'),null);assert.equal(dom.window.document.activeElement,avatar);
  }finally{context.studioSettingsV26?.dispose();for(const timer of timers)timer();log.dispose();dom.window.close();}
});
function runtimeHarness(){
  const state={program:normalizeProgramV14({workspace:templateProgramV17('straight','simple',{speed:30})}),sim:{running:false,time:0,left:0,right:0},robot:{parts:{}},circuit:{},field:{},view:{},objects:[],tab:'field'},messages=[];
  const diagnostics=createStudioDiagnosticsV17({getState:()=>state}),noop=()=>{},context=vm.createContext({...MAIN_DEPENDENCIES_V17,state,diagnostics,views:[],manual:{forward:0,turn:0},pressed:new Set(),baselineObjects:[],clone:structuredClone,clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17,stepProgramV14,resetProgramV14,normalizeProgramV14,templateProgramV17,templateProgramV19,templateArmProgramV15,resetMotorTelemetryV19,
    normalizeRobot:noop,getAssemblyIssues:()=>[],fieldAudio:null,fieldImageStatus:()=>({status:'ready'}),toast:message=>messages.push(message),...Object.fromEntries(['renderToolbar','updateMetrics','refreshViews','renderInspector','markDirty','updateSaveStatus','invalidateSimulation'].map(name=>[name,noop])),
    localStorage:{setItem(){const error=new Error('private student content');error.name='QuotaExceededError';throw error;}},STORE:'private',projectData:()=>state,window:{Robotics3D:{resetSimulation(s){s.sim.time=0;}}}});
  vm.runInContext(['pause','stop','play','reset','programDriveStep','saveProject'].map(productionFunction).join('\n'),context);return {state,context,diagnostics,messages};
}
check('production lifecycle records start, pause, resume, stop and reset while successful steps stay quiet',()=>{
  const h=runtimeHarness();h.context.play();assert.equal(h.diagnostics.snapshot().events[0].event,'simulation.start');const count=h.diagnostics.snapshot().events.length;for(let i=0;i<100;i++){h.context.programDriveStep(.01);h.state.sim.time+=.01;}assert.equal(h.diagnostics.snapshot().events.length,count);
  h.context.pause();h.context.play();h.context.stop();h.context.reset();const events=h.diagnostics.snapshot().events;assert.ok(events.some(e=>e.event==='simulation.pause'));assert.ok(events.some(e=>e.event==='simulation.start'&&e.resumed));assert.ok(events.some(e=>e.event==='simulation.stop'));assert.equal(events.at(-1).event,'simulation.reset');assert.equal(events.at(-1).simulationTime,0);
  h.state.robot.manipulator=createManipulatorConfig('parallel');MAIN_DEPENDENCIES_V17.setManipulatorSensorV20(h.state.robot,'keyboard',true);const authoredArm=structuredClone(h.state.robot.manipulator);h.context.reset();assert.deepEqual(h.state.robot.manipulator,authoredArm,'Reset uses the actual manipulator normalizer and retains authored sensors');
});
check('production compile/runtime/storage failures record normalized codes without student text',()=>{
  const h=runtimeHarness();h.state.program=normalizeProgramV14({...h.state.program,mode:'cpp',codeDrafts:{'mobile:simple:cpp':{text:'void setup(){} void loop(){ privateStudentSolution(); }',generatedFrom:''}}});h.context.play();assert.equal(h.state.sim.running,false);assert.equal(h.diagnostics.snapshot().events.at(-1).event,'program.compile_error');
  h.state.program=normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[{type:'asa_serial_print',inputs:{TEXT:{type:'asa_math_divide',inputs:{A:{type:'asa_number',fields:{VALUE:1}},B:{type:'asa_number',fields:{VALUE:0}}}}}}]}});h.context.play();h.context.programDriveStep(.01);assert.equal(h.state.sim.running,false);assert.ok(h.diagnostics.snapshot().events.some(e=>e.event==='program.runtime_error'&&e.code==='division_by_zero'));
  h.context.saveProject();const last=h.diagnostics.snapshot().events.at(-1);assert.equal(last.event,'storage.failure');assert.equal(last.code,'storage_quota');assert.equal(last.operation,'project_save');assert.equal(h.diagnostics.serialize().includes('privateStudentSolution'),false);assert.equal(h.diagnostics.serialize().includes('private student'),false);
});
after(()=>{
  const files=['src/studio-settings-v26.js','src/ui-kit.js','src/studio-diagnostics-v17.js','src/main.js','src/motor-telemetry-v19.js','src/program-runtime-v14.js','src/manipulator-v15.js','src/manipulator-inputs-v20.js','qa/main-dependencies-v17.mjs','qa/diagnostics-v17.test.mjs'];
  const sourceSha256=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(new URL('../'+file,import.meta.url))).digest('hex')]));
  fs.writeFileSync(new URL('../assets/validation/diagnostics-v17.json',import.meta.url),JSON.stringify({revision:17,suite:'diagnostics',passed:checks.length,failed:failures.length,checks,failures,sourceSha256,memoryOnly:true,actualProductionLifecycle:true,actualAvatarSettingsPath:true,actualProductionDownloadBlob:true,DOMEvents:true,browserDownloadDialog:false,automaticNetworkTransmission:false},null,2)+'\n');
});
