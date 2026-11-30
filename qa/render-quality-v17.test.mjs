import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {featureEdgeTopology,addModelEdges,updateModelEdges} from '../src/model-edges.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {optimizeRobotViewV15,reduceRobotSurfaceV17} from '../src/render-detail-v15.js';
import {createRobotModel} from '../src/robot-model.js';
import {buildStandardTTWheel} from '../src/standard-wheels-v5.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {createFieldBallModel,fieldSurfaceMaterialV11,tennisSeamCurveV17,createFieldMaterialTexture} from '../src/field-appearance-v11.js';
import {createManipulatorModel,createManipulatorConfig,getManipulatorToolPose,getManipulatorCollisionBoxes} from '../src/manipulator-v15.js';
import {buildFieldObject} from '../src/scene.js';
import {makeFieldObject} from '../src/field-catalog-v9.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {pngBytes} from './field-image-fixtures-v13.mjs';
const checks=[],failures=[],measurements={},sourcePaths=['src/model-edges.js','src/canvas-renderer.js','src/render-detail-v15.js','src/field-appearance-v11.js','src/manipulator-v15.js','src/scene.js','src/field-catalog-v9.js','qa/render-quality-v17.test.mjs'];
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,message:error.message});throw error;}});
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
const sha=data=>createHash('sha256').update(data).digest('hex');
const countTriangles=root=>{let triangles=0;root.traverse(n=>{if(n.isMesh)triangles+=(n.geometry.index?.count??n.geometry.attributes.position.count)/3;});return triangles;};
const dispose=root=>root.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[])){m.map?.dispose();m.dispose();}});
mkdirSync('assets/validation',{recursive:true});

check('smooth cup-sized tubes keep only real end boundaries, while boxes and cylinder rims keep creases',()=>{
 const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(.020,.025,0),new THREE.Vector3(0,.050,0)]),tube=new THREE.TubeGeometry(curve,32,.004,10,false),before=tube.attributes.position.array.slice();
 const t=featureEdgeTopology(tube,26);assert.equal(t.feature.length/6,20,'ten edges at each open end; no 36-degree facet wireframe');assert.ok(t.smooth.length>0,'camera-dependent silhouette stays available');assert.deepEqual(tube.attributes.position.array,before);
 assert.equal(featureEdgeTopology(new THREE.BoxGeometry(1,1,1)).feature.length/6,12);
 assert.equal(featureEdgeTopology(new THREE.CylinderGeometry(.5,.5,1,32)).feature.length/6,64);
 assert.equal(featureEdgeTopology(new THREE.SphereGeometry(.04,24,12)).feature.length,0);
 measurements.tubeStaticEdges=t.feature.length/6;
});

