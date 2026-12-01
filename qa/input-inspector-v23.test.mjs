import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createStudioInputControlsV21} from '../src/studio-input-controls-v21.js';
import {installManipulatorInputsV20,manipulatorInputSnapshotV20,readManipulatorInputV20} from '../src/manipulator-inputs-v20.js';
import {createFieldUI} from '../src/field-ui-v9.js';
import {closeFieldInspectorPopupsV19} from '../src/field-inspector-v19.js';
import {createFieldPresetV9,makeFieldObject,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch} from '../src/field-properties-v10.js';
import {terrainSlopeDegrees} from '../src/field-geometry-v8.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {getRobotMechanics,getRobotMassProperties} from '../src/robot-model.js';
import {programExampleWorkspaceV21} from '../src/program-examples-v21.js';
import {normalizeProgramV14,generateProgramCodeV14,stepProgramV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';

const files=['src/studio-input-controls-v21.js','src/studio-input-controls-v21.css','src/ui-kit.js','src/field-v9.css','src/field-v10.css','src/field-v11.css','src/field-v12.css','src/field-inspector-v19.css','src/field-inspector-compact-v23.css','src/manipulator-inputs-v20.js','src/field-ui-v9.js','src/field-inspector-v19.js','src/field-properties-v10.js','src/field-catalog-v9.js','src/field-geometry-v8.js','src/robot-presets-v14.js','src/robot-model.js','src/program-examples-v21.js','src/program-runtime-v14.js','src/program-ui-state-v17.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/physics.js','qa/input-inspector-v23.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex'),sourceSha256=Object.fromEntries(files.map(file=>[file,sha(file)])),checks=[],measurements={keyboardMappings:[]};
const check=(name,run)=>test(name,async()=>{try{await run();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const rect=(left,top,width,height)=>({left,top,x:left,y:top,width,height,right:left+width,bottom:top+height});
const frame=()=>new Promise(resolve=>setTimeout(resolve,0));
function harness({state={robot:{inputs:{keyboard:true,pointer:true}},sim:{running:true,left:0,right:0}},coarse=true,width=390,height=620,primary=true}={}){
  const dom=new JSDOM('<main id="field" tabindex="0"><canvas></canvas></main><textarea></textarea>',{pretendToBeVisual:true}),document=dom.window.document,container=document.querySelector('main');
  let active=true,viewportWidth=width,viewportHeight=height,isCoarse=coarse,mediaHandler;
  const media={get matches(){return isCoarse&&viewportWidth<=900;},addEventListener(type,listener){if(type==='change')mediaHandler=listener;},removeEventListener(type,listener){if(listener===mediaHandler)mediaHandler=null;}};
  dom.window.matchMedia=()=>media;container.getBoundingClientRect=()=>rect(0,0,viewportWidth,viewportHeight);
  const input=installManipulatorInputsV20({target:container,getState:()=>state,isActive:()=>active,toField:(x,y)=>({x:x/100,z:y/100})});
  const controls=createStudioInputControlsV21({container,input,getState:()=>state,isActive:()=>active,primary}),element=controls.element;
  element.getBoundingClientRect=()=>rect(Number.parseFloat(element.style.left)||0,Number.parseFloat(element.style.top)||0,element.classList.contains('is-expanded')?146:36,element.classList.contains('is-expanded')?158:36);
  const pointer=(target,type,x=30,y=40,id=1,pointerType='touch')=>{const event=new dom.window.MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true,cancelable:true});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:pointerType}});target.dispatchEvent(event);return event;};
  const key=(target,type,code,extra={})=>{const event=new dom.window.KeyboardEvent(type,{code,key:code,bubbles:true,cancelable:true,...extra});target.dispatchEvent(event);return event;};
  return{dom,document,container,canvas:container.querySelector('canvas'),state,input,controls,element,pointer,key,
    expand(){element.querySelector('[data-screen-toggle]').click();},
    resize(nextWidth,nextHeight=viewportHeight,nextCoarse=isCoarse){viewportWidth=nextWidth;viewportHeight=nextHeight;isCoarse=nextCoarse;mediaHandler?.();dom.window.dispatchEvent(new dom.window.Event('resize'));},
    inactive(){active=false;controls.refresh();},
    close(){controls.dispose();input.dispose();dom.window.close();}};
}
check('desktop has no overlay and keeps physical keyboard and pointer inputs through refresh',()=>{
  const h=harness({coarse:false,width:1363,height:866});
  try{
    assert.equal(h.element.hidden,true);h.expand();assert.equal(h.element.querySelector('[data-screen-toggle]').getAttribute('aria-expanded'),'false');
    h.pointer(h.canvas,'pointermove',21,37,1,'mouse');assert.deepEqual(manipulatorInputSnapshotV20(h.state).pointer,{x:21,y:37});
    h.key(h.container,'keydown','ArrowUp');for(let i=0;i<120;i++)h.controls.refresh();
    assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),1);assert.deepEqual(manipulatorInputSnapshotV20(h.state).pointer,{x:21,y:37});
    h.pointer(h.element.querySelector('[data-screen-key="ArrowDown"]'),'pointerdown');assert.equal(readManipulatorInputV20(h.state,'keyboard','down'),0);
    h.key(h.container,'keyup','ArrowUp');assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);
  }finally{h.close();}
});
check('touch palette starts as one icon, never appears in mini windows, and hides outside phone width',()=>{
  for(const [primary,width,visible]of [[true,390,true],[false,390,false],[true,1024,false]]){
    const h=harness({primary,width});try{assert.equal(h.element.hidden,!visible);assert.equal(h.element.querySelector('.studio-input-body').hidden,true);assert.equal(h.element.querySelector('[data-screen-toggle]').textContent,'');assert.equal(h.element.querySelector('[data-pointer-mode]').textContent,'');assert.equal(h.element.querySelector('.studio-input-grip').hidden,true);}finally{h.close();}
  }
});
check('moving the palette clamps it to the field, cancels cleanly and never mutates robot commands',async()=>{
  const h=harness();try{
    h.expand();const initial=JSON.stringify(h.state),grip=h.element.querySelector('.studio-input-grip');
    h.pointer(grip,'pointerdown',20,500,7);h.pointer(h.document,'pointermove',900,-900,7);h.pointer(h.document,'pointerup',900,-900,7);
    let box=h.element.getBoundingClientRect();assert.ok(box.left>=6&&box.right<=384);assert.ok(box.top>=6&&box.bottom<=614);assert.equal(JSON.stringify(h.state),initial);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);
    await frame();const before={left:h.element.style.left,top:h.element.style.top};h.pointer(grip,'pointerdown',20,20,8);h.pointer(h.document,'pointermove',80,250,8);h.pointer(h.document,'pointercancel',80,250,8);assert.equal(h.element.style.left,before.left);assert.equal(h.element.style.top,before.top);
    h.resize(320,360);box=h.element.getBoundingClientRect();assert.ok(box.left>=6&&box.right<=314);assert.ok(box.top>=6&&box.bottom<=354);
    const prior=Number.parseFloat(h.element.style.top);h.key(grip,'keydown','ArrowDown');assert.ok(Number.parseFloat(h.element.style.top)>=prior);assert.equal(readManipulatorInputV20(h.state,'keyboard','down'),0);
  }finally{h.close();}
});
check('new and resized inspector cards displace the touch palette without covering them',async()=>{
  const h=harness();try{
    h.expand();const occupied=h.element.getBoundingClientRect(),inspector=h.document.createElement('section');inspector.className='fu-detail-panel';inspector.getBoundingClientRect=()=>rect(0,occupied.top-10,390,170);h.container.append(inspector);await frame();
    const placed=h.element.getBoundingClientRect(),blocked=inspector.getBoundingClientRect();assert.ok(placed.bottom<=blocked.top-4||placed.top>=blocked.bottom+4);
    inspector.getBoundingClientRect=()=>rect(0,0,390,620);h.resize(390);assert.equal(h.element.hidden,true,'when no room remains, the object card keeps priority');
    inspector.remove();await frame();assert.equal(h.element.hidden,false);
  }finally{h.close();}
});
check('held touch keys release on cancel, lost capture, collapse, blur, resize and inactive view',()=>{
  const h=harness();try{
    h.expand();const button=h.element.querySelector('[data-screen-key="ArrowUp"]');
    for(const release of ['pointercancel','lostpointercapture']){h.pointer(button,'pointerdown',0,0,4);assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),1);h.pointer(button,release,0,0,4);assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);}
    h.pointer(button,'pointerdown',0,0,5);h.dom.window.dispatchEvent(new h.dom.window.Event('blur'));assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);
    h.pointer(button,'pointerdown',0,0,6);h.expand();assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);h.expand();
    h.pointer(button,'pointerdown',0,0,7);h.resize(1200);assert.equal(h.element.hidden,true);assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);h.resize(390);h.expand();
    h.pointer(button,'pointerdown',0,0,8);h.inactive();assert.equal(h.element.hidden,true);assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);
  }finally{h.close();}
});
check('screen inputs have independent ownership and unchanged frame refresh does not rewrite their DOM',()=>{
  const h=harness();try{
    h.expand();const button=h.element.querySelector('[data-screen-key="ArrowUp"]');h.key(h.container,'keydown','ArrowUp');h.pointer(button,'pointerdown',0,0,3);h.key(h.container,'keyup','ArrowUp');assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),1);
    const observer=new h.dom.window.MutationObserver(()=>{});observer.observe(h.element,{subtree:true,attributes:true,childList:true,characterData:true});for(let i=0;i<500;i++)h.controls.refresh();assert.equal(observer.takeRecords().length,0);observer.disconnect();
    h.pointer(button,'pointerup',0,0,3);assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);
    h.key(button,'keydown','Space');assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),1);h.key(button,'keyup','Space');assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);
  }finally{h.close();}
});
check('explicit pointer input owns only the canvas gesture and leaves inspector buttons usable',()=>{
  const h=harness();try{
    h.expand();const mode=h.element.querySelector('[data-pointer-mode]');mode.click();let observed=0;
    const inspector=h.document.createElement('section');inspector.className='fu-detail-panel';inspector.innerHTML='<button type="button">Закрыть</button>';h.container.append(inspector);const close=inspector.querySelector('button');close.addEventListener('pointerdown',()=>observed++);
    h.pointer(close,'pointerdown');assert.equal(observed,1);assert.equal(readManipulatorInputV20(h.state,'pointerAvailable'),0);
    const event=h.pointer(h.canvas,'pointerdown',22,45,4);assert.equal(event.defaultPrevented,true);assert.deepEqual(manipulatorInputSnapshotV20(h.state).pointer,{x:22,y:45});
    h.pointer(h.canvas,'pointermove',30,61,4);assert.deepEqual(manipulatorInputSnapshotV20(h.state).pointer,{x:30,y:61});h.pointer(h.canvas,'pointercancel',30,61,4);assert.equal(readManipulatorInputV20(h.state,'pointerAvailable'),0);
    h.pointer(h.canvas,'pointerdown',33,40,5);h.expand();assert.equal(readManipulatorInputV20(h.state,'pointerAvailable'),0);assert.equal(h.container.classList.contains('studio-pointer-mode-v21'),false);
  }finally{h.close();}
});
check('additional key selector changes program input without changing any motor state itself',()=>{
  const h=harness();try{
    h.expand();const select=h.element.querySelector('select'),button=h.element.querySelector('[data-extra-key]');select.value='KeyW';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));
    assert.equal(button.dataset.screenKey,'KeyW');assert.equal(button.textContent,'W');const before=JSON.stringify(h.state);h.pointer(button,'pointerdown',0,0,5);assert.equal(readManipulatorInputV20(h.state,'keyboard','w'),1);assert.equal(JSON.stringify(h.state),before);
    select.value='Digit3';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(readManipulatorInputV20(h.state,'keyboard','w'),0);h.pointer(button,'pointerdown',0,0,6);assert.equal(readManipulatorInputV20(h.state,'keyboard','3'),1);h.pointer(button,'pointerup',0,0,6);assert.equal(readManipulatorInputV20(h.state,'keyboard','3'),0);
  }finally{h.close();}
});
check('pause, removed capability, hidden document and disposal release only the touch palette ownership',()=>{
  const h=harness();try{
    h.expand();const button=h.element.querySelector('[data-screen-key="ArrowUp"]');h.pointer(button,'pointerdown',0,0,7);h.state.sim.running=false;h.controls.refresh();assert.equal(readManipulatorInputV20(h.state,'keyboard','up'),0);assert.equal(button.disabled,true);
    h.state.sim.running=true;h.controls.refresh();h.pointer(button,'pointerdown',0,0,8);h.state.robot.inputs.keyboard=false;h.controls.refresh();assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);
    h.state.robot.inputs.keyboard=true;h.controls.refresh();h.pointer(button,'pointerdown',0,0,9);Object.defineProperty(h.document,'hidden',{configurable:true,value:true});h.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);assert.equal(h.element.hidden,true);
    Object.defineProperty(h.document,'hidden',{configurable:true,value:false});h.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));h.expand();h.pointer(button,'pointerdown',0,0,10);h.controls.dispose();assert.equal(h.container.querySelector('[data-studio-input-controls]'),null);assert.deepEqual(manipulatorInputSnapshotV20(h.state).keys,[]);
  }finally{h.close();}
});

