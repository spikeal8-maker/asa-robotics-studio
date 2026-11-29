import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {createRobotModel} from '../src/robot-model.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {optimizeRobotViewV15} from '../src/render-detail-v15.js';
import {addModelEdges,updateModelEdges} from '../src/model-edges.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {pngBytes} from './field-image-fixtures-v13.mjs';

// The exact v16 render snapshot is checked by SHA256, so this comparison
// also runs from the source ZIP and a GitHub clone without Sites git history.
const fixtureDirectory=new URL('./fixtures/render-v16/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',fixtureDirectory),'utf8'));
const baselineCommit=manifest.sitesCommit;
const sourcePaths=['src/canvas-renderer.js','src/model-edges.js','src/render-detail-v15.js'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const baselineSourceSha256={};
const dom=fakeDom(),cases=[];
try{
 const modules=[];
 for(const source of sourcePaths){
  const fixture=manifest.files[source],url=new URL(fixture.file,fixtureDirectory),bytes=readFileSync(url);
  assert.equal(hash(bytes),fixture.sha256,'v16 reference fixture is immutable: '+source);baselineSourceSha256[source]=fixture.sha256;
  modules.push(await import(url.href));
 }
 for(const variant of ['v16','v17']){
  const robot=createRobotModel(robotPresetConfig('user'),true),old=variant==='v16';
  (old?modules[2].optimizeRobotViewV15:optimizeRobotViewV15)(robot,{mini:true});
  (old?modules[1].addModelEdges:addModelEdges)(robot.group);
  const renderer=new(old?modules[0].CanvasSceneRenderer:CanvasSceneRenderer)({mini:true,maxPixels:280*220});renderer.setSize(280,220);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5f8');scene.add(robot.group);
  cases.push({variant,robot,renderer,scene,camera:new THREE.PerspectiveCamera(36,280/220,.01,10),update:old?modules[1].updateModelEdges:updateModelEdges,times:[]});
 }
 const warmup=12,frames=60;
 for(let frame=0;frame<warmup+frames;frame++)for(const c of(frame%2?cases.slice().reverse():cases)){
  const angle=.45+frame*.006;c.camera.position.set(Math.sin(angle)*.5,.29,Math.cos(angle)*.5);c.camera.lookAt(0,.075,0);
  const start=performance.now();c.update(c.robot.group,c.camera);c.renderer.render(c.scene,c.camera);const elapsed=performance.now()-start;
  if(frame>=warmup)c.times.push(elapsed);
 }
 const measurements=cases.map(c=>{
  const sorted=c.times.slice().sort((a,b)=>a-b),count=sorted.length;
  return{variant:c.variant,frames:count,medianMs:(sorted[count/2-1]+sorted[count/2])/2,p95Ms:sorted[Math.ceil(count*.95)-1],meanMs:sorted.reduce((a,b)=>a+b,0)/count,minMs:sorted[0],maxMs:sorted.at(-1),lineSegments:c.renderer.lines.length,lineCandidates:c.renderer.info.render.lineCandidates??null,lineCulled:c.renderer.info.render.lineCulled??null,detail:c.robot.group.userData.renderDetailV15};
 });
 const [before,after]=measurements,medianRatio=after.medianMs/before.medianMs,p95Ratio=after.p95Ms/before.p95Ms;
 const fullRobot=createRobotModel(robotPresetConfig('user'),true),fullScene=new THREE.Scene();fullScene.background=new THREE.Color('#f3f5f8');fullScene.add(fullRobot.group);addModelEdges(fullRobot.group);
 const full={variant:'source CAD',robot:fullRobot,scene:fullScene,renderer:new CanvasSceneRenderer({maxPixels:600*500}),camera:new THREE.PerspectiveCamera(36,600/500,.01,10),update:updateModelEdges};
 const comparison=[full,...cases],width=600,height=500,pixels=new Uint8Array(width*height*4*3);cases.push(full);
 for(const [column,c]of comparison.entries()){
  c.renderer.maxPixels=width*height;c.renderer.setSize(width,height);c.camera.aspect=width/height;c.camera.updateProjectionMatrix();c.camera.position.set(.38,.29,.39);c.camera.lookAt(0,.075,0);c.update(c.robot.group,c.camera);c.renderer.render(c.scene,c.camera);
  for(let y=0;y<height;y++)pixels.set(c.renderer.pixels.subarray(y*width*4,(y+1)*width*4),(y*width*3+column*width)*4);
 }
 mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/robot-quality-v17.png',pngBytes(width*3,height,pixels));
 const gates={medianRatioMaximum:1.2,p95RatioMaximum:1.5,medianRatio,p95Ratio,passed:medianRatio<=1.2&&p95Ratio<=1.5};
 const report={revision:17,suite:'render-benchmark',baselineCommit,baselineGitHubReference:manifest.githubV16Reference,baselineManifestSha256:hash(readFileSync(new URL('manifest.json',fixtureDirectory))),environment:{runtime:process.version,platform:process.platform,architecture:process.arch,renderer:'CanvasSceneRenderer in Node; not browser or hardware FPS',width:280,height:220,warmupFrames:warmup,measuredFrames:frames,order:'alternating, interleaved',scope:'Actual CAD, silhouette update and complete CPU raster; model loading and DOM layout excluded'},measurements,gates,comparisonImage:{path:'assets/validation/robot-quality-v17.png',columns:['source CAD with current renderer','committed v16 pipeline','repaired v17 pipeline'],width:1800,height:500},baselineSourceSha256,sourceSha256:Object.fromEntries([...sourcePaths,'qa/render-benchmark-v17.mjs'].map(p=>[p,hash(readFileSync(p))])),physicalDeviceTest:false};
 mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/render-benchmark-v17.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({measurements,gates},null,2));
 assert.ok(gates.passed,'The preserved CAD must not regress median CPU frame time by more than20% or p95 by more than50% versus committed v16 on this host. Inspect the recorded report; do not relax this gate to hide a regression.');
}finally{
 for(const c of cases){c.renderer.dispose();c.robot.group.traverse(n=>{n.geometry?.dispose();for(const material of [].concat(n.material||[]))material.dispose();});}
 dom.restore();
}
