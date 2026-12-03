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
const originalRender=CanvasSceneRenderer.prototype.render;let captured;
CanvasSceneRenderer.prototype.render=function(scene,camera){captured={renderer:this,scene,camera};return originalRender.call(this,scene,camera);};
const session=new inspector.Session();session.connect();const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(err,res)=>err?reject(err):resolve(res)));
let view,before;
try{
 const state=makeDirtyHarness('campus-v24',100).state;state.sim.running=false;state.view={...state.view,trail:false};const host=new dom.Node();host.clientWidth=360;host.clientHeight=280;view=createView(host,{kind:'field',mini:true,state});view.setCamera('top');dom.step();
 const {renderer:after,scene,camera}=captured;before=new Before({mini:true,maxPixels:after.maxPixels});before.setPixelRatio(after.pixelRatio);before.setSize(360,280);
 for(let i=0;i<8;i++){before.render(scene,camera);originalRender.call(after,scene,camera);}
 await post('HeapProfiler.enable');
 for(const label of ['before','after','after','before']){
  const renderer=label==='before'?before:after,call=label==='before'?before.render:originalRender;
  await post('HeapProfiler.startSampling',{samplingInterval:16384,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
  for(let i=0;i<24;i++)call.call(renderer,scene,camera);
  const {profile}=await post('HeapProfiler.stopSampling'),rows=[];
  const walk=node=>{rows.push({name:node.callFrame.functionName,url:node.callFrame.url,selfSize:node.selfSize});for(const child of node.children||[])walk(child);};walk(profile.head);
  const totalSampledBytes=rows.reduce((s,n)=>s+n.selfSize,0),rank=rows.filter(n=>n.selfSize>0).sort((a,b)=>b.selfSize-a.selfSize).slice(0,12);
  const row={label,frames:24,totalSampledBytes,rank};results.push(row);writeFileSync(new URL('allocation-'+results.length+'-'+label+'.heapprofile',out),JSON.stringify(profile));console.log(JSON.stringify(row));
 }
}finally{CanvasSceneRenderer.prototype.render=originalRender;before?.dispose();view?.dispose();session.disconnect();dom.restore();}
writeFileSync(new URL('allocation-paired.json',out),JSON.stringify({sourceHash,results,method:'V8 sampled allocated bytes including subsequently collected objects, separate from timing; not retained heap or browser/GPU memory.'},null,2)+'\n');
