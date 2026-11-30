import nodeTest, {after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import * as THREE from 'three';
import {fieldMouseAction,selectionPivot,pointerAxisCoordinate,resizedDimension,rotationDragAngle,canBeginFieldEdit,advanceFieldGesture} from '../src/field-interaction-v10.js';
import {buildFieldObject} from '../src/scene.js';
import {featureEdgeTopology} from '../src/model-edges.js';
import {makeFieldObject} from '../src/field-catalog-v9.js';
import {fieldDetailModelFactory} from '../src/field-ui-v9.js';
import {getFieldObjectExtents,rotateFieldObjectQuarter,fieldObjectShape} from '../src/field-properties-v10.js';
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const checks=[];
function test(name,fn){
 return nodeTest(name,async context=>{
  try{await fn(context);checks.push({name,passed:true});}
  catch(error){checks.push({name,passed:false,error:error.message});throw error;}
 });
}
after(()=>{
 const sources=['src/scene.js','src/field-interaction-v10.js','src/model-edges.js','src/field-properties-v10.js','src/field-catalog-v9.js','src/field-ui-v9.js','qa/field-interaction-v10.test.mjs'];
 const report={revision:10,passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,physicalDeviceTest:false,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});
 writeFileSync(new URL('../assets/validation/field-interaction-v10.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});

test('field mouse buttons keep selection, pan and orbit independent',()=>{
 assert.equal(fieldMouseAction(0),'edit');assert.equal(fieldMouseAction(1),'pan');assert.equal(fieldMouseAction(2),'orbit');
 assert.equal(fieldMouseAction(0,'camera'),'orbit');assert.equal(fieldMouseAction(2,'draw'),'orbit');assert.equal(fieldMouseAction(4),null);
});
test('camera pivot is actual selected bounds, robot, or exact field centre',()=>{
 const state={sim:{x:.2,y:.03,z:-.4},objects:[{id:'book',type:'book',x:.5,z:.6,y:.01,height:.06}]};
 assert.deepEqual(selectionPivot(state,null),{x:0,y:0,z:0});assert.deepEqual(selectionPivot(state,{kind:'robot',id:'robot'}),{x:.2,y:.09,z:-.4});
 assert.deepEqual(selectionPivot(state,{kind:'object',id:'book'}),{x:.5,y:.04,z:.6});
 const b=new THREE.Box3(new THREE.Vector3(.4,.01,.4),new THREE.Vector3(.6,.21,.8));const p=selectionPivot(state,{kind:'object',id:'book'},b);near(p.x,.5);near(p.y,.11);near(p.z,.6);
});
test('axis projection uses a stable closest point and rejects parallel rays',()=>{
 near(pointerAxisCoordinate({x:2,y:1,z:5},{x:0,y:-1,z:-5},{x:0,y:0,z:0},{x:1,y:0,z:0}),2);
 assert.equal(pointerAxisCoordinate({x:1,y:0,z:0},{x:1,y:0,z:0},{x:0,y:0,z:0},{x:1,y:0,z:0}),null);
});
test('sizing accepts up to five metres with one-centimetre snap and positive dimensions',()=>{
 near(resizedDimension(.12,.037,{symmetric:false,snap:true}),.16);near(resizedDimension(.12,5,{symmetric:false}),5);
 near(resizedDimension(.12,-5,{symmetric:false}),.005);near(resizedDimension(.12,-.04,{sign:-1,symmetric:false}),.16);
});
test('rotation is signed around the requested world axis and supports quarter-turn snap',()=>{
 const center={x:0,y:0,z:0},axis={x:0,y:1,z:0};near(rotationDragAngle({x:0,y:0,z:1},{x:1,y:0,z:0},center,axis),Math.PI/2);
 near(rotationDragAngle({x:0,y:0,z:1},{x:.95,y:0,z:.1},center,axis,{snap:true,step:Math.PI/2}),Math.PI/2);
});
test('editor lock blocks transforms independently of physical mobility',()=>{
 assert.equal(canBeginFieldEdit({object:{type:'wall',locked:true,editLocked:false}}),true);
 assert.equal(canBeginFieldEdit({object:{type:'ball',locked:false,editLocked:true}}),false);
 assert.equal(canBeginFieldEdit({object:{},touchCount:2}),false);assert.equal(canBeginFieldEdit({object:{},button:2}),false);
});
test('clicks do not create edits; threshold and cancellation close one transaction',()=>{
 let g={startX:100,startY:100,threshold:6};g=advanceFieldGesture(g,{type:'move',x:102,y:101});assert.equal(g.begin,false);
 g=advanceFieldGesture(g,{type:'move',x:110,y:100});assert.equal(g.begin,true);assert.equal(g.editing,true);
 g=advanceFieldGesture(g,{type:'cancel'});assert.equal(g.end,true);g=advanceFieldGesture(g,{type:'up'});assert.equal(g.end,false);
 const click=advanceFieldGesture({startX:0,startY:0},{type:'up'});assert.equal(click.end,false);
});
test('adding a second finger ends an edit without starting another one',()=>{
 const result=advanceFieldGesture({editing:true,startX:0,startY:0},{type:'move',x:30,y:30,touchCount:2});assert.equal(result.end,true);assert.equal(result.begin,false);assert.equal(result.finished,true);
});
test('all visible field solids receive crease edges; curved surfaces are not a triangle wireframe',()=>{
 for(const id of ['block-wood','ramp-30','arch-garage','book-ozhegov','can-330-empty']){
  const model=buildFieldObject(makeFieldObject(id,'test'));let edges=0;model.traverse(n=>{if(n.userData.featureEdges)edges++;});assert.ok(edges>0,id);
 }
 const sphere=new THREE.SphereGeometry(.03,32,20),topology=featureEdgeTopology(sphere,26);assert.ok(topology.feature.length<200);assert.ok(topology.smooth.length>0);
});
test('cup render has the same real recess and overall size as the shared descriptor',()=>{
 const def=makeFieldObject('cup-inverted','cup'),profile=fieldObjectShape(def).cup;
 const model=buildFieldObject(def);model.updateMatrixWorld(true);
 const bounds=new THREE.Box3();model.traverse(n=>{if(n.isMesh&&n.name!=='contact-shadow'){n.geometry.computeBoundingBox();bounds.union(n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld));}});
 const size=bounds.getSize(new THREE.Vector3());near(size.x,def.width,.0003);near(size.y,def.height,2e-6);near(size.z,def.depth,2e-6);
 const cast=x=>new THREE.Raycaster(new THREE.Vector3(x,.2,0),new THREE.Vector3(0,-1,0)).intersectObject(model,true)[0]?.point.y;
 near(cast(profile.centerX),profile.bodyHeight,2e-6);near(cast(profile.centerX+(profile.footInnerRadius+profile.footOuterRadius)/2),def.height,2e-6);
});
test('arch has a continuous passage, with no invisible wall in its opening',()=>{
 const model=buildFieldObject({type:'arch',id:'arch',width:.3,depth:.12,height:.2,material:'wood',locked:true});model.updateMatrixWorld(true);
 const cast=y=>new THREE.Raycaster(new THREE.Vector3(0,y,1),new THREE.Vector3(0,0,-1)).intersectObject(model,true);
 assert.equal(cast(.12).length,0);assert.ok(cast(.18).length>0);
});
test('detail preview follows book quarter turns around its centre, independently of field placement',()=>{
 const original=makeFieldObject('book-ozhegov','preview',{x:2,y:.4,z:-3}),snapshot=JSON.stringify(original);
 for(const axis of ['x','y','z']){
  const rotated=rotateFieldObjectQuarter(original,axis),model=fieldDetailModelFactory(rotated),bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),expected=getFieldObjectExtents(rotated);
  near(size.x,expected.width,.0002);near(size.y,expected.height,.0002);near(size.z,expected.depth,.0002);
  const center=bounds.getCenter(new THREE.Vector3());assert.ok(center.length()<.0002,'rotation pivot remains at the local centre');
  assert.equal(model.getObjectByName('contact-shadow'),undefined,'floor shadow cannot inflate the preview bounds');
 }
 assert.equal(JSON.stringify(original),snapshot,'building a preview never modifies the field object');
});
test('detail preview applies legacy yaw and scale while catalog geometry stays canonical',()=>{
 const spec={type:'block',id:'yaw-preview',width:.12,height:.08,depth:.2,rotation:Math.PI/2,scale:1.5};
 const preview=new THREE.Box3().setFromObject(fieldDetailModelFactory(spec)).getSize(new THREE.Vector3());
 near(preview.x,.3);near(preview.y,.12);near(preview.z,.18);
 const canonical=buildFieldObject(spec),body=canonical.userData.dynamicBody;
 near(body.quaternion.x,0);near(body.quaternion.y,0);near(body.quaternion.z,0);near(body.quaternion.w,1);
});
