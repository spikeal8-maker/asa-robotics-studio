import {icon} from './ui-kit.js';

export const STUDIO_SETTINGS_LINKS_V26=Object.freeze({
  developer:'https://github.com/spikeal8-maker',
  studio:'https://github.com/spikeal8-maker/asa-robotics-studio',
  lab:'https://github.com/spikeal8-maker/asa-lab',
  issues:'https://github.com/spikeal8-maker/asa-robotics-studio/issues/new',
  site:'https://asa-robotics-studio-a28.spikeal8.chatgpt.site/',
  vk:'https://vk.com/spikeal.site',
  max:'https://web.max.ru/5708133',
  telegram:'https://t.me/spikeal',
  rutube:'https://rutube.ru/channel/2420333/',
  dzen:'https://dzen.ru/alikinas',
  instagram:'https://www.instagram.com/spikea.site/',
  izo:'https://izo.alikinas.ru/',
  aiRobots:'https://ii-busi.ru',
});
export const STUDIO_SETTINGS_TABS_V26=Object.freeze([
  Object.freeze({id:'settings',label:'Настройки'}),
  Object.freeze({id:'developer',label:'О разработчике'}),
  Object.freeze({id:'support',label:'Поддержать'}),
]);
export const STUDIO_SETTINGS_ACTIONS_V26=Object.freeze(['layout-reset','models','help','download-diagnostics']);
const selectedTab=value=>STUDIO_SETTINGS_TABS_V26.some(tab=>tab.id===value)?value:'settings';
const external=(href,label,className='studio-settings-link-v26')=>'<a class="'+className+'" href="'+href+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';

/** A neutral user-settings trigger. No account identity or authentication is inferred. */
export function studioUserAvatarMarkupV26(){
  return '<button type="button" class="studio-user-avatar-v26" data-action="settings" title="Настройки пользователя" aria-label="Настройки пользователя" aria-haspopup="dialog">'+icon('user',21)+'</button>';
}

