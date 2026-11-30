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
import {createFieldPresetV9,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {normalizeProgramV14,resetProgramV14} from '../src/program-runtime-v14.js';
import {createManipulatorConfig} from '../src/manipulator-v15.js';
import {resetSimulation,invalidateSimulation} from '../src/physics.js';

const source=readFileSync('src/main.js','utf8'),checks=[],failures=[],measurements={};
const files=['src/main.js','src/manipulator-inputs-v20.js','src/project-shortcuts-v17.js','src/layout-settings-v6.js','src/robot-model.js','src/field-catalog-v9.js','src/course-lab-v21.js','qa/main-dependencies-v17.mjs','qa/program-main-input-v21.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex'),sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)]));
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
function harness(){
  const dom=new JSDOM('<div id="modal-root"></div><main tabindex="0"></main><textarea></textarea>',{pretendToBeVisual:true}),document=dom.window.document,target=document.querySelector('main');
  const state={sim:{running:true},tab:'field',robot:{inputs:{keyboard:true,pointer:true}},selected:null},calls=[];
  const inputs=installManipulatorInputsV20({target,getState:()=>state,toField:()=>({x:0,z:0})});
  const context=vm.createContext({document,state,views:[{inputs,active:true}],programSensorCapabilitiesV20,$:selector=>document.querySelector(selector),pressed:new Set(),manual:{forward:0,turn:0},...Object.fromEntries(['play','undo','redo','copySelected','pasteSelection','duplicateSelected','deleteSelected'].map(name=>[name,()=>calls.push(name)]))});
  const update=source.split('\n').find(line=>line.startsWith('function updateManual()'));
  const down=source.split('\n').find(line=>line.startsWith("document.addEventListener('keydown',e=>{if(e.target.closest('.program-editor-v15"));
  const upLine=source.split('\n').find(line=>line.startsWith("document.addEventListener('keyup',"));
  assert.ok(update&&down&&upLine,'actual global input handlers must be found');
  vm.runInContext(update+'\n'+down+'\n'+upLine.slice(0,upLine.indexOf('});')+3),context);
  const removeSave=installProjectSaveShortcutV17(document,()=>calls.push('saveProject'));
  function key(type,code,key,modifiers={},element=target){const event=new dom.window.KeyboardEvent(type,{code,key,bubbles:true,cancelable:true,...modifiers});element.dispatchEvent(event);return event;}
  return{dom,document,target,state,context,calls,key,dispose(){removeSave();inputs.dispose();dom.window.close();}};
}

function productionFunction(name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'actual '+name);
  for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
  throw Error('Cannot extract '+name);
}
function lifecycleHarness(){
  // Production initial state, migrations, presets and history are evaluated.
  // Only rendering/notifications are boundary doubles; no preset logic is copied.
  const messages=[],context=vm.createContext({...MAIN_DEPENDENCIES_V17,structuredClone,SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,readAssemblySettings,migrateStarterLayoutV8,createFieldPresetV9,normalizeFieldObject,normalizeFieldMark,normalizeProgramV14,resetProgramV14,createManipulatorConfig,invalidateSimulation,
    ...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus'].map(name=>[name,()=>{}])),toast:message=>messages.push(message),window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation}}});
  const names=['normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','markDirty','validateProject','loadKit','loadFieldPreset','restoreSnapshot','undo'];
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

check('explicit project shortcuts and unmodified legacy controls retain their assigned actions',()=>{
  const h=harness();try{
    for(const modifier of ['ctrlKey','metaKey'])for(const [code,key,action]of [['KeyZ','z','undo'],['KeyC','c','copySelected'],['KeyV','v','pasteSelection'],['KeyD','d','duplicateSelected'],['KeyS','s','saveProject']]){
      const before=h.calls.length,event=h.key('keydown',code,key,{[modifier]:true});assert.equal(event.defaultPrevented,true);assert.deepEqual(h.calls.slice(before),[action]);assert.equal(h.context.manual.forward,0);assert.equal(h.context.manual.turn,0);
    }
    h.state.robot.inputs.keyboard=false;h.key('keydown','ArrowUp','ArrowUp');assert.equal(h.context.manual.forward,1);h.key('keyup','ArrowUp','ArrowUp');assert.equal(h.context.manual.forward,0);
    h.state.sim.running=false;const before=h.calls.length;h.key('keydown','Space',' ');assert.deepEqual(h.calls.slice(before),['play']);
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
  for(const chassis of ['chassis-user-platform','chassis-user-platform-wide','chassis-round-160']){
    const h=lifecycleHarness();h.call('loadKit',chassis==='chassis-round-160'?'round':'user');
    Object.assign(h.state.robot,{lineSensorLayout:'front',roundLineLayout:'front',lineSensorCount:3,placements:{lineSensor:legacyPlacement()}});h.state.robot.parts.chassis=chassis;h.state.robot.parts.lineSensor='lineSensor-qtr';h.state.program.control='arduino';
    const before=plain(h.call('compactRobot',h.state.robot));h.call('loadFieldPreset','lab',{confirmed:true});
    assert.equal(h.state.robot.parts.lineSensor,'lineSensor-tcrt5000-analog');assert.equal(h.state.robot.lineSensorCount,2);assert.equal(h.state.robot.lineSensorLayout,'terrain');assert.equal(h.state.robot.roundLineLayout,'terrain');assert.equal(h.state.robot.placements.lineSensor,undefined);assert.equal(h.state.program.control,'simple');assert.equal(h.state.program.speed,chassis==='chassis-round-160'?45:30);assert.ok(h.state.program.workspace.setup.length>0);
    assert.match(h.messages.at(-1),/два аналоговых датчика/);assert.equal(h.history.at(-1).robot.parts.lineSensor,'lineSensor-qtr');
    measurements.labPrepared.push({chassis,speed:h.state.program.speed,lineSensor:h.state.robot.parts.lineSensor,count:h.state.robot.lineSensorCount,terrain:true,explicitPlacementRemoved:true});
    h.call('undo');assert.equal(h.state.robot.parts.lineSensor,before.parts.lineSensor);assert.equal(h.state.robot.lineSensorCount,before.lineSensorCount);assert.equal(h.state.robot.lineSensorLayout,before.lineSensorLayout);assert.equal(h.state.robot.roundLineLayout,before.roundLineLayout);assert.deepEqual(plain(h.state.robot.placements.lineSensor),before.placements.lineSensor);
  }
});

check('lab selection preserves a custom builder layout and placement',()=>{
  const h=lifecycleHarness();h.state.robot.builderMode='custom';h.state.robot.lineSensorLayout='front';h.state.robot.roundLineLayout='wide';h.state.robot.placements={lineSensor:legacyPlacement()};
  h.call('loadFieldPreset','lab',{confirmed:true});assert.equal(h.state.robot.builderMode,'custom');assert.equal(h.state.robot.lineSensorLayout,'front');assert.equal(h.state.robot.roundLineLayout,'wide');assert.deepEqual(plain(h.state.robot.placements.lineSensor),legacyPlacement());
});

after(()=>{
  const staleSources=files.filter(file=>sourceSha256[file]!==sha(file));
  writeFileSync('assets/validation/program-main-input-v21.json',JSON.stringify({revision:21,suite:'program-main-input-v21',passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256,staleSources,actualMainEventHandlers:true,actualMainPresetMigrationAndUndo:true,actualDomKeyboardEvents:true,scope:'Global application keyboard routing, fresh defaults, saved-project layout preservation and explicit guided lab setup with Undo; no browser painting or physical-device claim.'},null,2)+'\n');
  assert.deepEqual(staleSources,[],'Source changed during the main-input regression run');
});
