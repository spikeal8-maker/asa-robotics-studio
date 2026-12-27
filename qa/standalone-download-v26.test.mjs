import {filename} from '../scripts/studio-version.mjs';
import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {JSDOM,VirtualConsole} from 'jsdom';
import {actual,mainSource} from './project-dirty-harness-v25.mjs';
import {verifyStandaloneEvidence} from '../scripts/standalone-evidence.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),sha=value=>createHash('sha256').update(value).digest('hex');
const paths=['main.html','dist/index.html','dist/ASA-Robotics-Studio.html','dist/'+filename];
const sources=['package.json','scripts/studio-version.mjs','build.mjs','src/index.html','src/main.js','scripts/standalone-evidence.mjs','scripts/workflow-lib.mjs','qa/project-dirty-harness-v25.mjs','qa/standalone-download-v26.test.mjs'];
const bytes=path=>readFileSync(new URL('../'+path,import.meta.url)),html=bytes('main.html'),sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(bytes(path))]));
const artifacts=Object.fromEntries(paths.map(path=>{const data=bytes(path);return [path,{sha256:sha(data),bytes:data.length}];}));
const checks=[],executions=[];let buildBinding=null;
const test=(name,fn)=>nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
after(()=>{
 const staleSources=sources.filter(path=>sha(bytes(path))!==sourceSha256[path]),staleArtifacts=paths.filter(path=>sha(bytes(path))!==artifacts[path].sha256);
 writeFileSync(new URL('../assets/validation/standalone-download-v26.json',import.meta.url),JSON.stringify({revision:26,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256,staleSources,artifacts,staleArtifacts,buildBinding,executions,scope:'Actual generated bootstrap executed in JSDOM with currentScript and mutated runtime DOM, followed by the actual standalone download handler. Runtime entry insertion and browser download are observed boundaries: the bundled application is not executed. Exact byte equality covers main.html and all three distributed HTML copies; browser native download completion remains a separate UI check.'},null,2)+'\n');
 assert.deepEqual(staleSources,[]);assert.deepEqual(staleArtifacts,[]);
});

test('Studio version matches the package in the title, metadata and download name',()=>{
 const pkg=JSON.parse(bytes('package.json'));
 const label='v'+(pkg.version.endsWith('.0.0') && pkg.version.split('.').length===3 ? pkg.version.split('.')[0] : pkg.version);
 assert.equal(filename,'ASA-Robotics-Studio-'+label+'.html');
 const dom=new JSDOM(html.toString('utf8'));
 assert.equal(dom.window.document.title,'ASA Robotics Studio · '+label);
 assert.equal(dom.window.document.querySelector('meta[name="application-version"]').content,pkg.version);
 dom.window.close();
});