check('safe reduction preserves a thin plate plane and separates opposite faces',()=>{
 const shape=new THREE.Shape();shape.moveTo(-.04,-.04);shape.lineTo(.04,-.04);shape.lineTo(.04,.04);shape.lineTo(-.04,.04);shape.closePath();const hole=new THREE.Path();hole.absarc(0,0,.006,0,Math.PI*2,true);shape.holes.push(hole);
 const geometry=new THREE.ExtrudeGeometry(shape,{depth:.002,bevelEnabled:false,curveSegments:64}),source=geometry.attributes.position.array.slice(),reduced=reduceRobotSurfaceV17(geometry.clone(),.002),p=reduced.attributes.position;
 for(let i=0;i<p.count;i++)assert.ok(Math.min(Math.abs(p.getZ(i)),Math.abs(p.getZ(i)-.002))<1e-8,'a planar plate cannot become sloped triangle patches');assert.deepEqual(geometry.attributes.position.array,source);
 const mesh=new THREE.Mesh(reduced,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.updateMatrixWorld(true);const ray=new THREE.Raycaster(new THREE.Vector3(0,0,.1),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObject(mesh).length,0,'through-hole remains a void');
 assert.ok(reduced.index,'shared normals/positions remain indexed for repeated CPU views');dispose(mesh);geometry.dispose();
});

check('observer reduces tiny stock fasteners without closing edited bores or changing field CAD',()=>{
 const stock=()=>new THREE.CylinderGeometry(.003,.003,.009,24),cases=[];
 const renderCopy=(geometry,{mini=true,textured=false,custom=false}={})=>{
  const group=new THREE.Group(),material=new THREE.MeshStandardMaterial({color:'#c9d3dd'});
  if(textured)material.map=new THREE.Texture();
  const mesh=new THREE.Mesh(geometry,material);group.add(mesh);group.userData.customPart=custom;
  const originalPositions=geometry.attributes.position.array.slice(),bounds=new THREE.Box3().setFromObject(group);
  const robot={group,parts:new Map([['part',group]])};optimizeRobotViewV15(robot,{mini});group.updateMatrixWorld(true);
  const after=new THREE.Box3().setFromObject(group);assert.ok(bounds.min.distanceTo(after.min)<1e-8&&bounds.max.distanceTo(after.max)<1e-8);
  assert.deepEqual(geometry.attributes.position.array,originalPositions,'the source geometry remains unchanged');
  cases.push(group);return group;
 };
 try{
  const miniature=renderCopy(stock());assert.equal(countTriangles(miniature),48);
  assert.equal(miniature.userData.renderDetailV15.sourceTriangles,96,'accounting retains the full source mesh');
  let maximumRadialError=0;
  for(let i=0;i<72;i++){
   const angle=i*Math.PI*2/72,direction=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle));
   const hits=new THREE.Raycaster(direction.clone().multiplyScalar(.01),direction.clone().negate()).intersectObject(miniature,true);
   assert.ok(hits.length>0);const radius=.01-hits[0].distance;maximumRadialError=Math.max(maximumRadialError,.003-radius);
   assert.ok(radius>=.003*Math.cos(Math.PI/12)-1e-8&&radius<=.003+1e-8,'small-head contour stays within its analytic chord bound');
  }
  assert.equal(countTriangles(renderCopy(stock(),{mini:false})),96,'normal field detail stays unchanged');
  assert.equal(countTriangles(renderCopy(stock(),{textured:true})),96,'printed or mapped surfaces keep their UV tessellation');
  assert.equal(countTriangles(renderCopy(stock(),{custom:true})),96,'custom geometry is never rebuilt');
  assert.equal(countTriangles(renderCopy(new THREE.CylinderGeometry(.004,.004,.009,24))),96,'larger cylinders keep their detail');
  const moved=stock().rotateZ(Math.PI/2).translate(.014,0,0);
  assert.equal(countTriangles(renderCopy(moved)),96,'baked CAD transforms cannot be lost by reusing stale parameters');
  const drilled=stock();drilled.setIndex([...drilled.index.array.slice(0,drilled.groups[0].count)]);
  const bore=renderCopy(drilled);assert.equal(countTriangles(bore),48);
  assert.equal(new THREE.Raycaster(new THREE.Vector3(0,.02,0),new THREE.Vector3(0,-1,0)).intersectObject(bore,true).length,0,'removed caps remain an actual through-bore');
  measurements.miniatureFasteners={sourceTriangles:96,observerTriangles:48,maximumRadialErrorMillimetres:maximumRadialError*1000,excludedCases:6};
 }finally{for(const group of cases)dispose(group);}
});

check('yellow wheel keeps its five open windows and no triangulation crosses the spoke interiors',()=>{
 const dom=fakeDom(),W=360,renderer=new CanvasSceneRenderer({maxPixels:W*W});renderer.setSize(W,W);const shots=[];
 try{
  for(const optimized of [false,true]){
   const group=buildStandardTTWheel({id:'wheel-tt65',diameter:.065,width:.026});if(optimized)optimizeRobotViewV15({group,parts:new Map([['wheel',group]])},{mini:true});
   group.updateMatrixWorld(true);for(let k=0;k<5;k++){const angle=k*Math.PI*2/5+Math.PI/5,r=(.0115+.0325*.70)/2,ray=new THREE.Raycaster(new THREE.Vector3(.1,Math.cos(angle)*r,-Math.sin(angle)*r),new THREE.Vector3(-1,0,0));assert.equal(ray.intersectObject(group,true).length,0,'open spoke window '+k);}
   const scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5f8');scene.add(group);addModelEdges(group);const camera=new THREE.OrthographicCamera(-.041,.041,.041,-.041,.01,1);camera.position.set(.2,.007,.018);camera.lookAt(0,0,0);updateModelEdges(group,camera);renderer.render(scene,camera);shots.push(renderer.pixels.slice());dispose(group);
  }
  const yellow=(p,x,y)=>{const i=(y*W+x)*4;return p[i]>170&&p[i+1]>130&&p[i+2]<100;},mask=[];
  for(let y=3;y<W-3;y++)for(let x=3;x<W-3;x++){let safe=true;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)safe&&=yellow(shots[0],x+dx,y+dy);if(safe)mask.push((y*W+x)*4);}
  const falseDark=mask.filter(i=>shots[1][i]<120||shots[1][i+1]<100).length;assert.ok(mask.length>8000);assert.ok(falseDark<mask.length*.01,'less than 1% of source CAD yellow interiors receive false dark marks');
  measurements.wheelInterior={referencePixels:mask.length,falseDarkPixels:falseDark,maximumFraction:.01};
  const pixels=new Uint8Array(W*W*4*2);for(let y=0;y<W;y++)for(let i=0;i<2;i++)pixels.set(shots[i].subarray(y*W*4,(y+1)*W*4),(y*W*2+i*W)*4);writeFileSync('assets/validation/wheel-quality-v17.png',pngBytes(W*2,W,pixels));
 }finally{renderer.dispose();dom.restore();}
});

