import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15} from '../src/program-runtime-v14.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import assert from 'node:assert/strict';
import {normalizeFieldImage} from '../src/field-image-v13.js';
import {patchFieldImage,fitFieldImageToField,fieldImageSettingsHTML,fieldSettingsKey} from '../src/field-image-controls-v13.js';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties,getRobotPusherPose} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts,getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {FIELD_PRESETS,makeFieldObject,normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,getFieldObjectExtents} from '../src/field-properties-v10.js';
import {normalizeFieldMark} from '../src/field-annotations-v11.js';
import {resetSimulation,invalidateSimulation,placeRobotOnSurface} from '../src/physics.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,fieldDocumentPreviewSVG,createFieldLibrary,FIELD_LIBRARY_STORAGE_KEY} from '../src/field-library-v12.js';
import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';

// Execute actual production main.js functions. Only rendering, DOM creation,
// notifications and storage are boundary doubles; production normalizers run.
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualFunction(name){let start=source.indexOf('function '+name+'(');if(source.slice(start-6,start)==='async ')start-=6;assert.ok(start>=0,'Production handler '+name);let end=source.indexOf('\n',start);while(end>=0){const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(e){if(!(e instanceof SyntaxError))throw e;}end=source.indexOf('\n',end+1);}throw Error('Cannot extract '+name);}
const declarations=source.slice(source.indexOf('const clone='),source.indexOf('function button('));
const restoreSaved=source.split('\n').find(line=>line.startsWith('try{const raw=localStorage.getItem(STORE)'));
const names=['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeSelection','select','deleteSelected','normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','editStart','editEnd','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo','redo','markDirty','saveProject','validateProject','applyFieldDocument','protectedFieldResize','changeFieldSetting','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset','warmFieldImage','commitFieldImage','changeFieldImage','fieldImageAction','importFieldImageFile','play'];
function mainHarness(saved={},imageApi={}){
 const calls=[],messages=[],storage=new Map(Object.entries(saved));
 const context=vm.createContext({...MAIN_DEPENDENCIES_V17,normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,placeRobotOnSurface,normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15,applyCourseWidth,...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus','updateSelectionChip'].map(k=>[k,()=>calls.push(k)])),structuredClone,Blob,
  normalizeFieldImage,patchFieldImage,createFieldDocument:(value,options)=>createFieldDocument(structuredClone(value),structuredClone(options)),ensureFieldImage:imageApi.ensure||(()=>Promise.resolve({})),fieldImageStatus:imageApi.status||(()=>({status:'ready'})),prepareFieldImageFile:imageApi.prepare||(()=>Promise.reject(Error('No image fixture supplied'))),$ : ()=>({click:()=>calls.push('image-file-picker'),scrollTo:()=>calls.push('scroll')}),
  console:{info:(...args)=>messages.push(args.join(' '))},SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getRobotPusherPose,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,readAssemblySettings,migrateStarterLayoutV8,makeFieldObject,normalizeFieldObject,createFieldPresetV9,applyFieldPropertyPatch,getFieldObjectExtents,normalizeFieldMark,createPusherExperiment,
  invalidateSimulation:state=>{calls.push('invalidate');return invalidateSimulation(state);},toast:message=>messages.push(message),localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:(...args)=>{calls.push('resetSimulation');return resetSimulation(...args);}}},mockFieldUI:{select:value=>calls.push(['selection',structuredClone(value)]),close:()=>calls.push('close'),refreshPanel:()=>calls.push('panel'),refreshSidebar:()=>calls.push('sidebar')},mockMainView:{fit:()=>calls.push('fit'),setCamera:(...args)=>calls.push(['camera',...args])},mockAudio:{setEnabled:(...args)=>calls.push(['audio',args[0]]),unlock:()=>calls.push('unlock')}
 });
 vm.runInContext(names.map(actualFunction).join('\n')+'\n'+declarations+'\n'+restoreSaved+'\nfieldUI=mockFieldUI;mainView=mockMainView;fieldAudio=mockAudio;',context,{filename:'actual-main-v13-image-handlers.js'});
 const run=text=>vm.runInContext(text,context);return{calls,messages,storage,context,run,get state(){return run('state');},get baseline(){return run('baselineObjects');},get history(){return run('history');},call:(name,...args)=>context[name](...args),setObjects(objects){context.fixtureObjects=structuredClone(objects);run('state.objects=fixtureObjects;baselineObjects=clone(state.objects);');}};
}