function inputPhysicsState(robotId,mode){
  const preset=createFieldPresetV9('empty'),robot=robotPresetConfig(robotId),mechanics=getRobotMechanics(robot);
  robot.trackWidth=mechanics.track;robot.wheelZ=mechanics.wheelZ;robot.baseY=mechanics.baseY;robot.mass=getRobotMassProperties(robot).totalMass;
  const workspace=programExampleWorkspaceV21('keyboard-drive',{robot});
  function remap(value){if(!value||typeof value!=='object')return;if(value.type==='robot_key_pressed'&&value.fields?.KEY==='ArrowUp')value.fields.KEY='KeyA';for(const child of Object.values(value))remap(child);}remap(workspace);
  const program=normalizeProgramV14({mode,control:'simple',textStartMode:'blank',workspace});
  if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text:generateProgramCodeV14(program,robot,mode,{runtimeOnly:true}),generatedFrom:''};
  const state={...preset,field:{...preset.field,width:2,depth:2,border:false,start:{x:0,z:.4,yaw:0}},objects:[],lines:[],robot,program,sim:{},circuit:{sensorConnected:true},view:{}};
  resetSimulation(state);state.sim.running=true;return state;
}
for(const robotId of ['user','round'])for(const mode of ['blocks','cpp','python'])check(robotId+' '+mode+': code remapping makes A drive the real robot and an unmapped arrow do nothing',()=>{
  const state=inputPhysicsState(robotId,mode),h=harness({state}),drive={pattern:'straight',speed:0,powered:true,programStep:dt=>mode==='blocks'?stepProgramV14(state,dt):stepSourceProgramV17(state,dt)};
  try{
    h.expand();const up=h.element.querySelector('[data-screen-key="ArrowUp"]'),a=h.element.querySelector('[data-extra-key]'),initial=[state.sim.x,state.sim.z];
    h.pointer(up,'pointerdown',0,0,3);for(let i=0;i<120;i++)stepSimulation(state,1/120,drive);assert.equal(state.sim.programRuntime.error,null);assert.equal(state.sim.left,0);assert.equal(state.sim.right,0);assert.ok(Math.hypot(state.sim.x-initial[0],state.sim.z-initial[1])<.001);
    h.pointer(up,'pointerup',0,0,3);h.pointer(a,'pointerdown',0,0,4);for(let i=0;i<120;i++)stepSimulation(state,1/120,drive);assert.equal(state.sim.programRuntime.error,null);const travel=Math.hypot(state.sim.x-initial[0],state.sim.z-initial[1]);assert.ok(travel>.02,robotId+' '+mode+' travel '+travel);
    h.pointer(a,'pointerup',0,0,4);for(let i=0;i<90;i++)stepSimulation(state,1/120,drive);assert.equal(state.sim.left,0);assert.equal(state.sim.right,0);
    measurements.keyboardMappings.push({robotId,mode,programKey:'KeyA',unmappedKey:'ArrowUp',travel,afterRelease:[state.sim.left,state.sim.right]});
  }finally{h.close();}
});

