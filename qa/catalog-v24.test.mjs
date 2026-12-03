import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {createComponentPreview} from '../src/component-preview.js';
import {buildFieldObject,buildFieldCatalogObjectV24} from '../src/scene.js';
import {getFieldVariant,makeFieldObject,FIELD_OBJECT_CATALOG} from '../src/field-catalog-v9.js';
import {fakeDom} from './dom-harness-v16.mjs';
const sources=['src/component-preview.js','src/scene.js','src/field-ui-v9.js','src/field-authoring-v24.js','qa/dom-harness-v16.mjs','qa/catalog-v24.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex'),sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)])),checks=[],measurements={};
const test=(name,fn)=>nodeTest(name,async context=>{try{await fn(context);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
after(()=>{const staleSources=sources.filter(path=>sha(path)!==sourceSha256[path]);writeFileSync(new URL('../assets/validation/catalog-v24.json',import.meta.url),JSON.stringify({revision:24,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Actual software raster previews, small-ball visibility, catalogue square tiles, two-axis can hover motion and bounded suspension. Browser screenshots are separate acceptance.'},null,2)+'\n');assert.deepEqual(staleSources,[]);});
function bitmapBounds(canvas){const bytes=canvas.image,bg=[...bytes.subarray(0,3)];let x0=canvas.width,y0=canvas.height,x1=-1,y1=-1;for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){const i=(y*canvas.width+x)*4;if(Math.max(...bg.map((b,k)=>Math.abs(b-bytes[i+k])))<12)continue;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}return {width:x1-x0+1,height:y1-y0+1,x0,y0,x1,y1,canvas:[canvas.width,canvas.height]};}
function preview(spec,width=128,height=96){const dom=fakeDom(),host=new dom.Node();host.clientWidth=width;host.clientHeight=height;const api=createComponentPreview(host,{component:spec,mini:true,modelFactory:buildFieldCatalogObjectV24});dom.step();return {api,dom,canvas:host.children[0],dispose(){api.dispose();dom.restore();}};}
test('all six balls have ordered, readable, unclipped and centered diameters on desktop and compact cards',()=>{
 measurements.balls=[];measurements.compactBalls=[];
 for(const [width,height,report] of [[128,96,measurements.balls],[92,76,measurements.compactBalls]]){
  const specs=FIELD_OBJECT_CATALOG.filter(v=>v.type==='ball').sort((a,b)=>a.radius-b.radius);
  assert.deepEqual(specs.map(s=>Math.round(s.radius*2000)),[40,50,67,70,220,242]);
  for(const spec of specs){const original=structuredClone(spec),p=preview(spec,width,height);try{const box=bitmapBounds(p.canvas);assert.ok(box.height>=p.canvas.height*.42,spec.id+' too small');assert.ok(box.x0>1&&box.y0>1&&box.x1<p.canvas.width-2&&box.y1<p.canvas.height-2,spec.id+' clipped');assert.ok(Math.abs(box.width-box.height)<=5,spec.id+' not round');assert.ok(Math.abs((box.x0+box.x1+1)/2-p.canvas.width/2)<=4&&Math.abs((box.y0+box.y1+1)/2-p.canvas.height/2)<=4,spec.id+' not centered');assert.deepEqual(spec,original);report.push({id:spec.id,diameterMm:spec.radius*2000,box});}finally{p.dispose();}}
  for(let i=1;i<report.length;i++)assert.ok(report[i].box.height>=report[i-1].box.height+1,report[i].id+' must have a larger visible diameter');
  assert.ok(report.at(-1).box.height>=1.4*report[0].box.height,'large balls must be visibly larger');
 }
});
test('black and white track cards keep a visible square under their route and do not clip during inspection',()=>{measurements.trackCards=[];for(const id of ['tile-straight','tile-curve','tile-cross','tile-edge-corner','tile-straight-inverse']){const p=preview(getFieldVariant(id));try{const box=bitmapBounds(p.canvas);assert.ok(box.width>p.canvas.width*.4);assert.ok(box.height>p.canvas.height*.25);assert.ok(box.x0>1&&box.y0>1&&box.x1<p.canvas.width-2&&box.y1<p.canvas.height-2);measurements.trackCards.push({id,box});}finally{p.dispose();}}});
test('hovering a can changes both yaw and tilt, exposes another surface, and stops when suspended',context=>{
  const p=preview(getFieldVariant('can-330-empty'));
  try{
    // Hover starts from performance.now() and advances from animation-frame timestamps.
    context.mock.method(performance,'now',p.dom.now);
    const initial=Buffer.from(p.canvas.image),first=p.api.getRenderStats();
    p.api.setAutoRotate(true);
    for(let i=0;i<32;i++)p.dom.step();
    const current=p.api.getRenderStats(),box=bitmapBounds(p.canvas);
    assert.ok(current.rotation[0]-first.rotation[0]>.4);
    assert.ok(current.rotation[1]-first.rotation[1]>.6);
    assert.notDeepEqual(Buffer.from(p.canvas.image),initial);
    assert.ok(box.x0>0&&box.y0>0&&box.x1<p.canvas.width-1&&box.y1<p.canvas.height-1);
    p.api.setActive(false);
    const stopped=p.api.getRenderStats();
    for(let i=0;i<10;i++)p.dom.step();
    assert.deepEqual(p.api.getRenderStats().rotation,stopped.rotation);
    measurements.can={initial:first,rotated:current,box};
  }finally{p.dispose();}
});
test('the sealed top of every foam cube preserves its own colour instead of acquiring a mint face',()=>{for(const size of [20,30,50]){const def=makeFieldObject('foam-'+size,'cube'),model=buildFieldObject(def),top=model.getObjectByName('sealed-suction-face');try{assert.ok(top);assert.equal(top.material.color.getHexString(),new THREE.Color(def.color).getHexString());assert.equal(top.userData.noPick,true);}finally{model.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:n.material?[n.material]:[])m.dispose();});}}});

test('a tumbling catalogue can cannot rotate a floor-shadow plane into view',()=>{
 const model=buildFieldCatalogObjectV24(makeFieldObject('can-330-empty','can'));assert.equal(model.getObjectByName('contact-shadow'),undefined);model.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:n.material?[n.material]:[])m.dispose();});
});
