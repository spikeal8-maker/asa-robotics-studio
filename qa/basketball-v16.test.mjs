import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {fieldSurfaceMaterialV11,createFieldBallModel} from '../src/field-appearance-v11.js';
import {fakeDom} from './dom-harness-v16.mjs';
import {pngBytes} from './field-image-fixtures-v13.mjs';

const root=path.resolve(new URL('../',import.meta.url).pathname),checks=[],failures=[],measurements={};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push(name);}catch(error){failures.push({name,error:error.message});throw error;}});
const definition=Object.freeze({type:'ball',variantId:'basketball',surfacePattern:'basketball',radius:.121,mass:.62,material:'rubber',color:'#ca743d'});
const started=performance.now(),material=fieldSurfaceMaterialV11(definition),model=createFieldBallModel(definition,definition.radius,material);
measurements.buildMilliseconds=Number((performance.now()-started).toFixed(2));
const seams=model.children.filter(child=>child.name==='ball-seam'),radius=definition.radius;
const near=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
function disposeTree(tree){tree.traverse(node=>{node.geometry?.dispose();for(const m of Array.isArray(node.material)?node.material:[node.material]){m?.map?.dispose();m?.dispose();}});}

check('basketball keeps the specified physical radius and mass with only a 25 micrometre channel overlay',()=>{
  assert.equal(definition.radius,.121);assert.equal(definition.mass,.62);near(model.position.y,radius);
  const shell=model.getObjectByName('basketball-surface');near(shell.geometry.parameters.radius,radius);
  assert.equal(seams.length,3);
  for(const seam of seams){const p=seam.geometry.attributes.position;for(let i=0;i<p.count;i++)near(Math.hypot(p.getX(i),p.getY(i),p.getZ(i)),radius+.000025,2e-8);}
});

check('two great circles and one closed baseball channel divide the sphere into eight panels',()=>{
  const paths=seams.map(seam=>seam.geometry.parameters.path);
  for(let i=0;i<=1024;i++){const t=i/1024;near(paths[0].getPoint(t).x,0);near(paths[1].getPoint(t).y,0);for(const curve of paths)near(curve.getPoint(t).length(),radius,1e-9);}
  const crosses=axis=>{let total=0;for(let i=0;i<2048;i++){const a=paths[2].getPoint((i+.123)/2048)[axis],b=paths[2].getPoint((i+1+.123)/2048)[axis];if(a*b<0)total++;}return total;};
  assert.equal(crosses('x'),2);assert.equal(crosses('y'),2);
  // Each of the three pairs intersects twice, with no triple intersection:
  // V = 6, E = 12, and Euler's sphere identity gives F = 2 - V + E = 8.
  const vertices=2+crosses('x')+crosses('y'),edges=vertices*2;
  assert.equal(2-vertices+edges,8);assert.equal(model.userData.panels,8);
  assert.equal(model.userData.seamPattern,'two-equators-and-four-tangent-bows');
  for(const curve of paths)near(curve.getPoint(0).distanceTo(curve.getPoint(1)),0,1e-9);
});

check('all four bowed segments meet without the old narrow sinusoidal wedge or a tangent kink',()=>{
  const curve=seams[2].geometry.parameters.path,eps=1e-6;
  for(let i=0;i<4;i++){
    const t=i/4,join=curve.getPoint(t),before=curve.getPoint(t-eps),after=curve.getPoint(t+eps);
    const incoming=join.clone().sub(before).normalize(),outgoing=after.clone().sub(join).normalize();
    assert.ok(incoming.dot(outgoing)>.99999,'tangent continuity at circular bow joint');
    near(join.z,0,1e-9);near(Math.abs(join.x),radius*Math.SQRT1_2,1e-9);near(Math.abs(join.y),radius*Math.SQRT1_2,1e-9);
  }
  assert.equal(seams[2].userData.channelKind,'four-tangent-bows');
  assert.ok(curve.getPoint(.125).z>radius*.9,'front bow reaches the hemisphere centre');
});

check('surface channels stay wide and dark in the CPU renderer without unsupported vertex colours',()=>{
  let triangles=0,drawGroups=0;model.traverse(node=>{if(node.isMesh)triangles+=(node.geometry.index?.count||node.geometry.attributes.position.count)/3;});
  for(const seam of seams){
    near(seam.geometry.parameters.width,radius*.046);assert.equal(seam.geometry.parameters.profile,'surface-channel');
    assert.equal(seam.geometry.groups.length,3);drawGroups+=seam.geometry.groups.length;
    assert.equal(seam.material.length,2);assert.ok(seam.material.every(m=>!m.vertexColors));
    assert.ok(seam.material[0].color.r<.06&&seam.material[0].color.g<.06&&seam.material[0].color.b<.06);
    assert.equal(seam.userData.noFeatureEdges,true);
  }
  assert.ok(triangles<5000);assert.equal(drawGroups,9);
  measurements.triangles=triangles;measurements.channelWidthMillimetres=radius*.046*1000;measurements.channelDrawGroups=drawGroups;
});

