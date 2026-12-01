import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {buildFieldObject,createView} from '../src/scene.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {ensureFieldImage,normalizeFieldImage,fieldImageKey,fieldImageUV} from '../src/field-image-v13.js';
import {createFieldImageSurface} from '../src/field-image-surface-v13.js';
import {imageCornerV23,resizeFieldImageCornerV23,transformFieldImageV23,fieldImageObjectV23} from '../src/field-image-object-v23.js';
import {decalSurfaceSamplerV23,objectDecalFacesV23} from '../src/field-decal-projection-v23.js';
import {makeFieldObject,createFieldPresetV9} from '../src/field-catalog-v9.js';
import {fieldSurfaceAtV19} from '../src/field-surfaces-v19.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,fieldDocumentPreviewSVG} from '../src/field-library-v12.js';
import {resetSimulation,stepSimulation,tilePaths} from '../src/physics.js';
import {resolveFieldAppearance} from '../src/field-palette-v12.js';
import {colorReflectance,fieldZoneContainsPoint,fieldZoneSegmentEntry,seatedObjectPosition,resetCourse,updateCourse} from '../src/field-runtime-v9.js';
import {checkpointInkAt} from '../src/field-zones-v17.js';
import {manipulatorSurfaceColorV20} from '../src/manipulator-sensors-v20.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {imageFixture,mockCanvasDecoder} from './field-image-fixtures-v13.mjs';
import {fakeDom} from './dom-harness-v16.mjs';

