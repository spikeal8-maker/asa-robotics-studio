import * as THREE from 'three';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {defaultRobotParts,normalizeRobot} from '../src/catalog.js';
import {createRobotModel,getRobotPusherPose,getRobotGroundClearance,getRobotStability} from '../src/robot-model.js';
function tag(root,id){let result;root?.traverse(o=>{if(o.userData.componentId===id)result=o;});return result;}
const geometries={};
function meshes(group,unite=false){const out=[];group?.traverse(o=>{if(!o.isMesh||o.userData.printedLabel||o.material?.transparent)return;const geometry=o.geometry,pa=geometry.attributes.position.array,ia=geometry.index?.array;const hash=createHash('sha256').update(Buffer.from(pa.buffer,pa.byteOffset,pa.byteLength));if(ia)hash.update(Buffer.from(ia.buffer,ia.byteOffset,ia.byteLength));const id=hash.digest('hex');if(!geometries[id])geometries[id]={positions:Array.from(pa),indices:ia?Array.from(ia):null};out.push({name:o.name,geometry:id,matrix:o.matrixWorld.elements});});return {meshes:out,unite};}
// Full local import closure of the actual assembly factories, including their
// generated plates. Changing a derived CAD mesh must invalidate this proof
// even when its importing JavaScript wrapper did not change.
const sourceFiles=[
 'assets/round-v9/generated.js','assets/wheel-v21/generated.js',
 'src/assembly-layout-v6.js','src/asset-data.js','src/battery-holder-prepared-v7.js',
 'src/catalog-parts-v6.js','src/catalog.js','src/component-assets-v4.js','src/component-labels-v5.js',
 'src/custom-parts-v8.js','src/encoder-pattern-v20.js','src/encoder-v19.js','src/fabrication.js','src/imported-v4.js',
 'src/layout-settings-v6.js','src/line-sensor-v18.js','src/line-sensor-v19.js','src/sensor-layout-v27.js','src/mechanics-v5.js',
 'src/motor-telemetry-v19.js','src/parts-v6.js','src/robot-model.js','src/round-platform-v8.js',
 'src/standard-wheels-v5.js','src/user-chassis.js','src/wheel-parts-v21.js',
 'package-lock.json','requirements-qa.txt','qa/export-mechanics-v8.mjs','qa/validate-mechanics-v8.py',
];
const hashSources=()=>Object.fromEntries(sourceFiles.map(f=>[f,createHash('sha256').update(readFileSync(new URL('../'+f,import.meta.url))).digest('hex')]));
const sourceSha256=hashSources();
const cases=[],summary=[];
function run(name,overrides={},sweep=false,continuous=false){
 const config=normalizeRobot({parts:{...defaultRobotParts(),...overrides.parts},placements:{},lineSensorCount:2,lineSensorLayout:'front',servoAngle:0,servoLevel:'lower',...overrides});
 const model=createRobotModel(config);model.update({robot:config,sim:{servoAngle:config.servoAngle}},true);model.group.updateMatrixWorld(true);
 const component=slot=>tag(model.parts.get(slot),config.parts[slot]);
 const objects={};for(const slot of ['chassis','topPlate','driver','motorLeft','motorRight','battery','breadboard','controller','motorMounts','standoffs','lineSensor','powerSwitch','auxSwitch','caster','casterRiser','wheelLeft','wheelRight','fasteners'])objects[slot]=meshes(model.parts.get(slot));
 objects.servo=meshes(component('servo'),true);objects.arm=meshes(model.parts.get('servo').getObjectByName('pusher-arm'));objects.range=meshes(component('sensor'));
 objects.rangeHolder=meshes(tag(model.parts.get('sensor'),config.parts.sensor==='sensor-ping3'?'range-eye-holder-ping-v7':'range-eye-holder-hcsr04-v7'));
 if(continuous){
   // The exact conservative solid swept by the printed 70 mm capsule arm
   // through the full 0..180 degrees: front semicircle and rear rounded lip.
   const shape=new THREE.Shape(),r=.004,len=.070;shape.moveTo(-len,-r);shape.lineTo(len,-r);shape.absarc(len,0,r,-Math.PI/2,0,false);shape.absarc(0,0,len+r,0,Math.PI,false);shape.absarc(-len,0,r,Math.PI,Math.PI*1.5,false);shape.closePath();
   const g=new THREE.ExtrudeGeometry(shape,{depth:.003,bevelEnabled:false,curveSegments:256});g.rotateX(-Math.PI/2);
   const swept=new THREE.Mesh(g),pose=getRobotPusherPose(config,90);swept.position.set(pose.pivot.x,pose.arm.center.y-.0015,pose.pivot.z);swept.updateMatrixWorld(true);swept.name='Full closed 180-degree pusher sweep';objects.sweptArm=meshes(swept);
 }
 const pairs=continuous?['chassis','topPlate','driver','motorLeft','motorRight','battery','breadboard','controller','motorMounts','standoffs','lineSensor','powerSwitch','auxSwitch','caster','casterRiser','wheelLeft','wheelRight','fasteners','range','rangeHolder'].map(slot=>['sweptArm',slot]):sweep?[['arm','range'],['arm','rangeHolder'],['arm','breadboard'],['arm','controller'],['arm','lineSensor']]:[
  ['driver','motorLeft'],['driver','motorRight'],['driver','motorMounts'],['driver','battery'],['driver','chassis'],['driver','caster'],['battery','topPlate'],['battery','standoffs'],['battery','powerSwitch'],['battery','auxSwitch'],['battery','chassis'],
  ['servo',config.servoLevel==='upper'?'topPlate':'chassis'],['servo','range'],['servo','rangeHolder'],['servo','breadboard'],['lineSensor','motorLeft'],['lineSensor','motorRight'],['lineSensor','driver'],['lineSensor','chassis'],
  ['range','rangeHolder'],['range','chassis'],['rangeHolder','chassis'],['rangeHolder','topPlate'],['breadboard','topPlate'],['controller','breadboard'],['controller','battery']];
 cases.push({name,objects,pairs});
 if(!sweep&&!continuous)summary.push({name,config,clearance:getRobotGroundClearance(config),stability:getRobotStability(config),pusher:getRobotPusherPose(config,90)});
}
if(process.argv.includes('--sweep-only'))for(const servoLevel of ['lower','upper'])run(`${servoLevel}ContinuousSweep`,{servoLevel},false,true);
else {
run('wide18650lower');run('wide18650upper',{servoLevel:'upper'});run('widePingLower',{parts:{...defaultRobotParts(),sensor:'sensor-ping3'}});run('widePingUpper',{servoLevel:'upper',parts:{...defaultRobotParts(),sensor:'sensor-ping3'}});
for(const n of [3,4,6,8])run('wideAA'+n,{parts:{...defaultRobotParts(),battery:`battery-${n}aa`}});
for(const n of [6,8])run('wideAA'+n+'Upper',{servoLevel:'upper',parts:{...defaultRobotParts(),battery:`battery-${n}aa`}});
for(const count of [1,3]){run('wideLine'+count,{lineSensorCount:count});run('wideLine'+count+'Upper',{lineSensorCount:count,servoLevel:'upper'});}
for(const count of [1,2,3])run('wideInset'+count,{lineSensorCount:count,lineSensorLayout:'inset'});
for(const servoLevel of ['lower','upper']){run(`${servoLevel}ContinuousSweep`,{servoLevel},false,true);run(`${servoLevel}PingContinuousSweep`,{servoLevel,parts:{...defaultRobotParts(),sensor:'sensor-ping3'}},false,true);run(`${servoLevel}Line3ContinuousSweep`,{servoLevel,lineSensorCount:3},false,true);}
for(const servoLevel of ['lower','upper'])for(let servoAngle=0;servoAngle<=180;servoAngle+=15)run(`${servoLevel}Sweep${servoAngle}`,{servoLevel,servoAngle},true);
}
if(JSON.stringify(hashSources())!==JSON.stringify(sourceSha256))throw Error('Source changed during mesh export. Rerun export.');
writeFileSync(join(tmpdir(),'asa-mechanics-v8-meshes.json'),JSON.stringify({geometries,cases,sourceSha256}));writeFileSync(join(tmpdir(),'asa-mechanics-v8-kinematics.json'),JSON.stringify(summary,null,2));
console.log(JSON.stringify({cases:cases.length,assemblyCases:summary.length,pairs:cases.reduce((n,c)=>n+c.pairs.length,0)}));
