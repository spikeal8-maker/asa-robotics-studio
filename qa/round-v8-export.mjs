import * as THREE from 'three';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeRobot,getComponent} from '../src/catalog.js';
import {ROUND_V8_DEFAULT_PARTS,getRoundMechanics,getRoundLinePlacements} from '../src/round-platform-v8.js';
import {createRobotModel,getRobotGroundClearance,getRobotStability,buildComponentModel,getRobotPlacementOptions} from '../src/robot-model.js';
const geometries={};
function meshes(group){const out=[];group?.traverse(o=>{if(!o.isMesh||o.userData.printedLabel||o.material?.transparent)return;const geometry=o.geometry,pa=geometry.attributes.position.array,ia=geometry.index?.array;const hash=createHash('sha256').update(Buffer.from(pa.buffer,pa.byteOffset,pa.byteLength));if(ia)hash.update(Buffer.from(ia.buffer,ia.byteOffset,ia.byteLength));const id=hash.digest('hex');if(!geometries[id])geometries[id]={positions:Array.from(pa),indices:ia?Array.from(ia):null};out.push({name:o.name,geometry:id,matrix:o.matrixWorld.elements});});return{meshes:out,unite:false};}
const sources=['src/round-platform-v8.js','src/robot-model.js','src/catalog.js','src/parts-v6.js','assets/round-v8/generated.js','assets/round-v8/generate.py','assets/round-v8/mounting-map.json','qa/round-v8-export.mjs','qa/round-v8-validate.py'];
const hashSources=()=>Object.fromEntries(sources.map(f=>[f,createHash('sha256').update(readFileSync(new URL('../'+f,import.meta.url))).digest('hex')]));
const sourceSha256=hashSources();
const cases=[],kinematics=[];
for(const [name,partChanges,count] of [['round18650',{},2],['round3AA',{battery:'battery-3aa'},2],['round4AA',{battery:'battery-4aa'},2],['roundPING',{sensor:'sensor-ping3'},2],['round3lines',{},3]]){
 const config=normalizeRobot({parts:{...ROUND_V8_DEFAULT_PARTS,...partChanges},lineSensorCount:count,lineSensorLayout:'front',placements:{},explode:0});
 const model=createRobotModel(config);model.update({robot:config,sim:{servoAngle:0}},false);model.group.updateMatrixWorld(true);
 const objects=Object.fromEntries([...model.parts].map(([slot,group])=>[slot,meshes(group)]));
 const keys=Object.keys(objects),pairs=[];
 for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++)pairs.push([keys[i],keys[j]]);
 cases.push({name,objects,pairs});kinematics.push({name,clearance:getRobotGroundClearance(config),stability:getRobotStability(config)});
}
const config=normalizeRobot({parts:{...ROUND_V8_DEFAULT_PARTS},lineSensorCount:2,lineSensorLayout:'front'});
const holes=JSON.parse(readFileSync(new URL('../assets/round-v8/mounting-map.json',import.meta.url))).holes;
const matches=[];
function match(kind,x,z,minDiameter){const hole=holes.find(h=>Math.hypot(h.x-x*1000,h.z-z*1000)<.001&&h.diameter>=minDiameter);matches.push({kind,xMm:x*1000,zMm:z*1000,minDiameterMm:minDiameter,matched:!!hole,hole});}
for(const slot of ['controller','driver','battery']){
 const model=buildComponentModel(getComponent(config.parts[slot])),o=getRobotPlacementOptions(config,slot),pose=o.default;
 for(const h of model.userData.mountingHoles){const [x,,z]=h.center,c=Math.cos(pose.rotation),s=Math.sin(pose.rotation);match(slot,pose.x+x*c+z*s,pose.z-x*s+z*c,slot==='battery'?2.2:3.2);}
 if(slot==='controller')for(const h of model.userData.mountingHoles){const [x,,z]=h.center;match('controller-opposite',pose.x+z,pose.z-x,3.2);}
}
for(const [x,z]of getRoundMechanics(config,getComponent).mounts)match('deck-spacer',x,z,3.2);
for(const x of [-.031,.031])for(const z of [-.020,.003])match('motor-clamp',x,z,2.2);
for(const {hole:[x,z]}of getRoundLinePlacements(3))match('line-sensor',x,z,3.2);
for(const x of [-.015,.015])match('range-holder',x,-.050,3.2);
for(const x of [-.00735,.00735])match('caster',x,.066,2.2);
if(JSON.stringify(sourceSha256)!==JSON.stringify(hashSources()))throw Error('Sources changed during export');
writeFileSync(join(tmpdir(),'asa-round-v8-meshes.json'),JSON.stringify({geometries,cases,kinematics,mountMatches:matches,sourceSha256}));
console.log(JSON.stringify({cases:cases.length,pairs:cases.reduce((n,c)=>n+c.pairs.length,0),mountChecks:matches.length,missing:matches.filter(m=>!m.matched)}));
