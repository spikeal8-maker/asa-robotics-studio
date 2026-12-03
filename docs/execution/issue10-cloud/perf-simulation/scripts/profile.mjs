import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import os from 'node:os';
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {Session} from 'node:inspector';
import {gzipSync} from 'node:zlib';

// Run from the repository root. No browser, renderer, wall-clock simulation,
// random scene simplification or substituted physics implementation is used.
const root=process.cwd(),out=path.resolve(process.argv[2]||'.openai/.local/v29-simulation/run1');
if(existsSync(path.join(out,'result.json')))throw Error('Use a new output directory; measured receipts are immutable.');mkdirSync(out,{recursive:true});
const sha=value=>createHash('sha256').update(value).digest('hex'),fileSha=file=>sha(readFileSync(path.join(root,file)));
function walk(dir){return readdirSync(path.join(root,dir),{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(dir+'/'+entry.name):[dir+'/'+entry.name]);}
const sources=[...walk('src'),'qa/project-dirty-harness-v25.mjs','qa/main-dependencies-v17.mjs','package-lock.json'].sort(),sourceSha256=Object.fromEntries(sources.map(file=>[file,fileSha(file)]));
const imports=await Promise.all(['qa/project-dirty-harness-v25.mjs','qa/main-dependencies-v17.mjs','src/field-image-v13.js','src/manipulator-v15.js'].map(file=>import(pathToFileURL(path.join(root,file)).href)));
const [{makeDirtyHarness,actual,mainSource,dependencies},{MAIN_DEPENDENCIES_V17},images,manipulator]=imports;
const CANNON=await import('cannon-es'),STEP=1/120;
const extractedNames=['play','stop','programDriveStep','commands'],extracted=Object.fromEntries(extractedNames.map(name=>[name,actual(mainSource,name)]));
const timing=value=>{const sorted=[...value].sort((a,b)=>a-b),at=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];return {samples:sorted.length,meanMs:sorted.reduce((a,b)=>a+b,0)/sorted.length,p50Ms:at(.5),p95Ms:at(.95),p99Ms:at(.99),maxMs:sorted.at(-1),rawMs:value};};
function fixture(field){
 const h=makeDirtyHarness(field,0);Object.assign(h.context,MAIN_DEPENDENCIES_V17,images,{MANIPULATOR_LIMITS:manipulator.MANIPULATOR_LIMITS});
 vm.runInContext(Object.values(extracted).join('\n'),h.context,{filename:'perf04-actual-main-functions.js'});
 const graph=dependencies.templateProgramV19('straight','simple',{speed:25});let ordinal=0;function stableIds(value){if(value&&typeof value==='object'){if(Object.hasOwn(value,'id'))value.id='perf-node-'+(++ordinal);for(const child of Object.values(value))stableIds(child);}}stableIds(graph);
 h.state.program=dependencies.normalizeProgramV14({mode:'blocks',control:'simple',pattern:'straight',speed:25,avoid:false,textStartMode:'blank',workspace:graph});
 dependencies.resetSimulation(h.state);
 const authored={robot:structuredClone(h.state.robot),field:structuredClone(h.state.field),objects:structuredClone(h.state.objects),lines:structuredClone(h.state.lines),program:structuredClone(h.state.program),circuit:structuredClone(h.state.circuit)};
 return {...h,authored};
}
function snapshot(state){return {time:state.sim.time,running:state.sim.running,paused:!!state.sim.paused,pose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw,state.sim.pitch,state.sim.roll],wheelAngles:[state.sim.wheelAngleL,state.sim.wheelAngleR],distance:state.sim.distance,lineReflectance:state.sim.lineReflectance,lineAnalog:state.sim.lineAnalog,lineSignals:state.sim.lineSignals,telemetry:state.sim.motorTelemetry,course:state.sim.course,trace:state.sim.trace,experienceSequence:state.sim.experienceSequence,objects:state.objects.map(o=>({id:o.id,position:[o.x,o.y,o.z],rotation:o.rotation,physicsPosition:o.physicsPosition,quaternion:o.quaternion,velocity:[o.vx,o.vy,o.vz]}))};}
function profileSummary(profile){
 const byId=new Map(profile.nodes.map(node=>[node.id,node])),weighted=new Map();let totalUs=0;
 for(let i=0;i<profile.samples.length;i++){const node=byId.get(profile.samples[i]),delta=profile.timeDeltas[i]||0;totalUs+=delta;const frame=node.callFrame,key=JSON.stringify([frame.functionName,frame.url,frame.lineNumber]);weighted.set(key,(weighted.get(key)||0)+delta);}
 const self=[...weighted].map(([key,selfUs])=>{const [functionName,url,line]=JSON.parse(key);return {function:functionName||'(anonymous)',source:url.startsWith('file://'+root+'/')?url.slice(('file://'+root+'/').length):url.startsWith(root+'/')?url.slice(root.length+1):url,line:line+1,selfMs:selfUs/1000,sharePercent:selfUs/totalUs*100};}).sort((a,b)=>b.selfMs-a.selfMs);
 return {sampleCount:profile.samples.length,sampledDurationMs:totalUs/1000,samplingIntervalUs:1000,topSelf:self.slice(0,30)};
}
async function trial(field,profiled){
 const h=fixture(field),state=h.state,events=[],trace=[],programDts=[],worlds=new Set(),solverConfigs=[],worldDts=new Map();let lastEvent=0,worldCalls=0,worldTime=0,maxContacts=0,contactObservations=0,programCalls=0;
 const nativeWorldStep=CANNON.World.prototype.step,nativeProgram=h.context.programDriveStep;
 CANNON.World.prototype.step=function(dt,...args){if(!worlds.has(this)){worlds.add(this);solverConfigs.push({iterations:this.solver.iterations,tolerance:this.solver.tolerance,broadphase:this.broadphase.constructor.name,allowSleep:this.allowSleep,gravity:[this.gravity.x,this.gravity.y,this.gravity.z]});}worldCalls++;worldTime+=dt;worldDts.set(String(dt),(worldDts.get(String(dt))||0)+1);const value=nativeWorldStep.call(this,dt,...args);maxContacts=Math.max(maxContacts,this.contacts.length);contactObservations+=this.contacts.length;return value;};
 h.context.programDriveStep=dt=>{programCalls++;programDts.push(dt);return nativeProgram(dt);};
 const observed=()=>{for(const event of state.sim.experienceEvents||[])if(event.id>lastEvent){events.push(structuredClone(event));lastEvent=event.id;}};
 const beforeControls=JSON.stringify([state.circuit,state.robot.powerSwitchOn,state.robot.accessoryPowerOn]),phases=[],session=profiled?new Session():null;
 const post=(method,args={})=>new Promise((resolve,reject)=>session.post(method,args,(error,result)=>error?reject(error):resolve(result)));
 function ticks(count,measure){const values=[];for(let i=0;i<count;i++){const start=measure?performance.now():0;dependencies.stepSimulation(state,STEP,h.context.commands());if(measure)values.push(performance.now()-start);observed();if((i+1)%120===0)trace.push(snapshot(state));}return values;}
 function phase(name,count){const before={worldCalls,worldTime,programCalls,optical:dependencies.getPhysicsDiagnostics(state).opticalSamples,time:state.sim.time};const values=ticks(count,!profiled),after=dependencies.getPhysicsDiagnostics(state);phases.push({name,externalCalls:count,externalDt:STEP,programCalls:programCalls-before.programCalls,worldCalls:worldCalls-before.worldCalls,worldSeconds:worldTime-before.worldTime,opticalSamples:after.opticalSamples-before.optical,simulationSeconds:state.sim.time-before.time,...(!profiled?{latency:timing(values)}:{})});}
 let rawProfile;
 try{
  ticks(120,false); // One real second of passive settling; excluded from latency/profile sampling.
  if(session){session.connect();await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:1000});await post('Profiler.start');}
  phase('idle',120);assert.equal(state.sim.running,false);
  h.context.play();assert.equal(state.sim.running,true);phase('run',480);
  h.context.pause();assert.equal(state.sim.running,false);assert.equal(state.sim.paused,true);phase('pause',120);
  h.context.play();assert.equal(state.sim.running,true);phase('resume',240);
  h.context.stop();const stoppedTime=state.sim.time,stoppedCalls=programCalls,diag=dependencies.getPhysicsDiagnostics(state);
  for(let i=0;i<10;i++)dependencies.stepSimulation(state,0,h.context.commands());
  assert.equal(state.sim.time,stoppedTime);assert.equal(programCalls,stoppedCalls);assert.equal(dependencies.getPhysicsDiagnostics(state).opticalSamples-diag.opticalSamples,10);
  assert.equal(JSON.stringify([state.circuit,state.robot.powerSwitchOn,state.robot.accessoryPowerOn]),beforeControls);
  assert.ok(Math.abs(state.sim.time-6)<1e-10);assert.equal(programCalls,720);assert.equal(programDts.every(dt=>dt===STEP),true);assert.ok(Math.abs(worldTime-9)<1e-9);assert.equal(worlds.size,1);
  for(const config of solverConfigs){assert.equal(config.iterations,12);assert.equal(config.tolerance,1e-7);assert.equal(config.broadphase,'SAPBroadphase');assert.deepEqual(config.gravity,[0,-9.81,0]);}
  for(const record of phases)assert.equal(record.opticalSamples,record.externalCalls*2);
  const final=snapshot(state);assert.equal(state.sim.programRuntime?.error,null);assert.ok(final.pose.every(Number.isFinite));
  if(session){rawProfile=(await post('Profiler.stop')).profile;session.disconnect();}
  const semantic={trace,events,final,phases:phases.map(({latency,...rest})=>rest),worldDts:Object.fromEntries(worldDts),solverConfigs,maxContacts,contactObservations,diagnostics:dependencies.getPhysicsDiagnostics(state)};
  const result={field,profiled,fixture:{width:state.field.width,depth:state.field.depth,objectCount:state.objects.length,lineCount:state.lines.length,linePoints:state.lines.reduce((sum,line)=>sum+(line.points?.length||0),0),robotPreset:state.robot.preset||state.robot.parts.chassis,lineCountInstalled:state.robot.lineSensorCount,rangePart:state.robot.parts.sensor,sensorLayout:state.robot.sensorLayoutV27||'legacy-preserved',authoredSha256:sha(JSON.stringify(h.authored))},phases,precision:{externalDt:STEP,controlDtUnique:[...new Set(programDts)],programCalls,worldCalls,worldSeconds:worldTime,worldStepHistogram:Object.fromEntries(worldDts),solverConfigs,worlds:worlds.size,opticalSamples:dependencies.getPhysicsDiagnostics(state).opticalSamples,maxContacts,contactObservations},semanticSha256:sha(JSON.stringify(semantic)),semantic,...(rawProfile?{cpu:profileSummary(rawProfile)}:{})};
  if(rawProfile)writeFileSync(path.join(out,field+'.cpuprofile.gz'),gzipSync(JSON.stringify(rawProfile),{level:9}));
  return result;
 }finally{CANNON.World.prototype.step=nativeWorldStep;session?.disconnect();}
}
const records=[];
for(const field of ['empty','lab','campus-v24']){
 const measured=await trial(field,false),profiled=await trial(field,true);
 assert.equal(profiled.fixture.authoredSha256,measured.fixture.authoredSha256,field+' exact same authored fixture');assert.equal(profiled.semanticSha256,measured.semanticSha256,field+' profiler must preserve every sampled pose, event, contact count, sensor value and clock');
 records.push({field,measured,profiled,profileSemanticsEqual:true});writeFileSync(path.join(out,field+'.json'),JSON.stringify(records.at(-1),null,2)+'\n');
 console.log(JSON.stringify({field,size:[measured.fixture.width,measured.fixture.depth],objects:measured.fixture.objectCount,semanticsEqual:true,latency:measured.phases.map(p=>({phase:p.name,p50:p.latency.p50Ms,p95:p.latency.p95Ms})),hotspots:profiled.cpu.topSelf.slice(0,6)}));
}
const staleSources=sources.filter(file=>fileSha(file)!==sourceSha256[file]);assert.deepEqual(staleSources,[]);
const result={task:'studio-v29-issue10',requirement:'PERF04',status:'MEASURED_VARIANT_BOUND_BY_PHYSICS_SHA256',baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),environment:{node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch,cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,renderer:'NOT_USED',viewport:'NOT_APPLICABLE',dpr:'NOT_APPLICABLE'},method:'Actual stepSimulation and Cannon world through real exact-main commands/programDriveStep/play/pause/stop, using the existing canonical project initializer and preset factory. Only DOM/render/notification boundaries are unrendered. Real fixed 120Hz input, no skipped contacts/sensors or simplified objects. One second passive warm-up, then idle1s/run4s/pause1s/resume2s. CPU profiler is a separate identical replay; full semantic trace/events/contact counts/sensors/clocks must match exactly. Latency is step-handler CPU wall time in Node, not browser RAF/FPS or GPU speed.',sourceSha256,staleSources,mainFunctionSha256:Object.fromEntries(Object.entries(extracted).map(([name,value])=>[name,sha(value)])),scriptSha256:sha(readFileSync(process.argv[1])),records:records.map(({field,measured,profiled,profileSemanticsEqual})=>({field,fixture:measured.fixture,phases:measured.phases.map(p=>({...p,latency:{...p.latency,rawMs:undefined}})),precision:measured.precision,semanticSha256:measured.semanticSha256,profileSemanticsEqual,cpu:profiled.cpu})),limits:['Three default TT fixtures, two preserved front line sensors and one preserved range sensor; this is not a multi-sensor worst-case benchmark.','Renderer/browser/GPU and physical hardware are not measured here.','This script does not edit product source. The implementation measured is identified by sourceSha256["src/physics.js"].']};
writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');
