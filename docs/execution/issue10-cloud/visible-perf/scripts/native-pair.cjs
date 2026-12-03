const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
(async()=>{
 const [beforeFile,afterFile,out]=process.argv.slice(2);if(fs.existsSync(path.join(out,'result.json')))throw Error('Use a new receipt directory');fs.mkdirSync(out,{recursive:true});
 const binary=(await import('/tmp/asa29-chromium/node_modules/@sparticuz/chromium/build/index.js')).default,browser=await chromium.launch({executablePath:await binary.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[1280,800],dpr:1,method:'Native full application at file URL. Same actual gallery campus selection and UI actions. No physics, RAF, pixel-quality or visibility substitution. Timings include Playwright action plus two real RAF acknowledgments. Captured initial authored scene must match exactly. Rendering remains SwiftShader; concurrent cloud workloads are not controlled.',cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,runs:[]};
 const save=()=>fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 try{for(const [variant,input]of [['before',beforeFile],['after',afterFile]]){
  const file=path.resolve(input),p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});p.setDefaultTimeout(45000);
  const row={variant,file,htmlSha256:sha(fs.readFileSync(file)),actions:{},phases:[],errors:[],hostLoadStart:os.loadavg()};report.runs.push(row);p.on('pageerror',error=>row.errors.push(error.message));
  await p.addInitScript(()=>{
   let exported;const views=[];Object.defineProperty(window,'Robotics3D',{configurable:true,get:()=>exported,set:api=>{
    const create=api.createView,step=api.stepSimulation;api.createView=function(container,options){const view=create.apply(this,arguments);views.push({view,container,kind:options?.kind,mini:!!options?.mini});return view;};
    api.stepSimulation=function(state){window.__nativeState=state;if(state.field?.preset==='campus-v24'&&!window.__nativeInitial){window.__nativeInitial=JSON.parse(JSON.stringify({robot:state.robot,field:state.field,objects:state.objects,lines:state.lines,circuit:state.circuit,view:state.view,layout:state.layout,tab:state.tab}));}return step.apply(this,arguments);};exported=api;
   }});
   window.__nativeRead=()=>({views:views.filter(v=>v.container.isConnected).map(v=>({kind:v.kind,mini:v.mini,host:v.container.id,active:v.view.isActive?.(),rect:{width:v.container.clientWidth,height:v.container.clientHeight},stats:v.view.getRenderStats?.()})),initial:window.__nativeInitial,state:window.__nativeState?JSON.parse(JSON.stringify({sim:window.__nativeState.sim,objects:window.__nativeState.objects,view:window.__nativeState.view,layout:window.__nativeState.layout,tab:window.__nativeState.tab})):null});
  });
  const action=async(name,fn)=>{const start=performance.now();await fn();await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));row.actions[name]=performance.now()-start;save();};
  const frames=async name=>{const before=await p.evaluate(()=>window.__nativeRead());const raw=await p.evaluate(()=>new Promise(resolve=>{const values=[];let previous=0;function frame(now){if(previous)values.push(now-previous);previous=now;if(values.length<25)requestAnimationFrame(frame);else resolve(values);}requestAnimationFrame(frame);}));const after=await p.evaluate(()=>window.__nativeRead());const sorted=[...raw].sort((a,b)=>a-b);row.phases.push({name,rawRafMs:raw,p50:sorted[12],p95:sorted[23],before,after});console.log(JSON.stringify({variant,name,p50:sorted[12],p95:sorted[23]}));save();};
  try{
   await p.goto('file://'+file);await p.locator('#main-host canvas').first().waitFor();await p.locator('[data-fu-action="fields-gallery"]').click();await p.locator('[data-fm-preset="campus-v24"]').click();
   row.renderer=await p.locator('#main-host canvas').evaluate(canvas=>{const gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);});
   await frames('field-idle-open');await p.screenshot({path:path.join(out,variant+'-idle-open.png')});
   const box=await p.locator('#main-host canvas').boundingBox();await action('orbit',async()=>{await p.mouse.move(box.x+box.width*.5,box.y+box.height*.52);await p.mouse.down({button:'right'});await p.mouse.move(box.x+box.width*.5+50,box.y+box.height*.52+30,{steps:5});await p.mouse.up({button:'right'});});
   await action('hideObservers',()=>p.locator('[data-action="toggle-observer"]').click());await frames('field-idle-closed');
   await action('openObservers',()=>p.locator('[data-action="toggle-observer"]').click());await action('code',()=>p.locator('.nav-tab[data-tab="program"]').click());await p.locator('[data-representation]:visible').last().selectOption('simple:python');
   await action('input',()=>p.locator('.ps-code:visible').fill('def setup():\n    motors.set("all", "forward", 20)\n\ndef loop():\n    wait(0.1)\n'));
   await action('field',()=>p.locator('.nav-tab[data-tab="field"]').click());await action('run',()=>p.locator('[data-action="play"]').click());await frames('field-running-open');await p.screenshot({path:path.join(out,variant+'-running-open.png')});
   await action('pause',()=>p.locator('[data-action="pause"]').click());await action('twice',async()=>{for(let i=0;i<2;i++){await p.locator('.nav-tab[data-tab="program"]').click();await p.locator('.nav-tab[data-tab="field"]').click();}});
   row.final=await p.evaluate(()=>window.__nativeRead());row.initialSha256=sha(JSON.stringify(row.phases[0].before.initial));
  }catch(error){row.errors.push(error.message);}
  row.hostLoadEnd=os.loadavg();await p.close();save();
 }}finally{await browser.close();}
 if(report.runs.length===2){report.initialStatesEqual=report.runs[0].initialSha256===report.runs[1].initialSha256;save();}
})().catch(error=>{console.error(error);process.exitCode=1;});
