import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {normalizeRobot} from '../src/catalog.js';
import {readAssemblySettings} from '../src/layout-settings-v6.js';
import {lineSensorPlacementsV6} from '../src/assembly-layout-v6.js';
import {getRoundLinePlacements} from '../src/round-platform-v8.js';
import {createRobotModel,getRobotMechanics,getRobotLineSensorPoints,getRobotGroundClearance,buildComponentModel} from '../src/robot-model.js';
import {getComponentFabricationFiles} from '../src/fabrication-selection-v6.js';
import {resetMotorTelemetryV19,finalizeMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {resetSimulation,stepSimulation,getTerrainClearance} from '../src/physics.js';

const checks=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const paths=['src/robot-model.js','src/robot-presets-v14.js','src/layout-settings-v6.js','src/assembly-layout-v6.js','src/round-platform-v8.js','src/line-sensor-v19.js','src/line-sensor-v18.js','src/encoder-v19.js','src/encoder-pattern-v20.js','src/motor-telemetry-v19.js','src/wheel-parts-v21.js','src/fabrication-selection-v6.js','src/mechanics-v5.js','src/physics.js','src/field-surfaces-v19.js','assets/wheel-v21/generate.py','assets/wheel-v21/generated.js','assets/wheel-v21/validation.json','assets/round-v9/generated.js','src/user-chassis.js','qa/wheel-v21.test.mjs'];
const sha=data=>createHash('sha256').update(data).digest('hex'),startHashes=Object.fromEntries(paths.map(path=>[path,sha(readFileSync(path))]));
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,`${a} versus ${b}`);
const dispose=root=>root.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[]))m.dispose();});
const at=(root,v)=>root.localToWorld(new THREE.Vector3(...v));
const downHits=(root,x,z)=>new THREE.Raycaster(new THREE.Vector3(x,.2,z),new THREE.Vector3(0,-1,0),0,.3).intersectObject(root,true);
const meshes=root=>{const result=[];root.traverse(o=>{if(o.isMesh&&!o.userData.printedLabel&&!o.material?.transparent)result.push(o);});return result;};
function assembly(id){const robot=robotPresetConfig(id),model=createRobotModel(robot);model.update({robot,sim:{wheelAngleL:0,wheelAngleR:0}},false);model.group.updateMatrixWorld(true);return{robot,model,mechanics:getRobotMechanics(robot)};}

// Test actual imported triangle surfaces against the oriented envelope of a
// small part. Using its whole local box is conservative for rounded PCB clips.
function triangleEntersBox(boxMesh,mesh,tolerance=.00002){
  if(!new THREE.Box3().setFromObject(boxMesh).intersectsBox(new THREE.Box3().setFromObject(mesh)))return false;
  boxMesh.geometry.computeBoundingBox();const box=boxMesh.geometry.boundingBox.clone().expandByScalar(-tolerance),inverse=boxMesh.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const points=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],triangle=new THREE.Triangle(...points),geometry=mesh.geometry,position=geometry.attributes.position,index=geometry.index;
  for(let i=0;i<(index?.count||position.count);i+=3){points.forEach((p,k)=>p.fromBufferAttribute(position,index?index.getX(i+k):i+k).applyMatrix4(inverse));if(box.intersectsTriangle(triangle))return true;}
  return false;
}

// Count the actual Float32 topology with exact coordinate equality. A valid
// OpenCascade solid alone cannot prove that its scene/STL tessellation closed.
function closedTopology(geometry){
  const position=geometry.attributes.position,index=geometry.index,canonical=new Map(),points=[],mapping=[];
  for(let i=0;i<position.count;i++){
    const p=[position.getX(i),position.getY(i),position.getZ(i)],key=p.join(',');
    if(!canonical.has(key)){canonical.set(key,points.length);points.push(p);}
    mapping.push(canonical.get(key));
  }
  const edgeCounts=new Map(),edgeWinding=new Map(),triangles=new Set(),parent=points.map((_,i)=>i);
  const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)parent[a]=b;};
  let volume=0,faces=0;
  for(let i=0;i<(index?.count||position.count);i+=3){
    const ids=[0,1,2].map(k=>mapping[index?index.getX(i+k):i+k]);
    assert.equal(new Set(ids).size,3,'collapsed Float32 triangle');
    const key=[...ids].sort((a,b)=>a-b).join('/');assert.equal(triangles.has(key),false,'duplicate triangle');triangles.add(key);
    const [a,b,c]=ids.map(id=>new THREE.Vector3(...points[id])),normal=b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(normal.lengthSq()>0,'zero-area Float32 triangle');volume+=a.dot(b.clone().cross(c))/6;faces++;
    for(let k=0;k<3;k++){
      const a=ids[k],b=ids[(k+1)%3],edge=a<b?`${a}/${b}`:`${b}/${a}`;
      edgeCounts.set(edge,(edgeCounts.get(edge)||0)+1);edgeWinding.set(edge,(edgeWinding.get(edge)||0)+(a<b?1:-1));join(a,b);
    }
  }
  assert.ok(volume>0,'outward winding and positive volume');
  for(const [edge,count]of edgeCounts){assert.equal(count,2,`open/non-manifold edge ${edge}`);assert.equal(edgeWinding.get(edge),0,`inconsistent edge winding ${edge}`);}
  assert.equal(new Set(parent.map((_,i)=>root(i))).size,1,'one connected plate surface');
  return{vertices:points.length,triangles:faces,edges:edgeCounts.size,volume,boundaryEdges:0,nonManifoldEdges:0,zeroAreaFaces:0,watertight:true};
}

