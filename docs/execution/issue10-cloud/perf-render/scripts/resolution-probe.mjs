import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {writeFileSync,readFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fakeDom} from '../../../../../qa/dom-harness-v16.mjs';
import {makeDirtyHarness} from '../../../../../qa/project-dirty-harness-v25.mjs';
import {CanvasSceneRenderer} from '../../../../../src/canvas-renderer.js';
import {createView} from '../../../../../src/scene.js';
const outputDirectory=resolve(process.argv[2]||'.openai/.local/v29-perf-reproduction/'+Date.now());if(existsSync(outputDirectory))throw Error('Use a new empty output directory');mkdirSync(outputDirectory,{recursive:true});const out=pathToFileURL(outputDirectory+'/');
const dom=fakeDom(),render=CanvasSceneRenderer.prototype.render,records=[];
CanvasSceneRenderer.prototype.render=function(){this.domElement.lastPolicy={css:[this.width,this.height],buffer:[this.renderWidth,this.renderHeight],pixelRatio:this.pixelRatio,scale:this.scale,maxPixels:this.maxPixels};};
try{
 const state=makeDirtyHarness('empty',100).state;
 for(const mini of [true,false])for(const dpr of [1,1.5,2]){
  window.devicePixelRatio=dpr;const host=new dom.Node();host.clientWidth=420;host.clientHeight=620;const view=createView(host,{kind:'field',mini,state});dom.step();
  records.push({mini,dpr,...host.children[0].lastPolicy});
  window.devicePixelRatio=dpr===1?2:1;view.resize();dom.step();records.push({mini,dprAfterResize:window.devicePixelRatio,...host.children[0].lastPolicy});view.dispose();
 }
}finally{CanvasSceneRenderer.prototype.render=render;dom.restore();}
const report={method:'Actual createView + actual renderer setSize; raster submission intercepted only to inspect allocated buffer policy, not a render/performance/visual quality acceptance.',sourceSha256:Object.fromEntries(['src/scene.js','src/canvas-renderer.js'].map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')])),records};
writeFileSync(new URL('resolution-before.json',out),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(records,null,2));
