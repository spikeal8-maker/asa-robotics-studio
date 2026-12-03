import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15} from '../src/program-runtime-v14.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties,getRobotPusherPose} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts,getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {SERVO_RANGE,readAssemblySettings,migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {makeFieldObject,normalizeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,rotateFieldObjectQuarter,getFieldObjectExtents} from '../src/field-properties-v10.js';
import {normalizeFieldMark,translatedFieldMark} from '../src/field-annotations-v11.js';
import {placeFieldObject,resetSimulation,invalidateSimulation,stepSimulation,placeRobotOnSurface} from '../src/physics.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';

// Production declarations/handlers execute unchanged. Only DOM/render creation,
// local storage and notifications are boundary doubles; geometry and simulation
// are the actual modules used by the HTML application.
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
function actualFunction(name){
 const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'Actual handler '+name);
 let end=source.indexOf('\n',start);while(end>=0){const candidate=source.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}end=source.indexOf('\n',end+1);}throw Error('Cannot parse '+name);
}
const declarations=source.slice(source.indexOf('const clone='),source.indexOf('function button('));
const observerDeclaration=source.split('\n').find(line=>line.startsWith('let observerKindsV21='));
assert.ok(observerDeclaration,'Actual observer-view signature declaration exists');
const restoreSaved=source.split('\n').find(line=>line.startsWith('try{const raw=localStorage.getItem(STORE)'));
const names=['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','editStart','editEnd','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo','redo','markDirty','saveProject','validateProject','editFieldObject','quarterTurnFieldObject','copySelected','pasteSelection','duplicateSelected','deleteSelected','addTextMark','editLineMark','play','programDriveStep','commands','applyFieldDocument','prepareTaskProgramV25','prepareMobileTaskRobotV25','applyPreparedTaskV25','loadProgramTaskV25','loadCampusLessonV24','loadFieldPreset','setServoAngle','setTab','disposeViews','makeView','previewCard','servoControlHTML','renderWorkspace','refreshViews','ensureObserverViews','syncViewVisibility','togglePanels','button'];
const handlers=names.map(actualFunction).join('\n');

