import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Executes the current main functions with real project/robot/source modules.
// Only UI notifications/render boundaries are observed rather than rendered.
const modules=['catalog','robot-model','compatibility-v8','custom-parts-v8','layout-settings-v6','field-catalog-v9','program-runtime-v14','program-ui-state-v17','program-source-runtime-v17','drive-model-v17','motor-telemetry-v19','manipulator-v15','manipulator-inputs-v20','line-sensor-v19','physics','field-properties-v10','field-authoring-v18','field-lock-v19','project-saved-state-v25'];
const dependencies=Object.assign({},...await Promise.all(modules.map(name=>import('../src/'+name+'.js'))));
const mainSource=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const sourceFiles=['src/main.js',...modules.map(name=>'src/'+name+'.js'),'src/field-manager-ui-v12.js','qa/project-dirty-harness-v25.mjs','qa/project-dirty-performance-v25.test.mjs'];
const sha=value=>createHash('sha256').update(value).digest('hex');
const plain=value=>JSON.parse(JSON.stringify(value));
function actual(source,name){
 const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
  const body=source.slice(start,end);
  try{new vm.Script('('+body+')');return body;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 throw Error('Cannot extract '+name);
}
const textOf=length=>('# Контрольный независимый черновик. Ввод текста.\n\n'.repeat(Math.ceil(length/47))).slice(0,length-8)+'00000000';
function makeDirtyHarness(fieldId,length,{instrument=false}={}){
 const counts={normalizerCalls:0,projectDataCalls:0,cloneCalls:0,saveIndicatorCalls:0,renderCalls:0};
 const context=vm.createContext({...dependencies,
  structuredClone:instrument?value=>{counts.cloneCalls++;return structuredClone(value);}:structuredClone,
  normalizeCatalogRobot:dependencies.normalizeRobot,
  window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:dependencies.resetSimulation}},
  updateHistory:()=>{},updateMetrics:()=>{},updateSaveStatus:()=>{counts.saveIndicatorCalls++;},
  toast:text=>{throw Error(text);},
  ...Object.fromEntries(['refreshViews','renderWorkspace','renderToolbar','renderInspector'].map(name=>[name,()=>{counts.renderCalls++;}]))
 });
 const names=['normalizeRobot','compactRobot','projectData','mergePatch','historyData','checkpoint','pause','markDirty','protectedFieldResize','changeFieldSetting','updateProjectDirtyV25'];
 vm.runInContext(names.map(name=>actual(mainSource,name)).join('\n')+'\n'+mainSource.slice(mainSource.indexOf('const clone='),mainSource.indexOf('function button(')),context);
 const state=vm.runInContext('state',context),preset=dependencies.createFieldPresetV9(fieldId,{robot:state.robot,seed:1});
 state.field=plain(preset.field);state.objects=plain(preset.objects);state.lines=plain(preset.lines);state.tab='program';state.sim.running=false;state.sim.paused=false;
 const initial=textOf(length),key='mobile:simple:python';
 state.program=dependencies.normalizeProgramV14({mode:'python',control:'simple',pattern:'empty',textStartMode:'blank',workspace:{version:1,setup:[],loop:[]},codeDrafts:{[key]:{text:initial,generatedFrom:'qa'}}});
 context.fixtureObjects=state.objects;vm.runInContext('baselineObjects=clone(fixtureObjects)',context);delete context.fixtureObjects;
 // The native lab preset is 2.4m; use the actual authoring action for 5x5m.
 if(fieldId==='lab')context.changeFieldSetting('size',5);
 const patches=Array.from({length:64},(_,i)=>({program:{codeDrafts:{[key]:{text:initial.slice(0,-8)+(i+1).toString().padStart(8,'0'),generatedFrom:'qa'}}}}));
 const restore={program:{codeDrafts:{[key]:{text:initial,generatedFrom:'qa'}}}};
 if(instrument){
  const normalizer=context.normalizeProgramUiV17;
  context.normalizeProgramUiV17=(...args)=>{counts.normalizerCalls++;return normalizer(...args);};
  const snapshot=context.projectData;
  context.projectData=(...args)=>{counts.projectDataCalls++;return snapshot(...args);};
 }
 vm.runInContext('savedProjectGuardV25=createSavedProjectGuardV25({snapshot:projectData,flush:()=>true,save:()=>true,choose:()=>{throw Error("No transition in input harness")}})',context);
 const scene=()=>({field:state.field,objects:state.objects,lines:state.lines}),sceneHash=sha(JSON.stringify(scene()));
 for(const name of Object.keys(counts))counts[name]=0;
 return{context,state,counts,patches,restore,input:i=>context.mergePatch(patches[i%patches.length]),verify(){
  assert.equal(sha(JSON.stringify(scene())),sceneHash,'program input must preserve the authored scene');assert.equal(counts.renderCalls,0);
  context.mergePatch(restore);assert.equal(state.program.codeDrafts[key].text,initial);assert.equal(vm.runInContext('dirty',context),false,'return to durable source must clear dirty');
 }};
}
export {makeDirtyHarness,dependencies,mainSource,sourceFiles,actual,plain,sha};
