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

function fakeDom(){
  const keys=['document','window','ResizeObserver','IntersectionObserver','requestAnimationFrame','cancelAnimationFrame'],before=new Map(keys.map(k=>[k,{own:Object.hasOwn(globalThis,k),value:globalThis[k]}]));
  const frames=new Map(),resizes=[],intersections=[];let serial=0,now=0,doc;
  class Node{
    constructor(){this.style={};this.dataset={};this.attrs={};this.events=new Map();this.children=[];this.clientWidth=280;this.clientHeight=220;this.width=1;this.height=1;this.putCount=0;this.classList={add(){},remove(){},toggle(){}};this.ownerDocument=doc;}
    setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k];}
    appendChild(node){this.children.push(node);node.parent=this;return node;}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
    addEventListener(k,fn){if(!this.events.has(k))this.events.set(k,new Set());this.events.get(k).add(fn);}removeEventListener(k,fn){this.events.get(k)?.delete(fn);}
    getRootNode(){return doc;}getBoundingClientRect(){return{left:0,top:0,width:this.clientWidth,height:this.clientHeight,right:this.clientWidth,bottom:this.clientHeight};}
    querySelector(){return null;}querySelectorAll(){return [];}setPointerCapture(){}releasePointerCapture(){}hasPointerCapture(){return false;}
    getContext(type){if(type!=='2d')return null;const node=this;return{createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData(image){node.image=image.data.slice();node.putCount++;},createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),fillRect(){},clearRect(){},beginPath(){},arc(){},fill(){},stroke(){},moveTo(){},lineTo(){},drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(node.width*node.height*4)})};}
  }
  doc=new Node();doc.hidden=false;doc.createElement=()=>new Node();const window=new Node();window.devicePixelRatio=1;
  Object.assign(globalThis,{document:doc,window,requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:class{constructor(fn){this.fn=fn;resizes.push(this);}observe(){}disconnect(){this.disconnected=true;}},IntersectionObserver:class{constructor(fn){this.fn=fn;intersections.push(this);}observe(){}disconnect(){this.disconnected=true;}}});
  return{Node,frames,resizes,intersections,doc,step(){now+=160;const work=[...frames.values()];frames.clear();work.forEach(fn=>fn(now));},restore(){for(const[k,v]of before){if(v.own)globalThis[k]=v.value;else delete globalThis[k];}}};
}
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

