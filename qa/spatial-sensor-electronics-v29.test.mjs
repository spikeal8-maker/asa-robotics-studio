import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {getSensorLayoutV27,makeSensorLayoutV27} from '../src/sensor-layout-v27.js';
import {circuitLayoutV14,createCircuitV14} from '../src/electronics-view-v14.js';
import {electronicsArtV14} from '../src/electronics-art-v14.js';

const paths=['src/electronics-view-v14.js','src/circuit-routing-v15.js','src/electronics-art-v14.js','src/sensor-layout-v27.js','src/catalog.js','qa/spatial-sensor-electronics-v29.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(paths.map(path=>[path,sha(path)])),checks=[],measurements={layouts:[],assetPads:[]};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const near=(a,b,tolerance=1e-4)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
function state({kit='user',part='sensor-ping3',counts={front:1,left:1,right:1,rear:1},rear=2,front=2,line='lineSensor-tcrt5000-analog'}={}){
 const robot=normalizeRobot({parts:{...kitParts(kit),lineSensor:line},lineSensorCount:front,lineSensorLayout:'terrain',roundLineLayout:'terrain'}),proposal=makeSensorLayoutV27(robot,{rangeCounts:counts,rangePart:part,rearLineCount:rear});assert.equal(proposal.valid,true,JSON.stringify(proposal.issues));robot.sensorLayoutV27=proposal.layout;return {robot,sim:{},circuit:{powered:true,sensorConnected:true,lineSensorConnected:true},program:{control:'arduino'}};
}
function render(s){const dom=new JSDOM('<main/>',{pretendToBeVisual:true}),host=dom.window.document.querySelector('main'),selected=[],view=createCircuitV14(host,{state:s,onSelect:value=>selected.push(value)});return {dom,host,view,selected};}
function crossing(a,b,c){if(Math.abs(a[0]-b[0])<1e-6)return a[0]>c.x+1e-6&&a[0]<c.x+c.w-1e-6&&Math.min(a[1],b[1])<c.y+c.h-1e-6&&Math.max(a[1],b[1])>c.y+1e-6;if(Math.abs(a[1]-b[1])<1e-6)return a[1]>c.y+1e-6&&a[1]<c.y+c.h-1e-6&&Math.min(a[0],b[0])<c.x+c.w-1e-6&&Math.max(a[0],b[0])>c.x+1e-6;assert.fail('non-orthogonal route');}
function verifyRoutes(layout){
 const bounds=layout.viewBox.split(' ').map(Number);for(const wire of layout.wires){assert.equal(wire.routingWarning,undefined,wire.id);const points=[wire.from,...wire.via,wire.to];assert.ok(points.flat().every(Number.isFinite));for(const p of points){assert.ok(p[0]>=bounds[0]&&p[0]<=bounds[0]+bounds[2]);assert.ok(p[1]>=bounds[1]&&p[1]<=bounds[1]+bounds[3],`${wire.id} outside viewBox: ${p}`);}for(let i=1;i<points.length;i++)for(const c of layout.components){if(i===1&&c.id===wire.fromComponent||i===points.length-1&&c.id===wire.toComponent)continue;assert.equal(crossing(points[i-1],points[i],c),false,wire.id+' crosses '+c.id);}}
 for(let i=0;i<layout.components.length;i++)for(let j=i+1;j<layout.components.length;j++){const a=layout.components[i],b=layout.components[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,a.id+' overlaps '+b.id);}
}

check('rear line channels retain indices3/4 and do not invent a third front sensor or A2 wire',()=>{
 for(const kit of ['user','round']){const s=state({kit}),before=JSON.stringify(s),layout=circuitLayoutV14(s),parts=layout.components.filter(c=>c.selectionId==='line-sensor');assert.deepEqual(parts.map(c=>[c.channelId,c.instance]),[['line-front-1',0],['line-front-2',1],['line-rear-1',3],['line-rear-2',4]]);assert.deepEqual(layout.pinMap.line,['A0','A1',null,'A3','A4']);assert.equal(layout.components.some(c=>c.id==='line-front-3'),false);assert.equal(layout.wires.some(w=>w.sensorKind==='line'&&w.fromRef?.[1]==='A2'),false);for(const pin of ['A3','A4']){const wire=layout.wires.find(w=>w.sensorKind==='line'&&w.fromRef?.[1]===pin);assert.deepEqual(wire.from,layout.point('board',pin));assert.deepEqual(wire.from,layout.point('board',Number(pin.slice(1))+14));assert.equal(wire.output,'AO');}assert.equal(JSON.stringify(s),before);verifyRoutes(layout);measurements.layouts.push({kit,ranges:4,rear:2,components:layout.components.length,wires:layout.wires.length,indices:parts.map(c=>c.instance)});}
});

check('the real third front channel remains visible together with two rear channels',()=>{
 const s=state({front:3}),layout=circuitLayoutV14(s),{dom,host,view}=render(s);try{assert.deepEqual(layout.pinMap.line,['A0','A1','A2','A3','A4']);assert.equal(host.querySelectorAll('[data-part="line-sensor"]').length,5);assert.equal(host.querySelector('[data-sensor-channel="line-front-3"]').classList.contains('is-missing'),false);assert.ok(host.querySelector('[data-wire="line-front-3-signal"]'));}finally{view.dispose();dom.window.close();}
});

check('eight PING modules have independent SIG nets and no fabricated ECHO pins',()=>{
 const s=state({counts:{front:2,left:2,right:2,rear:2},rear:0}),layout=circuitLayoutV14(s),channels=getSensorLayoutV27(s.robot).ranges;assert.equal(channels.length,8);assert.equal(new Set(layout.components.map(c=>c.id)).size,layout.components.length);verifyRoutes(layout);
 for(const channel of channels){const component=layout.components.find(c=>c.id===channel.id),signals=layout.wires.filter(w=>w.channelId===channel.id&&w.signal);assert.equal(component.asset,'ultrasonic-sensor');assert.deepEqual(Object.keys(component.terminals).sort(),['GND','SIG','VCC']);assert.equal(signals.length,1);assert.deepEqual(signals[0].fromRef,['board',channel.pins.signal]);assert.deepEqual(signals[0].toRef,[channel.id,'SIG']);assert.deepEqual(signals[0].from,layout.point('board',channel.pins.signal));assert.deepEqual(signals[0].to,component.terminals.SIG);assert.equal(layout.wires.filter(w=>w.channelId===channel.id).length,3);}
 measurements.layouts.push({ranges:8,rear:0,components:layout.components.length,wires:layout.wires.length,pins:channels.map(c=>c.pins.signal),scope:'maximum pin/netlist stress; physical mount admission is separately checked by the constructor'});
});

check('mixed HC-SR04 and PING wiring follows every actual assigned digital or analog pin',()=>{
 const s=state();s.robot.sensorLayoutV27={version:1,rearLineCount:2,ranges:[{id:'range-front-1',part:'sensor-hcsr04',pins:{trig:'9',echo:'10'},connected:true},{id:'range-left-1',part:'sensor-ping3',pins:{signal:'2'},connected:true},{id:'range-right-1',part:'sensor-ping3',pins:{signal:'11'},connected:true},{id:'range-rear-1',part:'sensor-hcsr04',pins:{trig:'A2',echo:'A5'},connected:true}]};assert.equal(getSensorLayoutV27(s.robot).valid,true);const layout=circuitLayoutV14(s);verifyRoutes(layout);assert.equal(layout.wires.filter(w=>w.sensorKind==='range'&&w.signal).length,6);for(const channel of s.robot.sensorLayoutV27.ranges)for(const [role,pin]of Object.entries(channel.pins)){const wire=layout.wires.find(w=>w.id===channel.id+'-'+role);assert.deepEqual(wire.from,layout.point('board',pin));assert.deepEqual(wire.fromRef,['board',pin]);assert.equal(wire.toRef[1],role==='signal'?'SIG':role.toUpperCase());}assert.deepEqual(layout.pinMap.ranges['range-rear-1'],{trig:'A2',echo:'A5'});
});

check('new Uno signal endpoints coincide with the unmodified embedded SVG header pad centres',()=>{
 const s=state(),layout=circuitLayoutV14(s),board=layout.components.find(c=>c.id==='board'),svg=decodeURIComponent(electronicsArtV14('arduino-uno').split(',').slice(1).join(',')),dom=new JSDOM(svg,{contentType:'image/svg+xml'});try{
  for(const [pin,id]of [['2','rect54'],['11','rect26'],['A3','rect247'],['A4','rect250'],['A5','rect253']]){const rect=dom.window.document.getElementById(id);let x=Number(rect.getAttribute('x')||0)+Number(rect.getAttribute('width'))/2,y=Number(rect.getAttribute('y')||0)+Number(rect.getAttribute('height'))/2;for(let p=rect.parentElement;p;p=p.parentElement){const t=p.getAttribute('transform');if(!t)continue;const match=/^translate\(\s*([-\d.]+)[, ]+([-\d.]+)\s*\)$/.exec(t);assert.ok(match,t);x+=Number(match[1]);y+=Number(match[2]);}const actual=layout.point('board',pin);near(actual[0],board.x+board.w*x/992,.0002);near(actual[1],board.y+board.h*y/741,.0002);measurements.assetPads.push({pin,svgRect:id,svgPixels:[x,y],diagramPoint:actual});}
 }finally{dom.window.close();}
});

check('disconnection hides only the matching fixed signal and power nets; global flags remain independent',()=>{
 const s=state(),{dom,host,view}=render(s);try{
  s.robot.sensorLayoutV27.ranges.find(c=>c.id==='range-left-1').connected=false;view.setState(s);assert.equal(host.querySelectorAll('[data-wire^="range-left-1-"]').length,0);assert.equal(host.querySelectorAll('[data-wire^="range-right-1-"]').length,3);assert.match(host.querySelector('[data-sensor-channel="range-left-1"]').getAttribute('aria-label'),/отключён/);
  s.circuit.sensorConnected=false;view.setState(s);assert.equal(host.querySelectorAll('[data-wire^="range-"]').length,0);assert.equal(host.querySelectorAll('[data-wire^="line-rear-"]').length,6);assert.ok(host.querySelector('[data-wire="D5"]'));
  s.circuit.sensorConnected=true;s.circuit.lineSensorConnected=false;view.setState(s);assert.ok(host.querySelector('[data-wire="range-front-1-signal"]'));assert.equal(host.querySelectorAll('[data-wire^="line-front-"]').length,0);assert.equal(host.querySelectorAll('[data-wire^="line-rear-"]').length,0);
 }finally{view.dispose();dom.window.close();}
});

check('same-object pin edits reroute once while live telemetry preserves SVG identity and keyboard focus',()=>{
 const s=state(),{dom,host,view}=render(s);try{
  const original=host.querySelector('svg'),button=host.querySelector('[data-sensor-channel="range-left-1"]');button.focus();s.sim={time:2,running:true,distance:.2,rangeSensorsV27:{'range-left-1':{distance:.42}},left:.3};view.setState(s);assert.equal(host.querySelector('svg'),original);assert.equal(dom.window.document.activeElement,button);
  const before=host.querySelector('[data-wire="range-left-1-signal"] path').getAttribute('d');s.robot.sensorLayoutV27.ranges.find(c=>c.id==='range-left-1').pins.signal='A5';view.setState(s);assert.notEqual(host.querySelector('svg'),original);const wire=host.querySelector('[data-wire="range-left-1-signal"]'),actual=circuitLayoutV14(s).point('board','A5');assert.notEqual(wire.querySelector('path').getAttribute('d'),before);assert.ok(wire.querySelector('path').getAttribute('d').startsWith('M'+actual.map(v=>v.toFixed(2)).join(' ')));assert.match(wire.textContent,/A5/);const current=host.querySelector('svg');view.setState(s);assert.equal(host.querySelector('svg'),current);
 }finally{view.dispose();dom.window.close();}
});

check('native selection carries a stable channel ID and line index through the existing keyboard/click delegation',()=>{
 const s=state(),{dom,host,view,selected}=render(s);try{
  const range=host.querySelector('[data-sensor-channel="range-rear-1"]'),line=host.querySelector('[data-sensor-channel="line-rear-2"]');range.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));line.focus();line.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));assert.deepEqual(selected,[{kind:'part',id:'sensor',sensorChannelId:'range-rear-1'},{kind:'part',id:'line-sensor',sensorChannelId:'line-rear-2',sensorIndex:4}]);assert.equal(range.getAttribute('role'),'button');assert.equal(line.getAttribute('tabindex'),'0');view.dispose();line.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));assert.equal(selected.length,2);assert.equal(host.innerHTML,'');
 }finally{view.dispose();dom.window.close();}
});

