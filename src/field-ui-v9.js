import {icon} from './ui-kit.js';
import {createComponentPreview} from './component-preview.js';
import {buildFieldObject} from './scene.js';
import {FIELD_OBJECT_CATALOG,FIELD_CATEGORIES,FIELD_MATERIALS,FIELD_PRESETS,getFieldVariant,makeFieldObject,fieldObjectName,fieldObjectSize} from './field-catalog-v9.js';
import {canResizeFieldObject,editableFieldDimensions,applyFieldPropertyPatch,rotateFieldObjectQuarter,estimateFieldMass,getFieldObjectExtents,fieldObjectDescription,fieldQuaternion} from './field-properties-v10.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>Number(Number(v||0).toFixed(2));
const ib=(action,symbol,label,active=false,disabled=false)=>'<button type="button" class="icon-button'+(active?' active':'')+'" data-fu-action="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'"'+(active?' aria-pressed="true"':'')+(disabled?' disabled':'')+'>'+icon(symbol,16)+'</button>';
const setting=(key,label,value,type='number',extra='')=>'<label class="fu-setting"><span>'+esc(label)+'</span><input data-fu-setting="'+key+'" aria-label="'+esc(label)+'" type="'+type+'" '+(type==='checkbox'?(value?'checked':''):'value="'+esc(value)+'"')+' '+extra+'></label>';
const objectInput=(key,label,value,extra='',short=label)=>'<label><span>'+esc(short)+'</span><input type="number" data-fu-property="'+key+'" aria-label="'+esc(label)+'" value="'+n(value)+'" '+extra+'></label>';
const previewSpec=o=>({...o,x:0,y:0,z:0,physicsPosition:null});
const bottomOf=o=>{const e=getFieldObjectExtents(o);return Number(o.y||0)+e.halfHeight-e.y;};
const massText=o=>{const grams=(Number(o.mass)||0)*1000;return grams>=1000?n(grams/1000)+' кг':n(grams)+' г';};

/** The scene poses its model separately; detail views need that same orientation
 * around the rigid body's centre without the field position or floor shadow. */
export function fieldDetailModelFactory(spec){
 const model=buildFieldObject({...previewSpec(spec),scale:1}),body=model.userData.dynamicBody;
 const shadow=model.getObjectByName('contact-shadow');
 if(shadow){
  shadow.traverse(node=>{node.geometry?.dispose();for(const material of Array.isArray(node.material)?node.material:node.material?[node.material]:[]){material.map?.dispose();material.alphaMap?.dispose();material.dispose();}});
  shadow.removeFromParent();
 }
 if(body){body.position.set(0,0,0);body.quaternion.fromArray(fieldQuaternion(spec));}
 else model.quaternion.fromArray(fieldQuaternion(spec));
 const scale=Number(spec.scale);model.scale.setScalar(Number.isFinite(scale)&&scale>0?Math.max(.1,Math.min(5,scale)):1);
 return model;
}

