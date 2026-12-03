import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as CANNON from 'cannon-es';
import {makeDirtyHarness,actual,mainSource,dependencies} from './project-dirty-harness-v25.mjs';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import * as images from '../src/field-image-v13.js';
import {MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {robotContactKey} from '../src/robot-contact-v15.js';

const root=new URL('../',import.meta.url),file=path=>readFileSync(new URL(path,root)),sha=value=>createHash('sha256').update(value).digest('hex');
const files=['src/physics.js','src/robot-contact-v15.js','src/main.js','src/catalog.js','src/robot-model.js','src/robot-presets-v14.js','src/sensor-layout-v27.js','src/line-sensor-v18.js','src/line-sensor-v19.js','src/drive-model-v17.js','src/motor-telemetry-v19.js','src/manipulator-physics-v16.js','src/manipulator-sensors-v20.js','src/field-catalog-v9.js','src/field-runtime-v9.js','src/field-geometry-v8.js','src/field-properties-v10.js','src/field-surfaces-v19.js','src/field-experience-v12.js','src/course-results-v21.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/program-ui-state-v17.js','qa/project-dirty-harness-v25.mjs','qa/main-dependencies-v17.mjs','qa/physics-performance-v29.test.mjs','qa/fixtures/physics-v29/physics.js','qa/fixtures/physics-v29/manifest.json','package-lock.json'];
const sourceSha256=Object.fromEntries(files.map(path=>[path,sha(file(path))])),baselineSource=file('qa/fixtures/physics-v29/physics.js').toString(),candidateSource=file('src/physics.js').toString(),manifest=JSON.parse(file('qa/fixtures/physics-v29/manifest.json'));
// Only import locations and test visibility of private functions change. Both
// bodies execute the actual production code and the same real dependencies.
async function loadPhysics(source,label){
 const productionUrl=new URL('src/physics.js',root);
 const resolved=source.replace(/from\s+(['"])([^'"]+)\1/g,(match,quote,specifier)=>'from '+JSON.stringify(specifier.startsWith('.')?new URL(specifier,productionUrl).href:import.meta.resolve(specifier)));
 return import('data:text/javascript;base64,'+Buffer.from(resolved+'\nexport {signature as privateSignature, refreshRobotProfile as privateProfile, contexts as privateContexts};\n//# sourceURL='+label+'\n').toString('base64'));
}
const baseline=await loadPhysics(baselineSource,'physics-before-v29.js'),candidate=await loadPhysics(candidateSource,'physics-after-v29.js');
const checks=[],measurements={keyCases:0,trajectories:[],invalidation:[]},check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}}),STEP=1/120;
function fixture(field,physics){
 const h=makeDirtyHarness(field,0);Object.assign(h.context,MAIN_DEPENDENCIES_V17,images,{MANIPULATOR_LIMITS});
 vm.runInContext(['play','stop','programDriveStep','commands'].map(name=>actual(mainSource,name)).join('\n'),h.context);
 const graph=dependencies.templateProgramV19('straight','simple',{speed:25});let ordinal=0;function ids(value){if(value&&typeof value==='object'){if(Object.hasOwn(value,'id'))value.id='perf-node-'+(++ordinal);for(const child of Object.values(value))ids(child);}}ids(graph);
 h.state.program=dependencies.normalizeProgramV14({mode:'blocks',control:'simple',pattern:'straight',speed:25,avoid:false,textStartMode:'blank',workspace:graph});physics.resetSimulation(h.state);
 return {...h,physics};
}
function snapshot(h){const s=h.state.sim;return JSON.stringify({pose:[s.x,s.y,s.z,s.yaw,s.pitch,s.roll],time:s.time,running:s.running,paused:s.paused,controls:[h.state.circuit,h.state.robot.powerSwitchOn,h.state.robot.accessoryPowerOn],motors:s.motorTelemetry,left:s.left,right:s.right,distance:s.distance,ray:s.sensorRay,ranges:s.rangeSensorsV27,line:s.lineReflectance,analog:s.lineAnalog,signals:s.lineSignals,spatialLines:s.lineSensorsV27,course:s.course,trace:s.trace,events:s.experienceEvents,sequence:s.experienceSequence,objects:h.state.objects,diagnostics:h.physics.getPhysicsDiagnostics(h.state)});}
function worldTrace(physics,state){const c=physics.privateContexts.get(state),w=c.world;return {time:w.time,stepnumber:w.stepnumber,contacts:w.contacts.length,friction:w.frictionEquations.length,solver:[w.solver.iterations,w.solver.tolerance],broadphase:w.broadphase.constructor.name,worldEpoch:c.worldEpoch};}
function pairStep(a,b,dt=STEP,index=0){a.physics.stepSimulation(a.state,dt,a.context.commands());b.physics.stepSimulation(b.state,dt,b.context.commands());assert.equal(snapshot(b),snapshot(a),'complete physical/source/sensor/event state at step '+index);assert.deepEqual(worldTrace(b.physics,b.state),worldTrace(a.physics,a.state),'contacts and solver at step '+index);}
const decodeProfile=key=>{const parts=key.split('\0');assert.equal(parts.length,2);return JSON.stringify([parts[0],...JSON.parse(parts[1])]);};
const decodeWorld=key=>{const parts=key.split('\0');assert.equal(parts.length,2);const values=JSON.parse(parts[1]);values.splice(9,0,parts[0]);return JSON.stringify(values);};

check('baseline physics fixture is the exact recorded production source and only two private key functions differ',()=>{
 assert.equal(sha(Buffer.from(baselineSource)),manifest.sha256);assert.equal(Buffer.byteLength(baselineSource),manifest.bytes);assert.equal(manifest.commit,'11486eb7c330e024f7f1529a28f70ba8bc7d23bf');
 let inverse=candidateSource;for(const name of ['refreshRobotProfile','signature'])inverse=inverse.replace(actual(candidateSource,name),actual(baselineSource,name));assert.equal(inverse,baselineSource,'no physics operation outside the key helpers changes');
});

check('profile key has an exact inverse for embedded NUL, escaped text, missing values and every mutable robot field',()=>{
 // Execute the actual key-declaration prefix, stopping before either version
 // builds a model. This test proves encoding, not mechanics; real simulation
 // and real contact geometry are independently compared below.
 const prefix=source=>{const text=actual(source,'refreshRobotProfile'),end=text.indexOf('  const previous=');assert.ok(end>0);return vm.runInNewContext('('+text.slice(0,end)+'return key;})',{robotContactKey});};
 const oldKey=prefix(baselineSource),newKey=prefix(candidateSource),h=fixture('empty',candidate),seenOld=new Map(),seenNew=new Map();
 const weird=['','\0','a\0b','\\u0000','"\\\n','Кириллица','[null,null]','😀',undefined,null,-0,NaN];
 for(let index=0;index<300;index++){
  const robot=structuredClone(h.state.robot);robot.specs.sensor={...robot.specs.sensor,note:weird[index%weird.length]};robot.placements={...robot.placements,sensor:{...robot.placements?.sensor,x:index%13/1000}};robot.sensorPitch=index%7;robot.wheelRadius=index%11?.034:.035;robot.customRevision=index%5;robot.customParts=[{id:weird[index%8],size:[.1,index%3,.05],position:[0,0,0],rotation:[0,0,0]}];
  if(index%2)robot.sensorLayoutV27={version:1,rearLineCount:index%3,ranges:[{id:'range-front-1',part:'sensor-hcsr04',pins:{trig:'9',echo:'10'},connected:!!(index%3)}]};
  const state={robot},before=JSON.stringify(state),a=oldKey(state),b=newKey(state);assert.equal(decodeProfile(b),a);if(seenOld.has(a))assert.equal(seenOld.get(a),b);if(seenNew.has(b))assert.equal(seenNew.get(b),a);seenOld.set(a,b);seenNew.set(b,a);assert.equal(JSON.stringify(state),before);measurements.keyCases++;
 }
 assert.equal(seenOld.size,seenNew.size);assert.ok(seenOld.size>250);
});

check('world key has an exact inverse for field, fixed/movable objects, dimensions and embedded key-like text',()=>{
 const a=fixture('lab',baseline),b=fixture('lab',candidate),seen=new Map();
 for(let index=0;index<240;index++){
  for(const h of [a,b]){h.state.field.width=5+(index%7)/10;h.state.field.border=!!(index%2);h.state.field.shape=index%3?'rectangle':'circle';h.state.field.diameter=4+(index%11)/10;const object=h.state.objects.find(o=>o.type==='wall');object.id='key-'+index%23+'\0["fake"]';object.x=index%19/100;object.rotation=index%7/10;object.mass=index%3;object.locked=!!(index%2);object.material=index%2?'wood':'plastic';object.quaternion=[0,index%2/10,0,1];}
  const x=baseline.privateSignature(a.state),y=candidate.privateSignature(b.state);assert.equal(decodeWorld(y),x);if(seen.has(y))assert.equal(seen.get(y),x);seen.set(y,x);measurements.keyCases++;
 }
 assert.ok(seen.size>200);
});

for(const field of ['empty','lab','campus-v24'])check(field+' preserves every 120 Hz pose, prop, contact, sensor value and event through idle Run Pause Resume Stop',()=>{
 const a=fixture(field,baseline),b=fixture(field,candidate),timingA=[],timingB=[];let steps=0;const controls=JSON.stringify([a.state.circuit,a.state.robot.powerSwitchOn,a.state.robot.accessoryPowerOn]);
 for(let i=0;i<240;i++)pairStep(a,b,STEP,++steps);
 a.context.play();b.context.play();assert.equal(a.state.sim.running,true);assert.equal(b.state.sim.running,true);
 for(let i=0;i<480;i++){
  // Alternate which genuine implementation runs first. No profiling is active
  // and comparisons occur outside the timed step-handler interval.
  for(const [h,values]of i%2?[[b,timingB],[a,timingA]]:[[a,timingA],[b,timingB]]){const start=performance.now();h.physics.stepSimulation(h.state,STEP,h.context.commands());values.push(performance.now()-start);}
  steps++;assert.equal(snapshot(b),snapshot(a),'complete state at run step '+i);assert.deepEqual(worldTrace(b.physics,b.state),worldTrace(a.physics,a.state));
 }
 a.context.pause();b.context.pause();const clock=a.state.sim.time;for(let i=0;i<120;i++)pairStep(a,b,STEP,++steps);assert.equal(a.state.sim.time,clock);
 a.context.play();b.context.play();for(let i=0;i<240;i++)pairStep(a,b,STEP,++steps);assert.ok(Math.abs(a.state.sim.time-6)<1e-10);
 a.context.stop();b.context.stop();for(let i=0;i<10;i++)pairStep(a,b,0,++steps);assert.equal(JSON.stringify([b.state.circuit,b.state.robot.powerSwitchOn,b.state.robot.accessoryPowerOn]),controls);
 const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))];
 measurements.trajectories.push({field,size:[a.state.field.width,a.state.field.depth],objects:a.state.objects.length,steps,dt:STEP,finalSha256:sha(snapshot(a)),world:worldTrace(a.physics,a.state),diagnostics:a.physics.getPhysicsDiagnostics(a.state),pairedRunCpuMs:{samples:480,before:{p50:percentile(timingA,.5),p95:percentile(timingA,.95),raw:timingA},after:{p50:percentile(timingB,.5),p95:percentile(timingB,.95),raw:timingB},scope:'Node handler CPU samples only; no timing threshold and no browser/GPU claim.'}});
});

