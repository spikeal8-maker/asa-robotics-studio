import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {createView,buildFieldObject,buildFieldAnnotation,stepEditorPhysics} from '../src/scene.js';
import {createFieldZoneDecal} from '../src/field-feedback-v12.js';
import {createComponentPreview} from '../src/component-preview.js';
import {createRobotModel} from '../src/robot-model.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {optimizeRobotViewV15} from '../src/render-detail-v15.js';
import {createTrackSurfaceSamplerV15} from '../src/track-surface-v15.js';

const checks=[],failures=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,message:error.message});throw error;}});
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

import {fakeDom} from './dom-harness-v16.mjs';

function renderer(width=240,height=220){const d=fakeDom();try{const r=new CanvasSceneRenderer({maxPixels:width*height});r.setSize(width,height);return r;}finally{d.restore();}}
function solidScene(){const scene=new THREE.Scene();scene.background=new THREE.Color('#f0f3f7');const floor=new THREE.Mesh(new THREE.PlaneGeometry(3,3),new THREE.MeshBasicMaterial({color:'#f4f3ee'}));floor.rotation.x=-Math.PI/2;scene.add(floor);return scene;}
function nonBackground(pixels){let count=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<170||pixels[i+1]<170||pixels[i+2]<170)count++;return count;}

check('field resize preserves the completed image until a new frame, and recovers from a zero-sized pane',()=>{
  const d=fakeDom();try{
    const host=new d.Node(),config=robotPresetConfig('user');config.parts={};
    const state={robot:config,field:{width:1,depth:1,gridStep:.3,start:{x:0,z:0,yaw:0}},objects:[{id:'block',type:'block',width:.12,depth:.12,height:.12,x:.15,z:0,y:0,material:'wood'}],lines:[],sim:{x:0,y:0,z:0,yaw:0},view:{},selected:null};
    const view=createView(host,{state,kind:'field',mini:true}),canvas=host.children[0];d.step();assert.ok(canvas.putCount>0);assert.ok(nonBackground(canvas.image)>80);
    for(const [width,height]of [[112,220],[0,0],[590,270],[215,96],[810,360]]){
      const backing=[canvas.width,canvas.height],count=canvas.putCount;host.clientWidth=width;host.clientHeight=height;d.resizes[0].fn();
      assert.deepEqual([canvas.width,canvas.height],backing,'ResizeObserver must not clear the visible image');d.step();
      if(width===0){assert.equal(canvas.putCount,count);assert.equal(d.frames.size,0,'collapsed panes stop work');}
      else{assert.ok(canvas.putCount>count);assert.ok(nonBackground(canvas.image)>20,'restored frame contains actual geometry');}
    }
    view.setActive(false);const draws=canvas.putCount;d.step();assert.equal(d.frames.size,0);assert.equal(canvas.putCount,draws);
    view.setActive(true);d.step();assert.ok(canvas.putCount>draws);view.dispose();assert.equal(d.frames.size,0);assert.ok(d.resizes[0].disconnected);assert.equal(host.children.length,0);
  }finally{d.restore();}
});

check('interactive component preview resumes after collapse without exposing a cleared backing store',()=>{
  const d=fakeDom();try{
    const host=new d.Node(),view=createComponentPreview(host,{component:{type:'ball',label:'Мяч'},mini:true,modelFactory:()=>new THREE.Mesh(new THREE.SphereGeometry(.05,20,12),new THREE.MeshStandardMaterial({color:'#d47c44'}))}),canvas=host.children[0];
    d.step();assert.ok(nonBackground(canvas.image)>100);let draws=canvas.putCount;
    host.clientWidth=host.clientHeight=0;d.resizes[0].fn();d.step();assert.equal(canvas.putCount,draws);assert.equal(d.frames.size,0);
    host.clientWidth=400;host.clientHeight=180;const previous=canvas.width;d.resizes[0].fn();assert.equal(canvas.width,previous);d.step();assert.ok(canvas.putCount>draws);assert.ok(nonBackground(canvas.image)>100);
    draws=canvas.putCount;view.setActive(false);d.step();assert.equal(canvas.putCount,draws);assert.equal(d.frames.size,0);view.dispose();assert.equal(d.frames.size,0);
  }finally{d.restore();}
});

