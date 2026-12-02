import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {createProgramV14} from '../src/program-editor-v14.js';
import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';
import {confirmProjectTransitionV25} from '../src/project-confirmation-v25.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {parseProjectFileV26,PROJECT_FILE_LIMIT_V26} from '../src/project-file-v26.js';

const modules=['catalog','robot-model','compatibility-v8','custom-parts-v8','layout-settings-v6','field-catalog-v9','field-annotations-v11','program-runtime-v14','physics','manipulator-v15','field-image-v13'];
const dependencies=Object.assign({},...await Promise.all(modules.map(name=>import('../src/'+name+'.js'))));
const source=readFileSync('src/main.js','utf8'),checks=[],files=['src/main.js','src/program-editor-v14.js','src/project-saved-state-v25.js','src/project-confirmation-v25.js','src/field-manager-ui-v12.js','src/project-shortcuts-v17.js','src/project-file-v26.js','qa/main-dependencies-v17.mjs','qa/project-transitions-v25.test.mjs'];
const tick=()=>new Promise(resolve=>setTimeout(resolve,0)),plain=value=>JSON.parse(JSON.stringify(value));
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function actual(name){
 const asyncStart=source.indexOf('async function '+name+'('),start=asyncStart>=0?asyncStart:source.indexOf('function '+name+'(');assert.ok(start>=0,name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const candidate=source.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
 throw Error('Cannot extract '+name);
}
function harness(){
 const dom=new JSDOM('<div id="app"><button id="origin">Origin</button><main id="editor"></main></div><input id="import-file" type="file">',{pretendToBeVisual:true,url:'https://studio.test'}),document=dom.window.document,store=new Map(),messages=[],previous={document:globalThis.document,localStorage:globalThis.localStorage,requestAnimationFrame:globalThis.requestAnimationFrame};
 let storageFailure=false,editor,manager;
 const storage={getItem:key=>store.get(key)??null,setItem:(key,value)=>{if(storageFailure)throw Error('QuotaExceededError');store.set(key,value);}};
 Object.assign(globalThis,{document,localStorage:storage,requestAnimationFrame:callback=>{callback(0);return 1;}});
 const context=vm.createContext({...dependencies,...MAIN_DEPENDENCIES_V17,structuredClone,queueMicrotask,document,localStorage:storage,confirmProjectTransitionV25,normalizeCatalogRobot:dependencies.normalizeRobot,toast:text=>messages.push(text),$:selector=>document.querySelector(selector),window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:dependencies.resetSimulation}},...Object.fromEntries(['renderToolbar','renderInspector','updateMetrics','updateHistory','updateSaveStatus'].map(name=>[name,()=>{}])),refreshViews:()=>editor?.setState(vm.runInContext('state',context)),renderWorkspace:()=>editor?.setState(vm.runInContext('state',context))});
 const names=['normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo','redo','updateProjectDirtyV25','flushProjectEditorsV25','programTransitionV25','fieldTransitionV25','markDirty','saveProject','validateProject','mergePatch','loadKit','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset','applyFieldDocument'];
 vm.runInContext(names.map(actual).join('\n')+'\n'+source.slice(source.indexOf('const clone='),source.indexOf('function button(')),context);
 const state=vm.runInContext('state',context);state.tab='program';state.program.mode='python';
 editor=createProgramV14(document.querySelector('#editor'),{state,mountScratch:false,onChange:(patch,options)=>context.mergePatch(patch,options),onProgramTransition:context.programTransitionV25,onLoadExample:context.loadProgramTaskV25});
 context.editor=editor;vm.runInContext("views.push({kind:'program',active:true,api:editor})",context);
 manager=createFieldWorkspaceManager({getState:()=>state,getAuthoringObjects:()=>vm.runInContext('baselineObjects',context),onBeforeReplace:context.fieldTransitionV25,onApplyPreset:context.loadFieldPreset,onApplyDocument:context.applyFieldDocument,notify:text=>messages.push(text)});manager.initialize();context.manager=manager;vm.runInContext('fieldManager=manager',context);
 const initialization=source.split('\n').find(line=>line.startsWith('savedProjectGuardV25=createSavedProjectGuardV25('));assert.ok(initialization);vm.runInContext(initialization,context);
 const h={dom,document,context,state,store,messages,editor,manager,$:selector=>document.querySelector(selector),call:(name,...args)=>context[name](...args),run:code=>vm.runInContext(code,context),setStorageFailure:value=>{storageFailure=value;},async type(text){const area=h.$('.ps-code');area.value=text;area.dispatchEvent(new dom.window.Event('input',{bubbles:true}));editor.flush();await tick();},async representation(value){const select=h.$('[data-representation]');select.value=value;select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await tick();},async choose(choice){const button=h.$('[data-project-choice="'+choice+'"]');assert.ok(button,'real decision '+choice);button.click();await tick();await tick();},async example(id,action='program'){h.$('[data-action="examples"]').click();h.$('[data-example-expand="all"]').click();h.$('[data-example="'+id+'"]').click();h.$('[data-example-action="'+action+'"]').click();await tick();},close(){editor.dispose();manager.dispose();dom.window.close();for(const [key,value]of Object.entries(previous))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}};
 return h;
}
check('actual host + editor: Cancel retains visible text/selection; Save persists first; Discard restores only the leaving draft',async()=>{
 const h=harness();try{
  await h.type('# Python saved · кириллица\n');assert.equal(h.call('saveProject'),true);await h.type('# Python working\n');h.$('.ps-code').setSelectionRange(2,8);
  await h.representation('simple:cpp');assert.equal(h.state.program.mode,'python');await h.choose('cancel');assert.equal(h.$('.ps-code').value,'# Python working\n');assert.equal(h.$('.ps-code').selectionStart,2);assert.equal(h.$('.ps-code').selectionEnd,8);
  await h.representation('simple:cpp');await h.choose('save');assert.equal(h.state.program.mode,'cpp');assert.equal(JSON.parse(h.store.get('asa-robotics-studio-v17')).program.codeDrafts['mobile:simple:python'].text,'# Python working\n');
  await h.type('// unsaved cpp\n');await h.representation('arduino:python');await h.choose('discard');assert.equal(h.state.program.control,'arduino');assert.equal(h.state.program.codeDrafts['mobile:simple:cpp'],undefined);assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# Python working\n');
  assert.equal(h.$('.ps-code').value,'');
 }finally{h.close();}
});
check('actual host storage error refuses language transition, keeps the source and still asks on retry',async()=>{
 const h=harness();try{
  await h.type('# saved\n');h.call('saveProject');await h.type('# quota keeps this\n');h.setStorageFailure(true);await h.representation('simple:cpp');await h.choose('save');assert.equal(h.state.program.mode,'python');assert.equal(h.$('.ps-code').value,'# quota keeps this\n');assert.match(h.messages.at(-1),/Не удалось сохранить/);assert.equal(JSON.parse(h.store.get('asa-robotics-studio-v17')).program.codeDrafts['mobile:simple:python'].text,'# saved\n');
  h.setStorageFailure(false);await h.representation('simple:cpp');await h.choose('cancel');assert.equal(h.state.program.mode,'python');
 }finally{h.close();}
});
check('actual source replacement waits for a decision, then global Undo and Redo restore both exact sources',async()=>{
 const h=harness();try{
  await h.type('# original saved\n');h.call('saveProject');await h.type('# replacement sentinel\n');const before=plain(h.state.program);await h.example('encoder-one-turn');await h.choose('cancel');assert.equal(h.$('.ps-code').value,'# replacement sentinel\n');h.$('[data-example-action="program"]').click();await tick();await h.choose('discard');const replacement=h.$('.ps-code').value;assert.notEqual(replacement,'# replacement sentinel\n');assert.deepEqual(plain(h.state.program.workspace),before.workspace);
  h.call('undo');assert.equal(h.$('.ps-code').value,'# replacement sentinel\n');h.call('redo');assert.equal(h.$('.ps-code').value,replacement);
 }finally{h.close();}
});
check('actual regenerate button uses the same durable baseline and cannot replace text after Cancel or failed Save',async()=>{
 const h=harness();try{
  await h.type('# author source\n');h.$('[data-action="regenerate"]').click();await tick();await h.choose('cancel');assert.equal(h.$('.ps-code').value,'# author source\n');
  h.setStorageFailure(true);h.$('[data-action="regenerate"]').click();await tick();await h.choose('save');assert.equal(h.$('.ps-code').value,'# author source\n');
  h.setStorageFailure(false);h.$('[data-action="regenerate"]').click();await tick();await h.choose('discard');assert.notEqual(h.$('.ps-code').value,'# author source\n');h.call('undo');assert.equal(h.$('.ps-code').value,'# author source\n');
 }finally{h.close();}
});
check('actual family change protects assembly and leaving source; Discard keeps all other languages and family banks',async()=>{
 const h=harness();try{
  await h.type('# mobile saved\n');h.call('mergePatch',{program:{codeDrafts:{...h.state.program.codeDrafts,'mobile:simple:cpp':{text:'// unrelated working',generatedFrom:'owner'}}}});h.editor.setState(h.state);h.call('saveProject');await h.type('# mobile discard\n');h.call('mergePatch',{program:{codeDrafts:{...h.state.program.codeDrafts,'mobile:simple:cpp':{text:'// unrelated retained',generatedFrom:'owner'}}}});h.editor.setState(h.state);h.state.robot.powerSwitchOn=false;
  let pending=h.call('loadKit','arm-parallel');await tick();assert.match(h.$('.project-transition-v25').textContent,/Сборка робота/);await h.choose('cancel');assert.equal(await pending,false);assert.equal(h.state.robot.powerSwitchOn,false);assert.equal(h.state.robot.manipulator,null);
  pending=h.call('loadKit','arm-parallel');await tick();await h.choose('discard');assert.equal(await pending,true);assert.equal(h.state.robotProgramBank.mobile.codeDrafts['mobile:simple:python'].text,'# mobile saved\n');assert.equal(h.state.robotProgramBank.mobile.codeDrafts['mobile:simple:cpp'].text,'// unrelated retained');
  h.call('saveProject');await h.call('loadKit','user');assert.equal(h.state.program.codeDrafts['mobile:simple:cpp'].text,'// unrelated retained');
 }finally{h.close();}
});
check('real field gallery protects only the field and retains its context on Cancel; normal 10m choice preserves every program source',async()=>{
 const h=harness();try{
  await h.type('# ordinary field retains program\n');h.call('saveProject');h.state.field.width=3;h.manager.openGallery();h.$('[data-fm-preset="campus-v24"]').click();await tick();assert.equal(h.document.querySelectorAll('.fm-backdrop').length,2);assert.doesNotMatch(h.$('.project-transition-v25').textContent,/Python/);await h.choose('cancel');assert.equal(h.document.querySelectorAll('.fm-backdrop').length,1);assert.equal(h.state.field.width,3);
  const before=plain(h.state.program);h.$('[data-fm-preset="campus-v24"]').click();await tick();await h.choose('discard');assert.equal(h.state.field.width,10);assert.deepEqual(plain(h.state.program),before);assert.equal(h.document.querySelectorAll('.fm-backdrop').length,0);assert.equal(h.$('#app').inert,false);
 }finally{h.close();}
});
check('full task protects every replaced part and selected source; failure and cancellation preserve complete authoring state',async()=>{
 const h=harness();try{
  await h.type('# saved\n');h.call('saveProject');await h.type('# changed task source\n');h.state.field.width=3;h.state.robot.powerSwitchOn=false;h.state.circuit.motorRight=false;const before=plain(h.call('projectData'));
  await h.example('encoder-one-turn','lesson');assert.match(h.$('.project-transition-v25').textContent,/Поле, предметы/);assert.match(h.$('.project-transition-v25').textContent,/Сборка робота/);assert.match(h.$('.project-transition-v25').textContent,/Соединения схемы/);assert.match(h.$('.project-transition-v25').textContent,/Python/);await h.choose('cancel');assert.deepEqual(plain(h.call('projectData')),before);
  h.setStorageFailure(true);h.$('[data-example-action="lesson"]').click();await tick();await h.choose('save');assert.deepEqual(plain(h.call('projectData')),before);h.setStorageFailure(false);
  h.$('[data-example-action="lesson"]').click();await tick();await h.choose('save');assert.deepEqual(JSON.parse(h.store.get('asa-robotics-studio-v17')),before);assert.equal(h.state.robot.powerSwitchOn,true);assert.equal(h.state.circuit.motorRight,true);assert.equal(h.state.sim.running,false);
 }finally{h.close();}
});
check('hidden editor rejection stops full task before preparation and no accepted source or history is lost',async()=>{
 const h=harness();try{
  const before=plain(h.call('projectData'));h.context.rejected={flush:()=>false};h.run("views.push({kind:'program',active:false,api:rejected})");assert.equal(await h.call('loadProgramTaskV25','encoder-one-turn',{mode:'python',control:'simple'}),false);assert.deepEqual(plain(h.call('projectData')),before);assert.equal(h.run('history.length'),0);assert.equal(h.$('.project-transition-v25'),null);
 }finally{h.close();}
});
check('source Undo and Redo preserve later changes to another language, scene and the current visible source',async()=>{
 const h=harness();try{
  await h.type('# Python A\n');h.call('saveProject');await h.representation('simple:cpp');await h.type('// C++ B\n');h.call('saveProject');await h.representation('simple:python');await h.example('encoder-one-turn');const replacement=h.$('.ps-code').value;h.call('saveProject');await h.representation('simple:cpp');await h.type('// C++ C later\n');h.state.field.width=3.5;h.state.circuit.motorRight=false;
  assert.equal(await h.call('undo'),true);assert.equal(h.$('.project-transition-v25'),null);assert.equal(h.state.program.mode,'cpp');assert.equal(h.$('.ps-code').value,'// C++ C later\n');assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# Python A\n');assert.equal(h.state.field.width,3.5);assert.equal(h.state.circuit.motorRight,false);
  assert.equal(await h.call('redo'),true);assert.equal(h.state.program.mode,'cpp');assert.equal(h.$('.ps-code').value,'// C++ C later\n');assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,replacement);assert.equal(h.state.field.width,3.5);assert.equal(h.state.circuit.motorRight,false);
 }finally{h.close();}
});
check('historical whole-project Undo requires a decision before it could overwrite later text and Cancel keeps the history entry',async()=>{
 const h=harness();try{
  const originalField=plain(h.state.field);await h.type('# before field\n');h.call('saveProject');await h.manager.requestPreset('campus-v24');h.call('saveProject');await h.type('# later than field\n');const before=plain(h.call('projectData')),entries=h.run('history.length');
  let pending=h.call('undo');await tick();assert.match(h.$('.project-transition-v25').textContent,/Весь проект/);await h.choose('cancel');assert.equal(await pending,false);assert.deepEqual(plain(h.call('projectData')),before);assert.equal(h.run('history.length'),entries);
  pending=h.call('undo');await tick();await h.choose('save');assert.equal(await pending,true);assert.deepEqual(JSON.parse(h.store.get('asa-robotics-studio-v17')),before);assert.deepEqual(plain(h.state.field),originalField);
 }finally{h.close();}
});
check('Undo of an independent Python replacement preserves running Blocks graph identity and simulation state',async()=>{
 const h=harness();try{
  await h.type('# Python A\n');h.call('saveProject');await h.example('encoder-one-turn');h.call('saveProject');await h.representation('simple:blocks');const graph=h.state.program.workspace,alternate=h.state.program.workspaces.arduino;h.state.sim.running=true;h.state.sim.time=12.5;
  assert.equal(await h.call('undo'),true);assert.equal(h.state.program.mode,'blocks');assert.equal(h.state.program.workspace,graph);assert.equal(h.state.program.workspaces.arduino,alternate);assert.equal(h.state.sim.running,true);assert.equal(h.state.sim.time,12.5);assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# Python A\n');
  assert.equal(await h.call('redo'),true);assert.equal(h.state.program.workspace,graph);assert.equal(h.state.sim.running,true);assert.equal(h.state.sim.time,12.5);
 }finally{h.close();}
});
function importHarness(){
 const h=harness(),listener=source.split('\n').find(line=>line.startsWith("$('#import-file').addEventListener('change'")),sequence=source.split('\n').find(line=>line.startsWith('let importProjectSequenceV26='));
 assert.ok(listener&&sequence,'actual import-file change handler and request sequence');
 Object.assign(h.context,{parseProjectFileV26,PROJECT_FILE_LIMIT_V26});
 h.context.renderShell=()=>h.editor.setState(h.state);
 vm.runInContext(sequence+'\n'+actual('importProjectFileV26')+'\n'+listener,h.context);
 h.importFile=async project=>{
  const text=JSON.stringify(project),input=h.$('#import-file');Object.defineProperty(input,'files',{configurable:true,value:[{name:'project.asa.json',size:Buffer.byteLength(text),text:async()=>text}]});
  input.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));await tick();await tick();
 };
 return h;
}
function incoming(h){
 const project=plain(h.call('projectData'));project.name='Импортированный контрольный проект';Object.assign(project.field,{width:4,depth:4,start:{x:.5,z:.5,yaw:.3}});project.robot.powerSwitchOn=false;project.circuit.motorLeft=false;project.program.mode='cpp';project.program.codeDrafts={...project.program.codeDrafts,'mobile:simple:cpp':{text:'// incoming C++ independent\n'},'mobile:simple:python':{text:'# incoming Python independent\n'}};
 project.robotProgramBank={'arm-parallel':dependencies.normalizeProgramV14({mode:'python',control:'simple',pattern:'empty',workspace:{version:1,setup:[],loop:[]},codeDrafts:{'arm-parallel:simple:python':{text:'# incoming arm family\n'}}})};
 return project;
}
async function working(h){
 await h.type('# saved original · кириллица\n');assert.equal(h.call('saveProject'),true);await h.type('# unsaved original · оставить при отмене\n');h.state.field.width=3;h.state.robot.powerSwitchOn=false;h.state.circuit.motorRight=false;
 h.call('mergePatch',{program:{codeDrafts:{...h.state.program.codeDrafts,'mobile:simple:cpp':{text:'// unrelated unsaved source\n'}}}});h.editor.setState(h.state);
 h.$('.ps-code').setSelectionRange(2,11);return plain(h.call('projectData'));
}
check('actual import input Cancel preserves the full working project, visible text and selection',async()=>{
 const h=importHarness();try{
  const before=await working(h),saved=h.store.get('asa-robotics-studio-v17'),selection=[h.$('.ps-code').selectionStart,h.$('.ps-code').selectionEnd];await h.importFile(incoming(h));assert.match(h.$('.project-transition-v25').textContent,/Весь проект/);assert.deepEqual(plain(h.call('projectData')),before);
  await h.choose('cancel');assert.deepEqual(plain(h.call('projectData')),before);assert.equal(h.store.get('asa-robotics-studio-v17'),saved);assert.equal(h.$('.ps-code').value,'# unsaved original · оставить при отмене\n');assert.deepEqual([h.$('.ps-code').selectionStart,h.$('.ps-code').selectionEnd],selection);assert.equal(h.messages.includes('Проект открыт из файла'),false);
 }finally{h.close();}
});
check('actual import input Save persists the exact outgoing project before replacing it with independent incoming sources and bank',async()=>{
 const h=importHarness();try{
  const before=await working(h),replacement=incoming(h);await h.importFile(replacement);await h.choose('save');await tick();
  assert.deepEqual(JSON.parse(h.store.get('asa-robotics-studio-v17')),before);assert.equal(h.state.name,replacement.name);assert.equal(h.state.field.width,4);assert.equal(h.state.robot.powerSwitchOn,false);assert.equal(h.state.circuit.motorLeft,false);assert.equal(h.state.program.mode,'cpp');assert.equal(h.state.program.codeDrafts['mobile:simple:cpp'].text,'// incoming C++ independent\n');assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# incoming Python independent\n');assert.equal(h.state.robotProgramBank['arm-parallel'].codeDrafts['arm-parallel:simple:python'].text,'# incoming arm family\n');assert.equal(h.state.sim.running,false);assert.equal(h.run('history.length'),0);assert.equal(h.run('future.length'),0);assert.ok(h.run('savedProjectGuardV25.changed({all:true}).length')>0,'import is current work until a later explicit save');assert.equal(h.messages.at(-1),'Проект открыт из файла');
 }finally{h.close();}
});
check('actual import input Discard replaces the requested complete project without writing over the last durable save',async()=>{
 const h=importHarness();try{
  await working(h);const saved=h.store.get('asa-robotics-studio-v17'),replacement=incoming(h);await h.importFile(replacement);await h.choose('discard');await tick();assert.equal(h.store.get('asa-robotics-studio-v17'),saved);assert.equal(h.state.name,replacement.name);assert.equal(h.state.field.width,4);assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text,'# incoming Python independent\n');assert.equal(h.state.robotProgramBank['arm-parallel'].codeDrafts['arm-parallel:simple:python'].text,'# incoming arm family\n');assert.equal(h.state.sim.running,false);assert.equal(h.messages.at(-1),'Проект открыт из файла');
 }finally{h.close();}
});
check('actual import input failed Save keeps the full current project and retries from the last successful baseline',async()=>{
 const h=importHarness();try{
  const before=await working(h),saved=h.store.get('asa-robotics-studio-v17'),replacement=incoming(h);h.setStorageFailure(true);await h.importFile(replacement);await h.choose('save');await tick();assert.deepEqual(plain(h.call('projectData')),before);assert.equal(h.store.get('asa-robotics-studio-v17'),saved);assert.equal(h.$('.ps-code').value,'# unsaved original · оставить при отмене\n');assert.match(h.messages.at(-1),/Не удалось сохранить/);assert.equal(h.messages.includes('Проект открыт из файла'),false);
  h.setStorageFailure(false);await h.importFile(replacement);assert.ok(h.$('.project-transition-v25'));await h.choose('cancel');assert.deepEqual(plain(h.call('projectData')),before);
 }finally{h.close();}
});
after(()=>writeFileSync('assets/validation/project-transitions-v25.json',JSON.stringify({suite:'project-transitions-v25',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,scope:'Actual extracted main handlers, actual editor/gallery/confirmation DOM, real normalization and local storage boundary including quota failure. Renderer boundary doubles; browser acceptance separately required.',sourceSha256:Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]))},null,2)+'\n'));
