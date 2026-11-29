import * as THREE from 'three';
import {writeFileSync}from'node:fs';
import {tmpdir}from'node:os';
import {join}from'node:path';
import {defaultRobotParts,normalizeRobot}from'../../src/catalog.js';
import{createRobotModel}from'../../src/robot-model.js';
const models=[];
const ids=process.argv.slice(2).length?process.argv.slice(2):['chassis-user-platform'];
function bodies(group){const out=[];group.traverse(o=>{if(!o.isMesh||o.userData.printedLabel)return;const geometry=o.geometry.clone().applyMatrix4(o.matrixWorld);out.push({name:o.name,positions:Array.from(geometry.attributes.position.array),indices:geometry.index?Array.from(geometry.index.array):null});});return out;}
for(const chassisId of ids)for(const servoLevel of['lower','upper']){
 const topPlateId={'chassis-user-platform':'topPlate-user-copy','chassis-user-platform-wide':'topPlate-user-wide-copy','chassis-user-oval':'topPlate-oval-copy'}[chassisId];if(!topPlateId)throw new Error(`Unknown matching plate ${chassisId}`);
 const config=normalizeRobot({parts:{...defaultRobotParts(),chassis:chassisId,topPlate:topPlateId,servo:'servo-sg90'},placements:{},servoLevel,servoAngle:0});const model=createRobotModel(config);model.update({robot:config,sim:{servoAngle:0}},true);model.group.updateMatrixWorld(true);
 let servo;model.parts.get('servo').traverse(o=>{if(o.userData.componentId==='servo-sg90')servo=o;});if(!servo)throw new Error('The actual purchased servo is missing');
 const plate=model.parts.get(servoLevel==='lower'?'chassis':'topPlate'),bounds=o=>{const b=new THREE.Box3().setFromObject(o);return{min:b.min.toArray().map(n=>n*1000),max:b.max.toArray().map(n=>n*1000)};};
 models.push({chassisId,topPlateId,servoLevel,servoMatrix:servo.matrixWorld.elements,servoBoundsMM:bounds(servo),plateBoundsMM:bounds(plate),servo:bodies(servo),plate:bodies(plate)});
}
writeFileSync(join(tmpdir(),'asa-servo-fit-input-v6.json'),JSON.stringify(models));console.log(`Exported ${models.length} real servo/plate arrangements; adapters and bolts excluded.`);
