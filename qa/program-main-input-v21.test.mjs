import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {installManipulatorInputsV20,manipulatorInputSnapshotV20,programKeyIndexV20,programSensorCapabilitiesV20} from '../src/manipulator-inputs-v20.js';
import {installProjectSaveShortcutV17} from '../src/project-shortcuts-v17.js';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts,getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {createFieldPresetV9,makeFieldObject,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {normalizeProgramV14,resetProgramV14,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {createManipulatorConfig} from '../src/manipulator-v15.js';
import {resetSimulation,invalidateSimulation} from '../src/physics.js';
import {LESSON_FIELDS_V22} from '../src/lesson-fields-v22.js';
import {programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {campusLessonDefinitionV24,CAMPUS_STARTS_V24} from '../src/lesson-campus-v24.js';
import {prepareSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCodeKeyV17,programSourceFingerprintV17} from '../src/program-ui-state-v17.js';

const source=readFileSync('src/main.js','utf8'),checks=[],failures=[],measurements={};
const files=['src/studio-settings-v26.js','src/ui-kit.js','src/main.js','src/manipulator-inputs-v20.js','src/project-shortcuts-v17.js','src/layout-settings-v6.js','src/robot-model.js','src/field-catalog-v9.js','src/course-lab-v21.js','src/lesson-fields-v22.js','src/program-examples-v21.js','src/program-example-details-v25.js','src/program-source-actions-v25.js','src/program-runtime-v14.js','src/lesson-campus-v24.js','src/program-lessons-v24.js','qa/main-dependencies-v17.mjs','qa/program-main-input-v21.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex'),sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)]));
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
function harness(){
  const dom=new JSDOM('<div id="modal-root"></div><main tabindex="0"></main><textarea></textarea>',{pretendToBeVisual:true}),document=dom.window.document,target=document.querySelector('main');
  const state={sim:{running:true},tab:'field',robot:{inputs:{keyboard:true,pointer:true}},selected:null},calls=[];
  const inputs=installManipulatorInputsV20({target,getState:()=>state,toField:()=>({x:0,z:0})});
  const context=vm.createContext({...MAIN_DEPENDENCIES_V17,document,state,views:[{inputs,active:true}],programSensorCapabilitiesV20,$:selector=>document.querySelector(selector),pressed:new Set(),manual:{forward:0,turn:0},...Object.fromEntries(['play','undo','redo','copySelected','pasteSelection','duplicateSelected','deleteSelected'].map(name=>[name,()=>calls.push(name)]))});
  const update=source.split('\n').find(line=>line.startsWith('function updateManual()'));
  const downHandlers=source.split('\n').filter(line=>line.startsWith("document.addEventListener('keydown',"));
  assert.equal(downHandlers.length,1,'one actual top-level keydown registration');const down=downHandlers[0];
  const upLine=source.split('\n').find(line=>line.startsWith("document.addEventListener('keyup',"));
  assert.ok(update&&down&&upLine,'actual global input handlers must be found');
  vm.runInContext(update+'\n'+down+'\n'+upLine.slice(0,upLine.indexOf('});')+3),context);
  const removeSave=installProjectSaveShortcutV17(document,()=>calls.push('saveProject'));
  function key(type,code,key,modifiers={},element=target){const event=new dom.window.KeyboardEvent(type,{code,key,bubbles:true,cancelable:true,...modifiers});element.dispatchEvent(event);return event;}
  return{dom,document,target,state,context,calls,key,dispose(){context.studioSettingsV26?.dispose();removeSave();inputs.dispose();dom.window.close();}};
}