/** Dialog markup; the controller below owns focus, backdrop and modal lifecycle. */
export function studioSettingsMarkupV26({tab='settings',idPrefix='studio-settings'}={}){
  const active=selectedTab(tab),prefix='ssv26-'+String(idPrefix).replace(/[^a-zA-Z0-9_-]/g,'-');
  const action=(id,glyph,label,detail)=>'<button type="button" class="studio-settings-action-v26" data-settings-action="'+id+'">'+icon(glyph,21)+'<span><strong>'+label+'</strong><small>'+detail+'</small></span>'+icon('chevron',16)+'</button>';
  const socials='<section class="studio-settings-projects-v26" aria-label="Соцсети разработчика"><h3>Соцсети</h3><div class="studio-settings-socials-v26">'+[['vk','ВКонтакте'],['max','MAX'],['telegram','Telegram'],['rutube','RUTUBE'],['dzen','Дзен'],['instagram','Instagram']].map(([key,label])=>external(STUDIO_SETTINGS_LINKS_V26[key],label,'studio-settings-link-v26 studio-settings-social-link-v26')).join('')+'</div></section>';
  const panels={
    settings:'<h3>Рабочее пространство</h3><div class="studio-settings-actions-v26">'+
      action('layout-reset','panel','Восстановить расположение','Вернуть стандартное расположение панелей.')+
      action('models','cube','Источники CAD-моделей','Происхождение деталей и сведения о лицензиях.')+
      action('help','help','Управление и возможности','Клавиатура, инструменты и работа с симуляцией.')+
      action('download-diagnostics','download','Скачать диагностику','Сохранить технический журнал для разбора ошибки.')+
      '</div>',
    developer:'<article class="studio-developer-card-v26"><p class="studio-settings-eyebrow-v26">Разработчик ASA</p><h3>Александр Сергеевич Аликин</h3><p class="studio-developer-role-v26">Предприниматель и педагог · Москва</p><p>Преподаёт информатику, технологию и робототехнику, ведёт проектно-исследовательскую работу в Школе № 1580.</p><p>Создаёт образовательные программы. Имеет опыт создания и продажи бизнеса.</p><p class="studio-settings-initials-v26"><strong>ASA</strong> — <span lang="en">Alexander Sergeevich Alikin</span>, Александр Сергеевич Аликин.</p>'+external(STUDIO_SETTINGS_LINKS_V26.developer,'GitHub разработчика')+'</article>'+socials+'<section class="studio-settings-projects-v26" aria-label="Проекты разработчика"><h3>Проекты</h3>'+external(STUDIO_SETTINGS_LINKS_V26.site,'Открыть ASA Robotics Studio')+external(STUDIO_SETTINGS_LINKS_V26.studio,'Исходный код ASA Robotics Studio')+external(STUDIO_SETTINGS_LINKS_V26.lab,'Репозиторий ASA Lab')+external(STUDIO_SETTINGS_LINKS_V26.izo,'IZO ASA')+external(STUDIO_SETTINGS_LINKS_V26.aiRobots,'ИИ и роботы')+'</section>',
    support:'<h3>Помогите проекту стать полезнее</h3><p>Расскажите о своём опыте, предложите улучшение или поделитесь Studio с коллегами и учениками.</p><div class="studio-settings-support-v26"><article><h4>Поставить звезду</h4><p>Звезда на GitHub помогает другим найти проект.</p>'+external(STUDIO_SETTINGS_LINKS_V26.studio,'Открыть проект на GitHub')+'</article><article><h4>Предложить идею или сообщить об ошибке</h4><p>Опишите задачу, шаги и ожидаемый результат в GitHub Issues.</p>'+external(STUDIO_SETTINGS_LINKS_V26.issues,'Создать обращение')+'</article><article><h4>Поддержать автора</h4><p>Подпишитесь на соцсети, поделитесь Studio или напишите Александру, как хотите помочь разработке.</p>'+external(STUDIO_SETTINGS_LINKS_V26.telegram,'Связаться с разработчиком')+'</article></div><section class="studio-settings-share-v26" aria-label="Поделиться Studio"><h4>Поделиться Studio</h4><label for="'+prefix+'-share">Ссылка на приложение</label><div><input id="'+prefix+'-share" type="url" readonly value="'+STUDIO_SETTINGS_LINKS_V26.site+'" data-settings-share-url><button type="button" class="studio-settings-copy-v26" data-settings-copy-link>'+icon('copy',17)+'<span>Скопировать</span></button></div><p class="studio-settings-copy-status-v26" role="status" aria-live="polite" data-settings-copy-status></p></section>',
  };
  return '<section class="studio-settings-dialog-v26" role="dialog" aria-modal="true" aria-labelledby="'+prefix+'-title" tabindex="-1"><header class="studio-settings-heading-v26"><div>'+icon('user',22)+'<h2 id="'+prefix+'-title">Настройки пользователя</h2></div><button type="button" class="studio-settings-close-v26" data-settings-close title="Закрыть настройки" aria-label="Закрыть настройки">'+icon('close',20)+'</button></header><div class="studio-settings-tabs-v26" role="tablist" aria-label="Разделы настроек">'+STUDIO_SETTINGS_TABS_V26.map(item=>'<button type="button" role="tab" id="'+prefix+'-tab-'+item.id+'" aria-controls="'+prefix+'-panel-'+item.id+'" aria-selected="'+(active===item.id)+'" tabindex="'+(active===item.id?'0':'-1')+'" data-settings-tab="'+item.id+'">'+item.label+'</button>').join('')+'</div><div class="studio-settings-panels-v26">'+STUDIO_SETTINGS_TABS_V26.map(item=>'<section class="studio-settings-panel-v26" role="tabpanel" id="'+prefix+'-panel-'+item.id+'" aria-labelledby="'+prefix+'-tab-'+item.id+'" data-settings-panel="'+item.id+'"'+(active===item.id?'':' hidden')+'>'+panels[item.id]+'</section>').join('')+'</div><footer><button type="button" class="studio-settings-done-v26" data-settings-close>Вернуться к работе</button></footer></section>';
}

