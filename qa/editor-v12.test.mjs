import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15} from '../src/program-runtime-v14.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import {programToScratchStateV15} from '../src/program-scratch-adapter-v15.js';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties,getRobotPusherPose} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts,getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {FIELD_PRESETS,makeFieldObject,normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,getFieldObjectExtents} from '../src/field-properties-v10.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {resetSimulation,invalidateSimulation,placeRobotOnSurface} from '../src/physics.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,createFieldLibrary,FIELD_LIBRARY_STORAGE_KEY} from '../src/field-library-v12.js';
import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';

// Execute actual production main.js functions. Only rendering, DOM creation,
// notifications and storage are boundary doubles; production normalizers run.
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualFunction(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'Production handler '+name);let end=source.indexOf('\n',start);while(end>=0){const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(e){if(!(e instanceof SyntaxError))throw e;}end=source.indexOf('\n',end+1);}throw Error('Cannot extract '+name);}
const declarations=source.slice(source.indexOf('const clone='),source.indexOf('function button('));
const restoreSaved=source.split('\n').find(line=>line.startsWith('try{const raw=localStorage.getItem(STORE)'));
const names=['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','editStart','editEnd','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo','redo','markDirty','saveProject','validateProject','applyFieldDocument','protectedFieldResize','changeFieldSetting','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset','mergePatch'];
function mainHarness(saved={}){
 const calls=[],messages=[],storage=new Map(Object.entries(saved));
 const context=vm.createContext({...MAIN_DEPENDENCIES_V17,normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,placeRobotOnSurface,normalizeProgramV14:raw=>{calls.push('normalizeProgram');return normalizeProgramV14(raw);},stepProgramV14,resetProgramV14:state=>{calls.push('resetProgram');return resetProgramV14(state);},templateProgramV14,templateArmProgramV15,applyCourseWidth,...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus'].map(k=>[k,()=>calls.push(k)])),structuredClone,Blob,
  console:{info:(...args)=>messages.push(args.join(' '))},SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot:robot=>{calls.push('normalizeCatalogRobot');return normalizeCatalogRobot(robot);},getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getRobotPusherPose,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,readAssemblySettings,migrateStarterLayoutV8,makeFieldObject,normalizeFieldObject,createFieldPresetV9,applyFieldPropertyPatch,getFieldObjectExtents,normalizeFieldMark,createPusherExperiment,
  invalidateSimulation:state=>{calls.push('invalidate');return invalidateSimulation(state);},toast:message=>messages.push(message),localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:(...args)=>{calls.push('resetSimulation');return resetSimulation(...args);}}},mockFieldUI:{close:()=>calls.push('close'),refreshPanel:()=>calls.push('panel')},mockMainView:{fit:()=>calls.push('fit'),setCamera:(...args)=>calls.push(['camera',...args])},mockAudio:{setEnabled:(...args)=>calls.push(['audio',args[0]]),unlock:()=>calls.push('unlock')}
 });
 vm.runInContext(names.map(actualFunction).join('\n')+'\n'+declarations+'\n'+restoreSaved+'\nfieldUI=mockFieldUI;mainView=mockMainView;fieldAudio=mockAudio;',context,{filename:'actual-main-v12-handlers.js'});
 const run=text=>vm.runInContext(text,context);return{calls,messages,storage,context,run,get state(){return run('state');},get baseline(){return run('baselineObjects');},get history(){return run('history');},call:(name,...args)=>context[name](...args),setObjects(objects){context.fixtureObjects=structuredClone(objects);run('state.objects=fixtureObjects;state.lines=state.lines.filter(mark=>mark.surface?.kind!=="object"||state.objects.some(object=>object.id===mark.surface.objectId));baselineObjects=clone(state.objects);');}};
}
const copy=v=>structuredClone(v),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const checks=[],failures=[],measurements={};
async function check(name,fn){try{await fn();checks.push(name);}catch(e){failures.push({name,message:e.message,stack:e.stack});}}

