import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM,VirtualConsole} from 'jsdom';
import {studioUserAvatarMarkupV26,studioSettingsMarkupV26,createStudioSettingsV26,STUDIO_SETTINGS_LINKS_V26,STUDIO_SETTINGS_ACTIONS_V26} from '../src/studio-settings-v26.js';

const files=['src/studio-settings-v26.js','src/studio-settings-v26.css','src/ui-kit.js','qa/studio-settings-v26.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex'),sourceSha256=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function fixture(options={}){
  const errors=[],virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<style>'+readFileSync('src/studio-settings-v26.css','utf8')+'</style><main><header class="header">'+studioUserAvatarMarkupV26()+'</header><input id="outside"><div id="already-inert" inert="kept">Original inert</div></main>',{pretendToBeVisual:true,url:'https://studio.example.test/',virtualConsole});
  const document=dom.window.document,trigger=document.querySelector('[data-action="settings"]'),events=[];
  const api=createStudioSettingsV26({document,onAction:action=>events.push({type:'action',action,closed:!api.isOpen}),onClose:event=>events.push({type:'close',...event,closed:!api.isOpen}),...options});
  return {dom,document,trigger,events,errors,api,key(key,extra={},target=document.activeElement){const event=new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra});target.dispatchEvent(event);return event;},close(){api.dispose();dom.window.close();}};
}
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
const currentTab=h=>h.api.element.querySelector('[aria-selected="true"]');
const assertTab=(h,name)=>{assert.equal(currentTab(h).dataset.settingsTab,name);assert.equal(h.document.activeElement,currentTab(h));for(const panel of h.api.element.querySelectorAll('[role=tabpanel]'))assert.equal(panel.hidden,panel.dataset.settingsPanel!==name);};

check('user avatar is a neutral local icon and delegates opening to the existing action controller',()=>{
  const h=fixture();try{assert.equal(h.trigger.tagName,'BUTTON');assert.equal(h.trigger.type,'button');assert.equal(h.trigger.getAttribute('aria-haspopup'),'dialog');assert.equal(h.trigger.getAttribute('aria-label'),'Настройки пользователя');assert.ok(h.trigger.querySelector('svg'));assert.equal(h.trigger.querySelector('img'),null);assert.equal(h.trigger.textContent.trim(),'');assert.equal(h.api.isOpen,false);assert.equal(h.document.querySelector('[role=dialog]'),null);}finally{h.close();}
});

check('all three tabs own labelled panels and safe unique identifiers, including an invalid requested tab',()=>{
  for(const tab of ['settings','developer','support','invalid']){
    const dom=new JSDOM(studioSettingsMarkupV26({tab,idPrefix:'prefix"><img src=x onerror=alert(1)>'}));
    try{
      const doc=dom.window.document,dialog=doc.querySelector('[role=dialog]'),tabs=[...doc.querySelectorAll('[role=tab]')];assert.equal(dialog.getAttribute('aria-modal'),'true');assert.equal(doc.getElementById(dialog.getAttribute('aria-labelledby')).textContent,'Настройки пользователя');assert.equal(doc.querySelector('img'),null);
      assert.deepEqual(tabs.map(button=>button.textContent),['Настройки','О разработчике','Поддержать']);assert.equal(tabs.filter(button=>button.tabIndex===0).length,1);assert.equal(tabs.filter(button=>button.getAttribute('aria-selected')==='true').length,1);
      for(const button of tabs){const panel=doc.getElementById(button.getAttribute('aria-controls'));assert.equal(panel.getAttribute('role'),'tabpanel');assert.equal(panel.getAttribute('aria-labelledby'),button.id);assert.equal(panel.hidden,button.getAttribute('aria-selected')!=='true');}
      const ids=[...doc.querySelectorAll('[id]')].map(node=>node.id);assert.equal(new Set(ids).size,ids.length);
    }finally{dom.window.close();}
  }
});

check('open uses the selected tab, makes background inert and preserves a pre-existing inert state',()=>{
  const h=fixture();try{h.trigger.focus();h.api.open({tab:'developer'});assertTab(h,'developer');assert.equal(h.document.querySelector('main').hasAttribute('inert'),true);h.api.close();assert.equal(h.document.querySelector('main').hasAttribute('inert'),false);assert.equal(h.document.querySelector('#already-inert').getAttribute('inert'),'kept');assert.equal(h.document.activeElement,h.trigger);}finally{h.close();}
});

check('native arrow/Home/End navigation activates panels and keeps one tab in the focus order',()=>{
  const h=fixture();try{h.api.open();for(const [key,expected] of [['ArrowRight','developer'],['ArrowRight','support'],['ArrowRight','settings'],['ArrowLeft','support'],['Home','settings'],['End','support']]){assert.equal(h.key(key).defaultPrevented,true);assertTab(h,expected);}h.key('ArrowLeft',{ctrlKey:true});assertTab(h,'support');h.api.element.querySelector('[data-settings-tab="developer"]').click();assertTab(h,'developer');}finally{h.close();}
});