check('new terrain assemblies use measured optical points and retain explicitly saved layouts',()=>{
  measurements.lineSensors=[];
  for(const id of ['user','round']){
    const {robot,model,mechanics}=assembly(id);
    try{
      const points=getRobotLineSensorPoints(robot),modules=[];model.parts.get('lineSensor').traverse(o=>{if(o.userData.lineSensorIndex!==undefined)modules.push(o);});
      assert.equal(points.length,2);assert.equal(modules.length,2);
      for(const [i,p]of points.entries()){
        const actual=at(modules[i],modules[i].userData.opticalOrigin);near(actual.x,p.x);near(actual.y,p.y);near(actual.z,p.z);near(p.y,.010);
        near(Math.abs(p.x),id==='user'?.022:.01937145934074321);near(p.z,id==='user'?-.046536:-.037344654691101084);
      }
      const placements=id==='user'?lineSensorPlacementsV6(2,'terrain',robot.parts.chassis):getRoundLinePlacements(robot),oldZ=id==='user'?-.058:-.042;
      const oldOverhang=mechanics.wheelZ-oldZ,newOverhang=mechanics.wheelZ-placements[0].hole[1];
      assert.ok(newOverhang/oldOverhang<.62&&newOverhang/oldOverhang>.49);
      measurements.lineSensors.push({id,points,mounts:placements.map(p=>p.hole),mountToAxleBeforeMm:oldOverhang*1000,mountToAxleAfterMm:newOverhang*1000});
    }finally{dispose(model.group);}
  }
  for(const lineSensorLayout of ['front','inset','narrow','wide','terrain'])assert.equal(readAssemblySettings({lineSensorLayout},19).lineSensorLayout,lineSensorLayout);
  for(const roundLineLayout of ['front','near','wide','terrain'])assert.equal(readAssemblySettings({roundLineLayout},19).roundLineLayout,roundLineLayout);
  assert.equal(readAssemblySettings({},19).lineSensorLayout,'front');assert.equal(readAssemblySettings({},19).roundLineLayout,'front');
  assert.equal(readAssemblySettings({},21).lineSensorLayout,'terrain');assert.equal(readAssemblySettings({},21).roundLineLayout,'terrain');
  const robot=robotPresetConfig('round');robot.roundLineLayout='near';robot.placements={lineSensor:{x:.002,z:.003,y:-.009,rotation:.12,deck:'base'}};
  const saved=structuredClone(robot.placements);normalizeRobot(robot);assert.equal(robot.roundLineLayout,'near');assert.deepEqual(robot.placements,saved);
});

check('line PCBs and clips clear actual motor triangles, and the two N20 PCBs do not intersect',()=>{
  measurements.lineFit=[];
  for(const id of ['user','round']){
    const {model}=assembly(id);
    try{
      const boards=meshes(model.parts.get('lineSensor')),motorMeshes=['Left','Right'].flatMap(side=>meshes(model.parts.get('motor'+side)));
      for(const a of boards)for(const b of motorMeshes)assert.equal(triangleEntersBox(a,b),false,`${id}: ${a.name} enters ${b.name}`);
      const pcbs=boards.filter(o=>o.name==='smart-tcrt5000-analog-pcb');assert.equal(pcbs.length,2);assert.equal(triangleEntersBox(pcbs[0],pcbs[1]),false);assert.equal(triangleEntersBox(pcbs[1],pcbs[0]),false);
      if(id==='round')for(const side of ['Left','Right']){
        const reader=model.parts.get('wheel'+side).getObjectByName('optical-encoder-reader-v19');
        for(const part of meshes(reader).filter(o=>o.name!=='encoder-signal-lead'))for(const motor of motorMeshes)assert.equal(triangleEntersBox(part,motor),false,`${part.name} enters N20 motor`);
      }
      measurements.lineFit.push({id,smallPartMeshes:boards.length,motorMeshes:motorMeshes.length,triangleEnvelopeIntersections:0});
    }finally{dispose(model.group);}
  }
});

