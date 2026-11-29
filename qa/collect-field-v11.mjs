import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[],sourceSha256={};
for(const [name,path] of [
 ['scene','assets/validation/scene-v11.json'],
 ['courses','assets/validation/courses-v11.json'],
 ['physics','assets/validation/field-physics-v11.json'],
 ['editor','assets/validation/editor-v11.json'],
]){
 const report=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(report.revision,11,path+' revision');
 assert.equal(report.failed||0,0,path+' must have no failures');
 assert.ok(Number.isInteger(report.passed)&&report.passed>0,path+' must count actual successful checks');
 assert.ok(Array.isArray(report.checks)&&report.checks.length===report.passed,path+' must list every counted check');
 assert.ok(report.checks.every(check=>typeof check==='string'?check.trim().length>0:check?.passed===true&&typeof check.name==='string'),path+' contains an unconfirmed check');
 assert.ok(Object.keys(report.sourceSha256||{}).length,path+' must identify tested source');
 for(const [source,recorded] of Object.entries(report.sourceSha256)){
  assert.equal(sha(source),recorded,path+': stale '+source);
  if(sourceSha256[source])assert.equal(sourceSha256[source],recorded,'different suites tested different source revisions: '+source);
  sourceSha256[source]=recorded;
 }
 sourceSha256[path]=sha(path);
 suites.push({name,passed:report.passed,failed:0,report:path,checks:report.checks});
}
for(const path of ['src/main.js','src/field-ui-v9.js','src/field-v11.css','src/field-v10.css','src/field-v9.css','src/ui-kit.js','qa/collect-field-v11.mjs'])sourceSha256[path]=sha(path);
const report={revision:11,passed:suites.reduce((n,s)=>n+s.passed,0),failed:0,suites,sourceSha256,
 scope:'Executed v11 scene, placement/contact, course-generation and editor-handler checks. Historical suites remain separate and are not counted again here. Browser layout measurements are documented separately. No real robot or native touchscreen test.',
 physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/field-v11.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:11,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
