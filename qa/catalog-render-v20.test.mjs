import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {fakeDom} from './dom-harness-v16.mjs';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {createComponentPreview} from '../src/component-preview.js';
import {createFieldBallModel,fieldSurfaceMaterialV11} from '../src/field-appearance-v11.js';
import {FIELD_OBJECT_CATALOG,getFieldVariant,makeFieldObject,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {buildFieldObject,buildFieldCatalogObjectV24,createView} from '../src/scene.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';

const checks=[],measurements={};
const sources=['src/component-preview.js','src/canvas-renderer.js','src/catalog-visual-v20.js','src/field-appearance-v11.js','src/field-palette-v12.js','src/field-catalog-v9.js','src/field-properties-v10.js','src/field-geometry-v8.js','src/field-runtime-v9.js','src/field-interaction-v10.js','src/scene.js','src/model-edges.js','src/render-detail-v15.js','src/robot-model.js','src/robot-presets-v14.js','qa/dom-harness-v16.mjs','qa/catalog-render-v20.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)]));
function test(name,fn){return nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{
  const staleSources=sources.filter(path=>sha(path)!==sourceSha256[path]),passed=checks.filter(check=>check.passed).length;
  writeFileSync(new URL('../assets/validation/catalog-render-v20.json',import.meta.url),JSON.stringify({revision:20,suite:'catalog-render',passed,failed:checks.length-passed,checks,measurements,sourceSha256,staleSources,scope:'Actual software texture minification, bounded catalogue supersampling/lifecycle, basketball seam continuity at three orientations, book solids, physical foam cube dimensions/mass and normalization, and unsnapped floor projection through the production view. Native browser visual acceptance, WebGL depth behaviour and physical-device performance are separate checks.',browserLayoutTest:false,physicalDeviceTest:false},null,2)+'\n');
  assert.deepEqual(staleSources,[],'Tested sources must remain unchanged during the run');
});

const near=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);
function disposeTree(tree){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  tree.traverse(node=>{if(node.geometry)geometries.add(node.geometry);for(const material of Array.isArray(node.material)?node.material:node.material?[node.material]:[]){materials.add(material);for(const key of ['map','bumpMap','normalMap'])if(material[key])textures.add(material[key]);}});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}
function bitmapBounds(canvas){
  const pixels=canvas.image,background=[...pixels.subarray(0,3)];let left=canvas.width,top=canvas.height,right=-1,bottom=-1;
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
    const offset=(y*canvas.width+x)*4;
    if(Math.max(...background.map((channel,i)=>Math.abs(channel-pixels[offset+i])))<8)continue;
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
  }
  assert.ok(right>=left&&bottom>=top,'the production preview rendered a visible object');
  return {left,top,right,bottom,width:right-left+1,height:bottom-top+1};
}

test('subpixel surface grain is minified instead of turning into moving black and white pixels',()=>{
  const dom=fakeDom();
  try{
    const width=32,data=new Uint8Array(width*width*4);
    for(let y=0;y<width;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,value=(x+y)%2?255:0;data.set([value,value,value,255],i);}
    const texture=new THREE.DataTexture(data,width,width);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;
    const material=new THREE.MeshBasicMaterial({map:texture}),scene=new THREE.Scene();scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),material));
    const camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,10);camera.position.z=2;camera.lookAt(0,0,0);
    const render=filtered=>{texture.userData.cpuMipmaps=filtered;texture.needsUpdate=true;const renderer=new CanvasSceneRenderer({maxPixels:144});renderer.setSize(12,12);renderer.render(scene,camera);const values=[];for(let y=1;y<11;y++)for(let x=1;x<11;x++)values.push(renderer.pixels[(y*12+x)*4]);renderer.dispose();return values;};
    const unfiltered=render(false),filtered=render(true);
    assert.ok(Math.max(...unfiltered)-Math.min(...unfiltered)>200,'negative control retains the aliasing defect');
    assert.ok(Math.max(...filtered)-Math.min(...filtered)<3,'subpixel texture averages to a stable colour');
    assert.ok(filtered.every(v=>v>=185&&v<=190),'mipmap averages light in linear colour space');
    measurements.textureMinification={unfilteredRange:[Math.min(...unfiltered),Math.max(...unfiltered)],filteredRange:[Math.min(...filtered),Math.max(...filtered)]};
    disposeTree(scene);
  }finally{dom.restore();}
});

