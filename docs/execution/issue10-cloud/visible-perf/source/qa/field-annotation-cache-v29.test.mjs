import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createView,buildFieldAnnotation} from '../src/scene.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createFieldPresetV9,makeFieldObject} from '../src/field-catalog-v9.js';
import {objectInkSurfaceV19} from '../src/field-surfaces-v19.js';
import {fakeDom} from './dom-harness-v16.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex'),checks=[],measurements={};
const paths=['src/field-annotation-cache-v29.js','src/scene.js','src/field-surfaces-v19.js','src/track-surface-v15.js','src/field-geometry-v8.js','src/field-properties-v10.js','src/field-authoring-v24.js','src/field-decal-projection-v23.js','src/field-catalog-v9.js','src/canvas-renderer.js','qa/dom-harness-v16.mjs','qa/field-annotation-cache-v29.test.mjs'];
const sources=Object.fromEntries(paths.map(path=>[path,sha(readFileSync(new URL('../'+path,import.meta.url)))]));
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function fixture({lines=[],objects=[],preset=null}={}){
 const dom=fakeDom(),getContext=dom.Node.prototype.getContext;
 // Layout/Canvas text is a boundary double here; native WebGL screenshots
 // separately check real text pixels. Geometry and scene lifecycle are real.
 dom.Node.prototype.getContext=function(type){const context=getContext.call(this,type);if(context&&type==='2d')Object.assign(context,{fillText(){},strokeRect(){}});return context;};
 const host=new dom.Node();host.clientWidth=128;host.clientHeight=100;
 const robot=robotPresetConfig('user');robot.parts={};
 const selected=preset?createFieldPresetV9(preset,{robot,seed:1}):{field:{width:2.4,depth:1.2,border:true},objects,lines};
 const state={robot,...selected,view:{grid:true,trail:false},selected:null,sim:{x:.4,y:0,z:.3,yaw:0,running:false}};
 const original=CanvasSceneRenderer.prototype.render;let scene,renderer;
 CanvasSceneRenderer.prototype.render=function(value,camera){scene=value;renderer=this;return original.call(this,value,camera);};
 const view=createView(host,{kind:'field',mini:true,state});dom.step();
 const find=id=>{let match;scene.traverse(node=>{if(node.userData.selection?.kind==='line'&&node.userData.selection.id===id)match=node;});return match;};
 return {state,view,dom,find,draw(){view.setState(state);dom.step();},pixels:()=>renderer.pixels.slice(),dispose(){view.dispose();CanvasSceneRenderer.prototype.render=original;dom.restore();}};
}
const line=(id,surface)=>({id,points:[[-.08,0],[.08,0]],width:.012,color:'#29343d',...(surface===undefined?{}:{surface})});
function fingerprint(root){root.updateMatrixWorld(true);const values=[];root.traverse(node=>{if(node.isMesh)values.push({position:Array.from(node.geometry.attributes.position.array),index:node.geometry.index?Array.from(node.geometry.index.array):null,matrix:node.matrixWorld.toArray(),material:[node.material.type,node.material.color?.getHex(),node.material.side,node.material.depthWrite,node.renderOrder]});});return JSON.stringify(values);}
function assertFresh(h,id){const definition=h.state.lines.find(value=>value.id===id),fresh=buildFieldAnnotation(definition,h.state);try{const current=h.find(id);assert.ok(current,id);assert.equal(fingerprint(current.parent?.isScene?current:current.parent),fingerprint(fresh),'cached scene equals a newly computed annotation '+id);}finally{fresh.traverse(node=>{node.geometry?.dispose();for(const material of [].concat(node.material||[])){material.map?.dispose();material.dispose();}});}}

check('unrelated passive can poses preserve actual legacy line geometry and material identities',()=>{
 const can=makeFieldObject('can-330-empty','can'),h=fixture({lines:[line('legacy')],objects:[can]});
 try{const mesh=h.find('legacy'),geometry=mesh.geometry,material=mesh.material;let disposed=0;geometry.addEventListener('dispose',()=>disposed++);
  for(let i=0;i<5;i++){can.x=.4+i*.003;can.z=.2;can.physicsPosition=[can.x,.0576,can.z];can.quaternion=[0,Math.sin(i*.02),0,Math.cos(i*.02)];h.draw();assert.ok(h.find('legacy')===mesh,'unrelated motion must retain the real annotation mesh');assert.ok(h.find('legacy').geometry===geometry,'geometry identity retained');assert.ok(h.find('legacy').material===material,'material identity retained');assertFresh(h,'legacy');}
  assert.equal(disposed,0);measurements.unrelatedMoves=5;
 }finally{h.dispose();}
});

check('explicit ground marks ignore raised or moved terrain while keeping the exact current geometry',()=>{
 const ramp=makeFieldObject('ramp-30','ramp'),h=fixture({lines:[line('ground',{kind:'ground'})],objects:[ramp]});
 try{const mesh=h.find('ground');ramp.height=.2;ramp.rotation=.4;ramp.y=.3;h.draw();assert.ok(h.find('ground')===mesh,'ground annotation mesh retained');assertFresh(h,'ground');}finally{h.dispose();}
});

