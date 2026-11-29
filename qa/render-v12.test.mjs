import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {buildFieldObject} from '../src/scene.js';
import {createFieldMaterialTexture,fieldSurfaceMaterialV11,resolveFieldAppearance} from '../src/field-appearance-v11.js';
import {createFieldZoneDecal,createFieldStartMarker,createFieldFeedback} from '../src/field-feedback-v12.js';
import {FIELD_MATERIAL_PROFILES} from '../src/field-properties-v10.js';

const checks=[],near=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);
function test(name,fn){return nodeTest(name,async context=>{try{await fn(context);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{
  const sources=['src/scene.js','src/field-feedback-v12.js','src/field-appearance-v11.js','src/field-palette-v12.js','src/canvas-renderer.js','qa/render-v12.test.mjs'];
  const report={revision:12,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,physicalDeviceTest:false,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
  mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/render-v12.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});

function softwareRenderer(size=160){
  const previous=globalThis.document;
  globalThis.document={createElement:()=>({width:1,height:1,style:{},getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}})})};
  const renderer=new CanvasSceneRenderer({maxPixels:size*size});renderer.setSize(size,size);
  if(previous===undefined)delete globalThis.document;else globalThis.document=previous;
  return renderer;
}
function groundScene(){
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f2f4f7');
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({color:'#f2f4f7'}));floor.rotation.x=-Math.PI/2;scene.add(floor);
  const body=new THREE.Mesh(new THREE.BoxGeometry(.11,.026,.11),new THREE.MeshBasicMaterial({color:'#e36b52'}));body.position.y=.013;scene.add(body);
  const camera=new THREE.OrthographicCamera(-.25,.25,.25,-.25,.01,5);camera.position.set(.15,.7,.4);camera.lookAt(0,0,0);
  return {scene,camera};
}
function assertRobotPixelsUnchanged(before,after){
  let robotPixels=0,groundChanges=0;
  for(let i=0;i<before.length;i+=4){
    if(before[i]===227&&before[i+1]===107&&before[i+2]===82){robotPixels++;assert.deepEqual([...after.slice(i,i+3)],[227,107,82]);}
    else if(before[i]!==after[i]||before[i+1]!==after[i+1]||before[i+2]!==after[i+2])groundChanges++;
  }
  assert.ok(robotPixels>500,'the check covers a rendered low robot body');assert.ok(groundChanges>30,'the annotation is visible on the exposed floor');
}

test('saved legacy colours cannot override the chosen physical material',()=>{
  for(const material of ['wood','plastic','rubber','aluminium','paper']){
    const resolved=resolveFieldAppearance({type:'block',material,color:'#010105'});
    assert.equal(resolved.color,FIELD_MATERIAL_PROFILES[material].color);
    assert.equal(fieldSurfaceMaterialV11({type:'block',material,color:'#010105'}).userData.surfaceColor,resolved.color);
  }
  assert.equal(resolveFieldAppearance({type:'book',material:'paper',color:'#768c77'}).color,'#768c77','printed cover colour is still intentional');
  assert.equal(resolveFieldAppearance({type:'book',material:'wood',color:'#768c77'}).color,FIELD_MATERIAL_PROFILES.wood.color);
  assert.equal(resolveFieldAppearance({type:'ball',surfacePattern:'football',material:'rubber',color:'#eceee8'}).color,'#eceee8','sewn panel colours remain different even without a catalogue id');
});

test('all four old dark cans become readable painted aluminium with light metal lids',()=>{
  const finishes=['#8ec6d0','#e5b56c','#9dbacf','#dd9d84'];
  for(const [i,variantId] of ['can-330-empty','can-330-full','can-500-empty','can-500-full'].entries()){
    const model=buildFieldObject({id:variantId,variantId,type:'can',material:'aluminium',color:'#000000',radius:.03315,height:.1152}),shell=model.getObjectByName('can-smooth-shell'),lid=model.getObjectByName('can-lid');
    assert.equal(shell.material.userData.surfaceColor,finishes[i]);assert.ok(shell.material.metalness<.25,'painted surface is not an unlit mirror');
    const pixels=shell.material.map.image.data,mean=[0,0,0];for(let j=0;j<pixels.length;j+=4)for(let k=0;k<3;k++)mean[k]+=pixels[j+k]/(pixels.length/4);
    assert.ok(mean[0]*.2126+mean[1]*.7152+mean[2]*.0722>160&&Math.min(...mean)>90,`${variantId} preserves detail in shade`);assert.ok(lid.material.color.r>.65&&lid.material.color.g>.7);
    model.updateMatrixWorld(true);const size=new THREE.Box3().setFromObject(model.getObjectByName('rigid-visual')).getSize(new THREE.Vector3());near(size.x,.0663,1e-5);assert.ok(size.y<=.1152+1e-6);
  }
  assert.equal(resolveFieldAppearance({type:'can',material:'wood',variantId:'can-330-empty',color:'#000000'}).color,FIELD_MATERIAL_PROFILES.wood.color);
});

