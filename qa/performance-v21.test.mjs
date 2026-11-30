import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import * as current from '../src/physics.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';

const checks=[],measurements={};
test('deduplicated first-tick optics preserve the entire trajectory with 25 percent fewer samples at 60 Hz',async()=>{
  const name='identical trajectory and observations with fewer duplicate optical samples';
  try{
    const file=new URL('../src/physics.js',import.meta.url),source=readFileSync(file,'utf8');
    assert.ok(source.includes('if(steps>1){ // optical-sample-dedup-v21'));
    // The comparison is the same current solver and geometry, with only the
    // deduplication disabled. It is not a different historical robot model.
    const baselineSource=source.replace('if(steps>1){ // optical-sample-dedup-v21','if(true){ // same-source duplicate-sampling baseline').replace(/(from\s+['"])([^'"]+)(['"])/g,(_,a,path,b)=>a+(path.startsWith('.')?new URL(path,file).href:import.meta.resolve(path))+b);
    const baseline=await import('data:text/javascript;base64,'+Buffer.from(baselineSource).toString('base64'));
    function run(api){
      const robot=robotPresetConfig('user');robot.driveModel={mode:'ideal'};
      const state={robot,sim:{},circuit:{},field:{width:6,depth:6,border:false,color:'#ffffff',start:{x:0,z:1,yaw:0}},objects:[],lines:[{id:'optical-benchmark',width:.025,color:'#252d3d',points:Array.from({length:301},(_,i)=>[Math.sin(i/30)*.18,1.5-i*.01])}]};
      api.resetSimulation(state);state.sim.running=true;
      const observations=[],commands={powered:true,programStep:()=>{observations.push([...state.sim.lineAnalog]);return {left:.25,right:.25};}};
      const begin=performance.now();for(let i=0;i<180;i++)api.stepSimulation(state,1/60,commands);const milliseconds=performance.now()-begin;
      return {milliseconds,samples:api.getPhysicsDiagnostics(state).opticalSamples,pose:Object.fromEntries(['x','y','z','yaw','time','wheelAngleL','wheelAngleR'].map(key=>[key,state.sim[key]])),observations};
    }
    run(current);run(baseline);
    const optimized=[],before=[];
    for(let i=0;i<3;i++){before.push(run(baseline));optimized.push(run(current));}
    for(let i=0;i<3;i++){assert.deepEqual(optimized[i].pose,before[i].pose);assert.deepEqual(optimized[i].observations,before[i].observations);assert.equal(optimized[i].samples,before[i].samples*.75);}
    const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
    measurements.optics={renderHz:60,physicsHz:120,simulatedSeconds:3,repeats:3,baselineSamples:before[0].samples,optimizedSamples:optimized[0].samples,sampleReductionPercent:25,baselineMedianMs:median(before.map(r=>r.milliseconds)),optimizedMedianMs:median(optimized.map(r=>r.milliseconds)),identicalPoseAndEveryProgramObservation:true,method:'Same solver, scene, geometry and inputs; only duplicate first-tick sampling disabled in the in-memory comparison module. Node wall time is not browser FPS.'};
    checks.push({name,passed:true});
  }catch(error){checks.push({name,passed:false,error:error.message});throw error;}
});
after(()=>{const paths=['src/physics.js','src/robot-model.js','src/robot-presets-v14.js','src/course-results-v21.js','qa/performance-v21.test.mjs'];writeFileSync('assets/validation/performance-v21.json',JSON.stringify({revision:21,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256:Object.fromEntries(paths.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))},null,2)+'\n');});
