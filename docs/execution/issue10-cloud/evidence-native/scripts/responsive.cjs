const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const root=path.resolve(__dirname,'../../../../..'),out=path.resolve(__dirname,'..'),sha=data=>crypto.createHash('sha256').update(data).digest('hex');
(async()=>{
 const app=fs.readFileSync(path.join(root,'main.html')),harness=fs.readFileSync(path.join(root,'dist/__qa-responsive-v24.html')),expected='c4c308fa21e1b40e486e52a34b5e011f8d0d228a03564c6dd617cb277f70beba';
 if(sha(app)!==expected)throw Error('Target HTML bytes changed');
 const binary=(await import('/tmp/asa29-chromium/node_modules/@sparticuz/chromium/build/index.js')).default,executablePath=await binary.executablePath();
 const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const context=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1}),page=await context.newPage(),errors=[];page.setDefaultTimeout(45000);page.on('pageerror',error=>errors.push(error.message));
 await context.route('http://asa-native.test/**',route=>route.fulfill({status:200,contentType:'text/html',body:route.request().url().endsWith('/responsive')?harness:app}));
 try{
  await page.goto('http://asa-native.test/responsive');const appFrame=page.frameLocator('#app-frame');await appFrame.locator('#main-host canvas').first().waitFor();await page.locator('#audit:enabled').waitFor();
  const renderer=await appFrame.locator('#main-host canvas').first().evaluate(canvas=>{const gl=canvas.getContext('webgl2');if(!gl)return {type:'canvas'};const extension=gl.getExtension('WEBGL_debug_renderer_info');return {type:'webgl2',renderer:extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),vendor:extension?gl.getParameter(extension.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),dpr:devicePixelRatio};});
  const metadata={browser:browser.version(),executable:executablePath,browserPackage:'@sparticuz/chromium@158.0.0',renderer,dpr:1,outerViewport:{width:1600,height:1000},htmlSha256:sha(app),htmlBytes:app.length,harnessSha256:sha(harness),harnessGeneratorSha256:sha(fs.readFileSync(path.join(root,'qa/make-responsive-harness-v24.mjs'))),transport:'Playwright HTTP response interception of byte-identical app and canonical generated harness; no server, no runtime source changes, no private-state hooks.',cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,startedAt:new Date().toISOString(),errors};
  fs.writeFileSync(path.join(out,'responsive/environment.json'),JSON.stringify(metadata,null,2)+'\n');
  await page.locator('#audit').click();
  const limit=Date.now()+240000;let last='';while(Date.now()<limit){const status=await page.locator('#summary').innerText();if(status!==last){console.log(status);last=status;}if(/^PASS /.test(status))break;await page.waitForTimeout(1000);}
  const text=await page.locator('#report').textContent();if(!text)throw Error('No final report');const raw=JSON.parse(text);fs.writeFileSync(path.join(out,'responsive/raw.json'),JSON.stringify(raw,null,2)+'\n');
  metadata.completedAt=new Date().toISOString();metadata.errors=errors;fs.writeFileSync(path.join(out,'responsive/environment.json'),JSON.stringify(metadata,null,2)+'\n');
  await page.locator('details').evaluate(element=>element.open=true);await page.screenshot({path:path.join(out,'screenshots/responsive-summary.jpg'),type:'jpeg',quality:85});
  console.log(JSON.stringify({checks:raw.checks,passed:raw.passed,failed:raw.failed,html:raw.buildSha256,errors}));if(raw.checks!==135||raw.failed||raw.error||errors.length)process.exitCode=1;
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
