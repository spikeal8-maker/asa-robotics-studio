import {icon} from './ui-kit.js';

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const color=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#a7b2c4';
const finite=value=>Number.isFinite(Number(value));
const rounded=value=>Number(Number(value).toFixed(6));
let closePalette=null,closeRotation=null;

/** One full-width trigger opens the labelled colour palette. The select keeps
 * the value/change contract used by the editor and saved-project controls. */
export function fieldSwatchSelectV19(value,{scope='property',key='color',label='Цвет',choices=[],disabled=false,className='',title=''}={}){
 const selected=choices.find(choice=>String(choice.value)===String(value))||choices[0];
 const attribute=scope==='property'?'data-fu-property':'data-fu-setting';
 return '<div class="fu-swatch-select '+escapeHTML(className)+'"><span class="fu-control-label">'+escapeHTML(label)+'</span><span class="fu-color-input" style="--selected-ink:'+color(selected?.color||selected?.value)+'"><button type="button" class="fu-swatch-button" data-fu-palette aria-label="Палитра: '+escapeHTML(label)+'" title="'+escapeHTML(title||'Выбрать по цветному образцу')+'" aria-haspopup="dialog" aria-expanded="false"'+(disabled?' disabled':'')+'><i aria-hidden="true"></i><span data-fu-selected-label>'+escapeHTML(selected?.label||'')+'</span><svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button><select class="fu-swatch-native" '+attribute+'="'+escapeHTML(key)+'" aria-label="'+escapeHTML(label)+'" aria-hidden="true" tabindex="-1"'+(disabled?' disabled':'')+'>'+choices.map(choice=>'<option value="'+escapeHTML(choice.value)+'" data-fu-color="'+color(choice.color||choice.value)+'"'+(String(choice.value)===String(value)?' selected':'')+'>'+escapeHTML(choice.label)+'</option>').join('')+'</select></span></div>';
}

export function syncFieldSwatchV19(select){
 const option=select.selectedOptions?.[0],wrapper=select.closest('.fu-color-input');
 if(option&&wrapper){wrapper.style.setProperty('--selected-ink',color(option.dataset.fuColor||option.value));const label=wrapper.querySelector('[data-fu-selected-label]');if(label)label.textContent=option.textContent;}
}

export function closeFieldInspectorPopupsV19(){closePalette?.();closeRotation?.(false);}

export function handleFieldSwatchClickV19(event){
 const button=event.target.closest?.('[data-fu-palette]');if(!button||button.disabled)return false;
 event.preventDefault();event.stopPropagation();closePalette?.();
 const select=button.closest('.fu-color-input')?.querySelector('select');if(!select)return true;
 const doc=button.ownerDocument,win=doc.defaultView,popup=doc.createElement('section');
 popup.className='fu-palette-popup';popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Палитра: '+select.getAttribute('aria-label'));
 popup.innerHTML='<strong>'+escapeHTML(select.getAttribute('aria-label'))+'</strong><div role="listbox" aria-label="'+escapeHTML(select.getAttribute('aria-label'))+'">'+[...select.options].map(option=>'<button type="button" role="option" data-fu-choice="'+escapeHTML(option.value)+'" aria-selected="'+option.selected+'"><i style="--swatch:'+color(option.dataset.fuColor||option.value)+'" aria-hidden="true"></i><span>'+escapeHTML(option.textContent)+'</span>'+(option.selected?icon('check',14):'')+'</button>').join('')+'</div>';
 doc.body.appendChild(popup);button.setAttribute('aria-expanded','true');
 const rect=button.getBoundingClientRect(),bounds=popup.getBoundingClientRect(),vw=win.innerWidth||1024,vh=win.innerHeight||768;
 popup.style.left=Math.max(8,Math.min(rect.left,vw-Math.max(bounds.width,210)-8))+'px';
 popup.style.top=Math.max(8,Math.min(rect.bottom+5,vh-Math.min(bounds.height||340,vh-16)-8))+'px';
 function close(){
  popup.remove();button.setAttribute('aria-expanded','false');doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('keydown',keydown,true);win.removeEventListener('resize',close);doc.removeEventListener('scroll',scroll,true);if(closePalette===close)closePalette=null;
 }
 function outside(e){if(!popup.contains(e.target)&&!button.contains(e.target))close();}
 function scroll(e){if(!popup.contains(e.target))close();}
 function choose(value){select.value=value;syncFieldSwatchV19(select);close();button.focus({preventScroll:true});select.dispatchEvent(new win.Event('change',{bubbles:true}));}
 function keydown(e){
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();button.focus({preventScroll:true});return;}
  if(!popup.contains(e.target))return;e.stopPropagation();const items=[...popup.querySelectorAll('[data-fu-choice]')],index=items.indexOf(doc.activeElement);
  if(['ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?items.length-1:(index+(['ArrowDown','ArrowRight'].includes(e.key)?1:-1)+items.length)%items.length;items[next]?.focus();}
  else if(e.key==='Tab'){close();button.focus({preventScroll:true});}
 }
 popup.addEventListener('click',e=>{const option=e.target.closest('[data-fu-choice]');if(option)choose(option.dataset.fuChoice);});
 closePalette=close;doc.addEventListener('pointerdown',outside,true);doc.addEventListener('keydown',keydown,true);win.addEventListener('resize',close);doc.addEventListener('scroll',scroll,true);popup.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});return true;
}