await check('actual startup uses two empty program hats and quiet view defaults',()=>{
 const h=mainHarness();assert.equal(h.state.tab,'field');assert.equal(h.state.program.pattern,'empty');assert.equal(h.state.program.speed,30);assert.equal(h.state.program.avoid,false);
 assert.deepEqual(copy(h.state.program.workspace),{version:1,setup:[],loop:[]});
 const hats=programToScratchStateV15(h.state.program.workspace,h.state.program.control).blocks.blocks;
 assert.deepEqual(hats.map(block=>block.type),['robot_start','robot_forever']);assert.ok(hats.every(block=>!block.inputs.DO));
 assert.equal(h.state.field.stopAtFinish,false);assert.deepEqual(copy(h.state.view),{grid:true,checkpoints:true,checkpointNumbers:true,rays:false,lineSensors:false,trail:true,sound:false,finishEffects:true});assert.equal(h.state.objects.length,0);assert.equal(h.state.lines.length,0);
});
await check('field-only application keeps robot, program and circuit, replaces only the arena and is undoable',()=>{
 const h=mainHarness();Object.assign(h.state.program,{mode:'cpp',cppCustom:'const int preserved = 7;',speed:17,pattern:'square'});Object.assign(h.state.circuit,{powered:false,motorLeft:false,lineSensorConnected:false});h.state.robot.servoLevel='upper';h.state.view.centerMass=true;h.state.view.trail=false;h.state.sim.time=24;h.state.sim.running=true;h.state.selected={kind:'object',id:'lab-prop-1'};
 const before={robot:copy(h.call('compactRobot',h.state.robot)),program:copy(h.state.program),circuit:copy(h.state.circuit),field:copy(h.state.field),view:copy(h.state.view)},doc=createFieldDocument(createFieldPresetV9('kegelring'),{name:'Восемь кеглей'});doc.view.sound=true;doc.view.rays=true;doc.view.trail=true;doc.field.stopAtFinish=false;
 h.call('applyFieldDocument',parseFieldDocument(JSON.stringify(doc)));assert.deepEqual(copy(h.call('compactRobot',h.state.robot)),before.robot);assert.deepEqual(copy(h.state.program),before.program);assert.deepEqual(copy(h.state.circuit),before.circuit);assert.equal(h.state.objects.length,8);assert.equal(h.state.lines.length,9);assert.equal(h.state.field.preset,'kegelring');assert.equal(h.state.field.stopAtFinish,false);assert.equal(h.state.view.sound,true);assert.equal(h.state.view.rays,true);assert.equal(h.state.view.centerMass,true);assert.equal(h.state.sim.running,false);near(h.state.sim.time,0);assert.equal(h.state.selected,null);assert.equal(h.history.length,1);assert.deepEqual(copy(h.baseline),doc.objects);assert.ok(h.calls.some(v=>Array.isArray(v)&&v[0]==='audio'&&v[1]===true));
 h.call('undo');assert.deepEqual(copy(h.state.field),before.field);assert.deepEqual(copy(h.state.view),before.view);assert.deepEqual(copy(h.state.program),before.program);assert.deepEqual(copy(h.state.circuit),before.circuit);
});
await check('actual current project save/reopen retains every view toggle, stop-at-finish and local field association',()=>{
 // The document format is v19; the v17 storage key deliberately stays stable.
 // Legacy-version fixtures below keep their original migration inputs.
 const h=mainHarness();Object.assign(h.state.view,{grid:false,rays:true,lineSensors:true,trail:false,sound:true,finishEffects:false,centerMass:true});Object.assign(h.state.field,{stopAtFinish:false,libraryId:'field-lesson-2',libraryName:'Урок 2'});h.call('saveProject');assert.ok(h.storage.has('asa-robotics-studio-v17'));
 const data=JSON.parse(h.storage.get('asa-robotics-studio-v17'));assert.equal(data.version,19);const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.view),copy(h.state.view));assert.equal(reopened.state.field.stopAtFinish,false);assert.equal(reopened.state.field.libraryId,'field-lesson-2');assert.equal(reopened.state.field.libraryName,'Урок 2');assert.equal(reopened.state.tab,'field');
});
await check('legacy JSON1–11 migration disables old distance overlays and supplies new view defaults',()=>{
 const h=mainHarness(),base=copy(h.call('projectData'));
 for(let version=1;version<=11;version++){const d={...copy(base),version,view:{grid:false,rays:true}};delete d.field.stopAtFinish;const migrated=h.call('validateProject',d);assert.equal(migrated.view.rays,false,'version '+version);assert.equal(migrated.view.grid,false);assert.equal(migrated.view.lineSensors,false);assert.equal(migrated.view.trail,true);assert.equal(migrated.view.sound,false);assert.equal(migrated.view.finishEffects,true);assert.equal(migrated.field.stopAtFinish,false);d.field.stopAtFinish=true;assert.equal(h.call('validateProject',d).field.stopAtFinish,false,'legacy finish must not restore hidden braking');}
 const old={...copy(base),version:11,view:{rays:true}};const fallback=mainHarness({'asa-robotics-studio-v11':JSON.stringify(old)});assert.equal(fallback.state.view.rays,false);fallback.call('saveProject');assert.ok(fallback.storage.has('asa-robotics-studio-v17'));assert.ok(fallback.storage.has('asa-robotics-studio-v11'));
});
await check('v17 text drafts and splitter edits avoid scene rebuilds, normalization and global undo while block edits retain the real transaction',()=>{
 const h=mainHarness();h.state.program.workspace=MAIN_DEPENDENCIES_V17.templateProgramV17('line','simple',{speed:24});const workspace=h.state.program.workspace;h.state.sim.running=true;h.state.sim.time=13;h.calls.length=0;
 h.context.fixtureFieldManager={refreshStatus:()=>h.calls.push('fieldFingerprint'),initialize:()=>h.calls.push('fieldInitialize')};h.run('fieldManager=fixtureFieldManager;');
 for(let i=0;i<40;i++){
  h.call('mergePatch',{program:{codeDrafts:{'mobile:simple:cpp':{text:'// Черновик '+i+'\n',generatedFrom:'test-source'}}}});
  h.call('mergePatch',{program:{editorLayout:{...h.state.program.editorLayout,paletteWidth:260+i,categoryWidth:50}}});
 }
 assert.equal(h.history.length,0);assert.equal(h.state.sim.running,true);near(h.state.sim.time,13);assert.equal(h.state.program.workspace,workspace);
 for(const name of ['normalizeProgram','normalizeCatalogRobot','resetProgram','invalidate','refreshViews','renderInspector','renderToolbar','renderWorkspace','updateHistory','fieldFingerprint'])assert.equal(h.calls.includes(name),false,name+' must not run for presentation edits');
 h.call('mergePatch',{program:{mode:'python'}});assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);assert.equal(h.history.length,0);assert.equal(h.calls.includes('refreshViews'),false);assert.equal(h.calls.includes('resetProgram'),true);
 h.calls.length=0;h.call('mergePatch',{program:{workspace:MAIN_DEPENDENCIES_V17.templateProgramV17('straight','simple',{speed:20})}});
 assert.equal(h.history.length,1);for(const name of ['normalizeProgram','normalizeCatalogRobot','resetProgram','refreshViews','renderInspector','renderToolbar','updateHistory'])assert.ok(h.calls.includes(name),'actual block edit: '+name);
 assert.notDeepEqual(copy(h.state.program.workspace),copy(workspace));h.call('undo');assert.deepEqual(copy(h.state.program.workspace),copy(workspace));
});
await check('v17 local project save preserves editable text, native block work and robot-family program banks',()=>{
 const h=mainHarness(),drafts={'mobile:simple:cpp':{text:'// Текст C++\r\nvoid setup() {}\r\n',generatedFrom:'cpp-source'},'mobile:simple:python':{text:'speed = 27\nprint(speed)\n',generatedFrom:'python-source'}};
 const workspace=MAIN_DEPENDENCIES_V17.templateProgramV17('line','simple',{speed:24});workspace.scratch=programToScratchStateV15(workspace);
 h.state.program=normalizeProgramV14({...h.state.program,mode:'python',workspace,codeDrafts:drafts,editorLayout:{paletteWidth:330,categoryWidth:48,paletteScale:1.2,referenceWidth:230,sound:true}});assert.ok(h.state.program.workspace.scratch.blocks.blocks.length>0);
 h.state.robotProgramBank={'arm-parallel':normalizeProgramV14({control:'simple',workspace:templateArmProgramV15('parallel'),codeDrafts:{'arm-parallel:simple:cpp':{text:'armJoint(1, 45);\n',generatedFrom:'arm-source'}}})};
 const before=copy(h.state.program),bank=copy(h.state.robotProgramBank);h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.program),before);assert.deepEqual(copy(reopened.state.robotProgramBank),bank);assert.deepEqual(copy(reopened.state.program.codeDrafts),drafts);
});
await check('field snapshots use authored baseline during run, pause and stop while explicit edits update that baseline',()=>{
 const h=mainHarness();h.setObjects([makeFieldObject('can-330-empty','can',{x:.3,z:.2})]);const initial=createFieldDocument(copy(h.state),{name:'Опыт',objects:copy(h.baseline)}),fingerprint=fieldDocumentFingerprint(initial);
 h.state.sim.running=true;h.state.objects[0].x=.7;h.state.objects[0].z=-.3;h.state.objects[0].vx=3;
 for(const action of [null,'pause','stop']){if(action)h.call(action);const d=createFieldDocument(copy(h.state),{name:'Опыт',objects:copy(h.baseline)});assert.equal(fieldDocumentFingerprint(d),fingerprint);near(d.objects[0].x,.3);near(h.state.objects[0].x,.7);}
 h.call('editStart',{id:'can'});h.state.objects[0].x=.4;h.state.objects[0].z=.1;delete h.state.objects[0].vx;h.call('editEnd',{id:'can'});const edited=createFieldDocument(copy(h.state),{objects:copy(h.baseline)});near(edited.objects[0].x,.4);assert.notEqual(fieldDocumentFingerprint(edited),fingerprint);
});
await check('project save during a running experiment uses baseline and never mutates the live object',()=>{
 const h=mainHarness();h.setObjects([makeFieldObject('ball-pool-50','ball',{x:.2,z:.1})]);h.state.sim.running=true;h.state.objects[0].x=.8;h.state.objects[0].vx=2;h.call('saveProject');const d=JSON.parse(h.storage.get('asa-robotics-studio-v17'));near(d.objects[0].x,.2);assert.equal('vx'in d.objects[0],false);near(h.state.objects[0].x,.8);
});
await check('actual field settings update all view flags without pausing or resetting the experiment',()=>{
 const h=mainHarness();h.state.sim.running=true;h.state.sim.time=10;const flags={grid:false,rays:true,lineSensors:true,trail:false,sound:true,finishEffects:false};for(const [key,value]of Object.entries(flags))h.call('changeFieldSetting',key,value);h.call('changeFieldSetting','stopAtFinish',false);
 for(const[key,value]of Object.entries(flags))assert.equal(h.state.view[key],value);assert.equal(h.state.field.stopAtFinish,false);assert.equal(h.state.sim.running,true);near(h.state.sim.time,10);assert.equal(h.calls.includes('resetSimulation'),false);assert.equal(h.calls.includes('invalidate'),false);assert.ok(h.calls.some(v=>Array.isArray(v)&&v[0]==='audio'&&v[1]));assert.equal(h.history.length,7);
});

