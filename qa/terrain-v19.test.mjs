import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {makeFieldObject,createFieldPresetV9,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,rotateFieldObject,getFieldObjectExtents,estimateFieldMass,fieldShellThickness} from '../src/field-properties-v10.js';
import {terrainSlopeDegrees,fieldObjectDimensions} from '../src/field-geometry-v8.js';
import {createFieldSurfaceSamplerV19,createInkSurfaceSamplerV19,inkWorldPointsV19,objectInkSurfaceV19,fieldSelectionContourV19} from '../src/field-surfaces-v19.js';
import {resolveFieldAppearance} from '../src/field-palette-v12.js';
import {buildFieldAnnotation,buildFieldObject,createView} from '../src/scene.js';
import {resetSimulation,stepSimulation,terrainHeight} from '../src/physics.js';
import {fieldZoneContainsPoint,resetCourse,updateCourse,colorReflectance} from '../src/field-runtime-v9.js';
import {checkpointInkAt} from '../src/field-zones-v17.js';
import {normalizeProgramV14,stepProgramV14} from '../src/program-runtime-v14.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {getRobotLineSensorPoints} from '../src/robot-model.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {createFieldDocument,parseFieldDocument} from '../src/field-library-v12.js';
import {normalizeMarkSurfaceV19} from '../src/field-annotations-v11.js';