check('invalid imported wiring is explained without NaN endpoints or a live fabricated connection',()=>{
 const s=state();s.robot.sensorLayoutV27.ranges[1].pins.signal='<bad>';const layout=circuitLayoutV14(s),{dom,host,view}=render(s);try{assert.ok(layout.sensorIssues.some(i=>i.code==='pin-invalid'));assert.ok(layout.wires.every(w=>[w.from,...w.via,w.to].flat().every(Number.isFinite)));assert.equal(host.querySelectorAll('[data-wire^="range-left-1-"]').length,0);assert.match(host.querySelector('[role=alert]').textContent,/допустимый вывод/);assert.doesNotMatch(host.innerHTML,/NaN|undefined/);assert.equal(host.querySelector('bad'),null);}finally{view.dispose();dom.window.close();}
});

check('empty explicit sensors expose no phantom range or line modules and captions list only installed pins',()=>{
 const s=state({counts:{front:0,left:0,right:0,rear:0},rear:0,line:null}),layout=circuitLayoutV14(s),{dom,host,view}=render(s);try{assert.equal(layout.components.some(c=>c.channelId),false);assert.deepEqual(layout.pinMap.ranges,{});assert.deepEqual(layout.pinMap.line,[]);assert.equal(layout.pinMap.trig,null);assert.equal(layout.pinMap.echo,null);assert.match(host.querySelector('.circuit-info').textContent,/Дальномеры: не установлены\. Линия: не установлена/);assert.equal(host.querySelectorAll('[data-sensor-channel]').length,0);}finally{view.dispose();dom.window.close();}
 const legacy=state();delete legacy.robot.sensorLayoutV27;const v=render(legacy);try{const info=v.host.querySelector('.circuit-info').textContent;assert.match(info,/A0 AO/);assert.match(info,/A1 AO/);assert.doesNotMatch(info,/A2/);}finally{v.view.dispose();v.dom.window.close();}
});

after(()=>{const staleSources=paths.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);writeFileSync('assets/validation/spatial-sensor-electronics-v29.json',JSON.stringify({revision:29,suite:'spatial-sensor-electronics',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Actual fixed-layout netlist/routing, visible SVG pad coordinates, native DOM selection/disconnection/cache invalidation. Existing arms/legacy routing are separately exercised by electronics-v15. No free-form electrical solver, calibrated device behaviour, physical mount admission, touch or real browser readability claim.'},null,2)+'\n');});
