import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {observationHeaderMarkupV23,updateObservationPanelsV23,createObservationPickerV23} from '../src/observation-panels-v23.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {resetMotorTelemetryV19,finalizeMotorTelemetryV19} from '../src/motor-telemetry-v19.js';
import {installManipulatorInputsV20,manipulatorInputSnapshotV20,clearManipulatorInputsV20,programKeyIndexV20} from '../src/manipulator-inputs-v20.js';

const files=['src/observation-panels-v23.js','src/observation-panels-v23.css','src/ui-kit.js','src/robot-presets-v14.js','src/motor-telemetry-v19.js','src/manipulator-inputs-v20.js','qa/preview-header-v26.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const sourceSha256=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[];
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});

check('each field preview owns five named camera choices and a separate robot-only start action',()=>{
  const dom=new JSDOM('<main>'+[0,1].map(index=>'<section data-preview-index="'+index+'">'+observationHeaderMarkupV23('field',index,{camera:index?'follow':'top'})+'</section>').join('')+'</main>');
  try{
    for(const [index,section] of [...dom.window.document.querySelectorAll('section')].entries()){
      const tools=section.querySelector('[role=group]'),buttons=[...tools.querySelectorAll('button')];
      assert.equal(buttons.length,6);assert.deepEqual(buttons.slice(0,5).map(button=>button.dataset.previewCamera),['top','perspective','robot','follow','first-person']);
      assert.ok(buttons.slice(0,5).every(button=>button.dataset.previewIndex===String(index)));
      assert.equal(buttons[5].dataset.previewHome,String(index));assert.match(buttons[5].title,/сохранить сдвинутые предметы/);
      assert.equal(buttons.filter(button=>button.getAttribute('aria-pressed')==='true').length,1);
      assert.equal(buttons.find(button=>button.getAttribute('aria-pressed')==='true').dataset.previewCamera,index?'follow':'top');
      for(const button of buttons){assert.equal(button.type,'button');assert.ok(button.getAttribute('aria-label'));assert.ok(button.title);assert.ok(button.querySelector('svg'));assert.equal(button.textContent.trim(),'');assert.equal(button.hasAttribute('data-action'),false);}
      assert.ok(section.querySelector('[data-preview-summary="field"]'));assert.ok(section.querySelector('[data-preview-picker]'));assert.ok(section.querySelector('[data-collapse-preview]'));
    }
  }finally{dom.window.close();}
});

check('native bubbling carries the originating preview index without installing duplicate global handlers',()=>{
  const dom=new JSDOM('<main>'+observationHeaderMarkupV23('field',7,{camera:'robot'})+'</main>'),events=[];
  try{
    const root=dom.window.document.querySelector('main');
    root.addEventListener('click',event=>{const camera=event.target.closest('[data-preview-camera]'),home=event.target.closest('[data-preview-home]');if(camera)events.push({action:camera.dataset.previewCamera,index:Number(camera.dataset.previewIndex)});else if(home)events.push({action:'home',index:Number(home.dataset.previewHome)});});
    for(const button of root.querySelectorAll('.observation-preview-tools-v26 button'))button.click();
    assert.deepEqual(events,[{action:'top',index:7},{action:'perspective',index:7},{action:'robot',index:7},{action:'follow',index:7},{action:'first-person',index:7},{action:'home',index:7}]);
  }finally{dom.window.close();}
});

check('default or unknown camera input selects top, and non-field panes do not get field controls',()=>{
  for(const options of [undefined,{camera:'unknown'}]){
    const dom=new JSDOM(observationHeaderMarkupV23('field',0,options));try{assert.equal(dom.window.document.querySelector('[aria-pressed=true]').dataset.previewCamera,'top');}finally{dom.window.close();}
  }
  for(const kind of ['robot','electronics','program','drawing']){
    const dom=new JSDOM(observationHeaderMarkupV23(kind,1));try{assert.equal(dom.window.document.querySelector('[data-preview-camera],[data-preview-home]'),null);assert.ok(dom.window.document.querySelector('[data-preview-summary="'+kind+'"]'));if(kind==='robot')assert.equal(dom.window.document.querySelector('.observation-model-label-v26').textContent,'Модель');}finally{dom.window.close();}
  }
});

