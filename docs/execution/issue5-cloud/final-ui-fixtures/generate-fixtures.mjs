import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

// Fixture preparation only. No product, QA, build, storage or UI mutation.
const directory=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(directory,'../../../..');
const modules=['catalog','robot-model','compatibility-v8','custom-parts-v8','layout-settings-v6','field-catalog-v9','field-annotations-v11','field-image-v13','program-runtime-v14','program-ui-state-v17','program-source-runtime-v17','drive-model-v17','motor-telemetry-v19','manipulator-v15','manipulator-inputs-v20','line-sensor-v19','physics','field-properties-v10','field-authoring-v18','field-lock-v19','project-saved-state-v25','program-student-policy-v17','program-example-details-v25'];
const dependencies=Object.assign({},...await Promise.all(modules.map(name=>import(pathToFileURL(path.join(root,'src',name+'.js')).href))));
const {MAIN_DEPENDENCIES_V17}=await import(pathToFileURL(path.join(root,'qa/main-dependencies-v17.mjs')).href);
const mainSource=readFileSync(path.join(root,'src/main.js'),'utf8');
const sha=value=>createHash('sha256').update(value).digest('hex');
const plain=value=>JSON.parse(JSON.stringify(value));
const write=(filename,value)=>{const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');writeFileSync(path.join(directory,filename),bytes);return{file:filename,bytes:bytes.length,sha256:sha(bytes)};};
function actual(name){
 const start=mainSource.indexOf('function '+name+'(');assert.ok(start>=0,name);
 for(let end=mainSource.indexOf('\n',start);end>=0;end=mainSource.indexOf('\n',end+1)){
  const text=mainSource.slice(start,end);
  try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 throw Error('Cannot extract '+name);
}
function application(){
 const messages=[];
 const context=vm.createContext({...MAIN_DEPENDENCIES_V17,...dependencies,structuredClone,
  normalizeCatalogRobot:dependencies.normalizeRobot,
  window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:dependencies.resetSimulation}},
  ...Object.fromEntries(['refreshViews','renderWorkspace','renderToolbar','renderInspector','updateMetrics','updateHistory','updateSaveStatus'].map(name=>[name,()=>{}])),
  toast:message=>messages.push(message),
 });
 const functions=['normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','markDirty','updateProjectDirtyV25','flushProjectEditorsV25','validateProject','loadKit','robotPresetSelect'];
 vm.runInContext(functions.map(actual).join('\n')+'\n'+mainSource.slice(mainSource.indexOf('const clone='),mainSource.indexOf('function button(')),context);
 const state=vm.runInContext('state',context);
 return{context,state,messages,set(name,value){context.fixtureValue=value;vm.runInContext(name+'=fixtureValue',context);delete context.fixtureValue;}};
}
const families=['mobile',...dependencies.MANIPULATOR_PRESETS.map(p=>p.id)];
assert.deepEqual(families,['mobile','arm-articulated','arm-parallel','arm-articulated-long']);
const controls=['simple','arduino'],languages=['python','cpp'];
const marker=(family,control,language)=>'FINAL_UI|'+family+'|'+control+'|'+language+'|SAVED';
const waitValues={};
function graph(family,control){
 const index=families.indexOf(family)+1,value=(control==='simple'?1:2)+index*.11;
 waitValues[family+':'+control]=Number(value.toFixed(2));
 const block=dependencies.createProgramBlockV14('asa_wait');
 block.id='final-ui-'+family+'-'+control+'-wait';block.inputs.TIME.fields.VALUE=Number(value.toFixed(2));
 return{version:1,setup:[block],loop:[]};
}
function bank(family,robot){
 const workspaces=Object.fromEntries(controls.map(control=>[control,graph(family,control)])),codeDrafts={};
 for(const control of controls)for(const language of languages){
  const program=dependencies.normalizeProgramV14({mode:language,control,workspace:workspaces[control]});
  const text=(language==='python'?'# ':'// ')+marker(family,control,language)+'\n'+dependencies.generateProgramCodeV14(program,robot,language);
  codeDrafts[family+':'+control+':'+language]={text,generatedFrom:'final-ui-independent-saved-source'};
  const sourceState={robot:structuredClone(robot),program:dependencies.normalizeProgramV14({...program,codeDrafts}),circuit:{powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true},sim:{running:false,time:0}};
  const prepared=dependencies.prepareSourceProgramV17(sourceState);assert.equal(prepared.ok,true,marker(family,control,language)+': '+prepared.error);
 }
 return dependencies.normalizeProgramV14({mode:'python',control:'simple',textStartMode:'blank',pattern:'empty',avoid:false,workspace:workspaces.simple,workspaces,codeDrafts});
}
const baseRobots={};
for(const family of families){const h=application();if(family!=='mobile')h.context.loadKit(family,{confirmed:true});baseRobots[family]=plain(h.state.robot);}
const banks=Object.fromEntries(families.map(family=>[family,bank(family,baseRobots[family])]));
const variants=[{id:'user',stem:'tt',label:'Авторская · TT'},{id:'round',stem:'n20',label:'Круглая · N20'},...dependencies.MANIPULATOR_PRESETS.map(p=>({id:p.id,stem:p.id,label:'Манипулятор · '+p.label.toLowerCase()}))];
const fixtures=[],uiCatalog={variants:[],fields:[],examples:[]};
for(const variant of variants){
 const h=application();h.context.loadKit(variant.id,{confirmed:true});
 const family=dependencies.robotProgramFamilyV21?.(h.state.robot)||MAIN_DEPENDENCIES_V17.robotProgramFamilyV21(h.state.robot);
 const stockRobot=plain(h.context.compactRobot(h.state.robot,{authored:true}));
 h.state.name='FINAL UI · '+variant.label;h.state.program=structuredClone(banks[family]);
 h.state.robotProgramBank=Object.fromEntries(families.filter(id=>id!==family).map(id=>[id,structuredClone(banks[id])]));
 h.state.objects=[dependencies.makeFieldObject('book-a5','final-ui-book',{x:.25,z:.20}),dependencies.makeFieldObject('foam-30','final-ui-cube',{x:-.25,z:.25})];
 h.set('baselineObjects',structuredClone(h.state.objects));
 const full=plain(h.context.projectData());assert.deepEqual(full.robot,stockRobot,'fixture data must preserve stock robot');
 const transport=dependencies.studentProjectTransportV17(full),imported=plain(h.context.validateProject(transport));
 const compactImported=plain(h.context.compactRobot(imported.robot));
 assert.deepEqual(compactImported,stockRobot,'public import must preserve stock physical assembly');
 const errors=dependencies.getAssemblyIssues(imported.robot).filter(issue=>issue.severity==='error');assert.equal(errors.length,0,JSON.stringify(errors));
 let sourceCount=0;
 for(const id of families){
  const before=id===family?full.program:full.robotProgramBank[id],after=id===family?imported.program:imported.robotProgramBank[id];
  assert.equal(after.workspace,null);assert.deepEqual(after.workspaces,{});assert.equal(after.pattern,'empty');
  assert.deepEqual(after.codeDrafts,before.codeDrafts);
  for(const control of controls)for(const language of languages){const key=id+':'+control+':'+language;assert.ok(after.codeDrafts[key].text.startsWith((language==='python'?'# ':'// ')+marker(id,control,language)+'\n'));sourceCount++;}
 }
 const filename='final-ui-'+variant.stem+'.json';const result=write(filename,transport);
 mkdirSync('/workspace/shared',{recursive:true});writeFileSync(path.join('/workspace/shared',filename),readFileSync(path.join(directory,filename)));
 const reference=write('reference-local-'+variant.stem+'.json',full);
 fixtures.push({...variant,family,...result,sharedPath:path.join('/workspace/shared',filename),reference,activeSource:family+':simple:python',independentTextSources:sourceCount,normalizedImport:true,blockImport:'Excluded by actual public student transport; add Blocks through UI after opening',stockRobotSha256:sha(JSON.stringify(stockRobot)),stockParts:stockRobot.parts,manipulator:stockRobot.manipulator,field:{width:full.field.width,depth:full.field.depth,preset:full.field.preset,start:full.field.start},objects:full.objects.map(o=>({id:o.id,variant:o.variant,label:o.label,type:o.type,x:o.x,z:o.z,width:o.width,depth:o.depth,height:o.height,mass:o.mass})),physicalAssemblyPreserved:true});
 uiCatalog.variants.push({id:variant.id,family,label:variant.label,selectorHtml:h.context.robotPresetSelect(),legacyLongAvailability:variant.id==='arm-articulated-long'?'Appears only while long arm is already loaded; return via existing full field task or this import':'ready preset'});
}
const fieldIds=['lab','campus-v24','arm-articulated','arm-parallel','arm-articulated-long','arm-articulated-draw','arm-parallel-draw','arm-articulated-long-draw','arm-articulated-sort','arm-parallel-sort','arm-articulated-long-sort'];
uiCatalog.fields=fieldIds.map(id=>{const p=dependencies.FIELD_PRESETS.find(p=>p.id===id);assert.ok(p,id);return{id,label:p.label,size:p.size,openLabel:'Открыть поле: '+p.label,taskLabel:'Загрузить задание целиком: '+p.label};});
for(const id of ['v24-forward-time','encoder-one-turn','arm-wave','arm-grip','v24-arm-one','v24-arm-draw']){
 const item=MAIN_DEPENDENCIES_V17.PROGRAM_EXAMPLES_V21.find(item=>item.id===id);assert.ok(item,id);
 uiCatalog.examples.push({id,title:item.title,controls:item.controls,family:item.family,summaries:Object.fromEntries(families.map(family=>[family,dependencies.programFullTaskSummaryV25(item,{robot:baseRobots[family],control:'simple',mode:'python'})]))});
}
const sourceFiles=['src/main.js','qa/main-dependencies-v17.mjs',...modules.map(name=>'src/'+name+'.js'),'src/manipulator-fields-v21.js','src/manipulator-ui-v15.js','src/program-examples-v21.js','src/program-editor-v14.js','src/field-manager-ui-v12.js','src/project-confirmation-v25.js','scripts/workflow-lib.mjs'];
const manifest={schemaVersion:1,status:'PREPARED_AND_NORMALIZED_NOT_UI_ACCEPTED',observedHead:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),mainSha256:sha(Buffer.from(mainSource)),htmlSha256:sha(readFileSync(path.join(root,'main.html'))),sourceSha256:Object.fromEntries(sourceFiles.map(f=>[f,sha(readFileSync(path.join(root,f)))])),robotVariantCount:5,programFamilyCount:4,programFamilies:families,mobileBankSharedBy:['user','round'],textSourceCountPerFixture:16,blockBankReferenceCount:8,blockWaitSecondsForUiAuthoring:waitValues,markers:Object.fromEntries(families.flatMap(family=>controls.flatMap(control=>languages.map(language=>[family+':'+control+':'+language,marker(family,control,language)])))),fixtures,uiCatalog,limitations:['No UI operation executed by this generator.','Actual main initializer is extracted; no createDefaultState export exists in current main.','Public student transport intentionally excludes all block graphs; reference-local files describe a complete local project, not a way to import block answers.','Five robot variants have four program families; TT and N20 share mobile.','Large historical articulated arm is not an always-visible third ready arm option.','Product and QA sources are read-only; docs/execution is excluded from canonical source manifest.']};
write('manifest.json',manifest);
console.log(JSON.stringify({status:manifest.status,fixtures:fixtures.map(({file,family,bytes,sha256})=>({file,family,bytes,sha256})),textSourceCountPerFixture:16,blocksExcludedOnPublicImport:true,stockRobotPreserved:true,mainSha256:manifest.mainSha256},null,2));