function productionFunction(name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'actual '+name);
  for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
  throw Error('Cannot extract '+name);
}
function lifecycleHarness(){
  // Production initial state, migrations, presets and history are evaluated.
  // Only rendering/notifications are boundary doubles; no preset logic is copied.
  const messages=[],context=vm.createContext({...MAIN_DEPENDENCIES_V17,structuredClone,SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,readAssemblySettings,migrateStarterLayoutV8,createFieldPresetV9,makeFieldObject,normalizeFieldObject,normalizeFieldMark,normalizeProgramV14,resetProgramV14,createManipulatorConfig,invalidateSimulation,
    ...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus'].map(name=>[name,()=>{}])),toast:message=>messages.push(message),window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation}}});
  const names=['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','markDirty','validateProject','loadKit','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','applyFieldDocument','loadFieldPreset','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo'];
  const declarations=source.slice(source.indexOf('const clone='),source.indexOf('function button('));
  vm.runInContext(names.map(productionFunction).join('\n')+'\n'+declarations,context);
  return{messages,get state(){return vm.runInContext('state',context);},get history(){return vm.runInContext('history',context);},call:(name,...args)=>context[name](...args)};
}
const plain=value=>JSON.parse(JSON.stringify(value));
const legacyPlacement=()=>({x:.008,y:.025,z:-.08,rotation:.17,deck:'base'});

check('actual page handling ignores modified motion and Space without engaging legacy manual drive',()=>{
  const h=harness();try{
    for(const modifier of ['ctrlKey','altKey','metaKey'])for(const [code,key]of [['ArrowUp','ArrowUp'],['KeyW','w'],['Space',' ']]){
      const event=h.key('keydown',code,key,{[modifier]:true});assert.equal(event.defaultPrevented,false,modifier+' '+code);
      assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);assert.deepEqual(h.calls,[]);
      h.key('keyup',code,key,{[modifier]:true});
    }
  }finally{h.dispose();}
});

check('ordinary program controls still reach inputs while native text editing stays untouched',()=>{
  const h=harness();try{
    for(const [code,key]of [['KeyW','w'],['ArrowUp','ArrowUp'],['Space',' ']]){
      h.key('keydown',code,key);assert.ok(manipulatorInputSnapshotV20(h.state).keys.includes(programKeyIndexV20(code)));assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);assert.deepEqual(h.calls,[]);
      h.key('keyup',code,key);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);
    }
    const area=h.document.querySelector('textarea');area.focus();
    for(const [code,key]of [['KeyW','w'],['ArrowUp','ArrowUp'],['Space',' ']]){const event=h.key('keydown',code,key,{},area);assert.equal(event.defaultPrevented,false);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);}
  }finally{h.dispose();}
});

check('focused disclosure and action controls keep native Space Enter and arrows without triggering scene commands',()=>{
  const h=harness();try{
    for(const enabled of [false,true])for(const running of [false,true]){
      h.state.robot.inputs.keyboard=enabled;h.state.sim.running=running;
      for(const markup of ['<details><summary>Настройки поля</summary></details>','<button>Сохранить поле</button>','<a href="#help">Справка</a>','<div role="button" tabindex="0">Действие</div>','<div role="tab" tabindex="0">Поле</div>']){
        const holder=h.document.createElement('div');holder.innerHTML=markup;h.document.body.append(holder);const element=holder.querySelector('summary,button,a,[role]');element.focus();
        for(const [code,key]of [['Space',' '],['Enter','Enter'],['ArrowUp','ArrowUp']]){const before=h.calls.length,event=h.key('keydown',code,key,{},element);assert.equal(event.defaultPrevented,false);assert.equal(h.calls.length,before);assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);h.key('keyup',code,key,{},element);}
        holder.remove();
      }
    }
  }finally{h.dispose();}
});

check('project shortcuts run actions while keys never directly drive motors without an input module',()=>{
  const h=harness();try{
    for(const modifier of ['ctrlKey','metaKey'])for(const [code,key,action]of [['KeyZ','z','undo'],['KeyC','c','copySelected'],['KeyV','v','pasteSelection'],['KeyD','d','duplicateSelected'],['KeyS','s','saveProject']]){
      const before=h.calls.length,event=h.key('keydown',code,key,{[modifier]:true});assert.equal(event.defaultPrevented,true);assert.deepEqual(h.calls.slice(before),[action]);assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);
    }
    h.state.robot.inputs.keyboard=false;for(const [code,key]of [['ArrowUp','ArrowUp'],['KeyW','w'],['KeyA','a']]){h.key('keydown',code,key);assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);h.key('keyup',code,key);}
    h.state.sim.running=false;const before=h.calls.length;h.key('keydown','Space',' ');assert.deepEqual(h.calls.slice(before),['play']);
  }finally{h.dispose();}
});