check('changing telemetry retains focused value nodes and exposes individual labels without a combined tooltip',()=>{
  const dom=new JSDOM('<main>'+observationHeaderMarkupV23('robot',0)+'</main>',{pretendToBeVisual:true});
  try{
    const root=dom.window.document.querySelector('main'),robot=robotPresetConfig('user'),state={layout:{sensorDetailsExpanded:true},robot,circuit:{powered:true},sim:{wheelAngleL:0,wheelAngleR:0}};resetMotorTelemetryV19(robot,state.sim);
    updateObservationPanelsV23(root,state);const original=root.querySelector('[data-fact="left-turns"]');original.focus();
    state.sim.wheelAngleL=105.25*Math.PI*2;finalizeMotorTelemetryV19(robot,state.sim,.01);updateObservationPanelsV23(root,state);
    assert.equal(root.querySelector('[data-fact="left-turns"]'),original);assert.equal(dom.window.document.activeElement,original);assert.equal(original.textContent,'Л 105,25 об');assert.match(original.getAttribute('aria-label'),/105,25 об/);
    const summary=root.querySelector('[data-preview-summary]');assert.equal(summary.hasAttribute('title'),false);
    for(const node of summary.children){assert.ok(node.title);assert.ok(node.getAttribute('aria-label'));assert.equal(node.tabIndex,0);}
    delete state.robot.parts.sensor;updateObservationPanelsV23(root,state);assert.equal(root.querySelector('[data-fact="distance"]'),null);assert.equal(root.querySelector('[data-fact="left-turns"]'),original);
  }finally{dom.window.close();}
});

check('sensor values and program diagnostics remain text, including hostile strings',()=>{
  const dom=new JSDOM('<main>'+observationHeaderMarkupV23('program',0)+'</main>');
  try{
    const root=dom.window.document.querySelector('main'),error='<img src=x onerror=alert(1)>';
    updateObservationPanelsV23(root,{sim:{programRuntime:{error}},program:{mode:'python'}});
    assert.equal(root.querySelector('img'),null);assert.equal(root.querySelector('[data-fact="state"]').title,error);
  }finally{dom.window.close();}
});

