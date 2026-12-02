import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeProgramV14,generateProgramCodeV14,stepProgramV14,resetProgramV14} from '../src/program-runtime-v14.js';
import {programLearningSourceV19} from '../src/program-learning-v19.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17,resetSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {installManipulatorInputsV20} from '../src/manipulator-inputs-v20.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';

const files=['src/robot-presets-v14.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/program-editor-v14.js','src/program-ui-v23.css','src/program-learning-v19.js','src/program-runtime-v14.js','src/program-code-reference-v17.js','src/program-text-editor-v18.js','src/program-ui-state-v17.js','src/program-source-runtime-v17.js','src/program-source-compiler-v17.js','src/program-source-bridge-v17.js','src/manipulator-inputs-v20.js','qa/program-ui-v23.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[],metrics={shortAndLongRuntimeRuns:0,keyMappingRuntimeRuns:0};
const check=(name,fn)=>test(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
let sequence=0;
const value=n=>({type:'asa_number',fields:{VALUE:n}});
const node=(type,inputs={},fields={},body=[],elseBody=[])=>({id:'v23-'+(++sequence),type,inputs,fields,body,elseBody});
const print=n=>node('asa_serial_print',{TEXT:value(n)});
const wait=seconds=>node('asa_wait',{TIME:value(seconds)},{UNIT:'SECONDS'});
const motors=(speed=37)=>node('robot_motors',{SPEED:value(speed)},{DIRECTION:'FORWARD'});
const stop=()=>node('robot_stop');
function model(mode='blocks',workspace={version:1,setup:[],loop:[]},kit='user'){
 const robot=robotPresetConfig(kit),program=normalizeProgramV14({mode,control:'simple',workspace,textStartMode:'blank'});
 if(mode!=='blocks')program.codeDrafts[programCodeKeyV17(program,robot)]={text:generateProgramCodeV14(program,robot,mode,{runtimeOnly:true}),generatedFrom:''};
 return {robot,program,circuit:{},sim:{running:false,paused:false,time:0,distance:.42,lineAnalog:[512,512],lineSignals:[false,false],lineReflectance:[.5,.5],motorTelemetry:{left:{angleDeg:0,revolutions:0,powerW:0},right:{angleDeg:0,revolutions:0,powerW:0}}}};
}
function harness({mode='blocks',workspace,kit='user',width=900,height=600,css=false}={}){
 const dom=new JSDOM('<div id="field"><canvas></canvas></div><main id="editor"></main><button id="outside">Снаружи</button>',{pretendToBeVisual:true,virtualConsole:new VirtualConsole()}),container=dom.window.document.querySelector('#editor'),state=model(mode,workspace,kit);
 Object.defineProperties(container,{clientWidth:{get:()=>width},clientHeight:{get:()=>height}});
 container.getBoundingClientRect=()=>({left:100,top:80,width,height,right:100+width,bottom:80+height});
 if(css){const style=dom.window.document.createElement('style');style.textContent=readFileSync(new URL('../src/program-ui-v23.css',import.meta.url),'utf8').replace(/@container[\s\S]*$/,'');dom.window.document.head.append(style);}
 const editor=createProgramV14(container,{state,mountScratch:false,onChange:patch=>{state.program=normalizeProgramV14({...state.program,...patch.program});}});
 const input=installManipulatorInputsV20({target:dom.window.document.querySelector('#field'),getState:()=>state,toField:(x,y)=>({x:x/100,z:y/100})});
 return {dom,container,state,editor,input,$:selector=>container.querySelector(selector),click(selector){container.querySelector(selector).click();},refresh(){editor.setState(state);},resize(nextWidth,nextHeight){width=nextWidth;height=nextHeight;},key(element,key){element.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));},advance(count=1){let result;for(let i=0;i<count;i++){result=state.program.mode==='blocks'?stepProgramV14(state,.01):stepSourceProgramV17(state,.01);state.sim.time+=.01;assert.equal(result.error,null,result.error);}editor.setState(state);return result;},close(){input.dispose();editor.dispose();dom.window.close();}};
}