check('native settings modal blocks actual global scene shortcuts and closing it restores their behavior',()=>{
  const h=harness();try{
    h.state.sim.running=false;h.state.robot.inputs.keyboard=false;
    h.context.studioSettingsV26=h.context.createStudioSettingsV26({document:h.document});h.context.studioSettingsV26.open({returnFocus:h.target});
    assert.equal(h.context.studioSettingsV26.isOpen,true);assert.ok(h.document.querySelector('.studio-settings-backdrop-v26'));
    for(const [code,key,modifiers] of [['Space',' ',{}],['Delete','Delete',{}],['KeyD','d',{ctrlKey:true}],['KeyZ','z',{ctrlKey:true}]])h.key('keydown',code,key,modifiers);
    assert.deepEqual(h.calls,[]);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);
    h.context.studioSettingsV26.close();assert.equal(h.document.querySelector('.studio-settings-backdrop-v26'),null);h.key('keydown','Space',' ');assert.deepEqual(h.calls,['play']);
  }finally{h.dispose();}
});

check('fresh startup uses terrain AO geometry while importing saved explicit layouts preserves them',()=>{
  const fresh=lifecycleHarness();assert.equal(fresh.state.robot.parts.lineSensor,'lineSensor-tcrt5000-analog');assert.equal(fresh.state.robot.lineSensorCount,2);assert.equal(fresh.state.robot.lineSensorLayout,'terrain');assert.equal(fresh.state.robot.roundLineLayout,'terrain');assert.equal(fresh.state.program.workspace.setup.length,0);assert.equal(fresh.state.program.workspace.loop.length,0);assert.equal(fresh.state.program.textStartMode,'blank');
  for(const chassis of ['chassis-user-platform','chassis-user-platform-wide','chassis-round-160']){
    const h=lifecycleHarness();h.call('loadKit',chassis==='chassis-round-160'?'round':'user');const doc=plain(h.call('projectData'));
    Object.assign(doc.robot,{lineSensorLayout:'front',roundLineLayout:'front',lineSensorCount:3,placements:{lineSensor:legacyPlacement()}});doc.robot.parts.chassis=chassis;doc.robot.parts.lineSensor='lineSensor-qtr';
    const imported=h.call('validateProject',doc);assert.equal(imported.robot.parts.lineSensor,'lineSensor-qtr');assert.equal(imported.robot.lineSensorCount,3);assert.equal(imported.robot.lineSensorLayout,'front');assert.equal(imported.robot.roundLineLayout,'front');assert.deepEqual(plain(imported.robot.placements.lineSensor),legacyPlacement());
  }
});

check('explicit lab selection prepares supported TT and N20 sensors and Undo restores the authored layout',()=>{
  measurements.labPrepared=[];
  for(const chassis of ['chassis-user-platform-wide','chassis-round-160']){
    const h=lifecycleHarness();h.call('loadKit',chassis==='chassis-round-160'?'round':'user');
    Object.assign(h.state.robot,{lineSensorLayout:'front',roundLineLayout:'front',lineSensorCount:3,placements:{lineSensor:legacyPlacement()}});h.state.robot.parts.chassis=chassis;h.state.robot.parts.lineSensor='lineSensor-qtr';h.state.program.control='arduino';
    const before=plain(h.call('compactRobot',h.state.robot));h.call('loadFieldPreset','lab',{confirmed:true,intent:'lesson'});
    assert.equal(h.state.robot.parts.lineSensor,'lineSensor-tcrt5000-analog');assert.equal(h.state.robot.lineSensorCount,2);assert.equal(h.state.robot.lineSensorLayout,'terrain');assert.equal(h.state.robot.roundLineLayout,'terrain');assert.equal(h.state.robot.placements.lineSensor,undefined);assert.equal(h.state.program.control,'simple');assert.equal(h.state.program.speed,chassis==='chassis-round-160'?45:30);assert.ok(h.state.program.workspace.setup.length>0);
    assert.match(h.messages.at(-1),/два аналоговых датчика/);assert.equal(h.history.at(-1).robot.parts.lineSensor,'lineSensor-qtr');
    measurements.labPrepared.push({chassis,speed:h.state.program.speed,lineSensor:h.state.robot.parts.lineSensor,count:h.state.robot.lineSensorCount,terrain:true,explicitPlacementRemoved:true});
    h.call('undo');assert.equal(h.state.robot.parts.lineSensor,before.parts.lineSensor);assert.equal(h.state.robot.lineSensorCount,before.lineSensorCount);assert.equal(h.state.robot.lineSensorLayout,before.lineSensorLayout);assert.equal(h.state.robot.roundLineLayout,before.roundLineLayout);assert.deepEqual(plain(h.state.robot.placements.lineSensor),before.placements.lineSensor);
  }
});

