import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {JSDOM,VirtualConsole} from 'jsdom';
import {
  studioObserverKindsV24,studioObserverVisibleV24,studioFieldDockCollapsedV24,
  fieldDockToggleMarkupV24,programPreviewToggleMarkupV24,syncStudioLayoutV24,
} from '../src/studio-layout-v24.js';

const sources=['src/studio-layout-v24.js','src/studio-layout-v24.css','src/main.js','qa/studio-layout-v24.test.mjs'];
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sources.map(path=>[path,sha(path)])),checks=[];
const test=(name,fn)=>nodeTest(name,()=>{try{fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});
const state=()=>({tab:'program',layout:{observerHidden:true,inspectorHidden:true,mobileFieldDockCollapsed:false,mobileProgramPreviewOpen:false,previews:{program:['robot','electronics'],field:['electronics','robot']}},program:{text:'print(123)'},objects:[{id:'authored',x:1,z:2}],sim:{running:true,time:9}});

function fixture(){
  const dom=new JSDOM('<div id="toolbar">'+programPreviewToggleMarkupV24()+'</div><main id="workspace" class="workspace program-layout hide-observer hide-inspector"><aside class="observation"><div class="observer-body"><section class="preview-card"><header><button data-collapse-preview aria-label="Свернуть окно"></button></header><div id="preview-0" class="preview-host"></div></section></div></aside><section class="main-panel"><textarea>print(123)</textarea></section><aside id="inspector"><div class="fu-sidebar"><div class="fu-preset-head"><button class="fu-field-selector">Полигон</button>'+fieldDockToggleMarkupV24()+'</div><nav class="fu-tabs"><button>Предметы</button></nav><div class="fu-card-grid"><button>Мяч</button></div></div></aside></main>',{pretendToBeVisual:true});
  return {dom,document:dom.window.document,workspace:dom.window.document.querySelector('#workspace'),dispose:()=>dom.window.close()};
}

function mainHarness(){
  const f=fixture(),s=state(),created=[],rendered=[],active=[],counts={saved:0,editorResize:0};
  const mainView={resize:()=>counts.editorResize++},views=[{api:mainView,mini:false,kind:'program',container:f.document.querySelector('.main-panel')}];
  const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  const extract=name=>{
    const start=source.indexOf('function '+name+'(');assert.ok(start>=0,'Production handler '+name);
    for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
      const candidate=source.slice(start,end);
      try{new vm.Script('('+candidate+')');return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}
    }
    throw Error('Cannot parse production '+name);
  };
  const context=vm.createContext({
    document:f.document,state:s,views,mainView,compactViewport:{matches:true},
    $:selector=>f.document.querySelector(selector),
    studioObserverKindsV24,studioObserverVisibleV24,studioFieldDockCollapsedV24,syncStudioLayoutV24,
    drawingPreviewKindsV21:current=>current.layout.previews[current.tab]||[],
    fieldUI:{setActive:value=>active.push(value),refreshHeader:()=>{
      const old=f.document.querySelector('.studio-field-dock-toggle');
      old.outerHTML=fieldDockToggleMarkupV24(s.layout.mobileFieldDockCollapsed);
    }},
    makeView:(host,kind,mini)=>{
      const canvas=f.document.createElement('canvas');host.appendChild(canvas);
      const record={host,kind,mini,canvas,setStateCount:0,active:[]};created.push(record);
      views.push({container:host,kind,mini,api:{setActive:value=>record.active.push(value),resize(){},setState:()=>record.setStateCount++}});
    },
    renderToolbar:()=>{rendered.push(s.tab);f.document.querySelector('#toolbar').innerHTML=programPreviewToggleMarkupV24(s.layout.mobileProgramPreviewOpen);},
    renderWorkspace:()=>{throw Error('Drawer must not reconstruct the program workspace');},
    markDirty:()=>counts.saved++,
  });
  vm.runInContext(['ensureObserverViews','syncViewVisibility','toggleProgramPreview','toggleFieldDock','togglePanels'].map(extract).join('\n'),context);
  f.document.addEventListener('click',event=>{
    const action=event.target.closest('[data-action]')?.dataset.action;
    if(action==='toggle-program-preview')vm.runInContext('toggleProgramPreview()',context);
    if(action==='toggle-field-dock')vm.runInContext('toggleFieldDock()',context);
  });
  return {...f,state:s,created,views,active,counts,context,run:code=>vm.runInContext(code,context)};
}