check('example descriptions float outside the menu flow and remain near pointer inside a narrow editor',()=>{
 const h=harness({width:320,height:280,css:true});try{
  const before=JSON.stringify(h.state.program);h.click('[data-action="examples"]');const target=h.$('[data-example="line-stop"]'),detail=h.$('.ps-example-description');
  target.dispatchEvent(new h.dom.window.MouseEvent('pointerover',{clientX:405,clientY:340,bubbles:true}));
  assert.equal(detail.parentElement,h.container);assert.equal(h.dom.window.getComputedStyle(detail).position,'absolute');assert.equal(detail.hidden,false);assert.match(detail.textContent,/Финиш не останавливает/);
  assert.ok(parseFloat(detail.style.left)>=8);assert.ok(parseFloat(detail.style.left)+parseFloat(detail.style.width)<=312);assert.ok(parseFloat(detail.style.top)>=8);assert.ok(parseFloat(detail.style.top)+100<=272);
  const prior=detail.style.top;target.dispatchEvent(new h.dom.window.MouseEvent('pointermove',{clientX:180,clientY:120,bubbles:true}));assert.notEqual(detail.style.top,prior);
  target.dispatchEvent(new h.dom.window.MouseEvent('pointerout',{bubbles:true,relatedTarget:h.$('.ps-toolbar')}));assert.equal(detail.hidden,true);assert.equal(JSON.stringify(h.state.program),before);
 }finally{h.close();}
});

check('example tooltip supports keyboard focus, scroll dismissal and Escape focus return',()=>{
 const h=harness();try{
  h.click('[data-action="examples"]');const firstFolder=h.$('[data-example-folder]'),detail=h.$('.ps-example-description');assert.equal(firstFolder.open,false);assert.equal(detail.hidden,true);assert.equal(h.dom.window.document.activeElement,firstFolder.querySelector('summary'));
  firstFolder.open=true;const secondFolder=firstFolder.querySelector('[data-example-folder]');secondFolder.open=true;h.key(secondFolder.querySelector('summary'),'ArrowDown');
  const choices=[...secondFolder.querySelectorAll('[data-example]')];assert.equal(h.dom.window.document.activeElement,choices[0]);assert.equal(detail.hidden,false);
  h.key(choices[0],'ArrowDown');assert.equal(detail.textContent,choices[1].dataset.description);assert.equal(detail.hidden,false);
  h.$('.ps-example-list').dispatchEvent(new h.dom.window.Event('scroll'));assert.equal(detail.hidden,true);choices[0].focus();assert.equal(detail.hidden,false);
  h.key(choices[0],'Escape');assert.equal(detail.hidden,true);assert.equal(h.$('.ps-examples').hidden,true);assert.equal(h.dom.window.document.activeElement,h.$('[data-action="examples"]'));
 }finally{h.close();}
});

check('resizing example tooltip from an 80 px editor to 150 px measures its expanded height before placement',()=>{
 const prior={own:Object.hasOwn(globalThis,'ResizeObserver'),value:globalThis.ResizeObserver};let resizeCallback,h;
 globalThis.ResizeObserver=class{constructor(callback){resizeCallback=callback;}observe(){}disconnect(){}};
 try{
  h=harness({width:320,height:80});h.click('[data-action="examples"]');const target=h.$('[data-example="line-stop"]'),detail=h.$('.ps-example-description');
  Object.defineProperty(detail,'offsetHeight',{get:()=>Math.min(100,parseFloat(detail.style.maxHeight)||100)});
  target.dispatchEvent(new h.dom.window.MouseEvent('pointerover',{clientX:120,clientY:120,bubbles:true}));
  assert.equal(detail.offsetHeight,64);assert.ok(parseFloat(detail.style.top)+detail.offsetHeight<=72);
  h.resize(320,150);resizeCallback();assert.equal(detail.offsetHeight,100);assert.equal(detail.style.maxHeight,'134px');assert.ok(parseFloat(detail.style.top)+detail.offsetHeight<=142,'expanded tooltip remains inside the new editor bounds');
  h.resize(320,80);resizeCallback();assert.equal(detail.offsetHeight,64);assert.ok(parseFloat(detail.style.top)+detail.offsetHeight<=72);
 }finally{h?.close();if(prior.own)globalThis.ResizeObserver=prior.value;else delete globalThis.ResizeObserver;}
});

