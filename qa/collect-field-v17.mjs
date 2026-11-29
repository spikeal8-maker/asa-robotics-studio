import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[],sourceSha256={};
for(const [name,path] of [
 ['field-ui','assets/validation/field-ui-v17.json'],
 ['program-ui','assets/validation/program-ui-v17.json'],
 ['physics','assets/validation/physics-v17.json'],
 ['line-follow','assets/validation/line-follow-v17.json'],
 ['render-quality','assets/validation/render-quality-v17.json'],
 ['editor-recovery','assets/validation/editor-recovery-v17.json'],
 ['text-runtime','assets/validation/text-runtime-v17.json'],
 ['diagnostics','assets/validation/diagnostics-v17.json'],
]){
 const report=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(report.revision,17,path+' revision');
 assert.equal(report.failed,0,path+' must have no failures');
 assert.ok(!report.staleSources||Array.isArray(report.staleSources)&&report.staleSources.length===0,path+' contains stale source results');
 assert.ok(!report.failures||Array.isArray(report.failures)&&report.failures.length===0,path+' contains failed checks');
 assert.ok(Number.isInteger(report.passed)&&report.passed>0,path+' must count actual successful checks');
 assert.ok(Array.isArray(report.checks)&&report.checks.length===report.passed,path+' must list every counted check');
 const names=report.checks.map(check=>{
  if(typeof check==='string'){assert.ok(check.trim().length>0,path+' contains an unnamed check');return check;}
  assert.equal(check?.passed,true,path+' contains an unconfirmed check');
  assert.ok(typeof check.name==='string'&&check.name.trim().length>0,path+' contains an unnamed check');return check.name;
 });
 assert.equal(new Set(names).size,names.length,path+' counts the same check twice');
 assert.ok(report.sourceSha256&&typeof report.sourceSha256==='object'&&!Array.isArray(report.sourceSha256)&&Object.keys(report.sourceSha256).length,path+' must identify tested source');
 for(const [source,recorded] of Object.entries(report.sourceSha256)){
  assert.match(recorded,/^[a-f0-9]{64}$/,path+': malformed SHA for '+source);
  assert.equal(sha(source),recorded,path+': stale '+source);
  if(sourceSha256[source])assert.equal(sourceSha256[source],recorded,'suites tested different source revisions: '+source);
  sourceSha256[source]=recorded;
 }
 sourceSha256[path]=sha(path);
 suites.push({name,passed:report.passed,failed:0,report:path,checks:report.checks});
}
for(const path of ['src/main.js','src/index.html','src/studio-v15.css','src/program-scratch-v15.css','src/constructor-ui.js','src/field-library-v12.js','build.mjs','package.json','src/manipulator-v16.css','src/field-decals-v16.js','src/pen-strokes-v16.js','qa/collect-field-v17.mjs','qa/package-v17.py','src/studio-v17.css','src/field-zones-v17.js','src/field-camera-v17.js','src/program-student-policy-v17.js'])sourceSha256[path]=sha(path);
const benchmark=JSON.parse(readFileSync('assets/validation/render-benchmark-v17.json','utf8'));
assert.equal(benchmark.gates.passed,true,'CPU benchmark gate');
for(const [path,recorded] of Object.entries(benchmark.sourceSha256)){assert.equal(sha(path),recorded,'stale CPU benchmark '+path);sourceSha256[path]=recorded;}
sourceSha256['assets/validation/render-benchmark-v17.json']=sha('assets/validation/render-benchmark-v17.json');
const report={revision:17,passed:suites.reduce((sum,suite)=>sum+suite.passed,0),failed:0,suites,sourceSha256,
 cpuBenchmark:{report:"assets/validation/render-benchmark-v17.json",gates:benchmark.gates},
 scope:'Rounded terminal triggers and optional optical ink; stable selection and smooth camera; compact native Scratch/source UI, reliable save and student transport restrictions; edited C++ and educational Python execution through the adapted ASA Lab runtime; bounded private local diagnostics; deterministic drive and analog sensor footprint; actual block-VM routes and contact-based foam pick/place; CAD surface quality and measured CPU contour optimization. Browser, EGL, governance and legacy checks recorded separately. No physical robot benchmark',
 physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/field-v17.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:17,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
