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
const cases=[];
try{
 const host=new dom.Node();host.clientWidth=420;host.clientHeight=620;window.devicePixelRatio=1;const state=makeDirtyHarness('empty',100).state;
 const view=beforeView(host,{kind:'field',mini:true,state});dom.step();
 cases.push({name:'field preview >=1 backing pixel per CSS pixel at DPR1',passed:capturedBefore.renderer.renderWidth>=420&&capturedBefore.renderer.renderHeight>=620,observed:[capturedBefore.renderer.renderWidth,capturedBefore.renderer.renderHeight]});
 window.devicePixelRatio=2;view.resize();dom.step();cases.push({name:'DPR-only resize updates backing pixel ratio',passed:capturedBefore.renderer.renderWidth===630,observed:capturedBefore.renderer.renderWidth});view.dispose();
 const renderer=new Before({maxPixels:64*48});renderer.setSize(64,48);renderer.pixels32.fill(renderer.pack(143,164,188));renderer.depth.fill(Infinity);
 let calls=0;const hypot=Math.hypot;Math.hypot=(...args)=>{calls++;return hypot(...args);};try{renderer.rasterLine({x0:4.2,y0:3.1,z0:.3,x1:58.7,y1:40.8,z1:-.2,r:22,g:47,b:83,width:.9,opacity:.74,depthTest:false,tolerance:.0000004,bias:.0000006,depthPlane:null});}finally{Math.hypot=hypot;}
 cases.push({name:'avoid zero-coverage hypot work',passed:calls<400,observed:calls});renderer.dispose();
}finally{Before.prototype.render=originalBefore;CanvasSceneRenderer.prototype.render=originalAfter;dom.restore();}
writeFileSync(new URL('before-regressions.json',out),JSON.stringify({baselineCommit:'bc944c4827e3ddc0b57444752cc4628d5f1a9dc2',baselineRendererSha256:createHash('sha256').update(readFileSync(new URL('../../../../../qa/fixtures/render-v28/canvas-renderer.js',import.meta.url))).digest('hex'),baselineSceneSha256:createHash('sha256').update(originalScene).digest('hex'),cases,qualification:'Actual immutable source versions and current shared dependencies; no product files were reverted. These are expected counterfactual failures, not an earlier release gate FAIL.'},null,2)+'\n');console.log(JSON.stringify(cases));
