import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {circuitLayoutV14,createCircuitV14,MANIPULATOR_PIN_MAP_V15} from '../src/electronics-view-v14.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';

const checks=[],failures=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,message:error.message});throw error;}});
const eps=1e-6;
function intersects(a,b,c){
  if(Math.abs(a[0]-b[0])<eps)return a[0]>c.x+eps&&a[0]<c.x+c.w-eps&&Math.min(a[1],b[1])<c.y+c.h-eps&&Math.max(a[1],b[1])>c.y+eps;
  if(Math.abs(a[1]-b[1])<eps)return a[1]>c.y+eps&&a[1]<c.y+c.h-eps&&Math.min(a[0],b[0])<c.x+c.w-eps&&Math.max(a[0],b[0])>c.x+eps;
  assert.fail('a routed wire contains a diagonal');
}
function verifyRoutes(layout){
  for(const wire of layout.wires){
    assert.equal(wire.routingWarning,undefined,wire.id+' routes successfully');const points=[wire.from,...wire.via,wire.to];assert.ok(points.flat().every(Number.isFinite));
    for(let i=1;i<points.length;i++)for(const component of layout.components){
      if((i===1&&component.id===wire.fromComponent)||(i===points.length-1&&component.id===wire.toComponent))continue;
      assert.equal(intersects(points[i-1],points[i],component),false,wire.id+' must not cross '+component.id+' body');
    }
  }
}
check('robot routes avoid every SVG body and keep the six L298N control pin mappings exact',()=>{
  const layout=circuitLayoutV14({robot:robotPresetConfig('user')});verifyRoutes(layout);
  for(const [pin,input]of [[5,'ENA'],[6,'ENB'],[4,'IN1'],[7,'IN2'],[8,'IN3'],[12,'IN4']]){
    const wire=layout.wires.find(w=>w.id==='D'+pin);assert.deepEqual(wire.from,layout.point('board',String(pin)));assert.deepEqual(wire.to,layout.point('driver',input));
  }
  assert.equal(layout.wires.find(w=>w.id==='battery-vin').net,'VIN');assert.equal(layout.wires.find(w=>w.id==='logic-5v').net,'5V');assert.notEqual(layout.wires.find(w=>w.id==='motor-left-0').net,'VIN');
  measurements.robotWireCount=layout.wires.length;
});
check('routing supports three line sensors, PING and all supported battery holder proportions',()=>{
  for(const b of [{batteryType:'9v',voltage:9},...Array.from({length:4},(_,i)=>({batteryType:'aa',count:[3,4,6,8][i],voltage:[4.5,6,9,12][i]}))]){
    const config=robotPresetConfig('user');config.specs={...config.specs,battery:b};config.lineSensorCount=3;config.parts.sensor='sensor-ping3';
    const layout=circuitLayoutV14({robot:config});verifyRoutes(layout);assert.equal(layout.components.filter(c=>c.id==='line-sensor').length,3);assert.ok(!layout.wires.some(w=>w.id==='D10'),'three-pin PING does not gain an invented echo pin');
  }
});
check('both stationary arms expose four joint servo signals and a separate gripper, with no wheel circuitry',()=>{
  assert.deepEqual(MANIPULATOR_PIN_MAP_V15,{joints:[3,5,6,9],gripper:10});
  for(const kind of ['articulated','parallel']){
    const layout=circuitLayoutV14({robot:{manipulator:{kind}}});verifyRoutes(layout);assert.equal(layout.mode,'manipulator');assert.equal(layout.components.filter(c=>c.asset==='servo-motor').length,5);
    assert.ok(!layout.components.some(c=>['l298n-motor-driver','gearmotor','ultrasonic-hc-sr04','line-sensor-ky033'].includes(c.asset)));
    for(const [i,pin]of [3,5,6,9,10].entries()){
      const id=i===4?'gripper':'joint-'+(i+1),signal=layout.wires.find(w=>w.id===id+'-signal'),power=layout.wires.find(w=>w.id===id+'-power'),ground=layout.wires.find(w=>w.id===id+'-ground');
      assert.deepEqual(signal.fromRef,['board',String(pin)]);assert.deepEqual(signal.toRef,[id,'SIGNAL']);assert.deepEqual(signal.from,layout.point('board',String(pin)));assert.deepEqual(signal.to,layout.point(id,'SIGNAL'));
      assert.deepEqual(power.fromRef,['arm-power','VCC']);assert.deepEqual(ground.fromRef,['arm-power','GND']);assert.deepEqual(ground.toRef,[id,'GND']);assert.equal(power.net,'5V');assert.equal(ground.net,'GND');
    }
    assert.deepEqual(layout.wires.find(w=>w.id==='arduino-common-ground').toRef,['board','GND']);measurements[kind+'WireCount']=layout.wires.length;
  }
});
check('SVG wires sit below component art, with explicit terminal marks above and no false crossover dots',()=>{
  const events=new Map(),container={classList:{add(){},remove(){},toggle(){}},querySelector(){return null;},querySelectorAll(){return[];},addEventListener(k,fn){events.set(k,fn);},removeEventListener(k){events.delete(k);}},state={robot:robotPresetConfig('user'),circuit:{powered:true},sim:{},program:{control:'arduino'}},view=createCircuitV14(container,{state});
  const html=container.innerHTML;assert.ok(html.indexOf('class="circuit-wires"')<html.indexOf('class="circuit-components"'));assert.ok(html.indexOf('class="circuit-components"')<html.indexOf('class="circuit-terminals"'));
  const wireLayer=html.slice(html.indexOf('class="circuit-wires"'),html.indexOf('class="circuit-components"'));assert.ok(wireLayer.includes('stroke="#fff"'));assert.ok(!wireLayer.includes('<circle'),'crossovers do not pretend to be electrical junctions');
  assert.equal((html.match(/data-terminal-wire=/g)||[]).length,28);assert.ok(html.includes('data:image/svg+xml;charset=utf-8,'),'uses original ASA Lab artwork');
  view.setState({...state,sim:{running:true,left:.3}});assert.equal(container.innerHTML,html,'telemetry does not reroute or rebuild all SVG');
  view.setState({...state,robot:{manipulator:{kind:'parallel',angles:[0,35,20,0],gripper:.6}}});assert.ok(container.innerHTML.includes('Схема манипулятора'));assert.ok(!container.innerHTML.includes('data-part="driver"'));assert.equal((container.innerHTML.match(/data-joint-readout=/g)||[]).length,5);assert.ok(!container.innerHTML.includes('>joint-1-power</text>'));
  view.dispose();assert.equal(events.size,0);assert.equal(container.innerHTML,'');
});
after(()=>{
  const paths=['src/electronics-view-v14.js','src/circuit-routing-v15.js','qa/electronics-v15.test.mjs'];
  writeFileSync('assets/validation/electronics-v15.json',JSON.stringify({revision:15,suite:'electronics',passed:checks.length,failed:failures.length,checks,failures,measurements,physicalDeviceTest:false,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))},null,2)+'\n');
});