check('full-sphere orange grain is baked at bounded resolution and remains deterministic',()=>{
  const {data,width,height}=material.map.image;assert.equal(width,512);assert.equal(height,512);assert.equal(data.length,1048576);
  assert.equal(material.userData.surfaceColor,'#d97831');near(material.userData.pebblePitch,.0024);
  let minimum=255,maximum=0;for(let i=0;i<data.length;i+=4){assert.ok(data[i]>data[i+1]&&data[i+1]>data[i+2]);assert.equal(data[i+3],255);minimum=Math.min(minimum,data[i]);maximum=Math.max(maximum,data[i]);}
  assert.ok(maximum-minimum>45);const second=fieldSurfaceMaterialV11(definition);assert.equal(hash(second.map.image.data),hash(data));second.map.dispose();second.dispose();
  measurements.textureBytes=data.length;measurements.textureRedRange=[minimum,maximum];
  // Three's sphere adds half a UV column at its poles. Apart from that
  // standard seam offset, the complete texture occupies a single UV tile.
  const uv=model.getObjectByName('basketball-surface').geometry.attributes.uv;
  for(let i=0;i<uv.count;i++){assert.ok(uv.getX(i)>=-1/96-1e-7&&uv.getX(i)<=1+1/96+1e-7);assert.ok(uv.getY(i)>=0&&uv.getY(i)<=1);}
});

check('actual Canvas rendering shows readable channels from three orientations and a visible orange shell',()=>{
  const dom=fakeDom(),width=1200,height=440,renderer=new CanvasSceneRenderer({maxPixels:width*height});renderer.setSize(width,height);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5f8');
  for(let i=0;i<3;i++){const ball=createFieldBallModel(definition,radius,fieldSurfaceMaterialV11(definition));ball.position.x=(i-1)*.31;ball.rotation.y=[0,.65,Math.PI/2][i];scene.add(ball);}
  const camera=new THREE.OrthographicCamera(-.48,.48,.176,-.176,.01,10);camera.position.set(0,.22,2);camera.lookAt(0,radius,0);
  try{
    renderer.render(scene,camera);const hashes=[],dark=[0,0,0],orange=[0,0,0];
    for(let section=0;section<3;section++){
      const pixels=[];for(let y=0;y<height;y++)for(let x=section*400;x<(section+1)*400;x++){
        const i=(y*width+x)*4,r=renderer.pixels[i],g=renderer.pixels[i+1],b=renderer.pixels[i+2];pixels.push(r,g,b);
        if(r<85&&g<85&&b<95)dark[section]++;if(r>g*1.35&&g>b*1.3&&r>90)orange[section]++;
      }hashes.push(hash(Uint8Array.from(pixels)));assert.ok(dark[section]>1000);assert.ok(orange[section]>45000);
    }
    assert.equal(new Set(hashes).size,3);measurements.renderDarkPixels=dark;measurements.renderOrangePixels=orange;
    const png=pngBytes(width,height,renderer.pixels);fs.writeFileSync(path.join(root,'assets/validation/basketball-v16.png'),png);measurements.previewSha256=hash(png);
    // A shell without channels is the negative control: broad dark seams
    // must come from geometry, not from lighting or the texture's grain.
    scene.traverse(node=>{if(node.name==='ball-seam')node.visible=false;});renderer.render(scene,camera);
    let negativeDark=0;for(let i=0;i<renderer.pixels.length;i+=4)if(renderer.pixels[i]<85&&renderer.pixels[i+1]<85&&renderer.pixels[i+2]<95)negativeDark++;
    assert.ok(negativeDark<dark.reduce((a,b)=>a+b,0)*.1);measurements.negativeControlDarkPixels=negativeDark;
  }finally{renderer.dispose();disposeTree(scene);dom.restore();}
});

after(()=>{
  const sources=['src/field-appearance-v11.js','src/canvas-renderer.js','qa/basketball-v16.test.mjs','qa/dom-harness-v16.mjs','qa/field-image-fixtures-v13.mjs'];
  const sourceSha256=Object.fromEntries(sources.map(file=>[file,hash(fs.readFileSync(path.join(root,file)))]));
  fs.writeFileSync(path.join(root,'assets/validation/basketball-v16.json'),JSON.stringify({revision:16,suite:'basketball',passed:checks.length,failed:failures.length,checks,failures,measurements,sourceSha256,renderer:'CanvasSceneRenderer',preview:'assets/validation/basketball-v16.png',externalImageAssets:false,physicalDimensionsChanged:false},null,2)+'\n');
  disposeTree(model);
});
