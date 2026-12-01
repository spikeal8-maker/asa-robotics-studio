import {isSmartAnalogLineSensorV19} from './line-sensor-v19.js';
import {manipulatorCardsHTML,manipulatorControlsHTML} from './manipulator-ui-v15.js';
import { icon } from './ui-kit.js';
import { getInstallationCompatibility } from './compatibility-v8.js';
import { getCustomComponent, customPartPose, exportCustomSTL } from './custom-parts-v8.js';
import { PART_CATALOG, CATEGORIES, SLOT_LABELS, getComponent, getAssemblyIssues } from './catalog.js';
import { importedCadModels } from './asset-data.js';
import { createComponentPreview } from './component-preview.js';
import { getComponentFabricationFiles, fabricationPurpose } from './fabrication-selection-v6.js';
import { getRobotPlacementOptions, getRobotStability, getRobotPusherPose } from './robot-model.js';
import { ROBOT_PRESETS_V14, robotPresetComponent, chassisPresetId } from './robot-presets-v14.js';
import { createRobotPresetPreview } from './robot-preset-preview-v14.js';
import { manipulatorPresetComponentV23, createManipulatorPresetPreviewV23 } from './manipulator-preset-preview-v23.js';
import { isQtr1aV18 } from './line-sensor-v18.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const control = (action, symbol, label, className = '') => `<button type="button" class="button ${className}" data-cu-action="${action}">${symbol ? icon(symbol,16) : ''}<span>${escape(label)}</span></button>`;
const iconControl = (action, symbol, label, active = false) => `<button type="button" class="icon-button${active?' active':''}" data-cu-action="${action}" title="${escape(label)}" aria-label="${escape(label)}">${icon(symbol,16)}</button>`;
const mm = n => Number((Number(n || 0) * 1000).toFixed(1)).toLocaleString('ru-RU');
const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };
const categoryIcons = {chassis:'plate',motor:'motor',wheel:'wheel',electronics:'chip',battery:'battery',sensor:'sensor',support:'fastener',custom:'cube',servo:'servo',tracks:'tracks'};
const layoutSelect = (key,label,value,items) => `<label class="cu-layout-select"><span>${escape(label)}</span><select data-cu-assembly-setting="${key}" aria-label="${escape(label)}">${items.map(([id,name])=>`<option value="${id}"${id===value?' selected':''}>${escape(name)}</option>`).join('')}</select></label>`;
const filesFor = getComponentFabricationFiles;
const modelData = part => part?.cadId ? importedCadModels[part.cadId] : null;
const nameOf = part => String(part?.label||'Деталь').replace(/^ASA\s*[·—-]\s*/,'');
function dimensions(part) {
  const size = part?.dimensions || modelData(part)?.dimensions;
  if (part?.diameter) return 'Ø '+mm(part.diameter)+' мм'+(part.width?' · '+mm(part.width)+' мм':'');
  if (size?.length===3) return size.map(mm).join(' × ')+' мм';
  return [part?.width,part?.depth,part?.height].filter(Boolean).map(mm).join(' × ')+(part?.width?' мм':'');
}

