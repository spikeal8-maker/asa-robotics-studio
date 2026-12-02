import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';

const repo=resolve(process.argv[2]||'/workspace/scratch/1433fe7b14d1/studio-issue7');
const out=dirname(fileURLToPath(import.meta.url));
const imported=name=>import(pathToFileURL(resolve(repo,name)).href),copy=value=>JSON.parse(JSON.stringify(value)),sha=value=>createHash('sha256').update(value).digest('hex');
const inputNames=['ui7-full-project-A.asa-project.json','ui7-full-project-A.expected.json','n4-before-import.asa-project.json'];
const inputs=Object.fromEntries(inputNames.map(name=>[name,{sha256:sha(readFileSync(resolve(out,name))),bytes:readFileSync(resolve(out,name)).length}]));
const [{makeDirtyHarness,actual,mainSource,sourceFiles},{MAIN_DEPENDENCIES_V17},{normalizeFieldMark},{normalizeFieldImage},{createManipulatorConfig},{robotPresetConfig},{normalizeProgramV14,generateProgramCodeV14},{serializeProjectFileV26,parseProjectFileV26},{compileSourceProgramV17},{programCodeKeyV17}]=await Promise.all([
  imported('qa/project-dirty-harness-v25.mjs'),imported('qa/main-dependencies-v17.mjs'),imported('src/field-annotations-v11.js'),imported('src/field-image-v13.js'),imported('src/manipulator-v15.js'),imported('src/robot-presets-v14.js'),imported('src/program-runtime-v14.js'),imported('src/project-file-v26.js'),imported('src/program-source-compiler-v17.js'),imported('src/program-ui-state-v17.js'),
]);
const sourceNames=[...new Set([...sourceFiles,'qa/main-dependencies-v17.mjs','src/field-annotations-v11.js','src/field-image-v13.js','src/robot-presets-v14.js','src/project-file-v26.js','src/program-source-compiler-v17.js','src/field-camera-v17.js'])];
const sourceSha256=Object.fromEntries(sourceNames.map(name=>[name,sha(readFileSync(resolve(repo,name)))]));
assert.equal(sha(mainSource),sourceSha256['src/main.js'],'Main changed while the source module was imported');
const h=makeDirtyHarness('empty',100);Object.assign(h.context,MAIN_DEPENDENCIES_V17,{normalizeFieldMark,normalizeFieldImage});
vm.runInContext(['adaptRearSupport','validateProject'].map(name=>actual(mainSource,name)).join('\n'),h.context);
const options={validateProject:(data,settings)=>h.context.validateProject(data,settings)};
const baseDocument=copy(h.context.projectData());
const complete=JSON.parse(readFileSync(resolve(out,inputNames[0]))),previousExpected=JSON.parse(readFileSync(resolve(out,inputNames[1])));
assert.equal(inputs[inputNames[0]].sha256,previousExpected.file.sha256);
assert.equal(parseProjectFileV26(JSON.stringify(complete),options).complete,true);
const native=JSON.parse(readFileSync(resolve(out,inputNames[2]))).project;
const topPreviews=project=>{project.layout.previewCameras=Object.fromEntries(['field','robot','electronics','program'].map(tab=>[tab,['top','top']]));project.layout.observerHidden=false;project.layout.inspectorHidden=false;project.layout.programSecondaryAuto=false;project.layout.previews.program=['field','robot'];project.layout.previewExplicit.program=[true,true];};
const canonicalRobot=(base,manipulator)=>{
  const robot=copy(base);robot.manipulator=manipulator;robot.builderMode='standard';robot.explode=0;
  h.context.normalizeRobot(robot);h.context.adaptRearSupport(robot);
  return copy(h.context.compactRobot(robot));
};

