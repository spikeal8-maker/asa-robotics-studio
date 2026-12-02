import test,{after} from 'node:test';
import {JSDOM} from 'jsdom';
import {resolveRobotStartV18} from '../src/field-start-v18.js';
import {createFieldUI} from '../src/field-ui-v9.js';
import {generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {stepSimulation} from '../src/physics.js';
import {createView} from '../src/scene.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {programSensorCapabilitiesV20} from '../src/manipulator-inputs-v20.js';
import {normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15} from '../src/program-runtime-v14.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import {programToScratchStateV15} from '../src/program-scratch-adapter-v15.js';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties,getRobotPusherPose} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts,getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {FIELD_PRESETS,makeFieldObject,normalizeFieldObject,createFieldPresetV9,getFieldVariant} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,getFieldObjectExtents} from '../src/field-properties-v10.js';
import {normalizeFieldMark,translatedFieldMark} from '../src/field-annotations-v11.js';
import {resetSimulation,invalidateSimulation,placeRobotOnSurface,placeFieldObject} from '../src/physics.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,createFieldLibrary,FIELD_LIBRARY_STORAGE_KEY} from '../src/field-library-v12.js';
import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';

// Execute actual production main.js functions. Only rendering, DOM creation,
// notifications and storage are boundary doubles; production normalizers run.
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualFunction(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'Production handler '+name);let end=source.indexOf('\n',start);while(end>=0){const text=source.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(e){if(!(e instanceof SyntaxError))throw e;}end=source.indexOf('\n',end+1);}throw Error('Cannot extract '+name);}
const declarations=source.slice(source.indexOf('const clone='),source.indexOf('function button('));
const restoreSaved=source.split('\n').find(line=>line.startsWith('try{const raw=localStorage.getItem(STORE)'));
const names=['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','editStart','editEnd','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo','redo','markDirty','saveProject','validateProject','applyFieldDocument','protectedFieldResize','changeFieldSetting','loadKit','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset','mergePatch','returnRobotToStartV18','editRobotFieldPose','play','reset','programDriveStep','editManipulatorControlV18','editFieldObject','addObject','deleteSelected','duplicateSelected','copySelected','pasteSelection','editLineMark','settingChange','makeView'];
function mainHarness(saved={}){
 const calls=[],messages=[],storage=new Map(Object.entries(saved));
 const context=vm.createContext({...MAIN_DEPENDENCIES_V17,resolveRobotStartV18,normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,placeRobotOnSurface,getFieldVariant,translatedFieldMark,select:()=>{},handlePartMove:()=>{},normalizeProgramV14:raw=>{calls.push('normalizeProgram');return normalizeProgramV14(raw);},stepProgramV14,resetProgramV14:state=>{calls.push('resetProgram');return resetProgramV14(state);},templateProgramV14,templateArmProgramV15,applyCourseWidth,...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus'].map(k=>[k,()=>calls.push(k)])),structuredClone,Blob,
  console:{info:(...args)=>messages.push(args.join(' ')),error:(...args)=>messages.push(args.join(' '))},SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot:robot=>{calls.push('normalizeCatalogRobot');return normalizeCatalogRobot(robot);},getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getRobotPusherPose,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,readAssemblySettings,migrateStarterLayoutV8,makeFieldObject,normalizeFieldObject,createFieldPresetV9,applyFieldPropertyPatch,getFieldObjectExtents,normalizeFieldMark,createPusherExperiment,
  invalidateSimulation:state=>{calls.push('invalidate');return invalidateSimulation(state);},toast:message=>messages.push(message),localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  window:{matchMedia:()=>({matches:false}),Robotics3D:{placeFieldObject,createView:(_container,options)=>{context.fieldViewOptions=options;return {};},resetSimulation:(...args)=>{calls.push('resetSimulation');return resetSimulation(...args);}}},mockFieldUI:{select:()=>calls.push('select'),close:()=>calls.push('close'),refreshPanel:()=>calls.push('panel')},mockMainView:{fit:()=>calls.push('fit'),setCamera:(...args)=>calls.push(['camera',...args])},mockAudio:{setEnabled:(...args)=>calls.push(['audio',args[0]]),unlock:()=>calls.push('unlock')}
 });
 vm.runInContext(names.map(actualFunction).join('\n')+'\n'+declarations+'\n'+restoreSaved+'\nfieldUI=mockFieldUI;mainView=mockMainView;fieldAudio=mockAudio;',context,{filename:'actual-main-v12-handlers.js'});
 const run=text=>vm.runInContext(text,context);return{calls,messages,storage,context,run,get state(){return run('state');},get baseline(){return run('baselineObjects');},get history(){return run('history');},call:(name,...args)=>context[name](...args),setObjects(objects){
  context.fixtureObjects=structuredClone(objects);
  // Replacing the fixture supports must also remove their attached ink. Keep
  // ground marks and ink whose actual object support is still present.
  run('state.objects=fixtureObjects;state.lines=state.lines.filter(line=>line.surface?.kind!=="object"||state.objects.some(object=>object.id===line.surface.objectId));baselineObjects=clone(state.objects);');
 }};
}
const copy=v=>structuredClone(v),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const checks=[];
const check=(name,run)=>test(name,async()=>{try{await run();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
after(()=>{
 const paths=['src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/main.js','src/field-manager-ui-v12.js','src/field-catalog-v9.js','src/field-authoring-v18.js','qa/main-dependencies-v17.mjs','src/field-start-v18.js','src/field-ui-v9.js','src/physics.js','src/manipulator-v15.js','src/manipulator-inputs-v20.js','src/field-runtime-v9.js','qa/robot-start-v18.test.mjs'];
 writeFileSync('assets/validation/robot-start-v18.json',JSON.stringify({revision:18,suite:'robot-start-and-persistence',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,scope:'Actual production main handlers, production physics and source executor; real field-panel DOM clicks and actual scene transforms with renderer boundary capture. Browser layout and physical robot are not covered.',checks,sourceSha256:Object.fromEntries(paths.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))},null,2)+'\n');
});

check('start resolver chooses the active zone and uses absolute direction, never rotation plus direction',()=>{
 const first=makeFieldObject('zone-start','first',{x:-.7,z:.6,rotation:.3,direction:1.2}),active=makeFieldObject('zone-start','active',{x:.6,z:-.4,rotation:1.5,direction:-.8});
 const state={objects:[first,active],field:{start:{x:-.7,z:.6,yaw:.1}},sim:{course:{events:[{type:'start',id:'active'}]}}};
 assert.deepEqual(resolveRobotStartV18(state),{x:.6,z:-.4,yaw:-.8,zoneId:'active'});
 state.sim={};assert.equal(resolveRobotStartV18(state).zoneId,'first');state.field.start={x:0,z:0,yaw:.1};assert.equal(resolveRobotStartV18(state).zoneId,'first');
 active.direction=null;state.selected={kind:'object',id:'active'};near(resolveRobotStartV18(state).yaw,1.5);
 state.objects=[];state.field.start={x:.2,z:-.3,yaw:.8,y:.06};assert.deepEqual(resolveRobotStartV18(state),{...state.field.start,zoneId:null});
});

check('ordinary Run keeps the user placement; return to start stops running and paused experiments and resets execution',()=>{
 for(const paused of [false,true]){
  const h=mainHarness(),zone=makeFieldObject('zone-start','start',{x:.5,z:-.4,rotation:1.4,direction:.7});h.setObjects([zone]);h.state.field.robotEditLocked=false;h.state.field.start={x:-.4,z:.45,yaw:-.6};
  h.call('editRobotFieldPose',{x:-.4,z:.45,yaw:-.6});h.call('play');near(h.state.sim.x,-.4);near(h.state.sim.z,.45);near(h.state.sim.yaw,-.6);
  h.state.sim.time=3;h.state.sim.x=.12;h.state.sim.z=.2;h.state.sim.yaw=-1;h.state.sim.left=.5;h.state.sim.right=.3;h.state.sim.course={events:[]};
  if(paused)h.call('pause');const historyBefore=h.history.length;assert.equal(h.call('returnRobotToStartV18'),true);
  assert.equal(h.history.length,historyBefore+1);assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);near(h.state.sim.time,0);near(h.state.sim.left,0);near(h.state.sim.right,0);
  near(h.state.sim.x,.5);near(h.state.sim.z,-.4);near(h.state.sim.yaw,.7);assert.equal(h.state.sim.course.events[0].id,'start');
  assert.equal(h.state.sim.programRuntime,undefined);near(h.state.field.start.x,.5);assert.deepEqual(copy(h.state.selected),{kind:'robot',id:'robot'});
 }
});

check('undo and redo restore both authored launch and actual rendered robot transforms',()=>{
 const h=mainHarness(),zone=makeFieldObject('zone-start','start',{x:.5,z:-.4,direction:.9});h.setObjects([zone]);h.call('editRobotFieldPose',{x:-.4,z:.45,yaw:-.6});
 const dom=fakeDom(),originalRender=CanvasSceneRenderer.prototype.render,rendered=[];let view;
 CanvasSceneRenderer.prototype.render=function(scene){const robot=scene.children.find(child=>child.children.some(node=>node.name==='chassis'));assert.ok(robot,'actual rendered robot group');rendered.push({x:robot.position.x,y:robot.position.y,z:robot.position.z,yaw:robot.rotation.y});};
 try{
  view=createView(new dom.Node(),{state:h.state,kind:'field',mini:true});const paint=()=>{view.setState(h.state);dom.step();assert.ok(rendered.length);return rendered.at(-1);};
  near(paint().x,-.4);h.call('returnRobotToStartV18');near(paint().x,.5);near(rendered.at(-1).yaw,.9);
  h.call('undo');near(h.state.field.start.x,-.4);near(h.state.sim.x,-.4);near(paint().x,-.4);near(rendered.at(-1).yaw,-.6);
  h.call('redo');near(h.state.field.start.x,.5);near(h.state.sim.x,.5);near(paint().x,.5);near(rendered.at(-1).yaw,.9);
  stepSimulation(h.state,0,{});near(h.state.sim.x,.5);assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);
 }finally{view?.dispose();CanvasSceneRenderer.prototype.render=originalRender;dom.restore();}
});

