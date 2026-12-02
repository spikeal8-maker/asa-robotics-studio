import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createProgramV14} from '../src/program-editor-v14.js';
import {normalizeProgramV14} from '../src/program-runtime-v14.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';
import {prepareSourceProgramV17,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {courseResultsMarkupV21,updateCourseResultsV21} from '../src/course-results-v21.js';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {makeFieldObject} from '../src/field-catalog-v9.js';

const files=['src/robot-presets-v14.js','src/program-source-actions-v25.js','src/program-example-details-v25.js','src/program-editor-v14.js','src/program-examples-v21.js','src/program-example-library-v24.js','src/program-example-library-v24.css','src/lesson-campus-v24.js','src/program-lessons-v24.js','src/lesson-fields-v22.js','src/program-ui-state-v17.js','src/program-source-runtime-v17.js','src/course-results-v21.js','src/course-results-v21.css','src/studio-compact-v22.css','qa/program-menu-v22.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sources=Object.fromEntries(files.map(path=>[path,sha(path)])),checks=[];
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
function harness(mode='blocks'){
 const dom=new JSDOM('<main></main><button id="outside">Другая кнопка</button>',{pretendToBeVisual:true}),container=dom.window.document.querySelector('main');
 const state={robot:robotPresetConfig('user'),sim:{running:false,time:0},circuit:{},program:normalizeProgramV14({mode,control:'simple',textStartMode:'blank',workspace:{version:1,setup:[],loop:[]}})};
 const editor=createProgramV14(container,{state,mountScratch:false,onChange:patch=>{state.program=normalizeProgramV14({...state.program,...patch.program});}});
 return {dom,container,state,editor,close(){editor.dispose();dom.window.close();}};
}

check('example folders navigate only visible choices, explain focused examples and restore focus without replacing code',()=>{
 const h=harness(),{container,dom,state}=h;
 try{
  const button=container.querySelector('[data-action="examples"]'),before=JSON.stringify(state.program);
  assert.equal(button.getAttribute('aria-expanded'),'false');button.click();
  assert.equal(JSON.stringify(state.program),before);assert.equal(button.getAttribute('aria-expanded'),'true');
  const list=container.querySelector('.ps-example-list'),choices=[...list.querySelectorAll('[data-example]')],detail=container.querySelector('.ps-example-description');
  const folders=[...list.querySelectorAll('details')],roots=[...list.children].filter(element=>element.tagName==='DETAILS'),summaries=roots.map(folder=>folder.firstElementChild);
  const press=(target,key)=>target.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  assert.ok(choices.length>=12);assert.ok(roots.length>1);assert.ok(folders.every(folder=>!folder.open));
  assert.equal(dom.window.document.activeElement,summaries[0]);assert.equal(detail.hidden,true);
  press(summaries[0],'ArrowDown');assert.equal(dom.window.document.activeElement,summaries[1]);
  assert.equal(summaries[0].tabIndex,-1);assert.equal(summaries[1].tabIndex,0);
  press(summaries[1],'ArrowUp');assert.equal(dom.window.document.activeElement,summaries[0]);
  press(summaries[0],'End');assert.equal(dom.window.document.activeElement,summaries.at(-1));
  press(summaries.at(-1),'Home');assert.equal(dom.window.document.activeElement,summaries[0]);

  // Native disclosures expose the next level before an example becomes reachable.
  summaries[0].click();assert.equal(roots[0].open,true);
  const nested=roots[0].querySelector('details'),nestedSummary=nested.firstElementChild;
  press(summaries[0],'ArrowDown');assert.equal(dom.window.document.activeElement,nestedSummary);assert.equal(detail.hidden,true);
  nestedSummary.click();assert.equal(nested.open,true);
  const leafChoices=[...nested.querySelectorAll('[data-example]')];assert.ok(leafChoices.length>=2);
  press(nestedSummary,'ArrowDown');assert.equal(dom.window.document.activeElement,leafChoices[0]);
  assert.equal(detail.hidden,false);assert.ok(detail.textContent.length>20);assert.equal(detail.textContent,leafChoices[0].dataset.description);
  assert.equal(leafChoices[0].getAttribute('aria-describedby'),detail.id);
  press(leafChoices[0],'ArrowDown');assert.equal(dom.window.document.activeElement,leafChoices[1]);assert.equal(detail.textContent,leafChoices[1].dataset.description);
  press(leafChoices[1],'End');assert.equal(dom.window.document.activeElement,summaries.at(-1));assert.equal(detail.hidden,true);

  container.querySelector('[data-example-expand="all"]').click();assert.ok(folders.every(folder=>folder.open));
  leafChoices[0].focus();press(leafChoices[0],'End');assert.equal(dom.window.document.activeElement,choices.at(-1));
  assert.equal(detail.textContent,choices.at(-1).dataset.description);
  const collapse=container.querySelector('[data-example-expand="none"]');collapse.focus();collapse.click();
  assert.ok(folders.every(folder=>!folder.open));assert.equal(detail.hidden,true);assert.equal(JSON.stringify(state.program),before);
  press(collapse,'Escape');
  assert.equal(container.querySelector('.ps-examples').hidden,true);assert.equal(dom.window.document.activeElement,button);assert.equal(button.getAttribute('aria-expanded'),'false');
  assert.ok(!container.textContent.includes('Другие языки сохранят свои черновики'));
 }finally{h.close();}
});

check('hover descriptions and outside dismissal are scoped to the editor and removed on disposal',()=>{
 const h=harness(),{container,dom}=h;
 try{
  container.querySelector('[data-action="examples"]').click();container.querySelector('[data-example-expand="all"]').click();const choice=container.querySelector('[data-example="line-stop"]');assert.ok(choice);
  choice.dispatchEvent(new dom.window.Event('pointerover',{bubbles:true}));assert.match(container.querySelector('.ps-example-description').textContent,/Финиш не останавливает/);
  dom.window.document.querySelector('#outside').dispatchEvent(new dom.window.Event('pointerdown',{bubbles:true}));assert.equal(container.querySelector('.ps-examples').hidden,true);
  h.editor.dispose();assert.doesNotThrow(()=>dom.window.document.querySelector('#outside').dispatchEvent(new dom.window.Event('pointerdown',{bubbles:true})));
 }finally{dom.window.close();}
});

check('description is read-only and explicit program opening generates executable text without replacing Blocks or the other language',async()=>{
 for(const mode of ['cpp','python']){
  const h=harness(mode),{state,container,editor}=h;
  try{
   const other=programCodeKeyV17(state.program,state.robot,mode==='cpp'?'python':'cpp');state.program={...state.program,codeDrafts:{...state.program.codeDrafts,[other]:{text:'owner draft',generatedFrom:''}}};editor.setState(state);
   const before=JSON.stringify(state.program),blocks=structuredClone(state.program.workspace);
   assert.equal(editor.getCode(),'');container.querySelector('[data-action="examples"]').click();container.querySelector('[data-example-expand="all"]').click();container.querySelector('[data-example="drive-ramp"]').click();
   assert.equal(JSON.stringify(state.program),before);assert.equal(editor.getCode(),'');assert.equal(container.querySelector('.ps-example-details').hidden,false);
   container.querySelector('[data-example-action="program"]').click();await new Promise(resolve=>setTimeout(resolve,0));
   assert.equal(container.querySelector('.ps-example-details').hidden,true);assert.equal(state.program.codeDrafts[other].text,'owner draft');assert.ok(editor.getCode().length>50);assert.deepEqual(state.program.workspace,blocks);
   const prepared=prepareSourceProgramV17(state);assert.equal(prepared.ok,true,prepared.error);state.sim.running=true;const speeds=new Set();let command;
   for(let i=0;i<420;i++){command=stepSourceProgramV17(state,.01);state.sim.time+=.01;assert.equal(command.error,null);if(command.left>0)speeds.add(Math.round(command.left*100));}
   assert.ok(speeds.size>=4);assert.equal(command.left,0);assert.equal(command.right,0);
  }finally{h.close();}
 }
});

check('compact result exposes distinct stopped outcomes without idle prose or motor writes',()=>{
 const dom=new JSDOM(courseResultsMarkupV21()),container=dom.window.document.querySelector('[data-course-results]');
 const state={robot:{},field:{},objects:[makeFieldObject('zone-finish','finish',{x:0,z:0,inkEnabled:false})],sim:{running:false,time:0,left:.3,right:.4,course:{started:true,passed:[],finished:false,elapsed:0,moving:false}}};
 try{
  updateCourseResultsV21(container,state);assert.equal(container.querySelector('[data-course-outcome]').hidden,true);assert.ok(!container.textContent.includes('Ожидание запуска'));assert.equal(container.tabIndex,0);
  state.sim.course.finished=true;state.sim.course.elapsed=8.5;state.sim.running=true;state.sim.course.moving=true;
  updateCourseResultsV21(container,state);assert.equal(container.querySelector('[data-course-outcome]').textContent,'Движение');assert.match(container.getAttribute('aria-description'),/движение продолжается/);
  state.sim.running=false;state.sim.course.moving=false;state.sim.course.stop={source:'program',insideFinish:true,finishAccepted:true};
  updateCourseResultsV21(container,state);assert.equal(container.querySelector('[data-course-outcome]').textContent,'Стоп ✓');assert.match(container.title,/Программа остановила на финише/);assert.equal(container.dataset.tone,'success');
  state.sim.course.stop={source:'manual',insideFinish:false,finishAccepted:true};updateCourseResultsV21(container,state);assert.equal(container.querySelector('[data-course-outcome]').textContent,'Вручную');assert.match(container.title,/Ручная остановка вне финиша/);
  const node=container.firstElementChild;assert.equal(updateCourseResultsV21(container,state),false);assert.equal(container.firstElementChild,node);assert.deepEqual([state.sim.left,state.sim.right],[.3,.4]);
 }finally{dom.window.close();}
});

after(()=>{
 const changed=files.filter(path=>sha(path)!==sources[path]);
 writeFileSync(new URL('../assets/validation/program-menu-v22.json',import.meta.url),JSON.stringify({revision:22,suite:'program-menu-v22',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,sourceSha256:sources,sourceChangedDuringRun:changed,scope:'Real DOM menu keyboard/pointer behavior, draft preservation and executable text ramp; observable race-result compact presentation. Pixel geometry is checked separately in the browser.'},null,2)+'\n');
 assert.deepEqual(changed,[],'Sources changed during focused verification');
});
