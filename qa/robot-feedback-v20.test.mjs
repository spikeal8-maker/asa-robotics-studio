import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {readAssemblySettings} from '../src/layout-settings-v6.js';
import {createRobotModel,getRobotMechanics,getRobotLineSensorPoints} from '../src/robot-model.js';
import {normalizeManipulator,setManipulatorSensorV20,createManipulatorModel,getManipulatorPose,getManipulatorToolPose,getManipulatorCollisionBoxes} from '../src/manipulator-v15.js';
import {MANIPULATOR_SENSOR_MODULES_V20} from '../src/manipulator-sensor-contract-v20.js';
import {manipulatorSensorRayV20,updateManipulatorSensorsV20} from '../src/manipulator-sensors-v20.js';
import {resetMotorTelemetryV19,finalizeMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {resetSimulation,stepSimulation,getPhysicsDiagnostics} from '../src/physics.js';
import {createPenStrokeMeshV16,createPenStrokeLayerV16} from '../src/pen-strokes-v16.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {ensureFieldImage} from '../src/field-image-v13.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {imageFixture,mockCanvasDecoder} from './field-image-fixtures-v13.mjs';

const checks=[],measurements={};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,`${a} versus ${b}`);
const vectorNear=(a,b,t=1e-7)=>assert.ok(a.distanceTo(b)<=t,`${a.toArray()} versus ${b.toArray()}`);
const idle={speed:0,pattern:'straight',powered:true};
const dispose=root=>root.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[]))m.dispose();});
const run=(state,seconds)=>{for(let i=0;i<Math.round(seconds*120);i++)stepSimulation(state,1/120,idle);};
function armState(tool='gripper',kind='parallel',angles){
 const state={robot:robotPresetConfig('user'),sim:{},field:{width:3,depth:3,border:false,color:'#f0f0f0',start:{x:0,z:0,yaw:0}},objects:[],lines:[],circuit:{}};
 state.robot.manipulator=normalizeManipulator({kind,tool,angles});return state;
}

check('terrain optical modules are nearer the wheel axes and explicit saved layouts remain unchanged',()=>{
 measurements.lineSensors=[];
 for(const preset of ['user','round']){
  const robot=robotPresetConfig(preset),mechanics=getRobotMechanics(robot),points=getRobotLineSensorPoints(robot);
  for(const point of points){const lead=mechanics.wheelZ-mechanics.radiusL-point.z;assert.ok(lead>-.02&&lead<.01);near(point.y,.010);measurements.lineSensors.push({preset,opticalPoint:point,frontTyreLeadMm:lead*1000});}
 }
 for(const lineSensorLayout of ['terrain','front','inset','narrow','wide'])assert.equal(readAssemblySettings({lineSensorLayout},19).lineSensorLayout,lineSensorLayout);
});

