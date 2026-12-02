import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {serializeProjectFileV26,parseProjectFileV26,PROJECT_FILE_LIMIT_V26,projectFilenameV26} from '../src/project-file-v26.js';
import {makeDirtyHarness,actual,mainSource,dependencies,sourceFiles as dirtySourceFiles} from './project-dirty-harness-v25.mjs';
import {JSDOM} from 'jsdom';
import {confirmProjectTransitionV25} from '../src/project-confirmation-v25.js';
import {imageFixture,mockCanvasDecoder} from './field-image-fixtures-v13.mjs';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {normalizeFieldImage,ensureFieldImage} from '../src/field-image-v13.js';
import {normalizeProgramV14,createProgramBlockV14} from '../src/program-runtime-v14.js';
import {normalizeFieldObject} from '../src/field-catalog-v9.js';
import {programToScratchStateV15} from '../src/program-scratch-adapter-v15.js';

const files=[...new Set([...dirtySourceFiles,'src/project-file-v26.js','src/program-scratch-adapter-v15.js','src/field-image-v13.js','src/field-camera-v17.js','src/field-annotations-v11.js','src/project-confirmation-v25.js','src/project-shortcuts-v17.js','qa/main-dependencies-v17.mjs','qa/field-image-fixtures-v13.mjs','qa/project-file-v26.test.mjs'])];
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(files.map(path=>[path,hash(path)])),checks=[];
const test=(name,fn)=>nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
after(()=>{const staleSources=files.filter(path=>hash(path)!==sourceSha256[path]);writeFileSync('assets/validation/project-file-v26.json',JSON.stringify({revision:26,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256,staleSources,scope:'Full JSON transport and current main Save/download/import handlers with real project validation, saved-state guard, DOM confirmation, source normalizers and physics reset. Browser download/storage, editor flush and PNG codec/canvas primitives are explicit controlled boundaries; native file-picker and disk completion are separate UI checks.'},null,2)+'\n');assert.deepEqual(staleSources,[]);});
const copy=value=>JSON.parse(JSON.stringify(value));
function fixture(){
 const h=makeDirtyHarness('empty',100);Object.assign(h.context,MAIN_DEPENDENCIES_V17,{normalizeFieldMark,normalizeFieldImage});
 vm.runInContext(['adaptRearSupport','validateProject'].map(n=>actual(mainSource,n)).join('\n'),h.context);
 return {document:copy(h.context.projectData()),options:{validateProject:(d,options)=>h.context.validateProject(d,options)}};
}
function fullProgram(family,index){
 const drafts={};for(const control of ['simple','arduino'])for(const language of ['python','cpp'])drafts[`${family}:${control}:${language}`]={text:`${language==='python'?'#':'//'} ${family} ${control} ${language} ${index}\n\tКириллица\n\n`,generatedFrom:`original-${index}-${control}`};
 const workspaces={};for(const control of ['simple','arduino']){
  const block=createProgramBlockV14('asa_wait',control);block.id=`kept-${index}-${control}`;block.inputs.TIME.fields.VALUE=index+1.25;
  const scratch=programToScratchStateV15({version:1,setup:[block],loop:[]},control);scratch.blocks.blocks[0].x=111+index;scratch.blocks.blocks[0].y=222+index;
  scratch.blocks.blocks[0].inputs.DO.block.icons={comment:{text:'Мой комментарий '+index,pinned:true,height:80,width:160}};
  workspaces[control]={version:2,scratch};
 }
 return normalizeProgramV14({mode:'python',control:'simple',textStartMode:'blank',pattern:'empty',workspace:workspaces.simple,workspaces,codeDrafts:drafts,cppCustom:'// независимый прежний C++ '+index,editorLayout:{codeFont:'courier',codeFontSize:18}});
}
test('complete own project round-trips through actual validation and keeps every authored section',()=>{
 const h=fixture();h.document.name='Мой полный проект';h.document.tab='program';
 const text=serializeProjectFileV26(h.document,h.options),restored=parseProjectFileV26(text,h.options);
 assert.equal(restored.complete,true);
 for(const key of ['name','tab','field','objects','lines','circuit','program','robotProgramBank','layout'])assert.deepEqual(copy(restored.project[key]),h.document[key],key);
});
test('all sixteen independent texts, eight native graphs, IDs, comments and positions survive the file',()=>{
 const h=fixture(),families=['mobile','arm-articulated','arm-parallel','arm-articulated-long'];
 families.forEach((family,i)=>{h.document.robotProgramBank[family]=fullProgram(family,i);});h.document.program=copy(h.document.robotProgramBank.mobile);
 const text=serializeProjectFileV26(h.document,h.options),restored=parseProjectFileV26(text,h.options).project;
 assert.deepEqual(copy(restored.program),h.document.program);assert.deepEqual(copy(restored.robotProgramBank),h.document.robotProgramBank);
 for(const [family,p] of Object.entries(restored.robotProgramBank))for(const control of ['simple','arduino']){
  assert.ok(p.workspaces[control].scratch.blocks.blocks[0].inputs.DO.block.id.startsWith('kept-'));
  assert.match(p.codeDrafts[`${family}:${control}:python`].text,/Кириллица/);assert.match(p.codeDrafts[`${family}:${control}:cpp`].text,/Кириллица/);
 }
});
test('syntax-invalid text is backed up without compiling or running any previous block graph',()=>{
 const h=fixture();h.document.program.codeDrafts['mobile:simple:python']={text:'def broken(:\n  неизвестная команда',generatedFrom:''};
 const result=parseProjectFileV26(serializeProjectFileV26(h.document,h.options),h.options).project;
 assert.equal(result.program.codeDrafts['mobile:simple:python'].text,'def broken(:\n  неизвестная команда');assert.equal('sim' in result,false);
});
test('disabled switches, disconnected circuit and custom primitive geometry remain unchanged',()=>{
 const h=fixture();h.document.robot.powerSwitchOn=false;h.document.robot.accessoryPowerOn=false;h.document.circuit.motorLeft=false;h.document.circuit.sensorConnected=false;
 h.document.robot.builderMode='custom';h.document.robot.customParts=[{id:'custom-body',name:'Моя пластина',kind:'box',size:[.12,.004,.08],position:[0,.047,0],rotation:[0,0,0],color:'#e7edf5',mass:.02,sourceName:''}];h.document.robot.customBaseId='custom-body';
 const result=parseProjectFileV26(serializeProjectFileV26(h.document,h.options),h.options).project;
 assert.equal(result.robot.powerSwitchOn,false);assert.equal(result.robot.accessoryPowerOn,false);assert.deepEqual(copy(result.circuit),h.document.circuit);assert.deepEqual(copy(result.robot.customParts),h.document.robot.customParts);
});
test('corrupt, future, prototype-bearing and over-limit files are rejected before application',()=>{
 const h=fixture();for(const text of ['{broken','{"format":"ASA-Robotics-Studio-Project","version":2}','{"__proto__":{"polluted":true}}','{"constructor":{}}',' '.repeat(PROJECT_FILE_LIMIT_V26+1)])assert.throws(()=>parseProjectFileV26(text,h.options));
 let nested={};for(let i=0;i<1201;i++)nested={next:nested};assert.throws(()=>parseProjectFileV26(JSON.stringify(nested),h.options),/сложный/);assert.equal({}.polluted,undefined);
});
test('unsupported blocks, dropped drafts, truncated field items and invalid preview kinds fail without silent repair',()=>{
 const h=fixture();
 for(const mutate of [d=>{d.program.workspace.setup=[{type:'unknown_robot_block'}];},d=>{d.program.codeDrafts['invalid:key']={text:'must survive'};},d=>{d.lines=Array.from({length:121},(_,i)=>({id:'line'+i,points:[[0,0],[.1,.1]],width:.02}));},d=>{d.layout.previews.field=['<script>','robot'];}]){
  const d=copy(h.document);mutate(d);assert.throws(()=>serializeProjectFileV26(d,h.options));
  assert.throws(()=>parseProjectFileV26(JSON.stringify({format:'ASA-Robotics-Studio-Project',version:1,project:d}),h.options));
 }
});
test('legacy own project files continue to preserve their native blocks and text sources',()=>{
 const h=fixture();h.document.program=fullProgram('mobile',2);const restored=parseProjectFileV26(JSON.stringify(h.document),h.options);
 assert.equal(restored.complete,false);assert.deepEqual(copy(restored.project.program),h.document.program);
});
test('filename handles Russian project names and removes filesystem separators',()=>{
 assert.equal(projectFilenameV26('Робот А/Б: опыт'), 'Робот А-Б- опыт.asa-project.json');assert.equal(projectFilenameV26('   '),'ASA-Robot-Project.asa-project.json');
});

