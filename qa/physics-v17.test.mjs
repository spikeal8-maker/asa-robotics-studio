import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {getRobotLineSensorPoints} from '../src/robot-model.js';
import {normalizeManipulator,getManipulatorToolPose,setManipulatorTool,setManipulatorToolActive,stepManipulator} from '../src/manipulator-v15.js';
import {resetSimulation,stepSimulation,getPhysicsDiagnostics} from '../src/physics.js';
import {foamTaskLayoutV17} from '../src/manipulator-task-v17.js';
import {resetManipulatorTaskV17,updateManipulatorTaskV17,invalidateManipulatorTaskCubeV17} from '../src/manipulator-task-runtime-v17.js';
import {normalizeDriveModelV17,stepDriveModelV17} from '../src/drive-model-v17.js';
import {normalizeProgramV14,templateProgramV17,templateFoamTaskV17,stepProgramV14,generateProgramCodeV14} from '../src/program-runtime-v14.js';

const checks=[],failures=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,`${a} versus ${b}`);
const idle={speed:0,pattern:'straight',powered:true};
function project(){const s={robot:normalizeRobot({parts:defaultRobotParts()}),sim:{},objects:[],lines:[],field:{width:5,depth:5,border:false,color:'#ffffff',start:{x:0,z:0,yaw:0}},circuit:{}};resetSimulation(s);return s;}
function run(s,seconds,commands=idle,fps=120){for(let i=0;i<Math.round(seconds*fps);i++)stepSimulation(s,1/fps,commands);}
function armProject(kind='parallel',tool='suction',angles){const s=project();s.robot.manipulator=normalizeManipulator({kind,tool,angles});resetSimulation(s);return s;}

