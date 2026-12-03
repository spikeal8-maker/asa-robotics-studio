/* Original ASA Scratch renderer; student transport and compact editor UX v17. */
import {sendBlockSerialV29,clearBlockSerialV29,normalizeProgramV14,templateProgramV19,templateArmProgramV15,ROBOT_PIN_MAP} from './program-runtime-v14.js';
import {programSensorCapabilitiesV20} from './manipulator-inputs-v20.js';
import {PROGRAM_EXAMPLES_V21,programExamplesV21,programExampleWorkspaceV21} from './program-examples-v21.js';
import {programExampleDetailsV25,programFullTaskSummaryV25} from './program-example-details-v25.js';
import {replaceProgramSourceV25} from './program-source-actions-v25.js';
import {robotProgramFamilyV21} from './manipulator-fields-v21.js';
import {exampleLibraryMarkupV24,visibleExampleButtonsV24,setExampleFoldersExpandedV24} from './program-example-library-v24.js';
import {programLearningSourceV19} from './program-learning-v19.js';
import {sendSourceSerialV29,clearSourceSerialV29,generateStudioEditorSourceV29,getPreparedSourceProgramV17} from './program-source-runtime-v17.js';
import {normalizeProgramUiV17,programLayoutV17,programCodeKeyV17,programSourceFingerprintV17,PROGRAM_CODE_FONTS_V24} from './program-ui-state-v17.js';
import {serialEchoExampleV29,programCommandReferenceV17,filterProgramReferenceV17,groupProgramReferenceV24,PROGRAM_SNIPPET_MIME_V17} from './program-code-reference-v17.js';
import {tokenizeProgramSourceV18,programKeyboardEditV18,applyProgramTextEditV18,programSnippetEditV18,programCompletionsV18,programCompletionEditV18,programDropTargetV18,programPairEditV24,programCommentEditV24} from './program-text-editor-v18.js';
const clone=value=>structuredClone(value);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
const val=value=>({type:'asa_number',fields:{VALUE:Number(value)}});
export function findBlockV14(workspace,id){let found=null;function visit(list){for(let i=0;i<list.length;i++){const node=list[i];if(node.id===id){found={node,list,index:i};return;}visit(node.body||[]);visit(node.elseBody||[]);if(found)return;}}visit(workspace.setup);if(!found)visit(workspace.loop);return found;}
export function legacyProgramCodeV14(program){return typeof program?.cppCustom==='string'?program.cppCustom:'';}
export function setProgramBlockNumberV14(workspace,id,key,next,min,max){const found=findBlockV14(workspace,id);if(!found)throw Error('Блок больше не найден: выберите его заново');if(!['LEFT','RIGHT','SPEED','ANGLE','VALUE','TIME','COUNT','GRIPPER'].includes(key))throw Error('Неизвестное числовое поле');found.node.inputs||={};found.node.inputs[key]=val(clamp(next,min,max));delete workspace.scratch;return workspace;}
export function switchProgramControlV14(raw,control,robot=null){const p=normalizeProgramV14(raw),next=control==='arduino'?'arduino':'simple',workspaces={...p.workspaces,[p.control]:clone(p.workspace||templateProgramV19(p.pattern,p.control,p))};return {control:next,workspace:workspaces[next]||templateProgramV19(robot?.manipulator?'empty':p.pattern,next,p),workspaces,cppCustom:p.cppCustom};}
function downloadText(name,code,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([code],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const categoryInfo={events:['Начало','#ffab19'],motion:['Движение','#4c97ff'],output:['Выводы','#4c97ff'],input:['Входы','#9966ff'],sensors:['Датчики','#9966ff'],control:['Управление','#ffab19'],data:['Операторы','#40bf4a'],variables:['Переменные','#cf63cf'],comment:['Комментарии','#8e8e8e'],arm:['Суставы','#277fbd']};
export function programCategoriesV16(control,robot={}){const common=['control','data','variables','comment'];return control==='arduino'?['events',...(robot.manipulator?['arm']:[]),'output','input',...common]:[...(robot.manipulator?['arm',...(Object.values(programSensorCapabilitiesV20(robot)).some(Boolean)?['sensors']:[])]:['motion','sensors']),...common];}
const icons={'code-settings':'<path d="M4 19 9 5l5 14M6 14h6M17 8h5M19.5 8v11m-3 0h6"/>',learning:'<path d="M12 4v16M3 4h18v16H3zM6 8h3m-3 4h3m6-4 2 2-2 2"/>','download-legacy':'<path d="M12 3v12m-4-4 4 4 4-4M5 15v6h14v-6"/>',undo:'<path d="m9 4-5 5 5 5M4 9h9a7 7 0 0 1 7 7"/>',redo:'<path d="m15 4 5 5-5 5m5-5h-9a7 7 0 0 0-7 7"/>',fit:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8z"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M5 15v6h14v-6"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/>',examples:'<path d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z"/>',reference:'<path d="M12 5c-3-2-7-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-7-1-10 1zm0 0v15"/>',serial:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="m6 8 3 2-3 2m5 0h5M8 21h8m-4-4v4"/>',sound:'<path d="m4 9 4 0 4-4v14l-4-4H4zm12-1c3 3 3 5 0 8m3-11c5 4 5 10 0 14"/>',palette:'<path d="M4 5h16M4 12h16M4 19h16"/>','copy-code':'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>','download-code':'<path d="M12 3v12m-4-4 4 4 4-4M5 15v6h14v-6"/>',regenerate:'<path d="M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 13 2M18 18A8 8 0 0 1 5 16"/>',check:'<path d="m4 12 5 5L20 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',motor:'<circle cx="7" cy="16" r="3"/><circle cx="17" cy="16" r="3"/><path d="M7 13V6h10v7M7 9h10"/>',sensor:'<path d="M4 16a11 11 0 0 1 16 0M7 12a7 7 0 0 1 10 0m-7-4a3 3 0 0 1 4 0"/><circle cx="12" cy="19" r="1"/>'};
const icon=key=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]||icons.help}</svg>`;
const tool=(action,title,attributes='')=>`<button type="button" data-action="${action}" class="ps-icon" title="${title}" aria-label="${title}" ${attributes}>${icon(action)}</button>`;
let nextProgramEditorIdV22=0;
// Transient cursor/scroll state belongs to this project and source. It is not
// another saved program or a copy of the user's text.
const sourceViewsV25=new WeakMap();
export function createProgramV14(container,options={}){
  const examplesDescriptionId="ps-example-description-"+(++nextProgramEditorIdV22);
  let state=options.state,disposed=false,engine=null,enginePromise=null,loadedSignature='',control='',category='',notice='',showHelp=false,showSerial=false,showReference=false,showExamples=false,normalized=null,normalInputs=[],workspaceFallback=null,fallbackKey='',lastDocument=null,lastCodeKey='',previousMode='',chromeKey='',categoriesKey='',lastTelemetryKey='',lastNativeSignature='',layoutDraft=null,lastLayoutKey='',sourceText='',generatedText='',generatedHash='',sourceTool=state.robot?.manipulator?.tool,lastRuntimeSource=null,codeKey='',referenceEntries=[],referenceQuery='',referenceKey='',lastSourceDraft=null,completion=null,completionIndex=0,resizeObserver=null,activeResize=null,copyFeedbackTimer=null,lastLearningKey='',lastLearningChrome='',examplesKey='',exampleAnchor=null,exampleTarget=null,helpKey='',lastSerialContent='',lastSerialClock=0,lastSerialRunning=false,lastSerialPaused=false,serialOpenedForRun=false;
  let showCodeSettings=false,errorLine=0,applyingTextEdit=false,selectedExampleV25=null,exampleDetailsKey='';
  container.classList.add('program-editor','program-editor-v15','program-editor-v17','program-editor-v18','program-editor-v19','program-editor-v23','program-editor-v24');
  container.innerHTML=`<header class="ps-toolbar"><select class="ps-representation" data-representation aria-label="Язык и управление"><optgroup label="Простое управление"><option value="simple:blocks">Блоки · простое</option><option value="simple:python">Python · простое</option><option value="simple:cpp">C++ · простое</option></optgroup><optgroup label="Arduino"><option value="arduino:blocks">Блоки · Arduino</option><option value="arduino:python">Python · Arduino</option><option value="arduino:cpp">C++ · Arduino</option></optgroup></select><span class="ps-toolbar-spacer" aria-hidden="true"></span><div class="ps-block-tools">${tool('undo','Отменить действие')}${tool('redo','Вернуть действие')}${tool('learning','Блоки и код рядом','aria-pressed="false"')}</div><div class="ps-source-actions" hidden>${tool('reference','Справочник команд','aria-expanded="false"')}${tool('regenerate','Заменить черновик кодом из блоков','hidden')}${tool('copy-code','Копировать код')}${tool('download-code','Скачать код')}${tool('download-legacy','Скачать прежний C++','hidden')}</div>${tool('code-settings','Вид кода','aria-expanded="false"')}${tool('examples','Примеры программ','aria-haspopup="menu" aria-expanded="false"')}${tool('serial','Монитор порта','aria-pressed="false"')}${tool('help','Справка к программе','aria-expanded="false"')}</header><aside class="ps-code-settings" role="dialog" aria-label="Вид кода" hidden><header><strong>Вид кода</strong><button type="button" data-action="code-settings-close" aria-label="Закрыть настройки кода">×</button></header><label>Размер<input type="number" min="12" max="22" step="1" data-code-font-size aria-label="Размер шрифта кода, пиксели"></label><label>Шрифт<select data-code-font aria-label="Моноширинный шрифт кода">${PROGRAM_CODE_FONTS_V24.map(font=>'<option value="'+font.id+'">'+esc(font.label)+'</option>').join('')}</select></label><p class="ps-font-preview" aria-hidden="true">Aa 0123456789 · = + −</p><section class="ps-code-edit-actions" data-code-edit-actions aria-label="Правка выбранного кода"><button type="button" data-code-edit="undo" title="Отменить правку текста · Ctrl+Z">Отменить</button><button type="button" data-code-edit="redo" title="Вернуть правку текста · Ctrl+Shift+Z">Вернуть</button><button type="button" data-code-edit="indent" title="Добавить отступ · Tab">Отступ</button><button type="button" data-code-edit="outdent" title="Убрать отступ · Shift+Tab">Убрать отступ</button><button type="button" data-code-edit="comment" title="Включить или выключить комментарий · Ctrl+/">Комментарий</button><button type="button" data-code-edit="command">Вставить команду</button></section></aside><aside class="ps-examples" hidden><div class="ps-example-list" role="menu" aria-label="Примеры программ"></div></aside><p class="ps-example-description" id="${examplesDescriptionId}" role="tooltip" hidden></p><aside class="ps-example-details" role="dialog" aria-modal="false" aria-label="Пример программы" hidden></aside><aside class="ps-help" role="dialog" aria-modal="false" aria-label="Справка к программе" hidden></aside><div class="ps-body"><div class="ps-block-space"><nav class="ps-categories" aria-label="Категории блоков"></nav><div hidden class="ps-resizer ps-category-resizer" data-resize="categoryWidth" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Ширина категорий"></div><div class="ps-scratch" aria-label="Рабочая область Scratch"><div class="ps-loading" role="status">Загрузка блоков…</div></div><div class="ps-resizer ps-palette-resizer" data-resize="paletteWidth" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Ширина набора блоков"></div><div class="ps-palette-scale" aria-label="Размер блоков в наборе"><button type="button" data-action="palette-smaller" aria-label="Уменьшить блоки в наборе">−</button><button type="button" data-action="palette-reset" title="Исходный размер блоков">100%</button><button type="button" data-action="palette-larger" aria-label="Увеличить блоки в наборе">+</button>${tool('sound','Звук соединения блоков')}</div></div><aside class="ps-learning" aria-label="Блоки и код рядом" hidden><header><strong>Код</strong><span class="ps-learning-count" aria-label="Количество строк"></span><select data-learning-language aria-label="Язык кода рядом с блоками"><option value="python">Python</option><option value="cpp">C++</option></select><button type="button" data-action="learning" aria-label="Закрыть код рядом с блоками" title="Закрыть код рядом с блоками">×</button></header><div class="ps-learning-source"><pre class="ps-learning-lines" aria-hidden="true"></pre><pre class="ps-learning-code" tabindex="0" aria-label="Код из блоков, только чтение"></pre></div></aside></div><section class="ps-source" hidden><div class="ps-source-body"><aside class="ps-reference" aria-label="Справочник команд" hidden><div class="ps-reference-search"><input type="search" placeholder="Найти команду" aria-label="Найти команду"><button type="button" data-action="reference" aria-label="Закрыть справочник">×</button></div><div class="ps-reference-fold"><button type="button" data-action="reference-expand" title="Развернуть все категории">Развернуть</button><button type="button" data-action="reference-collapse" title="Свернуть все категории">Свернуть</button></div><div class="ps-reference-list"></div></aside><div class="ps-resizer ps-reference-resizer" data-resize="referenceWidth" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Ширина справочника" hidden></div><div class="ps-text-editor"><pre class="ps-code-lines" aria-hidden="true"></pre><pre class="ps-code-highlight" aria-hidden="true"></pre><textarea class="ps-code" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="Текст программы" aria-autocomplete="list"></textarea><div class="ps-snippet-drop" hidden></div><div class="ps-completions" role="listbox" aria-label="Подсказки кода" hidden></div></div></div><p class="ps-code-note" hidden></p></section><footer class="ps-footer" hidden><span class="ps-status" role="alert"></span><button type="button" data-action="error-line" hidden title="Перейти к строке ошибки">К строке</button></footer><section class="ps-monitor" aria-label="Монитор порта" hidden><header><span class="ps-monitor-title">${icon('serial')}<strong>Монитор порта</strong></span><span class="ps-monitor-count"></span><button type="button" data-action="serial-copy" title="Копировать журнал">Копировать</button><button type="button" data-action="serial-clear">Очистить</button><button type="button" class="ps-icon" data-action="serial-close" title="Закрыть монитор порта" aria-label="Закрыть монитор порта">${icon('close')}</button></header><p class="ps-monitor-empty">Добавьте вывод значения в программу.</p><pre class="ps-serial" tabindex="0" hidden aria-label="Вывод программы"></pre><div class="ps-serial-input"><input aria-label="Данные для программы" data-serial-input maxlength="255" placeholder="Данные для программы"><button type="button" data-action="serial-send" title="Отправить строку UTF-8 с переводом строки">Отправить</button></div><output data-serial-feedback aria-live="polite"></output></section>`;
  const toolbar=container.querySelector('.ps-toolbar');
  let externalToolbar=false;
  const $=selector=>container.querySelector(selector)||toolbar.querySelector(selector),host=$('.ps-scratch'),signatureCache=new WeakMap(),textArea=$('.ps-code');
  function program(){const raw=state.program||{},inputs=[raw.mode,raw.control,raw.workspace,raw.workspaces,raw.cppCustom,raw.pattern,raw.speed,raw.threshold,raw.turn,raw.avoid,raw.editorLayout,raw.codeDrafts,raw.textStartMode];if(!normalized||inputs.some((v,i)=>v!==normalInputs[i])){normalized=normalizeProgramV14(raw);normalInputs=inputs;}return normalized;}
  function currentWorkspace(){const p=program();if(p.workspace)return p.workspace;const key=JSON.stringify([p.control,p.pattern,p.speed,p.threshold,state.robot?.manipulator?.kind]);if(key!==fallbackKey){fallbackKey=key;workspaceFallback=templateProgramV19(state.robot?.manipulator?'empty':p.pattern,p.control,p);}return workspaceFallback;}
  function keyFor(workspace){let key=signatureCache.get(workspace);if(!key){key=JSON.stringify(workspace.scratch||workspace);signatureCache.set(workspace,key);}return key;}
  function emit(patch,meta={}){if(options.onChange?.({program:patch},meta)===false)return false;setState(state);return true;}
  function commit(workspace){const priorNative=lastNativeSignature,priorLoaded=loadedSignature;try{const signature=keyFor(workspace);if(signature===lastNativeSignature)return true;const validated=normalizeProgramV14({...program(),workspace});
    // Host refresh is synchronous: stage signatures so it cannot reload the
    // same Scratch edit and erase native Undo. Roll back on any rejection.
    lastNativeSignature=signature;loadedSignature=keyFor(validated.workspace);
    if(emit({workspace:validated.workspace})===false)throw Error('Не удалось принять блоки в проект. Изменения остаются в редакторе.');notice='';return true;
  }catch(error){lastNativeSignature=priorNative;loadedSignature=priorLoaded;notice=error.message;updateTelemetry();return false;}}
  function setPaletteChrome(value){container.style.setProperty('--ps-palette-width',value.width+'px');$('.ps-palette-resizer').hidden=!value.visible;$('.ps-palette-scale').hidden=!value.visible;const button=$('[data-action="palette"]');button?.setAttribute('aria-expanded',String(value.visible));}
  async function ensureEngine(){if(options.mountScratch===false||engine||disposed)return;if(enginePromise)return enginePromise;enginePromise=import('./scratch-workspace-v15.js').then(({createScratchWorkspaceV15})=>{if(disposed)return;host.innerHTML='';engine=createScratchWorkspaceV15(host,{category,control:program().control,robot:state.robot,program:currentWorkspace(),layout:program().editorLayout,onPaletteState:setPaletteChrome,onChange:commit,onError:error=>{notice=error.message;updateTelemetry();}});loadedSignature=keyFor(currentWorkspace());lastDocument=currentWorkspace();lastNativeSignature=keyFor(engine.save());applyLayout();engine.resize();}).catch(error=>{if(disposed)return;notice='Не удалось открыть Scratch: '+error.message;host.innerHTML='<div class="ps-loading">'+esc(notice)+'</div>';updateTelemetry();});return enginePromise;}
  function updateCategories(){const p=program(),keys=p.control==='arduino'?['output','input','control','data','variables','comment']:[state.robot?.manipulator?'arm':'motion','sensors','control','data','variables','comment'];if(!keys.includes(category))category=keys[0];const nextKey=keys.join('|');if(categoriesKey!==nextKey){categoriesKey=nextKey;$('.ps-categories').innerHTML='<button type="button" data-action="palette" class="ps-palette-toggle" title="Открыть или скрыть набор блоков" aria-label="Открыть или скрыть набор блоков">'+icon('palette')+'</button>'+keys.map(key=>`<button type="button" data-category="${key}" class="${category===key?'is-active':''}" aria-pressed="${category===key}" title="${categoryInfo[key][0]}" aria-label="${categoryInfo[key][0]}"><i style="background:${categoryInfo[key][1]}"></i><span>${categoryInfo[key][0]}</span></button>`).join('');}for(const button of $('.ps-categories').querySelectorAll('[data-category]')){const active=button.dataset.category===category;if(button.classList.contains('is-active')!==active)button.classList.toggle('is-active',active);if(button.getAttribute('aria-pressed')!==String(active))button.setAttribute('aria-pressed',String(active));}engine?.setRobot(state.robot);engine?.setControl(p.control);engine?.setCategory(category);}
  function renderExamples(){
    const p=program(),items=PROGRAM_EXAMPLES_V21,key=items.map(item=>item.id).join('|')+'|'+p.control;
    if(key===examplesKey)return;examplesKey=key;
    $('.ps-example-list').innerHTML=exampleLibraryMarkupV24(items.map(item=>item.id==='line'&&p.control==='arduino'?{...item,title:'Линия · входы Arduino'}:item),{descriptionId:examplesDescriptionId});
    hideExampleDescription();
  }
  function hideExampleDescription(){exampleTarget=null;exampleAnchor=null;$('.ps-example-description').hidden=true;}
  function positionExampleDescription(){
    if(!exampleTarget||!exampleAnchor)return;
    const detail=$('.ps-example-description'),bounds=container.getBoundingClientRect(),width=container.clientWidth||bounds.width||900,height=container.clientHeight||bounds.height||600;
    const popupWidth=Math.max(0,Math.min(300,width-16));detail.style.width=popupWidth+'px';
    detail.style.maxHeight=Math.max(0,height-16)+'px';
    const popupHeight=Math.min(detail.offsetHeight||detail.scrollHeight||100,Math.max(0,height-16));
    let x=exampleAnchor.x-bounds.left+14,y=exampleAnchor.y-bounds.top+16;
    if(x+popupWidth>width-8)x=exampleAnchor.x-bounds.left-popupWidth-14;
    if(y+popupHeight>height-8)y=exampleAnchor.y-bounds.top-popupHeight-12;
    detail.style.left=Math.max(8,Math.min(x,width-popupWidth-8))+'px';
    detail.style.top=Math.max(8,Math.min(y,height-popupHeight-8))+'px';
  }
  function exampleDescription(event){
    const button=event.target.closest?.('[data-example]');if(!button||!container.contains(button)||!showExamples)return;
    const detail=$('.ps-example-description'),rect=button.getBoundingClientRect();exampleTarget=button;
    exampleAnchor=event.type.startsWith('pointer')&&Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)?{x:event.clientX,y:event.clientY}:{x:rect.left+Math.min(rect.width,32),y:rect.bottom};
    detail.textContent=button.dataset.description||'';detail.hidden=!detail.textContent;positionExampleDescription();
  }
  function exampleExit(event){const button=event.target.closest?.('[data-example]');if(button&&button===exampleTarget&&!button.contains(event.relatedTarget))hideExampleDescription();}
  function toggleExamples(value=!showExamples,{restoreFocus=false}={}){
    showExamples=value;$('.ps-examples').hidden=!value;$('[data-action="examples"]').setAttribute('aria-expanded',String(value));
    if(value){closeExampleDetails();toggleHelp(false);toggleCodeSettings(false);renderExamples();const first=visibleExampleItems()[0];if(first){first.tabIndex=0;first.focus();}}
    else{hideExampleDescription();if(restoreFocus)$('[data-action="examples"]').focus();}
  }
  function outsideExamples(event){if(showExamples&&!$('.ps-examples').contains(event.target)&&!$('[data-action="examples"]').contains(event.target))toggleExamples(false);if(showHelp&&!$('.ps-help').contains(event.target)&&!$('[data-action="help"]').contains(event.target))toggleHelp(false);if(showCodeSettings&&!$('.ps-code-settings').contains(event.target)&&!$('[data-action="code-settings"]').contains(event.target))toggleCodeSettings(false);}
  function closeExampleDetails(){selectedExampleV25=null;exampleDetailsKey='';$('.ps-example-details').hidden=true;}
  function openExampleDetails(id){
    toggleExamples(false);toggleHelp(false);toggleCodeSettings(false);hideCompletions();
    selectedExampleV25=id;renderExampleDetails(true);
  }
  function renderExampleDetails(focus=false){
    const item=PROGRAM_EXAMPLES_V21.find(item=>item.id===selectedExampleV25);if(!item)return;
    const details=programExampleDetailsV25(item,{robot:state.robot,control:program().control}),task=programFullTaskSummaryV25(item,{robot:state.robot,control:program().control,mode:program().mode}),key=JSON.stringify([item.id,details,task]);
    if(key===exampleDetailsKey){if(focus)$('[data-action="example-close"]').focus();return;}exampleDetailsKey=key;
    const panel=$('.ps-example-details'),active=panel.contains(container.ownerDocument.activeElement)?container.ownerDocument.activeElement:null,action=active?.dataset.exampleAction,closeFocused=active?.dataset.action==='example-close',scroll=panel.querySelector('.ps-example-details-body')?.scrollTop||0;
    const rows=[['Цель',details.goal],['Сложность',details.difficulty],['Совместимое поле',details.compatibleFields.map(field=>field.label).join('; ')],['Старт',details.preparation],['Сборка и режим',details.assembly+' Режим: '+details.requiredControls.map(value=>value==='arduino'?'Arduino':'Простое управление').join(' или ')+'.'],['Датчики',details.sensors],['Алгоритм',details.algorithm],['Результат',details.result],['Условие остановки',details.stopping]];
    $('.ps-example-details').innerHTML='<header><strong>'+esc(item.title)+'</strong><button type="button" data-action="example-close" aria-label="Закрыть описание примера">×</button></header><div class="ps-example-details-body"><dl>'+rows.map(([name,value])=>'<dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl>'+(details.compatible?'':'<section class="ps-example-incompatible" role="status"><strong>Для открытия программы подготовьте:</strong><ul>'+details.issues.map(issue=>'<li>'+esc(issue.message)+'</li>').join('')+'</ul></section>')+'<section class="ps-example-task-scope"><strong>Полное задание</strong><p>'+esc(task.description)+'</p><p>Обычное открытие программы сохраняет поле, сборку и остальные источники. Ни одно действие не запускает движение.</p></section></div><footer><button type="button" data-example-action="program"'+(details.compatible?'':' disabled')+'>Открыть программу</button><button type="button" data-example-action="lesson"'+(options.onLoadExample?'':' disabled')+'>Загрузить задание целиком</button></footer>';
    panel.hidden=false;panel.querySelector('.ps-example-details-body').scrollTop=scroll;
    if(focus||closeFocused)$('[data-action="example-close"]').focus();else if(action){const button=panel.querySelector('[data-example-action="'+action+'"]');if(!button.disabled)button.focus();else $('[data-action="example-close"]').focus();}
  }
  async function selectExample(id,intent='program'){
    const item=PROGRAM_EXAMPLES_V21.find(item=>item.id===id);if(!item||flush()===false)return false;const p=program(),origin=[robotProgramFamilyV21(state.robot),p.control,p.mode].join('|');
    try{
      if(intent==='lesson'){
        if(!options.onLoadExample||await options.onLoadExample(id,{mode:p.mode,control:p.control,intent:'lesson'})===false)return false;
        if(!disposed){closeExampleDetails();notice='';}return true;
      }
      const details=programExampleDetailsV25(item,{robot:state.robot,control:p.control});if(!details.compatible){openExampleDetails(id);return false;}
      const apply=()=>{
        if(disposed||[robotProgramFamilyV21(state.robot),program().control,program().mode].join('|')!==origin)return false;
        const current=program(),compatibility=programExampleDetailsV25(item,{robot:state.robot,control:current.control});if(!compatibility.compatible){openExampleDetails(id);return false;}
        const workspace=programExampleWorkspaceV21(id,{robot:state.robot,control:current.control,settings:current}),next=replaceProgramSourceV25(current,state.robot,workspace,{mode:current.mode,control:current.control});
        const patch=current.mode==='blocks'?{workspace:next.workspace,workspaces:next.workspaces}:{codeDrafts:next.codeDrafts};
        if(emit(patch,{sourceReplacement:true})===false)return false;loadedSignature='';notice='';if(!disposed)closeExampleDetails();return true;
      };
      if(options.onProgramTransition)return await options.onProgramTransition({kind:'replace',mode:p.mode,control:p.control,label:item.title},apply);
      return apply();
    }catch(error){if(!disposed){notice=error.message;updateTelemetry();}return false;}
  }
  function renderHelp(){
    const p=program(),language=p.mode==='blocks'?p.editorLayout.learningLanguage:p.mode,capabilities=programSensorCapabilitiesV20(state.robot),key=JSON.stringify([p.mode,p.control,language,state.robot?.manipulator?.kind,capabilities]);
    if(key===helpKey)return;helpKey=key;
    const entries=programCommandReferenceV17(p.control,language,state.robot),byCommand=name=>entries.find(entry=>entry.command===name),arduinoDrive=p.control==='arduino'&&!state.robot?.manipulator;
    const movement=arduinoDrive?['pinMode','digitalWrite','analogWrite'].map(byCommand).filter(Boolean):entries.filter(entry=>entry.category==='robot').slice(0,3);
    const lineInputs=p.control==='arduino'&&capabilities.line?['analogRead','digitalRead'].map(byCommand).filter(Boolean):[];
    const sensors=[...lineInputs,...entries.filter(entry=>entry.category==='sensors')].slice(0,4),keyboard=entries.find(entry=>entry.id==='key_pressed');
    const motorPins=arduinoDrive?`ШИМ скорости: D${ROBOT_PIN_MAP.leftPwm} — левый мотор, D${ROBOT_PIN_MAP.rightPwm} — правый. Направление: D${ROBOT_PIN_MAP.leftIn1}/D${ROBOT_PIN_MAP.leftIn2} — левый, D${ROBOT_PIN_MAP.rightIn1}/D${ROBOT_PIN_MAP.rightIn2} — правый. Настройте эти выводы как OUTPUT.`:'';
    const commands=list=>list.map(entry=>'<div class="ps-help-command"><strong>'+esc(entry.title)+'</strong><code>'+esc(entry.signature)+'</code>'+(p.control==='simple'&&entry.example&&entry.example!==entry.signature?'<pre class="ps-help-sample">'+esc(entry.example)+'</pre>':'')+'<p>'+esc(entry.limits)+'</p></div>').join('');
    const start=p.mode==='blocks'?'Начальный стек выполняется один раз, постоянный — повторяется. Коснитесь блока в наборе или выберите его клавишей Tab и нажмите Enter: команда добавится после выбранной команды либо внутрь выбранного контейнера. Без выбора она добавится в начальный стек. Числа и списки редактируются отдельно; блоки также можно перетаскивать. Отдельно лежащие цепочки не исполняются.':'setup() выполняется один раз, loop() повторяется. Запуск исполняет текст выбранного языка. Ошибка останавливает приводы и показывает строку программы. Tab и Shift+Tab меняют отступы, Ctrl+/ переключает комментарий. Эти же действия доступны в «Вид кода» на телефоне.';
    const echoExample=p.control==='simple'?'<details class="ps-help-example"><summary>Опыт с монитором порта</summary><p>Запустите программу и отправьте букву A. В журнале появятся 42 при старте, затем 65 и 10 — байты буквы и перевода строки.</p><p>В блоках поместите «Вывести значение 42» в начало. В «Повторять всегда» добавьте «Если» с условием «Доступно байтов &gt; 0». Внутри выведите прочитанный байт. После условия добавьте ожидание 0,02 с.</p><pre>'+esc(serialEchoExampleV29(language))+'</pre></details>':'';
    const output=language==='python'?'print(value)':'Serial.println(value);';
    $('.ps-help').innerHTML='<header><span>'+icon('reference')+'<strong>Команды и выполнение</strong></span><button type="button" class="ps-icon" data-action="help-close" aria-label="Закрыть справку" title="Закрыть справку">'+icon('close')+'</button></header><div class="ps-help-content"><div class="ps-help-mode">'+esc((p.mode==='blocks'?'Блоки · примеры '+(language==='cpp'?'C++':'Python'):(language==='cpp'?'C++':'Python'))+' · '+(p.control==='arduino'?'Arduino':'простое управление'))+'</div><div class="ps-help-grid"><section><h3>'+icon('learning')+'Запуск</h3><p>'+esc(start)+'</p><p>Условия и циклы находятся в «Управлении». Добавляйте ожидание, чтобы программа успевала получать новые показания.</p></section><section><h3>'+icon('motor')+(state.robot?.manipulator?'Суставы и инструмент':'Моторы и выводы')+'</h3>'+commands(movement)+(motorPins?'<p>'+esc(motorPins)+'</p>':'')+'</section><section><h3>'+icon('sensor')+'Датчики</h3>'+(sensors.length?commands(sensors):'<p>В этой сборке нет доступных датчиков. Установите модуль в разделе «Робот».</p>')+'</section><section><h3>'+icon('serial')+'Монитор порта</h3><p>'+(p.mode==='blocks'?'Блок «Вывести значение» показывает результат вычисления.':'Передайте значение команде вывода:')+'</p><code>'+esc(output)+'</code><p>'+(p.control==='simple'?'Первый вывод открывает монитор. Он хранит последние 40 строк. Enter отправляет строку и перевод строки в буфер на 256 байт UTF-8. available возвращает число байтов, read снимает один байт или возвращает −1. Прокрутите журнал вверх, чтобы приостановить автопрокрутку.':'Первый вывод открывает монитор. В нём сохраняются последние 40 строк; после закрытия можно открыть его кнопкой с экраном.')+'</p>'+(keyboard?'<div class="ps-help-command"><strong>Клавиши задаёт программа</strong><code>'+esc(keyboard.signature)+'</code><p>Проверяйте нужную клавишу в условии и задавайте действие моторов. Экранные кнопки передают эти же сигналы.</p></div>':'')+'</section></div>'+echoExample+'<p class="ps-help-note">Python и C++ исполняются в учебном подмножестве. Доступные команды соответствуют выбранному роботу и установленным датчикам.</p>'+(p.mode!=='blocks'?'<button type="button" class="ps-help-reference" data-action="help-reference">'+icon('reference')+'Открыть справочник команд</button>':'')+'</div>';
  }
  function toggleHelp(value=!showHelp,{restoreFocus=false}={}){
    if(value){closeExampleDetails();toggleExamples(false);toggleCodeSettings(false);hideCompletions();renderHelp();}
    showHelp=value;$('.ps-help').hidden=!value;$('[data-action="help"]').setAttribute('aria-expanded',String(value));
    if(value)$('[data-action="help-close"]').focus();else if(restoreFocus)$('[data-action="help"]').focus();
  }
  function toggleCodeSettings(value=!showCodeSettings,{restoreFocus=false}={}){
    if(value){closeExampleDetails();toggleExamples(false);toggleHelp(false);hideCompletions();}
    if(!value&&showCodeSettings)commitCodeFontSize(true);
    showCodeSettings=value;$('.ps-code-settings').hidden=!value;$('[data-action="code-settings"]').setAttribute('aria-expanded',String(value));
    for(const button of $('.ps-code-edit-actions').querySelectorAll('[data-code-edit="undo"],[data-code-edit="redo"]'))button.disabled=typeof textArea.ownerDocument.execCommand!=='function';
    if(value)$('[data-code-font-size]').focus();else if(restoreFocus)$('[data-action="code-settings"]').focus();
  }
  function visibleExampleItems(){
    const host=$('.ps-example-list'),buttons=new Set(visibleExampleButtonsV24(host));
    return [...host.querySelectorAll('summary,[data-example]')].filter(element=>{
      if(element.matches('[data-example]'))return buttons.has(element);
      for(let parent=element.parentElement?.parentElement;parent&&parent!==host;parent=parent.parentElement)if(parent.matches('details')&&!parent.open)return false;
      return true;
    });
  }
  function toggleSerial(value=!showSerial,{manual=false}={}){
    if(manual)serialOpenedForRun=true;
    showSerial=value;$('.ps-monitor').hidden=!value;$('.ps-serial').hidden=!value;$('[data-action="serial"]').setAttribute('aria-pressed',String(value));
  }
  function positionMonitor(){const footer=$('.ps-footer'),bottom=footer.hidden?6:footer.getBoundingClientRect().height+6;container.style.setProperty('--ps-monitor-bottom',bottom+'px');}
  function updateTelemetry(){
    const runtime=state.sim?.programRuntime,error=notice||runtime?.error||'',running=!!state.sim?.running,paused=!!state.sim?.paused,clock=Number(runtime?.clock??state.sim?.time)||0;
    if(!runtime||clock<lastSerialClock||(running&&!lastSerialRunning&&!lastSerialPaused))serialOpenedForRun=false;
    if(runtime?.serial?.length&&!serialOpenedForRun){serialOpenedForRun=true;toggleSerial(true);}
    lastSerialClock=clock;lastSerialRunning=running;lastSerialPaused=paused;
    const diagnostic=runtime?.diagnostics?.find(item=>item.line),nextLine=error&&program().mode!=='blocks'?(Number(diagnostic?.line)||Number(/Строка (\d+):/.exec(error)?.[1])||0):0;
    const key=error+'|'+showSerial+'|'+nextLine;if(key!==lastTelemetryKey){lastTelemetryKey=key;$('.ps-status').textContent=error;$('.ps-status').classList.toggle('is-error',!!error);$('.ps-footer').hidden=!error;const jump=$('[data-action="error-line"]');jump.hidden=!nextLine;jump.textContent='Строка '+nextLine;if(errorLine!==nextLine){errorLine=nextLine;highlightCode();}positionMonitor();}
    const content=showSerial?(runtime?.serial?.join('\n')||''):lastSerialContent;
    if(content!==lastSerialContent){lastSerialContent=content;const serial=$('.ps-serial');const follow=serial.scrollHeight-serial.scrollTop-serial.clientHeight<8;serial.textContent=content;if(follow)serial.scrollTop=serial.scrollHeight;$('.ps-monitor-empty').hidden=!!content;$('.ps-monitor-count').textContent=content?String(runtime.serial.length):'';}
    engine?.highlight(running?runtime?.activeId:null);
  }
  function applyLayout(){const raw=layoutDraft||program().editorLayout,actual=programLayoutV17(raw,container.clientWidth||900),key=JSON.stringify([raw,container.clientWidth,showReference]);if(key===lastLayoutKey)return;lastLayoutKey=key;container.style.setProperty('--ps-category-width',actual.categoryWidth+'px');container.style.setProperty('--ps-reference-width',actual.referenceWidth+'px');container.style.setProperty('--ps-code-font-size',actual.codeFontSize+'px');container.style.setProperty('--ps-code-line-height',(Math.round(actual.codeFontSize*1.6*10)/10)+'px');container.style.setProperty('--ps-code-font-family',PROGRAM_CODE_FONTS_V24.find(font=>font.id===actual.codeFont).family);const fontSizeInput=$('[data-code-font-size]');if(fontSizeInput.ownerDocument.activeElement!==fontSizeInput)fontSizeInput.value=actual.codeFontSize;$('[data-code-font]').value=actual.codeFont;syncCodeScroll();container.classList.toggle('ps-categories-icons',actual.categoryWidth<54);container.classList.toggle('ps-reference-open',showReference);for(const handle of container.querySelectorAll('[data-resize]'))handle.setAttribute('aria-valuenow',String(actual[handle.dataset.resize]));const scale=$('[data-action="palette-reset"]');scale.textContent=Math.round(raw.paletteScale*100)+'%';$('[data-action="sound"]').setAttribute('aria-pressed',String(raw.sound));engine?.setLayout(raw);}
  function saveLayout(patch){layoutDraft={...(layoutDraft||program().editorLayout),...patch};applyLayout();}
  function commitLayout(){if(!layoutDraft)return;const next=normalizeProgramUiV17({editorLayout:layoutDraft}).editorLayout;layoutDraft=null;emit({editorLayout:next});}
  function commitCodeFontSize(final=false){
    const input=$('[data-code-font-size]'),raw=input.value.trim(),value=Number(raw),current=program().editorLayout.codeFontSize;
    // Persist a complete valid number on input, before a running scene or a
    // resize can refresh the editor. Leave partial typing ("", "1") untouched.
    if(!final&&(!raw||!Number.isInteger(value)||value<12||value>22))return;
    const size=raw&&Number.isFinite(value)?Math.max(12,Math.min(22,Math.round(value))):current;
    if(size!==current){saveLayout({codeFontSize:size});commitLayout();}
    if(final)input.value=String(size);
  }
  function syncCodeScroll(){const highlight=$('.ps-code-highlight');highlight.scrollTop=textArea.scrollTop;highlight.scrollLeft=textArea.scrollLeft;$('.ps-code-lines').scrollTop=textArea.scrollTop;if(completion)positionCompletions();}
  function highlightCode(){
    const lines=tokenizeProgramSourceV18(textArea.value,program().mode);
    $('.ps-code-highlight').innerHTML=lines.map((tokens,index)=>'<span class="ps-source-line'+(index+1===errorLine?' is-error':'')+'" data-code-line="'+(index+1)+'">'+tokens.map(token=>'<span class="ps-token-'+token.kind+'">'+esc(token.text)+'</span>').join('')+'</span>').join('\n')+'\n';
    $('.ps-code-lines').innerHTML=lines.map((_,index)=>'<span'+(index+1===errorLine?' class="is-error"':'')+'>'+(index+1)+'</span>').join('\n')+'\n';syncCodeScroll();
  }
  function renderReference(){
    hideCompletions();referenceEntries=programCommandReferenceV17(program().control,program().mode,state.robot);
    const filtered=filterProgramReferenceV17(referenceEntries,referenceQuery),expanded=new Set(program().editorLayout.referenceExpanded),searching=!!referenceQuery.trim();
    $('.ps-reference-list').innerHTML=groupProgramReferenceV24(filtered).map(group=>'<details class="ps-reference-category" data-reference-category="'+group.id+'"'+(searching||expanded.has(group.id)?' open':'')+'><summary><span>'+esc(group.title)+'</span><small>'+group.entries.length+'</small></summary><div class="ps-reference-category-items">'+group.entries.map(entry=>`<article class="ps-reference-item"><button type="button" draggable="true" data-snippet="${esc(entry.id)}" title="Вставить пример с готовыми аргументами"><strong>${esc(entry.title)}</strong><code>${esc(entry.signature)}</code></button><details class="ps-reference-detail"><summary>Пример и условия</summary><p>${esc(entry.limits)}</p><pre>${esc(entry.example)}</pre></details></article>`).join('')+'</div></details>').join('')||'<p class="ps-reference-empty">Команда не найдена</p>';
  }
  function referenceToggle(event){
    if(disposed||referenceQuery.trim()||!event.target.matches?.('[data-reference-category]'))return;
    const next=[...$('.ps-reference-list').querySelectorAll('[data-reference-category][open]')].map(group=>group.dataset.referenceCategory),prior=program().editorLayout.referenceExpanded;
    if(next.join('|')!==prior.join('|')){saveLayout({referenceExpanded:next});commitLayout();}
  }
  function expandReference(expanded){
    referenceQuery='';$('.ps-reference-search input').value='';
    saveLayout({referenceExpanded:expanded?groupProgramReferenceV24(referenceEntries).map(group=>group.id):[]});commitLayout();renderReference();
  }
  function focusErrorLine(){
    if(!errorLine||program().mode==='blocks')return;
    const lines=textArea.value.split('\n'),index=Math.min(errorLine,lines.length)-1,from=lines.slice(0,index).reduce((sum,line)=>sum+line.length+1,0);
    textArea.focus();textArea.setSelectionRange(from,from+lines[index].length);
    const style=textArea.ownerDocument.defaultView.getComputedStyle(textArea),height=parseFloat(style.lineHeight)||program().editorLayout.codeFontSize*1.6;
    textArea.scrollTop=Math.max(0,(index-2)*height);syncCodeScroll();hideCompletions();
  }
  function renderLearning(){
    const p=program(),enabled=p.mode==='blocks'&&p.control==='simple'&&p.editorLayout.learning,language=p.editorLayout.learningLanguage,chrome=[enabled,p.control,language].join('|');
    if(chrome!==lastLearningChrome){lastLearningChrome=chrome;$('.ps-learning').hidden=!enabled;container.classList.toggle('ps-learning-open',enabled);const button=$('.ps-block-tools [data-action="learning"]');button.hidden=p.control!=='simple';button.setAttribute('aria-pressed',String(enabled));$('[data-learning-language]').value=language;engine?.resize();}
    if(!enabled)return;
    const doc=currentWorkspace(),key=[language,keyFor(doc),state.robot?.manipulator?.kind].join('|');
    if(key===lastLearningKey)return;
    lastLearningKey=key;
    const source=programLearningSourceV19({...p,workspace:doc},state.robot,language);
    const lines=tokenizeProgramSourceV18(source,language);
    $('.ps-learning-code').innerHTML=lines.map(tokens=>tokens.map(token=>`<span class="ps-token-${token.kind}">${esc(token.text)}</span>`).join('')).join('\n');
    $('.ps-learning-lines').textContent=lines.map((_,index)=>index+1).join('\n');
    $('.ps-learning-count').textContent=lines.length+' стр.';
    $('.ps-learning-code').setAttribute('aria-label','Код '+(language==='cpp'?'C++':'Python')+' из блоков, только чтение');
  }
  // An executing arm can change its tool; that feedback must not rewrite the source being shown.
  function renderSource(force=false){
    if(!state.sim?.running&&!state.sim?.paused)sourceTool=state.robot?.manipulator?.tool;
    const p=program(),doc=currentWorkspace(),key=[p.control,p.mode,p.textStartMode,keyFor(doc),state.robot?.manipulator?.kind,state.robot?.parts?.sensor,state.robot?.parts?.lineSensor,state.robot?.lineSensorCount,sourceTool].join('|'),nextCodeKey=programCodeKeyV17(p,state.robot);
    const draft=p.codeDrafts?.[nextCodeKey],prepared=state.sim?.running||state.sim?.paused?getPreparedSourceProgramV17(state):null,runtimeSource=!draft&&prepared?.language===p.mode?prepared.source:null;
    // A view change may normalize the model into new objects while an edit is
    // still rejected by its size budget or host. Keep that visible buffer and
    // native selection until it is accepted or this source is explicitly replaced.
    const changedSource=nextCodeKey!==codeKey;
    if(changedSource)rememberSourceView();
    const keepBuffer=!force&&!changedSource&&textArea.value!==sourceText&&draft?.text===lastSourceDraft?.text&&draft?.generatedFrom===lastSourceDraft?.generatedFrom;
    codeKey=nextCodeKey;
    const generationChanged=lastCodeKey!==key||lastRuntimeSource!==runtimeSource||force;
    if(generationChanged){lastCodeKey=key;lastRuntimeSource=runtimeSource;const sourceRobot=state.robot?.manipulator?{...state.robot,manipulator:{...state.robot.manipulator,tool:sourceTool}}:state.robot;generatedText=runtimeSource??generateStudioEditorSourceV29({...p,workspace:doc},sourceRobot,p.mode);generatedHash=programSourceFingerprintV17(generatedText);}
    if(generationChanged||lastSourceDraft!==draft){lastSourceDraft=draft;if(!keepBuffer){sourceText=draft?.text??(p.textStartMode==='blank'?'':generatedText);if(textArea.value!==sourceText){hideCompletions();textArea.value=sourceText;}}highlightCode();$('[data-action="regenerate"]').hidden=false;$('.ps-code-note').hidden=true;$('[data-action="regenerate"]').title='Заменить черновик кодом текущих блоков';}
    if(changedSource){const saved=sourceViewsV25.get(state)?.get(codeKey);if(saved?.fingerprint===programSourceFingerprintV17(textArea.value)){textArea.setSelectionRange(saved.start,saved.end,saved.direction);textArea.scrollTop=saved.top;textArea.scrollLeft=saved.left;syncCodeScroll();}}
    const refKey=[p.mode,p.control,state.robot?.manipulator?.kind,state.robot?.parts?.sensor,state.robot?.parts?.lineSensor,state.robot?.lineSensorCount,JSON.stringify(programSensorCapabilitiesV20(state.robot))].join('|');if(referenceKey!==refKey){referenceKey=refKey;renderReference();}
  }
  function rememberSourceView(){if(!codeKey||textArea.value!==sourceText)return;let sources=sourceViewsV25.get(state);if(!sources){sources=new Map();sourceViewsV25.set(state,sources);}sources.set(codeKey,{fingerprint:programSourceFingerprintV17(textArea.value),start:textArea.selectionStart,end:textArea.selectionEnd,direction:textArea.selectionDirection,top:textArea.scrollTop,left:textArea.scrollLeft});}
  function setState(next){if(disposed)return;state=next;const p=program();for(const element of container.querySelectorAll('.ps-serial-input,[data-serial-feedback],[data-action="serial-clear"],[data-action="serial-copy"]'))element.hidden=p.control!=='simple';const doc=currentWorkspace(),arm=state.robot?.manipulator?.kind||'';const capabilityKey=JSON.stringify(programSensorCapabilitiesV20(state.robot));if(control!==p.control+'|'+arm+'|'+capabilityKey){control=p.control+'|'+arm+'|'+capabilityKey;category='';updateCategories();}const nextChrome=[p.mode,p.control,arm,!!p.cppCustom].join('|');if(chromeKey!==nextChrome){chromeKey=nextChrome;$('.ps-body').hidden=p.mode!=='blocks';$('.ps-source').hidden=p.mode==='blocks';$('.ps-block-tools').hidden=p.mode!=='blocks';$('.ps-examples').hidden=!showExamples;$('.ps-source-actions').hidden=p.mode==='blocks';$('[data-code-edit-actions]').hidden=p.mode==='blocks';const representation=$('[data-representation]');representation.value=p.control+':'+p.mode;textArea.setAttribute('aria-label',p.mode==='python'?'Код Python':'Код C++');textArea.dataset.language=p.mode;representation.title='Язык и управление: '+representation.selectedOptions[0].textContent;$('[data-action="download-legacy"]').hidden=!p.cppCustom;hideCompletions();}
    if(showHelp)renderHelp();if(selectedExampleV25)renderExampleDetails();renderExamples();applyLayout();if(p.mode==='blocks'){ensureEngine();if(engine&&lastDocument!==doc){const signature=keyFor(doc);if(signature!==loadedSignature){engine.setControl(p.control);engine.load(doc);lastNativeSignature=keyFor(engine.save());loadedSignature=signature;}lastDocument=doc;}if(previousMode!==p.mode)engine?.resize();}else renderSource();renderLearning();previousMode=p.mode;updateTelemetry();}
  function saveText(){
    const text=textArea.value;
    try{
      if(text.length>1_000_000)throw Error('Текст программы превышает 1 000 000 символов');
      const p=program(),drafts={...p.codeDrafts},existing=drafts[codeKey];
      if(text===generatedText&&p.textStartMode!=='blank')delete drafts[codeKey];else drafts[codeKey]={text,generatedFrom:existing?.generatedFrom||generatedHash};
      // Validate every independent draft before the host can mutate its model.
      // sourceText is the last accepted buffer, not merely the last input event.
      const validated=normalizeProgramUiV17({codeDrafts:drafts}).codeDrafts;
      if(emit({codeDrafts:validated})===false)throw Error('Не удалось сохранить черновик в проекте. Текст остаётся в редакторе.');
      sourceText=text;notice='';highlightCode();updateTelemetry();$('[data-action="regenerate"]').hidden=false;return true;
    }catch(error){notice=error?.message||'Не удалось сохранить черновик в проекте. Текст остаётся в редакторе.';highlightCode();updateTelemetry();return false;}
  }
  function applySourceEdit(change){
    if(!change)return false;
    const previous=textArea.value;applyingTextEdit=true;
    try{applyProgramTextEditV18(textArea,change);}finally{applyingTextEdit=false;}
    hideCompletions();if(textArea.value!==previous)saveText();return true;
  }
  function insertSnippet(snippet,position=textArea.selectionStart){const end=position===textArea.selectionStart?textArea.selectionEnd:position,placement=referenceEntries.find(entry=>entry.example===snippet)?.placement;applySourceEdit(programSnippetEditV18(textArea.value,snippet,position,end,program().mode,placement));if(container.clientWidth<540&&showReference)toggleReference(false);}
  function codeEditAction(action){
    if(program().mode==='blocks')return;
    toggleCodeSettings(false);
    if(action==='command'){toggleReference(true);$('.ps-reference-search input').focus();return;}
    if(action==='undo'||action==='redo'){
      const before=textArea.value;textArea.focus();applyingTextEdit=true;
      try{textArea.ownerDocument.execCommand?.(action,false);}catch{notice='Отмена текста недоступна в этом браузере. Используйте системную команду отмены.';updateTelemetry();}finally{applyingTextEdit=false;}
      hideCompletions();if(textArea.value!==before)saveText();return;
    }
    const args=[textArea.value,textArea.selectionStart,textArea.selectionEnd],change=action==='comment'?programCommentEditV24(...args,program().mode):programKeyboardEditV18(...args,'Tab',action==='outdent',program().mode);
    applySourceEdit(change);
  }
  function hideCompletions(){completion=null;$('.ps-completions').hidden=true;textArea.setAttribute('aria-expanded','false');textArea.removeAttribute('aria-activedescendant');}
  function completionIsCurrent(){return completion&&completion.source===textArea.value&&completion.caret===textArea.selectionStart&&completion.caret===textArea.selectionEnd&&completion.key===programCodeKeyV17(program(),state.robot);}
  function selectionChanged(){if(completion&&!completionIsCurrent())hideCompletions();}
  function positionCompletions(){const list=$('.ps-completions'),box=$('.ps-text-editor'),style=textArea.ownerDocument.defaultView.getComputedStyle(textArea),fontSize=parseFloat(style.fontSize)||14,lineHeight=parseFloat(style.lineHeight)||fontSize*1.55,lines=textArea.value.slice(0,textArea.selectionStart).split('\n'),width=box.clientWidth||container.clientWidth||800,height=box.clientHeight||360,padding=parseFloat(style.paddingLeft)||48,listWidth=Math.max(0,Math.min(390,width-16));const x=padding+lines.at(-1).length*fontSize*.61-textArea.scrollLeft,y=(parseFloat(style.paddingTop)||12)+lines.length*lineHeight-textArea.scrollTop,maxHeight=Math.min(210,height-16);list.style.width=listWidth+'px';list.style.left=Math.max(8,Math.min(x,width-listWidth-8))+'px';list.style.maxHeight=maxHeight+'px';list.style.top=Math.max(8,Math.min(y,height-maxHeight-8))+'px';}
  function showCompletions(){if(program().mode==='blocks'||textArea.selectionStart!==textArea.selectionEnd){hideCompletions();return;}const found=programCompletionsV18(textArea.value,textArea.selectionStart,program().mode,referenceEntries);completion=found?{...found,source:textArea.value,key:programCodeKeyV17(program(),state.robot)}:null;completionIndex=0;if(!completion){hideCompletions();return;}const list=$('.ps-completions');list.innerHTML=completion.items.map((item,index)=>`<button type="button" role="option" data-completion="${index}" aria-selected="${index===0}"><code>${esc(item.label)}</code><span>${esc(item.detail)}</span></button>`).join('');list.hidden=false;textArea.setAttribute('aria-expanded','true');positionCompletions();}
  function acceptCompletion(index){if(!completionIsCurrent()){hideCompletions();return false;}const entry=completion.items[index];if(!entry)return false;const change=programCompletionEditV18(textArea.value,completion.from,completion.to,entry,program().mode);return applySourceEdit(change);}
  function toggleReference(value=!showReference){showReference=value;$('.ps-reference').hidden=!value;$('.ps-reference-resizer').hidden=!value;$('[data-action="reference"]').setAttribute('aria-expanded',String(value));applyLayout();}
  async function regenerateSource(){
    if(flush()===false)return false;
    const p=program(),origin=[robotProgramFamilyV21(state.robot),p.control,p.mode].join('|');
    const apply=()=>{
      if(disposed||[robotProgramFamilyV21(state.robot),program().control,program().mode].join('|')!==origin)return false;
      try{const drafts=normalizeProgramUiV17({codeDrafts:{...program().codeDrafts,[codeKey]:{text:generatedText,generatedFrom:generatedHash}}}).codeDrafts;if(emit({codeDrafts:drafts},{sourceReplacement:true})===false)throw Error('Не удалось заменить черновик. Введённый текст остаётся в редакторе.');notice='';renderSource(true);return true;}catch(error){notice=error.message;updateTelemetry();return false;}
    };
    if(options.onProgramTransition)return options.onProgramTransition({kind:'replace',mode:p.mode,control:p.control,label:'Код текущих блоков'},apply);
    if(textArea.value&&globalThis.confirm&&!confirm('Заменить этот текст текущим кодом из блоков?'))return false;
    return apply();
  }
  async function changeRepresentation(value){
    const match=/^(simple|arduino):(blocks|python|cpp)$/.exec(value);if(!match)return false;const nextControl=match[1],nextMode=match[2];
    const p=program(),origin=[robotProgramFamilyV21(state.robot),p.control,p.mode].join('|');$('[data-representation]').value=p.control+':'+p.mode;
    if(flush()===false)return false;if(p.control===nextControl&&p.mode===nextMode)return true;
    const apply=({program:restored}={})=>{
      if(disposed||[robotProgramFamilyV21(state.robot),program().control,program().mode].join('|')!==origin)return false;
      const current=program(),base=restored||current,sourcePatch=restored?(p.mode==='blocks'?{workspace:base.workspace,workspaces:base.workspaces}:{codeDrafts:base.codeDrafts}):{};
      const patch=current.control===nextControl?{}:switchProgramControlV14({...base,workspace:base.workspace||currentWorkspace()},nextControl,state.robot);
      return emit({...sourcePatch,...patch,mode:nextMode},{sourceReplacement:!!restored});
    };
    try{return options.onProgramTransition?await options.onProgramTransition({kind:'representation',mode:p.mode,control:p.control,nextMode,nextControl},apply):apply();}
    catch(error){if(!disposed){notice=error.message;updateTelemetry();}return false;}
    finally{if(!disposed)$('[data-representation]').value=program().control+':'+program().mode;}
  }
  async function click(event){if(event.target===textArea){hideCompletions();return;}const button=event.target.closest('button');if(!button||(!container.contains(button)&&!toolbar.contains(button)))return;event.stopPropagation();if(button.dataset.codeEdit){codeEditAction(button.dataset.codeEdit);return;}if(button.dataset.example){openExampleDetails(button.dataset.example);return;}if(button.dataset.exampleAction){await selectExample(selectedExampleV25,button.dataset.exampleAction);return;}if(button.dataset.exampleExpand){setExampleFoldersExpandedV24($('.ps-example-list'),button.dataset.exampleExpand==='all');hideExampleDescription();return;}if(button.dataset.category){
      if(category===button.dataset.category&&$('[data-action="palette"]').getAttribute('aria-expanded')==='true'){engine?.togglePalette();return;}
      category=button.dataset.category;updateCategories();return;
    }if(button.dataset.snippet){const entry=referenceEntries.find(e=>e.id===button.dataset.snippet);if(entry)insertSnippet(entry.example);return;}if(button.dataset.completion!=null){acceptCompletion(Number(button.dataset.completion));return;}
    switch(button.dataset.action){case 'example-close':closeExampleDetails();$('[data-action="examples"]').focus();break;case 'code-settings':toggleCodeSettings();break;case 'code-settings-close':toggleCodeSettings(false,{restoreFocus:true});break;case 'reference-expand':expandReference(true);break;case 'reference-collapse':expandReference(false);break;case 'error-line':focusErrorLine();break;case 'help':toggleHelp();break;case 'help-close':toggleHelp(false,{restoreFocus:true});break;case 'help-reference':toggleHelp(false);toggleReference(true);$('.ps-reference-search input').focus();break;case 'learning':saveLayout({learning:!program().editorLayout.learning});commitLayout();engine?.resize();break;case 'examples':toggleExamples();break;case 'palette':engine?.togglePalette();break;case 'undo':engine?.undo();break;case 'redo':engine?.undo(true);break;case 'fit':engine?.fit();break;case 'serial':toggleSerial(!showSerial,{manual:true});updateTelemetry();break;case 'serial-send':{
      const input=$('[data-serial-input]'),send=program().mode==='blocks'?sendBlockSerialV29:sendSourceSerialV29;
      const sent=send(state,input.value+'\n');if(sent)input.value='';
      $('[data-serial-feedback]').textContent=sent?'Отправлено':'Порт закрыт или входной буфер заполнен.';break;
    }case 'serial-copy':try{await navigator.clipboard.writeText(lastSerialContent);if(disposed)return;$('[data-serial-feedback]').textContent='Журнал скопирован';}catch{if(disposed)return;$('[data-serial-feedback]').textContent='Выделите журнал и скопируйте вручную.';}break;
    case 'serial-clear':if(program().control!=='simple')break;(program().mode==='blocks'?clearBlockSerialV29:clearSourceSerialV29)(state);if(state.sim?.programRuntime)state.sim.programRuntime.serial=[];updateTelemetry();break;
    case 'serial-close':toggleSerial(false,{manual:true});$('[data-action="serial"]').focus();break;case 'reference':toggleReference();break;case 'palette-smaller':saveLayout({paletteScale:Math.max(.7,program().editorLayout.paletteScale-.1)});commitLayout();break;case 'palette-larger':saveLayout({paletteScale:Math.min(1.4,program().editorLayout.paletteScale+.1)});commitLayout();break;case 'palette-reset':saveLayout({paletteScale:1});commitLayout();break;case 'sound':saveLayout({sound:!program().editorLayout.sound});commitLayout();break;case 'download-legacy':downloadText('robot-original.ino',legacyProgramCodeV14(program()));break;case 'download-code':downloadText(program().mode==='cpp'?(textArea.value.startsWith('// ASA Robotics Studio · C++ / API симулятора')?'robot-simulator.cpp':'robot.ino'):'robot.py',textArea.value);break;case 'regenerate':await regenerateSource();break;case 'copy-code':try{await navigator.clipboard.writeText(textArea.value);copyFeedback(button,true);}catch{textArea.focus();textArea.select();document.execCommand?.('copy');copyFeedback(button,false);}break;}
  }
  function copyFeedback(button,copied){if(disposed)return;clearTimeout(copyFeedbackTimer);button.innerHTML=icon(copied?'check':'copy-code');const label=copied?'Код скопирован':'Код выделен для копирования';button.title=label;button.setAttribute('aria-label',label);copyFeedbackTimer=setTimeout(()=>{if(disposed)return;button.innerHTML=icon('copy-code');button.title='Копировать код';button.setAttribute('aria-label','Копировать код');},1500);}
  function change(event){const element=event.target;if(element.matches('[data-representation]')){event.stopPropagation();toggleExamples(false);changeRepresentation(element.value);return;}if(element.matches('[data-learning-language]')){saveLayout({learningLanguage:element.value});commitLayout();}else if(element.matches('[data-code-font-size]')){event.stopPropagation();commitCodeFontSize(true);}else if(element.matches('[data-code-font]')){saveLayout({codeFont:element.value});commitLayout();}}

  function beforeinput(event){
    if(event.target!==textArea||applyingTextEdit||event.isComposing||!event.cancelable)return;
    const key=['insertLineBreak','insertParagraph'].includes(event.inputType)?'Enter':event.inputType==='deleteContentBackward'?'Backspace':event.inputType==='insertText'&&event.data?.length===1?event.data:null;
    if(!key)return;
    const args=[textArea.value,textArea.selectionStart,textArea.selectionEnd],change=key==='Enter'?programKeyboardEditV18(...args,key,false,program().mode):programPairEditV24(...args,key,program().mode);
    if(change){event.preventDefault();event.stopPropagation();applySourceEdit(change);}
  }
  function input(event){if(event.target.matches('[data-code-font-size]')){event.stopPropagation();commitCodeFontSize();return;}if(event.target===textArea){if(applyingTextEdit)return;saveText();if(event.isComposing)hideCompletions();else showCompletions();}else if(event.target.matches('.ps-reference-search input')){referenceQuery=event.target.value;renderReference();}}
  function keydown(event){
    if(selectedExampleV25&&event.key==='Escape'){event.preventDefault();event.stopPropagation();closeExampleDetails();$('[data-action="examples"]').focus();return;}
    if(showCodeSettings&&event.key==='Escape'){event.preventDefault();event.stopPropagation();toggleCodeSettings(false,{restoreFocus:true});return;}
    if(showHelp&&event.key==='Escape'){event.preventDefault();event.stopPropagation();toggleHelp(false,{restoreFocus:true});return;}
    if(event.target.closest('.ps-monitor')){event.stopPropagation();if(event.key==='Enter'&&event.target.matches('[data-serial-input]')){event.preventDefault();$('[data-action="serial-send"]').click();return;}if(event.key==='Escape'){event.preventDefault();toggleSerial(false,{manual:true});$('[data-action="serial"]').focus();}return;}
    if(showExamples&&event.key==='Escape'){event.preventDefault();event.stopPropagation();toggleExamples(false,{restoreFocus:true});return;}
    if(event.target.matches('[data-example],.ps-example-list summary')){
      if(event.key==='Tab'){toggleExamples(false);return;}
      if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();event.stopPropagation();const items=visibleExampleItems(),index=items.indexOf(event.target),next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;for(const item of items)item.tabIndex=-1;items[next].tabIndex=0;items[next].focus();return;}
    }
    if(event.target.matches('[data-resize]')){if(!['ArrowLeft','ArrowRight','Home'].includes(event.key))return;event.preventDefault();const prop=event.target.dataset.resize,defaultValue=prop==='categoryWidth'?64:prop==='paletteWidth'?260:250;saveLayout({[prop]:event.key==='Home'?defaultValue:program().editorLayout[prop]+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?20:8)});commitLayout();return;}
    if(event.target!==textArea)return;event.stopPropagation();selectionChanged();
    if(event.isComposing||event.key==='Escape'){hideCompletions();return;}
    if(event.ctrlKey||event.metaKey||event.altKey){
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&(event.code==='Slash'||event.key==='/')){event.preventDefault();applySourceEdit(programCommentEditV24(textArea.value,textArea.selectionStart,textArea.selectionEnd,program().mode));}
      else if((event.ctrlKey||event.metaKey)&&event.code==='Space'){event.preventDefault();showCompletions();}else hideCompletions();return;
    }
    if(completion&&!event.shiftKey&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();completionIndex=(completionIndex+(event.key==='ArrowDown'?1:-1)+completion.items.length)%completion.items.length;for(const button of $('.ps-completions').querySelectorAll('[data-completion]')){const active=Number(button.dataset.completion)===completionIndex;button.setAttribute('aria-selected',String(active));if(active)button.scrollIntoView?.({block:'nearest'});}return;}
    if(completion&&!event.shiftKey&&['Enter','Tab'].includes(event.key)){event.preventDefault();acceptCompletion(completionIndex);return;}
    if(['Enter','Tab'].includes(event.key)){const change=programKeyboardEditV18(textArea.value,textArea.selectionStart,textArea.selectionEnd,event.key,event.shiftKey,program().mode);if(change){event.preventDefault();applySourceEdit(change);}}
    else if(event.key.length===1||event.key==='Backspace'){const change=programPairEditV24(textArea.value,textArea.selectionStart,textArea.selectionEnd,event.key,program().mode);if(change){event.preventDefault();applySourceEdit(change);}}
    else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key))hideCompletions();
  }
  function pointerdown(event){if(event.target===textArea){hideCompletions();return;}const handle=event.target.closest('[data-resize]');if(!handle||event.button!==0)return;event.preventDefault();event.stopPropagation();handle.setPointerCapture?.(event.pointerId);activeResize={handle,id:event.pointerId,prop:handle.dataset.resize,startX:event.clientX,startWidth:program().editorLayout[handle.dataset.resize]};container.classList.add('ps-resizing');}
  function pointermove(event){if(exampleTarget===event.target.closest?.('[data-example]'))exampleDescription(event);if(!activeResize||event.pointerId!==activeResize.id)return;event.preventDefault();const {prop,startWidth,startX}=activeResize;saveLayout({[prop]:startWidth+event.clientX-startX});}
  function pointerup(event){if(!activeResize||event.pointerId!==activeResize.id)return;activeResize.handle.releasePointerCapture?.(event.pointerId);activeResize=null;container.classList.remove('ps-resizing');commitLayout();}
  function dragstart(event){const button=event.target.closest('[data-snippet]'),entry=button&&referenceEntries.find(e=>e.id===button.dataset.snippet);if(!entry)return;event.dataTransfer.effectAllowed='copy';event.dataTransfer.setData(PROGRAM_SNIPPET_MIME_V17,entry.example);event.dataTransfer.setData('text/plain',entry.example);}
  function dropTarget(event){const rect=textArea.getBoundingClientRect(),style=textArea.ownerDocument.defaultView.getComputedStyle(textArea),lineHeight=parseFloat(style.lineHeight)||22.4,padding=parseFloat(style.paddingTop)||12;return programDropTargetV18(textArea.value,event.clientY-rect.top,textArea.scrollTop,lineHeight,padding);}
  function dragover(event){if(event.target!==textArea||!Array.from(event.dataTransfer?.types||[]).includes(PROGRAM_SNIPPET_MIME_V17))return;event.preventDefault();event.dataTransfer.dropEffect='copy';const target=dropTarget(event),marker=$('.ps-snippet-drop');marker.hidden=false;marker.style.top=target.top+'px';}
  function drop(event){$('.ps-snippet-drop').hidden=true;if(event.target!==textArea||!Array.from(event.dataTransfer?.types||[]).includes(PROGRAM_SNIPPET_MIME_V17))return;event.preventDefault();insertSnippet(event.dataTransfer.getData(PROGRAM_SNIPPET_MIME_V17),dropTarget(event).position);}
  function dragleave(){$('.ps-snippet-drop').hidden=true;}
  const listeners={click,change,beforeinput,input,keydown,pointerdown,pointermove,pointerup,pointercancel:pointerup,dragstart,dragover,drop,dragleave,pointerover:exampleDescription,focusin:exampleDescription,pointerout:exampleExit,focusout:exampleExit};for(const[name,fn]of Object.entries(listeners))container.addEventListener(name,fn);$('.ps-reference-list').addEventListener('toggle',referenceToggle,true);textArea.addEventListener('scroll',syncCodeScroll);$('.ps-example-list').addEventListener('scroll',hideExampleDescription);textArea.addEventListener('select',selectionChanged);textArea.addEventListener('keyup',selectionChanged);textArea.ownerDocument.addEventListener('selectionchange',selectionChanged);textArea.ownerDocument.addEventListener('pointerdown',outsideExamples);if(globalThis.ResizeObserver){resizeObserver=new ResizeObserver(()=>{applyLayout();positionExampleDescription();positionMonitor();engine?.resize();});resizeObserver.observe(container);}setState(state);
  function flush(){if(disposed)return false;const p=program();
    if(previousMode!=='blocks'&&textArea.value!==sourceText){const draft=p.codeDrafts?.[codeKey];if(programCodeKeyV17(p,state.robot)!==codeKey||draft?.text!==lastSourceDraft?.text||draft?.generatedFrom!==lastSourceDraft?.generatedFrom){notice='Источник изменился, пока здесь остался непринятый текст. Скопируйте этот текст перед заменой источника.';updateTelemetry();return false;}return saveText();}
    if(engine){const workspace=engine.save();if(p.mode==='blocks'&&loadedSignature===keyFor(currentWorkspace()))return commit(workspace);if(keyFor(workspace)!==lastNativeSignature){notice='Блоки изменились в другом представлении. Сохраните текущую правку перед закрытием редактора.';updateTelemetry();return false;}}
    return true;
  }
  function attachToolbar(target){
    if(!target)return;
    target.append(toolbar);
    if(!externalToolbar){externalToolbar=true;toolbar.addEventListener('click',click);toolbar.addEventListener('change',change);}
  }
  return {setState,flush,attachToolbar,zoom:amount=>engine?.zoom(Number(amount)),fit:()=>engine?.fit(),getCode:()=>program().mode==='blocks'?generateStudioEditorSourceV29({...program(),workspace:currentWorkspace()},state.robot,'cpp'):textArea.value,dispose(){if(disposed)return;rememberSourceView();disposed=true;clearTimeout(copyFeedbackTimer);if(externalToolbar){toolbar.removeEventListener('click',click);toolbar.removeEventListener('change',change);toolbar.remove();}engine?.dispose();resizeObserver?.disconnect();for(const[name,fn]of Object.entries(listeners))container.removeEventListener(name,fn);$('.ps-reference-list').removeEventListener('toggle',referenceToggle,true);textArea.removeEventListener('scroll',syncCodeScroll);$('.ps-example-list').removeEventListener('scroll',hideExampleDescription);textArea.removeEventListener('select',selectionChanged);textArea.removeEventListener('keyup',selectionChanged);textArea.ownerDocument.removeEventListener('selectionchange',selectionChanged);textArea.ownerDocument.removeEventListener('pointerdown',outsideExamples);container.innerHTML='';container.classList.remove('program-editor','program-editor-v15','program-editor-v17','program-editor-v18','program-editor-v19','program-editor-v23','program-editor-v24','ps-learning-open');}};
}
