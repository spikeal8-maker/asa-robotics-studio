import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createView} from '../src/scene.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {previewCameraV26,normalizePreviewCamerasV26} from '../src/field-camera-v17.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {resolveRobotStartV18} from '../src/field-start-v18.js';

const files=['src/main.js','src/scene.js','src/field-camera-v17.js','src/physics.js','src/field-start-v18.js','qa/main-dependencies-v17.mjs','qa/preview-camera-v26.test.mjs'];
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const sourceSha256=Object.fromEntries(files.map(path=>[path,hash(path)])),checks=[];
const test=(name,fn)=>nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
after(()=>{const staleSources=files.filter(path=>hash(path)!==sourceSha256[path]);writeFileSync('assets/validation/preview-camera-v26.json',JSON.stringify({revision:26,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256,staleSources,scope:'Real Three.js scene/OrbitControls with canvas boundary; actual main preview camera/return/save handlers with UI/storage boundaries. Native browser journeys are separate.'},null,2)+'\n');assert.deepEqual(staleSources,[]);});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const vector=(a,b)=>a.forEach((v,i)=>near(v,b[i]));
const copy=value=>JSON.parse(JSON.stringify(value));
function fixture(){
 const dom=fakeDom(),host=new dom.Node(),changes=[];
 const state={robot:robotPresetConfig('user'),field:{width:10,depth:10,start:{x:0,z:0,yaw:0}},objects:[],lines:[],view:{trail:false},selected:null,sim:{x:.4,y:.8,z:.3,yaw:0,running:false}};
 state.robot.parts={};const view=createView(host,{kind:'field',mini:true,state,onCameraChange:p=>changes.push(p)});dom.step();
 return {dom,state,view,host,changes,dispose(){view.dispose();dom.restore();}};
}
test('one-time robot perspective frames its elevated pose and stays fixed when the robot moves',()=>{
 const h=fixture();try{
  h.view.setCamera('robot');h.dom.step();const first=h.view.getRenderStats();
  assert.ok(first.cameraPosition[1]>h.state.sim.y+.3);assert.ok(first.cameraTarget[1]>h.state.sim.y);
  assert.ok(first.cameraPosition[2]>h.state.sim.z,'third person behind robot, not a first-person camera');
  Object.assign(h.state.sim,{x:2,y:1.2,z:-1,yaw:Math.PI/2});h.view.setState(h.state);h.dom.step();
  vector(h.view.getRenderStats().cameraPosition,first.cameraPosition);vector(h.view.getRenderStats().cameraTarget,first.cameraTarget);
 }finally{h.dispose();}
});
test('follow tracks translation, elevation and heading while retaining the same robot-relative framing',()=>{
 const h=fixture();try{
  h.view.setCamera('follow');h.dom.step();const a=h.view.getRenderStats(),simA={...h.state.sim};
  Object.assign(h.state.sim,{x:2,y:1.3,z:-1,yaw:Math.PI/2});h.view.setState(h.state);h.dom.step();const b=h.view.getRenderStats();
  const localA=a.cameraPosition.map((n,i)=>n-[simA.x,simA.y,simA.z][i]);
  vector(b.cameraPosition.map((n,i)=>n-[2,1.3,-1][i]),[localA[2],localA[1],-localA[0]]);
  near(b.cameraTarget[1]-a.cameraTarget[1],.5);assert.equal(b.cameraPreset,'follow');
  h.state.field.width=5;h.view.setState(h.state);h.dom.step();h.dom.step();assert.equal(h.view.getRenderStats().cameraPreset,'follow','field resize cannot replace selected follow camera');
 }finally{h.dispose();}
});
test('hidden follow view suspends drawing and resumes at the current robot pose',()=>{
 const h=fixture();try{
  h.view.setCamera('follow');h.dom.step();h.view.setActive(false);const before=h.view.getRenderStats();
  h.state.sim.x=3;h.state.sim.y=2;h.view.setState(h.state);for(let i=0;i<5;i++)h.dom.step();
  assert.equal(h.view.getRenderStats().frames,before.frames);vector(h.view.getRenderStats().cameraPosition,before.cameraPosition);
  h.view.setActive(true);h.dom.step();assert.ok(h.view.getRenderStats().cameraTarget[0]>2.5);assert.ok(h.view.getRenderStats().cameraTarget[1]>2);
 }finally{h.dispose();}
});
test('manual zoom retains follow, distance and user orbit while the robot moves',()=>{
 const h=fixture();try{
  h.view.setCamera('follow');h.dom.step();const canvas=h.host.children[0];
  for(const listener of canvas.events.get('wheel')||[])listener({type:'wheel',deltaY:-100,deltaMode:0,clientX:140,clientY:100,preventDefault(){},stopPropagation(){}});
  h.dom.step();assert.equal(h.view.getRenderStats().cameraPreset,'follow');assert.deepEqual(h.changes,[]);
  const before=h.view.getRenderStats();h.state.sim.z=2;h.view.setState(h.state);h.dom.step();vector(h.view.getRenderStats().cameraPosition,before.cameraPosition.map((n,i)=>i===2?n+1.7:n));
 }finally{h.dispose();}
});
test('first-person view moves from the robot nose and looks along its heading',()=>{
 const h=fixture();try{
  h.view.setCamera('first-person');h.dom.step();const first=h.view.getRenderStats();
  assert.ok(first.cameraPosition[2]<h.state.sim.z);assert.ok(first.cameraTarget[2]<first.cameraPosition[2]);
  h.state.sim.yaw=Math.PI/2;h.view.setState(h.state);h.dom.step();const next=h.view.getRenderStats();
  assert.ok(next.cameraPosition[0]<h.state.sim.x);assert.ok(next.cameraTarget[0]<next.cameraPosition[0]);near(next.cameraPosition[2],h.state.sim.z);
 }finally{h.dispose();}
});
test('native double-click reports perspective to the host so follow cannot return after recreation',()=>{
 const h=fixture();try{
  h.view.setCamera('follow');h.dom.step();
  for(const listener of h.host.children[0].events.get('dblclick')||[])listener({preventDefault(){}});
  h.dom.step();assert.equal(h.view.getRenderStats().cameraPreset,'perspective');assert.deepEqual(h.changes,['perspective']);
 }finally{h.dispose();}
});

