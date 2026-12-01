import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {createView,buildFieldObject,buildFieldCatalogObjectV24} from '../src/scene.js';
import {fieldOverviewBoundsV24,trackPlacementOutlineV24,lineSelectionOutlineV24} from '../src/field-authoring-v24.js';
import {makeFieldObject,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {canResizeFieldObject,editableFieldDimensions,applyFieldPropertyPatch} from '../src/field-properties-v10.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {objectInkSurfaceV19} from '../src/field-surfaces-v19.js';
import {decalSurfaceSamplerV23} from '../src/field-decal-projection-v23.js';
import {fakeDom} from './dom-harness-v16.mjs';
const sources=['src/field-authoring-v24.js','src/field-authoring-v24.css','src/scene.js','src/field-properties-v10.js','src/field-ui-v9.js','src/field-controls-v14.js','qa/field-authoring-v24.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex'),sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)])),checks=[],measurements={};
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const test=(name,fn)=>nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
after(()=>{const staleSources=sources.filter(path=>sha(path)!==sourceSha256[path]);writeFileSync(new URL('../assets/validation/field-authoring-v24.json',import.meta.url),JSON.stringify({revision:24,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,staleSources,scope:'Production scene camera framing, catalogue drag guides, transparent ink and stroke contours; fixed foam dimension edits and saved-geometry compatibility. Browser toolbar layout is recorded separately.'},null,2)+'\n');assert.deepEqual(staleSources,[]);});
function fixture(width=5,depth=5,aspect=1.3){
 const dom=fakeDom(),host=new dom.Node();host.clientWidth=286;host.clientHeight=286/aspect;
 const state={robot:robotPresetConfig('user'),field:{width,depth,preset:'lab',border:true,snapEnabled:true,gridStep:.3,snapStep:.01,snapDistance:.015},objects:[],lines:[],view:{grid:true,trail:false},selected:null,sim:{x:.4,y:0,z:.3,yaw:0,running:false}};
 state.robot.parts={};const view=createView(host,{kind:'field',state}),canvas=host.children[0];canvas.clientWidth=host.clientWidth;canvas.clientHeight=host.clientHeight;dom.step();
 const camera=()=>{const stats=view.getRenderStats(),c=new THREE.PerspectiveCamera(stats.camera.fov,stats.camera.aspect,stats.camera.near,stats.camera.far);c.position.fromArray(stats.cameraPosition);c.lookAt(new THREE.Vector3(...stats.cameraTarget));c.updateMatrixWorld();return c;};
 const screen=(x,z,y=0)=>{const p=new THREE.Vector3(x,y,z).project(camera());return [(p.x+1)*host.clientWidth/2,(1-p.y)*host.clientHeight/2];};
 return {state,view,dom,screen,camera,dispose(){view.dispose();dom.restore();}};
}
test('both named field views keep every board corner visible with robot, prop and line selected',()=>{
 measurements.cameras=[];
 for(const [width,depth,aspect] of [[2.4,2.4,1.3],[10,10,1.3],[10,8,.5]]){
  const h=fixture(width,depth,aspect);try{
   h.state.objects=[makeFieldObject('foam-20','cube',{x:width*.3,z:-depth*.25})];h.state.lines=[{id:'stroke',points:[[.1,.2],[.5,.3]],width:.02}];
   for(const selected of [{kind:'robot',id:'robot'},{kind:'object',id:'cube'},{kind:'line',id:'stroke'}])for(const name of ['top','perspective']){
    h.state.selected=selected;h.view.setState(h.state);h.view.setCamera(name);h.dom.step();const c=h.camera(),overview=fieldOverviewBoundsV24(h.state.field,h.state.objects);
    for(const x of [overview.min[0],overview.max[0]])for(const y of [overview.min[1],overview.max[1]])for(const z of [overview.min[2],overview.max[2]]){const p=new THREE.Vector3(x,y,z).project(c);assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1,`${name} clips ${[width,depth,aspect,selected.kind,x,y,z]}`);}
    const stats=h.view.getRenderStats();near(stats.cameraTarget[0],0);near(stats.cameraTarget[2],0);measurements.cameras.push({width,depth,aspect,selected:selected.kind,name,distance:c.position.distanceTo(new THREE.Vector3(...stats.cameraTarget))});
   }
  }finally{h.dispose();}
 }
});
test('a ready track has a visible square sample only in the catalogue; field corners remain optically transparent',()=>{
 const def=makeFieldObject('track-curve','tile'),field=buildFieldObject(def),catalog=buildFieldCatalogObjectV24(def);
 try{assert.equal(field.getObjectByName('catalog-track-square'),undefined);assert.equal(field.getObjectByName('track-edit-footprint').material.opacity,0);const tile=catalog.getObjectByName('catalog-track-square');assert.ok(tile?.isMesh&&tile.material.opacity===1);near(tile.geometry.parameters.width,.3);near(tile.geometry.parameters.height,.3);assert.equal(tile.userData.previewOnly,true);}
 finally{for(const tree of [field,catalog])tree.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:n.material?[n.material]:[])m.dispose();});}
});
test('the actual catalogue drag exposes a square guide before dropping, aligns to the snap point, and cancels cleanly',()=>{
 const h=fixture();try{h.view.setCamera('top');h.dom.step();const spec=makeFieldObject('track-straight','drag'),screen=h.screen(.154,.151),pose=h.view.setCatalogPreview(spec,...screen);h.dom.step();assert.ok(pose);const stats=h.view.getRenderStats();assert.equal(stats.catalogPreview.visible,true);const points=stats.catalogPreview.guide;assert.ok(points.length>=12);const xs=points.filter((_,i)=>i%3===0),zs=points.filter((_,i)=>i%3===2);near(Math.min(...xs),pose.x-.15);near(Math.max(...xs),pose.x+.15);near(Math.min(...zs),pose.z-.15);near(Math.max(...zs),pose.z+.15);assert.equal(h.state.objects.length,0);assert.equal(h.state.lines.length,0);measurements.drag={pose,guideVertices:points.length/3};h.view.setCatalogPreview(spec,-50,-50);assert.equal(h.view.getRenderStats().catalogPreview.visible,false);h.view.setCatalogPreview(null);assert.equal(h.view.getRenderStats().catalogPreview.guide,null);}finally{h.dispose();}
});
test('selected freehand and straight strokes use their actual narrow path, not an enclosing circle',()=>{
 for(const points of [[[0,0],[.8,0]],[[0,0],[.2,.1],[.4,0],[.6,.2]]]){
  const line={id:'stroke',points,width:.02},outline=lineSelectionOutlineV24(line),h=fixture();try{h.state.lines=[line];h.state.selected={kind:'line',id:'stroke'};h.view.setState(h.state);h.dom.step();const actual=h.view.getRenderStats().selectionContour;assert.equal(actual.length,outline.length*3);actual.forEach((value,i)=>near(value,outline.flat()[i]));if(points.length===2){const zs=outline.map(p=>p[2]);near(Math.max(...zs)-Math.min(...zs),.028);}}
  finally{h.dispose();}
 }
});
test('the placement rectangle and stroke outline follow an inclined support without creating objects',()=>{
 const ramp=makeFieldObject('ramp-30','ramp',{width:.8,depth:.8,height:.18}),track=makeFieldObject('track-straight','track',{x:0,z:0}),sampler=decalSurfaceSamplerV23([ramp],track),points=trackPlacementOutlineV24(track,[ramp]);assert.ok(Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1]))>.05);for(const [x,y,z] of points)near(y,sampler(x,z)+.0005);
 const line={points:[[0,-.3],[0,.3]],width:.02},contour=lineSelectionOutlineV24(line,[ramp]);assert.ok(Math.max(...contour.map(p=>p[1]))-Math.min(...contour.map(p=>p[1]))>.1);
});
test('standard foam cubes reject all size edits while preserving existing saved geometry and rotation',()=>{
 for(const size of [20,30,50]){
  const cube=makeFieldObject('foam-'+size,'cube');assert.equal(canResizeFieldObject(cube),false);assert.deepEqual(editableFieldDimensions(cube),[]);const patch=applyFieldPropertyPatch(cube,{width:.6,depth:.7,height:.8,radius:.3,scale:4,x:.25,rotation:.3});for(const key of ['width','depth','height'])near(patch[key],size/1000);assert.equal(patch.scale,cube.scale);near(patch.x,.25);near(patch.rotation,.3);
  const legacy=normalizeFieldObject({...cube,width:.12,depth:.08,height:.1},cube.id,{width:10,depth:10});near(legacy.width,.12);near(legacy.height,.1);near(applyFieldPropertyPatch(legacy,{width:.5}).width,.12);
 }
 assert.equal(canResizeFieldObject(makeFieldObject('wall-board','wall')),true);
});

test('a stroke selection follows its movable can support after the real line mesh is rebuilt',()=>{
 const h=fixture();try{
  const can=makeFieldObject('can-330-empty','support'),line={id:'attached',points:[[-.02,0],[.02,0]],width:.01,surface:objectInkSurfaceV19(can)};
  h.state.objects=[can];h.state.lines=[line];h.state.selected={kind:'line',id:'attached'};h.view.setState(h.state);h.dom.step();const before=h.view.getRenderStats().selectionContour;
  can.x=.4;h.view.setState(h.state);h.dom.step();const after=h.view.getRenderStats().selectionContour;for(let axis=0;axis<3;axis++){const a=after.filter((_,i)=>i%3===axis),b=before.filter((_,i)=>i%3===axis);near(Math.min(...a)-Math.min(...b),axis===0?.4:0);near(Math.max(...a)-Math.max(...b),axis===0?.4:0);}
 }finally{h.dispose();}
});