function fakeElement(id){
 const classes=new Set(),style=new Map();return {id,dataset:{},querySelector:()=>null,ownerDocument:{querySelectorAll:()=>[]},isConnected:true,innerHTML:'',className:'',style:{setProperty:(k,v)=>style.set(k,v),removeProperty:k=>style.delete(k)},classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k),toggle:(k,value)=>{const v=value??!classes.has(k);v?classes.add(k):classes.delete(k);return v;}},setAttribute(){},insertAdjacentHTML(){},focus(){},select(){},scrollTo(){},closest(){return null;}};
}
function harness(saved={},mobile=false){
 const calls=[],messages=[],storage=new Map(Object.entries(saved)),elements=new Map(),apiRecords=[],media={matches:mobile},document={hidden:false,body:{dataset:{}}};
 const workspace=fakeElement('workspace');elements.set('#workspace',workspace);
 Object.defineProperty(workspace,'innerHTML',{set(html){
  for(const [key,element]of elements)if(key!=='#workspace'){element.isConnected=false;elements.delete(key);}
  for(const match of html.matchAll(/id="preview-(\d+)"/g)){const host=fakeElement('preview-'+match[1]),card=fakeElement('card-'+match[1]);host.closest=selector=>selector==='.preview-card'?card:null;elements.set('#'+host.id,host);}
  for(const id of ['main-host','inspector'])elements.set('#'+id,fakeElement(id));elements.set('.main-panel',fakeElement('main-panel'));this._markup=html;
 },get(){return this._markup||'';}});
 const $=selector=>elements.get(selector)||null;
 const createApi=(container,options,kind)=>{const record={container,options,kind,events:[],disposed:false};const api={setTool:value=>record.events.push(['tool',value]),setCamera:(projection,fit)=>record.events.push(['camera',projection,fit]),setActive:value=>record.events.push(['active',value]),resize:()=>record.events.push(['resize']),setState:value=>record.events.push(['state',value.tab]),dispose:()=>{record.disposed=true;record.events.push(['dispose']);},fit:()=>record.events.push(['fit'])};record.api=api;apiRecords.push(record);return api;};
 const boundaryNames=['renderToolbar','renderInspector','updateMetrics','updateHistory','updateSaveStatus','updateSelectionChip','addViewportChrome','addCircuitChrome','bindResizers','setRobotTool','select','handlePartMove','mergePatch','addObject'];
 const context=vm.createContext({...MAIN_DEPENDENCIES_V17,createProgramObserverV29:host=>createApi(host,{mini:true},'program'),normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,placeRobotOnSurface,normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15,applyCourseWidth,
  ...Object.fromEntries(boundaryNames.map(name=>[name,()=>calls.push(name)])),structuredClone,Blob,document,$,$$:()=>[],icon:()=>'',
  console:{info:(...args)=>messages.push(args.join(' ')),error:(...args)=>messages.push(args.join(' '))},
  SLOT_LABELS,defaultRobotParts,kitParts,getComponent,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getRobotPusherPose,getStandardCompatibilityIssues,validateCustomParts,getCustomComponent,customGeometryWarnings,SERVO_RANGE,readAssemblySettings,migrateStarterLayoutV8,
  makeFieldObject,normalizeFieldObject,createFieldPresetV9,applyFieldPropertyPatch,rotateFieldObjectQuarter,getFieldObjectExtents,normalizeFieldMark,translatedFieldMark,createPusherExperiment,
  invalidateSimulation:state=>{calls.push('invalidate');return invalidateSimulation(state);},toast:message=>messages.push(message),
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  window:{matchMedia:()=>media,Robotics3D:{placeFieldObject:(...args)=>{calls.push(['place',args[4]]);return placeFieldObject(...args);},resetSimulation:(...args)=>resetSimulation(...args),createView:(host,options)=>createApi(host,options,options.kind)},RoboticsEditors:{createCircuit:(host,options)=>createApi(host,options,'electronics'),createProgram:(host,options)=>createApi(host,options,'program')}},
  mockFieldUI:{refreshPanel:()=>calls.push('panel'),select:selection=>calls.push(['select',selection]),close:()=>calls.push('close'),disposeViews:()=>calls.push('disposeFieldCards'),setActive:active=>calls.push(['catalogActive',active])},
  mockConstructorUI:{disposeViews:()=>calls.push('disposeConstructorCards')},mockMainView:{fit:()=>calls.push('fit'),resize:()=>calls.push('mainResize')},
 });
 vm.runInContext(handlers+'\n'+declarations+'\n'+observerDeclaration+'\n'+restoreSaved+'\nmainView=mockMainView;fieldUI=mockFieldUI;constructorUI=mockConstructorUI;',context,{filename:'actual-main-v11-handlers.js'});
 const run=text=>vm.runInContext(text,context);
 return {calls,messages,storage,elements,apiRecords,media,document,run,context,get state(){return run('state');},get history(){return run('history');},get views(){return run('views');},call:(name,...args)=>context[name](...args),setObjects(objects){context.fixtureObjects=structuredClone(objects);run('state.objects=fixtureObjects;state.lines=state.lines.filter(mark=>mark.surface?.kind!=="object"||state.objects.some(object=>object.id===mark.surface.objectId));baselineObjects=clone(state.objects);state.selected=null;');}};
}
const checks=[],failures=[],measurements={};
const copy=value=>structuredClone(value),near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const count=(record,event)=>record.events.filter(e=>e[0]===event).length;
async function check(name,fn){try{await fn();checks.push(name);}catch(error){failures.push({name,message:error.message,stack:error.stack});}}