check('robot view stays below 30% of the source CAD and preserves dimensions and wheel motion',()=>{
 const stats=[];for(const id of ['user','round'])for(const mini of [true,false]){
  const config=robotPresetConfig(id),robot=createRobotModel(config,true),before=new THREE.Box3().setFromObject(robot.group);optimizeRobotViewV15(robot,{mini});const after=new THREE.Box3().setFromObject(robot.group),s=robot.group.userData.renderDetailV15;
  assert.ok(before.min.distanceTo(after.min)<.0001&&before.max.distanceTo(after.max)<.0001);assert.ok(s.triangles<s.sourceTriangles*.3);assert.ok(s.meshes<s.sourceMeshes*.3);assert.ok(s.triangles<(mini?55000:75000));
  robot.update({robot:config,sim:{wheelAngleL:.8,wheelAngleR:-.4,servoAngle:20}},false);near(robot.parts.get('wheelLeft').getObjectByName('spin').rotation.x,-.8);near(robot.parts.get('wheelRight').getObjectByName('spin').rotation.x,.4);
  stats.push({id,...s});dispose(robot.group);
 }measurements.robotDetail=stats;
});

check('world-space lighting is reused across static camera frames, then invalidated by a real mesh rotation',()=>{
 const dom=fakeDom(),renderer=new CanvasSceneRenderer({maxPixels:280*220});renderer.setSize(280,220);
 try{
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5f8');const mesh=new THREE.Mesh(new THREE.TorusGeometry(.05,.018,10,32),new THREE.MeshStandardMaterial({color:'#dac24c'}));scene.add(mesh);const camera=new THREE.PerspectiveCamera(40,280/220,.01,2);camera.position.set(.15,.15,.3);camera.lookAt(0,0,0);
  renderer.render(scene,camera);const first=renderer.info.render.lightingSamples,pixels=renderer.pixels.slice();assert.ok(first>200);renderer.render(scene,camera);assert.equal(renderer.info.render.lightingSamples,0);assert.deepEqual(renderer.pixels,pixels);
  const entry=renderer.lightingCache.get(mesh);camera.position.multiplyScalar(1.05);camera.lookAt(0,0,0);renderer.render(scene,camera);assert.equal(renderer.lightingCache.get(mesh),entry,'camera-only motion does not invalidate world lighting');assert.ok(renderer.info.render.lightingSamples<first*.05,'only newly-visible vertex sides need first-time lighting');
  mesh.rotation.y=.5;renderer.render(scene,camera);assert.notEqual(renderer.lightingCache.get(mesh),entry,'rotating the object invalidates the world lighting transform');assert.ok(renderer.info.render.lightingSamples>first*.5,'visible vertices are relit after object rotation');assert.notDeepEqual(renderer.pixels,pixels);
  measurements.lightSamples={first,unchanged:0,rotated:renderer.info.render.lightingSamples};dispose(mesh);
 }finally{renderer.dispose();dom.restore();}
});

