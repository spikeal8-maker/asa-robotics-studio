import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[],sourceSha256={};
for(const [name,path] of [
 ['physics','assets/validation/physics-v16.json'],
 ['rendering','assets/validation/rendering-v16.json'],
 ['program-simple','assets/validation/program-simple-v16.json'],
 ['manipulator','assets/validation/manipulator-v16.json'],
 ['basketball','assets/validation/basketball-v16.json'],

]){
 const report=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(report.revision,16,path+' revision');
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
for(const path of ['src/main.js','src/index.html','src/studio-v15.css','src/program-scratch-v15.css','src/constructor-ui.js','src/field-library-v12.js','build.mjs','package.json','src/manipulator-v16.css','src/field-decals-v16.js','src/pen-strokes-v16.js','qa/collect-field-v16.mjs','qa/package-v16.py'])sourceSha256[path]=sha(path);
const report={revision:16,passed:suites.reduce((sum,suite)=>sum+suite.passed,0),failed:0,suites,sourceSha256,
 scope:'Immediate cursor placement with bounded swept contacts; tinted Russian checkpoint ink and native GPU depth regression; stationary CAD pose caching; native simple Scratch motor/sensor controls and code generation; closed manipulator linkages and physical contact tools. Browser layout and historical tests are recorded separately. No physical robot benchmark',
 physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/field-v16.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:16,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