await check('Copy snapshots without changing the field; Paste creates independent unlocked copies and undo entries',()=>{
 const h=harness(),original={...rotateFieldObjectQuarter(makeFieldObject('book-ozhegov','source',{x:-.4,z:-.4,locked:true}),'x'),editLocked:true};h.setObjects([original]);h.state.selected={kind:'object',id:'source'};h.call('play');h.call('copySelected');
 assert.equal(h.state.objects.length,1);assert.equal(h.history.length,0);assert.equal(h.state.sim.running,true);assert.equal(h.run('fieldClipboard.copies'),0);
 h.state.objects[0].x=.7;h.state.objects[0].mass=4;h.call('pasteSelection');const first=h.state.objects[1];
 near(first.x,original.x+.15);near(first.z,original.z+.15);near(first.mass,original.mass);assert.equal(first.editLocked,false);assert.equal(first.locked,true);assert.deepEqual(copy(first.quaternion),original.quaternion);assert.notEqual(first.id,'source');assert.equal(h.state.sim.running,false);assert.equal(h.history.length,1);
 h.call('pasteSelection');const second=h.state.objects[2];near(second.x,original.x+.3);assert.notEqual(second.id,first.id);assert.equal(h.history.length,2);
 h.call('undo');assert.equal(h.state.objects.length,2);h.call('redo');assert.equal(h.state.objects.length,3);measurements.clipboard={firstX:first.x,secondX:second.x};
});
await check('Duplicate uses the current selection immediately and does not replace the copied snapshot',()=>{
 const h=harness();h.setObjects([makeFieldObject('block-wood','copied',{x:-.6,z:-.6}),makeFieldObject('book-a5','selected',{x:.1,z:.1})]);h.state.selected={kind:'object',id:'copied'};h.call('copySelected');h.state.selected={kind:'object',id:'selected'};h.call('duplicateSelected');
 assert.equal(h.state.objects.length,3);assert.equal(h.state.objects[2].variantId,'book-a5');assert.equal(h.run('fieldClipboard.value.id'),'copied');assert.equal(h.run('fieldClipboard.copies'),0);assert.equal(h.history.length,1);
 h.call('pasteSelection');assert.equal(h.state.objects[3].variantId,'block-wood');near(h.state.objects[3].x,-.45);
});
await check('clipboard insertion translates a whole stroke without distorting it at a field boundary',()=>{
 const h=harness();Object.assign(h.state.field,{width:2.4,depth:2.4});h.state.lines=[{id:'stroke',points:[[.9,.5],[1.1,.6],[1.15,.7]],width:.025,color:'#345ab4'}];h.state.selected={kind:'line',id:'stroke'};h.call('copySelected');h.call('pasteSelection');
 const a=h.state.lines[0],b=h.state.lines[1],dx=b.points[0][0]-a.points[0][0],dz=b.points[0][1]-a.points[0][1];near(dx,.05);near(dz,.15);for(let i=0;i<a.points.length;i++){near(b.points[i][0]-a.points[i][0],dx);near(b.points[i][1]-a.points[i][1],dz);}assert.notEqual(a.id,b.id);assert.equal(b.width,a.width);assert.equal(b.color,a.color);
 h.call('pasteSelection');assert.ok(h.state.lines[2].points.every(p=>Math.abs(p[0])<=1.2+1e-9&&Math.abs(p[1])<=1.2+1e-9));
});
await check('text and strokes retain independent editable properties through save, JSON validation and reopen',()=>{
 const h=harness();h.state.lines=[];h.call('addTextMark');const id=h.state.selected.id;assert.equal(h.history.length,1);h.call('editLineMark',id,'text','  Старт → финиш  ');h.call('editLineMark',id,'fontSize',12);h.call('editLineMark',id,'textRotation',90);h.call('editLineMark',id,'lineColor','#28a47b');
 h.state.lines.push({id:'stroke',points:[[-.4,.2],[.1,.4],[.4,.3]],width:.025,color:'#252d3d'});h.call('saveProject');const restored=harness(Object.fromEntries(h.storage));assert.equal(restored.state.tab,'field');assert.equal(restored.state.lines.length,2);const text=restored.state.lines.find(mark=>mark.text),stroke=restored.state.lines.find(mark=>mark.points);
 assert.equal(text.text,'Старт → финиш');near(text.fontSize,.12);near(text.rotation,Math.PI/2);assert.equal(text.color,'#28a47b');assert.equal('points'in text,false);assert.deepEqual(copy(stroke.points),[[-.4,.2],[.1,.4],[.4,.3]]);near(stroke.width,.025);
 const parsed=JSON.parse(JSON.stringify(h.call('projectData')));parsed.lines.push({id:'unsafe',text:'\u0000 ',fontSize:Infinity},{id:'broken',points:[[1,'bad']]});assert.equal(h.call('validateProject',parsed).lines.length,2);
});
await check('text editing clamps readable sizes and rejects invalid colour or unknown property without history pollution',()=>{
 const h=harness();h.state.lines=[];h.call('addTextMark');const id=h.state.selected.id;h.call('editLineMark',id,'fontSize',200);near(h.state.lines[0].fontSize,.3);h.call('editLineMark',id,'fontSize',0);near(h.state.lines[0].fontSize,.02);h.call('editLineMark',id,'text','');assert.equal(h.state.lines[0].text,'Подпись');h.call('editLineMark',id,'text','Я'.repeat(100));assert.equal(h.state.lines[0].text.length,80);
 const count=h.history.length,before=copy(h.state.lines[0]);h.call('editLineMark',id,'lineColor','red');h.call('editLineMark',id,'not-a-property',1);assert.equal(h.history.length,count);assert.deepEqual(copy(h.state.lines[0]),before);
});
await check('Run preserves disabled power, motors and sensors across Stop/Run',()=>{
 const h=harness();h.setObjects([]);Object.assign(h.state.circuit,{powered:false,motorLeft:false,motorRight:true,sensorConnected:false,lineSensorConnected:false});Object.assign(h.state.robot,{powerSwitchOn:false,accessoryPowerOn:false});
 h.state.program=normalizeProgramV14({...h.state.program,pattern:'straight',speed:30,workspace:MAIN_DEPENDENCIES_V17.templateProgramV19('straight','simple',{speed:30})});resetSimulation(h.state);const circuit=copy(h.state.circuit);h.call('play');
 assert.equal(h.state.sim.running,true);assert.deepEqual(copy(h.state.circuit),circuit);assert.equal(h.state.robot.powerSwitchOn,false);assert.equal(h.state.robot.accessoryPowerOn,false);const commands=h.call('commands');assert.equal(commands.powered,false);assert.equal(commands.motorLeft,false);assert.equal(commands.motorRight,true);assert.equal(commands.sensorConnected,false);assert.equal(commands.lineSensorConnected,false);
 for(let i=0;i<30;i++)stepSimulation(h.state,1/120,commands);near(h.state.sim.left,0);near(h.state.sim.right,0);h.call('play');assert.equal(h.state.sim.running,false);h.call('play');assert.equal(h.state.sim.running,true);assert.deepEqual(copy(h.state.circuit),circuit);assert.equal(h.state.robot.powerSwitchOn,false);assert.equal(h.state.robot.accessoryPowerOn,false);
});
await check('Run preserves a disconnected line sensor and still rejects a robot missing its battery',()=>{
 const h=harness();h.state.program.pattern='line';h.state.circuit.lineSensorConnected=false;h.state.circuit.powered=false;h.call('play');assert.equal(h.state.sim.running,true);assert.equal(h.state.circuit.lineSensorConnected,false);assert.equal(h.state.circuit.powered,false);
 h.call('stop');h.state.program.pattern='straight';h.state.robot.parts.battery=null;h.call('play');assert.equal(h.state.sim.running,false);assert.equal(h.state.circuit.powered,false);assert.ok(h.messages.at(-1).includes('Сборка'));
});
await check('the actual sidebar size handler preserves adjacent ramp bottoms and lets a moved object return to the floor',()=>{
 const h=harness();h.setObjects([makeFieldObject('platform-30','platform',{locked:true}),makeFieldObject('ramp-30','ramp',{locked:true,z:.3})]);h.call('editFieldObject','ramp',{height:.1});let ramp=h.state.objects[1];near(ramp.y,0);near(ramp.z,.3);near(ramp.height,.1);assert.equal(h.calls.find(c=>Array.isArray(c)&&c[0]==='place')[1].preserveBottom,true);
 h.call('editFieldObject','ramp',{z:0});ramp=h.state.objects[1];near(ramp.y,.03);h.call('editFieldObject','ramp',{height:.2});near(h.state.objects[1].y,.03);h.call('editFieldObject','ramp',{x:.8});near(h.state.objects[1].y,0);
});
await check('hidden observation views suspend and recreate correctly while main-view cameras survive tab and preset changes',()=>{
 const h=harness();h.run("fieldCamera='top';robotCamera='front';");h.call('renderWorkspace');assert.equal(h.views.length,3);const initial=h.apiRecords.slice(),mini=initial.filter(v=>v.options.mini),main=initial.find(v=>!v.options.mini);assert.equal(mini.length,2);assert.deepEqual(main.events.find(event=>event[0]==='camera'),['camera','top',undefined]);assert.ok(mini.every(v=>count(v,'camera')===0));h.call('togglePanels','observer');const before=mini.map(v=>count(v,'state')),mainBefore=count(main,'state');h.call('refreshViews');mini.forEach((v,i)=>assert.equal(count(v,'state'),before[i]));assert.equal(count(main,'state'),mainBefore+1);assert.ok(h.views.filter(v=>v.mini).every(v=>v.active===false));
 h.call('setTab','robot');assert.equal(h.state.tab,'robot');assert.equal(h.views.length,1);assert.equal(h.views[0].kind,'robot');assert.ok(initial.every(v=>v.disposed));const robotView=h.apiRecords.find(v=>!v.disposed);assert.deepEqual(robotView.events.find(event=>event[0]==='camera'),['camera','front',undefined]);
 h.call('togglePanels','observer');assert.equal(h.views.length,3);const recreated=h.apiRecords.filter(v=>!v.disposed&&v.options.mini);assert.deepEqual(recreated.map(v=>v.kind),['field','electronics']);assert.ok(recreated.every(v=>count(v,'resize')>0&&count(v,'state')>0));assert.ok(h.views.every(v=>v.active===true));
 const total=h.apiRecords.length;h.call('ensureObserverViews');assert.equal(h.apiRecords.length,total);h.call('setTab','field');h.call('loadFieldPreset','empty');const current=()=>h.apiRecords.find(v=>!v.disposed&&!v.options.mini);assert.deepEqual(current().events.filter(event=>event[0]==='camera').at(-1),['camera','top',true]);assert.equal(count(current(),'fit'),0);assert.equal(h.run('fieldCamera'),'top');
 h.run("fieldCamera='follow';");h.call('loadFieldPreset','lab');assert.deepEqual(current().events.filter(event=>event[0]==='camera').at(-1),['camera','follow',false]);assert.equal(h.run('fieldCamera'),'follow');measurements.viewLifecycle={disposed:initial.length,recreated:recreated.length,preservedCameras:['top','front','follow']};
});
await check('collapsed previews, phone layout and hidden browser documents suspend only the relevant rendering work',()=>{
 const h=harness();h.call('renderWorkspace');const card=h.elements.get('#preview-0').closest('.preview-card');card.classList.add('collapsed');h.call('syncViewVisibility');const collapsed=h.views.find(v=>v.container.id==='preview-0');assert.equal(collapsed.active,false);assert.equal(h.views.find(v=>v.container.id==='preview-1').active,true);
 h.document.hidden=true;h.call('syncViewVisibility');assert.ok(h.views.every(v=>v.active===false));const counts=h.apiRecords.map(v=>count(v,'state'));h.call('refreshViews');h.apiRecords.forEach((v,i)=>assert.equal(count(v,'state'),counts[i]));h.document.hidden=false;h.call('syncViewVisibility');assert.equal(collapsed.active,false);assert.equal(h.views.find(v=>!v.mini).active,true);
 h.media.matches=true;h.call('renderWorkspace');assert.equal(h.views.length,1);assert.equal(h.views[0].mini,false);h.call('ensureObserverViews');assert.equal(h.views.length,1);h.media.matches=false;h.call('ensureObserverViews');h.call('syncViewVisibility');assert.equal(h.views.length,3);assert.ok(h.views.every(v=>v.active));
});
await check('the pusher preset installs the upper servo layout and a real cup while retaining an undoable previous robot',()=>{
 const h=harness();h.state.robot.servoLevel='lower';h.state.robot.placements={servo:{x:.01,z:.02,y:0,deck:'base',rotation:0}};h.call('loadFieldPreset','pusher',{intent:'lesson'});assert.equal(h.state.robot.servoLevel,'upper');assert.equal(h.state.robot.placements.servo,undefined);assert.equal(h.state.program.speed,0);assert.equal(h.state.sim.running,false);assert.equal(h.state.sim.servoAngle,0);const cup=h.state.objects.find(o=>o.type==='cup'),ball=h.state.objects.find(o=>o.type==='ball');assert.ok(cup&&ball);near(cup.height,.055);near(ball.y,.052,.001);assert.equal(cup.locked,true);assert.equal(h.history.length,1);h.call('setServoAngle',110);near(h.state.robot.servoAngle,110);h.call('undo');assert.equal(h.state.robot.servoLevel,'lower');assert.ok(h.state.robot.placements.servo);
});
await check('Paste and Duplicate respect the same field object and marking limits before changing history',()=>{
 const h=harness();h.setObjects(Array.from({length:100},(_,i)=>makeFieldObject('block-wood','block-'+i,{x:-.7,z:-.7})));h.state.selected={kind:'object',id:'block-0'};h.call('copySelected');h.call('pasteSelection');h.call('duplicateSelected');assert.equal(h.state.objects.length,100);assert.equal(h.history.length,0);
 h.state.lines=Array.from({length:120},(_,i)=>({id:'text-'+i,text:'Метка',x:0,z:0,fontSize:.08,color:'#252d3d',rotation:0}));h.state.selected={kind:'line',id:'text-0'};h.call('copySelected');h.call('pasteSelection');h.call('duplicateSelected');h.call('addTextMark');assert.equal(h.state.lines.length,120);assert.equal(h.history.length,0);
});

const tracked=['qa/main-dependencies-v17.mjs','src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/manipulator-v15.js','src/program-runtime-v14.js','src/main.js','src/field-ui-v9.js','src/field-v11.css','src/field-annotations-v11.js','src/field-catalog-v9.js','src/field-properties-v10.js','src/field-runtime-v9.js','src/physics.js','src/pusher-experiment-v6.js','qa/editor-v11.test.mjs'];
const report={revision:11,suite:'editor',passed:checks.length,failed:failures.length,checks,failures,measurements,scope:'Actual main.js handlers and view-lifecycle orchestration in a VM with DOM/renderer boundary doubles; production normalizers, geometry and physics execute. No browser rendering or hardware certification.',sourceSha256:Object.fromEntries(tracked.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
writeFileSync(new URL('../assets/validation/editor-v11.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({suite:report.suite,passed:report.passed,failed:report.failed,checks,failures,measurements},null,2));if(failures.length)process.exitCode=1;
