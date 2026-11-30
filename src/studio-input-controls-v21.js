import {PROGRAM_KEYS_V20,programSensorCapabilitiesV20} from './manipulator-inputs-v20.js';

/** Explicit screen controls. Their state belongs to the live input controller,
 * never to the saved project. Pointer mode consumes field gestures only while
 * deliberately selected; its press/release is not a mouse-button sensor. */
export function createStudioInputControlsV21({container,input,getState,isActive=()=>true}={}){
  if(!container?.ownerDocument||!input?.pressKey||typeof getState!=='function')throw Error('Экранному управлению нужны поле и контроллер ввода');
  const document=container.ownerDocument,window=document.defaultView,panel=document.createElement('section'),marker=document.createElement('span');
  panel.className='studio-input-controls-v21';panel.dataset.studioInputControls='';panel.setAttribute('aria-label','Экранное управление роботом');
  panel.innerHTML='<button type="button" class="studio-input-toggle" data-screen-toggle aria-label="Экранное управление" aria-expanded="false">⌨<span>Управление</span></button><div class="studio-input-body" hidden><div class="studio-screen-keys" aria-label="Клавиши программы"><div class="studio-arrow-keys"><button type="button" data-screen-key="ArrowUp" aria-label="Экранная клавиша вверх">↑</button><button type="button" data-screen-key="ArrowLeft" aria-label="Экранная клавиша влево">←</button><button type="button" data-screen-key="ArrowDown" aria-label="Экранная клавиша вниз">↓</button><button type="button" data-screen-key="ArrowRight" aria-label="Экранная клавиша вправо">→</button></div><button type="button" class="studio-space-key" data-screen-key="Space" aria-label="Экранная клавиша пробел">Пробел</button><label class="studio-extra-key"><span>Ещё клавиша</span><select aria-label="Дополнительная экранная клавиша"></select></label><button type="button" data-screen-key="KeyA" data-extra-key aria-label="Экранная клавиша A">A</button></div><button type="button" class="studio-pointer-mode" data-pointer-mode aria-pressed="false">Указатель на поле</button><p class="studio-input-hint" role="status"></p></div>';
  const body=panel.querySelector('.studio-input-body'),toggle=panel.querySelector('[data-screen-toggle]'),keys=panel.querySelector('.studio-screen-keys'),pointerButton=panel.querySelector('[data-pointer-mode]'),hint=panel.querySelector('.studio-input-hint'),select=panel.querySelector('select'),extra=panel.querySelector('[data-extra-key]');
  for(const key of PROGRAM_KEYS_V20){const option=document.createElement('option');option.value=key.code;option.textContent=key.label;select.append(option);}select.value='KeyA';
  marker.className='studio-input-pointer-v21';marker.hidden=true;marker.setAttribute('aria-hidden','true');container.append(marker,panel);
  let disposed=false,expanded=window.matchMedia?.('(pointer: coarse)')?.matches===true,pointerMode=false,pointerId=null,lastState=null,lastRenderKey='';
  const pressed=new Map(),keyButtons=[...panel.querySelectorAll('[data-screen-key]')];
  const active=()=>!disposed&&!document.hidden&&isActive();
  function releaseKeys(){for(const [source,item]of pressed){input.releaseKey(item.key,source);item.button.classList.remove('is-pressed');}pressed.clear();}
  function releasePointer(){pointerId=null;input.clearPointer();marker.hidden=true;}
  function release(){releaseKeys();releasePointer();}
  function setExpanded(next){expanded=!!next;if(!expanded){pointerMode=false;release();}refresh();}
  function refresh(){
    if(disposed)return;
    const state=getState(),capabilities=programSensorCapabilitiesV20(state?.robot),visible=active()&&(capabilities.keyboard||capabilities.pointer);
    if(state!==lastState){release();lastState=state;lastRenderKey='';}
    if(!visible||!capabilities.keyboard||!state?.sim?.running)releaseKeys();
    if(!visible||!capabilities.pointer){pointerMode=false;releasePointer();}
    const renderKey=[visible,capabilities.keyboard,capabilities.pointer,!!state?.sim?.running,expanded,pointerMode].join('|');if(renderKey===lastRenderKey)return;lastRenderKey=renderKey;
    panel.hidden=!visible;keys.hidden=!capabilities.keyboard;pointerButton.hidden=!capabilities.pointer;
    for(const button of keyButtons)button.disabled=!state?.sim?.running;
    body.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));pointerButton.setAttribute('aria-pressed',String(pointerMode));container.classList.toggle('studio-pointer-mode-v21',pointerMode&&visible);
    hint.textContent=pointerMode?'Коснитесь поля и ведите палец. Для вращения камеры выключите этот режим.':state?.sim?.running?'Удерживайте клавишу. При отпускании сигнал снимается.':'Клавиши работают после запуска программы.';
  }
  function press(button,source){if(!active())return;button.focus?.({preventScroll:true});const key=button.dataset.screenKey;if(input.pressKey(key,source)){pressed.set(source,{key,button});button.classList.add('is-pressed');}}
  function releaseSource(source){const item=pressed.get(source);if(!item)return;input.releaseKey(item.key,source);pressed.delete(source);if(![...pressed.values()].some(other=>other.button===item.button))item.button.classList.remove('is-pressed');}
  function keyPointerDown(event){const button=event.target.closest('[data-screen-key]');if(!button||button.disabled)return;event.preventDefault();event.stopPropagation();press(button,'screen:'+event.pointerId);button.setPointerCapture?.(event.pointerId);}
  function keyPointerUp(event){releaseSource('screen:'+event.pointerId);}
  function keyboardDown(event){const button=event.target.closest('[data-screen-key]');if(!button||!['Space','Enter'].includes(event.code)||button.disabled)return;event.preventDefault();event.stopPropagation();if(!event.repeat)press(button,'button:'+event.code);}
  function keyboardUp(event){if(!event.target.closest('[data-screen-key]')||!['Space','Enter'].includes(event.code))return;event.preventDefault();event.stopPropagation();releaseSource('button:'+event.code);}
  function fieldPoint(event){const point=input.setPointerFromClient(event.clientX,event.clientY),rect=container.getBoundingClientRect();marker.hidden=!point;if(point){marker.style.left=(event.clientX-rect.left)+'px';marker.style.top=(event.clientY-rect.top)+'px';}}
  function fieldDown(event){if(!pointerMode||!active()||panel.contains(event.target)||pointerId!==null||event.target.closest?.('input,textarea,select,[contenteditable]'))return;event.preventDefault();event.stopImmediatePropagation();pointerId=event.pointerId;container.setPointerCapture?.(event.pointerId);fieldPoint(event);}
  function fieldMove(event){if(!pointerMode||event.pointerId!==pointerId)return;event.preventDefault();event.stopImmediatePropagation();fieldPoint(event);}
  function fieldUp(event){if(event.pointerId!==pointerId)return;event.preventDefault();event.stopImmediatePropagation();releasePointer();}
  function click(event){if(event.target.closest('[data-screen-toggle]'))setExpanded(!expanded);if(event.target.closest('[data-pointer-mode]')){pointerMode=!pointerMode;releasePointer();refresh();}}
  function change(){releaseKeys();const key=PROGRAM_KEYS_V20.find(item=>item.code===select.value);extra.dataset.screenKey=key.code;extra.textContent=key.label;extra.setAttribute('aria-label','Экранная клавиша '+key.label);}
  function blur(){release();}
  function visibility(){if(document.hidden)release();refresh();}
  const panelEvents={pointerdown:keyPointerDown,pointerup:keyPointerUp,pointercancel:keyPointerUp,lostpointercapture:keyPointerUp,keydown:keyboardDown,keyup:keyboardUp,click,change};
  for(const [type,handler]of Object.entries(panelEvents))panel.addEventListener(type,handler);
  const fieldEvents={pointerdown:fieldDown,pointermove:fieldMove,pointerup:fieldUp,pointercancel:fieldUp,lostpointercapture:fieldUp};
  for(const [type,handler]of Object.entries(fieldEvents))container.addEventListener(type,handler,true);
  window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);refresh();
  return{element:panel,refresh,dispose(){if(disposed)return;release();disposed=true;for(const [type,handler]of Object.entries(panelEvents))panel.removeEventListener(type,handler);for(const [type,handler]of Object.entries(fieldEvents))container.removeEventListener(type,handler,true);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);container.classList.remove('studio-pointer-mode-v21');panel.remove();marker.remove();}};
}
