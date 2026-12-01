/** Responsive presentation state. These helpers never edit a scene or program. */
export function studioObserverKindsV24(state,compact,kinds=[]){
  return compact&&state?.tab==='program'?['field']:[...kinds];
}

export function studioObserverVisibleV24(state,compact){
  return compact
    ?state?.tab==='program'&&state.layout?.mobileProgramPreviewOpen===true
    :state?.layout?.observerHidden!==true;
}

export function studioFieldDockCollapsedV24(state,compact){
  return compact&&state?.tab==='field'&&state.layout?.mobileFieldDockCollapsed===true;
}

const chevron='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const fieldIcon='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M3 12h18"/><circle cx="12" cy="12" r="3"/></svg>';

export function fieldDockToggleMarkupV24(collapsed=false){
  const label=collapsed?'Развернуть компоненты поля':'Свернуть компоненты поля';
  return '<button type="button" class="studio-field-dock-toggle" data-action="toggle-field-dock" aria-controls="inspector" aria-expanded="'+!collapsed+'" aria-label="'+label+'" title="'+label+'">'+chevron+'<span>'+(collapsed?'Компоненты':'Свернуть')+'</span></button>';
}

export function programPreviewToggleMarkupV24(open=false){
  const label=open?'Свернуть поле':'Показать поле';
  return '<button type="button" class="studio-program-preview-toggle" data-action="toggle-program-preview" aria-controls="studio-observer-v24" aria-expanded="'+open+'" aria-label="'+label+'" title="'+label+'">'+fieldIcon+'<span>Поле</span></button>';
}

function updateDisclosure(button,expanded,label,text){
  button.setAttribute('aria-expanded',String(expanded));
  button.setAttribute('aria-label',label);
  button.title=label;
  const caption=button.querySelector('span');
  if(caption&&caption.textContent!==text)caption.textContent=text;
}

/** Update existing chrome in place: never recreate editors, canvases or input values. */
export function syncStudioLayoutV24(workspace,state,compact){
  if(!workspace)return;
  const dockCollapsed=studioFieldDockCollapsedV24(state,compact);
  const previewOpen=compact&&studioObserverVisibleV24(state,true);
  const observerVisible=studioObserverVisibleV24(state,compact);
  workspace.classList.toggle('hide-observer',!observerVisible);
  workspace.classList.toggle('hide-inspector',compact&&state?.tab==='field'?false:state?.layout?.inspectorHidden===true);
  workspace.classList.toggle('mobile-field-dock-collapsed',dockCollapsed);
  workspace.classList.toggle('mobile-program-preview-open',previewOpen);
  workspace.dataset.studioCompact=String(!!compact);

  const observer=workspace.querySelector('.observation');
  if(observer){
    observer.id='studio-observer-v24';
    observer.setAttribute('aria-hidden',String(!observerVisible));
    observer.toggleAttribute('inert',!observerVisible);
    const header=observer.querySelector('.preview-card>header');
    if(header&&!header.querySelector('.studio-program-preview-title')){
      header.insertAdjacentHTML('afterbegin','<span class="studio-program-preview-title">'+fieldIcon+'Поле</span>');
    }
    if(header&&!header.querySelector('.studio-program-preview-close')){
      header.insertAdjacentHTML('beforeend','<button type="button" class="studio-program-preview-close" data-action="toggle-program-preview" aria-controls="studio-observer-v24" aria-expanded="true" aria-label="Свернуть поле" title="Свернуть поле">'+chevron+'</button>');
    }
  }

  const sidebar=workspace.querySelector('.fu-sidebar');
  if(sidebar){
    for(const child of sidebar.children){
      if(child.classList.contains('fu-preset-head'))continue;
      child.toggleAttribute('inert',dockCollapsed);
    }
  }

  const document=workspace.ownerDocument;
  for(const button of document.querySelectorAll('.studio-field-dock-toggle')){
    const collapsed=state?.layout?.mobileFieldDockCollapsed===true;
    updateDisclosure(button,!collapsed,collapsed?'Развернуть компоненты поля':'Свернуть компоненты поля',collapsed?'Компоненты':'Свернуть');
  }
  for(const button of document.querySelectorAll('.studio-program-preview-toggle')){
    updateDisclosure(button,previewOpen,previewOpen?'Свернуть поле':'Показать поле','Поле');
  }
}