check('full lab task refuses an unsupported historical standard assembly without losing its authored scene or layout',()=>{
  const h=lifecycleHarness();h.call('loadKit','user');
  // The legacy plate remains valid saved data. It is not one of the two
  // currently supported standard assemblies, even with its matching top plate.
  Object.assign(h.state.robot.parts,{chassis:'chassis-user-platform',topPlate:'topPlate-user-copy',lineSensor:'lineSensor-qtr'});
  Object.assign(h.state.robot,{lineSensorLayout:'front',roundLineLayout:'front',lineSensorCount:3,placements:{lineSensor:legacyPlacement()}});
  Object.assign(h.state.sim,{running:true,time:7.25,left:.2,right:.3});
  const before=JSON.stringify(h.state),history=JSON.stringify(h.history),authored=JSON.stringify(h.call('projectData'));
  assert.throws(()=>h.call('loadFieldPreset','lab',{confirmed:true,intent:'lesson'}),/Не удалось подготовить сборку.*Сначала выберите основание стандартной сборки/);
  assert.equal(JSON.stringify(h.state),before);assert.equal(JSON.stringify(h.history),history);assert.equal(JSON.stringify(h.call('projectData')),authored);
  const reopened=h.call('validateProject',JSON.parse(authored));assert.equal(reopened.robot.parts.chassis,'chassis-user-platform');assert.equal(reopened.robot.parts.topPlate,'topPlate-user-copy');assert.deepEqual(plain(reopened.robot.placements.lineSensor),legacyPlacement());
});

check('lab selection preserves a custom builder layout and placement',()=>{
  const h=lifecycleHarness();h.state.robot.builderMode='custom';h.state.robot.lineSensorLayout='front';h.state.robot.roundLineLayout='wide';h.state.robot.placements={lineSensor:legacyPlacement()};
  h.call('loadFieldPreset','lab',{confirmed:true,intent:'lesson'});assert.equal(h.state.robot.builderMode,'custom');assert.equal(h.state.robot.lineSensorLayout,'front');assert.equal(h.state.robot.roundLineLayout,'wide');assert.deepEqual(plain(h.state.robot.placements.lineSensor),legacyPlacement());
});

function authoredLessonScene(h,kit){
  h.call('loadKit',kit);
  const snapshot=plain(h.call('historyData'));
  Object.assign(snapshot.field,{preset:'empty',width:2,depth:1.6,color:'#ddeedd',start:{x:-.12,z:.42,yaw:.2},courseNote:'Авторская сцена до выбора урока'});
  snapshot.objects=[normalizeFieldObject({variantId:'foam-50',x:.42,y:0,z:.18,rotation:.3,color:'#b594d0'},'authored-block',snapshot.field)];
  snapshot.authoringObjects=plain(snapshot.objects);
  snapshot.lines=[normalizeFieldMark({id:'authored-line',points:[[-.6,-.4],[.25,-.25]],width:.018,color:'#4479cb'},'authored-line',snapshot.field)];
  snapshot.robot.parts.sensor=null;snapshot.robot.placements.lineSensor=legacyPlacement();
  snapshot.robot.driveModel={mode:'realistic',mismatchPercent:4.8,responseMs:92,deadzonePercent:8,voltage:7.2};
  snapshot.circuit.sensorConnected=false;
  snapshot.robotPose={x:.22,y:0,z:.18,yaw:.4,pitch:0,roll:0};
  snapshot.program=normalizeProgramV14({mode:'cpp',control:'arduino',pattern:'empty',textStartMode:'blank',workspace:{version:1,setup:[{id:'authored-wait',type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:{type:'asa_number',fields:{VALUE:.125}}},body:[],elseBody:[]}],loop:[]},codeDrafts:{'mobile:arduino:cpp':{text:'void setup() { delay(125); }\nvoid loop() {}',generatedFrom:''}}});
  h.call('restoreSnapshot',snapshot);
}

