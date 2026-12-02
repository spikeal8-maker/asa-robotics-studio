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
const quantile=(values,q)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.ceil(sorted.length*q)-1]??0;};
const summarize=values=>({samples:values.length,p50Ms:quantile(values,.5),p95Ms:quantile(values,.95),p99Ms:quantile(values,.99),meanMs:values.reduce((a,b)=>a+b,0)/values.length,maxMs:Math.max(...values)});
const scenarios=[];
for(const field of ['empty','lab','campus-v24'])for(const length of [1024,100000]){
 const a=makeHarness('baseline',field,length),b=makeHarness('current',field,length),c=makeHarness('optimized',field,length);assert.equal(a.sceneHash,b.sceneHash,'scenes must be exactly comparable: '+field);assert.equal(b.sceneHash,c.sceneHash,'optimized scene must be unchanged');
 scenarios.push({field,length,baseline:a,current:b,optimized:c,metadata:a.metadata,sceneSha256:a.sceneHash,timings:{baseline:[],current:[],optimized:[]},blocks:{baseline:[],current:[],optimized:[]}});
}
const warmup=100,blocks=5,samplesPerBlock=200;
for(const scenario of scenarios)for(const variant of ['baseline','current','optimized'])for(let i=0;i<warmup;i++)scenario[variant].input(i);
for(let round=0;round<blocks;round++){
 for(const scenario of round%2?[...scenarios].reverse():scenarios){
  for(const variant of round%2?['optimized','current','baseline']:['baseline','current','optimized']){
   const h=scenario[variant];global.gc?.();await tick();const cpu=process.cpuUsage(),wall=performance.now();
   for(let i=0;i<samplesPerBlock;i++){const start=performance.now();h.input(i);scenario.timings[variant].push(performance.now()-start);}
   const usage=process.cpuUsage(cpu);scenario.blocks[variant].push({round,wallMs:performance.now()-wall,cpuUserMs:usage.user/1000,cpuSystemMs:usage.system/1000,events:samplesPerBlock});
  }
 }
 console.log('Timing round '+(round+1)+'/'+blocks);
}
const session=new inspector.Session();session.connect();const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(error,result)=>error?reject(error):resolve(result)));
await post('HeapProfiler.enable');
const allocationSamples=600,samplingInterval=32768,rows=[];
for(const scenario of scenarios){
 for(const variant of ['baseline','current','optimized']){
  const h=scenario[variant];global.gc?.();await tick();const heapBefore=process.memoryUsage().heapUsed;
  await post('HeapProfiler.startSampling',{samplingInterval,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
  for(let i=0;i<allocationSamples;i++)h.input(i);
  const heapBeforeStop=process.memoryUsage().heapUsed,{profile}=await post('HeapProfiler.stopSampling');global.gc?.();await tick();const heapAfterGc=process.memoryUsage().heapUsed;
  const sampledBytes=(profile.samples||[]).reduce((sum,sample)=>sum+sample.size,0),functions=[];
  const visit=node=>{if(node.selfSize>0)functions.push({function:node.callFrame.functionName||'(anonymous)',url:node.callFrame.url?node.callFrame.url.replace(pathToFileURL(dir).href+'/',''):null,line:node.callFrame.lineNumber+1,sampledBytes:node.selfSize});for(const child of node.children||[])visit(child);};visit(profile.head);functions.sort((a,b)=>b.sampledBytes-a.sampledBytes);
  const diagnostic=makeHarness(variant,scenario.field,scenario.length,{instrument:true});for(let i=0;i<50;i++)diagnostic.input(i);const attribution=plain(diagnostic.counts);diagnostic.verify();const volume=makeHarness(variant,scenario.field,scenario.length,{instrument:true,measureSizes:true});volume.input(0);const copyVolume={events:1,clonedJsonBytes:volume.counts.clonedJsonBytes,cloneCalls:volume.counts.cloneCalls};volume.verify();
  rows.push({variant,...scenario.metadata,sceneSha256:scenario.sceneSha256,timing:summarize(scenario.timings[variant]),timingBlocks:scenario.blocks[variant],allocation:{events:allocationSamples,samplingInterval,samples:profile.samples?.length||0,sampledBytes,sampledBytesPerInput:sampledBytes/allocationSamples,heapBeforeBytes:heapBefore,heapBeforeStopBytes:heapBeforeStop,heapAfterGcBytes:heapAfterGc,netRetainedHeapDeltaBytes:heapAfterGc-heapBefore,topAllocationSites:functions.slice(0,12)},diagnostic:{events:50,...attribution},copyVolume});
  h.verify();
 }
 console.log('Allocation + attribution '+scenario.field+'/'+scenario.length);
}
session.disconnect();
const readIf=file=>existsSync(file)?readFileSync(file,'utf8').trim():null;
const environment={node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch,cpuModel:os.cpus()[0]?.model,logicalCpuCount:os.cpus().length,osRelease:os.release(),memoryGiB:os.totalmem()/2**30,cgroupCpuMax:readIf('/sys/fs/cgroup/cpu.max'),cgroupMemoryMax:readIf('/sys/fs/cgroup/memory.max'),renderer:'none; host handler microbenchmark',viewport:null,dpr:null};
const files=Object.fromEntries(['baseline','current','optimized'].map(variant=>[variant,Object.fromEntries(['main.js',...modules.map(x=>x+'.js'),...(variant!=='baseline'?['project-saved-state-v25.js']:[])].map(name=>['src/'+name,sha(readFileSync(path.join(dir,variant,'src',name)))]))]));
const report={suite:'s6-code-cost',capturedAt:new Date().toISOString(),environment,baselineCommit:provenance.baselineCommit,currentCheckoutHead:provenance.currentCheckoutHead,currentBinding:'Exact isolated working-source snapshot; parent will bind this SHA set to its checkpoint',methodology:{scope:'Actual extracted main mergePatch codeDraft fast path. Real version-matched normalizers and source/block resets; current actual projectData/compactRobot/updateProjectDirty/createSavedProjectGuard. Simulation idle. No rendering, DOM editor layout, highlighting, canvas, RAF, browser paint or sensor work is included.',input:'One active mobile/simple/Python draft. Preallocated fixed-size synthetic Cyrillic source strings, final 8 characters edited; patch construction excluded. Short 1024 and long100000 UTF16 code units. No compilation or external fonts.',timing:{warmup,blocks,samplesPerBlock,totalSamplesPerRow:blocks*samplesPerBlock,clock:'performance.now wall time per host callback; block process CPU separately recorded',order:'Scene and version order reversed on alternating rounds; explicit GC only before each block, outside samples. Ordinary GC may occur inside samples.'},allocation:{events:allocationSamples,samplingInterval,method:'V8 HeapProfiler sampling in a separate pass, with minor/major-collected allocations retained in the sample. sampledBytes/input is an estimate, not exact allocated bytes. Net retained heap is noisy and does not establish a leak.'},attribution:'Separate 50-input run with wrappers calling exact real functions; nested time is inclusive. A separate single-input pass estimates copied content by JSON size, not physical heap bytes; that JSON sizing is excluded from attribution timing. Diagnostic counters are excluded from timing/allocation runs.',limits:'Shared managed cloud CPU; no hard real-time guarantee, hardware GPU or browser response claim. Baseline S1 host fast path has no host normalizeProgramUi call; current validation is kept and timed. The5x5 condition uses native lab content expanded through actual changeFieldSetting(size,5); the source catalogue lab itself is2.4x2.4. All paths use the same scene blobs and sources are isolated against concurrent root edits.'},rows,sourceSha256:files,harnessSha256:sha(readFileSync(fileURLToPath(import.meta.url)))};
writeFileSync(path.join(dir,'comparison-raw.json'),JSON.stringify(scenarios.map(s=>({field:s.field,length:s.length,sceneSha256:s.sceneSha256,timings:s.timings})),null,2)+'\n');
writeFileSync(path.join(dir,'comparison-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(rows.map(r=>({variant:r.variant,field:r.fieldId,units:r.textUtf16Units,p50Ms:r.timing.p50Ms,p95Ms:r.timing.p95Ms,sampledKiBPerInput:r.allocation.sampledBytesPerInput/1024,copyKiBPerInput:r.copyVolume.clonedJsonBytes/1024,dirtyMsPerInput:r.diagnostic.dirtyMs/r.diagnostic.events})),null,2));
