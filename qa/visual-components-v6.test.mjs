import assert from 'node:assert/strict';
import * as THREE from 'three';
import {writeFileSync} from 'node:fs';
import {buildComponentModel} from '../src/robot-model.js';
import {buildDetailedComponent,applyReadableComponentMaterials} from '../src/component-assets-v4.js';
import {buildStandardTTWheel} from '../src/standard-wheels-v5.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';

globalThis.document={createElement(){return{width:1,height:1,style:{},getContext(){return{createImageData(w,h){return{width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},putImageData(){}}}}}};
const checks=[],metrics={};
const approx=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const direction=new THREE.Vector3();
function rayHits(g,origin,dir){g.updateMatrixWorld(true);const r=new THREE.Raycaster(new THREE.Vector3(...origin),direction.set(...dir),0,10);return r.intersectObject(g,true);}
function holesAreOpen(g){
 for(const h of g.userData.mountingHoles){
  const axis={X:0,Y:1,Z:2}[h.axis],o=[...h.center],d=[0,0,0];o[axis]+=.1;d[axis]=-1;
  assert.equal(rayHits(g,o,d).length,0,`${g.userData.componentId}: mounting hole must be a real void`);
 }
}
{
 const r=new THREE.Group(),dark=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:'#191919'}));r.add(dark);
 const geometry=dark.geometry.attributes.position.array.slice();applyReadableComponentMaterials(r,{id:'motor-tt'});
 const c=dark.material.color.getRGB(new THREE.Color(),THREE.SRGBColorSpace);assert.ok(c.r>=.48&&c.r<.50);
 const once=dark.material.color.getHexString();applyReadableComponentMaterials(r,{id:'motor-tt'});assert.equal(dark.material.color.getHexString(),once);assert.deepEqual(dark.geometry.attributes.position.array,geometry);
 const wheel=buildStandardTTWheel({id:'wheel-tt65'});const before=[];wheel.traverse(o=>{if(o.isMesh&&o.userData.wheelPart==='tyre')before.push(o.material.color.getHexString());});applyReadableComponentMaterials(wheel,{id:'wheel-tt65'});const after=[];wheel.traverse(o=>{if(o.isMesh&&o.userData.wheelPart==='tyre')after.push(o.material.color.getHexString());});assert.deepEqual(after,before);
 checks.push('v6 graphite is brighter, idempotent and preserves the accepted TT65 tyre palette');
}
const dimensions={
 'sensor-hcsr04':[.045,.026,.0165],
 'sensor-ping3':[.04572,.02734,.0153],
 'lineSensor-tcrt5000':[.011,.00805,.042],
 'breadboard-mini170':[.035,.010,.047],
 'battery-holder-9v-open':[.0305,.01942,.055],
 'caster-swivel-21':[.038,.033,.032],
 'power-switch-kcd1':[.015,.024378652,.021],
};
for(const[id,expected]of Object.entries(dimensions)){
 const g=buildComponentModel(id),size=new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());expected.forEach((n,i)=>approx(size.toArray()[i],n));
 metrics[id]={dimensionsMM:size.toArray().map(n=>Math.round(n*1e6)/1000)};
 if(id.startsWith('sensor-')||id==='caster-swivel-21'||id==='breadboard-mini170')holesAreOpen(g);
 checks.push(`${id}: measured mesh dimensions and actual mounting holes`);
}
{
 for(const[id,holeDiameter,holeSpan]of[['sensor-hcsr04',.002,[.041,.017]],['sensor-ping3',.0031,[.04064,.016256]]]){
  const g=buildComponentModel(id),h=g.userData.mountingHoles;assert.equal(h.length,2);approx(h[0].diameter,holeDiameter);approx(h[1].center[0]-h[0].center[0],holeSpan[0]);approx(h[1].center[1]-h[0].center[1],holeSpan[1]);
  const pcb=g.getObjectByName('ultrasonic-pcb');assert.equal(pcb.geometry.parameters.shapes.holes.length,2);
  // A neighboring PCB position must stop the ray; the entire board must not
  // have disappeared in the name of creating clear mounting holes.
  const p=[...h[0].center];p[0]+=.003;p[2]+=.1;assert.ok(rayHits(pcb,p,[0,0,-1]).length>0);
  const body=g.children[0];assert.equal(body.userData.acousticCenters.length,2);assert.deepEqual(body.userData.opticalDirection,[0,0,-1]);
 }
 checks.push('HC-SR04 and PING retain their different measured diagonal hole grids, solid PCB and forward acoustic datums');
}
{
 const g=buildComponentModel('breadboard-mini170'),top=g.getObjectByName('170-contact-holes');
 assert.equal(top.geometry.parameters.shapes.holes.length,173,'170 contacts, centre channel and 2 mounting holes');
 for(const sign of[-1,1])for(let c=0;c<5;c++)for(let r=0;r<17;r++){
  const x=sign*(.00381+c*.00254),z=(r-8)*.00254;
  const hits=rayHits(g,[x,.04,z],[0,-1,0]);assert.ok(hits.length);assert.ok(hits[0].point.y<.0086,'every contact is recessed below top, not a painted hole');
 }
 const surface=rayHits(g,[.00635,.04,.00127],[0,-1,0]);approx(surface[0].point.y,.010);
 checks.push('all 170 real breadboard wells are recessed and separated by solid plastic');
}
{
 const g=buildDetailedComponent({id:'caster-swivel-21'}),w=g.getObjectByName('caster-wheel-roll'),size=new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3());
 approx(size.x,.0142);approx(size.y,.021);approx(size.z,.021);assert.ok(g.getObjectByName('caster-swivel'));approx(g.userData.mountingPlaneY,.033);
 const positions=w.geometry.attributes.position,radii=[];for(let i=0;i<positions.count;i++){const x=positions.getX(i);if(Math.abs(Math.abs(x)-.0071)<1e-6)radii.push(Math.hypot(positions.getY(i),positions.getZ(i)));}
 assert.ok(Math.max(...radii)<.0105-.001,'nylon wheel edge is rounded below the tread radius');
 checks.push('small caster has independent 21 × 14.2 mm rounded wheel, 33 mm mounting height and swivel group');
}
{
 const pp3=buildDetailedComponent({id:'battery-holder-9v-open'});assert.equal(pp3.userData.containsBattery,true);assert.ok(pp3.getObjectByName('pp3-visible-cell'));
 const switchModel=buildDetailedComponent({id:'power-switch-kcd1'});assert.deepEqual(switchModel.userData.displayCutout,[.0132,.0192]);assert.deepEqual(switchModel.userData.mountingBody,[.013,.0185]);approx(switchModel.userData.mountingPlaneY,.019);assert.ok(switchModel.getObjectByName('switch-rocker'));
 checks.push('open PP3 holder contains a visible cell; KCD1 insertion body fits its declared cutout');
}
// Render the same component factories the catalogue uses. These checks require
// actual shaded pixels and 3D DataTexture labels, not source-text snapshots.
const renderIds=['sensor-hcsr04','sensor-ping3','lineSensor-tcrt5000','breadboard-mini170','controller-uno','driver-l298n','battery-2x18650','battery-holder-9v-open','caster-swivel-21','power-switch-kcd1','wheel-tt65','wheel-tt60'];
const renderer=new CanvasSceneRenderer({maxPixels:65536});renderer.setSize(256,256);
for(const id of renderIds){
 const g=buildComponentModel(id),b=new THREE.Box3().setFromObject(g),size=b.getSize(new THREE.Vector3());g.position.sub(b.getCenter(new THREE.Vector3()));
 const scene=new THREE.Scene();scene.background=new THREE.Color('#f2f5fa');scene.add(g);
 const camera=new THREE.PerspectiveCamera(32,1,.0001,10),distance=size.length()/2/Math.sin(16*Math.PI/180)*1.06;
 const dir=id.startsWith('sensor-')?[.7,.6,-1.8]:id.startsWith('wheel-')?[1.8,.6,1]:[1.25,1.1,1.4];camera.position.set(...dir).normalize().multiplyScalar(distance);camera.lookAt(0,0,0);renderer.render(scene,camera);
 let pixels=0,dark=0,blue=0,green=0;for(let i=0;i<renderer.pixels.length;i+=4){const[r,g,b]=renderer.pixels.subarray(i,i+3);if(r===242&&g===245&&b===250)continue;pixels++;if(Math.max(r,g,b)<55)dark++;if(b>r+25&&g>r+15)blue++;if(g>r+20&&g>b+8)green++;}
 assert.ok(pixels>4000,`${id} did not really render`);if(!id.startsWith('wheel-'))assert.ok(dark/pixels<.008,`${id} has crushed black surfaces: ${dark}/${pixels}`);
 if(id==='sensor-hcsr04')assert.ok(blue>700,'HC PCB should render blue');if(id==='sensor-ping3')assert.ok(green>700,'PING PCB should render green');
 const labels=[];g.traverse(o=>{if(o.userData.printedLabel)labels.push(o);});let changedLabelPixels=0;
 if(labels.length){const before=renderer.pixels.slice();labels.forEach(o=>o.visible=false);renderer.render(scene,camera);for(let i=0;i<before.length;i+=4)if(before[i]!==renderer.pixels[i]||before[i+1]!==renderer.pixels[i+1]||before[i+2]!==renderer.pixels[i+2])changedLabelPixels++;assert.ok(changedLabelPixels>10,`${id}: 3D labels do not appear in the rendered image`);}
 metrics[id]={...metrics[id],renderedTriangles:renderer.info.render.triangles,nonBackgroundPixels:pixels,crushedBlackPixels:dark,changedLabelPixels};
}
renderer.dispose();checks.push('12 real CPU renders show readable detail, distinct sensor boards, visible 3D labels and no crushed-black component surfaces');
writeFileSync(new URL('../assets/previews/components-v6.json',import.meta.url),JSON.stringify({passed:checks.length,checks,metrics},null,2)+'\n');
console.log(JSON.stringify({passed:checks.length,checks,renderedComponents:renderIds.length}));
