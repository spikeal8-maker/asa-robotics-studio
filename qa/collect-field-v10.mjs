import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[];
const sourceSha256={};
for(const [name,path] of [
 ['interaction','assets/validation/field-interaction-v10.json'],
 ['properties','assets/validation/field-properties-v10.json'],
 ['editor','assets/validation/editor-v10.json'],
]){
 const report=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(report.revision,10,path);
 assert.equal(report.failed||0,0,path);
 assert.ok(report.passed>0&&report.checks.length===report.passed,path+' must list actual successful checks');
 assert.ok(Object.keys(report.sourceSha256||{}).length,path+' must identify tested source');
 for(const [source,recorded] of Object.entries(report.sourceSha256)){
  assert.equal(sha(source),recorded,path+': stale '+source);
  sourceSha256[source]=recorded;
 }
 sourceSha256[path]=sha(path);
 suites.push({name,passed:report.passed,failed:0,report:path,checks:report.checks});
}
for(const path of ['src/main.js','src/field-ui-v9.js','src/field-v10.css','src/field-v9.css','src/ui-kit.js','qa/collect-field-v10.mjs'])sourceSha256[path]=sha(path);
const report={revision:10,passed:suites.reduce((n,s)=>n+s.passed,0),failed:0,suites,sourceSha256,
 scope:'Executed tests of actual editor handlers, interaction geometry, field materials and rigid-body contacts. Browser layout checks are recorded separately. No physical robot or native touchscreen experiment.',
 physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/field-v10.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:10,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