check('object-bound marks follow their own can position, rotation and radius then disappear with a removed support',()=>{
 const can=makeFieldObject('can-330-empty','can'),mark=line('bound',objectInkSurfaceV19(can)),other=makeFieldObject('can-500-empty','other',{x:.7}),h=fixture({lines:[mark],objects:[can,other]});
 try{let mesh=h.find('bound');other.x+=.1;h.draw();assert.ok(h.find('bound')===mesh,'unrelated support must not rebuild bound ink');
  for(const mutate of [()=>{can.x=.2;},()=>{can.quaternion=[0,Math.sin(.3),0,Math.cos(.3)];},()=>{can.radius=.05;}]){mutate();h.draw();assert.ok(h.find('bound')!==mesh,'bound support change rebuilds ink');assertFresh(h,'bound');mesh=h.find('bound');}
  h.state.objects=[other];h.draw();assertFresh(h,'bound');assert.equal(h.find('bound').geometry.index.count,0);
  h.state.objects.push(can);h.draw();assertFresh(h,'bound');assert.ok(h.find('bound').geometry.index.count>0);
 }finally{h.dispose();}
});

check('legacy and malformed bindings still rebuild on real ground-mounted ramp changes',()=>{
 for(const surface of [undefined,{kind:'unsupported'},{kind:'object',objectId:''}]){
  const ramp=makeFieldObject('ramp-30','ramp'),h=fixture({lines:[line('legacy',surface)],objects:[ramp]});
  try{const mesh=h.find('legacy');ramp.height=.18;h.draw();assert.ok(h.find('legacy')!==mesh,'legacy support change rebuilds ink');assertFresh(h,'legacy');const next=h.find('legacy');ramp.y=.4;h.draw();assert.ok(h.find('legacy')!==next,'raised support rebuilds ink');assertFresh(h,'legacy');}finally{h.dispose();}
 }
});

check('line edits, additions, deletion and order remain visible and dispose the replaced geometry',()=>{
 const h=fixture({lines:[line('first',{kind:'ground'}),line('second',{kind:'ground'})]});try{
  const original=h.find('first');let disposed=0;original.geometry.addEventListener('dispose',()=>disposed++);h.state.lines[0].points[0][0]=-.2;h.draw();assert.ok(h.find('first')!==original,'authored edit rebuilds ink');assert.equal(disposed,1);assertFresh(h,'first');
  h.state.lines.push(line('third'));h.draw();assertFresh(h,'third');h.state.lines.reverse();h.draw();for(const definition of h.state.lines)assertFresh(h,definition.id);
  h.state.lines=h.state.lines.filter(value=>value.id!=='second');h.draw();assert.equal(h.find('second'),undefined);assertFresh(h,'first');
 }finally{h.dispose();}
});

check('hiding defers annotation work, reactivation refreshes it, and disposal removes the scheduled frame',()=>{
 const h=fixture({lines:[line('ground',{kind:'ground'})]});try{const mesh=h.find('ground'),frames=h.view.getRenderStats().frames;h.view.setActive(false);h.state.lines[0].width=.035;h.draw();assert.ok(h.find('ground')===mesh,'ground annotation mesh retained');assert.equal(h.view.getRenderStats().frames,frames);h.view.setActive(true);h.dom.step();assert.ok(h.find('ground')!==mesh,'reactivation applies pending ink change');assertFresh(h,'ground');}finally{h.dispose();assert.equal(h.dom.frames.size,0);}
});

check('all 95 actual campus annotations survive unrelated can drift without rebuilding or changing their source',()=>{
 const h=fixture({preset:'campus-v24'});try{assert.equal(h.state.lines.length,95);const source=JSON.stringify(h.state.lines),meshes=new Map(h.state.lines.map(value=>[value.id,h.find(value.id)])),cans=h.state.objects.filter(value=>value.type==='can');assert.equal(cans.length,4);
  for(const can of cans){can.x+=.004;can.z-=.003;can.quaternion=[0,Math.sin(.04),0,Math.cos(.04)];}h.draw();
  for(const definition of h.state.lines){assert.ok(h.find(definition.id)===meshes.get(definition.id),'campus retains '+definition.id);assertFresh(h,definition.id);}
  assert.equal(JSON.stringify(h.state.lines),source);measurements.campus={annotations:h.state.lines.length,canCount:cans.length,retainedMeshes:meshes.size};
 }finally{h.dispose();}
});

after(()=>{const staleSources=paths.filter(path=>sha(readFileSync(new URL('../'+path,import.meta.url)))!==sources[path]);assert.deepEqual(staleSources,[]);writeFileSync(new URL('../assets/validation/field-annotation-cache-v29.json',import.meta.url),JSON.stringify({revision:29,suite:'field-annotation-cache',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256:sources,staleSources,scope:'Real createView, annotation builders, geometry/material identity and lifecycle. Test Canvas text boundary is doubled; real text pixels and visible application timing are covered by separate native browser A/B. Physics, contact data and sensor sampling are unchanged.'},null,2)+'\n');});
