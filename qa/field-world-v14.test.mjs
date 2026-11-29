import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {createFieldPresetV9,FIELD_PRESETS,makeFieldObject,fieldPresetPreviewSVG,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {createMazeLayoutV14} from '../src/maze-layout-v14.js';
import {createFieldDocument,parseFieldDocument} from '../src/field-library-v12.js';
import {fieldZoneContainsPoint,fieldZoneSegmentEntry,resetCourse,updateCourse} from '../src/field-runtime-v9.js';
import {createFieldZoneDecal} from '../src/field-feedback-v12.js';
import {fieldWallGridOffsets,softSnapFieldPoint} from '../src/field-interaction-v10.js';
import {buildFieldObject} from '../src/scene.js';
import {fieldObjectShape,fieldSupportSurfaceAt} from '../src/field-properties-v10.js';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {getRobotLineSensorPoints} from '../src/robot-model.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {normalizeProgramV14,createProgramBlockV14,stepProgramV14,resetProgramV14} from '../src/program-runtime-v14.js';

const checks=[],measurements={},near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
function test(name,fn){return nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(e){checks.push({name,passed:false,error:e.message});throw e;}});}
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
const run=(state,seconds,command=idle)=>{for(let i=0;i<Math.round(seconds*120);i++)stepSimulation(state,1/120,command);};

test('route checkpoints are circular in renderer, hit tests and high-speed segment crossings',()=>{
 const zone=makeFieldObject('zone-checkpoint','round',{width:.3,depth:.3}),visual=createFieldZoneDecal(zone);
 assert.equal(visual.userData.zoneSurface.geometry.type,'CircleGeometry');
 assert.equal(fieldZoneContainsPoint({x:.14,z:.14},zone),false,'the old square corner is outside the circle');
 assert.equal(fieldZoneContainsPoint({x:.14,z:0},zone),true);
 assert.equal(fieldZoneSegmentEntry({x:-.2,z:.14},{x:-.12,z:.14},zone),null,'crossing only the old square corner never registers');
 near(fieldZoneSegmentEntry({x:-1,z:0},{x:1,z:0},zone),.425);
 const ellipse={...zone,width:.3,depth:.1,rotation:Math.PI/2};assert.equal(fieldZoneContainsPoint({x:0,z:.14},ellipse),true);assert.equal(fieldZoneContainsPoint({x:.06,z:0},ellipse),false);
 assert.ok(fieldPresetPreviewSVG('s-line').includes('<ellipse'));
 assert.equal(makeFieldObject('tile-cross','ink').type,'track-cross','square line tiles are not converted into checkpoints');
});

test('short-track requires eight checkpoints then a return across the start stripe',()=>{
 const p=createFieldPresetV9('short-track'),checkpoints=p.objects.filter(o=>o.zoneType==='checkpoint'),finish=p.objects.find(o=>o.zoneType==='finish');
 assert.deepEqual(checkpoints.map(o=>o.sequence),[1,2,3,4,5,6,7,8]);
 assert.ok(Math.hypot(finish.x+.0144,finish.z+.6912)<.061,'finish circle sits at the transverse start stripe');
 const state={...structuredClone(p),sim:{...p.field.start,time:0}};resetCourse(state);
 assert.equal(state.sim.course.finished,false);assert.deepEqual(state.sim.course.passed,[]);
 updateCourse(state,p.field.start,finish,.1);assert.equal(state.sim.course.finished,false,'shortcut to finish is rejected');
 resetCourse(state);
 const points=p.lines[0].points;let startIndex=0;for(let i=1;i<points.length;i++)if(Math.hypot(points[i][0]-p.field.start.x,points[i][1]-p.field.start.z)<Math.hypot(points[startIndex][0]-p.field.start.x,points[startIndex][1]-p.field.start.z))startIndex=i;
 const trace=[...points.slice(startIndex,-1),...points.slice(0,startIndex+1)];let from=p.field.start;
 for(const [x,z]of trace){updateCourse(state,from,{x,z},.01);state.sim.time+=.01;from={x,z};}
 assert.deepEqual(state.sim.course.passed,checkpoints.map(o=>o.id));assert.equal(state.sim.course.finished,true);
 measurements.shortTrack={checkpoints:checkpoints.length,start:p.field.start,finish:{x:finish.x,z:finish.z}};
});