check('return to start without a zone uses saved placement and respects the robot edit lock',()=>{
 const h=mainHarness();h.setObjects([]);h.call('editRobotFieldPose',{x:-.35,z:.4,yaw:.8});h.state.sim.x=.6;h.state.sim.z=-.3;h.state.sim.yaw=-1;
 h.state.field.robotEditLocked=true;h.state.sim.running=true;const before=copy(h.state.sim),history=h.history.length;assert.equal(h.call('returnRobotToStartV18'),false);assert.deepEqual(copy(h.state.sim),before);assert.equal(h.history.length,history);
 h.call('pause');assert.equal(h.state.field.robotEditLocked,true);assert.equal(h.call('returnRobotToStartV18'),true);near(h.state.sim.x,-.35);near(h.state.sim.z,.4);near(h.state.sim.yaw,.8);
});

check('start placement and reload preserve actual platform support and an equivalent bounded heading',()=>{
 const h=mainHarness(),platform=makeFieldObject('platform-30','platform',{x:.2,z:.2}),zone=makeFieldObject('zone-start','start',{x:.2,z:.2,direction:Math.PI*4+.4});
 h.setObjects([platform,zone]);h.call('returnRobotToStartV18');near(h.state.sim.y,platform.height);near(h.state.sim.yaw,.4);near(h.state.field.start.y,platform.height);
 h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));resetSimulation(reopened.state,{preserveObjectPose:true});near(reopened.state.sim.y,platform.height);near(reopened.state.sim.yaw,.4);
});