check('new holes are real plate voids and previous line mounts retain material and holes',()=>{
  measurements.mounts=[];
  for(const id of ['user','round']){
    const {robot,model}=assembly(id),plate=model.parts.get('chassis');
    try{
      const layouts=id==='user'?['terrain','front','inset','narrow','wide']:['terrain','front','near','wide'];
      for(const layout of layouts)for(const count of [1,2,3]){
        const rows=id==='user'?lineSensorPlacementsV6(count,layout,robot.parts.chassis):getRoundLinePlacements({...robot,roundLineLayout:layout,lineSensorCount:count});
        for(const row of rows)assert.equal(downHits(plate,...row.hole).length,0,`${id}/${layout}/${count}: no hole ${row.hole}`);
      }
      for(const side of ['Left','Right']){
        const wheel=model.parts.get('wheel'+side),reader=wheel.getObjectByName('optical-encoder-reader-v19');
        const carrier=reader.getObjectByName(id==='user'?'inner-shaft-reader-carrier-v21':'inboard-encoder-bracket');
        for(const hole of reader.userData.mountingHoles){const p=at(wheel,hole.center);assert.equal(downHits(plate,p.x,p.z).length,0);assert.equal(downHits(carrier,p.x,p.z).length,0);measurements.mounts.push({id,side,pointMm:p.toArray().map(x=>x*1000)});}
        const carrierBounds=new THREE.Box3().setFromObject(carrier);near(carrierBounds.max.y,new THREE.Box3().setFromObject(plate).min.y,1e-6);
      }
      if(id==='user')for(const x of [-.0215,.0215])assert.ok(downHits(plate,x,-.0096).length>0,'web between old inset bore and encoder slot remains solid');
    }finally{dispose(model.group);}
  }
});

check('TT rotors are on the inner second shaft and pass through real slots through a full revolution',()=>{
  const {model,mechanics}=assembly('user');measurements.innerShaft=[];
  try{
    const plate=model.parts.get('chassis');
    for(const [side,sign]of [['Left',-1],['Right',1]]){
      const wheel=model.parts.get('wheel'+side),spin=wheel.getObjectByName('spin'),disk=spin.getObjectByName('output-shaft-encoder-disk-v19'),reader=wheel.getObjectByName('optical-encoder-reader-v19'),motor=mechanics.motors['motor'+side];
      assert.equal(reader.parent,wheel);assert.equal(reader.userData.shaftEnd,'inner-second-output');assert.equal(disk.userData.manufacturable,false);
      const center=disk.getWorldPosition(new THREE.Vector3()),fromMotor=-sign*(center.x-motor.x);near(fromMotor,.0145);assert.ok(fromMotor>motor.envelope.innerBody);assert.ok(fromMotor+.001<.0183,'disk and collar remain on the measured inner shaft');
      let capChecks=0;
      for(let turn=0;turn<24;turn++){
        spin.rotation.x=-turn*Math.PI/12;model.group.updateMatrixWorld(true);const position=disk.geometry.attributes.position,point=new THREE.Vector3(),seen=new Set();
        for(let i=0;i<position.count;i++){point.fromBufferAttribute(position,i).applyMatrix4(disk.matrixWorld);if(point.y<mechanics.baseY-1e-6)continue;const key=[point.x,point.z].map(v=>Math.round(v*1e7)).join('/');if(seen.has(key))continue;seen.add(key);assert.equal(downHits(plate,point.x,point.z).length,0,'rotating disk cap intersects plate');capChecks++;}
      }
      const motorMeshes=meshes(model.parts.get('motor'+side));for(const part of meshes(reader).filter(o=>o.name!=='encoder-signal-lead'))for(const native of motorMeshes)assert.equal(triangleEntersBox(part,native),false,`${part.name} enters TT motor`);
      measurements.innerShaft.push({side,centerMm:center.toArray().map(v=>v*1000),fromMotorMm:fromMotor*1000,capChecks,diskDiameterMm:disk.userData.diameter*1000,diskThicknessMm:disk.userData.thickness*1000,forkGapMm:reader.userData.forkGap*1000});
    }
  }finally{dispose(model.group);}
});