for(const kit of ['user','round'])for(const {id} of LESSON_FIELDS_V22)check(`actual ${kit} loadFieldPreset ${id} prepares its graph, preserves drivetrain and undoes the entire authored scene`,()=>{
  const h=lifecycleHarness();authoredLessonScene(h,kit);
  const before=plain(h.call('projectData')),beforePose=plain(h.call('historyData').robotPose),expected=createFieldPresetV9(id);
  h.call('loadFieldPreset',id,{confirmed:true,intent:'lesson'});
  assert.equal(h.state.field.preset,id);assert.equal(h.state.program.exampleId,id);assert.equal(h.state.program.control,'simple');assert.equal(h.state.program.mode,'blocks');assert.equal(h.state.program.pattern,'empty');
  for(const [key,value] of Object.entries(expected.field))assert.deepEqual(plain(h.state.field[key]),plain(value),'field '+key);
  assert.deepEqual(plain(h.call('projectData').objects),plain(expected.objects.map(object=>normalizeFieldObject(object,object.id,h.state.field))));
  assert.deepEqual(plain(h.state.lines),plain(expected.lines));
  assert.deepEqual(plain(h.state.program.workspace),plain(normalizeProgramV14({control:'simple',workspace:programExampleWorkspaceV21(id,{robot:h.state.robot,control:'simple'})}).workspace));
  assert.ok(h.state.program.workspace.setup.length>0);assert.equal(h.state.program.workspace.loop.length,0);
  assert.equal(h.state.robot.parts.sensor,id==='lesson-distance'?'sensor-hcsr04':null);assert.equal(h.state.circuit.sensorConnected,true);
  for(const [slot,part] of Object.entries(before.robot.parts))if(slot!=='sensor')assert.equal(h.state.robot.parts[slot],part,'preserved '+slot);
  assert.deepEqual(plain(h.state.robot.placements),before.robot.placements);assert.deepEqual(plain(h.state.robot.driveModel),before.robot.driveModel);
  assert.deepEqual(plain(h.state.program.codeDrafts),before.program.codeDrafts);assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);
  assert.deepEqual(plain(h.state.field.start),{x:expected.field.start.x,z:expected.field.start.z,yaw:expected.field.start.yaw});
  measurements.lessonsPrepared||=[];measurements.lessonsPrepared.push({kit,id,chassis:h.state.robot.parts.chassis,mode:h.state.program.mode,control:h.state.program.control,rangeSensor:h.state.robot.parts.sensor,graphMatches:true,drivetrainPreserved:true});
  h.call('undo');assert.deepEqual(plain(h.call('projectData')),before);assert.deepEqual(plain(h.call('historyData').robotPose),beforePose);
  measurements.lessonsPrepared.at(-1).authoredSceneRestored=true;
});

check('actual distance lesson selection keeps an already installed range sensor on both assemblies',()=>{
  for(const kit of ['user','round']){
    const h=lifecycleHarness();h.call('loadKit',kit);h.state.robot.parts.sensor='sensor-ping3';
    h.call('loadFieldPreset','lesson-distance',{confirmed:true,intent:'lesson'});assert.equal(h.state.robot.parts.sensor,'sensor-ping3');assert.equal(h.state.circuit.sensorConnected,true);
    assert.deepEqual(plain(h.state.program.workspace),plain(normalizeProgramV14({control:'simple',workspace:programExampleWorkspaceV21('lesson-distance',{robot:h.state.robot,control:'simple'})}).workspace));
  }
});

check('actual loadKit preserves every authored lesson graph and text draft when TT and N20 are exchanged',()=>{
  measurements.lessonKitChanges=[];
  for(const kit of ['user','round'])for(const {id} of LESSON_FIELDS_V22){
    const h=lifecycleHarness();h.call('loadKit',kit);h.call('loadFieldPreset',id,{confirmed:true,intent:'lesson'});
    h.state.program.workspace.setup.unshift({id:'owner-edited-'+id,type:'asa_comment',fields:{TEXT:'Автор изменил этот урок; сохранить без регенерации'},inputs:{},body:[],elseBody:[]});
    h.state.program.codeDrafts['mobile:simple:python']={text:'print("Мой сохранённый черновик")\n',generatedFrom:''};
    const graph=h.state.program.workspace,before=plain(h.state.program),next=kit==='user'?'round':'user';
    h.call('loadKit',next);
    assert.equal(h.state.robot.parts.chassis,kitParts(next).chassis);assert.equal(h.state.program.workspace,graph);assert.deepEqual(plain(h.state.program),before);
    measurements.lessonKitChanges.push({id,from:kit,to:next,graphPreserved:true,textDraftPreserved:true});
  }
});

