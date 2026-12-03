import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import * as THREE from 'three';
import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {fakeDom} from './dom-harness-v16.mjs';
import {createView} from '../src/scene.js';
import {SLOT_LABELS,defaultRobotParts,getComponent,normalizeRobot as normalizeCatalogRobot,getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics,getRobotMassProperties} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {getCustomComponent,customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings} from '../src/layout-settings-v6.js';
import {makeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch,rotateFieldObjectQuarter,getFieldObjectExtents} from '../src/field-properties-v10.js';
import {translatedFieldMark} from '../src/field-annotations-v11.js';
import {normalizeProgramV14,resetProgramV14} from '../src/program-runtime-v14.js';
import {placeFieldObject,placeRobotOnSurface,resetSimulation,invalidateSimulation} from '../src/physics.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import {icon} from '../src/ui-kit.js';
import {robotFieldCameraPoseV26} from '../src/field-camera-v17.js';

// This closes the integration gap between the existing geometry/history tests:
// actual toolbar DOM -> actual delegated main.js action -> actual createView
// pointer handler -> actual main edit callbacks, state and undo history.
// DOM layout, Canvas text rasterization, notifications, inspector and optional
// on-screen programme controls are boundary doubles. This is not browser QA.
const sources=['src/field-camera-v17.js','src/studio-settings-v26.js','src/ui-kit.js','src/main.js','src/scene.js','src/field-authoring-v24.js','src/field-authoring-v18.js','src/field-catalog-v9.js','src/field-controls-v14.js','src/field-geometry-v8.js','src/field-properties-v10.js','src/field-annotations-v11.js','src/field-interaction-v10.js','src/field-surfaces-v19.js','src/field-lock-v19.js','src/catalog.js','src/robot-model.js','src/physics.js','src/drive-model-v17.js','qa/dom-harness-v16.mjs','qa/main-dependencies-v17.mjs','qa/field-toolbar-v24.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)])),source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8'),checks=[],measurements={};
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const plain=value=>JSON.parse(JSON.stringify(value));
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
const test=(name,fn)=>nodeTest(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function actualFunction(name){
 const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'Production handler '+name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){const candidate=source.slice(start,end);try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
 throw Error('Cannot parse production '+name);
}
const names=['flushProjectEditorsV25','updateProjectDirtyV25','programTransitionV25','fieldTransitionV25','normalizeRobot','compactRobot','projectData','historyData','checkpoint','updateHistory','pause','stop','togglePause','editStart','editEnd','checkpointProgramSourceV25','oppositeHistoryV25','navigateHistoryV25','restoreSourceHistoryV25','restoreSnapshot','undo','redo','markDirty','button','ib','formatTime','fieldToolButton','renderToolbar','normalizeSelection','select','makeView','refreshViews','copySelected','pasteSelection','deleteSelected','duplicateSelected','protectedFieldResize','changeFieldSetting','setTool','handleAction','quarterTurnFieldObject','editFieldObject','play','reset','saveProject','downloadBlob','downloadProjectFileV26','downloadStandaloneV26','togglePowerSwitch','setTab'];
const declarations=source.slice(source.indexOf('const clone='),source.indexOf('function button('));
const clickStart=source.indexOf("document.addEventListener('click',e=>{");
const clickHandler=source.slice(clickStart,source.indexOf("\ndocument.addEventListener('dragstart'",clickStart));
const keyHandlers=source.split('\n').filter(line=>line.startsWith("document.addEventListener('keydown',"));
assert.equal(keyHandlers.length,1,'One actual top-level keydown registration');const keyHandler=keyHandlers[0];
assert.ok(clickStart>0&&keyHandler,'Actual page event handlers are present');

function harness(objects=[]){
 const html=new JSDOM('<div id="toolbar"></div><aside id="inspector"></aside><div id="modal-root"></div><main tabindex="0"></main>',{pretendToBeVisual:true});
 html.window.HTMLElement.prototype.scrollTo=function(){};
 const document=html.window.document,dom=fakeDom(),host=new dom.Node(),registrations=new WeakMap(),oldAdd=dom.Node.prototype.addEventListener,messages=[],errors=[];
 host.clientWidth=840;host.clientHeight=660;
 dom.Node.prototype.addEventListener=function(type,callback,options){oldAdd.call(this,type,callback);if(!registrations.has(this))registrations.set(this,new Map());registrations.get(this).set(callback,options===true||options?.capture===true);};
 html.window.addEventListener('error',event=>{errors.push(event.error);event.preventDefault();});
 const boundary={renderInspector(){},updateMetrics(){},updateSelectionChip(){},updateSaveStatus(){},closeMenu(){},renderWorkspace(){throw Error('Unexpected workspace reconstruction');},toast:message=>messages.push(message),handlePartMove(){},installManipulatorInputsV20:()=>({dispose(){}}),createStudioInputControlsV21:()=>({refresh(){},dispose(){}})};
 const context=vm.createContext({...MAIN_DEPENDENCIES_V17,...boundary,structuredClone,Blob,console,document,$:selector=>document.querySelector(selector),$$:selector=>[...document.querySelectorAll(selector)],icon,
  SLOT_LABELS,defaultRobotParts,getComponent,normalizeCatalogRobot,getAssemblyIssues,getRobotMechanics,getRobotMassProperties,getStandardCompatibilityIssues,getCustomComponent,customGeometryWarnings,readAssemblySettings,makeFieldObject,createFieldPresetV9,applyFieldPropertyPatch,rotateFieldObjectQuarter,getFieldObjectExtents,translatedFieldMark,normalizeProgramV14,resetProgramV14,placeRobotOnSurface,invalidateSimulation,applyCourseWidth,
  window:{matchMedia:()=>({matches:false}),Robotics3D:{createView,placeFieldObject,resetSimulation}},fixtureHost:host,fixtureObjects:structuredClone(objects),fixtureFieldUI:{select(){},close(){},refreshPanel(){},cancelDrag(){}}
 });
 const run=code=>vm.runInContext(code,context);
 run(names.map(actualFunction).join('\n')+'\n'+declarations+'\nlet observerKindsV21=drawingPreviewKindsV21(state).join(":");\n'+clickHandler+'\n'+keyHandler);
 run('state.field={...state.field,width:2.4,depth:2.4,border:false,snapEnabled:false,gridStep:.3,snapDistance:.015,robotEditLocked:false,start:{x:-.9,z:.9,yaw:0}};state.objects=fixtureObjects;baselineObjects=clone(state.objects);state.lines=[];state.selected=null;state.sim={...defaultSim(),x:-.9,z:.9};state.view={...state.view,grid:false,trail:false};fieldUI=fixtureFieldUI;mainView=makeView(fixtureHost,"field",false);renderToolbar();');
 const view=run('mainView');assert.ok(view,'Actual main.makeView creates a scene');const canvas=host.children[0];canvas.clientWidth=host.clientWidth;canvas.clientHeight=host.clientHeight;
 function step(n=1){for(let i=0;i<n;i++)dom.step();}
 const camera=()=>{const s=view.getRenderStats(),c=new THREE.PerspectiveCamera(s.camera.fov,s.camera.aspect,s.camera.near,s.camera.far);c.position.fromArray(s.cameraPosition);c.lookAt(new THREE.Vector3(...s.cameraTarget));c.updateMatrixWorld();return c;};
 function screen(x,z,y=0){const p=new THREE.Vector3(x,y,z).project(camera());return {clientX:(p.x+1)*canvas.clientWidth/2,clientY:(1-p.y)*canvas.clientHeight/2};}
 function emit(type,options={}){let stopped=false;const event={type,target:canvas,pointerId:1,pointerType:'mouse',button:0,buttons:type==='pointerup'?0:1,clientX:140,clientY:110,altKey:true,preventDefault(){},stopPropagation(){stopped=true;},...options};event.pageX=event.clientX;event.pageY=event.clientY;for(const target of [canvas,dom.doc])for(const capture of [true,false]){if(stopped)break;for(const callback of target.events.get(type)||[])if(!!registrations.get(target)?.get(callback)===capture)callback(event);}}
 function action(name){const button=document.querySelector(`[data-action="${name}"]`);assert.ok(button,'Rendered toolbar button '+name);assert.equal(button.disabled,false,'Enabled '+name);button.click();if(errors.length)throw errors.shift();step();}
 function key(code,key,extra={}){const event=new html.window.KeyboardEvent('keydown',{code,key,bubbles:true,cancelable:true,...extra});document.querySelector('main').dispatchEvent(event);if(errors.length)throw errors.shift();step();return event;}
 function click(x,z,y=0){const point=screen(x,z,y);emit('pointerdown',point);emit('pointerup',point);step();}
 function drag(points,extra={}){const coords=points.map(point=>screen(point.x,point.z,point.y||0));emit('pointerdown',{...coords[0],...extra});for(const point of coords.slice(1))emit('pointermove',{...point,...extra});emit('pointerup',{...coords.at(-1),...extra});step();}
 action('camera-top');
 return{document,dom,view,run,context,messages,screen,camera,emit,action,key,click,drag,step,get state(){return run('state');},get history(){return run('history');},dispose(){view.dispose();dom.restore();html.window.close();}};
}
const block=()=>makeFieldObject('block-wood','prop',{x:0,z:0,width:.30,depth:.18,height:.12,locked:true,editLocked:false});

test('actual selection, move and rotation buttons edit the picked object and preserve one undo transaction per gesture',()=>{
 const h=harness([block()]);try{
  h.action('tool-select');h.click(0,0,.12);assert.deepEqual(plain(h.state.selected),{kind:'object',id:'prop'});assert.equal(h.history.length,0);
  h.drag([{x:.09,z:.055,y:.12},{x:.40,z:.245,y:.12}]);near(h.state.objects[0].x,.31);near(h.state.objects[0].z,.19);assert.equal(h.history.length,1);near(h.run('baselineObjects[0].x'),.31);
  h.action('tool-rotate');const origin=h.screen(.40,.245,.12),before=plain(h.state.objects[0]);h.emit('pointerdown',origin);h.emit('pointermove',{...origin,clientX:origin.clientX+38});h.emit('pointerup',{...origin,clientX:origin.clientX+38});h.step();
  const beforeQ=new THREE.Quaternion().fromArray(getFieldObjectExtents(before).quaternion),afterQ=new THREE.Quaternion().fromArray(getFieldObjectExtents(h.state.objects[0]).quaternion),angle=afterQ.angleTo(beforeQ);
  assert.ok(angle>.2);near(h.state.objects[0].x,before.x);near(h.state.objects[0].z,before.z);assert.equal(h.history.length,2);
  h.action('undo');near(new THREE.Quaternion().fromArray(getFieldObjectExtents(h.state.objects[0]).quaternion).angleTo(beforeQ),0);h.action('redo');near(new THREE.Quaternion().fromArray(getFieldObjectExtents(h.state.objects[0]).quaternion).angleTo(afterQ),0);
  measurements.object={move:{x:h.state.objects[0].x,z:h.state.objects[0].z},rotationRadians:angle,history:h.history.length};
 }finally{h.dispose();}
});

test('actual freehand and segment buttons draw editable geometry; eraser and delete restore exactly through toolbar undo/redo',()=>{
 const h=harness();try{
  h.action('tool-draw');h.drag([{x:-.5,z:-.4},{x:-.25,z:-.2},{x:0,z:-.4},{x:.25,z:-.2}]);assert.equal(h.state.lines.length,1);assert.ok(h.state.lines[0].points.length>=3);near(h.state.lines[0].width,.02);assert.equal(h.history.length,1);
  h.action('tool-line');h.drag([{x:-.5,z:.3},{x:.5,z:.3}]);assert.equal(h.state.lines.length,2);assert.equal(h.state.lines[1].points.length,2);near(h.state.lines[1].points[1][0]-h.state.lines[1].points[0][0],1);const lines=plain(h.state.lines);
  h.action('tool-select');h.click(0,.3);assert.equal(h.state.selected?.kind,'line');assert.equal(h.state.selected.id,lines[1].id);assert.ok(h.view.getRenderStats().selectionContour?.length>0);
  h.action('delete');assert.equal(h.state.lines.length,1);h.action('undo');assert.deepEqual(plain(h.state.lines),lines);h.action('redo');assert.equal(h.state.lines.length,1);h.action('undo');
  h.action('tool-erase');h.click(0,.3);assert.equal(h.state.lines.length,1);assert.equal(h.state.lines[0].id,lines[0].id);h.action('undo');assert.deepEqual(plain(h.state.lines),lines);
  measurements.drawing={freehandPoints:lines[0].points.length,segmentPoints:lines[1].points.length,undoRestoredBoth:true};
 }finally{h.dispose();}
});

test('real keyboard copy and toolbar paste/duplicate/delete preserve clipboard snapshots and undoable field content',()=>{
 const h=harness([block()]);try{
  assert.equal(h.document.querySelector('[data-action="paste"]').disabled,true);h.action('tool-select');h.click(0,0,.12);
  const copied=h.key('KeyC','c',{ctrlKey:true});assert.equal(copied.defaultPrevented,true);assert.equal(h.history.length,0);h.action('paste');assert.equal(h.state.objects.length,2);const pasted=plain(h.state.objects[1]);assert.notEqual(pasted.id,'prop');near(pasted.x,.15);assert.equal(h.history.length,1);
  h.action('duplicate');assert.equal(h.state.objects.length,3);const duplicate=plain(h.state.objects[2]);assert.notEqual(duplicate.id,pasted.id);near(duplicate.x,.45);assert.equal(h.run('fieldClipboard.value.id'),'prop');
  h.action('delete');assert.equal(h.state.objects.length,2);h.action('undo');assert.deepEqual(plain(h.state.objects[2]),duplicate);h.action('redo');assert.equal(h.state.objects.length,2);h.action('paste');assert.equal(h.state.objects.length,3);near(h.state.objects[2].x,.30);
  measurements.clipboard={pasteShift:pasted.x,duplicateShift:duplicate.x-pasted.x,secondPasteShift:h.state.objects[2].x,independentIds:new Set(h.state.objects.map(object=>object.id)).size};
 }finally{h.dispose();}
});

test('place-robot button sets actual launch position and direction while the running-program robot lock prevents movement',()=>{
 const h=harness();try{
  h.action('tool-start');h.drag([{x:.4,z:.5},{x:.4,z:.2}]);near(h.state.field.start.x,.4);near(h.state.field.start.z,.5);near(h.state.field.start.yaw,0);near(h.state.sim.x,.4);near(h.state.sim.z,.5);assert.equal(h.history.length,1);
  h.action('undo');near(h.state.field.start.x,-.9);near(h.state.field.start.z,.9);h.action('redo');near(h.state.sim.x,.4);near(h.state.sim.z,.5);
  h.state.field.robotEditLocked=true;const start=plain(h.state.field.start),history=h.history.length;h.action('tool-start');h.state.sim.running=true;h.drag([{x:-.4,z:-.5},{x:-.2,z:-.5}]);assert.deepEqual(plain(h.state.field.start),start);assert.equal(h.history.length,history);assert.equal(h.state.selected.kind,'robot');
  measurements.robotPlacement={start,lockedMoveRejected:true};
 }finally{h.dispose();}
});

test('snap toolbar button controls actual object placement and Alt temporarily bypasses snapping',()=>{
 const h=harness([block()]);try{
  h.action('snap-field');assert.equal(h.state.field.snapEnabled,true);assert.equal(h.document.querySelector('[data-action="snap-field"]').classList.contains('active'),true,'Snap button immediately reflects enabled state');assert.equal(h.document.querySelector('[data-action="snap-field"]').getAttribute('aria-pressed'),'true');h.action('tool-select');h.drag([{x:0,z:0,y:.12},{x:.307,z:.303,y:.12}],{altKey:false});near(h.state.objects[0].x,.3);near(h.state.objects[0].z,.3);
  h.action('snap-field');assert.equal(h.state.field.snapEnabled,false);assert.equal(h.document.querySelector('[data-action="snap-field"]').classList.contains('active'),false,'Snap button immediately reflects disabled state');assert.equal(h.document.querySelector('[data-action="snap-field"]').getAttribute('aria-pressed'),'false');h.action('tool-select');h.drag([{x:.39,z:.355,y:.12},{x:.697,z:.658,y:.12}],{altKey:false});near(h.state.objects[0].x,.607);near(h.state.objects[0].z,.603);
  h.action('snap-field');h.action('tool-select');h.drag([{x:.697,z:.658,y:.12},{x:.997,z:.958,y:.12}],{altKey:true});near(h.state.objects[0].x,.907);near(h.state.objects[0].z,.903);assert.equal(h.state.field.snapEnabled,true);
  measurements.snap={enabled:[.3,.3],disabled:[.607,.603],altBypass:[h.state.objects[0].x,h.state.objects[0].z]};
 }finally{h.dispose();}
});

test('all four camera buttons frame or follow the real scene without changing authored content; camera tool orbits with left drag',()=>{
 const h=harness([block()]);try{
  h.state.field.width=h.state.field.depth=10;h.view.setState(h.state);h.step(2);const authored=plain(h.run('projectData()')),cameraStates={};
  for(const action of ['camera-top','camera-perspective','camera-follow','fit']){
   h.action(action);const stats=h.view.getRenderStats();cameraStates[action]={position:stats.cameraPosition,target:stats.cameraTarget};
   if(action==='camera-follow'){
    const expected=robotFieldCameraPoseV26(h.state,'follow'),previousSim={...h.state.sim};assert.equal(stats.cameraPreset,'follow');
    stats.cameraTarget.forEach((value,i)=>near(value,expected.target[i]));stats.cameraPosition.forEach((value,i)=>near(value,expected.position[i]));
    // N2 explicitly frames from behind and above, looking ahead of the robot.
    // The old exact-centre target was superseded; geometry and yaw invariants
    // below remain independent of the production pose helper.
    // The chase camera looks along the centreline at a shallow downward angle.
    near(stats.cameraPosition[0],h.state.sim.x);
    assert.ok(stats.cameraPosition[1]-stats.cameraTarget[1]<(stats.cameraPosition[2]-stats.cameraTarget[2])*.5);
    near(stats.cameraTarget[0],h.state.sim.x);assert.ok(stats.cameraTarget[2]<h.state.sim.z);assert.ok(stats.cameraTarget[1]>h.state.sim.y);assert.ok(stats.cameraPosition[2]>h.state.sim.z);assert.ok(stats.cameraPosition[1]>stats.cameraTarget[1]);
    Object.assign(h.state.sim,{x:previousSim.x+.4,y:previousSim.y+.2,z:previousSim.z-.3,yaw:Math.PI/2});h.view.setState(h.state);h.step();const moved=h.view.getRenderStats();
    for(const key of ['cameraTarget','cameraPosition']){
     const local=stats[key].map((value,i)=>value-[previousSim.x,previousSim.y,previousSim.z][i]);
     near(moved[key][0],h.state.sim.x+local[2]);near(moved[key][1],h.state.sim.y+local[1]);near(moved[key][2],h.state.sim.z-local[0]);
    }
    measurements.follow={before:{target:stats.cameraTarget,eye:stats.cameraPosition},afterYawQuarterTurn:{target:moved.cameraTarget,eye:moved.cameraPosition}};
    assert.deepEqual(plain(h.run('projectData()')),authored);Object.assign(h.state.sim,previousSim);h.view.setState(h.state);h.step();
   }
   else{near(stats.cameraTarget[0],0);near(stats.cameraTarget[2],0);for(const x of [-5,5])for(const z of [-5,5]){const p=new THREE.Vector3(x,0,z).project(h.camera());assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1,`${action} includes field corner`);}}
   if(action==='camera-top')assert.ok(stats.cameraPosition[1]-stats.cameraTarget[1]>100*Math.hypot(stats.cameraPosition[0]-stats.cameraTarget[0],stats.cameraPosition[2]-stats.cameraTarget[2]));
  }
  assert.ok(distance(cameraStates['camera-top'].position,cameraStates['camera-perspective'].position)>1);h.action('tool-camera');const before=h.view.getRenderStats().cameraPosition;h.emit('pointerdown',{clientX:140,clientY:110,altKey:false});h.emit('pointermove',{clientX:170,clientY:130,altKey:false});h.emit('pointerup',{clientX:170,clientY:130,altKey:false});h.step(4);assert.ok(distance(before,h.view.getRenderStats().cameraPosition)>.1);assert.deepEqual(plain(h.run('projectData()')),authored);assert.equal(h.history.length,0);measurements.cameras=cameraStates;
 }finally{h.dispose();}
});

after(()=>{
 const staleSources=sources.filter(path=>sha(path)!==sourceSha256[path]);
 writeFileSync(new URL('../assets/validation/field-toolbar-v24.json',import.meta.url),JSON.stringify({revision:24,passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Actual main toolbar HTML, delegated click/keyboard handlers and renderer pointer editing: select, move, rotate, freehand, segment, erase, robot placement, copy/paste, duplicate, delete, undo/redo, snap, top/perspective/follow/fit cameras and camera-tool orbit.',boundaries:'JSDOM toolbar and production VM plus actual createView/Three scene under the existing Canvas DOM harness. Inspector, notifications and optional programme input overlays are boundary doubles. No browser layout, physical mouse/touch device or live-site claim.',existingComplementaryCoverage:['qa/editor-v11.test.mjs','qa/editor-v12.test.mjs','qa/field-interaction-v10.test.mjs','qa/field-ui-v17.test.mjs','qa/field-decals-v23.test.mjs','qa/field-authoring-v24.test.mjs']},null,2)+'\n');
 assert.deepEqual(staleSources,[],'No bound source may change during the run');
});
