const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
(async()=>{
const [inputFile,out]=process.argv.slice(2),file=path.resolve(inputFile);if(fs.existsSync(path.join(out,'result.json')))throw Error('Use a new receipt directory');fs.mkdirSync(out,{recursive:true});
const binary=(await import('/tmp/asa29-chromium/node_modules/@sparticuz/chromium/build/index.js')).default;
const browser=await chromium.launch({executablePath:await binary.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});p.setDefaultTimeout(30000);
const report={file,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version(),viewport:[1280,800],dpr:1,errors:[],phases:[]};p.on('pageerror',e=>report.errors.push(e.message));
await p.addInitScript(()=>{
 let api;const views=[],gls=[],timing={sim:[],setState:[]};
 function wrap(value){if(!value||value.__perfWrapped)return value;value.__perfWrapped=true;const create=value.createView,step=value.stepSimulation;
 if(create)value.createView=function(container,options){const view=create.apply(this,arguments),row={api:view,container,kind:options?.kind,mini:!!options?.mini,state:options?.state};views.push(row);const set=view.setState;view.setState=function(state){row.state=state;const start=performance.now();try{return set.apply(this,arguments);}finally{timing.setState.push(performance.now()-start);}};return view;};
 if(step)value.stepSimulation=function(state){window.__perfState=state;const start=performance.now();try{return step.apply(this,arguments);}finally{timing.sim.push(performance.now()-start);}};return value;}
 Object.defineProperty(window,'Robotics3D',{configurable:true,get:()=>api,set:value=>{api=wrap(value);}});
 const real=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type){const result=real.apply(this,arguments);if(result&&type==='webgl2'&&!result.__perfWrapped){result.__perfWrapped=true;const row={canvas:this,draws:0,drawMs:0,clear:0};gls.push(row);for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const native=result[name];result[name]=function(){const start=performance.now();try{return native.apply(this,arguments);}finally{row.draws++;row.drawMs+=performance.now()-start;}};}const clear=result.clear;result.clear=function(){row.clear++;return clear.apply(this,arguments);};}return result;};
 const clean=o=>JSON.parse(JSON.stringify(o));
 window.__perfRead=()=>({now:performance.now(),views:views.filter(v=>v.container.isConnected).map(v=>({kind:v.kind,mini:v.mini,host:v.container.id,active:v.api.isActive?.(),rect:{width:v.container.clientWidth,height:v.container.clientHeight},stats:v.api.getRenderStats?.()})),gl:gls.filter(v=>v.canvas.isConnected).map(v=>({host:v.canvas.parentElement?.id,backing:[v.canvas.width,v.canvas.height],css:[v.canvas.clientWidth,v.canvas.clientHeight],draws:v.draws,drawMs:v.drawMs,clear:v.clear})),timing:clean(timing),state:window.__perfState?clean({sim:window.__perfState.sim,objects:window.__perfState.objects,view:window.__perfState.view,layout:window.__perfState.layout,tab:window.__perfState.tab}):null});
});
try{
 await p.goto('file://'+file);await p.locator('#main-host canvas').first().waitFor();await p.locator('[data-fu-action="fields-gallery"]').click();await p.locator('[data-fm-preset="campus-v24"]').click();
 report.renderer=await p.locator('#main-host canvas').evaluate(canvas=>{const gl=canvas.getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'none';});
 async function sample(name){
  const before=await p.evaluate(()=>window.__perfRead());
  const frames=await p.evaluate(()=>new Promise(resolve=>{const raw=[];let last=0;function frame(now){if(last)raw.push(now-last);last=now;if(raw.length<25)requestAnimationFrame(frame);else resolve(raw);}requestAnimationFrame(frame);}));
  const after=await p.evaluate(()=>window.__perfRead());report.phases.push({name,before,after,rafMs:frames});console.log(JSON.stringify({name,frames,before:before.views.map(v=>[v.host,v.stats?.frames,v.stats?.calls,v.stats?.triangles]),after:after.views.map(v=>[v.host,v.stats?.frames,v.stats?.calls,v.stats?.triangles]),gl:after.gl}));
 }
 await sample('idle-open');await p.locator('[data-action="toggle-observer"]').click();await sample('idle-closed');
 await p.screenshot({path:path.join(out,'idle-closed.png')});
 const cdp=await p.context().newCDPSession(p);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');await sample('profiled-idle-closed');const profile=(await cdp.send('Profiler.stop')).profile;fs.writeFileSync(path.join(out,'idle.cpuprofile.gz'),zlib.gzipSync(JSON.stringify(profile)));await cdp.detach();
 const box=await p.locator('#main-host canvas').boundingBox();await p.mouse.move(box.x+box.width*.5,box.y+box.height*.52);await p.mouse.down({button:'right'});await p.mouse.move(box.x+box.width*.5+50,box.y+box.height*.52+30,{steps:5});await p.mouse.up({button:'right'});await sample('after-orbit-closed');
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
