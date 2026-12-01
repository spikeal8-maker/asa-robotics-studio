import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {stepSimulation,resetSimulation,placeFieldObject,beginObjectDrag,endObjectDrag,invalidateSimulation} from '../src/physics.js';
import {buildFieldObject} from '../src/scene.js';
import {isMovableFieldObject,fieldBounds,insideField,pointerPlanePoint,pointerInsideCanvas,seatedObjectPosition,resetCourse,updateCourse,getCourseSummary} from '../src/field-runtime-v9.js';
import {fieldObjectDimensions} from '../src/field-geometry-v8.js';
import {normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';

const checks=[],measurements={};
const command={speed:.5,pattern:'straight',powered:true,motorLeft:true,motorRight:true};
function test(name,fn){fn();checks.push(name);}
function project(objects=[],extra={}){
 const state={robot:{wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:1,placements:{sensor:{x:0,y:.1,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}}},sim:{},objects:structuredClone(objects),field:{width:3,depth:3,border:false,start:{x:0,z:0,yaw:0}},circuit:{},lines:[],...extra};
 resetSimulation(state);return state;
}
function run(state,seconds,{running=false,cmd=command,fps=60}={}){state.sim.running=running;for(let i=0;i<Math.round(seconds*fps);i++)stepSimulation(state,1/fps,cmd);return state;}
function near(a,b,tolerance=1e-6){assert.ok(Math.abs(a-b)<=tolerance,`${a} vs ${b}`);}

test('repeated ramp placement excludes the moving surface and never accumulates height',()=>{
 const ramp={type:'ramp',id:'ramp',x:0,z:0,y:0,width:.3,depth:.3,height:.03};const state={objects:[ramp]};
 for(let i=0;i<120;i++){placeFieldObject(state,ramp,.2*Math.sin(i/20),.2*Math.cos(i/20));near(ramp.y,0);}
 state.objects.push({type:'platform',id:'support',x:0,z:0,y:0,width:.5,depth:.5,height:.04});placeFieldObject(state,ramp,0,0);near(ramp.y,.04);placeFieldObject(state,ramp,.8,0);near(ramp.y,0);
});
test('bottom-origin prop placement lands on an external pedestal without counting itself',()=>{
 const base={type:'block',id:'base',x:0,z:0,y:0,width:.3,depth:.3,height:.1,locked:true},can={type:'can',id:'can',x:0,z:0,y:0,radius:.033,height:.115};const state={objects:[base,can]};
 for(let i=0;i<20;i++){placeFieldObject(state,can,0,0);near(can.y,.1);}placeFieldObject(state,can,1,0);near(can.y,0);
 near(seatedObjectPosition({objects:[base]},base,0,0).y,0);
});
test('pointer projection uses a fixed drag plane for mouse and touch, rejecting a horizon ray',()=>{
 const origin={x:1,y:1,z:1},direction={x:-.5,y:-1,z:-.5};const a=pointerPlanePoint(origin,direction,.1);near(a.x,.55);near(a.z,.55);near(a.y,.1);
 const shifted=pointerPlanePoint(origin,{x:-.4,y:-1,z:-.5},.1);near(shifted.x-a.x,.09);near(shifted.z,a.z);
 assert.equal(pointerPlanePoint(origin,{x:1,y:0,z:0},0),null);assert.equal(pointerPlanePoint(origin,{x:0,y:1,z:0},0),null);
});
test('a catalog pointer released over side or bottom panels is outside the canvas',()=>{
 const rect={left:20,top:100,width:360,height:440};assert.equal(pointerInsideCanvas(24,104,rect),true);
 for(const [x,y] of [[19,200],[380,200],[100,540],[100,99],[NaN,300]])assert.equal(pointerInsideCanvas(x,y,rect),false);
 assert.equal(pointerInsideCanvas(100,200,{...rect,height:0}),false);
});
test('physics settles a released ball during pause without moving the robot or advancing run time',()=>{
 const s=project([{type:'ball',id:'ball',x:.5,z:0,y:.3,radius:.025,mass:.006}]);const pose={x:s.sim.x,z:s.sim.z,y:s.sim.y,yaw:s.sim.yaw,time:s.sim.time};run(s,3);
 near(s.objects[0].y,0,.001);for(const key of Object.keys(pose))near(s.sim[key],pose[key]);assert.ok(s.objects[0].quaternion.every(Number.isFinite));
});
test('held props follow placement while editor gravity is active and settle after release',()=>{
 const s=project([{type:'can',id:'can',x:.6,z:0,y:.2,radius:.033,height:.115,mass:.015}]);beginObjectDrag(s,'can');
 Object.assign(s.objects[0],{x:.4,z:.2,y:.12});run(s,.6);near(s.objects[0].y,.12);near(s.objects[0].x,.4);endObjectDrag(s,'can');run(s,2);near(s.objects[0].y,0,.002);
});
test('balls and cans remain dynamic; block and book locking changes actual physical behaviour',()=>{
 assert.equal(isMovableFieldObject({type:'ball',locked:true}),true);assert.equal(isMovableFieldObject({type:'can',locked:true}),true);
 assert.equal(isMovableFieldObject({type:'block'}),true);assert.equal(isMovableFieldObject({type:'book',locked:true}),false);assert.equal(isMovableFieldObject({type:'ramp'}),true);assert.equal(isMovableFieldObject({type:'ramp',locked:false}),true);
 const movable=project([{type:'block',id:'block',x:0,z:-.25,width:.08,depth:.08,height:.06,mass:.08}]);run(movable,3,{running:true});assert.ok(movable.objects[0].z<-.35);
 const locked=project([{type:'block',id:'block',x:0,z:-.25,width:.08,depth:.08,height:.06,mass:.08,locked:true}]);run(locked,3,{running:true});near(locked.objects[0].z,-.25);assert.ok(locked.sim.z>-.18);
});
test('stacked book and empty can settle stably rather than repeatedly respawning at a raised height',()=>{
 const s=project([{type:'book',id:'book',x:.5,z:0,width:.18,depth:.24,height:.045,mass:.65},{type:'can',id:'can',x:.5,z:0,radius:.033,height:.115,mass:.015}]);let highest=0;
 for(let i=0;i<300;i++){stepSimulation(s,1/60,command);highest=Math.max(highest,s.objects[1].y);}
 assert.ok(highest<.05);near(s.objects[0].y,0,.002);near(s.objects[1].y,.045,.003);
});
test('fallen can survives JSON normalization, reset with preserved pose, and colour or mass edits',()=>{
 const s=project([{type:'can',variantId:'can-330-empty',id:'can',x:.6,z:0,y:.15,radius:.03315,height:.1152,mass:.013}]);
 const o=s.objects[0];o.quaternion=[Math.sin(Math.PI/4),0,0,Math.cos(Math.PI/4)];o.physicsPosition=[o.x,o.y+o.height/2,o.z];invalidateSimulation(s);run(s,3);
 assert.ok(o.y<-.015);const saved=JSON.parse(JSON.stringify(o)),restored=normalizeFieldObject(saved,'can',s.field);
 assert.ok(restored.y<0);near(restored.physicsPosition[1],saved.physicsPosition[1]);const loaded=project();loaded.objects=[restored];resetSimulation(loaded,{preserveObjectPose:true});stepSimulation(loaded,0,command);
 for(const key of ['x','y','z'])near(restored[key],saved[key]);for(let i=0;i<4;i++)near(restored.quaternion[i],saved.quaternion[i],1e-6);
 const originalPose=[...restored.physicsPosition];restored.mass=.343;restored.color='#ddaa55';invalidateSimulation(loaded);stepSimulation(loaded,0,command);
 restored.physicsPosition.forEach((v,i)=>near(v,originalPose[i]));assert.ok(Math.abs(restored.quaternion[0])>.65);
});
test('locking a fallen rectangular prop keeps its physical and visual orientation',()=>{
 const s=project();const q=[0,0,Math.sin(Math.PI/4),Math.cos(Math.PI/4)];s.objects=[{type:'block',id:'block',width:.08,height:.18,depth:.08,x:.6,z:0,y:-.05,physicsPosition:[.6,.04,0],quaternion:q,locked:true},{type:'ball',id:'ball',x:.6,z:0,y:.25,radius:.015,mass:.006}];
 invalidateSimulation(s);run(s,3);near(s.objects[1].y,.08,.002);assert.ok(buildFieldObject(s.objects[0]).userData.dynamicBody);
});
test('material presets change rigid-body bounce instead of only changing the label',()=>{
 const peaks={};for(const material of ['paper','rubber']){
  const s=project([{type:'ball',id:'ball',x:.6,z:0,y:.3,radius:.025,mass:.02,material}]);let collided=false,peak=0,previousVy=0;
  // Adaptive collision substeps can complete the first impact and rebound
  // between control frames. Detect that actual velocity reversal, rather than
  // requiring the public frame to capture a particular penetration depth.
  for(let i=0;i<240;i++){stepSimulation(s,1/120,command);const o=s.objects[0];if(previousVy<0&&o.vy>=0&&o.y<.02)collided=true;if(collided)peak=Math.max(peak,o.y);previousVy=o.vy;}
  assert.ok(collided,`${material}: a floor impact must occur`);
  peaks[material]=peak;
 }
 assert.ok(peaks.rubber>peaks.paper+.05);measurements.materialBounce=peaks;
});
test('3D range sensor misses a low ball above its vertical field and detects it when lowered',()=>{
 const high=project([{type:'ball',id:'target',x:0,z:-.25,radius:.025,mass:.006}]);high.robot.placements.sensor.y=.12;stepSimulation(high,0,command);near(high.sim.distance,4);
 high.robot.placements.sensor.y=.04;stepSimulation(high,0,command);assert.ok(high.sim.distance>.2&&high.sim.distance<.25);assert.equal(high.sim.sensorRay.hitObjectId,'target');measurements.ballDetection={high:4,low:high.sim.distance};
});
test('sensor accounts for can height, horizontal field of view and module pitch',()=>{
 const s=project([{type:'can',id:'can',x:0,z:-.25,radius:.033,height:.115,mass:.015}]);s.robot.placements.sensor.y=.12;stepSimulation(s,0,command);assert.ok(s.sim.distance<.3);
 s.objects=[{type:'ball',id:'ball',x:.15,z:-.25,radius:.025,mass:.006}];invalidateSimulation(s);s.robot.placements.sensor.y=.04;stepSimulation(s,0,command);near(s.sim.distance,4);
 s.objects[0].x=0;s.robot.placements.sensor.y=.12;s.robot.sensorPitch=-17;invalidateSimulation(s);stepSimulation(s,0,command);assert.ok(s.sim.distance<.3);assert.ok(s.sim.sensorRay.direction[1]<0);
});
test('a small object between regular beam samples is detected by bounded target rays',()=>{
 const s=project([{type:'ball',id:'ball',x:.012,z:-.25,y:.066,radius:.008,mass:.003}]);s.robot.placements.sensor.y=.075;stepSimulation(s,0,command);assert.ok(s.sim.distance<.3);assert.equal(s.sim.sensorRay.hitObjectId,'ball');
});
test('track stripes retain their ink while transparent areas read the underlying field',()=>{
 const s=project([{type:'track-straight',id:'tile',x:0,z:0,width:.3,depth:.3,lineWidth:.02,lineColor:'#000000',inverted:true}]);s.field.color='#ffffff';
 const readAt=(x,dark,reflectance)=>{s.robot.placements.lineSensor.x=x;stepSimulation(s,0,command);assert.deepEqual(s.sim.lineSignals,[dark]);near(s.sim.lineReflectance[0],reflectance);};
 // A white stripe does not create a black square around itself.
 readAt(0,false,1);readAt(.05,false,1);
 s.field.color='#000000';readAt(.05,true,0);readAt(0,false,1);
 // Black ink remains dark on either background; unpainted areas stay transparent.
 s.objects[0].inverted=false;readAt(0,true,0);
 s.field.color='#ffffff';readAt(0,true,0);readAt(.05,false,1);
});
test('paint colour and circular white boundary affect reflectance without adding collision walls',()=>{
 const s=project([],{field:{shape:'circle',diameter:1,border:false,color:'#000000',lineBoundary:true,boundaryWidth:.02,boundaryColor:'#ffffff',start:{x:0,z:0,yaw:0}}});stepSimulation(s,0,command);assert.deepEqual(s.sim.lineSignals,[true]);
 s.robot.placements.lineSensor.x=.5;stepSimulation(s,0,command);assert.deepEqual(s.sim.lineSignals,[false]);
 s.robot.placements.lineSensor.x=0;s.lines=[{points:[[0,.1],[0,-.1]],width:.02,color:'#ffffff'}];stepSimulation(s,0,command);assert.deepEqual(s.sim.lineSignals,[false]);
});
test('circular arena is one metre, borderless, and lets a robot push a can outside',()=>{
 const s=project([{type:'can',id:'can',x:0,z:-.35,radius:.033,height:.115,mass:.015}],{field:{shape:'circle',diameter:1,border:false,start:{x:0,z:0,yaw:0}}});run(s,4,{running:true});assert.ok(s.sim.z<-.5);assert.ok(s.objects[0].z<-.5);assert.equal(s.objects[0].outOfArena,true);assert.ok(s.objects[0].physicsPosition[1]>-.01);near(fieldBounds(s.field).width,1);assert.equal(insideField(s.field,0,-.6),false);
});
test('checkpoint zones have no collider and swept entry catches a whole zone between frames',()=>{
 const zone={type:'zone',id:'cp',label:'A',zoneType:'checkpoint',x:0,z:0,width:.3,depth:.3,sequence:1};const s=project([zone]);s.sim.x=0;s.sim.z=.5;resetCourse(s);
 updateCourse(s,{x:0,z:.5},{x:0,z:-.5},1);assert.deepEqual(s.sim.course.passed,['cp']);assert.equal(s.sim.course.events[0].type,'checkpoint');
 // This case tests that a zone has no physical wall. A checkpoint-only course
 // now ends at this zone, so explicitly keep driving after logical completion.
 s.field.stopAtFinish=false;s.sim.z=.5;resetCourse(s);run(s,4,{running:true});assert.ok(s.sim.z<-.1);assert.deepEqual(s.sim.course.passed,['cp']);assert.equal(s.sim.course.finished,true);assert.equal(s.sim.running,true);
});
test('checkpoint direction and required order reject invalid entries without recording a pass',()=>{
 const s=project([{type:'zone',id:'a',zoneType:'checkpoint',x:0,z:0,width:.3,depth:.3,sequence:1,direction:0,directionTolerance:30},{type:'zone',id:'b',zoneType:'checkpoint',x:.5,z:0,width:.3,depth:.3,sequence:2}]);s.sim.z=.5;resetCourse(s);
 updateCourse(s,{x:0,z:-.3},{x:0,z:.3},1);assert.deepEqual(s.sim.course.passed,[]);assert.equal(s.sim.course.events[0].reason,'direction');
 updateCourse(s,{x:.5,z:.3},{x:.5,z:-.3},1);assert.deepEqual(s.sim.course.passed,[]);assert.equal(s.sim.course.events.at(-1).reason,'order');
 updateCourse(s,{x:0,z:.3},{x:0,z:-.3},1);assert.deepEqual(s.sim.course.passed,['a']);updateCourse(s,{x:.5,z:.3},{x:.5,z:-.3},1);assert.deepEqual(s.sim.course.passed,['a','b']);
});
test('finish records elapsed time once after required checkpoints, and reset clears the course',()=>{
 const s=project([{type:'zone',id:'a',zoneType:'checkpoint',x:0,z:0,width:.3,depth:.3},{type:'zone',id:'end',zoneType:'finish',x:0,z:-.5,width:.3,depth:.3}]);s.sim.z=.4;resetCourse(s);
 s.sim.time=2;updateCourse(s,{x:0,z:.3},{x:0,z:-.3},1);s.sim.time=4;updateCourse(s,{x:0,z:-.3},{x:0,z:-.7},1);assert.equal(s.sim.course.finished,true);assert.ok(s.sim.course.elapsed>4&&s.sim.course.elapsed<5);assert.equal(getCourseSummary(s).total,1);
 updateCourse(s,{x:0,z:-.7},{x:0,z:-.3},1);assert.equal(s.sim.course.events.filter(e=>e.type==='finish').length,1);resetSimulation(s);assert.equal(s.sim.course.finished,false);assert.deepEqual(s.sim.course.passed,[]);
});
test('route clock keeps running when the powered robot waits or stops at an obstacle',()=>{
 const s=project([{type:'zone',id:'start',zoneType:'start',x:0,z:0,width:.3,depth:.3},{type:'zone',id:'cp',zoneType:'checkpoint',x:0,z:-.5,width:.3,depth:.3}]);
 assert.equal(s.sim.course.started,true);assert.equal(s.sim.course.events[0].type,'start');s.sim.time=2;updateCourse(s,{x:0,z:0},{x:0,z:0},.1);near(s.sim.course.elapsed,2.1);assert.deepEqual(s.sim.course.passed,[]);assert.equal(getCourseSummary(s).total,1);
});
test('actual default author robot completes the closed S circuit, all four checkpoints and finish',()=>{
 const preset=createFieldPresetV9('s-line'),s={...preset,robot:normalizeRobot({parts:defaultRobotParts(),placements:{}}),sim:{},circuit:{}};resetSimulation(s);s.sim.running=true;
 const commands={...command,speed:preset.program.speed/100,pattern:preset.program.pattern,avoid:false,sensorConnected:true,lineSensorConnected:true};
 // V13 replaces the shorter sketch with the dimensioned 12.90 m S circuit.
 // Keep the actual full-course assertion; allow its measured ~139 s at 24%.
 for(let i=0;i<10800&&!s.sim.course.finished;i++)stepSimulation(s,1/60,commands);
 assert.deepEqual(s.sim.course.passed,['s-cp1','s-cp2','s-cp3','s-cp4']);assert.equal(s.sim.course.finished,true);assert.ok(s.sim.course.elapsed<180);assert.equal(s.robot.parts.chassis,'chassis-user-platform-wide');
 measurements.authorSLine={elapsed:s.sim.course.elapsed,events:s.sim.course.events.map(({id,type,time})=>({id,type,time}))};
});
test('beverage can shoulders, lid, rims and pull tab fit their declared 330 ml or 500 ml size',()=>{
 for(const [height,radius] of [[.1152,.0663/2],[.168,.0662/2]]){
  const model=buildFieldObject({type:'can',id:'can',height,radius});const body=model.getObjectByName('rigid-visual');body.updateWorldMatrix(true,true);const bounds=new THREE.Box3().setFromObject(body);
  near(bounds.min.y,0,.00001);near(bounds.max.y,height,.00001);near(bounds.max.x-bounds.min.x,2*radius,.00001);
  assert.ok(model.getObjectByName('can-smooth-shell'));assert.ok(model.getObjectByName('can-pull-tab'));assert.ok(model.getObjectByName('can-lid'));
 }
});
test('field preview uses the actual object geometry, actual sizes and independent resources',()=>{
 for(const type of ['ball','can','block','book','ramp','platform','hill','arch','zone','track-straight']){
  const def={type,id:type,width:.3,depth:.3,height:type==='ramp'?.03:.1,radius:.025};const a=buildFieldObject(def),b=buildFieldObject(def);assert.ok(a.children.length>0);a.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(a);assert.ok(Number.isFinite(bounds.max.x));
  const geometriesA=new Set(),geometriesB=new Set();a.traverse(o=>{if(o.geometry)geometriesA.add(o.geometry);});b.traverse(o=>{if(o.geometry)geometriesB.add(o.geometry);});assert.ok([...geometriesA].every(g=>!geometriesB.has(g)));
  if(type==='ball'){const d=fieldObjectDimensions(def);near(d.width,.05);near(d.height,.05);}
 }
});

const sourceSha256=Object.fromEntries(['src/physics.js','src/scene.js','src/field-runtime-v9.js','src/field-geometry-v8.js','src/field-catalog-v9.js','src/catalog.js','src/robot-model.js'].map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]));
const report={revision:9,passed:checks.length,checks,measurements,sourceSha256,scope:'Digital tests of field runtime and mathematical pointer projection; no browser gesture or physical echo experiment.',physicalDeviceTest:false};
writeFileSync('assets/validation/field-v9.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
