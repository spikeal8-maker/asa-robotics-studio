import {PROGRAM_KEYS_V20,programSensorCapabilitiesV20} from './manipulator-inputs-v20.js';
import {icon} from './ui-kit.js';

/** Touch-only program inputs. The palette never writes motor commands or saved
 * project state. Its position, held keys and explicit pointer mode are local
 * to the active primary field view and are released with that view. */
export function createStudioInputControlsV21({container,input,getState,isActive=()=>true,primary=true}={}){
  if(!container?.ownerDocument||!input?.pressKey||typeof getState!=='function')throw Error('Экранному управлению нужны поле и контроллер ввода');
  const document=container.ownerDocument,window=document.defaultView,panel=document.createElement('section'),marker=document.createElement('span');
  const media=window.matchMedia?.('(max-width: 900px) and (pointer: coarse)');
  panel.className='studio-input-controls-v21';panel.dataset.studioInputControls='';panel.hidden=true;panel.setAttribute('aria-label','Экранные клавиши программы');
  panel.innerHTML='<div class="studio-input-head"><button type="button" class="studio-input-toggle" data-screen-toggle data-screen-drag aria-label="Экранные клавиши программы" title="Экранные клавиши: назначение задаёт программа. Потяните, чтобы переместить." aria-expanded="false">'+icon('keyboard',18)+'</button><button type="button" class="studio-input-grip" data-screen-drag aria-label="Переместить экранные клавиши" title="Перетащите панель; с клавиатуры — стрелками" hidden>'+icon('move',15)+'</button><button type="button" class="studio-pointer-mode" data-pointer-mode aria-label="Передавать указатель программе" title="Передавать координаты касания программе" aria-pressed="false" hidden>'+icon('select',16)+'</button></div><div class="studio-input-body" hidden><div class="studio-screen-keys" aria-label="Клавиши программы"><div class="studio-arrow-keys"><button type="button" data-screen-key="ArrowUp" aria-label="Экранная клавиша вверх" title="Клавиша ↑">↑</button><button type="button" data-screen-key="ArrowLeft" aria-label="Экранная клавиша влево" title="Клавиша ←">←</button><button type="button" data-screen-key="ArrowDown" aria-label="Экранная клавиша вниз" title="Клавиша ↓">↓</button><button type="button" data-screen-key="ArrowRight" aria-label="Экранная клавиша вправо" title="Клавиша →">→</button></div><select class="studio-extra-key" aria-label="Выбрать дополнительную экранную клавишу" title="Клавиша для свободной кнопки"></select><button type="button" data-screen-key="KeyA" data-extra-key aria-label="Экранная клавиша A" title="Удерживайте клавишу A">A</button><button type="button" class="studio-space-key" data-screen-key="Space" aria-label="Экранная клавиша пробел" title="Клавиша Пробел">␣</button></div><span class="studio-input-hint" role="status"></span></div>';
  const body=panel.querySelector('.studio-input-body'),toggle=panel.querySelector('[data-screen-toggle]'),grip=panel.querySelector('.studio-input-grip'),keys=panel.querySelector('.studio-screen-keys'),pointerButton=panel.querySelector('[data-pointer-mode]'),hint=panel.querySelector('.studio-input-hint'),select=panel.querySelector('select'),extra=panel.querySelector('[data-extra-key]');
  for(const key of PROGRAM_KEYS_V20){const option=document.createElement('option');option.value=key.code;option.textContent=key.label;select.append(option);}select.value='KeyA';
  marker.className='studio-input-pointer-v21';marker.hidden=true;marker.setAttribute('aria-hidden','true');container.append(marker,panel);
  let disposed=false,expanded=false,pointerMode=false,pointerId=null,lastState=null,lastRenderKey='',requestedVisible=false,position=null,positionMoved=false,drag=null,suppressClick=false,inspector=null;
  const pressed=new Map(),keyButtons=[...panel.querySelectorAll('[data-screen-key]')];
  const active=()=>!disposed&&!document.hidden&&isActive(),mobile=()=>primary&&media?.matches===true;
  const screenActive=()=>active()&&mobile()&&!panel.hidden;
  function releaseKeys(){for(const [source,item]of pressed){input.releaseKey(item.key,source);item.button.classList.remove('is-pressed');}pressed.clear();}
  function releasePointer(){const owned=pointerId!==null;pointerId=null;if(owned)input.clearPointer();if(!marker.hidden)marker.hidden=true;}
  function release(){releaseKeys();releasePointer();}
  const clamp=(value,low,high)=>Math.max(low,Math.min(Math.max(low,high),value));
  function geometry(){const rect=container.getBoundingClientRect(),box=panel.getBoundingClientRect();return{rect,width:box.width||panel.offsetWidth||(expanded?146:36),height:box.height||panel.offsetHeight||(expanded?158:36)};}
  function place(wanted=position){
    if(!requestedVisible||disposed)return;
    panel.hidden=false;
    const {rect,width,height}=geometry();if(!(rect.width>0&&rect.height>0))return;
    const margin=6,maxX=rect.width-width-margin,maxY=rect.height-height-margin;
    const bound=value=>({x:clamp(value.x,margin,maxX),y:clamp(value.y,margin,maxY)});
    const preferred=bound(wanted||{x:margin,y:maxY-28}),blocking=inspector&&!inspector.hidden?inspector.getBoundingClientRect():null;
    const overlap=p=>blocking&&blocking.width>0&&blocking.height>0&&p.x<blocking.right-rect.left+4&&p.x+width>blocking.left-rect.left-4&&p.y<blocking.bottom-rect.top+4&&p.y+height>blocking.top-rect.top-4;
    const candidates=[preferred];
    if(blocking)candidates.push(bound({x:preferred.x,y:blocking.bottom-rect.top+5}),bound({x:blocking.left-rect.left-width-5,y:preferred.y}),bound({x:preferred.x,y:blocking.top-rect.top-height-5}),bound({x:blocking.right-rect.left+5,y:preferred.y}));
    candidates.push(bound({x:margin,y:maxY}),bound({x:maxX,y:maxY}),bound({x:margin,y:margin}),bound({x:maxX,y:margin}));
    const free=candidates.filter(p=>!overlap(p)).sort((a,b)=>Math.hypot(a.x-preferred.x,a.y-preferred.y)-Math.hypot(b.x-preferred.x,b.y-preferred.y))[0];
    if(!free){panel.hidden=true;release();container.classList.remove('studio-pointer-mode-v21');return;}
    position=free;const left=free.x+'px',top=free.y+'px';if(panel.style.left!==left)panel.style.left=left;if(panel.style.top!==top)panel.style.top=top;
    container.classList.toggle('studio-pointer-mode-v21',pointerMode);
  }
  function observeInspector(){const next=container.querySelector('.fu-detail-panel');if(next===inspector)return;if(inspector)resizeObserver?.unobserve(inspector);inspector=next;if(inspector)resizeObserver?.observe(inspector);}
  function setExpanded(next){expanded=!!next;if(!positionMoved)position=null;if(!expanded){pointerMode=false;release();}refresh();}
  function refresh(){
    if(disposed)return;
    const state=getState(),capabilities=programSensorCapabilitiesV20(state?.robot),visible=active()&&mobile()&&(capabilities.keyboard||capabilities.pointer);
    if(state!==lastState){release();lastState=state;lastRenderKey='';}
    if(!visible||!capabilities.keyboard||!state?.sim?.running)releaseKeys();
    if(!visible||!capabilities.pointer){pointerMode=false;releasePointer();}
    if(!visible){expanded=false;if(drag){drag=null;panel.classList.remove('is-dragging');}}
    requestedVisible=visible;
    const renderKey=[visible,capabilities.keyboard,capabilities.pointer,!!state?.sim?.running,expanded,pointerMode].join('|');if(renderKey===lastRenderKey)return;lastRenderKey=renderKey;
    panel.hidden=!visible;panel.classList.toggle('is-expanded',expanded);keys.hidden=!capabilities.keyboard;grip.hidden=!expanded;pointerButton.hidden=!expanded||!capabilities.pointer;
    for(const button of keyButtons)button.disabled=!state?.sim?.running;
    body.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));pointerButton.setAttribute('aria-pressed',String(pointerMode));container.classList.toggle('studio-pointer-mode-v21',pointerMode&&visible);
    hint.textContent=pointerMode?'Касание поля передаёт координаты программе. Отключите указатель для управления камерой.':state?.sim?.running?'Клавиши только передают нажатия программе. Действие каждой клавиши задаётся в коде.':'Запустите программу, чтобы передавать ей нажатия клавиш.';
    observeInspector();place();
  }
  function press(button,source){if(!screenActive()||!expanded)return;button.focus?.({preventScroll:true});const key=button.dataset.screenKey;if(input.pressKey(key,source)){pressed.set(source,{key,button});button.classList.add('is-pressed');}}
  function releaseSource(source){const item=pressed.get(source);if(!item)return;input.releaseKey(item.key,source);pressed.delete(source);if(![...pressed.values()].some(other=>other.button===item.button))item.button.classList.remove('is-pressed');}
  function dragDown(event){const handle=event.target.closest('[data-screen-drag]');if(!handle||!screenActive()||event.button!==0)return false;release();const box=geometry();drag={id:event.pointerId,x:event.clientX,y:event.clientY,initial:{...(position||{x:box.width,y:box.height})},handle,moved:false};handle.setPointerCapture?.(event.pointerId);event.preventDefault();event.stopPropagation();return true;}
  function keyPointerDown(event){if(dragDown(event))return;const button=event.target.closest('[data-screen-key]');if(!button||button.disabled)return;event.preventDefault();event.stopPropagation();press(button,'screen:'+event.pointerId);button.setPointerCapture?.(event.pointerId);}
  function keyPointerUp(event){releaseSource('screen:'+event.pointerId);}
  function lostCapture(event){keyPointerUp(event);if(drag?.id===event.pointerId){drag=null;panel.classList.remove('is-dragging');}}
  function dragMove(event){if(!drag||event.pointerId!==drag.id)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<4)return;drag.moved=true;positionMoved=true;panel.classList.add('is-dragging');place({x:drag.initial.x+dx,y:drag.initial.y+dy});event.preventDefault();event.stopPropagation();}
  function dragEnd(event){if(!drag||event.pointerId!==drag.id)return;const saved=drag;drag=null;panel.classList.remove('is-dragging');if(event.type==='pointercancel')place(saved.initial);if(saved.moved){suppressClick=true;window.setTimeout(()=>{suppressClick=false;},0);event.preventDefault();event.stopPropagation();}}
  function keyboardDown(event){
    const handle=event.target.closest('[data-screen-drag]');if(handle&&screenActive()&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)){event.preventDefault();event.stopPropagation();release();positionMoved=true;const step=event.shiftKey?24:8,delta={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[event.code];place({x:(position?.x||6)+delta[0],y:(position?.y||6)+delta[1]});return;}
    const button=event.target.closest('[data-screen-key]');if(!button||!['Space','Enter'].includes(event.code)||button.disabled)return;event.preventDefault();event.stopPropagation();if(!event.repeat)press(button,'button:'+event.code);
  }
  function keyboardUp(event){if(!event.target.closest('[data-screen-key]')||!['Space','Enter'].includes(event.code))return;event.preventDefault();event.stopPropagation();releaseSource('button:'+event.code);}
  function fieldPoint(event){const point=input.setPointerFromClient(event.clientX,event.clientY),rect=container.getBoundingClientRect();marker.hidden=!point;if(point){marker.style.left=(event.clientX-rect.left)+'px';marker.style.top=(event.clientY-rect.top)+'px';}}
  function fieldDown(event){if(!pointerMode||!screenActive()||pointerId!==null||!(event.target===container||event.target.tagName==='CANVAS'))return;event.preventDefault();event.stopImmediatePropagation();pointerId=event.pointerId;container.setPointerCapture?.(event.pointerId);fieldPoint(event);}
  function fieldMove(event){if(!pointerMode||event.pointerId!==pointerId)return;event.preventDefault();event.stopImmediatePropagation();fieldPoint(event);}
  function fieldUp(event){if(event.pointerId!==pointerId)return;event.preventDefault();event.stopImmediatePropagation();releasePointer();}
  function click(event){if(suppressClick){event.preventDefault();event.stopPropagation();return;}if(!screenActive())return;if(event.target.closest('[data-screen-toggle]'))setExpanded(!expanded);if(event.target.closest('[data-pointer-mode]')){pointerMode=!pointerMode;releasePointer();refresh();}}
  function change(){releaseKeys();const key=PROGRAM_KEYS_V20.find(item=>item.code===select.value);if(!key)return;extra.dataset.screenKey=key.code;extra.textContent=key.label;extra.setAttribute('aria-label','Экранная клавиша '+key.label);extra.title='Удерживайте клавишу '+key.label;}
  function blur(){drag=null;panel.classList.remove('is-dragging');release();}
  function visibility(){if(document.hidden)blur();refresh();}
  function resize(){observeInspector();refresh();place(positionMoved?position:null);}
  const resizeObserver=window.ResizeObserver?new window.ResizeObserver(()=>{observeInspector();place(positionMoved?position:null);}):null;
  resizeObserver?.observe(container);
  const mutationObserver=window.MutationObserver?new window.MutationObserver(records=>{if(records.some(record=>record.target?.closest?.('.fu-detail-panel')||[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches('.fu-detail-panel')||node.querySelector?.('.fu-detail-panel'))))){observeInspector();place();}}):null;
  mutationObserver?.observe(container,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class']});
  const panelEvents={pointerdown:keyPointerDown,pointerup:keyPointerUp,pointercancel:keyPointerUp,lostpointercapture:lostCapture,keydown:keyboardDown,keyup:keyboardUp,click,change};
  for(const [type,handler]of Object.entries(panelEvents))panel.addEventListener(type,handler);
  const fieldEvents={pointerdown:fieldDown,pointermove:fieldMove,pointerup:fieldUp,pointercancel:fieldUp,lostpointercapture:fieldUp};
  for(const [type,handler]of Object.entries(fieldEvents))container.addEventListener(type,handler,true);
  document.addEventListener('pointermove',dragMove,true);document.addEventListener('pointerup',dragEnd,true);document.addEventListener('pointercancel',dragEnd,true);
  window.addEventListener('blur',blur);window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);
  if(media?.addEventListener)media.addEventListener('change',resize);else media?.addListener?.(resize);refresh();
  return{element:panel,refresh,dispose(){if(disposed)return;release();disposed=true;drag=null;resizeObserver?.disconnect();mutationObserver?.disconnect();for(const [type,handler]of Object.entries(panelEvents))panel.removeEventListener(type,handler);for(const [type,handler]of Object.entries(fieldEvents))container.removeEventListener(type,handler,true);document.removeEventListener('pointermove',dragMove,true);document.removeEventListener('pointerup',dragEnd,true);document.removeEventListener('pointercancel',dragEnd,true);window.removeEventListener('blur',blur);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);if(media?.removeEventListener)media.removeEventListener('change',resize);else media?.removeListener?.(resize);container.classList.remove('studio-pointer-mode-v21');panel.remove();marker.remove();}};
}
