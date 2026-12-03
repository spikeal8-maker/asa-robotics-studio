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
const methods=['collectMesh','rasterTriangle','projectVertices','collectLine','rasterLine','lineOccluded','lightingFor'];
const originals=Object.fromEntries(methods.map(k=>[k,CanvasSceneRenderer.prototype[k]]));
let records={};
for(const method of methods)CanvasSceneRenderer.prototype[method]=function(...args){const start=performance.now();try{return originals[method].apply(this,args);}finally{const r=records[method]??={calls:0,ms:0};r.calls++;r.ms+=performance.now()-start;}};
const originalRender=CanvasSceneRenderer.prototype.render;let captured;
CanvasSceneRenderer.prototype.render=function(scene,camera){captured={renderer:this,scene,camera};return originalRender.call(this,scene,camera);};
try{
 for(const field of ['empty','lab','campus-v24']){
  const h=makeDirtyHarness(field,100),state=h.state;state.sim.running=false;state.view={...state.view,trail:false};
  const host=new dom.Node();host.clientWidth=360;host.clientHeight=280;const view=createView(host,{kind:'field',mini:true,state});view.setCamera('top');dom.step();
  const {renderer,scene,camera}=captured;records={};for(let i=0;i<3;i++)originalRender.call(renderer,scene,camera);
  records={};const times=[];for(let i=0;i<12;i++){const start=performance.now();originalRender.call(renderer,scene,camera);times.push(performance.now()-start);}
  const row={field,dimensions:[state.field.width,state.field.depth],objects:state.objects.length,lines:state.lines.length,viewport:[360,280],buffer:[renderer.renderWidth,renderer.renderHeight],pixelRatio:renderer.pixelRatio,scale:renderer.scale,stats:renderer.info.render,times,records:structuredClone(records),imageSha:createHash('sha256').update(renderer.pixels).digest('hex')};results.push(row);console.log(JSON.stringify({field,mean:times.reduce((a,b)=>a+b)/times.length,stats:row.stats,records:row.records}));
  if(field==='campus-v24'){
   for(const method of methods)CanvasSceneRenderer.prototype[method]=originals[method];
   const session=new inspector.Session();session.connect();const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(err,res)=>err?reject(err):resolve(res)));
   await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:500});await post('Profiler.start');for(let i=0;i<40;i++)originalRender.call(renderer,scene,camera);const {profile}=await post('Profiler.stop');session.disconnect();writeFileSync(new URL('baseline.cpuprofile',out),JSON.stringify(profile));
  }
  view.dispose();
 }
}finally{CanvasSceneRenderer.prototype.render=originalRender;for(const method of methods)CanvasSceneRenderer.prototype[method]=originals[method];dom.restore();}
writeFileSync(new URL('baseline-probe.json',out),JSON.stringify({sourceHash,results},null,2)+'\n');
