import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {labProgramSettingsV21} from '../src/course-lab-v21.js';
import {programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {normalizeProgramV14,stepProgramV14} from '../src/program-runtime-v14.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

// A separate acceptance receipt preserves the completed 129-case input suite.
// This case executes the standard round robot, its rotated AO boards and the
// actual default lab program, including the new ramp and transverse stripe.
const files=['src/robot-presets-v14.js','src/robot-model.js','src/physics.js','src/line-sensor-v19.js','src/program-examples-v21.js','src/program-runtime-v14.js','src/manipulator-inputs-v20.js','src/field-catalog-v9.js','src/course-lab-v21.js','src/course-results-v21.js','src/field-runtime-v9.js','src/field-zones-v17.js','qa/program-lab-round-v21.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)])),checks=[],measurements={};

test('standard round N20 completes the new lab and stops through its own two real AO observations',()=>{
  const name='round N20, visible model-specific lab speed 45, actual terrain optics and own program stop';
  const preset=createFieldPresetV9('lab',{seed:1}),robot=robotPresetConfig('round');
  const settings={...preset.program,...labProgramSettingsV21(robot)};
  const state={...preset,robot,sim:{},circuit:{},program:normalizeProgramV14({...settings,mode:'blocks',control:'simple',textStartMode:'blank',workspace:programExampleWorkspaceV21('line-stop',{robot,settings})})};
  resetSimulation(state);state.sim.running=true;let maxY=0,travel=0,command,stoppedAt=null;
  const drive=dt=>(command=stepProgramV14(state,dt));
  try{
    assert.equal(preset.program.speed,30);assert.equal(settings.speed,45);assert.equal(robot.roundLineLayout,'terrain');
    for(let i=0;i<120*160;i++){
      const before=[state.sim.x,state.sim.z];stepSimulation(state,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});
      travel+=Math.hypot(state.sim.x-before[0],state.sim.z-before[1]);maxY=Math.max(maxY,state.sim.y);
      assert.equal(state.sim.programRuntime.error,null);
      if(command?.left===0&&command?.right===0&&travel>.1){stoppedAt=state.sim.time;break;}
    }
    measurements.course={model:'round N20',seed:1,mode:'blocks',requestedSpeed:settings.speed,defaultTtSpeed:preset.program.speed,stoppedAt,finishTime:state.sim.course.finishTime,stopPose:[state.sim.x,state.sim.y,state.sim.z],maxY,travel,checkpoints:[...state.sim.course.passed],doneAtFirstZero:command?.done,status:state.sim.status};
    assert.ok(stoppedAt!==null,'program did not stop: '+JSON.stringify(measurements.course));
    assert.equal(state.sim.course.finished,true,'program must reach finish before it stops');
    assert.deepEqual(state.sim.course.passed,['lab-cp1','lab-cp2','lab-cp3','lab-cp4']);assert.ok(maxY>=.029,'robot must cross the podium');
    assert.ok(state.sim.course.inside.includes('lab-finish'));assert.ok(state.sim.course.finishTime<stoppedAt,'finish is not the controller');
    for(let i=0;i<60;i++)stepSimulation(state,1/120,{pattern:'straight',speed:0,powered:true,programStep:drive});
    assert.equal(command.left,0);assert.equal(command.right,0);assert.ok(state.sim.course.inside.includes('lab-finish'));assert.equal(command.done,true);measurements.course.doneAfterSettling=command.done;
    checks.push({name,passed:true});
  }catch(error){checks.push({name,passed:false,error:error.message});throw error;}
});

after(()=>{
  const staleSources=files.filter(file=>sourceSha256[file]!==sha(file));
  writeFileSync('assets/validation/program-lab-round-v21.json',JSON.stringify({revision:21,suite:'program-lab-round-v21',passed:checks.filter(item=>item.passed).length,failed:checks.filter(item=>!item.passed).length,checks,measurements,sourceSha256,staleSources,actualWheelPhysics:true,physicalDeviceTest:false,scope:'One default round N20 lab run; no claim about all speeds, shapes or arbitrary authored assembly layouts.'},null,2)+'\n');
  assert.deepEqual(staleSources,[],'Source changed during the N20 acceptance run');
});