check('robot HUD retains a keyboard-scrollable region and focused facts; pane bounds are a CSS contract, not JSDOM geometry',()=>{
  const css=readFileSync('src/observation-panels-v23.css','utf8'),dom=new JSDOM('<style>'+css+'</style><section class="preview-card">'+observationHeaderMarkupV23('robot',0)+'<div class="preview-host"><canvas></canvas></div></section>',{pretendToBeVisual:true});
  try{
    const root=dom.window.document.querySelector('section'),state={layout:{sensorDetailsExpanded:true},robot:robotPresetConfig('user'),circuit:{powered:true,sensorConnected:true},sim:{wheelAngleL:0,wheelAngleR:0,distance:.35,lineReflectance:[.1,.8]}};resetMotorTelemetryV19(state.robot,state.sim);updateObservationPanelsV23(root,state);
    const summary=root.querySelector('[data-preview-summary="robot"]'),nodes=[...summary.children],last=nodes.at(-1);
    assert.ok(nodes.length>=21,'all default robot readings remain present');assert.equal(summary.getAttribute('role'),'region');assert.equal(summary.tabIndex,0);assert.equal(summary.getAttribute('aria-label'),'Показатели: Робот');
    summary.focus();assert.equal(dom.window.document.activeElement,summary);for(const node of nodes){assert.equal(node.tabIndex,0);node.focus();assert.equal(dom.window.document.activeElement,node);}
    summary.scrollTop=120;state.sim.motorTelemetry.left.rpm=37;updateObservationPanelsV23(root,state);assert.equal(summary.scrollTop,120);assert.equal(dom.window.document.activeElement,last);assert.equal(summary.lastElementChild,last);assert.equal(root.querySelectorAll('canvas').length,1);
    // CSSOM parses the actual rules. JSDOM has no layout engine: these are
    // guard-configuration checks, while the 180px/247px geometry is root CUA QA.
    const rules=[...dom.window.document.styleSheets[0].cssRules].filter(rule=>rule.selectorText),rule=selector=>rules.find(item=>item.selectorText===selector)?.style;
    const pane=rule('.preview-card:not(.collapsed):has(>header[data-observation-kind=robot])');assert.equal(pane.getPropertyValue('container-type'),'size');assert.equal(pane.getPropertyValue('min-height'),'144px');
    const scroll=rule('.observation-header-v23[data-observation-kind=robot]>.observation-summary-v23');assert.equal(scroll.getPropertyValue('overflow-y'),'auto');assert.equal(scroll.getPropertyValue('min-height'),'0');
    const limit=rule('.preview-card:not(.collapsed)>header.observation-header-v23[data-observation-kind=robot]>.observation-summary-v23');assert.equal(limit.getPropertyValue('max-height'),'min(160px,max(18px,calc(100cqh - 124px)))');
    assert.equal(rule('.preview-card:not(.collapsed):has(>header[data-observation-kind=robot])>.preview-host').getPropertyValue('min-height'),'88px');
  }finally{dom.window.close();}
});

check('HUD navigation preserves native scrolling without sending arrow/space commands to robot inputs, and disposes with the picker',()=>{
  const dom=new JSDOM('<main>'+observationHeaderMarkupV23('robot',0)+'<canvas></canvas></main>',{pretendToBeVisual:true}),root=dom.window.document.querySelector('main'),target=root.querySelector('canvas'),state={robot:robotPresetConfig('user'),sim:{running:true}},picker=createObservationPickerV23(root),inputs=installManipulatorInputsV20({target,getState:()=>state,toField:()=>({x:0,z:0})});
  const key=(element,value,code=value)=>{const event=new dom.window.KeyboardEvent('keydown',{key:value,code,bubbles:true,cancelable:true});element.dispatchEvent(event);return event;};
  try{
    updateObservationPanelsV23(root,state);const hud=root.querySelector('[data-preview-summary="robot"]');
    for(const element of [hud,hud.firstElementChild])for(const value of ['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','PageDown','PageUp','Home','End',' ']){element.focus();assert.equal(key(element,value,value===' '?'Space':value).defaultPrevented,false,'native scrolling is not cancelled');assert.deepEqual(manipulatorInputSnapshotV20(state).keys,[]);}
    target.focus();key(target,'ArrowDown');assert.deepEqual(manipulatorInputSnapshotV20(state).keys,[programKeyIndexV20('ArrowDown')]);clearManipulatorInputsV20(state);
    picker.dispose();hud.focus();key(hud,'ArrowDown');assert.deepEqual(manipulatorInputSnapshotV20(state).keys,[programKeyIndexV20('ArrowDown')],'disposed handler no longer intercepts events');
  }finally{picker.dispose();inputs.dispose();clearManipulatorInputsV20(state);dom.window.close();}
});

after(()=>{
  const staleSources=files.filter(path=>sha(path)!==sourceSha256[path]);assert.deepEqual(staleSources,[]);
  writeFileSync('assets/validation/preview-header-v26.json',JSON.stringify({revision:26,suite:'preview-header',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256,staleSources,scope:'Native DOM contract, explicit camera ownership, icon accessibility and stable individually labelled telemetry nodes. HUD keyboard-region and parsed CSS size/overflow guards are checked; JSDOM does not verify rendered pane geometry or scroll range. Root owns actual camera handlers and real wide/narrow browser geometry; no physical touch or camera motion claim.'},null,2)+'\n');
});
