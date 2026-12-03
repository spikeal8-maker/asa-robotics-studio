import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {getSensorLayoutV27,makeSensorLayoutV27} from '../src/sensor-layout-v27.js';
import {RANGE_PROGRAM_CHANNELS_V29,spatialSensorObservationV29,rangeProgramIndexV29,rangeProgramIdV29,distanceProgramCodeV29,lineProgramCodeV29,readRangeProgramValueV29,legacyProgramRobotV29} from '../src/sensor-program-v29.js';
import * as sensorProgram from '../src/sensor-program-v29.js';
import {compileSourceProgramV17} from '../src/program-source-compiler-v17.js';
import {studioValueV17} from '../src/program-source-bridge-v17.js';
import {advanceArduinoRuntime} from '../src/asa-runtime-v17/arduino-program-runtime.js';
import {programSensorObservationV20} from '../src/manipulator-inputs-v20.js';
import {normalizeProgramV14,generateProgramCodeV14,templateProgramV19,stepProgramV14,readProgramPinV17,sendBlockSerialV29,createProgramBlockV14} from '../src/program-runtime-v14.js';
import {generateStudioEditorSourceV29,prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {getRobotLineSensorPoints} from '../src/robot-model.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

const checks=[],measurements={languageRuns:[],blocks:[],preservation:[],legacyParity:[]};
const sourcePaths=['src/sensor-program-v29.js','src/sensor-layout-v27.js','src/program-simple-code-v16.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/program-runtime-v14.js','src/program-source-runtime-v17.js','src/line-sensor-v18.js','src/robot-model.js','src/physics.js','src/asa-runtime-v17/arduino-program-runtime.js','qa/spatial-sensor-program-v29.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(sourcePaths.map(path=>[path,sha(path)]));
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function robot(kit='user',part='sensor-ping3'){const r=normalizeRobot({parts:kitParts(kit),lineSensorCount:2,lineSensorLayout:'terrain',roundLineLayout:'terrain'});const p=makeSensorLayoutV27(r,{rangeCounts:{front:1,left:1,right:1,rear:1},rangePart:part,rearLineCount:part==='sensor-ping3'?2:0});assert.equal(p.valid,true);r.sensorLayoutV27=p.layout;return r;}
function project(kit='user',part='sensor-ping3'){
 const r=robot(kit,part),s={robot:r,field:{width:5,depth:5,border:false,color:'#ffffff',start:{x:0,z:0,yaw:0}},objects:[{id:'front',type:'block',locked:true,width:.8,depth:.1,height:.3,x:0,z:-.6},{id:'left',type:'block',locked:true,width:.1,depth:.8,height:.3,x:-.8,z:0},{id:'right',type:'block',locked:true,width:.1,depth:.8,height:.3,x:1,z:0},{id:'rear',type:'block',locked:true,width:.8,depth:.1,height:.3,x:0,z:1.2}],lines:[],sim:{},circuit:{powered:true,sensorConnected:true,lineSensorConnected:true}};
 resetSimulation(s);const p=getRobotLineSensorPoints(r).find(p=>p.index===3);if(p)s.lines=[{id:'back',width:.018,color:'#000000',points:[[p.x,p.z-.04],[p.x,p.z+.04]]}];stepSimulation(s,0,{powered:true});return s;
}
function execute(source,language,state,control='simple'){
 const compilation=compileSourceProgramV17(source,language,{robot:state.robot,control});assert.equal(compilation.ok,true,compilation.error);
 const observation={...programSensorObservationV20(state),isManipulator:false,...(control==='simple'?spatialSensorObservationV29(state):{})},inputs={gnd:0,v5:5,__studio:observation};let runtime;
 for(const at of [0,20,50]){const result=advanceArduinoRuntime(compilation.code,{},at,runtime,()=>inputs);if(result.diagnostics.some(d=>d.severity==='error'))throw Error(result.diagnostics.map(d=>d.message).join('; '));runtime=result.state;}
 return {values:(runtime.serial?.tx||[]).map(x=>x.text).join('').trim().split('\n').filter(Boolean).map(Number),compilation,observation};
}

// Frozen results of actual bc944 v28 modules; only hashes/observations are stored.
// Capture provenance is retained in the bounded handoff. No firmware files are emitted.
// Fingerprints and observations captured from the unchanged bc944 Git modules.
// Generated hardware source is never persisted as a test artifact.
const V28_BASELINE={
  "baselineCommit": "bc944c4827e3ddc0b57444752cc4628d5f1a9dc2",
  "scope": "Existing v28 generator output hashed in memory; no firmware or .cpp/.ino file emitted. Existing block templates and pin adapter evaluated with fixed observations.",
  "configs": [{"id":"sensor-hcsr04/lineSensor-tcrt5000","robot":{"parts":{"sensor":"sensor-hcsr04","lineSensor":"lineSensor-tcrt5000"},"lineSensorCount":2,"powerSwitchOn":true}},{"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","robot":{"parts":{"sensor":"sensor-hcsr04","lineSensor":"lineSensor-tcrt5000-analog"},"lineSensorCount":2,"powerSwitchOn":true}},{"id":"sensor-ping3/lineSensor-tcrt5000","robot":{"parts":{"sensor":"sensor-ping3","lineSensor":"lineSensor-tcrt5000"},"lineSensorCount":2,"powerSwitchOn":true}},{"id":"sensor-ping3/lineSensor-tcrt5000-analog","robot":{"parts":{"sensor":"sensor-ping3","lineSensor":"lineSensor-tcrt5000-analog"},"lineSensorCount":2,"powerSwitchOn":true}}],
  "baseState": {"robot":{"parts":{"sensor":"sensor-hcsr04","lineSensor":"lineSensor-tcrt5000-analog"},"lineSensorCount":2,"powerSwitchOn":true},"sim":{"time":0,"running":true,"distance":0.37,"lineSignals":[true,false,true,false,true],"lineAnalog":[102,819,614,409,205],"lineReflectance":[0.1,0.8,0.6,0.4,0.2]},"circuit":{"powered":true,"sensorConnected":true,"lineSensorConnected":true}},
  "code": [
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"simple","pattern":"empty","language":"cpp","sha256":"c88a87ab464b95307d6270462001968e0b7a119e97c1edddc395eac54b474a26","bytes":3735},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"simple","pattern":"avoid","language":"cpp","sha256":"0566f58ecb1da64c0081e82777e91e3800477abdfc890c4635b0adbd597717b2","bytes":4262},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"simple","pattern":"line","language":"cpp","sha256":"342c841beca48477f67a2b5780994836bc2b01a50e574f11efc83cd29ad92fb8","bytes":4838},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"simple","pattern":"line-analog-one","language":"cpp","sha256":"00635b3dd07b2b2a32c7779b25827456064a740a9ad512520c2a2ca28dd4c8a8","bytes":4181},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"simple","pattern":"line-analog-two","language":"cpp","sha256":"a6e61d1e90468140db01aa7d80d663040b3e051389756c5fc1838ce5359976c2","bytes":4079},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"empty","language":"cpp","sha256":"73f0bbd15cf97a6d661e824280699028c8870a6e80f4f0a7690f3b999dee62b8","bytes":895},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"empty","language":"python","sha256":"e48d47f3fe506c9802cc0d0736a6bfbc87bf4452a1b52052c90262589c431c00","bytes":595},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"avoid","language":"cpp","sha256":"25a110184d47cbb5516757075ed616cd4dfb693e82cee8a9315e55fb458c1826","bytes":1642},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"avoid","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"line","language":"cpp","sha256":"087f496657315792740e4a6e36d7665d8e5932089fbcc5b896b7dde8e70677d5","bytes":1769},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"line","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-one","language":"cpp","sha256":"087f496657315792740e4a6e36d7665d8e5932089fbcc5b896b7dde8e70677d5","bytes":1769},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-one","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-two","language":"cpp","sha256":"25a110184d47cbb5516757075ed616cd4dfb693e82cee8a9315e55fb458c1826","bytes":1642},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-two","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"simple","pattern":"empty","language":"cpp","sha256":"ae4cc34a5891dcca8f42598a7ff41fa6120394c94d94fbd30f9cb8df42db1485","bytes":3860},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"simple","pattern":"avoid","language":"cpp","sha256":"54f041e533fc050595e59a08aa9aa452c7d4f4f9fabfb04f13c4ced08666bd61","bytes":4387},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"simple","pattern":"line","language":"cpp","sha256":"844ff98f50249cef2be23af1f7d0f2bd6b9a67710438ccd90e7318e2cbcc8a6f","bytes":4963},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"simple","pattern":"line-analog-one","language":"cpp","sha256":"c801208e0f3ae565659b362be046b2d3d704784aee6921c9071b135f3266607d","bytes":4306},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"simple","pattern":"line-analog-two","language":"cpp","sha256":"11a4a4e0c6457646d78f7f5b79dd8f109a8e70a0172b8eaae8bc8c6a338457f0","bytes":4204},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"empty","language":"cpp","sha256":"73f0bbd15cf97a6d661e824280699028c8870a6e80f4f0a7690f3b999dee62b8","bytes":895},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"empty","language":"python","sha256":"e48d47f3fe506c9802cc0d0736a6bfbc87bf4452a1b52052c90262589c431c00","bytes":595},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"avoid","language":"cpp","sha256":"25a110184d47cbb5516757075ed616cd4dfb693e82cee8a9315e55fb458c1826","bytes":1642},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"avoid","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line","language":"cpp","sha256":"087f496657315792740e4a6e36d7665d8e5932089fbcc5b896b7dde8e70677d5","bytes":1769},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-one","language":"cpp","sha256":"087f496657315792740e4a6e36d7665d8e5932089fbcc5b896b7dde8e70677d5","bytes":1769},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-one","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-two","language":"cpp","sha256":"25a110184d47cbb5516757075ed616cd4dfb693e82cee8a9315e55fb458c1826","bytes":1642},
    {"id":"sensor-hcsr04/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-two","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"simple","pattern":"empty","language":"cpp","sha256":"795a6461df705d979009c0b0feea41673b1109816cbbc5dadd9f3837028af8b3","bytes":3740},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"simple","pattern":"avoid","language":"cpp","sha256":"88e5fa31ab26fd706b07179dd55980a5e93c388d9ed3dce4f5f8ef046b6d0c10","bytes":4267},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"simple","pattern":"line","language":"cpp","sha256":"2828ad523c4bcb8d5445582cee3069f3095281e98770f0f8bd8c60e92ab8d890","bytes":4843},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"simple","pattern":"line-analog-one","language":"cpp","sha256":"b2069e2c1a5b79c5eadee6ff306b957dabe428293bbdab6054b6030345622e23","bytes":4186},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"simple","pattern":"line-analog-two","language":"cpp","sha256":"7cd661b153708f84886c6fce598e93891378e839ad29ef6f7030752bd51c06d1","bytes":4084},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"empty","language":"cpp","sha256":"f004ebff1644fac443c60661b8bdfffaad6663172962557d03ba0ed4904b87ff","bytes":921},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"empty","language":"python","sha256":"e48d47f3fe506c9802cc0d0736a6bfbc87bf4452a1b52052c90262589c431c00","bytes":595},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"avoid","language":"cpp","sha256":"6fd8f8b7a9bdd06120919be3aa257f3f7daaae086af1c43b819347a00e8995f4","bytes":1668},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"avoid","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"line","language":"cpp","sha256":"f909d4c22d87f6dfaa8b5dbe4effa8073320118882f1404e6d6f28b61e27fc75","bytes":1795},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"line","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-one","language":"cpp","sha256":"f909d4c22d87f6dfaa8b5dbe4effa8073320118882f1404e6d6f28b61e27fc75","bytes":1795},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-one","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-two","language":"cpp","sha256":"6fd8f8b7a9bdd06120919be3aa257f3f7daaae086af1c43b819347a00e8995f4","bytes":1668},
    {"id":"sensor-ping3/lineSensor-tcrt5000","control":"arduino","pattern":"line-analog-two","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"simple","pattern":"empty","language":"cpp","sha256":"16004f9d605fe7948ff5c13c4d9fd3e480c52aae78df37de1dd6df0c9ef9f47d","bytes":3865},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"simple","pattern":"avoid","language":"cpp","sha256":"6c4cde58643d2ab08ee3d9ca05dc1088e1d531f58a9196eeaa5be9ab8c58c3a8","bytes":4392},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"simple","pattern":"line","language":"cpp","sha256":"f59e0773cf0bb2d1d5ad30c946c594e5622bf390071353a3ae75c4a368edc57f","bytes":4968},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"simple","pattern":"line-analog-one","language":"cpp","sha256":"f8cd103a77d5175d5ddbead41d5b486c3ca4fed93161202601358f1910c08312","bytes":4311},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"simple","pattern":"line-analog-two","language":"cpp","sha256":"3cf0e3d197f25942e737fcb0a10158be96b17e728893bf929b3b5aa3f70c0aad","bytes":4209},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"empty","language":"cpp","sha256":"f004ebff1644fac443c60661b8bdfffaad6663172962557d03ba0ed4904b87ff","bytes":921},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"empty","language":"python","sha256":"e48d47f3fe506c9802cc0d0736a6bfbc87bf4452a1b52052c90262589c431c00","bytes":595},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"avoid","language":"cpp","sha256":"6fd8f8b7a9bdd06120919be3aa257f3f7daaae086af1c43b819347a00e8995f4","bytes":1668},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"avoid","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line","language":"cpp","sha256":"f909d4c22d87f6dfaa8b5dbe4effa8073320118882f1404e6d6f28b61e27fc75","bytes":1795},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-one","language":"cpp","sha256":"f909d4c22d87f6dfaa8b5dbe4effa8073320118882f1404e6d6f28b61e27fc75","bytes":1795},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-one","language":"python","sha256":"559a674dcd4825046a70d6efaab977de4c65c7eaa85b72981e1da5b6a459a4c0","bytes":1396},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-two","language":"cpp","sha256":"6fd8f8b7a9bdd06120919be3aa257f3f7daaae086af1c43b819347a00e8995f4","bytes":1668},
    {"id":"sensor-ping3/lineSensor-tcrt5000-analog","control":"arduino","pattern":"line-analog-two","language":"python","sha256":"dcde0fab28f1229d8f47f7b1e5c990a0d6d4fab0d457fba5c9400fd59178db0e","bytes":1287}
  ],
  "pin": [
    {"value":"A0","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":1},
    {"value":"A0","options":{"analog":false,"pinModes":{"A0":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"A1","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A1","options":{"analog":false,"pinModes":{"A1":"INPUT_PULLUP"},"pins":{"A4":128}},"result":0},
    {"value":"A2","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A2","options":{"analog":false,"pinModes":{"A2":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"A3","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A3","options":{"analog":false,"pinModes":{"A3":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"A4","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":1},
    {"value":"A4","options":{"analog":false,"pinModes":{"A4":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"A5","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A5","options":{"analog":false,"pinModes":{"A5":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"9","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"9","options":{"analog":false,"pinModes":{"9":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"10","options":{"analog":false,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"10","options":{"analog":false,"pinModes":{"10":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1},
    {"value":"A0","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":921},
    {"value":"A0","options":{"analog":true,"pinModes":{"A0":"INPUT_PULLUP"},"pins":{"A4":128}},"result":921},
    {"value":"A1","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":205},
    {"value":"A1","options":{"analog":true,"pinModes":{"A1":"INPUT_PULLUP"},"pins":{"A4":128}},"result":205},
    {"value":"A2","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A2","options":{"analog":true,"pinModes":{"A2":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1023},
    {"value":"A3","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A3","options":{"analog":true,"pinModes":{"A3":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1023},
    {"value":"A4","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":514},
    {"value":"A4","options":{"analog":true,"pinModes":{"A4":"INPUT_PULLUP"},"pins":{"A4":128}},"result":514},
    {"value":"A5","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"A5","options":{"analog":true,"pinModes":{"A5":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1023},
    {"value":"9","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"9","options":{"analog":true,"pinModes":{"9":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1023},
    {"value":"10","options":{"analog":true,"pinModes":{},"pins":{"A4":128}},"result":0},
    {"value":"10","options":{"analog":true,"pinModes":{"10":"INPUT_PULLUP"},"pins":{"A4":128}},"result":1023}
  ],
  "block": [
    {"pattern":"empty","values":[{"output":{"left":0,"right":0,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Программа завершена","error":null,"done":true},"runtime":{"status":"Программа завершена","error":null,"clock":0.02,"serial":[],"pins":{},"variables":{},"waiting":0,"done":true}},{"output":{"left":0,"right":0,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Программа завершена","error":null,"done":true},"runtime":{"status":"Программа завершена","error":null,"clock":0.04,"serial":[],"pins":{},"variables":{},"waiting":0,"done":true}},{"output":{"left":0,"right":0,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Программа завершена","error":null,"done":true},"runtime":{"status":"Программа завершена","error":null,"clock":0.06,"serial":[],"pins":{},"variables":{},"waiting":0,"done":true}},{"output":{"left":0,"right":0,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Программа завершена","error":null,"done":true},"runtime":{"status":"Программа завершена","error":null,"clock":0.08,"serial":[],"pins":{},"variables":{},"waiting":0,"done":true}},{"output":{"left":0,"right":0,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Программа завершена","error":null,"done":true},"runtime":{"status":"Программа завершена","error":null,"clock":0.1,"serial":[],"pins":{},"variables":{},"waiting":0,"done":true}}]},
    {"pattern":"avoid","values":[{"output":{"left":0.45098039215686275,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.02,"serial":[],"pins":{"4":255,"5":115,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.45098039215686275,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.04,"serial":[],"pins":{"4":255,"5":115,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.45098039215686275,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.06,"serial":[],"pins":{"4":255,"5":115,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.45098039215686275,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.08,"serial":[],"pins":{"4":255,"5":115,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.45098039215686275,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.1,"serial":[],"pins":{"4":255,"5":115,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}}]},
    {"pattern":"line","values":[{"output":{"left":0.1568627450980392,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.02,"serial":[],"pins":{"4":255,"5":40,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.1568627450980392,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.04,"serial":[],"pins":{"4":255,"5":40,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.1568627450980392,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.06,"serial":[],"pins":{"4":255,"5":40,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.1568627450980392,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.08,"serial":[],"pins":{"4":255,"5":40,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}},{"output":{"left":0.1568627450980392,"right":0.45098039215686275,"servoAngle":null,"armTargets":null,"armGripper":null,"armTool":null,"armToolActive":null,"status":"Выполняются команды Arduino","error":null,"done":false},"runtime":{"status":"Выполняются команды Arduino","error":null,"clock":0.1,"serial":[],"pins":{"4":255,"5":40,"6":115,"7":0,"8":255,"12":0},"variables":{},"waiting":0,"done":false}}]}
  ],
  "simpleSupportSha256": "452594bf44ce9123608c4f6693c208747113c1f2f85379a4661f09d4fc9c9c5a"
};

check('stable program names and enum indices retain the old API and identify all eight range positions',()=>{
 assert.equal(distanceProgramCodeV29(undefined,false),'sensors.distanceCm()');assert.equal(distanceProgramCodeV29('range-left-1',false),'sensors.distanceCm(RangeSensor::Left)');assert.equal(distanceProgramCodeV29('range-rear-2',true),'sensors.distance_cm("rear2")');assert.equal(lineProgramCodeV29(3,'reflection',false),'sensors.reflection(LineSensor::RearLeft)');assert.equal(lineProgramCodeV29(4,'line',true),'sensors.line("rear_right")');assert.equal(lineProgramCodeV29(0,'line',true),'sensors.line("left")');
 for(const c of RANGE_PROGRAM_CHANNELS_V29){assert.equal(rangeProgramIndexV29(c.id),c.index);assert.equal(rangeProgramIndexV29(c.name),c.index);assert.equal(rangeProgramIdV29(c.index,{}),c.id);}assert.throws(()=>rangeProgramIndexV29('not-installed-id'));assert.throws(()=>lineProgramCodeV29(8));
});

check('host observations read the actual model once without mutating state or inventing a missing channel',()=>{
 const s=project(),before=JSON.stringify(s),observation=spatialSensorObservationV29(s);assert.equal(JSON.stringify(s),before);assert.deepEqual(observation.rangeInstalledV29,[true,false,true,false,true,false,true,false]);assert.equal(observation.reflection[3],0);assert.equal(observation.reflection[4],1023);assert.equal(observation.reflection[2],1023);for(const index of [0,2,4,6])near(observation.rangeDistancesCmV29[index],s.sim.rangeSensorsV27[RANGE_PROGRAM_CHANNELS_V29[index].id].distance*100);for(const index of [1,3,5,7])assert.equal(observation.rangeDistancesCmV29[index],999);assert.deepEqual(spatialSensorObservationV29({...s,robot:{manipulator:{kind:'parallel'}}}),{});assert.throws(()=>readRangeProgramValueV29(s,'rear2'),/не установлен/);
});

check('real C++ and Python source engines read four distinct directions and both rear line channels on TT/N20',()=>{
 for(const kit of ['user','round'])for(const language of ['cpp','python']){const s=project(kit),expressions=['front','left','right','rear'].map(side=>distanceProgramCodeV29(side,language==='python'));expressions.push(lineProgramCodeV29(3,'reflection',language==='python'),lineProgramCodeV29(4,'reflection',language==='python'),lineProgramCodeV29(3,'line',language==='python'));
 const source=language==='cpp'?'void setup(){Serial.begin(9600);'+expressions.map(e=>'Serial.println('+e+');').join('')+'}\nvoid loop(){}':expressions.map(e=>'print('+e+')').join('\n');
 const result=execute(source,language,s),expected=[0,2,4,6].map(i=>result.observation.rangeDistancesCmV29[i]).concat([0,1023,1]);assert.equal(result.values.length,expected.length);result.values.forEach((v,i)=>near(v,expected[i],.001));measurements.languageRuns.push({kit,language,actual:result.values,expected});}
});

check('all eight position enums and a non-front primary alias execute in both source languages',()=>{
 for(const language of ['cpp','python']){const s=project(),proposal=makeSensorLayoutV27(s.robot,{rangeCounts:{front:2,left:2,right:2,rear:2},rangePart:'sensor-ping3',rearLineCount:0});assert.equal(proposal.valid,true);s.robot.sensorLayoutV27=proposal.layout;stepSimulation(s,0,{powered:true});
  const expressions=RANGE_PROGRAM_CHANNELS_V29.map(c=>distanceProgramCodeV29(c.id,language==='python')),source=language==='cpp'?'void setup(){Serial.begin(9600);'+expressions.map(e=>'Serial.println('+e+');').join('')+'}\nvoid loop(){}':expressions.map(e=>'print('+e+')').join('\n'),result=execute(source,language,s),expected=RANGE_PROGRAM_CHANNELS_V29.map(c=>s.sim.rangeSensorsV27[c.id].distance*100);assert.equal(result.values.length,8);result.values.forEach((value,i)=>near(value,expected[i],.001));measurements.languageRuns.push({language,positions:'all-eight',actual:result.values,expected});
  s.robot.sensorLayoutV27.ranges=s.robot.sensorLayoutV27.ranges.filter(c=>c.id==='range-left-1');stepSimulation(s,0,{powered:true});const code=language==='cpp'?'void setup(){Serial.begin(9600);Serial.println(sensors.distanceCm());}\nvoid loop(){}':'print(sensors.distance_cm())',primary=execute(code,language,s);near(primary.values[0],s.sim.rangeSensorsV27['range-left-1'].distance*100,.001);
 }
});

check('updating rear count preserves mixed sensor types, surviving IDs and still-free custom wiring',()=>{
 const r=normalizeRobot({parts:kitParts('user'),lineSensorCount:2}),layout={version:1,rearLineCount:0,ranges:[{id:'range-left-1',part:'sensor-ping3',pins:{signal:'9'},connected:true},{id:'range-right-1',part:'sensor-hcsr04',pins:{trig:'2',echo:'11'},connected:false}]};r.sensorLayoutV27=structuredClone(layout);assert.equal(getSensorLayoutV27(r).valid,true);
 const rear=makeSensorLayoutV27(r,{rearLineCount:2});assert.equal(rear.valid,true);assert.deepEqual(rear.layout.ranges,layout.ranges);const add=makeSensorLayoutV27(r,{rangeCounts:{front:1,left:1,right:1},rearLineCount:0});assert.equal(add.valid,true);assert.deepEqual(add.layout.ranges.find(c=>c.id==='range-left-1'),layout.ranges[0]);assert.deepEqual(add.layout.ranges.find(c=>c.id==='range-right-1'),layout.ranges[1]);assert.ok(!Object.values(add.layout.ranges[0].pins).includes('9'));assert.equal(JSON.stringify(r.sensorLayoutV27),JSON.stringify(layout));measurements.preservation.push({before:layout,after:rear.layout,insertedFront:add.layout});
});

check('the physical C++ support module is the exact v28 blob and the spatial module exposes no firmware helpers',()=>{
 assert.equal(sha('src/program-simple-code-v16.js'),V28_BASELINE.simpleSupportSha256);
 for(const name of ['spatialArduinoDistanceSupportV29','spatialCppSensorSupportV29','sensorProgramPinNumberV29'])assert.equal(Object.hasOwn(sensorProgram,name),false,name);
 measurements.legacyParity.push({kind:'physical-support-module',baselineCommit:V28_BASELINE.baselineCommit,sha256:V28_BASELINE.simpleSupportSha256,exact:true});
});

check('legacy projection is read-only, cached without stale identities and leaves ordinary robots and manipulators unchanged',()=>{
 const ordinary={parts:{sensor:'sensor-hcsr04'}},arm={manipulator:{kind:'parallel'},sensorLayoutV27:null};
 assert.equal(legacyProgramRobotV29(ordinary),ordinary);assert.equal(legacyProgramRobotV29(arm),arm);assert.equal(legacyProgramRobotV29(null),null);
 const r={...ordinary,parts:{...ordinary.parts},lineSensorCount:2,sensorLayoutV27:null},before=structuredClone(r),first=legacyProgramRobotV29(r);
 assert.notEqual(first,r);assert.ok(Object.isFrozen(first));assert.equal(Object.hasOwn(first,'sensorLayoutV27'),false);assert.equal(first.parts,r.parts);assert.deepEqual(r,before);assert.equal(legacyProgramRobotV29(r),first);
 r.sensorLayoutV27={version:1,ranges:[],rearLineCount:0};assert.equal(legacyProgramRobotV29(r),first);
 r.parts.sensor='sensor-ping3';assert.equal(legacyProgramRobotV29(r),first);assert.equal(first.parts.sensor,'sensor-ping3');
 r.lineSensorCount=1;const changed=legacyProgramRobotV29(r);assert.notEqual(changed,first);assert.equal(changed.lineSensorCount,1);
 r.custom=undefined;const added=legacyProgramRobotV29(r);assert.notEqual(added,changed);assert.ok(Object.hasOwn(added,'custom'));
 delete r.custom;const deleted=legacyProgramRobotV29(r);assert.notEqual(deleted,added);assert.equal(Object.hasOwn(deleted,'custom'),false);
 r.parts={sensor:'sensor-hcsr04'};const replaced=legacyProgramRobotV29(r);assert.notEqual(replaced,deleted);assert.equal(replaced.parts,r.parts);
 delete r.sensorLayoutV27;assert.equal(legacyProgramRobotV29(r),r);
});

function layoutVariants(){return [{id:'absent'},{id:'null',value:null},{id:'invalid',value:{version:99,ranges:[{id:'foreign',pins:{trig:'A99'}}]}},{id:'spatial',value:robot().sensorLayoutV27}];}
const digestText=text=>createHash('sha256').update(text).digest('hex');
function withLayout(original,variant){const result=structuredClone(original);if(Object.hasOwn(variant,'value'))result.sensorLayoutV27=structuredClone(variant.value);return result;}

check('existing hardware C++ and low-level Arduino/Python output remain byte-identical to frozen v28 for every layout variant',()=>{
 const records=[];
 for(const variant of layoutVariants())for(const row of V28_BASELINE.code){
  const r=withLayout(V28_BASELINE.configs.find(c=>c.id===row.id).robot,variant),program={control:row.control,workspace:templateProgramV19(row.pattern,row.control)},before=JSON.stringify({r,program});
  const text=generateProgramCodeV14(program,r,row.language),actual=digestText(text);
  assert.equal(actual,row.sha256,`${variant.id}: ${row.id} ${row.control} ${row.pattern} ${row.language}`);assert.equal(Buffer.byteLength(text),row.bytes);assert.equal(JSON.stringify({r,program}),before);
  if(row.control==='arduino')assert.equal(generateProgramCodeV14(program,r,row.language,{runtimeOnly:true}),text);
  records.push({layout:variant.id,...row,actualSha256:actual});
 }
 measurements.legacyParity.push({kind:'generator-output-fingerprints',baselineCommit:V28_BASELINE.baselineCommit,count:records.length,records,firmwareFilesWritten:false});
});

check('fixed Arduino pin observations preserve v28 values and rear HUD reads require explicit spatial opt-in',()=>{
 let count=0;
 for(const variant of layoutVariants())for(const row of V28_BASELINE.pin){
  const s=structuredClone(V28_BASELINE.baseState);s.robot=withLayout(s.robot,variant);const before=JSON.stringify(s);
  assert.equal(readProgramPinV17(s,row.value,row.options),row.result,`${variant.id} ${row.value} ${JSON.stringify(row.options)}`);assert.equal(JSON.stringify(s),before);count++;
 }
 const s=project(),before=JSON.stringify(s);
 assert.equal(readProgramPinV17(s,'A3',{analog:true}),0);assert.equal(readProgramPinV17(s,'A3',{analog:true,spatialSensors:true}),1023);
 assert.equal(readProgramPinV17(s,'A3',{analog:true,pinModes:{A3:'INPUT_PULLUP'}}),1023);
 assert.equal(JSON.stringify(s),before);
 measurements.legacyParity.push({kind:'fixed-pin-observations',baselineCommit:V28_BASELINE.baselineCommit,count,defaultRear:0,optInRear:1023});
});

function workspaceIds(workspace){const ids=new Set();function visit(value){if(value&&typeof value==='object'){if(value.id)ids.add(value.id);Object.values(value).forEach(visit);}}visit(workspace);return ids;}

check('existing low-level block template traces retain exact v28 commands, pins, timing and status with new layouts',()=>{
 let count=0;
 for(const variant of layoutVariants())for(const row of V28_BASELINE.block){
  const s=structuredClone(V28_BASELINE.baseState);s.robot=withLayout(s.robot,variant);s.program=normalizeProgramV14({control:'arduino',workspace:templateProgramV19(row.pattern,'arduino')});
  const authored=JSON.stringify({robot:s.robot,program:s.program,circuit:s.circuit}),ids=workspaceIds(s.program.workspace),values=[];
  for(const at of [0,.02,.1,.3,.5]){s.sim.time=at;const output=stepProgramV14(s,.02),{activeId,...runtime}=s.sim.programRuntime;assert.ok(activeId===null||ids.has(activeId));values.push({output,runtime:structuredClone(runtime)});count++;}
  assert.deepEqual(values,row.values,`${variant.id} ${row.pattern}`);assert.equal(JSON.stringify({robot:s.robot,program:s.program,circuit:s.circuit}),authored);
  assert.equal(sendBlockSerialV29(s,'ignored'),false);
 }
 measurements.legacyParity.push({kind:'low-level-block-template-traces',baselineCommit:V28_BASELINE.baselineCommit,count,patterns:V28_BASELINE.block.map(row=>row.pattern),authoredStateUnchanged:true});
});

function simplePrintGraph(){
 const expressions=['front','left','right','rear'].map(side=>({type:'robot_distance',fields:{CHANNEL:'range-'+side+'-1'}}));
 expressions.push({type:'robot_reflectance',fields:{INDEX:3}},{type:'robot_reflectance',fields:{INDEX:4}},{type:'robot_line',fields:{INDEX:3}});
 return {version:1,setup:expressions.map(expr=>{const print=createProgramBlockV14('asa_serial_print');print.inputs.TEXT=expr;return print;}),loop:[]};
}

check('actual Blocks and auto-generated simple Python/C++ hosts agree on side ranges and rear lines without changing the saved graph',()=>{
 for(const kit of ['user','round'])for(const mode of ['blocks','python','cpp']){
  const s=project(kit),observation=spatialSensorObservationV29(s),expected=[0,2,4,6].map(i=>observation.rangeDistancesCmV29[i]).concat([0,1023,1]);
  s.program=normalizeProgramV14({mode,control:'simple',workspace:simplePrintGraph()});s.sim.running=true;
  const authored=JSON.stringify({robot:s.robot,program:s.program,circuit:s.circuit});
  if(mode!=='blocks'){
   const source=generateStudioEditorSourceV29(s.program,s.robot,mode);assert.equal(prepareSourceProgramV17(s).source,source);
   assert.doesNotMatch(source,/Arduino Uno R3|#include <Servo.h>|float distanceCm\(\)/);
   assert.match(source,mode==='cpp'?/RangeSensor::Rear/:/distance_cm\("rear"\)/);
  }
  for(let n=0;n<3;n++){s.sim.time+=1/120;const out=(mode==='blocks'?stepProgramV14:stepSourceProgramV17)(s,1/120);assert.equal(out.error,null);}
  const serial=s.sim.programRuntime.serial;assert.equal(serial.length,expected.length);assert.equal(serial[6],mode==='blocks'?'true':'1');
  const values=serial.map((value,i)=>i===6?(value==='true'||value==='1'?1:0):Number(value));values.forEach((value,i)=>near(value,expected[i],.001));
  assert.equal(JSON.stringify({robot:s.robot,program:s.program,circuit:s.circuit}),authored);
  measurements.blocks.push({kit,mode,serial:[...serial],values,expected,authoredStateUnchanged:true});
 }
});

check('simple editor source stays virtual for an ordinary robot and independent saved drafts remain authoritative',()=>{
 for(const mode of ['python','cpp']){
  const s=project();delete s.robot.sensorLayoutV27;s.program=normalizeProgramV14({mode,control:'simple',workspace:templateProgramV19('avoid','simple')});s.sim.running=true;
  const automatic=generateStudioEditorSourceV29(s.program,s.robot,mode);assert.doesNotMatch(automatic,/Arduino Uno R3|#include <Servo.h>/);assert.equal(prepareSourceProgramV17(s).source,automatic);
  const text=mode==='python'?'print(713)':'void setup(){Serial.begin(9600);Serial.println(713);}\nvoid loop(){}';
  const key=programCodeKeyV17(s.program,s.robot),other=mode==='python'?'cpp':'python',otherKey=programCodeKeyV17(s.program,s.robot,other);
  s.program.codeDrafts[key]={text,generatedFrom:''};s.program.codeDrafts[otherKey]={text:'independent text',generatedFrom:''};const before=JSON.stringify(s.program);
  assert.equal(prepareSourceProgramV17(s).source,text);assert.equal(stepSourceProgramV17(s,1/120).error,null);assert.deepEqual(s.sim.programRuntime.serial,['713']);assert.equal(JSON.stringify(s.program),before);
 }
});

check('simple missing channels fail closed and disconnected channels keep the established 999/white fallback',()=>{
 const s=project(),observation={...programSensorObservationV20(s),...spatialSensorObservationV29(s)},inputs={__studio:observation};
 assert.throws(()=>studioValueV17('_asaSimpleDistance',[1],inputs),/не установлен/);assert.throws(()=>studioValueV17('_asaSimpleDistance',[9],inputs),/0 до 7/);
 assert.throws(()=>studioValueV17('_asaSimpleDistance',[0],{__studio:{isManipulator:true,capabilities:{distance:true}}}),/манипулятора/);
 s.robot.sensorLayoutV27.ranges.find(c=>c.id==='range-left-1').connected=false;stepSimulation(s,0,{powered:true});
 const disconnected={__studio:{...programSensorObservationV20(s),...spatialSensorObservationV29(s)}};assert.equal(studioValueV17('_asaSimpleDistance',[2],disconnected),999);
 assert.equal(studioValueV17('_asaSimpleReflection',[2],disconnected),1023);assert.equal(studioValueV17('_asaSimpleLine',[2],disconnected),0);
 for(const mode of ['blocks','python','cpp']){
  const state=project(),drive=createProgramBlockV14('robot_motors'),print=createProgramBlockV14('asa_serial_print');print.inputs.TEXT={type:'robot_distance',fields:{CHANNEL:'range-rear-2'}};
  state.program=normalizeProgramV14({mode,control:'simple',workspace:{version:1,setup:[drive,print],loop:[]}});state.sim.running=true;
  const out=(mode==='blocks'?stepProgramV14:stepSourceProgramV17)(state,1/120);assert.match(out.error,/не установлен|отсутствует/);assert.equal(out.left,0);assert.equal(out.right,0);
 }
});

after(()=>{
 const staleSources=sourcePaths.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);
 writeFileSync('assets/validation/spatial-sensor-program-v29.json',JSON.stringify({revision:29,suite:'spatial-sensor-program',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,scope:'Spatial channels are exercised only in simplified Blocks/Python/C++ using actual sensor physics and source hosts. Frozen v28 hardware output is compared as in-memory hashes; legacy pins and existing low-level block templates use captured v28 observations. No firmware files, external compiler, board deployment or browser UI is exercised. Upstream runtime is not edited.',baselineCommit:V28_BASELINE.baselineCommit,sourceSha256,staleSources},null,2)+'\n');
});