check('save, validation and reload retain authored objects while running, paused, stopped and reset',()=>{
 const h=mainHarness(),ball=makeFieldObject('ball-pool-50','ball',{x:.2,z:.1});h.setObjects([ball]);h.call('play');
 const initial=copy(h.baseline);h.state.objects[0].x=.8;h.state.objects[0].z=-.3;h.state.objects[0].vx=2;
 for(const action of [null,'pause','stop','reset']){
  if(action)h.call(action);const live=copy(h.state.objects);h.call('saveProject');assert.deepEqual(copy(h.state.objects),live,'save does not mutate the current experiment');
  const saved=JSON.parse(h.storage.get('asa-robotics-studio-v17'));assert.deepEqual(saved.objects,initial,action||'running');
  const reopened=mainHarness(Object.fromEntries(h.storage));near(reopened.state.objects[0].x,.2);near(reopened.state.objects[0].z,.1);assert.equal('vx'in saved.objects[0],false);
 }
 h.call('editStart',{id:'ball'});h.state.objects[0].x=.35;h.call('editEnd',{id:'ball'});h.call('saveProject');near(JSON.parse(h.storage.get('asa-robotics-studio-v17')).objects[0].x,.35,'explicit author edit updates baseline');
});

check('history around a running return-to-start never promotes runtime objects into saved authoring data',()=>{
 const h=mainHarness(),ball=makeFieldObject('ball-pool-50','ball',{x:.2,z:.1}),zone=makeFieldObject('zone-start','start',{x:-.5,z:-.4});h.setObjects([ball,zone]);h.call('play');h.state.objects[0].x=.7;
 h.call('returnRobotToStartV18');h.call('undo');near(h.state.objects[0].x,.7);h.call('saveProject');near(JSON.parse(h.storage.get('asa-robotics-studio-v17')).objects[0].x,.2);
 h.call('redo');h.call('saveProject');near(JSON.parse(h.storage.get('asa-robotics-studio-v17')).objects[0].x,.2);
});

function movedFieldFixture(){
 const h=mainHarness(),a=makeFieldObject('block-wood','A',{x:-.3,z:.1,rotation:.2,locked:false}),b=makeFieldObject('ball-pool-50','B',{x:.2,z:.1});h.setObjects([a,b]);h.state.lines=[{id:'line',points:[[0,0],[0,.4]],width:.02,color:'#252d3d'}];h.call('play');
 Object.assign(h.state.objects[0],{x:-.7,z:-.4,y:.15,rotation:.8,quaternion:[0,Math.sin(.4)*(1+1e-12),0,Math.cos(.4)*(1+1e-12)],physicsPosition:[-.7,.15+a.height/2,-.4],vx:1,vy:2,vz:3,outOfArena:true});
 Object.assign(h.state.objects[1],{x:.8,z:-.3,vx:2,vy:1,vz:-1});return h;
}
const authoredObject=(h,id)=>copy(h.call('projectData').objects.find(object=>object.id===id));
const documentPose=object=>Object.fromEntries(['x','y','z','rotation','quaternion','physicsPosition'].filter(key=>key in object).map(key=>[key,copy(object[key])]));
function noRuntimeFields(objects){for(const object of objects)for(const key of ['vx','vy','vz','outOfArena'])assert.equal(key in object,false,`${object.id} leaked ${key}`);}

check('inspector edits preserve the edited and unrelated objects authored poses after a paused experiment',()=>{
 const h=movedFieldFixture(),initialA=authoredObject(h,'A'),initialB=authoredObject(h,'B');h.call('pause');
 h.call('editFieldObject','A',{color:'#114477'});const coloured=authoredObject(h,'A');assert.equal(coloured.color,'#114477');assert.deepEqual(documentPose(coloured),documentPose(initialA));assert.deepEqual(authoredObject(h,'B'),initialB);
 near(h.state.objects[0].x,-.7);near(h.state.objects[0].z,-.4);assert.ok(h.state.objects[0].quaternion,'visible runtime orientation remains independent');
 h.call('editFieldObject','A',{x:-.5});const moved=authoredObject(h,'A');near(moved.x,-.5);near(moved.z,initialA.z);near(moved.y,initialA.y);near(moved.rotation,initialA.rotation);assert.equal('quaternion'in moved,false);assert.deepEqual(authoredObject(h,'B'),initialB);
 noRuntimeFields(h.call('projectData').objects);h.call('saveProject');h.call('stop');h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(documentPose(reopened.state.objects[0]),documentPose(moved));assert.deepEqual(authoredObject(reopened,'B'),initialB);
});

check('add, delete, duplicate and paste change only their explicit object identities through save, history and reset',()=>{
 for(const action of ['add','delete','duplicate','paste']){
  const h=movedFieldFixture(),initialA=authoredObject(h,'A'),initialB=authoredObject(h,'B');h.state.selected={kind:'object',id:'A'};
  if(action==='add')h.call('addObject','can-330-empty',{x:.4,z:.4});else if(action==='delete')h.call('deleteSelected');else if(action==='duplicate')h.call('duplicateSelected');else{h.call('copySelected');h.call('pasteSelection');}
  const expected=copy(h.call('projectData').objects),live=copy(h.state.objects);assert.deepEqual(authoredObject(h,'B'),initialB,action);if(action!=='delete')assert.deepEqual(authoredObject(h,'A'),initialA,action);else assert.equal(authoredObject(h,'A'),undefined);
  noRuntimeFields(expected);assert.equal(expected.length,action==='delete'?1:3);h.call('saveProject');assert.deepEqual(JSON.parse(h.storage.get('asa-robotics-studio-v17')).objects,expected);
  h.call('undo');assert.deepEqual(authoredObject(h,'A'),initialA);assert.deepEqual(authoredObject(h,'B'),initialB);near(h.state.objects.find(object=>object.id==='B').x,.8);
  h.call('redo');assert.deepEqual(copy(h.call('projectData').objects),expected);for(const object of live)assert.deepEqual(documentPose(h.state.objects.find(item=>item.id===object.id)),documentPose(object));
  h.call('stop');h.call('saveProject');assert.deepEqual(JSON.parse(h.storage.get('asa-robotics-studio-v17')).objects,expected);h.call('reset');for(const object of expected)assert.deepEqual(documentPose(h.state.objects.find(item=>item.id===object.id)),documentPose(object));
 }
});