test('five named mazes have distinct reproducible bent paths, dead ends and connected passage graphs',()=>{
 const ids=FIELD_PRESETS.filter(p=>/^maze/.test(p.id)).map(p=>p.id);assert.deepEqual(ids,['maze','maze-2','maze-3','maze-4','maze-5']);
 const signatures=new Set();measurements.mazes=[];
 for(let variant=1;variant<=5;variant++){
  const m=createMazeLayoutV14(variant,1);assert.deepEqual(createMazeLayoutV14(variant,1),m);signatures.add(JSON.stringify(m.passages));
  assert.equal(m.passages.length,48);assert.equal(m.path[0],m.entry);assert.equal(m.path.at(-1),m.exit);assert.ok(m.path.length>=29);assert.ok(m.turns>=14);assert.ok(m.deadEnds>=3);
  const seen=new Set([m.entry]);let changed=true;while(changed){changed=false;for(const [a,b]of m.passages)if(seen.has(a)!==seen.has(b)){seen.add(a);seen.add(b);changed=true;}}assert.equal(seen.size,49);
  measurements.mazes.push({variant,pathCells:m.path.length,turns:m.turns,deadEnds:m.deadEnds});
 }
 assert.equal(signatures.size,5);assert.notDeepEqual(createMazeLayoutV14(2,24).passages,createMazeLayoutV14(2,25).passages);
});

test('maze walls occupy visible grid lines and are movable via soft segment snapping',()=>{
 const p=createFieldPresetV9('maze'),walls=p.objects.filter(o=>o.type==='wall');assert.equal(walls.length,62);
 for(const wall of walls){
  const vertical=Math.abs(Math.sin(wall.rotation))>.5,along=vertical?wall.z:wall.x,across=vertical?wall.x:wall.z;
  near(along/.3,Math.round(along/.3));near(across/.3-.5,Math.round(across/.3-.5));assert.equal(wall.editLocked,false);
  const point={x:wall.x+.008,z:wall.z-.006},snap=softSnapFieldPoint(point,{gridStep:.3,gridOffsets:fieldWallGridOffsets(wall,.3)});near(snap.x,wall.x);near(snap.z,wall.z);assert.equal(snap.target,'grid-wall');
  const far={x:wall.x+.06,z:wall.z+.06};assert.deepEqual(softSnapFieldPoint(far,{gridStep:.3,gridOffsets:fieldWallGridOffsets(wall,.3)}),{...far,snapped:false,target:null});
  assert.equal(softSnapFieldPoint(point,{gridOffsets:fieldWallGridOffsets(wall),altKey:true}).snapped,false);
 }
 measurements.mazeClearPassageM=.3-.018;
});

test('all presets including five mazes survive the portable field file contract',()=>{
 for(const preset of FIELD_PRESETS){const field=createFieldPresetV9(preset.id),doc=createFieldDocument(field,{name:preset.label}),restored=parseFieldDocument(JSON.stringify(doc));assert.deepEqual(restored,doc);}
});

test('low coffee cup has a connected curved handle, a real recessed bottom and consistent declared bounds',()=>{
 const cup=makeFieldObject('cup-inverted','cup'),profile=fieldObjectShape(cup).cup,model=buildFieldObject(cup),body=model.getObjectByName('rigid-visual'),bounds=new THREE.Box3().setFromObject(body),size=bounds.getSize(new THREE.Vector3());
 near(cup.height,.055);near(size.x,cup.width,.0003);near(size.y,cup.height,1e-6);near(size.z,cup.depth,1e-6);
 assert.equal(model.getObjectByName('coffee-cup-handle').geometry.type,'TubeGeometry');
 near(fieldSupportSurfaceAt(cup,profile.centerX,0).top,.052);near(fieldSupportSurfaceAt(cup,profile.centerX+.023,0).top,.055);
 assert.ok(cup.mass>.08&&cup.mass<.2);measurements.coffeeCup={widthMm:cup.width*1000,depthMm:cup.depth*1000,heightMm:cup.height*1000,massEstimateG:cup.mass*1000};
});

test('the standard upper pusher knocks a resting ball off the low coffee cup without moving the fixed cup or robot',()=>{
 const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel:'upper',servoAngle:0}),experiment=createPusherExperiment(robot,{support:'cup'}),state={robot,sim:{},field:experiment.field,objects:experiment.objects.map(o=>normalizeFieldObject(o,o.id,experiment.field)),lines:[],circuit:{}};
 resetSimulation(state);run(state,1.5);const before=structuredClone(state.objects[1]);near(before.y,.052,.001);
 robot.servoAngle=experiment.targetAngle;run(state,2);const ball=state.objects[1],displacement=Math.hypot(ball.x-before.x,ball.z-before.z);
 assert.ok(displacement>.06);assert.ok(ball.y<.003);near(state.objects[0].x,experiment.objects[0].x);near(state.objects[0].z,experiment.objects[0].z);near(state.sim.x,0);near(state.sim.z,0);
 measurements.cupPush={displacementM:displacement,ballBottomM:ball.y,servoAngle:state.sim.servoAngle};
});

