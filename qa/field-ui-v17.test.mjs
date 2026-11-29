import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {advanceFieldFocusV17,selectionFootprintV17} from '../src/field-camera-v17.js';
import {zoneShapeV17,zoneDistanceV17,checkpointInkAt,checkpointLabelOffsetV17,ZONE_COLORS_V17} from '../src/field-zones-v17.js';
import {createFieldZoneDecal,updateFieldZonePresentationV17,createFieldFeedback} from '../src/field-feedback-v12.js';
import {fieldZoneContainsPoint,fieldZoneSegmentEntry,resetCourse,updateCourse} from '../src/field-runtime-v9.js';
import {createFieldPresetV9,makeFieldObject} from '../src/field-catalog-v9.js';
import {createFieldDocument,parseFieldDocument} from '../src/field-library-v12.js';
import {createView} from '../src/scene.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';

const checks=[];
function test(name,fn){return nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
after(()=>{
  const files=['src/field-camera-v17.js','src/field-zones-v17.js','src/field-feedback-v12.js','src/field-runtime-v9.js','src/field-ui-v9.js','src/field-catalog-v9.js','src/field-library-v12.js','src/scene.js','src/canvas-renderer.js','src/field-image-controls-v13.js','qa/field-ui-v17.test.mjs'];
  writeFileSync(new URL('../assets/validation/field-ui-v17.json',import.meta.url),JSON.stringify({revision:17,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,physicalDeviceTest:false,sourceSha256:Object.fromEntries(files.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))},null,2)+'\n');
});
const checkpoint={id:'check',type:'zone',zoneType:'checkpoint',x:0,z:0,width:.3,depth:.3,rotation:0,sequence:3,color:'#6485d9'};

