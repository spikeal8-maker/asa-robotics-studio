import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import {createView,buildFieldAnnotation} from '../src/scene.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {createFieldZoneDecal} from '../src/field-feedback-v12.js';
import {fieldDocumentPreviewSVG} from '../src/field-library-v12.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {viewFrameIntervalV16} from '../src/field-decals-v16.js';
import {createPenStrokeMeshV16,createPenStrokeLayerV16} from '../src/pen-strokes-v16.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {fakeDom} from './dom-harness-v16.mjs';

const checks=[],failures=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,message:error.message});throw error;}});
check('checkpoint labels use Russian words or sequence numbers in the actual ring colour',()=>{
  for(const [kind,sequence,text]of [['start',1,'СТАРТ'],['checkpoint',12,'12'],['finish',9,'ФИНИШ']]){
    const decal=createFieldZoneDecal({zoneType:kind,sequence,width:.3,depth:.3,color:'#5579cf'}),label=decal.getObjectByName('zone-sequence-number'),outline=decal.getObjectByName('zone-ground-outline');
    assert.equal(label.userData.checkpointText,text);assert.equal(label.material.color.getHexString(),'5579cf');assert.equal(outline.material.color.getHexString(),'5579cf');
    assert.ok(outline.isMesh,'ring has a physical stroke width instead of platform-specific WebGL line width');
    const data=label.material.map.image.data;let opaque=0,transparent=0;
    for(let i=0;i<data.length;i+=4){if(data[i+3]){opaque++;assert.equal(data[i],255);assert.equal(data[i+1],255);assert.equal(data[i+2],255);}else transparent++;}
    assert.ok(opaque>150&&transparent>opaque,'tint mask contains real glyphs and transparent surroundings');
    for(const node of [label,outline,decal.userData.zoneSurface]){assert.equal(node.material.depthTest,true);assert.equal(node.material.depthWrite,false);assert.equal(node.material.polygonOffset,true);}
  }
});
check('actual CPU far rings stay continuous, the field grid stays below ink, and low bodies remain opaque',()=>{
  const dom=fakeDom(),width=640,height=480,renderer=new CanvasSceneRenderer({maxPixels:width*height});renderer.setSize(width,height);
  try{
    const scene=new THREE.Scene();scene.background=new THREE.Color('#f2f4f7');
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.MeshBasicMaterial({color:'#f2f4f7'}));floor.rotation.x=-Math.PI/2;scene.add(floor);
    const zone=createFieldZoneDecal({width:.3,depth:.3,zoneType:'checkpoint',color:'#4264d5'}),rim=zone.userData.zoneOutline,proxy=rim.userData.cpuLineGeometry,gpuPositions=rim.geometry.attributes.position.array.slice();scene.add(zone);
    assert.ok(proxy?.isBufferGeometry);assert.equal(rim.userData.cpuDepthBias,0);assert.equal(rim.userData.cpuDepthTolerance,2e-7);assert.equal(rim.userData.cpuLineWidth,1.1);
    const body=new THREE.Mesh(new THREE.BoxGeometry(.11,.026,.11),new THREE.MeshBasicMaterial({color:'#e36b52'}));body.position.set(.13,.013,0);body.visible=false;scene.add(body);
    const camera=new THREE.PerspectiveCamera(45,width/height,.01,50),ringCoverage=()=>{
      const blue=(x,y)=>{if(x<0||x>=width||y<0||y>=height)return false;const i=(y*width+x)*4,p=renderer.pixels;return p[i+2]>p[i]+12&&p[i+2]>p[i+1]+12;};
      let missing=0;for(let i=0;i<720;i++){
        const angle=i/720*Math.PI*2,p=new THREE.Vector3(Math.cos(angle)*.1491,Math.sin(angle)*.1491,0).applyMatrix4(rim.matrixWorld).project(camera),x=(p.x+1)*width/2,y=(1-p.y)*height/2;let covered=false;
        for(let py=Math.floor(y)-1;py<=Math.ceil(y)+1;py++)for(let px=Math.floor(x)-1;px<=Math.ceil(x)+1;px++)if(Math.hypot(px+.5-x,py+.5-y)<1.3&&blue(px,py))covered=true;
        if(!covered)missing++;
      }return missing;
    };
    measurements.distantCpuRings=[];
    for(const position of [[0,6,0],[2.8,4,4.8],[.2,1.6,5.5]]){
      camera.position.set(...position);camera.up.set(0,0,-1);camera.lookAt(0,0,0);zone.visible=true;body.visible=false;zone.userData.zoneSurface.visible=zone.userData.zoneLabel.visible=false;
      delete rim.userData.cpuLineGeometry;renderer.render(scene,camera);const missingBefore=ringCoverage();assert.ok(missingBefore>100,'the physical subpixel mesh reproduces a visibly broken far ring');
      rim.userData.cpuLineGeometry=proxy;renderer.render(scene,camera);const missingAfter=ringCoverage();assert.equal(missingAfter,0,'every half-degree sample has a visible AA contour within 1.3 px');
      // Put the low body across the actual rim, not only in its empty centre.
      body.visible=true;zone.visible=false;renderer.render(scene,camera);const before=renderer.pixels.slice(),depth=renderer.depth.slice();
      zone.visible=true;zone.userData.zoneSurface.visible=zone.userData.zoneLabel.visible=true;renderer.render(scene,camera);let bodyPixels=0,bodyPixelsChanged=0;
      for(let i=0;i<before.length;i+=4)if(before[i]===227&&before[i+1]===107&&before[i+2]===82){bodyPixels++;if(before[i]!==renderer.pixels[i]||before[i+1]!==renderer.pixels[i+1]||before[i+2]!==renderer.pixels[i+2])bodyPixelsChanged++;}
      assert.ok(bodyPixels>40);assert.equal(bodyPixelsChanged,0,'ground ink cannot recolour even one opaque body pixel');assert.deepEqual(renderer.depth,depth,'neither AA rim nor decal writes depth');
      measurements.distantCpuRings.push({position,angularSamples:720,missingBefore,missingAfter,bodyPixels,bodyPixelsChanged});
    }
    assert.deepEqual(rim.geometry.attributes.position.array,gpuPositions,'CPU readability never alters the WebGL/picking mesh');
    // Use the exact production grid factory, without exporting private scene
    // internals just for tests. A long coincident grid segment reproduces the
    // pale hairline through the centre of an otherwise opaque tape ribbon.
    const source=readFileSync('src/scene.js','utf8'),start=source.indexOf('function rectangleGrid('),end=source.indexOf('\nfunction simplifyPoints(',start);assert.ok(start>=0&&end>start);
    const rectangleGrid=vm.runInNewContext('('+source.slice(start,end)+')',{THREE}),grid=rectangleGrid(1.5,1.2,.3);assert.equal(grid.userData.cpuBeforeTransparent,true);scene.add(grid);
    const ribbon=buildFieldAnnotation({id:'grid-overlap',points:[[-.6,.15],[.6,.15]],width:.02,color:'#29343d'},{objects:[]});scene.add(ribbon);zone.visible=body.visible=false;
    const top=new THREE.OrthographicCamera(-.8,.8,.6,-.6,.01,5);top.position.set(0,2,0);top.up.set(0,0,-1);top.lookAt(0,0,0);
    grid.visible=false;renderer.render(scene,top);const ink=renderer.pixels.slice(),mask=[];for(let i=0;i<ink.length;i+=4)if(ink[i]<90&&ink[i+1]<90&&ink[i+2]<100)mask.push(i);assert.ok(mask.length>1000);
    const changed=()=>mask.filter(i=>ink[i]!==renderer.pixels[i]||ink[i+1]!==renderer.pixels[i+1]||ink[i+2]!==renderer.pixels[i+2]).length;
    grid.visible=true;grid.userData.cpuBeforeTransparent=false;renderer.render(scene,top);const gridChangesBefore=changed();assert.ok(gridChangesBefore>100,'the old final-line pass cuts visible grid hairs through the tape');
    grid.userData.cpuBeforeTransparent=true;renderer.render(scene,top);const gridChangesAfter=changed();assert.equal(gridChangesAfter,0);measurements.cpuGridUnderInk={inkPixels:mask.length,gridChangesBefore,gridChangesAfter};
    let proxyDisposed=false;proxy.addEventListener('dispose',()=>{proxyDisposed=true;});rim.geometry.dispose();assert.equal(proxyDisposed,true,'the reusable CPU proxy shares the mesh lifetime');
  }finally{renderer.dispose();dom.restore();}
});
check('saved field previews use the same Russian start and finish names',()=>{
  const svg=fieldDocumentPreviewSVG(createFieldPresetV9('lab'));
  assert.match(svg,/>СТАРТ<\/text>/);assert.match(svg,/>ФИНИШ<\/text>/);assert.doesNotMatch(svg,/>[SF]<\/text>/);
});
check('interactive WebGL observer views no longer inherit the 75 ms throttle',()=>{
  assert.equal(viewFrameIntervalV16({mini:true,interacting:true}),0);
  assert.ok(viewFrameIntervalV16({mini:true})<=1000/30);
  assert.equal(viewFrameIntervalV16({mini:false}),0);
  assert.ok(viewFrameIntervalV16({mini:true,software:true,interacting:true})<viewFrameIntervalV16({mini:true,software:true}));
});
check('real camera changes redraw the robot without recalculating stationary CAD placements',()=>{
  const dom=fakeDom();try{
    const state={robot:robotPresetConfig('user'),field:{width:2.4,depth:2.4},objects:[],lines:[],view:{},selected:null,sim:{x:0,y:0,z:0,yaw:0,wheelAngleL:0,wheelAngleR:0,running:false}},host=new dom.Node();
    const view=createView(host,{kind:'robot',mini:true,state});dom.step();const before=view.getRenderStats();
    for(let i=0;i<16;i++){view.zoom(i%2?1:-1);dom.step();}
    const after=view.getRenderStats();assert.ok(after.frames>before.frames+10);assert.equal(after.poseUpdates,before.poseUpdates);
    state.sim.wheelAngleL=.6;view.setState(state);dom.step();assert.equal(view.getRenderStats().poseUpdates,before.poseUpdates+1,'an actual moving wheel still updates');
    view.setActive(false);const hidden=view.getRenderStats();for(let i=0;i<10;i++){state.sim.wheelAngleL+=.1;view.setState(state);dom.step();}assert.deepEqual(view.getRenderStats(),hidden);assert.equal(dom.frames.size,0);
    measurements.cameraOnlyFrames=after.frames-before.frames;measurements.cameraOnlyPoseUpdates=after.poseUpdates-before.poseUpdates;measurements.observerTriangles=after.triangles;view.dispose();
  }finally{dom.restore();}
});
check('pen ink preserves measured contact heights rather than projecting a tool from the air',()=>{
  const points=[[.1,.03,.1],[.12,.03,.1],[.12,.04,.12]],width=.002,half=width/2,epsilon=1e-7;
  const mesh=createPenStrokeMeshV16({width,points,color:'#4264d5'}),empty=createPenStrokeMeshV16({points:[]}),p=mesh.geometry.attributes.position;
  try{
    const vertexCount=mesh.geometry.index?.count??p.count;assert.ok(vertexCount>=3&&vertexCount%3===0,'contacts produce drawable triangles');
    const distanceToSegment=(x,z,a,b)=>{
      const dx=b[0]-a[0],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz);
    };
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);assert.ok([x,y,z].every(Number.isFinite),'ink vertices are finite');
      assert.ok(y>=.030009&&y<=.040011,'elevated contacts never project down to the floor');
      assert.ok(Math.min(distanceToSegment(x,z,points[0],points[1]),distanceToSegment(x,z,points[1],points[2]))<=half+epsilon,'ink stays within half the stroke width of the actual path');
    }
    const bounds=new THREE.Box3().setFromBufferAttribute(p);
    for(const [axis,index]of [['x',0],['z',2]]){
      assert.ok(Math.abs(bounds.min[axis]-(Math.min(...points.map(point=>point[index]))-half))<epsilon);
      assert.ok(Math.abs(bounds.max[axis]-(Math.max(...points.map(point=>point[index]))+half))<epsilon);
    }
    assert.ok(bounds.max.y>.04);assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.userData.noPick,true);
    mesh.updateMatrixWorld(true);
    const hitsAt=(x,z)=>{
      const hits=[],ray=new THREE.Raycaster(new THREE.Vector3(x,.06,z),new THREE.Vector3(0,-1,0),0,.1);
      // Selection intentionally ignores ink; inspect the actual render triangles.
      THREE.Mesh.prototype.raycast.call(mesh,ray,hits);return hits;
    };
    const contacts=[['start cap',.1-half*.6,.1+half*.4,.03001],['flat segment',.11,.1,.03001],['outside turn',.12+half*.4,.1-half*.4,.03001],['rising segment',.12,.11,.03501],['end cap',.12+half*.4,.12+half*.6,.04001]];
    for(const [name,x,z,y]of contacts){const hits=hitsAt(x,z);assert.ok(hits.length>0,`${name} contains ink triangles`);for(const hit of hits)assert.ok(Math.abs(hit.point.y-y)<epsilon,`${name} retains the measured or interpolated world height`);}
    for(const [x,z]of [[.1-half*1.5,.1],[.12,.12+half*1.5],[.11,.11]])assert.equal(hitsAt(x,z).length,0,'ink does not extend beyond its caps or bridge empty space inside a turn');
    assert.equal(empty.geometry.attributes.position.count,0);
    measurements.penContactGeometry={vertices:vertexCount,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},width,contactProbes:contacts.length,emptyProbes:3};
  }finally{for(const item of [mesh,empty]){item.geometry.dispose();item.material.dispose();}}
});
check('pen history reuses completed buffers and clears after simulation reset',()=>{
  const layer=createPenStrokeLayerV16(),first={id:'a',points:[[0,0,0],[.01,0,0]]},second={id:'b',points:[[.1,0,0],[.11,0,0]]},sim={penStrokes:[first,second],penStrokeVersion:1};layer.update(sim);
  const old=layer.group.children.map(m=>m.geometry);second.points.push([.12,0,0]);sim.penStrokeVersion++;layer.update(sim);assert.equal(layer.group.children[0].geometry,old[0]);assert.notEqual(layer.group.children[1].geometry,old[1]);
  layer.update({penStrokes:[],penStrokeVersion:0});assert.equal(layer.group.children.length,0);layer.dispose();
});
after(()=>{
  const paths=['src/scene.js','src/field-decals-v16.js','src/field-feedback-v12.js','src/field-library-v12.js','src/field-manager-ui-v12.js','src/model-edges.js','src/canvas-renderer.js','src/pen-strokes-v16.js','qa/dom-harness-v16.mjs','qa/rendering-v16.test.mjs'];
  writeFileSync('assets/validation/rendering-v16.json',JSON.stringify({revision:16,passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))},null,2)+'\n');
});
