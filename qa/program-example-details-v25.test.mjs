import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {PROGRAM_EXAMPLES_V21,programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {programExampleDetailsV25,programFullTaskSummaryV25,legacyManipulatorTaskDetailsV25} from '../src/program-example-details-v25.js';
import {exampleLibraryMarkupV24} from '../src/program-example-library-v24.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createManipulatorConfig} from '../src/manipulator-v15.js';
import {prepareCampusRobotV24} from '../src/lesson-campus-v24.js';
import {FIELD_PRESETS} from '../src/field-catalog-v9.js';
import {manipulatorFieldDescriptorV21} from '../src/manipulator-fields-v21.js';
import {manipulatorTaskProgramV19} from '../src/manipulator-task-v17.js';

const loaderModules=['robot-presets-v14','catalog','manipulator-v15','manipulator-inputs-v20','drive-model-v17','robot-model','custom-parts-v8','compatibility-v8','manipulator-fields-v21','manipulator-task-v17','lesson-campus-v24','program-lessons-v24','field-catalog-v9','program-runtime-v14','program-ui-state-v17','program-source-runtime-v17','program-source-actions-v25','program-examples-v21','program-example-details-v25','lesson-fields-v22','course-lab-v21','pusher-experiment-v6','line-sensor-v19','motor-telemetry-v19','physics','layout-settings-v6','project-shortcuts-v17','project-saved-state-v25'];
const loaderDependencies=Object.assign({},...await Promise.all(loaderModules.map(name=>import('../src/'+name+'.js'))));
const files=[...new Set(['src/main.js','src/program-example-details-v25.js','src/program-examples-v21.js','src/program-example-library-v24.js','src/manipulator-inputs-v20.js','src/line-sensor-v19.js','src/lesson-campus-v24.js','src/lesson-fields-v22.js','src/program-lessons-v24.js','src/program-runtime-v14.js','src/manipulator-v15.js','src/manipulator-task-v17.js','src/manipulator-fields-v21.js','src/field-catalog-v9.js','src/robot-presets-v14.js','src/catalog.js','src/robot-model.js','src/mechanics-v5.js',...loaderModules.map(name=>'src/'+name+'.js'),'qa/program-example-details-v25.test.mjs'])];
const digest=value=>createHash('sha256').update(value).digest('hex');
const sha=path=>digest(readFileSync(new URL('../'+path,import.meta.url)));
const sourceSha256=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[],measurements={examples:PROGRAM_EXAMPLES_V21.length};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const detailsFor=id=>PROGRAM_EXAMPLES_V21.find(item=>item.id===id);
function robotFor(example,kind=example.family==='arm'?'articulated':'user'){
 const robot=robotPresetConfig(kind==='round'?'round':'user');
 if(example.family==='arm'){
  robot.manipulator=createManipulatorConfig(kind);
  robot.manipulator.sensors={distance:true,color:true,keyboard:true,pointer:true};
 }else{
  robot.parts.lineSensor='lineSensor-tcrt5000-analog';robot.lineSensorCount=2;
 }
 if(example.paired)prepareCampusRobotV24(robot,example.id);
 return robot;
}
function* exampleContexts(){
 for(const example of PROGRAM_EXAMPLES_V21)for(const kind of example.family==='arm'?['articulated','parallel','arm-articulated-long']:['user','round'])for(const control of example.controls)yield{example,kind,control,robot:robotFor(example,kind)};
}
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>key!=='id').map(([key,child])=>[key,canonical(child)])):value;
const mainSource=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function mainFunction(name){
 const start=mainSource.indexOf('function '+name+'(');assert.ok(start>=0,name);
 for(let end=mainSource.indexOf('\n',start);end>=0;end=mainSource.indexOf('\n',end+1)){
  const candidate=mainSource.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 throw Error('Cannot extract actual main function '+name);
}
function taskLoader(robot){
 const noop=()=>{},scope={savedProjectGuardV25:null,views:[],...loaderDependencies,clone:structuredClone,normalizeCatalogRobot:loaderDependencies.normalizeRobot,clamp:(value,min,max)=>Math.min(max,Math.max(min,Number(value)||0)),pause:noop,checkpoint:noop,fieldUI:null,fieldManager:null,renderWorkspace:noop,renderToolbar:noop,markDirty:noop,mainView:null,fieldCamera:'perspective',toast:noop,baselineObjects:[],window:{Robotics3D:{resetSimulation:loaderDependencies.resetSimulation}}};
 vm.createContext(scope);
 const declarations=['const defaultField=','const defaultSim='].map(prefix=>mainSource.split('\n').find(line=>line.startsWith(prefix)));
 vm.runInContext(declarations.concat(['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset'].map(mainFunction)).join('\n'),scope);
 scope.state={robot:structuredClone(robot),program:loaderDependencies.normalizeProgramV14({mode:'blocks',control:'simple',textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}}),sim:{},circuit:{},robotProgramBank:{}};
 return scope;
}

