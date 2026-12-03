const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const fs=require('node:fs');const {performance}=require('node:perf_hooks');
(async()=>{let [file,out]=process.argv.slice(2);
const binary=(await import('/tmp/asa29-chromium/node_modules/@sparticuz/chromium/build/index.js')).default;
const browser=await chromium.launch({executablePath:await binary.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
const report={fileHash:require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version(),viewport:[1280,800],dpr:1,scenes:[]};try{
for(const size of ['2.4x1.2','5x5','10x10']){
 const p=await browser.newPage({viewport:{width:1280,height:800}});p.setDefaultTimeout(15000);
 const row={size,actions:{},errors:[]};report.scenes.push(row);
 const action=async(name,fn)=>{const a=performance.now();await fn();await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));row.actions[name]=Math.round(performance.now()-a);};
 try{await p.goto('file://'+file);const field=p.locator('#main-host canvas').first();await field.waitFor();
 if(size==='5x5'){await p.locator('button[data-fu-mode="settings"]').click();await p.locator('[data-fu-size="5"]').click();}
 if(size==='10x10'){await p.locator('[data-fu-action="fields-gallery"]').click();await p.locator('[data-fm-preset="campus-v24"]').click();}
 row.renderer=await field.evaluate(canvas=>{const gl=canvas.getContext('webgl2');const ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl?'WebGL2':'Canvas';});
 const frames=()=>p.evaluate(()=>new Promise(r=>{let samples=[],prev=0;function frame(t){if(prev)samples.push(t-prev);prev=t;if(samples.length<25)requestAnimationFrame(frame);else{samples.sort((a,b)=>a-b);r({n:samples.length,median:samples[12],p95:samples[23]});}}requestAnimationFrame(frame);}));
 row.idle=await frames();const box=await field.boundingBox();const x=box.x+box.width*.5,y=box.y+box.height*.52;
 await action('orbit',async()=>{await p.mouse.move(x,y);await p.mouse.down({button:'right'});await p.mouse.move(x+50,y+30,{steps:5});await p.mouse.up({button:'right'});});
 await action('hideObservers',()=>p.locator('[data-action="toggle-observer"]').click());row.idleClosed=await frames();
 await action('openObservers',()=>p.locator('[data-action="toggle-observer"]').click());
 await action('code',()=>p.locator('.nav-tab[data-tab="program"]').click());const select=p.locator('[data-representation]:visible').last();await select.selectOption('simple:python');
 await action('input',()=>p.locator('.ps-code:visible').fill('def setup():\n    print(42)\n\ndef loop():\n    wait(0.1)\n'));
 await action('run',()=>p.locator('[data-action="play"]').click());row.running=await frames();
 await action('pause',()=>p.locator('[data-action="pause"]').click());
 await action('twice',async()=>{for(let i=0;i<2;i++){await p.locator('.nav-tab[data-tab="field"]').click();await p.locator('.nav-tab[data-tab="program"]').click();}});
 }catch(e){row.errors.push(String(e.message).slice(0,600));}
 await p.close();fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
