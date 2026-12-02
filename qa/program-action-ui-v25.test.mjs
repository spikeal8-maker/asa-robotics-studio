import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeProgramV14,templateProgramV19} from '../src/program-runtime-v14.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {PROGRAM_EXAMPLES_V21} from '../src/program-examples-v21.js';

const checks=[],files=['src/program-editor-v14.js','src/program-example-details-v25.js','src/program-examples-v21.js','src/program-source-actions-v25.js','src/program-example-library-v24.css','qa/program-action-ui-v25.test.mjs'];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function harness({mode='python',control='simple',onLoadExample,onProgramTransition}={}){
 const dom=new JSDOM('<div id="editor"></div>',{pretendToBeVisual:true}),container=dom.window.document.querySelector('#editor'),state={robot:robotPresetConfig('user'),field:{width:5,depth:5,start:{x:1,z:2}},objects:[{id:'owner-object'}],circuit:{powered:false},sim:{running:true,time:7.25},program:normalizeProgramV14({mode,control,textStartMode:'blank',workspace:templateProgramV19('straight',control,{speed:17}),workspaces:{arduino:templateProgramV19('straight','arduino',{speed:63})},codeDrafts:{'mobile:simple:python':{text:'# owner python\n',generatedFrom:'owner'},'mobile:simple:cpp':{text:'// owner cpp\n',generatedFrom:'owner'},'mobile:arduino:python':{text:'# owner arduino\n',generatedFrom:'owner'}}})},patches=[];
 const editor=createProgramV14(container,{state,mountScratch:false,onLoadExample,onProgramTransition,onChange:patch=>{patches.push(structuredClone(patch));state.program=normalizeProgramV14({...state.program,...patch.program});return true;}});
 const $=selector=>container.querySelector(selector);return{dom,container,state,editor,patches,$,async open(id){$('[data-action="examples"]').click();$('[data-example-expand="all"]').click();$('[data-example="'+id+'"]').click();await tick();},async click(action){$('[data-example-action="'+action+'"]').click();await tick();},close(){editor.dispose();dom.window.close();}};
}
check('all 61 existing example IDs remain reachable and opening their menu or description changes no project state',async()=>{
 const h=harness();try{
  const before=structuredClone(h.state);await h.open('encoder-one-turn');
  assert.deepEqual([...h.container.querySelectorAll('[data-example]')].map(button=>button.dataset.example).sort(),PROGRAM_EXAMPLES_V21.map(item=>item.id).sort());
  assert.equal(h.$('.ps-example-details').hidden,false);assert.match(h.$('.ps-example-details').textContent,/Условие остановки/);assert.match(h.$('.ps-example-task-scope').textContent,/Python/);assert.match(h.$('.ps-example-details').textContent,/одного оборота/);assert.deepEqual(h.state,before);assert.equal(h.patches.length,0);
 }finally{h.close();}
});
for(const mode of ['python','cpp'])check('real Open program button changes only the active '+mode+' source',async()=>{
 const h=harness({mode});try{
  const before=structuredClone(h.state);await h.open('encoder-one-turn');await h.click('program');
  assert.equal(h.patches.length,1);assert.deepEqual(Object.keys(h.patches[0].program),['codeDrafts']);assert.notEqual(h.state.program.codeDrafts['mobile:simple:'+mode].text,before.program.codeDrafts['mobile:simple:'+mode].text);
  assert.deepEqual(h.state.program.workspace,before.program.workspace);assert.deepEqual(h.state.program.workspaces,before.program.workspaces);for(const [key,draft]of Object.entries(before.program.codeDrafts))if(key!=='mobile:simple:'+mode)assert.deepEqual(h.state.program.codeDrafts[key],draft);
  for(const key of ['field','robot','objects','circuit','sim'])assert.deepEqual(h.state[key],before[key]);
 }finally{h.close();}
});
check('real Blocks action preserves all independent text drafts and the other control graph',async()=>{
 const h=harness({mode:'blocks'});try{const before=structuredClone(h.state.program);await h.open('encoder-one-turn');await h.click('program');assert.notDeepEqual(h.state.program.workspace,before.workspace);assert.deepEqual(h.state.program.codeDrafts,before.codeDrafts);assert.deepEqual(h.state.program.workspaces.arduino,before.workspaces.arduino);}finally{h.close();}
});
check('incompatible example explains the required family and does not silently change the robot or mode',async()=>{
 const h=harness();try{const before=structuredClone(h.state);await h.open('arm-grip');assert.equal(h.$('[data-example-action="program"]').disabled,true);assert.match(h.$('.ps-example-incompatible').textContent,/манипулятор/);assert.match(h.$('.ps-example-task-scope').textContent,/Угловой · кубики/);await h.click('program');assert.deepEqual(h.state,before);assert.equal(h.patches.length,0);}finally{h.close();}
});
check('only the explicit full task button delegates preparation and a cancelled full task keeps the description',async()=>{
 const calls=[],h=harness({onLoadExample:(id,options)=>{calls.push({id,options});return false;}});try{
  const before=structuredClone(h.state);await h.open('v24-forward-time');assert.equal(calls.length,0);await h.click('lesson');assert.deepEqual(calls,[{id:'v24-forward-time',options:{mode:'python',control:'simple',intent:'lesson'}}]);assert.deepEqual(h.state,before);assert.equal(h.$('.ps-example-details').hidden,false);
 }finally{h.close();}
});
check('opening a program waits for the host transition decision and keeps all data on cancellation',async()=>{
 let transition;const h=harness({onProgramTransition:(details,apply)=>{transition={details,apply};return false;}});try{
  const before=structuredClone(h.state);await h.open('encoder-one-turn');await h.click('program');assert.deepEqual(h.state,before);assert.equal(h.patches.length,0);assert.equal(transition.details.kind,'replace');assert.equal(transition.details.mode,'python');assert.equal(transition.apply(),true);assert.equal(h.patches.length,1);
 }finally{h.close();}
});
check('an open description refreshes compatibility and stopping rules after the visible representation selector changes',async()=>{
 const h=harness();try{
  await h.open('led-blink');assert.equal(h.$('[data-example-action="program"]').disabled,true);
  const selector=h.$('[data-representation]');selector.value='arduino:cpp';selector.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));await tick();
  assert.equal(h.state.program.control,'arduino');assert.equal(h.$('.ps-example-details').hidden,false);assert.equal(h.$('[data-example-action="program"]').disabled,false);assert.equal(h.$('.ps-example-incompatible'),null);
  await h.open('square');const arduinoStop=h.$('.ps-example-details').textContent;selector.value='simple:python';selector.dispatchEvent(new h.dom.window.Event('change',{bubbles:true}));await tick();assert.notEqual(h.$('.ps-example-details').textContent,arduinoStop);assert.equal(h.$('.ps-example-details').hidden,false);
 }finally{h.close();}
});
for(const action of ['examples','code-settings','help'])check('opening '+action+' closes the description so controls never remain underneath it',async()=>{
 const h=harness();try{await h.open('encoder-one-turn');h.$('[data-action="'+action+'"]').click();await tick();assert.equal(h.$('.ps-example-details').hidden,true);assert.equal(h.$('[data-action="'+action+'"]').getAttribute('aria-expanded'),'true');}finally{h.close();}
});
check('full task completion tolerates replacement of the editor by the host',async()=>{
 let h;h=harness({onLoadExample:()=>{h.editor.dispose();return true;}});try{await h.open('v24-forward-time');await h.click('lesson');assert.equal(h.container.children.length,0);}finally{h.close();}
});
after(()=>writeFileSync('assets/validation/program-action-ui-v25.json',JSON.stringify({suite:'program-action-ui-v25',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,scope:'Real editor DOM click handlers and program normalization; final real-browser journeys remain separate.',sourceSha256:Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]))},null,2)+'\n'));
