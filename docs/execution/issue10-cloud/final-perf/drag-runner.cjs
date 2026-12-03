const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
(async()=>{
 const [file,out]=process.argv.slice(2),directory=path.dirname(out),html=sha(fs.readFileSync(file));
 const binary=(await import('/tmp/asa29-chromium/node_modules/@sparticuz/chromium/build/index.js')).default;
 const browser=await chromium.launch({executablePath:await binary.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const report={html,browser:browser.version(),viewport:[1280,800],dpr:1,cases:[],method:'Fresh incognito page per field. Real catalog pointer hold400ms and12 mouse moves to main field; mouse up then2RAF. Timing includes gesture/settle, excludes field export. Before and after downloaded by the actual Download field button; no app/model/storage function calls. Same gesture class as historical catalog transfer, exact old path/hold timing unavailable after environment replacement; no direct timing ratio claim.'};
 const save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
 try{
  for(const size of ['empty','5m','campus']){
   const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(45000);
   const row={size,id:'ball-pool-50',errors:[],passed:false};report.cases.push(row);page.on('pageerror',error=>row.errors.push(error.message));
   const downloadField=async suffix=>{
    const pending=page.waitForEvent('download');await page.locator('[data-fu-action="field-export"]').click();const download=await pending;
    const local=path.join(directory,'drag-'+size+'-'+suffix+'.asa-field.json');await download.saveAs(local);const bytes=fs.readFileSync(local);return {document:JSON.parse(bytes.toString('utf8')),artifact:{path:path.basename(local),bytes:bytes.length,sha256:sha(bytes)}};
   };
   try{
    await page.goto('file://'+file);const field=page.locator('#main-host canvas').first();await field.waitFor();
    if(size==='5m'){await page.locator('button[data-fu-mode="settings"]').click();await page.locator('[data-fu-size="5"]').click();}
    if(size==='campus'){await page.locator('[data-fu-action="fields-gallery"]').click();await page.locator('[data-fm-preset="campus-v24"]').click();}
    await page.locator('button[data-fu-mode="objects"]').click();
    const before=await downloadField('before');row.before=before.artifact;row.initialObjects=before.document.objects.length;row.field=[before.document.field.width,before.document.field.depth];
    const expected=size==='empty'?[1.2,2.4]:size==='5m'?[5,5]:[10,10];if(JSON.stringify(row.field)!==JSON.stringify(expected))throw new Error('UI field dimensions differ from requested scenario');
    const card=page.locator('[data-fu-variant="ball-pool-50"]');await card.scrollIntoViewIfNeeded();const source=await card.boundingBox(),box=await field.boundingBox();if(!source||!box)throw new Error('Visible catalog card or field bounds missing');
    const from={x:source.x+source.width*.5,y:source.y+source.height*.5},to={x:box.x+box.width*.58,y:box.y+box.height*.53};
    row.pointer={source:from,target:to,holdMs:400,moveSteps:12,canvas:box};await page.mouse.move(from.x,from.y);
    const start=performance.now();await page.mouse.down();await page.waitForTimeout(400);await page.mouse.move(to.x,to.y,{steps:12});await page.mouse.up();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));row.transferMs=Math.round(performance.now()-start);
    const after=await downloadField('after');row.after=after.artifact;row.finalObjects=after.document.objects.length;
    const previousIds=new Set(before.document.objects.map(object=>object.id));const added=after.document.objects.filter(object=>!previousIds.has(object.id));
    if(added.length!==1||row.finalObjects!==row.initialObjects+1)throw new Error('Native transfer did not add exactly one new object');
    const object=added[0];row.objectId=object.id;row.variantId=object.variantId;row.objectType=object.type;row.pose=[object.x,object.y,object.z];row.radius=object.radius;
    if(object.variantId!=='ball-pool-50'||object.type!=='ball'||!row.pose.every(Number.isFinite))throw new Error('Downloaded field does not contain the expected physical ball');
    row.passed=row.errors.length===0;
   }catch(error){row.errors.push(error.message.slice(0,800));}
   await page.close();save();console.log(JSON.stringify({size,passed:row.passed,transferMs:row.transferMs,errors:row.errors}));
  }
 }finally{save();await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
