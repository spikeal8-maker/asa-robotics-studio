import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';

const directory=path.dirname(fileURLToPath(import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifest=JSON.parse(readFileSync(path.join(directory,'source-snapshots.json')));
const label=process.argv[2];
if(label){
  assert.ok(['baseline','candidate'].includes(label));
  const root=path.join(directory,'snapshots',label),source=name=>import(pathToFileURL(path.join(root,name)).href);
  for(const [name,info] of Object.entries(manifest.snapshots[label].files))assert.equal(sha(readFileSync(path.join(root,name))),info.sha256);
  const [{createView},{robotPresetConfig},{fakeDom}]=await Promise.all([source('src/scene.js'),source('src/robot-presets-v14.js'),source('qa/dom-harness-v16.mjs')]);
  const dom=fakeDom(),host=new dom.Node();host.clientWidth=128;host.clientHeight=96;
  const state={robot:robotPresetConfig('user'),circuit:{powered:true,sensorConnected:true,lineSensorConnected:true,motorLeft:true,motorRight:true},field:{width:1.2,depth:2.4,start:{x:0,z:0,yaw:0}},objects:[],lines:[],view:{trail:false},selected:null,sim:{x:0,y:0,z:0,yaw:0,running:true,wheelAngleL:0,wheelAngleR:0,distance:.35,lineReflectance:[.1,.8]}};
  let view;
  try{
    view=createView(host,{kind:'field',mini:true,state});view.setCamera('top');
    for(let i=0;i<8;i++){Object.assign(state.sim,{x:i*.015,z:i*.01,yaw:i*.04});view.setState(state);dom.step();}
    const raw=[];
    for(let i=0;i<8;i++){
      Object.assign(state.sim,{x:i*.015,z:i*.01,yaw:i*.04});
      const start=performance.now(),cpu=process.cpuUsage();view.setState(state);dom.step();const elapsedMs=performance.now()-start,used=process.cpuUsage(cpu);
      const canvas=host.children[0],stats=view.getRenderStats();
      raw.push({frame:i,elapsedMs,processCpuMs:(used.user+used.system)/1000,pixelsSha256:sha(canvas.image),canvas:{width:canvas.width,height:canvas.height},triangles:stats.triangles,calls:stats.calls,cameraPosition:stats.cameraPosition,cameraTarget:stats.cameraTarget,renderer:stats.renderer});
    }
    view.dispose();assert.equal(dom.frames.size,0);assert.equal(host.children.length,0);
    console.log(JSON.stringify({label,commit:manifest.snapshots[label].commit,warmupFrames:8,timedFrames:8,raw,meanElapsedMs:raw.reduce((n,r)=>n+r.elapsedMs,0)/raw.length,meanProcessCpuMs:raw.reduce((n,r)=>n+r.processCpuMs,0)/raw.length,pendingAfterDispose:dom.frames.size}));
  }finally{view?.dispose();dom.restore();}
}else{
  const began=performance.now(),runs=[];
  // Two pairs, AB then BA. The earlier joint-process raw remains unchanged.
  for(const [pair,order] of [['baseline','candidate'],['candidate','baseline']].entries())for(const source of order){
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),source],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
    assert.equal(child.status,0,child.stderr||child.error?.message||'Child did not exit successfully');
    runs.push({pair,order:order.indexOf(source),...JSON.parse(child.stdout)});
  }
  const pairs=[0,1].map(pair=>{
    const baseline=runs.find(r=>r.pair===pair&&r.label==='baseline'),candidate=runs.find(r=>r.pair===pair&&r.label==='candidate');
    for(let i=0;i<8;i++)for(const key of ['pixelsSha256','canvas','triangles','calls','cameraPosition','cameraTarget','renderer'])assert.deepEqual(candidate.raw[i][key],baseline.raw[i][key],`Top frame ${i}: ${key}`);
    return {pair,pixelsAndGeometryIdentical:true,baselineMeanElapsedMs:baseline.meanElapsedMs,candidateMeanElapsedMs:candidate.meanElapsedMs,elapsedChangePercent:(candidate.meanElapsedMs/baseline.meanElapsedMs-1)*100,baselineMeanProcessCpuMs:baseline.meanProcessCpuMs,candidateMeanProcessCpuMs:candidate.meanProcessCpuMs};
  });
  const result={schemaVersion:1,observedAt:new Date().toISOString(),scriptSha256:sha(readFileSync(fileURLToPath(import.meta.url))),sourceManifestSha256:sha(readFileSync(path.join(directory,'source-snapshots.json'))),reason:'The joint-process top measurement showed a slowdown although renderer, model and top-camera code are unchanged. Test exact same pixels in separate Node processes to avoid loading two copies of the renderer/model modules into one V8 process.',rendererSourceEquality:{},runs,pairs,elapsedMs:performance.now()-began,limitations:['Only two pairs, eight timed frames each after eight warm-up frames. Single shared cloud host, not a significance or hardware benchmark.','Identical pixels constrain the workload; isolated processes reduce cross-module JIT interference but do not prove which runtime effect explains any timing difference.','The initial contradictory raw samples remain preserved and must be reported. No physics step, product change, native browser or GPU timing.']};
  for(const name of ['src/canvas-renderer.js','src/robot-model.js','src/field-decals-v16.js','src/model-edges-v17.js','src/robot-presets-v14.js','qa/dom-harness-v16.mjs']){
    const a=manifest.snapshots.baseline.files[name],b=manifest.snapshots.candidate.files[name];if(!a||!b)continue;assert.equal(a.sha256,b.sha256);result.rendererSourceEquality[name]=a.sha256;
  }
  writeFileSync(path.join(directory,'isolated-top-result.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({passed:true,seconds:result.elapsedMs/1000,pairs},null,2));
}
