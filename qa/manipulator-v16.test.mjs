import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {createManipulatorConfig,normalizeManipulator,createManipulatorModel,getManipulatorPose,getManipulatorToolPose,getManipulatorCollisionBoxes,setManipulatorTool,setManipulatorToolActive,stepManipulator,MANIPULATOR_TOOLS,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {manipulatorControlsHTML,updateManipulatorControls} from '../src/manipulator-ui-v15.js';
import {normalizeProgramV14,stepProgramV14} from '../src/program-runtime-v14.js';
const checks=[],failures=[],measurements={geometry:{}};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(e){failures.push({name,error:e.message});throw e;}});
const near=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`),vectorNear=(a,b,epsilon=1e-7)=>assert.ok(a.distanceTo(b)<=epsilon,`${a.toArray()} != ${b.toArray()}`);
const robotFor=(kind='parallel',tool='gripper')=>({manipulator:{...createManipulatorConfig(kind),tool}});
const localBounds=frame=>{const bounds=new THREE.Box3(),inverse=frame.matrixWorld.clone().invert();frame.traverse(mesh=>{if(!mesh.isMesh||mesh.userData.decorative)return;mesh.geometry.computeBoundingBox();bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));});return bounds;};

check('serial wrist pitch is relative to the forearm, with coaxial shoulder/elbow/wrist bearings',()=>{
 const robot=robotFor('articulated');
 for(const yaw of [-70,0,65])for(const shoulder of [5,35,70])for(const elbow of [-40,10,70])for(const wrist of [-30,0,40]){
  robot.manipulator.angles=[yaw,shoulder,elbow,wrist];const p=getManipulatorPose(robot),relative=p.foreRotation.clone().invert().multiply(p.toolRotation),expected=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2+wrist*Math.PI/180);
  near(Math.abs(relative.dot(expected)),1);const shaft=new THREE.Vector3(1,0,0).applyQuaternion(p.rotation);
  for(const box of getManipulatorCollisionBoxes(robot).filter(b=>['arm-shoulder','arm-elbow','arm-wrist'].includes(b.id)))vectorNear(new THREE.Vector3(1,0,0).applyQuaternion(new THREE.Quaternion().fromArray(box.quaternion)),shaft);
 }
});
check('both parallel stages are closed four-bar linkages with fixed equal rods and vertical couplers',()=>{
 const robot=robotFor();
 for(const yaw of [-60,0,50])for(const shoulder of [5,35,70])for(const elbow of [-30,20,60])for(const wrist of [-45,0,70]){
  robot.manipulator.angles=[yaw,shoulder,elbow,wrist];const p=getManipulatorPose(robot);assert.equal(p.linkages.length,4);vectorNear(p.axis,new THREE.Vector3(0,-1,0));
  for(const loop of p.linkages){const [A,B,C,D]=loop.points;near(A.distanceTo(B),loop.stage==='upper'?.135:.147);near(C.distanceTo(D),A.distanceTo(B));vectorNear(B.clone().sub(A),C.clone().sub(D));vectorNear(D.clone().sub(A),new THREE.Vector3(0,.030,0));vectorNear(C.clone().sub(B),new THREE.Vector3(0,.030,0));
   const spec=getManipulatorCollisionBoxes(robot).find(b=>b.id==='arm-parallel-'+loop.id),center=new THREE.Vector3().fromArray(spec.center),q=new THREE.Quaternion().fromArray(spec.quaternion),half=(spec.size[1]-.012)/2;
   vectorNear(new THREE.Vector3(0,-half,0).applyQuaternion(q).add(center),D);vectorNear(new THREE.Vector3(0,half,0).applyQuaternion(q).add(center),C);
  }
 }
});
for(const kind of ['articulated','parallel'])for(const tool of ['gripper','suction','pen'])check(`${kind}/${tool}: real visible solids follow contact frames, TCP, and the geometry budget`,()=>{
 const robot=robotFor(kind,tool),model=createManipulatorModel(robot,true);robot.manipulator.angles=kind==='parallel'?[35,25,5,40]:[35,25,45,20];
 model.update({robot,sim:{x:.7,y:.09,z:-.2,yaw:.35}});model.group.updateMatrixWorld(true);
 const modelInverse=model.group.matrixWorld.clone().invert();
 for(const spec of getManipulatorCollisionBoxes(robot)){
  const frame=model.group.getObjectByName(spec.id);assert.ok(frame,spec.id);const matrix=modelInverse.clone().multiply(frame.matrixWorld),position=new THREE.Vector3(),quaternion=new THREE.Quaternion(),scale=new THREE.Vector3();matrix.decompose(position,quaternion,scale);vectorNear(position,new THREE.Vector3().fromArray(spec.center));near(Math.abs(quaternion.dot(new THREE.Quaternion().fromArray(spec.quaternion))),1);
  const bounds=localBounds(frame),min=bounds.min.toArray(),max=bounds.max.toArray();spec.size.forEach((size,i)=>{assert.ok(min[i]>=-size/2-1e-6&&max[i]<=size/2+1e-6,`${spec.id}: geometry is covered by the contact shape`);assert.ok(max[i]-min[i]>=size*.70,`${spec.id}: contact shape fits the visible geometry`);});
 }
 const p=getManipulatorPose(robot),toolPose=getManipulatorToolPose(robot),end=getManipulatorCollisionBoxes(robot).filter(b=>b.id.startsWith(tool==='gripper'?'arm-finger-':tool==='suction'?'arm-suction-cup':'arm-pen-tip'));
 near(p.toolMount.distanceTo(p.tcp),MANIPULATOR_TOOLS.find(t=>t.id===tool).length);vectorNear(p.tcp,toolPose.tcp);
 for(const spec of end){const tip=new THREE.Vector3(0,-spec.size[1]/2,0).applyQuaternion(new THREE.Quaternion().fromArray(spec.quaternion)).add(new THREE.Vector3().fromArray(spec.center));near(tip.clone().sub(p.tcp).dot(p.axis),0);}
 let triangles=0,meshes=0;const unique=new Set();model.group.traverse(n=>{if(n.isMesh){meshes++;triangles+=(n.geometry.index?.count||n.geometry.attributes.position.count)/3;unique.add(n.geometry);}});assert.ok(triangles<20000);assert.ok(meshes<230);measurements.geometry[kind+'/'+tool]={triangles,meshes,uniqueGeometries:unique.size,contactParts:getManipulatorCollisionBoxes(robot).length};
});
check('normalization preserves tool state; invalid tools cannot enable an invented device',()=>{
 for(const kind of ['articulated','parallel'])for(const tool of ['gripper','suction','pen']){const robot=robotFor(kind);assert.equal(setManipulatorTool(robot,tool),tool!=='gripper');assert.equal(robot.manipulator.toolActive,false);setManipulatorToolActive(robot,true);assert.equal(robot.manipulator.toolActive,true);if(tool==='gripper')assert.equal(robot.manipulator.targetGripper,0);assert.deepEqual(normalizeManipulator(JSON.parse(JSON.stringify(robot.manipulator))),robot.manipulator);setManipulatorToolActive(robot,false);if(tool==='gripper')assert.equal(robot.manipulator.targetGripper,1);}
 const robot=robotFor();assert.equal(setManipulatorTool(robot,'laser'),false);assert.equal(robot.manipulator.tool,'gripper');assert.equal(normalizeManipulator({...robot.manipulator,tool:'unknown'}).tool,'gripper');assert.equal(normalizeManipulator({...robot.manipulator,toolActive:'false'}).toolActive,false);
});
check('actual main control bridge preserves the last fractional gripper command after tool selection or activation',()=>{
 const source=readFileSync('src/main.js','utf8'),start=source.indexOf('function programDriveStep('),end=source.indexOf('\nfunction ',start+5);assert.ok(start>=0&&end>start);
 let sequence=0;const v=value=>({type:'asa_number',fields:{VALUE:value}}),n=(type,inputs={},fields={})=>({id:'grip-order-'+(++sequence),type,inputs,fields,body:[],elseBody:[]});
 const select=()=>n('asa_robot_tool',{},{TOOL:'gripper'}),active=on=>n('asa_robot_tool_active',{},{ACTIVE:on?'ON':'OFF'}),grip=value=>n('asa_robot_gripper',{GRIPPER:v(value)});
 const cases=[
  {name:'select then fractional grip',blocks:[select(),grip(40)],expected:.4},
  {name:'activate then fractional grip',blocks:[active(true),grip(40)],expected:.4},
  {name:'deactivate then fractional grip',blocks:[active(false),grip(40)],expected:.4},
  {name:'fractional grip then activate',blocks:[grip(40),active(true)],expected:0},
  {name:'fractional grip then deactivate',blocks:[grip(40),active(false)],expected:1}
 ];
 measurements.controlBridge=[];
 for(const sample of cases){
  const state={robot:robotFor(),sim:{running:true,time:0},program:normalizeProgramV14({control:'simple',workspace:{setup:[...sample.blocks,n('asa_wait',{TIME:v(10)},{UNIT:'SECONDS'})],loop:[]}})};
  const context={...MAIN_DEPENDENCIES_V17,state,stepProgramV14,MANIPULATOR_LIMITS,setManipulatorTool,setManipulatorToolActive,clamp:(x,a,b)=>Math.max(a,Math.min(b,Number(x)||0)),stop(){state.sim.running=false;},toast(){}};
  vm.createContext(context);vm.runInContext(source.slice(start,end),context);
  // The VM retains its actuator state while waiting. Reapply the real bridge
  // for several physics ticks so a stale ON/OFF cannot silently overwrite it.
  for(let i=0;i<12;i++){const drive=context.programDriveStep(1/120);state.sim.time+=1/120;assert.equal(drive.error,null);near(drive.armGripper,sample.expected);near(state.robot.manipulator.targetGripper,sample.expected);}
  measurements.controlBridge.push({case:sample.name,expected:sample.expected,actual:state.robot.manipulator.targetGripper,ticks:12});
 }
});
check('gripper contacts have the same gap as their visible fingers and closing/release intent',()=>{
 const robot=robotFor();
 for(const opening of [0,.2,.65,1]){robot.manipulator.gripper=opening;robot.manipulator.targetGripper=0;const pose=getManipulatorToolPose(robot),p=getManipulatorPose(robot),boxes=getManipulatorCollisionBoxes(robot),inverse=p.toolRotation.clone().invert(),left=boxes.find(b=>b.id==='arm-finger-left'),right=boxes.find(b=>b.id==='arm-finger-right');
  const a=new THREE.Vector3().fromArray(left.center).sub(p.toolMount).applyQuaternion(inverse),b=new THREE.Vector3().fromArray(right.center).sub(p.toolMount).applyQuaternion(inverse);near(b.x-a.x-left.size[0]/2-right.size[0]/2,pose.opening);assert.equal(pose.closing,true);
  robot.manipulator.targetGripper=1;assert.equal(getManipulatorToolPose(robot).closing,false);
 }
});
check('tool changes remove stale collision/visual parts and repeated animation reuses bounded geometry',()=>{
 const robot=robotFor(),model=createManipulatorModel(robot),seen=new Set();
 for(let i=0;i<36;i++){
  const tool=['gripper','suction','pen'][i%3];setManipulatorTool(robot,tool);model.update({robot,sim:{}});const expected=new Set(getManipulatorCollisionBoxes(robot).map(p=>p.id));
  for(const frame of model.group.children)if(frame.userData.collisionId)assert.ok(expected.has(frame.name),'no stale tool collider frame');
  assert.equal(model.group.getObjectByName('arm-finger-left')!==undefined,tool==='gripper');assert.equal(model.group.getObjectByName('arm-suction-cup')!==undefined,tool==='suction');assert.equal(model.group.getObjectByName('arm-pen-tip')!==undefined,tool==='pen');
  model.group.traverse(n=>{if(n.isMesh)seen.add(n.geometry);});
 }
 assert.ok(seen.size<110,`cached geometry remains bounded: ${seen.size}`);
 const geometry=new Set();model.group.traverse(n=>{if(n.geometry)geometry.add(n.geometry);});
 for(let i=0;i<120;i++){robot.manipulator.angles[0]=Math.sin(i/20)*30;model.update({robot,sim:{}});}
 model.group.traverse(n=>{if(n.geometry)assert.ok(geometry.has(n.geometry),'animation must reuse the original geometry');});
 measurements.cachedGeometryAcrossToolChanges=seen.size;
});
check('pen can reach the contact band without its tip crossing the mounting plane',()=>{
 const robot=robotFor('parallel','pen'),state={robot,sim:{}};robot.manipulator.targets=[0,70,60,0];
 for(let i=0;i<600;i++)stepManipulator(state,1/120);
 const tool=getManipulatorToolPose(robot);assert.ok(state.sim.armBlocked);assert.ok(tool.tcp.y>=.0002-1e-8);assert.ok(tool.tcp.y<tool.contactTolerance+.002,'pen reaches the surface rather than stopping centimetres above it');
});
check('controls expose all three functional tools without losing joint / hold bindings',()=>{
 for(const kind of ['articulated','parallel'])for(const tool of ['gripper','suction','pen']){
  const html=manipulatorControlsHTML(robotFor(kind,tool));for(const id of ['gripper','suction','pen'])assert.ok(html.includes(`data-arm-tool="${id}"`));assert.equal((html.match(/data-arm-joint="/g)||[]).length,kind==='articulated'?5:4);assert.ok(html.includes('data-arm-tool-active="true"'));assert.ok(html.includes('data-action="arm-hold"'));assert.ok(html.includes('data-arm-tcp'));assert.ok(html.includes('Не копия CAD'));
 }
});
check('real CPU raster distinguishes both mechanisms and all three tools with readable non-black housings',()=>{
 const previous=globalThis.document;globalThis.document={createElement:()=>({width:1,height:1,style:{},getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}})})};
 const renderer=new CanvasSceneRenderer({maxPixels:320*300});renderer.setSize(320,300);const snapshots=[];
 try{for(const kind of ['articulated','parallel'])for(const tool of ['gripper','suction','pen']){const scene=new THREE.Scene();scene.background=new THREE.Color('#f1f4f8');const model=createManipulatorModel(robotFor(kind,tool));scene.add(model.group);const camera=new THREE.PerspectiveCamera(35,320/300,.01,5);camera.position.set(.46,.32,.46);camera.lookAt(0,.14,-.1);renderer.render(scene,camera);let opaque=0,dark=0;for(let i=0;i<renderer.pixels.length;i+=4){const [r,g,b]=renderer.pixels.slice(i,i+3);if(r!==241||g!==244||b!==248)opaque++;if(Math.max(r,g,b)<45)dark++;}assert.ok(opaque>5000,'actual mechanical solid is visible');assert.equal(dark,0,'no perfectly black unlit mechanical bodies');snapshots.push(createHash('sha256').update(renderer.pixels).digest('hex'));}}
 finally{renderer.dispose();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
 assert.equal(new Set(snapshots).size,6,'six actual configurations produce distinct images');measurements.rasterHashes=snapshots;
});
after(()=>{
 const files=['src/manipulator-v15.js','src/manipulator-ui-v15.js','src/manipulator-v16.css','src/main.js','src/program-runtime-v14.js','qa/manipulator-v16.test.mjs'];
 writeFileSync('assets/validation/manipulator-v16.json',JSON.stringify({revision:16,passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256:Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')])),references:[{url:'https://docs.trossenrobotics.com/interbotix_xsarms_docs/specifications/rx150.html',usedFor:'Serial five-axis servo arrangement with independent wrist tilt and roll; authored geometry, not imported CAD.'},{url:'https://www.dobot-robots.com/products/education/magician.html',usedFor:'Parallel educational arm reference; authored dimensions and linkages.'},{url:'https://www.dobot-robots.com/service/faq/337.html',usedFor:'Interchangeable gripper, suction cup and pen holder.'}],scope:'Forward kinematics, closed parallel linkages, actual mesh/contact alignment, tool state and TCP, bounded resources, mounting-plane contact band, controls, actual CPU raster. Physical grasp integration is separately tested by physics-v16; this is not manufacturing CAD or hardware certification.',physicalDeviceTest:false},null,2)+'\n');
});