check('full-task summary names the actual loader target for all examples, current families and control choices without changing context',()=>{
 const cases=[],contexts=['user','round','articulated','parallel','arm-articulated-long'];
 for(const [index,kind]of contexts.entries())for(const example of PROGRAM_EXAMPLES_V21)for(const control of ['simple','arduino']){
  const robot=robotPresetConfig(kind==='round'?'round':'user');if(!['user','round'].includes(kind))robot.manipulator=createManipulatorConfig(kind);
  const mode=['blocks','python','cpp'][index%3],before=JSON.stringify(robot),definition=JSON.stringify(example),summary=programFullTaskSummaryV25(example,{robot,control,mode});
  assert.equal(JSON.stringify(robot),before);assert.equal(JSON.stringify(example),definition);assert.ok(Object.isFrozen(summary)&&Object.isFrozen(summary.robot)&&Object.isFrozen(summary.circuit));
  const h=taskLoader(robot);assert.equal(h.loadProgramTaskV25(example.id,{mode,control}),true,example.id+' '+kind+' '+control);
  assert.equal(summary.fieldId,h.state.field.preset);assert.equal(summary.fieldLabel,FIELD_PRESETS.find(field=>field.id===h.state.field.preset).label);
  assert.equal(summary.control,h.state.program.control);assert.equal(summary.mode,h.state.program.mode);assert.equal(summary.family,loaderDependencies.robotProgramFamilyV21(h.state.robot));
  if(h.state.robot.manipulator){for(const key of ['kind','profile','tool'])assert.equal(summary.robot[key],h.state.robot.manipulator[key]);assert.deepEqual(JSON.parse(JSON.stringify(h.state.field.start)),{x:0,z:0,yaw:0});}
  else assert.equal(summary.robot.chassisId,h.state.robot.parts.chassis);
  for(const key of ['powered','motorLeft','motorRight','sensorConnected','lineSensorConnected'])assert.equal(summary.circuit[key],h.state.circuit[key]);
  for(const key of ['powerSwitchOn','accessoryPowerOn'])assert.equal(summary.circuit[key],h.state.robot[key]);
  const available=programExampleDetailsV25(example,{robot:h.state.robot,control:h.state.program.control});assert.equal(available.compatible,true);assert.deepEqual(summary.requiredSensors,available.requiredSensors);
  assert.ok(summary.description.includes('«'+summary.fieldLabel+'»'));assert.ok(summary.description.includes(summary.robot.label));assert.ok(summary.description.includes(summary.sourceLabel));assert.ok(summary.description.includes(summary.start));
  assert.doesNotMatch(summary.description,/выбранное совместимое поле|Состав комплекта необходимо проверить/);
  if(example.paired&&example.family==='mobile')assert.ok(summary.start.includes('Старт '+example.station));
  if(example.id==='square'){assert.equal(summary.fieldSize,'5 × 5 м');assert.equal(h.state.field.width,5);assert.equal(h.state.field.depth,5);}
  cases.push({id:example.id,from:kind,requestedControl:control,mode,field:summary.fieldId,family:summary.family,control:summary.control});
 }
 assert.equal(new Set(cases.map(row=>row.id)).size,61);assert.equal(cases.length,610);measurements.fullTaskSummaryCases=cases;
});

