const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');
const {pathToFileURL} = require('node:url');
async function run(){
 const [html,output]=process.argv.slice(2);
 const browser=await chromium.launch({executablePath:await(await import(process.env.CHROMIUM_PACKAGE)).default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const p=await browser.newPage({viewport:{width:1440,height:900}});
 p.setDefaultTimeout(25000);
 const receipt={htmlSha256:crypto.createHash('sha256').update(await fs.readFile(html)).digest('hex'),pageErrors:[]};
 p.on('pageerror',e=>receipt.pageErrors.push(e.message));
 try{
  await p.goto(pathToFileURL(html).href);
  await p.locator('[data-sensor-details]:visible').click();
  receipt.fieldPanels=await p.locator('.preview-card').evaluateAll(nodes=>nodes.map(el=>el.dataset.previewKind));
  assert.deepEqual(receipt.fieldPanels,['program','robot']);
  const sensor=p.locator('[data-preview-summary="robot"] [data-fact]');
  await sensor.first().waitFor();
  receipt.sensors=await sensor.evaluateAll(nodes=>nodes.map(el=>({key:el.dataset.fact,value:el.textContent,meaning:el.title,accessible:el.getAttribute('aria-label')})));
  assert(receipt.sensors.every(x=>x.meaning&&x.accessible===x.meaning));
  assert(receipt.sensors.some(x=>x.key==='left-turns'));
  assert(receipt.sensors.some(x=>x.key==='right-angle'));
  await p.locator('.header [data-action="settings"]').click();
  await p.locator('[data-settings-tab="developer"]').click();
  const panel=p.locator('[role="tabpanel"]:visible');
  receipt.developer=await panel.innerText();
  assert.match(receipt.developer,/Александр Сергеевич Аликин/);
  receipt.links=await panel.locator('a').evaluateAll(nodes=>nodes.map(a=>[a.textContent,a.href]));
  assert(receipt.links.some(([,url])=>url.includes('vk.com')));
  await p.locator('[data-settings-tab="support"]').click(); receipt.support=await panel.innerText();
  await p.getByRole('button',{name:'Вернуться к работе',exact:true}).click();
  await p.locator('.nav-tab[data-tab="program"]').click();
  const cameras=p.locator('[data-preview-camera]:visible');
  await cameras.first().waitFor();
  assert.equal(await cameras.first().getAttribute('aria-pressed'),'true');
  receipt.cameras=[];
  for(const button of await cameras.all()){
   await button.click();
   assert.equal(await button.getAttribute('aria-pressed'),'true');
   assert.equal((await button.innerText()).trim(),'');
   receipt.cameras.push({mode:await button.getAttribute('data-preview-camera'),label:await button.getAttribute('aria-label'),tooltip:await button.getAttribute('title')});
  }
  assert.deepEqual(receipt.cameras.map(x=>x.mode),['top','perspective','robot','follow','first-person']);
  await p.locator('[data-preview-home]:visible').click();
  assert.deepEqual(receipt.pageErrors,[]);
  receipt.passed=true;
 }catch(e){receipt.error=e.message; process.exitCode=1;}
 finally{await browser.close(); await fs.writeFile(output,JSON.stringify(receipt,null,2)+'\n');}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