check('stationary inboard N20 readers see five real rotating CAD apertures and telemetry counts those five',()=>{
 measurements.encoders=[];
 for(const preset of ['user','round']){
  const robot=robotPresetConfig(preset),model=createRobotModel(robot),sim={wheelAngleL:0,wheelAngleR:0};resetMotorTelemetryV19(robot,sim);
  try{
   for(const [side,sign] of [['Left',-1],['Right',1]]){
    const wheel=model.parts.get('wheel'+side),spin=wheel.getObjectByName('spin'),reader=wheel.getObjectByName('optical-encoder-reader-v19');
    assert.equal(reader.parent,wheel);const readerBounds=new THREE.Box3().setFromObject(reader),center=readerBounds.getCenter(new THREE.Vector3()).sub(wheel.getWorldPosition(new THREE.Vector3()));assert.ok(center.x*sign<0,'reader is on the inner face');
    let apertures;
    if(preset==='round'){
     assert.equal(spin.getObjectByName('output-shaft-encoder-disk-v19'),undefined);
     const board=reader.getObjectByName('wheel-encoder-pcb'),bridge=reader.getObjectByName('inboard-encoder-bracket');assert.ok(board.position.z+.006<-.0061,'PCB is ahead of the N20 case');assert.ok(bridge,'fixed mounting bridge exists; shaft and plate clearances are measured by wheel-v21');
     const hub=spin.getObjectByName('D3 hub');assert.ok(hub,'actual generated N20 hub');const holes=[];
     let fixedOrigin;
     for(let i=0;i<360;i++){
      spin.rotation.x=-i*Math.PI/180;model.group.updateMatrixWorld(true);
      const origin=wheel.localToWorld(new THREE.Vector3(...reader.userData.sensingOrigin)),direction=new THREE.Vector3(...reader.userData.sensingDirection).transformDirection(wheel.matrixWorld);
      if(fixedOrigin)vectorNear(origin,fixedOrigin);else fixedOrigin=origin.clone();
      holes.push(new THREE.Raycaster(origin,direction,0,.04).intersectObject(hub).length===0);
     }
     apertures=holes.filter((open,i)=>open&&!holes[(i+359)%360]).length;assert.equal(apertures,5);assert.ok(holes.some(Boolean)&&holes.some(open=>!open));
     assert.equal(reader.userData.pulsesPerRevolution,apertures);
    }else{
     const disk=spin.getObjectByName('output-shaft-encoder-disk-v19');assert.ok(disk);apertures=disk.geometry.parameters.shapes.holes.length-1;assert.equal(apertures,20);assert.ok(disk.position.x*sign<0);
     assert.equal(reader.userData.shaftEnd,'inner-second-output');assert.equal(disk.userData.shaftEnd,'inner-second-output');const worldDisk=disk.getWorldPosition(new THREE.Vector3()),motor=model.parts.get('motor'+side);assert.ok(Math.abs(worldDisk.x)<Math.abs(motor.getWorldPosition(new THREE.Vector3()).x),'disk is on the inner second output, beyond the motor toward the centre');
    }
    const key=side==='Left'?'left':'right';sim[side==='Left'?'wheelAngleL':'wheelAngleR']=sign*Math.PI*2;finalizeMotorTelemetryV19(robot,sim,1);
    assert.equal(Math.abs(sim.motorTelemetry[key].pulses),apertures);assert.equal(sim.motorTelemetry[key].pulsesPerRevolution,apertures);
    measurements.encoders.push({preset,side,actualApertures:apertures,pulses:sim.motorTelemetry[key].pulses,readerInboard:true});
   }
  }finally{dispose(model.group);}
 }
});

check('optional sensor solids follow the real wrist frames within the existing manipulator geometry budget',()=>{
 const old=normalizeManipulator({kind:'parallel'});assert.deepEqual(old.sensors,{distance:false,color:false,keyboard:false,pointer:false});
 const normalized=normalizeManipulator({kind:'parallel',sensors:{distance:true,color:1,keyboard:true,pointer:true,mouseButtons:true}});assert.deepEqual(normalized.sensors,{distance:true,color:false,keyboard:true,pointer:true});
 measurements.manipulatorGeometry=[];
 for(const kind of ['articulated','parallel'])for(const tool of ['gripper','suction','pen']){
  const state=armState(tool,kind);for(const key of ['distance','color','keyboard','pointer'])assert.equal(setManipulatorSensorV20(state.robot,key,true),true);
  assert.equal(setManipulatorSensorV20(state.robot,'mouseButtons',true),false);assert.deepEqual(normalizeManipulator(JSON.parse(JSON.stringify(state.robot.manipulator))),state.robot.manipulator);
  const model=createManipulatorModel(state.robot);model.update(state);model.group.updateMatrixWorld(true);
  try{
   let triangles=0,meshes=0;model.group.traverse(n=>{if(n.isMesh){meshes++;triangles+=(n.geometry.index?.count??n.geometry.attributes.position.count)/3;}});assert.ok(triangles<20000);assert.ok(meshes<230);
   for(const key of ['distance','color']){
    const spec=getManipulatorCollisionBoxes(state.robot).find(part=>part.id==='arm-sensor-'+key),frame=model.parts.get(spec.id);assert.ok(frame);
    vectorNear(frame.position,new THREE.Vector3(...spec.center));near(Math.abs(frame.quaternion.dot(new THREE.Quaternion(...spec.quaternion))),1);
    const inverse=frame.matrixWorld.clone().invert(),bounds=new THREE.Box3();frame.traverse(n=>{if(n.isMesh){n.geometry.computeBoundingBox();bounds.union(n.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(n.matrixWorld)));}});
    for(const [i,axis] of ['x','y','z'].entries()){assert.ok(bounds.min[axis]>=-spec.size[i]/2-1e-6);assert.ok(bounds.max[axis]<=spec.size[i]/2+1e-6);}
    const module=MANIPULATOR_SENSOR_MODULES_V20[key],expected=new THREE.Vector3(0,-module.size[1]/2,0).applyMatrix4(frame.matrixWorld),ray=manipulatorSensorRayV20(state,key);vectorNear(ray.origin,expected);
   }
   assert.equal(model.parts.has('arm-sensor-keyboard'),false);assert.equal(model.parts.has('arm-sensor-pointer'),false);
   measurements.manipulatorGeometry.push({kind,tool,meshes,triangles});
  }finally{dispose(model.group);}
 }
});