export function createConstructorUI(callbacks) {
  let mode='catalog',category='chassis',query='',searchOpen=false,showMoreKits=false;
  let sidebar=null,host=null,cards=[],detailView=null,cardObserver=null,activeHover=null,lastSidebarKey='';
  let panel={open:false,id:null,slot:null,collapsed:false,expanded:false,more:false,placement:false,spinning:false};
  const state=()=>callbacks.getState();
  const component=id=>getCustomComponent(state().robot,id)||getComponent(id);
  function disposeCards(keepRobots=false){
    cardObserver?.disconnect();cardObserver=null;
    const retained=[];
    for(const card of cards){
      card.detachHover?.();card.detachHover=null;
      if(keepRobots&&(card.robotPreset||card.armPreset)){card.api?.setActive(false);retained.push(card);}
      else card.api?.dispose();
    }
    cards=[];activeHover=null;return retained;
  }
  function disposeDetail(){detailView?.dispose();detailView=null;}
  function disposeViews(){disposeCards();disposeDetail();sidebar=null;host=null;}
  function visibleParts(){return [...Object.values(PART_CATALOG).filter(part=>!part.hidden&&!part.retired&&!part.legacyOnly&&part.visible!==false),...(state().robot.builderMode==='custom'?(state().robot.customParts||[]).map(p=>getCustomComponent(state().robot,p.id)):[])];}
  function listedParts(){
    let list=visibleParts();const needle=query.trim().toLocaleLowerCase('ru');
    if(needle)list=list.filter(p=>[nameOf(p),p.manufacturer,p.spec,p.id,p.keywords].join(' ').toLocaleLowerCase('ru').includes(needle));
    else list=list.filter(p=>p.category===category);
    return list.map(p=>component(p.id));
  }
  function cardHTML(part){
    const name=nameOf(part),installed=!!part.customPart||Object.values(state().robot.parts).includes(part.id),selected=panel.open&&panel.id===part.id,fit=part.customPart?{allowed:true}:getInstallationCompatibility(state().robot,part);
    return `<button type="button" draggable="${!part.customPart&&!matchMedia('(pointer:coarse)').matches}" class="cu-component-card${selected?' selected':''}" data-cu-component="${part.id}" title="${escape(name)}" aria-label="Рассмотреть: ${escape(name)}" aria-pressed="${selected}"><div class="cu-card-visual" data-cu-preview="${part.id}" aria-hidden="true"></div>${installed?`<span class="cu-card-installed" title="Установлено">${icon('check',11)}</span>`:''}${!fit.allowed?`<span class="cu-card-incompatible" title="${escape(fit.reason)}" aria-label="Не подходит к сборке">${icon('close',12)}</span>`:''}<span class="cu-card-name">${escape(name)}</span><span class="cu-card-dimensions">${escape(dimensions(part))}</span></button>`;
  }
  function readyRobotsHTML(){
    const robot=state().robot;
    return `<div class="robot-ready-choices"><div class="cu-ready-robots" role="group" aria-label="Готовые роботы">${ROBOT_PRESETS_V14.map(preset=>{
      const selected=!robot.manipulator&&robot.builderMode!=='custom'&&robot.parts.chassis===preset.chassis;
      return `<button type="button" class="cu-ready-robot${selected?' selected':''}" data-cu-action="kit-${preset.id}" aria-label="Загрузить готового робота: ${escape(preset.label)}" aria-pressed="${selected}" title="${escape(preset.label+' · '+preset.description)}"><span class="cu-ready-preview" data-cu-robot-preview="${preset.id}" aria-hidden="true"></span><span class="cu-ready-label"><strong>${escape(preset.label)}</strong><small>${escape(preset.description)}</small></span>${selected?`<span class="cu-ready-selected">${icon('check',12)}</span>`:''}</button>`;
    }).join('')}</div>`+manipulatorCardsHTML(robot)+'</div>';
  }
  function sidebarHTML(){
    const robot=state().robot,count=Object.values(robot.parts).filter(Boolean).length+(robot.builderMode==='custom'?(robot.customParts||[]).length:0);
    if(robot.manipulator)return `<div class="cu-sidebar cu-arm-sidebar"><header class="cu-sidebar-heading"><h2>Робот</h2></header>${readyRobotsHTML()}${manipulatorControlsHTML(robot)}</div>`;
    let html=`<div class="cu-sidebar${searchOpen?' searching':''}" data-cu-sidebar-mode="${mode}" data-builder-mode="${robot.builderMode||'standard'}"><header class="cu-sidebar-heading${searchOpen?' searching':''}">${searchOpen?`<label class="cu-header-search">${icon('search',17)}<input type="search" data-cu-search aria-label="Найти деталь" placeholder="Найти деталь" value="${escape(query)}"></label>${iconControl('search-close','close','Закрыть поиск')}`:`<h2>Компоненты</h2><div>${iconControl('search-open','search','Найти деталь')}${iconControl('kits','plus','Новая сборка')}</div>`}</header>${readyRobotsHTML()}<div class="cu-tabs" role="tablist" aria-label="Компоненты"><button type="button" role="tab" aria-selected="${mode==='catalog'}" data-cu-mode="catalog" class="${mode==='catalog'?'active':''}">${icon('grid',17)}<span class="cu-tab-label">Каталог</span></button><button type="button" role="tab" aria-selected="${mode==='assembly'}" data-cu-mode="assembly" class="${mode==='assembly'?'active':''}">${icon('layers',17)}<span class="cu-tab-label">Сборка</span> <span class="cu-tab-count">${count}</span></button></div>`;
    if(showMoreKits)html+=`<div class="cu-kit-menu">${control('kit-custom','cube','Своя сборка','soft')}${control('empty','plus','Очистить сборку','soft')}</div>`;
    if(robot.builderMode==='custom')html+=`<div class="cu-custom-tools"><select data-cu-import-units aria-label="Единицы модели"><option value="mm">мм</option><option value="cm">см</option><option value="m">м</option></select>${control('custom-import','upload','STL / OBJ','soft')}${iconControl('custom-box','plate','Добавить пластину')}${iconControl('custom-cylinder','wheel','Добавить цилиндр')}</div>`;
    if(mode==='catalog'){
      const used=new Set(visibleParts().map(p=>p.category)),categories=Object.entries({...CATEGORIES,custom:'Мои модели'}).filter(([id])=>used.has(id));
      html+=`<label class="cu-mobile-category">${icon(categoryIcons[category]||'cube',15)}<select data-cu-category-select aria-label="Категория компонентов">${categories.map(([id,label])=>`<option value="${id}"${category===id?' selected':''}>${escape(label)}</option>`).join('')}</select></label><nav class="cu-categories" aria-label="Категории компонентов">${categories.map(([id,label])=>`<button type="button" data-cu-category="${id}" class="${category===id&&!query?'active':''}" title="${escape(label)}">${icon(categoryIcons[id]||'cube',16)}<span>${escape(label)}</span></button>`).join('')}</nav><div class="cu-card-grid" aria-label="Детали выбранной категории">${listedParts().map(cardHTML).join('')}</div>${listedParts().length?'':'<p class="cu-empty">Детали не найдены</p>'}`;
    }else{
      html+='<div class="cu-assembly-list">'+[...Object.entries(SLOT_LABELS),...(robot.builderMode==='custom'?(robot.customParts||[]).map(p=>[p.id,'Своя деталь']):[])].filter(([slot])=>!['auxServo'].includes(slot)||robot.parts[slot]).map(([slot,label])=>{
        const part=component(robot.parts[slot]||slot);
        return `<div class="cu-assembly-row${panel.slot===slot&&panel.open?' selected':''}"><button type="button" data-cu-slot="${slot}" class="cu-assembly-part" title="${escape(part?nameOf(part):label)}">${part?`<span class="cu-assembly-preview" data-cu-preview="${part.id}" aria-hidden="true"></span>`:`<span class="cu-slot-marker">${icon('plus',16)}</span>`}<span><small>${escape(label)}</small><strong>${escape(part?nameOf(part):'Добавить')}</strong></span></button>${part?`<button type="button" class="icon-button" data-cu-remove="${slot}" title="Снять ${escape(label.toLocaleLowerCase('ru'))}" aria-label="Снять: ${escape(label)}">${icon('trash',15)}</button>`:''}</div>`;
      }).join('')+'</div>';
      const issues=getAssemblyIssues(robot);
      if(issues.length)html+='<div class="cu-assembly-checks">'+issues.map(i=>`<p class="${i.severity}">${icon(i.severity==='error'?'close':'help',14)}${escape(i.text)}</p>`).join('')+'</div>';
      html+=`<section class="cu-assembly-tools"><div class="cu-control-title"><span>${icon('layers',16)}Разнести сборку</span><output data-cu-explode-value>${Math.round(robot.explode*100)}%</output></div><input type="range" min="0" max="100" value="${Math.round(robot.explode*100)}" aria-label="Разнести сборку" data-cu-explode><details class="cu-balance"><summary>${icon('target',16)}Баланс</summary><div data-cu-mass>${massHTML()}</div></details></section>`;
    }
    return html+'</div>';
  }
  function massHTML(){
    const props=getRobotStability(state().robot),c=props.center||{x:0,y:0,z:0};
    return `<dl class="cu-facts"><div><dt>Масса</dt><dd>≈ ${Math.round((props.totalMass||0)*1000)} г</dd></div><div><dt>Центр по X / Z</dt><dd>${mm(c.x)} / ${mm(c.z)} мм</dd></div><div><dt>Высота центра</dt><dd>${mm(c.y)} мм</dd></div><div><dt>Запас до края опор</dt><dd>${props.contacts.length===3?mm(props.minimumMargin)+' мм':'—'}</dd></div></dl><p class="cu-note">Оценка по массам компонентов и трём опорам. Разгон, удары и сцепление здесь не учтены.</p>${control('center-mass','target','Показать на модели','soft')}`;
  }
  function mountCards(retained=[]){
    if(!sidebar){for(const item of retained)item.api?.dispose();return;}
    const retainedByElement=new Map(retained.map(item=>[item.element,item]));
    cards=[...sidebar.querySelectorAll('[data-cu-preview],[data-cu-robot-preview],[data-cu-arm-preview]')].map(element=>{
      const prior=retainedByElement.get(element);
      if(prior){retainedByElement.delete(element);return prior;}
      const robotPreset=element.dataset.cuRobotPreview||null,armPreset=element.dataset.cuArmPreview||null;
      return {element,part:robotPreset?robotPresetComponent(robotPreset):armPreset?manipulatorPresetComponentV23(armPreset):component(element.dataset.cuPreview),robotPreset,armPreset,api:null};
    });
    for(const item of retainedByElement.values())item.api?.dispose();
    const initialize=item=>{
      if(!item||!item.element.isConnected)return;
      if(item.api){item.api.setActive(true);return;}
      try{item.api=item.robotPreset?createRobotPresetPreview(item.element,{component:item.part}):item.armPreset?createManipulatorPresetPreviewV23(item.element,{component:item.part}):createComponentPreview(item.element,{component:item.part,mini:true});}
      catch(e){item.element.innerHTML='<span class="cu-preview-error">Ошибка 3D</span>';console.error(e);}
    };
    cardObserver=new IntersectionObserver(entries=>{
      for(const e of entries){
        const item=cards.find(c=>c.element===e.target);
        if(e.isIntersecting)initialize(item);
        else{item?.api?.setActive(false);if(activeHover===item)activeHover=null;}
      }
    },{root:sidebar,rootMargin:'0px'});
    for(const item of cards){
      cardObserver.observe(item.element);
      const card=item.element.closest('[data-cu-component],[data-cu-slot],.cu-ready-robot,.arm-ready-card');if(!card)continue;
      const begin=event=>{initialize(item);if(matchMedia('(prefers-reduced-motion:reduce)').matches||(event.type==='pointerenter'&&(event.pointerType==='touch'||!matchMedia('(hover:hover)').matches)))return;if(activeHover&&activeHover!==item)activeHover.api?.setAutoRotate(false);activeHover=item;item.api?.setAutoRotate(true);};
      const end=()=>{item.api?.setAutoRotate(false);if(activeHover===item)activeHover=null;};
      card.addEventListener('pointerenter',begin);card.addEventListener('pointerleave',end);card.addEventListener('focusin',begin);card.addEventListener('focusout',end);
      item.detachHover=()=>{card.removeEventListener('pointerenter',begin);card.removeEventListener('pointerleave',end);card.removeEventListener('focusin',begin);card.removeEventListener('focusout',end);};
    }
  }
  function renderSidebar(){
    if(!sidebar?.isConnected)return;
    if(!visibleParts().some(part=>part.category===category))category='chassis';
    const key=mode==='assembly'?'assembly':query?'search:'+query:'catalog:'+category,oldList=sidebar.querySelector('.cu-card-grid,.cu-assembly-list');
    const scroll=sidebar.scrollTop,listScroll=key===lastSidebarKey?(oldList?.scrollLeft||0):0,dockScroll=key===lastSidebarKey?(sidebar.querySelector('.cu-sidebar')?.scrollTop||0):0;
    const retained=disposeCards(true);sidebar.innerHTML=sidebarHTML()+(!state().robot.manipulator?callbacks.virtualInputsHTML?.()||'':'');
    for(const item of retained)sidebar.querySelector(item.robotPreset?'[data-cu-robot-preview="'+item.robotPreset+'"]':'[data-cu-arm-preview="'+item.armPreset+'"]')?.replaceWith(item.element);
    mountCards(retained);sidebar.scrollTop=scroll;
    const list=sidebar.querySelector('.cu-card-grid,.cu-assembly-list');if(list)list.scrollLeft=listScroll;
    const dock=sidebar.querySelector('.cu-sidebar');if(dock)dock.scrollTop=dockScroll;
    lastSidebarKey=key;
  }
  function selectedSlot(part){if(part?.customPart)return part.id;return panel.slot&&state().robot.parts[panel.slot]===part.id?panel.slot:Object.entries(state().robot.parts).find(([,id])=>id===part.id)?.[0]||null;}
  function installationTarget(part,requested=panel.slot){
    const targets=part.slots||[],paired=targets.every(slot=>/^(motor|wheel)(Left|Right)$/.test(slot));
    if(targets.includes(requested))return requested;
    if(paired)return 'pair';
    return targets.find(slot=>getInstallationCompatibility(state().robot,part,slot).allowed)||targets[0];
  }
  function originalFile(part){const url=safeUrl(part.downloadUrl||modelData(part)?.downloadUrl||'');if(!url)return null;const filename=decodeURIComponent(new URL(url).pathname.split('/').pop()||'model.step');const match=filename.match(/\.(step|stp|stl|obj|zip|fcstd|json)$/i);return match?{url,filename,format:match[1].toUpperCase()}:null;}
  function informationHTML(part){
    const files=filesFor(part.id,state().robot),original=originalFile(part),source=safeUrl(part.sourceUrl||part.source||modelData(part)?.sourceUrl);
    let html=`<section class="cu-information"><h4>О детали</h4><p>${escape(part.description||part.spec||nameOf(part))}</p><dl class="cu-facts">`;
    if(part.spec)html+=`<div><dt>Исполнение</dt><dd>${escape(part.spec)}</dd></div>`;
    if(part.manufacturer)html+=`<div><dt>Изготовитель</dt><dd>${escape(part.manufacturer)}</dd></div>`;
    if(part.voltage||part.nominalVoltage)html+=`<div><dt>Номинал</dt><dd>${Number(part.voltage||part.nominalVoltage).toLocaleString('ru-RU')} В</dd></div>`;
    if(part.mass)html+=`<div><dt>Масса для расчёта</dt><dd>${Math.round(part.mass*1000)} г</dd></div>`;
    if(part.geometryLabel)html+=`<div><dt>Модель</dt><dd>${escape(part.geometryLabel)}</dd></div>`;
    html+='</dl>';
    if(files.length){const purpose=fabricationPurpose(part.id,state().robot);html+=`<h4>${escape(purpose.title)}</h4>${purpose.note?`<p>${escape(purpose.note)}</p>`:''}`;if(part.fabricationNote)html+=`<p>${escape(part.fabricationNote)}</p>`;html+=files.map((f,i)=>`<button type="button" class="cu-file-button" data-cu-file="${i}">${icon('download',16)}<span><strong>${escape(f.label||f.filename)}</strong><small>${escape(f.description||f.filename)}</small></span></button>`).join('');html+='<p class="cu-note">Миллиметры, масштаб 100%. Посадки проверены по модели; напечатанный прототип ещё не испытан.</p>';}
    if(original)html+=`<h4>Исходный файл</h4><button type="button" class="cu-file-button" data-cu-action="download-original">${icon('download',16)}<span><strong>${original.format} · скачать</strong><small>${escape(original.filename)}</small></span></button>`;
    if(source)html+=`<a class="cu-source-link" href="${escape(source)}" target="_blank" rel="noopener">${icon('source',15)}Источник модели</a>`;
    return html+'</section>';
  }
  function placementHTML(part,slot,options){
    if(!options||!slot)return '';
    const pos={...options.default,...state().robot.placements?.[slot]},bounds=options.bounds||{},decks=options.decks||[],presets=options.presets||[];
    let html='<div class="cu-placement">';
    const chosen=presets.find(p=>p.deck===pos.deck&&['x','z','y','rotation'].every(k=>Math.abs((Number(p[k])||0)-(Number(pos[k])||0))<.00005));
    if(presets.length)html+=`<label>Место<select data-cu-position-preset aria-label="Место установки"><option value=""${chosen?'':' selected'}>Своя позиция</option>${presets.map(p=>`<option value="${escape(p.id)}"${chosen?.id===p.id?' selected':''}>${escape(p.label)}</option>`).join('')}</select></label>`;
    if(decks.length>1)html+=`<label>Уровень<select data-cu-position="deck" aria-label="Уровень установки">${decks.map(d=>`<option value="${d.id}"${d.id===pos.deck?' selected':''}>${escape(d.label)}</option>`).join('')}</select></label>`;
    html+=`<div class="cu-position-coordinates"><label>X, мм<input type="number" data-cu-position="x" aria-label="Позиция X, мм" value="${Number(((pos.x||0)*1000).toFixed(1))}" min="${Math.ceil((bounds.minX??-.3)*1000)}" max="${Math.floor((bounds.maxX??.3)*1000)}" step="1"></label><label>Z, мм<input type="number" data-cu-position="z" aria-label="Позиция Z, мм" value="${Number(((pos.z||0)*1000).toFixed(1))}" min="${Math.ceil((bounds.minZ??-.3)*1000)}" max="${Math.floor((bounds.maxZ??.3)*1000)}" step="1"></label><label>Высота, мм<input type="number" data-cu-position="y" aria-label="Поправка высоты, мм" value="${Number(((pos.y||0)*1000).toFixed(1))}" min="${Math.ceil((bounds.minY??-.2)*1000)}" max="${Math.floor((bounds.maxY??.3)*1000)}" step="0.5"></label><label>Поворот, °<input type="number" data-cu-position="rotation" aria-label="Поворот детали, градусов" value="${Math.round((pos.rotation||0)*180/Math.PI)}" min="-360" max="360" step="15"></label></div><label class="cu-snap"><input type="checkbox" data-cu-position-snap ${state().robot.snapMounts!==false?'checked':''}>Привязка · ${Number((options.gridStep||.005)*1000).toLocaleString('ru-RU')} мм</label><div class="cu-position-actions">${control('move-part','move','Переместить','soft')}${iconControl('position-reset','reset','Вернуть исходное положение')}</div><div class="cu-placement-mass" data-cu-placement-mass>${massHTML()}</div></div>`;
    return html;
  }
  function customPanelHTML(part){
    const p=part.customPart,pose=customPartPose(state().robot,p),name=nameOf(part);
    const input=(key,label,value,step=1)=>`<label>${escape(label)}<input data-cu-custom="${key}" type="number" aria-label="${escape(label)}" step="${step}" value="${Number(value.toFixed(2))}"></label>`;
    let html=`<header class="cu-detail-header"><strong title="${escape(name)}">${escape(name)}</strong><div>${iconControl('panel-more','info','Информация о детали',panel.more)}${iconControl('panel-collapse',panel.collapsed?'plus':'minus',panel.collapsed?'Развернуть панель детали':'Свернуть панель детали')}${iconControl('panel-expand','expand',panel.expanded?'Уменьшить просмотр':'Увеличить просмотр')}${iconControl('panel-close','close','Закрыть панель детали')}</div></header>`;
    if(panel.collapsed)return html;
    html+=`<div class="cu-detail-scroll"><div class="cu-detail-preview" data-cu-detail-preview aria-label="3D-просмотр своей детали"></div><p class="cu-detail-dimensions">${icon('ruler',13)}${escape(dimensions(part))}</p><button class="cu-placement-toggle${panel.placement?' active':''}" data-cu-action="panel-placement">${icon('move',15)}Положение и размеры${icon('chevron',13)}</button>`;
    if(panel.placement){
      html+=`<section class="cu-custom-properties"><label>Название<input type="text" data-cu-custom="name" aria-label="Название своей детали" value="${escape(p.name)}" maxlength="70"></label><div class="cu-custom-coordinates">${pose.position.map((v,i)=>input('position-'+i,['X, мм','Y от пола, мм','Z, мм'][i],v*1000,.5)).join('')}</div><div class="cu-custom-coordinates">${p.size.map((v,i)=>input('size-'+i,['Ширина, мм','Высота, мм','Глубина, мм'][i],v*1000,.5)).join('')}</div><div class="cu-custom-coordinates">${pose.rotation.map((v,i)=>input('rotation-'+i,['Вокруг X, °','Вокруг Y, °','Вокруг Z, °'][i],v*180/Math.PI,5)).join('')}</div><div class="cu-custom-coordinates two">${input('mass','Масса, г',p.mass*1000,.1)}<label>Цвет<input type="color" data-cu-custom="color" aria-label="Цвет своей детали" value="${p.color}"></label></div><label class="cu-custom-base"><input type="checkbox" data-cu-custom="base" ${state().robot.customBaseId===p.id?'checked':''}>Использовать вместо основания</label>${control('move-part','move','Переместить на модели','soft')}</section>`;
    }
    if(panel.more||panel.expanded)html+=`<section class="cu-information"><h4>Своя деталь</h4><p>${escape(part.description)}</p>${p.sourceName?`<p>Файл: ${escape(p.sourceName)}</p>`:''}<p>Размеры — в миллиметрах. Массу задайте по своей детали; это оценка для центра масс. Цилиндр сохраняет круглое сечение.</p></section>`;
    return html+`</div><footer class="cu-detail-footer"><div class="cu-install-actions">${control('custom-download','download','STL','primary')}${iconControl('custom-duplicate','copy','Копировать свою деталь')}${iconControl('custom-remove','trash','Удалить свою деталь')}</div></footer>`;
  }
  function panelHTML(part){
    if(part.customPart)return customPanelHTML(part);
    const name=nameOf(part),slot=selectedSlot(part),installed=!!slot,targets=part.slots||[],options=slot?getRobotPlacementOptions(state().robot,slot):null;
    const header=`<header class="cu-detail-header"><strong title="${escape(name)}">${escape(name)}</strong><div>${iconControl('panel-more','info','Информация о детали',panel.more)}${iconControl('panel-collapse',panel.collapsed?'plus':'minus',panel.collapsed?'Развернуть панель детали':'Свернуть панель детали')}${iconControl('panel-expand','expand',panel.expanded?'Уменьшить просмотр':'Увеличить просмотр')}${iconControl('panel-close','close','Закрыть панель детали')}</div></header>`;
    if(panel.collapsed)return header;
    let html=header+`<div class="cu-detail-scroll"><div class="cu-detail-preview" data-cu-detail-preview aria-label="3D-просмотр детали"></div>`;
    if(panel.expanded)html+=`<div class="cu-preview-controls"><div><button data-cu-view="iso" class="active" title="Объёмный вид">3D</button><button data-cu-view="top">Сверху</button><button data-cu-view="bottom">Снизу</button></div><div>${iconControl('preview-out','minus','Отдалить деталь')}${iconControl('preview-in','plus','Приблизить деталь')}${iconControl('preview-fit','fit','Вписать деталь')}</div></div>`;
    html+=`<p class="cu-detail-dimensions">${icon('ruler',13)}${escape(dimensions(part))}</p>`;
    if(slot==='servo'&&part.id==='servo-sg90')html+=layoutSelect('servoLevel','Ярус толкателя',state().robot.servoLevel||'lower',[['lower','Нижняя пластина'],...(state().robot.parts.topPlate?[['upper','Верхняя пластина']]:[])]);
    if(slot==='servo'&&getRobotPusherPose(state().robot)?.active)html+=`<div class="cu-servo-control"><label for="cu-servo-angle">Толкатель<output data-cu-servo-output>${Math.round(state().robot.servoAngle||0)}°</output></label><input id="cu-servo-angle" type="range" min="0" max="180" step="1" value="${state().robot.servoAngle||0}" aria-label="Угол толкателя" data-cu-servo-angle><div>${[[0,'Справа'],[90,'Вперёд'],[180,'Слева']].map(([a,label])=>`<button type="button" data-cu-servo-preset="${a}">${label}</button>`).join('')}</div></div>`;
    if(slot==='powerSwitch'||slot==='auxSwitch'){const on=state().robot[slot==='auxSwitch'?'accessoryPowerOn':'powerSwitchOn']!==false;html+=`<button type="button" class="cu-power-toggle${on?' active':''}" data-cu-action="power-switch" aria-pressed="${on}">${icon('power',16)}${slot==='auxSwitch'?(on?'Сервопривод включён':'Сервопривод выключен'):(on?'Питание включено':'Питание выключено')}</button>`;}
    if(slot==='lineSensor'){html+=`<div class="cu-sensor-count"><span>Датчики</span>${[1,2,3].map(n=>`<button data-cu-line-count="${n}" class="${Number(state().robot.lineSensorCount||2)===n?'active':''}" aria-label="${n} датчик${n>1?'а':''} линии">${n}</button>`).join('')}</div>`;if(state().robot.parts.chassis==='chassis-round-160')html+=layoutSelect('roundLineLayout','Расположение',state().robot.roundLineLayout||'front',[['terrain','Для подъёмов · ближе к колёсам'],['front',isSmartAnalogLineSensorV19(part.id)?'Спереди · зазор 10 мм':'Спереди · просвет 12 мм'],['wide','Шире · спереди'],['near','Ближе к оси']]);else html+=layoutSelect('lineSensorLayout','Расположение',state().robot.lineSensorLayout||'front',[['terrain','Для подъёмов · ближе к колёсам'],['front',isQtr1aV18(part.id)?'Спереди · зазор 3–6 мм':isSmartAnalogLineSensorV19(part.id)?'Спереди · зазор 10 мм':'Спереди · просвет 10 мм'],['inset','Ближе к оси'],['narrow','Узко · спереди'],['wide','Широко · по краям']]);}
    if(slot==='sensor'&&state().robot.parts.chassis==='chassis-round-160')html+=layoutSelect('roundRangeMount','Дальномер',state().robot.roundRangeMount||'under',[['under','Под верхней пластиной'],['upper','Над верхней пластиной']]);
    if(options&&installed)html+=`<button class="cu-placement-toggle${panel.placement?' active':''}" data-cu-action="panel-placement">${icon('move',15)}Положение${icon('chevron',13)}</button>`+(panel.placement?placementHTML(part,slot,options):'');
    if(panel.more||panel.expanded)html+=informationHTML(part);
    html+='</div><footer class="cu-detail-footer">';
    const target=installationTarget(part);
    if(targets.length>1){const paired=targets.every(s=>/^(motor|wheel)(Left|Right)$/.test(s));html+=`<select data-cu-target aria-label="Куда установить деталь">${paired?`<option value="pair"${target==='pair'?' selected':''}>Парой</option>`:''}${targets.map(s=>`<option value="${s}"${s===target?' selected':''}>${escape(SLOT_LABELS[s])}</option>`).join('')}</select>`;}
    const fit=getInstallationCompatibility(state().robot,part,target);
    if(!fit.allowed)html+=`<p class="cu-fit-message">${icon('close',14)}${escape(fit.reason)}</p>`;
    const readyPreset=state().robot.builderMode!=='custom'&&part.category==='chassis'?chassisPresetId(part):null;
    const installAction=readyPreset&&!installed?'kit-'+readyPreset:'install';
    const installLabel=readyPreset?(installed?'Установлено':'Выбрать готового робота'):!fit.allowed?'Не подходит':installed?'Установлено · заменить':'Установить';
    html+=`<div class="cu-install-actions"><button type="button" class="button primary" data-cu-action="${installAction}" ${fit.allowed&&!(readyPreset&&installed)?'':'disabled'}>${icon(installed?'check':readyPreset?'robot':'plus',16)}<span>${installLabel}</span></button>${installed?iconControl('remove','trash','Снять выбранную деталь'):''}</div></footer>`;
    return html;
  }
  function updateServoControls(){const value=Number(state().robot.servoAngle)||0;const out=host?.querySelector('[data-cu-servo-output]'),input=host?.querySelector('[data-cu-servo-angle]');if(out)out.textContent=Math.round(value)+'°';if(input&&document.activeElement!==input)input.value=value;}
  function renderPanel(){
    disposeDetail();host?.querySelector('.cu-detail-panel')?.remove();if(!host?.isConnected||!panel.open||state().tab!=='robot')return;
    const part=component(panel.id);if(!part){panel.open=false;return;}
    const el=document.createElement('section');el.className='cu-detail-panel'+(panel.collapsed?' collapsed':'')+(panel.expanded?' expanded':'')+(panel.more?' with-information':'');el.setAttribute('aria-label','Действия с компонентом');el.innerHTML=panelHTML(part);host.appendChild(el);
    const target=el.querySelector('[data-cu-detail-preview]');if(target)try{detailView=createComponentPreview(target,{component:part,mini:false,interactive:true,autoRotate:panel.spinning});}catch(e){target.innerHTML='<p class="cu-preview-error">Ошибка модели</p>';console.error(e);}
  }
  function chooseComponent(id,slot=null){const part=component(id);if(!part)return;panel={...panel,open:true,id,slot,collapsed:false,expanded:false,more:false,placement:false,spinning:false};category=part.category;callbacks.onHighlight?.(slot||(part.customPart?part.id:null)||Object.entries(state().robot.parts).find(([,v])=>v===id)?.[0]||null);renderSidebar();renderPanel();}
  function showCatalogForSlot(slot){const part=component(state().robot.parts[slot]||slot)||visibleParts().find(p=>p.slots.includes(slot));if(!part)return;mode='catalog';category=part.category;query='';panel={...panel,open:true,id:part.id,slot,collapsed:false,expanded:false,more:false,placement:false};renderSidebar();renderPanel();sidebar?.scrollTo({top:0});}
  function selectSlot(slot){if(state().robot.manipulator){panel.open=false;renderPanel();return;}if(!slot){panel.open=false;renderPanel();return;}const id=getCustomComponent(state().robot,slot)?slot:state().robot.parts[slot];if(id){panel={...panel,open:true,id,slot,collapsed:false,expanded:false,more:false,placement:false,spinning:false};category=component(id).category;}else showCatalogForSlot(slot);}
  function saveBlob(data,type,filename){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
  async function saveFabrication(index){
    const f=filesFor(panel.id,state().robot)[index];if(!f)return;
    try{
      let bytes=f.content??f.text;
      if(f.gzipBase64){
        if(typeof DecompressionStream!=='function')throw Error('Для распаковки файла откройте приложение в актуальном браузере.');
        const packed=Uint8Array.from(atob(f.gzipBase64),c=>c.charCodeAt(0));
        bytes=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }else if(f.base64)bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));
      if(bytes===undefined)throw Error('Файл не найден в приложении.');
      saveBlob(bytes,f.mime||'application/octet-stream',f.filename);callbacks.toast?.('Скачивается '+f.filename);
    }catch(error){callbacks.toast?.(error.message||'Не удалось подготовить файл');}
  }
  async function saveOriginal(){const f=originalFile(getComponent(panel.id));if(!f)return;try{callbacks.toast?.('Скачивается '+f.filename);const r=await fetch(f.url);if(!r.ok)throw Error('HTTP '+r.status);saveBlob(await r.arrayBuffer(),'application/octet-stream',f.filename);}catch(e){callbacks.toast?.('Не удалось скачать файл. Откройте ссылку на источник.');console.warn(e.message);}}
  function install(id=panel.id,target=null){const part=getComponent(id);if(!part)return;const value=installationTarget(part,target||host?.querySelector('[data-cu-target]')?.value||panel.slot);panel.id=id;panel.open=true;panel.slot=value==='pair'?part.slots[0]:value;callbacks.onInstall(id,value);}
  function action(name){
    if(name==='search-open'){searchOpen=true;mode='catalog';renderSidebar();sidebar.querySelector('[data-cu-search]')?.focus();}
    else if(name==='search-close'){searchOpen=false;query='';renderSidebar();}
    else if(name==='kits'){showMoreKits=!showMoreKits;renderSidebar();}
    else if(name==='panel-close'){panel.open=false;panel.expanded=false;panel.more=false;callbacks.onHighlight?.(null);renderSidebar();renderPanel();}
    else if(name==='panel-collapse'){panel.collapsed=!panel.collapsed;renderPanel();}
    else if(name==='panel-expand'){panel.expanded=!panel.expanded;panel.collapsed=false;renderPanel();}
    else if(name==='panel-more'){panel.more=!panel.more;panel.collapsed=false;renderPanel();}
    else if(name==='panel-placement'){panel.placement=!panel.placement;renderPanel();}
    else if(name==='preview-fit')detailView?.fit();
    else if(name==='preview-in')detailView?.zoom?.(1);
    else if(name==='preview-out')detailView?.zoom?.(-1);
    else if(name==='install')install();
    else if(name==='remove'){const slot=selectedSlot(component(panel.id));if(slot)callbacks.onRemoveSlot(slot);}
    else if(name==='download-original')saveOriginal();
    else if(name==='move-part'){const slot=selectedSlot(component(panel.id));if(slot)callbacks.onMovePart?.(slot);}
    else if(name==='position-reset'){const slot=selectedSlot(component(panel.id));if(slot)callbacks.onResetPlacement?.(slot);}
    else if(name==='custom-import')callbacks.onCustomImport?.(sidebar?.querySelector('[data-cu-import-units]')?.value||'mm');
    else if(name==='custom-box')callbacks.onCustomPrimitive?.('box');
    else if(name==='custom-cylinder')callbacks.onCustomPrimitive?.('cylinder');
    else if(name==='custom-remove')callbacks.onCustomRemove?.(panel.id);
    else if(name==='custom-duplicate')callbacks.onCustomDuplicate?.(panel.id);
    else if(name==='custom-download'){const p=component(panel.id)?.customPart;if(p)saveBlob(exportCustomSTL(p),'model/stl',p.name.replace(/[^a-zA-Zа-яА-ЯёЁ0-9_-]/g,'_')+'.stl');}
    else if(name==='center-mass')callbacks.onCenterMass?.();
    else if(name==='power-switch')callbacks.onPowerSwitch?.(selectedSlot(component(panel.id)));
    else if(name==='empty'){panel.open=false;mode='catalog';category='chassis';showMoreKits=false;callbacks.onEmpty();}
    else if(name.startsWith('kit-')){panel.open=false;mode='catalog';category='chassis';showMoreKits=false;callbacks.onKit(name.slice(4));}
  }
  document.addEventListener('click',e=>{
    if(state().tab!=='robot')return;
    const el=e.target.closest('[data-cu-component],[data-cu-mode],[data-cu-category],[data-cu-slot],[data-cu-remove],[data-cu-action],[data-cu-view],[data-cu-file],[data-cu-line-count],[data-cu-servo-preset]');if(!el)return;const d=el.dataset;
    if(d.cuComponent)chooseComponent(d.cuComponent);
    else if(d.cuMode){mode=d.cuMode;renderSidebar();sidebar?.scrollTo({top:0});}
    else if(d.cuCategory){category=d.cuCategory;query='';renderSidebar();sidebar?.scrollTo({top:0});}
    else if(d.cuSlot){if(state().robot.parts[d.cuSlot]||getCustomComponent(state().robot,d.cuSlot))callbacks.onSelectSlot(d.cuSlot);else showCatalogForSlot(d.cuSlot);}
    else if(d.cuRemove)callbacks.onRemoveSlot(d.cuRemove);
    else if(d.cuAction)action(d.cuAction);
    else if(d.cuView){const scroller=host?.querySelector('.cu-detail-scroll');if(scroller)scroller.scrollTop=0;detailView?.setAutoRotate(false);detailView?.setView(d.cuView);host.querySelectorAll('[data-cu-view]').forEach(b=>b.classList.toggle('active',b===el));}
    else if(d.cuFile!==undefined)saveFabrication(Number(d.cuFile));
    else if(d.cuLineCount)callbacks.onLineSensorCount?.(Number(d.cuLineCount));
    else if(d.cuServoPreset!==undefined){callbacks.onBeginServoEdit?.();callbacks.onServoAngle?.(Number(d.cuServoPreset));updateServoControls();}
  });
  document.addEventListener('input',e=>{
    if(e.target.matches('[data-cu-search]')){query=e.target.value;const grid=sidebar?.querySelector('.cu-card-grid');if(grid){const retained=disposeCards(true);const list=listedParts();grid.innerHTML=list.map(cardHTML).join('');sidebar.querySelector('.cu-empty')?.remove();if(!list.length)grid.insertAdjacentHTML('afterend','<p class="cu-empty">Детали не найдены</p>');mountCards(retained);}}
    if(e.target.matches('[data-cu-servo-angle]')){callbacks.onServoAngle?.(Number(e.target.value));updateServoControls();}
    if(e.target.matches('[data-cu-explode]')){callbacks.onExplode?.(Number(e.target.value)/100);const out=sidebar?.querySelector('[data-cu-explode-value]');if(out)out.textContent=e.target.value+'%';}
  });
  document.addEventListener('keydown',e=>{if(e.target.matches('[data-cu-search]')&&e.key==='Escape'){e.preventDefault();action('search-close');}if(e.target.matches('[data-cu-servo-angle]')&&!e.repeat&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))callbacks.onBeginServoEdit?.();});
  document.addEventListener('pointerdown',e=>{if(e.target.matches('[data-cu-explode]'))callbacks.onBeginEdit?.();if(e.target.matches('[data-cu-servo-angle]'))callbacks.onBeginServoEdit?.();});
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.matches('[data-cu-custom]')){callbacks.onCustomChange?.(panel.id,el.dataset.cuCustom,el.type==='checkbox'?el.checked:el.value);return;}
    if(el.matches('[data-cu-target]')){panel.slot=el.value;renderPanel();return;}
    if(el.matches('[data-cu-category-select]')){category=el.value;query='';searchOpen=false;renderSidebar();return;}
    const slot=panel.id?selectedSlot(component(panel.id)):null;if(!slot)return;
    if(el.matches('[data-cu-assembly-setting]'))callbacks.onAssemblySetting?.(el.dataset.cuAssemblySetting,el.value);
    else if(el.matches('[data-cu-position]')){const key=el.dataset.cuPosition;callbacks.onPlacement?.(slot,{[key]:key==='deck'?el.value:key==='rotation'?Number(el.value)*Math.PI/180:Number(el.value)/1000});}
    else if(el.matches('[data-cu-position-preset]')&&el.value){const p=getRobotPlacementOptions(state().robot,slot)?.presets?.find(p=>p.id===el.value);if(p)callbacks.onPlacement?.(slot,{x:p.x,z:p.z,rotation:p.rotation||0,deck:p.deck,...(p.y===undefined?{}:{y:p.y})},p.id);}
    else if(el.matches('[data-cu-position-snap]'))callbacks.onSnapMounts?.(el.checked);
  });
  document.addEventListener('dragstart',e=>{const card=e.target.closest('[data-cu-component]');if(!card)return;for(const c of cards)c.api?.setAutoRotate(false);e.dataTransfer.setData('application/x-asa-component',card.dataset.cuComponent);e.dataTransfer.setData('text/plain',card.dataset.cuComponent);e.dataTransfer.effectAllowed='copy';host?.classList.add('cu-drop-ready');});
  document.addEventListener('dragover',e=>{if(state().tab==='robot'&&e.dataTransfer?.types.includes('application/x-asa-component')&&host?.contains(e.target)){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
  document.addEventListener('drop',e=>{host?.classList.remove('cu-drop-ready');const id=e.dataTransfer?.getData('application/x-asa-component');if(!id||state().tab!=='robot'||!host?.contains(e.target)||!component(id))return;e.preventDefault();panel={...panel,id,slot:null,open:true,collapsed:false,expanded:false,more:false,placement:false};install(id,'pair');});
  document.addEventListener('dragend',()=>host?.classList.remove('cu-drop-ready'));
  return {render(nextSidebar,nextHost){sidebar=nextSidebar;host=nextHost;renderSidebar();renderPanel();},selectSlot,showCatalogForSlot,chooseComponent,disposeViews,close(){panel.open=false;renderPanel();},refreshPanel:renderPanel,updatePlacement(){const part=component(panel.id),slot=part?selectedSlot(part):null;if(!slot)return;const opts=getRobotPlacementOptions(state().robot,slot);if(!opts)return;const pos={...opts.default,...state().robot.placements?.[slot]};if(part.customPart){const pose=customPartPose(state().robot,part.customPart);for(const field of ['position','rotation'])pose[field].forEach((value,i)=>{const el=host?.querySelector('[data-cu-custom=\"'+field+'-'+i+'\"]');if(el&&document.activeElement!==el)el.value=Number((value*(field==='rotation'?180/Math.PI:1000)).toFixed(2));});}for(const key of ['x','z','y','rotation']){const el=host?.querySelector(`[data-cu-position="${key}"]`);if(el&&document.activeElement!==el)el.value=Number((key==='rotation'?(pos[key]||0)*180/Math.PI:(pos[key]||0)*1000).toFixed(1));}host?.querySelectorAll('[data-cu-placement-mass]').forEach(el=>el.innerHTML=massHTML());sidebar?.querySelectorAll('[data-cu-mass]').forEach(el=>el.innerHTML=massHTML());}};
}
