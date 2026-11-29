import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildStandardTTWheel } from '../src/standard-wheels-v5.js';
import { applyReadableComponentMaterials, buildDetailedComponent } from '../src/component-assets-v4.js';
import { add18650Labels } from '../src/component-labels-v5.js';
import { importedV4Models } from '../src/imported-v4.js';
import { CanvasSceneRenderer } from '../src/canvas-renderer.js';

globalThis.document = {createElement(){return {width:1,height:1,style:{},getContext(){return {createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},putImageData(){}}}}}};
const checks=[];

// The source MG996R pointed down. The corrected native mesh keeps its 594
// triangles, but the only metallic faces now belong to the upper output shaft.
{
 const servo=importedV4Models['isamu-mg996r'];
 assert.equal(servo.shaftAxis,'Y'); assert.deepEqual(servo.shaftCenter,[.0105,.0444,0]);
 assert.equal(servo.triangles,594);
 const metallic=servo.parts.filter(p=>p.color==='#c8b77e'); assert.ok(metallic.length);
 for(const p of metallic)for(let i=1;i<p.positions.length;i+=3)assert.ok(p.positions[i]>=.040399);
 assert.ok(servo.mountingHoles.every(h=>h.axis==='Y'&&h.center[1]===.0284));
 checks.push('MG996R shaft is above the body and metal is assigned to the shaft');
}

// Test actual empty volumes, rather than just comparing a factory's inputs.
{
 const wheel=buildStandardTTWheel({id:'wheel-tt65',diameter:.065,width:.026});wheel.updateMatrixWorld(true);
 const box=new THREE.Box3().setFromObject(wheel),size=box.getSize(new THREE.Vector3());
 assert.ok(Math.abs(size.x-.026)<1e-6);assert.ok(Math.abs(size.y-.065)<.0001);
 const ray=new THREE.Raycaster();const hit=(y,z)=>{ray.set(new THREE.Vector3(.1,y,z),new THREE.Vector3(-1,0,0));return ray.intersectObject(wheel,true).length>0};
 assert.equal(hit(0,0),false,'centre socket is open');assert.equal(hit(.00185,0),false,'TT shaft clears across the flats');
 assert.equal(hit(.0020,0),true,'double-D flats remain material, not a round bore');
 const a=Math.PI/5;assert.equal(hit(.017*Math.cos(a),-.017*Math.sin(a)),false,'spoke window goes through the hub');
 assert.equal(hit(.020,0),true,'spoke connects the boss to the rim');
 checks.push('TT65 has a double-D socket, open spoke windows, solid spokes and 26 mm tyre');
}

// A near-black source should become readable in every renderer, while the CAD
// itself and nonblack surfaces are untouched. Calling the style twice is safe.
{
 const root=new THREE.Group(),dark=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:'#191919'}));root.add(dark);
 const before=dark.geometry.attributes.position.array.slice();applyReadableComponentMaterials(root,{id:'motor-tt'});
 const c=dark.material.color.getRGB(new THREE.Color(),THREE.SRGBColorSpace);assert.ok(c.r>.30&&c.r<.45);
 const once=dark.material.color.getHexString();applyReadableComponentMaterials(root,{id:'motor-tt'});assert.equal(dark.material.color.getHexString(),once);
 assert.deepEqual(dark.geometry.attributes.position.array,before);
 checks.push('graphite styling is renderer-independent, idempotent and preserves geometry');
}

// The battery markings really appear in software output. They are not text in
// HTML layered over the viewport, and hiding their geometry removes the ink.
{
 const g=new THREE.Group();add18650Labels(g);assert.equal(g.children.length,2);
 const s=new THREE.Scene();s.background=new THREE.Color('#507f7b');s.add(g);
 const camera=new THREE.OrthographicCamera(-.03,.03,.04,-.04,.001,1);camera.position.set(0,.15,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
 const renderer=new CanvasSceneRenderer({maxPixels:65536});renderer.setSize(256,256);renderer.render(s,camera);
 let printed=0;for(let i=0;i<renderer.pixels.length;i+=4)if(renderer.pixels[i]>200&&renderer.pixels[i+1]>220&&renderer.pixels[i+2]>200)printed++;
 assert.ok(printed>300,`only ${printed} printed pixels`);
 g.visible=false;renderer.render(s,camera);let hidden=0;for(let i=0;i<renderer.pixels.length;i+=4)if(renderer.pixels[i]>200)hidden++;
 assert.equal(hidden,0);renderer.dispose();checks.push('both 18650 labels are actual depth-tested software-rendered pixels');
}

{
 const model=buildDetailedComponent({id:'power-switch'}),b=new THREE.Box3().setFromObject(model),s=b.getSize(new THREE.Vector3());
 assert.ok(Math.abs(s.x-.0105)<1e-7&&Math.abs(s.z-.015)<1e-7);assert.equal(model.userData.mountingPlaneY,.0151);
 assert.deepEqual(model.userData.mountingBody,[.009,.0132]);assert.ok(model.getObjectByName('switch-rocker'));
 checks.push('KCD11 flange and mounting shoulder use the manufacturer drawing');
}
console.log(JSON.stringify({passed:checks.length,checks}));