check('real main scene callbacks author only the dragged object delta and preserve distinct visible history poses',()=>{
 const h=movedFieldFixture(),initial=copy(h.call('projectData').objects);h.call('makeView',{},'field');const callbacks=h.context.fieldViewOptions;assert.equal(typeof callbacks.onMove,'function');
 callbacks.onEditStart({kind:'object',id:'A'});const a=h.state.objects[0];a.x=-.55;h.state.objects[1].x=.9;
 callbacks.onMove('A',Object.fromEntries(['x','y','z','rotation','width','height','depth','quaternion','physicsPosition'].filter(key=>key in a).map(key=>[key,a[key]])));callbacks.onEditEnd({kind:'object',id:'A'});
 const edited=copy(h.call('projectData').objects);near(edited[0].x,-.55);near(edited[0].z,initial[0].z);near(edited[0].rotation,initial[0].rotation);assert.equal('quaternion'in edited[0],false);assert.deepEqual(edited[1],initial[1]);noRuntimeFields(edited);
 h.call('undo');assert.deepEqual(copy(h.call('projectData').objects),initial);near(h.state.objects[0].x,-.7);near(h.state.objects[1].x,.8);
 h.call('redo');assert.deepEqual(copy(h.call('projectData').objects),edited);near(h.state.objects[0].x,-.55);near(h.state.objects[1].x,.9);h.call('reset');near(h.state.objects[0].x,-.55);near(h.state.objects[0].z,.1);near(h.state.objects[1].x,.2);
});

check('line and unrelated editing transactions never capture runtime field props',()=>{
 const h=movedFieldFixture(),initial=copy(h.call('projectData').objects);h.call('makeView',{},'field');const callbacks=h.context.fieldViewOptions;
 callbacks.onEditStart({kind:'line',id:'line'});callbacks.onLineMove('line',{points:[[0,0],[.2,.4]]});h.state.objects[1].x=.9;callbacks.onEditEnd({kind:'line',id:'line'});assert.deepEqual(copy(h.call('projectData').objects),initial);
 // Imported line IDs occupy a different collection and may equal a prop ID.
 h.state.lines[0].id='A';callbacks.onEditStart({kind:'line',id:'A'});h.state.objects[0].x=-.75;callbacks.onEditEnd({kind:'line',id:'A'});assert.deepEqual(copy(h.call('projectData').objects),initial);
 h.call('editLineMark','A','lineColor','#445577');assert.equal(h.state.lines[0].color,'#445577');assert.deepEqual(copy(h.call('projectData').objects),initial);h.call('editStart');h.state.objects[0].x=-.8;h.call('editEnd');assert.deepEqual(copy(h.call('projectData').objects),initial);
 h.call('undo');assert.deepEqual(copy(h.call('projectData').objects),initial);h.call('redo');h.call('saveProject');assert.deepEqual(JSON.parse(h.storage.get('asa-robotics-studio-v17')).objects,initial);
});

check('field resize clamps authored and live placements independently and protects authored locked poses',()=>{
 const h=movedFieldFixture(),initial=copy(h.call('projectData').objects);h.state.field.robotEditLocked=false;h.call('changeFieldSetting','width',1);const saved=copy(h.call('projectData').objects);
 near(saved[0].x,initial[0].x);near(saved[1].x,initial[1].x);near(saved[0].z,initial[0].z);near(h.state.objects[1].x,.475);assert.notEqual(h.state.objects[0].x,saved[0].x);noRuntimeFields(saved);
 h.call('reset');near(h.state.objects[0].x,initial[0].x);near(h.state.objects[1].x,initial[1].x);
 const locked=mainHarness();locked.setObjects([makeFieldObject('block-wood','locked',{x:.8,z:0,editLocked:true})]);locked.state.objects[0].x=.1;const width=locked.state.field.width;assert.equal(locked.call('protectedFieldResize','width',1),true);locked.call('changeFieldSetting','width',1);near(locked.state.field.width,width);near(authoredObject(locked,'locked').x,.8);
});

check('legacy inspector colour and width handlers also preserve the authored arena',()=>{
 const h=movedFieldFixture(),initial=copy(h.call('projectData').objects);h.state.selected={kind:'object',id:'A'};
 h.call('settingChange',{dataset:{setting:'object-color'},type:'color',value:'#556677'});assert.equal(authoredObject(h,'A').color,'#556677');assert.deepEqual(documentPose(authoredObject(h,'A')),documentPose(initial[0]));assert.deepEqual(authoredObject(h,'B'),initial[1]);
 h.call('settingChange',{dataset:{setting:'field-width'},type:'number',value:'1'});near(authoredObject(h,'A').x,initial[0].x);near(authoredObject(h,'B').x,initial[1].x);noRuntimeFields(h.call('projectData').objects);
});

check('arm save uses authored angles and targets for running, pause, stop and reset without moving the live arm',()=>{
 for(const kind of ['articulated','parallel']){
  const h=mainHarness();h.setObjects([]);h.state.robot.manipulator=createManipulatorConfig(kind);h.call('normalizeRobot',h.state.robot);h.state.program.workspace=templateArmProgramV15(h.state.robot);
  h.call('play');const authored=copy(h.state.sim.armStartPose);h.state.sim.time=4;h.state.robot.manipulator.angles[0]=37;h.state.robot.manipulator.targets[0]=52;h.state.robot.manipulator.gripper=.2;h.state.robot.manipulator.targetGripper=.1;
  for(const action of [null,'pause','stop','reset']){
   if(action)h.call(action);const live=copy(h.state.robot.manipulator);h.call('saveProject');const saved=JSON.parse(h.storage.get('asa-robotics-studio-v17'));
   assert.deepEqual(saved.robot.manipulator,authored,kind+' '+action);assert.deepEqual(copy(h.state.robot.manipulator),live,'saving leaves actual arm untouched');
   const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.robot.manipulator),authored);
  }
 }
});

