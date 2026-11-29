import * as THREE from 'three';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,dirname,normalize} from 'node:path';
import {normalizeRobot,getComponent} from '../src/catalog.js';
import {ROUND_V8_DEFAULT_PARTS,getRoundMechanics,getRoundLinePlacements,getRoundPlacementOptions,buildRoundPart} from '../src/round-platform-v8.js';
import {createRobotModel,getRobotGroundClearance,getRobotStability,buildComponentModel,getRobotPlacementOptions} from '../src/robot-model.js';
const geometries={};
function meshes(group){const out=[];group?.traverse(o=>{if(!o.isMesh||o.userData.printedLabel||o.material?.transparent)return;const geometry=o.geometry,pa=geometry.attributes.position.array,ia=geometry.index?.array;const hash=createHash('sha256').update(Buffer.from(pa.buffer,pa.byteOffset,pa.byteLength));if(ia)hash.update(Buffer.from(ia.buffer,ia.byteOffset,ia.byteLength));const id=hash.digest('hex');if(!geometries[id])geometries[id]={positions:Array.from(pa),indices:ia?Array.from(ia):null};let a=o,role=null;while(a){if(a.userData.mechanicalRole){role=a.userData.mechanicalRole;break;}a=a.parent;}out.push({name:o.name,geometry:id,matrix:o.matrixWorld.elements,role});});return{meshes:out,unite:false};}
const sourceFiles=new Set(['assets/round-v9/generate.py','assets/round-v9/mounting-map.json','qa/round-v9-export.mjs','qa/round-v9-validate.py']);
function sourceTree(file){
 if(sourceFiles.has(file))return;sourceFiles.add(file);
 const code=readFileSync(new URL('../'+file,import.meta.url),'utf8');
 for(const m of code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)){
  const dependency=normalize(join(dirname(file),m[1]));if(dependency.endsWith('.js'))sourceTree(dependency);
 }
}
for(const file of ['src/round-platform-v8.js','src/robot-model.js','src/catalog.js'])sourceTree(file);
const sources=[...sourceFiles].sort();
const hashSources=()=>Object.fromEntries(sources.map(f=>[f,createHash('sha256').update(readFileSync(new URL('../'+f,import.meta.url))).digest('hex')]));
const sourceSha256=hashSources();
const cases=[],kinematics=[];
const definitions=[
 ['round18650',{},{}],['roundKrona',{battery:'battery-holder-9v-open'},{}],
 ['roundUpper',{}, {roundRangeMount:'upper'}],['roundPING',{sensor:'sensor-ping3'},{}],['roundPINGUpper',{sensor:'sensor-ping3'},{roundRangeMount:'upper'}],
 ['roundWide',{}, {roundLineLayout:'wide'}],['roundNear',{}, {roundLineLayout:'near'}],['round3Lines',{}, {lineSensorCount:3}],['roundWide3',{}, {roundLineLayout:'wide',lineSensorCount:3}],
 ...getRoundPlacementOptions(normalizeRobot({parts:{...ROUND_V8_DEFAULT_PARTS}}),'controller',getComponent).presets.slice(1).map(p=>['uno-'+p.id,{}, {placements:{controller:p}}])
];
for(const [name,partChanges,options] of definitions){
 const config=normalizeRobot({parts:{...ROUND_V8_DEFAULT_PARTS,...partChanges},lineSensorCount:2,lineSensorLayout:'front',roundRangeMount:'under',roundLineLayout:'front',placements:{},explode:0,...options});
 const model=createRobotModel(config);model.update({robot:config,sim:{servoAngle:0}},false);model.group.updateMatrixWorld(true);
 const objects=Object.fromEntries([...model.parts].map(([slot,group])=>[slot,meshes(group)]));
 const keys=Object.keys(objects),pairs=[];
 for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++)pairs.push([keys[i],keys[j]]);
 const sensor=model.parts.get('sensor'),probe=new THREE.Mesh(new THREE.BoxGeometry(.0104,.019,.0025),new THREE.MeshBasicMaterial());probe.name='Reserved connector and wire envelope';probe.matrixAutoUpdate=false;probe.matrix.copy(sensor.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(0,-.0025,config.parts.sensor==='sensor-ping3'?.0014:.0024));probe.updateMatrixWorld(true);objects.rangeConnectorEnvelope=meshes(probe);objects.rangeBracketForProbe={meshes:objects.sensor.meshes.filter(m=>m.name.startsWith('Кронштейн с окнами')),unite:false};if(!objects.rangeBracketForProbe.meshes.length)throw Error('No range bracket geometry exported');for(const key of keys)if(key!=='sensor')pairs.push([key,'rangeConnectorEnvelope']);pairs.push(['rangeConnectorEnvelope','rangeBracketForProbe']);
 cases.push({name,objects,pairs});kinematics.push({name,clearance:getRobotGroundClearance(config),stability:getRobotStability(config)});
}
const config=normalizeRobot({parts:{...ROUND_V8_DEFAULT_PARTS},lineSensorCount:2,lineSensorLayout:'front'});
const holes=JSON.parse(readFileSync(new URL('../assets/round-v9/mounting-map.json',import.meta.url))).holes;
const matches=[];
function match(kind,x,z,minDiameter){const hole=holes.find(h=>Math.hypot(h.x-x*1000,h.z-z*1000)<.001&&h.diameter>=minDiameter);matches.push({kind,xMm:x*1000,zMm:z*1000,minDiameterMm:minDiameter,matched:!!hole,hole});}
for(const slot of ['controller','driver','battery']){
 const component=buildComponentModel(getComponent(config.parts[slot])),o=getRobotPlacementOptions(config,slot),presets=slot==='controller'?o.presets:[o.default];
 for(const pose of presets)for(const h of component.userData.mountingHoles){const [x,,z]=h.center,c=Math.cos(pose.rotation),s=Math.sin(pose.rotation);match(slot+'-'+(pose.id||'default'),pose.x+x*c+z*s,pose.z-x*s+z*c,3.2);}
}
for(const pin of buildRoundPart(getComponent(config.parts.battery)).userData.locatingFeatures){match('18650-locating-feature',pin.z/1000,.031-pin.x/1000,pin.clearanceDiameter-.001);}
const kronaConfig=normalizeRobot({...config,parts:{...config.parts,battery:'battery-holder-9v-open'},specs:undefined});
const krona=buildComponentModel(getComponent('battery-holder-9v-open')),kronaPose=getRobotPlacementOptions(kronaConfig,'battery').default;
for(const h of krona.userData.mountingHoles){const[x,,z]=h.center,c=Math.cos(kronaPose.rotation),s=Math.sin(kronaPose.rotation);match('Krona',kronaPose.x+x*c+z*s,kronaPose.z-x*s+z*c,2.2);}
for(const [x,z]of getRoundMechanics(config,getComponent).mounts)match('deck-spacer',x,z,3.2);
for(const x of [-.038138385,.038138385])for(const z of [-.020,.003])match('motor-clamp',x,z,2.2);
for(const roundLineLayout of ['front','wide','near'])for(const {hole:[x,z]}of getRoundLinePlacements({lineSensorCount:3,roundLineLayout}))match('line-'+roundLineLayout,x,z,3.2);
for(const x of [-.015,.015])match('range-holder',x,-.050,3.2);
for(const x of [-.00735,.00735])match('caster',x,.066,2.2);
if(JSON.stringify(sourceSha256)!==JSON.stringify(hashSources()))throw Error('Sources changed during export');
writeFileSync(join(tmpdir(),'asa-round-v9-meshes.json'),JSON.stringify({geometries,cases,kinematics,mountMatches:matches,sourceSha256}));
console.log(JSON.stringify({cases:cases.length,pairs:cases.reduce((n,c)=>n+c.pairs.length,0),mountChecks:matches.length,missing:matches.filter(m=>!m.matched)}));