check('full-task summary resolves arm-grip concretely, distinguishes source labels and predicts stock fallback without mutations',()=>{
 const example=detailsFor('arm-grip'),robot=robotPresetConfig('user');
 for(const mode of ['blocks','python','cpp']){
  const summary=programFullTaskSummaryV25(example,{robot,control:'arduino',mode});assert.equal(summary.fieldId,'arm-articulated');assert.equal(summary.robot.label,'Угловой');assert.equal(summary.robot.tool,'gripper');assert.equal(summary.sourceLabel,{blocks:'Блоки',python:'Python',cpp:'C++'}[mode]);assert.equal(summary.control,'arduino');
 }
 for(const kind of ['user','round']){
  const current=robotPresetConfig(kind);current.parts.controller=null;const before=JSON.stringify(current),summary=programFullTaskSummaryV25(detailsFor('encoder-one-turn'),{robot:current}),h=taskLoader(current);
  assert.equal(JSON.stringify(current),before);assert.equal(h.loadProgramTaskV25('encoder-one-turn',{mode:'blocks',control:'simple'}),true);assert.equal(summary.robot.chassisId,h.state.robot.parts.chassis);assert.equal(summary.robot.variant,kind);
 }
 assert.throws(()=>programFullTaskSummaryV25(example,{robot,mode:'unknown'}),/источник/);assert.throws(()=>programFullTaskSummaryV25(example,{robot,control:'unknown'}),/режим/);
});

check('every retained example explains the task, preparation, algorithm, result and stopping without promising an implicit full load',()=>{
 assert.equal(new Set(PROGRAM_EXAMPLES_V21.map(item=>item.id)).size,PROGRAM_EXAMPLES_V21.length);
 for(const example of PROGRAM_EXAMPLES_V21){
  for(const key of ['goal','difficulty','assembly','sensors','algorithm','result','stopping','preparation','fullTaskPreparation'])assert.ok(typeof example[key]==='string'&&example[key].length>8,example.id+' has '+key);
  assert.ok(example.level>=1&&example.level<=5,example.id+' difficulty level');
  assert.ok(example.compatibleFields.length>0,example.id+' fields');
  for(const field of example.compatibleFields)assert.ok(example.description.includes('«'+field.label+'»'),example.id+' names '+field.id);
  for(const label of ['Цель:','Сложность:','Совместимые поля:','Старт и подготовка:','Сборка:','Режим:','Датчики и ввод:','Алгоритм:','Результат:','Остановка:'])assert.ok(example.description.includes(label),example.id+' includes '+label);
  assert.doesNotMatch(example.preparation,/Пример загружает|Пример выбирает|датчики добавляются|устанавливается в 0%/,example.id+' must not promise implicit mutation');
  if(example.paired){assert.ok(example.preparation.includes('Старт '+example.station));assert.ok(example.fullTaskPreparation.includes('«Загрузить задание целиком»'));}
 }
});

check('the real library markup exposes all detailed descriptions and unchanged program ids',()=>{
 const dom=new JSDOM('<main></main>'),host=dom.window.document.querySelector('main');
 try{
  host.innerHTML=exampleLibraryMarkupV24(PROGRAM_EXAMPLES_V21,{descriptionId:'example-details'});
  const buttons=[...host.querySelectorAll('[data-example]')];
  assert.equal(buttons.length,PROGRAM_EXAMPLES_V21.length);
  for(const example of PROGRAM_EXAMPLES_V21){
   const button=host.querySelector('[data-example="'+example.id+'"]');assert.ok(button,example.id);
   assert.equal(button.dataset.description,example.description);assert.equal(button.getAttribute('aria-describedby'),'example-details');
   assert.ok(button.textContent.includes(example.title));assert.ok(button.textContent.includes(example.levelLabel));
  }
  assert.ok([...host.querySelectorAll('details')].every(folder=>!folder.open),'description rendering does not open or execute anything');
 }finally{dom.window.close();}
});