check('a fast robot drag immediately follows its cursor and preserves swept contacts',()=>{
  const d=fakeDom();try{
    const host=new d.Node(),starts=[],ends=[],state={robot:robotPresetConfig('user'),field:{width:1,depth:1,start:{x:0,z:0,yaw:0},snapEnabled:false},objects:[],lines:[],view:{},circuit:{powered:true},sim:{x:0,y:0,z:0,yaw:0,time:0,running:false}};
    const view=createView(host,{state,kind:'field',mini:true,onSelect:selected=>{state.selected=selected;},onStartChange:(pose,options)=>starts.push({pose,options}),onEditEnd:options=>ends.push(options)}),canvas=host.children[0];view.setCamera('top');d.step();
    const event=(type,x,y)=>({type,clientX:x,clientY:y,pointerId:1,pointerType:'mouse',button:0,preventDefault(){},stopPropagation(){}});
    const send=(type,x,y)=>[...canvas.events.get(type)].at(-1)(event(type,x,y));
    send('pointerdown',152,110);send('pointermove',212,110);send('pointerup',212,110);
    assert.equal(starts.length,1,'the real scene raycaster selected and dragged the robot');assert.equal(starts[0].options.preserveSim,true);assert.equal(ends.at(-1).preservePhysics,true);
    near(state.sim.x,starts[0].pose.x,1e-6);near(state.sim.z,starts[0].pose.z,1e-6);assert.ok(state.sim.x>.05,'the body already reached the target in the pointer handler');
    for(let i=0;i<50;i++)stepEditorPhysics(state,1/60);
    near(state.sim.x,starts[0].pose.x,.004);near(state.sim.z,starts[0].pose.z,.004);view.dispose();
  }finally{d.restore();}
});

check('software renderer rejects non-finite and zero dimensions without destroying its previous frame',()=>{
  const r=renderer(),scene=solidScene(),camera=new THREE.PerspectiveCamera(40,240/220,.01,10);camera.position.set(0,1,1);camera.lookAt(0,0,0);r.render(scene,camera);const before=r.pixels;
  for(const size of [[0,0],[NaN,200],[200,Infinity],[-5,100]]){r.setSize(...size);assert.equal(r.pixels,before);assert.equal(r.renderWidth,240);assert.equal(r.renderHeight,220);}
  r.setSize(2000,1200);assert.ok(r.renderWidth*r.renderHeight<240*220+500);r.dispose();
});

