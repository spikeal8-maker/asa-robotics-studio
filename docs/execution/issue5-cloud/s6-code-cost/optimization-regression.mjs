import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeHarness,sets,actual,plain,sha,dir} from './harness.mjs';
const {createSavedProjectGuardV25,changedProjectSlicesV25}=sets.optimized.dependencies;
const {createFieldWorkspaceManager}=await import(pathToFileURL(path.join(dir,'optimized/src/field-manager-ui-v12.js')));
const checks=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const dirty=h=>vm.runInContext('dirty',h.context);
const install=(h,names)=>vm.runInContext(names.map(name=>actual(sets.optimized.source,name)).join('\n'),h.context);
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return{promise,resolve};};
function guardFixture(){
 let current={format:'ASA-Robotics-Studio',version:19,tab:'program',field:{width:2.4,depth:1.2},robot:{powerSwitchOn:true},circuit:{powered:true},objects:[],lines:[],robotProgramBank:{},program:{mode:'python',control:'simple',workspace:{version:1,setup:[],loop:[]},codeDrafts:{'mobile:simple:python':{text:'# saved',generatedFrom:''}}}},decision='cancel',saveOk=true,chooseGate=null,saveGate=null,snapshots=0,applied=0;
 const errors=[],choices=[],writes=[];
 const guard=createSavedProjectGuardV25({snapshot:()=>{snapshots++;return plain(current);},flush:()=>true,save:async value=>{if(saveGate)await saveGate.promise;if(!saveOk)return false;writes.push(plain(value));return true;},choose:options=>{choices.push(options);return chooseGate?chooseGate.promise:decision;},onError:error=>errors.push(error.message)});
 return{guard,errors,choices,writes,get current(){return current;},get snapshots(){return snapshots;},get applied(){return applied;},setDecision:v=>decision=v,setSaveOk:v=>saveOk=v,setChooseGate:v=>chooseGate=v,setSaveGate:v=>saveGate=v,apply:()=>{applied++;return true;},replace:v=>current=v};
}

check('actual program-only main path validates every patch but performs no full project snapshot during ordinary input and exact revert',()=>{
 const h=makeHarness('optimized','campus-v24',100000,{instrument:true});for(let i=0;i<20;i++)h.input(i);assert.equal(dirty(h),true);h.context.mergePatch(h.restore);assert.equal(dirty(h),false);assert.equal(h.counts.normalizerCalls,21);assert.equal(h.counts.projectDataCalls,0);assert.equal(h.counts.cloneCalls,0);assert.equal(h.counts.renderCalls,0);h.verify();
});

check('actual full markDirty refreshes every non-program category and a source revert cannot hide unrelated work',()=>{
 const edits={field:h=>h.state.field.width+=.2,robot:h=>h.state.robot.powerSwitchOn=false,circuit:h=>h.state.circuit.motorLeft=false,name:h=>h.state.name='Изменённое имя',layout:h=>h.state.layout.observerWidth+=13,view:h=>h.state.view.grid=false,bank:h=>h.state.robotProgramBank['arm-parallel']={mode:'python',control:'simple',codeDrafts:{'arm-parallel:simple:python':{text:'# unrelated arm'}}},objects:h=>vm.runInContext('baselineObjects[0].x+=.001',h.context),lines:h=>h.state.lines[0].points[0][0]+=.001};
 for(const [name,edit]of Object.entries(edits)){
  const h=makeHarness('optimized','campus-v24',1024,{instrument:true});install(h,['markDirty']);h.input(0);edit(h);h.context.markDirty();assert.equal(h.counts.projectDataCalls,1,name+' must inspect current complete authoring state');h.context.mergePatch(h.restore);assert.equal(dirty(h),true,name+' remains unsaved');assert.equal(h.counts.projectDataCalls,1,name+' subsequent program-only input reuses refreshed remainder');
 }
});

