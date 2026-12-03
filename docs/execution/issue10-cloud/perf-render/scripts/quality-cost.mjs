import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {writeFileSync,readFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import inspector from 'node:inspector';
import {fakeDom} from '../../../../../qa/dom-harness-v16.mjs';
import {makeDirtyHarness} from '../../../../../qa/project-dirty-harness-v25.mjs';
import {CanvasSceneRenderer} from '../../../../../src/canvas-renderer.js';
import {createView} from '../../../../../src/scene.js';
const {createCanvas}=await import(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/@napi-rs/canvas/index.js');
const outputDirectory=resolve(process.argv[2]||'.openai/.local/v29-perf-reproduction/'+Date.now());if(existsSync(outputDirectory))throw Error('Use a new empty output directory');mkdirSync(outputDirectory,{recursive:true});
const dom=fakeDom(),results=[],root=new URL('../../../../../',import.meta.url),out=pathToFileURL(outputDirectory+'/'),sourceHash=createHash('sha256').update(readFileSync(new URL('src/canvas-renderer.js',root))).digest('hex');
const nativeCanvases=new WeakMap(),contexts=new WeakMap();
const native=node=>{let canvas=nativeCanvases.get(node);if(!canvas){canvas=createCanvas(Math.max(1,node.width),Math.max(1,node.height));nativeCanvases.set(node,canvas);}return canvas;};
for(const key of ['width','height'])Object.defineProperty(dom.Node.prototype,key,{get(){return this['_'+key]??1;},set(value){this['_'+key]=value;if(nativeCanvases.has(this))nativeCanvases.get(this)[key]=Math.max(1,value);},configurable:true});
dom.Node.prototype.getContext=function(type){if(type!=='2d')return null;if(!contexts.has(this)){const node=this,context=native(this).getContext('2d');contexts.set(this,new Proxy(context,{get(target,key){if(key==='drawImage')return (source,...args)=>target.drawImage(nativeCanvases.get(source)||source,...args);if(key==='putImageData')return (...args)=>{node.putCount++;return target.putImageData(...args);};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;},set(target,key,value){return Reflect.set(target,key,value);}}));}return contexts.get(this);};
const {CanvasSceneRenderer:Before}=await import('../../../../../qa/fixtures/render-v28/canvas-renderer.js');
const beforeFile=new URL('../source/scene.before.js',import.meta.url),originalScene=readFileSync(beforeFile,'utf8');
const resolvedScene=originalScene.replace(/(from\s+['"])([^'"]+)(['"])/g,(_,a,path,b)=>a+(path==='./canvas-renderer.js'?new URL('../../../../../qa/fixtures/render-v28/canvas-renderer.js',import.meta.url).href:path.startsWith('.')?new URL(path,new URL('../../../../../src/scene.js',import.meta.url)).href:import.meta.resolve(path))+b);
const {createView:beforeView}=await import('data:text/javascript;base64,'+Buffer.from(resolvedScene).toString('base64'));
const {pngBytes}=await import('../../../../../qa/field-image-fixtures-v13.mjs');
let capturedBefore,capturedAfter;
const originalBefore=Before.prototype.render,originalAfter=CanvasSceneRenderer.prototype.render;
Before.prototype.render=function(scene,camera){capturedBefore={renderer:this,scene,camera};return originalBefore.call(this,scene,camera);};
CanvasSceneRenderer.prototype.render=function(scene,camera){capturedAfter={renderer:this,scene,camera};return originalAfter.call(this,scene,camera);};
try{
 for(const field of ['empty','lab','campus-v24'])for(const dpr of [1,1.5]){
  window.devicePixelRatio=dpr;const state=makeDirtyHarness(field,100).state;state.sim.running=false;state.view={...state.view,trail:false};
  const hosts=[new dom.Node(),new dom.Node()];for(const host of hosts){host.clientWidth=420;host.clientHeight=620;}
  const views=[beforeView(hosts[0],{kind:'field',mini:true,state}),createView(hosts[1],{kind:'field',mini:true,state})];
  for(const preset of ['top','perspective']){
   views.forEach(view=>view.setCamera(preset));dom.step();
   const captures={before:capturedBefore,after:capturedAfter},row={field,preset,dpr,dimensions:[state.field.width,state.field.depth],objects:state.objects.length,lines:state.lines.length,css:[420,620],before:[],after:[],buffers:Object.fromEntries(Object.entries(captures).map(([label,c])=>[label,[c.renderer.renderWidth,c.renderer.renderHeight]])),poses:views.map(v=>v.getRenderStats())};
   if(JSON.stringify(row.poses[0].cameraPosition)!==JSON.stringify(row.poses[1].cameraPosition)||JSON.stringify(row.poses[0].cameraTarget)!==JSON.stringify(row.poses[1].cameraTarget))throw Error('Different camera '+field+'/'+preset);
   for(const label of ['before','after']){const c=captures[label],call=label==='before'?originalBefore:originalAfter;for(let i=0;i<6;i++)call.call(c.renderer,c.scene,c.camera);const file='quality-'+field+'-'+preset+'-dpr'+dpr+'-'+label+'.png';writeFileSync(new URL(file,out),pngBytes(c.renderer.renderWidth,c.renderer.renderHeight,c.renderer.pixels));}
   for(let frame=0;frame<24;frame++)for(const label of(frame%2?['after','before']:['before','after'])){const c=captures[label],start=performance.now();(label==='before'?originalBefore:originalAfter).call(c.renderer,c.scene,c.camera);row[label].push(performance.now()-start);}
   const median=a=>a.slice().sort((a,b)=>a-b)[12];row.beforeMedianMs=median(row.before);row.afterMedianMs=median(row.after);row.ratio=row.afterMedianMs/row.beforeMedianMs;results.push(row);console.log(JSON.stringify({field,preset,dpr,buffers:row.buffers,before:row.beforeMedianMs,after:row.afterMedianMs,ratio:row.ratio}));
  }for(const view of views)view.dispose();
 }
}finally{Before.prototype.render=originalBefore;CanvasSceneRenderer.prototype.render=originalAfter;dom.restore();}
writeFileSync(new URL('quality-cost.json',out),JSON.stringify({rendererSourceSha256:sourceHash,sceneSourceSha256:createHash('sha256').update(readFileSync(new URL('../../../../../src/scene.js',import.meta.url))).digest('hex'),baselineSceneSha256:createHash('sha256').update(originalScene).digest('hex'),results,method:'Actual baseline and candidate createView capture exact cameras/scenes; paired render calls use different backing resolution as explicitly measured quality cost. Native CPU canvas primitives for book textures. Not browser/GPU FPS.'},null,2)+'\n');
