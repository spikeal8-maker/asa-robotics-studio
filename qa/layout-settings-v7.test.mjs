import assert from 'node:assert/strict';
import {normalizeAssemblySettings,readAssemblySettings,migrateStarterLayoutV7} from '../src/layout-settings-v6.js';

const results=[];
const test=(name,fn)=>{fn();results.push(name);};
test('v7 defaults use inset line sensors and keep the parked servo at zero',()=>{
  const r=normalizeAssemblySettings({parts:{}});assert.equal(r.lineSensorLayout,'inset');assert.equal(r.servoAngle,0);
});
test('v5 servo migration preserves its physical direction',()=>{
  for(const a of [-60,-30,0,45,60])assert.equal(readAssemblySettings({servoAngle:a},5).servoAngle-90,a);
});
test('v7 settings survive serialisation including two independent switches',()=>{
  const r={parts:{powerSwitch:'power-switch',auxSwitch:'power-switch-kcd1'},servoAngle:73,servoLevel:'upper',lineSensorLayout:'inset',rangeMount:'bracket',powerSwitchOn:true,accessoryPowerOn:false};
  const restored=normalizeAssemblySettings({...JSON.parse(JSON.stringify(r)),...readAssemblySettings(r,7)});
  for(const k of ['servoAngle','servoLevel','lineSensorLayout','rangeMount','powerSwitchOn','accessoryPowerOn'])assert.equal(restored[k],r[k],k);
});
test('untouched v6 starter adopts short standoffs without mutating saved data',()=>{
  const old={parts:{chassis:'chassis-user-platform-wide',standoffs:'standoffs-hex-50'},placements:{},lineSensorLayout:'narrow'};
  const r=migrateStarterLayoutV7(old,6);assert.equal(r.parts.standoffs,'standoffs-hex-30');assert.equal(r.lineSensorLayout,'inset');assert.equal(old.parts.standoffs,'standoffs-hex-50');
});
test('manual placements and alternative standoff selections are preserved',()=>{
  const old={parts:{chassis:'chassis-user-platform',standoffs:'standoffs-hex-50'},placements:{battery:{z:.04}},lineSensorLayout:'wide'};
  assert.deepEqual(migrateStarterLayoutV7(old,6),old);
  assert.equal(migrateStarterLayoutV7({parts:{chassis:'chassis-user-platform',standoffs:'standoffs-hex-70'}},6).parts.standoffs,'standoffs-hex-70');
});
test('removing switches cannot leave hidden power disconnection',()=>{
  const r=normalizeAssemblySettings({parts:{},powerSwitchOn:false,accessoryPowerOn:false});assert.equal(r.powerSwitchOn,true);assert.equal(r.accessoryPowerOn,true);
});
test('old range breadboard variant migrates to the single direct bracket',()=>{
  assert.equal(readAssemblySettings({rangeMount:'breadboard'},6).rangeMount,'bracket');
  assert.equal(normalizeAssemblySettings({rangeMount:'breadboard',parts:{}}).rangeMount,'bracket');
});
console.log(JSON.stringify({passed:results.length,checks:results}));