/** Scrub handles are separate from the input: selecting text, mobile numeric
 * keyboards and the input's ordinary arrow keys retain their native behaviour. */
export function enhanceFieldNumbersV19(root){
 for(const input of root.querySelectorAll('input[type="number"]')){
  if(input.disabled||input.readOnly||input.hasAttribute('data-fu-no-scrub')||input.closest('.fu-number-wrap'))continue;
  const wrap=input.ownerDocument.createElement('span'),handle=input.ownerDocument.createElement('button');
  wrap.className='fu-number-wrap';handle.type='button';handle.className='fu-scrub-handle';handle.dataset.fuNumberScrub='';handle.tabIndex=-1;handle.textContent='↔';
  const name=input.getAttribute('aria-label')||'Значение';handle.setAttribute('aria-label','Изменить перетаскиванием: '+name);handle.title='Потяните влево или вправо · Shift — точнее · Alt — быстрее';
  input.before(wrap);wrap.append(handle,input);
 }
}

export function installFieldNumberScrubberV19(root,{onBegin=()=>null,onValue=()=>{},onEnd=()=>{}}={}){
 const doc=root.ownerDocument,win=doc.defaultView;let gesture=null;
 function down(event){
  const handle=event.target.closest?.('[data-fu-number-scrub]');if(!handle||!root.contains(handle)||event.button!==0)return;
  const input=handle.parentElement.querySelector('input');if(!input||input.disabled||input.readOnly||!finite(input.value))return;
  finish(true);input.focus({preventScroll:true});event.preventDefault();event.stopPropagation();
  gesture={handle,input,id:event.pointerId,x:event.clientX,initial:Number(input.value),value:Number(input.value),step:finite(input.step)&&Number(input.step)>0?Number(input.step):1,started:false,session:null};
  try{handle.setPointerCapture?.(event.pointerId);}catch{}
  doc.addEventListener('pointermove',move,true);doc.addEventListener('pointerup',up,true);doc.addEventListener('pointercancel',cancel,true);doc.addEventListener('keydown',keydown,true);win.addEventListener('blur',cancel);
 }
 function move(event){
  const g=gesture;if(!g||event.pointerId!==g.id)return;const dx=event.clientX-g.x;if(!g.started&&Math.abs(dx)<4)return;
  const step=g.step*(event.shiftKey ? .1 : event.altKey?10:1),minimum=g.input.min!==''&&finite(g.input.min)?Number(g.input.min):-Infinity,maximum=g.input.max!==''&&finite(g.input.max)?Number(g.input.max):Infinity;
  const value=rounded(Math.max(minimum,Math.min(maximum,g.initial+Math.round(dx/4)*step)));if(value===g.value)return;
  if(!g.started){g.session=onBegin(g.input);g.started=true;g.handle.classList.add('is-scrubbing');}
  g.value=value;g.input.value=String(value);onValue(g.input,value,g.session);event.preventDefault();event.stopPropagation();
 }
 function finish(cancelled=false){
  const g=gesture;if(!g)return;gesture=null;doc.removeEventListener('pointermove',move,true);doc.removeEventListener('pointerup',up,true);doc.removeEventListener('pointercancel',cancel,true);doc.removeEventListener('keydown',keydown,true);win.removeEventListener('blur',cancel);g.handle.classList.remove('is-scrubbing');
  try{if(g.handle.hasPointerCapture?.(g.id))g.handle.releasePointerCapture(g.id);}catch{}
  if(cancelled)g.input.value=String(g.initial);
  if(g.started)onEnd(g.input,cancelled?g.initial:g.value,g.session,{cancelled,initial:g.initial});
 }
 function up(e){if(gesture&&e.pointerId===gesture.id){e.preventDefault();e.stopPropagation();finish(false);}}
 function cancel(e){if(!e||e.pointerId===undefined||e.pointerId===gesture?.id)finish(true);}
 function keydown(e){if(e.key==='Escape'&&gesture){e.preventDefault();e.stopPropagation();finish(true);}}
 root.addEventListener('pointerdown',down);return()=>{finish(true);root.removeEventListener('pointerdown',down);};
}