check('stationary optical beams see 20 TT slots and the five existing N20 hub apertures; telemetry agrees',()=>{
  measurements.encoders=[];
  for(const id of ['user','round']){
    const {robot,model}=assembly(id),sim={wheelAngleL:0,wheelAngleR:0};resetMotorTelemetryV19(robot,sim);
    try{
      for(const [side,sign]of [['Left',-1],['Right',1]]){
        const wheel=model.parts.get('wheel'+side),spin=wheel.getObjectByName('spin'),reader=wheel.getObjectByName('optical-encoder-reader-v19'),target=spin.getObjectByName(id==='user'?'output-shaft-encoder-disk-v19':'D3 hub');assert.ok(target);
        if(id==='round')assert.equal(spin.getObjectByName('output-shaft-encoder-disk-v19'),undefined);
        const openings=[],fixedOrigin=at(wheel,reader.userData.sensingOrigin);
        for(let i=0;i<720;i++){
          spin.rotation.x=-i*Math.PI/360;model.group.updateMatrixWorld(true);const origin=at(wheel,reader.userData.sensingOrigin),direction=new THREE.Vector3(...reader.userData.sensingDirection).transformDirection(wheel.matrixWorld);near(origin.distanceTo(fixedOrigin),0);
          openings.push(new THREE.Raycaster(origin,direction,0,.04).intersectObject(target).length===0);
        }
        const count=openings.filter((open,i)=>open&&!openings[(i+719)%720]).length;assert.equal(count,id==='user'?20:5);
        sim[side==='Left'?'wheelAngleL':'wheelAngleR']=sign*Math.PI*2;finalizeMotorTelemetryV19(robot,sim,1);const telemetry=sim.motorTelemetry[side.toLowerCase()];assert.equal(Math.abs(telemetry.pulses),count);assert.equal(telemetry.pulsesPerRevolution,count);assert.equal(reader.userData.channels,1);assert.equal(telemetry.directionSource,'simulated-output-shaft');
        measurements.encoders.push({id,side,rayDetectedApertures:count,pulses:telemetry.pulses,fixedReader:true});
      }
    }finally{dispose(model.group);}
  }
});

check('new presets climb steeper ramps in production physics while explicit previous layouts stop at entry',()=>{
  measurements.ramps=[];
  for(const id of ['user','round'])for(const legacy of [false,true]){
    const robot=robotPresetConfig(id),angle=id==='user'?14:16;if(legacy)robot[id==='user'?'lineSensorLayout':'roundLineLayout']=id==='user'?'front':'near';
    const state={robot,sim:{},objects:[{id:'slope',type:'ramp',x:0,z:0,width:.72,depth:1,height:Math.tan(angle*Math.PI/180),locked:true}],lines:[],field:{width:3,depth:3,border:false,start:{x:0,z:.8,yaw:0}},circuit:{}};
    resetSimulation(state);state.sim.running=true;let minimum=Infinity,peak=0,blocked=0,frames=0;
    for(;frames<2400&&state.sim.z>-.35;frames++){
      stepSimulation(state,1/120,{speed:.7,pattern:'straight',powered:true,lineSensorConnected:true});if(frames%5===0)minimum=Math.min(minimum,getTerrainClearance(state).clearance);peak=Math.max(peak,state.sim.y);if(/упирается/.test(state.sim.status))blocked++;if(blocked>50)break;
    }
    if(legacy){assert.ok(state.sim.z>.5);assert.match(state.sim.status,/Датчик линии упирается/);}
    else{assert.ok(state.sim.z<-.35,`${id}: ${state.sim.z} ${state.sim.status}`);assert.ok(peak>.20);assert.ok(minimum>=-.00026,`new ${id} clearance ${minimum}`);}
    measurements.ramps.push({id,legacy,angleDegrees:angle,endZ:state.sim.z,peakHeight:peak,minimumClearance:minimum,seconds:frames/120,status:state.sim.status,geometricApproachDegrees:getRobotGroundClearance(robot).frontApproachDegrees});
  }
  for(const id of ['user','round']){const rows=measurements.ramps.filter(r=>r.id===id);assert.ok(rows[0].geometricApproachDegrees>rows[1].geometricApproachDegrees+4);}
});