check('all actual robot/control combinations receive read-only compatibility and keep every teaching graph unchanged',()=>{
 const cases=[];
 for(const {example,robot,kind,control} of exampleContexts()){
  robot.ownerMarker={text:'Сохранить сборку',values:[1,2,3]};
  const beforeRobot=JSON.stringify(robot),beforeExample=JSON.stringify(example),details=programExampleDetailsV25(example,{robot,control});
  assert.equal(details.compatible,true,example.id+' '+kind+' '+control+': '+JSON.stringify(details.issues));
  assert.deepEqual(details.issues,[]);assert.equal(JSON.stringify(robot),beforeRobot);assert.equal(JSON.stringify(example),beforeExample);
  cases.push({id:example.id,kind,control,workspace:canonical(programExampleWorkspaceV21(example.id,{robot,control}))});
 }
 // Captured before S4.1 metadata changes at d96488c. Only generated node ids
 // are omitted: fields, values, comments, order and all executable nodes stay.
 const graphSha256=digest(JSON.stringify(cases));
 assert.equal(cases.length,151);assert.equal(graphSha256,'6e54a094d2794f5e787cd36f36e883549044366ed3266405f3f7fb3fefe9b2df');
 measurements.graphCases=cases.length;measurements.graphSha256=graphSha256;
});

check('every example rejects the wrong family and reports a required control without switching either',()=>{
 for(const example of PROGRAM_EXAMPLES_V21){
  const robot=example.family==='arm'?robotPresetConfig('user'):{manipulator:createManipulatorConfig('parallel')},snapshot=JSON.stringify(robot);
  const wrongFamily=programExampleDetailsV25(example,{robot,control:example.controls[0]});
  assert.equal(wrongFamily.compatible,false);assert.ok(wrongFamily.issues.some(issue=>issue.code==='family'),example.id);assert.equal(JSON.stringify(robot),snapshot);
  const allowedRobot=robotFor(example),wrongControl=example.controls.includes('arduino')?'unsupported':'arduino';
  const details=programExampleDetailsV25(example,{robot:allowedRobot,control:wrongControl});
  assert.equal(details.compatible,false);assert.ok(details.issues.some(issue=>issue.code==='control'),example.id);
  assert.deepEqual(details.requiredControls,example.controls);assert.equal(details.requiredFamily,example.family);
 }
});

check('missing sensors and disabled human input fail compatibility for historical and paired lessons',()=>{
 let missingCases=0;
 for(const example of PROGRAM_EXAMPLES_V21){
  const control=example.controls[0],required=programExampleDetailsV25(example,{robot:robotFor(example),control}).requiredSensors;
  for(const sensor of required.filter(key=>key!=='motor')){
   const robot=robotFor(example);
   if(example.family==='arm')robot.manipulator.sensors[sensor]=false;
   else if(sensor==='distance')robot.parts.sensor=null;
   else if(sensor==='line')robot.parts.lineSensor=null;
   else if(sensor==='reflection')robot.parts.lineSensor='lineSensor-tcrt5000';
   else robot.inputs={...robot.inputs,[sensor]:false};
   const before=JSON.stringify(robot),details=programExampleDetailsV25(example,{robot,control});
   assert.equal(details.compatible,false,example.id+' missing '+sensor);assert.ok(details.issues.some(issue=>issue.code==='sensor'&&issue.sensor===sensor),example.id+' explains '+sensor);assert.equal(JSON.stringify(robot),before);missingCases++;
  }
 }
 assert.ok(missingCases>25);measurements.missingSensorCases=missingCases;
});

check('line compatibility respects AO/DO, required counts and the chosen control',()=>{
 const line=detailsFor('line'),robot=robotFor(line);robot.parts.lineSensor='lineSensor-tcrt5000';
 const simple=programExampleDetailsV25(line,{robot,control:'simple'}),arduino=programExampleDetailsV25(line,{robot,control:'arduino'});
 assert.equal(simple.compatible,false);assert.ok(simple.issues.some(issue=>issue.sensor==='reflection'));assert.equal(arduino.compatible,true);
 assert.ok(arduino.sensors.includes('логическим'));assert.ok(programExampleDetailsV25(line).sensors.includes('AO/DO'));
 for(const example of PROGRAM_EXAMPLES_V21.filter(item=>item.minimumLines>0)){
  const candidate=robotFor(example);candidate.lineSensorCount=example.minimumLines-1;
  const details=programExampleDetailsV25(example,{robot:candidate,control:example.controls[0]});
  assert.equal(details.compatible,false,example.id);assert.ok(details.issues.some(issue=>issue.code==='line-count'),example.id);
 }
});