check('checkpoint digits are actual visible transparent glyphs and remain behind a robot',()=>{
  const r=renderer(),scene=solidScene(),camera=new THREE.OrthographicCamera(-.18,.18,.165,-.165,.01,5);camera.position.set(0,1,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
  const one=createFieldZoneDecal({sequence:12,width:.3,depth:.3,zoneType:'checkpoint'}),two=createFieldZoneDecal({sequence:13,width:.3,depth:.3,zoneType:'checkpoint'});
  const label=one.getObjectByName('zone-sequence-number');assert.equal(label.userData.checkpointText,'12');one.updateMatrixWorld(true);
  // v17 uses a unit plane plus a local scale and moves the number clear of the
  // route. Measure its real world rectangle, not the PlaneGeometry primitive.
  const bounds=new THREE.Box3().setFromObject(label),size=bounds.getSize(new THREE.Vector3());near(size.x,.0705);near(size.z,.0705);assert.ok(size.x<.3/4,'the label remains below one quarter of the checkpoint diameter');
  const glyphRGB=label.material.color.getRGB(new THREE.Color(),THREE.SRGBColorSpace).toArray().map(value=>Math.round(value*255));
  const isGlyph=(pixels,i)=>glyphRGB.every((value,c)=>pixels[i+c]===value);
  assert.equal(label.material.color.getHex(),one.userData.zoneOutline.material.color.getHex(),'number and rim use the same current colour');
  scene.add(one);label.visible=false;r.render(scene,camera);const underLabel=r.pixels.slice();label.visible=true;r.render(scene,camera);const before=r.pixels.slice();
  const glyphPixels=[];for(let i=0;i<before.length;i+=4)if(isGlyph(before,i))glyphPixels.push(i);assert.ok(glyphPixels.length>50,'the smaller number is still legible in actual raster pixels');
  const a=bounds.min.clone().project(camera),b=bounds.max.clone().project(camera),screenX=v=>(v+1)*r.renderWidth/2,screenY=v=>(1-v)*r.renderHeight/2;
  const left=Math.ceil(Math.min(screenX(a.x),screenX(b.x)))+1,right=Math.floor(Math.max(screenX(a.x),screenX(b.x)))-1,top=Math.ceil(Math.min(screenY(a.y),screenY(b.y)))+1,bottom=Math.floor(Math.max(screenY(a.y),screenY(b.y)))-1;
  let transparent=0,samples=0;for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){const i=(y*r.renderWidth+x)*4;samples++;if([0,1,2,3].every(c=>before[i+c]===underLabel[i+c]))transparent++;}
  assert.ok(samples>1000&&transparent>samples*.45,'transparent glyph margins reveal the unchanged field instead of a solid label background');
  // Put real route ink THROUGH the relocated number so this remains an
  // overlap/depth test rather than two conveniently disjoint objects.
  const line=buildFieldAnnotation({id:'ink-under-label',points:[[-.3,label.position.z],[.3,label.position.z]],width:.02,color:'#29343d'},{objects:[]});scene.add(line);r.render(scene,camera);
  for(const i of glyphPixels)assert.deepEqual([...r.pixels.slice(i,i+3)],glyphRGB,'real track ink never cuts across the sequence glyph');
  const withLine=r.pixels.slice();scene.remove(one);r.render(scene,camera);let overlap=0;for(const i of glyphPixels)if(r.pixels[i]<80&&r.pixels[i+1]<80&&r.pixels[i+2]<90)overlap++;assert.ok(overlap>30,'the route really covers the tested glyph pixels when the label is absent');
  scene.add(two);r.render(scene,camera);assert.notDeepEqual(r.pixels,withLine,'different sequence numbers produce different pixels');
  const body=new THREE.Mesh(new THREE.BoxGeometry(.12,.025,.12),new THREE.MeshBasicMaterial({color:'#e36b52'}));body.position.set(label.position.x,.0125,label.position.z);scene.add(body);scene.remove(two);r.render(scene,camera);const robot=r.pixels.slice();scene.add(two);r.render(scene,camera);
  let covered=0;for(let i=0;i<robot.length;i+=4)if(robot[i]===227&&robot[i+1]===107&&robot[i+2]===82){covered++;assert.deepEqual([...r.pixels.slice(i,i+3)],[227,107,82]);}assert.ok(covered>1000);
  measurements.checkpointGlyphPixels=glyphPixels.length;measurements.checkpointGlyphWorldSize=[size.x,size.z];measurements.checkpointTransparentPixels=transparent;measurements.checkpointInkOverlapPixels=overlap;r.dispose();
});

check('ground tape follows a ground ramp but never jumps onto a ramp raised over an arch',()=>{
  const ground={id:'r',type:'ramp',x:0,z:0,y:0,width:.3,depth:.3,height:.06},raised={...ground,id:'roof-ramp',y:.18};
  near(createTrackSurfaceSamplerV15([ground])(0,0),.03);near(createTrackSurfaceSamplerV15([raised])(0,0),0);
  const line={id:'line',points:[[0,-.1],[0,.1]],width:.02},floorRibbon=buildFieldAnnotation(line,{objects:[raised]}),rampRibbon=buildFieldAnnotation(line,{objects:[ground]});
  for(let i=0;i<floorRibbon.geometry.attributes.position.count;i++)near(floorRibbon.geometry.attributes.position.getY(i),.00001);
  assert.equal(floorRibbon.material.depthWrite,false,'ink never becomes an occluding solid floor');
  assert.ok(rampRibbon.geometry.attributes.position.getY(0)>.04);
  const arch=buildFieldObject({id:'a',type:'arch',x:0,z:0,y:0,width:.3,depth:.15,height:.18,material:'wood'});arch.updateMatrixWorld(true);
  const under=new THREE.Raycaster(new THREE.Vector3(0,.08,.5),new THREE.Vector3(0,0,-1)).intersectObject(arch,true);assert.equal(under.length,0,'the painted layer stays inside the real open passage');
});

