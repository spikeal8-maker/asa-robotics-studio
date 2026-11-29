import assert from 'node:assert/strict';
import * as THREE from 'three';
import { normalizeRobot, defaultRobotParts } from '../src/catalog.js';
import { CanvasSceneRenderer } from '../src/canvas-renderer.js';

// Exercise the actual scene pointer handlers, Raycaster and CAD with a minimal
// event/canvas host. This verifies geometry/state integration without requiring
// a GPU, browser session or a second application build.
class Surface {
  constructor() { this.listeners=new Map();this.style={};this.dataset={};this.children=[];this.queries=new Map();this.captured=new Set();this.clientWidth=800;this.clientHeight=600;this.width=800;this.height=600; }
  addEventListener(type,fn,capture=false) { const list=this.listeners.get(type)||[];list.push({fn,capture:capture===true||!!capture?.capture});this.listeners.set(type,list); }
  removeEventListener(type,fn) { this.listeners.set(type,(this.listeners.get(type)||[]).filter(x=>x.fn!==fn)); }
  setAttribute() {}
  appendChild(node) { this.children.push(node); }
  // Non-rendering DOM nodes host optional ruler/balance controls. Their visuals
  // are verified in the browser; this harness exercises scene event integration.
  querySelector(selector) { if(!this.queries.has(selector))this.queries.set(selector,new Surface());return this.queries.get(selector); }
  querySelectorAll(selector) { return [this.querySelector(selector+':first'),this.querySelector(selector+':last')]; }
  remove() {}
  setPointerCapture(id) { this.captured.add(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
  hasPointerCapture(id) { return this.captured.has(id); }
  getRootNode() { return document; }
  get ownerDocument() { return document; }
  getBoundingClientRect() { return {left:0,top:0,width:this.clientWidth,height:this.clientHeight}; }
  getContext(type) { return type==='2d'?{createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}}:null; }
  dispatch(type,x,y,options={}) {
    const event={type,button:0,buttons:type==='pointerup'?0:1,pointerId:1,pointerType:'mouse',clientX:x,clientY:y,pageX:x,pageY:y,target:this,altKey:false,shiftKey:false,ctrlKey:false,metaKey:false,preventDefault(){},stopPropagation(){this.stopped=true;},...options};
    for(const {fn} of [...(this.listeners.get(type)||[])].sort((a,b)=>Number(b.capture)-Number(a.capture))) { fn(event);if(event.stopped)break; }
    if(!event.stopped&&this!==document)for(const {fn}of document.listeners.get(type)||[])fn(event);
    return event;
  }
}
globalThis.window={devicePixelRatio:1};
globalThis.document=new Surface();document.hidden=false;document.createElement=()=>new Surface();
const frames=new Map();let nextFrame=0;
globalThis.requestAnimationFrame=fn=>{frames.set(++nextFrame,fn);return nextFrame;};
globalThis.cancelAnimationFrame=id=>frames.delete(id);
globalThis.ResizeObserver=globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
let scene,camera,now=0;
CanvasSceneRenderer.prototype.render=function(s,c){scene=s;camera=c;s.updateMatrixWorld(true);c.updateMatrixWorld(true);};
function frame(){const [id,fn]=frames.entries().next().value;frames.delete(id);fn(now+=100);}
const {createView}=await import('../src/scene.js');
const original=defaultRobotParts(),parts=Object.fromEntries(Object.keys(original).map(slot=>[slot,null]));
parts.chassis=original.chassis;parts.battery='battery-4aa';
const state={robot:normalizeRobot({parts,placements:{},lineSensorCount:1,explode:0}),sim:{running:false},selected:{kind:'part',id:'battery'},view:{}};
const host=new Surface(),changes=[];let generalEditCount=0,selections=0;
let view;
view=createView(host,{kind:'robot',state,onPartMove(change){changes.push(change);if(change.phase==='change')state.robot.placements[change.slot]={x:change.x,z:change.z,rotation:change.rotation,deck:change.deck};view.setState(state);},onSelect(){selections++;},onEditStart(){generalEditCount++;},onEditEnd(){generalEditCount++;}});
view.setCamera('top');view.setTool('move-part');frame();
let battery;
scene.traverse(node=>{if(node.userData.slot==='battery')battery=node;});
assert.ok(battery?.userData.placement?.movable);
const initial=battery.position.clone(),center=new THREE.Box3().setFromObject(battery).getCenter(new THREE.Vector3()).project(camera);
const x=(center.x+1)*400,y=(1-center.y)*300,canvas=host.children[0];
canvas.dispatch('pointerdown',x,y);canvas.dispatch('pointermove',x+45,y+25);canvas.dispatch('pointerup',x+45,y+25);frame();
assert.deepEqual(changes.map(c=>c.phase),['start','change','end']);
assert.ok(changes.every(c=>c.slot==='battery'));assert.equal(generalEditCount,0);
assert.ok(battery.position.distanceTo(initial)>.001);
assert.equal(battery.position.x,state.robot.placements.battery.x);assert.equal(battery.position.z,state.robot.placements.battery.z);
assert.equal(battery.position.y,initial.y);assert.equal(battery.userData.placement.deck,'base');
const bounds=battery.userData.placement.bounds;
assert.ok(battery.position.x>=bounds.minX&&battery.position.x<=bounds.maxX);
assert.ok(battery.position.z>=bounds.minZ&&battery.position.z<=bounds.maxZ);
view.setTool('select');
const movedCenter=new THREE.Box3().setFromObject(battery).getCenter(new THREE.Vector3()).project(camera),sx=(movedCenter.x+1)*400,sy=(1-movedCenter.y)*300;
canvas.dispatch('pointerdown',sx,sy);canvas.dispatch('pointermove',sx+20,sy+10);canvas.dispatch('pointerup',sx+20,sy+10);
assert.equal(changes.length,3);
view.setCamera('top');view.setTool('move-part');frame();
const touchCentre=new THREE.Box3().setFromObject(battery).getCenter(new THREE.Vector3()).project(camera),tx=(touchCentre.x+1)*400,ty=(1-touchCentre.y)*300;
const touch={pointerType:'touch',pointerId:11};
canvas.dispatch('pointerdown',tx,ty,touch);
assert.equal(canvas.dispatch('pointermove',tx+10,ty+10,touch).stopped,undefined,'touch move reaches OrbitControls tracking');
assert.equal(canvas.dispatch('pointerup',tx+10,ty+10,touch).stopped,undefined,'touch end releases OrbitControls tracking');
assert.deepEqual(changes.slice(-3).map(c=>c.phase),['start','change','end']);frame();
view.setTool('select');
const cancelled=new THREE.Box3().setFromObject(battery).getCenter(new THREE.Vector3()).project(camera),cx=(cancelled.x+1)*400,cy=(1-cancelled.y)*300,beforeSelections=selections;
canvas.dispatch('pointerdown',cx,cy,{pointerType:'touch',pointerId:12});canvas.dispatch('pointercancel',cx,cy,{pointerType:'touch',pointerId:12});
assert.equal(selections,beforeSelections,'cancel is not selection');
view.setCamera('bottom');frame();assert.ok(camera.position.y<0);
view.dispose();
console.log(JSON.stringify({passed:7,checks:['CAD part pointer drag phases','one checkpoint contract','placement updates geometry and obeys bounds','select mode does not move parts','touch move/end reach OrbitControls and complete the edit','pointercancel does not select a component','underside camera']}));