check('drive parameters are finite, bounded, and choose the realistic model by default',()=>{
 assert.equal(normalizeDriveModelV17().mode,'realistic');
 assert.equal(normalizeDriveModelV17().mismatchPercent,0);
 assert.deepEqual(normalizeDriveModelV17({mode:'ideal',mismatchPercent:100,responseMs:0,deadzonePercent:Infinity,voltage:999}),{mode:'ideal',mismatchPercent:12,responseMs:20,deadzonePercent:7,voltage:12});
});
check('explicit motor mismatch has repeatable measured drift while default and ideal comparisons stay straight',()=>{
 const commands={...idle,programDrive:{left:.5,right:.5}},real=project(),again=project(),ideal=project();ideal.robot.driveModel={mode:'ideal'};
 real.robot.driveModel={mismatchPercent:2.4};again.robot.driveModel={mismatchPercent:2.4};
 for(const s of [real,again,ideal]){s.sim.running=true;run(s,3,commands);}
 assert.ok(Math.abs(real.sim.x)>.005&&Math.abs(real.sim.x)<.25);
 near(real.sim.x,again.sim.x);near(real.sim.z,again.sim.z);near(real.sim.yaw,again.sim.yaw);near(ideal.sim.x,0);near(ideal.sim.yaw,0);
 const standard=project();standard.sim.running=true;run(standard,3,commands);near(standard.sim.x,0);near(standard.sim.yaw,0);
 measurements.driveDrift={seconds:3,duty:.5,realistic:{x:real.sim.x,z:real.sim.z,yaw:real.sim.yaw},ideal:{x:ideal.sim.x,z:ideal.sim.z,yaw:ideal.sim.yaw},repeatable:true};
});
check('the fixed drive clock gives equal results at 30 Hz and 120 Hz rendering',()=>{
 const a=project(),b=project(),commands={...idle,programDrive:{left:.43,right:.59}};a.sim.running=b.sim.running=true;run(a,2,commands,30);run(b,2,commands,120);
 for(const key of ['x','z','yaw','time','wheelAngleL','wheelAngleR'])near(a.sim[key],b.sim[key],1e-9);
});
check('zero-time inspector reads do not brake or reset motor inertia mid-program',()=>{
 const a=project(),b=project(),commands={...idle,programDrive:{left:.5,right:.4}};a.sim.running=b.sim.running=true;
 for(let i=0;i<120;i++){stepSimulation(a,1/120,commands);stepSimulation(b,1/120,commands);stepSimulation(b,0,commands);}
 for(const key of ['x','z','yaw','time','wheelAngleL','wheelAngleR'])near(a.sim[key],b.sim[key],1e-9);
 near(a.sim.motorTelemetry.wheelSpeedLeft,b.sim.motorTelemetry.wheelSpeedLeft);
});
check('motors ramp up, cross zero on reversal and cannot start below the dead zone',()=>{
 const s=project();s.sim.running=true;
 run(s,.5,{...idle,programDrive:{left:.04,right:.04}});near(s.sim.z,0);
 stepSimulation(s,1/120,{...idle,programDrive:{left:.6,right:.6}});const initial=s.sim.motorTelemetry.wheelSpeedLeft;
 run(s,.5,{...idle,programDrive:{left:.6,right:.6}});const settled=s.sim.motorTelemetry.wheelSpeedLeft;assert.ok(initial>0&&initial<settled*.2);
 stepSimulation(s,1/120,{...idle,programDrive:{left:-.6,right:-.6}});const reversalFirst=s.sim.motorTelemetry.wheelSpeedLeft;assert.ok(reversalFirst>0&&reversalFirst<settled);
 run(s,.5,{...idle,programDrive:{left:-.6,right:-.6}});assert.ok(s.sim.motorTelemetry.wheelSpeedLeft<0);
 run(s,.5,{...idle,programDrive:{left:0,right:0}});assert.ok(Math.abs(s.sim.motorTelemetry.wheelSpeedLeft)<.0001);
 measurements.response={initial,settled,reversalFirst,stopped:s.sim.motorTelemetry.wheelSpeedLeft};
});
check('lower motor supply, uphill load and payload reduce the same command response',()=>{
 const robot=project().robot,dims={radiusL:.0325,radiusR:.0325,rpmL:200,rpmR:200};
 const measure=(voltage,pitch=0,load=0)=>{const sim={pitch};let result;for(let i=0;i<240;i++)result=stepDriveModelV17({...robot,driveModel:{voltage}},sim,dims,.7,.7,1/120,{externalLoad:load});return result.left;};
 const normal=measure(7.4),low=measure(5),uphill=measure(7.4,.15),loaded=measure(7.4,0,2);
 assert.ok(normal>low&&normal>uphill&&normal>loaded);assert.ok(Math.min(low,uphill,loaded)>0);measurements.load={normal,lowSupply:low,uphill,loaded};
});
check('each reflectance sensor reports a numeric brightness for white, grey and coloured surfaces',()=>{
 const s=project(),readings={};
 for(const [name,color]of Object.entries({white:'#ffffff',grey:'#808080',black:'#000000',red:'#ff0000',green:'#00ff00',blue:'#0000ff'})){s.field.color=color;stepSimulation(s,0,idle);readings[name]=s.sim.lineAnalog[0];assert.ok(s.sim.lineAnalog.every(Number.isFinite));}
 near(readings.white,1023);near(readings.black,0);assert.ok(readings.grey>500&&readings.grey<520);assert.ok(readings.green>readings.red&&readings.red>readings.blue);
 measurements.reflectance=readings;
});
check('a finite optical spot returns partial edge brightness, not a Boolean point hit',()=>{
 const s=project(),p=getRobotLineSensorPoints(s.robot)[0],values=[];
 for(const offset of [0,.008,.009,.01,.011,.012,.02]){s.lines=[{color:'#000000',width:.02,points:[[p.x+offset,-1],[p.x+offset,1]]}];stepSimulation(s,0,idle);values.push(s.sim.lineAnalog[0]);}
 near(values[0],0);near(values.at(-1),1023);assert.ok(values.some(v=>v>0&&v<1023));for(let i=1;i<values.length;i++)assert.ok(values[i]>=values[i-1]);measurements.edgeSpot=values;
});
check('unreadable or disconnected sensors do not masquerade as black paint',()=>{
 const s=project();s.robot.placements={...s.robot.placements,lineSensor:{x:0,y:.2,z:0}};stepSimulation(s,0,{...idle,lineSensorConnected:false});assert.deepEqual(s.sim.lineAnalog,[]);assert.deepEqual(s.sim.lineSignals,[]);
 s.program=normalizeProgramV14({workspace:{setup:[],loop:[{id:'report',type:'asa_serial_print',inputs:{TEXT:{type:'robot_reflectance',fields:{INDEX:0}}}}]}});s.circuit.lineSensorConnected=false;s.sim.running=true;stepProgramV14(s,1/120);assert.ok(s.sim.programRuntime.serial.every(line=>line==='1023'));
});
check('the visible simple line program executes actual analog tests, braking and reverse pivots',()=>{
 const workspace=templateProgramV17('line','simple',{speed:30});const results=[];
 for(const [readings,expected]of [[[1023,1023],[.21,.21]],[[0,1023],[-.12,.3]],[[350,1023],[0,.3]],[[1023,0],[.3,-.12]],[[0,0],[.21,.21]]]){
  const s=project();s.program=normalizeProgramV14({control:'simple',workspace});
  // The AO contract reads normalized optical reflection; lineAnalog is its
  // display value. Keep the injected sample consistent with updateLineSensors.
  s.sim.lineReflectance=readings.map(value=>value/1023);s.sim.lineAnalog=readings;
  s.sim.running=true;const out=stepProgramV14(s,1/120);assert.equal(out.error,null);near(out.left,expected[0]);near(out.right,expected[1]);results.push({readings,left:out.left,right:out.right});
 }
 const code=generateProgramCodeV14({control:'simple',workspace},{},'cpp'),python=generateProgramCodeV14({control:'simple',workspace},{},'python');assert.match(code,/sensors\.reflection\(LineSensor::Left\)/);assert.match(python,/sensors\.reflection\("left"\)/);assert.doesNotMatch(JSON.stringify(workspace),/robot_line/);measurements.lineProgram=results;
});
check('colored start ink changes reflection, while hidden overlays and text do not change optics',()=>{
 const s=project(),p=getRobotLineSensorPoints(s.robot)[0];s.objects=[{id:'start',type:'zone',zoneType:'start',x:p.x+.146,z:p.z,width:.3,depth:.3,inkEnabled:true}];stepSimulation(s,0,idle);const visible=s.sim.lineAnalog[0];assert.ok(visible<950);s.view={checkpoints:false,checkpointNumbers:false};stepSimulation(s,0,idle);near(s.sim.lineAnalog[0],visible);s.objects[0].inkEnabled=false;stepSimulation(s,0,idle);near(s.sim.lineAnalog[0],1023);
});
check('the 16 mm suction cup seals, raises and releases both foam cube sizes with their real small masses',()=>{
 measurements.foam=[];
 for(const {size,pickup:angles,approach}of foamTaskLayoutV17('parallel')){
  const s=armProject('parallel','suction',angles),tool=getManipulatorToolPose(s.robot);near(tool.suctionRadius,.008);near(tool.tcp.y,size);
  s.objects=[{id:'foam',type:'block',material:'foam',suctionSurface:'sealed-top',width:size,depth:size,height:size,mass:35*size**3,x:tool.tcp.x,z:tool.tcp.z,y:0,locked:false}];resetSimulation(s);s.robot.manipulator.toolActive=true;stepSimulation(s,1/120,idle);
  assert.equal(s.sim.manipulatorTool.status,'holding');assert.equal(getPhysicsDiagnostics(s).activeConstraints,1);
  const before=s.objects[0].y;s.robot.manipulator.targets=[...approach];run(s,.6);assert.equal(s.sim.manipulatorTool.status,'holding');assert.ok(s.objects[0].y>before+.025);const raised=s.objects[0].y;
  s.robot.manipulator.toolActive=false;run(s,1);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.ok(Math.abs(s.objects[0].y)<.003);measurements.foam.push({size,mass:s.objects[0].mass,raised,released:s.objects[0].y});
 }
});
check('unsealed foam and a cup overhanging an edge cannot be vacuum picked',()=>{
 const pickup=foamTaskLayoutV17('parallel').find(item=>item.size===.02).pickup;
 for(const scenario of ['porous','overhang']){
  const s=armProject('parallel','suction',pickup),tool=getManipulatorToolPose(s.robot);near(tool.tcp.y,.02);s.objects=[{id:'foam',type:'block',material:'foam',suctionSurface:scenario==='overhang'?'sealed-top':undefined,width:.02,depth:.02,height:.02,mass:.00028,x:tool.tcp.x+(scenario==='overhang'?.006:0),z:tool.tcp.z,y:0,locked:false}];resetSimulation(s);s.robot.manipulator.toolActive=true;stepSimulation(s,1/120,idle);assert.equal(s.sim.manipulatorTool.status,'unsealed');assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);
 }
});

