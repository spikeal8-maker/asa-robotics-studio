const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
(async()=>{
 const [beforeFile,afterFile,out]=process.argv.slice(2);if(fs.existsSync(path.join(out,'result.json')))throw Error('Use a new receipt directory');fs.mkdirSync(out,{recursive:true});
 const binary=(await import('/tmp/asa29-chromium/node_modules/@sparticuz/chromium/build/index.js')).default,browser=await chromium.launch({executablePath:await binary.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[1280,800],dpr:1,scope:'Controlled visual parity replay inside the real built application. Native gallery/language/input/Run UI is used. Automatic physics dt is held at zero only for image equality, and moving snapshots explicitly execute 120 actual fixed 1/120 steps with the active compiled UI program. This is not a performance or live-physics acceptance measurement; the separate native-pair keeps unmodified time and physics.',runs:[]};
 try{for(const [variant,input]of [['before',beforeFile],['after',afterFile]]){
  const file=path.resolve(input),p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});p.setDefaultTimeout(45000);const row={variant,htmlSha256:sha(fs.readFileSync(file)),captures:[],errors:[]};report.runs.push(row);p.on('pageerror',error=>row.errors.push(error.message));
  await p.addInitScript(()=>{
   let exported,realStep,state,commands;const views=[],counts={fillText:0,createShader:0,texSubImage2D:0};for(const [prototype,name] of [[CanvasRenderingContext2D.prototype,'fillText'],[WebGL2RenderingContext.prototype,'createShader'],[WebGL2RenderingContext.prototype,'texSubImage2D']]){const original=prototype[name];prototype[name]=function(){counts[name]++;return original.apply(this,arguments);};}
   Object.defineProperty(window,'Robotics3D',{configurable:true,get:()=>exported,set:api=>{
    const create=api.createView;realStep=api.stepSimulation;api.createView=function(container,options){const view=create.apply(this,arguments);views.push({view,container,kind:options?.kind,mini:!!options?.mini});return view;};
    api.stepSimulation=function(next,dt,output){state=next;commands=output;return realStep(next,0,output);};exported=api;
   }});
   window.__imageAdvance=count=>{if(!state||!commands)throw Error('Actual host did not provide simulation commands');for(let i=0;i<count;i++)realStep(state,1/120,commands);for(const v of views)if(v.container.isConnected)v.view.setState(state);};
   window.__imageRead=()=>({counts:{...counts},views:views.filter(v=>v.container.isConnected).map(v=>({kind:v.kind,mini:v.mini,host:v.container.id,active:v.view.isActive?.(),rect:{width:v.container.clientWidth,height:v.container.clientHeight},stats:v.view.getRenderStats?.()})),physical:{robot:state.robot,field:state.field,objects:state.objects,lines:state.lines,circuit:state.circuit,sim:{time:state.sim.time,running:state.sim.running,pose:[state.sim.x,state.sim.y,state.sim.z,state.sim.yaw,state.sim.pitch,state.sim.roll],wheelAngles:[state.sim.wheelAngleL,state.sim.wheelAngleR],distance:state.sim.distance,lineAnalog:state.sim.lineAnalog}},runtime:{error:state.sim.programRuntime?.error,mode:state.program.mode,control:state.program.control}});
  });
  const settle=()=>p.evaluate(()=>new Promise(resolve=>{let count=0;function frame(){if(++count<8)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);}));
  async function capture(name){await settle();const snapshot=await p.evaluate(()=>window.__imageRead());const canvas=await p.locator('#main-host canvas').screenshot({path:path.join(out,variant+'-'+name+'-canvas.png')});await p.screenshot({path:path.join(out,variant+'-'+name+'-page.png')});row.captures.push({name,snapshot,physicalSha256:sha(JSON.stringify(snapshot.physical)),canvasPngSha256:sha(canvas),canvasBytes:canvas.length});console.log(JSON.stringify({variant,name,physicalSha256:row.captures.at(-1).physicalSha256,canvasPngSha256:sha(canvas)}));}
  try{
   await p.goto('file://'+file);await p.locator('#main-host canvas').first().waitFor();await p.locator('[data-fu-action="fields-gallery"]').click();await p.locator('[data-fm-preset="campus-v24"]').click();await capture('static');
   await p.locator('.nav-tab[data-tab="program"]').click();await p.locator('[data-representation]:visible').last().selectOption('simple:python');await p.locator('.ps-code:visible').fill('def setup():\n    motors.set("all", "forward", 20)\n\ndef loop():\n    wait(0.1)\n');await p.locator('.nav-tab[data-tab="field"]').click();await p.locator('[data-action="play"]').click();await settle();
   row.beforeAdvance=await p.evaluate(()=>window.__imageRead());await p.evaluate(()=>window.__imageAdvance(120));await capture('moving-120-steps');
  }catch(error){row.errors.push(error.message);}
  await p.close();fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 }}finally{await browser.close();}
 if(report.runs.length===2){report.comparisons=report.runs[0].captures.map((before,i)=>({name:before.name,physicalExact:before.physicalSha256===report.runs[1].captures[i]?.physicalSha256,pngExact:before.canvasPngSha256===report.runs[1].captures[i]?.canvasPngSha256}));fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');}
})().catch(error=>{console.error(error);process.exitCode=1;});
