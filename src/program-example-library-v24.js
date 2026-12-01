const esc=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
export function programExampleCategoryV24(item){
 if(Array.isArray(item.categoryPath)&&item.categoryPath.length)return item.categoryPath;
 if(item.family==='arm')return[item.id.includes('keyboard')||item.id.includes('pointer')?'Ввод':'Манипулятор',item.id.includes('distance')?'Датчики':'Базовые примеры'];
 if(item.id.includes('line'))return['Линия','Базовые примеры'];
 if(item.id.includes('keyboard')||item.id.includes('pointer'))return['Ввод','Клавиши и указатель'];
 if(item.id==='led-blink')return['Arduino','Выводы'];
 if(item.id.includes('distance')||item.id==='avoid')return['Дальномер','Базовые примеры'];
 if(item.id.includes('push')||item.id.includes('ball'))return['Предметы','Базовые примеры'];
 return['Колёса','Базовые примеры'];
}
/** Semantic native disclosures keep the library navigable with pointer,
 * keyboard and assistive technology without reducing the code workspace. */
export function exampleLibraryMarkupV24(items,{descriptionId='',selectedId=null}={}){
 const root={children:new Map(),items:[]};
 for(const item of items){let branch=root;for(const label of programExampleCategoryV24(item)){if(!branch.children.has(label))branch.children.set(label,{children:new Map(),items:[]});branch=branch.children.get(label);}branch.items.push(item);}
 const contains=(node,id)=>node.items.some(item=>item.id===id)||[...node.children.values()].some(child=>contains(child,id));
 const count=node=>node.items.length+[...node.children.values()].reduce((sum,child)=>sum+count(child),0);
 const render=(node,path=[])=>[...node.children.entries()].map(([label,child])=>'<details class="ps-example-folder" data-example-folder="'+esc([...path,label].join('/'))+'"'+(selectedId&&contains(child,selectedId)?' open':'')+'><summary><span>'+esc(label)+'</span><small>'+count(child)+'</small></summary><div class="ps-example-folder-body">'+render(child,[...path,label])+'</div></details>').join('')+node.items.map(item=>'<button type="button" role="menuitem" tabindex="-1" data-example="'+esc(item.id)+'" data-description="'+esc(item.description)+'" aria-describedby="'+esc(descriptionId)+'"><span>'+esc(item.title)+'</span>'+(item.levelLabel?'<small class="ps-example-level">'+esc(item.levelLabel)+(item.station?' · '+esc(item.station):'')+'</small>':'')+'</button>').join('');
 return '<div class="ps-example-library-actions"><span>'+items.length+' примеров</span><button type="button" data-example-expand="all" title="Развернуть все папки" aria-label="Развернуть все папки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14M5 20h14M8 9l4-4 4 4M8 15l4 4 4-4"/></svg></button><button type="button" data-example-expand="none" title="Свернуть все папки" aria-label="Свернуть все папки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14M5 20h14M8 5l4 4 4-4M8 19l4-4 4 4"/></svg></button></div>'+render(root);
}
export function visibleExampleButtonsV24(host){
 return [...host.querySelectorAll('[data-example]')].filter(button=>{for(let node=button.parentElement;node&&node!==host;node=node.parentElement)if(node.tagName==='DETAILS'&&!node.open)return false;return true;});
}
export function setExampleFoldersExpandedV24(host,expanded){for(const folder of host.querySelectorAll('[data-example-folder]'))folder.open=!!expanded;}