check('explicit manual arm controls update authored joints, gripper and speed without stale resume targets',()=>{
 const h=mainHarness();h.state.robot.manipulator=createManipulatorConfig('parallel');h.call('normalizeRobot',h.state.robot);h.state.program.workspace=templateArmProgramV15(h.state.robot);h.call('play');h.state.sim.time=2;h.state.robot.manipulator.angles[0]=35;h.call('pause');assert.ok(h.state.sim.armResumeTargets);
 assert.equal(h.call('editManipulatorControlV18','joint',0,48),true);assert.equal(h.call('editManipulatorControlV18','gripper',null,25),true);assert.equal(h.call('editManipulatorControlV18','speed',null,80),true);assert.equal(h.state.sim.armResumeTargets,undefined);
 const saved=h.call('projectData');near(saved.robot.manipulator.angles[0],48);near(saved.robot.manipulator.targets[0],48);near(saved.robot.manipulator.gripper,.25);near(saved.robot.manipulator.targetGripper,.25);near(saved.robot.manipulator.speed,80);
});

check('return-to-start persists and a repeated edited C++ run still executes the selected source',()=>{
 const h=mainHarness(),zone=makeFieldObject('zone-start','start',{x:.5,z:-.4,direction:.6});h.setObjects([zone]);h.state.field.width=2.4;h.state.field.robotEditLocked=false;h.state.program.mode='cpp';h.state.program.workspace=templateProgramV14('straight','simple',{speed:20});
 const text=generateProgramCodeV14({...h.state.program,workspace:templateProgramV14('straight','simple',{speed:43})},h.state.robot,'cpp');h.state.program.codeDrafts={'mobile:simple:cpp':{text,generatedFrom:'edited-test'}};
 h.call('play');near(h.call('programDriveStep',.01).left,.43);h.state.sim.x=.2;h.call('returnRobotToStartV18');h.call('saveProject');
 const reopened=mainHarness(Object.fromEntries(h.storage));resetSimulation(reopened.state,{preserveObjectPose:true});near(reopened.state.sim.x,.5);near(reopened.state.sim.z,-.4);near(reopened.state.sim.yaw,.6);
 reopened.call('play');near(reopened.call('programDriveStep',.01).left,.43);assert.equal(reopened.state.sim.programRuntime.sourceAuthority,'text');
});

check('actual compact robot panel places the two buttons together, dispatches return and protects only during a running program',()=>{
 const h=mainHarness(),zone=makeFieldObject('zone-start','start',{x:.5,z:-.4,direction:.6});h.setObjects([zone]);
 const dom=new JSDOM('<aside id="sidebar"></aside><main id="field"></main>',{pretendToBeVisual:true,url:'https://studio.invalid/'});
 const globals=['window','document','matchMedia','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'],previous=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));let ui;
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,matchMedia:()=>({matches:false}),IntersectionObserver:class{observe(){}disconnect(){}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 try{
  ui=createFieldUI({getState:()=>h.state,onRobotStart:()=>h.call('returnRobotToStartV18'),onRobotInspect:()=>h.calls.push('inspect')});ui.render(document.querySelector('#sidebar'),document.querySelector('#field'));ui.select({kind:'robot',id:'robot'});
  const footer=document.querySelector('.fu-detail-panel.is-robot footer'),buttons=footer.querySelectorAll('button');assert.deepEqual([...buttons].map(button=>button.textContent),['Сборка робота','На старт']);
  buttons[0].click();assert.ok(h.calls.includes('inspect'));buttons[1].click();near(h.state.sim.x,.5);near(h.state.sim.yaw,.6);
  h.state.field.robotEditLocked=true;h.state.sim.running=true;ui.refreshPanel();const locked=document.querySelector('[data-fu-action="robot-start"]');assert.equal(locked.disabled,true);const history=h.history.length;locked.click();assert.equal(h.history.length,history);h.call('pause');ui.refreshPanel();assert.equal(document.querySelector('[data-fu-action="robot-start"]').disabled,false);
 }finally{ui?.disposeViews();dom.window.close();for(const[key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
});


check('v19 new document has empty hats and a running-only lock; saved old programs are preserved',()=>{
 const h=mainHarness();assert.equal(h.state.field.robotEditLocked,true);assert.equal(h.state.program.pattern,'empty');assert.equal(h.state.program.workspace.setup.length,0);assert.equal(h.state.program.workspace.loop.length,0);
 h.call('play');const drive=h.call('programDriveStep',.01);near(drive.left,0);near(drive.right,0);
 h.call('pause');h.call('editRobotFieldPose',{x:.22,z:.33,yaw:.4});near(h.state.sim.x,.22);
 h.state.program.workspace=templateProgramV14('straight','simple',{speed:31});h.state.program.pattern='straight';h.call('saveProject');const raw=JSON.parse(h.storage.get('asa-robotics-studio-v17'));assert.equal(raw.version,19);
 const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.program.workspace),copy(normalizeProgramV14(h.state.program).workspace));near(reopened.state.field.start.x,.22);reopened.call('play');near(reopened.call('programDriveStep',.01).left,.31);
});

check('v19 live object property gesture creates one undo entry and one authored delta',()=>{
 const h=movedFieldFixture(),initial=copy(h.call('projectData').objects),before=h.state.objects[0].x,count=h.history.length;
 h.call('editStart',{kind:'object',id:'A'});h.call('editFieldObject','A',{x:before+.1},{record:false,refreshPanel:false});h.call('editFieldObject','A',{x:before+.2},{record:false,refreshPanel:false});
 assert.equal(h.history.length,count+1);near(authoredObject(h,'A').x,initial[0].x);
 h.call('editEnd',{kind:'object',id:'A'});near(authoredObject(h,'A').x,before+.2);assert.deepEqual(authoredObject(h,'B'),initial[1]);
 h.call('undo');near(authoredObject(h,'A').x,initial[0].x);h.call('redo');near(authoredObject(h,'A').x,before+.2);
});