test('catalogue balls receive a bounded supersampled image even on a 1x display and stop when hidden',()=>{
  const dom=fakeDom();
  try{
    for(const id of ['ball-basketball-7','ball-football-5']){
      const definition=getFieldVariant(id),host=new dom.Node();host.clientWidth=144;host.clientHeight=100;
      const view=createComponentPreview(host,{component:definition,mini:true,modelFactory:spec=>createFieldBallModel(spec,spec.radius,fieldSurfaceMaterialV11(spec))});
      dom.step();const canvas=host.children[0];assert.equal(canvas.width,288);assert.equal(canvas.height,200);assert.ok(canvas.width*canvas.height<=80000);
      (measurements.previewBacking??=[]).push({id,css:[144,100],backing:[canvas.width,canvas.height],maximumPixels:80000});
      const before=canvas.putCount;view.setAutoRotate(true);dom.step();assert.ok(canvas.putCount>before);
      view.setActive(false);assert.equal(dom.frames.size,0);view.dispose();assert.equal(host.children.length,0);
    }
  }finally{dom.restore();}
});

test('ordinary and inverted track tiles keep a white surround while only their model rotates',()=>{
  const dom=fakeDom();
  try{
    for(const mini of [true,false]){
      const host=new dom.Node();host.clientWidth=144;host.clientHeight=100;
      const specs=['tile-straight-inverse','tile-straight'].map(id=>getFieldVariant(id)),before=structuredClone(specs);
      const view=createComponentPreview(host,{component:specs[0],mini,modelFactory:buildFieldCatalogObjectV24});
      const cornerPixels=()=>{const canvas=host.children[0];return [0,canvas.width-1,(canvas.height-1)*canvas.width,canvas.height*canvas.width-1].map(pixel=>[...canvas.image.subarray(pixel*4,pixel*4+4)]);};
      try{
        for(const spec of specs){
          view.setComponent(spec);
          for(const direction of ['iso','top','side']){view.setView(direction);dom.step();assert.deepEqual(cornerPixels(),Array.from({length:4},()=>[255,255,255,255]),spec.id+' '+direction+' keeps its surround white');}
          view.setView('iso');dom.step();const first=Buffer.from(host.children[0].image);view.setAutoRotate(true);dom.step();dom.step();view.setAutoRotate(false);dom.step();assert.notDeepEqual(Buffer.from(host.children[0].image),first,'the actual tile image rotates');assert.deepEqual(cornerPixels(),Array.from({length:4},()=>[255,255,255,255]));
          (measurements.tileSurround??=[]).push({id:spec.id,mini,backgroundRgba:cornerPixels()[0],tileColor:spec.color,lineColor:spec.lineColor,width:spec.width,depth:spec.depth,height:spec.height,mass:spec.mass});
        }
        assert.deepEqual(specs,before,'preview framing must not change catalog geometry, materials, optical colours or mass');
        const wood=getFieldVariant('block-wood');view.setComponent(wood);dom.step();assert.deepEqual(cornerPixels()[0],[246,248,252,255],'the surrounding colour of other catalog objects is preserved');
        view.setAutoRotate(true);dom.step();view.setActive(false);const frames=host.children[0].putCount;dom.step();assert.equal(host.children[0].putCount,frames);assert.equal(dom.frames.size,0);
      }finally{view.dispose();assert.equal(host.children.length,0);}
    }
  }finally{dom.restore();}
});