check('Tab and Shift+Tab wrap inside the dialog and programmatic outside focus is recovered',()=>{
  const h=fixture();try{
    h.api.open();const first=h.api.element.querySelector('[data-settings-close]'),last=h.api.element.querySelector('footer [data-settings-close]');
    last.focus();assert.equal(h.key('Tab').defaultPrevented,true);assert.equal(h.document.activeElement,first);assert.equal(h.key('Tab',{shiftKey:true}).defaultPrevented,true);assert.equal(h.document.activeElement,last);
    h.document.querySelector('#outside').focus();assert.equal(h.document.activeElement,last);h.api.element.focus();h.key('Tab');assert.equal(h.document.activeElement,first);
  }finally{h.close();}
});

check('Escape restores the exact initiating element and removes the modal before its close callback',()=>{
  const h=fixture();try{h.trigger.focus();h.api.open();assert.equal(h.key('Escape').defaultPrevented,true);assert.equal(h.api.isOpen,false);assert.equal(h.document.querySelector('[role=dialog]'),null);assert.equal(h.document.activeElement,h.trigger);assert.deepEqual(h.events,[{type:'close',reason:'escape',tab:'settings',closed:true}]);h.document.querySelector('#outside').focus();assert.equal(h.key('Escape').defaultPrevented,false);}finally{h.close();}
});

check('return focus falls back to the new header settings trigger after a header redraw',()=>{
  const h=fixture();try{h.trigger.focus();h.api.open();h.document.querySelector('header').innerHTML=studioUserAvatarMarkupV26();const replacement=h.document.querySelector('[data-action="settings"]');assert.notEqual(replacement,h.trigger);h.api.close();assert.equal(h.document.activeElement,replacement);}finally{h.close();}
});

check('only backdrop itself dismisses; inner content and external links leave the dialog mounted',()=>{
  const h=fixture();try{h.api.open({tab:'developer'});h.api.element.querySelector('h3').click();assert.equal(h.api.isOpen,true);h.api.element.querySelector('a').dispatchEvent(new h.dom.window.MouseEvent('click',{bubbles:true,cancelable:true}));assert.equal(h.api.isOpen,true);h.api.element.parentElement.click();assert.equal(h.api.isOpen,false);assert.equal(h.events.at(-1).reason,'backdrop');}finally{h.close();}
});

check('all existing settings actions dispatch exactly once after cleanup, without app state in this module',()=>{
  const h=fixture();try{for(const action of STUDIO_SETTINGS_ACTIONS_V26){h.trigger.focus();h.api.open();const button=h.api.element.querySelector('[data-settings-action="'+action+'"]');assert.ok(button);assert.equal(button.hasAttribute('data-action'),false);button.click();assert.equal(h.api.isOpen,false);assert.equal(h.document.querySelector('main').hasAttribute('inert'),false);assert.deepEqual(h.events.slice(-2),[{type:'close',reason:'action',tab:'settings',closed:true},{type:'action',action,closed:true}]);}assert.equal(h.events.filter(item=>item.type==='action').length,4);}finally{h.close();}
});

check('reopening reuses one live dialog and closing removes all owned document handlers across repeated cycles',()=>{
  const h=fixture(),active=new Map(),add=h.document.addEventListener.bind(h.document),remove=h.document.removeEventListener.bind(h.document);
  h.document.addEventListener=(type,fn,...rest)=>{if(['keydown','focusin'].includes(type)){if(!active.has(type))active.set(type,new Set());active.get(type).add(fn);}return add(type,fn,...rest);};
  h.document.removeEventListener=(type,fn,...rest)=>{active.get(type)?.delete(fn);return remove(type,fn,...rest);};
  try{
    for(let i=0;i<24;i++){h.trigger.focus();const one=h.api.open();assert.equal(h.api.open({tab:'support'}),one);assert.equal(h.document.querySelectorAll('[role=dialog]').length,1);assertTab(h,'support');assert.equal(active.get('keydown').size,1);assert.equal(active.get('focusin').size,1);const detached=one.querySelector('[data-settings-action="help"]');h.api.close();detached.click();assert.equal(active.get('keydown').size,0);assert.equal(active.get('focusin').size,0);}
    assert.equal(h.events.filter(item=>item.type==='action').length,0);assert.equal(h.events.length,24);
  }finally{h.close();}
});