check('v19 copied surface ink cannot create a dangling support after its platform is deleted',()=>{
 const h=mainHarness();h.setObjects([makeFieldObject('platform-30','support',{x:0,z:0})]);
 h.state.lines=[{id:'paint',points:[[-.1,0],[.1,0]],width:.02,color:'#222222',surface:{kind:'object',objectId:'support',anchor:{x:0,z:0,rotation:0}}}];
 h.state.selected={kind:'line',id:'paint'};h.call('copySelected');h.state.selected={kind:'object',id:'support'};h.call('deleteSelected');assert.equal(h.state.lines.length,0);
 const history=h.history.length;h.call('pasteSelection');assert.equal(h.history.length,history);assert.equal(h.state.lines.length,0);assert.match(h.messages.at(-1),/предмет.*удалён/);
 h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));assert.equal(reopened.state.objects.length,0);assert.equal(reopened.state.lines.length,0);assert.equal(reopened.state.program.pattern,'empty');
});

check('v19 authored shell thickness survives a manual inspector edit, save and reload',()=>{
 const h=mainHarness();h.setObjects([makeFieldObject('platform-30','shell',{x:0,z:0,material:'pvc'})]);h.call('editFieldObject','shell',{shellThickness:.004});near(authoredObject(h,'shell').shellThickness,.004);
 h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));near(reopened.state.objects[0].shellThickness,.004);
});

check('v20 installed arm sensors and authored pose survive reload and Reset before first Run',()=>{
 const h=mainHarness();h.call('loadKit','arm-parallel');
 h.state.robot.manipulator.sensors={distance:true,color:false,keyboard:true,pointer:true};
 h.state.sim.armStartPose.sensors=copy(h.state.robot.manipulator.sensors);
 h.call('editManipulatorControlV18','joint',1,32);h.call('saveProject');
 const reopened=mainHarness(Object.fromEntries(h.storage)),before=copy(reopened.state.robot.manipulator);
 assert.equal(reopened.state.sim.armStartPose,undefined);reopened.call('reset');
 assert.deepEqual(copy(reopened.state.robot.manipulator),before);assert.equal(reopened.state.sim.running,false);
 reopened.call('saveProject');const again=mainHarness(Object.fromEntries(reopened.storage));assert.deepEqual(copy(again.state.robot.manipulator.sensors),before.sensors);
});

check('v20 Space belongs to the keyboard sensor only while an eligible field view is active',()=>{
 const handler=source.split('\n').find(line=>line.startsWith("document.addEventListener('keydown',e=>"));assert.ok(handler);
 for(const tab of ['field','program','robot','electronics'])for(const active of [false,true]){
  const dom=new JSDOM('<body><div id="modal-root"></div></body>'),document=dom.window.document,errors=[];let plays=0;
  dom.window.addEventListener('error',event=>errors.push(event.error));
  try{
   vm.runInNewContext(handler,{document,studioSettingsV26:null,programSensorCapabilitiesV20,state:{tab,sim:{running:true},robot:{manipulator:{sensors:{keyboard:true}}}},views:[{inputs:{},active}],$:selector=>document.querySelector(selector),play:()=>plays++});
   const event=new dom.window.KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true,cancelable:true});document.body.dispatchEvent(event);
   assert.deepEqual(errors,[],'actual global handler has every production dependency');
   assert.equal(plays,active&&['field','program'].includes(tab)?0:1,tab+' active='+active);
  }finally{dom.window.close();}
 }
});

check('v19 arm task selection preserves the entire previous family program before applying preset settings',()=>{
 for(const field of ['arm-articulated-sort','arm-parallel-draw']){
  const h=mainHarness();h.state.program=normalizeProgramV14({...h.state.program,control:'simple',mode:'python',speed:73,pattern:'line',workspace:templateProgramV14('straight','simple',{speed:37}),codeDrafts:{'mobile:simple:python':{text:'from asa_robot import *\n\ndef setup():\n    motors.set(\"all\", \"forward\", 37)\n\ndef loop():\n    pass\n',generatedFrom:'edited-test'}}});
  const prior=copy(h.state.program);h.call('loadFieldPreset',field,{confirmed:true,intent:'lesson'});assert.deepEqual(copy(h.state.robotProgramBank.mobile),prior);
  h.call('loadKit','user');assert.deepEqual(copy(h.state.program),prior);h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.program),prior);
 }
});

check('QUICK-A fresh field is empty, longitudinal and starts 100 mm behind the measured robot envelope',()=>{
 const h=mainHarness(),s=h.state;assert.equal(s.field.width,1.2);assert.equal(s.field.depth,2.4);
 assert.equal(s.field.gridStep,.3);assert.equal(s.field.tileSize,.3);assert.equal(s.field.surface,'white');
 assert.equal(s.objects.length,0);assert.equal(s.lines.length,0);assert.equal(s.field.image,undefined);
 assert.equal(s.program.workspace.setup.length,0);assert.equal(s.program.workspace.loop.length,0);
 assert.equal(s.program.textStartMode,'blank');assert.deepEqual(copy(s.program.codeDrafts),{});assert.equal(s.program.cppCustom,null);
 assert.equal(s.robot.driveReady,true);assert.equal(s.sim.running,false);
 resetSimulation(s,{preserveObjectPose:true});const start=copy(s.field.start);
 near(s.sim.x,0);near(s.sim.yaw,0);near(s.sim.z,start.z);
 const envelope=MAIN_DEPENDENCIES_V17.getRobotCollisionEnvelope(s.robot);near(s.field.depth/2-(s.sim.z+envelope.max.z),.1);
 s.sim.running=true;for(let i=0;i<20;i++)stepSimulation(s,.01,{programStep:dt=>h.call('programDriveStep',dt)});near(s.sim.x,start.x);near(s.sim.z,start.z);
 s.program.workspace=templateProgramV14('straight','simple',{speed:25});resetProgramV14(s);s.sim.running=true;
 for(let i=0;i<100;i++)stepSimulation(s,.01,{programStep:dt=>h.call('programDriveStep',dt)});assert.ok(s.sim.z<start.z-.01);assert.ok(Math.abs(s.sim.x-start.x)<.015);
 h.call('reset');near(s.sim.x,start.x);near(s.sim.z,start.z);
 h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));assert.deepEqual(copy(reopened.state.field.start),start);assert.equal(reopened.state.objects.length,0);
});

