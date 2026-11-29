/* V15 preserves the public editor API and v14 project format, but every editable
 * block is now rendered, dragged and connected by the original Scratch engine. */
import {normalizeProgramV14,templateProgramV16,templateArmProgramV15,generateProgramCodeV14,programBlockCountV14} from './program-runtime-v14.js';
const clone=value=>structuredClone(value);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
const val=value=>({type:'asa_number',fields:{VALUE:Number(value)}});
export function findBlockV14(workspace,id){let found=null;function visit(list){for(let i=0;i<list.length;i++){const node=list[i];if(node.id===id){found={node,list,index:i};return;}visit(node.body||[]);visit(node.elseBody||[]);if(found)return;}}visit(workspace.setup);if(!found)visit(workspace.loop);return found;}
export function legacyProgramCodeV14(program){return typeof program?.cppCustom==='string'?program.cppCustom:'';}
export function setProgramBlockNumberV14(workspace,id,key,next,min,max){const found=findBlockV14(workspace,id);if(!found)throw Error('Блок больше не найден: выберите его заново');if(!['LEFT','RIGHT','SPEED','ANGLE','VALUE','TIME','COUNT','GRIPPER'].includes(key))throw Error('Неизвестное числовое поле');found.node.inputs||={};found.node.inputs[key]=val(clamp(next,min,max));delete workspace.scratch;return workspace;}
export function switchProgramControlV14(raw,control,robot=null){const p=normalizeProgramV14(raw),next=control==='arduino'?'arduino':'simple',workspaces={...p.workspaces,[p.control]:clone(p.workspace||templateProgramV16(p.pattern,p.control,p))};return {control:next,workspace:workspaces[next]||(robot?.manipulator?templateArmProgramV15(robot):templateProgramV16(p.pattern,next,p)),workspaces,cppCustom:p.cppCustom};}
function downloadText(name,code,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([code],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const categoryInfo={events:['Начало','#ffab19'],motion:['Движение','#4c97ff'],output:['Выводы','#4c97ff'],input:['Входы','#9966ff'],sensors:['Датчики','#9966ff'],control:['Управление','#ffab19'],data:['Операторы','#40bf4a'],variables:['Переменные','#cf63cf'],comment:['Комментарии','#8e8e8e'],arm:['Манипулятор','#277fbd']};
export function programCategoriesV16(control,robot={}){const common=['events','control','data','variables','comment'];return control==='arduino'?['events',...(robot.manipulator?['arm']:[]),'output','input',...common.slice(1)]:['events',...(robot.manipulator?['arm']:['motion','sensors']),...common.slice(1)];}
const icons={undo:'<path d="m9 4-5 5 5 5M4 9h9a7 7 0 0 1 7 7"/>',redo:'<path d="m15 4 5 5-5 5m5-5h-9a7 7 0 0 0-7 7"/>',fit:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8z"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M5 15v6h14v-6"/>',open:'<path d="M3 7V4h7l3 3h8v13H3zM7 12h10"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/>'};
const icon=key=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]||icons.help}</svg>`;
export function createProgramV14(container,options={}){
  let state=options.state,disposed=false,engine=null,enginePromise=null,loadedSignature='',control='',category='',notice='',showHelp=false,showSerial=false,normalized=null,normalInputs=[],workspaceFallback=null,fallbackKey='',lastDocument=null,lastCodeKey='',previousMode='',chromeKey='',categoriesKey='',countDocument=null,lastCount=-1,telemetryAt=-Infinity,lastTelemetryKey='',lastNativeSignature='';
  container.classList.add('program-editor','program-editor-v15');
  container.innerHTML=`<header class="ps-toolbar"><div class="ps-controls" role="group" aria-label="Режим программирования"><button type="button" data-control-value="simple" aria-pressed="false">Простое управление</button><button type="button" data-control-value="arduino" aria-pressed="false">Arduino</button></div><div class="ps-languages" role="tablist" aria-label="Представление программы"><button type="button" role="tab" data-mode="blocks">Блоки</button><button type="button" role="tab" data-mode="python">Python</button><button type="button" role="tab" data-mode="cpp">C++</button></div><button type="button" data-action="help" class="ps-icon" title="О программе" aria-label="О программе">${icon('help')}</button></header><div class="ps-actions"><label class="ps-template"><span class="sr-only">Шаблон программы</span><select data-template aria-label="Шаблон программы"><option value="" disabled>Своя программа</option><option value="avoid">Объезд препятствия</option><option value="straight">Движение прямо</option><option value="line">Два датчика линии</option><option value="square">Квадрат</option><option value="arm">Движение манипулятора</option><option value="empty">Пустая программа</option></select></label><span class="ps-count"></span><button type="button" data-action="undo" class="ps-icon" title="Отменить действие" aria-label="Отменить действие">${icon('undo')}</button><button type="button" data-action="redo" class="ps-icon" title="Вернуть действие" aria-label="Вернуть действие">${icon('redo')}</button><button type="button" data-action="fit" class="ps-icon" title="Показать всю программу" aria-label="Показать всю программу">${icon('fit')}</button><button type="button" data-action="export" class="ps-icon" title="Скачать программу из блоков" aria-label="Скачать программу из блоков">${icon('download')}</button><button type="button" data-action="import" class="ps-icon" title="Открыть программу из блоков" aria-label="Открыть программу из блоков">${icon('open')}</button><input class="ps-file" type="file" accept=".json,application/json" aria-label="Файл программы" hidden></div><aside class="ps-help" hidden></aside><div class="ps-body"><nav class="ps-categories" aria-label="Категории блоков"></nav><div class="ps-scratch" aria-label="Рабочая область Scratch"><div class="ps-loading" role="status">Загрузка блоков…</div></div></div><section class="ps-source" hidden><div class="ps-source-actions"><b class="ps-filename"></b><span>Из блоков</span><button type="button" data-action="copy-code">Копировать</button><button type="button" data-action="download-code">Скачать</button></div><textarea class="ps-code" readonly spellcheck="false" aria-label="Код программы из блоков"></textarea><p class="ps-code-note"></p></section><footer class="ps-footer"><span class="ps-status" role="status"></span><button type="button" data-action="download-legacy" hidden>Прежний C++</button><button type="button" data-action="serial" aria-expanded="false">Монитор</button></footer><pre class="ps-serial" hidden aria-label="Монитор значений"></pre>`;
  const $=selector=>container.querySelector(selector),host=$('.ps-scratch'),signatureCache=new WeakMap();
  function program(){const raw=state.program||{},inputs=[raw.mode,raw.control,raw.workspace,raw.workspaces,raw.cppCustom,raw.pattern,raw.speed,raw.threshold,raw.turn,raw.avoid];if(!normalized||inputs.some((v,i)=>v!==normalInputs[i])){normalized=normalizeProgramV14(raw);normalInputs=inputs;}return normalized;}
  function currentWorkspace(){const p=program();if(p.workspace)return p.workspace;const key=JSON.stringify([p.control,p.pattern,p.speed,p.threshold,state.robot?.manipulator?.kind]);if(key!==fallbackKey){fallbackKey=key;workspaceFallback=state.robot?.manipulator?templateArmProgramV15(state.robot):templateProgramV16(p.pattern,p.control,p);}return workspaceFallback;}
  function keyFor(workspace){let key=signatureCache.get(workspace);if(!key){key=JSON.stringify(workspace.scratch||workspace);signatureCache.set(workspace,key);}return key;}
  function emit(patch){options.onChange?.({program:patch});setState(state);}
  function commit(workspace){try{const signature=keyFor(workspace);if(signature===lastNativeSignature)return;const validated=normalizeProgramV14({...program(),workspace});lastNativeSignature=signature;loadedSignature=keyFor(validated.workspace);notice='';emit({workspace:validated.workspace});}catch(error){notice=error.message;updateTelemetry();}}
  async function ensureEngine(){if(engine||disposed)return;if(enginePromise)return enginePromise;enginePromise=import('./scratch-workspace-v15.js').then(({createScratchWorkspaceV15})=>{if(disposed)return;host.innerHTML='';engine=createScratchWorkspaceV15(host,{category,control:program().control,program:currentWorkspace(),onChange:commit,onError:error=>{notice=error.message;updateTelemetry();}});loadedSignature=keyFor(currentWorkspace());lastDocument=currentWorkspace();lastNativeSignature=keyFor(engine.save());engine.resize();}).catch(error=>{if(disposed)return;notice='Не удалось открыть Scratch: '+error.message;host.innerHTML='<div class="ps-loading">'+esc(notice)+'</div>';updateTelemetry();});return enginePromise;}
  function updateCategories(){const p=program(),keys=programCategoriesV16(p.control,state.robot);if(!keys.includes(category))category=keys[0];const nextKey=keys.join('|');if(categoriesKey!==nextKey){categoriesKey=nextKey;$('.ps-categories').innerHTML='<button type="button" data-action="palette" class="ps-palette-toggle" title="Скрыть или открыть палитру блоков" aria-label="Скрыть или открыть палитру блоков">☰</button>'+keys.map(key=>`<button type="button" data-category="${key}" class="${category===key?'is-active':''}" aria-pressed="${category===key}" title="${categoryInfo[key][0]}"><i style="background:${categoryInfo[key][1]}"></i><span>${categoryInfo[key][0]}</span></button>`).join('');}for(const button of $('.ps-categories').querySelectorAll('[data-category]')){const active=button.dataset.category===category;if(button.classList.contains('is-active')!==active)button.classList.toggle('is-active',active);if(button.getAttribute('aria-pressed')!==String(active))button.setAttribute('aria-pressed',String(active));}engine?.setControl(p.control);engine?.setCategory(category);}
  function helpText(){return program().control==='arduino'?'Перетаскивайте блоки из палитры и соединяйте их за выступы. Категория «Начало» содержит настройку и основной цикл. ШИМ моторов D5/D6, направление D4/D7/D8/D12, дальномер D9/D10, линия A0/A1. Для дополнительных модулей требуется подключение.':'Выберите левый или правый мотор, направление и скорость от 0 до 100%. Категория «Начало» содержит блоки «в начале» и «повторять всегда». Условия, циклы, переменные и датчики работают без команд выводов. Программа Arduino сохраняется отдельно.';}
  function updateTelemetry(force=false){
    const runtime=state.sim?.programRuntime,running=!!state.sim?.running;
    const value=notice||runtime?.error||(running?runtime?.status||'Выполняется':'Готово к запуску');
    const key=[value,running,showSerial].join('|'),now=performance.now();
    if(!force&&key===lastTelemetryKey&&now-telemetryAt<80)return;
    telemetryAt=now;lastTelemetryKey=key;
    const status=$('.ps-status'),error=!!notice||!!runtime?.error;
    if(status.textContent!==value)status.textContent=value;
    if(status.classList.contains('is-error')!==error)status.classList.toggle('is-error',error);
    if(status.classList.contains('is-running')!==(running&&!runtime?.error))status.classList.toggle('is-running',running&&!runtime?.error);
    if(showSerial){const serial=$('.ps-serial'),content=runtime?.serial?.join('\n')||'Здесь появятся значения блока вывода.';if(serial.textContent!==content){serial.textContent=content;serial.scrollTop=serial.scrollHeight;}}
    engine?.highlight(running?runtime?.activeId:null);
  }
  function setState(next){
    if(disposed)return;state=next;
    const p=program(),doc=currentWorkspace(),arm=state.robot?.manipulator?.kind||'';
    if(control!==p.control+'|'+arm){control=p.control+'|'+arm;category='';updateCategories();}
    const nextChrome=[p.mode,p.control,arm,p.workspace?'custom':p.pattern,!!p.cppCustom].join('|');
    if(chromeKey!==nextChrome){
      chromeKey=nextChrome;
      $('.ps-body').hidden=p.mode!=='blocks';$('.ps-source').hidden=p.mode==='blocks';
      for(const button of container.querySelectorAll('[data-control-value]')){const active=button.dataset.controlValue===p.control;button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));}
      for(const button of container.querySelectorAll('[data-mode]')){const active=button.dataset.mode===p.mode;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));}
      $('.ps-template select').value=p.workspace?'':p.pattern;$('.ps-template option[value="arm"]').hidden=!arm;
      $('[data-action="download-legacy"]').hidden=!p.cppCustom;
      if(showHelp)$('.ps-help').textContent=helpText();
    }
    if(countDocument!==doc){countDocument=doc;const count=programBlockCountV14(doc);if(count!==lastCount){lastCount=count;$('.ps-count').textContent=count+' блоков';}}
    if(p.mode==='blocks'){
      ensureEngine();
      if(engine&&lastDocument!==doc){const signature=keyFor(doc);if(signature!==loadedSignature){engine.setControl(p.control);engine.load(doc);lastNativeSignature=keyFor(engine.save());loadedSignature=signature;}lastDocument=doc;}
      if(previousMode!==p.mode)engine?.resize();
    } else {
      const codeKey=[p.control,p.mode,keyFor(doc),arm,state.robot?.parts?.sensor,state.robot?.manipulator?.tool].join('|');
      if(lastCodeKey!==codeKey){
        lastCodeKey=codeKey;const code=generateProgramCodeV14({...p,workspace:doc},state.robot,p.mode);
        if($('.ps-code').value!==code)$('.ps-code').value=code;
        $('.ps-filename').textContent=p.mode==='cpp'?'robot.ino':'robot.py';
        $('.ps-code-note').textContent=p.mode==='cpp'?(arm?'Учебная схема манипулятора. Калибровка и аппаратные функции включены в файл.':p.control==='simple'?'Алгоритм использует motors и sensors. Полная реализация для Arduino Uno включена ниже в тот же файл.':'C++ для Arduino Uno. Загрузите файл в Arduino IDE; скорости и время откалибруйте на собранном роботе.'):'Python описывает ту же программу через API asa_robot. На поле выполняются соединённые блоки; Python не является прошивкой Uno R3.';
      }
    }
    previousMode=p.mode;updateTelemetry();
  }
  function changeControl(next){const p=program();if(next===p.control)return;const workspace=engine&&p.mode==='blocks'?engine.save():currentWorkspace();emit(switchProgramControlV14({...p,workspace},next,state.robot));}
  function changeMode(next){if(engine&&program().mode==='blocks')commit(engine.save());emit({mode:next});}
  async function click(event){const button=event.target.closest('button');if(!button||!container.contains(button))return;event.stopPropagation();if(button.dataset.controlValue){changeControl(button.dataset.controlValue);return;}if(button.dataset.mode){changeMode(button.dataset.mode);return;}if(button.dataset.category){category=button.dataset.category;updateCategories();return;}
    switch(button.dataset.action){case 'help':showHelp=!showHelp;$('.ps-help').hidden=!showHelp;$('.ps-help').textContent=helpText();engine?.resize();break;
    case 'palette':engine?.togglePalette();break;
    case 'undo':engine?.undo();break;case 'redo':engine?.undo(true);break;case 'fit':engine?.fit();break;
    case 'serial':showSerial=!showSerial;$('.ps-serial').hidden=!showSerial;button.setAttribute('aria-expanded',String(showSerial));updateTelemetry();engine?.resize();break;
    case 'download-legacy':downloadText('robot-original.ino',legacyProgramCodeV14(program()));break;
    case 'download-code':downloadText(program().mode==='cpp'?'robot.ino':'robot.py',$('.ps-code').value);break;
    case 'copy-code':try{await navigator.clipboard.writeText($('.ps-code').value);button.textContent='Скопировано';}catch{const code=$('.ps-code');code.focus();code.select();document.execCommand('copy');button.textContent='Выделено';}break;
    case 'export':{const p=program(),workspace=engine&&program().mode==='blocks'?engine.save():currentWorkspace();downloadText('robot-program.asa.json',JSON.stringify({format:'asa-robot-program',version:2,program:{...p,workspace}},null,2),'application/json');break;}
    case 'import':$('.ps-file').click();break;
    }
  }
  async function change(event){const element=event.target,p=program();if(element.matches('[data-template]')){let workspace;if(element.value==='arm')workspace=templateArmProgramV15(state.robot);else workspace=templateProgramV16(element.value,p.control,p);loadedSignature='';emit({pattern:element.value==='empty'?'straight':element.value,workspace});return;}if(element.matches('.ps-file')){const file=element.files?.[0];if(!file)return;try{if(file.size>1000000)throw Error('Размер программы превышает 1 МБ');const doc=JSON.parse(await file.text());if(doc.format!=='asa-robot-program'||![1,2].includes(doc.version))throw Error('Это не файл программы ASA Robotics');const next=normalizeProgramV14(doc.program);loadedSignature='';emit(next);notice='Программа открыта';}catch(error){notice=error.message;}element.value='';updateTelemetry();}}
  container.addEventListener('click',click);container.addEventListener('change',change);setState(state);
  return {setState,zoom:amount=>engine?.zoom(Number(amount)),fit:()=>engine?.fit(),getCode:()=>generateProgramCodeV14({...program(),workspace:currentWorkspace()},state.robot,program().mode==='python'?'python':'cpp'),dispose(){disposed=true;engine?.dispose();container.removeEventListener('click',click);container.removeEventListener('change',change);container.innerHTML='';container.classList.remove('program-editor','program-editor-v15');}};
}