const files=['src/field-decal-projection-v23.js','src/field-image-object-v23.js','src/field-image-v13.js','src/field-image-surface-v13.js','src/field-image-controls-v13.js','src/field-ui-v9.js','src/field-decals-v23.css','src/scene.js','src/physics.js','src/field-runtime-v9.js','src/field-zones-v17.js','src/field-feedback-v12.js','src/field-library-v12.js','src/manipulator-sensors-v20.js','qa/field-decals-v23.test.mjs'];
const digest=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(files.map(path=>[path,digest(path)])),checks=[],measurements={};
const near=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const distance=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
const test=(name,fn)=>nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const dispose=root=>root?.traverse(node=>{node.geometry?.dispose();for(const mat of Array.isArray(node.material)?node.material:node.material?[node.material]:[]){mat.map?.dispose();mat.dispose();}});
async function decoded(image,fn){const mock=mockCanvasDecoder();try{await ensureFieldImage(image);return await fn();}finally{mock.restore();}}
const solid=(value=0,alpha=255,changes={})=>({...imageFixture({pixels:Array.from({length:4},()=>[value,value,value,alpha]).flat()}),...changes});
const field=(image)=>({width:2,depth:2,border:false,color:'#808080',start:{x:0,z:0,yaw:0},image});
const simpleRobot=()=>({wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:1,placements:{sensor:{x:0,y:.12,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}},driveModel:{mode:'ideal'}});
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
function sensorState(objects=[],image){const state={robot:simpleRobot(),objects,lines:[],field:field(image),sim:{},circuit:{},view:{trail:false,lineSensors:true}};resetSimulation(state);return state;}
function probe(state,x,z,y=0){Object.assign(state.sim,{x,z,y,yaw:0,pitch:0,roll:0});stepSimulation(state,0,idle);return state.sim.lineReflectance[0];}
function hit(root,x,z){root.updateMatrixWorld(true);return new THREE.Raycaster(new THREE.Vector3(x,4,z),new THREE.Vector3(0,-1,0)).intersectObject(root,true)[0];}
function planRenderer(state){
 const dom=fakeDom();
 const size=241,renderer=new CanvasSceneRenderer({maxPixels:size*size});renderer.setSize(size,size);const scene=new THREE.Scene();scene.background=new THREE.Color('#d5d5d5');
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({color:state.field.color,side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;scene.add(floor);
 for(const object of state.objects){const mesh=buildFieldObject(object,state);mesh.position.set(object.x||0,object.y||0,object.z||0);mesh.rotation.y=object.rotation||0;scene.add(mesh);}
 const image=createFieldImageSurface(state.field,state.objects);if(image)scene.add(image);
 const camera=new THREE.OrthographicCamera(-.6,.6,.6,-.6,.01,6);camera.position.set(0,3,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const render=()=>{renderer.render(scene,camera);return renderer.pixels.slice();};
 const pixel=(x,z)=>{const p=new THREE.Vector3(x,0,z).project(camera),sx=Math.floor((p.x+1)*size/2),sy=Math.floor((1-p.y)*size/2),i=(sy*size+sx)*4;return [...renderer.pixels.slice(i,i+3)];};
 return {scene,image,renderer,render,pixel,dispose(){dispose(scene);renderer.dispose();dom.restore();}};
}

test('image object transforms preserve source bytes, independent dimensions, legacy defaults and strict file round trips',()=>{
 const legacy=normalizeFieldImage(solid(0)),modern=transformFieldImageV23(legacy,{x:.17,z:-.13,width:.83,depth:.47,rotation:.49});
 assert.equal(legacy.projection,undefined);assert.equal(modern.projection,'surface');assert.equal(modern.dataUrl,legacy.dataUrl);assert.notEqual(fieldImageKey(modern),fieldImageKey(legacy));
 assert.throws(()=>normalizeFieldImage({...legacy,projection:'camera'}));
 const source={...createFieldPresetV9('empty'),field:field(modern)},document=createFieldDocument(source),read=parseFieldDocument(JSON.stringify(document));
 assert.deepEqual(read.field.image,modern);assert.equal(fieldDocumentFingerprint(read),fieldDocumentFingerprint(document));
 assert.equal(fieldImageObjectV23(modern).height,0);assert.equal(document.objects.some(o=>o.type==='image'),false,'image remains a decal field record, not a rigid prop');
});

test('all four rotated corner handles retain the opposite corner; Shift keeps the current aspect ratio',()=>{
 for(const rotation of [0,.61,Math.PI/2,-1.4])for(const sx of [-1,1])for(const sz of [-1,1]){
  const image=normalizeFieldImage(solid(0,255,{x:.2,z:-.3,width:.6,depth:.4,rotation})),fixed=imageCornerV23(image,-sx,-sz),c=Math.cos(rotation),s=Math.sin(rotation),point={x:fixed.x+c*sx*.91+s*sz*.33,z:fixed.z-s*sx*.91+c*sz*.33};
  const resized=resizeFieldImageCornerV23(image,point,sx,sz),corner=imageCornerV23(resized,-sx,-sz);near(resized.width,.91);near(resized.depth,.33);near(corner.x,fixed.x);near(corner.z,fixed.z);
  const constrained=resizeFieldImageCornerV23(image,point,sx,sz,{aspect:true});near(constrained.width/constrained.depth,image.width/image.depth);
 }
 for(const [width,depth]of [[13,7],[.019,.014],[.837,.413]]){
  const image=normalizeFieldImage(solid(0,255,{width:.8,depth:.4,rotation:.4})),fixed=imageCornerV23(image,-1,-1),c=Math.cos(image.rotation),s=Math.sin(image.rotation);
  const point={x:fixed.x+c*width+s*depth,z:fixed.z-s*width+c*depth},resized=resizeFieldImageCornerV23(image,point,1,1,{snap:true,step:.01,aspect:true}),opposite=imageCornerV23(resized,-1,-1);
  near(resized.width/resized.depth,2);near(opposite.x,fixed.x);near(opposite.z,fixed.z);assert.ok(resized.width>=.05&&resized.depth>=.05&&resized.width<=12&&resized.depth<=12);
  if(width===13){near(resized.width,12);near(resized.depth,6);}else if(width<.05){near(resized.width,.1);near(resized.depth,.05);}else near(resized.width,.84);
 }
});

test('transparent route modules paint only their lines in geometry, CPU pixels, mobile optics and gallery previews',()=>{
 const tile=makeFieldObject('track-straight','line-tile',{x:0,z:0,width:.6,depth:.6,lineWidth:.04,lineColor:'#000000',color:'#ffffff'}),state=sensorState([tile]);
 const group=buildFieldObject(tile,state);try{
  const meshes=[];group.traverse(node=>{if(node.isMesh)meshes.push(node);});assert.ok(meshes.some(node=>node.name==='track-edit-footprint'&&node.material.opacity===0));assert.equal(meshes.filter(node=>node.geometry.type==='BoxGeometry').length,0);
  assert.ok(hit(group,.2,0),'empty square corners remain selectable');near(probe(state,.2,0),128/255);near(probe(state,0,0),0);
  const view=planRenderer(state);try{view.render();assert.deepEqual(view.pixel(.2,0),[128,128,128]);assert.ok(view.pixel(0,0).every(c=>c<8));}finally{view.dispose();}
  tile.inverted=true;near(probe(state,0,0),1);near(probe(state,.2,0),128/255);
  const svg=fieldDocumentPreviewSVG(createFieldDocument(state));assert.match(svg,/data-decal-id="line-tile"/);const groupText=svg.match(/<g data-decal-id="line-tile"[^>]*>(.*?)<\/g>/)[1];assert.ok(!groupText.includes('<rect'));assert.ok(groupText.includes('fill="none"'));
 }finally{dispose(group);}
});

test('image and route geometry follow exact ramp and platform faces without spanning an artificial diagonal across steps',async()=>{
 const ramp=makeFieldObject('ramp-30','ramp',{width:.8,depth:.8,height:.2,locked:true}),platform=makeFieldObject('platform-30','platform',{x:.65,width:.4,depth:.6,height:.31,locked:true}),objects=[ramp,platform],image=normalizeFieldImage(solid(0,255,{width:1.6,depth:1,projection:'surface'}));
 await decoded(image,()=>{
  const surface=createFieldImageSurface(field(image),objects);try{
   for(const [x,z]of [[0,.3],[0,0],[0,-.3],[.65,0],[.42,0]]){const expected=decalSurfaceSamplerV23(objects,image)(x,z),h=hit(surface,x,z);assert.ok(h);near(h.point.y,expected+.000008,2e-8);const uv=fieldImageUV(image,x,z);near(h.uv.x,uv.u,1e-7);near(h.uv.y,uv.v,1e-7);}
   assert.ok(objectDecalFacesV23(ramp).some(face=>face.normal.z>.1));
   const tile=makeFieldObject('track-straight','ramp-line',{width:.6,depth:.6,x:0,z:0,y:0}),mesh=buildFieldObject(tile,{field:field(image),objects:[...objects,tile],lines:[]});
   try{for(const z of [-.25,0,.25])near(hit(mesh,0,z).point.y,fieldSurfaceAtV19(ramp,0,z).top+.00001,2e-8);}finally{dispose(mesh);}
   measurements.projectedImageTriangles=surface.geometry.attributes.position.count/3;assert.ok(measurements.projectedImageTriangles<40,'two planar supports need a bounded clipped mesh');
  }finally{dispose(surface);}
 });
});

test('opaque and transparent image pixels read from the actual raised surface; legacy floor images remain occluded',async()=>{
 const image=normalizeFieldImage(imageFixture({pixels:[0,0,0,255,0,0,0,0,0,0,0,255,0,0,0,0],projection:'surface'})),platform=makeFieldObject('platform-30','stage',{width:.8,depth:.8,height:.05,locked:true,color:'#808080',material:'plastic'});
 await decoded(image,()=>{
  const state=sensorState([platform],image),base=colorReflectance(resolveFieldAppearance(platform).color);near(probe(state,-.3,0,.05),0);assert.equal(state.sim.lineSensorRays[0].surfaceId,'stage');near(probe(state,.3,0,.05),base);
  const ctx={groundBody:{}},hitAt=x=>({hitPointWorld:{x,y:.05,z:0},hitNormalWorld:{x:0,y:1,z:0},body:{fieldObject:platform}});
  assert.deepEqual(manipulatorSurfaceColorV20(ctx,state,hitAt(-.3),{tilePaths}),{r:0,g:0,b:0});const hex=resolveFieldAppearance(platform).color.slice(1),materialRGB={r:parseInt(hex.slice(0,2),16),g:parseInt(hex.slice(2,4),16),b:parseInt(hex.slice(4,6),16)};assert.deepEqual(manipulatorSurfaceColorV20(ctx,state,hitAt(.3),{tilePaths}),materialRGB);
  const view=planRenderer(state);try{view.render();assert.ok(view.pixel(-.3,0).every(c=>c<8));assert.ok(view.pixel(.3,0).every(c=>c>55));}finally{view.dispose();}
  state.field.image={...image,projection:'ground'};near(probe(state,-.3,0,.05),base);state.field.image={...image,opacity:.5};near(probe(state,-.3,0,.05),base*.5);state.field.image={...image,sensors:false};near(probe(state,-.3,0,.05),base);
  measurements.raisedPixelReflectance={opaque:0,transparent:base,halfOpacity:base*.5,legacyFloor:base};
 });
});

test('overlapping coplanar supports composite image opacity and PNG alpha once, matching a single support and optical sampling',async()=>{
 const first=makeFieldObject('platform-30','first',{width:.5,depth:.5,height:.05,locked:true,material:'plastic'}),second={...first,id:'second',x:.1};
 for(const [alpha,opacity]of [[255,.5],[128,1]]){
  const image=normalizeFieldImage(solid(0,alpha,{projection:'surface',opacity}));await decoded(image,()=>{
   const single=sensorState([structuredClone(first)],image),overlap=sensorState([structuredClone(first),structuredClone(second)],image),a=planRenderer(single);let expected;
   try{a.render();expected=a.pixel(0,0);}finally{a.dispose();}
   const b=planRenderer(overlap);try{
    // The second solid's vertex lighting can change integer base RGB by one
    // unit. A repeated alpha pass previously halved all three components.
    b.render();assert.ok(b.pixel(0,0).every((value,index)=>Math.abs(value-expected[index])<=2),'coplanar overlap must not apply the same raster twice');
    const p=b.image.geometry.attributes.position;let coveredArea=0;
    for(let i=0;i<p.count;i+=3)if(Math.abs(p.getY(i)-.050008)<1e-6){const ax=p.getX(i),az=p.getZ(i),bx=p.getX(i+1),bz=p.getZ(i+1),cx=p.getX(i+2),cz=p.getZ(i+2);coveredArea+=Math.abs((bx-ax)*(cz-az)-(bz-az)*(cx-ax))/2;}
    near(coveredArea,.3,1e-7);
   }finally{b.dispose();}
   near(probe(single,0,0,.05),probe(overlap,0,0,.05));
  });
 }
});

test('start, finish and checkpoint labels remain above opaque imagery and track ink while disabled semantic ink stays invisible to sensors',async()=>{
 const image=normalizeFieldImage(solid(0,255,{projection:'surface'})),platform=makeFieldObject('platform-30','stage',{width:.9,depth:.9,height:.08,locked:true}),zone=makeFieldObject('zone-finish','finish',{width:.5,depth:.5,y:.08,inkEnabled:false}),tile=makeFieldObject('track-cross','cross',{width:.6,depth:.6,y:.08,lineWidth:.04,lineColor:'#000000',color:'#ffffff'}),state=sensorState([platform,tile,zone],image);
 await decoded(image,()=>{
  const view=planRenderer(state);try{const pixels=view.render();let red=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>pixels[i+1]*1.3&&pixels[i]>pixels[i+2]*1.25&&pixels[i]>100)red++;assert.ok(red>80,'finish glyphs and outline are still legible over the black image');measurements.finishOverlayPixels=red;}finally{view.dispose();}
  assert.equal(checkpointInkAt(state.field,state.objects,.249,0,.08),null);near(probe(state,.249,0,.08),0);
  platform.height=.17;near(decalSurfaceSamplerV23(state.objects,zone)(0,0),.17);assert.equal(fieldZoneContainsPoint({x:0,z:0,y:.17},zone,state.objects),true);assert.equal(fieldZoneContainsPoint({x:0,z:0,y:0},zone,state.objects),false);
  const placed=seatedObjectPosition(state,{...zone,y:0},0,.1);near(placed.y,.17);
 });
});

test('opted-in zone rim is the final sensor paint above vector and ready lines, while its label adds no signal',()=>{
 const zone=makeFieldObject('zone-finish','finish',{width:.6,depth:.6,inkEnabled:true,color:'#ff0000'}),tile=makeFieldObject('track-cross','line',{width:.8,depth:.8,lineColor:'#000000',lineWidth:.06}),state=sensorState([tile,zone]);state.lines=[{id:'overlapping-guide',points:[[-.5,0],[.5,0]],width:.04,color:'#000000'}];
 near(probe(state,.296,0),.2126);near(probe(state,0,0),0);const ctx={groundBody:{}},hit={hitPointWorld:{x:.296,y:0,z:0},hitNormalWorld:{x:0,y:1,z:0},body:ctx.groundBody};assert.deepEqual(manipulatorSurfaceColorV20(ctx,state,hit,{tilePaths}),{r:255,g:0,b:0});
 zone.inkEnabled=false;near(probe(state,.296,0),0);assert.deepEqual(manipulatorSurfaceColorV20(ctx,state,hit,{tilePaths}),{r:0,g:0,b:0});
});

test('a sloped finish uses surface altitude for a crossing and records the result without stopping the VM',()=>{
 const ramp=makeFieldObject('ramp-30','ramp',{width:.8,depth:.8,height:.24,locked:true}),finish=makeFieldObject('zone-finish','finish',{x:0,z:0,y:.12,width:.4,depth:.4,inkEnabled:false}),objects=[ramp,finish],at=z=>({x:0,z,y:fieldSurfaceAtV19(ramp,0,z).top}),state={field:field(),objects,sim:{x:0,z:.35,y:at(.35).y,time:0,running:true,left:.3,right:.3}};
 const from=at(.35),to=at(0),entry=fieldZoneSegmentEntry(from,to,finish,objects);assert.ok(entry>0&&entry<1);assert.equal(fieldZoneSegmentEntry({...from,y:0},{...to,y:0},finish,objects),null);
 resetCourse(state);updateCourse(state,from,to,1);assert.equal(state.sim.course.finished,true);assert.equal(state.sim.running,true);near(state.sim.left,.3);near(state.sim.right,.3);
});

function sceneFixture(image){
 const dom=fakeDom(),registered=new WeakMap(),oldAdd=dom.Node.prototype.addEventListener;
 dom.Node.prototype.addEventListener=function(type,fn,options){oldAdd.call(this,type,fn);if(!registered.has(this))registered.set(this,new Map());registered.get(this).set(fn,options===true||options?.capture===true);};
 const state={robot:robotPresetConfig('user'),field:{...field(image),snapEnabled:false},objects:[],lines:[],view:{grid:false,trail:false},selected:null,sim:{x:-.8,y:0,z:.8,yaw:0,running:false}},events=[],history=[],commits=[];
 state.robot.parts={};const host=new dom.Node();
 const view=createView(host,{kind:'field',state,onSelect:selected=>{state.selected=selected;view.setState(state);},onEditStart:()=>{events.push('start');history.push(state.field.image);},onImageMove:value=>{events.push('commit');commits.push(value);},onEditEnd:()=>events.push('end')});
 const canvas=host.children[0];view.setCamera('top',true);dom.step();
 function emit(type,options={}){let stopped=false;const event={type,pointerId:1,pointerType:'mouse',button:0,clientX:140,clientY:110,pageX:140,pageY:110,altKey:true,preventDefault(){},stopPropagation(){stopped=true;},...options};for(const target of [canvas,dom.doc])for(const capture of [true,false]){if(stopped)break;for(const callback of target.events.get(type)||[])if(!!registered.get(target)?.get(callback)===capture)callback(event);}}
 function screen(x,z,y=0){const stats=view.getRenderStats(),camera=new THREE.PerspectiveCamera(42,280/220,.025,80);camera.position.fromArray(stats.cameraPosition);camera.lookAt(new THREE.Vector3(...stats.cameraTarget));camera.updateMatrixWorld();const p=new THREE.Vector3(x,y,z).project(camera);return {clientX:(p.x+1)*140,pageX:(p.x+1)*140,clientY:(1-p.y)*110,pageY:(1-p.y)*110};}
 const drag=(from,to,extra={})=>{emit('pointerdown',{...screen(from.x,from.z,from.y),...extra});emit('pointermove',{...screen(to.x,to.z,to.y),...extra});emit('pointerup',{...screen(to.x,to.z,to.y),...extra});};
 return {state,view,dom,events,history,commits,emit,screen,drag,dispose(){view.dispose();dom.restore();}};
}

test('real scene clicks and moves select the image, produce one undo transaction, preserve camera/bytes and round trip through a field file',async()=>{
 const image=normalizeFieldImage(solid(0,255,{width:.8,depth:.6,projection:'surface'}));await decoded(image,()=>{
  const h=sceneFixture(image);try{
   h.emit('pointerdown',h.screen(.15,.1));h.emit('pointerup',h.screen(.15,.1));h.dom.step();assert.deepEqual(h.state.selected,{kind:'image',id:'field-image'});assert.deepEqual(h.events,[]);
   const camera=h.view.getRenderStats().cameraPosition;h.drag({x:.15,z:.1},{x:.35,z:.2});near(h.state.field.image.x,.2,2e-5);near(h.state.field.image.z,.1,2e-5);assert.equal(h.state.field.image.dataUrl,image.dataUrl);assert.deepEqual(h.events,['start','commit','end']);assert.equal(h.history.length,1);assert.equal(h.commits.length,1);assert.ok(distance(camera,h.view.getRenderStats().cameraPosition)<1e-8);
   assert.deepEqual(parseFieldDocument(JSON.stringify(createFieldDocument(h.state))).field.image,h.state.field.image);
   h.state.field.image=h.history.pop();h.view.setState(h.state);h.dom.step();assert.deepEqual(h.state.field.image,image);const bounds=h.view.getRenderStats().selectionRadius;near(bounds[0],.4,1e-6);near(bounds[1],.3,1e-6);
   h.state.objects.push(makeFieldObject('ball-tennis','over-image',{x:.15,z:.1}));h.view.setState(h.state);h.dom.step();h.emit('pointerdown',h.screen(.15,.1,.06));h.emit('pointerup',h.screen(.15,.1,.06));assert.deepEqual(h.state.selected,{kind:'object',id:'over-image'},'selecting an image never traps clicks on a solid above it');
  }finally{h.dispose();}
 });
});

test('real corner drag resizes independently, a second finger ends one edit, and right drag only orbits',async()=>{
 const image=normalizeFieldImage(solid(0,255,{width:.7,depth:.5,projection:'surface'}));await decoded(image,()=>{
  const h=sceneFixture(image);try{
   h.state.selected={kind:'image',id:'field-image'};h.view.setState(h.state);h.dom.step();const fixed=imageCornerV23(image,-1,-1);
   h.drag({x:.35,z:.25,y:.0005},{x:.51,z:.34,y:.0005});near(h.state.field.image.width,.86,2e-5);near(h.state.field.image.depth,.59,2e-5);const corner=imageCornerV23(h.state.field.image,-1,-1);near(corner.x,fixed.x,2e-5);near(corner.z,fixed.z,2e-5);assert.deepEqual(h.events,['start','commit','end']);
   h.events.length=0;const before=h.state.field.image;h.emit('pointerdown',{...h.screen(before.x,before.z),pointerType:'touch',pointerId:11});h.emit('pointermove',{...h.screen(before.x+.15,before.z+.1),pointerType:'touch',pointerId:11});h.emit('pointerdown',{...h.screen(before.x-.1,before.z),pointerType:'touch',pointerId:12});h.emit('pointerup',{pointerType:'touch',pointerId:12});h.emit('pointerup',{pointerType:'touch',pointerId:11});assert.deepEqual(h.events,['start','commit','end']);
   h.view.setCamera('perspective',true);h.dom.step();const saved=h.state.field.image,camera=h.view.getRenderStats().cameraPosition;h.emit('pointerdown',{button:2,clientX:140,clientY:110});h.emit('pointermove',{button:2,clientX:170,clientY:128});h.emit('pointerup',{button:2,clientX:170,clientY:128});assert.equal(h.state.field.image,saved);assert.ok(distance(camera,h.view.getRenderStats().cameraPosition)>.01);
  }finally{h.dispose();}
 });
});

test('actual image rotation and pointer cancellation commit once and leave an undoable image transform',async()=>{
 const image=normalizeFieldImage(solid(0,255,{width:.8,depth:.6,projection:'surface'}));await decoded(image,()=>{
  const h=sceneFixture(image);try{
   h.state.selected={kind:'image',id:'field-image'};h.view.setState(h.state);h.view.setTool('rotate');h.dom.step();const center=h.screen(0,0);
   h.emit('pointerdown',center);h.emit('pointermove',{...center,clientX:center.clientX+30,pageX:center.pageX+30});h.emit('pointercancel',{...center,clientX:center.clientX+30,pageX:center.pageX+30});near(h.state.field.image.rotation,.36,1e-8);assert.deepEqual(h.events,['start','commit','end']);assert.equal(h.history.length,1);assert.equal(h.history[0],image);
   const snapshot=h.state.field.image;h.emit('pointerup',center);assert.equal(h.state.field.image,snapshot);assert.deepEqual(h.events,['start','commit','end']);
  }finally{h.dispose();}
 });
});

after(()=>{
 const sourceChangedDuringRun=files.filter(path=>digest(path)!==sourceSha256[path]);
 const report={revision:23,suite:'field-decals',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,sourceChangedDuringRun,scope:'Real Three.js geometry/raycast/scene gestures, CPU pixels, physical mobile optical probes, colour sampling, route triggers and strict field serialization. Browser decode and DOM boundaries use deterministic doubles. No physical-device or GPU-layout claim.'};
 writeFileSync(new URL('../assets/validation/field-decals-v23.json',import.meta.url),JSON.stringify(report,null,2)+'\n');assert.deepEqual(sourceChangedDuringRun,[]);
});