check('QUICK-A importing a historical 5 by 5 metre project preserves authored scene and programs after save and reopen',()=>{
 const seed=mainHarness(),legacy=copy(seed.call('projectData'));
 legacy.version=18;legacy.name='Сохранённый проект 5 × 5';
 legacy.field={...legacy.field,width:5,depth:5,preset:'custom',gridStep:.5,start:{x:-1.4,z:1.7,yaw:.6}};delete legacy.field.gridAlignment;
 legacy.objects=[makeFieldObject('ball-tennis','legacy-ball',{x:1.8,z:-1.6}),makeFieldObject('zone-checkpoint','legacy-zone',{x:-1.2,z:.8,width:.45,depth:.36})];
 legacy.lines=[{id:'legacy-line',points:[[-1.8,-1.3],[1.7,-1.3]],width:.025,color:'#252d3d'}];
 legacy.program=copy(normalizeProgramV14({...legacy.program,mode:'python',codeDrafts:{'mobile:simple:python':{text:'# Старый проект\nfrom asa_robot import *\n\ndef setup():\n    motors.stop()\n\ndef loop():\n    pass\n',generatedFrom:''}}}));
 legacy.circuit.sensorConnected=false;
 const imported=seed.call('validateProject',legacy);assert.equal(imported.field.width,5);assert.equal(imported.field.depth,5);assert.equal(imported.field.gridAlignment,undefined);
 const opened=mainHarness({'asa-robotics-studio-v17':JSON.stringify(legacy)});opened.call('saveProject');
 const reopened=mainHarness(Object.fromEntries(opened.storage)),saved=copy(reopened.call('projectData'));
 assert.equal(saved.field.width,5);assert.equal(saved.field.depth,5);assert.equal(saved.field.gridStep,.5);assert.deepEqual(saved.field.start,legacy.field.start);
 assert.deepEqual(saved.objects,copy(imported.objects));assert.deepEqual(saved.lines,copy(imported.lines));assert.deepEqual(saved.program,legacy.program);assert.equal(saved.circuit.sensorConnected,false);
});

check('QUICK-A edge-aligned grid renders exactly four by eight cells and custom step is independent of objects',async()=>{
 const THREE=await import('three'),sceneSource=readFileSync('src/scene.js','utf8'),start=sceneSource.indexOf('function rectangleGrid('),end=sceneSource.indexOf('\nfunction simplifyPoints(',start);
 const rectangleGrid=vm.runInNewContext('('+sceneSource.slice(start,end)+')',{THREE}),grid=rectangleGrid(1.2,2.4,.3,undefined,undefined,true);
 const positions=grid.geometry.getAttribute('position');assert.equal(positions.count,20);
 const xs=[],zs=[];for(let i=0;i<positions.count;i+=2){if(positions.getX(i)===positions.getX(i+1))xs.push(positions.getX(i));else zs.push(positions.getZ(i));}
 assert.equal(xs.length,3);assert.equal(zs.length,7);assert.ok(xs.every((v,i)=>Math.abs(v-(-.6+(i+1)*.3))<1e-6));assert.ok(zs.every((v,i)=>Math.abs(v-(-1.2+(i+1)*.3))<1e-6));
 grid.geometry.dispose();grid.material.dispose();
 const h=mainHarness(),ball=makeFieldObject('ball-pool-50','ball',{x:.2,z:.1});h.setObjects([ball]);const before=copy(h.state.objects),field=copy(h.state.field);
 h.call('changeFieldSetting','gridStepCm',17);near(h.state.field.gridStep,.17);near(h.state.field.tileSize,.3);near(h.state.field.width,field.width);near(h.state.field.depth,field.depth);assert.deepEqual(copy(h.state.objects),before);
 h.call('changeFieldSetting','grid',false);assert.equal(h.state.view.grid,false);assert.equal(h.state.field.snapEnabled,true);assert.deepEqual(copy(h.state.objects),before);
 h.call('changeFieldSetting','snapEnabled',false);assert.equal(h.state.field.snapEnabled,false);assert.deepEqual(copy(h.state.objects),before);
 const doc=createFieldDocument(copy(h.state));assert.equal(doc.field.gridAlignment,'edge');near(parseFieldDocument(JSON.stringify(doc)).field.gridStep,.17);
 h.call('saveProject');const reopened=mainHarness(Object.fromEntries(h.storage));near(reopened.state.field.gridStep,.17);assert.equal(reopened.state.field.gridAlignment,'edge');
 h.call('changeFieldSetting','gridStepCm',1);near(h.state.field.gridStep,.05);h.call('changeFieldSetting','gridStepCm',999);near(h.state.field.gridStep,1);
});

