import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resetMotorTelemetryV19,finalizeMotorTelemetryV19,estimateMotorPowerV19,motorElectricalModelV19} from '../src/motor-telemetry-v19.js';
import {stepDriveModelV17} from '../src/drive-model-v17.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

const checks=[];
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});

check('both motor reporters are finite before the first simulation step',()=>{
  const sim={wheelAngleL:0,wheelAngleR:0};resetMotorTelemetryV19(robotPresetConfig('user'),sim);
  for(const side of ['left','right'])for(const key of ['angleDeg','revolutions','powerW','currentA','rpm','pulses'])assert.equal(sim.motorTelemetry[side][key],0);
});

check('signed shaft angle, revolutions and 20-slot count agree without double integration',()=>{
  const robot=robotPresetConfig('user'),sim={wheelAngleL:0,wheelAngleR:0};resetMotorTelemetryV19(robot,sim);
  sim.wheelAngleL=2*Math.PI;sim.wheelAngleR=-Math.PI;finalizeMotorTelemetryV19(robot,sim,.1);
  near(sim.motorTelemetry.left.angleDeg,360);near(sim.motorTelemetry.right.angleDeg,-180);
  near(sim.motorTelemetry.left.revolutions,1);near(sim.motorTelemetry.right.revolutions,-.5);
  assert.equal(sim.motorTelemetry.left.pulses,20);assert.equal(sim.motorTelemetry.right.pulses,-10);
  finalizeMotorTelemetryV19(robot,sim,.1);near(sim.motorTelemetry.left.angleDeg,360);near(sim.motorTelemetry.left.rpm,0);
  assert.equal(sim.motorTelemetry.left.directionSource,'simulated-output-shaft');
});

check('power responds to an explicit load and to PWM, and is zero without power',()=>{
  const robot=robotPresetConfig('user'),raw={voltage:7.4,powered:true,commandLeft:.7,loadRatioLeft:.05};
  const light=estimateMotorPowerV19(robot,'left',raw,12),heavy=estimateMotorPowerV19(robot,'left',{...raw,loadRatioLeft:.8},12);
  assert.ok(heavy.powerW>light.powerW&&light.powerW>0);
  assert.ok(estimateMotorPowerV19(robot,'left',{...raw,commandLeft:1},0).powerW>estimateMotorPowerV19(robot,'left',{...raw,commandLeft:.3},0).powerW);
  assert.equal(estimateMotorPowerV19(robot,'left',{...raw,powered:false},12).powerW,0);
  assert.equal(estimateMotorPowerV19(robot,'left',{...raw,commandLeft:0},12).powerW,0);
  assert.ok(estimateMotorPowerV19(robot,'left',{...raw,commandLeft:-.7},-12).powerW>0);
  const m=motorElectricalModelV19(robot,'left');assert.equal(m.parameterBasis,'educational-assumptions');near(m.resistanceOhm,m.nominalVoltage/m.stallCurrentA);
});

check('DC response under a real external force slows and consumes more estimated power',()=>{
  const robot=robotPresetConfig('user'),dims={radiusL:.0325,radiusR:.0325,rpmL:200,rpmR:200};
  const run=force=>{const sim={wheelAngleL:0,wheelAngleR:0,pitch:0};resetMotorTelemetryV19(robot,sim);for(let i=0;i<600;i++){
    const velocity=stepDriveModelV17(robot,sim,dims,.8,.8,1/120,{powered:true,externalLoad:force});
    sim.wheelAngleL+=velocity.left/dims.radiusL/120;sim.wheelAngleR+=velocity.right/dims.radiusR/120;finalizeMotorTelemetryV19(robot,sim,1/120);
  }return sim.motorTelemetry;};
  const unloaded=run(0),loaded=run(2);
  assert.ok(loaded.left.rpm<unloaded.left.rpm);assert.ok(loaded.left.powerW>unloaded.left.powerW);
  assert.ok(Number.isFinite(loaded.commandLeft));assert.equal(loaded.powerModel,'educational-dc-v19');
});

check('production fixed-step physics reports the actual wheel angle for both default robots',()=>{
  for(const preset of ['user','round']){
    const state={robot:robotPresetConfig(preset),field:{width:5,depth:5,border:false,start:{x:0,z:0,yaw:0}},objects:[],lines:[],sim:{},circuit:{powered:true}};
    resetSimulation(state);assert.equal(state.sim.motorTelemetry.left.powerW,0);state.sim.running=true;
    for(let i=0;i<120;i++)stepSimulation(state,1/120,{powered:true,speed:.4,pattern:'straight'});
    assert.ok(state.sim.wheelAngleL>0);near(state.sim.motorTelemetry.left.angleDeg,state.sim.wheelAngleL*180/Math.PI);
    near(state.sim.motorTelemetry.right.revolutions,state.sim.wheelAngleR/(Math.PI*2));assert.ok(state.sim.motorTelemetry.left.powerW>0);
    for(const side of ['left','right']){const motor=state.sim.motorTelemetry[side],ppr=preset==='round'?5:20;assert.equal(motor.pulsesPerRevolution,ppr);assert.equal(motor.pulses,Math.trunc(motor.revolutions*ppr));}
    state.sim.running=false;stepSimulation(state,1/120,{powered:true,speed:0,pattern:'straight'});assert.equal(state.sim.motorTelemetry.left.powerW,0);
    resetSimulation(state);assert.equal(state.sim.motorTelemetry.left.revolutions,0);
  }
});

after(()=>{const paths=['src/motor-telemetry-v19.js','src/encoder-pattern-v20.js','src/drive-model-v17.js','src/physics.js','src/encoder-v19.js','qa/motor-telemetry-v19.test.mjs'];writeFileSync('assets/validation/motor-telemetry-v19.json',JSON.stringify({revision:19,suite:'motor-telemetry',passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,scope:'Executed shaft telemetry and production DC/fixed-step mechanics; power parameters are educational assumptions, no physical electrical calibration.',checks,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))},null,2)+'\n');});