test('basketball channels remain continuous over the differently triangulated shell',()=>{
  const dom=fakeDom();
  try{
    const spec=getFieldVariant('ball-basketball-7'),ball=createFieldBallModel(spec,spec.radius,fieldSurfaceMaterialV11(spec)),scene=new THREE.Scene();ball.position.y=0;scene.add(ball);
    const renderer=new CanvasSceneRenderer({maxPixels:360000});renderer.setSize(600,600);
    const camera=new THREE.PerspectiveCamera(32,1,.00242,2);camera.position.copy(new THREE.Vector3(1.25,.9,1.4).normalize().multiplyScalar(.49));camera.lookAt(0,0,0);
    const seams=ball.children.filter(node=>node.name==='ball-seam');
    const missing=()=>{renderer.render(scene,camera);let count=0,samples=0;for(const seam of seams)for(let i=0;i<1024;i++){
      const point=seam.geometry.parameters.path.getPoint(i/1024).applyMatrix4(ball.matrixWorld),normal=point.clone().normalize();
      if(normal.dot(camera.position.clone().sub(point).normalize())<.3)continue;
      const p=point.clone().project(camera),x=Math.floor((p.x+1)*300),y=Math.floor((1-p.y)*300),offset=(y*600+x)*4;samples++;
      if(renderer.pixels[offset]>110||renderer.pixels[offset+1]>110)count++;
    }assert.ok(samples>700);return count;};
    for(const rotation of [0,.65,Math.PI/2]){ball.rotation.y=rotation;const gaps=missing();assert.equal(gaps,0,'every visible channel centre remains dark');(measurements.channelContinuity??=[]).push({rotation,missing:gaps});}
    ball.rotation.y=0;for(const seam of seams)for(const material of seam.material)material.polygonOffset=false;
    const oldGaps=missing();assert.ok(oldGaps>8,'negative control reproduces the old broken seam');measurements.channelNegativeControlMissing=oldGaps;
    renderer.dispose();disposeTree(scene);
  }finally{dom.restore();}
});

test('book fore edges are a continuous paper block without five raised dark ribs',()=>{
  // Build without a DOM as in the geometry/physics suites: text rasterization is
  // separately verified by the browser journey, but actual solids remain.
  for(const id of ['book-a4','book-pocket','book-ozhegov','book-a5']){
    const definition=getFieldVariant(id),model=buildFieldObject(definition),ribs=[];
    model.traverse(node=>{if(!node.isMesh||!node.geometry.parameters)return;const {width,height,depth}=node.geometry.parameters;if(width>definition.width*.7&&height<definition.height*.05&&depth<definition.depth*.01&&node.position.y>definition.height*.15&&node.position.y<definition.height*.85)ribs.push(node);});
    assert.equal(ribs.length,0,id+' must not look like a striped crate');
    const pages=model.getObjectByName('book-page-block');assert.ok(pages,'one continuous paper block');
    const size=new THREE.Box3().setFromObject(model.getObjectByName('book-front-cover')).getSize(new THREE.Vector3());near(size.x,definition.width);near(size.z,definition.depth);
    assert.ok(pages.material.map?.isDataTexture,'subtle page detail is a filtered surface, not extra rib geometry');
    (measurements.books??=[]).push({id,raisedPageRibs:ribs.length,coverSize:[size.x,size.z],physicalSize:[definition.width,definition.depth,definition.height]});
    disposeTree(model);
  }
});

test('the 3 cm foam cube sits between the 2 and 5 cm cubes with its own colour and exact physical mass',()=>{
  const variants=FIELD_OBJECT_CATALOG.filter(spec=>/^foam-/.test(spec.id));assert.deepEqual(variants.map(spec=>spec.id),['foam-20','foam-30','foam-50']);assert.equal(new Set(variants.map(spec=>spec.color)).size,3);
  for(const [index,size] of [.02,.03,.05].entries()){
    const object=makeFieldObject(variants[index].id,'cube-'+index);near(object.width,size);near(object.depth,size);near(object.height,size);near(object.mass,size**3*35);assert.equal(object.material,'foam');assert.equal(object.suctionSurface,'sealed-top');
    const restored=normalizeFieldObject(JSON.parse(JSON.stringify(object)),object.id,{width:2,depth:2});near(restored.width,size);near(restored.mass,object.mass);assert.equal(restored.color,object.color);
    (measurements.cubes??=[]).push({id:object.variantId,width:object.width,depth:object.depth,height:object.height,mass:object.mass,material:object.material,color:object.color});
  }
  const custom=normalizeFieldObject({...makeFieldObject('foam-20','kept'),width:.041,color:'#123456'},'kept',{width:2,depth:2});near(custom.width,.041);assert.equal(custom.color,'#123456');
  const wood=FIELD_OBJECT_CATALOG.findIndex(spec=>spec.id==='block-wood');assert.equal(FIELD_OBJECT_CATALOG[wood+1].id,'wall-board');
});