check('wrist rays report nearest external targets and preserve honest no-hit values in an unobstructed pose',()=>{
 const state=armState();state.sim={x:.4,y:.15,z:-.3,yaw:.7,pitch:.08,roll:-.04};state.robot.manipulator.sensors={distance:true,color:true};
 const world=new CANNON.World(),ctx={world},targets=[];
 const put=(key,id,distance,radius,color,group=2)=>{const ray=manipulatorSensorRayV20(state,key),point=ray.origin.clone().addScaledVector(ray.direction,distance),object={id,type:'ball',material:'plastic',color},body=new CANNON.Body({mass:group===2?.01:0,shape:new CANNON.Sphere(radius),position:new CANNON.Vec3(...point.toArray()),collisionFilterGroup:group});body.fieldObject=object;world.addBody(body);state.objects.push(object);targets.push(body);return body;};
 const nearBody=put('distance','near',.045,.005,'#abcdef'),farBody=put('distance','far',.085,.005,'#fedcba',1);put('color','color-target',.045,.005,'#1274d6');
 updateManipulatorSensorsV20(ctx,state);near(state.sim.manipulatorSensors.distanceCm,4,.01);assert.equal(state.sim.manipulatorSensors.rays.distance.objectId,'near');assert.deepEqual(state.sim.manipulatorSensors.color,{r:18,g:116,b:214});
 world.removeBody(nearBody);updateManipulatorSensorsV20(ctx,state);near(state.sim.manipulatorSensors.distanceCm,8,.01);assert.equal(state.sim.manipulatorSensors.rays.distance.objectId,'far');
 const before=manipulatorSensorRayV20(state,'color');state.robot.manipulator.angles[3]=45;const after=manipulatorSensorRayV20(state,'color');assert.ok(before.origin.distanceTo(after.origin)>.01);assert.ok(before.direction.distanceTo(after.direction)>.1);
 for(const body of targets)if(world.bodies.includes(body))world.removeBody(body);updateManipulatorSensorsV20(ctx,state);assert.equal(state.sim.manipulatorSensors.distanceCm,200);assert.equal(state.sim.manipulatorSensors.distanceHit,false);assert.equal(state.sim.manipulatorSensors.color,null);
 setManipulatorSensorV20(state.robot,'distance',false);setManipulatorSensorV20(state.robot,'color',false);updateManipulatorSensorsV20(ctx,state);assert.equal(state.sim.manipulatorSensors.distanceCm,null);assert.deepEqual(state.sim.manipulatorSensors.rays,{});
 measurements.optics={nearestDistanceCm:4,secondDistanceCm:8,rangeCm:200,firstColor:{r:18,g:116,b:214},rootYaw:.7,wristRotationDegrees:45};
});

