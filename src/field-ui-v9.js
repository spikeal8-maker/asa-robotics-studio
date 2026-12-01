import {zoneInkEnabledV17} from './field-zones-v17.js';
import {normalizeDriveModelV17} from './drive-model-v17.js';
import {icon} from './ui-kit.js';
import {fieldDockToggleMarkupV24} from './studio-layout-v24.js';
import {createComponentPreview} from './component-preview.js';
import {buildFieldObject,buildFieldCatalogObjectV24} from './scene.js';
import {FIELD_OBJECT_CATALOG,FIELD_CATEGORIES,FIELD_MATERIALS,FIELD_PRESETS,FIELD_LINE_COLORS,fieldPresetPreviewSVG,getFieldVariant,makeFieldObject,fieldObjectName,fieldObjectSize} from './field-catalog-v9.js';
import {canResizeFieldObject,editableFieldDimensions,applyFieldPropertyPatch,rotateFieldObject,rotateFieldObjectQuarter,FIELD_MATERIAL_PROFILES,FIELD_MASS_LIMIT,fieldDimensionLimit,getFieldObjectExtents,fieldObjectDescription,fieldQuaternion} from './field-properties-v10.js';
import {terrainSlopeDegrees} from './field-geometry-v8.js';
import {isRobotPoseLockedV19} from './field-lock-v19.js';
import {fieldSwatchSelectV19,handleFieldSwatchClickV19,syncFieldSwatchV19,enhanceFieldNumbersV19,installFieldNumberScrubberV19,openFieldRotationDialogV19,closeFieldInspectorPopupsV19} from './field-inspector-v19.js';
import {fieldImageTileHTMLV22,fieldSettingsKey} from './field-image-controls-v13.js';
import {fieldColorSelect,drawingWidthInput,courseLineMarks} from './field-controls-v14.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>Number(Number(v||0).toFixed(2));
const ib=(action,symbol,label,active=false,disabled=false)=>'<button type="button" class="icon-button'+(active?' active':'')+'" data-fu-action="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'"'+(active?' aria-pressed="true"':'')+(disabled?' disabled':'')+'>'+icon(symbol,16)+'</button>';
const settingIcons={border:'cube',grid:'grid',snapEnabled:'magnet',checkpoints:'target',checkpointNumbers:'text',rays:'sensor',lineSensors:'eye',trail:'line',checkpointOrder:'layers',stopAtFinish:'stop'};
const settingIcon=key=>key==='sound'?'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3V9Z"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>':key==='finishEffects'?'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/></svg>':icon(settingIcons[key]||'tune',15);
const setting=(key,label,value,type='number',extra='')=>{const input='<input data-fu-setting="'+key+'" aria-label="'+esc(label)+'" type="'+type+'" '+(type==='checkbox'?(value?'checked':''):'value="'+esc(value)+'"')+' '+extra+'>';return type==='checkbox'?'<label class="fu-setting fu-setting-toggle">'+input+settingIcon(key)+'<span>'+esc(label)+'</span></label>':'<label class="fu-setting"><span>'+esc(label)+'</span>'+input+'</label>';};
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
 let sidebar=null,host=null,mode='objects',category='all',query='',search=false,cards=[],observer=null,detail=null,hover=null,sidebarKey='',imageExpanded=false;
 const openSettingsGroups=new Set(['grid']);
 let panel={open:false,objectId:null,variantId:null,lineId:null,robot:false,image:false,expanded:false,more:false};
 let draft=null,drag=null,ghost=null,ghostPreview=null,holdTimer=null,suppressClick=false,suppressTimer=null;
 const state=()=>callbacks.getState();
 const object=()=>panel.objectId?state().objects.find(o=>o.id===panel.objectId):panel.variantId?(draft?.variantId===panel.variantId?draft:makeFieldObject(panel.variantId,'preview')):null;
 const numberEditors=new Map();let numberCleanupDepth=0;
 function removeNumberEditor(root){const dispose=numberEditors.get(root);numberEditors.delete(root);if(!dispose)return;numberCleanupDepth++;try{dispose();}finally{numberCleanupDepth--;}}
 function disposeCards(){observer?.disconnect();observer=null;for(const c of cards)c.api?.dispose();cards=[];hover=null;}
 function disposeDetail(){detail?.dispose();detail=null;}
 function disposeViews(){closeFieldInspectorPopupsV19();cancelDrag();disposeCards();disposeDetail();for(const root of [...numberEditors.keys()])removeNumberEditor(root);host?.querySelector('.fu-drawing-panel')?.remove();sidebar=null;host=null;sidebarKey='';}
 function close(){closeFieldInspectorPopupsV19();panel.open=false;disposeDetail();const el=host?.querySelector('.fu-detail-panel');removeNumberEditor(el);el?.remove();}
 function openVariant(id){
  closeFieldInspectorPopupsV19();
  draft=makeFieldObject(id,'preview',{z:.35});
  if(draft?.zoneType==='checkpoint')draft.sequence=1+Math.max(0,...state().objects.filter(o=>o.type==='zone'&&o.zoneType==='checkpoint').map(o=>Number(o.sequence)||0));
  panel={open:true,objectId:null,variantId:id,lineId:null,robot:false,image:false,expanded:false,more:false};renderPanel();
 }
 function select(sel){
  closeFieldInspectorPopupsV19();
  if(!sel||!['object','line','robot','image'].includes(sel.kind)){close();return;}
  const same=panel.open&&(sel.kind==='image'?panel.image:sel.kind==='robot'?panel.robot:sel.kind==='object'?panel.objectId===sel.id:panel.lineId===sel.id);
  panel={...panel,open:true,objectId:sel.kind==='object'?sel.id:null,variantId:null,lineId:sel.kind==='line'?sel.id:null,robot:sel.kind==='robot',image:sel.kind==='image',...(!same?{expanded:false,more:false}:{})};renderPanel();
 }
 function card(spec){return '<button type="button" class="fu-card" data-fu-variant="'+spec.id+'" draggable="false" title="'+esc(spec.label)+'" aria-label="Рассмотреть: '+esc(spec.label)+'"><span class="fu-card-preview" data-fu-preview="'+spec.id+'" aria-hidden="true"></span><span class="fu-card-name">'+esc(spec.label)+'</span><small>'+esc(fieldObjectSize(spec))+'</small></button>';}
 function listed(){const order=['ball','can','block','wall','cup','platform','ramp','hill','arch','book','brick'];return FIELD_OBJECT_CATALOG.filter(o=>mode==='tracks'?['tracks','zones'].includes(o.category):!['tracks','zones'].includes(o.category)&&(category==='all'||o.category===category)).filter(o=>!query||o.label.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru'))).sort((a,b)=>mode==='objects'?order.indexOf(a.type)-order.indexOf(b.type):0);}
 function swatches(value,property=false){return '<div class="fu-line-swatches" role="group" aria-label="Цвет разметки">'+FIELD_LINE_COLORS.map(c=>'<button type="button" data-fu-swatch="'+c.value+'" '+(property?'data-fu-selected-color="true" ':'')+'style="--swatch:'+c.value+'" class="'+(c.value.toLowerCase()===String(value).toLowerCase()?'active':'')+'" title="'+esc(c.label)+'" aria-label="'+esc(c.label)+'" aria-pressed="'+(c.value.toLowerCase()===String(value).toLowerCase())+'"></button>').join('')+'</div>';}
 function presetHTML(){
  const f=state().field,p=FIELD_PRESETS.find(p=>p.id===f.preset),summary=callbacks.getFieldSummary?.()||{};
  const name=summary.name||p?.label||'Моё поле',size=summary.dimensions||(f.shape==='circle'?'Ø '+f.width:f.width+' × '+f.depth)+' м';
  return '<div class="fu-preset-head"><button type="button" class="fu-field-selector" data-fu-action="fields-gallery" aria-label="Выбрать поле" aria-description="'+esc(name+' · '+size)+'" title="'+esc(name+' · '+size)+'" aria-haspopup="dialog"><span class="fu-preset-thumb" aria-hidden="true">'+(summary.thumbnail||fieldPresetPreviewSVG(p?.id||'empty',{seed:f.seed||1}))+'</span><span class="fu-current-field"><strong>'+esc(name)+'</strong><small>'+esc(size)+(summary.dirty?'<i class="fu-unsaved-dot" title="Есть несохранённые изменения" aria-label="Есть несохранённые изменения"></i>':'')+'</small></span>'+icon('field',15)+'</button>'+fieldDockToggleMarkupV24(state().layout?.mobileFieldDockCollapsed===true)+fileActionsHTML()+'</div>';
 }
 function fileActionsHTML(){return '<div class="fu-file-actions" role="group" aria-label="Сохранение и обмен полями">'+[['field-save','save','Сохранить в мои поля'],['field-export','download','Скачать файл поля'],['field-import','upload','Открыть файл поля']].map(([action,symbol,title])=>'<button type="button" data-fu-action="'+action+'" title="'+title+'" aria-label="'+title+'">'+icon(symbol,14)+'</button>').join('')+'</div>';}
 function trackWidthHTML(){
  const width=Math.max(5,Math.min(80,Math.round(Number(state().field.lineWidth)*1000)||20));
  return '<label class="fu-track-width-v22" title="Толщина трассы и новых линий; стартовые и финишные черты сохраняются"><input type="number" data-fu-setting="courseLineWidth" data-fu-no-scrub aria-label="Толщина трассы и новых линий, мм" min="5" max="80" step="1" value="'+width+'"><span>мм</span></label>';
 }
 function drawingPanelVisible(){const sidebarVisible=callbacks.isSidebarVisible?.()??state().layout?.inspectorHidden!==true;return ['draw','line','erase'].includes(state().tool)&&!(mode==='tracks'&&sidebar?.isConnected&&sidebarVisible);}
 function refreshDrawingVisibility(){if(host?.isConnected&&!!host.querySelector('.fu-drawing-panel')!==drawingPanelVisible())renderDrawingPanel();}
 function renderDrawingPanel(){
  if(!host?.isConnected||numberCleanupDepth)return;const tool=state().tool;
  const previous=host.querySelector('.fu-drawing-panel');removeNumberEditor(previous);previous?.remove();if(!drawingPanelVisible())return;
  const el=document.createElement('section');el.className='fu-drawing-panel';el.setAttribute('aria-label','Настройки рисования');
  el.innerHTML='<header>'+icon(tool==='draw'?'pencil':tool==='line'?'line':'eraser',15)+'<strong>'+({draw:'Рисовать',line:'Отрезок',erase:'Ластик'}[tool])+'</strong>'+ib('draw-done','check','Завершить рисование')+'</header>'+(tool==='erase'?'<p>Коснитесь штриха, чтобы удалить его.</p>':'<div class="fu-mark-controls">'+drawingWidthInput(state().field.lineWidth,{label:'мм',noScrub:true})+fieldColorSelect(state().field.lineColor)+'</div>');
  el.onclick=sidebarClick;el.onchange=sidebarChange;host.appendChild(el);mountNumberEditor(el);
 }
 function settingsHTML(){
  const f=state().field,v=state().view,drive=normalizeDriveModelV17(state().robot.driveModel);
  const choices=(key,label,value,options)=>'<label class="fu-setting"><span>'+label+'</span><select data-fu-setting="'+key+'" aria-label="'+label+'">'+options.map(([id,name])=>'<option value="'+id+'"'+(String(value)===String(id)?' selected':'')+'>'+name+'</option>').join('')+'</select></label>';
  const group=(id,symbol,label,content,title='')=>'<details class="fu-settings-section fu-settings-group-v22" data-fu-settings-group="'+id+'"'+(openSettingsGroups.has(id)?' open':'')+'><summary title="'+esc(title||label)+'">'+icon(symbol,15)+'<span>'+label+'</span></summary><div>'+content+'</div></details>';
  const dimensions='<section class="fu-settings-section fu-field-size-v22"><div class="fu-shape-options" role="group" aria-label="Форма поля">'+[['rectangle','Прямоугольник'],['circle','Круг']].map(([id,label])=>'<button type="button" data-fu-shape="'+id+'" aria-pressed="'+((f.shape||'rectangle')===id)+'">'+label+'</button>').join('')+'</div><div class="fu-pair '+(f.shape==='circle'?'fu-single':'')+'">'+(f.shape==='circle'?setting('diameter','Диаметр, м',f.diameter||f.width,'number','min="0.5" max="12" step="0.01"'):setting('width','Ширина, м',f.width,'number','min="0.6" max="12" step="0.1"')+setting('depth','Длина, м',f.depth,'number','min="0.6" max="12" step="0.1"'))+'</div><div class="fu-preset-sizes" aria-label="Быстрый размер поля">'+['1.2','2.4','5'].map(x=>'<button type="button" '+(f.shape==='circle'?'data-fu-diameter':'data-fu-size')+'="'+x+'">'+(f.shape==='circle'?'Ø '+x.replace('.',','):x.replace('.',',')+' × '+x.replace('.',','))+' м</button>').join('')+'</div>'+setting('border','Бортики',f.border!==false,'checkbox')+fieldSwatchSelectV19(f.surface||'white',{scope:'setting',key:'surface',label:'Поверхность',className:'fu-field-surface',choices:[{value:'white',label:'Белый матовый',color:'#fafaf6'},{value:'light',label:'Светло-серый',color:'#e2e5e9'},{value:'dark',label:'Тёмный матовый',color:'#27323d'}]})+'</section>';
  const grid=setting('grid','Показывать сетку',v.grid,'checkbox')+choices('gridStep','Ячейка',f.gridStep||.3,[[.1,'10 × 10 см'],[.3,'30 × 30 см'],[.5,'50 × 50 см'],[1,'1 × 1 м'],...([.1,.3,.5,1].includes(f.gridStep||.3)?[]:[[f.gridStep,'Свой шаг']])])+setting('gridStepCm','Свой шаг, см',Number(((f.gridStep||.3)*100).toFixed(2)),'number','min="5" max="100" step="0.1" data-fu-no-scrub')+setting('snapEnabled','Привязка',f.snapEnabled,'checkbox')+choices('snapDistance','Радиус',f.snapDistance||.015,[[.01,'1 см'],[.015,'1,5 см'],[.02,'2 см']]);
  const display=setting('checkpoints','Контрольные зоны',v.checkpoints!==false,'checkbox')+setting('checkpointNumbers','Подписи зон',v.checkpointNumbers!==false,'checkbox')+setting('rays','Область дальномера',!!v.rays,'checkbox')+setting('lineSensors','Пятна датчиков линии',!!v.lineSensors,'checkbox')+setting('trail','След робота',v.trail!==false,'checkbox')+setting('sound','Звук',!!v.sound,'checkbox')+setting('finishEffects','Эффект на финише',v.finishEffects!==false,'checkbox');
  const course=setting('checkpointOrder','Зоны по порядку',f.checkpointOrder!==false,'checkbox')+'<div class="fu-start-fields">'+setting('startX','Старт X, см',n(f.start.x*100),'number','step="1"')+setting('startZ','Старт Y, см',n(f.start.z*100),'number','step="1"')+setting('startYaw','Курс, °',n(f.start.yaw*180/Math.PI),'number','step="15"')+'</div><button type="button" class="button soft" data-fu-action="set-start" title="Выбрать стартовую точку на поле">'+icon('flag',14)+'<span>Поставить робота</span></button>';
  const motors=choices('driveMode','Модель привода',drive.mode,[['realistic','С инерцией и разбросом'],['ideal','Идеальные моторы']])+(drive.mode==='realistic'?setting('driveMismatch','Разброс пары, %',drive.mismatchPercent,'number','min="0" max="12" step="0.2"'):'');
  return '<div class="fu-settings-scroll">'+dimensions+group('grid','magnet','Сетка и привязка',grid,'Привязка к сетке и краям предметов. Alt временно отключает привязку.')+group('display','eye','Отображение и звук',display)+group('course','flag','Старт и прохождение',course,'Финиш фиксирует время; остановку задаёт программа по показаниям датчиков.')+(!state().robot.manipulator?group('motors','motor','Двигатели',motors,'Скорость задаёт мощность ШИМ; движение зависит от питания, нагрузки и инерции.'):'')+'</div>';
 }
 function sidebarHTML(){
  let html='<div class="fu-sidebar fu-sidebar-v22" data-fu-mode="'+mode+'">'+presetHTML()+'<div class="fu-tabs" role="tablist" aria-label="Редактор поля">'+[['objects','cube','Предметы'],['tracks','line','Трасса'],['settings','field','Поле']].map(([id,symbol,label])=>'<button type="button" role="tab" data-fu-mode="'+id+'" aria-selected="'+(id===mode)+'" class="'+(id===mode?'active':'')+'">'+icon(symbol,15)+'<span>'+label+'</span></button>').join('')+'</div>';
  if(mode==='settings')return html+settingsHTML()+'</div>';
  const searchInput='<label class="fu-search">'+icon('search',15)+'<input type="search" data-fu-search aria-label="Найти предмет" placeholder="Найти предмет" value="'+esc(query)+'"></label>';
  if(mode==='objects')html+='<div class="fu-catalog-tools">'+(search?searchInput:'<select data-fu-category aria-label="Категория предметов">'+Object.entries(FIELD_CATEGORIES).map(([k,l])=>'<option value="'+k+'"'+(k===category?' selected':'')+'>'+l+'</option>').join('')+'</select>')+ib(search?'search-close':'search','search',search?'Закрыть поиск предметов':'Найти предмет')+'</div>';
  else html+='<div class="fu-track-tools-v22" role="group" aria-label="Инструменты трассы">'+(search?searchInput:'<div class="fu-draw-tools">'+ib('draw','pencil','Рисовать от руки',state().tool==='draw')+ib('line','line','Прямой отрезок',state().tool==='line')+ib('erase','eraser','Стереть штрих',state().tool==='erase')+ib('text','text','Добавить надпись')+'</div>'+trackWidthHTML()+fieldColorSelect(state().field.lineColor))+ib(search?'search-close':'search','search',search?'Закрыть поиск предметов':'Найти предмет')+'</div>';
  html+='<div class="fu-card-grid" aria-label="Каталог предметов поля">'+listed().map(card).join('')+(mode==='tracks'?fieldImageTileHTMLV22(state().field,{status:callbacks.getFieldImageStatus?.()||'ready'}):'')+'</div>';
  return html+'</div>';
 }

 function mountCards(){
  disposeCards();if(!sidebar)return;
  cards=[...sidebar.querySelectorAll('[data-fu-preview]')].map(el=>({el,spec:getFieldVariant(el.dataset.fuPreview),api:null,inView:false}));
  const init=c=>{if(!c||c.api||!c.el.isConnected)return;c.api=createComponentPreview(c.el,{component:{...c.spec,variantId:c.spec.id},modelFactory:buildFieldCatalogObjectV24,mini:true});};
  observer=new IntersectionObserver(entries=>{for(const e of entries){const card=cards.find(c=>c.el===e.target);if(card)card.inView=e.isIntersecting;if(e.isIntersecting)init(card);card?.api?.setActive?.(e.isIntersecting);}},{root:sidebar,rootMargin:'50px'});
  for(const c of cards){observer.observe(c.el);const b=c.el.parentElement;b.addEventListener('pointerenter',()=>{init(c);if(!matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches)return;hover?.api?.setAutoRotate(false);hover=c;c.api.setAutoRotate(true);});b.addEventListener('pointerleave',()=>c.api?.setAutoRotate(false));b.addEventListener('focusin',()=>{init(c);c.api?.setAutoRotate(matchMedia('(prefers-reduced-motion:no-preference)').matches);});b.addEventListener('focusout',()=>c.api?.setAutoRotate(false));}
 }
 function renderSidebar(force=false){
  if(!sidebar?.isConnected||numberCleanupDepth)return;
  const key=JSON.stringify([mode,category,query,search,state().field.preset,state().field.seed,state().tool,mode==='settings'?[fieldSettingsKey(state().field),state().view,imageExpanded]:null,state().robot.parts.servo,mode==='tracks'?[state().field.lineColor,state().field.lineWidth,courseLineMarks(state().lines).map(l=>l.width),fieldSettingsKey(state().field),imageExpanded]:null]);
  if(!force&&key===sidebarKey)return;
  cancelDrag();const grid=sidebar.querySelector('.fu-card-grid'),scroll={left:grid?.scrollLeft||0,top:grid?.scrollTop||0,settings:sidebar.querySelector('.fu-settings-scroll')?.scrollTop||0};
  disposeCards();removeNumberEditor(sidebar);sidebar.innerHTML=sidebarHTML();sidebarKey=key;mountCards();mountNumberEditor(sidebar);renderDrawingPanel();const next=sidebar.querySelector('.fu-card-grid');if(next){next.scrollLeft=scroll.left;next.scrollTop=scroll.top;}const settings=sidebar.querySelector('.fu-settings-scroll');if(settings)settings.scrollTop=scroll.settings;updateRuntime();
 }
 function materialControl(o){const options=Object.entries(FIELD_MATERIALS);if(!options.some(([key])=>key===o.material))options.unshift([o.material||'plastic',o.material||'Пластик']);return fieldSwatchSelectV19(o.material,{key:'material',label:'Материал',className:'fu-material-cell',title:'Материал определяет текстуру, массу и контакт с поверхностью',choices:options.map(([value,label])=>({value,label,color:FIELD_MATERIAL_PROFILES[value]?.color||o.color}))});}
 function dimensionsControls(o){
  const editable=canResizeFieldObject(o),disabled=o.editLocked?'disabled':'',physical=o.type!=='zone'&&!o.type.startsWith('track-');
  if(o.type==='zone')return objectInput('zoneDiameter',o.zoneType==='checkpoint'?'Диаметр зоны, см':'Сторона зоны, см',Math.max(o.width,o.depth)*100,'min="5" max="'+fieldDimensionLimit(o,'width')*100+'" step="1" '+disabled,o.zoneType==='checkpoint'?'Диаметр, см':'Сторона, см');
  const values={width:o.width||o.radius*2||.3,depth:o.depth||o.radius*2||.3,height:o.height||o.radius*2||.001};
  const keys=editable?editableFieldDimensions(o):['width','depth','height'];let h='<div class="fu-quick-grid fu-size-grid'+(physical?' with-material':'')+'">';
  for(const key of keys){if(key==='radius'||key==='diameter')h+=objectInput('diameter','Диаметр, см',o.radius*200,'min="1" max="'+fieldDimensionLimit(o,'width')*100+'" step="0.5" '+disabled,'Ø, см');else if(['width','depth','height'].includes(key))h+=objectInput(key,{width:'Ширина, см',depth:'Длина, см',height:'Высота, см'}[key],values[key]*100,'min="0.1" max="'+fieldDimensionLimit(o,key)*100+'" step="0.5" '+(editable?disabled:'readonly title="Размер стандартного предмета"'),{width:'Шир., см',depth:'Длин., см',height:'Выс., см'}[key]);}
  if(physical)h+=materialControl(o);if(!physical)h+='<button type="button" class="fu-flat-turn" data-fu-action="rotate-y" aria-label="Повернуть разметку на 90°" title="Повернуть в плоскости поля на 90°" '+disabled+'>'+icon('rotate',14)+'90°</button>';return h+'</div>';
 }
 function motionControl(o){const title=o.locked?'Закреплён в опыте. Нажмите, чтобы робот мог сдвигать предмет.':'Подвижный в опыте: падает и реагирует на толчки. Нажмите для закрепления.';return '<button type="button" class="fu-motion-chip '+(o.locked?'fixed':'')+'" data-fu-action="physical-lock" '+(['ball','can'].includes(o.type)?'disabled':'')+' title="'+title+'" aria-label="'+title+'">'+icon(o.locked?'pin':'move',13)+'<span>'+(o.locked?'Закреплён':'Подвижный')+'</span></button>';}
 function rotationControls(o){const flat=o.type==='zone'||o.type.startsWith('track-'),axes=flat?['y']:['x','y','z'];return '<div class="fu-rotation-row">'+(flat?'':motionControl(o))+axes.map(axis=>'<button type="button" data-fu-action="rotate-'+axis+'" title="Повернуть вокруг '+axis.toUpperCase()+' на 90°" aria-label="Повернуть вокруг '+axis.toUpperCase()+' на 90°"'+(o.editLocked?' disabled':'')+'>'+icon('rotate',13)+'<b>'+axis.toUpperCase()+'</b><small>90°</small></button>').join('')+'<button type="button" class="fu-precise-turn" data-fu-action="rotation-dial" title="Точный поворот по круговому регулятору" aria-label="Точный поворот"'+(o.editLocked?' disabled':'')+'>'+icon('tune',14)+'</button></div>';}

 function zoneControls(o){return '<div class="fu-zone-quick"><label class="fu-zone-type"><span>Зона</span><select data-fu-property="zoneType" aria-label="Назначение зоны"><option value="start"'+(o.zoneType==='start'?' selected':'')+'>Старт</option><option value="checkpoint"'+(o.zoneType==='checkpoint'?' selected':'')+'>Контрольная</option><option value="finish"'+(o.zoneType==='finish'?' selected':'')+'>Финиш</option></select></label>'+fieldColorSelect(o.color,{scope:'property',key:'color',label:'Цвет зоны'})+dimensionsControls(o)+(o.zoneType==='checkpoint'?objectInput('sequence','Номер по порядку',o.sequence||1,'min="1" max="99" step="1"','Порядок'):rotationControls(o))+'</div><div class="fu-zone-flags"><label class="fu-checkbox"><input type="checkbox" data-fu-property="inkEnabled" title="Датчики видят зону" aria-label="Датчики видят зону" '+(zoneInkEnabledV17(o)?'checked':'')+'>'+icon('sensor',13)+'Для датчиков</label><label class="fu-checkbox"><input type="checkbox" data-fu-property="directed" title="Направление въезда" aria-label="Направление въезда" '+(o.direction!==null&&o.direction!==undefined?'checked':'')+'>'+icon('flag',13)+'Направление</label></div>'+(o.direction!==null&&o.direction!==undefined?'<div class="fu-quick-grid">'+objectInput('direction','Направление въезда, °',o.direction*180/Math.PI,'step="1"','Курс, °')+objectInput('directionTolerance','Допуск, °',o.directionTolerance||45,'min="5" max="180" step="5"','Допуск, °')+'</div>':'');}
 function basicHTML(o){let h=o.type==='zone'?zoneControls(o):dimensionsControls(o)+(o.type.startsWith('track-')?'':rotationControls(o));if(['ramp','hill'].includes(o.type))h+='<div class="fu-slope-summary" title="Наклон поверхности" aria-label="Наклон поверхности">'+icon('mountain',14)+'<output data-fu-slope>'+n(terrainSlopeDegrees(o))+'°</output></div>';if(o.type.startsWith('track-'))h+='<label class="fu-checkbox"><input type="checkbox" data-fu-property="inverted" '+(o.inverted?'checked':'')+'>Белая линия</label>';return '<div class="fu-basic-properties">'+h+'</div>';}
 function exactRotationHTML(o){const flat=o.type==='zone'||o.type.startsWith('track-'),disabled=o.editLocked?' disabled':'';return '<div class="fu-exact-rotation"><label><span>Ось</span><select data-fu-rotation-axis aria-label="Ось точного поворота"'+disabled+'>'+(['y',...(!flat?['x','z']:[])]).map(axis=>'<option value="'+axis+'">'+axis.toUpperCase()+'</option>').join('')+'</select></label><label><span>Повернуть на, °</span><input type="number" data-fu-rotation-angle aria-label="Точный угол поворота, градусы" value="0" min="-3600" max="3600" step="1"'+disabled+'></label><button type="button" data-fu-action="rotation-apply" title="Повернуть на заданный угол"'+disabled+'>'+icon('check',15)+'</button><button type="button" data-fu-action="rotation-dial" aria-label="Круговой регулятор поворота" title="Повернуть мышью по кругу"'+disabled+'>'+icon('rotate',15)+'</button></div>';}

 function advancedHTML(o){
  const disabled=o.editLocked?' disabled':'';
  let h='<section class="fu-advanced"><div class="fu-quick-grid fu-position-grid">'+objectInput('x','Положение X, см',o.x*100,'step="1"'+disabled,'X, см')+objectInput('y','Низ предмета над полом, см',Math.max(0,bottomOf(o))*100,'min="0" max="300" step="0.5"'+disabled,'Высота, см')+objectInput('z','Положение Y, см',o.z*100,'step="1"'+disabled,'Y, см')+'</div>'+exactRotationHTML(o);
  if(o.type!=='zone'&&!o.type.startsWith('track-')){
   if(canResizeFieldObject(o)&&(o.material==='plastic'||o.material==='pla'))h+='<div class="fu-infill">'+objectInput('infillPercent','Заполнение печати, %',o.infillPercent??20,'min="0" max="100" step="5"','Заполнение, %')+'<span>Оболочка учитывается отдельно</span></div>';
   if(['wall','block','ramp','platform','hill','arch'].includes(o.type)&&['paper','pvc'].includes(o.material))h+='<div class="fu-infill">'+objectInput('shellThickness','Толщина стенки, мм',(o.shellThickness??(o.material==='paper'?.003:.005))*1000,'min="0.5" max="30" step="0.5"','Стенка, мм')+'<span>Полая конструкция; толщина ограничена размером предмета</span></div>';
   h+='<div class="fu-mass-row"><label><span>Масса</span><select data-fu-property="massMode" aria-label="Расчёт массы"><option value="auto"'+(o.massMode!=='manual'?' selected':'')+'>По материалу</option><option value="manual"'+(o.massMode==='manual'?' selected':'')+'>Задать вручную</option></select></label>'+objectInput('mass','Масса предмета, г',(o.mass||0)*1000,'min="0.1" max="'+FIELD_MASS_LIMIT*1000+'" step="0.1"'+(o.massMode!=='manual'?' readonly':''),'Масса, г')+'</div>';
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
 function robotPanelHTML(){
  const s=state(),locked=isRobotPoseLockedV19(s),protectedDuringRun=!!s.field.robotEditLocked,disabled=locked?' disabled':'';
  const coord=(key,label,value)=>'<label><span>'+label+'</span><input type="number" data-fu-robot="'+key+'" aria-label="Положение робота '+label+'" step="1" value="'+n(value)+'"'+disabled+'></label>';
  return '<header class="fu-detail-header"><strong>Робот</strong><span class="fu-header-mass" title="Оценочная масса сборки">'+massText(s.robot)+'</span><div>'+ib('robot-lock',protectedDuringRun?'lock':'unlock','Защитить робота во время программы',protectedDuringRun)+ib('info','info','Управление роботом',panel.more)+ib('close','close','Закрыть панель предмета')+'</div></header><div class="fu-detail-scroll"><div class="fu-robot-pose">'+coord('x','X, см',s.sim.x*100)+coord('z','Y, см',s.sim.z*100)+'<button type="button" data-fu-action="robot-rotate" aria-label="Повернуть робота на 90°; потяните для точного поворота" title="Нажмите: +90°. Потяните: точный угол."'+disabled+'>'+icon('rotate',15)+'<span>90°</span></button><label><span>Угол, °</span><input type="number" data-fu-robot="yaw" aria-label="Угол робота, градусы" step="1" value="'+n(s.sim.yaw*180/Math.PI)+'"'+disabled+'></label></div>'+(panel.more?'<section class="fu-information"><p>Правая кнопка вращает камеру с плавным наведением на выбранный объект. Колесо приближает, нажатое колесо сдвигает камеру.</p><p>X и Y — координаты на поле, высота задаётся поверхностью. Нажмите ↻ для поворота на 90° или потяните кнопку горизонтально для точного угла.</p><p>На телефоне переносите выбранный объект одним пальцем. Два пальца управляют камерой. Закрытый замок защищает позицию во время программы. В остановке и паузе положение можно редактировать.</p></section>':'')+'</div><footer><button type="button" class="button soft" data-fu-action="robot-inspect">'+icon('robot',15)+'Сборка робота</button><button type="button" class="button soft" data-fu-action="robot-start" title="Остановить опыт и вернуть робота на старт"'+disabled+'>'+icon('flag',15)+'На старт</button></footer>';
 }
 let angleGesture=null,suppressAngleClick=false;
 function robotAngleDown(event){
  const button=event.target.closest('[data-fu-action="robot-rotate"]');if(!button||event.button!==0||isRobotPoseLockedV19(state()))return;
  angleGesture={id:event.pointerId,x:event.clientX,y:event.clientY,angle:state().sim.yaw||0,button,moved:false};button.setPointerCapture?.(event.pointerId);
 }
 function robotAngleMove(event){
  if(!angleGesture||event.pointerId!==angleGesture.id)return;const delta=event.clientX-angleGesture.x-(event.clientY-angleGesture.y);
  if(!angleGesture.moved&&Math.abs(delta)<3)return;
  if(!angleGesture.moved){callbacks.onBeginRobotPose?.();angleGesture.moved=true;}
  callbacks.onRobotPose?.({yaw:angleGesture.angle+delta*Math.PI/180},{record:false,refreshPanel:false});
  const input=host?.querySelector('[data-fu-robot="yaw"]');if(input)input.value=n(state().sim.yaw*180/Math.PI);event.preventDefault();
 }
 function robotAngleUp(event){if(!angleGesture||event.pointerId!==angleGesture.id)return;suppressAngleClick=angleGesture.moved;angleGesture=null;if(suppressAngleClick)setTimeout(()=>{suppressAngleClick=false;},0);}
 function imagePanelHTML(){
  const image=state().field.image,input=(key,label,value,extra='')=>'<label class="fu-image-input"><span>'+label+'</span><input type="number" data-fu-image="'+key+'" aria-label="'+label+'" value="'+n(value)+'" '+extra+'></label>';
  let html='<header class="fu-detail-header">'+icon('image',15)+'<strong title="'+esc(image.name)+'">'+esc(image.name||'Изображение')+'</strong><div>'+ib('image-more','tune','Положение и прозрачность',panel.expanded)+ib('image-remove','trash','Удалить изображение (Delete)')+ib('close','close','Закрыть свойства изображения')+'</div></header><div class="fu-detail-scroll"><div class="fu-image-object-size-v23">'+input('width','Ширина, м',image.width,'min="0.05" max="12" step="0.01"')+input('depth','Длина, м',image.depth,'min="0.05" max="12" step="0.01"')+input('rotation','Угол, °',image.rotation*180/Math.PI,'min="-3600" max="3600" step="1"')+'</div>';
  if(panel.expanded)html+='<div class="fu-image-object-position-v23">'+input('x','X, см',image.x*100,'min="-1200" max="1200" step="1"')+input('z','Y, см',image.z*100,'min="-1200" max="1200" step="1"')+'</div><label class="fu-image-opacity"><span>Непрозрачность</span><input type="range" data-fu-image="opacity" aria-label="Непрозрачность изображения, %" min="0" max="100" step="5" value="'+n(image.opacity*100)+'"><output>'+n(image.opacity*100)+'%</output></label><label class="fu-checkbox"><input type="checkbox" data-fu-image="sensors" '+(image.sensors?'checked':'')+'>Датчики видят изображение</label>';
  return html+'</div><footer><span class="fu-edit-hint" title="Потяните изображение для перемещения; углы меняют размеры. Shift сохраняет пропорции.">Размеры — за углы</span>'+ib('image-fit','fit','Вписать в поле с исходными пропорциями')+ib('image-rotate','rotate','Повернуть на 90°')+ib('image-upload','upload','Заменить изображение')+'</footer>';
 }
 function panelHTML(o){
  const line=panel.lineId?state().lines.find(l=>l.id===panel.lineId):null,physical=o&&o.type!=='zone'&&!o.type.startsWith('track-'),name=line?(line.text!==undefined?'Надпись':'Нарисованная линия'):fieldObjectName(o);
  let h='<header class="fu-detail-header"><strong title="'+esc(name)+'">'+esc(name)+'</strong>'+(physical?'<span class="fu-header-mass" data-fu-mass-summary title="'+(o.massMode==='manual'?'Заданная масса':'Оценочная масса по материалу и размерам')+'">'+massText(o)+'</span>':'')+'<div>'+(o?ib('edit-lock',o.editLocked?'lock':'unlock',o.editLocked?'Разблокировать редактирование':'Защитить от случайного перемещения',!!o.editLocked):'')+ib('info','info','Информация о предмете',panel.more)+ib('expand',panel.expanded?'collapse':'expand',panel.expanded?'Уменьшить панель предмета':'Увеличить панель предмета',panel.expanded)+ib('close','close','Закрыть панель предмета')+'</div></header><div class="fu-detail-scroll">';
  if(line)return h+'<div class="fu-basic-properties">'+(line.text!==undefined?'<label class="fu-text-label"><span>Текст</span><input type="text" data-fu-property="text" aria-label="Надпись на поле" maxlength="80" value="'+esc(line.text)+'"></label><div class="fu-mark-controls is-text">'+objectInput('fontSize','Высота надписи, см',line.fontSize*100,'min="2" max="30" step="1"','Высота, см')+objectInput('textRotation','Поворот надписи, °',(line.rotation||0)*180/Math.PI,'step="15"','Поворот, °')+fieldColorSelect(line.color,{scope:'property',label:'Цвет надписи'})+'</div>':'<div class="fu-mark-controls">'+drawingWidthInput(line.width,{scope:'property'})+fieldColorSelect(line.color,{scope:'property',label:'Цвет линии'})+'</div>')+'</div>'+(panel.more?'<section class="fu-information"><p>Потяните надпись или линию левой кнопкой, чтобы перенести её целиком. На телефоне — одним пальцем.</p><p>Толщина указана в миллиметрах настоящего поля. Штрихи считываются датчиками отражения; надписи служат пояснениями.</p></section>':'')+'</div><footer>'+ib('copy','copy','Копировать в буфер (Ctrl+C)')+ib('paste','clipboard','Вставить из буфера (Ctrl+V)',false,!callbacks.hasClipboard?.())+ib('duplicate','duplicate','Дублировать (Ctrl+D)')+ib('delete','trash','Удалить линию или надпись')+'</footer>';
  if(physical&&!panel.objectId)h+='<div class="fu-detail-preview" data-fu-detail-preview></div>';
  h+=basicHTML(o);if(panel.expanded)h+=advancedHTML(o);if(panel.more)h+=informationHTML(o);
  return h+'</div><footer>'+(panel.objectId?'<span class="fu-edit-hint">'+(o.editLocked?'Положение защищено':canResizeFieldObject(o)?'Размеры — за маркеры':'Поворот — кнопками 90°')+'</span>'+ib('copy','copy','Копировать в буфер (Ctrl+C)')+ib('paste','clipboard','Вставить из буфера (Ctrl+V)',false,!callbacks.hasClipboard?.())+ib('duplicate','duplicate','Дублировать (Ctrl+D)')+ib('delete','trash','Удалить предмет',false,!!o.editLocked):'<button type="button" class="button primary" data-fu-action="add">'+icon('plus',15)+'Поставить на поле</button>')+'</footer>';
 }
 function renderPanel(){
  if(!host?.isConnected||numberCleanupDepth)return;
  // Disposal may restore an interrupted gesture and synchronously call the
  // application's editEnd/renderInspector. Suppress that nested render, then
  // read the restored model; exactly one listener owns the replacement panel.
  let el=host.querySelector('.fu-detail-panel');removeNumberEditor(el);
  const o=object(),lineExists=panel.lineId&&state().lines.some(l=>l.id===panel.lineId);
  if(!panel.open||(!o&&!lineExists&&!panel.robot&&!(panel.image&&state().field.image))){close();return;}if(!panel.objectId&&o)draft=o;
  disposeDetail();if(!el){el=document.createElement('section');el.setAttribute('aria-label','Свойства предмета');host.appendChild(el);}
  el.className='fu-detail-panel'+(panel.image?' is-image is-flat':'')+(panel.robot?' is-robot':'')+(panel.expanded?' expanded':'')+(panel.objectId||panel.image?' is-installed':' is-draft')+(o&&(o.type==='zone'||o.type.startsWith('track-'))?' is-flat':'');el.dataset.robotPoseLocked=String(isRobotPoseLockedV19(state()));el.innerHTML=panel.image?imagePanelHTML():panel.robot?robotPanelHTML():panelHTML(o);el.onclick=panelClick;el.onchange=panelChange;el.oninput=sidebarInput;el.onpointerdown=robotAngleDown;el.onpointermove=robotAngleMove;el.onpointerup=robotAngleUp;el.onpointercancel=robotAngleUp;el.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('[data-fu-rotation-angle]')){e.preventDefault();applyExactRotation();}};mountNumberEditor(el);
  const preview=el.querySelector('[data-fu-detail-preview]');if(o&&preview)detail=createComponentPreview(preview,{component:previewSpec(o),modelFactory:fieldDetailModelFactory,interactive:true});
 }
 function commitPatch(patch,options={}){const current=object();if(!current)return;if(panel.objectId)callbacks.onEditObject(panel.objectId,patch,options);else{draft=applyFieldPropertyPatch(current,patch,{snap:false});if(options.refreshPanel!==false)renderPanel();}}
 function updateObject(key,value,options={}){
  let patch={};if(key==='zoneDiameter')patch={width:Number(value)/100,depth:Number(value)/100};
  else if(key==='diameter')patch.radius=Number(value)/200;
  else if(key==='y'){const e=getFieldObjectExtents(object());patch.y=Number(value)/100+e.y-e.halfHeight;}
  else if(['width','depth','height','x','z'].includes(key))patch[key]=Number(value)/100;
  else if(['rotation','direction'].includes(key))patch[key]=Number(value)*Math.PI/180;
  else if(key==='mass')patch={mass:Number(value)/1000,massMode:'manual'};
  else if(key==='shellThickness')patch.shellThickness=Number(value)/1000;
  else if(key==='infillPercent')patch.infillPercent=Number(value);
  else if(key==='directed')patch.direction=value?0:null;
  else if(key==='inverted')patch={inverted:!!value,lineColor:value?'#ffffff':'#252d3d',color:value?'#27323d':'#fafaf6'};
  else patch[key]=value;commitPatch(patch,options);
 }
 function mountNumberEditor(root){
  enhanceFieldNumbersV19(root);
  const liveOptions={record:false,refreshPanel:false};
  numberEditors.set(root,installFieldNumberScrubberV19(root,{
   onBegin:input=>{
    if(input.dataset.fuRobot){const session={kind:'robot',key:input.dataset.fuRobot,base:{x:state().sim.x,z:state().sim.z,yaw:state().sim.yaw},live:!!callbacks.onBeginRobotPose};if(isRobotPoseLockedV19(state()))return{kind:'blocked'};if(session.live)callbacks.onBeginRobotPose();return session;}
    if(input.dataset.fuProperty&&root.classList.contains('fu-detail-panel')){
     const key=input.dataset.fuProperty;
     if(panel.lineId){const session={kind:'line',key,id:panel.lineId,live:!!callbacks.onBeginLineEdit};if(session.live)callbacks.onBeginLineEdit(session.id);return session;}
     const current=object();if(current){const session={kind:'object',key,id:panel.objectId,base:structuredClone(current),live:!panel.objectId||!!callbacks.onBeginObjectEdit};if(session.id&&session.live)callbacks.onBeginObjectEdit(session.id);return session;}
    }
    return{kind:'input'};
   },
   onValue:(input,value,session)=>{
    if(!session?.live)return;
    if(session.kind==='robot')callbacks.onRobotPose?.({[session.key]:value*(session.key==='yaw'?Math.PI/180:.01)},liveOptions);
    else if(session.kind==='line')callbacks.onLineEdit(session.id,session.key,value,liveOptions);
    else if(session.kind==='object')updateObject(session.key,value,liveOptions);
    updateRuntime();
   },
   onEnd:(input,value,session,{cancelled,initial})=>{
    if(session?.kind==='blocked')return;
    if(!session?.live){if(!cancelled)input.dispatchEvent(new input.ownerDocument.defaultView.Event('change',{bubbles:true}));return;}
    if(cancelled){
     if(session.kind==='robot')callbacks.onRobotPose?.(session.base,liveOptions);
     else if(session.kind==='line')callbacks.onLineEdit(session.id,session.key,initial,liveOptions);
     else if(session.kind==='object'){if(session.id)callbacks.onEditObject(session.id,{...session.base,physicsPosition:session.base.physicsPosition??null},liveOptions);else draft=session.base;}
    }
    if(session.kind==='object')callbacks.onEndObjectEdit?.(session.id,{cancelled});
    if(session.kind==='line')callbacks.onEndLineEdit?.(session.id,{cancelled});
    if(numberCleanupDepth)return;
    renderPanel();const attribute=session.kind==='robot'?'data-fu-robot':'data-fu-property';host?.querySelector('['+attribute+'="'+session.key+'"]')?.focus({preventScroll:true});
   }
  }));
 }
 function rotationPatch(next){return next.type==='zone'||next.type.startsWith('track-')?{rotation:next.rotation||0}:Object.fromEntries(['x','y','z','rotation','quaternion','physicsPosition'].map(key=>[key,key==='quaternion'?fieldQuaternion(next):key==='physicsPosition'?next[key]??null:next[key]||0]));}
 function applyExactRotation(){
  const current=object(),el=host?.querySelector('.fu-detail-panel'),input=el?.querySelector('[data-fu-rotation-angle]');if(!current||current.editLocked||!input||input.value==='')return;
  const degrees=Number(input.value);if(!Number.isFinite(degrees)||degrees===0)return;
  commitPatch(rotationPatch(rotateFieldObject(current,el.querySelector('[data-fu-rotation-axis]')?.value||'y',Math.max(-3600,Math.min(3600,degrees)))));
 }
 function openRotationDial(anchor){
  const current=object();if(!current||current.editLocked)return;const base=structuredClone(current),id=panel.objectId,flat=base.type==='zone'||base.type.startsWith('track-'),live=!id||!!callbacks.onBeginObjectEdit;
  const axis=host?.querySelector('[data-fu-rotation-axis]')?.value||'y',liveOptions={record:false,refreshPanel:false};
  const write=next=>{if(id)callbacks.onEditObject(id,rotationPatch(next),liveOptions);else draft=next;updateRuntime();};
  const finish=cancelled=>{if(id&&live)callbacks.onEndObjectEdit?.(id,{cancelled});renderPanel();host?.querySelector('[data-fu-action="rotation-dial"]')?.focus({preventScroll:true});};
  openFieldRotationDialogV19({anchor,axis,axes:flat?['y']:['y','x','z'],onBegin:()=>{if(id&&live)callbacks.onBeginObjectEdit(id);},onPreview:(degrees,rotationAxis)=>{if(live)write(rotateFieldObject(base,rotationAxis,degrees));},onCommit:(degrees,rotationAxis,{changed})=>{if(changed&&!live)callbacks.onEditObject(id,rotationPatch(rotateFieldObject(base,rotationAxis,degrees)));finish(false);},onCancel:()=>{if(live)write(base);finish(true);}});
 }
 function panelClick(e){
  if(handleFieldSwatchClickV19(e))return;
  const sw=e.target.closest('[data-fu-swatch]');if(sw){if(panel.lineId)callbacks.onLineEdit(panel.lineId,'lineColor',sw.dataset.fuSwatch);else if(object()?.type==='zone')commitPatch({color:sw.dataset.fuSwatch});return;}
  const a=e.target.closest('[data-fu-action]')?.dataset.fuAction;if(!a)return;e.stopPropagation();
  if(a==='close'){close();return;}if(a==='robot-lock'){callbacks.onFieldSetting('robotEditLocked',!state().field.robotEditLocked);return;}if(a==='robot-inspect'){callbacks.onRobotInspect?.();return;}if(a==='robot-start'){if(!isRobotPoseLockedV19(state()))callbacks.onRobotStart?.();return;}if(a==='robot-rotate'){if(suppressAngleClick){suppressAngleClick=false;return;}if(!isRobotPoseLockedV19(state()))callbacks.onRobotPose?.({yaw:(state().sim.yaw||0)+Math.PI/2});return;}if(a==='info'){panel.more=!panel.more;if(panel.more)panel.expanded=true;renderPanel();return;}
  if(panel.image&&a==='image-more'){panel.expanded=!panel.expanded;renderPanel();return;}
  if(panel.image&&a.startsWith('image-')){callbacks.onFieldImageAction?.(a.slice(6));return;}
  if(a==='expand'){panel.expanded=!panel.expanded;if(!panel.expanded)panel.more=false;renderPanel();return;}
  if(a==='edit-lock'){commitPatch({editLocked:!object()?.editLocked});return;}
  if(a==='physical-lock'){const o=object();if(o&&!['ball','can'].includes(o.type))commitPatch({locked:!o.locked});return;}
  if(a==='rotation-apply'){applyExactRotation();return;}
  if(a==='rotation-dial'){openRotationDial(e.target.closest('button'));return;}
  if(a.startsWith('rotate-')){const o=object();if(!o||o.editLocked)return;const next=rotateFieldObjectQuarter(o,a.slice(7),1);commitPatch(Object.fromEntries(['x','y','z','rotation','quaternion','physicsPosition'].filter(k=>k in next).map(k=>[k,next[k]])));return;}
  if(a==='add'){const added=callbacks.onAddObject(draft||object());if(added)select({kind:'object',id:added.id});return;}
  if(a==='delete'){const selection=panel.lineId?{kind:'line',id:panel.lineId}:{kind:'object',id:panel.objectId};callbacks.onDelete(selection);return;}
  const selection=panel.lineId?{kind:'line',id:panel.lineId}:{kind:'object',id:panel.objectId};
  if(a==='copy'){callbacks.onCopy?.(selection);renderPanel();}if(a==='paste')callbacks.onPaste?.();if(a==='duplicate')callbacks.onDuplicate(selection);
 }
 function panelChange(e){
  const el=e.target;if(el.tagName==='SELECT')syncFieldSwatchV19(el);if(el.type==='number'&&(el.value===''||!Number.isFinite(Number(el.value))))return;if(el.dataset.fuRobot){if(!isRobotPoseLockedV19(state()))callbacks.onRobotPose?.({[el.dataset.fuRobot]:Number(el.value)*(el.dataset.fuRobot==='yaw'?Math.PI/180:.01)});return;}if(el.matches('[data-fu-variant-choice]')){const spec=makeFieldObject(el.value,'draft'),old=object();if(panel.objectId)callbacks.onReplaceObject(panel.objectId,{...spec,id:old.id,x:old.x,y:old.y,z:old.z,rotation:old.rotation,quaternion:old.quaternion,physicsPosition:old.physicsPosition});else{panel.variantId=el.value;draft={...spec,x:old.x,y:old.y,z:old.z,rotation:old.rotation};renderPanel();}return;}
  if(el.dataset.fuImage){callbacks.onFieldImageChange?.(el.dataset.fuImage,el.type==='checkbox'?el.checked:el.value);return;}
  const key=el.dataset.fuProperty;if(!key)return;const value=el.type==='checkbox'?el.checked:el.value;if(panel.lineId){callbacks.onLineEdit(panel.lineId,key,value);return;}updateObject(key,value);
 }
 function sidebarClick(e){
  if(suppressClick){e.preventDefault();return;}const group=e.target.closest('summary')?.closest('[data-fu-settings-group]');if(group){e.preventDefault();group.open=!group.open;if(group.open)openSettingsGroups.add(group.dataset.fuSettingsGroup);else openSettingsGroups.delete(group.dataset.fuSettingsGroup);return;}if(handleFieldSwatchClickV19(e))return;const sw=e.target.closest('[data-fu-swatch]');if(sw){callbacks.onFieldSetting('lineColor',sw.dataset.fuSwatch);return;}const b=e.target.closest('[data-fu-mode]');if(b?.tagName==='BUTTON'){mode=b.dataset.fuMode;query='';search=false;sidebarKey='';renderSidebar();return;}
  const v=e.target.closest('[data-fu-variant]');if(v){openVariant(v.dataset.fuVariant);return;}
  const shape=e.target.closest('[data-fu-shape]');if(shape){callbacks.onFieldSetting('shape',shape.dataset.fuShape);return;}
  const diameter=e.target.closest('[data-fu-diameter]');if(diameter){callbacks.onFieldSetting('diameter',Number(diameter.dataset.fuDiameter));return;}
  const size=e.target.closest('[data-fu-size]');if(size){callbacks.onFieldSetting('size',Number(size.dataset.fuSize));return;}
  const a=e.target.closest('[data-fu-action]')?.dataset.fuAction;if(a==='draw-done'){callbacks.onTool('select');return;}if(a==='image-select'||a==='image-settings'){if(!state().field.image)return;select({kind:'image',id:'field-image'});callbacks.onFieldImageAction?.('select');host?.querySelector('[data-fu-image="width"]')?.focus({preventScroll:true});return;}if(a?.startsWith('image-')){callbacks.onFieldImageAction?.(a.slice(6));return;}if(a==='fields-gallery'){callbacks.onOpenFields?.();return;}if(a==='field-save'||a==='field-save-copy'){callbacks.onSaveField?.({copy:a==='field-save-copy'});return;}if(a==='field-export'){callbacks.onExportField?.();return;}if(a==='field-import'){callbacks.onImportField?.();return;}if(a==='search'||a==='search-close'){search=!search;if(!search)query='';renderSidebar(true);sidebar.querySelector('[data-fu-search]')?.focus();}else if(['draw','line','erase'].includes(a))callbacks.onTool(a);else if(a==='set-start')callbacks.onTool('start');else if(a==='text')callbacks.onAddText?.();else if(a==='preset-reset'){if(callbacks.onReloadField)callbacks.onReloadField();else callbacks.onPreset(state().field.preset,{seed:state().field.seed||1});}
 }
 function sidebarChange(e){const el=e.target;if(el.tagName==='SELECT')syncFieldSwatchV19(el);if(el.type==='number'&&(el.value===''||!Number.isFinite(Number(el.value))))return;if(el.matches('[data-fu-image]')){callbacks.onFieldImageChange?.(el.dataset.fuImage,el.type==='checkbox'?el.checked:el.value);return;}if(el.matches('[data-fu-category]')){category=el.value;renderSidebar(true);}else if(el.matches('[data-fu-preset]'))callbacks.onPreset(el.value);else if(el.matches('[data-fu-setting]'))callbacks.onFieldSetting(el.dataset.fuSetting,el.type==='checkbox'?el.checked:el.value);}
 function sidebarInput(e){const el=e.target;if(el.matches('[data-fu-image=opacity]')){const out=el.parentElement.querySelector('output');if(out)out.textContent=el.value+'%';}if(el.matches('[data-fu-search]')){query=el.value;const position=el.selectionStart;renderSidebar(true);const next=sidebar.querySelector('[data-fu-search]');next?.focus();try{next?.setSelectionRange(position,position);}catch{}}if(el.matches('[data-fu-servo]')){callbacks.onServo(Number(el.value));const out=sidebar.querySelector('[data-fu-servo-output]');if(out)out.textContent=el.value+'°';}}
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
  ghostPreview=createComponentPreview(ghost.firstElementChild,{component:previewSpec(drag.spec),modelFactory:drag.spec.type.startsWith('track-')?buildFieldCatalogObjectV24:fieldDetailModelFactory,mini:true,autoRotate:!drag.spec.type.startsWith('track-')&&!matchMedia('(prefers-reduced-motion:reduce)').matches});updateDragPreview();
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
  const task=s.sim.manipulatorTask;
  const key=JSON.stringify([zones.map(o=>[o.id,o.label,o.zoneType,o.sequence]),[...completed],course.finished,course.finished?course.elapsed:0,events.at(-1),task?.completed,task?.finished]);
  if(key!==lastCourseKey){lastCourseKey=key;const rejected=events.at(-1)?.type==='rejected'?events.at(-1):null;courseMarkup=zones.length?'<header><strong>Маршрут</strong><span>'+passed.size+' / '+checkpoints.length+'</span></header><ol>'+zones.map(o=>'<li class="'+(completed.has(o.id)?'passed':'')+'">'+icon(completed.has(o.id)?'check':'target',13)+'<span>'+esc(fieldObjectName(o))+(o.zoneType==='checkpoint'?' '+(o.sequence||1):'')+'</span></li>').join('')+'</ol>'+(course.finished?'<p>Финиш · '+Number(course.elapsed||0).toFixed(1)+' с</p>':rejected?'<p class="fu-course-rejected">'+esc(rejected.reason==='direction'?'Въезд с другой стороны':rejected.reason==='order'?'Нарушен порядок зон':'Пройдите все контрольные зоны')+'</p>':''):'<p class="fu-note">Добавьте старт, контрольные зоны и финиш из каталога трассы.</p>';}
  for(const el of document.querySelectorAll('[data-fu-course-hud]'))if(el.dataset.courseKey!==key){
   const ring=s.field.preset==='kegelring',cans=ring?s.objects.filter(o=>o.type==='can'):[],outside=ring?cans.filter(o=>Math.hypot(o.x,o.z)>(s.field.ringDiameter||1)/2+(o.radius||.033)).length:0;
   el.hidden=!zones.length&&!ring&&!task;
   if(task){el.innerHTML=icon(task.finished?'check':'cube',14)+'<span>Кубики <b>'+task.completed.length+' / '+task.total+'</b></span>'+(task.finished?'<span class="fu-hud-finish">Готово</span>':'');el.title='Захватите, перенесите и отпустите каждый кубик внутри своего круга. В воздухе и при ручном переносе редактором укладка не засчитывается.';}
   else{el.innerHTML=ring?icon('target',14)+'<span>Кегли <b>'+outside+' / '+cans.length+'</b></span>':icon(course.finished?'check':'flag',14)+'<span>Зоны <b>'+passed.size+' / '+checkpoints.length+'</b></span>'+(course.finished?'<span class="fu-hud-finish">Финиш · '+Number(course.elapsed||0).toFixed(1)+' с</span>':'');el.title=ring?'Банка засчитана после полного выхода за разметку круга':checkpoints.map(o=>(passed.has(o.id)?'✓ ':'○ ')+(o.label||'Зона')+' '+(o.sequence||1)).join('\n');}
   el.dataset.courseKey=ring?'':key;
  }

  const o=object(),el=host?.querySelector('.fu-detail-panel');if(panel.image&&el&&s.field.image){const image=s.field.image;for(const input of el.querySelectorAll('input[data-fu-image]'))if(document.activeElement!==input){const key=input.dataset.fuImage;if(input.type==='checkbox')input.checked=!!image[key];else input.value=n(image[key]*(key==='rotation'?180/Math.PI:['x','z','opacity'].includes(key)?100:1));}return;}if(panel.robot&&el){if(el.dataset.robotPoseLocked!==String(isRobotPoseLockedV19(state()))){renderPanel();return;}for(const input of el.querySelectorAll('[data-fu-robot]'))if(document.activeElement!==input)input.value=n(state().sim[input.dataset.fuRobot]*(input.dataset.fuRobot==='yaw'?180/Math.PI:100));return;}if(!o||!el||!panel.objectId)return;
  const valueFor={width:o.width*100,depth:o.depth*100,height:o.height*100,diameter:o.radius*200,zoneDiameter:Math.max(o.width,o.depth)*100,x:o.x*100,y:Math.max(0,bottomOf(o))*100,z:o.z*100,mass:o.mass*1000,shellThickness:o.shellThickness*1000};
  for(const input of el.querySelectorAll('input[data-fu-property]')){const v=valueFor[input.dataset.fuProperty];if(Number.isFinite(v)&&document.activeElement!==input)input.value=n(v);}
  const mass=el.querySelector('[data-fu-mass-summary]');if(mass)mass.textContent=massText(o);
  const slope=el.querySelector('[data-fu-slope]');if(slope)slope.textContent=n(terrainSlopeDegrees(o))+'°';
 }
 function render(el,main){
  if(numberCleanupDepth)return;
  sidebar=el;host=main;sidebar.onclick=sidebarClick;sidebar.onchange=sidebarChange;sidebar.oninput=sidebarInput;sidebar.onpointerdown=pointerDown;
  sidebar.onkeydown=e=>{if(e.target.matches('[data-fu-servo]')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)&&!e.repeat)callbacks.onBeginServoEdit?.();};
  sidebar.ondragstart=e=>e.preventDefault();renderSidebar();renderPanel();renderDrawingPanel();
 }
 document.addEventListener('pointermove',pointerMove,{passive:false});document.addEventListener('pointerup',pointerUp);document.addEventListener('pointercancel',abortPointer);document.addEventListener('lostpointercapture',e=>{if(drag?.capture===e.target)abortPointer(e);});document.addEventListener('keydown',keyDown);window.addEventListener('blur',()=>abortPointer());
 function setActive(active){for(const c of cards)c.api?.setActive?.(active&&c.inView);detail?.setActive?.(active&&!document.hidden);if(!active){hover?.api?.setAutoRotate(false);cancelDrag();}else if(sidebar?.isConnected)renderSidebar();}
 return {render,select,openVariant,close,disposeViews,setActive,refreshPanel:renderPanel,refreshLayout:refreshDrawingVisibility,refreshHeader:()=>{const head=sidebar?.querySelector('.fu-preset-head');if(head)head.outerHTML=presetHTML();},refreshSidebar:()=>renderSidebar(true),showImageSettings:()=>{mode='tracks';renderSidebar(true);if(state().field.image)select({kind:'image',id:'field-image'});},updateRuntime,cancelDrag,setMode:value=>{mode=value;renderSidebar(true);},onBeginServoEdit:callbacks.onBeginServoEdit};
}