test('foam miniatures preserve the visible 2, 3 and 5 cm size progression in their actual raster images',()=>{
  const dom=fakeDom(),rendered=[];
  try{
    for(const id of ['foam-20','foam-30','foam-50']){
      const host=new dom.Node();host.clientWidth=144;host.clientHeight=100;
      const view=createComponentPreview(host,{component:getFieldVariant(id),mini:true,modelFactory:buildFieldObject});
      try{dom.step();rendered.push({id,...bitmapBounds(host.children[0])});}finally{view.dispose();}
    }
    for(let index=1;index<rendered.length;index++){
      assert.ok(rendered[index].width>rendered[index-1].width*1.35,'larger cubes have a visibly larger footprint');
      assert.ok(rendered[index].height>rendered[index-1].height*1.35,'the 3 cm cube is visibly between the 2 and 5 cm cubes');
    }
    for(const bounds of rendered){assert.ok(bounds.left>2&&bounds.top>2&&bounds.right<285&&bounds.bottom<197,'cube silhouettes remain wholly inside the card');}
    measurements.cubeMiniatureBounds={css:[144,100],backing:[288,200],rendered};
  }finally{dom.restore();}
});

test('closer field miniatures remain inside their cards in every standard orientation',()=>{
  // Book solids are built before the DOM double so this checks geometry and
  // framing independently of browser canvas typography and cover rasterization.
  const subjects=['block-wood','wall-board','book-ozhegov','book-a4','arch-garage','ramp-30'].map(id=>({id,definition:getFieldVariant(id),model:buildFieldObject(getFieldVariant(id))}));
  const dom=fakeDom(),rendered=[];
  try{
    for(const {id,definition,model} of subjects){
      const host=new dom.Node();host.clientWidth=144;host.clientHeight=100;
      const view=createComponentPreview(host,{component:definition,mini:true,modelFactory:()=>model});
      try{
        for(const orientation of ['iso','front','top','side']){
          view.setView(orientation);dom.step();const bounds=bitmapBounds(host.children[0]);
          assert.ok(bounds.left>2&&bounds.top>2&&bounds.right<285&&bounds.bottom<197,id+' '+orientation+' fits with a visible margin');
          if(id==='block-wood'&&orientation==='iso')assert.ok(bounds.height>125,'the wood miniature is closer than its former 119-pixel height');
          rendered.push({id,orientation,...bounds});
        }
      }finally{view.dispose();}
    }
    measurements.fieldMiniatureBounds={css:[144,100],backing:[288,200],rendered};
  }finally{dom.restore();}
});

test('pointer sensors project continuously to the floor without editor grid snapping or prop support height',()=>{
  const dom=fakeDom();let view;
  try{
    const robot=robotPresetConfig('user');robot.parts={};
    const state={robot,field:{width:2.4,depth:2.4,gridStep:.3,start:{x:0,z:0,yaw:0}},objects:[makeFieldObject('platform-30','support',{width:1.8,depth:1.8,height:.3})],lines:[],view:{snap:true},selected:null,sim:{x:0,y:0,z:0,yaw:0,running:false}};
    const host=new dom.Node();view=createView(host,{state,kind:'field',mini:true});view.setCamera('top');dom.step();
    const point=view.screenToField(153.7,121.3),next=view.screenToField(153.8,121.3),placement=view.getFieldPoint(153.7,121.3);
    assert.ok(point&&next&&placement);near(point.y,0);near(next.y,0);assert.ok(placement.y>.25,'the existing placement API still targets the support');
    assert.ok(point.distanceTo(next)>0&&point.distanceTo(next)<.01,'subpixel input moves continuously');
    assert.ok(Math.abs(point.x/.3-Math.round(point.x/.3))>.001,'sensor coordinates are not snapped to a grid line');
    assert.equal(view.screenToField(-1,50),null);assert.equal(view.screenToField(281,50),null);
    measurements.pointerProjection={floor:point.toArray(),placement:[placement.x,placement.y,placement.z],subpixelDistance:point.distanceTo(next)};
  }finally{view?.dispose();dom.restore();}
});