check('CPU line preparation uses only the active drawRange, and conservative hidden-edge culling preserves every pixel',()=>{
 const dom=fakeDom(),renderer=new CanvasSceneRenderer({maxPixels:280*220});renderer.setSize(280,220);
 try{
  const geometry=new THREE.BufferGeometry(),positions=new Float32Array(30000);positions.set([-.01,0,0,.01,0,0]);geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setDrawRange(0,2);
  const line=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0})),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,280/220,.01,10);scene.add(line);camera.position.set(.3,.3,.5);camera.lookAt(0,0,0);
  const projected=[],baseProject=renderer.projectVertices;renderer.projectVertices=function(data,start,end){projected.push({capacity:data.count,start,end});return baseProject.call(this,data,start,end);};renderer.render(scene,camera);
  assert.equal(renderer.geometryData(geometry).positions,positions,'contiguous dynamic attributes are reused without copying their reserve');assert.deepEqual(projected,[{capacity:10000,start:0,end:2}]);renderer.projectVertices=baseProject;scene.remove(line);dispose(line);
  const model=createRobotModel(robotPresetConfig('user'),true);optimizeRobotViewV15(model,{mini:true});addModelEdges(model.group);scene.add(model.group);const cull=renderer.lineOccluded,results=[];
  for(const angle of [.45,1.9]){
   camera.position.set(Math.sin(angle)*.5,.29,Math.cos(angle)*.5);camera.lookAt(0,.075,0);updateModelEdges(model.group,camera);renderer.lineOccluded=()=>false;renderer.render(scene,camera);const reference=renderer.pixels.slice();
   renderer.lineOccluded=cull;renderer.render(scene,camera);assert.deepEqual(renderer.pixels,reference,'culling cannot erase one visible CAD pixel');assert.ok(renderer.info.render.lineCulled>renderer.info.render.lineCandidates*.25);results.push({angle,candidates:renderer.info.render.lineCandidates,culled:renderer.info.render.lineCulled});
  }
  measurements.cpuLineWork={reservedVertices:10000,projectedVertices:2,views:results};dispose(model.group);
 }finally{renderer.dispose();dom.restore();}
});

check('manipulator base inlays and open link plates stay separated inside the physical envelope',()=>{
 for(const kind of ['articulated','parallel']){
  const config={manipulator:createManipulatorConfig(kind)},model=createManipulatorModel(config),base=model.parts.get('arm-base'),upper=model.parts.get('arm-upper');
  const localBox=mesh=>{mesh.updateMatrix();return new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(mesh.matrix);};
  const baseShell=localBox(base.children[0]),basePanel=localBox(base.children[1]);assert.ok(basePanel.max.y-baseShell.max.y>.00015);assert.ok(basePanel.max.y<=.0200001);
  const plates=upper.children.filter(child=>child.name==='open-link-side');assert.equal(plates.length,2);
  const bounds=plates.map(localBox).sort((a,b)=>a.min.x-b.min.x);assert.ok(bounds[1].min.x-bounds[0].max.x>.015);
  for(const boundsOfPlate of bounds)assert.ok(boundsOfPlate.min.z>=-.0150001&&boundsOfPlate.max.z<=.0150001);
  model.group.updateMatrixWorld(true);
  const ray=new THREE.Raycaster(),direction=new THREE.Vector3(-1,0,0).transformDirection(upper.matrixWorld);
  ray.set(upper.localToWorld(new THREE.Vector3(.1,0,0)),direction);assert.equal(ray.intersectObjects(plates,false).length,0,'central openings are real empty mesh space');
  ray.set(upper.localToWorld(new THREE.Vector3(.1,.042,0)),direction);assert.ok(ray.intersectObjects(plates,false).length>0,'the same ray meets the solid end of a link plate');
  let before=0;model.group.traverse(n=>{if(n.isLine)before++;});assert.equal(before,0,'model does not carry a duplicate EdgesGeometry pass');
  addModelEdges(model.group);let excessive=0;model.group.traverse(n=>{if(n.isMesh&&n.children.filter(c=>c.isLine).length>2)excessive++;});assert.equal(excessive,0,'one static + one silhouette pass at most');dispose(model.group);
 }
});

check('16 mm suction seal and visible bellows fit a 20 mm cube without changing TCP height',()=>{
 const config={manipulator:{...createManipulatorConfig('parallel'),tool:'suction'}},model=createManipulatorModel(config),tool=getManipulatorToolPose(config),spec=getManipulatorCollisionBoxes(config).find(s=>s.id==='arm-suction-cup');
 near(tool.suctionRadius,.008);assert.deepEqual(spec.size,[.016,.015,.016]);const mesh=model.parts.get(spec.id).children.find(n=>n.isMesh),p=mesh.geometry.attributes.position;let max=0;for(let i=0;i<p.count;i++)max=Math.max(max,Math.hypot(p.getX(i),p.getZ(i)));near(max,.008,1e-8);dispose(model.group);
});