const files=['src/field-surfaces-v19.js','src/field-multilevel-v19.js','src/field-properties-v10.js','src/field-catalog-v9.js','src/field-runtime-v9.js','src/field-geometry-v8.js','src/field-palette-v12.js','src/field-zones-v17.js','src/field-appearance-v11.js','src/field-library-v12.js','src/field-annotations-v11.js','src/scene.js','src/physics.js','src/program-runtime-v14.js','src/robot-presets-v14.js','src/robot-model.js','src/wheel-parts-v21.js','assets/wheel-v21/generated.js','src/line-sensor-v19.js','src/drive-model-v17.js','qa/terrain-v19.test.mjs'];
const digest=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const testedSources=Object.fromEntries(files.map(path=>[path,digest(path)]));
const checks=[],measurements={},near=(actual,expected,epsilon=1e-8)=>assert.ok(Math.abs(actual-expected)<=epsilon,`${actual} != ${expected}`);
function check(name,fn){test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
const idle={pattern:'straight',speed:0,powered:true};
function project(objects=[],start={x:0,z:0,yaw:0,y:0}){return {robot:robotPresetConfig('user'),field:{width:10,depth:8,border:false,color:'#ffffff',start},objects,lines:[],circuit:{},sim:{},view:{}};}
function dispose(group){group.traverse(node=>{node.geometry?.dispose();for(const material of Array.isArray(node.material)?node.material:[node.material]){material?.map?.dispose();material?.dispose();}});}

check('metre-sized structures preserve the contact plane, precise angles and their estimated mass',()=>{
  const original=makeFieldObject('platform-30','large'),large=applyFieldPropertyPatch(original,{width:3.6,depth:1.2,height:.24});
  near(large.width,3.6);near(large.depth,1.2);near(large.height,.24);
  const rotated=rotateFieldObject(large,'x',31.5),extents=getFieldObjectExtents(rotated);
  near(rotated.y+rotated.height/2-extents.y,0);near(rotated.quaternion[0],Math.sin(31.5*Math.PI/360));
  const limited=applyFieldPropertyPatch(large,{width:7,depth:8,height:4});near(limited.width,5);near(limited.depth,5);near(limited.height,3);
  const slope=makeFieldObject('ramp-30','slope',{height:.18,depth:2.4});near(terrainSlopeDegrees(slope),Math.atan(.18/2.4)*180/Math.PI);
  const aluminium=applyFieldPropertyPatch(large,{material:'aluminium'});near(aluminium.mass,3.6*1.2*.24*2700);assert.ok(aluminium.mass>50);
});

check('PVC and cardboard have adjustable closed walls; solid materials use their entire volume',()=>{
  const box=makeFieldObject('pedestal-10','box');assert.match(box.label,/Коробка/);assert.equal(box.material,'paper');
  for(const material of ['pvc','paper']){
    const object=applyFieldPropertyPatch(box,{material,width:.2,depth:.3,height:.1,shellThickness:.002}),mass=estimateFieldMass(object);
    near(mass.volume,.2*.3*.1-.196*.296*.096);assert.equal(mass.construction,'shell');
    const thick=applyFieldPropertyPatch(object,{shellThickness:.006});assert.ok(thick.mass>object.mass);
    const loaded=normalizeFieldObject(JSON.parse(JSON.stringify(thick)),object.id,{});near(loaded.shellThickness,.006);near(loaded.mass,thick.mass);
  }
  for(const material of ['wood','clay','ceramic','aluminium']){const mass=estimateFieldMass({...box,material});near(mass.volume,.1*.1*.06);assert.equal(mass.construction,'solid');}
  const tiny={...box,height:.004,shellThickness:.03};near(fieldShellThickness(tiny),fieldObjectDimensions(tiny).height/2);
  for(const variant of ['platform-30','ramp-30','hill-30','arch-garage']){const object=makeFieldObject(variant,variant);assert.equal(object.material,'pvc');assert.equal(resolveFieldAppearance(object).color,'#f4f4ee');}
});

check('a bridge, a box on its roof and a rotated arch keep separate upper and lower support levels',()=>{
  const arch=makeFieldObject('arch-garage','arch',{width:1.2,depth:.8,height:.3,locked:true,rotation:.3});
  const roof=makeFieldObject('platform-30','roof',{width:.8,depth:1.8,height:.04,y:.3,locked:true});
  const box=makeFieldObject('pedestal-10','box',{width:.4,depth:.4,height:.12,y:.34,locked:true});
  const sample=createFieldSurfaceSamplerV19([arch,roof,box]);near(sample(0,0,.012),0);near(sample(0,0,.352),.34);near(sample(0,0,.472),.46);
  const state=project([arch,roof,box]);resetSimulation(state);near(state.sim.y,0);near(terrainHeight(state,0,0,.012),0);
  for(let i=0;i<60;i++)stepSimulation(state,1/120,idle);near(state.sim.y,0,.002);
  const ball=makeFieldObject('ball-pool-50','under-ball',{x:.22,z:0}),props=project([arch,roof,box,ball],{x:-1,z:1,y:0,yaw:0});resetSimulation(props);near(ball.y,0);
  for(let i=0;i<60;i++)stepSimulation(props,1/120,idle);near(ball.y,0,.002);
  measurements.support={lower:sample(0,0,.012),bridge:sample(0,0,.352),box:sample(0,0,.472)};
});

check('object ink follows upper and stacked surfaces, then moves with its bound support',()=>{
  const base=makeFieldObject('platform-30','base',{width:1,depth:1,height:.2,locked:true}),top=makeFieldObject('platform-30','top',{width:.5,depth:.5,height:.1,y:.2,locked:true});
  const line={id:'ink',points:[[-.2,0],[.2,0]],width:.025,color:'#000000',surface:objectInkSurfaceV19(top)},sample=createInkSurfaceSamplerV19([base,top],line);
  near(sample(0,0),.3);assert.equal(sample(.8,0),null);near(createInkSurfaceSamplerV19([base,top],{surface:{kind:'ground'}})(0,0),0);
  const mesh=buildFieldAnnotation(line,{objects:[base,top]});try{const positions=mesh.geometry.attributes.position;assert.ok(mesh.geometry.index.count>0);for(let i=0;i<positions.count;i++)near(positions.getY(i),.30001,1e-6);}finally{dispose(mesh);}
  top.x=1;Object.assign(top,rotateFieldObject(top,'y',90));const moved=inkWorldPointsV19(line,[base,top]);near(moved[0][0],1);near(moved[0][1],.2);near(sample(1,0),.3);
  assert.equal(createInkSurfaceSamplerV19([base],line)(0,0),null);
});

check('saved field bindings and shell thickness survive round trip while invalid anchors and dangling supports are rejected',()=>{
  const source=createFieldPresetV9('multilevel'),document=createFieldDocument(source,{name:'Три уровня'}),loaded=parseFieldDocument(JSON.stringify(document));
  assert.deepEqual(loaded.lines,document.lines);assert.equal(loaded.lines.filter(line=>line.surface?.kind==='object').length,source.lines.filter(line=>line.surface?.kind==='object').length);
  near(loaded.objects.find(o=>o.id==='level-bridge').shellThickness,.003);
  const missing=structuredClone(document);missing.lines.find(line=>line.surface?.kind==='object').surface.objectId='missing-support';assert.throws(()=>parseFieldDocument(missing),/отсутствующий предмет/);
  for(const anchor of [{x:Infinity,z:0,rotation:0},{x:'0',z:0,rotation:0},{x:13,z:0,rotation:0},{x:0,z:0,rotation:30}])assert.throws(()=>normalizeMarkSurfaceV19({kind:'object',objectId:'level-bridge',anchor}),/положение/);
  assert.throws(()=>normalizeMarkSurfaceV19({kind:'object',objectId:'bad/id'}),/предмет/);
});

check('actual optical rays read paint only on the physical surface and use the rendered material colour',()=>{
  const roof=makeFieldObject('platform-30','roof',{width:1.2,depth:1.2,height:.04,y:.30,locked:true,color:'#000000'}),state=project([roof],{x:0,z:0,yaw:0,y:.34});
  resetSimulation(state);stepSimulation(state,0,idle);near(state.sim.y,.34);
  const expected=colorReflectance(resolveFieldAppearance(roof).color);state.sim.lineReflectance.forEach(value=>near(value,expected));
  const opticalPoints=getRobotLineSensorPoints(state.robot);assert.ok(opticalPoints.length>0);const paintZ=(Math.min(...opticalPoints.map(point=>point.z))+Math.max(...opticalPoints.map(point=>point.z)))/2;
  // This fixture isolates surface height, not one historical sensor mount.
  // Keep every real optical footprint inside both same-width paint strips.
  for(const point of opticalPoints){assert.ok(Math.abs(point.x)<.5-.003);assert.ok(Math.abs(point.z-paintZ)<.05-.003);}
  state.lines=[{id:'bottom',points:[[-.5,paintZ],[.5,paintZ]],width:.1,color:'#000000',surface:{kind:'ground'}}];stepSimulation(state,0,idle);state.sim.lineReflectance.forEach(value=>near(value,expected));
  state.lines.push({id:'top',points:[[-.5,paintZ],[.5,paintZ]],width:.1,color:'#000000',surface:objectInkSurfaceV19(roof)});stepSimulation(state,0,idle);state.sim.lineReflectance.forEach(value=>near(value,0));
  const lower=project([roof]);lower.lines=[state.lines[1]];resetSimulation(lower);stepSimulation(lower,0,idle);lower.sim.lineReflectance.forEach(value=>near(value,1));
  measurements.optics={materialReflectance:expected,paintZ,opticalPoints,topPaint:state.sim.lineReflectance,lowerFloor:lower.sim.lineReflectance};
});

check('visible selection uses object contours and 30 cm start/finish use rounded rectangles',()=>{
  const block=makeFieldObject('block-wood','block',{width:.4,depth:.2,rotation:Math.PI/4}),points=fieldSelectionContourV19(block);
  assert.equal(points.length,4);const area=Math.abs(points.reduce((sum,p,i)=>sum+p[0]*points[(i+1)%points.length][1]-p[1]*points[(i+1)%points.length][0],0))/2;near(area,.08);
  for(const kind of ['start','finish']){const zone=makeFieldObject('zone-'+kind,kind);near(zone.width,.3);near(zone.depth,.3);assert.ok(fieldSelectionContourV19(zone).length>4);assert.equal(fieldZoneContainsPoint({x:.14,z:.14,y:0},zone),false);assert.equal(fieldZoneContainsPoint({x:.14,z:0,y:0},zone),true);}
});

check('checkpoint visibility, optical ink and physical floor are independent',()=>{
  const checkpoint=makeFieldObject('zone-checkpoint','checkpoint',{x:0,z:0,y:.36,inkEnabled:true,color:'#000000'}),state=project([checkpoint]);state.view={checkpoints:false,checkpointNumbers:false};state.sim={x:0,z:.4,y:0,time:0};
  resetCourse(state);updateCourse(state,{x:0,z:.4,y:0},{x:0,z:0,y:0},1);assert.deepEqual(state.sim.course.passed,[]);
  state.sim.y=.36;updateCourse(state,{x:0,z:.4,y:.36},{x:0,z:0,y:.36},1);assert.deepEqual(state.sim.course.passed,['checkpoint']);
  near(checkpointInkAt(state.field,[checkpoint],.149,0,.36),0);assert.equal(checkpointInkAt(state.field,[checkpoint],.149,0,0),null);
  checkpoint.inkEnabled=false;assert.equal(checkpointInkAt(state.field,[checkpoint],.149,0,.36),null);assert.equal(state.sim.course.finished,true);
});

check('a real top-view drawing gesture selects the highest stacked mesh and emits a saved binding',()=>{
  const dom=fakeDom();let view;
  try{
    const base=makeFieldObject('platform-30','base',{width:1.2,depth:1.2,height:.2,locked:true}),top=makeFieldObject('platform-30','top',{width:.8,depth:.8,height:.1,y:.2,locked:true}),state=project([base,top]);state.field.width=state.field.depth=2;state.robot.parts={};state.sim={x:-.7,y:0,z:.7,yaw:0,running:false};
    const created=[],host=new dom.Node();view=createView(host,{state,kind:'field',onLineCreate:line=>created.push(line)});view.setCamera('top');view.setTool('line');dom.step();const canvas=host.children[0];
    const emit=(type,x,y)=>{const event={type,pointerId:1,pointerType:'mouse',button:0,clientX:x,clientY:y,pageX:x,pageY:y,preventDefault(){},stopPropagation(){}};for(const callback of canvas.events.get(type)||[])callback(event);};
    emit('pointerdown',130,110);emit('pointermove',150,110);emit('pointerup',150,110);
    assert.equal(created.length,1);assert.equal(created[0].surface.kind,'object');assert.equal(created[0].surface.objectId,'top');assert.deepEqual(created[0].surface.anchor,{x:0,z:0,rotation:0});
  }finally{view?.dispose();dom.restore();}
});

check('native tennis geometry has a joined two-panel seam and a bounded felt nap',()=>{
  const object=makeFieldObject('ball-tennis','tennis'),group=buildFieldObject(object);try{const seam=group.getObjectByName('ball-seam'),nap=group.getObjectByName('tennis-felt-nap');assert.equal(seam.userData.channelKind,'two-felt-panels');assert.equal(nap.geometry.attributes.position.count,2880);assert.equal(nap.userData.noPick,true);near(estimateFieldMass(object).mass,.058);}finally{dispose(group);}
});

check('the complete three-level course runs on both robots from the same saved sensor blocks',()=>{
  measurements.fullLoops={};
  for(const kit of ['user','round']){
    const preset=createFieldPresetV9('multilevel'),state={...preset,robot:robotPresetConfig(kit),circuit:{},sim:{},view:{}};
    state.program=normalizeProgramV14({control:'simple',workspace:preset.program.workspace});resetSimulation(state);state.sim.running=true;
    const expected=state.objects.filter(o=>o.zoneType==='checkpoint').sort((a,b)=>a.sequence-b.sequence).map(o=>o.id),commands={pattern:'straight',speed:0,powered:true,programStep:dt=>stepProgramV14(state,dt)};
    let travel=0,maximumHeight=0,largestStep=0,corrections=0,unreadableSteps=0,upperCrossings=0,lowerCrossings=0;const started=performance.now();
    for(let i=0;i<120*560&&!state.sim.course.finished;i++){
      const old=[state.sim.x,state.sim.z];stepSimulation(state,1/120,commands);const distance=Math.hypot(state.sim.x-old[0],state.sim.z-old[1]);travel+=distance;largestStep=Math.max(largestStep,distance);maximumHeight=Math.max(maximumHeight,state.sim.y);if(state.sim.left!==state.sim.right)corrections++;if(state.sim.lineReflectance.every(value=>value===null))unreadableSteps++;
      if(Math.hypot(state.sim.x,state.sim.z)<.12){if(state.sim.y>.3)upperCrossings++;if(state.sim.y<.02)lowerCrossings++;}
    }
    measurements.fullLoops[kit]={program:'same saved actual sensor block VM',requestedSpeed:preset.program.speed,robot:state.robot.parts.chassis,lineSensor:state.robot.parts.lineSensor,drive:state.sim.motorTelemetry.mode,elapsed:state.sim.time,wallSeconds:(performance.now()-started)/1000,travel,maximumHeight,largestStep,corrections,unreadableSteps,upperCrossings,lowerCrossings,finalPose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw],course:structuredClone(state.sim.course),runtimeError:state.sim.programRuntime.error,geometryNavigatorUsed:false};
    assert.equal(state.sim.motorTelemetry.mode,'realistic',kit);assert.equal(state.sim.programRuntime.error,null,kit);assert.equal(state.sim.course.finished,true,kit);assert.deepEqual(state.sim.course.passed,expected,kit);assert.equal(state.sim.running,true,kit);assert.ok(Math.abs(state.sim.left)+Math.abs(state.sim.right)>.01,kit+' keeps its VM motor command after crossing');near(maximumHeight,.36,.002);assert.ok(travel>28&&travel<31,kit);assert.ok(corrections>100,kit);assert.ok(upperCrossings>20&&lowerCrossings>20,kit);assert.equal(unreadableSteps,0,kit);assert.ok(largestStep<.003,kit);assert.equal(state.sim.course.events.filter(event=>event.type==='finish').length,1,kit);
    const finishTime=state.sim.course.finishTime,finishElapsed=state.sim.course.elapsed,finishEvents=structuredClone(state.sim.course.events.filter(event=>event.type==='finish'));let continuedTravel=0;
    for(let i=0;i<120;i++){const before=[state.sim.x,state.sim.z];stepSimulation(state,1/120,commands);const moved=Math.hypot(state.sim.x-before[0],state.sim.z-before[1]);continuedTravel+=moved;assert.ok(moved<.003,kit+' continues without a discontinuity');}
    assert.equal(state.sim.running,true,kit);assert.ok(Math.abs(state.sim.left)+Math.abs(state.sim.right)>.01,kit);assert.ok(continuedTravel>.01,kit+' must physically continue beyond the finish');assert.equal(state.sim.programRuntime.error,null,kit);assert.equal(state.sim.course.finishTime,finishTime,kit);assert.equal(state.sim.course.elapsed,finishElapsed,kit);assert.deepEqual(state.sim.course.events.filter(event=>event.type==='finish'),finishEvents,kit);
    measurements.fullLoops[kit].afterFinish={seconds:1,continuedTravel,running:state.sim.running,motors:[state.sim.left,state.sim.right],pose:[state.sim.x,state.sim.y,state.sim.z],finishTimeUnchanged:true,finishEventCount:finishEvents.length};
  }
});

after(()=>{
  const changed=files.filter(path=>digest(path)!==testedSources[path]);checks.push({name:'focused source files remained unchanged during the run',passed:changed.length===0,...(changed.length?{changed}: {})});
  const report={suite:'terrain',revision:19,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,scope:'Deterministic simulator geometry, native scene pointer interaction and real optical rays/visible block VM; no hardware calibration or browser GPU claim.',physicalDeviceTest:false,sourceSha256:testedSources,sourceChangedDuringRun:changed};
  writeFileSync(new URL('../assets/validation/terrain-v19.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  assert.deepEqual(changed,[],'Source changed during focused checks; rerun after the controller freezes inputs.');
});