check('releasing a fast robot drag saves its target without resetting the in-flight contact solver',()=>{
  const d=fakeDom();try{
    const host=new d.Node(),starts=[],ends=[],state={robot:robotPresetConfig('user'),field:{width:1,depth:1,start:{x:0,z:0,yaw:0},snapEnabled:false},objects:[],lines:[],view:{},circuit:{powered:true},sim:{x:0,y:0,z:0,yaw:0,time:0,running:false}};
    const view=createView(host,{state,kind:'field',mini:true,onSelect:selected=>{state.selected=selected;},onStartChange:(pose,options)=>starts.push({pose,options}),onEditEnd:options=>ends.push(options)}),canvas=host.children[0];view.setCamera('top');d.step();
    const event=(type,x,y)=>({type,clientX:x,clientY:y,pointerId:1,pointerType:'mouse',button:0,preventDefault(){},stopPropagation(){}});
    const send=(type,x,y)=>[...canvas.events.get(type)].at(-1)(event(type,x,y));
    send('pointerdown',152,110);send('pointermove',212,110);send('pointerup',212,110);
    assert.equal(starts.length,1,'the real scene raycaster selected and dragged the robot');assert.equal(starts[0].options.preserveSim,true);assert.equal(ends.at(-1).preservePhysics,true);
    assert.ok(starts[0].pose.x>state.sim.x+.02,'a fast pointer does not teleport the body to its target');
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
  const label=one.getObjectByName('zone-sequence-number');assert.equal(label.userData.checkpointText,'12');near(label.geometry.parameters.width,.186);scene.add(one);r.render(scene,camera);const before=r.pixels.slice();
  let dark=0;for(let i=0;i<before.length;i+=4)if(before[i]===49&&before[i+1]===68&&before[i+2]===91)dark++;assert.ok(dark>50,'the number is legible in raster pixels');
  const line=buildFieldAnnotation({id:'ink-under-label',points:[[-.3,0],[.3,0]],width:.02,color:'#29343d'},{objects:[]});scene.add(line);r.render(scene,camera);
  for(let i=0;i<before.length;i+=4)if(before[i]===49&&before[i+1]===68&&before[i+2]===91)assert.deepEqual([...r.pixels.slice(i,i+3)],[49,68,91],'real track ink never cuts across the sequence glyph');
  const withLine=r.pixels.slice();scene.remove(one);scene.add(two);r.render(scene,camera);assert.notDeepEqual(r.pixels,withLine,'different sequence numbers produce different pixels');
  const body=new THREE.Mesh(new THREE.BoxGeometry(.12,.025,.12),new THREE.MeshBasicMaterial({color:'#e36b52'}));body.position.y=.0125;scene.add(body);scene.remove(two);r.render(scene,camera);const robot=r.pixels.slice();scene.add(two);r.render(scene,camera);
  let covered=0;for(let i=0;i<robot.length;i+=4)if(robot[i]===227&&robot[i+1]===107&&robot[i+2]===82){covered++;assert.deepEqual([...r.pixels.slice(i,i+3)],[227,107,82]);}assert.ok(covered>1000);
  measurements.checkpointGlyphPixels=dark;r.dispose();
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
    assert.ok(stats.triangles<(mini?28000:45000));model.update({robot:config,sim:{wheelAngleL:.8,wheelAngleR:-.4,servoAngle:20}},false);
    near(model.parts.get('wheelLeft').getObjectByName('spin').rotation.x,-.8);near(model.parts.get('wheelRight').getObjectByName('spin').rotation.x,.4);
    const servo=model.parts.get('servo')?.getObjectByName('servo-hinge');if(servo)near(servo.rotation.y,-70*Math.PI/180);
    assert.ok(original.parent,'part hierarchy remains available for construction state');measurements.robotDetail[id+(mini?'-mini':'-field')]=stats;
  }
  const full=createRobotModel(robotPresetConfig('user'),false);assert.equal(full.group.userData.renderDetailV15,undefined,'the constructor keeps its full manufacturing CAD');
});

check('basketball channels are wider dark geometry that stays visible in a small real render',()=>{
  const ball=buildFieldObject({id:'basketball',type:'ball',surfacePattern:'basketball',radius:.121,material:'rubber',color:'#ca743d'}),seams=[];ball.traverse(n=>{if(n.name==='ball-seam')seams.push(n);});assert.equal(seams.length,3);near(seams[0].geometry.parameters.radius,.121*.018);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f0f3f7');scene.add(ball);const camera=new THREE.PerspectiveCamera(32,1,.01,4);camera.position.set(.35,.35,.45);camera.lookAt(0,.121,0);const r=renderer(160,160);r.render(scene,camera);
  let grooves=0;for(let i=0;i<r.pixels.length;i+=4)if(r.pixels[i]<85&&r.pixels[i+1]<85&&r.pixels[i+2]<95)grooves++;assert.ok(grooves>90,'dark channels remain readable at catalogue resolution');measurements.basketballGroovePixels=grooves;r.dispose();
});

after(()=>{
  const paths=['src/scene.js','src/canvas-renderer.js','src/component-preview.js','src/render-detail-v15.js','src/track-surface-v15.js','src/field-feedback-v12.js','src/field-appearance-v11.js','qa/rendering-v15.test.mjs'];
  mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/rendering-v15.json',JSON.stringify({revision:15,suite:'rendering',passed:checks.length,failed:failures.length,checks,failures,measurements,physicalDeviceTest:false,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))},null,2)+'\n');
});
