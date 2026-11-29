import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,defaultRobotParts,kitParts} from '../src/catalog.js';
import {normalizeManipulator,getManipulatorToolPose,getManipulatorCollisionBoxes} from '../src/manipulator-v15.js';
import {createPenStrokeLayerV16} from '../src/pen-strokes-v16.js';
import {modularRampCourse} from '../src/field-geometry-v8.js';
import {resetSimulation,stepSimulation,placeRobotOnSurface,beginRobotDrag,endRobotDrag,getPhysicsDiagnostics,getTerrainClearance} from '../src/physics.js';

const checks=[],measurements={};
const test=(name,fn)=>{fn();checks.push(name);};
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,`${a} versus ${b}`);
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true};
function project(objects=[],kind='author',field={}){
 const state={robot:normalizeRobot({parts:kind==='round'?kitParts('round'):defaultRobotParts(),placements:{}}),sim:{},objects:structuredClone(objects),lines:[],field:{width:5,depth:5,border:false,start:{x:0,z:0,yaw:0},...field},circuit:{}};
 resetSimulation(state);return state;
}
function armProject(tool='gripper',kind='parallel'){
 const s=project();s.robot.manipulator=normalizeManipulator({kind,tool});resetSimulation(s);return s;
}
function run(s,seconds,commands=idle,observe=()=>{}){for(let i=0;i<Math.round(seconds*120);i++){stepSimulation(s,1/120,commands);observe(s,i);}}
function putBallInGrip(s,{mass=.01,offset=0}={}){
 const tool=getManipulatorToolPose(s.robot);s.objects=[{id:'held-ball',type:'ball',x:tool.gripCenter.x+offset,z:tool.gripCenter.z,y:tool.gripCenter.y-.02,radius:.02,mass,material:'plastic'}];resetSimulation(s);s.robot.manipulator.targetGripper=0;
}
function putBlockAtSuction(s,{mass=.02,offset=0,locked=false}={}){
 const tool=getManipulatorToolPose(s.robot);s.objects=[{id:'held-block',type:'block',x:tool.tcp.x+offset,z:tool.tcp.z,y:tool.tcp.y-.02,width:.025,height:.02,depth:.025,mass,material:'plastic',locked}];resetSimulation(s);s.robot.manipulator.toolActive=true;
}