check('tennis has one flat continuous white seam between two felt panels, not a sinusoidal rope',()=>{
 const r=.0335,curve=tennisSeamCurveV17(r),eps=1e-6;
 for(let i=0;i<=256;i++)near(curve.getPoint(i/256).length(),r,1e-10);near(curve.getPoint(0).distanceTo(curve.getPoint(1)),0,1e-9);
 for(let i=0;i<4;i++){const t=i/4,point=curve.getPoint(t),a=point.clone().sub(curve.getPoint(t-eps)).normalize(),b=curve.getPoint(t+eps).sub(point).normalize();assert.ok(a.dot(b)>.99999);}
 const def={type:'ball',surfacePattern:'tennis',radius:r,material:'felt',color:'#c6d64b'},ball=createFieldBallModel(def,r,fieldSurfaceMaterialV11(def)),seams=ball.children.filter(n=>n.name==='ball-seam');assert.equal(seams.length,1);assert.equal(seams[0].geometry.parameters.profile,'surface-channel');assert.equal(ball.userData.seamPattern,'two-dumbbell-felt-panels');near(ball.userData.channelWidth,.002412);
 assert.ok(seams[0].material.every(m=>m.roughness>=.95));assert.ok(countTriangles(ball)<3500);measurements.tennis={diameterMillimetres:r*2000,seamMillimetres:ball.userData.channelWidth*1000,triangles:countTriangles(ball)};dispose(ball);
});

check('foam has deterministic bounded pores and retains its material colour',()=>{
 const a=createFieldMaterialTexture('foam','#abd8cf',{size:128,span:[.05,.05]}),b=createFieldMaterialTexture('foam','#abd8cf',{size:128,span:[.05,.05]});assert.equal(sha(a.image.data),sha(b.image.data));const reds=[];for(let i=0;i<a.image.data.length;i+=4)reds.push(a.image.data[i]);assert.ok(Math.max(...reds)-Math.min(...reds)>8);assert.equal(a.image.data.length,65536);a.dispose();b.dispose();
});

check('actual raster shows the tennis seam from three orientations, the smooth cup handle and the arm at bounded resolution',()=>{
 const dom=fakeDom(),W=360,H=320,renderer=new CanvasSceneRenderer({maxPixels:W*H});renderer.setSize(W,H);const panels=[];
 try{
  for(let i=0;i<3;i++){
   const r=.0335,def={type:'ball',surfacePattern:'tennis',radius:r,material:'felt',color:'#c6d64b'},ball=createFieldBallModel(def,r,fieldSurfaceMaterialV11(def)),scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5f8');scene.add(ball);ball.rotation.y=i*.9;
   const camera=new THREE.OrthographicCamera(-.043,.043,.0382,-.0382,.001,1);camera.position.set(.06,.075,.20);camera.lookAt(0,r,0);renderer.render(scene,camera);let felt=0,ivory=0;for(let j=0;j<renderer.pixels.length;j+=4){const[r,g,b]=renderer.pixels.subarray(j,j+3);if(g>125&&r>90&&g>b*1.5)felt++;if(r>180&&g>180&&b>120&&b<225&&Math.abs(r-g)<28)ivory++;}assert.ok(felt>20000);assert.ok(ivory>1000);panels.push(renderer.pixels.slice());dispose(ball);
  }
  const montage=new Uint8Array(W*H*4*3);for(let y=0;y<H;y++)for(let i=0;i<3;i++)montage.set(panels[i].subarray(y*W*4,(y+1)*W*4),(y*W*3+i*W)*4);writeFileSync('assets/validation/tennis-v17.png',pngBytes(W*3,H,montage));
  const config={manipulator:createManipulatorConfig('parallel')},model=createManipulatorModel(config),scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5f8');scene.add(model.group);addModelEdges(model.group);const camera=new THREE.PerspectiveCamera(35,W/H,.01,5);camera.position.set(.46,.32,.46);camera.lookAt(0,.14,-.1);updateModelEdges(model.group,camera);renderer.render(scene,camera);writeFileSync('assets/validation/manipulator-quality-v17.png',pngBytes(W,H,renderer.pixels));dispose(model.group);
  const cup=buildFieldObject(makeFieldObject('cup-inverted','cup-render-v17')),cupScene=new THREE.Scene();cupScene.background=new THREE.Color('#f3f5f8');cupScene.add(cup);const handle=cup.getObjectByName('coffee-cup-handle');assert.ok(handle);assert.equal(featureEdgeTopology(handle.geometry).feature.length/6,20);addModelEdges(cup);camera.position.set(.135,.10,.15);camera.lookAt(0,.025,0);updateModelEdges(cup,camera);renderer.render(cupScene,camera);writeFileSync('assets/validation/cup-quality-v17.png',pngBytes(W,H,renderer.pixels));dispose(cup);
 }finally{renderer.dispose();dom.restore();}
});
after(()=>{writeFileSync('assets/validation/render-quality-v17.json',JSON.stringify({revision:17,suite:'render-quality',passed:checks.length,failed:failures.length,checks,failures,measurements,physicalDeviceTest:false,sourceSha256:Object.fromEntries(sourcePaths.map(p=>[p,sha(readFileSync(p))]))},null,2)+'\n');});