check('motor examples require actual wheel-drive parts while the LED example remains available without them',()=>{
 const driveParts=['motorLeft','motorRight','wheelLeft','wheelRight'];let missingCases=0;
 for(const example of PROGRAM_EXAMPLES_V21.filter(item=>item.family==='mobile'&&item.id!=='led-blink'))for(const part of driveParts){
  const robot=robotFor(example);robot.parts[part]=null;
  const before=JSON.stringify(robot),details=programExampleDetailsV25(example,{robot,control:example.controls[0]});
  assert.equal(details.compatible,false,example.id+' without '+part);assert.ok(details.issues.some(issue=>issue.code==='assembly'&&issue.part===part));assert.equal(JSON.stringify(robot),before);missingCases++;
 }
 const example=detailsFor('led-blink'),robot=robotFor(example);for(const part of driveParts)robot.parts[part]=null;
 const led=programExampleDetailsV25(example,{robot,control:'arduino'});assert.equal(led.compatible,true);assert.deepEqual(led.requiredParts,[]);
 measurements.missingDrivePartCases=missingCases;
});

check('a current gripper is required only when the arm program does not explicitly select its tool',()=>{
 for(const control of ['simple','arduino']){
  const example=detailsFor('arm'),robot=robotFor(example);robot.manipulator.tool='pen';
  const before=JSON.stringify(robot),details=programExampleDetailsV25(example,{robot,control});
  assert.equal(details.compatible,false);assert.equal(details.requiredTool,'gripper');assert.ok(details.issues.some(issue=>issue.code==='tool'));assert.equal(JSON.stringify(robot),before);
  robot.manipulator.tool='gripper';assert.equal(programExampleDetailsV25(example,{robot,control}).compatible,true);
 }
 for(const id of ['arm-grip','v24-arm-grip','v24-arm-one','v24-arm-draw']){
  const example=detailsFor(id),robot=robotFor(example);robot.manipulator.tool=id==='v24-arm-draw'?'gripper':'pen';
  const before=JSON.stringify(robot),details=programExampleDetailsV25(example,{robot,control:'simple'});
  assert.equal(details.compatible,true,id+' sets its own tool in the visible graph');assert.equal(JSON.stringify(robot),before);assert.equal(details.requiredTool,undefined);
 }
});

check('wall lessons require a right-facing range sensor and only report the required correction',()=>{
 for(const id of ['v24-wall-if','v24-wall-p']){
  const example=detailsFor(id),robot=robotFor(example);robot.placements.sensor.rotation=0;
  const before=JSON.stringify(robot),details=programExampleDetailsV25(example,{robot,control:'simple'});
  assert.equal(details.compatible,false);assert.ok(details.issues.some(issue=>issue.code==='distance-orientation'));assert.equal(JSON.stringify(robot),before);
  for(const rotation of [-Math.PI/2,3*Math.PI/2]){robot.placements.sensor.rotation=rotation;assert.equal(programExampleDetailsV25(example,{robot,control:'simple'}).compatible,true);}
 }
});

check('stopping instructions distinguish continuous, finite, timed and stress programs in their real control modes',()=>{
 const square=detailsFor('square'),robot=robotFor(square);
 assert.match(programExampleDetailsV25(square,{robot,control:'simple'}).stopping,/После четвёртой/);
 assert.match(programExampleDetailsV25(square,{robot,control:'arduino'}).stopping,/начинает следующий квадрат/);
 assert.match(detailsFor('arm').stopping,/ручного/);assert.match(detailsFor('arm-distance').stopping,/ручного/);assert.match(detailsFor('encoder-one-turn').stopping,/одного оборота/);
 assert.match(detailsFor('v24-line-stripe').stopping,/Четыре.*1,5.*90/);assert.match(detailsFor('line-stop').stopping,/Восемь/);
 assert.match(detailsFor('v24-slope-20').result,/пробуксовке не доказывают прохождение/);assert.match(detailsFor('v24-slope-20').stopping,/12 секунд/);
 assert.match(detailsFor('v24-arm-one').stopping,/инструмент выключен/);assert.match(detailsFor('v24-arm-draw').stopping,/выключения следа/);
 for(const example of PROGRAM_EXAMPLES_V21){
  assert.equal(programExampleDetailsV25(example).compatible,null);assert.equal(programExampleDetailsV25(example,{control:example.controls[0]}).compatible,null);
 }
 assert.throws(()=>programExampleDetailsV25({id:'missing'}),/Нет описания/);
});

