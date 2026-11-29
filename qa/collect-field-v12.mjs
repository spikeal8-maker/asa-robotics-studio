import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const suites=[],sourceSha256={};
for(const [name,path] of [
 ['fields','assets/validation/fields-v12.json'],
 ['physics','assets/validation/physics-v12.json'],
 ['render','assets/validation/render-v12.json'],
 ['editor','assets/validation/editor-v12.json'],
 ['audio','assets/validation/audio-v12.json'],
]){
 const report=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(report.revision,12,path+' revision');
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
for(const path of ['src/main.js','src/field-ui-v9.js','src/field-v12.css','src/field-manager-ui-v12.js','src/field-audio-v12.js','qa/collect-field-v12.mjs'])sourceSha256[path]=sha(path);
const report={revision:12,passed:suites.reduce((n,s)=>n+s.passed,0),failed:0,suites,sourceSha256,
 scope:'Executed v12 field persistence, library lifecycle, actual editor handlers, servo contacts, trail and feedback rendering, and audio lifecycle checks. Historical suites remain separate and are not counted again here. Browser layout measurements are documented separately. No real robot or native touchscreen test.',
 physicalDeviceTest:false,nativeTouchGestureTest:false};
writeFileSync('assets/validation/field-v12.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({revision:12,passed:report.passed,failed:0,suites:suites.map(({name,passed})=>({name,passed}))}));