function inspectorHarness(){
  const css=['field-v9.css','field-v10.css','field-v11.css','field-v12.css','field-inspector-v19.css','field-inspector-compact-v23.css'].map(file=>readFileSync('src/'+file,'utf8')).join('\n');
  const dom=new JSDOM('<style>'+css+'</style><aside></aside><main></main>',{pretendToBeVisual:true,url:'https://studio.invalid/'}),document=dom.window.document,globals=['window','document','localStorage','matchMedia','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'],previous=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  Object.assign(globalThis,{window:dom.window,document,localStorage:dom.window.localStorage,matchMedia:()=>({matches:false}),IntersectionObserver:class{observe(){}disconnect(){}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
  const state={...createFieldPresetV9('empty'),objects:[makeFieldObject('ramp-30','ramp'),makeFieldObject('can-330-empty','can'),makeFieldObject('zone-checkpoint','zone',{direction:0,directionTolerance:45})],lines:[],robot:{parts:{}},sim:{running:false},view:{},tool:'select'};
  let ui;ui=createFieldUI({getState:()=>state,onEditObject:(id,patch)=>{const index=state.objects.findIndex(o=>o.id===id);state.objects[index]=normalizeFieldObject(applyFieldPropertyPatch(state.objects[index],patch),id,state.field);ui.refreshPanel();}});
  ui.render(document.querySelector('aside'),document.querySelector('main'));
  return{dom,document,state,ui,select:id=>ui.select({kind:'object',id}),close(){closeFieldInspectorPopupsV19();ui.disposeViews();dom.window.close();for(const[key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}};
}
check('compact inspector keeps material beside dimensions and slope beside rotation while height edits reach geometry',()=>{
  const h=inspectorHarness();try{
    h.select('ramp');const style=element=>h.dom.window.getComputedStyle(element),panel=h.document.querySelector('.fu-detail-panel'),material=panel.querySelector('.fu-material-cell'),slope=panel.querySelector('.fu-slope-summary'),input=panel.querySelector('[data-fu-property="height"]');
    assert.equal(style(material).gridColumn,'auto');assert.equal(style(material).display,'flex');assert.equal(style(slope).position,'absolute');assert.equal(style(panel.querySelector('.fu-detail-header')).minHeight,'30px');
    const before=h.state.objects[0].height;input.value=String(before*100+5);input.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.ok(h.state.objects[0].height>before);assert.equal(Number.parseFloat(h.document.querySelector('[data-fu-slope]').textContent),Number(terrainSlopeDegrees(h.state.objects[0]).toFixed(2)));
    h.select('can');assert.equal(style(h.document.querySelector('.fu-material-cell')).gridColumn,'auto');assert.equal(h.document.querySelector('[data-fu-property="height"]').readOnly,true);
  }finally{h.close();}
});
check('compact directed checkpoint retains functional course, tolerance and optical controls in horizontal groups',()=>{
  const h=inspectorHarness();try{
    h.select('zone');const panel=h.document.querySelector('.fu-detail-panel'),flags=panel.querySelector('.fu-zone-flags'),course=panel.querySelector('[data-fu-property="direction"]'),tolerance=panel.querySelector('[data-fu-property="directionTolerance"]');
    assert.equal(h.dom.window.getComputedStyle(flags).display,'grid');assert.equal(h.dom.window.getComputedStyle(flags).gridTemplateColumns,'1fr 1fr');assert.ok(course&&tolerance);
    tolerance.value='30';tolerance.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(h.state.objects.find(o=>o.id==='zone').directionTolerance,30);
    const optical=h.document.querySelector('[data-fu-property="inkEnabled"]');optical.checked=true;optical.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(h.state.objects.find(o=>o.id==='zone').inkEnabled,true);
  }finally{h.close();}
});
after(()=>{
  const staleSources=files.filter(file=>sourceSha256[file]!==sha(file)),passed=checks.filter(check=>check.passed).length;
  writeFileSync('assets/validation/input-inspector-v23.json',JSON.stringify({revision:23,suite:'compact-input-inspector-v23',passed,failed:checks.length-passed,checks,measurements,sourceSha256,staleSources,browserLayoutTest:false,physicalDeviceTest:false,scope:'Real DOM event lifecycle with explicit touch media/geometry boundary doubles; actual input ownership and six complete physics keyboard-remapping scenarios in blocks/C++/Python. Inspector production DOM, computed-style contracts and actual property edits. Pixel layout and native physical touch require separate browser/device acceptance.'},null,2)+'\n');
  assert.deepEqual(staleSources,[],'Source changed during this focused run');
});
