import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[],sourceSha256={};
for(const [name,path] of [
  ['field-inspector','assets/validation/field-inspector-v19.json'],
  ['terrain','assets/validation/terrain-v19.json'],
  ['program-learning','assets/validation/program-learning-v19.json'],
  ['robot-sensors','assets/validation/robot-sensors-v19.json'],
  ['motor-telemetry','assets/validation/motor-telemetry-v19.json'],
  ['manipulator','assets/validation/manipulator-v19.json'],
]){
  const report=JSON.parse(readFileSync(path,'utf8'));
  assert.equal(report.revision,19,path+' revision');assert.equal(report.failed,0,path+' failed');
  assert.ok(Number.isInteger(report.passed)&&report.passed>0,path+' actual check count');
  assert.ok(Array.isArray(report.checks)&&report.checks.length===report.passed,path+' named checks');
  const names=report.checks.map(check=>{if(typeof check==='string'){assert.ok(check.trim());return check;}assert.equal(check.passed,true);assert.ok(check.name);return check.name;});
  assert.equal(new Set(names).size,names.length,path+' duplicate check');
  assert.ok(report.sourceSha256&&Object.keys(report.sourceSha256).length,path+' sources');
  for(const [source,recorded] of Object.entries(report.sourceSha256)){
    assert.match(recorded,/^[a-f0-9]{64}$/);assert.equal(sha(source),recorded,path+': stale '+source);
    if(sourceSha256[source])assert.equal(sourceSha256[source],recorded,'mixed source revisions: '+source);
    sourceSha256[source]=recorded;
  }
  sourceSha256[path]=sha(path);suites.push({name,report:path,passed:report.passed,failed:0,checks:report.checks});
}
for(const path of ['src/main.js','src/field-authoring-v18.js','src/field-annotations-v11.js','src/field-library-v12.js','src/compatibility-v8.js','qa/main-dependencies-v17.mjs','qa/collect-v19.mjs','qa/package-v19.py','package.json','build.mjs'])sourceSha256[path]=sha(path);
const report={revision:19,passed:suites.reduce((sum,suite)=>sum+suite.passed,0),failed:0,suites,sourceSha256,
  scope:'Executed owner-feedback v19 behavior: field inspector and atomic gestures, shell masses, surface-bound ink and underpass physics, complete sensor-driven multilevel laps, native Scratch and actual ASA text execution, new AO reference geometry, shaft/power model and articulated/parallel mechanisms. Full historical gate, browser layout, electrical calibration and manufactured hardware are separate.',
  physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/studio-v19.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:19,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
