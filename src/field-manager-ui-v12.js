import {icon} from './ui-kit.js';
import {FIELD_PRESETS,createFieldPresetV9} from './field-catalog-v9.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,fieldDocumentPreviewSVG,fieldDocumentFilename,createFieldLibrary,FIELD_DOCUMENT_LIMITS} from './field-library-v12.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const errorText=e=>typeof e==='string'?e:e?.message||'Не удалось выполнить действие с полем.';
const numberText=x=>Number(x).toLocaleString('ru-RU',{maximumFractionDigits:2});
const dimensions=f=>f.shape==='circle'?'Ø '+numberText(f.width)+' м':numberText(f.width)+' × '+numberText(f.depth)+' м';
const countText=n=>n+' '+(n%100>=11&&n%100<=14?'предметов':n%10===1?'предмет':[2,3,4].includes(n%10)?'предмета':'предметов');
const action=(id,symbol,label,cls='')=>'<button type="button" class="button '+cls+'" data-fm-action="'+id+'">'+icon(symbol,16)+'<span>'+esc(label)+'</span></button>';
const iconAction=(id,symbol,label,entry)=>'<button type="button" class="icon-button" data-fm-action="'+id+'" data-fm-entry="'+esc(entry)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(symbol,15)+'</button>';

/** Own-field storage and exchange are deliberately separate from project storage. */
export function createFieldWorkspaceManager(callbacks){
 let storage;try{storage=localStorage;}catch{storage=null;}
 const library=createFieldLibrary(storage);
 let currentId=null,currentName='',cleanFingerprint='',currentFingerprint='',summary=null,initialDirty=false;
 let overlay=null,cancelDialog=null,returnFocus=null,galleryTab='presets',busy=false,preparingDocument=null;
 const previewCache=new Map();
 const state=()=>callbacks.getState();
 const snapshot=(name=currentName)=>createFieldDocument(state(),{name:name||'Моё поле',objects:callbacks.getAuthoringObjects()});
 const notify=text=>callbacks.notify?.(text);
 function close(resolveCancel=true){if(preparingDocument){preparingDocument.cancelled=true;preparingDocument=null;}const cancel=cancelDialog;cancelDialog=null;overlay?.remove();overlay=null;document.removeEventListener('keydown',modalKeydown,true);const app=document.getElementById('app');if(app)app.inert=false;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;if(resolveCancel)cancel?.();}
 function modalKeydown(e){
  if(overlay?.inert)return;
  e.stopPropagation();
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
  if(e.key!=='Tab'||!overlay)return;
  const items=[...overlay.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href],[tabindex="0"]')].filter(el=>el.getClientRects().length);
  if(!items.length)return;const first=items[0],last=items.at(-1);
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
 }
 function mount(title,body,{large=false,onClick,onCancel}={}){
  close();returnFocus=document.activeElement;overlay=document.createElement('div');overlay.className='fm-backdrop';
  overlay.innerHTML='<section class="fm-dialog'+(large?' fm-gallery':'')+'" role="dialog" aria-modal="true" aria-labelledby="fm-title"><header><div><span class="fm-eyebrow">ASA LAB · ПОЛЕ</span><h2 id="fm-title">'+esc(title)+'</h2></div>'+iconAction('close','close','Закрыть окно')+'</header>'+body+'</section>';
  document.body.appendChild(overlay);const app=document.getElementById('app');if(app)app.inert=true;cancelDialog=onCancel||null;
  overlay.addEventListener('click',e=>{if(e.target===overlay||e.target.closest('[data-fm-action="close"]')){close();return;}onClick?.(e);});
  document.addEventListener('keydown',modalKeydown,true);
  requestAnimationFrame(()=>overlay?.querySelector('[autofocus],button:not(:disabled)')?.focus({preventScroll:true}));
 }
 function data(){const result=library.list();return result;}
 function metadata(){const f=state().field;if(currentId)f.libraryId=currentId;else delete f.libraryId;f.libraryName=currentName;}
 function refreshStatus(){
  try{
   const doc=snapshot();currentFingerprint=fieldDocumentFingerprint(doc);
   const dirty=initialDirty||currentFingerprint!==cleanFingerprint;
   const key=currentFingerprint;
   let thumbnail=summary?.key===key?summary.thumbnail:fieldDocumentPreviewSVG(doc,{label:currentName});
   summary={key,name:currentName,dimensions:dimensions(doc.field),dirty,entryId:currentId,thumbnail};
  }catch(error){summary={...(summary||{}),name:currentName||'Моё поле',dirty:true,error:error.message,thumbnail:summary?.thumbnail||'',dimensions:dimensions(state().field)};}
  callbacks.onChanged?.();return summary;
 }
 function loaded({name,id=null,forceDirty=false}={}){
  currentId=id;currentName=name||FIELD_PRESETS.find(p=>p.id===state().field.preset)?.label||'Моё поле';initialDirty=forceDirty;metadata();
  try{cleanFingerprint=fieldDocumentFingerprint(snapshot());}catch{cleanFingerprint='';}
  refreshStatus();
 }
 function didLoadPreset(id){loaded({name:FIELD_PRESETS.find(p=>p.id===id)?.label||'Моё поле'});}
 function initialize({restored=false}={}){
  const f=state().field,entry=f.libraryId?library.get(f.libraryId):null;
  loaded({name:f.libraryName||entry?.entry?.name,id:entry?.ok?entry.entry?.id:null,forceDirty:restored&&!entry?.entry});
  if(entry?.entry){cleanFingerprint=fieldDocumentFingerprint(entry.entry.document);refreshStatus();}
 }
 function nameDialog({title='Сохранить в мои поля',value=currentName,submit='Сохранить',onSave}={}){
  return new Promise(resolve=>{
   mount(title,'<form class="fm-name-form"><label>Название поля<input name="fieldName" aria-label="Название поля" maxlength="80" value="'+esc(value)+'" required autofocus autocomplete="off"></label><p class="fm-form-note">Сохранённые поля находятся в разделе «Мои поля» этого браузера. Для передачи или резервной копии скачайте файл поля.</p><p class="fm-error" role="alert" hidden></p><footer>'+action('cancel','close','Отмена')+'<button class="button primary" type="submit">'+icon('save',16)+esc(submit)+'</button></footer></form>',{onCancel:()=>resolve(false),onClick:e=>{if(e.target.closest('[data-fm-action="cancel"]'))close();}});
   overlay.querySelector('form').addEventListener('submit',e=>{
    e.preventDefault();const value=overlay.querySelector('input').value.trim(),error=overlay.querySelector('.fm-error');
    if(!value){error.hidden=false;error.textContent='Введите название поля.';return;}
    try{const result=onSave(value);if(!result?.ok)throw Error(errorText(result?.error));close(false);resolve(true);}
    catch(err){error.hidden=false;error.textContent=err.message;}
   });
  });
 }
 async function saveCurrent({copy=false,quiet=false}={}){
  const success=await nameDialog({value:copy?currentName.slice(0,71)+' — копия':currentName,onSave:name=>{
   const result=library.save(snapshot(name),{id:copy?undefined:currentId||undefined});
   if(result.ok){currentId=result.entry.id;currentName=result.entry.name;initialDirty=false;metadata();cleanFingerprint=fieldDocumentFingerprint(snapshot());refreshStatus();callbacks.onMetadataChanged?.();}
   return result;
  }});
  if(success&&!quiet)notify('Сохранено в «Мои поля». Кнопка «Скачать» создаст файл для передачи.');return success;
 }
 function confirmReplacement(){
  refreshStatus();if(!summary.dirty)return Promise.resolve('discard');
  return new Promise(resolve=>mount('Открыть другое поле?','<div class="fm-confirm-body"><p>В поле «'+esc(currentName)+'» есть несохранённые изменения. Можно сохранить их или открыть выбранное поле без сохранения.</p><footer>'+action('cancel','close','Отмена')+action('save','save','Сохранить и открыть')+action('discard','folder','Открыть без сохранения','primary')+'</footer></div>',{onCancel:()=>resolve('cancel'),onClick:e=>{const a=e.target.closest('[data-fm-action]')?.dataset.fmAction;if(['cancel','discard','save'].includes(a)){close(false);resolve(a);}}}));
 }
 async function replaceSafely(apply,context={intent:'field'}){
  if(busy||preparingDocument)return false;busy=true;
  try{
   if(callbacks.onBeforeReplace){const result=await callbacks.onBeforeReplace(context,apply);if(result!==false)close();return result!==false;}
   const choice=await confirmReplacement();if(choice==='cancel')return false;if(choice==='save'&&!await saveCurrent({quiet:true}))return false;close();return (await apply())!==false;
  }catch(error){notify(error.message||'Не удалось открыть поле');return false;}finally{busy=false;}
 }
 function requestPreset(id,options={}){return replaceSafely(()=>callbacks.onApplyPreset(id,{intent:'field',...options,confirmed:true}),{intent:options.intent||'field',preset:id});}
 async function requestDocument(doc,{id=null,name=doc.name}={}){
  if(busy||preparingDocument)return false;const request={cancelled:false};preparingDocument=request;
  try{
   const preparation=callbacks.onPrepareDocument?.(doc);if(preparation?.then)await preparation;
   if(request.cancelled||preparingDocument!==request)return false;preparingDocument=null;
   return await replaceSafely(()=>{if(callbacks.onApplyDocument(doc)===false)return false;loaded({id,name});notify('Поле «'+name+'» открыто');return true;},{intent:'field',document:doc});
  }catch(error){if(!request.cancelled)notify(errorText(error));return false;}
  finally{if(preparingDocument===request)preparingDocument=null;}
 }
 function reloadCurrent(){
  if(currentId){const result=library.get(currentId);if(!result.ok||!result.entry){notify(errorText(result.error));return;}return requestDocument(result.entry.document,{id:result.entry.id,name:result.entry.name});}
  const f=state().field;return requestPreset(f.preset,{seed:f.seed||1});
 }
 function exportDocument(source){
  try{const doc=createFieldDocument(source,{name:source.name}),blob=new Blob([JSON.stringify(doc,null,2)],{type:'application/json'});callbacks.download(blob,fieldDocumentFilename(doc));notify('Файл поля скачан. Передайте его и выберите «Открыть файл» на другом устройстве.');return true;}catch(error){notify(error.message);return false;}
 }
 function exportCurrent(){return exportDocument(snapshot());}
 function importField(){
  const input=document.createElement('input');input.type='file';input.accept='.json,.asa-field.json,application/json';input.hidden=true;document.body.appendChild(input);
  input.addEventListener('change',async()=>{const file=input.files?.[0];input.remove();if(!file)return;try{if(file.size>FIELD_DOCUMENT_LIMITS.bytes)throw Error('Файл поля должен быть не больше 2 МиБ.');const doc=parseFieldDocument(await file.text());await requestDocument(doc);}catch(error){notify(error.message||'Не удалось открыть файл поля');}},{once:true});
  input.addEventListener('cancel',()=>input.remove(),{once:true});input.click();
 }
 function builtinPreview(p){if(!previewCache.has(p.id)){const preset=createFieldPresetV9(p.id,{seed:1});previewCache.set(p.id,{svg:fieldDocumentPreviewSVG(createFieldDocument(preset,{name:p.label}),{label:p.label}),dimensions:dimensions(preset.field)});}return previewCache.get(p.id).svg;}
 function galleryHTML(){
  const result=data(),entries=result.entries||[],presets=galleryTab==='presets';
  let body='<p class="fm-current-field">Текущее поле: <strong>'+esc(currentName||'Моё поле')+'</strong> · '+esc(dimensions(state().field))+'</p><nav class="fm-tabs" aria-label="Поля"><button type="button" data-fm-action="tab-presets" aria-pressed="'+presets+'">Трассы <span>'+FIELD_PRESETS.length+'</span></button><button type="button" data-fm-action="tab-saved" aria-pressed="'+!presets+'">Мои поля <span>'+entries.length+'</span></button></nav>';
  body+='<div class="fm-gallery-scroll">'+(!result.ok?'<p class="fm-error" role="alert">'+esc(errorText(result.error))+'</p>':'');
  if(presets)body+='<div class="fm-field-grid">'+FIELD_PRESETS.map(p=>'<article class="fm-field-card"><button type="button" data-fm-preset="'+p.id+'" aria-label="Открыть поле: '+esc(p.label)+'"><span class="fm-field-image">'+builtinPreview(p)+'</span><span class="fm-field-description"><span class="fm-field-title"><strong>'+esc(p.label)+'</strong><span class="fm-field-size">'+esc(previewCache.get(p.id).dimensions)+'</span></span><small>'+esc(p.description||'')+'</small></span></button>'+(p.id==='empty'?'':'<div class="fm-entry-tools fm-lesson-tools"><button type="button" class="button" data-fm-lesson="'+p.id+'" aria-label="Загрузить задание целиком: '+esc(p.label)+'">'+icon('program',14)+'<span>Загрузить задание целиком</span></button><small>Поле, сборка и программа</small></div>')+'</article>').join('')+'</div>';
  else if(!entries.length)body+='<div class="fm-empty">'+icon('field',36)+'<h3>Здесь будут ваши поля</h3><p>Расставьте предметы и сохраните поле. Его миниатюра появится в этом списке.</p>'+action('save-current','save','Сохранить текущее поле','primary')+'</div>';
  else body+='<div class="fm-field-grid">'+entries.map(entry=>'<article class="fm-field-card"><button type="button" data-fm-load="'+esc(entry.id)+'" aria-label="Открыть своё поле: '+esc(entry.name)+'"><span class="fm-field-image">'+fieldDocumentPreviewSVG(entry.document,{label:entry.name})+'</span><span class="fm-field-description"><span class="fm-field-title"><strong>'+esc(entry.name)+'</strong><span class="fm-field-size">'+esc(dimensions(entry.document.field))+'</span></span><small>'+countText(entry.document.objects.length)+'</small></span></button><div class="fm-entry-tools"><span>'+esc(new Date(entry.updatedAt).toLocaleDateString('ru-RU'))+'</span>'+iconAction('export-saved','download','Скачать поле: '+entry.name,entry.id)+iconAction('rename','pencil','Переименовать '+entry.name,entry.id)+iconAction('duplicate','duplicate','Дублировать '+entry.name,entry.id)+iconAction('delete','trash','Удалить '+entry.name,entry.id)+'</div></article>').join('')+'</div>';
  return body+'</div><footer class="fm-gallery-footer"><span>Файл .asa-field.json можно передать другому человеку</span>'+action('import','upload','Открыть файл')+action('export-current','download','Скачать поле')+action('save-current','save','В мои поля','primary')+'</footer>';
 }
 function openGallery(tab){if(tab)galleryTab=tab;mount('Выберите поле',galleryHTML(),{large:true,onClick:galleryClick});}
 async function galleryClick(e){
  const preset=e.target.closest('[data-fm-preset]');if(preset){await requestPreset(preset.dataset.fmPreset);return;}
  const lesson=e.target.closest('[data-fm-lesson]');if(lesson){await requestPreset(lesson.dataset.fmLesson,{intent:'lesson'});return;}
  const saved=e.target.closest('[data-fm-load]');if(saved){const result=library.get(saved.dataset.fmLoad);if(result.ok&&result.entry)await requestDocument(result.entry.document,{id:result.entry.id,name:result.entry.name});else notify(errorText(result.error));return;}
  const b=e.target.closest('[data-fm-action]'),a=b?.dataset.fmAction;if(!a)return;
  if(a.startsWith('tab-')){openGallery(a==='tab-saved'?'saved':'presets');return;}
  if(a==='import'){importField();return;}if(a==='export-current'){exportCurrent();return;}if(a==='save-current'){if(await saveCurrent())openGallery('saved');return;}
  const id=b.dataset.fmEntry,result=id?library.get(id):null,entry=result?.entry;if(!entry)return;
  if(a==='export-saved'){exportDocument(entry.document);return;}
  if(a==='rename'){
   if(await nameDialog({title:'Переименовать поле',value:entry.name,onSave:name=>{const r=library.save({...entry.document,name},{id});if(r.ok&&id===currentId){currentName=name;metadata();refreshStatus();callbacks.onMetadataChanged?.();}return r;}}))openGallery('saved');
  }else if(a==='duplicate'){const r=library.duplicate(id);if(r.ok)openGallery('saved');else notify(errorText(r.error));}
  else if(a==='delete')mount('Удалить сохранённое поле?','<div class="fm-confirm-body"><p>«'+esc(entry.name)+'» исчезнет из списка «Мои поля». Открытая рабочая сцена останется на месте.</p><footer>'+action('cancel','close','Отмена')+action('delete-confirmed','trash','Удалить','fm-danger')+'</footer></div>',{onClick:event=>{const actionId=event.target.closest('[data-fm-action]')?.dataset.fmAction;if(actionId==='cancel')openGallery('saved');if(actionId==='delete-confirmed'){const r=library.remove(id);if(!r.ok){notify(errorText(r.error));return;}if(currentId===id){currentId=null;initialDirty=true;metadata();refreshStatus();callbacks.onMetadataChanged?.();}openGallery('saved');}}});
 }
 return {initialize,refreshStatus,getSummary:()=>summary,openGallery,saveCurrent,reloadCurrent,exportCurrent,importField,requestPreset,requestDocument,didLoadPreset,loaded,close,dispose:()=>close()};
}