check('CAD downloads match rendered bounds, have new bores, and preserve source files',()=>{
  const validation=JSON.parse(readFileSync('assets/wheel-v21/validation.json','utf8'));measurements.cad=[];
  for(const [id,key]of [['chassis-user-platform','tt-narrow'],['chassis-user-platform-wide','tt-wide'],['chassis-round-160','round']]){
    const row=validation.plates[key];assert.equal(row.validSolid,true);assert.equal(row.solidCount,1);assert.equal(row.outerBoundsUnchanged,true);assert.equal(sha(readFileSync(row.source)),row.sourceSha256);
    const files=getComponentFabricationFiles(id),stl=files.find(f=>f.filename.endsWith('.stl'));assert.ok(stl.filename.endsWith('-v21.stl'));
    for(const file of files)assert.equal(sha(gunzipSync(Buffer.from(file.gzipBase64,'base64'))),file.sha256);
    const bytes=gunzipSync(Buffer.from(stl.gzipBase64,'base64')),geometry=new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));geometry.rotateX(-Math.PI/2);geometry.scale(.001,.001,.001);geometry.computeBoundingBox();
    const model=buildComponentModel(id);model.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(model),exported=geometry.boundingBox,stlMesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));stlMesh.updateMatrixWorld(true);
    try{for(const axis of ['x','y','z']){near(bounds.min[axis],exported.min[axis],1e-6);near(bounds.max[axis],exported.max[axis],1e-6);}
      for(const cut of [...row.newHoles,...row.newSlots])assert.equal(downHits(stlMesh,cut.x/1000,cut.z/1000).length,0,'exported STL cut matches rendered plate');}
    finally{dispose(model);geometry.dispose();stlMesh.material.dispose();}
    measurements.cad.push({id,sourceSha256:row.sourceSha256,stlSha256:stl.sha256,removedVolumeMm3:row.originalVolumeMm3-row.volumeMm3,outerBoundsUnchanged:true});
  }
  const originals=JSON.parse(readFileSync('assets/user-chassis/original-sha256.json','utf8')).sha256;
  for(const [file,expected]of Object.entries(originals))assert.equal(sha(readFileSync('assets/user-chassis/original/'+file)),expected);
});

check('all three plates are closed oriented surfaces in actual scene Float32 and downloaded STL coordinates',()=>{
  const validation=JSON.parse(readFileSync('assets/wheel-v21/validation.json','utf8'));measurements.topology=[];
  for(const [id,key]of [['chassis-user-platform','tt-narrow'],['chassis-user-platform-wide','tt-wide'],['chassis-round-160','round']]){
    const row=validation.plates[key],model=buildComponentModel(id),parts=meshes(model);assert.equal(parts.length,1);
    const render=closedTopology(parts[0].geometry),file=getComponentFabricationFiles(id).find(f=>f.filename.endsWith('.stl'));
    const bytes=gunzipSync(Buffer.from(file.gzipBase64,'base64')),stl=new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    try{
      const exported=closedTopology(stl);
      assert.ok(Math.abs(render.volume*1e9-exported.volume)/exported.volume<1e-6,'same solid in metre and millimetre representations');
      assert.equal(row.renderTopology.watertight,true);assert.equal(row.stlTopology.watertight,true);
      assert.ok(row.renderTopology.maximumWeldDisplacement<=2e-9);assert.ok(row.stlTopology.maximumWeldDisplacement<=2e-6);
      measurements.topology.push({id,render:{...render,volumeMm3:render.volume*1e9},stl:{...exported,volumeMm3:exported.volume},renderWeldNm:row.renderTopology.maximumWeldDisplacement*1e9,stlWeldNm:row.stlTopology.maximumWeldDisplacement*1e6});
    }finally{dispose(model);stl.dispose();}
  }
});

after(()=>{
  const endHashes=Object.fromEntries(paths.map(path=>[path,sha(readFileSync(path))])),changed=paths.filter(path=>startHashes[path]!==endHashes[path]);
  const report={revision:21,suite:'wheel-mechanics',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256:startHashes,sourceChangedDuringRun:changed,physicalDeviceTest:false,
    scope:'Actual source motor triangles versus oriented PCB/clip envelopes; disk cap against real cutouts; real optical ray apertures and production telemetry; production fixed-step ramp entry/traversal; immutable source CAD and matching current downloads; exact closed Float32 scene/STL topology, orientation and connectedness. No fabricated mount, physical grip-fit, traction or structural-strength validation.'};
  writeFileSync('assets/validation/wheel-v21.json',JSON.stringify(report,null,2)+'\n');assert.deepEqual(changed,[],'Source changed during the focused run; rerun when stable');
});