// Variant L preserves all original A banks, text bytes, native block IDs,
// comments, positions, field, book and connection flags. Only active family,
// active program, name and explicitly requested camera preferences differ.
const long=copy(complete.project);
long.name='UI7 · большой манипулятор · контроль L';long.tab='program';
long.robot=canonicalRobot(long.robot,createManipulatorConfig('arm-articulated-long'));
assert.deepEqual(long.robot.manipulator,copy(createManipulatorConfig('arm-articulated-long')));
long.program=copy(long.robotProgramBank['arm-articulated-long']);topPreviews(long);
assert.equal(programCodeKeyV17(long.program,long.robot,'python'),'arm-articulated-long:simple:python');
assert.deepEqual(long.robotProgramBank,complete.project.robotProgramBank);
const compiled=[];
for(const [family,bank] of Object.entries(long.robotProgramBank)){
  const robot=canonicalRobot(baseDocument.robot,family==='mobile'?null:createManipulatorConfig(family));
  for(const [key,draft] of Object.entries(bank.codeDrafts)){
    const [,control,language]=key.split(':');const check=compileSourceProgramV17(draft.text,language,{robot,control});
    assert.equal(check.ok,true,key+': '+check.error);compiled.push({key,sha256:sha(draft.text),status:'PASS_COMPILE_ONLY'});
  }
}
assert.equal(compiled.length,16);
for(const marker of previousExpected.markers)assert.equal(sha(long.robotProgramBank[marker.family].codeDrafts[marker.key].text),marker.textSha256);
for(const graph of previousExpected.graphs)assert.equal(sha(JSON.stringify({version:2,scratch:long.robotProgramBank[graph.family].workspaces[graph.control].scratch})),graph.graphSha256,'original adapter representation '+graph.family+':'+graph.control);