const copy=value=>structuredClone(value),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const png=readFileSync('assets/reference-fields-v13/short-track-reference.png');
const fixture=()=>normalizeFieldImage({version:1,name:'Шорт-трек · изображение',dataUrl:'data:image/png;base64,'+png.toString('base64'),pixelWidth:png.readUInt32BE(16),pixelHeight:png.readUInt32BE(20),width:2.4,depth:2.4*png.readUInt32BE(20)/png.readUInt32BE(16),x:0,z:0,rotation:0,opacity:1,sensors:true});
const checks=[],failures=[];
async function check(name,fn){try{await fn();checks.push(name);}catch(error){failures.push({name,message:error.message,stack:error.stack});}}
const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};

await check('portable field roundtrip retains embedded pixels, physical scale, transform and sensing without robot or program',()=>{
 const preset=createFieldPresetV9('empty');preset.field.image=fixture();const document=createFieldDocument(preset,{name:'Свой коврик'}),restored=parseFieldDocument(JSON.stringify(document));
 assert.deepEqual(restored.field.image,fixture());assert.equal('robot' in restored,false);assert.equal('program' in restored,false);assert.equal(fieldDocumentFingerprint(document),fieldDocumentFingerprint(restored));
 for(const change of [{x:.2},{rotation:Math.PI/2},{opacity:.5},{sensors:false},{width:1.2,depth:fixture().depth/2}])assert.notEqual(fieldDocumentFingerprint(document),fieldDocumentFingerprint({...document,field:{...document.field,image:{...fixture(),...change}}}));
});
await check('image validation is enforced at the field-file boundary and cannot carry external or SVG URLs',()=>{
 const document=createFieldDocument({...createFieldPresetV9('empty'),field:{...createFieldPresetV9('empty').field,image:fixture()}});
 for(const dataUrl of ['https://example.com/track.png','data:image/svg+xml;base64,PHN2Zy8+','data:text/html;base64,PGgxPng8L2gxPg=='])assert.throws(()=>parseFieldDocument({...document,field:{...document.field,image:{...fixture(),dataUrl}}}));
 assert.throws(()=>parseFieldDocument({...document,field:{...document.field,image:{...fixture(),pixelWidth:7}}}));
 assert.throws(()=>parseFieldDocument({...document,field:{...document.field,image:{...fixture(),script:'alert(1)'}}}));
});
await check('own field image survives storage and actual JSON16 reload with an unchanged authored fingerprint',()=>{
 const h=mainHarness(),image=fixture();h.call('commitFieldImage',image);const doc=createFieldDocument(copy(h.state),{name:'Рисунок урока',objects:copy(h.baseline)}),entries=new Map(),library=createFieldLibrary({getItem:k=>entries.get(k)||null,setItem:(k,v)=>entries.set(k,v)});
 const saved=library.save(doc);assert.equal(saved.ok,true);h.state.field.libraryId=saved.entry.id;h.state.field.libraryName=saved.entry.name;h.call('saveProject');assert.ok(h.storage.has('asa-robotics-studio-v17'));
 const raw=JSON.parse(h.storage.get('asa-robotics-studio-v17'));assert.equal(raw.version,19);const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.field.image),copy(image));assert.equal(fieldDocumentFingerprint(createFieldDocument(copy(reopened.state),{objects:copy(reopened.baseline)})),fieldDocumentFingerprint(doc));
 assert.equal(library.get(saved.entry.id).entry.document.field.image.dataUrl,image.dataUrl);
});
await check('project12 migration preserves explicit sensor-overlay preferences while current saves use version16',()=>{
 const h=mainHarness(),old=copy(h.call('projectData'));old.version=12;old.view.rays=true;const loaded=mainHarness({'asa-robotics-studio-v12':JSON.stringify(old)});assert.equal(loaded.state.view.rays,true);loaded.call('saveProject');assert.ok(loaded.storage.has('asa-robotics-studio-v12'));assert.ok(loaded.storage.has('asa-robotics-studio-v17'));
});
await check('gallery thumbnail embeds the same bitmap under vectors and clips rotated offsets to the actual field',()=>{
 const p=createFieldPresetV9('lab');p.field.image={...fixture(),x:.3,rotation:Math.PI/2,opacity:.65};const svg=fieldDocumentPreviewSVG(createFieldDocument(p));
 assert.ok(svg.includes('<image '));assert.ok(svg.includes('data:image/png;base64,'));assert.ok(svg.includes('opacity="0.65"'));assert.ok(svg.includes('rotate(-90 '));assert.ok(svg.includes('<clipPath'));assert.ok(svg.indexOf('<image ')<svg.indexOf('<polyline'));
 const circle=createFieldDocument({...p,field:{...p.field,shape:'circle',diameter:2.4}}),roundSvg=fieldDocumentPreviewSVG(circle);assert.match(roundSvg,/<clipPath[^>]*><circle/);
});
await check('independent object dimensions preserve the other axis; rotated contain-fit restores the source aspect',()=>{
 const image=fixture(),field={width:2.4,depth:1.8};let p=patchFieldImage(image,'width',1.2,field);near(p.width,1.2);near(p.depth,image.depth);p=patchFieldImage(p,'depth',.6,field);near(p.width,1.2);near(p.depth,.6);assert.equal(p.projection,'surface');
 p=patchFieldImage(p,'rotate',null,field);p=fitFieldImageToField(p,field);near(p.x,0);near(p.z,0);assert.ok(p.depth<=field.width+1e-9);assert.ok(p.width<=field.depth+1e-9);near(p.rotation,Math.PI/2);near(p.width/p.depth,image.pixelWidth/image.pixelHeight);
 near(patchFieldImage(p,'x',17,field).x,.17);near(patchFieldImage(p,'opacity',45,field).opacity,.45);assert.equal(patchFieldImage(p,'sensors',false,field).sensors,false);assert.throws(()=>patchFieldImage(p,'width',999,field));
});
await check('compact image controls expose metre dimensions and no bitmap bytes in frequent state keys',()=>{
 const image=fixture(),field={width:2.4,depth:2.4,image},html=fieldImageSettingsHTML(field);assert.ok(html.includes('Датчики видят изображение'));assert.ok(html.includes('Ширина изображения, м'));assert.ok(html.includes('Длина изображения, м'));assert.equal(html.includes('Смещение X, см'),false);assert.ok(fieldImageSettingsHTML(field,{expanded:true}).includes('Смещение X, см'));
 const key=JSON.stringify(fieldSettingsKey(field));assert.ok(key.length<1000);assert.equal(key.includes('data:image'),false);assert.notEqual(key,JSON.stringify(fieldSettingsKey({...field,image:{...image,x:.1}})));
});
await check('actual image edit is undoable and preserves the robot, objects, lines, program and circuit',async()=>{
 const h=mainHarness(),before={robot:copy(h.call('compactRobot',h.state.robot)),objects:copy(h.state.objects),lines:copy(h.state.lines),program:copy(h.state.program),circuit:copy(h.state.circuit)};
 h.state.sim.running=true;h.call('commitFieldImage',fixture());assert.equal(h.state.sim.running,false);assert.equal(h.history.length,1);assert.deepEqual(copy(h.call('compactRobot',h.state.robot)),before.robot);for(const k of ['objects','lines','program','circuit'])assert.deepEqual(copy(h.state[k]),before[k]);
 h.call('changeFieldImage','width',1.2);near(h.state.field.image.width,1.2);h.call('undo');near(h.state.field.image.width,2.4);h.call('fieldImageAction','remove');assert.equal(h.state.field.image,undefined);h.call('undo');assert.ok(h.state.field.image);await flush();
});
await check('transformed surface image deletion, undo and redo preserve bytes and every independent transform',async()=>{
 const h=mainHarness(),image=normalizeFieldImage({...fixture(),projection:'surface',x:.17,z:-.12,width:1.1,depth:.72,rotation:.43,opacity:.65});h.call('commitFieldImage',image);const before=h.history.length;
 h.call('select',{kind:'image',id:'field-image'});h.call('deleteSelected');assert.equal(h.state.field.image,undefined);assert.equal(h.state.selected,null);assert.equal(h.history.length,before+1);h.call('undo');assert.deepEqual(copy(h.state.field.image),copy(image));h.call('redo');assert.equal(h.state.field.image,undefined);h.call('undo');h.call('saveProject');
 const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.field.image),copy(image));await flush();
});
await check('invalid image commit and failed image-file preparation leave the current scene and history intact',async()=>{
 const h=mainHarness({}, {prepare:()=>Promise.reject(Error('Повреждён PNG'))});const before=copy(h.state),n=h.history.length;assert.throws(()=>h.call('commitFieldImage',{...fixture(),dataUrl:'bad'}));assert.deepEqual(copy(h.state),before);assert.equal(h.history.length,n);
 assert.equal(await h.call('importFieldImageFile',{name:'broken.png'}),false);assert.deepEqual(copy(h.state),before);assert.equal(h.history.length,n);assert.ok(h.messages.includes('Повреждён PNG'));
});
await check('a late bitmap decode cannot overwrite a different field selected during upload',async()=>{
 let resolve;const h=mainHarness({}, {prepare:()=>new Promise(r=>resolve=r)}),pending=h.call('importFieldImageFile',{name:'late.png'});h.run('state.field={...state.field,preset:"empty"};');resolve(fixture());assert.equal(await pending,false);assert.equal(h.state.field.image,undefined);assert.equal(h.state.field.preset,'empty');assert.equal(h.history.length,0);
});
await check('actual image import commits only after preparation succeeds and is a normal undo step',async()=>{
 const image=fixture(),h=mainHarness({}, {prepare:()=>Promise.resolve(image)});assert.equal(await h.call('importFieldImageFile',{name:'track.png'}),true);assert.deepEqual(copy(h.state.field.image),copy(image));assert.equal(h.history.length,1);h.call('undo');assert.equal(h.state.field.image,undefined);await flush();
});
await check('start waits for readable pixels and an explicit Stop cancels the pending start',async()=>{
 let resolve,status='loading';const h=mainHarness({}, {ensure:()=>new Promise(r=>resolve=r),status:()=>({status})});h.state.field.image=fixture();h.call('play');assert.equal(h.state.sim.running,false);assert.ok(h.state.sim.imagePlayPending);h.call('stop');status='ready';resolve({});await flush();assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.imagePlayPending,null);
});
await check('prepared pixel data resumes the requested start once, without requiring a second click',async()=>{
 let resolve,status='loading';const h=mainHarness({}, {ensure:()=>new Promise(r=>resolve=r),status:()=>({status})});h.state.field.image=fixture();h.call('play');status='ready';resolve({});await flush();assert.equal(h.state.sim.running,true);assert.equal(h.state.sim.imagePlayPending,null);assert.equal(h.state.circuit.powered,true);
});
const tracked=['qa/main-dependencies-v17.mjs','src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/manipulator-v15.js','src/program-runtime-v14.js','src/main.js','src/index.html','src/field-ui-v9.js','src/field-v13.css','src/field-image-controls-v13.js','src/field-image-v13.js','src/field-library-v12.js','src/field-manager-ui-v12.js','src/field-catalog-v9.js','qa/editor-images-v13.test.mjs'];
const report={revision:13,suite:'editor-images',passed:checks.length,failed:failures.length,checks,failures,scope:'Production field files, library, image controls and actual extracted main handlers. Browser decoding/DOM are boundary doubles here; image pixels and physics have separate tests.',sourceSha256:Object.fromEntries(tracked.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))};
mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/editor-images-v13.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(failures.length)process.exitCode=1;
