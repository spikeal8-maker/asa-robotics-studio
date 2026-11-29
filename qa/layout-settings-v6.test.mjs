import assert from 'node:assert/strict';
import { normalizeAssemblySettings, readAssemblySettings } from '../src/layout-settings-v6.js';

const checks=[];
const test=(name,run)=>{run();checks.push(name);};

test('v5 angle migration preserves physical forward and side directions',()=>{
  for(const oldAngle of [-60,-30,0,45,60]){
    const next=readAssemblySettings({servoAngle:oldAngle},5);
    assert.equal(next.servoAngle-90,oldAngle);
  }
});

test('a saved v6 assembly keeps both levels, mount patterns and independent switches',()=>{
  const project={parts:{powerSwitch:'power-switch',auxSwitch:'power-switch-kcd1'},servoAngle:0,servoLevel:'upper',lineSensorLayout:'wide',rangeMount:'breadboard',powerSwitchOn:true,accessoryPowerOn:false};
  const restored=normalizeAssemblySettings({...JSON.parse(JSON.stringify(project)),...readAssemblySettings(project,6)});
  for(const key of ['servoAngle','servoLevel','lineSensorLayout','rangeMount','powerSwitchOn','accessoryPowerOn'])assert.equal(restored[key],project[key],key);
  assert.equal(restored.servoAngle,0,'parked zero must not be replaced by the forward position');
});

test('invalid project choices use known mechanical modes and limit servo travel',()=>{
  const restored=normalizeAssemblySettings({servoAngle:900,servoLevel:'roof',lineSensorLayout:'unknown',rangeMount:'unknown'});
  assert.equal(restored.servoAngle,180);
  assert.equal(restored.servoLevel,'lower');
  assert.equal(restored.lineSensorLayout,'narrow');
  assert.equal(restored.rangeMount,'bracket');
  assert.equal(readAssemblySettings({servoAngle:'bad'},6).servoAngle,0);
});

test('removing an optional switch cannot leave a hidden disconnected circuit',()=>{
  const restored=normalizeAssemblySettings({parts:{powerSwitch:null,auxSwitch:null},powerSwitchOn:false,accessoryPowerOn:false});
  assert.equal(restored.powerSwitchOn,true);
  assert.equal(restored.accessoryPowerOn,true);
});

console.log(JSON.stringify({passed:checks.length,checks}));
