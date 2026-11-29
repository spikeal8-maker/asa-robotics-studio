import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.document = {
  createElement() {
    return { width: 1, height: 1, style: {}, getContext() { return {
      createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
      putImageData() {},
    }; } };
  },
};
const { CanvasSceneRenderer } = await import('../src/canvas-renderer.js');
const { featureEdgeTopology, addModelEdges, updateModelEdges } = await import('../src/model-edges.js');
const renderer = new CanvasSceneRenderer(); renderer.setSize(128, 128);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10); camera.position.set(0, 0, 5); camera.lookAt(0, 0, 0);
const colorAt = (x, y) => Array.from(renderer.pixels.slice((y * 128 + x) * 4, (y * 128 + x) * 4 + 3));
const basic = color => new THREE.MeshBasicMaterial({ color, side: THREE.FrontSide });
function scene() { const s = new THREE.Scene(); s.background = new THREE.Color('#ffffff'); return s; }
let passed = 0;

// The two surfaces intersect. No single painter order can make both halves right.
{
 const s = scene(), geo = new THREE.BufferGeometry();
 geo.setAttribute('position', new THREE.Float32BufferAttribute([-.8,-.8,0,.8,-.8,1,.8,.8,1,-.8,.8,0],3)); geo.setIndex([0,1,2,0,2,3]);
 const red = new THREE.Mesh(geo,basic('#ff0000')); s.add(red);
 const blue = new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),basic('#0000ff')); blue.position.z=.5; s.add(blue);
 renderer.render(s,camera); assert.deepEqual(colorAt(35,64),[0,0,255]); assert.deepEqual(colorAt(92,64),[255,0,0]); passed++;
}
// A mirrored CAD transform retains outward-facing surfaces, just as WebGL does.
{
 const s=scene(), mesh=new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),basic('#00aa00')); mesh.scale.x=-1; s.add(mesh);
 renderer.render(s,camera); assert.deepEqual(colorAt(64,64),[0,170,0]); passed++;
}
// A real triangulated through-hole reveals the object behind it.
{
 const s=scene(), shape=new THREE.Shape(); shape.moveTo(-.8,-.8);shape.lineTo(.8,-.8);shape.lineTo(.8,.8);shape.lineTo(-.8,.8);shape.closePath();
 const hole=new THREE.Path();hole.absarc(0,0,.3,0,Math.PI*2,true);shape.holes.push(hole);
 s.add(new THREE.Mesh(new THREE.ShapeGeometry(shape,32),basic('#dddddd')));
 const behind=new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),basic('#eebb22'));behind.position.z=-.5;s.add(behind);
 renderer.render(s,camera);assert.deepEqual(colorAt(64,64),[238,187,34]);assert.deepEqual(colorAt(95,64),[221,221,221]);passed++;
}
// A translucent signal plane is blended only where it is in front of the body.
{
 const s=scene();const plane=new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),basic('#0000ff'));s.add(plane);
 const overlay=new THREE.Mesh(new THREE.PlaneGeometry(.6,1.6),new THREE.MeshBasicMaterial({color:'#ff0000',transparent:true,opacity:.5,depthWrite:false}));overlay.position.z=.1;s.add(overlay);
 const hidden=new THREE.Mesh(new THREE.PlaneGeometry(.6,1.6),new THREE.MeshBasicMaterial({color:'#00ff00',transparent:true,opacity:.8,depthWrite:false}));hidden.position.set(.5,0,-.1);s.add(hidden);
 renderer.render(s,camera);assert.ok(colorAt(64,64).every((v,i)=>Math.abs(v-[128,0,128][i])<=1));assert.deepEqual(colorAt(100,64),[0,0,255]);passed++;
}
// Large floors cross the camera plane. Clipping must retain the upward-facing
// normal, rather than reversing its light and turning the studio dark grey.
{
 const s=scene(), floor=new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.MeshStandardMaterial({color:'#eef0f3'}));floor.rotation.x=-Math.PI/2;s.add(floor);
 const closeCamera=new THREE.PerspectiveCamera(32,1,.01,100);closeCamera.position.set(.4,.3,-.5);closeCamera.lookAt(0,0,0);
 renderer.render(s,closeCamera);assert.ok(colorAt(64,64).every(v=>v>220));passed++;
}
// A shadow catcher has no surface colour when there are no software shadow maps.
{
 const s=scene();s.add(new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),new THREE.ShadowMaterial({opacity:.8})));
 renderer.render(s,camera);assert.deepEqual(colorAt(64,64),[255,255,255]);passed++;
}
// A cube has twelve geometric edges; its face triangulation is not a wireframe.
{
 const topology=featureEdgeTopology(new THREE.BoxGeometry(1,1,1));
 assert.equal(topology.feature.length/6,12);assert.equal(topology.smooth.length,0);passed++;
}
// Smooth round sides receive a view-dependent silhouette, without every
// tessellation seam being outlined. The two end rims remain feature edges.
{
 const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1,32),basic('#cccccc'));
 const root=new THREE.Group();root.add(mesh);addModelEdges(root);updateModelEdges(root,camera);
 const topology=featureEdgeTopology(mesh.geometry);
 assert.equal(topology.feature.length/6,64);
 const lines=[];root.traverse(o=>{if(o.isLineSegments&&o.geometry.attributes.position.usage===THREE.DynamicDrawUsage)lines.push(o);});
 assert.equal(lines.length,1);assert.equal(lines[0].geometry.drawRange.count,4);passed++;
}
// Feature lines on the back of a solid remain hidden. Updating a dynamic
// outline's drawRange must not leave old or unused segments on the image.
{
 const s=scene();s.add(new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),basic('#dddddd')));
 const hiddenGeo=new THREE.BufferGeometry();hiddenGeo.setAttribute('position',new THREE.Float32BufferAttribute([-.7,0,-.1,.7,0,-.1],3));
 const hidden=new THREE.LineSegments(hiddenGeo,new THREE.LineBasicMaterial({color:'#000000'}));hidden.userData.featureEdges=true;s.add(hidden);
 const dynamicGeo=new THREE.BufferGeometry();dynamicGeo.setAttribute('position',new THREE.Float32BufferAttribute([-.6,-.5,.01,-.6,.5,.01,-.5,0,.01,.5,0,.01],3));dynamicGeo.setDrawRange(0,2);
 const dynamic=new THREE.LineSegments(dynamicGeo,new THREE.LineBasicMaterial({color:'#000000'}));dynamic.userData.featureEdges=true;s.add(dynamic);
 renderer.render(s,camera);assert.deepEqual(colorAt(64,64),[221,221,221]);assert.ok(colorAt(25,64)[0]<150);passed++;
}
// CAD files may have origins well outside their geometry. Empty silhouette
// buffers must not enlarge their fit bounds, and an animated preview pivot must
// reach the outline calculation before the renderer traverses the scene.
{
 const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1,32).translate(3,4,5),basic('#cccccc'));
 const root=new THREE.Group(),pivot=new THREE.Group();root.add(mesh);pivot.add(root);
 const before=new THREE.Box3().setFromObject(root);addModelEdges(root);
 const after=new THREE.Box3().setFromObject(root);assert.ok(before.equals(after));
 pivot.rotation.y=.8;updateModelEdges(root,camera);
 assert.ok(Math.abs(root.matrixWorld.elements[0]-Math.cos(.8))<1e-10);passed++;
}
console.log(JSON.stringify({passed,checks:['intersecting surfaces use pixel depth','mirrored front-face winding','through-hole remains open','transparent signal depth and blending','near-plane ground keeps upward lighting','shadow catcher stays transparent','feature edges exclude triangulation','round surface silhouette excludes tessellation','hidden edges and dynamic drawRange','offset CAD fit bounds and pivot outline update']}));