const main=readFileSync('src/main.js','utf8');
function actual(name){const start=main.indexOf('function '+name+'(');assert.ok(start>=0,name);for(let end=main.indexOf('\n',start);end>=0;end=main.indexOf('\n',end+1)){const text=main.slice(start,end);try{new vm.Script('('+text+')');return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}}throw Error(name);}
const modules=['catalog','robot-model','compatibility-v8','custom-parts-v8','layout-settings-v6','field-catalog-v9','field-annotations-v11','program-runtime-v14','physics','manipulator-v15','field-image-v13'];
const dependencies=Object.assign({},...await Promise.all(modules.map(name=>import('../src/'+name+'.js'))));
function mainHarness(){
 const calls=[],storage=new Map();const context=vm.createContext({...dependencies,...MAIN_DEPENDENCIES_V17,resolveRobotStartV18,structuredClone,normalizeCatalogRobot:dependencies.normalizeRobot,toast:text=>calls.push(text),clearManipulatorInputsV20:()=>{},
 window:{matchMedia:()=>({matches:false}),Robotics3D:{resetSimulation:dependencies.resetSimulation,createView:(_host,options)=>({setTool(){},setCamera:p=>calls.push(['camera',p]),options})}},
 localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
 ...Object.fromEntries(['refreshViews','renderToolbar','renderInspector','renderWorkspace','updateMetrics','updateHistory','updateSaveStatus'].map(name=>[name,()=>{}])),
 select(){},handlePartMove(){},editStart(){},editEnd(){},mergePatch(){},$:()=>null,
 });
 const names=['normalizeRobot','adaptRearSupport','compactRobot','projectData','historyData','checkpoint','pause','stop','markDirty','updateProjectDirtyV25','validateProject','returnRobotToStartV18','returnRobotFromPreviewV26','setPreviewCameraV26','makeView','flushProjectEditorsV25','saveProject','reset'];
 vm.runInContext(names.map(actual).join('\n')+'\n'+main.slice(main.indexOf('const clone='),main.indexOf('function button(')),context);
 const run=code=>vm.runInContext(code,context);return {context,calls,storage,run,get state(){return run('state');},call:(name,...args)=>context[name](...args)};
}
test('new field layout is Program above Robot; explicit saved observer choices survive migration',()=>{
 const h=mainHarness();assert.deepEqual(copy(h.state.layout.previews.field),['program','robot']);
 const d=copy(h.call('projectData'));d.layout.previews.field=['electronics','robot'];d.layout.previewExplicit.field=[true,false];
 assert.deepEqual(copy(h.call('validateProject',d).layout.previews.field),['electronics','robot']);
 d.layout.previewExplicit.field=[false,false];assert.deepEqual(copy(h.call('validateProject',d).layout.previews.field),['program','robot']);
 delete d.layout.previewExplicit;assert.deepEqual(copy(h.call('validateProject',d).layout.previews.field),['electronics','robot'],'ambiguous legacy explicit selections are preserved');
});
test('preview camera selection addresses its field view while the main program and other slots stay intact',()=>{
 const h=mainHarness();h.state.tab='program';const program=JSON.stringify(h.state.program),sim=JSON.stringify(h.state.sim);
 const host={closest:()=>null};h.context.host=host;h.run('makeView(host,"field",true,0)');
 assert.deepEqual(h.calls.at(-1),['camera','top']);h.run('mainView={setCamera(){throw Error("Must never target program mainView")}}');
 assert.equal(h.call('setPreviewCameraV26',0,'follow'),true);assert.equal(previewCameraV26(h.state,0),'follow');assert.equal(previewCameraV26(h.state,1),'top');
 assert.equal(h.call('setPreviewCameraV26',1,'robot'),false);assert.equal(JSON.stringify(h.state.program),program);assert.equal(JSON.stringify(h.state.sim),sim);
 const saved=h.call('validateProject',copy(h.call('projectData')));assert.equal(saved.layout.previewCameras.program[0],'follow');
 h.run('views=[]');h.run('makeView(host,"field",true,0)');assert.deepEqual(h.calls.at(-1),['camera','follow']);
 h.run('views[0].api.options.onCameraChange("perspective")');assert.equal(h.state.layout.previewCameras.program[0],'perspective');
 h.run('views=[]');h.run('makeView(host,"field",true,0)');assert.deepEqual(h.calls.at(-1),['camera','perspective']);
 assert.deepEqual(normalizePreviewCamerasV26({program:['follow','bad','top'],invalid:['robot']}),{program:['follow','top']});
});
test('preview return stops an active locked robot, keeps displaced objects and completed drawing; full Reset restores them',()=>{
 const h=mainHarness();const obj=dependencies.makeFieldObject('foam-20','moved',{x:.2,z:.3});h.context.authored=[obj];h.run('state.objects=clone(authored);baselineObjects=clone(authored);views=[{kind:"field",mini:true,previewIndex:0,active:true}]');
 h.state.field.robotEditLocked=true;h.state.field.start={x:-.4,z:.5,yaw:.7};h.state.sim.running=true;h.state.sim.x=.8;h.state.sim.z=-.6;
 h.state.objects[0].x=.9;h.state.sim.penStrokes=[{id:'pen-1',points:[[0,0,0],[.1,0,.1]],width:.002,color:'#333333'}];h.state.sim.penStrokeSerial=1;h.state.sim.penStrokeVersion=2;
 const drawing=copy(h.state.sim.penStrokes),authoredBefore=copy(h.call('projectData').objects);
 assert.equal(h.call('returnRobotFromPreviewV26',0),true);assert.equal(h.state.sim.running,false);near(h.state.sim.x,-.4);near(h.state.sim.z,.5);near(h.state.objects[0].x,.9);assert.deepEqual(copy(h.state.sim.penStrokes),drawing);assert.deepEqual(copy(h.call('projectData').objects),authoredBefore);
 h.call('reset');near(h.state.objects[0].x,.2);assert.deepEqual(copy(h.state.sim.penStrokes),[]);
});