check('returning a non-program edit to the durable baseline clears its cached result without losing an edited source',()=>{
 const h=makeHarness('optimized','lab',1024);install(h,['markDirty']);const width=h.state.field.width;h.state.field.width=4.8;h.context.markDirty();h.context.mergePatch(h.restore);assert.equal(dirty(h),true);h.input(0);h.state.field.width=width;h.context.markDirty();assert.equal(dirty(h),true);h.context.mergePatch(h.restore);assert.equal(dirty(h),false);
});

check('actual pause invalidates a remainder changed by runtime servo requests before the next editor patch',()=>{
 const h=makeHarness('optimized','empty',1024,{instrument:true});install(h,['pause']);h.context.updateMetrics=()=>{};h.state.robot.servoAngle=90;h.state.sim.running=true;h.context.pause();h.context.mergePatch(h.restore);assert.equal(h.state.sim.running,false);assert.equal(dirty(h),true);assert.equal(h.counts.projectDataCalls,1);assert.equal(h.state.robot.servoAngle,90);
});

check('layout edits during an active Blocks program keep a full comparison because live actuator requests can change robot data',()=>{
 const h=makeHarness('optimized','empty',1024,{instrument:true});h.state.program.mode='blocks';vm.runInContext('savedProjectGuardV25.markSaved(projectData());savedProjectGuardV25.changed({all:true})',h.context);h.counts.projectDataCalls=0;
 const layout=plain(h.state.program.editorLayout);h.state.sim.running=true;h.state.robot.servoAngle=90;h.context.mergePatch({program:{editorLayout:{...layout,codeFontSize:18}}});assert.equal(dirty(h),true);h.context.mergePatch({program:{editorLayout:layout}});assert.equal(dirty(h),true,'reverted font must not hide a changed live servo request');assert.equal(h.counts.projectDataCalls,2);
});

check('actual field-manager metadata callback invalidates the remainder even when loaded metadata changes after apply',()=>{
 const h=makeHarness('optimized','empty',1024,{instrument:true});h.context.createFieldWorkspaceManager=createFieldWorkspaceManager;install(h,['markDirty']);
 for(const name of ['fieldTransitionV25','loadFieldPreset','applyFieldDocument','ensureFieldImage','downloadBlob'])h.context[name]=()=>{throw Error('Unused callback '+name);};
 const statement=sets.optimized.source.split('\n').find(line=>line.startsWith('fieldManager=createFieldWorkspaceManager('));assert.ok(statement);vm.runInContext(statement,h.context);
 vm.runInContext("fieldManager.loaded({name:'Новое имя из библиотеки',id:'field-qa'})",h.context);h.context.mergePatch(h.restore);assert.equal(dirty(h),true);assert.equal(h.counts.projectDataCalls,1);assert.equal(h.state.field.libraryId,'field-qa');
});

check('baseline replacement invalidates the selective observation and never assumes that caller state matches an explicit saved document',()=>{
 const h=guardFixture(),saved=h.guard.saved();h.current.field.width=5;h.guard.markSaved(saved);const before=h.snapshots;assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);assert.equal(h.snapshots,before+1);assert.equal(h.guard.saved().field.width,2.4);
 h.guard.markSaved();assert.deepEqual(h.guard.changedProgram(h.current.program),[]);h.current.program.codeDrafts['mobile:simple:python'].text='# changed';assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);h.current.program.codeDrafts['mobile:simple:python'].text='# saved';assert.deepEqual(h.guard.changedProgram(h.current.program),[]);
});

check('full comparison keeps the previous canonical semantics across fields, source banks, key order and tab-only changes',()=>{
 const h=guardFixture(),saved=h.guard.saved();
 for(const edit of [v=>v.field.depth=2,v=>v.robot.powerSwitchOn=false,v=>v.circuit.powered=false,v=>v.program.mode='cpp',v=>v.program.codeDrafts['mobile:simple:cpp']={text:'// other'},v=>v.robotProgramBank['arm-parallel']={mode:'blocks'},v=>v.tab='field',v=>delete v.program,v=>v.program=undefined]){
  const current=structuredClone(saved);edit(current);h.replace(current);assert.deepEqual(h.guard.changed({all:true}),changedProjectSlicesV25(current,saved,{all:true}));
 }
 h.replace(Object.fromEntries(Object.entries(saved).reverse()));assert.deepEqual(h.guard.changed({all:true}),[]);
});

