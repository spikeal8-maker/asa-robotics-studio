const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright');
async function verify() {
  const [html, imported, output] = process.argv.slice(2).map(p => path.resolve(p));
  const launcher = (await import(process.env.CHROMIUM_PACKAGE)).default;
  const browser = await chromium.launch({executablePath: await launcher.executablePath(), args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const receipt = {sha256: crypto.createHash('sha256').update(await fs.readFile(html)).digest('hex'), browser:browser.version(), states:[], pageErrors:[]};
  const page = await browser.newPage({viewport:{width:1440,height:900}, acceptDownloads:true});
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => receipt.pageErrors.push(e.message));
  const toggle = page.locator('[data-cu-action="power-switch"]:visible');
  const run = page.locator('#toolbar [data-action="play"]');
  const pause = page.locator('#toolbar [data-action="pause"]');
  async function exported() {
    const event = page.waitForEvent('download');
    await page.locator('.header [data-action="save"]').click();
    return JSON.parse(await fs.readFile(await (await event).path(), 'utf8')).project;
  }
  try {
    await page.goto(pathToFileURL(html).href);
    await page.locator('.header [data-action="menu"]').click();
    const event = page.waitForEvent('filechooser');
    await page.locator('.menu-popover [data-action="import"]').click();
    await (await event).setFiles(imported);
    await page.waitForFunction(()=>document.body.innerText.includes('S5 импорт отключённых соединений'));
    const fixture = JSON.parse(await fs.readFile(imported,'utf8'));
    const original = await exported();
    for(const key of Object.keys(fixture.circuit)) assert.equal(original.circuit[key],fixture.circuit[key],key);
    await page.locator('.nav-tab[data-tab="robot"]').click();
    await page.getByRole('tab',{name:/Сборка/}).click();
    await page.locator('[data-cu-slot="powerSwitch"]').click();
    assert.equal(await toggle.getAttribute('aria-pressed'),'true');
    await toggle.click();
    assert.match(await toggle.innerText(),/Питание выключено/);
    for(const [stage,button] of [['run',run],['pause',pause],['resume',pause],['stop',run],['run again',run]]) {
      await button.click();
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      const snapshot = await exported();
      assert.equal(snapshot.robot.powerSwitchOn,false);
      assert.equal(snapshot.robot.accessoryPowerOn,false);
      assert.deepEqual(snapshot.circuit,original.circuit);
      receipt.states.push({stage,card:await toggle.innerText(),runControl:await run.innerText(),pausePressed:await pause.getAttribute('aria-pressed'),main:snapshot.robot.powerSwitchOn,aux:snapshot.robot.accessoryPowerOn,circuit:snapshot.circuit});
    }
    await page.screenshot({path:output.replace(/\.json$/,'.jpg'),type:'jpeg',quality:85});
    assert.deepEqual(receipt.pageErrors,[]);
    receipt.passed=true;
  } catch(e) { receipt.error=e.message; process.exitCode=1; }
  finally {await browser.close(); await fs.writeFile(output,JSON.stringify(receipt,null,2)+'\n');}
}
verify().catch(e=>{console.error(e.message);process.exitCode=1;});
