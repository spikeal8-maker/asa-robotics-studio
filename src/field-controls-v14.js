import {FIELD_LINE_COLORS} from './field-catalog-v9.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#252d3d';

/** One small, keyboard-accessible palette for new strokes, existing marks and text. */
export function fieldColorSelect(value,{scope='setting',key='lineColor',label='Цвет',disabled=false}={}){
 const paint=hex(value),choices=[...FIELD_LINE_COLORS];
 if(!choices.some(c=>c.value.toLowerCase()===paint.toLowerCase()))choices.push({value:paint,label:'Из поля'});
 const attribute=scope==='property'?'data-fu-property':'data-fu-setting';
 return '<label class="fu-color-select"><span>'+esc(label)+'</span><span class="fu-color-input" style="--selected-ink:'+paint+'"><i aria-hidden="true"></i><select '+attribute+'="'+esc(key)+'" aria-label="'+esc(label)+'"'+(disabled?' disabled':'')+'>'+choices.map(c=>'<option value="'+c.value+'"'+(c.value.toLowerCase()===paint.toLowerCase()?' selected':'')+'>'+esc(c.label)+'</option>').join('')+'</select></span></label>';
}

export function drawingWidthInput(value,{label='Толщина, мм',scope='setting'}={}){
 const width=Math.max(5,Math.min(80,Math.round(Number(value)*1000)||20));
 return '<label class="fu-width-input"><span>'+esc(label)+'</span><input type="number" '+(scope==='property'?'data-fu-property':'data-fu-setting')+'="lineWidth" aria-label="Толщина линии, мм" min="5" max="80" step="1" value="'+width+'"></label>';
}

export function courseLineMarks(lines=[]){
 return lines.filter(line=>line.text===undefined&&Array.isArray(line.points)&&!['pin-marker','ring-boundary','start-bar','finish-bar'].includes(line.role));
}

export function applyCourseWidth(lines,widthMillimetres){
 const width=Math.max(5,Math.min(80,Number(widthMillimetres)||25))/1000;
 const ids=new Set(courseLineMarks(lines).map(line=>line.id));
 return lines.map(line=>ids.has(line.id)?{...line,width}:line);
}
