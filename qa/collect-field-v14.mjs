import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[],sourceSha256={};
for(const [name,path] of [
 ['field-world','assets/validation/field-world-v14.json'],
 ['previews','assets/validation/previews-v14.json'],
 ['program','assets/validation/program-v14.json'],
 ['controls','assets/validation/controls-v14.json'],
]){
 const report=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(report.revision,14,path+' revision');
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
for(const path of ['src/main.js','src/index.html','src/field-ui-v9.js','src/field-v14.css','src/editors.js','src/editors.css','build.mjs','package.json','qa/collect-field-v14.mjs','qa/package-v14.py'])sourceSha256[path]=sha(path);
const report={revision:14,passed:suites.reduce((sum,suite)=>sum+suite.passed,0),failed:0,suites,sourceSha256,
 scope:'Executed circular checkpoints, five maze variants, grid placement, coffee-cup contacts, full-robot previews, actual fixed SVG circuit, bounded block runtime, C++/Python generation, route width editing and field-file exchange. Legacy tests and real browser measurements are retained separately and not counted again. No physical robot or native touchscreen experiment.',
 physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/field-v14.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:14,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
