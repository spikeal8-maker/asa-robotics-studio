import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import os from 'node:os';
import inspector from 'node:inspector';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';

const dir=path.dirname(fileURLToPath(import.meta.url));
const provenance=JSON.parse(readFileSync(path.join(dir,'provenance.json'),'utf8'));
const modules=['catalog','robot-model','compatibility-v8','custom-parts-v8','layout-settings-v6','field-catalog-v9','program-runtime-v14','program-ui-state-v17','program-source-runtime-v17','drive-model-v17','motor-telemetry-v19','manipulator-v15','manipulator-inputs-v20','line-sensor-v19','physics','field-properties-v10','field-authoring-v18','field-lock-v19'];
const sets={};
for(const variant of ['baseline','current','optimized']){
 const src=path.join(dir,variant,'src'),dependencies=Object.assign({},...await Promise.all(modules.map(name=>import(pathToFileURL(path.join(src,name+'.js'))))));
 if(variant!=='baseline')Object.assign(dependencies,await import(pathToFileURL(path.join(src,'project-saved-state-v25.js'))));
 sets[variant]={dependencies,source:readFileSync(path.join(src,'main.js'),'utf8')};
}
const sha=value=>createHash('sha256').update(value).digest('hex'),plain=value=>JSON.parse(JSON.stringify(value));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function actual(source,name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const body=source.slice(start,end);try{new vm.Script('('+body+')');return body;}catch(error){if(!(error instanceof SyntaxError))throw error;}}throw Error('Cannot extract '+name);}
const textOf=length=>('# Контрольный независимый черновик. Ввод текста.\n\n'.repeat(Math.ceil(length/47))).slice(0,length-8)+'00000000';
function makeHarness(variant,fieldId,length,{instrument=false,measureSizes=false}={}){
 const {source,dependencies}=sets[variant],counts={normalizerCalls:0,normalizerMs:0,dirtyCalls:0,dirtyMs:0,projectDataCalls:0,projectDataMs:0,cloneCalls:0,cloneMs:0,clonedJsonBytes:0,saveIndicatorCalls:0,renderCalls:0};
 const context=vm.createContext({...dependencies,structuredClone:instrument?value=>{const start=performance.now(),result=structuredClone(value);counts.cloneMs+=performance.now()-start;counts.cloneCalls++;if(measureSizes)counts.clonedJsonBytes+=Buffer.byteLength(JSON.stringify(value));return result;}:structuredClone,normalizeCatalogRobot:dependencies.normalizeRobot,window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:dependencies.resetSimulation}},updateHistory:()=>{},updateMetrics:()=>{},updateSaveStatus:()=>{counts.saveIndicatorCalls++;},toast:text=>{throw Error(text);},refreshViews:()=>{counts.renderCalls++;},renderWorkspace:()=>{counts.renderCalls++;},renderToolbar:()=>{counts.renderCalls++;},renderInspector:()=>{counts.renderCalls++;}});
 const names=['normalizeRobot','compactRobot','projectData','mergePatch','historyData','checkpoint','pause','markDirty','protectedFieldResize','changeFieldSetting'];if(variant!=='baseline')names.push('updateProjectDirtyV25');
 vm.runInContext(names.map(name=>actual(source,name)).join('\n')+'\n'+source.slice(source.indexOf('const clone='),source.indexOf('function button(')),context);
 const state=vm.runInContext('state',context),preset=dependencies.createFieldPresetV9(fieldId,{robot:state.robot,seed:1});
 state.field=plain(preset.field);state.objects=plain(preset.objects);state.lines=plain(preset.lines);state.tab='program';state.sim.running=false;state.sim.paused=false;
 const initial=textOf(length),key='mobile:simple:python';state.program=dependencies.normalizeProgramV14({mode:'python',control:'simple',pattern:'empty',textStartMode:'blank',workspace:{version:1,setup:[],loop:[]},codeDrafts:{[key]:{text:initial,generatedFrom:'qa'}}});
 context.fixtureObjects=state.objects;vm.runInContext('baselineObjects=clone(fixtureObjects)',context);delete context.fixtureObjects;if(fieldId==='lab')context.changeFieldSetting('size',5);
 const patches=Array.from({length:64},(_,i)=>({program:{codeDrafts:{[key]:{text:initial.slice(0,-8)+(i+1).toString().padStart(8,'0'),generatedFrom:'qa'}}}}));
 const restore={program:{codeDrafts:{[key]:{text:initial,generatedFrom:'qa'}}}};
 if(instrument){
  const normalizer=context.normalizeProgramUiV17;context.normalizeProgramUiV17=(...args)=>{const start=performance.now();try{return normalizer(...args);}finally{counts.normalizerCalls++;counts.normalizerMs+=performance.now()-start;}};
  const snapshot=context.projectData;context.projectData=(...args)=>{const start=performance.now();try{return snapshot(...args);}finally{counts.projectDataCalls++;counts.projectDataMs+=performance.now()-start;}};
  if(variant!=='baseline'){const dirty=context.updateProjectDirtyV25;context.updateProjectDirtyV25=(...args)=>{const start=performance.now();try{return dirty(...args);}finally{counts.dirtyCalls++;counts.dirtyMs+=performance.now()-start;}};}
 }
 if(variant!=='baseline')vm.runInContext('savedProjectGuardV25=createSavedProjectGuardV25({snapshot:projectData,flush:()=>true,save:()=>true,choose:()=>{throw Error("No transition in input benchmark")}})',context);
 const scene={field:state.field,objects:state.objects,lines:state.lines},sceneHash=sha(JSON.stringify(scene));
 for(const name of Object.keys(counts))counts[name]=0;
 return{context,state,counts,patches,restore,input:i=>context.mergePatch(patches[i%patches.length]),sceneHash,scene,initial,metadata:{fieldId,presetNativeSize:[preset.field.width,preset.field.depth],preparation:fieldId==='lab'?'Actual main changeFieldSetting("size",5) before sampling; native lab preset is2.4x2.4':'Unchanged native preset',width:state.field.width,depth:state.field.depth,objects:state.objects.length,lines:state.lines.length,points:state.lines.reduce((n,line)=>n+(line.points?.length||0),0),sceneJsonBytes:Buffer.byteLength(JSON.stringify(scene)),textUtf16Units:initial.length,textUtf8Bytes:Buffer.byteLength(initial)},verify(){assert.equal(sha(JSON.stringify(scene)),sceneHash);assert.equal(counts.renderCalls,0);context.mergePatch(restore);assert.equal(state.program.codeDrafts[key].text,initial);if(variant!=='baseline')assert.equal(vm.runInContext('dirty',context),false,'return to durable source must clear dirty');}};
}

export {makeHarness,sets,actual,plain,sha,dir};
