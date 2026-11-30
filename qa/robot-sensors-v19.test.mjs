import {getStandardCompatibilityIssues,getInstallationCompatibility} from '../src/compatibility-v8.js';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {SMART_TCRT_AO_V19 as Q,isAnalogLineSensorV19} from '../src/line-sensor-v19.js';
import {simpleLineReadingV18,qtr1aReadingV18} from '../src/line-sensor-v18.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {normalizeRobot,defaultRobotParts,getComponent} from '../src/catalog.js';
import {createRobotModel,buildComponentModel,getRobotLineSensorPoints,getRobotMechanics} from '../src/robot-model.js';
import {readAssemblySettings} from '../src/layout-settings-v6.js';
import {circuitLayoutV14} from '../src/electronics-view-v14.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {readProgramPinV17} from '../src/program-runtime-v14.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentPreviewSVG} from '../src/field-library-v12.js';
import {makeFieldObject} from '../src/field-catalog-v9.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {inkWorldPointsV19} from '../src/field-surfaces-v19.js';

const checks=[];
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const dispose=group=>group.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:n.material?[n.material]:[])m.dispose();});

check('new TT/N20 presets expose their AO optics ahead of the wheels, while saved KY-033 remains digital',()=>{
  for(const preset of ['user','round']){
    const robot=robotPresetConfig(preset);assert.equal(getInstallationCompatibility(robot,Q.id).allowed,true);assert.deepEqual(getStandardCompatibilityIssues(robot).filter(x=>x.severity==='error'),[]);assert.equal(robot.parts.lineSensor,Q.id);assert.equal(isAnalogLineSensorV19(robot.parts.lineSensor),true);
    assert.equal(robot[preset==='user'?'lineSensorLayout':'roundLineLayout'],preset==='user'?'front':'near');
    const points=getRobotLineSensorPoints(robot),mechanics=getRobotMechanics(robot);assert.equal(points.length,2);
    for(const point of points){near(point.y,.010);const lead=mechanics.wheelZ-mechanics.radiusL-point.z;assert.ok(lead>.015&&lead<.025,`front optical lead ${lead}`);}
  }
  const saved={parts:{...defaultRobotParts(),lineSensor:'lineSensor-tcrt5000'},lineSensorLayout:'front',placements:{lineSensor:{x:.002,y:-.029,z:.003,deck:'base',rotation:0}}};
  const robot=normalizeRobot({...structuredClone(saved),...readAssemblySettings(saved,17)});
  assert.equal(getComponent(robot.parts.lineSensor).output,'DO');assert.equal(robot.lineSensorLayout,'front');assert.deepEqual(robot.placements,saved.placements);
});

check('visible Smart AO reference has the specified envelope and two optical windows',()=>{
  const model=buildComponentModel(Q.id);try{
    for(const [a,b] of model.userData.dimensions.map((n,i)=>[n,[Q.width,Q.height,Q.depth][i]]))near(a,b);
    assert.deepEqual(model.userData.mountingHoles,[]);assert.ok(model.getObjectByName('tcrt5000-ir-pair'));near(model.userData.opticalOrigin[1],Q.opticalHeight);
    assert.equal(getComponent(Q.id).pins,3);assert.equal(getComponent(Q.id).output,'AO');assert.equal(getComponent(Q.id).manufacturable,false);
  }finally{dispose(model);}
});

check('TT disks rotate with the wheels and N20 readers watch existing wheel apertures from fixed mounts',()=>{
  for(const preset of ['user','round']){
    const robot=robotPresetConfig(preset),model=createRobotModel(robot);
    try{
      model.update({robot,sim:{wheelAngleL:1.2,wheelAngleR:-.7},selected:null,view:{}},true);
      for(const [side,angle] of [['Left',1.2],['Right',-.7]]){
        const wheel=model.parts.get('wheel'+side),spin=wheel.getObjectByName('spin'),disk=spin.getObjectByName('output-shaft-encoder-disk-v19'),reader=wheel.getObjectByName('optical-encoder-reader-v19');
        assert.ok(reader);near(spin.rotation.x,-angle);assert.notEqual(reader.parent,spin);assert.equal(reader.userData.channels,1);
        if(preset==='user'){assert.ok(disk);assert.equal(disk.geometry.parameters.shapes.holes.length,21);assert.equal(disk.userData.pulsesPerRevolution,20);}
        else{assert.equal(disk,undefined);assert.equal(reader.userData.pattern,'wheel-apertures');assert.equal(reader.userData.pulsesPerRevolution,5);}
      }
    }finally{dispose(model.group);}
  }
});

