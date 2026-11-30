import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {drawingStrokeBoundsV21,drawingFrameV21,drawingPreviewKindsV21} from '../src/drawing-view-v21.js';
import {componentSolidBoundsV21,previewFramingRadius} from '../src/component-preview.js';

const checks=[];
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
check('drawing frame uses actual world ink, including a first contact dot and elevated strokes',()=>{
  assert.equal(drawingStrokeBoundsV21({points:[]}),null);
  const dot=drawingStrokeBoundsV21({points:[[.1,.02,-.2]]});assert.equal(dot.count,1);assert.equal(dot.minZ,-.2);
  const ink=drawingStrokeBoundsV21({points:[[-.1,0,-.2],[.2,.1,.3],[Infinity,0,0],[1,2]]});assert.equal(ink.count,2);
  const frame=drawingFrameV21([dot,ink],2);assert.ok(frame.width/frame.depth===2);assert.equal(frame.count,3);assert.ok(frame.x-frame.width/2<ink.minX&&frame.x+frame.width/2>ink.maxX);
});
check('pen tool automatically substitutes drawing while preserving authored observer choices',()=>{
  const state={tab:'field',layout:{previews:{field:['electronics','robot']}},robot:{manipulator:{tool:'gripper'}}};
  assert.deepEqual(drawingPreviewKindsV21(state),['electronics','robot']);state.robot.manipulator.tool='pen';assert.deepEqual(drawingPreviewKindsV21(state),['drawing','robot']);assert.deepEqual(state.layout.previews.field,['electronics','robot']);
  state.robot.manipulator.tool='suction';assert.deepEqual(drawingPreviewKindsV21(state),['electronics','robot']);
});
check('catalogue camera fits only visible solids; ground shadows no longer shrink the object',()=>{
  const group=new THREE.Group(),solid=new THREE.Mesh(new THREE.BoxGeometry(.03,.03,.03),new THREE.MeshBasicMaterial()),shadow=new THREE.Mesh(new THREE.PlaneGeometry(.30,.30),new THREE.MeshBasicMaterial());shadow.name='contact-shadow';shadow.rotation.x=-Math.PI/2;group.add(solid,shadow);
  const bounds=componentSolidBoundsV21(group),size=bounds.getSize(new THREE.Vector3());assert.ok(Math.abs(size.x-.03)<1e-8);assert.ok(Math.abs(size.z-.03)<1e-8);
  const small=previewFramingRadius({id:'foam-20',type:'block',material:'foam'},Math.sqrt(3)*.02/2,true),large=previewFramingRadius({id:'foam-50',type:'block',material:'foam'},Math.sqrt(3)*.05/2,true);assert.equal(small,large);
  group.traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
});
after(()=>{const paths=['src/drawing-view-v21.js','src/drawing-view-v21.css','src/component-preview.js','src/scene.js','src/main.js','src/pen-strokes-v16.js','qa/drawing-v21.test.mjs'];writeFileSync('assets/validation/drawing-v21.json',JSON.stringify({revision:21,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256:Object.fromEntries(paths.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))},null,2)+'\n');});
