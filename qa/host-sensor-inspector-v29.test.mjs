import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {JSDOM} from 'jsdom';
import {getSensorLayoutV27,makeSensorLayoutV27} from '../src/sensor-layout-v27.js';
import {normalizeRobot,kitParts,getComponent,SLOT_LABELS} from '../src/catalog.js';
import {MANIPULATOR_PIN_MAP_V15} from '../src/electronics-view-v14.js';
import {sensorObservationSnapshotV26} from '../src/observation-panels-v23.js';

const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const source=main.slice(main.indexOf('function renderElectronicsInspector('),main.indexOf('function virtualInputsHTMLV21'));
function inspector(robot,circuit={}){
 const html=runInNewContext(source+'\nrenderElectronicsInspector()',{
  state:{robot,circuit,program:{control:'arduino'}},getSensorLayoutV27,getComponent,SLOT_LABELS,MANIPULATOR_PIN_MAP_V15,
  esc:text=>String(text),ib:()=>'',button:()=>'',assemblyIssuesHTML:()=>''
 });
 return new JSDOM(html).window;
}
test('visible pin and module lists agree with every mounted channel and connection state',()=>{
 const robot=normalizeRobot({parts:kitParts('user'),lineSensorCount:2});
 robot.sensorLayoutV27=makeSensorLayoutV27(robot,{rangePart:'sensor-ping3',rangeCounts:{front:2,left:1,right:1,rear:1},rearLineCount:2}).layout;
 const {ranges,lines}=getSensorLayoutV27(robot),state={robot,circuit:{sensorConnected:false},sim:{},program:{}};
 const window=inspector(robot,state.circuit),doc=window.document;
 try{
  const term=label=>[...doc.querySelectorAll('dt')].find(e=>e.textContent===label)?.nextElementSibling?.textContent;
  for(const c of ranges){const label='Дальномер · '+c.label,p=c.pins.signal;assert.equal(term(label),'SIG '+(/^\d+$/.test(p)?'D'+p:p)+' · отключён');assert.ok([...doc.querySelectorAll('li span')].some(e=>e.textContent===label));}
  for(const c of lines)assert.equal(term('Датчик линии · '+c.label),c.pin);
  assert.equal(term('Датчик линии · Спереди · 3'),undefined);
  const keys=new Set(sensorObservationSnapshotV26(state,true).map(f=>f.key));for(const c of ranges)assert.ok(keys.has(c.id));
 }finally{window.close();}
});
test('arm pin list matches arm wiring and excludes wheel channels',()=>{
 const window=inspector({manipulator:{kind:'parallel'}});try{const list=window.document.querySelector('dl').textContent;assert.match(list,/Сустав J4D9/);assert.match(list,/ЗахватD10/);assert.doesNotMatch(list,/колёс|Дальномер/);}finally{window.close();}
});
