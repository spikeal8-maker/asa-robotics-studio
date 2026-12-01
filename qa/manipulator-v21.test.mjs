import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {MANIPULATOR_PRESETS,createManipulatorConfig,normalizeManipulator,getManipulatorDimensionsV21,getManipulatorPose,getManipulatorToolPose,getManipulatorCollisionBoxes,createManipulatorModel} from '../src/manipulator-v15.js';
import {stepManipulatorPhysics} from '../src/manipulator-physics-v16.js';
import {manipulatorCardsHTML,manipulatorSelectionPresetsV23} from '../src/manipulator-ui-v15.js';
import {solveManipulatorTopPoseV19,manipulatorTaskLayoutV19} from '../src/manipulator-task-v17.js';
import {updateManipulatorSensorsV20,manipulatorSensorRayV20} from '../src/manipulator-sensors-v20.js';
import {resetSimulation,stepSimulation,getPhysicsDiagnostics} from '../src/physics.js';

const checks=[],measurements={sphereClearance:[]},idle={speed:0,pattern:'straight',powered:true};
const paths=['src/manipulator-v15.js','src/manipulator-physics-v16.js','src/manipulator-ui-v15.js','src/manipulator-sensors-v20.js','src/manipulator-sensor-contract-v20.js','src/manipulator-task-v17.js','src/manipulator-task-runtime-v17.js','src/physics.js','src/field-properties-v10.js','src/field-geometry-v8.js','src/field-runtime-v9.js','qa/manipulator-v21.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(paths.map(path=>[path,sha(path)]));
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} versus ${b}`);
const run=(state,seconds,observe=()=>{})=>{for(let i=0;i<Math.round(seconds*120);i++){stepSimulation(state,1/120,idle);observe(i);}};
function fixture(input='parallel',tool='gripper'){
 const robot=robotPresetConfig('user');robot.manipulator={...createManipulatorConfig(input),tool,gripper:1,targetGripper:1};
 return {robot,sim:{},field:{width:1.4,depth:1.4,border:false,color:'#f0f0f0',start:{x:0,z:0,yaw:0}},objects:[],lines:[],circuit:{}};
}
function dispose(model){const geometries=new Set(),materials=new Set();model.group.traverse(n=>{if(n.geometry)geometries.add(n.geometry);for(const m of [].concat(n.material||[]))materials.add(m);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}
function bodyCenter(object){return new THREE.Vector3(...(object.physicsPosition||[object.x,(object.y||0)+object.radius,object.z]));}
// Distance to actual visible triangles, not the contact envelopes or AABBs.
// Pad contact is intentional; all remaining solids must clear the held sphere.
function sphereClearance(model,state,object){
 model.update(state);model.group.updateMatrixWorld(true);const center=bodyCenter(object),triangle=new THREE.Triangle(),closest=new THREE.Vector3();let minimum=Infinity,partId=null;
 for(const [id,frame]of model.parts){if(id==='chassis'||id.startsWith('arm-finger-'))continue;
  frame.traverse(mesh=>{if(!mesh.isMesh||mesh.userData.decorative)return;const positions=mesh.geometry.attributes.position,index=mesh.geometry.index,count=index?.count||positions.count;
   for(let i=0;i<count;i+=3){triangle.a.fromBufferAttribute(positions,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);triangle.b.fromBufferAttribute(positions,index?index.getX(i+1):i+1).applyMatrix4(mesh.matrixWorld);triangle.c.fromBufferAttribute(positions,index?index.getX(i+2):i+2).applyMatrix4(mesh.matrixWorld);triangle.closestPointToPoint(center,closest);const distance=center.distanceTo(closest)-object.radius;if(distance<minimum){minimum=distance;partId=id;}}
  });
 }
 return {gap:minimum,partId};
}
function meshes(frame){const result=[];frame.traverse(n=>{if(n.isMesh){n.material.side=THREE.DoubleSide;result.push(n);}});return result;}
// A segment of an actual mesh edge crossing another actual surface proves
// intersection. The exact formerly failing forearm/tool pair is checked in
// both directions, at the commanded unsafe pose and at the stopped pose.
function surfaceCrossing(left,right){
 const targets=meshes(right),ray=new THREE.Raycaster(),a=new THREE.Vector3(),b=new THREE.Vector3(),direction=new THREE.Vector3(),normal=new THREE.Vector3(),targetBounds=new THREE.Box3().setFromObject(right);
 for(const mesh of meshes(left)){
  if(!new THREE.Box3().setFromObject(mesh).intersectsBox(targetBounds))continue;
  const pos=mesh.geometry.attributes.position,index=mesh.geometry.index,count=index?.count||pos.count;
  for(let i=0;i<count;i+=3)for(const [u,v]of [[0,1],[1,2],[2,0]]){
   a.fromBufferAttribute(pos,index?index.getX(i+u):i+u).applyMatrix4(mesh.matrixWorld);b.fromBufferAttribute(pos,index?index.getX(i+v):i+v).applyMatrix4(mesh.matrixWorld);const length=a.distanceTo(b);if(length<1e-6)continue;
   direction.subVectors(b,a).multiplyScalar(1/length);ray.set(a,direction);ray.near=1e-7;ray.far=length-1e-7;
   for(const hit of ray.intersectObjects(targets,false)){normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);if(Math.abs(normal.dot(direction))>1e-6)return true;}
  }
 }
 return false;
}

check('a folded serial wrist stops at its own link contact and can retract; actual meshes stay separate',()=>{
 const state=fixture('articulated'),arm=state.robot.manipulator;resetSimulation(state);arm.targets[3]=-90;run(state,2);
 assert.equal(state.sim.armBlocked,true);assert.match(state.sim.armBlockedBy,/^self:/);assert.ok(arm.angles[3]<-5&&arm.angles[3]>-80);
 const stopped=[...arm.angles],model=createManipulatorModel(state.robot,true);model.update(state);model.group.updateMatrixWorld(true);
 try{
  const fore=model.parts.get('arm-fore');
  for(const id of ['arm-tool','arm-wrist-roll','arm-finger-left','arm-finger-right']){const target=model.parts.get(id);assert.equal(surfaceCrossing(fore,target)||surfaceCrossing(target,fore),false,`${id} crosses the actual forearm at the stopped pose`);}
  const unsafe=structuredClone(state.robot);unsafe.manipulator.angles[3]=-90;model.update({robot:unsafe,sim:state.sim});model.group.updateMatrixWorld(true);
  assert.ok(surfaceCrossing(model.parts.get('arm-fore'),model.parts.get('arm-tool'))||surfaceCrossing(model.parts.get('arm-tool'),model.parts.get('arm-fore')),'the requested pose really intersects visible solids; this is not an arbitrary angle limit');
  arm.targets[3]=20;run(state,2);near(arm.angles[3],20);assert.equal(state.sim.armBlocked,false);measurements.selfContact={stoppedAngles:stopped,retreatedAngles:[...arm.angles],actualUnsafeIntersection:true,actualStoppedIntersection:false};
 }finally{dispose(model);}
});

check('adjacent motor housings, bored forks and separate parallel rod planes have no actual surface crossings in working poses',()=>{
 const pairs=[['arm-turret','arm-shoulder'],['arm-shoulder','arm-upper'],['arm-elbow','arm-upper'],['arm-elbow','arm-fore'],['arm-wrist','arm-fore'],['arm-wrist','arm-wrist-roll'],['arm-wrist','arm-wrist-yoke-left'],['arm-wrist','arm-wrist-yoke-right'],['arm-wrist','arm-wrist-roll-belt'],['arm-wrist','arm-wrist-output'],['arm-tool','arm-wrist-yoke-bearing'],['arm-tool','arm-wrist-yoke-left'],['arm-tool','arm-wrist-yoke-right'],['arm-fore','arm-wrist-yoke-left'],['arm-fore','arm-wrist-yoke-right'],['arm-fore','arm-wrist-roll']];
 for(const side of [-1,1]){
  const name=side<0?'left':'right';pairs.push(['arm-shoulder','arm-coupler-base-'+side],['arm-elbow','arm-coupler-elbow-'+side],['arm-wrist','arm-coupler-wrist-'+side],['arm-parallel-upper-'+name,'arm-parallel-fore-'+name]);
  for(const joint of ['base','elbow','wrist'])for(const stage of ['upper','fore'])pairs.push(['arm-coupler-'+joint+'-'+side,'arm-parallel-'+stage+'-'+name]);
 }
 measurements.adjacentGeometry=[];
 for(const preset of ['parallel','articulated','arm-articulated-long']){
  const state=fixture(preset),arm=state.robot.manipulator,home=[...arm.angles],cases=[{name:'home',angles:home,tool:'gripper'},{name:'yaw90',angles:home.map((a,i)=>i===0?90:a),tool:'gripper'}];
  for(const tilt of [-20,20])cases.push({name:'wrist'+tilt,angles:home.map((a,i)=>i===3?tilt:a),tool:'gripper'});
  for(const task of ['transfer','sort','draw']){
   const layout=manipulatorTaskLayoutV19(arm,task);
   for(const [index,item]of layout.items.entries())for(const phase of ['approach','pickup','release'])cases.push({name:task+index+phase,angles:item[phase],tool:layout.tool});
   if(layout.drawing)for(const index of [0,Math.floor(layout.drawing.poses.length/2),layout.drawing.poses.length-1])cases.push({name:'drawing'+index,angles:layout.drawing.poses[index],tool:'pen'});
  }
  const model=createManipulatorModel(state.robot,true);let comparisons=0;
  try{for(const item of cases){arm.angles=[...item.angles];arm.tool=item.tool;model.update(state);model.group.updateMatrixWorld(true);
   for(const [a,b]of pairs){const left=model.parts.get(a),right=model.parts.get(b);if(!left||!right)continue;assert.equal(surfaceCrossing(left,right)||surfaceCrossing(right,left),false,`${preset}/${item.name}: ${a} crosses ${b}`);comparisons++;}
  }}finally{dispose(model);}
  measurements.adjacentGeometry.push({preset,poses:cases.map(item=>({name:item.name,angles:item.angles,tool:item.tool})),actualSurfaceComparisons:comparisons,crossings:0});
 }
});

check('the joint collision path stops at static sphere, box and convex fixtures and can retract',()=>{
 // Explicit STATIC Cannon fixtures exercise the public kinematic collision
 // path. Editor balls are always dynamic; this is not a claim that locked:true
 // changes that separate editor policy. Static cup handles also use spheres.
 measurements.fixedContacts=[];
 for(const kind of ['sphere','box','convex']){
  const state=fixture('articulated'),arm=state.robot.manipulator,future=structuredClone(state.robot);future.manipulator.angles[0]=30;
  const fore=getManipulatorCollisionBoxes(future).find(part=>part.id==='arm-fore'),center=new THREE.Vector3(-.037,0,.010).applyQuaternion(new THREE.Quaternion(...fore.quaternion)).add(new THREE.Vector3(...fore.center)),shape=kind==='sphere'?new CANNON.Sphere(.012):kind==='box'?new CANNON.Box(new CANNON.Vec3(.012,.012,.012)):new CANNON.Cylinder(.012,.012,.024,12),body=new CANNON.Body({mass:0,shape,position:new CANNON.Vec3(...center.toArray())});body.fieldObject={id:'static-'+kind};assert.equal(body.type,CANNON.Body.STATIC);
  const ctx={fixedPusherBodies:[body]};arm.targets[0]=60;let blocked=0;
  for(let i=0;i<240;i++){stepManipulatorPhysics(ctx,state,1/120);if(state.sim.armBlocked)blocked++;}
  assert.ok(arm.angles[0]>1&&arm.angles[0]<30);assert.ok(blocked>100);assert.equal(state.sim.armBlockedBy,'static-'+kind);const stopped=arm.angles[0];
  if(kind==='sphere'){const model=createManipulatorModel(state.robot,true);try{assert.ok(sphereClearance(model,state,{x:center.x,y:center.y-.012,z:center.z,radius:.012}).gap>-.00005);}finally{dispose(model);}}
  arm.targets[0]=0;for(let i=0;i<240;i++)stepManipulatorPhysics(ctx,state,1/120);near(arm.angles[0],0);assert.equal(state.sim.armBlocked,false);measurements.fixedContacts.push({kind,center:center.toArray(),stoppedAngle:stopped,blockedSteps:blocked,retreatedAngle:arm.angles[0]});
 }
 const free=fixture('articulated');free.robot.manipulator.targets[0]=60;for(let i=0;i<240;i++)stepManipulatorPhysics({fixedPusherBodies:[]},free,1/120);near(free.robot.manipulator.angles[0],60);
});

check('actual simulation stops the forearm at a locked cup handle made of static spheres',()=>{
 const state=fixture('articulated'),arm=state.robot.manipulator,cup={id:'fixed-cup',type:'cup',locked:true,x:-.13980351229591714,y:.16005430412736682,z:-.08674039841737155,rotation:0};state.objects=[cup];let body;
 const addBody=CANNON.World.prototype.addBody;
 try{CANNON.World.prototype.addBody=function(candidate){if(candidate.fieldObject?.id===cup.id)body=candidate;return addBody.call(this,candidate);};resetSimulation(state);}finally{CANNON.World.prototype.addBody=addBody;}
 assert.equal(body.type,CANNON.Body.STATIC);const handles=body.shapes.flatMap((shape,i)=>shape instanceof CANNON.Sphere?[{radius:shape.radius,physicsPosition:body.quaternion.vmult(body.shapeOffsets[i]).vadd(body.position).toArray()}]:[]);assert.equal(handles.length,21);
 const model=createManipulatorModel(state.robot,true),gap=()=>Math.min(...handles.map(sphere=>sphereClearance(model,state,sphere).gap));
 try{
  assert.ok(gap()>.001,'the arm starts clear of the actual handle');arm.targets[0]=30;let blocked=0;run(state,2,()=>{if(state.sim.armBlocked)blocked++;});assert.ok(arm.angles[0]>20&&arm.angles[0]<29);assert.ok(blocked>100);assert.equal(state.sim.armBlockedBy,cup.id);const stopped=arm.angles[0],stoppedGap=gap();assert.ok(stoppedGap>-.00001,'actual visible solids stay outside the spherical handle within 10 micrometres');
  arm.angles[0]=30;const unsafeGap=gap();assert.ok(unsafeGap<-.002,'the unblocked requested pose would penetrate the real handle');arm.angles[0]=stopped;
  arm.targets[0]=0;run(state,2);near(arm.angles[0],0);assert.equal(state.sim.armBlocked,false);measurements.lockedCupHandle={staticType:body.type,handleSpheres:handles.length,stoppedAngle:stopped,blockedSteps:blocked,stoppedActualGapMm:stoppedGap*1000,unsafeActualGapMm:unsafeGap*1000,retractedAngle:arm.angles[0]};
 }finally{dispose(model);}
});

check('all three wrists turn through both ±90 degree limits freely and while holding a real sphere',()=>{
 measurements.rollClearance=[];
 for(const preset of ['parallel','articulated','arm-articulated-long'])for(const held of [false,true]){
  const state=fixture(preset),arm=state.robot.manipulator,index=arm.kind==='parallel'?3:4;
  if(held){arm.gripper=(.040-.006)/.060;arm.targetGripper=0;const center=getManipulatorToolPose(state.robot).gripCenter;state.objects=[{id:'roll-ball',type:'ball',radius:.020,mass:.010,material:'plastic',x:center.x,y:center.y-.020,z:center.z}];}
  resetSimulation(state);run(state,.1);if(held)assert.equal(state.sim.manipulatorTool.status,'holding');
  const model=createManipulatorModel(state.robot,true);let blocked=0,smallestGap=Infinity;const reached=[];
  try{for(const angle of [45,-45,90,-90,0]){
   arm.targets[index]=angle;run(state,3.1,()=>{if(state.sim.armBlocked)blocked++;});near(arm.angles[index],angle);assert.equal(state.sim.armBlocked,false);
   model.update(state);model.group.updateMatrixWorld(true);const bearing=model.parts.get('arm-wrist-yoke-bearing');if(bearing)assert.equal(surfaceCrossing(bearing,model.parts.get('arm-tool'))||surfaceCrossing(model.parts.get('arm-tool'),bearing),false,'the real tool casing clears the circular bearing at either roll limit');
   if(held){assert.equal(state.sim.manipulatorTool.status,'holding');assert.equal(getPhysicsDiagnostics(state).activeConstraints,1);const gap=sphereClearance(model,state,state.objects[0]).gap;smallestGap=Math.min(smallestGap,gap);assert.ok(gap>.001);}
   reached.push(arm.angles[index]);
  }}finally{dispose(model);}
  assert.equal(blocked,0);measurements.rollClearance.push({preset,held,joint:index+1,reached,blockedSteps:blocked,minimumActualSphereGapMm:held?smallestGap*1000:null});
 }
});

for(const preset of ['parallel','articulated','arm-articulated-long'])check(`${preset}: 20–60 mm balls approach, grip, lift, travel and release without entering actual arm solids`,()=>{
 for(const diameterMm of [20,30,40,50,60]){
  const state=fixture(preset),arm=state.robot.manipulator,radius=diameterMm/2000,radial=arm.profile==='long-reach'?.315:.225,tcpHeight=Math.max(.002,radius-.014);
  const pickup=solveManipulatorTopPoseV19(arm,{x:0,z:-radial,height:tcpHeight,tool:'gripper'}),approach=solveManipulatorTopPoseV19(arm,{x:0,z:-radial,height:tcpHeight+.065,tool:'gripper'});assert.ok(pickup&&approach);
  arm.angles=[...approach];arm.targets=[...approach];const ball={id:'sphere',type:'ball',radius,mass:.01,material:'plastic',x:0,y:0,z:-radial};state.objects=[ball];resetSimulation(state);
  const model=createManipulatorModel(state.robot,true);let minimum=Infinity,nearest=null;
  const inspect=()=>{const result=sphereClearance(model,state,ball);if(result.gap<minimum){minimum=result.gap;nearest=result.partId;}assert.ok(result.gap>.001,`${diameterMm} mm sphere enters ${result.partId}: ${result.gap*1000} mm`);};
  try{
   inspect();arm.targets=[...pickup];run(state,1.5,i=>{if(i%24===0)inspect();});inspect();assert.equal(state.sim.armBlocked,false);
   arm.targetGripper=0;run(state,.7);assert.equal(state.sim.manipulatorTool.status,'holding');assert.equal(getPhysicsDiagnostics(state).activeConstraints,1);inspect();
   const capturedCenter=bodyCenter(ball).sub(getManipulatorToolPose(state.robot).gripCenter).applyQuaternion(getManipulatorToolPose(state.robot).rotation.clone().invert()).toArray();
   const low=ball.y;arm.targets=[...approach];run(state,1.5,i=>{if(i%30===0)inspect();});assert.equal(state.sim.manipulatorTool.status,'holding');assert.ok(ball.y>low+.055);inspect();
   arm.targets[0]=30;run(state,1,i=>{if(i%30===0)inspect();});assert.equal(state.sim.manipulatorTool.status,'holding');inspect();
   const lifted=ball.y;arm.targetGripper=1;run(state,1);assert.equal(getPhysicsDiagnostics(state).activeConstraints,0);assert.equal(state.sim.manipulatorTool.heldObjectId,null);assert.ok(Math.abs(ball.y)<.003);
   measurements.sphereClearance.push({preset,diameterMm,minimumActualGapMm:minimum*1000,nearestPart:nearest,capturedOffsetMm:capturedCenter.map(n=>n*1000),liftMm:(lifted-low)*1000,releasedBottomMm:ball.y*1000});
  }finally{dispose(model);}
 }
});

check('distance and color see the actual own arm, and optical animation reuses one bounded model',()=>{
 const state=fixture('articulated'),arm=state.robot.manipulator;arm.angles=[0,35,70,-90,0];arm.targets=[...arm.angles];arm.sensors={distance:true,color:true,keyboard:false,pointer:false};
 const ctx={world:new CANNON.World()};updateManipulatorSensorsV20(ctx,state);
 assert.equal(state.sim.manipulatorSensors.distanceHit,true);assert.equal(state.sim.manipulatorSensors.colorHit,true);assert.equal(state.sim.manipulatorSensors.rays.distance.ownArm,true);assert.equal(state.sim.manipulatorSensors.rays.distance.partId,'arm-elbow');assert.ok(state.sim.manipulatorSensors.distanceCm>5&&state.sim.manipulatorSensors.distanceCm<9);assert.notEqual(state.sim.manipulatorSensors.color,null);
 const actualOwnDistanceCm=state.sim.manipulatorSensors.distanceCm,actualOwnPart=state.sim.manipulatorSensors.rays.distance.partId;
 const separateModel=createManipulatorModel(state.robot,true,{decorative:false});separateModel.update(state);separateModel.group.updateMatrixWorld(true);const independentRay=manipulatorSensorRayV20(state,'distance'),caster=new THREE.Raycaster(independentRay.origin,independentRay.direction,.00005,independentRay.range),actualHits=caster.intersectObjects(meshes(separateModel.parts.get('arm-elbow')),false);assert.ok(actualHits.length);near(actualOwnDistanceCm,Math.round(actualHits[0].distance*10000)/100,1e-8);dispose(separateModel);
 const cache=ctx.manipulatorOpticsV21,geometry=new Set(cache.meshes.map(m=>m.geometry)),meshSet=new Set(cache.meshes),updates=cache.poseUpdates;
 // This imported folded pose is intentionally used to test sensing even when
 // a normal commanded move would have stopped before reaching the overlap.
 for(let i=1;i<=30;i++){arm.angles[0]=i/2;updateManipulatorSensorsV20(ctx,state);assert.equal(ctx.manipulatorOpticsV21,cache);assert.ok(state.sim.manipulatorSensors.rays.distance.ownArm);}
 assert.equal(cache.modelBuilds,1);assert.equal(cache.poseUpdates-updates,30);assert.ok(cache.meshes.every(mesh=>meshSet.has(mesh)&&geometry.has(mesh.geometry)));
 // A real external target before the own-arm blocker must still win.
 const ray=manipulatorSensorRayV20(state,'distance'),point=ray.origin.clone().addScaledVector(ray.direction,.025),body=new CANNON.Body({shape:new CANNON.Sphere(.003),position:new CANNON.Vec3(...point.toArray()),collisionFilterGroup:2});body.fieldObject={id:'near-target',type:'ball',material:'plastic',color:'#1274d6'};state.objects=[body.fieldObject];ctx.world.addBody(body);updateManipulatorSensorsV20(ctx,state);assert.equal(state.sim.manipulatorSensors.rays.distance.objectId,'near-target');assert.equal(state.sim.manipulatorSensors.rays.distance.ownArm,false);near(state.sim.manipulatorSensors.distanceCm,2.2,.01);
 measurements.ownOptics={modelBuilds:cache.modelBuilds,poseUpdates:cache.poseUpdates,meshes:cache.meshes.length,uniqueGeometries:geometry.size,actualOwnDistanceCm,actualOwnPart,externalFirstCm:state.sim.manipulatorSensors.distanceCm};dispose(cache.model);
});

check('the saved long serial configuration retains dimensions, its selector option and a larger real reachable workspace',()=>{
 const preset=MANIPULATOR_PRESETS.find(p=>p.id==='arm-articulated-long');assert.ok(preset);
 const arm=createManipulatorConfig(preset.config);assert.equal(arm.kind,'articulated');assert.equal(arm.profile,'long-reach');assert.equal(arm.angles.length,5);assert.deepEqual(normalizeManipulator(JSON.parse(JSON.stringify(arm))),arm);
 const dims=getManipulatorDimensionsV21(arm),pose=getManipulatorPose({manipulator:arm});near(pose.base.distanceTo(pose.elbow),.180);near(pose.elbow.distanceTo(pose.wrist),.190);assert.deepEqual(dims.base,[.180,.048,.156]);
 const target={x:0,z:-.33,height:.02,tool:'suction'};assert.equal(solveManipulatorTopPoseV19('articulated',target),null);const reachable=solveManipulatorTopPoseV19(arm,target);assert.ok(reachable);const reached=getManipulatorPose({manipulator:{...arm,angles:reachable,tool:'suction'}}).tcp;near(reached.x,target.x);near(reached.y,target.height);near(reached.z,target.z);
 const robot={manipulator:arm},html=manipulatorCardsHTML(robot);assert.equal((html.match(/aria-pressed="true"/g)||[]).length,0);assert.equal(html.includes('kit-arm-articulated-long'),false);assert.equal(manipulatorSelectionPresetsV23(robot).filter(p=>p.profile===arm.profile&&p.kind===arm.kind).length,1);measurements.longReach={dimensions:dims,target,angles:reachable};
});

check('the long serial arm physically completes its larger two-cube transfer task without self-contact',()=>{
 const state=fixture('arm-articulated-long','suction'),arm=state.robot.manipulator,layout=manipulatorTaskLayoutV19(arm,'transfer');state.field.preset='arm-articulated-long';
 for(const item of layout.items){state.objects.push({id:item.cubeId,type:'block',width:item.size,height:item.size,depth:item.size,mass:item.mass,material:'foam',suctionSurface:'sealed-top',x:item.source.x,y:0,z:item.source.z});state.objects.push({id:item.goalId,type:'zone',zoneType:'checkpoint',width:item.goalDiameter,depth:item.goalDiameter,x:item.target.x,y:0,z:item.target.z,inkEnabled:false});}
 resetSimulation(state);state.sim.running=true;let blocked=0;
 const move=(angles,seconds=2.5)=>{arm.targets=[...angles];run(state,seconds,()=>{if(state.sim.armBlocked)blocked++;});};
 for(const item of layout.items){move(item.approach);move(item.pickup,1.5);arm.toolActive=true;run(state,.35);assert.equal(state.sim.manipulatorTool.heldObjectId,item.cubeId);move(item.approach,1.5);assert.ok(state.objects.find(o=>o.id===item.cubeId).y>.04);move(item.aboveTarget);move(item.release,1.5);arm.toolActive=false;run(state,.5);move(item.aboveTarget,1.5);}
 assert.equal(blocked,0);assert.equal(getPhysicsDiagnostics(state).activeConstraints,0);assert.equal(state.sim.manipulatorTask.finished,true);assert.equal(state.sim.manipulatorTask.completed.length,2);measurements.longTransfer={completed:state.sim.manipulatorTask.completed,blocked,seconds:state.sim.time};
});

after(()=>{
 const staleSources=paths.filter(path=>sourceSha256[path]!==sha(path));
 writeFileSync('assets/validation/manipulator-v21.json',JSON.stringify({revision:21,suite:'manipulator-mechanics',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Actual visible triangle clearance through physical approach/grip/lift/travel, geometric self-contact and retraction, true own-arm optical occlusion with bounded cached meshes, persistent long-link geometry and rigid two-cube transfer. Contact envelopes approximate curved solids; no hardware or manufacturing certification.',physicalDeviceTest:false},null,2)+'\n');
});