test('partial full-file sections are rejected rather than erasing validated defaults',()=>{
 const h=fixture();
 for(const mutate of [d=>{d.field={};},d=>{delete d.field.start;},d=>{delete d.field.width;},d=>{d.program={};},d=>{delete d.program.workspace;},d=>{d.layout.previews={};},d=>{delete d.layout.previews.program;}]){
  const d=copy(h.document);mutate(d);assert.throws(()=>serializeProjectFileV26(d,h.options),/Неполный/);
  assert.throws(()=>parseProjectFileV26(JSON.stringify({format:'ASA-Robotics-Studio-Project',version:1,project:d}),h.options),/Неполный/);
 }
});
test('normally rotated books survive repeated unit-quaternion validation exactly',()=>{
 const h=fixture();for(const degrees of [4,6,46]){
  const angle=degrees*Math.PI/180;
  h.document.objects=[normalizeFieldObject({id:'rotated-book',type:'book-a5',x:.1,z:.2,quaternion:[0,Math.sin(angle/2),0,Math.cos(angle/2)]},'rotated-book',h.document.field)];
  const restored=parseProjectFileV26(serializeProjectFileV26(h.document,h.options),h.options).project;
  assert.deepEqual(copy(restored.objects),h.document.objects);
 }
});
test('complete backup preserves an intentionally incompatible authored rear-support selection',()=>{
 const h=fixture();h.document.robot.parts.caster='caster-ball';h.document.robot.parts.casterRiser=null;
 const restored=parseProjectFileV26(serializeProjectFileV26(h.document,h.options),h.options).project;
 assert.equal(restored.robot.parts.caster,'caster-ball');assert.equal(restored.robot.parts.casterRiser,null);
});
test('shared JSON subobjects are serializable while actual cycles are rejected',()=>{
 const h=fixture(),shared={text:'Shared source',generatedFrom:''};h.document.program.codeDrafts={'mobile:simple:python':shared,'mobile:simple:cpp':shared};
 assert.doesNotThrow(()=>serializeProjectFileV26(h.document,h.options));h.document.layout.cycle=h.document.layout;assert.throws(()=>serializeProjectFileV26(h.document,h.options),/циклическая/);
});