check('QUICK-B gallery presets preserve authored robot, wiring, independent graphs and language drafts, including Undo and reload',()=>{
 for(const kit of ['user','arm-parallel']){
  const h=mainHarness();h.call('loadKit',kit);
  const family=kit==='user'?'mobile':'arm-parallel';
  const simple=templateProgramV14('straight','simple',{speed:27}),arduino=templateProgramV14('straight','arduino',{speed:43});
  const codeDrafts={};for(const control of ['simple','arduino'])for(const mode of ['cpp','python'])codeDrafts[family+':'+control+':'+mode]={text:'// authored '+control+' '+mode,generatedFrom:''};
  h.state.program=normalizeProgramV14({...h.state.program,mode:'cpp',control:'arduino',workspace:arduino,workspaces:{simple,arduino},codeDrafts,cppCustom:'// retained legacy source',pattern:'empty'});
  h.state.robot.parts.sensor=null;h.state.circuit.sensorConnected=false;h.state.circuit.lineSensorConnected=false;h.state.circuit.motorLeft=false;
  h.state.robot.color='#658391';h.state.robotProgramBank={...h.state.robotProgramBank,[kit==='user'?'arm-parallel':'mobile']:normalizeProgramV14({mode:'python',control:'simple',workspace:simple})};
  const authored=()=>{const {robot,circuit,program,robotProgramBank}=h.call('projectData');return copy({robot,circuit,program,robotProgramBank});};
  const before=authored(),original=copy(h.call('projectData'));
  for(const name of ['ramp','lesson-distance','campus-v24','arm-articulated-sort','campus-arm-parallel-v24','pusher','empty']){
   assert.equal(h.call('loadFieldPreset',name,{confirmed:true}),true,name);
   assert.deepEqual(authored(),before,name+' must preserve all non-field authoring');
   assert.equal(h.state.field.preset,name);assert.equal(h.state.sim.running,false);
   if(name==='campus-v24'){near(h.state.field.width,10);near(h.state.field.depth,10);}
   if(name==='lesson-distance'&&kit==='user')assert.match(h.messages.at(-1),/датчики/);
   if(name==='arm-articulated-sort')assert.match(h.messages.at(-1),/совместимый манипулятор/);
  }
  for(let i=0;i<7;i++)h.call('undo');
  assert.deepEqual(copy(h.call('projectData')),original);
  h.call('loadFieldPreset','campus-v24',{confirmed:true});h.call('saveProject');
  const reopened=mainHarness(Object.fromEntries(h.storage)),saved=copy(reopened.call('projectData'));
  assert.deepEqual(saved.program,before.program);assert.deepEqual(saved.robotProgramBank,before.robotProgramBank);assert.deepEqual(saved.circuit,before.circuit);assert.equal(saved.field.preset,'campus-v24');
 }
});

check('QUICK-B visible gallery actions load every old arm family and legacy lesson without changing ordinary field selection',async()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://studio.test',pretendToBeVisual:true});
 const keys=['document','localStorage','requestAnimationFrame'],previous=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.defineProperties(globalThis,{document:{configurable:true,value:dom.window.document},localStorage:{configurable:true,value:dom.window.localStorage},requestAnimationFrame:{configurable:true,value:fn=>{fn();return 1;}}});
 let manager;
 try{
  for(const id of [...FIELD_PRESETS.filter(p=>p.id.startsWith('arm-')).map(p=>p.id),'lab','pusher','lesson-distance','ramp','line']){
   const h=mainHarness();h.state.program.mode='python';h.state.program.codeDrafts={'mobile:simple:python':{text:'# Сохранить мой код\n',generatedFrom:''}};
   manager=createFieldWorkspaceManager({getState:()=>h.state,getAuthoringObjects:()=>h.baseline,onChanged(){},notify:message=>h.messages.push(message),onApplyPreset:(name,options)=>{const result=h.call('loadFieldPreset',name,options);manager.didLoadPreset(name);return result;}});
   manager.initialize();manager.openGallery('presets');
   assert.equal(document.querySelectorAll('[data-fm-preset]').length,37);assert.equal(document.querySelectorAll('[data-fm-lesson]').length,36);assert.equal(document.querySelector('[data-fm-lesson="empty"]'),null);
   const prior=copy(h.state.program),robot=copy(h.call('compactRobot',h.state.robot)),circuit=copy(h.state.circuit);
   document.querySelector('[data-fm-preset="'+id+'"]').click();await new Promise(setImmediate);
   if(document.querySelector('[data-fm-action="discard"]')){document.querySelector('[data-fm-action="cancel"]').click();await new Promise(setImmediate);assert.deepEqual(copy(h.state.program),prior);manager.openGallery('presets');document.querySelector('[data-fm-preset="'+id+'"]').click();await new Promise(setImmediate);document.querySelector('[data-fm-action="discard"]').click();await new Promise(setImmediate);}
   assert.equal(h.state.field.preset,id,JSON.stringify({messages:h.messages,dialog:document.querySelector('.fm-dialog')?.textContent}));assert.deepEqual(copy(h.state.program),prior,id+' field-only program');assert.deepEqual(copy(h.call('compactRobot',h.state.robot)),robot,id+' field-only robot');assert.deepEqual(copy(h.state.circuit),circuit);
   manager.openGallery('presets');const button=document.querySelector('[data-fm-lesson="'+id+'"]');assert.match(button.textContent,/Загрузить задание целиком/);button.click();await new Promise(setImmediate);
   if(document.querySelector('[data-fm-action="discard"]')){document.querySelector('[data-fm-action="discard"]').click();await new Promise(setImmediate);}
   assert.equal(h.state.field.preset,id);assert.equal(h.state.program.mode,'blocks');assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.paused,false);assert.ok(h.state.program.workspace);
   if(id.startsWith('arm-')){const expected=MAIN_DEPENDENCIES_V17.manipulatorFieldDescriptorV21(id);assert.equal(h.state.robot.manipulator.kind,expected.kind);assert.equal(h.state.robot.manipulator.profile,expected.profile);assert.deepEqual(copy(h.state.robotProgramBank.mobile),prior);}
   if(id==='lab'){assert.equal(h.state.robot.lineSensorCount,2);assert.equal(h.state.program.control,'simple');}
   if(id==='pusher'){assert.equal(h.state.robot.servoLevel,'upper');assert.ok(h.state.objects.some(o=>o.type==='cup'));}
   manager.dispose();manager=null;
  }
 }finally{manager?.dispose();dom.window.close();for(const key of keys){const descriptor=previous.get(key);if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});
