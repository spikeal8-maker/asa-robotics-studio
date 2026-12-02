import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';

const directory=path.dirname(fileURLToPath(import.meta.url));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const readJSON=file=>JSON.parse(readFileSync(path.join(directory,file),'utf8'));
const manifest=readJSON('source-snapshots.json');
const original=readJSON('initial-preservation.json');
const repository=path.resolve(directory,'../../..');
const sourceFile=label=>name=>path.join(directory,'snapshots',label,name);
const source=(label,name)=>import(pathToFileURL(sourceFile(label)(name)).href);
const observedFiles=new Map();
for(const [label,snapshot] of Object.entries(manifest.snapshots))for(const [name,info] of Object.entries(snapshot.files)){
  const file=sourceFile(label)(name);assert.equal(hash(readFileSync(file)),info.sha256,`Snapshot drift: ${label}/${name}`);observedFiles.set(file,info.sha256);
}
const beforeProtected=Object.fromEntries(Object.keys(original.preserve).map(name=>[name,hash(readFileSync(path.join(repository,name)))]));
assert.deepEqual(beforeProtected,original.preserve,'Known N3/controller files changed before this bounded run');
const [oldHUD,newHUD,legacyHUD,oldScene,newScene,presets,telemetry,domHarness]=await Promise.all([
  source('baseline','src/observation-panels-v23.js'),source('candidate','src/observation-panels-v23.js'),source('baseline','src/observation-preissue7.mjs'),
  source('baseline','src/scene.js'),source('candidate','src/scene.js'),source('candidate','src/robot-presets-v14.js'),
  source('candidate','src/motor-telemetry-v19.js'),source('candidate','qa/dom-harness-v16.mjs'),
]);
const report={schemaVersion:1,startedAt:new Date().toISOString(),sourceSnapshotsSha256:hash(readFileSync(path.join(directory,'source-snapshots.json'))),
  harnessSha256:hash(readFileSync(fileURLToPath(import.meta.url))),environment:{node:process.version,platform:process.platform,arch:process.arch,cpuModel:os.cpus()[0]?.model||null,logicalCpuCount:os.cpus().length,jsdom:JSON.parse(readFileSync(createRequire(import.meta.url).resolve('jsdom/package.json'))).version},
  checks:[],hudMeasurements:[],sceneMeasurements:[],sceneResources:[],limitations:[
    'Node/JSDOM and the existing fake DOM canvas boundary, not a native browser. No layout/paint/GPU timing or hardware claim.',
    'Timing batches are descriptive single-session process observations; source freshness and bounded resources are asserted, speed improvements are not.',
    'HUD telemetry values are deterministic fixtures. No physics or interpreter is stepped here; the earlier real-model long-turn tests remain separate.',
    'Original N3 and final N3 use the same 22-fact state. Legacy-release HUD has fewer facts: its comparison describes extra functionality cost, not equivalent output.',
    'Scene lifecycle fixture omits installed robot parts to bound reconstruction work. Timing fixture retains the full default TT assembly and field. Neither changes product code.',
    'Listeners, scheduled callbacks, observer disconnect and DOM ownership are measurable here. These counts do not prove absence of all heap/GPU resource leaks.',
    'Raw samples are serial, with alternating source order. GC, JIT, cloud scheduling and cross-process load remain uncontrolled.',
  ]};
const elapsedStart=performance.now();
async function check(name,run){const started=performance.now();try{const evidence=await run();report.checks.push({name,passed:true,elapsedMs:performance.now()-started,evidence:evidence??null});}catch(error){report.checks.push({name,passed:false,elapsedMs:performance.now()-started,error:error.stack});console.error(name+': '+error.message);}}
const nearest=(values,p)=>{const a=[...values].sort((a,b)=>a-b);return a[Math.max(0,Math.ceil(p*a.length)-1)]??null;};
const distribution=values=>({n:values.length,min:values.length?Math.min(...values):null,median:nearest(values,.5),p95:nearest(values,.95),max:values.length?Math.max(...values):null,mean:values.length?values.reduce((a,b)=>a+b,0)/values.length:null});

