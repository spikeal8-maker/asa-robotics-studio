import assert from 'node:assert/strict';
import { PART_CATALOG,defaultRobotParts,kitParts } from '../src/catalog.js';
import { getInstallationCompatibility as fit,getStandardCompatibilityIssues,getRobotPresetId } from '../src/compatibility-v8.js';
const author={builderMode:'standard',parts:defaultRobotParts()},round={builderMode:'standard',parts:kitParts('round')};
const checks=[];function test(name,fn){fn();checks.push(name);}
test('catalog exposes exactly two standard foundations',()=>{
 const ids=Object.values(PART_CATALOG).filter(p=>p.category==='chassis'&&!p.retired&&!p.hidden&&!p.legacyOnly&&p.visible!==false).map(p=>p.id).sort();assert.deepEqual(ids,['chassis-round-160','chassis-user-platform-wide']);
});
test('both complete standard presets have no fit errors',()=>{
 assert.deepEqual(getStandardCompatibilityIssues(author),[]);assert.deepEqual(getStandardCompatibilityIssues(round),[]);assert.equal(getRobotPresetId(author),'user');assert.equal(getRobotPresetId(round),'round');
});
test('SG90 defaults to its verified mount but the auxiliary mount stays blocked',()=>{
 assert.equal(fit(author,'servo-sg90').allowed,true);assert.equal(fit(author,'servo-sg90','servo').allowed,true);assert.equal(fit(author,'servo-sg90','auxServo').allowed,false);assert.equal(fit(round,'servo-sg90').allowed,false);assert.equal(fit(author,'motor-tt','pair').allowed,true);
});
test('wrong motor body, wheel axle, servo and battery are blocked with explanations',()=>{
 for(const [r,id] of [[author,'motor-n20'],[author,'motor-tt-metal'],[author,'servo-mg996r'],[author,'wheel-n20-42'],[author,'wheel-tt60'],[round,'motor-tt'],[round,'wheel-tt65'],[round,'servo-sg90'],[round,'battery-6aa'],[round,'battery-8aa']]){const result=fit(r,id);assert.equal(result.allowed,false,id);assert.ok(result.reason.length>15,id);}
 for(const id of ['battery-2x18650','battery-3aa','battery-4aa'])assert.equal(fit(round,id).allowed,true,id);
});
test('custom mode is explicit and permits manual placement of alternate hardware',()=>{
 const r={...round,builderMode:'custom'};assert.equal(getRobotPresetId(r),'custom');assert.equal(fit(r,'servo-sg90').allowed,true);assert.deepEqual(getStandardCompatibilityIssues(r),[]);
});
console.log(JSON.stringify({passed:checks.length,checks}));