const families=['mobile','arm-articulated','arm-parallel','arm-articulated-long'];
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function until(predicate,label){for(let i=0;i<30;i++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}assert.fail('Timed out: '+label);}
function actualAsync(source,name){
 const start=source.indexOf('async function '+name+'(');assert.ok(start>=0,name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
  const body=source.slice(start,end);
  try{new vm.Script('('+body+')');return body;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 throw Error('Cannot extract actual async function '+name);
}
/** Execute current application handlers. DOM, downloads and storage are host
 * boundaries; validation, serialization, confirmation, guard and physics are
 * production implementations. Editor flush callbacks model pending UI buffers
 * and feed their values through the actual mergePatch function. */
function handlerHarness(){
 const h=makeDirtyHarness('empty',100),c=h.context;
 const dom=new JSDOM('<!doctype html><div id="app"><input id="import-file" type="file"></div>',{url:'https://studio.test/'});
 const events=[],downloads=[],storage=new Map(),timers=[];
 const options={validateProject:(d,settings)=>c.validateProject(d,settings)};
 const api={...h,dom,events,downloads,storage,storageFailure:false,downloadFailure:false,sourceExecutions:0,physicsResets:0};
 Object.assign(c,MAIN_DEPENDENCIES_V17,{normalizeFieldMark,normalizeFieldImage,ensureFieldImage,serializeProjectFileV26,parseProjectFileV26,PROJECT_FILE_LIMIT_V26,projectFilenameV26,confirmProjectTransitionV25,Blob,
  document:dom.window.document,$:selector=>dom.window.document.querySelector(selector),
  toast:message=>events.push({type:'toast',message}),renderShell:()=>events.push({type:'render'}),
  URL:{createObjectURL(blob){const url='blob:fixture-'+downloads.length;downloads.push({blob,url});events.push({type:'download-create'});return url;},revokeObjectURL:url=>events.push({type:'download-revoke',url})},
  setTimeout:(callback,delay)=>{timers.push({callback,delay});return timers.length;},
  localStorage:{setItem(key,value){events.push({type:'storage-attempt',key});if(api.storageFailure)throw new dom.window.DOMException('Storage full','QuotaExceededError');storage.set(key,value);events.push({type:'stored',key});},getItem:key=>storage.get(key)??null}
 });
 dom.window.HTMLAnchorElement.prototype.click=function(){events.push({type:'download-click',name:this.download,href:this.href});if(api.downloadFailure)throw Error('Download unavailable');};
 const realPrepare=c.prepareSourceProgramV17;c.prepareSourceProgramV17=(...args)=>{api.sourceExecutions++;return realPrepare(...args);};
 const realReset=c.window.Robotics3D.resetSimulation;c.window.Robotics3D.resetSimulation=(...args)=>{api.physicsResets++;return realReset(...args);};
 vm.runInContext(['adaptRearSupport','validateProject','flushProjectEditorsV25','saveProject','downloadBlob','downloadProjectFileV26'].map(name=>actual(mainSource,name)).join('\n')+'\nlet importProjectSequenceV26=0;\n'+actualAsync(mainSource,'importProjectFileV26'),c);
 const initial=copy(c.projectData());families.forEach((family,i)=>{initial.robotProgramBank[family]=fullProgram(family,i);});initial.program=copy(initial.robotProgramBank.mobile);
 c.fixtureDocument=parseProjectFileV26(serializeProjectFileV26(initial,options),options).project;
 vm.runInContext('Object.assign(state,fixtureDocument);baselineObjects=clone(state.objects);state.sim=defaultSim();normalizeRobot(state.robot);',c);delete c.fixtureDocument;
 const guardSetup=mainSource.split('\n').find(line=>line.startsWith('savedProjectGuardV25=createSavedProjectGuardV25('));assert.ok(guardSetup,'current main guard wiring');vm.runInContext(guardSetup,c);
 Object.assign(api,{
  current:()=>copy(c.projectData()),saved:()=>copy(vm.runInContext('savedProjectGuardV25.saved()',c)),dirty:()=>vm.runInContext('dirty',c),
  stored:()=>JSON.parse(storage.get(vm.runInContext('STORE',c))),
  setViews(views){c.fixtureViews=views;vm.runInContext('views=fixtureViews',c);delete c.fixtureViews;},
  setObjects(objects){h.state.objects=objects;c.fixtureObjects=objects;vm.runInContext('baselineObjects=clone(fixtureObjects)',c);delete c.fixtureObjects;},
  file(project){const text=typeof project==='string'?project:serializeProjectFileV26(project,options);return {name:'fixture.asa-project.json',size:Buffer.byteLength(text),text:async()=>text};},
  incoming(name,index=20){const d=api.current();d.name=name;families.forEach((family,i)=>{d.robotProgramBank[family]=fullProgram(family,index+i);});d.program=copy(d.robotProgramBank.mobile);d.robot.powerSwitchOn=false;d.robot.accessoryPowerOn=false;d.circuit.motorRight=false;d.field.color='#e1ddc2';serializeProjectFileV26(d,options);return d;},
  mutate(){
   h.state.name='Изменённый исходящий проект';h.state.field.color='#abc123';h.state.field.start={x:.2,z:-.15,yaw:.3};
   h.state.robot.powerSwitchOn=false;h.state.robot.accessoryPowerOn=false;h.state.robot.color='#123abc';h.state.circuit.motorLeft=false;h.state.circuit.sensorConnected=false;
   api.setObjects([normalizeFieldObject({id:'authored-book',type:'book-a5',x:.15,z:.12},'authored-book',h.state.field)]);
   h.state.lines=[normalizeFieldMark({id:'authored-line',type:'line',points:[[0,0],[.1,.2]],width:.02,color:'#111111'},'authored-line',h.state.field)];
   families.forEach((family,i)=>{h.state.robotProgramBank[family]=fullProgram(family,10+i);});h.state.program=copy(h.state.robotProgramBank.mobile);
   h.state.view.rays=true;h.state.layout.observerWidth=321;c.updateProjectDirtyV25();assert.equal(api.dirty(),true);return api.current();
  },
  async choose(choice){await until(()=>dom.window.document.querySelector('.project-transition-v25'),'real project confirmation');const button=dom.window.document.querySelector('[data-project-choice="'+choice+'"]');assert.ok(button);button.click();},
  close(){for(const timer of timers)timer.callback();dom.window.close();},
 });
 assert.equal(c.saveProject(),true,'actual successful initial browser save');events.length=0;api.baseline=api.current();return api;
}
const handlerTest=(name,fn)=>test(name,async()=>{const h=handlerHarness();try{await fn(h);}finally{h.close();}});
function assertStopped(h){
 assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.time,0);assert.equal(h.state.sim.left,0);assert.equal(h.state.sim.right,0);assert.equal(h.sourceExecutions,0);
 for(const key of ['x','y','z','yaw','pitch','roll'])assert.ok(Number.isFinite(h.state.sim[key]),key+' is finite');
 assert.equal(h.state.sim.status,'Готов к запуску');
}
handlerTest('actual file Save flushes visible and hidden editors before serializing all sixteen drafts and eight graphs',async h=>{
 const visibleKey='mobile:simple:python',hiddenKey='mobile:arduino:cpp';
 h.setViews([{kind:'program',active:true,api:{flush(){h.events.push({type:'flush-visible'});h.context.mergePatch({program:{codeDrafts:{...h.state.program.codeDrafts,[visibleKey]:{text:'# Видимый буфер\n',generatedFrom:'visible'}}}});return true;}}},{kind:'program',active:false,api:{flush(){h.events.push({type:'flush-hidden'});h.context.mergePatch({program:{codeDrafts:{...h.state.program.codeDrafts,[hiddenKey]:{text:'// Скрытый буфер\n',generatedFrom:'hidden'}}}});return true;}}}]);
 assert.equal(h.context.downloadProjectFileV26(),true);assert.equal(h.downloads.length,1);
 const text=await h.downloads[0].blob.text(),downloaded=parseProjectFileV26(text,{validateProject:h.context.validateProject}).project;
 assert.equal(downloaded.program.codeDrafts[visibleKey].text,'# Видимый буфер\n');assert.equal(downloaded.program.codeDrafts[hiddenKey].text,'// Скрытый буфер\n');
 assert.deepEqual(JSON.parse(text).project,h.current());assert.deepEqual(h.stored(),h.current());assert.equal(h.dirty(),false);
 let texts=0,graphs=0;for(const family of families){const p=downloaded.robotProgramBank[family];assert.deepEqual(copy(p),h.baseline.robotProgramBank[family]);for(const control of ['simple','arduino']){graphs++;assert.equal(p.workspaces[control].scratch.blocks.blocks[0].inputs.DO.block.icons.comment.text,'Мой комментарий '+families.indexOf(family));for(const language of ['python','cpp']){texts++;assert.match(p.codeDrafts[`${family}:${control}:${language}`].text,/Кириллица/);}}}
 assert.equal(texts,16);assert.equal(graphs,8);const types=h.events.map(x=>x.type),downloadIndex=types.indexOf('download-click');assert.ok(types.indexOf('flush-visible')<downloadIndex);assert.ok(types.indexOf('flush-hidden')<downloadIndex);assert.ok(types.indexOf('stored')>downloadIndex);assert.equal(h.sourceExecutions,0);
});
handlerTest('actual file download survives localStorage quota failure while every change and durable baseline remain intact',async h=>{
 const current=h.mutate(),saved=h.saved(),stored=h.stored();h.storageFailure=true;
 assert.equal(h.context.downloadProjectFileV26(),true);assert.equal(h.downloads.length,1);
 const text=await h.downloads[0].blob.text();assert.equal(parseProjectFileV26(text,{validateProject:h.context.validateProject}).complete,true);assert.deepEqual(JSON.parse(text).project,current);
 assert.deepEqual(h.current(),current);assert.deepEqual(h.saved(),saved);assert.deepEqual(h.stored(),stored);assert.equal(h.dirty(),true);assert.match(h.events.at(-1).message,/Копию в браузере сохранить не удалось/);assert.equal(h.sourceExecutions,0);
});
handlerTest('throwing actual download boundary never reports a successful save or advances the durable baseline',h=>{
 const current=h.mutate(),saved=h.saved(),stored=h.stored();h.downloadFailure=true;
 assert.equal(h.context.downloadProjectFileV26(),false);assert.deepEqual(h.current(),current);assert.deepEqual(h.saved(),saved);assert.deepEqual(h.stored(),stored);assert.equal(h.dirty(),true);
 assert.equal(h.events.some(event=>event.type==='storage-attempt'),false);assert.equal(h.events.some(event=>event.type==='toast'&&/Копия сохранена|Проект сохранён/.test(event.message)),false);assert.equal(h.dom.window.document.querySelector('a'),null);
});
handlerTest('a rejected hidden editor blocks both file Save and import before a download, prompt or project replacement',async h=>{
 const current=h.mutate(),stored=h.stored();h.setViews([{kind:'program',active:false,api:{flush(){return false;}}}]);
 assert.equal(h.context.downloadProjectFileV26(),false);assert.equal(await h.context.importProjectFileV26(h.file(h.incoming('Blocked incoming'))),false);
 assert.deepEqual(h.current(),current);assert.deepEqual(h.stored(),stored);assert.equal(h.downloads.length,0);assert.equal(h.physicsResets,0);assert.equal(h.dom.window.document.querySelector('.project-transition-v25'),null);
});
handlerTest('actual import Cancel preserves all current parts, independent sources, history, selection and running state',async h=>{
 const current=h.mutate(),stored=h.stored();h.state.selected={type:'object',id:'authored-book'};h.state.sim.running=true;h.state.sim.time=9.5;
 vm.runInContext('history=[{marker:"past"}];future=[{marker:"future"}]',h.context);const pending=h.context.importProjectFileV26(h.file(h.incoming('Cancel target')));await h.choose('cancel');assert.equal(await pending,false);
 assert.deepEqual(h.current(),current);assert.deepEqual(h.stored(),stored);assert.equal(h.state.sim.running,true);assert.equal(h.state.sim.time,9.5);assert.deepEqual(h.state.selected,{type:'object',id:'authored-book'});assert.deepEqual(copy(vm.runInContext('[history,future]',h.context)),[[{marker:'past'}],[{marker:'future'}]]);assert.equal(h.physicsResets,0);assert.equal(h.dirty(),true);
});
handlerTest('actual import Discard replaces the whole project without overwriting the outgoing durable save and leaves a finite stopped model',async h=>{
 h.mutate();const stored=h.stored(),incoming=h.incoming('Discard target');h.state.sim.running=true;h.state.sim.time=8;h.state.sim.left=.6;h.state.sim.right=.5;
 const pending=h.context.importProjectFileV26(h.file(incoming));await h.choose('discard');assert.equal(await pending,true);
 assert.deepEqual(h.current(),copy(incoming));assert.deepEqual(h.stored(),stored);assert.deepEqual(h.saved(),stored);assert.equal(h.dirty(),true);assert.equal(h.physicsResets,1);assertStopped(h);assert.deepEqual(copy(vm.runInContext('[history,future]',h.context)),[[],[]]);assert.equal(h.events.some(event=>event.type==='storage-attempt'),false);
});
handlerTest('actual import Save persists the complete outgoing project before replacement; the incoming project still requires its own Save',async h=>{
 const current=h.mutate(),incoming=h.incoming('Save target');h.state.sim.running=true;
 const pending=h.context.importProjectFileV26(h.file(incoming));await h.choose('save');assert.equal(await pending,true);
 assert.deepEqual(h.stored(),current);assert.deepEqual(h.saved(),current);assert.deepEqual(h.current(),copy(incoming));assert.equal(h.dirty(),true);assertStopped(h);
 const types=h.events.map(event=>event.type);assert.ok(types.indexOf('stored')>=0&&types.indexOf('stored')<types.indexOf('render'),'durable outgoing save precedes render of incoming project');assert.equal(h.downloads.length,0,'transition Save is the browser durable save, not a second file download');
 assert.equal(h.context.saveProject(),true);assert.deepEqual(h.stored(),copy(incoming));assert.equal(h.dirty(),false);
});
handlerTest('actual import Save error preserves every current section and runtime; retry saves successfully before applying the file',async h=>{
 const current=h.mutate(),stored=h.stored(),incoming=h.incoming('Retry target');h.state.sim.running=true;h.state.sim.time=11;h.storageFailure=true;
 const pending=h.context.importProjectFileV26(h.file(incoming));await h.choose('save');assert.equal(await pending,false);
 assert.deepEqual(h.current(),current);assert.deepEqual(h.stored(),stored);assert.deepEqual(h.saved(),stored);assert.equal(h.state.sim.running,true);assert.equal(h.state.sim.time,11);assert.equal(h.physicsResets,0);assert.equal(h.dirty(),true);
 h.storageFailure=false;const retry=h.context.importProjectFileV26(h.file(incoming));await h.choose('save');assert.equal(await retry,true);assert.deepEqual(h.stored(),current);assert.deepEqual(h.current(),copy(incoming));assertStopped(h);
});
handlerTest('an old pending file.text result cannot overwrite a newer imported project',async h=>{
 const gate=deferred(),old=h.file(h.incoming('Older text A',30)),incoming=h.incoming('Newest text B',40);
 const pending=h.context.importProjectFileV26({...old,text:()=>gate.promise});assert.equal(await h.context.importProjectFileV26(h.file(incoming)),true);
 gate.resolve(await old.text());assert.equal(await pending,false);assert.deepEqual(h.current(),copy(incoming));assert.equal(h.physicsResets,1);assertStopped(h);
});
handlerTest('an old actual PNG image preload cannot overwrite a newer imported project',async h=>{
 const gate=deferred(),codec=mockCanvasDecoder({onDecode:()=>gate.promise});
 try{
  const old=h.incoming('Older image A',50);old.field.image=imageFixture({width:1,height:1,pixels:[17,42,93,255],name:'Async original PNG'});
  const pending=h.context.importProjectFileV26(h.file(old));await until(()=>codec.stats.decoded===1,'actual PNG preload');const incoming=h.incoming('Newest image B',60);
  assert.equal(await h.context.importProjectFileV26(h.file(incoming)),true);gate.resolve();assert.equal(await pending,false);assert.deepEqual(h.current(),copy(incoming));assert.equal(codec.stats.closed,1);assert.equal(codec.stats.canvases,1);assert.equal(h.physicsResets,1);assertStopped(h);
 }finally{gate.resolve();codec.restore();}
});
handlerTest('invalid or oversized project files never start a transition, flush an editor or replace any current work',async h=>{
 const current=h.mutate(),stored=h.stored();let flushes=0,reads=0;h.setViews([{kind:'program',api:{flush(){flushes++;return true;}}}]);
 for(const text of ['{broken','{"format":"ASA-Robotics-Studio-Project","version":2}','{"format":"ASA-Robotics-Studio-Project","version":1,"project":{}}'])assert.equal(await h.context.importProjectFileV26(h.file(text)),false);
 assert.equal(await h.context.importProjectFileV26({size:PROJECT_FILE_LIMIT_V26+1,text:async()=>{reads++;return '{}';}}),false);
 assert.equal(flushes,0);assert.equal(reads,0);assert.deepEqual(h.current(),current);assert.deepEqual(h.stored(),stored);assert.equal(h.physicsResets,0);assert.equal(h.dom.window.document.querySelector('.project-transition-v25'),null);assert.equal(h.dirty(),true);
});
handlerTest('a decision for an obsolete import cannot apply after a later request has acquired the import sequence',async h=>{
 const current=h.mutate();const pending=h.context.importProjectFileV26(h.file(h.incoming('Obsolete A',70)));await until(()=>h.dom.window.document.querySelector('.project-transition-v25'),'first import decision');
 assert.equal(await h.context.importProjectFileV26(h.file(h.incoming('Competing B',80))),false,'a live modal is not replaced by a second modal');await h.choose('discard');assert.equal(await pending,false);assert.deepEqual(h.current(),current);assert.equal(h.physicsResets,0);assert.equal(h.dirty(),true);
});
handlerTest('actual file-input change wiring clears the chooser and opens a complete own project without running its program',async h=>{
 const incoming=h.incoming('Native change handler',90),file=h.file(incoming),input=h.dom.window.document.getElementById('import-file');Object.defineProperty(input,'files',{value:[file],configurable:true});Object.defineProperty(input,'value',{value:'chosen.asa-project.json',writable:true,configurable:true});
 const listener=mainSource.split('\n').find(line=>line.startsWith("$('#import-file').addEventListener('change'"));assert.ok(listener);vm.runInContext(listener,h.context);input.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));
 assert.equal(input.value,'');await until(()=>h.state.name===incoming.name,'actual file input application');assert.deepEqual(h.current(),copy(incoming));assertStopped(h);
});
handlerTest('a full-file requires complete preview maps and cannot import a partial or invalid layout over the current project',async h=>{
 const current=h.mutate(),incoming=h.incoming('Invalid partial layout');
 for(const mutate of [d=>{delete d.layout.previewExplicit;},d=>{delete d.layout.previewCameras;},d=>{d.layout.previewExplicit=[];},d=>{d.layout.previewCameras=[];},d=>{d.layout.previewExplicit={program:['yes']};},d=>{d.layout.previewExplicit={unknown:[true]};},d=>{d.layout.previewExplicit={field:[true,false,true]};}]){
  const invalid=copy(incoming);mutate(invalid);assert.throws(()=>serializeProjectFileV26(invalid,{validateProject:h.context.validateProject}),/Неполный|Неверн/);
  assert.equal(await h.context.importProjectFileV26(h.file(JSON.stringify({format:'ASA-Robotics-Studio-Project',version:1,project:invalid}))),false);
  assert.deepEqual(h.current(),current);assert.equal(h.physicsResets,0);assert.equal(h.dom.window.document.querySelector('.project-transition-v25'),null);assert.equal(h.dirty(),true);
 }
});
handlerTest('legacy own import followed by file Save and Open preserves a null template workspace and independent family banks',async h=>{
 const legacy=h.current();legacy.program=normalizeProgramV14({...legacy.program,mode:'blocks',control:'simple',pattern:'line',workspace:null,workspaces:{}});const banks=copy(legacy.robotProgramBank),drafts=copy(legacy.program.codeDrafts);
 assert.equal(await h.context.importProjectFileV26(h.file(JSON.stringify(legacy))),true);assert.equal(h.state.program.workspace,null);assert.equal(h.state.program.pattern,'line');assert.deepEqual(copy(h.state.robotProgramBank),banks);
 assert.equal(h.context.downloadProjectFileV26(),true);assert.equal(h.downloads.length,1);const text=await h.downloads[0].blob.text(),downloaded=JSON.parse(text).project;
 assert.equal(downloaded.program.workspace,null);assert.equal(downloaded.program.pattern,'line');assert.deepEqual(downloaded.program.workspaces,{});assert.deepEqual(downloaded.robotProgramBank,banks);assert.deepEqual(downloaded.program.codeDrafts,drafts);
 h.state.program.pattern='empty';h.context.updateProjectDirtyV25();const pending=h.context.importProjectFileV26(h.file(text));await h.choose('discard');assert.equal(await pending,true);
 assert.equal(h.state.program.workspace,null);assert.equal(h.state.program.pattern,'line');assert.deepEqual(copy(h.state.program.workspaces),{});assert.deepEqual(copy(h.state.robotProgramBank),banks);assert.deepEqual(copy(h.state.program.codeDrafts),drafts);assertStopped(h);
});