check('production optics and analog pin retain dark/bright polarity for Smart AO',()=>{
  const values=[];
  for(const color of ['#000000','#777777','#ffffff']){
    const state={robot:robotPresetConfig('user'),field:{width:5,depth:5,border:false,color,start:{x:0,z:0,yaw:0}},objects:[],lines:[],sim:{},circuit:{powered:true,lineSensorConnected:true}};
    resetSimulation(state);stepSimulation(state,0,{speed:0,powered:true,pattern:'straight'});
    const reading=simpleLineReadingV18(state,0);assert.equal(reading.available,true);assert.equal(reading.readable,true);
    const adc=readProgramPinV17(state,'A0',{analog:true});near(adc,qtr1aReadingV18(state,0).adc);near(adc+reading.reflection,1023);values.push(adc);
    state.circuit.powered=false;assert.equal(readProgramPinV17(state,'A0',{analog:true}),0);
  }
  assert.ok(values[0]>values[1]&&values[1]>values[2],JSON.stringify(values));
});

check('existing circuit maps a Smart AO signal to A0 without relabelling it as digital KY-033',()=>{
  const layout=circuitLayoutV14({robot:robotPresetConfig('user'),sim:{}});
  const component=layout.components.find(c=>c.id==='line-sensor');assert.equal(component.output,'AO');assert.match(component.label,/TCRT5000 AO/);
  const signal=layout.wires.find(w=>w.id==='line-0');assert.deepEqual(signal.toRef,['line-sensor',0,'AO']);assert.deepEqual(signal.fromRef,['board','A0']);
});

check('surface anchors, shell material and large objects survive strict field/project mark transport',()=>{
  const object=makeFieldObject('platform','deck',{x:0,z:0,width:2.4,depth:1.2,height:.18,material:'pvc',shellThickness:.003}),line={id:'paint',points:[[-.2,0],[.2,0]],width:.02,color:'#202020',surface:{kind:'object',objectId:'deck',anchor:{x:0,z:0,rotation:0}}};
  const source={field:{width:8,depth:8,start:{x:0,z:0,yaw:0}},objects:[object],lines:[line]};
  const doc=parseFieldDocument(JSON.stringify(createFieldDocument(source)));assert.deepEqual(doc.lines[0].surface,line.surface);near(doc.objects[0].width,2.4);near(doc.objects[0].shellThickness,.003);
  assert.deepEqual(normalizeFieldMark(line,'paint',source.field).surface,line.surface);
  doc.objects[0].x=1;doc.objects[0].rotation=Math.PI/2;const points=inkWorldPointsV19(doc.lines[0],doc.objects);near(points[0][0],1);near(points[0][1],.2);
  const invalid=structuredClone(doc);invalid.lines[0].surface.anchor.x=Infinity;assert.throws(()=>parseFieldDocument(invalid));
  const missing=structuredClone(doc);missing.objects=[];assert.throws(()=>parseFieldDocument(missing),/отсутствующий предмет/);
});


check('attached ink keeps its source frame when its support moves and the field shrinks',()=>{
 const object=makeFieldObject('platform-30','support',{x:0,z:0}),line={id:'paint',points:[[1.9,0],[2.1,0]],width:.02,color:'#222222',surface:{kind:'object',objectId:'support',anchor:{x:2,z:0,rotation:0}}};
 const field={width:1,depth:1,start:{x:0,z:0,yaw:0}},normalized=normalizeFieldMark(line,'paint',field);
 assert.deepEqual(normalized.points,line.points);const doc=parseFieldDocument(JSON.stringify(createFieldDocument({field,objects:[object],lines:[normalized]})));
 const points=inkWorldPointsV19(doc.lines[0],doc.objects);near(points[0][0],-.1);near(points[1][0],.1);
 const svg=fieldDocumentPreviewSVG(doc),paint=svg.indexOf('data-surface-id="support"');assert.ok(paint>svg.indexOf('fill="#f4f4ee"'),'bound ink is drawn after its support');
 assert.match(svg,/<polyline data-mark-id="paint" points="71\.2,50 88\.8,50"/);

});

after(()=>{const paths=['src/line-sensor-v19.js','src/line-sensor-v18.js','src/catalog.js','src/compatibility-v8.js','src/robot-model.js','src/robot-presets-v14.js','src/assembly-layout-v6.js','src/round-platform-v8.js','src/layout-settings-v6.js','src/encoder-v19.js','src/encoder-pattern-v20.js','src/electronics-view-v14.js','src/field-library-v12.js','src/field-annotations-v11.js','src/physics.js','qa/robot-sensors-v19.test.mjs'];writeFileSync('assets/validation/robot-sensors-v19.json',JSON.stringify({revision:19,suite:'robot-sensors',passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,scope:'Actual dimensioned Three.js geometry, production optical/pin model and document transport; no manufactured mount or physical sensor calibration.',checks,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))},null,2)+'\n');});