function programState(driveMode='realistic'){const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},driveModel:{mode:driveMode}}),state={robot,sim:{},field:{width:3,depth:3,start:{x:0,z:0,yaw:0}},objects:[],lines:[],circuit:{}};resetSimulation(state);state.sim.running=true;return state;}
test('explicit program wheel outputs override templates and work with speed zero',()=>{
 // This arbitration test intentionally asserts exact symmetry and immediate
 // zero-command stopping. Motor response has its own realistic v17 tests.
 const state=programState('ideal');run(state,.3,{...idle,pattern:'line',programDrive:{left:.5,right:.5,status:'Команды Arduino'}});assert.ok(state.sim.z<-.03);near(state.sim.x,0);near(state.sim.left,.5);near(state.sim.right,.5);
 const at={x:state.sim.x,z:state.sim.z};run(state,.2,{...idle,speed:.9,programDrive:{left:0,right:0}});near(state.sim.x,at.x);near(state.sim.z,at.z);
 const spin=programState('ideal');run(spin,.25,{...idle,programDrive:{left:.5,right:-.5}});assert.ok(Math.abs(spin.sim.yaw)>.15);near(spin.sim.x,0);near(spin.sim.z,0);
});
test('program wheel commands retain power and connection constraints and manual override',()=>{
 for(const patch of [{powered:false},{motorLeft:false,motorRight:false}]){const state=programState();run(state,.2,{...idle,...patch,programDrive:{left:1,right:1}});near(state.sim.x,0);near(state.sim.z,0);near(state.sim.left,0);near(state.sim.right,0);}
 const one=programState();run(one,.2,{...idle,motorLeft:false,programDrive:{left:1,right:.4}});near(one.sim.left,0);near(one.sim.right,.4);
 const manual=programState();run(manual,.2,{...idle,manual:{forward:1,turn:0},programDrive:{left:0,right:0}});assert.ok(manual.sim.z<0);assert.equal(manual.sim.status,'Ручное управление');
});

const numberInput=value=>({type:'asa_number',fields:{VALUE:value}});
function programBlock(type,inputs={},control='simple'){
 const block=createProgramBlockV14(type,control);for(const [key,value]of Object.entries(inputs))block.inputs[key]=numberInput(value);return block;
}
function runtimeCommands(state,trace=[]){
 return {...idle,programStep:dt=>{
  near(dt,1/120);
  const drive=stepProgramV14(state,dt);
  if(drive&&!drive.error&&Number.isFinite(drive.servoAngle))state.robot.servoAngle=drive.servoAngle;
  trace.push({time:state.sim.time,x:state.sim.x,z:state.sim.z,yaw:state.sim.yaw,servo:state.sim.servoAngle,distance:state.sim.distance,line:[...state.sim.lineSignals],left:drive?.left,right:drive?.right});
  if(drive?.done||drive?.error){state.sim.running=false;state.sim.status=drive.status;}
  return drive;
 }};
}

test('real block waits, turns, servo motion and live sensors use the same 120 Hz path at 0.01 s and 0.2 s frames',()=>{
 const simulate=frameDt=>{
  const state=programState();state.robot.servoAngle=0;state.sim.servoAngle=0;
  const probe=getRobotLineSensorPoints(state.robot)[0];
  state.lines=[{id:'program-sensor-stripe',color:'#111827',width:.025,points:[[-.4,probe.z-.04],[.4,probe.z-.04]]}];
  state.objects=[makeFieldObject('wall-board','program-range-wall',{x:0,z:-.9,width:.8,depth:.018,height:.3,movable:false})];
  state.program=normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[
   programBlock('robot_wheels',{LEFT:45,RIGHT:45}),programBlock('asa_wait',{TIME:.4}),
   programBlock('robot_wheels',{LEFT:45,RIGHT:-45}),programBlock('asa_wait',{TIME:.35}),
   programBlock('robot_servo',{ANGLE:110}),programBlock('robot_wheels',{LEFT:30,RIGHT:30}),programBlock('asa_wait',{TIME:.4}),
   programBlock('robot_stop'),programBlock('robot_servo',{ANGLE:20}),programBlock('asa_wait',{TIME:.45}),
  ]}});
  const trace=[],commands=runtimeCommands(state,trace);
  for(let i=0;i<Math.round(2/frameDt);i++)stepSimulation(state,frameDt,commands);
  return {state,trace};
 };
 const fine=simulate(.01),coarse=simulate(.2);
 assert.equal(fine.trace.length,240);assert.deepEqual(coarse.trace,fine.trace,'every physical sample, sensor reading and wheel output matches');
 for(const key of ['time','x','z','yaw','servoAngle','wheelAngleL','wheelAngleR'])near(coarse.state.sim[key],fine.state.sim[key],1e-10);
 near(fine.state.sim.time,2,1e-10);near(fine.state.sim.programRuntime.clock,2,1e-10);
 assert.ok(Math.abs(fine.state.sim.yaw)>.5,'the trace really includes a differential turn');
 assert.ok(fine.trace.some(row=>row.servo>40)&&fine.trace.some(row=>row.left===0&&row.right===0),'servo movement and stopped wait are both exercised');
 assert.ok(fine.trace.some(row=>row.line.some(Boolean))&&fine.trace.some(row=>row.line.every(value=>!value)),'live line sensors enter and leave a physical stripe');
 const path=fine.trace.reduce((sum,row,i)=>i?sum+Math.hypot(row.x-fine.trace[i-1].x,row.z-fine.trace[i-1].z):sum,0);
 measurements.programFixedStep={framesSeconds:[.01,.2],substeps:fine.trace.length,timeSeconds:fine.state.sim.time,pathM:path,finalYaw:fine.state.sim.yaw,finalServo:fine.state.sim.servoAngle,traceIdentical:true};
});

