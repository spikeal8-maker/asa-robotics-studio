import {FIELD_LINE_COLORS} from './field-catalog-v9.js';
import {fieldSwatchSelectV19} from './field-inspector-v19.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#252d3d';

/** One small, keyboard-accessible palette for new strokes, existing marks and text. */
export function fieldColorSelect(value,{scope='setting',key='lineColor',label='Цвет',disabled=false}={}){
 const paint=hex(value),choices=[...FIELD_LINE_COLORS];
 if(!choices.some(c=>c.value.toLowerCase()===paint.toLowerCase()))choices.push({value:paint,label:'Из поля'});
 const selected=choices.find(c=>c.value.toLowerCase()===paint.toLowerCase())?.value||paint;
 return fieldSwatchSelectV19(selected,{scope,key,label,disabled,className:'fu-color-select',choices});
}

export function drawingWidthInput(value,{label='Толщина, мм',scope='setting',noScrub=false}={}){
 const width=Math.max(5,Math.min(80,Math.round(Number(value)*1000)||20));
 return '<label class="fu-width-input" title="Толщина линии, миллиметры"><span>'+esc(label)+'</span><input type="number" '+(noScrub?'data-fu-no-scrub ':'')+(scope==='property'?'data-fu-property':'data-fu-setting')+'="lineWidth" aria-label="Толщина линии, мм" min="5" max="80" step="1" value="'+width+'"></label>';
}

export function courseLineMarks(lines=[]){
 return lines.filter(line=>line.text===undefined&&Array.isArray(line.points)&&!['pin-marker','ring-boundary','start-bar','finish-bar'].includes(line.role));
}

export function applyCourseWidth(lines,widthMillimetres){
 const width=Math.max(5,Math.min(80,Number(widthMillimetres)||25))/1000;
 const ids=new Set(courseLineMarks(lines).map(line=>line.id));
 return lines.map(line=>ids.has(line.id)?{...line,width}:line);
}
