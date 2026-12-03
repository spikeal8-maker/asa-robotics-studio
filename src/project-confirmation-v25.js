const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
/** A local project decision; all mutations remain in the host after it resolves. */
export function confirmProjectTransitionV25({document,changes,description='',title='Сохранить изменения перед переходом?'}={}){
 return new Promise(resolve=>{
  const previous=document.activeElement,app=document.getElementById('app'),wasInert=app?.inert===true,overlay=document.createElement('div');
  overlay.className='fm-backdrop project-transition-v25';
  overlay.innerHTML='<section class="fm-dialog" role="dialog" aria-modal="true" aria-labelledby="project-transition-title"><header><h2 id="project-transition-title">'+escape(title)+'</h2></header><div class="fm-confirm-body">'+(description?'<p>'+escape(description)+'</p>':'')+'<p>Изменения после последнего сохранения проекта затрагивают:</p><ul>'+changes.map(text=>'<li>'+escape(text)+'</li>').join('')+'</ul><p>«Сохранить» сохранит проект в этом браузере. «Не сохранять» отменит только перечисленные изменения. Остальная работа останется.</p><footer><button type="button" class="button" data-project-choice="cancel">Отмена</button><button type="button" class="button" data-project-choice="discard">Не сохранять</button><button type="button" class="button primary" data-project-choice="save">Сохранить</button></footer></div></section>';
  const suspended=[...document.querySelectorAll('.fm-backdrop')].map(element=>({element,inert:element.inert===true}));for(const item of suspended)item.element.inert=true;
  let settled=false;
  function finish(choice){if(settled)return;settled=true;document.removeEventListener('keydown',keydown,true);overlay.remove();for(const item of suspended)if(item.element.isConnected)item.element.inert=item.inert;if(app)app.inert=wasInert;if(previous?.isConnected)previous.focus();resolve(choice);}
  function keydown(event){
   event.stopPropagation();
   if(event.key==='Escape'){event.preventDefault();finish('cancel');return;}
   if(event.key==='Tab'){
    const buttons=[...overlay.querySelectorAll('button')],index=buttons.indexOf(document.activeElement),next=event.shiftKey?(index<=0?buttons.length-1:index-1):(index+1)%buttons.length;
    event.preventDefault();buttons[next].focus();
   }
  }
  overlay.addEventListener('click',event=>{const choice=event.target.closest('[data-project-choice]')?.dataset.projectChoice;if(choice)finish(choice);else if(event.target===overlay)finish('cancel');});
  document.body.appendChild(overlay);if(app)app.inert=true;document.addEventListener('keydown',keydown,true);overlay.querySelector('[data-project-choice="cancel"]').focus();
 });
}