check('Cancel and failed Save preserve the saved cache and require a fresh decision on retry',async()=>{
 const h=guardFixture(),saved=h.guard.saved();h.current.field.width=5;h.current.program.codeDrafts['mobile:simple:python'].text='# unsaved';h.guard.changed({all:true});h.setDecision('cancel');assert.equal(await h.guard.run({all:true},h.apply),false);assert.equal(h.applied,0);assert.deepEqual(h.guard.saved(),saved);
 h.setDecision('save');h.setSaveOk(false);assert.equal(await h.guard.run({all:true},h.apply),false);assert.equal(h.applied,0);assert.deepEqual(h.guard.saved(),saved);assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);h.setSaveOk(true);const before=plain(h.current);assert.equal(await h.guard.run({all:true},h.apply),true);assert.equal(h.applied,1);assert.deepEqual(h.writes,[before]);assert.deepEqual(h.guard.saved(),before);assert.deepEqual(h.guard.changedProgram(h.current.program),[]);
});

check('transition guards inspect fresh complete state even when a caller changed a field without invalidating the UI observation',async()=>{
 const h=guardFixture();assert.deepEqual(h.guard.changedProgram(h.current.program),[]);h.current.field.width=10;h.setDecision('cancel');const before=h.snapshots;assert.equal(await h.guard.run({all:true},h.apply),false);assert.ok(h.snapshots>before);assert.deepEqual(h.choices[0].changes,['Весь проект']);assert.equal(h.applied,0);assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);
});

check('an obsolete decision or new edit during asynchronous Save still cancels transition and invalidates the observation',async()=>{
 const h=guardFixture(),decision=deferred();h.current.program.codeDrafts['mobile:simple:python'].text='# first';h.setChooseGate(decision);const pending=h.guard.run({all:true},h.apply);await Promise.resolve();h.current.circuit.powered=false;decision.resolve('discard');assert.equal(await pending,false);assert.equal(h.applied,0);assert.match(h.errors.at(-1),/изменился во время выбора/);assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);
 h.setChooseGate(null);h.setDecision('save');const save=deferred();h.setSaveGate(save);const pendingSave=h.guard.run({all:true},h.apply);await Promise.resolve();await Promise.resolve();h.current.robot.powerSwitchOn=false;save.resolve();assert.equal(await pendingSave,false);assert.equal(h.applied,0);assert.match(h.errors.at(-1),/Во время сохранения/);assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);
});

check('independent source guard decisions remain precise after the UI cache has seen only another source edit',async()=>{
 const h=guardFixture();h.current.program.codeDrafts['mobile:simple:cpp']={text:'// cpp unsaved'};h.guard.changedProgram(h.current.program);h.setDecision('discard');assert.equal(await h.guard.run({sources:[{family:'mobile',control:'simple',mode:'python'}]},h.apply),true);assert.equal(h.choices.length,0);assert.equal(h.current.program.codeDrafts['mobile:simple:cpp'].text,'// cpp unsaved');assert.deepEqual(h.guard.changedProgram(h.current.program),['Весь проект']);
});

after(()=>writeFileSync(path.join(dir,'optimization-regression.json'),JSON.stringify({suite:'s6-dirty-cache-regression',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,scope:'Isolated optimized main functions and real guard/field manager. Counters prove known program-only input avoids full project snapshots; real full markDirty, pause and field metadata hooks invalidate/recompute non-program state. Saved transitions remain authoritative full snapshots. No product files changed.',sourceSha256:Object.fromEntries(['main.js','project-saved-state-v25.js','field-manager-ui-v12.js'].map(name=>['src/'+name,sha(readFileSync(path.join(dir,'optimized/src',name)))])),harnessSha256:sha(readFileSync(path.join(dir,'harness.mjs'))),testSha256:sha(readFileSync(new URL(import.meta.url)))},null,2)+'\n'));