// Minimal event/DOM boundary, not a duplicate of manager logic. Actual imported
// manager, storage library, snapshot/validation and promises execute unchanged.
const decode=s=>s.replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
class DomElement{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.events=new Map();this.dataset={};this.isConnected=false;this.hidden=false;this.value='';this.textContent='';this._html='';}
 addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);}
 removeEventListener(type,fn){this.events.set(type,(this.events.get(type)||[]).filter(f=>f!==fn));}
 emit(type,event={}){const e={target:this,preventDefault(){},stopPropagation(){},...event};for(const fn of this.events.get(type)||[])fn(e);}
 appendChild(child){child.parentNode=this;child.isConnected=true;this.children.push(child);return child;}
 remove(){this.isConnected=false;for(const child of [this.input,this.form,...(this.buttons||[])].filter(Boolean))child.isConnected=false;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(v=>v!==this);}
 focus(){this.ownerDocument.activeElement=this;}
 getClientRects(){return[{}];}
 set innerHTML(html){this._html=html;this.buttons=[];for(const m of html.matchAll(/<button\b([^>]*)>/g)){const b=new DomElement('button',this.ownerDocument);for(const a of m[1].matchAll(/data-([a-z-]+)="([^"]*)"/g))b.dataset[a[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=decode(a[2]);b.isConnected=true;this.buttons.push(b);}
  if(html.includes('<form')){this.form=new DomElement('form',this.ownerDocument);this.input=new DomElement('input',this.ownerDocument);this.input.value=decode(html.match(/<input[^>]*value="([^"]*)"/)?.[1]||'');this.input.isConnected=true;this.error=new DomElement('p',this.ownerDocument);this.error.hidden=true;}
 }
 get innerHTML(){return this._html;}
 querySelector(selector){if(selector==='form')return this.form||null;if(selector==='input')return this.input||null;if(selector==='.fm-error')return this.error||null;if(selector==='[autofocus],button:not(:disabled)')return this.input||this.buttons?.[0]||null;return null;}
 querySelectorAll(){return[this.input,...(this.buttons||[])].filter(Boolean);}
 closest(selector){const match=selector.match(/^\[data-([a-z-]+)(?:="([^"]*)")?\]$/);if(!match)return null;const key=match[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return this.dataset[key]!==undefined&&(match[2]===undefined||this.dataset[key]===match[2])?this:null;}
}
function domHarness(){const doc={activeElement:null,events:new Map(),createElement:tag=>new DomElement(tag,doc),addEventListener:DomElement.prototype.addEventListener,removeEventListener:DomElement.prototype.removeEventListener};doc.body=new DomElement('body',doc);doc.body.isConnected=true;const app=new DomElement('div',doc);app.id='app';app.inert=false;doc.body.appendChild(app);doc.getElementById=id=>doc.body.children.find(e=>e.id===id)||null;return doc;}
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
function managerHarness({saved,working,baseline,denyWrite=false}={}){
 const originalGlobals=new Map(['document','localStorage','requestAnimationFrame'].map(k=>[k,{present:Object.hasOwn(globalThis,k),value:globalThis[k]}])),doc=domHarness(),entries=new Map(saved?Object.entries(saved):[]),notifications=[],applied=[],downloads=[];
 let failWrite=denyWrite,state=working||{...createFieldPresetV9('lab'),view:{grid:true,rays:false,lineSensors:false,trail:true,sound:false,finishEffects:true},robot:{parts:{controller:'controller-uno'}},circuit:{powered:true},program:{pattern:'line',speed:24},sim:{running:false}},author=baseline||copy(state.objects),metadataChanges=0;
 const storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>{if(failWrite){const e=new Error('quota');e.name='QuotaExceededError';throw e;}entries.set(key,value);}};
 Object.assign(globalThis,{document:doc,localStorage:storage,requestAnimationFrame:fn=>{fn();return 1;}});
 let manager;manager=createFieldWorkspaceManager({getState:()=>state,getAuthoringObjects:()=>author,notify:text=>notifications.push(text),download:(blob,name)=>downloads.push({blob,name}),onChanged(){},onMetadataChanged(){metadataChanges++;},onApplyPreset(id,options){applied.push({id,options});const p=createFieldPresetV9(id,options);Object.assign(state,{field:p.field,objects:p.objects,lines:p.lines});author=copy(p.objects);manager.didLoadPreset(id);},onApplyDocument(d){applied.push({document:d});Object.assign(state,{field:copy(d.field),objects:copy(d.objects),lines:copy(d.lines),view:copy(d.view)});author=copy(d.objects);}});
 manager.initialize();
 const overlay=()=>doc.body.children.find(e=>e.className==='fm-backdrop');
 return{manager,doc,entries,notifications,applied,downloads,storage,get state(){return state;},get author(){return author;},get overlay(){return overlay();},get metadataChanges(){return metadataChanges;},setQuota(value){failWrite=value;},edit(){state.objects[0].x+=.02;author=copy(state.objects);manager.refreshStatus();},action(name){const root=overlay();assert.ok(root,'Manager modal is present');const target=root.buttons.find(b=>b.dataset.fmAction===name);assert.ok(target,'Manager action '+name);root.emit('click',{target});},submit(name){const root=overlay();assert.ok(root?.form,'Actual name form is present');root.input.value=name;root.form.emit('submit');},dispose(){manager.dispose();for(const[k,v]of originalGlobals)if(v.present)globalThis[k]=v.value;else delete globalThis[k];}};
}
await check('actual manager cancel, Escape and discard guard prevent accidental replacement without saving',async()=>{
 const h=managerHarness();try{assert.equal(h.manager.getSummary().dirty,false);h.edit();assert.equal(h.manager.getSummary().dirty,true);const before=copy(h.state.field);let result=h.manager.requestPreset('empty');assert.ok(h.overlay.innerHTML.includes('Открыть другое поле?'));h.action('cancel');assert.equal(await result,false);assert.equal(h.applied.length,0);assert.deepEqual(h.state.field,before);assert.equal(h.manager.getSummary().dirty,true);
  result=h.manager.requestPreset('ramp');for(const f of h.doc.events.get('keydown')||[])f({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(await result,false);assert.equal(h.applied.length,0);
  result=h.manager.requestPreset('empty');h.action('discard');assert.equal(await result,true);assert.equal(h.applied.length,1);assert.equal(h.applied[0].id,'empty');assert.equal(h.manager.getSummary().dirty,false);assert.equal(h.entries.has(FIELD_LIBRARY_STORAGE_KEY),false);
 }finally{h.dispose();}
});
await check('actual manager Save-and-open persists the edited field before switching and supports clean reload',async()=>{
 const h=managerHarness();try{h.edit();const oldX=h.author[0].x,result=h.manager.requestPreset('empty');h.action('save');await flush();h.submit('Урок с аркой');assert.equal(await result,true);assert.equal(h.applied.length,1);const data=JSON.parse(h.entries.get(FIELD_LIBRARY_STORAGE_KEY));assert.equal(data.entries.length,1);const entry=data.entries[0];assert.equal(entry.name,'Урок с аркой');near(entry.document.objects[0].x,oldX);assert.equal(entry.document.field.preset,'lab');assert.equal(h.manager.getSummary().dirty,false);
  await h.manager.requestDocument(entry.document,{id:entry.id,name:entry.name});assert.equal(h.manager.getSummary().dirty,false);assert.equal(h.state.field.libraryId,entry.id);assert.equal(h.state.field.libraryName,entry.name);h.manager.initialize({restored:true});assert.equal(h.manager.getSummary().dirty,false);
 }finally{h.dispose();}
});
await check('actual manager quota failure keeps dialog and working field, with a readable error and safe cancellation',async()=>{
 const h=managerHarness({denyWrite:true});try{h.edit();const before=copy(h.state),result=h.manager.requestPreset('empty');h.action('save');await flush();h.submit('Не потерять');await flush();assert.equal(h.applied.length,0);assert.ok(h.overlay?.form);assert.equal(h.overlay.error.hidden,false);assert.match(h.overlay.error.textContent,/Недостаточно места/);assert.equal(h.overlay.error.textContent.includes('[object Object]'),false);assert.deepEqual(h.state,before);assert.equal(h.entries.has(FIELD_LIBRARY_STORAGE_KEY),false);h.action('cancel');assert.equal(await result,false);assert.equal(h.manager.getSummary().dirty,true);
 }finally{h.dispose();}
});
await check('manager snapshots remain clean under simulated movement and field-only export keeps authored geometry',async()=>{
 const h=managerHarness();try{const originalX=h.author[0].x;h.state.sim.running=true;h.state.objects[0].x+=.2;h.state.objects[0].vx=2;h.manager.refreshStatus();assert.equal(h.manager.getSummary().dirty,false);h.manager.exportCurrent();assert.equal(h.downloads.length,1);const saved=parseFieldDocument(await h.downloads[0].blob.text());near(saved.objects[0].x,originalX);assert.equal('robot'in saved,false);assert.equal('program'in saved,false);assert.equal('circuit'in saved,false);assert.equal('vx'in saved.objects[0],false);
  const result=h.manager.saveCurrent();h.submit('Снимок до запуска');assert.equal(await result,true);h.manager.initialize({restored:true});assert.equal(h.manager.getSummary().dirty,false);assert.equal(h.metadataChanges,1);
 }finally{h.dispose();}
});
await check('own-field association stays clean through actual project JSON validation and browser reload',()=>{
 for(const preset of FIELD_PRESETS){
  const h=mainHarness(),document=createFieldDocument(createFieldPresetV9(preset.id),{name:'Моя трасса: '+preset.label}),entries=new Map(),storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)},library=createFieldLibrary(storage),saved=library.save(document);assert.equal(saved.ok,true);h.call('applyFieldDocument',document);h.state.field.libraryId=saved.entry.id;h.state.field.libraryName=saved.entry.name;h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));
  const manager=managerHarness({working:copy(reopened.state),baseline:copy(reopened.baseline),saved:Object.fromEntries(entries)});try{manager.manager.initialize({restored:true});
   const restored=createFieldDocument(copy(reopened.state),{name:document.name,objects:copy(reopened.baseline)}),diff=[];
   const compare=(a,b,path='')=>{if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const key of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[key],b[key],path+'.'+key);}else diff.push({path,before:a,after:b});};compare(document,restored);assert.equal(manager.manager.getSummary().dirty,false,preset.id+': '+JSON.stringify(diff.slice(0,15)));
  }finally{manager.dispose();}
 }
});
await check('reloadCurrent restores the saved own field after the dirty guard, never its builtin ancestor',async()=>{
 const h=managerHarness();try{h.edit();const savedX=h.author[0].x,save=h.manager.saveCurrent();h.submit('Авторская перестановка');assert.equal(await save,true);const id=h.state.field.libraryId;h.edit();assert.notEqual(h.author[0].x,savedX);const pending=h.manager.reloadCurrent();assert.ok(h.overlay.innerHTML.includes('Открыть другое поле?'));h.action('discard');assert.equal(await pending,true);assert.ok(h.applied.at(-1).document);assert.equal(h.applied.at(-1).id,undefined);near(h.state.objects[0].x,savedX);assert.equal(h.state.field.libraryId,id);assert.equal(h.manager.getSummary().dirty,false);
 }finally{h.dispose();}
});
await check('annotation migration preserves thin ring markers and typed metadata without accepting malformed flags',()=>{
 const field={width:2.4,depth:2.4},raw={id:'ring',points:[[0,0],[.1,.1]],width:.003,color:'#252d3d',role:'ring-boundary',closed:true,editLocked:false},mark=normalizeFieldMark(raw,raw.id,field);assert.equal(mark.width,.003);assert.equal(mark.closed,true);assert.equal(mark.role,'ring-boundary');assert.equal(mark.editLocked,false);
 const bad=normalizeFieldMark({...raw,width:Infinity,closed:'false',editLocked:'true',role:{type:'script'}},'bad',field);assert.equal(bad.width,.02);assert.equal('closed'in bad,false);assert.equal('editLocked'in bad,false);assert.equal('role'in bad,false);
 const text=normalizeFieldMark({text:' Финиш ',x:0,z:0,fontSize:.08,color:'#4479cb',role:'finish-label',editLocked:true},'label',field);assert.equal(text.text,'Финиш');assert.equal(text.role,'finish-label');assert.equal(text.editLocked,true);
});
await check('manager displays actual saved thumbnails and human-readable storage failures',()=>{
 const h=managerHarness();try{h.entries.set(FIELD_LIBRARY_STORAGE_KEY,'{broken');h.manager.openGallery('saved');assert.ok(h.overlay.innerHTML.includes('Не удалось прочитать сохранённые поля'));assert.equal(h.overlay.innerHTML.includes('[object Object]'),false);h.manager.close();h.entries.delete(FIELD_LIBRARY_STORAGE_KEY);h.manager.openGallery('presets');assert.equal(FIELD_PRESETS.length,37);assert.equal((h.overlay.innerHTML.match(/viewBox="0 0 160 100"/g)||[]).length,FIELD_PRESETS.length);assert.ok(h.overlay.innerHTML.includes('Программа останавливает робота по поперечной полосе'));
  const presetIds=h.overlay.buttons.filter(button=>button.dataset.fmPreset).map(button=>button.dataset.fmPreset);assert.deepEqual(presetIds,FIELD_PRESETS.map(p=>p.id));assert.equal(new Set(presetIds).size,37);assert.equal(presetIds.filter(id=>!id.startsWith('lesson-')&&!id.startsWith('campus-')).length,26);const lessonIds=presetIds.filter(id=>id.startsWith('lesson-')).sort();assert.deepEqual(lessonIds,['lesson-ball-gate','lesson-distance','lesson-push-block','lesson-shuttle','lesson-square']);measurements.builtinGallery={cards:presetIds.length,thumbnails:37,lessonIds,campusIds:presetIds.filter(id=>id.startsWith('campus-'))};
 }finally{h.dispose();}
});
const tracked=['src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/manipulator-v15.js','src/program-runtime-v14.js','src/main.js','src/field-manager-ui-v12.js','src/field-library-v12.js','src/field-catalog-v9.js','src/lesson-fields-v22.js','src/field-annotations-v11.js','src/field-palette-v12.js','qa/main-dependencies-v17.mjs','qa/editor-v12.test.mjs'];
const report={revision:12,suite:'editor',passed:checks.length,failed:failures.length,scope:'Actual extracted main.js functions plus the actual imported field manager with a minimal DOM event boundary. Production field storage, parsing, fingerprinting, normalizers and physics reset execute. Separate browser/render/physical driving checks remain necessary.',checks,failures,measurements,sourceSha256:Object.fromEntries(tracked.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))};
mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/editor-v12.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(failures.length)process.exitCode=1;