check('production sensor ticks read material and surface-bound paint before the program step',()=>{
 const state=armState('gripper','parallel',[0,50,20,0]);state.robot.manipulator.sensors={distance:true,color:true};
 const ray=manipulatorSensorRayV20(state,'color'),top=.04,t=(top-ray.origin.y)/ray.direction.y,point=ray.origin.clone().addScaledVector(ray.direction,t);
 state.objects=[{id:'surface',type:'platform',x:point.x,z:point.z,y:0,width:.08,depth:.08,height:top,locked:true,material:'foam',color:'#64a7d2'}];resetSimulation(state);
 assert.deepEqual(state.sim.manipulatorSensors.color,{r:100,g:167,b:210});assert.equal(state.sim.manipulatorSensors.rays.color.objectId,'surface');const firstDistance=state.sim.manipulatorSensors.distanceCm;
 state.objects[0].height=.05;stepSimulation(state,0,idle);assert.ok(state.sim.manipulatorSensors.distanceCm<firstDistance-.9);
 state.lines=[{id:'paint',width:.06,color:'#d5283a',points:[[point.x-.04,point.z],[point.x+.04,point.z]],surface:{kind:'object',objectId:'surface'}}];state.sim.running=true;let programReading;
 stepSimulation(state,1/120,{...idle,programStep:()=>{programReading=structuredClone(state.sim.manipulatorSensors);return {left:0,right:0};}});assert.deepEqual(programReading.color,{r:213,g:40,b:58});assert.ok(programReading.distanceCm>0&&programReading.distanceCm<10);
 state.sim.running=false;setManipulatorSensorV20(state.robot,'color',false);stepSimulation(state,0,idle);assert.equal(state.sim.manipulatorSensors.color,null);assert.ok(!getPhysicsDiagnostics(state).manipulatorColliders.includes('arm-sensor-color'));
 measurements.productionSensors={firstDistanceCm:firstDistance,changedDistanceCm:programReading.distanceCm,colorBeforeProgram:programReading.color};
});

check('physical color reads the decoded field image, its opacity and sensor switch, then actual pen ink',async()=>{
 const decoder=mockCanvasDecoder();
 try{
  const state=armState('gripper','parallel',[0,50,20,0]);state.robot.manipulator.sensors={color:true};state.field.image=imageFixture({width:1,height:1,pixels:[80,120,200,255],metres:1,opacity:.5});await ensureFieldImage(state.field.image);resetSimulation(state);
  assert.deepEqual(state.sim.manipulatorSensors.color,{r:160,g:180,b:220});state.field.image.sensors=false;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:240,g:240,b:240});
  const endpoint=state.sim.manipulatorSensors.rays.color.end;state.sim.penStrokes=[{id:'contact',color:'#4264d5',width:.004,points:[[endpoint[0],endpoint[1]+.0005,endpoint[2]]]}];stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:66,g:100,b:213});
  measurements.colorImage={rgba:[80,120,200,255],opacity:.5,composited:{r:160,g:180,b:220},disabled:{r:240,g:240,b:240},pen:{r:66,g:100,b:213}};
 }finally{decoder.restore();}
});

