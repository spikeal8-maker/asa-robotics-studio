import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {JSDOM} from 'jsdom';

import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {createFieldDocument,createFieldLibrary,FIELD_LIBRARY_STORAGE_KEY} from '../src/field-library-v12.js';
import {createSavedProjectGuardV25} from '../src/project-saved-state-v25.js';
import {confirmProjectTransitionV25} from '../src/project-confirmation-v25.js';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'..');
const checks=[],measurements=[];
const files=['src/field-manager-ui-v12.js','src/field-library-v12.js','src/field-catalog-v9.js','src/project-saved-state-v25.js','src/project-confirmation-v25.js','qa/field-transitions-v25.test.mjs'];
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const sourcePath=file=>path.join(root,file);
const sourceSha256=Object.fromEntries(files.map(file=>[file,sha(sourcePath(file))]));
const plain=value=>JSON.parse(JSON.stringify(value)),tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const settle=async()=>{await tick();await tick();await tick();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const check=(name,fn)=>test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});

function fixture({prepare,guard=false,onApplyPreset,onApplyDocument,onBeforeReplace}={}){
  const dom=new JSDOM('<div id="app"><button id="origin">Поля</button></div>',{pretendToBeVisual:true,url:'https://studio.test'}),document=dom.window.document;
  const previous=Object.fromEntries(['document','localStorage','requestAnimationFrame'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const store=new Map(),events=[],applied=[],messages=[];let storageFailure=false;
  const storage={getItem:key=>store.get(key)??null,setItem(key,value){if(storageFailure){const error=Error('quota');error.name='QuotaExceededError';throw error;}store.set(key,String(value));}};
  for(const [key,value]of Object.entries({document,localStorage:storage,requestAnimationFrame:callback=>{callback(0);return 1;}}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  const state={...createFieldPresetV9('empty'),robot:{parts:{}},program:{mode:'python',control:'simple',codeDrafts:{'mobile:simple:python':{text:'# сохранённая программа'}}},view:{}};
  const a=createFieldDocument(createFieldPresetV9('empty'),{name:'Поле Альфа'}),b=createFieldDocument(createFieldPresetV9('empty'),{name:'Поле Бета'});a.field.width=5;b.field.width=6;
  let sequence=0;const library=createFieldLibrary(storage,{now:()=> '2026-12-02T00:00:00.000Z',idFactory:()=> 'field-qa-'+(++sequence)});
  const alpha=library.save(a),beta=library.save(b);assert.equal(alpha.ok,true);assert.equal(beta.ok,true);
  const documents={alpha:alpha.entry,beta:beta.entry};
  const snapshot=()=>plain({field:state.field,objects:state.objects,lines:state.lines,robot:state.robot,program:state.program});
  const durableGuard=createSavedProjectGuardV25({snapshot,save:async document=>{events.push('save');try{storage.setItem('qa-project',JSON.stringify(document));return true;}catch(error){messages.push(error.message);return false;}},choose:options=>{events.push('decision');return confirmProjectTransitionV25({document,...options});},onError:error=>messages.push(error.message)});
  const callbacks={getState:()=>state,getAuthoringObjects:()=>state.objects,notify:text=>messages.push(text),download:()=>{},onPrepareDocument:prepare?doc=>{events.push('prepare:'+doc.name);return prepare(doc);}:undefined,
    onApplyDocument:doc=>{events.push('apply:'+doc.name);applied.push({kind:'document',name:doc.name,document:plain(doc)});if(onApplyDocument)return onApplyDocument(doc);Object.assign(state,{field:plain(doc.field),objects:plain(doc.objects),lines:plain(doc.lines)});},
    onApplyPreset:(id,options)=>{events.push('preset:'+id);applied.push({kind:'preset',id,options:plain(options)});if(onApplyPreset)return onApplyPreset(id,options);const field=createFieldPresetV9(id,options);Object.assign(state,{field:field.field,objects:field.objects,lines:field.lines});},
  };
  if(onBeforeReplace)callbacks.onBeforeReplace=onBeforeReplace;
  else if(guard)callbacks.onBeforeReplace=(context,apply)=>{events.push('guard:'+context.intent);return durableGuard.run({field:true},apply);};
  const manager=createFieldWorkspaceManager(callbacks);manager.initialize();durableGuard.markSaved(snapshot());document.querySelector('#origin').focus();
  const h={dom,document,manager,state,store,events,applied,messages,documents,library,snapshot,guard:durableGuard,$:selector=>document.querySelector(selector),setStorageFailure(value){storageFailure=value;},openSaved(){manager.openGallery('saved');return document.querySelector('.fm-backdrop');},chooseSaved(key='alpha'){const button=document.querySelector('[data-fm-load="'+documents[key].id+'"]');assert.ok(button);button.focus();button.click();return button;},async decision(choice){const button=document.querySelector('[data-project-choice="'+choice+'"]');assert.ok(button,'real '+choice+' decision');button.click();await settle();},async finish(){manager.dispose();await settle();dom.window.close();for(const [key,descriptor]of Object.entries(previous))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}};
  return h;
}

for(const cancel of ['Escape','close-button','close-method','dispose'])check('delayed saved-field preparation is cancelled by '+cancel+' without late application',async()=>{
  const pending=deferred(),h=fixture({prepare:()=>pending.promise,guard:true});try{
    h.openSaved();const before=h.snapshot();h.chooseSaved();assert.equal(h.events.filter(x=>x.startsWith('prepare:')).length,1);assert.equal(h.applied.length,0);
    if(cancel==='Escape')h.document.dispatchEvent(new h.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    else if(cancel==='close-button')h.$('[data-fm-action="close"]').click();
    else if(cancel==='close-method')h.manager.close();else h.manager.dispose();
    assert.equal(h.$('.fm-backdrop'),null);assert.equal(h.$('#app').inert,false);
    pending.resolve();await settle();assert.equal(h.applied.length,0);assert.equal(h.events.some(x=>x.startsWith('guard:')),false);assert.deepEqual(h.snapshot(),before);assert.equal(h.$('.fm-backdrop'),null);assert.equal(h.$('#app').inert,false);
  }finally{pending.resolve();await h.finish();}
});

check('a competing saved-field click cannot bypass the pending preparation or apply after the accepted request',async()=>{
  const first=deferred(),second=deferred(),h=fixture({prepare:doc=>doc.name==='Поле Альфа'?first.promise:second.promise,guard:true});try{
    h.openSaved();h.chooseSaved('alpha');h.chooseSaved('beta');await settle();assert.equal(h.applied.length,0);assert.deepEqual(h.events,['prepare:Поле Альфа']);
    second.resolve();await settle();assert.equal(h.applied.length,0);first.resolve();await settle();assert.equal(h.applied.length,1);assert.equal(h.applied[0].name,'Поле Альфа');assert.equal(h.state.field.width,5);assert.equal(h.$('.fm-backdrop'),null);
  }finally{first.resolve();second.resolve();await h.finish();}
});

check('a preset request cannot overtake the saved-field preparation',async()=>{
  const pending=deferred(),h=fixture({prepare:()=>pending.promise,guard:true});try{
    h.openSaved();h.chooseSaved('alpha');assert.equal(await h.manager.requestPreset('empty'),false);assert.equal(h.applied.length,0);pending.resolve();await settle();assert.equal(h.applied.length,1);assert.equal(h.applied[0].name,'Поле Альфа');
  }finally{pending.resolve();await h.finish();}
});

check('closing and reopening the gallery invalidates the old preparation without closing or replacing the newer gallery',async()=>{
  const old=deferred(),current=deferred(),h=fixture({prepare:doc=>doc.name==='Поле Альфа'?old.promise:current.promise,guard:true});try{
    h.openSaved();h.chooseSaved('alpha');h.manager.close();const gallery=h.openSaved();h.chooseSaved('beta');old.resolve();await settle();assert.equal(h.applied.length,0);assert.equal(h.$('.fm-backdrop'),gallery);assert.equal(h.$('#app').inert,true);assert.equal(await h.manager.requestPreset('empty'),false,'old completion must not release the newer preparation');
    current.resolve();await settle();assert.equal(h.applied.length,1);assert.equal(h.applied[0].name,'Поле Бета');assert.equal(h.$('.fm-backdrop'),null);assert.equal(h.$('#app').inert,false);
  }finally{old.resolve();current.resolve();await h.finish();}
});

check('accepted preparation reaches the real save guard and Cancel preserves the same gallery, source and field',async()=>{
  const pending=deferred(),h=fixture({prepare:()=>pending.promise,guard:true});try{
    h.state.field.width=3;const before=h.snapshot(),gallery=h.openSaved(),button=h.chooseSaved();assert.equal(h.$('.project-transition-v25'),null);pending.resolve();await settle();
    assert.deepEqual(h.events.slice(0,3),['prepare:Поле Альфа','guard:field','decision']);assert.ok(h.$('.project-transition-v25'));assert.equal(gallery.inert,true);assert.equal(h.applied.length,0);await h.decision('cancel');
    assert.equal(h.$('.fm-backdrop'),gallery);assert.equal(gallery.inert,false);assert.equal(h.document.activeElement,button);assert.deepEqual(h.snapshot(),before);assert.equal(h.applied.length,0);assert.equal(h.$('#app').inert,true);
  }finally{pending.resolve();await h.finish();}
});

check('failed durable Save keeps the prepared gallery and exact working field, then a later successful Save precedes application',async()=>{
  const h=fixture({prepare:()=>Promise.resolve(),guard:true});try{
    h.state.field.width=3;const before=h.snapshot(),gallery=h.openSaved();h.setStorageFailure(true);h.chooseSaved();await settle();await h.decision('save');
    assert.equal(h.applied.length,0);assert.equal(h.$('.fm-backdrop'),gallery);assert.deepEqual(h.snapshot(),before);assert.equal(h.store.has('qa-project'),false);assert.equal(gallery.inert,false);
    h.setStorageFailure(false);h.chooseSaved();await settle();await h.decision('save');assert.deepEqual(JSON.parse(h.store.get('qa-project')),before);assert.equal(h.applied.length,1);assert.equal(h.state.field.width,5);assert.equal(h.$('.fm-backdrop'),null);assert.equal(h.$('#app').inert,false);assert.ok(h.events.lastIndexOf('save')<h.events.indexOf('apply:Поле Альфа'));
  }finally{await h.finish();}
});

check('Discard applies only the selected prepared field and leaves unrelated program content unchanged',async()=>{
  const h=fixture({prepare:()=>Promise.resolve(),guard:true});try{
    h.state.field.width=3;h.state.program.codeDrafts['mobile:simple:python'].text='# несохранённый другой источник';const program=plain(h.state.program);h.openSaved();h.chooseSaved();await settle();await h.decision('discard');
    assert.equal(h.applied.length,1);assert.equal(h.state.field.width,5);assert.deepEqual(h.state.program,program);assert.equal(h.store.has('qa-project'),false);assert.equal(h.$('.fm-backdrop'),null);
  }finally{await h.finish();}
});

check('preparation rejection leaves the gallery reusable and never enters the guard or applies the document',async()=>{
  let failure=true;const h=fixture({prepare:()=>failure?Promise.reject(Error('image decode failed')):Promise.resolve(),guard:true});try{
    const gallery=h.openSaved(),before=h.snapshot();h.chooseSaved();await settle();assert.equal(h.applied.length,0);assert.equal(h.events.some(x=>x.startsWith('guard:')),false);assert.deepEqual(h.snapshot(),before);assert.equal(h.$('.fm-backdrop'),gallery);assert.match(h.messages.at(-1),/image decode failed/);
    failure=false;h.chooseSaved();await settle();assert.equal(h.applied.length,1);assert.equal(h.state.field.width,5);
  }finally{await h.finish();}
});

check('legacy callbacks without a host guard preserve confirmed field and explicit full-task payloads',async()=>{
  const h=fixture();try{
    h.openSaved();assert.equal(await h.manager.requestPreset('empty',{seed:17}),true);assert.deepEqual(h.applied.at(-1),{kind:'preset',id:'empty',options:{intent:'field',seed:17,confirmed:true}});h.manager.didLoadPreset('empty');
    h.openSaved();assert.equal(await h.manager.requestPreset('lab',{intent:'lesson',seed:23}),true);assert.deepEqual(h.applied.at(-1),{kind:'preset',id:'lab',options:{intent:'lesson',seed:23,confirmed:true}});
  }finally{await h.finish();}
});

check('legacy dirty-field Cancel and Discard retain their existing decision and application behavior',async()=>{
  const h=fixture();try{
    h.state.field.width=3;let pending=h.manager.requestPreset('empty');await settle();assert.ok(h.$('[data-fm-action="cancel"]'));h.$('[data-fm-action="cancel"]').click();assert.equal(await pending,false);assert.equal(h.state.field.width,3);assert.equal(h.applied.length,0);
    pending=h.manager.requestPreset('empty');await settle();h.$('[data-fm-action="discard"]').click();assert.equal(await pending,true);assert.equal(h.applied.length,1);assert.equal(h.state.field.width,createFieldPresetV9('empty').field.width);
  }finally{await h.finish();}
});

check('legacy Save stores the edited original field before loading the requested document',async()=>{
  const h=fixture();try{
    h.state.field.width=3;h.openSaved();const pending=h.manager.requestDocument(h.documents.alpha.document);await settle();h.$('[data-fm-action="save"]').click();await settle();const form=h.$('.fm-name-form');assert.ok(form);form.querySelector('input').value='Исходное поле 3 м';form.dispatchEvent(new h.dom.window.Event('submit',{bubbles:true,cancelable:true}));assert.equal(await pending,true);
    const saved=h.library.list().entries.find(entry=>entry.name==='Исходное поле 3 м');assert.ok(saved);assert.equal(saved.document.field.width,3);assert.equal(h.state.field.width,5);assert.equal(h.applied.length,1);assert.equal(h.$('.fm-backdrop'),null);
  }finally{await h.finish();}
});

check('legacy field-library storage failure keeps the name dialog, working field and source intact until cancellation',async()=>{
  const h=fixture();try{
    h.state.field.width=3;const before=h.snapshot(),stored=h.store.get(FIELD_LIBRARY_STORAGE_KEY);h.openSaved();const pending=h.manager.requestDocument(h.documents.alpha.document);await settle();h.$('[data-fm-action="save"]').click();await settle();h.setStorageFailure(true);h.$('.fm-name-form').dispatchEvent(new h.dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
    assert.equal(h.$('.fm-error').hidden,false);assert.equal(h.applied.length,0);assert.deepEqual(h.snapshot(),before);assert.equal(h.store.get(FIELD_LIBRARY_STORAGE_KEY),stored);h.$('[data-fm-action="cancel"]').click();assert.equal(await pending,false);assert.equal(h.applied.length,0);
  }finally{await h.finish();}
});

check('explicit false from a synchronous apply callback is not reported as a successful document load',async()=>{
  const h=fixture({onApplyDocument:()=>false,guard:true});try{
    const before=h.snapshot(),gallery=h.openSaved();assert.equal(await h.manager.requestDocument(h.documents.alpha.document),false);assert.deepEqual(h.snapshot(),before);assert.equal(h.$('.fm-backdrop'),gallery);assert.equal(h.messages.some(text=>text.includes('открыто')),false);
  }finally{await h.finish();}
});

after(()=>{
  const staleSources=files.filter(file=>sha(sourcePath(file))!==sourceSha256[file]);
  if(staleSources.length)checks.push({name:'source snapshot stayed unchanged during verification',passed:false,error:staleSources.join(', ')});
  const report={suite:'field-transitions-v25',passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,measurements,sourceSha256,testSha256:sha(fileURLToPath(import.meta.url)),staleSources,scope:'Actual createFieldWorkspaceManager, field document/library code, durable project guard and real JSDOM gallery/confirmation/name forms. Deferred preparation and storage quota are controlled external boundaries. No substituted manager lifecycle, apply sequencing or guard logic; live browser acceptance remains separate.'};
  writeFileSync(path.join(root,'assets/validation/field-transitions-v25.json'),JSON.stringify(report,null,2)+'\n');assert.deepEqual(staleSources,[]);
});
