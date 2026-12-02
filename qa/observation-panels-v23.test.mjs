import {drawingPreviewKindsV21} from '../src/drawing-view-v21.js';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {observationSnapshotV23,observationHeaderMarkupV23,createObservationPickerV23,updateObservationPanelsV23,OBSERVATION_KINDS_V23} from '../src/observation-panels-v23.js';
import {studioHelpMarkupV23} from '../src/studio-help-v23.js';
import {recordCourseStopV21,invalidateDisplacedCourseStopV21} from '../src/course-results-v21.js';
import {makeFieldObject} from '../src/field-catalog-v9.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';

const files=['src/observation-panels-v23.js','src/line-sensor-v18.js','src/line-sensor-v19.js','src/manipulator-inputs-v20.js','src/program-runtime-v14.js','src/robot-presets-v14.js','src/observation-panels-v23.css','src/studio-help-v23.js','src/main.js','src/drawing-view-v21.js','src/course-results-v21.js','src/field-runtime-v9.js','src/field-zones-v17.js','src/field-decal-projection-v23.js','src/field-start-v18.js','qa/observation-panels-v23.test.mjs'];
const sha=f=>createHash('sha256').update(readFileSync(f)).digest('hex'),sourceSha256=Object.fromEntries(files.map(f=>[f,sha(f)])),checks=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(e){checks.push({name,passed:false,error:e.message});throw e;}});
const state=()=>({robot:{...robotPresetConfig('user'),inputs:{keyboard:false,pointer:false}},circuit:{powered:true,sensorConnected:true},field:{preset:'lab'},program:{mode:'cpp'},objects:[{id:'finish',type:'zone',zoneType:'finish',x:0,z:0,y:0,width:.3,depth:.3,height:.001},{id:'cp',type:'zone',zoneType:'checkpoint'}],sim:{time:5,running:true,paused:false,left:0,right:0,x:0,y:0,z:0,course:{started:true,passed:['cp'],finished:true,motionObserved:true,moving:true,events:[],elapsed:5},motorTelemetry:{powerModel:'educational-dc-v19',left:{rpm:12,angleDeg:30,powerW:.24,powerIsEstimate:true},right:{rpm:-6,angleDeg:-20,powerW:.12,powerIsEstimate:true}},distance:.35,lineReflectance:[.1,.8]}});
const fact=(kind,s,key)=>observationSnapshotV23(kind,s).find(f=>f.key===key);
check('field pane separates finish registration from actual program stop and never writes state',()=>{
 const s=state(),before=JSON.stringify(s);assert.equal(fact('field',s,'finish').text,'Ф ✓');assert.equal(fact('field',s,'stop').text,'Стоп —');assert.deepEqual(observationSnapshotV23('field',s).map(x=>x.key),['zones','finish','stop']);assert.equal(JSON.stringify(s),before);
 s.sim.course.moving=false;s.sim.course.stop={source:'program',insideFinish:true,finishAccepted:true};assert.equal(fact('field',s,'stop').text,'Стоп ✓');
 s.sim.course.stop.insideFinish=false;assert.equal(fact('field',s,'stop').text,'Стоп !');s.sim.course.stop.source='manual';assert.equal(fact('field',s,'stop').text,'Ручн.');s.sim.paused=true;assert.equal(fact('field',s,'stop').text,'Пауза');
});
check('robot shows actual shaft rpm, direction and readings rather than requested drive',()=>{
 const s=state();s.sim.left=100;s.sim.motorTelemetry.left.rpm=0;assert.equal(fact('robot',s,'left-rpm').text,'Л 0 об/мин');assert.equal(fact('robot',s,'right-rpm').text,'П -6 об/мин');assert.equal(fact('robot',s,'distance').text,'Д 35 см');assert.equal(fact('robot',s,'line-0-reflection').value,102);assert.equal(fact('robot',s,'line-1-reflection').value,818);s.circuit.sensorConnected=false;assert.equal(fact('robot',s,'distance').text,'Д — см');
});
check('electronics labels model power as estimate and does not invent unknown arm consumption',()=>{
 const s=state();assert.equal(fact('electronics',s,'watts').text,'≈0,4 Вт');assert.match(fact('electronics',s,'watts').detail,/оценка|оценк|Оценка/);s.robot.batteryVoltage=0;assert.equal(fact('electronics',s,'power').text,'Пит. —');assert.equal(fact('electronics',s,'watts').text,'≈0,0 Вт');s.robot.batteryVoltage=6;s.circuit.powered=false;assert.equal(fact('electronics',s,'watts').text,'≈0,0 Вт');s.robot.manipulator={angles:[0,45,15],targets:[0,45,15],tool:'pen'};assert.equal(fact('electronics',s,'watts').text,'— Вт');
});
check('arm and drawing report real pose, sensors and physical pen strokes',()=>{
 const s=state();s.robot.manipulator={angles:[0,20,10],targets:[0,50,10],gripper:.5,tool:'suction',sensors:{distance:true,color:true}};s.sim.manipulatorSensors={distanceCm:12.5,colorHit:true,color:{r:2,g:4,b:8}};assert.equal(fact('robot',s,'arm').text,'Движение');assert.equal(fact('robot',s,'tool').text,'Вакуум');assert.equal(fact('robot',s,'tool').detail,'Присоска выключена');s.robot.manipulator.toolActive=true;assert.equal(fact('robot',s,'tool').detail,'Присоска включена');assert.equal(fact('robot',s,'distance').value,12.5);assert.deepEqual(['r','g','b'].map(channel=>fact('robot',s,'color-'+channel).value),[2,4,8]);s.sim.penStrokes=[{points:[{x:0,y:0},{x:1,y:1}]},{points:[{x:2,y:1}]}];assert.equal(fact('drawing',s,'strokes').text,'2 штр.');assert.equal(fact('drawing',s,'points').text,'3 точ.');
});
check('program status distinguishes error, pause, waiting and completion with actual serial count',()=>{
 const s=state();s.sim.programRuntime={clock:4,waiting:2,serial:['one','two']};assert.equal(fact('program',s,'state').text,'Ожид.');assert.match(fact('program',s,'clock').detail,/2$/);s.sim.paused=true;assert.equal(fact('program',s,'state').text,'Пауза');s.sim.programRuntime.error='Строка 3';assert.equal(fact('program',s,'state').detail,'Строка 3');s.sim.programRuntime={done:true};s.sim.running=false;s.sim.paused=false;assert.equal(fact('program',s,'state').text,'Готово');
});
function domHarness(){
 const dom=new JSDOM('<main><section data-preview-kind="field" class="is-collapsed">'+observationHeaderMarkupV23('field',0)+'</section></main><button id="outside">Outside</button>',{pretendToBeVisual:true}),doc=dom.window.document,root=doc.querySelector('main'),calls=[],api=createObservationPickerV23(root,{onSelect:(...args)=>calls.push(args)});
 return {dom,doc,root,calls,api,button:root.querySelector('[data-preview-picker]'),close(){api.dispose();dom.window.close();}};
}
check('collapsed pane icon opens five pictorial choices outside the clipped pane',()=>{
 const h=domHarness();try{h.button.click();const menu=h.doc.querySelector('[role=menu]');assert.equal(menu.parentElement,h.doc.body);assert.deepEqual([...menu.querySelectorAll('[data-observer-kind]')].map(x=>x.dataset.observerKind),OBSERVATION_KINDS_V23.map(x=>x.id));assert.equal(menu.querySelectorAll('button svg').length>=5,true);menu.querySelector('[data-observer-kind="electronics"]').click();assert.deepEqual(h.calls,[[0,'electronics']]);assert.equal(h.doc.querySelector('[role=menu]'),null);assert.equal(h.doc.activeElement,h.button);}finally{h.close();}
});
check('picker keyboard, outside click and dispose close the portal and listeners',()=>{
 const h=domHarness();try{h.button.click();const key=k=>h.doc.activeElement.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));key('End');assert.equal(h.doc.activeElement.dataset.observerKind,'drawing');key('ArrowDown');assert.equal(h.doc.activeElement.dataset.observerKind,'field');key('Escape');assert.equal(h.doc.activeElement,h.button);assert.equal(h.button.getAttribute('aria-expanded'),'false');h.button.click();key('Tab');assert.equal(h.doc.activeElement,h.button);h.button.click();h.doc.querySelector('#outside').click();assert.equal(h.doc.querySelector('[role=menu]'),null);h.button.click();h.api.dispose();assert.equal(h.doc.querySelector('[role=menu]'),null);h.button.click();assert.equal(h.doc.querySelector('[role=menu]'),null);}finally{h.close();}
});
check('steady telemetry updates preserve DOM nodes and unsafe errors remain plain text',()=>{
 const h=domHarness();try{const s=state();updateObservationPanelsV23(h.root,s);const first=h.root.querySelector('[data-fact]');for(let i=0;i<500;i++)updateObservationPanelsV23(h.root,s);assert.equal(h.root.querySelector('[data-fact]'),first);const host=h.root.querySelector('[data-preview-summary]');host.dataset.previewSummary='program';s.sim.programRuntime={error:'<img src=x onerror=alert(1)>'};updateObservationPanelsV23(h.root,s);assert.equal(host.querySelector('img'),null);assert.equal(host.querySelector('[data-fact="state"]').title,'<img src=x onerror=alert(1)>');}finally{h.close();}
});
check('explicit electronics choice survives the automatic pen observer while old layouts retain drawing',()=>{const s={tab:'field',robot:{manipulator:{tool:'pen'}},layout:{previews:{field:['electronics','robot']},previewExplicit:{}}};assert.deepEqual(drawingPreviewKindsV21(s),['drawing','robot']);s.layout.previewExplicit.field=[true,false];assert.deepEqual(drawingPreviewKindsV21(JSON.parse(JSON.stringify(s))),['electronics','robot']);});
check('global help provides labelled action pictures with program-assigned controls and honest estimates',()=>{
 const dom=new JSDOM(studioHelpMarkupV23());try{assert.equal(dom.window.document.querySelectorAll('.studio-help-card-v23').length,6);for(const card of dom.window.document.querySelectorAll('.studio-help-card-v23'))assert.ok(card.querySelector('svg[role="img"]'));assert.match(dom.window.document.body.textContent,/программ/);assert.match(dom.window.document.body.textContent,/оценка модели/);}finally{dom.window.close();}
});
after(()=>{const staleSources=files.filter(f=>sourceSha256[f]!==sha(f)),passed=checks.filter(x=>x.passed).length;writeFileSync('assets/validation/observation-panels-v23.json',JSON.stringify({revision:23,suite:'observation-panels-v23',passed,failed:checks.length-passed,checks,sourceSha256,staleSources,browserLayoutTest:false,scope:'Read-only status semantics, DOM lifecycle/accessibility, preserved nodes, safe text, pictorial help. Exact browser layout is separate acceptance.'},null,2)+'\n');assert.deepEqual(staleSources,[]);});