check('all nine historical manipulator field tasks retain their own geometry, graphs and truthful descriptions without catalog duplicates',()=>{
 const cases=[],idsBefore=PROGRAM_EXAMPLES_V21.map(item=>item.id);
 for(const variant of ['articulated','parallel','articulated-long'])for(const task of ['transfer','sort','draw']){
  const id='arm-'+variant+(task==='transfer'?'':'-'+task),field=FIELD_PRESETS.find(item=>item.id===id),descriptor=manipulatorFieldDescriptorV21(id);
  assert.ok(field,id+' is an existing field');assert.ok(descriptor);
  const robot={manipulator:createManipulatorConfig(descriptor)},before=JSON.stringify({robot,field}),details=legacyManipulatorTaskDetailsV25(field,{robot,control:'simple'});
  assert.equal(details.compatible,true,id);assert.deepEqual(details.requiredArm,{kind:descriptor.kind,profile:descriptor.profile});assert.equal(details.title,field.label);assert.equal(details.compatibleFields[0].id,id);
  for(const key of ['goal','difficulty','assembly','sensors','algorithm','result','stopping','preparation','fullTaskPreparation'])assert.ok(details[key].length>8,id+' '+key);
  assert.match(details.preparation,/само не меняет поле/);assert.match(details.fullTaskPreparation,/«Загрузить задание целиком»/);assert.equal(JSON.stringify({robot,field}),before);
  if(task==='sort'){assert.match(details.goal,/2, 3 и 4 см/);assert.doesNotMatch(details.goal,/5 см/);}
  if(task==='transfer')assert.match(details.goal,/2 и 5 см/);
  if(task==='draw')assert.match(details.stopping,/выключения рисования/);
  robot.manipulator=createManipulatorConfig(descriptor.kind==='parallel'?'articulated':'parallel');
  assert.ok(legacyManipulatorTaskDetailsV25(field,{robot,control:'simple'}).issues.some(issue=>issue.code==='assembly'),id+' rejects another arm geometry');
  robot.manipulator=createManipulatorConfig({kind:'articulated',profile:descriptor.profile==='long-reach'?'standard':'long-reach'});
  assert.equal(legacyManipulatorTaskDetailsV25(field,{robot,control:'simple'}).compatible,false,id+' distinguishes long-reach');
  assert.equal(legacyManipulatorTaskDetailsV25(id).compatible,null);
  cases.push({id,workspace:canonical(manipulatorTaskProgramV19({kind:descriptor.kind,profile:descriptor.profile},task))});
 }
 const graphSha256=digest(JSON.stringify(cases));assert.equal(cases.length,9);assert.equal(graphSha256,'e7f9e39cba42bdc52dd0e15dd091040c0c440885894786095bf0d30b72c7ae0d');
 assert.deepEqual(PROGRAM_EXAMPLES_V21.map(item=>item.id),idsBefore);assert.equal(legacyManipulatorTaskDetailsV25('campus-v24'),null);
 measurements.legacyManipulatorCases=cases.length;measurements.legacyManipulatorGraphSha256=graphSha256;
});

after(()=>{
 const changed=files.filter(path=>sha(path)!==sourceSha256[path]);
 if(changed.length)checks.push({name:'source-files-stayed-stable',passed:false,error:changed.join(', ')});
 writeFileSync(new URL('../assets/validation/program-example-details-v25.json',import.meta.url),JSON.stringify({revision:25,suite:'program-example-details-v25',passed:checks.filter(row=>row.passed).length,failed:checks.filter(row=>!row.passed).length,checks,measurements,sourceSha256,sourceChangedDuringRun:changed,scope:'Detailed metadata, real library markup, read-only assembly/control/sensor compatibility and unchanged semantic graphs for 61 existing examples; execution and cloud browser journeys have separate suites.'},null,2)+'\n');
 assert.equal(changed.length,0,'source files changed during run');
});
