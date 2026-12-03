import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {getSensorLayoutV27,makeSensorLayoutV27} from '../src/sensor-layout-v27.js';
import {sensorLayoutMarkupV29,readSensorLayoutProposalV29,refreshSensorLayoutProposalV29} from '../src/sensor-layout-ui-v29.js';

const paths=['src/sensor-layout-ui-v29.js','src/sensor-layout-v27.js','src/robot-model.js','src/robot-contact-v15.js','src/catalog.js','qa/sensor-layout-ui-v29.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(paths.map(path=>[path,sha(path)])),checks=[],measurements=[];
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const robot=(kit='user')=>normalizeRobot({parts:kitParts(kit),lineSensorCount:2,lineSensorLayout:'terrain',roundLineLayout:'terrain'});
function render(r){const dom=new JSDOM('<main>'+sensorLayoutMarkupV29(r)+'</main>',{pretendToBeVisual:true});return {dom,host:dom.window.document.querySelector('[data-sensor-layout]')};}
function select(host,counts,part='sensor-ping3',rear=0){for(const [side,count]of Object.entries(counts))host.querySelector(`[data-sensor-range-count="${side}"]`).value=String(count);host.querySelector('[data-sensor-range-part]').value=part;host.querySelector('[data-sensor-rear-line-count]').value=String(rear);}

check('legacy markup exposes labelled native controls without writing a project layout',()=>{
 const r=robot(),before=JSON.stringify(r),{dom,host}=render(r);try{
  assert.equal(JSON.stringify(r),before);assert.equal(Object.hasOwn(r,'sensorLayoutV27'),false);assert.equal(host.getAttribute('aria-label'),'Размещение датчиков');assert.equal(host.querySelectorAll('select').length,6);
  assert.deepEqual([...host.querySelectorAll('[data-sensor-range-count]')].map(n=>n.dataset.sensorRangeCount),['front','left','right','rear']);
  for(const control of host.querySelectorAll('select')){assert.ok(control.getAttribute('aria-label'));assert.ok(control.closest('label'));control.focus();assert.equal(dom.window.document.activeElement,control);}
  assert.equal(host.querySelector('[data-sensor-range-count=front]').value,'1');assert.equal(host.querySelector('[data-sensor-rear-line-count]').value,'0');assert.equal(host.querySelector('[data-action]').dataset.action,'sensor-layout-apply');assert.equal(host.querySelector('[data-action]').type,'button');assert.equal(host.querySelector('[role=status]').getAttribute('aria-live'),'polite');
 }finally{dom.window.close();}
});

check('staged four-way PING and rear line selection reports real free pins and measured mount limits on TT/N20',()=>{
 for(const kit of ['user','round']){const r=robot(kit),before=JSON.stringify(r),{dom,host}=render(r);try{
  select(host,{front:1,left:1,right:1,rear:1},'sensor-ping3',2);const proposal=refreshSensorLayoutProposalV29(host,r);assert.equal(proposal.valid,true,JSON.stringify(proposal.issues));assert.equal(JSON.stringify(r),before);assert.equal(Object.hasOwn(r,'sensorLayoutV27'),false);
  assert.equal(proposal.layout.ranges.length,4);assert.equal(proposal.layout.rearLineCount,2);assert.equal(proposal.mountCheck.manufacturingVerified,false);assert.equal(proposal.mountCheck.method,'measured-sensor-and-component-envelopes');assert.equal(host.querySelector('[data-action]').disabled,false);
  const preview=host.querySelector('[data-sensor-layout-preview]');for(const channel of proposal.layout.ranges){assert.equal(channel.part,'sensor-ping3');assert.deepEqual(Object.keys(channel.pins),['signal']);assert.ok(preview.textContent.includes('SIG '+(channel.pins.signal.startsWith('A')?'':'D')+channel.pins.signal));}
  assert.match(preview.textContent,/A3 \/ A4/);assert.match(preview.textContent,/не подтверждены/);assert.match(preview.textContent,/фиксированная логическая схема/);measurements.push({kit,layout:proposal.layout,mountCheck:proposal.mountCheck});
 }finally{dom.window.close();}}
});

check('pin exhaustion disables Apply without dropping any requested channel or modifying the project',()=>{
 const r=robot(),before=JSON.stringify(r),{dom,host}=render(r);try{
  select(host,{front:2,left:2,right:2,rear:2},'sensor-hcsr04',2);const proposal=refreshSensorLayoutProposalV29(host,r);assert.equal(proposal.valid,false);assert.equal(proposal.layout.ranges.length,8);assert.ok(proposal.issues.some(i=>i.code==='pin-invalid'));assert.equal(proposal.mountCheck,null);assert.equal(host.querySelector('[data-action]').disabled,true);assert.match(host.querySelector('[role=status]').textContent,/не указан допустимый вывод/);assert.equal(JSON.stringify(r),before);
 }finally{dom.window.close();}
});

check('real chassis collision and unsupported line holder are visible admission errors',()=>{
 for(const [kit,line,counts,rear,code]of [['rover',null,{front:0,left:1,right:0,rear:0},0,'mount-collision'],['round','lineSensor-qtr1a',{front:1,left:0,right:0,rear:0},1,'line-holder-unsupported']]){
  const r=robot(kit);if(line)r.parts.lineSensor=line;const before=JSON.stringify(r),{dom,host}=render(r);try{
   select(host,counts,'sensor-ping3',rear);const proposal=refreshSensorLayoutProposalV29(host,r);assert.equal(proposal.valid,false);assert.ok(proposal.issues.some(i=>i.code===code),JSON.stringify(proposal.issues));assert.equal(host.querySelector('[data-action]').disabled,true);assert.ok(host.querySelector('.sensor-layout-error'));assert.equal(JSON.stringify(r),before);
  }finally{dom.window.close();}
 }
});

check('mixed types, custom pins and disconnection are preserved when editing only rear line count',()=>{
 const r=robot();r.sensorLayoutV27={version:1,rearLineCount:0,ranges:[{id:'range-left-1',part:'sensor-ping3',pins:{signal:'9'},connected:true},{id:'range-right-1',part:'sensor-hcsr04',pins:{trig:'2',echo:'11'},connected:false}]};assert.equal(getSensorLayoutV27(r).valid,true);const before=JSON.stringify(r),{dom,host}=render(r);try{
  assert.equal(host.querySelector('[data-sensor-range-part]').value,'mixed');host.querySelector('[data-sensor-rear-line-count]').value='2';const proposal=refreshSensorLayoutProposalV29(host,r);assert.equal(proposal.valid,true);assert.deepEqual(proposal.layout.ranges,r.sensorLayoutV27.ranges);assert.equal(proposal.layout.rearLineCount,2);assert.match(host.querySelector('[role=status]').textContent,/отключён/);assert.equal(JSON.stringify(r),before);
 }finally{dom.window.close();}
});

check('refresh preserves native controls, focus and delegated events without a private listener lifecycle',()=>{
 const r=robot(),before=JSON.stringify(r),{dom,host}=render(r);try{
  const controls=[...host.querySelectorAll('select')],rear=host.querySelector('[data-sensor-rear-line-count]');let events=0;host.parentElement.addEventListener('change',()=>{events++;refreshSensorLayoutProposalV29(host,r);});rear.focus();rear.value='1';rear.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(events,1);assert.equal(dom.window.document.activeElement,rear);assert.deepEqual([...host.querySelectorAll('select')],controls);assert.equal(rear.value,'1');for(let i=0;i<5;i++)refreshSensorLayoutProposalV29(host,r);rear.value='2';rear.dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.equal(events,2);assert.equal(dom.window.document.activeElement,rear);assert.equal(JSON.stringify(r),before);
  const source=readFileSync('src/sensor-layout-ui-v29.js','utf8');assert.doesNotMatch(source,/\b(?:requestAnimationFrame|setInterval|setTimeout|addEventListener)\s*\(/);
 }finally{dom.window.close();}
});

check('missing, incomplete and invalid controls fail closed and remain safe to refresh',()=>{
 const r=robot();assert.equal(readSensorLayoutProposalV29(null,r).valid,false);assert.equal(refreshSensorLayoutProposalV29(null,r).issues[0].code,'missing-controls');const {dom,host}=render(r);try{
  const part=host.querySelector('[data-sensor-range-part]');part.value='unknown';assert.equal(refreshSensorLayoutProposalV29(host,r).issues[0].code,'invalid-controls');assert.equal(host.querySelector('[data-action]').disabled,true);part.remove();assert.equal(readSensorLayoutProposalV29(host,r).issues[0].code,'missing-controls');assert.equal(refreshSensorLayoutProposalV29(host,r).valid,false);
 }finally{dom.window.close();}
});

check('invalid imported strings stay inert text and manipulator configuration has no wheel-sensor controls',()=>{
 const r=robot();r.sensorLayoutV27={version:1,ranges:[{id:'range-left-1',part:'<img src=x onerror=alert(1)>',pins:{trig:'2',echo:'11'}}],rearLineCount:0};const {dom,host}=render(r);try{assert.equal(host.querySelector('img,script'),null);assert.ok(host.textContent.includes('<img src=x onerror=alert(1)>'));assert.equal(host.querySelector('[data-action]').disabled,true);}finally{dom.window.close();}
 assert.equal(sensorLayoutMarkupV29({...robot(),manipulator:{kind:'parallel'}}),'');
});

after(()=>{const staleSources=paths.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);writeFileSync('assets/validation/sensor-layout-ui-v29.json',JSON.stringify({revision:29,suite:'sensor-layout-ui',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Native DOM controls, pure staged proposal, real pin allocation and measured model mount guard. JSDOM does not prove 320px geometry, physical touch, actual application undo/save/import or manufacturing fit; controller integration/browser checks are separate.'},null,2)+'\n');});