check('in-place dimensions, fixed poses and mass edits retain exact world invalidation and contact behaviour',()=>{
 const a=fixture('lab',baseline),b=fixture('lab',candidate);const changes=[h=>{h.state.objects.find(o=>o.type==='wall').x+=.031;},h=>{h.state.objects.find(o=>o.type==='wall').width+=.02;},h=>{h.state.objects.find(o=>o.type==='can').mass*=1.25;},h=>{h.state.field.width+=.3;},h=>{h.state.robot.placements={...h.state.robot.placements,sensor:{...h.state.robot.placements?.sensor,rotation:.5}};}];
 for(const [index,change]of changes.entries()){
  const beforeA=baseline.privateContexts.get(a.state),beforeB=candidate.privateContexts.get(b.state);change(a);change(b);for(let i=0;i<12;i++)pairStep(a,b,STEP,index*12+i);
  const changedA=beforeA!==baseline.privateContexts.get(a.state),changedB=beforeB!==candidate.privateContexts.get(b.state);assert.equal(changedA,true);assert.equal(changedB,changedA);measurements.invalidation.push({case:index,baselineRebuilt:changedA,candidateRebuilt:changedB});
 }
});

check('spatial sensor pin/connection/layout changes remain part of the full robot and world keys',()=>{
 const a=fixture('empty',baseline),b=fixture('empty',candidate);
 for(const h of [a,b])h.state.robot.sensorLayoutV27={version:1,ranges:[{id:'range-front-1',part:'sensor-hcsr04',pins:{trig:'9',echo:'10'},connected:true},{id:'range-left-1',part:'sensor-ping3',pins:{signal:'2'},connected:true}],rearLineCount:1};
 pairStep(a,b,0);assert.equal(Object.keys(a.state.sim.rangeSensorsV27).length,2);assert.ok(Object.hasOwn(a.state.sim.lineSensorsV27,'line-rear-1'));
 for(const change of [h=>{h.state.robot.sensorLayoutV27.ranges[1].connected=false;},h=>{h.state.robot.sensorLayoutV27.ranges[1].pins.signal='11';},h=>{h.state.robot.sensorLayoutV27.rearLineCount=2;}]){
  const old=candidate.privateProfile(b.state).key;change(a);change(b);pairStep(a,b,0);assert.notEqual(candidate.privateProfile(b.state).key,old);assert.equal(decodeProfile(candidate.privateProfile(b.state).key),baseline.privateProfile(a.state).key);
 }
});

after(()=>{
 const staleSources=files.filter(path=>sha(file(path))!==sourceSha256[path]);assert.deepEqual(staleSources,[]);
 writeFileSync(new URL('assets/validation/physics-performance-v29.json',root),JSON.stringify({revision:29,suite:'physics-performance-v29',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Exact immutable physics source versus candidate, with the same real production dependencies and actual extracted main commands. Key prefix test is explicitly encoding-only. Full A/B runs compare every step, geometry rebuild, actual Cannon contacts/solver, source output, sensors and experience events. DOM notifications/render boundaries are unrendered. Node CPU timing is descriptive, not a hardware gate or browser FPS claim.'},null,2)+'\n');
});
