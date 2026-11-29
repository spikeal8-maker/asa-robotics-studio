import assert from 'node:assert/strict';
import * as THREE from 'three';
import { defaultRobotParts, normalizeRobot } from '../src/catalog.js';
import { userChassisModels } from '../src/user-chassis.js';
import { ASSEMBLY_V6, AUTHOR_VARIANTS_V6, assemblyMountPointsV6, lineSensorPlacementsV6 } from '../src/assembly-layout-v6.js';
import { buildComponentModel, createRobotModel, getRobotMechanics, getRobotPlacementOptions, getRobotPusherPose, getRobotLineSensorPoints, getRobotRangeSensorPose } from '../src/robot-model.js';
const eps=.000003,checks=[];const near=(a,b,e=eps)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const ray=new THREE.Raycaster();
function vertical(object,x,z){ray.set(new THREE.Vector3(x,.4,z),new THREE.Vector3(0,-1,0));return ray.intersectObject(object,true);}
function tag(root,id){let result;root?.traverse(o=>{if(o.userData.componentId===id)result=o;});return result;}
function make(overrides={}){const config=normalizeRobot({parts:{...defaultRobotParts(),...(overrides.parts||{})},placements:{},lineSensorCount:2,servoAngle:0,servoLevel:'lower',lineSensorLayout:'narrow',rangeMount:'bracket',...overrides});const model=createRobotModel(config);model.update({robot:config,sim:{servoAngle:config.servoAngle}},true);model.group.updateMatrixWorld(true);return {config,model,l:getRobotMechanics(config)};}
function emptyPlateHoles(plate,points,label){for(const [x,z]of points){assert.equal(vertical(plate,x,z).length,0,`${label} (${x},${z}) is not a through-hole`);}}
function holeWorld(component){return component.userData.mountingHoles.map(h=>new THREE.Vector3(...h.center).applyMatrix4(component.matrixWorld));}
function verticesInside(subject,object){
 const found=[],bounds=new THREE.Box3().setFromObject(object),seen=new Set();
 subject.traverse(o=>{
  if(!o.isMesh||o.material?.transparent||found.length>=8)return;
  const p=o.geometry.attributes.position;
  for(let i=0;i<p.count&&found.length<8;i++){
   const v=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
   if(!bounds.containsPoint(v))continue;
   const key=v.toArray().map(n=>Math.round(n*1e7)).join(',');if(seen.has(key))continue;seen.add(key);
   ray.set(v.clone().add(new THREE.Vector3(0,1e-7,0)),new THREE.Vector3(.037,1,.021).normalize());
   const unique=[];for(const h of ray.intersectObject(object,true))if(!unique.length||h.distance-unique.at(-1)>.000001)unique.push(h.distance);
   if(unique.length%2===1&&unique[0]>.000005)found.push(v.toArray().map(n=>+n.toFixed(7)));
  }
 });return found;
}
const a=make(),{config,model,l}=a;
assert.equal(config.parts.topPlate,AUTHOR_VARIANTS_V6[config.parts.chassis].topPlateId);
assert.ok(JSON.stringify(userChassisModels[config.parts.chassis].parts)===JSON.stringify(userChassisModels[config.parts.topPlate].parts));
for(const slot of ['chassis','topPlate'])emptyPlateHoles(model.parts.get(slot),assemblyMountPointsV6(config.parts.chassis),slot);
checks.push('both full-size decks are the same revised mesh and four real holes carry their standoffs');
near(l.baseY,.043);near(l.smallCasterLift,.0003);near(l.caster.height,.033);near(l.caster.spacerHeight,.010);near(l.caster.swivelRotation,0);
for(const side of[-1,1]){
 const slot=side<0?'motorLeft':'motorRight',pair=model.parts.get('motorMounts').getObjectByName(`${slot}-brackets`);
 // Sweep the actual M3 shank radius through the original clamp slots after
 // the 0.3 mm plate lift. This detects a false fit hidden by a centre-only ray.
 for(const y of[l.radius-.0088,l.radius+.0088])for(let i=0;i<24;i++){
  const t=i*Math.PI/12;ray.set(new THREE.Vector3(.15,y+Math.sin(t)*.0015,l.mechanicalProfile.bracketZ+Math.cos(t)*.0015),new THREE.Vector3(-1,0,0));
  assert.equal(ray.intersectObject(pair,true).length,0,'M3 shank does not fit the lifted bracket slot');
 }
}
checks.push('33 mm bought caster and original 10 mm printed spacers fit with a measured 0.3 mm plate lift; M3 shanks still clear clamp slots');
for(const preset of['usb-left','usb-right']){
 const selected=make(),opt=getRobotPlacementOptions(selected.config,'controller').presets.find(p=>p.id===preset);
 selected.config.placements.controller={...opt};const m=createRobotModel(selected.config);m.update({robot:selected.config,sim:{}},true);m.group.updateMatrixWorld(true);
 const board=tag(m.parts.get('controller'),'controller-uno');emptyPlateHoles(m.parts.get('topPlate'),holeWorld(board).map(p=>[p.x,p.z]),preset);
}
checks.push('both USB orientations use four actual Uno mounting holes through the manufactured top plate');
for(const slot of['driver','battery','breadboard']){
 const id=slot==='driver'?'driver-l298n':slot==='battery'?'battery-tray-18650-v6':'breadboard-mini170';
 const c=tag(model.parts.get(slot),id);assert.ok(c,id);emptyPlateHoles(model.parts.get(slot==='breadboard'?'topPlate':'chassis'),holeWorld(c).filter(p=>p.y<.2).map(p=>[p.x,p.z]),slot);
}
checks.push('driver, 18650 tray and mini breadboard screw centres enter actual plate holes');
for(const count of[1,2,3])for(const layout of['narrow','wide']){
 const sample=make({lineSensorCount:count,lineSensorLayout:layout}),anchors=lineSensorPlacementsV6(count,layout,sample.config.parts.chassis),points=getRobotLineSensorPoints(sample.config);
 assert.equal(points.length,count);emptyPlateHoles(sample.model.parts.get('chassis'),anchors.map(p=>p.hole),'line sensor');
 const modules=[];sample.model.parts.get('lineSensor').traverse(o=>{if(o.userData.lineSensorIndex!==undefined)modules.push(o);});assert.equal(modules.length,count);
 for(let i=0;i<count;i++){
  const h=holeWorld(modules[i])[0];near(h.x,anchors[i].hole[0]);near(h.z,anchors[i].hole[1]);
  const actual=new THREE.Vector3(...(modules[i].userData.opticalOrigin||[0,.00805,-.017])).applyMatrix4(modules[i].matrixWorld);
  for(const k of['x','y','z'])near(actual[k],points[i][k]);
  assert.ok(points[i].y>.004&&points[i].y<.006,'IR optics should be about 5 mm above field');
 }
}
checks.push('one, two and three line modules in both layouts hit source holes; sampled optical points equal the visible downward-facing optics');
for(const level of['lower','upper'])for(const mount of['bracket','breadboard'])for(const sensor of['sensor-hcsr04','sensor-ping3']){
 const q=make({servoLevel:level,rangeMount:mount,parts:{...defaultRobotParts(),sensor}}),body=tag(q.model.parts.get('sensor'),sensor),origin=new THREE.Vector3(...body.userData.opticalOrigin).applyMatrix4(body.matrixWorld),pose=getRobotRangeSensorPose(q.config);
 for(const k of['x','y','z'])near(origin[k],pose.origin[k]);
 const bracketId=mount==='bracket'?(sensor==='sensor-ping3'?'range-bracket-ping-v6':'range-bracket-hcsr04-v6'):(sensor==='sensor-ping3'?'range-breadboard-holder-ping-v6':'range-breadboard-holder-hcsr04-v6');
 const bracket=tag(q.model.parts.get('sensor'),bracketId);assert.ok(bracket);
 const holes=bracket.userData.mountingHoles.filter(h=>h.role==='chassis'||h.axis==='Y').map(h=>new THREE.Vector3(...h.center).applyMatrix4(bracket.matrixWorld));
 assert.ok(holes.length>=2,'range holder must expose its real base holes');emptyPlateHoles(q.model.parts.get('topPlate'),holes.map(p=>[p.x,p.z]),`${level}/${mount}`);
}
checks.push('both real range sensors and both mounting variants use real holder holes; ray origins equal visible capsule fronts on either servo level');
for(const level of['lower','upper'])for(const angle of[0,30,60,90,120,150,180]){
 const q=make({servoLevel:level,servoAngle:angle}),p=getRobotPusherPose(q.config),arm=q.model.parts.get('servo').getObjectByName('pusher-arm');
 const b=new THREE.Box3().setFromObject(arm),actual=b.getCenter(new THREE.Vector3());for(const k of['x','y','z'])near(actual[k],p.arm.center[k]);
 assert.equal(p.bar,null);assert.equal(q.model.parts.get('servo').getObjectByName('pusher-bar'),undefined);
 const servo=tag(q.model.parts.get('servo'),'servo-sg90'),shaft=new THREE.Vector3(...servo.userData.shaftCenter).applyMatrix4(servo.matrixWorld);for(const k of['x','y','z'])near(shaft[k],p.pivot[k]);
 assert.ok(shaft.y>(level==='upper'?q.l.topY:q.l.baseY),'shaft must emerge upward');
 if(angle===90)assert.ok(p.pivot.z-p.length<-q.l.depth/2-.020,'arm must reach 20 mm beyond the nose');
 for(const slot of['breadboard','controller','sensor','lineSensor']){
  const target=q.model.parts.get(slot);assert.deepEqual(verticesInside(arm,target),[],`${level} ${angle}: arm intersects ${slot}`);
 }
}
checks.push('single arm points upward, has no bumper, reaches beyond the nose, matches its collider and clears electronics/sensors through the full 180-degree sweep on either level');
const small=make({parts:{...defaultRobotParts(),wheelLeft:'wheel-tt60',wheelRight:'wheel-tt60'}});assert.equal(small.l.caster.effectiveId,'caster-ball');near(small.l.baseY,.0401);near(getRobotLineSensorPoints(small.config)[0].y,.00495);
checks.push('smaller TT wheels select a real ball caster while line optics retain their ground clearance');
for(const level of['lower','upper']){const q=make({servoLevel:level,explode:1});for(const [slot,part]of q.model.parts)assert.ok(new THREE.Box3().setFromObject(part).min.y>=-.000001,slot);}
checks.push('both exploded configurations keep every component above the construction plane');
for(const [subject,target]of[['driver','motorLeft'],['driver','motorRight'],['battery','motorLeft'],['battery','motorRight'],['battery','driver'],['controller','breadboard'],['servo','lineSensor']]){
  assert.deepEqual(verticesInside(model.parts.get(subject),model.parts.get(target)),[],`${subject} intersects ${target}`);
}
checks.push('default trays, board fasteners and motor barrels have no sampled mesh penetration');
const batteryNode=model.parts.get('battery'),batteryPack=tag(batteryNode,'battery-2x18650'),batteryTray=tag(batteryNode,'battery-tray-18650-v6'),ties=batteryNode.getObjectByName('battery-ties');
near(new THREE.Box3().setFromObject(batteryPack).min.y,l.baseY+l.thickness+.0052);
assert.ok(ties);assert.deepEqual(verticesInside(ties,batteryTray),[],'cable ties must pass through the actual tray slots');
assert.deepEqual(verticesInside(ties,batteryPack),[],'cable ties must pass below and around the held pack');
checks.push('battery rests on four raised pads and two actual cable ties clear the printed tray and pack');
assert.deepEqual(l.issues,[],'nominal author assembly must not show an unverified-layout message');
for(const option of getRobotPlacementOptions(config,'controller').presets){
 const changed=normalizeRobot({...config,placements:{controller:option}});assert.deepEqual(getRobotMechanics(changed).issues,[]);
}
for(const changed of[
 {...config,placements:{controller:{x:.001}}},
 {...config,parts:{...config.parts,battery:'battery-4aa'}},
 {...config,parts:{...config.parts,topPlate:'topPlate-user'}},
 {...config,parts:{...config.parts,standoffs:'standoffs-hex-30'}}
])assert.ok(getRobotMechanics(normalizeRobot(changed)).issues.some(i=>i.code==='v6-layout-review'));
checks.push('only actual departures from reviewed mounting patterns produce an assembly review message');
for(const [chassisId,variant]of Object.entries(AUTHOR_VARIANTS_V6)){
 const q=make({parts:{...defaultRobotParts(),chassis:chassisId,topPlate:variant.topPlateId}}),delta=variant.sideShift;
 assert.deepEqual(q.l.issues,[]);near(q.l.track,.1152+delta*2);
 for(const slot of ['chassis','topPlate'])emptyPlateHoles(q.model.parts.get(slot),assemblyMountPointsV6(chassisId),`${chassisId}/${slot}`);
 for(const layout of ['narrow','wide'])emptyPlateHoles(q.model.parts.get('chassis'),lineSensorPlacementsV6(3,layout,chassisId).map(p=>p.hole),`${chassisId}/${layout}`);
 const metalLeft=q.model.parts.get('motorLeft').getObjectByProperty('name','CAD solid 3 / #f5f5f6'),metalRight=q.model.parts.get('motorRight').getObjectByProperty('name','CAD solid 3 / #f5f5f6');
 assert.ok(metalLeft&&metalRight,'actual bought motor barrel meshes must be measured');
 const gap=new THREE.Box3().setFromObject(metalRight).min.x-new THREE.Box3().setFromObject(metalLeft).max.x;
 near(gap,.0488+delta*2);near(new THREE.Box3().setFromObject(tag(q.model.parts.get('driver'),'driver-l298n')).getSize(new THREE.Vector3()).x,.043);
 for(const slot of ['controller','driver','breadboard']){
  const component=tag(q.model.parts.get(slot),q.config.parts[slot]);emptyPlateHoles(q.model.parts.get(slot==='driver'?'chassis':'topPlate'),holeWorld(component).map(p=>[p.x,p.z]),`${chassisId}/${slot}`);
 }
}
checks.push('138 mm and 148 mm profiles retain unscaled bought parts and fixed board patterns; wider profile adds exactly 10 mm between motor barrels and to wheel track');
for(const deck of ['base','underside']){
 const q=make({servoAngle:37,placements:{
  lineSensor:{x:.002,z:-.001,y:.003,rotation:.37,deck},
  sensor:{x:.002,z:-.070,y:.003,rotation:.37,deck},
  servo:{x:.002,z:-.050,y:.003,rotation:.37,deck}
 }});
 const modules=[];q.model.parts.get('lineSensor').traverse(o=>{if(o.userData.lineSensorIndex!==undefined)modules.push(o);});
 const points=getRobotLineSensorPoints(q.config);
 for(const [i,module]of modules.entries()){
  const actual=new THREE.Vector3(...module.userData.opticalOrigin).applyMatrix4(module.matrixWorld);
  for(const k of ['x','y','z'])near(actual[k],points[i][k]);
 }
 const range=tag(q.model.parts.get('sensor'),q.config.parts.sensor),origin=new THREE.Vector3(...range.userData.opticalOrigin).applyMatrix4(range.matrixWorld),rangePose=getRobotRangeSensorPose(q.config);
 for(const k of ['x','y','z'])near(origin[k],rangePose.origin[k]);
 const arm=q.model.parts.get('servo').getObjectByName('pusher-arm'),centre=new THREE.Box3().setFromObject(arm).getCenter(new THREE.Vector3()),pose=getRobotPusherPose(q.config);
 for(const k of ['x','y','z'])near(centre[k],pose.arm.center[k]);
}
checks.push('manual translations, rotations and underside flips keep optical sampling and pusher colliders aligned with the displayed parts');
console.log(JSON.stringify({passed:checks.length,checks},null,2));
