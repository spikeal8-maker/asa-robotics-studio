import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {FIELD_IMAGE_LIMITS,normalizeFieldImage,prepareFieldImageFile,ensureFieldImage,fieldImageStatus,fieldImageKey,fieldImagePixels,fieldImageUV,sampleFieldImageReflectance} from '../src/field-image-v13.js';
import {createFieldImageSurface} from '../src/field-image-surface-v13.js';
import {CanvasSceneRenderer} from '../src/canvas-renderer.js';
import {buildFieldAnnotation} from '../src/scene.js';
import {imageFixture,pngBytes,mockCanvasDecoder} from './field-image-fixtures-v13.mjs';

const checks=[],near=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);
function test(name,fn){return nodeTest(name,async context=>{try{await fn(context);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{
 const sources=['src/field-image-v13.js','src/field-image-surface-v13.js','src/scene.js','src/canvas-renderer.js','qa/field-image-fixtures-v13.mjs','qa/field-image-v13.test.mjs'];
 const report={revision:13,suite:'field-image',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,scope:'Real PNG fixtures, browser codec/canvas boundary doubles, actual Three.js geometry and CPU raster pixels; not a physical device test.',sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/field-image-v13.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
const bytesOf=image=>Buffer.from(image.dataUrl.split(',')[1],'base64');
const fileOf=(bytes,name='track.png',type='image/png')=>({name,type,size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});
const solid=(r,g,b,a=255)=>imageFixture({width:1,height:1,pixels:[r,g,b,a]});
function quadrants(){
 const data=new Uint8ClampedArray(4*4*4),colors=[[0,0,0,255],[255,255,255,255],[255,0,0,255],[0,0,255,128]];
 for(let y=0;y<4;y++)for(let x=0;x<4;x++)data.set(colors[(y>=2?2:0)+(x>=2?1:0)],(y*4+x)*4);
 return imageFixture({width:4,height:4,pixels:data});
}
function softwareScene(field,size=201){
 const renderer=new CanvasSceneRenderer({maxPixels:size*size});renderer.setSize(size,size);
 const scene=new THREE.Scene();scene.background=new THREE.Color('#d5d5d5');
 const circle=field.shape==='circle',width=circle?field.diameter:field.width,depth=circle?width:field.depth;
 const geometry=circle?new THREE.CircleGeometry(width/2,128):new THREE.PlaneGeometry(width,depth);
 const floor=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:'#ffffff',side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;scene.add(floor);
 const image=createFieldImageSurface(field);if(image)scene.add(image);
 const camera=new THREE.OrthographicCamera(-.6,.6,.6,-.6,.01,5);camera.position.set(0,2,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const render=()=>{renderer.render(scene,camera);return renderer.pixels.slice();};
 const pixel=(x,z,y=0)=>{const p=new THREE.Vector3(x,y,z).project(camera),sx=Math.max(0,Math.min(size-1,Math.floor((p.x+1)*size/2))),sy=Math.max(0,Math.min(size-1,Math.floor((1-p.y)*size/2))),i=(sy*size+sx)*4;return [...renderer.pixels.slice(i,i+3)];};
 return {renderer,scene,camera,image,render,pixel};
}

test('strict image records accept real PNG bytes and canonicalise without mutating the input',()=>{
 const original=imageFixture({name:'  Поле урока  '}),before=structuredClone(original),image=normalizeFieldImage(original);
 assert.deepEqual(original,before);assert.equal(image.name,'Поле урока');assert.equal(Object.isFrozen(image),true);assert.equal(normalizeFieldImage(image),image);assert.equal(normalizeFieldImage(null),null);
 for(const change of [{version:2},{name:''},{name:'x'.repeat(81)},{name:'bad\nname'},{pixelWidth:3},{width:NaN},{width:.049},{depth:12.01},{x:Infinity},{z:'0'},{rotation:99},{opacity:-.1},{sensors:1},{enabled:true}])assert.throws(()=>normalizeFieldImage({...original,...change}));
});

test('external URLs, SVG, spoofed types, truncated bytes and corrupt PNG chunks are rejected before decoding',()=>{
 const image=imageFixture(),bad=bytesOf(image);bad[45]^=1;
 for(const dataUrl of ['https://example.com/track.png','data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,####','data:image/png;base64,A===',image.dataUrl.replace('image/png','image/jpeg'),'data:image/png;base64,'+bad.toString('base64'),'data:image/png;base64,'+bytesOf(image).subarray(0,-1).toString('base64'),'data:image/png;base64,'+'AAAA'.repeat(400000)])assert.throws(()=>normalizeFieldImage({...image,dataUrl}));
 const oversized=imageFixture({width:2049,height:1,pixels:new Uint8ClampedArray(2049*4),metres:12,depth:.05});assert.throws(()=>normalizeFieldImage(oversized),/2048/);
 assert.equal(fieldImageStatus({...image,dataUrl:'bad'}).status,'error');assert.equal(fieldImageStatus(undefined).status,'empty');
});

test('real static JPEG and WebP headers are recognised, and dimensions must match their bytes',()=>{
 const jpeg='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCnRRRX0x88f//Z';
 const webp='UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoDAAIAAUAmJaACdLoB+AADsAD+4uC/8zRMcx+1f/5SrwWNzfAAAA==';
 for(const [type,encoded] of [['image/jpeg',jpeg],['image/webp',webp]]){
  const record={...imageFixture(),dataUrl:'data:'+type+';base64,'+encoded,pixelWidth:3,pixelHeight:2};assert.equal(normalizeFieldImage(record).pixelWidth,3);assert.throws(()=>normalizeFieldImage({...record,pixelHeight:3}));
  assert.throws(()=>normalizeFieldImage({...record,dataUrl:'data:'+type+';base64,'+Buffer.from(encoded,'base64').subarray(0,-2).toString('base64')}));
 }
});

test('animated PNG and WebP are refused because a field covering must have one stable sensor image',()=>{
 const animatedPng='iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAACAAAAAgAAAAAAAAAAAAEACgAA6FTcAAAAABZJREFUeJxj1AhYwMDAwMTAwMDAwAAADNIBHFSlyhsAAAAaZmNUTAAAAAEAAAACAAAAAgAAAAAAAAAAAAEACgAAcyc21AAAABpmZEFUAAAAAnicY1wQoMHAwMDEwMDAwMAAAA3CARxtGHgqAAAAAElFTkSuQmCC';
 const animatedWebp='UklGRrwAAABXRUJQVlA4WAoAAAACAAAAAQAAAQAAQU5JTQYAAAAAAAAAAABBTk1GRAAAAAAAAAAAAAEAAAEAAGQAAAJWUDggLAAAADABAJ0BKgIAAgABQCYloAADcAD+8ut///nEv/oF/4C9D///Yv2B/EsaAAAAQU5NRkQAAAAAAAAAAAABAAABAABkAAAAVlA4ICwAAAA0AQCdASoCAAIAAAAmJaAAA3AA/u52f//5Bj/Br/MPol//+Zo/9Jv+w3hoAA==';
 for(const [type,encoded] of [['image/png',animatedPng],['image/webp',animatedWebp]])assert.throws(()=>normalizeFieldImage({...imageFixture(),dataUrl:'data:'+type+';base64,'+encoded}),/Анимирован/);
});

test('pixel cache shares an in-flight decode, exposes loading/ready, and closes the bitmap',async()=>{
 let release;const wait=new Promise(resolve=>release=resolve),mock=mockCanvasDecoder({onDecode:()=>wait}),image=solid(11,22,33);
 try{
  assert.equal(fieldImageStatus(image).status,'idle');assert.equal(fieldImagePixels(image),null);assert.equal(sampleFieldImageReflectance({width:1,depth:1,image},0,0,.76),.76);
  const first=ensureFieldImage(image),second=ensureFieldImage({...image,name:'Same bytes'});assert.equal(fieldImageStatus(image).status,'loading');assert.equal(mock.stats.decoded,1);release();const [a,b]=await Promise.all([first,second]);
  assert.equal(a,b);assert.deepEqual([...a.data],[11,22,33,255]);assert.equal(fieldImageStatus(image).status,'ready');assert.equal(await ensureFieldImage(image),a);assert.equal(mock.stats.closed,1);assert.equal(mock.stats.decoded,1);
 }finally{release();mock.restore();}
});

test('a decoder failure stays an explicit error and synchronous sensing does not silently decode or fabricate pixels',async()=>{
 const mock=mockCanvasDecoder({failDecode:true}),image=solid(12,23,34);
 try{
  await assert.rejects(ensureFieldImage(image),/повреждено|не поддерживается/);assert.equal(fieldImageStatus(image).status,'error');assert.equal(fieldImagePixels(image),null);assert.equal(sampleFieldImageReflectance({width:1,depth:1,image},0,0,.37),.37);
  await assert.rejects(ensureFieldImage(image));assert.equal(mock.stats.decoded,1);assert.equal(mock.stats.canvases,0);
 }finally{mock.restore();}
});

test('upload validates type, source size and aspect before a browser decode, leaving the caller field unchanged',async()=>{
 const mock=mockCanvasDecoder(),field={width:2.4,depth:1.8,image:solid(18,18,18)},before=structuredClone(field);let read=false;
 try{
  await assert.rejects(prepareFieldImageFile({size:FIELD_IMAGE_LIMITS.fileBytes+1,type:'image/png',arrayBuffer(){read=true;}},field),/8 МиБ/);assert.equal(read,false);
  await assert.rejects(prepareFieldImageFile(fileOf(bytesOf(solid(31,32,33)),'bad.svg','image/svg+xml'),field),/SVG/);
  // Valid IHDR CRC, but a declared 4097 x 4097 raster exceeds the decode cap.
  const bomb=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAEAEAABABCAYAAADWPZyMAAAAFElEQVR4nGNkYGD4z8DAwMDEAAUADigBA0dwHFEAAAAASUVORK5CYII=','base64');await assert.rejects(prepareFieldImageFile(fileOf(bomb),field),/16 миллионов/);
  const narrow=pngBytes(300,1,new Uint8ClampedArray(300*4));await assert.rejects(prepareFieldImageFile(fileOf(narrow),field),/слишком вытянуто/);
  assert.equal(mock.stats.decoded,0);assert.deepEqual(field,before);
 }finally{mock.restore();}
});

test('upload resizes, preserves aspect, fits the current field and returns decoded pixels of the final saved bytes',async()=>{
 const mock=mockCanvasDecoder(),field={width:2.4,depth:1.8},data=new Uint8ClampedArray(2304*1152*4);data.fill(211);
 try{
  const image=await prepareFieldImageFile(fileOf(pngBytes(2304,1152,data),'  Камера урока.png  '),field);
  assert.equal(image.pixelWidth,2048);assert.equal(image.pixelHeight,1024);near(image.width,2.4);near(image.depth,1.2);assert.equal(image.name,'Камера урока.png');assert.equal(image.opacity,1);assert.equal(image.sensors,true);assert.equal(fieldImageStatus(image).status,'ready');
  assert.equal(mock.stats.decoded,2,'the final encoded file is decoded again, so lossy outputs cannot reuse stale source pixels');assert.equal(mock.stats.closed,2);assert.ok(image.dataUrl.length<=FIELD_IMAGE_LIMITS.dataUrlBytes);assert.equal(fieldImagePixels(image).data[0],211);assert.deepEqual(field,{width:2.4,depth:1.8});
  const source=fieldImagePixels(image);assert.equal(await ensureFieldImage(structuredClone(image)),source);
 }finally{mock.restore();}
});

test('failed output compression is a clear failure with no partly prepared covering',async()=>{
 const mock=mockCanvasDecoder({encodePadding:FIELD_IMAGE_LIMITS.dataUrlBytes}),field={width:1,depth:1,image:solid(17,18,19)},before=structuredClone(field);
 try{await assert.rejects(prepareFieldImageFile(fileOf(bytesOf(solid(55,66,77))),field),/1,2 МиБ/);assert.deepEqual(field,before);assert.equal(mock.stats.closed,1);assert.equal(mock.stats.decoded,1);}finally{mock.restore();}
});

test('short image keys remain stable for copied payloads and distinguish placement without including image bytes',()=>{
 const image=imageFixture(),key=fieldImageKey(image);assert.ok(key.length<160);assert.equal(key.includes('data:'),false);assert.equal(fieldImageKey({...image,name:'Another label'}),key);assert.equal(fieldImageKey(null),'no-field-image');
 for(const change of [{x:.1},{z:.1},{rotation:Math.PI/2},{width:2},{depth:2},{opacity:.5},{sensors:false}])assert.notEqual(fieldImageKey({...image,...change}),key);
});

test('normalised scene image keys retain their validated header when a larger gallery passes through the bounded cache',()=>{
 const image=normalizeFieldImage(solid(41,42,43)),key=fieldImageKey(image),originalAtob=globalThis.atob;let repeatedDecodes=0;
 try{
  for(let i=0;i<12;i++)normalizeFieldImage(solid(90+i,40,80));
  globalThis.atob=(...args)=>{repeatedDecodes++;return originalAtob(...args);};
  for(let i=0;i<100;i++){assert.equal(fieldImageKey(image),key);assert.equal(normalizeFieldImage(image),image);}
  assert.equal(repeatedDecodes,0,'frame updates do not re-read a megabyte of source bytes after thumbnail validation');
 }finally{globalThis.atob=originalAtob;}
});

test('world coordinates respect image top, rotation, translation, edges and outside samples',()=>{
 const image={...imageFixture(),x:.2,z:-.3,width:2,depth:1};assert.deepEqual(fieldImageUV(image,-.8,-.8),{u:0,v:0});assert.deepEqual(fieldImageUV(image,1.2,.2),{u:1,v:1});assert.equal(fieldImageUV(image,1.21,0),null);
 const turned={...image,rotation:Math.PI/2},top=fieldImageUV(turned,-.3,-.3);near(top.u,.5);near(top.v,0);const right=fieldImageUV(turned,.2,-1.3);near(right.u,1);near(right.v,.5);assert.equal(fieldImageUV({...image,x:undefined},0,0),null);
});

test('reflectance samples the actual RGBA pixels with alpha, opacity, bilinear mixing and the physical field boundary',async()=>{
 const mock=mockCanvasDecoder(),image=quadrants();
 try{
  await ensureFieldImage(image);const field={width:1,depth:1,image};near(sampleFieldImageReflectance(field,-.25,-.25),0);near(sampleFieldImageReflectance(field,.25,-.25),1);near(sampleFieldImageReflectance(field,-.25,.25),.2126);near(sampleFieldImageReflectance(field,.25,.25),.0722*128/255+1-128/255);
  near(sampleFieldImageReflectance({...field,image:{...image,opacity:.4}},-.25,-.25,.8),.48);near(sampleFieldImageReflectance({...field,image:{...image,sensors:false}},-.25,-.25,.8),.8);near(sampleFieldImageReflectance(field,0,-.25),.5);
  near(sampleFieldImageReflectance({...field,shape:'circle',diameter:1},.49,.49,.7),.7);near(sampleFieldImageReflectance(field,1,1,.7),.7);
  const rotated={...field,image:{...image,rotation:Math.PI/2}};near(sampleFieldImageReflectance(rotated,-.25,.25),0);near(sampleFieldImageReflectance(rotated,-.25,-.25),1);
 }finally{mock.restore();}
});

test('surface geometry is clipped to rectangular or circular floor, never becomes terrain, and exposes a selectable decal',async()=>{
 const mock=mockCanvasDecoder(),image={...solid(77,88,99),width:2,depth:2,x:.2,rotation:.35};
 try{
  await ensureFieldImage(image);
  for(const field of [{width:.9,depth:.7,image},{shape:'circle',diameter:.8,image}]){
   const mesh=createFieldImageSurface(field),positions=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;assert.ok(mesh.isMesh);assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.material.depthTest,true);assert.deepEqual(mesh.userData.selection,{kind:'image',id:'field-image'});assert.notEqual(mesh.userData.noPick,true);assert.equal(mesh.material.map.image.data,fieldImagePixels(image).data,'placement uses the shared decoded raster');
   for(let i=0;i<positions.count;i++){
    near(positions.getY(i),.000008,1e-10);assert.ok(uv.getX(i)>=0&&uv.getX(i)<=1&&uv.getY(i)>=0&&uv.getY(i)<=1);
    if(field.shape==='circle')assert.ok(Math.hypot(positions.getX(i),positions.getZ(i))<=.400001);else{assert.ok(Math.abs(positions.getX(i))<=.450001);assert.ok(Math.abs(positions.getZ(i))<=.350001);}
   }
   mesh.updateMatrixWorld();assert.ok(new THREE.Raycaster(new THREE.Vector3(0,1,0),new THREE.Vector3(0,-1,0)).intersectObject(mesh).length>0);
  }
  assert.equal(createFieldImageSurface({width:1,depth:1,image:{...image,x:8}}),null);assert.equal(createFieldImageSurface({width:1,depth:1}),null);
 }finally{mock.restore();}
});

test('CPU renderer displays all uploaded quadrants in their sensor coordinates, including a rotated transparent pixel',async()=>{
 const mock=mockCanvasDecoder(),image=quadrants();
 try{
  await ensureFieldImage(image);
  for(const rotation of [0,Math.PI/2]){
   const field={width:1,depth:1,image:{...image,rotation}},view=softwareScene(field);view.render();
   for(const [x,z,expected] of [[-.25,-.25,[0,0,0]],[.25,-.25,[255,255,255]],[-.25,.25,[255,0,0]],[.25,.25,[127,127,255]]]){
    const wx=Math.cos(rotation)*x+Math.sin(rotation)*z,wz=-Math.sin(rotation)*x+Math.cos(rotation)*z,color=view.pixel(wx,wz);for(let k=0;k<3;k++)near(color[k],expected[k],1.1);
    const luminance=(color[0]*.2126+color[1]*.7152+color[2]*.0722)/255;near(luminance,sampleFieldImageReflectance(field,wx,wz),.006);
   }
   view.renderer.dispose();
  }
 }finally{mock.restore();}
});

test('semi-transparent field image has no doubled triangle seam, and clipping leaves the surrounding floor untouched',async()=>{
 const mock=mockCanvasDecoder(),image={...solid(0,0,0),width:1.2,depth:1.2,opacity:.5};
 try{
  await ensureFieldImage(image);const view=softwareScene({shape:'circle',diameter:1,image});view.render();
  for(const x of [-.3,-.2,-.1,0,.1,.2,.3])for(const z of [-.3,-.2,-.1,0,.1,.2,.3])assert.deepEqual(view.pixel(x,z),[128,128,128]);
  assert.deepEqual(view.pixel(.48,.48),[213,213,213]);view.renderer.dispose();
 }finally{mock.restore();}
});

test('image ink stays beneath a low robot body, a real ramp and vector annotation instead of covering them',async()=>{
 const mock=mockCanvasDecoder(),image=solid(91,137,199);
 try{
  await ensureFieldImage(image);const field={width:1,depth:1,image},view=softwareScene(field);
  const robot=new THREE.Mesh(new THREE.BoxGeometry(.15,.02,.15),new THREE.MeshBasicMaterial({color:'#e36b52'}));robot.position.set(0,.01,0);view.scene.add(robot);
  const rampGeometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([.15,.0002,-.4,.4,.0002,-.4,.4,.08,-.15,.15,.0002,-.4,.4,.08,-.15,.15,.08,-.15],3));rampGeometry.computeVertexNormals();
  const ramp=new THREE.Mesh(rampGeometry,new THREE.MeshBasicMaterial({color:'#74b4a2',side:THREE.DoubleSide}));view.scene.add(ramp);
  const state={field,objects:[]},line=buildFieldAnnotation({id:'test-line',points:[[-.45,.3],[.45,.3]],width:.035,color:'#303945'},state);view.scene.add(line);view.scene.remove(view.image);view.render();const originalLine=view.pixel(.2,.3,.003);view.scene.add(view.image);view.render();
  assert.deepEqual(view.pixel(0,0,.02),[227,107,82]);assert.deepEqual(view.pixel(.27,-.27,.04),[116,180,162]);assert.deepEqual(view.pixel(.2,.3,.003),originalLine);assert.ok(originalLine[0]<60);assert.deepEqual(view.pixel(-.3,-.3),[91,137,199]);
  view.renderer.dispose();
 }finally{mock.restore();}
});