// Variant T reuses the actual native graph downloaded by the root from UI.
// Change only its two numeric speed shadow values from 45 to 20 percent.
// Normalization derives the semantic cache from the native graph itself.
const tt=copy(baseDocument);tt.name='UI7 · пустое поле · TT вперёд 20%';tt.tab='program';
tt.robot=canonicalRobot(robotPresetConfig('user'),null);tt.robot.powerSwitchOn=true;tt.robot.accessoryPowerOn=true;
tt.circuit={powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
tt.objects=[];tt.lines=[];tt.robotProgramBank={};topPreviews(tt);
assert.equal(tt.field.width,1.2);assert.equal(tt.field.depth,2.4);assert.equal(tt.field.gridStep,.3);assert.equal(tt.field.preset,'empty');
const scratch=copy(native.program.workspace.scratch);assert.ok(scratch);
let speedEdits=0;const nativeIds=[];
function setBoundedSpeed(value){
  if(!value||typeof value!=='object')return;
  if(value.type&&value.id)nativeIds.push(value.id);
  if(value.type==='robot_motors'){
    assert.equal(value.fields.DIRECTION,'FORWARD');const speed=value.inputs.SPEED.shadow||value.inputs.SPEED.block;
    assert.equal(speed.type,'asa_number');assert.equal(Number(speed.fields.VALUE),45);speed.fields.VALUE='20';speedEdits++;
  }
  for(const child of Object.values(value))setBoundedSpeed(child);
}
setBoundedSpeed(scratch);assert.equal(speedEdits,2);
assert.deepEqual(scratch.blocks.blocks.map(block=>block.type),['robot_start','robot_forever']);
tt.program=normalizeProgramV14({...copy(native.program),mode:'blocks',control:'simple',speed:20,avoid:false,pattern:'empty',textStartMode:'blank',codeDrafts:{},cppCustom:null,workspace:{version:2,scratch},workspaces:{}});
assert.equal(tt.program.workspace.setup.length,1);assert.equal(tt.program.workspace.loop.length,1);
for(const command of [...tt.program.workspace.setup,...tt.program.workspace.loop]){
  assert.equal(command.type,'robot_motors');assert.equal(command.fields.DIRECTION,'FORWARD');assert.equal(Number(command.inputs.SPEED.fields.VALUE),20);
}
const generated=[];
for(const language of ['python','cpp']){
  const text=generateProgramCodeV14(tt.program,tt.robot,language,{runtimeOnly:true});
  const result=compileSourceProgramV17(text,language,{robot:tt.robot,control:'simple'});assert.equal(result.ok,true,language+': '+result.error);
  generated.push({language,text,sha256:sha(text),status:'PASS_COMPILE_ONLY'});
}

function saveFixture(project,filename,detail){
  const text=serializeProjectFileV26(project,options),restored=parseProjectFileV26(text,options);assert.equal(restored.complete,true);
  for(const key of ['name','tab','field','objects','lines','circuit','program','robotProgramBank','view','layout'])assert.deepEqual(copy(restored.project[key]),project[key],key);
  const compact=copy(h.context.compactRobot(restored.project.robot));assert.deepEqual(compact,project.robot,'compact authored robot is exact after parsing');
  const serializedAgain=serializeProjectFileV26({...project,...copy(restored.project),robot:compact},options);assert.equal(serializedAgain,text,'exact serialized bytes after parse/compact/reserialize');
  const assemblyErrors=h.context.getAssemblyIssues(restored.project.robot).filter(issue=>issue.severity==='error');assert.equal(assemblyErrors.length,0);
  const file=resolve(out,filename);assert.equal('sim' in project,false);writeFileSync(file,text+'\n');
  return {file:{path:file,sha256:sha(readFileSync(file)),bytes:readFileSync(file).length},checks:{completeRoundTrip:'PASS',exactReserialization:'PASS',assemblyErrors:0,runtimeSimAbsent:true,sourceExecution:'NOT_RUN',nativeUi:'NOT_RUN'},name:project.name,tab:project.tab,activeFamily:project.robot.manipulator?'arm-articulated-long':'mobile',activeMode:project.program.mode,activeControl:project.program.control,field:{width:project.field.width,depth:project.field.depth,gridStep:project.field.gridStep,start:project.field.start},power:{primary:project.robot.powerSwitchOn,accessory:project.robot.accessoryPowerOn,circuit:project.circuit},previewCameras:project.layout.previewCameras,...detail};
}
const artifacts=[saveFixture(long,'ui7-full-project-L-long.asa-project.json',{preservesA:true,markers:previousExpected.markers,graphs:previousExpected.graphs.map(graph=>({...graph,graphSha256Meaning:'Original adapter {version:2,scratch} representation, as in A expected record',storedCanonicalGraphSha256:sha(JSON.stringify(long.robotProgramBank[graph.family].workspaces[graph.control]))})),compilations:compiled,visibleLongMarkers:previousExpected.markers.filter(marker=>marker.family==='arm-articulated-long'),instruction:'Open the complete file through the normal file chooser. It starts as long-arm Blocks/simple from its own bank; choose Python/C++ and simple/Arduino to observe the four existing long markers. No automatic Run.'}),saveFixture(tt,'ui7-empty-TT-forward20.asa-project.json',{objects:0,lines:0,speedPercent:20,programSemantics:'Both motors FORWARD at20% in startup and continuous loop. Speed is bounded; there is no timed stop. Use native Pause/Stop during the journey.',nativeGraphOrigin:inputNames[2],nativeGraphOriginalSha256:sha(JSON.stringify(native.program.workspace.scratch)),nativeGraphSha256:sha(JSON.stringify(scratch)),nativeIds,speedEdits,generated,independentTextDrafts:0,instruction:'Open the full project, observe empty standard TT and top preview, then explicitly Run through UI. Stop/Pause remains a controller action; the program does not auto-stop at a field edge.'})];
for(const [name,digest] of Object.entries(sourceSha256))assert.equal(sha(readFileSync(resolve(repo,name))),digest,'source drift: '+name);
for(const [name,binding] of Object.entries(inputs))assert.equal(sha(readFileSync(resolve(out,name))),binding.sha256,'input drift: '+name);
const receipt={schemaVersion:1,status:'SYNTHETIC_VALIDATED_NOT_UI_ACCEPTED',createdAt:new Date().toISOString(),repository:'spikeal8-maker/asa-robotics-studio',worktree:repo,head:execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),generatorSha256:sha(readFileSync(fileURLToPath(import.meta.url))),sourceSha256,inputs,artifacts,sourceChanges:[],sourceCompileCount:18,sourceExecution:'NOT_RUN',browser:'NOT_RUN',scope:'Only two synthetic full-project fixture files and this receipt; real canonical constructors, main normalizer/compact/validator and complete transport. Original fixture A and native download remain unchanged.'};
writeFileSync(resolve(out,'ui7-additional-fixtures.expected.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({fixtures:artifacts.map(a=>a.file),receipt:resolve(out,'ui7-additional-fixtures.expected.json'),compileCount:18,roundTrips:2},null,2));
