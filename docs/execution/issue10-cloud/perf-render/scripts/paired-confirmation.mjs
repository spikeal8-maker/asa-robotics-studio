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
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 for(const field of ['empty','lab','campus-v24']){
  const h=makeDirtyHarness(field,100),state=h.state;state.sim.running=false;state.view={...state.view,trail:false};
  const host=new dom.Node();host.clientWidth=360;host.clientHeight=280;const view=createView(host,{kind:'field',mini:true,state});
  for(const preset of ['top','perspective']){
   view.setCamera(preset);dom.step();const {renderer:after,scene,camera}=captured;after.maxPixels=100000;after.setSize(360,280);global.gc?.();
   const before=new Before({mini:true,maxPixels:after.maxPixels});before.setPixelRatio(after.pixelRatio);before.setSize(360,280);
   for(let i=0;i<12;i++){before.render(scene,camera);originalRender.call(after,scene,camera);}
   const pixelEqual=Buffer.from(before.pixels).equals(Buffer.from(after.pixels));if(!pixelEqual)throw Error('Pixel mismatch '+field+'/'+preset);
   const row={field,preset,dimensions:[state.field.width,state.field.depth],objects:state.objects.length,lines:state.lines.length,viewport:[360,280],buffer:[after.renderWidth,after.renderHeight],pixelRatio:after.pixelRatio,scale:after.scale,before:[],after:[],pixelEqual,imageSha:sha(after.pixels),stats:{...after.info.render}};
   for(let frame=0;frame<48;frame++)for(const label of(frame%2?['after','before']:['before','after'])){const r=label==='before'?before:after,start=performance.now();(label==='before'?before.render:originalRender).call(r,scene,camera);row[label].push(performance.now()-start);}
   row.ratio=row.after.slice().sort((a,b)=>a-b)[24]/row.before.slice().sort((a,b)=>a-b)[24];results.push(row);console.log(JSON.stringify({field,preset,ratio:row.ratio,beforeMedian:row.before.slice().sort((a,b)=>a-b)[24],afterMedian:row.after.slice().sort((a,b)=>a-b)[24],pixelEqual}));before.dispose();
  }view.dispose();
 }
}finally{CanvasSceneRenderer.prototype.render=originalRender;dom.restore();}
writeFileSync(new URL('paired-confirmation.json',out),JSON.stringify({sourceHash,results},null,2)+'\n');