export function createFieldUI(callbacks){
 let sidebar=null,host=null,mode='objects',category='all',query='',search=false,cards=[],observer=null,detail=null,hover=null,sidebarKey='';
 let panel={open:false,objectId:null,variantId:null,lineId:null,robot:false,expanded:false,more:false};
 let draft=null,drag=null,ghost=null,ghostPreview=null,holdTimer=null,suppressClick=false,suppressTimer=null;
 const state=()=>callbacks.getState();
 const object=()=>panel.objectId?state().objects.find(o=>o.id===panel.objectId):panel.variantId?(draft?.variantId===panel.variantId?draft:makeFieldObject(panel.variantId,'preview')):null;
 function disposeCards(){observer?.disconnect();observer=null;for(const c of cards)c.api?.dispose();cards=[];hover=null;}
 function disposeDetail(){detail?.dispose();detail=null;}
 function disposeViews(){cancelDrag();disposeCards();disposeDetail();sidebar=null;host=null;sidebarKey='';}
 function close(){panel.open=false;disposeDetail();host?.querySelector('.fu-detail-panel')?.remove();}
 function openVariant(id){
  draft=makeFieldObject(id,'preview',{z:.35});
  if(draft?.zoneType==='checkpoint')draft.sequence=1+Math.max(0,...state().objects.filter(o=>o.type==='zone'&&o.zoneType==='checkpoint').map(o=>Number(o.sequence)||0));
  panel={open:true,objectId:null,variantId:id,lineId:null,robot:false,expanded:false,more:false};renderPanel();
 }
 function select(sel){
  if(!sel||!['object','line','robot'].includes(sel.kind)){close();return;}
  const same=panel.open&&(sel.kind==='robot'?panel.robot:sel.kind==='object'?panel.objectId===sel.id:panel.lineId===sel.id);
  panel={...panel,open:true,objectId:sel.kind==='object'?sel.id:null,variantId:null,lineId:sel.kind==='line'?sel.id:null,robot:sel.kind==='robot',...(!same?{expanded:false,more:false}:{})};renderPanel();
 }
 function card(spec){return '<button type="button" class="fu-card" data-fu-variant="'+spec.id+'" draggable="false" title="'+esc(spec.label)+'" aria-label="Рассмотреть: '+esc(spec.label)+'"><span class="fu-card-preview" data-fu-preview="'+spec.id+'" aria-hidden="true"></span><span class="fu-card-name">'+esc(spec.label)+'</span><small>'+esc(fieldObjectSize(spec))+'</small></button>';}
 function listed(){return FIELD_OBJECT_CATALOG.filter(o=>mode==='tracks'?['tracks','zones'].includes(o.category):!['tracks','zones'].includes(o.category)&&(category==='all'||o.category===category)).filter(o=>!query||o.label.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru')));}
 const courseHTML=()=>'<section class="fu-course" data-fu-course></section>';
 function settingsHTML(){const f=state().field;return '<div class="fu-settings-scroll"><label class="fu-setting full"><span>Готовое поле</span><select data-fu-preset aria-label="Готовое поле">'+(f.preset==='custom'?'<option value="custom" selected>Моё поле</option>':'')+FIELD_PRESETS.map(p=>'<option value="'+p.id+'"'+(p.id===f.preset?' selected':'')+'>'+p.label+' · '+p.size+'</option>').join('')+'</select></label><div class="fu-preset-sizes" aria-label="Размеры пустого поля">'+['1.2','2.4','5'].map(s=>'<button type="button" data-fu-size="'+s+'">'+s.replace('.',',')+' × '+s.replace('.',',')+' м</button>').join('')+'</div><label class="fu-setting full"><span>Форма</span><select data-fu-setting="shape" aria-label="Форма поля"><option value="rectangle"'+(f.shape!=='circle'?' selected':'')+'>Прямоугольник</option><option value="circle"'+(f.shape==='circle'?' selected':'')+'>Круг</option></select></label><div class="fu-pair">'+(f.shape==='circle'?setting('diameter','Диаметр, м',f.diameter||f.width,'number','min="0.5" max="12" step="0.01"'):setting('width','Ширина, м',f.width,'number','min="0.6" max="12" step="0.3"')+setting('depth','Длина, м',f.depth,'number','min="0.6" max="12" step="0.3"'))+'</div><div class="fu-pair">'+setting('color','Цвет поля',f.color||'#f1f0e9','color')+setting('border','Бортики',f.border!==false,'checkbox')+'</div>'+setting('grid','Сетка 30 × 30 см',state().view.grid,'checkbox')+setting('snapEnabled','Привязка к сетке',f.snapEnabled,'checkbox')+'<label class="fu-setting"><span>Шаг привязки</span><select data-fu-setting="snapStep" aria-label="Шаг привязки">'+[[.005,'5 мм'],[.01,'1 см'],[.05,'5 см'],[.1,'10 см'],[.3,'30 см']].map(([v,l])=>'<option value="'+v+'"'+((f.snapStep||.01)===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+setting('rays','Область дальномера',state().view.rays,'checkbox')+'<details><summary>Старт и маршрут</summary><div class="fu-pair">'+setting('startX','Старт X, см',n(f.start.x*100),'number','step="1"')+setting('startZ','Старт Z, см',n(f.start.z*100),'number','step="1"')+'</div>'+setting('startYaw','Направление, °',n(f.start.yaw*180/Math.PI),'number','step="15"')+setting('checkpointOrder','Проходить зоны по порядку',f.checkpointOrder!==false,'checkbox')+'<button type="button" class="button soft" data-fu-action="set-start">'+icon('flag',15)+'Поставить робота</button></details>'+courseHTML()+'</div>';}
 function sidebarHTML(){
  let html='<div class="fu-sidebar" data-fu-mode="'+mode+'"><div class="fu-tabs" role="tablist" aria-label="Редактор поля">'+[['objects','cube','Предметы'],['tracks','line','Трасса'],['settings','field','Поле']].map(([id,symbol,label])=>'<button type="button" role="tab" data-fu-mode="'+id+'" aria-selected="'+(id===mode)+'" class="'+(id===mode?'active':'')+'">'+icon(symbol,15)+'<span>'+label+'</span></button>').join('')+'</div>';
  if(mode==='settings')return html+settingsHTML()+'</div>';
  html+='<div class="fu-catalog-tools">'+(search?'<label class="fu-search">'+icon('search',15)+'<input type="search" data-fu-search aria-label="Найти предмет" placeholder="Найти предмет" value="'+esc(query)+'"></label>':mode==='objects'?'<select data-fu-category aria-label="Категория предметов">'+Object.entries(FIELD_CATEGORIES).map(([k,l])=>'<option value="'+k+'"'+(k===category?' selected':'')+'>'+l+'</option>').join('')+'</select>':'<div class="fu-draw-tools">'+ib('draw','pencil','Рисовать линию')+ib('line','line','Прямой отрезок')+ib('erase','eraser','Стереть линию')+'<input data-fu-setting="lineColor" type="color" value="'+(state().field.lineColor||'#252d3d')+'" aria-label="Цвет линии"><input type="number" data-fu-setting="lineWidth" aria-label="Толщина линии, мм" min="5" max="80" step="1" value="'+n(state().field.lineWidth*1000)+'" title="Толщина линии, мм"></div>')+ib(search?'search-close':'search','search',search?'Закрыть поиск предметов':'Найти предмет')+'</div>';
  html+='<div class="fu-card-grid" aria-label="Каталог предметов поля">'+listed().map(card).join('')+'</div>';
  if(mode==='tracks')html+=courseHTML();
  if(mode==='objects'&&state().robot.parts.servo)html+='<div class="fu-servo"><span>'+icon('servo',15)+'</span><input type="range" min="0" max="180" value="'+(state().robot.servoAngle||0)+'" data-fu-servo aria-label="Угол толкателя на поле"><output data-fu-servo-output>'+Math.round(state().robot.servoAngle||0)+'°</output></div>';
  return html+'</div>';
 }
 function mountCards(){
  disposeCards();if(!sidebar)return;
  cards=[...sidebar.querySelectorAll('[data-fu-preview]')].map(el=>({el,spec:getFieldVariant(el.dataset.fuPreview),api:null}));
  const init=c=>{if(!c||c.api||!c.el.isConnected)return;c.api=createComponentPreview(c.el,{component:{...c.spec,variantId:c.spec.id},modelFactory:buildFieldObject,mini:true});};
  observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting)init(cards.find(c=>c.el===e.target));},{root:sidebar,rootMargin:'50px'});
  for(const c of cards){observer.observe(c.el);const b=c.el.parentElement;b.addEventListener('pointerenter',()=>{init(c);if(!matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches)return;hover?.api?.setAutoRotate(false);hover=c;c.api.setAutoRotate(true);});b.addEventListener('pointerleave',()=>c.api?.setAutoRotate(false));b.addEventListener('focusin',()=>{init(c);c.api?.setAutoRotate(matchMedia('(prefers-reduced-motion:no-preference)').matches);});b.addEventListener('focusout',()=>c.api?.setAutoRotate(false));}
 }
 function renderSidebar(force=false){
  if(!sidebar?.isConnected)return;
  const key=JSON.stringify([mode,category,query,search,mode==='settings'?state().field:null,state().robot.parts.servo,mode==='tracks'?[state().field.lineColor,state().field.lineWidth]:null]);
  if(!force&&key===sidebarKey)return;
  cancelDrag();const grid=sidebar.querySelector('.fu-card-grid'),scroll={left:grid?.scrollLeft||0,top:grid?.scrollTop||0};
  disposeCards();sidebar.innerHTML=sidebarHTML();sidebarKey=key;mountCards();const next=sidebar.querySelector('.fu-card-grid');if(next){next.scrollLeft=scroll.left;next.scrollTop=scroll.top;}updateRuntime();
 }
 function dimensionsControls(o){
  if(!canResizeFieldObject(o))return '<div class="fu-size-readonly">'+icon('ruler',13)+'<span>'+esc(fieldObjectSize(o))+'</span></div>';
  const keys=editableFieldDimensions(o),disabled=o.editLocked?'disabled':'';let h='<div class="fu-quick-grid fu-size-grid">';
  for(const key of keys){if(key==='radius'||key==='diameter')h+=objectInput('diameter','Диаметр, см',o.radius*200,'min="1" max="30" step="0.5" '+disabled,'Ø, см');else if(['width','depth','height'].includes(key))h+=objectInput(key,{width:'Ширина, см',depth:'Длина, см',height:'Высота, см'}[key],o[key]*100,'min="0.1" max="30" step="0.5" '+disabled,{width:'Шир., см',depth:'Длин., см',height:'Выс., см'}[key]);}
  return h+'</div>';
 }
 function rotationControls(o){const axes=o.type==='zone'||o.type.startsWith('track-')?['y']:['x','y','z'];return '<div class="fu-rotation-row"><span>Поворот</span>'+axes.map(axis=>'<button type="button" data-fu-action="rotate-'+axis+'" title="Повернуть вокруг '+axis.toUpperCase()+' на 90°" aria-label="Повернуть вокруг '+axis.toUpperCase()+' на 90°"'+(o.editLocked?' disabled':'')+'>'+icon('rotate',13)+'<b>'+axis.toUpperCase()+'</b><small>90°</small></button>').join('')+'</div>';}
 function zoneControls(o){return '<div class="fu-zone-quick"><label>Зона<select data-fu-property="zoneType" aria-label="Назначение зоны"><option value="start"'+(o.zoneType==='start'?' selected':'')+'>Старт</option><option value="checkpoint"'+(o.zoneType==='checkpoint'?' selected':'')+'>Контрольная</option><option value="finish"'+(o.zoneType==='finish'?' selected':'')+'>Финиш</option></select></label>'+(o.zoneType==='checkpoint'?objectInput('sequence','Номер по порядку',o.sequence||1,'min="1" max="99" step="1"','Порядок'):'')+'</div><label class="fu-checkbox"><input type="checkbox" data-fu-property="directed" '+(o.direction!==null&&o.direction!==undefined?'checked':'')+'>Направление въезда</label>'+(o.direction!==null&&o.direction!==undefined?'<div class="fu-quick-grid">'+objectInput('direction','Направление въезда, °',o.direction*180/Math.PI,'step="15"','Курс, °')+objectInput('directionTolerance','Допуск, °',o.directionTolerance||45,'min="5" max="180" step="5"','Допуск, °')+'</div>':'');}
 function basicHTML(o){
  let h=dimensionsControls(o)+rotationControls(o);
  if(o.type==='zone')h+=zoneControls(o);
  else if(o.type.startsWith('track-'))h+='<label class="fu-checkbox"><input type="checkbox" data-fu-property="inverted" '+(o.inverted?'checked':'')+'>Белая линия</label>';
  else h+='<div class="fu-object-summary"><button type="button" class="fu-motion-chip '+(o.locked?'fixed':'')+'" data-fu-action="physical-lock" '+(['ball','can'].includes(o.type)?'disabled':'')+' title="'+(o.locked?'Предмет закреплён в физическом опыте':'Робот может сдвинуть предмет')+'">'+icon(o.locked?'pin':'move',13)+(o.locked?'Закреплён':'Подвижный')+'</button><span data-fu-mass-summary title="'+(o.massMode==='manual'?'Заданная масса':'Оценочная масса')+'">'+massText(o)+'</span><label class="fu-color-dot" title="Цвет предмета"><input type="color" data-fu-property="color" aria-label="Цвет предмета" value="'+(o.color||'#b3c5e2')+'"></label></div>';
  return '<div class="fu-basic-properties">'+h+'</div>';
 }
 function advancedHTML(o){
  const disabled=o.editLocked?' disabled':'';
  let h='<section class="fu-advanced"><div class="fu-quick-grid fu-position-grid">'+objectInput('x','Положение X, см',o.x*100,'step="1"'+disabled,'X, см')+objectInput('y','Низ предмета над полом, см',Math.max(0,bottomOf(o))*100,'min="0" max="300" step="0.5"'+disabled,'Y, см')+objectInput('z','Положение Z, см',o.z*100,'step="1"'+disabled,'Z, см')+'</div>';
  if(o.type!=='zone'&&!o.type.startsWith('track-')){
   h+='<label class="fu-material-label"><span>Материал</span><select data-fu-property="material" aria-label="Материал предмета">'+Object.entries(FIELD_MATERIALS).map(([k,l])=>'<option value="'+k+'"'+(k===o.material?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
   if(canResizeFieldObject(o)&&(o.material==='plastic'||o.material==='pla'))h+='<div class="fu-infill">'+objectInput('infillPercent','Заполнение печати, %',o.infillPercent??20,'min="0" max="100" step="5"','Заполнение, %')+'<span>Оболочка учитывается отдельно</span></div>';
   h+='<div class="fu-mass-row"><label><span>Масса</span><select data-fu-property="massMode" aria-label="Расчёт массы"><option value="auto"'+(o.massMode!=='manual'?' selected':'')+'>По материалу</option><option value="manual"'+(o.massMode==='manual'?' selected':'')+'>Задать вручную</option></select></label>'+objectInput('mass','Масса предмета, г',(o.mass||0)*1000,'min="0.1" max="50000" step="0.1"'+(o.massMode!=='manual'?' readonly':''),'Масса, г')+'</div>';
   h+='<p class="fu-note">'+(o.massMode==='manual'?'Сохраняется заданная масса.':'Оценка по геометрии и материалу; фактическую массу можно задать вручную.')+'</p>';
  }
  const alternatives=FIELD_OBJECT_CATALOG.filter(v=>v.type===o.type&&o.type!=='zone');
  if(alternatives.length>1)h+='<label class="fu-variant-label"><span>Вариант</span><select data-fu-variant-choice aria-label="Вариант предмета"'+disabled+'>'+alternatives.map(v=>'<option value="'+v.id+'"'+(v.id===(o.variantId||panel.variantId)?' selected':'')+'>'+esc(v.label)+'</option>').join('')+'</select></label>';
  return h+'</section>';
 }
 function informationHTML(o){
  const d=fieldObjectDescription(o),paras=v=>(Array.isArray(v)?v:[v]).filter(Boolean).map(t=>'<p>'+esc(t)+'</p>').join('');
  return '<section class="fu-information"><h3>Как использовать</h3>'+paras(d?.summary)+paras(d?.behavior)+(d?.measurement?'<h3>Размеры и масса</h3>'+paras(d.measurement):'')+paras(d?.notes)+'<p>Замок в заголовке защищает положение и размеры в редакторе. Подвижность в опыте задаётся отдельно.</p>'+(o.sourceUrl&&/^https:\/\//.test(o.sourceUrl)?'<a href="'+esc(o.sourceUrl)+'" target="_blank" rel="noopener">Источник размеров</a>':'')+'</section>';
 }
 function robotPanelHTML(){const s=state(),locked=!!s.field.robotEditLocked;return '<header class="fu-detail-header"><strong>Робот</strong><div>'+ib('robot-lock',locked?'lock':'unlock',locked?'Разблокировать робота':'Защитить положение робота',locked)+ib('info','info','Информация об управлении роботом',panel.more)+ib('close','close','Закрыть панель предмета')+'</div></header><div class="fu-detail-scroll"><div class="fu-basic-properties"><div class="fu-quick-grid"><label><span>X, см</span><input type="number" data-fu-robot="x" aria-label="Положение робота X, см" step="1" value="'+n(s.sim.x*100)+'"'+(locked?' disabled':'')+'></label><label><span>Z, см</span><input type="number" data-fu-robot="z" aria-label="Положение робота Z, см" step="1" value="'+n(s.sim.z*100)+'"'+(locked?' disabled':'')+'></label></div><div class="fu-rotation-row"><span>Направление</span><button type="button" data-fu-action="robot-rotate" aria-label="Повернуть робота на 90°"'+(locked?' disabled':'')+'>'+icon('rotate',13)+'90°</button></div></div>'+(panel.more?'<section class="fu-information"><p>Правая кнопка вращает камеру вокруг выбранного робота. Колесо приближает к нему, нажатое колесо перемещает камеру.</p><p>Левой кнопкой можно перенести робота. На телефоне перетаскивайте выбранного робота одним пальцем; два пальца меняют масштаб и положение камеры.</p><p>Замок защищает стартовое положение от редактирования. Он не отключает моторы в опыте.</p></section>':'')+'</div><footer><button type="button" class="button soft" data-fu-action="robot-inspect">'+icon('robot',15)+'Сборка робота</button></footer>';}
 function panelHTML(o){
  const line=panel.lineId?state().lines.find(l=>l.id===panel.lineId):null,name=line?'Нарисованная линия':fieldObjectName(o);
  let h='<header class="fu-detail-header"><strong title="'+esc(name)+'">'+esc(name)+'</strong><div>'+(o?ib('edit-lock',o.editLocked?'lock':'unlock',o.editLocked?'Разблокировать редактирование':'Защитить от случайного перемещения',!!o.editLocked):'')+ib('info','info','Информация о предмете',panel.more)+ib('expand',panel.expanded?'collapse':'expand',panel.expanded?'Уменьшить панель предмета':'Увеличить панель предмета',panel.expanded)+ib('close','close','Закрыть панель предмета')+'</div></header><div class="fu-detail-scroll">';
  if(line)return h+'<div class="fu-basic-properties"><div class="fu-quick-grid">'+objectInput('lineWidth','Толщина линии, мм',line.width*1000,'min="5" max="80" step="1"','Толщина, мм')+'<label class="fu-color"><span>Цвет</span><input type="color" data-fu-property="lineColor" value="'+line.color+'" aria-label="Цвет выбранной линии"></label></div></div>'+(panel.more?'<section class="fu-information"><p>Полоса нанесена на поверхность поля. Датчики линии считывают её цвет. Она не является физическим препятствием.</p></section>':'')+'</div><footer>'+ib('delete','trash','Удалить линию')+'</footer>';
  if(!panel.objectId||panel.expanded)h+='<div class="fu-detail-preview" data-fu-detail-preview></div>';
  h+=basicHTML(o);if(panel.expanded)h+=advancedHTML(o);if(panel.more)h+=informationHTML(o);
  return h+'</div><footer>'+(panel.objectId?'<span class="fu-edit-hint">'+(o.editLocked?'Положение защищено':canResizeFieldObject(o)?'Размеры — за маркеры':'Поворот — кнопками 90°')+'</span>'+ib('duplicate','copy','Копировать предмет')+ib('delete','trash','Удалить предмет',false,!!o.editLocked):'<button type="button" class="button primary" data-fu-action="add">'+icon('plus',15)+'Поставить на поле</button>')+'</footer>';
 }
 function renderPanel(){
  if(!host?.isConnected)return;const o=object(),lineExists=panel.lineId&&state().lines.some(l=>l.id===panel.lineId);
  if(!panel.open||(!o&&!lineExists&&!panel.robot)){close();return;}if(!panel.objectId&&o)draft=o;
  disposeDetail();let el=host.querySelector('.fu-detail-panel');if(!el){el=document.createElement('section');el.setAttribute('aria-label','Свойства предмета');host.appendChild(el);}
  el.className='fu-detail-panel'+(panel.expanded?' expanded':'')+(panel.objectId?' is-installed':' is-draft');el.innerHTML=panel.robot?robotPanelHTML():panelHTML(o);el.onclick=panelClick;el.onchange=panelChange;
  const preview=el.querySelector('[data-fu-detail-preview]');if(o&&preview)detail=createComponentPreview(preview,{component:previewSpec(o),modelFactory:fieldDetailModelFactory,interactive:true});
 }
 function commitPatch(patch){const current=object();if(!current)return;if(panel.objectId)callbacks.onEditObject(panel.objectId,patch);else{draft=applyFieldPropertyPatch(current,patch,{snap:false});renderPanel();}}
 function updateObject(key,value){
  let patch={};if(key==='diameter')patch.radius=Number(value)/200;
  else if(key==='y'){const e=getFieldObjectExtents(object());patch.y=Number(value)/100+e.y-e.halfHeight;}
  else if(['width','depth','height','x','z'].includes(key))patch[key]=Number(value)/100;
  else if(['rotation','direction'].includes(key))patch[key]=Number(value)*Math.PI/180;
  else if(key==='mass')patch={mass:Number(value)/1000,massMode:'manual'};
  else if(key==='infillPercent')patch.infillPercent=Number(value);
  else if(key==='directed')patch.direction=value?0:null;
  else if(key==='inverted')patch={inverted:!!value,lineColor:value?'#ffffff':'#252d3d',color:value?'#27323d':'#fafaf6'};
  else patch[key]=value;commitPatch(patch);
 }
 function panelClick(e){
  const a=e.target.closest('[data-fu-action]')?.dataset.fuAction;if(!a)return;e.stopPropagation();
  if(a==='close'){close();return;}if(a==='robot-lock'){callbacks.onFieldSetting('robotEditLocked',!state().field.robotEditLocked);return;}if(a==='robot-inspect'){callbacks.onRobotInspect?.();return;}if(a==='robot-rotate'){if(!state().field.robotEditLocked)callbacks.onRobotPose?.({yaw:(state().sim.yaw||0)+Math.PI/2});return;}if(a==='info'){panel.more=!panel.more;if(panel.more)panel.expanded=true;renderPanel();return;}
  if(a==='expand'){panel.expanded=!panel.expanded;if(!panel.expanded)panel.more=false;renderPanel();return;}
  if(a==='edit-lock'){commitPatch({editLocked:!object()?.editLocked});return;}
  if(a==='physical-lock'){const o=object();if(o&&!['ball','can'].includes(o.type))commitPatch({locked:!o.locked});return;}
  if(a.startsWith('rotate-')){const o=object();if(!o||o.editLocked)return;const next=rotateFieldObjectQuarter(o,a.slice(7),1);commitPatch(Object.fromEntries(['x','y','z','rotation','quaternion','physicsPosition'].filter(k=>k in next).map(k=>[k,next[k]])));return;}
  if(a==='add'){const added=callbacks.onAddObject(draft||object());if(added)select({kind:'object',id:added.id});return;}
  if(a==='delete'){const selection=panel.lineId?{kind:'line',id:panel.lineId}:{kind:'object',id:panel.objectId};callbacks.onDelete(selection);return;}
  if(a==='duplicate')callbacks.onDuplicate({kind:'object',id:panel.objectId});
 }
 function panelChange(e){
  const el=e.target;if(el.dataset.fuRobot){callbacks.onRobotPose?.({[el.dataset.fuRobot]:Number(el.value)/100});return;}if(el.matches('[data-fu-variant-choice]')){const spec=makeFieldObject(el.value,'draft'),old=object();if(panel.objectId)callbacks.onReplaceObject(panel.objectId,{...spec,id:old.id,x:old.x,y:old.y,z:old.z,rotation:old.rotation,quaternion:old.quaternion,physicsPosition:old.physicsPosition});else{panel.variantId=el.value;draft={...spec,x:old.x,y:old.y,z:old.z,rotation:old.rotation};renderPanel();}return;}
  const key=el.dataset.fuProperty;if(!key)return;const value=el.type==='checkbox'?el.checked:el.value;if(panel.lineId){callbacks.onLineEdit(panel.lineId,key,value);return;}updateObject(key,value);
 }
 function sidebarClick(e){
  if(suppressClick){e.preventDefault();return;}const b=e.target.closest('[data-fu-mode]');if(b?.tagName==='BUTTON'){mode=b.dataset.fuMode;query='';search=false;sidebarKey='';renderSidebar();return;}
  const v=e.target.closest('[data-fu-variant]');if(v){openVariant(v.dataset.fuVariant);return;}
  const size=e.target.closest('[data-fu-size]');if(size){callbacks.onFieldSetting('size',Number(size.dataset.fuSize));return;}
  const a=e.target.closest('[data-fu-action]')?.dataset.fuAction;if(a==='search'||a==='search-close'){search=!search;if(!search)query='';renderSidebar(true);sidebar.querySelector('[data-fu-search]')?.focus();}else if(['draw','line','erase'].includes(a))callbacks.onTool(a);else if(a==='set-start')callbacks.onTool('start');
 }
 function sidebarChange(e){const el=e.target;if(el.matches('[data-fu-category]')){category=el.value;renderSidebar(true);}else if(el.matches('[data-fu-preset]'))callbacks.onPreset(el.value);else if(el.matches('[data-fu-setting]'))callbacks.onFieldSetting(el.dataset.fuSetting,el.type==='checkbox'?el.checked:el.value);}
 function sidebarInput(e){const el=e.target;if(el.matches('[data-fu-search]')){query=el.value;const position=el.selectionStart;renderSidebar(true);const next=sidebar.querySelector('[data-fu-search]');next?.focus();try{next?.setSelectionRange(position,position);}catch{}}if(el.matches('[data-fu-servo]')){callbacks.onServo(Number(el.value));const out=sidebar.querySelector('[data-fu-servo-output]');if(out)out.textContent=el.value+'°';}}
 function suppressPointerClick(){suppressClick=true;clearTimeout(suppressTimer);suppressTimer=setTimeout(()=>{suppressClick=false;},450);}
 function cancelDrag(){
  clearTimeout(holdTimer);holdTimer=null;const previous=drag;drag=null;
  ghostPreview?.dispose();ghostPreview=null;ghost?.remove();ghost=null;callbacks.onCatalogPreview?.(null);
  sidebar?.querySelectorAll('.fu-card.is-holding').forEach(el=>el.classList.remove('is-holding'));
  if(previous?.capture?.hasPointerCapture?.(previous.pointerId))previous.capture.releasePointerCapture(previous.pointerId);
 }
 function updateDragPreview(){
  if(!drag||drag.mode!=='drag')return;const pose=callbacks.onCatalogPreview?.(drag.spec,drag.lastX,drag.lastY);
  if(ghost){ghost.style.left=drag.lastX+'px';ghost.style.top=drag.lastY+'px';ghost.classList.toggle('over-field',!!pose);}
 }
 function activateDrag(){
  if(!drag||drag.mode!=='pending')return;drag.mode='drag';suppressPointerClick();hover?.api?.setAutoRotate(false);
  ghost=document.createElement('div');ghost.className='fu-drag-model';ghost.setAttribute('aria-hidden','true');ghost.innerHTML='<div class="fu-drag-model-canvas"></div><span>'+esc(drag.spec.label)+'</span>';document.body.appendChild(ghost);
  ghostPreview=createComponentPreview(ghost.firstElementChild,{component:previewSpec(drag.spec),modelFactory:fieldDetailModelFactory,mini:true,autoRotate:!matchMedia('(prefers-reduced-motion:reduce)').matches});updateDragPreview();
 }
 function pointerDown(e){
  if(e.target.matches('[data-fu-servo]')){callbacks.onBeginServoEdit?.();return;}
  if(e.button!==0||!e.isPrimary)return;const card=e.target.closest('[data-fu-variant]');if(!card)return;
  cancelDrag();clearTimeout(suppressTimer);suppressClick=false;const grid=card.closest('.fu-card-grid');
  drag={id:card.dataset.fuVariant,spec:makeFieldObject(card.dataset.fuVariant,'draft'),pointerId:e.pointerId,pointerType:e.pointerType,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,mode:'pending',moved:false,bottom:matchMedia('(max-width:900px)').matches,grid,scrollX:grid?.scrollLeft||0,scrollY:grid?.scrollTop||0,capture:sidebar};
  e.preventDefault();card.focus({preventScroll:true});card.classList.add('is-holding');sidebar.setPointerCapture?.(e.pointerId);holdTimer=setTimeout(activateDrag,320);
 }
 function pointerMove(e){
  if(!drag||drag.pointerId!==e.pointerId)return;drag.lastX=e.clientX;drag.lastY=e.clientY;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)>8)drag.moved=true;
  if(drag.mode==='pending'&&drag.pointerType!=='mouse'){const along=Math.abs(drag.bottom?dx:dy),cross=Math.abs(drag.bottom?dy:dx);if(along>8&&along>cross*1.15){clearTimeout(holdTimer);drag.mode='scroll';sidebar.querySelector('.is-holding')?.classList.remove('is-holding');}}
  if(drag.mode==='scroll'&&drag.grid){if(drag.bottom)drag.grid.scrollLeft=drag.scrollX-dx;else drag.grid.scrollTop=drag.scrollY-dy;}
  else if(drag.mode==='drag')updateDragPreview();
  if(e.cancelable)e.preventDefault();
 }
 function pointerUp(e){
  if(!drag||drag.pointerId!==e.pointerId)return;const previous=drag,pose=previous.mode==='drag'?callbacks.getDropPoint(e.clientX,e.clientY,previous.spec):null;
  cancelDrag();suppressPointerClick();if(e.cancelable)e.preventDefault();
  if(previous.mode==='drag'){if(pose)callbacks.onAddObject(previous.spec,pose);}
  else if(previous.mode==='pending'&&!previous.moved)openVariant(previous.id);
 }
 function abortPointer(e){if(!drag||e?.pointerId!==undefined&&e.pointerId!==drag.pointerId)return;cancelDrag();suppressPointerClick();}
 function keyDown(e){if(e.key==='Escape'&&drag){cancelDrag();suppressPointerClick();}}
 let lastCourseKey='',courseMarkup='';
 function updateRuntime(){
  const s=state(),zones=s.objects.filter(o=>o.type==='zone'),course=s.sim.course||{},passed=new Set(course.passed||[]),events=course.events||[],completed=new Set([...passed,...events.filter(e=>e.type==='start'||e.type==='finish').map(e=>e.id)]),checkpoints=zones.filter(o=>o.zoneType==='checkpoint');
  const key=JSON.stringify([zones.map(o=>[o.id,o.label,o.zoneType,o.sequence]),[...completed],course.finished,course.finished?course.elapsed:0,events.at(-1)]);
  if(key!==lastCourseKey){lastCourseKey=key;const rejected=events.at(-1)?.type==='rejected'?events.at(-1):null;courseMarkup=zones.length?'<header><strong>Маршрут</strong><span>'+passed.size+' / '+checkpoints.length+'</span></header><ol>'+zones.map(o=>'<li class="'+(completed.has(o.id)?'passed':'')+'">'+icon(completed.has(o.id)?'check':'target',13)+'<span>'+esc(fieldObjectName(o))+(o.zoneType==='checkpoint'?' '+(o.sequence||1):'')+'</span></li>').join('')+'</ol>'+(course.finished?'<p>Финиш · '+Number(course.elapsed||0).toFixed(1)+' с</p>':rejected?'<p class="fu-course-rejected">'+esc(rejected.reason==='direction'?'Въезд с другой стороны':rejected.reason==='order'?'Нарушен порядок зон':'Пройдите все контрольные зоны')+'</p>':''):'<p class="fu-note">Добавьте старт, контрольные зоны и финиш из каталога трассы.</p>';}
  for(const el of document.querySelectorAll('[data-fu-course]'))if(el.dataset.courseKey!==key){el.innerHTML=courseMarkup;el.dataset.courseKey=key;}
  const o=object(),el=host?.querySelector('.fu-detail-panel');if(panel.robot&&el){for(const input of el.querySelectorAll('[data-fu-robot]'))if(document.activeElement!==input)input.value=n(state().sim[input.dataset.fuRobot]*100);return;}if(!o||!el||!panel.objectId)return;
  const valueFor={width:o.width*100,depth:o.depth*100,height:o.height*100,diameter:o.radius*200,x:o.x*100,y:Math.max(0,bottomOf(o))*100,z:o.z*100,mass:o.mass*1000};
  for(const input of el.querySelectorAll('input[data-fu-property]')){const v=valueFor[input.dataset.fuProperty];if(Number.isFinite(v)&&document.activeElement!==input)input.value=n(v);}
  const mass=el.querySelector('[data-fu-mass-summary]');if(mass)mass.textContent=massText(o);
 }
 function render(el,main){
  sidebar=el;host=main;sidebar.onclick=sidebarClick;sidebar.onchange=sidebarChange;sidebar.oninput=sidebarInput;sidebar.onpointerdown=pointerDown;
  sidebar.onkeydown=e=>{if(e.target.matches('[data-fu-servo]')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)&&!e.repeat)callbacks.onBeginServoEdit?.();};
  sidebar.ondragstart=e=>e.preventDefault();renderSidebar();renderPanel();
 }
 document.addEventListener('pointermove',pointerMove,{passive:false});document.addEventListener('pointerup',pointerUp);document.addEventListener('pointercancel',abortPointer);document.addEventListener('lostpointercapture',e=>{if(drag?.capture===e.target)abortPointer(e);});document.addEventListener('keydown',keyDown);window.addEventListener('blur',()=>abortPointer());
 return {render,select,openVariant,close,disposeViews,refreshPanel:renderPanel,updateRuntime,cancelDrag,setMode:value=>{mode=value;renderSidebar(true);},onBeginServoEdit:callbacks.onBeginServoEdit};
}