export function fieldDialAngleV19(rect,x,y){
 const dx=x-rect.left-rect.width/2,dy=y-rect.top-rect.height/2;
 return Math.hypot(dx,dy)<6?null:(Math.atan2(dx,-dy)*180/Math.PI+360)%360;
}
const signedAngle=value=>((value+180)%360+360)%360-180;

/** One modal gesture uses one authoring transaction. Preview always derives
 * from the caller's original pose, so backtracking does not accumulate error. */
export function openFieldRotationDialogV19({anchor,title='Точный поворот',axis='y',axes=['x','y','z'],value=0,onBegin=()=>{},onPreview=()=>{},onCommit=()=>{},onCancel=()=>{}}={}){
 closePalette?.();closeRotation?.(false);const doc=anchor?.ownerDocument||document,win=doc.defaultView,overlay=doc.createElement('div');let current=Number(value)||0,selectedAxis=axis,started=false,gesture=null,closed=false;
 overlay.className='fu-rotation-backdrop';overlay.innerHTML='<section class="fu-rotation-dialog" role="dialog" aria-modal="true" aria-labelledby="fu-rotation-title"><header><strong id="fu-rotation-title">'+escapeHTML(title)+'</strong><button type="button" class="icon-button" data-rotation-cancel aria-label="Отменить поворот">'+icon('close',16)+'</button></header><div class="fu-rotation-controls"><label>Ось<select data-rotation-axis aria-label="Ось поворота">'+axes.map(item=>'<option value="'+item+'"'+(item===axis?' selected':'')+'>'+item.toUpperCase()+(item==='y'?' · по полю':'')+'</option>').join('')+'</select></label><label>Повернуть на, °<input type="number" data-rotation-value aria-label="Повернуть на, градусы" min="-3600" max="3600" step="1" value="'+current+'"></label></div><div class="fu-angle-dial" data-rotation-dial role="slider" tabindex="0" aria-label="Круговой регулятор угла" aria-valuemin="-3600" aria-valuemax="3600"><span class="fu-dial-north">0°</span><span class="fu-dial-east">90°</span><span class="fu-dial-south">180°</span><span class="fu-dial-west">270°</span><span class="fu-dial-needle"><i></i></span><output></output></div><p>Потяните точку по кругу. Стрелки — 1°, Shift — 15°. Угол отсчитывается от положения при открытии.</p><footer><button type="button" class="button soft" data-rotation-reset>Сбросить угол</button><button type="button" class="button primary" data-rotation-apply>Применить</button></footer></section>';
 doc.body.appendChild(overlay);const input=overlay.querySelector('[data-rotation-value]'),dial=overlay.querySelector('[data-rotation-dial]');
 function draw(){input.value=String(rounded(current));dial.style.setProperty('--rotation-angle',current+'deg');dial.setAttribute('aria-valuenow',String(rounded(current)));dial.setAttribute('aria-valuetext',rounded(current)+' градусов');dial.querySelector('output').textContent=rounded(current)+'°';}
 function update(next){if(!finite(next))return;next=rounded(Math.max(-3600,Math.min(3600,Number(next))));if(next===current)return;if(!started){onBegin();started=true;}current=next;draw();onPreview(current,selectedAxis);}
 function close(commit){
  if(closed)return;closed=true;scrubDispose();doc.removeEventListener('keydown',keydown,true);doc.removeEventListener('pointermove',move,true);doc.removeEventListener('pointerup',up,true);doc.removeEventListener('pointercancel',cancelPointer,true);overlay.remove();if(closeRotation===close)closeRotation=null;
  if(commit)onCommit(current,selectedAxis,{changed:started});else if(started)onCancel();if(anchor?.isConnected)anchor.focus({preventScroll:true});
 }
 function pointerValue(e,initial=false){
  const angle=fieldDialAngleV19(dial.getBoundingClientRect(),e.clientX,e.clientY);if(angle===null)return;
  if(initial){gesture={id:e.pointerId,angle,value:current+signedAngle(angle-current)};}
  else{gesture.value+=signedAngle(angle-gesture.angle);gesture.angle=angle;}
  update(e.shiftKey?Math.round(gesture.value/15)*15:Math.round(gesture.value));
 }
 function move(e){if(!gesture||e.pointerId!==gesture.id)return;pointerValue(e);e.preventDefault();e.stopPropagation();}
 function up(e){if(gesture&&e.pointerId===gesture.id){gesture=null;e.preventDefault();e.stopPropagation();}}
 function cancelPointer(e){if(gesture&&e.pointerId===gesture.id){gesture=null;close(false);}}
 function keydown(e){
  e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close(false);return;}
  if(e.key==='Tab'){const items=[...overlay.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')],first=items[0],last=items.at(-1);if(e.shiftKey&&doc.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&doc.activeElement===last){e.preventDefault();first.focus();}return;}
  if(e.target===dial&&['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Home'].includes(e.key)){e.preventDefault();update(e.key==='Home'?0:current+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1)*(e.shiftKey?15:1));}
 }
 overlay.addEventListener('click',e=>{if(e.target===overlay||e.target.closest('[data-rotation-cancel]'))close(false);else if(e.target.closest('[data-rotation-apply]'))close(true);else if(e.target.closest('[data-rotation-reset]'))update(0);});
 overlay.querySelector('[data-rotation-axis]').addEventListener('change',e=>{selectedAxis=e.target.value;current=0;draw();if(started)onPreview(0,selectedAxis);});
 input.addEventListener('input',()=>{if(input.value!==''&&finite(input.value))update(input.value);});
 dial.addEventListener('pointerdown',e=>{if(e.button!==0)return;dial.focus({preventScroll:true});pointerValue(e,true);if(gesture){try{dial.setPointerCapture?.(e.pointerId);}catch{}e.preventDefault();}});
 enhanceFieldNumbersV19(overlay);const scrubDispose=installFieldNumberScrubberV19(overlay,{onBegin:()=>current,onValue:(_input,next)=>update(next),onEnd:(_input,next,_session,{cancelled})=>{if(cancelled)update(next);}});
 doc.addEventListener('keydown',keydown,true);doc.addEventListener('pointermove',move,true);doc.addEventListener('pointerup',up,true);doc.addEventListener('pointercancel',cancelPointer,true);closeRotation=close;draw();dial.focus({preventScroll:true});return{close:()=>close(false),get value(){return current;}};
}