async function bootstrapSnapshot({stream=false,liveReload=false}={}){
 const errors=[],virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));
 // Managed preview inserts its reload script at the first literal closing body.
 // A raw HTML template inside JavaScript must not capture this insertion.
 const documentSource=liveReload?html.toString('utf8').replace(/<\/body>/i,'<script>/* managed-live-reload-fixture */</script></body>'):html.toString('utf8');
 const dom=new JSDOM(documentSource,{url:'https://cloud-preview.test/',runScripts:'outside-only',virtualConsole}),{window}=dom,{document}=window;
 const payload=document.getElementById('asa-payload-v15'),bootstrap=payload?.nextElementSibling;assert.equal(bootstrap?.tagName,'SCRIPT','actual bootstrap follows the packed runtime');
 // Model the cloud pointer's injected DOM and independent application runtime
 // mutations before bootstrap evaluation. None is part of the build source.
 const overlay=document.createElement('div');overlay.id='cloud-pointer-overlay-fixture';overlay.setAttribute('data-session','ephemeral-pointer-state');overlay.innerHTML='<span style="position:fixed;left:221px;top:377px">Pointer overlay fixture</span>';document.body.appendChild(overlay);
 const runtimeStyle=document.createElement('style');runtimeStyle.dataset.runtimeFixture='injected';runtimeStyle.textContent='#runtime-user-fixture{color:rgb(17,42,93)}';document.head.appendChild(runtimeStyle);
 document.documentElement.setAttribute('data-runtime-session','ephemeral-session');document.getElementById('app').innerHTML='<textarea id="runtime-user-fixture">Незавершённый текст, не часть HTML</textarea><canvas width="371" height="221"></canvas>';
 assert.equal(document.documentElement.outerHTML.includes('cloud-pointer-overlay-fixture'),true);
 Object.defineProperty(document,'currentScript',{configurable:true,get:()=>bootstrap});
 const appended=[],originalAppend=document.body.appendChild;
 document.body.appendChild=function(node){if(node.tagName==='SCRIPT'){appended.push(node.textContent);return node;}return originalAppend.call(this,node);};
 window.console.error=(...args)=>errors.push(args.map(value=>String(value?.message||value)).join(' '));
 window.DecompressionStream=stream?DecompressionStream:undefined;
 if(stream){window.Blob=Blob;window.Response=Response;}
 window.eval(bootstrap.textContent);
 for(let attempt=0;attempt<100&&appended.length===0&&errors.length===0;attempt++)await new Promise(resolve=>setTimeout(resolve,5));
 return {dom,window,document,payload,appended,errors};
}
function downloadBoundary(window){
 const downloads=[],messages=[],timers=[];const document=window.document;
 window.HTMLAnchorElement.prototype.click=function(){downloads.at(-1).name=this.download;downloads.at(-1).clicked=true;};
 const context=vm.createContext({window,document,Blob,toast:message=>messages.push(message),setTimeout:callback=>{timers.push(callback);return timers.length;},URL:{createObjectURL(blob){downloads.push({blob});return 'blob:standalone-fixture';},revokeObjectURL(){}}});
 vm.runInContext(actual(mainSource,'downloadBlob')+'\n'+actual(mainSource,'downloadStandaloneV26'),context);
 return {context,downloads,messages,dispose(){for(const callback of timers)callback();}};
}
function assertExactSnapshot(result,mode){
 assert.deepEqual(result.errors,[]);assert.equal(result.appended.length,1,'only the actual decompressed runtime entry reaches the blocked append boundary');
 assert.equal(sha(result.appended[0]),result.payload.dataset.sha256,'bootstrap decodes the current application payload');
 const clean=Buffer.from(result.window.__ASA_CLEAN_HTML,'utf8');
 assert.equal(sha(clean),sha(html),'download snapshot must match the canonical HTML hash despite injected and runtime DOM');
 assert.ok(clean.equals(html),'download snapshot must match every canonical byte');
 assert.equal(clean.toString('utf8').includes('cloud-pointer-overlay-fixture'),false);assert.equal(clean.toString('utf8').includes('ephemeral-session'),false);assert.equal(clean.toString('utf8').includes('runtime-user-fixture'),false);
 assert.ok(result.document.getElementById('cloud-pointer-overlay-fixture'),'live injected DOM still exists independently');assert.match(result.document.getElementById('app').textContent,/Открываю лабораторию/);
 executions.push({mode,htmlSha256:sha(html),snapshotSha256:sha(clean),snapshotBytes:clean.length,payloadSha256:sha(result.appended[0]),blockedRuntimeEntries:result.appended.length,injectedDomRetained:true,applicationExecuted:false});
}
test('all four distributed HTML files are identical and bound to the complete current source manifest',()=>{
 for(const path of paths)assert.ok(bytes(path).equals(html),path+' differs from main.html');
 const payloadHash=html.toString('utf8').match(/id="asa-payload-v15"[^>]+data-sha256="([a-f0-9]{64})"/)?.[1];assert.ok(payloadHash);
 buildBinding=verifyStandaloneEvidence(root,html,payloadHash);
});
test('actual bootstrap reconstructs byte-exact clean HTML despite cloud-pointer and runtime DOM mutations with the gzip fallback',async()=>{
 const result=await bootstrapSnapshot();let boundary;
 try{
  assertExactSnapshot(result,'fflate gzip fallback');boundary=downloadBoundary(result.window);assert.equal(boundary.context.downloadStandaloneV26(),true);assert.equal(boundary.downloads.length,1);assert.equal(boundary.downloads[0].clicked,true);assert.equal(boundary.downloads[0].name,'main.html');assert.equal(boundary.downloads[0].blob.type,'text/html;charset=utf-8');
  assert.ok(Buffer.from(await boundary.downloads[0].blob.arrayBuffer()).equals(html),'actual download handler uses immutable canonical bytes');assert.equal(result.document.querySelector('a[download="main.html"]'),null);
 }finally{boundary?.dispose();result.dom.window.close();}
});
test('actual bootstrap also preserves canonical bytes through the native DecompressionStream branch',async()=>{
 const result=await bootstrapSnapshot({stream:true});try{assertExactSnapshot(result,'native DecompressionStream');}finally{result.dom.window.close();}
});
test('the actual standalone download handler fails closed when the canonical source snapshot is unavailable',()=>{
 const dom=new JSDOM('<!doctype html><main>Runtime page is not a distributable build</main>'),boundary=downloadBoundary(dom.window);
 try{assert.equal(boundary.context.downloadStandaloneV26(),false);assert.equal(boundary.downloads.length,0);assert.equal(boundary.messages.length,1);assert.match(boundary.messages[0],/Автономный HTML недоступен/);}finally{boundary.dispose();dom.window.close();}
});

test('managed live-reload injection cannot split the generated bootstrap or enter the clean download',async()=>{
 const result=await bootstrapSnapshot({liveReload:true});try{assertExactSnapshot(result,'managed live-reload injection');assert.equal(result.window.__ASA_CLEAN_HTML.includes('managed-live-reload-fixture'),false);assert.ok([...result.document.scripts].some(script=>script.textContent==='/* managed-live-reload-fixture */'));}finally{result.dom.window.close();}
});
