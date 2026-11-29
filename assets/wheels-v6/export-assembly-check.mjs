import * as THREE from 'three';
import {writeFileSync,readFileSync} from 'node:fs';
import {defaultRobotParts,normalizeRobot} from '../../src/catalog.js';
import {createRobotModel,getRobotMechanics} from '../../src/robot-model.js';
const dir=new URL('./',import.meta.url),manifest=JSON.parse(readFileSync(new URL('validation.json',dir)));
function meshes(group){const a=[];group.traverse(o=>{if(!o.isMesh||o.userData.printedLabel)return;const geo=o.geometry.clone().applyMatrix4(o.matrixWorld);a.push({name:o.name,positions:Array.from(geo.attributes.position.array),indices:geo.index?Array.from(geo.index.array):null});});return a;}
const output=[];
const chassisIds=[...new Set([defaultRobotParts().chassis,'chassis-user-platform','chassis-user-platform-wide','chassis-user-oval'])];
for(const wheelId of['wheel-tt65','wheel-tt60'])for(const chassisId of chassisIds){
 const topPlateId={'chassis-user-platform':'topPlate-user-copy','chassis-user-platform-wide':'topPlate-user-wide-copy','chassis-user-oval':'topPlate-oval-copy'}[chassisId]||defaultRobotParts().topPlate;
 const config=normalizeRobot({parts:{...defaultRobotParts(),wheelLeft:wheelId,wheelRight:wheelId,chassis:chassisId,topPlate:topPlateId},placements:{},lineSensorCount:2,servoAngle:0});
 const model=createRobotModel(config);model.update({robot:config,sim:{}},true);model.group.updateMatrixWorld(true);const layout=getRobotMechanics(config);
 for(const side of[-1,1]){
  const suffix=side<0?'Left':'Right',motorSlot='motor'+suffix,wheelSlot='wheel'+suffix,anchor=layout.motors[motorSlot];let wheel;
  model.parts.get(wheelSlot).traverse(o=>{if(o.userData.componentId===wheelId)wheel=o;});
  const content=wheel.children[0],file=(wheelId==='wheel-tt65'?'TT65':'TT60')+'-whole-wheel.stl',rawEntry=manifest.files[file].assemblyOffsetZMm;
  const printEntry=new THREE.Vector3(rawEntry/1000,0,0).applyMatrix4(content.matrixWorld);
  const stockEntry=new THREE.Vector3(content.userData.socket.entryX,0,0).applyMatrix4(content.matrixWorld);
  const shaftTip=new THREE.Vector3(anchor.x+side*anchor.envelope.outerShaft,anchor.y,anchor.z);
  const casingOuterX=anchor.x+side*anchor.envelope.outerBody;
  output.push({wheelId,chassisId,topPlateId,side:suffix,motorId:config.parts[motorSlot],file,
   printMatrix:content.matrixWorld.elements,
   installation:{units:'mm',shaftTipWorld:shaftTip.toArray().map(n=>n*1000),printedSocketEntranceWorld:printEntry.toArray().map(n=>n*1000),stockSocketEntranceWorld:stockEntry.toArray().map(n=>n*1000),printedShaftEngagement:side*(shaftTip.x-printEntry.x)*1000,stockShaftEngagement:side*(shaftTip.x-stockEntry.x)*1000,casingToPrintedSocketGap:side*(printEntry.x-casingOuterX)*1000,axialShiftOfTyreFromDisplayedAssembly:0},
   motor:meshes(model.parts.get(motorSlot)),brackets:meshes(model.parts.get('motorMounts').getObjectByName(motorSlot+'-brackets')),plate:meshes(model.parts.get('chassis')),fasteners:meshes(model.parts.get('fasteners'))});
 }
}
writeFileSync(new URL('assembly-check-input.json',dir),JSON.stringify(output));
console.log(`Exported actual installed transforms and closed obstacle meshes for ${output.length} wheel/plate/side cases.`);