check('physical color reads enabled zone rims above authored lines at the hit elevation, and disabled rims reveal the line',()=>{
 const state=armState('gripper','parallel',[0,50,20,0]);state.robot.manipulator.sensors={color:true};resetSimulation(state);
 const point=state.sim.manipulatorSensors.rays.color.end,zone={id:'optical-checkpoint',type:'zone',zoneType:'checkpoint',x:point[0]-.1492,z:point[2],y:0,width:.3,depth:.3,color:'#ff0000',inkEnabled:true};state.objects=[zone];stepSimulation(state,0,idle);
 assert.deepEqual(state.sim.manipulatorSensors.color,{r:255,g:0,b:0});
 state.view={checkpoints:false};stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:255,g:0,b:0},'visibility controls do not erase opted-in optical paint');
 zone.inkEnabled=false;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:240,g:240,b:240});
 zone.inkEnabled=true;zone.y=.04;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:240,g:240,b:240},'paint at another level cannot leak onto the floor');
 zone.y=0;zone.x=point[0];stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:240,g:240,b:240},'the semantic centre and label are not optical ink');
 zone.zoneType='start';zone.z=point[2]+.146;zone.rotation=Math.PI/2;delete zone.inkEnabled;delete zone.color;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:41,g:155,b:121},'rotated start uses its default enabled rim and colour');
 state.lines=[{id:'guide',width:.02,color:'#222222',points:[[point[0]-.04,point[2]],[point[0]+.04,point[2]]],surface:{kind:'ground'}}];stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:41,g:155,b:121},'the enabled zone rim is the top paint layer');
 zone.inkEnabled=false;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:34,g:34,b:34},'disabling zone ink reveals the actual authored guide');
 measurements.zoneInkColor={enabledCheckpoint:{r:255,g:0,b:0},disabledOrOtherElevation:{r:240,g:240,b:240},rotatedStart:{r:41,g:155,b:121},zoneAboveGuide:{r:41,g:155,b:121},guideWithDisabledZone:{r:34,g:34,b:34}};
});

check('physical color reads the circular boundary colour, its width and switch before overlying ink',()=>{
 const state=armState('gripper','parallel',[0,50,20,0]);state.robot.manipulator.sensors={color:true};resetSimulation(state);
 const initial=state.sim.manipulatorSensors.rays.color.end,desiredX=Math.sqrt(.3*.3-initial[2]*initial[2]);state.field={...state.field,shape:'circle',diameter:.6,lineBoundary:true,boundaryColor:'#ff0000',boundaryWidth:.02,start:{x:desiredX-initial[0],z:0,yaw:0}};resetSimulation(state);
 const point=state.sim.manipulatorSensors.rays.color.end;near(Math.hypot(point[0],point[2]),.3,1e-6);assert.deepEqual(state.sim.manipulatorSensors.color,{r:255,g:0,b:0});
 state.field.lineBoundary=false;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:240,g:240,b:240});
 state.field.lineBoundary=true;state.field.boundaryColor='#3165b8';stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:49,g:101,b:184});
 state.field.diameter=.64;state.field.boundaryWidth=.01;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:240,g:240,b:240},'a narrow displaced rim does not paint the old coordinate');
 state.field.boundaryWidth=.06;stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:49,g:101,b:184});
 state.lines=[{id:'guide',width:.02,color:'#222222',points:[[point[0]-.04,point[2]],[point[0]+.04,point[2]]],surface:{kind:'ground'}}];stepSimulation(state,0,idle);assert.deepEqual(state.sim.manipulatorSensors.color,{r:34,g:34,b:34});
 measurements.circularBoundaryColor={hit:point,red:{r:255,g:0,b:0},changed:{r:49,g:101,b:184},disabledOrOutsideBand:{r:240,g:240,b:240},overlyingGuide:{r:34,g:34,b:34}};
});

function supportedBall(radius,{offsetY=0,offsetX=0,mass=.01}={}){
 const state=armState('gripper','parallel',[0,10,20,0]);state.robot.manipulator.gripper=1;state.robot.manipulator.targetGripper=1;const tool=getManipulatorToolPose(state.robot),y=tool.gripCenter.y+offsetY-radius;
 assert.ok(y>=0,'the complete sphere and its support must start above the floor');
 state.objects=[{id:'support',type:'platform',locked:true,x:tool.gripCenter.x,z:tool.gripCenter.z,width:.065,height:y,depth:.065},{id:'ball',type:'ball',radius,mass,material:'plastic',x:tool.gripCenter.x+offsetX,y,z:tool.gripCenter.z}];resetSimulation(state);state.robot.manipulator.targetGripper=0;return state;
}