test('a new camera target causes no instant jump and converges at the same rate at 30 and 120 Hz',()=>{
  const start={x:0,y:0,z:0},goal={x:1.2,y:.1,z:-.8};
  assert.deepEqual(advanceFieldFocusV17(start,goal,0),{...start,settled:false});
  const first=advanceFieldFocusV17(start,goal,1/60);assert.ok(first.x>0&&first.x<.11);
  const run=fps=>{let v={...start};for(let i=0;i<fps/2;i++)v=advanceFieldFocusV17(v,goal,1/fps);return v;};
  const a=run(30),b=run(120);for(const axis of ['x','y','z'])near(a[axis],b[axis]);
  let v=a;for(let i=0;i<180;i++)v=advanceFieldFocusV17(v,goal,1/60);assert.equal(v.settled,true);for(const axis of ['x','y','z'])near(v[axis],goal[axis]);
  assert.deepEqual(start,{x:0,y:0,z:0},'camera input is never mutated');
});
test('the real view and OrbitControls preserve the eye on selection and right press, then smoothly aim before orbiting',()=>{
  const dom=fakeDom(),originalNow=Object.getOwnPropertyDescriptor(performance,'now');let time=0,view;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>time});
  const tick=(dt=16)=>{time+=dt;const callbacks=[...dom.frames.values()];dom.frames.clear();for(const callback of callbacks)callback(time);};
  try{
    const robot=robotPresetConfig('user');robot.parts={};
    const ball=makeFieldObject('ball-pool-50','focus',{x:.6,z:-.35}),state={robot,field:{width:2.4,depth:2.4,start:{x:0,z:0,yaw:0}},objects:[ball],lines:[],view:{},selected:null,sim:{x:0,y:0,z:0,yaw:0,running:false}};
    const host=new dom.Node();view=createView(host,{state,kind:'field',mini:true});const canvas=host.children[0];tick(100);
    const initial=view.getRenderStats();state.selected={kind:'object',id:ball.id};view.setState(state);tick(100);
    const selected=view.getRenderStats();for(let i=0;i<3;i++){near(selected.cameraPosition[i],initial.cameraPosition[i]);near(selected.cameraTarget[i],initial.cameraTarget[i]);}
    // OrbitControls attaches continuation events to ownerDocument; emulate
    // their normal bubbling route as well as the scene's canvas handlers.
    const emit=(type,values={})=>{const event={type,pointerId:1,pointerType:'mouse',button:2,clientX:140,clientY:100,pageX:140,pageY:100,preventDefault(){},stopPropagation(){},...values};for(const target of [canvas,dom.doc])for(const callback of [...(target.events.get(type)||[])])callback(event);};
    emit('pointerdown');const down=view.getRenderStats();for(let i=0;i<3;i++){near(down.cameraPosition[i],selected.cameraPosition[i]);near(down.cameraTarget[i],selected.cameraTarget[i]);}
    tick();const first=view.getRenderStats();assert.ok(first.cameraTarget[0]>selected.cameraTarget[0]&&first.cameraTarget[0]<.11,'first frame only advances a small fraction toward the object');for(let i=0;i<3;i++)near(first.cameraPosition[i],selected.cameraPosition[i]);
    for(let i=0;i<135;i++)tick();const settled=view.getRenderStats();near(settled.cameraTarget[0],ball.x);near(settled.cameraTarget[1],ball.radius);near(settled.cameraTarget[2],ball.z);for(let i=0;i<3;i++)near(settled.cameraPosition[i],selected.cameraPosition[i]);
    const distance=values=>Math.hypot(...values.cameraPosition.map((x,i)=>x-values.cameraTarget[i]));
    emit('pointermove',{clientX:158,pageX:158});const orbited=view.getRenderStats();assert.ok(Math.hypot(...orbited.cameraPosition.map((x,i)=>x-settled.cameraPosition[i]))>.01,'actual OrbitControls handles the drag');near(distance(orbited),distance(settled));for(let i=0;i<3;i++)near(orbited.cameraTarget[i],settled.cameraTarget[i]);emit('pointerup');
  }finally{view?.dispose();if(originalNow)Object.defineProperty(performance,'now',originalNow);else delete performance.now;dom.restore();}
});
test('the real view follows a continuously moving robot during focus convergence and after attachment without a selection jump',()=>{
  const dom=fakeDom(),originalNow=Object.getOwnPropertyDescriptor(performance,'now');let time=0,view;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>time});
  const tick=(dt=16)=>{time+=dt;const callbacks=[...dom.frames.values()];dom.frames.clear();for(const callback of callbacks)callback(time);};
  try{
    const robot=robotPresetConfig('user');robot.parts={};
    const ball=makeFieldObject('ball-pool-50','other-focus',{x:-.7,z:.6});
    const state={robot,field:{width:2.4,depth:2.4,start:{x:0,z:0,yaw:0}},objects:[ball],lines:[],view:{},selected:{kind:'robot',id:'robot'},sim:{x:.45,y:0,z:-.25,yaw:0,running:true}};
    const host=new dom.Node();view=createView(host,{state,kind:'field',mini:true});const canvas=host.children[0];tick(100);
    const initial=view.getRenderStats(),startX=state.sim.x;
    const emit=(type,values={})=>{const event={type,pointerId:1,pointerType:'mouse',button:2,clientX:140,clientY:100,pageX:140,pageY:100,preventDefault(){},stopPropagation(){},...values};for(const target of [canvas,dom.doc])for(const callback of [...(target.events.get(type)||[])])callback(event);};
    emit('pointerdown');emit('pointerup');const pressed=view.getRenderStats();
    for(let i=0;i<3;i++){near(pressed.cameraPosition[i],initial.cameraPosition[i]);near(pressed.cameraTarget[i],initial.cameraTarget[i]);}
    let rendered=initial.frames,checkedFrames=0;
    for(let frame=0;frame<180;frame++){
      state.sim.x+=.2*.016;view.setState(state);tick();const current=view.getRenderStats();
      if(frame===0){near(current.cameraPosition[0],initial.cameraPosition[0]+.0032);assert.ok(current.cameraTarget[0]<state.sim.x-.1,'aim remains gradual while eye already follows physical movement');}
      if(current.frames!==rendered){
        near(current.cameraPosition[0]-initial.cameraPosition[0],state.sim.x-startX);
        near(current.cameraPosition[1],initial.cameraPosition[1]);near(current.cameraPosition[2],initial.cameraPosition[2]);
        rendered=current.frames;checkedFrames++;
      }
    }
    tick(100);const followed=view.getRenderStats();assert.ok(checkedFrames>20,'actual throttled renderer completed moving views');
    near(followed.cameraTarget[0],state.sim.x);near(followed.cameraTarget[1],state.sim.y+.06);near(followed.cameraTarget[2],state.sim.z);
    near(followed.cameraPosition[0]-initial.cameraPosition[0],state.sim.x-startX);
    state.sim.x+=.05;view.setState(state);tick(100);const attached=view.getRenderStats();
    near(attached.cameraTarget[0]-followed.cameraTarget[0],.05);near(attached.cameraPosition[0]-followed.cameraPosition[0],.05);
    // Changing the selection before the next transition frame must not treat
    // the distance to an unrelated object as movement of the followed robot.
    emit('pointerdown');emit('pointerup');state.selected={kind:'object',id:ball.id};view.setState(state);tick(100);
    const changed=view.getRenderStats();for(let i=0;i<3;i++){near(changed.cameraPosition[i],attached.cameraPosition[i]);near(changed.cameraTarget[i],attached.cameraTarget[i]);}
  }finally{view?.dispose();if(originalNow)Object.defineProperty(performance,'now',originalNow);else delete performance.now;dom.restore();}
});
test('legacy zones without a colour keep one shared visual and optical colour through real scene updates',()=>{
  const dom=fakeDom(),originalRender=CanvasSceneRenderer.prototype.render;let view;const observed=new Map();
  CanvasSceneRenderer.prototype.render=function(scene,camera){
    scene.traverse(node=>{if(node.name!=='field-zone-decal')return;const rim=node.userData.zoneOutline,id=rim.userData.selection.id;observed.set(id,[rim.material.color.getHexString(),node.userData.zoneLabel.material.color.getHexString(),node.userData.zoneSurface.material.color.getHexString()]);});
    return originalRender.call(this,scene,camera);
  };
  try{
    const robot=robotPresetConfig('user');robot.parts={};
    const objects=['start','checkpoint','finish'].map((zoneType,index)=>({id:zoneType,type:'zone',zoneType,width:.3,depth:.3,x:(index-1)*.45,z:0,rotation:0,sequence:1,inkEnabled:true}));
    const state={robot,field:{width:2.4,depth:2.4,start:{x:0,z:0,yaw:0}},objects,lines:[],view:{},selected:null,sim:{x:0,y:0,z:0,yaw:0,running:false}};
    view=createView(new dom.Node(),{state,kind:'field',mini:true});dom.step();
    for(const completed of [false,true]){
      if(completed){state.sim.course={passed:['checkpoint'],events:objects.map(o=>({id:o.id,type:o.zoneType}))};view.setState(state);dom.step();}
      for(const zone of objects){
        const hex=ZONE_COLORS_V17[zone.zoneType].slice(1);assert.deepEqual(observed.get(zone.id),[hex,hex,hex]);
        const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255),reflection=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
        near(checkpointInkAt(state.field,[zone],zone.x+(zone.zoneType==='checkpoint'?.1494:.146),zone.z),reflection);
      }
    }
  }finally{view?.dispose();CanvasSceneRenderer.prototype.render=originalRender;dom.restore();}
});
test('selection size fits a small sphere and is invariant under object yaw',()=>{
  const ball=selectionFootprintV17({type:'ball',radius:.02});near(ball.rx,.0225);near(ball.rz,.0225);
  const bounds=new THREE.Box3(new THREE.Vector3(-.1,0,-.16),new THREE.Vector3(.1,.2,.16));
  const expected=selectionFootprintV17({},bounds);
  for(let yaw=0;yaw<Math.PI*2;yaw+=.07)assert.deepEqual(selectionFootprintV17({rotation:yaw},bounds),expected);
  near(expected.rx,.104);near(expected.rz,.164);
});
test('legacy scaled objects keep a world-sized selection ring and a local-space center',()=>{
  const bounds=new THREE.Box3(new THREE.Vector3(-.03,0,-.12),new THREE.Vector3(.17,.2,.2));
  for(const scale of [.25,.5,2,5]){
    const ball=selectionFootprintV17({type:'ball',radius:.025,scale});near(ball.rx,.025*scale+.0025);near(ball.rz,ball.rx);
    const box=selectionFootprintV17({scale},bounds);near(box.rx,.1*scale+.004);near(box.rz,.16*scale+.004);
    // scene.localToWorld applies the root scale to this center once.
    near(box.x,.07);near(box.z,.04);
    for(const rotation of [0,Math.PI/3,Math.PI/2,Math.PI])assert.deepEqual(selectionFootprintV17({scale,rotation},bounds),box);
  }
});
test('checkpoint number stays inside the circle and clears a central black strip',()=>{
  for(const points of [[[-1,0],[1,0]],[[0,-1],[0,1]],[[-1,-1],[1,1]]]){
    const label=checkpointLabelOffsetV17(checkpoint,[{points,width:.02}]);
    assert.ok(label.size<.075,'number is below one quarter of zone diameter');
    for(const dx of [-.5,.5])for(const dz of [-.5,.5])assert.ok(Math.hypot(label.x+dx*label.size,label.z+dz*label.size)<.15,'even the transparent label plane is inside the circle');
    const [a,b]=points,dist=Math.abs((b[0]-a[0])*(a[1]-label.z)-(a[0]-label.x)*(b[1]-a[1]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
    assert.ok(dist>.01+label.size*.34,'number does not intersect route ink');
  }
});
test('Russian terminal labels are centered, with a rounded rectangle and an open thick rim',()=>{
  for(const zoneType of ['start','finish']){
    const def={...checkpoint,zoneType},model=createFieldZoneDecal(def),label=model.userData.zoneLabel,rim=model.userData.zoneOutline;
    assert.equal(label.userData.checkpointText,zoneType==='start'?'СТАРТ':'ФИНИШ');near(label.position.x,0);near(label.position.z,0);
    assert.equal(label.material.color.getHex(),rim.material.color.getHex());assert.ok(zoneShapeV17(def).rim>.006);
    model.updateMatrixWorld(true);const ray=new THREE.Raycaster(new THREE.Vector3(0,1,0),new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObject(rim).length,0,'border has a real open center');
    ray.ray.origin.x=.146;assert.ok(ray.intersectObject(rim).length>0,'8 mm rim is actual geometry');
    ray.ray.origin.set(.149,1,.149);assert.equal(ray.intersectObject(rim).length,0,'rounded corner stays clear');
  }
});
test('rounded terminal trigger agrees with corners and swept crossings, including rotated zones',()=>{
  const zone={...checkpoint,zoneType:'start'};
  assert.equal(fieldZoneContainsPoint({x:.14,z:.14},zone),false);
  assert.equal(fieldZoneContainsPoint({x:.14,z:0},zone),true);
  near(fieldZoneSegmentEntry({x:-1,z:0},{x:1,z:0},zone),.425);
  assert.equal(fieldZoneSegmentEntry({x:.146,z:.13},{x:.146,z:.2},zone),null);
  const rotated={...zone,rotation:Math.PI/2,width:.4,depth:.2};
  assert.equal(fieldZoneContainsPoint({x:0,z:.19},rotated),true);assert.equal(fieldZoneContainsPoint({x:.19,z:0},rotated),false);
  near(zoneDistanceV17(zone,0,.15),0);
});
test('scaled terminal geometry, optical rim and swept trigger use the same world dimensions',()=>{
  for(const scale of [.25,.5,2,5])for(const rotation of [0,Math.PI/3]){
    const zone={...checkpoint,zoneType:'finish',x:.4,z:-.2,rotation,scale,inkEnabled:true};
    const world=(x,z)=>({x:zone.x+(Math.cos(rotation)*x+Math.sin(rotation)*z)*scale,z:zone.z+(-Math.sin(rotation)*x+Math.cos(rotation)*z)*scale});
    assert.equal(fieldZoneContainsPoint(world(.14,0),zone),true);assert.equal(fieldZoneContainsPoint(world(.151,0),zone),false);assert.equal(fieldZoneContainsPoint(world(.14,.14),zone),false);
    near(fieldZoneSegmentEntry(world(-1,0),world(1,0),zone),.425);
    near(zoneDistanceV17(zone,...Object.values(world(.15,0))),0);
    const border=world(.146,0),inside=world(.13,0);assert.ok(checkpointInkAt({},[zone],border.x,border.z)>0);assert.equal(checkpointInkAt({},[zone],inside.x,inside.z),null);
    const model=createFieldZoneDecal(zone);model.position.set(zone.x,0,zone.z);model.rotation.y=rotation;model.scale.setScalar(scale);model.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(new THREE.Vector3(border.x,1,border.z),new THREE.Vector3(0,-1,0));assert.ok(ray.intersectObject(model.userData.zoneOutline).length>0,'visible rim agrees with sensor ink');
    ray.ray.origin.set(inside.x,1,inside.z);assert.equal(ray.intersectObject(model.userData.zoneOutline).length,0);
  }
});
test('hiding checkpoint numbers and zones preserves ordered route completion',()=>{
  const zones=[{...checkpoint,id:'start',zoneType:'start',x:-.6},{...checkpoint,id:'one',x:0,sequence:1},{...checkpoint,id:'finish',zoneType:'finish',x:.6}];
  const state={field:{checkpointOrder:true},view:{checkpoints:false,checkpointNumbers:false},objects:zones,lines:[],sim:{x:-.6,z:0,time:0}};
  const model=createFieldZoneDecal(zones[1]);updateFieldZonePresentationV17(model,zones[1],state,1);assert.equal(model.visible,false);assert.equal(model.userData.zoneLabel.visible,false);
  resetCourse(state);updateCourse(state,{x:-.6,z:0},{x:.6,z:0},1);assert.deepEqual(state.sim.course.passed,['one']);assert.equal(state.sim.course.finished,true);
  state.view.checkpoints=true;updateFieldZonePresentationV17(model,zones[1],state,1);assert.equal(model.visible,true);assert.equal(model.userData.zoneLabel.visible,false);
});
test('optical terminal ink is independent of the overlay visibility and excludes text and circle helpers',()=>{
  const start={...checkpoint,zoneType:'start',color:'#299b79'},field={};
  const reflection=checkpointInkAt(field,[start],.146,0);assert.ok(reflection>0&&reflection<1);
  assert.equal(checkpointInkAt(field,[start],0,0),null,'label is never optical ink');
  assert.equal(checkpointInkAt(field,[{...start,inkEnabled:false}],.146,0),null);
  assert.equal(checkpointInkAt(field,[checkpoint],.149,0),null,'a virtual checkpoint does not confuse the follower');
});
test('new field controls and very light foam survive a field-file round trip without dimensional drift',()=>{
  for(const kind of ['articulated','parallel']){
    const state=createFieldPresetV9('arm-'+kind);state.view={checkpoints:false,checkpointNumbers:false};
    const document=parseFieldDocument(JSON.stringify(createFieldDocument(state)));
    near(document.field.tileSize,.1);assert.equal(document.view.checkpoints,false);assert.equal(document.view.checkpointNumbers,false);
    const cubes=document.objects.filter(o=>o.material==='foam');assert.equal(cubes.length,2);
    near(cubes.find(o=>o.width===.02).mass,.00028);near(cubes.find(o=>o.width===.05).mass,.004375);
    assert.ok(cubes.every(o=>o.suctionSurface==='sealed-top'));
  }
  const cube=makeFieldObject('foam-20','test');assert.equal(cube.material,'foam');
});
test('blue trajectory and contrast pass share one bounded reusable buffer',()=>{
  const feedback=createFieldFeedback(),points=Array.from({length:2000},(_,i)=>[i*.001,.002,0,i*.01]);
  feedback.update({view:{trail:true},sim:{trace:{points,stops:[],version:1}}},0);
  const core=feedback.group.getObjectByName('robot-motion-trace'),halo=feedback.group.getObjectByName('robot-motion-trace-contrast');
  assert.equal(core.geometry,halo.geometry);assert.equal(core.geometry.drawRange.count,1600);assert.ok(halo.userData.cpuLineWidth>core.userData.cpuLineWidth);
  assert.ok(core.material.color.b>core.material.color.r*2,'trace contrasts with a black route');
  feedback.update({view:{trail:false},sim:{}},10);assert.equal(feedback.group.getObjectByName('robot-trail').visible,false);feedback.dispose();
});
test('the actual CPU trace keeps a blue center above the black route rather than being painted over by its white halo',()=>{
  const dom=fakeDom(),renderer=new CanvasSceneRenderer({maxPixels:320*200});renderer.setSize(320,200);
  const feedback=createFieldFeedback();
  try{
    const scene=new THREE.Scene();scene.background=new THREE.Color('#f1f0e9');
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(1,.6),new THREE.MeshBasicMaterial({color:'#f1f0e9'}));floor.rotation.x=-Math.PI/2;scene.add(floor);
    const strip=new THREE.Mesh(new THREE.PlaneGeometry(.8,.025),new THREE.MeshBasicMaterial({color:'#252d3d'}));strip.rotation.x=-Math.PI/2;strip.position.y=.0001;scene.add(strip);
    const camera=new THREE.OrthographicCamera(-.5,.5,.3125,-.3125,.01,3);camera.position.set(0,2,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
    renderer.render(scene,camera);const before=renderer.pixels.slice();
    feedback.update({view:{trail:true},sim:{trace:{points:[[-.38,.002,0,0],[.38,.002,0,1]],stops:[],version:1}}},0);scene.add(feedback.group);renderer.render(scene,camera);
    let blue=0,blackBefore=0;
    for(let y=98;y<=101;y++)for(let x=45;x<275;x++){
      const i=(y*320+x)*4,p=renderer.pixels;if(before[i]<60&&before[i+1]<60)blackBefore++;
      if(p[i+2]>p[i]+60&&p[i+1]>p[i]+30)blue++;
    }
    assert.ok(blackBefore>500,'the measured pixels were originally black track');
    assert.ok(blue>250,'a continuous blue core remains after both passes');
  }finally{feedback.dispose();renderer.dispose();dom.restore();}
});