check('learning pane shows highlighted numbered code, preserves draft ownership and keeps its gutter aligned',()=>{
 const workspace={version:1,setup:[motors(25),wait(.1),stop()],loop:[]},h=harness({workspace});try{
  const key=programCodeKeyV17(h.state.program,h.state.robot,'python');h.state.program.codeDrafts[key]={text:'owner draft',generatedFrom:''};h.refresh();const original=structuredClone(h.state.program.codeDrafts);
  h.click('.ps-block-tools [data-action="learning"]');const code=h.$('.ps-learning-code'),gutter=h.$('.ps-learning-lines'),expected=programLearningSourceV19(h.state.program,h.state.robot,'python');
  assert.equal(code.textContent,expected);assert.ok(code.querySelector('.ps-token-keyword'));assert.equal(gutter.textContent,expected.split('\n').map((_,i)=>i+1).join('\n'));assert.equal(h.$('.ps-learning-count').textContent,expected.split('\n').length+' стр.');assert.equal(h.$('.ps-learning>p'),null);
  const viewport=h.$('.ps-learning-source');assert.equal(code.parentElement,viewport);assert.equal(gutter.parentElement,viewport);viewport.scrollTop=130;viewport.dispatchEvent(new h.dom.window.Event('scroll'));assert.equal(code.scrollTop,0);assert.equal(gutter.scrollTop,0,'line numbers share the same scroll viewport as their code');
  const language=h.$('[data-learning-language]');language.value='cpp';language.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(code.textContent,programLearningSourceV19(h.state.program,h.state.robot,'cpp'));assert.deepEqual(h.state.program.codeDrafts,original);
 }finally{h.close();}
});

check('long generated source and its line numbers share one scroll range even with horizontal overflow',()=>{
 const text='Длинная строка значений для проверки общего окна прокрутки. '.repeat(4),workspace={version:1,setup:Array.from({length:50},()=>node('asa_serial_print',{TEXT:{type:'asa_text',fields:{VALUE:text}}})),loop:[]},h=harness({workspace,width:320,height:200,css:true});try{
  h.click('.ps-block-tools [data-action="learning"]');const code=h.$('.ps-learning-code'),gutter=h.$('.ps-learning-lines'),viewport=h.$('.ps-learning-source'),style=element=>h.dom.window.getComputedStyle(element);
  const lines=code.textContent.split('\n');assert.ok(lines.length>50);assert.ok(lines.some(line=>line.length>150));assert.equal(gutter.textContent.split('\n').at(-1),String(lines.length));
  assert.equal(style(viewport).overflow,'auto');assert.equal(style(code).overflow,'visible');assert.equal(style(gutter).overflow,'visible');assert.equal(style(gutter).position,'sticky');assert.equal(style(gutter).left,'0px');assert.equal(style(code).lineHeight,style(gutter).lineHeight);assert.equal(style(code).paddingTop,style(gutter).paddingTop);
  viewport.scrollLeft=180;viewport.scrollTop=900;viewport.dispatchEvent(new h.dom.window.Event('scroll'));assert.equal(code.scrollTop,gutter.scrollTop);assert.equal(code.scrollTop,0);assert.equal(gutter.textContent.split('\n').length,lines.length);
 }finally{h.close();}
});

check('help is a bounded dialog and closes without changing program or source',()=>{
 const h=harness({mode:'python',css:true});try{
  const before=JSON.stringify(h.state.program);h.click('[data-action="help"]');const help=h.$('.ps-help');assert.equal(help.hidden,false);assert.equal(help.getAttribute('role'),'dialog');assert.equal(h.dom.window.getComputedStyle(help).position,'absolute');assert.equal(h.dom.window.getComputedStyle(help).overflow,'hidden');assert.ok(h.$('.ps-help-content'));assert.equal(h.container.querySelectorAll('.ps-help-grid>section').length,4);assert.match(help.textContent,/setup\(\)/);assert.match(help.textContent,/print\(value\)/);
  h.key(h.$('[data-action="help-close"]'),'Escape');assert.equal(help.hidden,true);assert.equal(h.dom.window.document.activeElement,h.$('[data-action="help"]'));assert.equal(JSON.stringify(h.state.program),before);
 }finally{h.close();}
});

check('help reflects installed sensors, control mode and active text language',()=>{
 const h=harness({mode:'cpp'});try{
  h.click('[data-action="help"]');assert.match(h.$('.ps-help').textContent,/sensors\.distanceCm/);assert.match(h.$('.ps-help').textContent,/Serial\.println/);assert.match(h.$('.ps-help').textContent,/input\.keyPressed/);
  h.state.robot.parts.sensor=null;h.state.robot.parts.lineSensor=null;h.state.robot.inputs={keyboard:false,pointer:false};h.refresh();assert.doesNotMatch(h.$('.ps-help').textContent,/sensors\.distanceCm|sensors\.reflection|input\.keyPressed/);
  const select=h.$('[data-representation]');select.value='arduino:python';select.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));assert.equal(h.$('.ps-help').hidden,false);assert.match(h.$('.ps-help').textContent,/Arduino/);assert.match(h.$('.ps-help').textContent,/pinMode/);assert.doesNotMatch(h.$('.ps-help').textContent,/motors\.set/);
 }finally{h.close();}
});