test('actual project history never changes native editor Undo or Redo availability',()=>{
 const f=fixture();try{
  const editor=f.document.createElement('section');editor.className='program-editor-v24';editor.innerHTML='<button data-action="undo">Редактор назад</button><button data-action="redo">Редактор вперёд</button>';f.workspace.append(editor);
  const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8'),handler=source.split('\n').find(line=>line.startsWith('function updateHistory(){'));assert.ok(handler);
  const context=vm.createContext({$:selector=>f.document.querySelector(selector),history:[{}],future:[]});vm.runInContext(handler+'\nupdateHistory();',context);
  assert.equal(editor.querySelector('[data-action="redo"]').disabled,false,'an available native redo must survive a project checkpoint');assert.equal(editor.querySelector('[data-action="undo"]').disabled,false);
  f.document.querySelector('#toolbar').innerHTML='<div class="history-actions"><button data-action="undo">Проект назад</button><button data-action="redo">Проект вперёд</button></div>';vm.runInContext('updateHistory()',context);
  assert.equal(f.document.querySelector('#toolbar [data-action="undo"]').disabled,false);assert.equal(f.document.querySelector('#toolbar [data-action="redo"]').disabled,true);assert.equal(editor.querySelector('[data-action="redo"]').disabled,false);
 }finally{f.dispose();}
});

test('mobile program chooses one real field without overwriting the saved desktop preview choices',()=>{
  const s=state(),saved=structuredClone(s),kinds=s.layout.previews.program;
  assert.deepEqual(studioObserverKindsV24(s,true,kinds),['field']);
  const desktop=studioObserverKindsV24(s,false,kinds);
  assert.deepEqual(desktop,['robot','electronics']);assert.notEqual(desktop,kinds);
  desktop.pop();assert.equal(kinds.length,2);assert.deepEqual(s,saved);
  s.tab='field';assert.deepEqual(studioObserverKindsV24(s,true,['electronics','robot']),['electronics','robot']);
});

test('mobile preview visibility is opt-in and independent of both desktop panel preferences',()=>{
  const s=state();assert.equal(studioObserverVisibleV24(s,true),false);
  s.layout.mobileProgramPreviewOpen=true;assert.equal(studioObserverVisibleV24(s,true),true);
  assert.equal(studioObserverVisibleV24(s,false),false);
  for(const tab of ['field','robot','electronics']){s.tab=tab;assert.equal(studioObserverVisibleV24(s,true),false);}
  s.layout.observerHidden=false;assert.equal(studioObserverVisibleV24(s,false),true);
  assert.equal(studioObserverVisibleV24({tab:'program',layout:{mobileProgramPreviewOpen:'true'}},true),false);
});

test('component folding belongs only to the phone field tab and preserves the desktop inspector preference',()=>{
  const s=state();s.layout.mobileFieldDockCollapsed=true;
  for(const tab of ['program','robot','electronics']){s.tab=tab;assert.equal(studioFieldDockCollapsedV24(s,true),false);}
  s.tab='field';assert.equal(studioFieldDockCollapsedV24(s,true),true);assert.equal(studioFieldDockCollapsedV24(s,false),false);
  const f=fixture();try{
    syncStudioLayoutV24(f.workspace,s,true);
    assert.equal(f.workspace.classList.contains('hide-inspector'),false);
    assert.equal(f.workspace.classList.contains('mobile-field-dock-collapsed'),true);
    assert.equal(s.layout.inspectorHidden,true);
    assert.equal(f.document.querySelector('.fu-card-grid').hasAttribute('inert'),true);
    assert.equal(f.document.querySelector('.fu-preset-head').hasAttribute('inert'),false);
    const button=f.document.querySelector('.studio-field-dock-toggle');
    assert.equal(button.getAttribute('aria-expanded'),'false');assert.equal(button.getAttribute('aria-label'),'Развернуть компоненты поля');
    assert.equal(button.querySelector('span').textContent,'Компоненты');
    s.layout.mobileFieldDockCollapsed=false;syncStudioLayoutV24(f.workspace,s,true);
    assert.equal(f.document.querySelector('.fu-card-grid').hasAttribute('inert'),false);
    assert.equal(button.getAttribute('aria-expanded'),'true');assert.equal(button.querySelector('span').textContent,'Свернуть');
  }finally{f.dispose();}
});

test('opening and closing the drawer updates accessible controls without replacing the editor or changing execution',()=>{
  const f=fixture(),s=state(),original=structuredClone(s),editor=f.document.querySelector('textarea');
  try{
    editor.focus();editor.setSelectionRange(2,7);
    syncStudioLayoutV24(f.workspace,s,true);
    const observer=f.document.querySelector('.observation'),toggle=f.document.querySelector('.studio-program-preview-toggle');
    assert.equal(observer.id,toggle.getAttribute('aria-controls'));
    assert.equal(observer.getAttribute('aria-hidden'),'true');assert.equal(observer.hasAttribute('inert'),true);
    s.layout.mobileProgramPreviewOpen=true;syncStudioLayoutV24(f.workspace,s,true);
    assert.equal(observer.hasAttribute('inert'),false);assert.equal(observer.getAttribute('aria-hidden'),'false');
    assert.equal(f.workspace.classList.contains('hide-observer'),false);
    assert.equal(f.workspace.classList.contains('mobile-program-preview-open'),true);
    assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.equal(toggle.getAttribute('aria-label'),'Свернуть поле');
    s.layout.mobileProgramPreviewOpen=false;syncStudioLayoutV24(f.workspace,s,true);
    assert.equal(observer.hasAttribute('inert'),true);assert.equal(toggle.getAttribute('aria-label'),'Показать поле');
    assert.equal(f.document.querySelector('textarea'),editor);assert.equal(editor.value,'print(123)');
    assert.equal(editor.selectionStart,2);assert.equal(editor.selectionEnd,7);
    assert.deepEqual(s,original);
  }finally{f.dispose();}
});

test('breakpoint changes restore desktop panel flags and keep one drawer close action after repeated refreshes',()=>{
  const f=fixture(),s=state();try{
    s.layout.mobileProgramPreviewOpen=true;
    for(let i=0;i<12;i++)syncStudioLayoutV24(f.workspace,s,true);
    assert.equal(f.document.querySelectorAll('.studio-program-preview-close').length,1);
    const close=f.document.querySelector('.studio-program-preview-close');
    assert.equal(close.dataset.action,'toggle-program-preview');assert.equal(close.getAttribute('aria-label'),'Свернуть поле');
    syncStudioLayoutV24(f.workspace,s,false);
    assert.equal(f.workspace.classList.contains('hide-observer'),true);assert.equal(f.workspace.classList.contains('hide-inspector'),true);
    assert.equal(f.workspace.classList.contains('mobile-program-preview-open'),false);
    assert.equal(s.layout.mobileProgramPreviewOpen,true);
    s.layout.observerHidden=false;syncStudioLayoutV24(f.workspace,s,false);
    assert.equal(f.document.querySelector('.observation').hasAttribute('inert'),false);
    s.tab='field';s.layout.mobileFieldDockCollapsed=true;syncStudioLayoutV24(f.workspace,s,true);
    s.tab='robot';syncStudioLayoutV24(f.workspace,s,true);
    assert.equal(f.workspace.classList.contains('mobile-field-dock-collapsed'),false);
    assert.equal(s.layout.mobileFieldDockCollapsed,true);
  }finally{f.dispose();}
});

test('actual main drawer handlers create one lazy field canvas, suspend it while closed and preserve the source editor',()=>{
  const h=mainHarness();try{
    const editor=h.document.querySelector('textarea'),program=h.state.program,sim=h.state.sim;
    editor.value='print(123)\nprint(456)';editor.setSelectionRange(4,9);
    h.run('ensureObserverViews();syncViewVisibility()');assert.equal(h.created.length,0);
    h.document.querySelector('.studio-program-preview-toggle').click();
    assert.equal(h.created.length,1);assert.equal(h.created[0].kind,'field');assert.equal(h.created[0].mini,true);
    const record=h.created[0];assert.equal(record.active.at(-1),true);
    const updates=record.setStateCount;
    h.document.querySelector('.studio-program-preview-close').click();
    assert.equal(record.active.at(-1),false);assert.equal(h.views[1].active,false);
    h.run('ensureObserverViews();syncViewVisibility()');
    assert.equal(h.created.length,1);assert.equal(record.setStateCount,updates);
    assert.equal(h.document.activeElement,h.document.querySelector('.studio-program-preview-toggle'));
    h.document.querySelector('.studio-program-preview-toggle').click();
    assert.equal(h.created.length,1);assert.equal(h.created[0].canvas,record.canvas);assert.equal(record.active.at(-1),true);
    assert.equal(h.document.querySelector('textarea'),editor);assert.equal(editor.value,'print(123)\nprint(456)');
    assert.equal(editor.selectionStart,4);assert.equal(editor.selectionEnd,9);
    assert.equal(h.state.program,program);assert.equal(h.state.sim,sim);assert.equal(sim.running,true);assert.equal(sim.time,9);
    assert.equal(h.state.layout.observerHidden,true);assert.equal(h.state.layout.inspectorHidden,true);
    assert.equal(h.counts.saved,3);
  }finally{h.dispose();}
});

test('actual main component disclosure suspends catalogue work and reopens it without resetting the field',()=>{
  const h=mainHarness();try{
    h.state.tab='field';const objects=h.state.objects,sim=h.state.sim;
    h.run('syncViewVisibility()');assert.equal(h.active.at(-1),true);const initialResizes=h.counts.editorResize;
    h.document.querySelector('.studio-field-dock-toggle').click();
    assert.equal(h.state.layout.mobileFieldDockCollapsed,true);assert.equal(h.active.at(-1),false);
    assert.equal(h.workspace.classList.contains('mobile-field-dock-collapsed'),true);
    h.document.querySelector('.studio-field-dock-toggle').click();
    assert.equal(h.state.layout.mobileFieldDockCollapsed,false);assert.equal(h.active.at(-1),true);
    assert.equal(h.workspace.classList.contains('mobile-field-dock-collapsed'),false);
    assert.equal(h.state.layout.inspectorHidden,true);assert.equal(h.state.objects,objects);assert.equal(h.state.sim,sim);
    assert.equal(h.counts.saved,2);assert.equal(h.counts.editorResize-initialResizes,2);assert.equal(h.created.length,0);
  }finally{h.dispose();}
});

test('the final responsive stylesheet parses as CSS without discarding a rule block',()=>{
  const errors=[],virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));
  const css=readFileSync(new URL('../src/studio-layout-v24.css',import.meta.url),'utf8');
  const dom=new JSDOM('<style></style>',{virtualConsole});
  try{
    dom.window.document.querySelector('style').textContent=css;
    assert.deepEqual(errors,[]);assert.ok(dom.window.document.styleSheets[0].cssRules.length>0);
  }finally{dom.window.close();}
});

after(()=>{
  const changed=sources.filter(path=>sha(path)!==sourceSha256[path]);
  writeFileSync(new URL('../assets/validation/studio-layout-v24.json',import.meta.url),JSON.stringify({revision:24,scope:'Responsive presentation state, accessible disclosures and actual main visibility/toggle handlers with a recording canvas boundary; CSS parsing only, no browser geometry claim',passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,checks,sourceSha256,sourceChangedDuringRun:changed,browserLayout:'NOT_RUN_BY_THIS_TEST',physicalPhone:'NOT_RUN'},null,2)+'\n');
  assert.deepEqual(changed,[],'Sources changed during layout verification');
});