check('real 3, 4 and 5 cm spheres close into the gripper, lift, travel and return to gravity on release',()=>{
 measurements.sphereGrips=[];
 for(const radius of [.015,.02,.025]){
  const state=supportedBall(radius);run(state,.5);assert.equal(state.sim.manipulatorTool.status,'holding');assert.equal(getPhysicsDiagnostics(state).activeConstraints,1);const low=state.objects[1].y;
  state.robot.manipulator.targets[2]=-5;run(state,1);assert.equal(state.sim.manipulatorTool.status,'holding');const high=state.objects[1].y;assert.ok(high>low+.05);const before=state.objects[1].x;
  state.robot.manipulator.targets[0]=30;run(state,.7);assert.equal(state.sim.manipulatorTool.status,'holding');assert.ok(Math.abs(state.objects[1].x-before)>.06);
  state.robot.manipulator.targetGripper=1;run(state,1);assert.equal(getPhysicsDiagnostics(state).activeConstraints,0);assert.equal(state.sim.manipulatorTool.heldObjectId,null);assert.ok(Math.abs(state.objects[1].y)<.003);
  measurements.sphereGrips.push({diameterMm:radius*2000,liftMm:(high-low)*1000,releasedBottom:state.objects[1].y});
 }
});

check('off-equator capture requires both real spherical pad contacts; distant, oversized and heavy balls are rejected',()=>{
 const state=supportedBall(.025,{offsetY:-.030});state.robot.manipulator.gripper=(.050-.006)/.060;stepSimulation(state,1/120,idle);assert.equal(getPhysicsDiagnostics(state).activeConstraints,0,'a 50 mm sphere AABB is not contact at its narrower off-equator section');run(state,.5);assert.equal(state.sim.manipulatorTool.status,'holding');const tool=getManipulatorToolPose(state.robot);assert.ok(tool.opening<.045,'contacted chord is smaller than the 50 mm bounding diameter');assert.ok(tool.opening>.035);
 const low=state.objects[1].y;state.robot.manipulator.targets[2]=-5;run(state,1);assert.equal(state.sim.manipulatorTool.status,'holding');assert.ok(state.objects[1].y>low+.05);
 const onePad=supportedBall(.02,{offsetX:.015});stepSimulation(onePad,1/120,idle);assert.equal(getPhysicsDiagnostics(onePad).activeConstraints,0,'one pad touching is insufficient');
 for(const spec of [{radius:.02,offsetX:.12},{radius:.04},{radius:.02,mass:.4}]){
  const s=supportedBall(spec.radius,spec);let loadRejected=false;for(let i=0;i<42;i++){stepSimulation(s,1/120,idle);assert.equal(getPhysicsDiagnostics(s).activeConstraints,0);assert.equal(s.sim.manipulatorTool.heldObjectId,null);loadRejected||=s.sim.manipulatorTool.status==='too-heavy';}if(spec.mass)assert.equal(loadRejected,true);
 }
 measurements.offEquatorGrip={sphereDiameterMm:50,openingMm:tool.opening*1000,verticalOffsetMm:-30,liftMm:(state.objects[1].y-low)*1000};
});