test('surface grain is low contrast, repeatable and scaled in metres',()=>{
  for(const type of ['wood','plastic','rubber','felt','aluminium','paper','clay','ceramic']){
    const texture=createFieldMaterialTexture(type,'#9ba9b4'),values=[];for(let i=0;i<texture.image.data.length;i+=4)values.push(texture.image.data[i]);
    const mean=values.reduce((a,b)=>a+b,0)/values.length,deviation=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length);
    assert.ok(deviation>.4,`${type} contains actual surface detail`);assert.ok(deviation<7,`${type} avoids high contrast bands`);
  }
  const small=createFieldMaterialTexture('wood','#c9a474',{span:[.08,.12]}),large=createFieldMaterialTexture('wood','#c9a474',{span:[.30,.12]});
  assert.notDeepEqual(small.image.data,large.image.data,'a wider board shows more fibres, not a stretched bitmap');
});

test('there is one start marker and the fallback has no raised square',()=>{
  const state={field:{start:{x:.2,z:-.4,yaw:.3}},objects:[]},marker=createFieldStartMarker(state);assert.ok(marker);near(marker.position.x,.2);near(marker.position.z,-.4);
  let meshes=0;marker.traverse(node=>{if(node.isMesh)meshes++;});assert.equal(meshes,0,'the default marker is open corner ink, never a floor slab');
  state.objects.push({id:'start',type:'zone',zoneType:'start',width:.3,depth:.3});assert.equal(createFieldStartMarker(state),null);
  state.objects[0].zoneType='finish';assert.ok(createFieldStartMarker(state));
});

test('CPU depth buffer keeps a ground zone below a low body while its exposed fill remains visible',()=>{
  const {scene,camera}=groundScene(),renderer=softwareRenderer();renderer.render(scene,camera);
  const before=renderer.pixels.slice(),depth=renderer.depth.slice(),zone=createFieldZoneDecal({id:'start',zoneType:'start',width:.3,depth:.3});scene.add(zone);renderer.render(scene,camera);
  assertRobotPixelsUnchanged(before,renderer.pixels);assert.deepEqual(renderer.depth,depth,'ground ink does not write an occluding depth plane');
  const box=new THREE.Box3().setFromObject(zone);assert.ok(box.max.y<.001);assert.equal(zone.userData.zoneSurface.material.depthTest,true);
});

test('trace follows recorded 3D terrain positions, reuses buffers, stops collecting visual work when hidden, and resets',()=>{
  const feedback=createFieldFeedback(),state={view:{trail:true},sim:{trace:{points:[[0,.002,0,0],[.03,.012,-.04,1]],stops:[[.03,.012,-.04,1]],version:1}}};feedback.update(state,0);
  const line=feedback.group.getObjectByName('robot-motion-trace'),stops=feedback.group.getObjectByName('robot-stop-dots'),position=line.geometry.attributes.position;
  near(position.getX(1),.03);near(position.getY(1),.012);near(position.getZ(1),-.04);assert.equal(stops.count,1);
  const matrix=new THREE.Matrix4();stops.getMatrixAt(0,matrix);near(matrix.elements[13],.0123,1e-6);
  const version=position.version;feedback.update(state,10);assert.equal(position.version,version,'unchanged trace does not upload another geometry');
  state.view.trail=false;state.sim.trace.points.push([.06,.022,-.08,2]);state.sim.trace.version++;feedback.update(state,20);assert.equal(position.version,version);assert.equal(line.parent.visible,false);
  state.view.trail=true;feedback.update(state,30);assert.equal(line.geometry.drawRange.count,3);assert.ok(position.version>version);
  state.sim.trace={points:[],stops:[],version:0};feedback.update(state,40);assert.equal(line.geometry.drawRange.count,0);assert.equal(stops.count,0);feedback.dispose();assert.equal(feedback.group.children.length,0);
});