let instanceSequence=0;
/** UI only: app actions are forwarded once, after this dialog releases its resources. */
export function createStudioSettingsV26({document:doc=globalThis.document,onAction=()=>{},onClose=()=>{}}={}){
  if(!doc?.body||typeof onAction!=='function'||typeof onClose!=='function')throw new TypeError('Для настроек нужны документ и обработчики действий.');
  const idPrefix='settings-'+(++instanceSequence);let session=null,disposed=false;
  const focus=element=>{if(!element?.isConnected||element.closest?.('[inert],[hidden]')||element.disabled)return false;try{element.focus({preventScroll:true});}catch{element.focus();}return doc.activeElement===element;};
  function focusable(current){
    return [...current.dialog.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')].filter(element=>{
      if(element.tabIndex<0||element.disabled||element.closest('[hidden],[inert]'))return false;
      for(let node=element;node&&node!==current.overlay;node=node.parentElement){const style=doc.defaultView?.getComputedStyle?.(node);if(style?.display==='none'||style?.visibility==='hidden')return false;}
      return true;
    });
  }
  function activate(tab,{moveFocus=false}={}){
    const current=session;if(!current)return false;current.tab=selectedTab(tab);
    for(const button of current.dialog.querySelectorAll('[data-settings-tab]')){const active=button.dataset.settingsTab===current.tab;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;if(active&&moveFocus)focus(button);}
    for(const panel of current.dialog.querySelectorAll('[data-settings-panel]'))panel.hidden=panel.dataset.settingsPanel!==current.tab;
    return true;
  }
  function close(reason='close'){
    const current=session;if(!current)return false;session=null;
    current.overlay.removeEventListener('click',current.click);
    doc.removeEventListener('keydown',current.keydown,true);doc.removeEventListener('focusin',current.focusin,true);
    for(const [element,attribute] of current.background){if(attribute===null)element.removeAttribute('inert');else element.setAttribute('inert',attribute);}
    current.overlay.remove();
    if(!focus(current.returnFocus))focus(doc.querySelector('.header [data-action="settings"],header [data-action="settings"]')||doc.querySelector('[data-action="settings"]'));
    onClose({reason,tab:current.tab});return true;
  }
  async function copyLink(current){
    const status=current.dialog.querySelector('[data-settings-copy-status]');
    try{
      const clipboard=doc.defaultView?.navigator?.clipboard;
      if(typeof clipboard?.writeText!=='function')throw new Error('Clipboard unavailable');
      await clipboard.writeText(STUDIO_SETTINGS_LINKS_V26.site);
      if(session===current)status.textContent='Ссылка скопирована.';
    }catch{
      if(session!==current)return;
      const input=current.dialog.querySelector('[data-settings-share-url]');
      if(current.tab==='support'){focus(input);input.select();status.textContent='Ссылка выделена. Скопируйте её через меню браузера или Ctrl+C / ⌘C.';}
      else status.textContent='Автоматическое копирование недоступно. Выделите ссылку и скопируйте её через меню браузера.';
    }
  }
  function open({tab='settings',returnFocus=doc.activeElement}={}){
    if(disposed)return false;
    if(session){activate(tab,{moveFocus:true});return session.dialog;}
    const overlay=doc.createElement('div');overlay.className='studio-settings-backdrop-v26';overlay.innerHTML=studioSettingsMarkupV26({tab,idPrefix});
    const current={overlay,dialog:overlay.firstElementChild,tab:selectedTab(tab),returnFocus,lastFocus:null,background:[]};session=current;
    current.click=event=>{
      if(event.target===overlay){close('backdrop');return;}
      const target=event.target?.nodeType===1?event.target:event.target?.parentElement;
      if(target?.closest('[data-settings-close]')){close('button');return;}
      const tabButton=target?.closest('[data-settings-tab]');if(tabButton){activate(tabButton.dataset.settingsTab,{moveFocus:true});return;}
      const action=target?.closest('[data-settings-action]')?.dataset.settingsAction;
      if(STUDIO_SETTINGS_ACTIONS_V26.includes(action)){close('action');onAction(action);return;}
      if(target?.closest('[data-settings-copy-link]'))void copyLink(current);
    };
    current.keydown=event=>{
      if(session!==current||event.isComposing)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close('escape');return;}
      const tabButton=event.target?.closest?.('[data-settings-tab]');
      if(tabButton&&current.dialog.contains(tabButton)&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
        event.preventDefault();event.stopPropagation();const index=STUDIO_SETTINGS_TABS_V26.findIndex(item=>item.id===tabButton.dataset.settingsTab),next=event.key==='Home'?0:event.key==='End'?2:(index+(event.key==='ArrowRight'?1:-1)+3)%3;activate(STUDIO_SETTINGS_TABS_V26[next].id,{moveFocus:true});return;
      }
      if(event.key!=='Tab')return;
      const options=focusable(current),first=options[0],last=options.at(-1),active=doc.activeElement;
      if(!options.length){event.preventDefault();focus(current.dialog);return;}
      if(!current.dialog.contains(active)||active===current.dialog||event.shiftKey&&active===first||!event.shiftKey&&active===last){event.preventDefault();event.stopPropagation();focus(event.shiftKey?last:first);}
    };
    current.focusin=event=>{if(session!==current)return;if(current.dialog.contains(event.target)){current.lastFocus=event.target;return;}if(!focus(current.lastFocus))focus(current.dialog.querySelector('[aria-selected="true"]'));};
    for(const element of [...doc.body.children]){current.background.push([element,element.getAttribute('inert')]);element.setAttribute('inert','');}
    doc.body.append(overlay);overlay.addEventListener('click',current.click);doc.addEventListener('keydown',current.keydown,true);doc.addEventListener('focusin',current.focusin,true);
    activate(tab,{moveFocus:true});return current.dialog;
  }
  return {open,close,dispose(){if(disposed)return;disposed=true;close('dispose');},get element(){return session?.dialog||null;},get isOpen(){return !!session;}};
}