test('program completion and a runtime pin error stop inside a coarse frame without residual drive or accumulated time',()=>{
 for(const mode of ['done','error']){
  const state=programState(),trace=[];
  if(mode==='done')state.program=normalizeProgramV14({control:'simple',workspace:{setup:[programBlock('robot_wheels',{LEFT:50,RIGHT:50}),programBlock('asa_wait',{TIME:.113})],loop:[]}});
  else{
   const pin=value=>({type:'asa_pin',fields:{VALUE:String(value)}}),level=high=>({type:'asa_level',fields:{LEVEL:high?'HIGH':'LOW'}});
   const setup=[5,6,4,7,8,12].map(value=>({...createProgramBlockV14('robot_pin_mode','arduino'),inputs:{PIN:pin(value)}}));
   for(const [value,high]of [[4,true],[7,false],[8,true],[12,false]])setup.push({...createProgramBlockV14('asa_digital_write','arduino'),inputs:{PIN:pin(value),LEVEL:level(high)}});
   for(const value of [5,6])setup.push({...createProgramBlockV14('asa_analog_write','arduino'),inputs:{PIN:pin(value),VALUE:numberInput(128)}});
   setup.push(programBlock('asa_wait',{TIME:.113},'arduino'),{...createProgramBlockV14('asa_analog_write','arduino'),inputs:{PIN:pin(4),VALUE:numberInput(128)}});
   state.program=normalizeProgramV14({control:'arduino',workspace:{setup,loop:[]}});
  }
  const commands=runtimeCommands(state,trace);stepSimulation(state,.2,commands);
  assert.equal(state.sim.running,false);assert.ok(state.sim.z<-.01,'the robot first physically moves');
  assert.ok(state.sim.time<.12,'completion/error discards the rest of this render frame');
  if(mode==='error')assert.match(state.sim.programRuntime.error,/ШИМ/);else assert.equal(state.sim.programRuntime.done,true);
  for(const key of ['left','right','speed'])near(state.sim[key],0);
  const stopped={x:state.sim.x,z:state.sim.z,yaw:state.sim.yaw,time:state.sim.time,calls:trace.length};
  stepSimulation(state,.2,commands);near(state.sim.x,stopped.x);near(state.sim.z,stopped.z);near(state.sim.yaw,stopped.yaw);near(state.sim.time,stopped.time);assert.equal(trace.length,stopped.calls,'an editor frame never advances the program');
  resetProgramV14(state);state.program=normalizeProgramV14({control:'simple',workspace:{setup:[],loop:[programBlock('robot_wheels',{LEFT:30,RIGHT:30}),programBlock('asa_wait',{TIME:1})]}});state.sim.running=true;
  stepSimulation(state,1/120,commands);assert.equal(trace.length,stopped.calls+1,'resume integrates exactly one newly supplied step, with no leftover coarse-frame time');near(state.sim.time,stopped.time+1/120);
 }
});

after(()=>{
 const files=['src/maze-layout-v14.js','src/field-catalog-v9.js','src/reference-courses-v13.js','src/field-runtime-v9.js','src/field-feedback-v12.js','src/field-interaction-v10.js','src/field-properties-v10.js','src/field-geometry-v8.js','src/scene.js','src/pusher-experiment-v6.js','src/physics.js','src/program-runtime-v14.js','src/program-definitions-v14.js','qa/field-world-v14.test.mjs'];
 const report={revision:14,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,physicalDeviceTest:false,sourceSha256:Object.fromEntries(files.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 writeFileSync(new URL('../assets/validation/field-world-v14.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
