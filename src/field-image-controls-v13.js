import {icon} from './ui-kit.js';
import {normalizeFieldImage,fieldImageKey} from './field-image-v13.js';

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rounded=value=>Number(Number(value).toFixed(3));
const action=(name,symbol,label,extra='')=>'<button type="button" class="button soft" data-fu-action="image-'+name+'" '+extra+'>'+icon(symbol,14)+'<span>'+label+'</span></button>';
const input=(key,label,value,extra='')=>'<label class="fu-image-input"><span>'+label+'</span><input type="number" data-fu-image="'+key+'" aria-label="'+label+'" value="'+rounded(value)+'" '+extra+'></label>';

/** Only metadata enters the sidebar's frequent comparison key, never the bitmap. */
export function fieldSettingsKey(field){
 const {image,...settings}=field||{};
 return {...settings,image:image?fieldImageKey(image):null};
}

export function fitFieldImageToField(image,field){
 const a=image.pixelWidth/image.pixelHeight,c=Math.abs(Math.cos(image.rotation||0)),s=Math.abs(Math.sin(image.rotation||0));
 const depth=Math.min(field.width/(a*c+s),field.depth/(a*s+c));
 if(depth<.05||depth*a<.05||depth>12||depth*a>12)throw Error('Изображение слишком вытянуто для выбранного поля. Обрежьте пустые края и загрузите его заново.');
 return normalizeFieldImage({...image,width:depth*a,depth,x:0,z:0,projection:'surface'});
}

/** Width and depth are independent dimensions of the selected image object. */
export function patchFieldImage(image,key,value,field){
 if(!image)return null;
 const next={...image};
 if(key==='width')next.width=Number(value);
 else if(key==='depth')next.depth=Number(value);
 else if(key==='x'||key==='z')next[key]=Number(value)/100;
 else if(key==='opacity')next.opacity=Number(value)/100;
 else if(key==='sensors')next.sensors=!!value;
 else if(key==='rotation')next.rotation=Math.max(-3600,Math.min(3600,Number(value)||0))*Math.PI/180;
 else if(key==='rotate')next.rotation=((image.rotation||0)+Math.PI/2)%(Math.PI*2);
 else if(key==='fit')return fitFieldImageToField(image,field);
 else return image;
 if(['width','depth','x','z','rotation','rotate'].includes(key))next.projection='surface';
 return normalizeFieldImage(next);
}

export function fieldImageSettingsHTML(field,{expanded=false,status='ready'}={}){
 const image=field.image;
 let html='<section class="fu-settings-section fu-image-section"><h3>'+icon('image',15)+'Изображение трассы</h3>';
 if(!image)return html+action('upload','upload','Загрузить изображение')+'<p class="fu-note">PNG, JPEG или WebP · вид сверху. Задайте реальный размер, чтобы использовать рисунок как трассу.</p></section>';
 const note=status==='loading'?'Подготовка изображения…':status==='error'?'Изображение не загрузилось':image.pixelWidth+' × '+image.pixelHeight+' px';
 html+='<div class="fu-image-summary"><img src="'+escapeHTML(image.dataUrl)+'" alt="Подложка поля" draggable="false"><div><strong title="'+escapeHTML(image.name)+'">'+escapeHTML(image.name)+'</strong><small>'+note+'</small></div><button type="button" class="icon-button" data-fu-action="image-remove" aria-label="Удалить изображение поля" title="Удалить изображение поля">'+icon('trash',15)+'</button></div>';
 html+='<h4 class="fu-image-subheading">'+icon('ruler',13)+'Масштаб · размер на поле</h4><div class="fu-image-dimensions">'+input('width','Ширина изображения, м',image.width,'min="0.05" max="12" step="0.01"')+input('depth','Длина изображения, м',image.depth,'min="0.05" max="12" step="0.01"')+'</div><p class="fu-note">Ширина и длина изменяются отдельно. Потяните ↔ у числа или введите точный размер.</p>';
 html+='<div class="fu-image-actions">'+action('fit','fit','Вписать')+action('rotate','rotate','90°')+action('upload','upload','Заменить')+'</div>';
 html+='<label class="fu-checkbox fu-image-sensing"><input type="checkbox" data-fu-image="sensors" '+(image.sensors?'checked':'')+'>'+icon('sensor',14)+'Датчики видят изображение</label>';
 html+='<button type="button" class="fu-image-more" data-fu-action="image-more" aria-expanded="'+expanded+'">'+icon(expanded?'minus':'plus',13)+(expanded?'Скрыть положение':'Положение и прозрачность')+'</button>';
 if(expanded)html+='<div class="fu-image-dimensions">'+input('x','Смещение X, см',image.x*100,'min="-1200" max="1200" step="1"')+input('z','Смещение Y, см',image.z*100,'min="-1200" max="1200" step="1"')+'</div><div class="fu-image-position">'+input('rotation','Поворот картинки, °',(image.rotation||0)*180/Math.PI,'min="-3600" max="3600" step="1"')+'<span>0, 0 — центр поля</span></div><label class="fu-image-opacity"><span>Непрозрачность</span><input type="range" data-fu-image="opacity" aria-label="Непрозрачность изображения, %" min="0" max="100" step="5" value="'+rounded(image.opacity*100)+'"><output>'+rounded(image.opacity*100)+'%</output></label>';
 return html+'<p class="fu-note">Перемещайте изображение и тяните его углы на поле. Размеры и положение сохраняются вместе с картинкой.</p></section>';
}

/** The upload/preview is the final ordinary catalogue card. All transforms
 * belong to the selected image's compact field inspector. */
export function fieldImageTileHTMLV22(field,{status='ready'}={}){
 const image=field.image;
 if(!image)return '<button type="button" class="fu-card fu-image-card-v23 fu-image-empty-v22" data-fu-action="image-upload" aria-label="Загрузить изображение трассы" title="Загрузить PNG, JPEG или WebP на поле">'+icon('image',30)+'<span class="fu-card-name">Загрузить изображение</span><small>PNG · JPEG · WebP</small></button>';
 const name=escapeHTML(image.name||'Изображение трассы'),size=rounded(image.width)+' × '+rounded(image.depth)+' м',note=status==='loading'?'Подготовка…':status==='error'?'Не загрузилось':size;
 return '<button type="button" class="fu-card fu-image-card-v23 fu-image-preview-v22" data-fu-action="image-select" aria-label="Выбрать изображение трассы" title="'+name+' · потяните изображение или его углы на поле"><img src="'+escapeHTML(image.dataUrl)+'" alt="Изображение трассы" draggable="false"><span class="fu-card-name">'+name+'</span><small>'+note+'</small></button>';
}