check('Arduino help includes installed line inputs plus PWM and direction commands in C++ and Python',()=>{
 for(const mode of ['cpp','python'])for(const kit of ['user','round']){
  const h=harness({mode,kit});try{
   h.state.robot.parts.sensor=null;h.refresh();const representation=h.$('[data-representation]');representation.value='arduino:'+mode;representation.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));h.click('[data-action="help"]');
   const sections=()=>[...h.container.querySelectorAll('.ps-help-grid>section')],movement=sections()[1],sensors=sections()[2];
   for(const command of ['pinMode','digitalWrite','analogWrite'])assert.ok([...movement.querySelectorAll('code')].some(code=>code.textContent.startsWith(command+'(')),mode+' '+kit+' '+command);
   assert.doesNotMatch(movement.textContent,/servoRead|servoWrite|digitalRead/);assert.match(movement.textContent,/ШИМ.*D5.*D6/);assert.match(movement.textContent,/Направление.*D4\/D7.*D8\/D12/);
   assert.match(sensors.textContent,/analogRead\(pin\)/);assert.match(sensors.textContent,/digitalRead\(pin\)/);assert.doesNotMatch(sensors.textContent,/нет доступных датчиков/);
   h.state.robot.parts.lineSensor=null;h.refresh();assert.doesNotMatch(sections()[2].textContent,/analogRead|digitalRead/);assert.match(sections()[2].textContent,/нет доступных датчиков/);assert.match(sections()[1].textContent,/analogWrite/);
  }finally{h.close();}
 }
});

check('help opens the command reference explicitly and leaves the source draft intact',()=>{
 const h=harness({mode:'python'});try{
  const area=h.$('.ps-code');area.value='def setup():\n    print(123)\n';area.dispatchEvent(new h.dom.window.Event('input',{bubbles:true}));h.click('[data-action="help"]');h.click('[data-action="help-reference"]');assert.equal(h.$('.ps-help').hidden,true);assert.equal(h.$('.ps-reference').hidden,false);assert.equal(h.dom.window.document.activeElement,h.$('.ps-reference-search input'));assert.equal(h.editor.getCode(),'def setup():\n    print(123)\n');
 }finally{h.close();}
});

check('an empty monitor is hidden by default and opens as a named overlay on demand',()=>{
 const h=harness({css:true});try{
  assert.equal(h.$('.ps-monitor').hidden,true);assert.equal(h.$('.ps-serial').hidden,true);assert.equal(h.$('.ps-footer').hidden,true);h.click('[data-action="serial"]');assert.equal(h.$('.ps-monitor').hidden,false);assert.match(h.$('.ps-monitor-title').textContent,/Монитор порта/);assert.equal(h.dom.window.getComputedStyle(h.$('.ps-monitor')).position,'absolute');assert.equal(h.$('.ps-monitor-empty').hidden,false);assert.equal(h.$('.ps-serial').textContent,'');h.click('[data-action="serial-close"]');assert.equal(h.$('.ps-monitor').hidden,true);
 }finally{h.close();}
});

check('real output opens the monitor, respects manual close, and reopens on a new execution without clearing runtime history',()=>{
 for(const mode of ['blocks','cpp','python']){
  const h=harness({mode,workspace:{version:1,setup:[print(23)],loop:[print(42),wait(.05)]}});try{
   h.state.sim.running=true;if(mode!=='blocks'){const compiled=prepareSourceProgramV17(h.state);assert.equal(compiled.ok,true,compiled.error);}h.advance(2);assert.equal(h.$('.ps-monitor').hidden,false);assert.equal(h.$('.ps-serial').textContent,h.state.sim.programRuntime.serial.join('\n'));assert.match(h.$('.ps-serial').textContent,/23/);assert.equal(h.$('.ps-monitor-empty').hidden,true);
   const preserved=[...h.state.sim.programRuntime.serial];h.click('[data-action="serial-close"]');assert.deepEqual(h.state.sim.programRuntime.serial,preserved);h.advance(20);assert.equal(h.$('.ps-monitor').hidden,true);h.click('[data-action="serial"]');assert.equal(h.$('.ps-serial').textContent,h.state.sim.programRuntime.serial.join('\n'));
   h.key(h.$('.ps-serial'),'Escape');assert.equal(h.$('.ps-monitor').hidden,true);h.state.sim.running=false;h.refresh();resetProgramV14(h.state);resetSourceProgramV17(h.state);h.state.sim.time=0;h.state.sim.running=true;h.advance(2);assert.equal(h.$('.ps-monitor').hidden,false);
  }finally{h.close();}
 }
});