test('trace and stop markers render on the field without painting through the robot',()=>{
  const {scene,camera}=groundScene(),renderer=softwareRenderer(),feedback=createFieldFeedback();renderer.render(scene,camera);const before=renderer.pixels.slice();
  feedback.update({view:{trail:true},sim:{trace:{points:[[-.2,.002,0,0],[.2,.002,0,1]],stops:[[.16,.002,0,1]],version:1}}},0);scene.add(feedback.group);renderer.render(scene,camera);
  assertRobotPixelsUnchanged(before,renderer.pixels);feedback.dispose();
});

test('line sensor footprints use actual sampled endpoints and distinguish dark line, light floor and unreadable height',()=>{
  const feedback=createFieldFeedback(),state={view:{lineSensors:false},sim:{lineSensorRays:[{origin:[.05,.03,-.1],end:[.05,.001,-.1],signal:true,readable:true},{origin:[-.05,.03,-.1],end:[-.05,.001,-.1],signal:false,readable:true}]}};
  feedback.update(state,0);assert.equal(feedback.group.getObjectByName('line-sensor-footprints').visible,false);
  state.view.lineSensors=true;feedback.update(state,10);const first=feedback.group.getObjectByName('line-sensor-0'),second=feedback.group.getObjectByName('line-sensor-1');
  const ray=first.getObjectByName('line-sensor-ray'),spot=first.getObjectByName('line-sensor-sample');near(ray.geometry.attributes.position.getY(0),.03);near(ray.geometry.attributes.position.getZ(1),-.1);near(spot.position.x,.05);near(spot.position.y,.0017);
  assert.notEqual(spot.material.color.getHex(),second.getObjectByName('line-sensor-sample').material.color.getHex());assert.equal(feedback.group.getObjectByName('line-sensor-2').visible,false);
  state.sim.lineSensorRays[0].readable=false;feedback.update(state,20);assert.ok(spot.material.opacity<.3);state.sim.lineSensorRays=[];feedback.update(state,30);assert.equal(first.visible,false);feedback.dispose();
});

test('finish feedback stays at the completed zone, fades while paused, does not replay, and resets cleanly',()=>{
  const feedback=createFieldFeedback(),state={view:{finishEffects:true},objects:[{id:'finish',width:.3,depth:.3}],sim:{time:2,experienceEvents:[{id:4,type:'finish',time:2,position:[.6,.03,-.9],objectId:'finish'}]}};
  feedback.update(state,100);const effect=feedback.group.getObjectByName('course-finish-effect');assert.equal(effect.visible,true);near(effect.position.x,.6);near(effect.position.y,.031);near(effect.position.z,-.9);
  feedback.update(state,800);assert.equal(feedback.isAnimating(),true);feedback.update(state,1601);assert.equal(effect.visible,false);assert.equal(feedback.isAnimating(),false);
  feedback.update(state,1700);assert.equal(effect.visible,false,'the same finish event never restarts a completed animation');
  state.view.finishEffects=false;state.sim.experienceEvents.push({id:5,type:'finish',time:2,position:[0,0,0]});feedback.update(state,2000);state.view.finishEffects=true;feedback.update(state,2100);assert.equal(effect.visible,false,'a disabled event is not replayed on enabling');
  state.sim.experienceEvents=[];feedback.update(state,2200);state.sim.experienceEvents=[{id:1,type:'finish',time:2,position:[0,0,0]}];feedback.update(state,2300);assert.equal(effect.visible,true,'a new simulation can emit fresh events');feedback.dispose();
});

test('trace geometry stays bounded even if an imported or old runtime trace exceeds its contract',()=>{
  const feedback=createFieldFeedback(),points=Array.from({length:4000},(_,i)=>[i*.001,.002,0,i*.01]),stops=Array.from({length:300},(_,i)=>[i*.01,.002,0,i]);
  feedback.update({view:{trail:true},sim:{trace:{points,stops,version:1}}},0);
  const trace=feedback.group.getObjectByName('robot-motion-trace');assert.equal(trace.geometry.drawRange.count,1600);assert.equal(trace.geometry.attributes.position.count,1600);near(trace.geometry.attributes.position.getX(0),2.4,1e-6);assert.equal(feedback.group.getObjectByName('robot-stop-dots').count,96);feedback.dispose();
});