check('developer and support destinations are exactly the confirmed HTTPS links and preserve accurate author initials',()=>{
  const h=fixture();try{
    h.api.open({tab:'developer'});const text=h.api.element.textContent;assert.match(text,/Александр Сергеевич Аликин/);assert.match(text,/Alexander Sergeevich Alikin/);assert.match(text,/Школе № 1580/);assert.match(text,/Москва/);assert.match(text,/создания и продажи бизнеса/);
    const allowed=new Set(Object.values(STUDIO_SETTINGS_LINKS_V26).map(value=>new URL(value).href)),links=[...h.api.element.querySelectorAll('a')];assert.ok(links.length>=6);assert.deepEqual([...h.api.element.querySelectorAll('[aria-label="Соцсети разработчика"] a')].map(link=>[link.textContent,link.href]),[['ВКонтакте','https://vk.com/spikeal.site'],['MAX','https://web.max.ru/5708133'],['Telegram','https://t.me/spikeal'],['RUTUBE','https://rutube.ru/channel/2420333/'],['Дзен','https://dzen.ru/alikinas'],['Instagram','https://www.instagram.com/spikea.site/']]);assert.ok(links.some(link=>link.href==='https://izo.alikinas.ru/'));assert.ok(links.some(link=>link.href==='https://ii-busi.ru/'));
    for(const link of links){assert.ok(allowed.has(link.href),link.href);assert.equal(link.protocol,'https:');assert.equal(link.target,'_blank');assert.ok(link.relList.contains('noopener'));assert.ok(link.relList.contains('noreferrer'));assert.ok(link.textContent.trim());}
    assert.equal(h.api.element.querySelector('[disabled],a[href="#"],img,iframe,form'),null);assert.equal(h.api.element.querySelector('[data-settings-share-url]').value,STUDIO_SETTINGS_LINKS_V26.site);
  }finally{h.close();}
});

check('copy link runs only on its native button and announces clipboard success',async()=>{
  const h=fixture(),copied=[];Object.defineProperty(h.dom.window.navigator,'clipboard',{value:{writeText:async text=>{copied.push(text);}},configurable:true});
  try{h.api.open({tab:'support'});assert.deepEqual(copied,[]);h.api.element.querySelector('[data-settings-copy-link]').click();await flush();assert.deepEqual(copied,[STUDIO_SETTINGS_LINKS_V26.site]);assert.equal(h.api.element.querySelector('[role=status]').textContent,'Ссылка скопирована.');assert.equal(h.api.element.querySelector('[role=status]').getAttribute('aria-live'),'polite');}finally{h.close();}
});

check('clipboard unavailable or rejected preserves a real selectable link instead of a dead share action',async()=>{
  for(const rejected of [false,true]){const h=fixture();if(rejected)Object.defineProperty(h.dom.window.navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Permission denied');}},configurable:true});
    try{h.api.open({tab:'support'});h.api.element.querySelector('[data-settings-copy-link]').click();await flush();const input=h.api.element.querySelector('[data-settings-share-url]');assert.equal(h.document.activeElement,input);assert.equal(input.readOnly,true);assert.equal(input.value,STUDIO_SETTINGS_LINKS_V26.site);assert.match(h.api.element.querySelector('[role=status]').textContent,/Ссылка выделена/);assert.equal(h.api.isOpen,true);}finally{h.close();}
  }
});

check('late clipboard completion cannot mutate a new dialog or steal focus from another selected tab',async()=>{
  for(const outcome of ['closed','other-tab']){
    const h=fixture();let reject;Object.defineProperty(h.dom.window.navigator,'clipboard',{value:{writeText:()=>new Promise((resolve,failure)=>{reject=failure;})},configurable:true});
    try{h.api.open({tab:'support'});const previous=h.api.element;previous.querySelector('[data-settings-copy-link]').click();if(outcome==='closed'){h.api.close();h.api.open({tab:'developer'});}else h.api.element.querySelector('[data-settings-tab="developer"]').click();reject(new Error('late denied'));await flush();assertTab(h,'developer');if(outcome==='closed')assert.equal(h.api.element.querySelector('[role=status]').textContent,'');else assert.match(h.api.element.querySelector('[role=status]').textContent,/недоступно/);}finally{h.close();}
  }
});

check('dispose is idempotent and detached controls cannot call the controller or reopen the dialog',()=>{
  const h=fixture();try{h.api.open();const detached=h.api.element.querySelector('[data-settings-action="models"]');h.api.dispose();h.api.dispose();assert.equal(h.api.open(),false);detached.click();assert.equal(h.events.filter(item=>item.type==='action').length,0);assert.equal(h.events.length,1);h.document.querySelector('#outside').focus();assert.equal(h.document.activeElement.id,'outside');assert.equal(h.key('Tab').defaultPrevented,false);}finally{h.close();}
});

check('authored stylesheet parses and closed dialogs leave the host tree and inert attributes unchanged',()=>{
  const h=fixture();try{const before=h.document.body.innerHTML;assert.ok(h.document.styleSheets[0].cssRules.length>30);assert.deepEqual(h.errors,[]);h.api.open();h.api.element.querySelector('footer button').click();assert.equal(h.document.body.innerHTML,before);}finally{h.close();}
});

after(()=>{
  const staleSources=files.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);
  writeFileSync('assets/validation/studio-settings-v26.json',JSON.stringify({revision:26,suite:'studio-settings',passed:checks.filter(item=>item.passed).length,failed:checks.filter(item=>!item.passed).length,checks,sourceSha256,staleSources,scope:{actualDomTabKeyboardClickFocusLifecycle:true,clipboardBoundaryControlled:true,controllerActionsForwarded:true,noProductStateAccess:true,realBrowser320AndWideLayout:false,physicalTouch:false,accountAuthentication:false,donationIntegration:false,sourceProvenance:'Author facts supplied by the owner profile and controller; only confirmed project/profile URLs. Root owns header/menu integration and browser verification.'}},null,2)+'\n');
});