check('coordinated articulated axes preserve a level wrist and respect every speed limit',()=>{
 const task=foamTaskLayoutV17('articulated')[0],s=armProject('articulated','suction',task.approach);
 s.robot.manipulator.targets=[...task.pickup];
 for(let i=0;i<100;i++){const before=[...s.robot.manipulator.angles];stepManipulator(s,1/120);const after=s.robot.manipulator.angles;for(let j=0;j<4;j++)assert.ok(Math.abs(after[j]-before[j])<=.50000001);near(getManipulatorToolPose(s.robot).axis.y,-1,1e-9);}
 for(let j=0;j<4;j++)near(s.robot.manipulator.angles[j],task.pickup[j],1e-6);
});

check('manipulator targets reject unearned, editor-only, airborne and overhanging placements',()=>{
 const preset=createFieldPresetV9('arm-parallel'),s=armProject();s.field=preset.field;s.objects=preset.objects;resetSimulation(s);
 const cube=s.objects.find(o=>o.id==='arm-cube-0'),goal=s.objects.find(o=>o.id==='arm-place-0');
 Object.assign(cube,{x:goal.x,z:goal.z,y:0,vx:0,vy:0,vz:0});
 // A pre-arranged field and an editor grasp do not complete the exercise.
 s.sim.running=true;for(let i=0;i<60;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 s.sim.running=false;s.sim.manipulatorTool={heldObjectId:cube.id};updateManipulatorTaskV17(s,1/120);s.sim.manipulatorTool={heldObjectId:null};s.sim.running=true;
 for(let i=0;i<60;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 // Now record a genuine running grasp followed by release above the goal.
 s.sim.manipulatorTool={heldObjectId:cube.id};updateManipulatorTaskV17(s,1/120);s.sim.manipulatorTool={heldObjectId:null};cube.y=.04;
 for(let i=0;i<60;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 cube.y=0;cube.x=goal.x+.02;for(let i=0;i<60;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 cube.x=goal.x;for(let i=0;i<12;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 for(let i=0;i<12;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[cube.id]);
 // The editor invalidates a previous successful placement as well.
 invalidateManipulatorTaskCubeV17(s,cube.id);for(let i=0;i<60;i++)updateManipulatorTaskV17(s,1/120);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 resetManipulatorTaskV17(s);assert.deepEqual(s.sim.manipulatorTask,{completed:[],completedZoneIds:[],total:2,started:false,finished:false});
});

check('both complete block tasks pick, pause, carry and place both cubes at their targets without teleportation',()=>{
 measurements.foamTasks=[];
 for(const kind of ['parallel','articulated']){
  const tasks=foamTaskLayoutV17(kind),s=armProject(kind,'gripper'),preset=createFieldPresetV9('arm-'+kind);
  s.objects=preset.objects;s.field=preset.field;resetSimulation(s);const cubes=s.objects.filter(o=>o.material==='foam');
  s.program=normalizeProgramV14({control:'simple',workspace:templateFoamTaskV17(kind)});s.sim.running=true;const picked=new Set(),peak=new Map();
  const programStep=dt=>{const d=stepProgramV14(s,dt);if(d.armTargets)s.robot.manipulator.targets=[...d.armTargets];if(d.armTool&&d.armTool!==s.robot.manipulator.tool)setManipulatorTool(s.robot,d.armTool);if(typeof d.armToolActive==='boolean')setManipulatorToolActive(s.robot,d.armToolActive);if(d.done)s.sim.running=false;return d;};
  for(let i=0;i<3600;i++){
   stepSimulation(s,1/120,{...idle,programStep});if(s.sim.manipulatorTool?.heldObjectId)picked.add(s.sim.manipulatorTool.heldObjectId);
   for(const o of cubes)peak.set(o.id,Math.max(peak.get(o.id)||0,o.y));if(!s.sim.running)break;
  }
  assert.equal(s.sim.programRuntime.error,null);assert.equal(s.sim.programRuntime.done,true);assert.equal(picked.size,2);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);
  assert.equal(s.sim.manipulatorTask.finished,true);assert.deepEqual(s.sim.manipulatorTask.completed,cubes.map(o=>o.id));
  assert.ok(s.sim.manipulatorTask.finishTime<s.sim.time,'settling is completed before the finite block program ends');
  for(let i=0;i<30;i++)updateManipulatorTaskV17(s,1/120);
  const finishEvents=s.sim.experienceEvents.filter(event=>event.type==='finish');assert.equal(finishEvents.length,1);assert.equal(finishEvents[0].objectId,'arm-place-1');near(finishEvents[0].position[0],tasks[1].target.x);near(finishEvents[0].position[2],tasks[1].target.z);
  const results=cubes.map((o,i)=>{const t=tasks[i],error=Math.hypot(o.x-t.target.x,o.z-t.target.z);assert.ok(error<.005,`${kind} ${o.id} target error ${error}`);assert.ok(Math.abs(o.y)<.003);assert.ok(peak.get(o.id)>.05);return {id:o.id,targetError:error,peakBottom:peak.get(o.id),final:{x:o.x,y:o.y,z:o.z},mass:o.mass};});
  measurements.foamTasks.push({kind,duration:s.sim.time,picked:[...picked],results,task:structuredClone(s.sim.manipulatorTask)});
  resetSimulation(s);assert.equal(s.sim.manipulatorTask.finished,false);assert.deepEqual(s.sim.manipulatorTask.completed,[]);
 }
});

after(()=>{
 const files=['src/physics.js','src/drive-model-v17.js','src/manipulator-task-v17.js','src/manipulator-task-runtime-v17.js','src/manipulator-v15.js','src/manipulator-physics-v16.js','src/program-runtime-v14.js','src/field-zones-v17.js','src/catalog.js','src/line-sensor-v18.js','src/line-sensor-v19.js','qa/physics-v17.test.mjs'];
 const report={revision:17,passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256:Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(new URL('../'+p,import.meta.url))).digest('hex')])),physicalDeviceTest:false,model:'Deterministic educational motor response and normalized optical footprint; finite contact-limited grasp. No claim of measured motor calibration or spectral infrared reflectance.'};
 writeFileSync(new URL('../assets/validation/physics-v17.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