check('the first physical pen touch renders a round dot at the elevated TCP contact and raised pen stops drawing',()=>{
 const state=armState('pen'),tool=getManipulatorToolPose(state.robot),height=tool.tcp.y-.001;state.objects=[{id:'paper',type:'platform',x:0,z:-.22,width:.3,depth:.3,height,locked:true,material:'paper'}];resetSimulation(state);state.robot.manipulator.toolActive=true;stepSimulation(state,1/120,idle);
 assert.equal(state.sim.penStrokes.length,1);const stroke=state.sim.penStrokes[0];assert.equal(stroke.points.length,1);const point=stroke.points[0];near(point[0],tool.tcp.x);near(point[1],height+.0005);near(point[2],tool.tcp.z);assert.equal(state.lines.length,0);
 const layer=createPenStrokeLayerV16();layer.update(state.sim);const mesh=layer.group.children[0],positions=mesh.geometry.attributes.position;assert.ok(positions.count>=18);for(let i=0;i<positions.count;i++)near(positions.getY(i),height+.00051,1e-7);
 const dom=fakeDom(),renderer=new CanvasSceneRenderer({maxPixels:96*96});renderer.setSize(96,96);let blue=0;
 try{
  const scene=new THREE.Scene();scene.background=new THREE.Color('#ffffff');scene.add(layer.group);const camera=new THREE.OrthographicCamera(-.006,.006,.006,-.006,.001,1);camera.position.set(point[0],point[1]+.04,point[2]);camera.up.set(0,0,-1);camera.lookAt(...point);renderer.render(scene,camera);
  for(let i=0;i<renderer.pixels.length;i+=4)if(renderer.pixels[i]<100&&renderer.pixels[i+1]<140&&renderer.pixels[i+2]>180)blue++;assert.ok(blue>75,'actual CPU pixels contain the first blue contact dot');
 }finally{renderer.dispose();dom.restore();layer.dispose();}
 state.robot.manipulator.targets[2]=-5;run(state,1);assert.equal(state.sim.manipulatorTool.status,'waiting');const version=state.sim.penStrokeVersion,points=stroke.points.length;run(state,.2);assert.equal(state.sim.penStrokeVersion,version);assert.equal(stroke.points.length,points);
 measurements.penContact={surfaceHeight:height,firstPoint:point,firstDotBluePixels:blue,hoveringPenAddedPoints:0};
});

check('pen turns and endpoints remain visibly joined at the stored world elevation',()=>{
 const stroke={width:.002,color:'#4264d5',points:[[0,.12,0],[.006,.12,0],[.006,.12,.006]]},mesh=createPenStrokeMeshV16(stroke);mesh.updateMatrixWorld(true);
 try{
  // Ink intentionally opts out of editor picking; query its actual triangles
  // through the Three.js mesh primitive, not the disabled selection handler.
  for(const [x,z] of [[-.0005,0],[.0065,-.0005],[.006,.0065]]){const hits=[],ray=new THREE.Raycaster(new THREE.Vector3(x,.13,z),new THREE.Vector3(0,-1,0),0,.02);THREE.Mesh.prototype.raycast.call(mesh,ray,hits);assert.ok(hits.length>0,'contact ink fills the endpoint or outside turn');}
  const p=mesh.geometry.attributes.position;for(let i=0;i<p.count;i++)near(p.getY(i),.12001,1e-7);assert.ok(p.count/3<40,'round joins have bounded geometry');measurements.penJoinTriangles=p.count/3;
 }finally{dispose(mesh);}
});

after(()=>{
 const paths=['src/robot-model.js','src/robot-presets-v14.js','src/layout-settings-v6.js','src/line-sensor-v19.js','src/assembly-layout-v6.js','src/round-platform-v8.js','assets/round-v9/generate.py','assets/round-v9/generated.js','src/encoder-v19.js','src/encoder-pattern-v20.js','src/motor-telemetry-v19.js','src/manipulator-v15.js','src/manipulator-physics-v16.js','src/manipulator-ui-v15.js','src/manipulator-v16.css','src/manipulator-sensor-contract-v20.js','src/manipulator-sensors-v20.js','src/pen-strokes-v16.js','src/physics.js','src/main.js','src/scene.js','src/canvas-renderer.js','src/field-image-v13.js','src/field-palette-v12.js','src/field-surfaces-v19.js','src/field-zones-v17.js','src/field-runtime-v9.js','qa/robot-feedback-v20.test.mjs'];
 const report={revision:20,suite:'robot-feedback',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,physicalDeviceTest:false,scope:'Actual imported wheel-hole ray intersections, installed wrist optical modules, production fixed-step contacts and program sensor ticks, decoded field pixels, real sphere lift/release and CPU-rendered first pen contact. Teaching geometry and optical model; no hardware calibration.',sourceSha256:Object.fromEntries(paths.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))};
 writeFileSync('assets/validation/robot-feedback-v20.json',JSON.stringify(report,null,2)+'\n');
});