after(()=>{
  const staleSources=files.filter(file=>sourceSha256[file]!==sha(file));
  writeFileSync('assets/validation/program-main-input-v21.json',JSON.stringify({revision:21,suite:'program-main-input-v21',passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256,staleSources,actualMainEventHandlers:true,actualSettingsModalGuard:true,actualMainPresetMigrationAndUndo:true,actualDomKeyboardEvents:true,actualPairedLessonLoading:true,scope:'Global application keyboard routing, fresh defaults, saved-project layout preservation, explicit guided lab and five paired lesson selections on TT/N20, authored-scene Undo, drivetrain preservation and unchanged owner graphs/drafts on assembly switches; no browser painting or physical-device claim.'},null,2)+'\n');
  assert.deepEqual(staleSources,[],'Source changed during the main-input regression run');
});

for(const kit of ['user','round'])for(const mode of ['blocks','cpp','python'])check(`actual ${kit} campus selection prepares field, start and editable ${mode}, then Undo restores the whole project`,()=>{
 for(const id of ['v24-forward-time','v24-straight-sync','v24-line-p','v24-range-stop']){
  const h=lifecycleHarness();authoredLessonScene(h,kit);const before=plain(h.call('projectData'));
  h.call('loadFieldPreset',id,{confirmed:true,intent:'lesson',mode});const definition=campusLessonDefinitionV24(id);
  assert.equal(h.state.field.preset,'campus-v24');assert.equal(h.state.field.width,10);assert.equal(h.state.program.exampleId,id);assert.equal(h.state.program.mode,mode);assert.equal(h.state.program.control,'simple');
  assert.equal(h.state.robot.driveModel.mismatchPercent,0);assert.equal(h.state.sim.running,false);assert.deepEqual(plain(h.state.field.start),CAMPUS_STARTS_V24[definition.station]);
  const example=normalizeProgramV14({...h.state.program,control:'simple',workspace:programExampleWorkspaceV21(id,{robot:h.state.robot,control:'simple'})});
  if(mode==='blocks')assert.deepEqual(plain(h.state.program.workspace),plain(example.workspace));
  else{assert.deepEqual(plain(h.state.program.workspace),before.program.workspaces.simple||{version:1,setup:[],loop:[]});assert.deepEqual(plain(h.state.program.workspaces.arduino),before.program.workspace);const compilation=prepareSourceProgramV17(h.state);assert.equal(compilation.ok,true,compilation.error);assert.ok(compilation.source.length>100);const draft=h.state.program.codeDrafts[programCodeKeyV17(h.state.program,h.state.robot)];assert.equal(draft.generatedFrom,programSourceFingerprintV17(generateProgramCodeV14(example,h.state.robot,mode)));assert.equal(draft.text,generateProgramCodeV14(example,h.state.robot,mode,{runtimeOnly:true}));}
  h.call('undo');assert.deepEqual(plain(h.call('projectData')),before);
 }
});
check('both new arm tables create the requested family and switching back to the campus restores wheel operation',()=>{
 const h=lifecycleHarness();for(const kind of ['articulated','parallel']){
  h.call('loadFieldPreset','campus-arm-'+kind+'-v24',{confirmed:true,intent:'lesson',mode:'python'});assert.equal(h.state.robot.manipulator.kind,kind);assert.equal(h.state.field.shape,'circle');assert.equal(h.state.program.mode,'python');assert.equal(prepareSourceProgramV17(h.state).ok,true);
 }
 h.call('loadFieldPreset','campus-v24',{confirmed:true,intent:'lesson',mode:'cpp'});assert.equal(h.state.robot.manipulator,null);assert.equal(h.state.field.width,10);assert.equal(prepareSourceProgramV17(h.state).ok,true);
});