test('the editor reaches every pointer target in the same call with no queued frames',()=>{
 const s=project();beginRobotDrag(s);const samples=[];
 for(const [x,z]of [[.6,0],[-.7,.31],[1.9,-1.4],[1.9001,-1.4002],[0,0]]){
  const start=performance.now();const target=placeRobotOnSurface(s,x,z,0,{drag:true});near(s.sim.x,x);near(s.sim.z,z);near(target.x,x);near(s.sim.time,0);samples.push({x,z,immediateX:s.sim.x,immediateZ:s.sim.z,pointerCallMs:performance.now()-start});
 }
 const pose=endRobotDrag(s);near(pose.x,0);run(s,.3);near(s.sim.x,0);near(s.sim.z,0);measurements.pointer={deferredFrames:0,samples};
});
test('immediate pointer placement preserves real ramp and high podium support for both standards',()=>{
 measurements.support=[];
 for(const kind of ['author','round']){
  const podium=project([{id:'podium',type:'platform',x:0,z:0,width:.3,depth:.3,height:.3,locked:true}],kind,{start:{x:-.6,z:0,yaw:0}});
  beginRobotDrag(podium);placeRobotOnSurface(podium,0,0,0,{drag:true});near(podium.sim.y,.3);near(podium.sim.x,0);endRobotDrag(podium);run(podium,.2);near(podium.sim.y,.3);assert.ok(getTerrainClearance(podium).clearance>=-.00026);
  const ramp=project(modularRampCourse(),kind,{start:{x:-.6,z:0,yaw:0}});beginRobotDrag(ramp);placeRobotOnSurface(ramp,0,.3,Math.PI,{drag:true});assert.ok(ramp.sim.y>.008&&ramp.sim.y<.025);assert.ok(ramp.sim.pitch<-.05);near(ramp.sim.z,.3);const y=ramp.sim.y;endRobotDrag(ramp);run(ramp,.2);near(ramp.sim.y,y);measurements.support.push({kind,podiumHeight:podium.sim.y,rampHeight:ramp.sim.y,rampPitch:ramp.sim.pitch});
 }
});
test('metre-scale cursor jumps sweep small balls, tennis balls and cans with bounded velocity',()=>{
 measurements.sweeps=[];
 for(const variant of [{type:'ball',radius:.02,mass:.0027,material:'plastic'},{type:'ball',radius:.0335,mass:.057,material:'felt'},{type:'can',radius:.033,height:.115,mass:.02,material:'aluminium'}]){
  const s=project([{id:'target',x:.38,z:0,...variant}]);beginRobotDrag(s);placeRobotOnSurface(s,1.4,0,0,{drag:true});endRobotDrag(s);
  near(s.sim.x,1.4);near(s.sim.time,0);const o=s.objects[0],diagnostics=getPhysicsDiagnostics(s);assert.ok(o.x>1.45,`sweep tunneled through ${variant.type}: ${o.x}`);assert.ok(Math.hypot(o.vx,o.vy,o.vz)<=.60001);near(o.vy,0);assert.equal(diagnostics.editor.touched,1);assert.ok(diagnostics.editor.queries<150);
  let peak=0,speed=0;run(s,.5,idle,()=>{peak=Math.max(peak,s.objects[0].y);speed=Math.max(speed,Math.hypot(s.objects[0].vx,s.objects[0].vy,s.objects[0].vz));});assert.ok(peak<.015);assert.ok(speed<.8);measurements.sweeps.push({type:variant.type,radius:variant.radius,endX:s.objects[0].x,peakBottom:peak,maximumSpeed:speed,queries:diagnostics.editor.queries});
 }
});
test('the swept prop stops before an intervening fixed wall without penetration ejection',()=>{
 const s=project([{id:'can',type:'can',x:.32,z:0,radius:.033,height:.115,mass:.02,material:'aluminium'},{id:'wall',type:'wall',x:.65,z:0,width:.03,height:.3,depth:.3,locked:true}]);beginRobotDrag(s);placeRobotOnSurface(s,1.4,0,0,{drag:true});endRobotDrag(s);assert.ok(s.objects[0].x+.033<=.63501);let peak=0,speed=0;
 run(s,.5,idle,()=>{peak=Math.max(peak,s.objects[0].y);speed=Math.max(speed,Math.hypot(s.objects[0].vx,s.objects[0].vy,s.objects[0].vz));});assert.ok(peak<.002);assert.ok(speed<.1);assert.ok(s.objects[0].x+.033<=.6351);measurements.wallSweep={canX:s.objects[0].x,peakBottom:peak,maximumSpeed:speed};
});
test('a fast editor placement that pinches a can against a wall lets it slide sideways without launching it',()=>{
 const s=project([{id:'can',type:'can',x:.4,z:0,radius:.033,height:.115,mass:.02,material:'aluminium'},{id:'wall',type:'wall',x:.65,z:0,width:.03,height:.3,depth:.3,locked:true}]);beginRobotDrag(s);placeRobotOnSurface(s,.56,0,0,{drag:true});endRobotDrag(s);near(s.sim.x,.56);assert.ok(s.objects[0].x+.033<=.6351);assert.ok(Math.abs(s.objects[0].z)>.1);let peak=0,speed=0;
 run(s,.5,idle,()=>{peak=Math.max(peak,s.objects[0].y);speed=Math.max(speed,Math.hypot(s.objects[0].vx,s.objects[0].vy,s.objects[0].vz));});assert.ok(peak<.002);assert.ok(speed<.1);measurements.pinchedCan={x:s.objects[0].x,z:s.objects[0].z,peakBottom:peak,maximumSpeed:speed};
});
test('editor contact culling respects height and does not hit a ball above the robot',()=>{
 const s=project([{id:'high',type:'ball',x:.38,z:0,y:1.2,radius:.02,mass:.01,material:'plastic'}]);beginRobotDrag(s);placeRobotOnSurface(s,1.4,0,0,{drag:true});endRobotDrag(s);near(s.objects[0].x,.38);near(s.objects[0].y,1.2);near(s.objects[0].vx,0);assert.equal(getPhysicsDiagnostics(s).editor.touched,0);
});
test('a program starts at the released pointer position and consumes the full next second',()=>{
 const s=project();beginRobotDrag(s);placeRobotOnSurface(s,.6,.1,0,{drag:true});endRobotDrag(s);s.sim.running=true;let first=null,calls=0;run(s,1,{...idle,programStep:()=>{first??={x:s.sim.x,z:s.sim.z};calls++;return {left:0,right:0};}});near(first.x,.6);near(first.z,.1);assert.equal(calls,120);near(s.sim.time,1);near(s.sim.x,.6);measurements.programStart={calls,time:s.sim.time,first};
});
test('unchanged geometry and sensor mounts reuse one profile while direct configuration edits invalidate it',()=>{
 const s=project();run(s,1);assert.equal(getPhysicsDiagnostics(s).profileBuilds,1);s.robot.sensorPitch=10;stepSimulation(s,0,idle);assert.equal(getPhysicsDiagnostics(s).profileBuilds,2);s.robot.lineSensorCount=3;stepSimulation(s,0,idle);assert.equal(getPhysicsDiagnostics(s).profileBuilds,3);assert.equal(s.sim.lineSignals.length,3);measurements.profileBuilds=getPhysicsDiagnostics(s).profileBuilds;
});
test('paused range and line sensor caches still react immediately to authored scene edits',()=>{
 const s=project([{id:'wall',type:'wall',x:0,z:-.7,width:.3,height:.3,depth:.03,locked:true}]);stepSimulation(s,0,idle);const old=s.sim.distance;s.objects[0].z=-.4;stepSimulation(s,0,idle);assert.ok(s.sim.distance<old-.25);s.lines=[{points:[[-.3,-.12],[.3,-.12]],width:.3}];stepSimulation(s,0,idle);assert.ok(s.sim.lineSignals.some(Boolean));s.lines=[];stepSimulation(s,0,idle);assert.ok(s.sim.lineSignals.every(v=>!v));
});
test('a closed gripper captures a nearby light object, raises it and releases it to gravity',()=>{
 const s=armProject();putBallInGrip(s);run(s,.1);assert.equal(s.sim.manipulatorTool.status,'holding');assert.equal(getPhysicsDiagnostics(s).activeConstraints,1);const low=s.objects[0].y;s.robot.manipulator.targets[2]=-5;run(s,1);assert.equal(s.sim.manipulatorTool.status,'holding');const high=s.objects[0].y;assert.ok(high>low+.05);s.robot.manipulator.targetGripper=1;run(s,1);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.equal(s.sim.manipulatorTool.heldObjectId,null);assert.ok(Math.abs(s.objects[0].y)<.003);measurements.gripper={low,high,releasedBottom:s.objects[0].y};
});
test('a gripper never captures at a distance or ignores its stated load limit',()=>{
 const far=armProject();putBallInGrip(far,{offset:.12});stepSimulation(far,1/120,idle);assert.equal(getPhysicsDiagnostics(far).activeConstraints,0);assert.equal(far.sim.manipulatorTool.heldObjectId,null);
 const heavy=armProject();putBallInGrip(heavy,{mass:.4});stepSimulation(heavy,1/120,idle);assert.equal(heavy.sim.manipulatorTool.status,'too-heavy');assert.equal(getPhysicsDiagnostics(heavy).activeConstraints,0);
});
test('suction attaches only at a touching surface and releases a real dynamic body',()=>{
 const s=armProject('suction');putBlockAtSuction(s);stepSimulation(s,1/120,idle);assert.equal(s.sim.manipulatorTool.status,'holding');const low=s.objects[0].y;s.robot.manipulator.targets[2]=-5;run(s,1);const high=s.objects[0].y;assert.ok(high>low+.05);assert.equal(s.sim.manipulatorTool.status,'holding');s.robot.manipulator.toolActive=false;run(s,1);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.ok(Math.abs(s.objects[0].y)<.003);measurements.suction={low,high,releasedBottom:s.objects[0].y};
});
test('suction refuses remote, fixed and overweight objects',()=>{
 for(const spec of [{offset:.08,status:'waiting'},{locked:true,status:'blocked'},{mass:.3,status:'too-heavy'}]){
  const s=armProject('suction');putBlockAtSuction(s,spec);stepSimulation(s,1/120,idle);assert.equal(s.sim.manipulatorTool.status,spec.status);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);
 }
});
test('the moving manipulator stops at a fixed obstacle instead of passing through it',()=>{
 const s=armProject(),future=structuredClone(s.robot);future.manipulator.angles[0]=30;const part=getManipulatorCollisionBoxes(future).find(p=>p.id==='arm-tool');s.objects=[{id:'stop',type:'wall',x:part.center[0],z:part.center[2],y:part.center[1]-.04,width:.02,height:.08,depth:.1,locked:true}];resetSimulation(s);s.robot.manipulator.targets[0]=60;run(s,.6);assert.ok(s.robot.manipulator.angles[0]<30);assert.equal(s.sim.armBlocked,true);assert.equal(s.sim.armBlockedBy,'stop');const angle=s.robot.manipulator.angles[0];s.robot.manipulator.targets[0]=0;run(s,.6);near(s.robot.manipulator.angles[0],0);assert.equal(s.sim.armBlocked,false);measurements.armCollision={blockedAngle:angle,retractedAngle:s.robot.manipulator.angles[0]};
});
test('a pen draws only at physical contact, changes the stroke version and clears on reset',()=>{
 const s=armProject('pen');s.robot.manipulator.toolActive=true;run(s,.1);assert.equal(s.sim.penStrokes.length,0);const tool=getManipulatorToolPose(s.robot);s.objects=[{id:'paper',type:'platform',x:0,z:-.22,width:.3,depth:.3,height:tool.tcp.y-.001,locked:true,material:'paper'}];resetSimulation(s);s.robot.manipulator.toolActive=true;s.robot.manipulator.targets[0]=15;run(s,.4);assert.equal(s.sim.manipulatorTool.status,'drawing');assert.equal(s.sim.penStrokes.length,1);const stroke=s.sim.penStrokes[0];assert.ok(stroke.points.length>15);assert.equal(stroke.surfaceId,'paper');for(const point of stroke.points)near(point[1],tool.tcp.y-.0005,.00001);const version=s.sim.penStrokeVersion,points=stroke.points.length;s.robot.manipulator.toolActive=false;run(s,.1);assert.equal(s.sim.penStrokeVersion,version);assert.equal(stroke.points.length,points);resetSimulation(s);assert.equal(s.sim.penStrokes.length,0);assert.ok(s.sim.penStrokeVersion>version);measurements.pen={points,version,surfaceHeight:tool.tcp.y-.001};
});
test('the pen rejects movable writing surfaces so its marks cannot be left floating in space',()=>{
 const s=armProject('pen'),tool=getManipulatorToolPose(s.robot);s.objects=[{id:'paper',type:'platform',x:0,z:-.22,width:.3,depth:.3,height:tool.tcp.y-.001,locked:false,material:'paper',mass:.3}];resetSimulation(s);s.robot.manipulator.toolActive=true;stepSimulation(s,1/120,idle);assert.equal(s.sim.penStrokes.length,0);assert.equal(s.sim.manipulatorTool.status,'blocked');
});
test('pen to suction to pen preserves distinct stroke IDs and both rendered strokes',()=>{
 const s=armProject('pen'),tool=getManipulatorToolPose(s.robot);s.objects=[{id:'paper',type:'platform',x:0,z:-.22,width:.3,depth:.3,height:tool.tcp.y-.001,locked:true,material:'paper'}];resetSimulation(s);s.robot.manipulator.toolActive=true;s.robot.manipulator.targets[0]=8;run(s,.15);
 const layer=createPenStrokeLayerV16();layer.update(s.sim);assert.equal(layer.group.children.length,1);const first=s.sim.penStrokes[0],firstMesh=layer.group.children[0],firstPoints=structuredClone(first.points);assert.ok(firstPoints.length>2);
 s.robot.manipulator.tool='suction';stepSimulation(s,1/120,idle);assert.ok(getPhysicsDiagnostics(s).manipulatorColliders.includes('arm-suction-cup'));
 s.robot.manipulator.tool='pen';s.robot.manipulator.toolActive=true;s.robot.manipulator.targets[0]=-8;run(s,.2);layer.update(s.sim);
 assert.equal(s.sim.penStrokes.length,2);assert.equal(new Set(s.sim.penStrokes.map(stroke=>stroke.id)).size,2);assert.deepEqual(first.points,firstPoints);assert.equal(layer.group.children.length,2);assert.ok(layer.group.children.includes(firstMesh));assert.ok(layer.group.children.every(mesh=>mesh.geometry.attributes.position.count>0));
 measurements.penToolSwitch={ids:s.sim.penStrokes.map(stroke=>stroke.id),visibleStrokes:layer.group.children.length,retainedFirstMesh:true};layer.dispose();
});
test('a continuously drawn stroke keeps rendering new points after its 4096-point limit',()=>{
 const s=armProject('pen'),tool=getManipulatorToolPose(s.robot);s.objects=[{id:'paper',type:'platform',x:0,z:-.22,width:.3,depth:.3,height:tool.tcp.y-.001,locked:true,material:'paper'}];resetSimulation(s);s.robot.manipulator.toolActive=true;s.robot.manipulator.targets[0]=12;
 for(let i=0;i<4250;i++){const arm=s.robot.manipulator;if(Math.abs(arm.angles[0]-arm.targets[0])<1e-8)arm.targets[0]=-arm.targets[0];stepSimulation(s,1/120,idle);}
 assert.equal(s.sim.penStrokes.length,1);const stroke=s.sim.penStrokes[0];assert.equal(stroke.points.length,4096);const layer=createPenStrokeLayerV16();layer.update(s.sim);const oldMesh=layer.group.children[0],first=[...stroke.points[0]],last=[...stroke.points.at(-1)],revision=stroke.revision,version=s.sim.penStrokeVersion;
 const arm=s.robot.manipulator;if(Math.abs(arm.angles[0]-arm.targets[0])<1e-8)arm.targets[0]=-arm.targets[0];stepSimulation(s,1/120,idle);layer.update(s.sim);
 assert.equal(stroke.points.length,4096);assert.notDeepEqual(stroke.points[0],first);assert.notDeepEqual(stroke.points.at(-1),last);assert.ok(stroke.revision>revision);assert.ok(s.sim.penStrokeVersion>version);assert.equal(layer.group.children.length,1);assert.notEqual(layer.group.children[0],oldMesh);assert.equal(oldMesh.parent,null);
 const positions=layer.group.children[0].geometry.attributes.position,end=stroke.points.at(-1),count=positions.count;near((positions.getX(count-1)+positions.getX(count-2))/2,end[0],1e-6);near((positions.getZ(count-1)+positions.getZ(count-2))/2,end[2],1e-6);
 measurements.penCapacity={physicalSteps:4251,retainedPoints:stroke.points.length,revision:stroke.revision,renderedLastPoint:end,meshUpdated:true};layer.dispose();
});
test('programmatic tool switches rebuild the collision shapes in the same control step',()=>{
 const s=armProject();s.sim.running=true;let changed=false;stepSimulation(s,1/120,{...idle,programStep:()=>{if(!changed){s.robot.manipulator.tool='suction';changed=true;}return {left:0,right:0};}});const ids=getPhysicsDiagnostics(s).manipulatorColliders;assert.ok(ids.includes('arm-suction-cup'));assert.ok(!ids.includes('arm-finger-left'));near(s.sim.time,1/120);
});
test('cached physics retains fixed control timing and records a repeatable local performance sample',()=>{
 const commands={...idle,speed:.35};measurements.performance=[];
 for(const running of [false,true]){const s=project();s.sim.running=running;run(s,1,commands);const t=performance.now();run(s,10,commands);measurements.performance.push({running,steps:1200,milliseconds:performance.now()-t,profileBuilds:getPhysicsDiagnostics(s).profileBuilds});assert.equal(getPhysicsDiagnostics(s).profileBuilds,1);near(s.sim.time,running?11:0);}
 const baseline='/workspace/scratch/11f9f966e5f8/v16-physics-baseline.json';if(existsSync(baseline))measurements.localPreviousRevision=JSON.parse(readFileSync(baseline,'utf8'));
});

const sources=['src/physics.js','src/robot-contact-v15.js','src/robot-editor-contact-v16.js','src/manipulator-physics-v16.js','src/manipulator-v15.js','src/pen-strokes-v16.js','src/field-decals-v16.js','qa/physics-v16.test.mjs','qa/physics-v15.test.mjs'];
const report={revision:16,passed:checks.length,failed:0,checks,failures:[],measurements,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')])),physicalDeviceTest:false,model:'Immediate geometric editor sweeps with bounded impulses; fixed 120 Hz rigid contacts; contact-limited finite-force teaching gripper/suction and static-surface pen'};
writeFileSync(new URL('../assets/validation/physics-v16.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