function stateFixture(){
  const robot=presets.robotPresetConfig('user'),state={robot,circuit:{powered:true,sensorConnected:true,lineSensorConnected:true,motorLeft:true,motorRight:true},field:{width:1.2,depth:2.4,start:{x:0,z:0,yaw:0}},objects:[],lines:[],view:{trail:false},selected:null,sim:{x:0,y:0,z:0,yaw:0,running:false,wheelAngleL:0,wheelAngleR:0,distance:.35,lineReflectance:[.1,.8]}};
  telemetry.resetMotorTelemetryV19(robot,state.sim);return state;
}
function changingState(state,index){
  state.sim.distance=.25+(index%19)/100;
  state.sim.lineReflectance=[(index%17)/17,1-(index%13)/13];
  for(const [side,direction] of [['left',1],['right',-1]])Object.assign(state.sim.motorTelemetry[side],{revolutions:direction*index/37,angleDeg:direction*index*360/37,pulses:Math.trunc(direction*index*20/37),rpm:direction*(90+index%9),powerW:.4+(index%11)/20});
}
function hudFixture(api,scenario){
  const dom=new JSDOM('<main></main>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('main'),state=stateFixture();
  if(scenario!=='no-panels')root.innerHTML='<section'+(scenario==='hidden-changing'?' hidden':'')+'>'+api.observationHeaderMarkupV23('robot',0)+'</section>';
  api.updateObservationPanelsV23(root,state);
  return {dom,root,state,api,counter:0,facts:root.querySelectorAll('[data-fact]').length,close:()=>dom.window.close()};
}
function hudBatch(fixture,scenario,updates){
  const start=performance.now(),cpu=process.cpuUsage();
  for(let i=0;i<updates;i++){
    if(scenario.endsWith('changing'))changingState(fixture.state,++fixture.counter);
    fixture.api.updateObservationPanelsV23(fixture.root,fixture.state);
  }
  const elapsedMs=performance.now()-start,used=process.cpuUsage(cpu);
  return {updates,elapsedMs,perUpdateElapsedMs:elapsedMs/updates,processCpuMs:(used.user+used.system)/1000,perUpdateProcessCpuMs:(used.user+used.system)/(1000*updates)};
}

await check('original N3 and final N3 retain exactly the same fact values for the timed fixture',()=>{
  const state=stateFixture();assert.deepEqual(oldHUD.observationSnapshotV23('robot',state),newHUD.observationSnapshotV23('robot',state));
  changingState(state,117);assert.deepEqual(oldHUD.observationSnapshotV23('robot',state),newHUD.observationSnapshotV23('robot',state));
  return {facts:newHUD.observationSnapshotV23('robot',state).length,legacyFacts:legacyHUD.observationSnapshotV23('robot',state).length};
});

await check('HUD paired descriptive batches: steady, changing, hidden-changing and absent summaries',()=>{
  for(const scenario of ['steady','changing','hidden-changing','no-panels']){
    const fixtures={originalN3:hudFixture(oldHUD,scenario),finalN3:hudFixture(newHUD,scenario),legacyRelease:hudFixture(legacyHUD,scenario)},raw=[];
    try{
      for(let warmup=0;warmup<2;warmup++)for(const fixture of Object.values(fixtures))hudBatch(fixture,scenario,60);
      for(let batch=0;batch<9;batch++){
        const order=batch%2?['legacyRelease','finalN3','originalN3']:['originalN3','finalN3','legacyRelease'];
        for(const label of order)raw.push({batch,label,order:order.indexOf(label),...hudBatch(fixtures[label],scenario,60)});
      }
      report.hudMeasurements.push({scenario,updatesPerBatch:60,warmupBatches:2,measurementBatches:9,facts:Object.fromEntries(Object.entries(fixtures).map(([k,f])=>[k,f.facts])),raw,summary:Object.fromEntries(Object.keys(fixtures).map(label=>[label,{perUpdateElapsedMs:distribution(raw.filter(r=>r.label===label).map(r=>r.perUpdateElapsedMs)),perUpdateProcessCpuMs:distribution(raw.filter(r=>r.label===label).map(r=>r.perUpdateProcessCpuMs))}]))});
    }finally{for(const fixture of Object.values(fixtures))fixture.close();}
  }
  return {scenarios:report.hudMeasurements.length,samples:report.hudMeasurements.reduce((n,r)=>n+r.raw.length,0),quantiles:'nearest rank on nine batch means per source/scenario; not individual event latency'};
});

await check('final HUD keeps nodes/focus/scroll; steady calls make no DOM mutation, hidden summaries still receive updates',()=>{
  const f=hudFixture(newHUD,'changing');
  try{
    const summary=f.root.querySelector('[data-preview-summary]'),nodes=[...summary.children],focus=nodes[0];focus.focus();summary.scrollTop=117;
    const observer=new f.dom.window.MutationObserver(()=>{});observer.observe(summary,{subtree:true,attributes:true,childList:true,characterData:true});
    for(let i=0;i<60;i++)newHUD.updateObservationPanelsV23(f.root,f.state);
    assert.equal(observer.takeRecords().length,0,'Steady telemetry must not rewrite the DOM');
    for(let i=1;i<=180;i++){changingState(f.state,i);newHUD.updateObservationPanelsV23(f.root,f.state);assert.deepEqual([...summary.children],nodes);}
    const mutations=observer.takeRecords();assert.equal(mutations.filter(m=>m.type==='childList'&&m.target===summary).length,0);
    assert.equal(f.dom.window.document.activeElement,focus);assert.equal(summary.scrollTop,117);
    f.root.querySelector('section').hidden=true;changingState(f.state,333);newHUD.updateObservationPanelsV23(f.root,f.state);
    assert.equal(summary.querySelector('[data-fact="left-turns"]').textContent,'Л 9 об');observer.disconnect();
    return {facts:nodes.length,steadyCalls:60,changedCalls:180,summaryChildAddsRemoves:0,focusRetained:true,scrollRetained:true,hiddenSummaryStillUpdated:true};
  }finally{f.close();}
});

function listenTracker(win){
  const proto=win.EventTarget.prototype,add=proto.addEventListener,remove=proto.removeEventListener,active=new Map(),types=new Set(['click','keydown','scroll','resize']);
  const capture=options=>typeof options==='boolean'?options:!!options?.capture;
  function bucket(target,type){let targetMap=active.get(target);if(!targetMap)active.set(target,targetMap=new Map());let callbacks=targetMap.get(type);if(!callbacks)targetMap.set(type,callbacks=new Map());return callbacks;}
  proto.addEventListener=function(type,callback,options){const result=Reflect.apply(add,this,arguments);if(types.has(type)&&(this===win||this===win.document)){const callbacks=bucket(this,type);let values=callbacks.get(callback);if(!values)callbacks.set(callback,values=new Set());values.add(capture(options));}return result;};
  proto.removeEventListener=function(type,callback,options){const result=Reflect.apply(remove,this,arguments);active.get(this)?.get(type)?.get(callback)?.delete(capture(options));return result;};
  return {count(){let count=0;for(const target of active.values())for(const callbacks of target.values())for(const captures of callbacks.values())count+=captures.size;return count;},restore(){proto.addEventListener=add;proto.removeEventListener=remove;}};
}
for(const [label,api] of [['originalN3',oldHUD],['finalN3',newHUD]])await check(label+' picker: 40 open/select/dispose cycles restore listeners and remove menus',()=>{
  const dom=new JSDOM('<main></main>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('main'),tracker=listenTracker(dom.window);let callbacks=0,rafCalls=0;
  const raf=dom.window.requestAnimationFrame;dom.window.requestAnimationFrame=function(){rafCalls++;return Reflect.apply(raf,this,arguments);};
  try{
    for(let cycle=0;cycle<40;cycle++){
      root.innerHTML='<section data-preview-kind="robot">'+api.observationHeaderMarkupV23('robot',0)+'</section>';
      const picker=api.createObservationPickerV23(root,{onSelect:(index,kind)=>{assert.equal(index,0);assert.equal(kind,'field');callbacks++;}});
      assert.equal(tracker.count(),4);root.querySelector('[data-preview-picker]').click();assert.equal(dom.window.document.querySelectorAll('[role=menu]').length,1);
      dom.window.document.querySelector('[data-observer-kind=field]').click();assert.equal(callbacks,cycle+1);assert.equal(dom.window.document.querySelector('[role=menu]'),null);
      root.querySelector('[data-preview-picker]').click();picker.dispose();picker.dispose();assert.equal(tracker.count(),0);assert.equal(dom.window.document.querySelector('[role=menu]'),null);
      root.querySelector('[data-preview-picker]').click();assert.equal(dom.window.document.querySelector('[role=menu]'),null);assert.equal(callbacks,cycle+1);
    }
    assert.equal(rafCalls,0);return {cycles:40,activeListeners:4,afterDisposeListeners:0,callbacks,menusAfterDispose:0,rafRequests:0};
  }finally{tracker.restore();dom.window.requestAnimationFrame=raf;dom.window.close();}
});

const eventCount=node=>[...(node?.events?.values()||[])].reduce((n,v)=>n+v.size,0);
function sceneFixture(api,{fullAssembly=false}={}){
  const dom=domHarness.fakeDom(),host=new dom.Node(),created=[],state=stateFixture();host.clientWidth=128;host.clientHeight=96;
  const nativeCreate=dom.doc.createElement;dom.doc.createElement=(...args)=>{const node=nativeCreate(...args);created.push(node);return node;};
  if(!fullAssembly)state.robot.parts={};
  let view;
  try{view=api.createView(host,{kind:'field',mini:true,state});dom.step();}
  catch(error){dom.restore();throw error;}
  const resources=()=>({pendingRaf:dom.frames.size,docListeners:eventCount(dom.doc),windowListeners:eventCount(globalThis.window),hostListeners:eventCount(host),createdNodeListeners:created.reduce((n,node)=>n+eventCount(node),0),activeResizeObservers:dom.resizes.filter(o=>!o.disconnected).length,activeIntersectionObservers:dom.intersections.filter(o=>!o.disconnected).length,attachedChildren:host.children.length});
  return {dom,host,view,state,created,resources,close(){view.dispose();dom.restore();}};
}
function dispatch(node,type){for(const callback of [...(node.events.get(type)||[])])callback({type});}
for(const [label,api] of [['legacyScene',oldScene],['finalScene',newScene]])await check(label+' real view: active, intersection and document hiding suspend drawing and follow pose updates',()=>{
  const f=sceneFixture(api);try{
    f.view.setCamera('follow');f.state.sim.running=true;f.dom.step();assert.equal(f.dom.frames.size,1);
    const observations=[];
    for(const mode of ['setActive','intersection','document']){
      if(mode==='setActive')f.view.setActive(false);
      if(mode==='intersection')f.dom.intersections.at(-1).fn([{isIntersecting:false}]);
      if(mode==='document'){f.dom.doc.hidden=true;dispatch(f.dom.doc,'visibilitychange');}
      assert.equal(f.dom.frames.size,0);const before=f.view.getRenderStats();
      for(let i=0;i<80;i++){f.state.sim.x+=.001;f.state.sim.yaw+=.002;f.view.setState(f.state);f.dom.step();}
      const hidden=f.view.getRenderStats();assert.equal(hidden.frames,before.frames);assert.equal(hidden.poseUpdates,before.poseUpdates);assert.deepEqual(hidden.cameraPosition,before.cameraPosition);assert.equal(f.dom.frames.size,0);
      if(mode==='setActive')f.view.setActive(true);
      if(mode==='intersection')f.dom.intersections.at(-1).fn([{isIntersecting:true}]);
      if(mode==='document'){f.dom.doc.hidden=false;dispatch(f.dom.doc,'visibilitychange');}
      assert.equal(f.dom.frames.size,1);f.dom.step();const after=f.view.getRenderStats();assert.equal(after.frames,before.frames+1);assert.notDeepEqual(after.cameraPosition,before.cameraPosition);assert.equal(f.dom.frames.size,1);
      observations.push({mode,hiddenSetStateCalls:80,hiddenFrames:hidden.frames-before.frames,hiddenPoseUpdates:hidden.poseUpdates-before.poseUpdates,resumedFrames:after.frames-before.frames,pendingAfterResume:f.dom.frames.size});
    }
    report.sceneResources.push({label,visibility:observations,activeResources:f.resources()});return observations;
  }finally{f.close();}
});

for(const [label,api] of [['legacyScene',oldScene],['finalScene',newScene]])await check(label+' real view: 16 repeated create/hide/resume/dispose cycles release owned resources',()=>{
  const cycles=[];
  for(let cycle=0;cycle<16;cycle++){
    const f=sceneFixture(api);try{
      f.view.setCamera(cycle%2?'follow':'top');f.state.sim.running=true;f.view.setState(f.state);f.dom.step();const active=f.resources();
      assert.equal(active.pendingRaf,1);assert.equal(active.activeResizeObservers,1);assert.equal(active.activeIntersectionObservers,1);
      f.view.setActive(false);f.dom.step();assert.equal(f.dom.frames.size,0);f.view.setActive(true);f.dom.step();assert.equal(f.dom.frames.size,1);
      f.view.dispose();f.view.dispose();const disposed=f.resources();assert.deepEqual(disposed,{pendingRaf:0,docListeners:0,windowListeners:0,hostListeners:0,createdNodeListeners:0,activeResizeObservers:0,activeIntersectionObservers:0,attachedChildren:0});
      const before=f.view.getRenderStats().frames;f.dom.step();assert.equal(f.view.getRenderStats().frames,before);assert.equal(f.dom.frames.size,0);
      cycles.push({cycle,active,disposed});
    }finally{f.close();}
  }
  report.sceneResources.push({label,repeatCycles:cycles});return {cycles:cycles.length,allOwnedCountsReturnToZero:true,scope:'Rendered empty fixture with robot parts omitted, real scene/OrbitControls/software renderer lifecycle'};
});

await check('full default TT scene: bounded alternating old/new top and follow elapsed-work samples',()=>{
  // Keep the normal assembly for timing. No physics is run and no product dt or
  // raster quality is changed; only the fake host viewport is 128 x 96, DPR 1.
  for(const camera of ['top','follow']){
    const raw=[];
    for(let batch=0;batch<5;batch++)for(const [label,api] of batch%2?[['finalScene',newScene],['legacyScene',oldScene]]:[['legacyScene',oldScene],['finalScene',newScene]]){
      const f=sceneFixture(api,{fullAssembly:true});
      try{
        f.view.setCamera(camera);f.state.sim.running=true;for(let i=0;i<2;i++){f.state.sim.x=i*.01;f.view.setState(f.state);f.dom.step();}
        const count=f.view.getRenderStats().frames,start=performance.now(),cpu=process.cpuUsage();
        for(let frame=0;frame<4;frame++){Object.assign(f.state.sim,{x:frame*.015,z:frame*.01,yaw:frame*.04});f.view.setState(f.state);f.dom.step();}
        const elapsedMs=performance.now()-start,used=process.cpuUsage(cpu),after=f.view.getRenderStats();assert.equal(after.frames-count,4);
        raw.push({batch,label,frames:4,elapsedMs,perFrameElapsedMs:elapsedMs/4,processCpuMs:(used.user+used.system)/1000,perFrameProcessCpuMs:(used.user+used.system)/4000,renderer:after.renderer,triangles:after.triangles,calls:after.calls});
      }finally{f.close();}
    }
    report.sceneMeasurements.push({camera,hostViewport:{width:128,height:96,dpr:1},assembly:'Full robotPresetConfig(user), no object/line changes; empty 1.2 x 2.4 field',warmupFramesPerCreation:2,raw,summary:Object.fromEntries(['legacyScene','finalScene'].map(label=>[label,{perFrameElapsedMs:distribution(raw.filter(r=>r.label===label).map(r=>r.perFrameElapsedMs)),perFrameProcessCpuMs:distribution(raw.filter(r=>r.label===label).map(r=>r.perFrameProcessCpuMs))}])),qualification:camera==='follow'?'Camera output intentionally differs: new follow tracks heading/elevation. This is measured work for the requested behavior, not identical rendered pixels.':'Same top preset and scripted pose sequence; timings include setState, scene callback and software canvas boundary.'});
  }
  return {scenarios:2,batchesPerSourceScenario:5,timedFrames:80,scope:'Inclusive synchronous work, process CPU separate, simulated RAF cadence not measured FPS'};
});

await check('pinned source snapshots and frozen N3 work remain unchanged',()=>{
  const drift=[...observedFiles].filter(([file,digest])=>hash(readFileSync(file))!==digest).map(([file])=>path.relative(directory,file));assert.deepEqual(drift,[]);
  const protectedAfter=Object.fromEntries(Object.keys(original.preserve).map(name=>[name,hash(readFileSync(path.join(repository,name)))]));assert.deepEqual(protectedAfter,beforeProtected);
  return {snapshotFiles:observedFiles.size,preservedWorkingFiles:Object.keys(protectedAfter).length,drift:[]};
});
report.finishedAt=new Date().toISOString();report.elapsedMs=performance.now()-elapsedStart;report.passed=report.checks.filter(c=>c.passed).length;report.failed=report.checks.filter(c=>!c.passed).length;
writeFileSync(path.join(directory,'resource-qa-result.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,failed:report.failed,seconds:report.elapsedMs/1000,result:'resource-qa-result.json',hud:report.hudMeasurements.map(m=>({scenario:m.scenario,facts:m.facts,medianMs:Object.fromEntries(Object.entries(m.summary).map(([k,v])=>[k,v.perUpdateElapsedMs.median]))})),scene:report.sceneMeasurements.map(m=>({camera:m.camera,medianMs:Object.fromEntries(Object.entries(m.summary).map(([k,v])=>[k,v.perFrameElapsedMs.median]))}))},null,2));
if(report.failed)process.exitCode=1;
