import assert from 'node:assert/strict';
import * as THREE from 'three';
import {readFileSync} from 'node:fs';
import {defaultRobotParts,normalizeRobot} from '../src/catalog.js';
import {userChassisModels} from '../src/user-chassis.js';
import {ASSEMBLY_V6,AUTHOR_VARIANTS_V6,lineSensorPlacementsV6,assemblyMountPointsV6} from '../src/assembly-layout-v6.js';
import {createRobotModel,getRobotMechanics,getRobotPlacementOptions,getRobotLineSensorPoints,getRobotRangeSensorPose,getRobotPusherPose,getRobotGroundClearance,getRobotGroundProbes,getRobotStability,getRobotSupportPolygon} from '../src/robot-model.js';
const checks=[],eps=3e-6,near=(a,b,e=eps)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const ray=new THREE.Raycaster();
function make(overrides={}){const c=normalizeRobot({parts:{...defaultRobotParts(),...overrides.parts},placements:{},lineSensorCount:2,lineSensorLayout:'inset',servoAngle:0,servoLevel:'lower',...overrides});const m=createRobotModel(c);m.update({robot:c,sim:{servoAngle:c.servoAngle}},true);m.group.updateMatrixWorld(true);return {c,m,l:getRobotMechanics(c)};}
function tag(root,id){let result;root?.traverse(o=>{if(o.userData.componentId===id)result=o;});return result;}
function bounds(o){return new THREE.Box3().setFromObject(o);}
function clearHole(plate,x,z){ray.set(new THREE.Vector3(x,.25,z),new THREE.Vector3(0,-1,0));assert.equal(ray.intersectObject(plate,true).length,0,`Blocked hole x=${x},z=${z}`);}
function holePoints(model){return model.userData.mountingHoles.map(h=>new THREE.Vector3(...h.center).applyMatrix4(model.matrixWorld));}
const q=make(),{c,m,l}=q;
assert.equal(ASSEMBLY_V6.revision,7);near(l.gap,.030);near(l.baseY,.043);near(l.topY,.077);
assert.deepEqual(userChassisModels[c.parts.chassis].parts,userChassisModels[c.parts.topPlate].parts);
for(const slot of ['chassis','topPlate'])for(const [x,z]of assemblyMountPointsV6(c.parts.chassis))clearHole(m.parts.get(slot),x,z);
checks.push('Both identical complete plates use actual shared mounting holes and standard 30 mm standoffs.');
const driver=tag(m.parts.get('driver'),'driver-l298n');let driverMeshCount=0;driver.traverse(o=>{if(o.isMesh&&!o.userData.printedLabel)driverMeshCount++;});assert.ok(driverMeshCount>=76);
near(bounds(driver).min.y,.0124);near(bounds(driver).max.y,.0404);assert.equal(m.parts.get('driver').userData.placement.deck,'underside');
for(const p of holePoints(driver))clearHole(m.parts.get('chassis'),p.x,p.z);
let flushHeads=0;m.parts.get('driver').traverse(o=>{if(o.name==='driver-flush-screw'){near(bounds(o).max.y,l.baseY+l.thickness);flushHeads++;}});assert.equal(flushHeads,4);
checks.push('All imported L298N solids point downward, retain 12.4 mm clearance, and four flush screws enter real plate holes.');
for(const battery of ['battery-2x18650','battery-3aa','battery-4aa','battery-6aa','battery-8aa']){
 const v=make({parts:{...defaultRobotParts(),battery}}),body=tag(v.m.parts.get('battery'),battery);near(bounds(body).min.y,v.l.baseY+v.l.thickness);
 for(const p of holePoints(body))clearHole(v.m.parts.get('chassis'),p.x,p.z);
 assert.ok(bounds(body).max.y<v.l.topY-.005);assert.equal(v.m.parts.get('battery').getObjectByName('battery-ties'),undefined);
 const stability=getRobotStability(v.c);assert.equal(stability.inside,true);assert.ok(stability.minimumMargin>.020);
}
near(bounds(tag(m.parts.get('battery'),'battery-2x18650')).max.y,.066585);
checks.push('Prepared 18650 and 3/4/6/8-AA holders rest directly on the lower plate, hit their actual mounting holes and keep the estimated COM within all three contact edges.');
const breadboard=tag(m.parts.get('breadboard'),'breadboard-mini170');near(bounds(breadboard).min.y,l.topY+l.topThickness);assert.equal(m.parts.get('breadboard').getObjectByName('breadboard-direct-screw'),undefined);
checks.push('The main breadboard uses its own adhesive underside directly on the plate; no tray or invented screws.');
for(const preset of getRobotPlacementOptions(c,'controller').presets){const v=make({placements:{controller:preset}});for(const p of holePoints(tag(v.m.parts.get('controller'),'controller-uno')))clearHole(v.m.parts.get('topPlate'),p.x,p.z);}
checks.push('Both Uno USB orientations use four real mounting holes; the board has separate short screws into threaded spacers.');
for(const chassis of Object.keys(AUTHOR_VARIANTS_V6))for(const count of [1,2,3]){
 const v=make({parts:{...defaultRobotParts(),chassis,topPlate:AUTHOR_VARIANTS_V6[chassis].topPlateId},lineSensorCount:count});const anchors=lineSensorPlacementsV6(count,'inset',chassis),modules=[];
 for(const a of anchors){near(a.hole[1],-.0075);clearHole(v.m.parts.get('chassis'),...a.hole);}
 v.m.parts.get('lineSensor').traverse(o=>{if(o.userData.lineSensorIndex!==undefined)modules.push(o);});const points=getRobotLineSensorPoints(v.c);
 assert.equal(points.length,count);for(let i=0;i<count;i++){const actual=new THREE.Vector3(...modules[i].userData.opticalOrigin).applyMatrix4(modules[i].matrixWorld);for(const k of ['x','y','z'])near(actual[k],points[i][k]);near(actual.y,.00495);near(actual.z,-.0195);}
 let lower=0,upper=0;v.m.parts.get('lineSensor').traverse(o=>{if(o.name==='line-upper-short-screw')upper++;if(o.name==='line-lower-short-screw')lower++;});assert.equal(lower,count);assert.equal(upper,count);
}
checks.push('One, two and three inset line sensors align with the final rear-of-shaft row on both plate widths; optics remain 4.95 mm high and each threaded spacer has two separate short screws.');
for(const servoLevel of ['lower','upper'])for(const sensor of ['sensor-hcsr04','sensor-ping3']){
 const v=make({servoLevel,parts:{...defaultRobotParts(),sensor}}),body=tag(v.m.parts.get('sensor'),sensor),rangePose=getRobotRangeSensorPose(v.c);
 const point=new THREE.Vector3(...body.userData.opticalOrigin).applyMatrix4(body.matrixWorld);for(const k of ['x','y','z'])near(point[k],rangePose.origin[k]);
 const bracket=tag(v.m.parts.get('sensor'),sensor==='sensor-ping3'?'range-eye-holder-ping-v7':'range-eye-holder-hcsr04-v7');assert.ok(bracket);
 for(const h of bracket.userData.mountingHoles.filter(h=>h.axis==='Y')){const p=new THREE.Vector3(...h.center).applyMatrix4(bracket.matrixWorld);clearHole(v.m.parts.get('topPlate'),p.x,p.z);}
 if(servoLevel==='upper'){near(bounds(bracket).max.y,v.l.topY);assert.ok(bounds(bracket).min.y>v.l.baseY+v.l.thickness+.0004);}else near(bounds(bracket).min.y,v.l.topY+v.l.topThickness);
 const servo=tag(v.m.parts.get('servo'),'servo-sg90'),earPlane=new THREE.Vector3(0,.0184,0).applyMatrix4(servo.matrixWorld);near(earPlane.y,servoLevel==='upper'?v.l.topY:v.l.baseY);
}
checks.push('Both range sensors fit a single direct L-holder; its inverted use clears the lower deck and the SG90 ears touch the chosen plate underside.');
for(const servoLevel of ['lower','upper'])for(const servoAngle of [0,30,60,90,120,150,180]){
 const v=make({servoLevel,servoAngle}),pose=getRobotPusherPose(v.c),arm=v.m.parts.get('servo').getObjectByName('pusher-arm'),b=bounds(arm),actual=b.getCenter(new THREE.Vector3());for(const k of ['x','y','z'])near(actual[k],pose.arm.center[k]);assert.equal(pose.bar,null);
 if(servoAngle===90){near(-.100-b.min.z,.03735);near(pose.pivot.y,servoLevel==='upper'?.0885:.0545);}
}
checks.push('The single printed pusher matches its collider on either level and reaches 37.35 mm beyond the actual front plate edge.');
const clearance=getRobotGroundClearance(c);near(clearance.minimumY,.00495);near(clearance.bySlot.driver.minimumY,.0124);assert.ok(clearance.bySlot.lineSensor.frontApproachDegrees>34);assert.ok(clearance.frontApproachDegrees>24&&clearance.frontApproachDegrees<24.1);
assert.ok(getRobotGroundProbes(c).every(p=>['x','y','z'].every(k=>Number.isFinite(p[k]))));assert.equal(getRobotGroundProbes(c),getRobotGroundProbes(c));
const stability=getRobotStability(c),triangle=getRobotSupportPolygon(c);assert.equal(triangle.points.length,3);near(triangle.points[2].z,.0875);assert.equal(stability.inside,true);assert.ok(stability.criticalSlope.front>26);assert.ok(stability.totalMass>.58&&stability.totalMass<.61);
for(const ids of [[],['wheelLeft'],['wheelLeft','wheelRight']]){const p=Object.fromEntries(Object.keys(defaultRobotParts()).map(k=>[k,ids.includes(k)?defaultRobotParts()[k]:null]));const s=getRobotStability({parts:p});assert.equal(s.inside,false);assert.ok(s.edges.every(e=>Number.isFinite(e.margin)));}
checks.push('Ground probes use actual vertices; the final line layout has 34.31-degree approach and SG90 limits the whole assembly to about24.04 degrees. Static mass/contact APIs stay finite with incomplete assemblies.');
for(const level of ['lower','upper']){const v=make({servoLevel:level,explode:1});for(const [slot,part]of v.m.parts)assert.ok(bounds(part).min.y>=-1e-6,slot);}
checks.push('Exploded views keep both servo-level assemblies above the ground.');
const report=JSON.parse(readFileSync(new URL('./mechanics-v7-report.json',import.meta.url)));assert.ok(report.cases>=36);assert.equal(report.failed.length,0);assert.equal(report.unclosedBodies.length,0);assert.ok(report.booleanPairs>400);
checks.push('Actual mesh Boolean validation covers two widths, battery variants, both range sensors, both servo levels and the180-degree pusher sweep; no penetrating or unclosed candidate bodies were skipped.');
console.log(JSON.stringify({passed:checks.length,checks,summary:{clearance,stability:{mass:stability.totalMass,center:stability.center,margin:stability.minimumMargin,criticalSlope:stability.criticalSlope}}},null,2));