check('field CAD reduction keeps bounds and actuators, with substantially fewer triangles and draw objects',()=>{
  measurements.robotDetail={};
  for(const id of ['user','round'])for(const mini of [false,true]){
    const config=robotPresetConfig(id),model=createRobotModel(config,true),before=new THREE.Box3().setFromObject(model.group),original=model.parts.get('chassis').children[0];
    optimizeRobotViewV15(model,{mini});const after=new THREE.Box3().setFromObject(model.group),stats=model.group.userData.renderDetailV15;
    assert.ok(before.min.distanceTo(after.min)<.0001);assert.ok(before.max.distanceTo(after.max)<.0001);assert.ok(stats.triangles<stats.sourceTriangles*.3);assert.ok(stats.meshes<stats.sourceMeshes*.3);
    // v17 protects the real wheel windows and planar CAD surfaces. The old
    //28k/45k cap came from a centroid pass that welded nearby parts together.
    // The companion v17 pixel/occlusion/timing gates verify this higher budget.
    assert.ok(stats.triangles<(mini?55000:75000));model.update({robot:config,sim:{wheelAngleL:.8,wheelAngleR:-.4,servoAngle:20}},false);
    near(model.parts.get('wheelLeft').getObjectByName('spin').rotation.x,-.8);near(model.parts.get('wheelRight').getObjectByName('spin').rotation.x,.4);
    const servo=model.parts.get('servo')?.getObjectByName('servo-hinge');if(servo)near(servo.rotation.y,-70*Math.PI/180);
    assert.ok(original.parent,'part hierarchy remains available for construction state');measurements.robotDetail[id+(mini?'-mini':'-field')]=stats;
  }
  const full=createRobotModel(robotPresetConfig('user'),false);assert.equal(full.group.userData.renderDetailV15,undefined,'the constructor keeps its full manufacturing CAD');
});

check('basketball channels are wider dark geometry that stays visible in a small real render',()=>{
  const ball=buildFieldObject({id:'basketball',type:'ball',surfacePattern:'basketball',radius:.121,material:'rubber',color:'#ca743d'}),seams=[];ball.traverse(n=>{if(n.name==='ball-seam')seams.push(n);});assert.equal(seams.length,3);near(seams[0].geometry.parameters.width,.121*.046);assert.equal(seams[0].geometry.parameters.profile,'surface-channel');
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f0f3f7');scene.add(ball);const camera=new THREE.PerspectiveCamera(32,1,.01,4);camera.position.set(.35,.35,.45);camera.lookAt(0,.121,0);const r=renderer(160,160);r.render(scene,camera);
  let grooves=0;for(let i=0;i<r.pixels.length;i+=4)if(r.pixels[i]<85&&r.pixels[i+1]<85&&r.pixels[i+2]<95)grooves++;assert.ok(grooves>90,'dark channels remain readable at catalogue resolution');measurements.basketballGroovePixels=grooves;r.dispose();
});

after(()=>{
  const paths=['src/scene.js','src/canvas-renderer.js','src/component-preview.js','src/render-detail-v15.js','src/track-surface-v15.js','src/field-feedback-v12.js','src/field-appearance-v11.js','qa/rendering-v15.test.mjs','qa/dom-harness-v16.mjs'];
  mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/rendering-v15.json',JSON.stringify({revision:15,suite:'rendering',passed:checks.length,failed:failures.length,checks,failures,measurements,physicalDeviceTest:false,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))},null,2)+'\n');
});