check('short and near-limit long visible programs execute for both kits in blocks, C++ and Python',()=>{
 const short={version:1,setup:[motors(25),wait(.03),stop(),print(9999)],loop:[]};
 const long={version:1,setup:[motors(25),...Array.from({length:60},(_,i)=>[print(i),wait(.01)]).flat(),stop(),print(9999)],loop:[]};
 for(const kit of ['user','round'])for(const mode of ['blocks','cpp','python'])for(const workspace of [short,long]){
  const h=harness({mode,workspace,kit});try{
   if(mode==='blocks'){h.click('.ps-block-tools [data-action="learning"]');assert.equal(h.$('.ps-learning-code').textContent,programLearningSourceV19(h.state.program,h.state.robot,'python'));}
   else{const visible=h.$('.ps-code').value,prepared=prepareSourceProgramV17(h.state);assert.equal(prepared.ok,true,prepared.error);assert.equal(prepared.source,visible);}
   h.state.sim.running=true;let drive,sawMotion=false;for(let i=0;i<900;i++){drive=h.advance();sawMotion ||= drive.left>0;if(h.state.sim.programRuntime.serial.at(-1)==='9999')break;}
   assert.equal(sawMotion,true);assert.equal(drive.left,0);assert.equal(drive.right,0);assert.equal(h.state.sim.programRuntime.serial.at(-1),'9999');assert.equal(h.$('.ps-serial').textContent,h.state.sim.programRuntime.serial.join('\n'));
   if(workspace===long){assert.equal(h.state.sim.programRuntime.serial.length,40);assert.equal(h.state.sim.programRuntime.serial[0],'21');}
   metrics.shortAndLongRuntimeRuns++;
  }finally{h.close();}
 }
});

check('the program assigns arbitrary keyboard inputs to motors across both kits and all representations',()=>{
 for(const kit of ['user','round'])for(const mode of ['blocks','cpp','python'])for(const assigned of ['KeyA','KeyD']){
  const workspace={version:1,setup:[],loop:[node('asa_if_else',{CONDITION:{type:'robot_key_pressed',fields:{KEY:assigned}}},{},[motors(37)],[stop()]),wait(.01)]},h=harness({mode,workspace,kit});try{
   h.state.sim.running=true;if(mode!=='blocks'){const compiled=prepareSourceProgramV17(h.state);assert.equal(compiled.ok,true,compiled.error);}h.input.pressKey('ArrowUp');let drive=h.advance(4);assert.equal(drive.left,0);assert.equal(drive.right,0);h.input.releaseKey('ArrowUp');
   h.input.pressKey(assigned);drive=h.advance(5);assert.equal(drive.left,.37);assert.equal(drive.right,.37);h.input.releaseKey(assigned);drive=h.advance(5);assert.equal(drive.left,0);assert.equal(drive.right,0);metrics.keyMappingRuntimeRuns++;
  }finally{h.close();}
 }
});

check('unchanged telemetry does not rebuild the new idle chrome and disposal removes floating controls',()=>{
 const h=harness({mode:'python'});try{
  const observer=new h.dom.window.MutationObserver(()=>{});observer.observe(h.container,{subtree:true,attributes:true,childList:true,characterData:true});for(let i=0;i<200;i++){h.state.sim.time+=.01;h.refresh();}assert.equal(observer.takeRecords().length,0);observer.disconnect();h.click('[data-action="help"]');h.editor.dispose();assert.doesNotThrow(()=>h.editor.dispose());assert.equal(h.container.childElementCount,0);assert.doesNotThrow(()=>h.dom.window.document.querySelector('#outside').dispatchEvent(new h.dom.window.Event('pointerdown',{bubbles:true})));
 }finally{h.input.dispose();h.dom.window.close();}
});

after(()=>{
 const changed=files.filter(file=>sha(file)!==sourceSha256[file]);
 writeFileSync(new URL('../assets/validation/program-ui-v23.json',import.meta.url),JSON.stringify({revision:23,suite:'program-ui-v23',passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,metrics,sourceSha256,sourceChangedDuringRun:changed,scope:'Real editor DOM events, actual block/text runtimes, visible source authority and program-defined key mappings; pixel layout and actual pointer painting are separately checked in the browser. No physical robot/device claims.'},null,2)+'\n');
 assert.deepEqual(changed,[],'Sources changed during focused verification');
});
