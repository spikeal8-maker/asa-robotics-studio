import {inkWorldPointsV19} from './field-surfaces-v19.js';
import {fieldDimensionLimit} from './field-properties-v10.js';
import {normalizeMarkSurfaceV19} from './field-annotations-v11.js';
import {checkpointLabelOffsetV17} from './field-zones-v17.js';
import {FIELD_OBJECT_CATALOG,FIELD_MATERIALS,getFieldVariant,normalizeFieldObject} from './field-catalog-v9.js';
import {resolveFieldAppearance} from './field-palette-v12.js';
import {normalizeFieldImage} from './field-image-v13.js';
import {isDecalSupportV23} from './field-decal-projection-v23.js';

/** Field files contain an authored arena, never a robot, program, account or simulation. */
export const FIELD_DOCUMENT_FORMAT='ASA-Robotics-Field';
export const FIELD_DOCUMENT_VERSION=1;
export const FIELD_LIBRARY_STORAGE_KEY='asa-field-library-v1';
export const FIELD_DOCUMENT_LIMITS=Object.freeze({bytes:2*1024*1024,objects:100,marks:120,pointsPerMark:1500,totalPoints:20000,entries:30});
export const FIELD_VIEW_DEFAULTS=Object.freeze({grid:true,checkpoints:true,checkpointNumbers:true,rays:false,lineSensors:false,trail:true,sound:false,finishEffects:true});
export class FieldDocumentError extends Error{
 constructor(message,code='invalid-field'){super(message);this.name='FieldDocumentError';this.code=code;}
}
const clone=value=>structuredClone(value);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fail=(message,code)=>{throw new FieldDocumentError(message,code);};
const byteLength=text=>new TextEncoder().encode(text).length;
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function record(value,label){if(!plain(value))fail(label+': ожидался объект.');return value;}
function number(value,min,max,label,fallback){
 if(value===undefined&&fallback!==undefined)return fallback;
 if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail(label+': допустимо число от '+min+' до '+max+'.');
 return Object.is(value,-0)?0:value;
}
function bool(value,label,fallback=false){if(value===undefined)return fallback;if(typeof value!=='boolean')fail(label+': ожидалось логическое значение.');return value;}
function text(value,label,max=80,fallback=''){
 if(value===undefined)return fallback;
 if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))fail(label+': некорректный текст.');
 return value.trim();
}
function color(value,label,fallback){if(value===undefined)return fallback;if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))fail(label+': нужен цвет #RRGGBB.');return value.toLowerCase();}
function choice(value,values,label,fallback){if(value===undefined)return fallback;if(!values.includes(value))fail(label+': неизвестное значение.');return value;}
function keys(value,allowed,label){for(const key of Object.keys(value))if(!allowed.has(key))fail(label+': неизвестное свойство «'+key+'».');}
function safeTree(value,{maxNodes=100000}={}){
 let count=0;const seen=new Set();
 const visit=(v,depth)=>{
  if(++count>maxNodes||depth>20)fail('Файл поля слишком сложный.','limit');
  if(v===null||typeof v==='string'||typeof v==='boolean')return;
  if(typeof v==='number'){if(!Number.isFinite(v))fail('Файл содержит бесконечное или неопределённое число.');return;}
  if(typeof v!=='object'||seen.has(v))fail('Файл содержит недопустимое или циклическое значение.');
  seen.add(v);
  if(!Array.isArray(v)&&!plain(v))fail('Файл содержит неподдерживаемый объект.');
  for(const key of Object.keys(v)){if(['__proto__','prototype','constructor'].includes(key))fail('Файл содержит недопустимое свойство.');visit(v[key],depth+1);}
  seen.delete(v);
 };
 visit(value,0);
}
function requireSize(value){if(byteLength(JSON.stringify(value))>FIELD_DOCUMENT_LIMITS.bytes)fail('Размер файла поля превышает 2 МиБ.','limit');}
const FIELD_KEYS=new Set(['image','width','depth','shape','diameter','border','color','surface','tileSize','gridStep','gridAlignment','snapStep','snapDistance','snapEnabled','lineWidth','lineColor','start','checkpointOrder','stopAtFinish','robotEditLocked','preset','seed','presetSeed','ringDiameter','boundaryWidth','boundaryColor','courseSource','courseNote','maze','servoTargetAngle']);
const OBJECT_KEYS=new Set([...FIELD_OBJECT_CATALOG.flatMap(o=>Object.keys(o)),...['variantId','x','y','z','rotation','quaternion','physicsPosition','editLocked','massMode','infillPercent','referenceMass','referenceMaterial','referenceShellMass','lineWidth','shellThickness']]);
function normalizeField(raw,{strict=false}={}){
 record(raw,'Поле');if(strict){keys(raw,FIELD_KEYS,'Поле');if(!own(raw,'width')||!own(raw,'depth')||!own(raw,'start'))fail('В файле отсутствуют размеры или старт поля.');}
 const shape=choice(raw.shape,['rectangle','circle'],'Форма поля','rectangle');
 const width=number(raw.width,shape==='circle'?.5:.6,12,'Ширина поля',2.4),depth=number(raw.depth,shape==='circle'?.5:.6,12,'Длина поля',2.4);
 const diameter=number(raw.diameter,.5,12,'Диаметр поля',width);
 if(shape==='circle'&&(Math.abs(width-diameter)>1e-8||Math.abs(depth-diameter)>1e-8))fail('Для круглого поля ширина и длина должны совпадать с диаметром.');
 const start=raw.start===undefined?{x:0,z:0,yaw:0}:record(raw.start,'Старт');if(strict)keys(start,new Set(['x','z','yaw','y','pitch','roll']),'Старт');
 const out={width,depth,shape,diameter,border:bool(raw.border,'Бортики',true),color:color(raw.color,'Поверхность','#f1f0e9'),surface:choice(raw.surface,['white','light','dark'],'Поверхность','white'),tileSize:number(raw.tileSize,.1,1,'Размер плитки',.3),gridStep:number(raw.gridStep,.05,1,'Шаг сетки',.3),snapStep:choice(raw.snapStep,[.005,.01,.05,.1,.3],'Шаг привязки',.01),snapDistance:number(raw.snapDistance,.001,.1,'Радиус прилипания',.015),snapEnabled:bool(raw.snapEnabled,'Мягкая привязка',true),lineWidth:number(raw.lineWidth,.001,.08,'Толщина линии',.02),lineColor:color(raw.lineColor,'Цвет линии','#252d3d'),start:{x:number(start.x,-width/2,width/2,'Старт X',0),z:number(start.z,-depth/2,depth/2,'Старт Y',0),yaw:number(start.yaw,-Math.PI*8,Math.PI*8,'Направление старта',0)},checkpointOrder:bool(raw.checkpointOrder,'Порядок зон',true),stopAtFinish:false,robotEditLocked:bool(raw.robotEditLocked,'Замок робота',false),preset:text(raw.preset,'Заготовка',80,'custom')};
 if(raw.gridAlignment!==undefined)out.gridAlignment=choice(raw.gridAlignment,['edge'],'Выравнивание сетки','edge');
 for(const [key,min,max,label] of [['y',0,5,'Высота старта'],['pitch',-Math.PI,Math.PI,'Наклон старта'],['roll',-Math.PI,Math.PI,'Крен старта']])if(start[key]!==undefined)out.start[key]=number(start[key],min,max,label);
 if(raw.image!==undefined&&raw.image!==null){try{out.image=normalizeFieldImage(raw.image);}catch(error){fail(error.message||'Повреждено изображение поля.','image');}}
 for(const k of ['seed','presetSeed'])if(raw[k]!==undefined)out[k]=number(raw[k],0,0xffffffff,k);
 if(raw.ringDiameter!==undefined)out.ringDiameter=number(raw.ringDiameter,.1,12,'Диаметр ринга');
 if(raw.boundaryWidth!==undefined)out.boundaryWidth=number(raw.boundaryWidth,.001,.08,'Ширина границы');
 if(raw.boundaryColor!==undefined)out.boundaryColor=color(raw.boundaryColor,'Цвет границы');
 if(raw.servoTargetAngle!==undefined)out.servoTargetAngle=number(raw.servoTargetAngle,0,180,'Угол толкателя');
 if(raw.courseNote!==undefined)out.courseNote=text(raw.courseNote,'Описание трассы',500);
 if(raw.courseSource!==undefined){out.courseSource=text(raw.courseSource,'Источник трассы',500);if(!/^https:\/\/[^\s<>"']+$/.test(out.courseSource))fail('Источник трассы должен быть ссылкой HTTPS.');}
 if(raw.maze!==undefined){
  const m=record(raw.maze,'Лабиринт');keys(m,new Set(['cols','rows','cell','passages','path','entry','exit']),'Лабиринт');
  const cols=number(m.cols,1,20,'Столбцы лабиринта'),rows=number(m.rows,1,20,'Строки лабиринта');if(!Number.isInteger(cols)||!Number.isInteger(rows))fail('Размеры сетки лабиринта должны быть целыми.');
  const count=cols*rows,index=(v,label)=>{number(v,0,count-1,label);if(!Number.isInteger(v))fail(label+': нужен целый индекс.');return v;};
  if(!Array.isArray(m.passages)||m.passages.length>800||!Array.isArray(m.path)||m.path.length>400)fail('Некорректные проходы лабиринта.');
  out.maze={cols,rows,cell:number(m.cell,.1,1,'Ячейка лабиринта'),passages:m.passages.map(p=>{if(!Array.isArray(p)||p.length!==2)fail('Некорректный проход лабиринта.');return p.map(v=>index(v,'Проход'));}),path:m.path.map(v=>index(v,'Маршрут')),entry:index(m.entry,'Вход'),exit:index(m.exit,'Выход')};
 }
 return out;
}
function objectRecord(raw,id,field,strict){
 record(raw,'Предмет');if(strict)keys(raw,OBJECT_KEYS,'Предмет');if(!strict&&!raw.variantId&&raw.type==='track-t')raw={...raw,type:'track-tjunction'};
 const spec=getFieldVariant(raw.variantId||raw.type);if(!spec||raw.variantId!==undefined&&spec.id!==raw.variantId)fail('Неизвестный предмет: '+String(raw.variantId||raw.type||'без типа')+'.','unknown-object');
 if(raw.type!==undefined&&raw.type!==spec.type)fail('Тип предмета не соответствует его модели.');
 for(const k of ['width','depth','height','radius'])if(raw[k]!==undefined)number(raw[k],k==='height'?.001:.005,fieldDimensionLimit(spec,k),'Размер предмета '+k);
 for(const k of ['x','z'])number(raw[k],-12,12,'Положение предмета '+k,0);
 number(raw.y,-5,12,'Высота размещения',0);number(raw.rotation,-Math.PI*8,Math.PI*8,'Поворот',0);
 for(const k of ['mass','referenceMass','referenceShellMass'])if(raw[k]!==undefined)number(raw[k],spec.type==='zone'||spec.type.startsWith('track-')?0:.0001,250000,'Масса');
 if(raw.shellThickness!==undefined)number(raw.shellThickness,.0005,.03,'Толщина стенки');
 number(raw.infillPercent,0,100,'Заполнение',20);choice(raw.massMode,['auto','manual'],'Расчёт массы','auto');
 for(const k of ['locked','editLocked','inverted','filled','inkEnabled'])if(raw[k]!==undefined)bool(raw[k],k);
 for(const k of ['material','referenceMaterial'])if(raw[k]!==undefined)choice(raw[k],Object.keys(FIELD_MATERIALS),'Материал');
 for(const k of ['color','lineColor'])if(raw[k]!==undefined)color(raw[k],'Цвет');
 if(raw.lineWidth!==undefined)number(raw.lineWidth,.001,.08,'Ширина разметки');
 if(raw.label!==undefined)text(raw.label,'Название предмета');
 if(raw.suctionSurface!==undefined)choice(raw.suctionSurface,['sealed-top','porous'],'Поверхность для присоски');
 if(raw.zoneType!==undefined)choice(raw.zoneType,['start','checkpoint','finish'],'Вид зоны');
 if(raw.direction!==null&&raw.direction!==undefined)number(raw.direction,-Math.PI*8,Math.PI*8,'Направление зоны');
 if(raw.directionTolerance!==undefined)number(raw.directionTolerance,5,180,'Допуск направления');
 if(raw.sequence!==undefined){number(raw.sequence,1,99,'Номер зоны');if(!Number.isInteger(raw.sequence))fail('Номер зоны должен быть целым.');}
 const source={...raw,massMode:raw.massMode||'auto'};
 if(raw.quaternion!==undefined||raw.physicsPosition!==undefined){
  if(!Array.isArray(raw.quaternion)||raw.quaternion.length!==4||!raw.quaternion.every(Number.isFinite)||!Number.isFinite(Math.hypot(...raw.quaternion))||Math.hypot(...raw.quaternion)<1e-6)fail('Некорректный пространственный поворот предмета.');
  if(!Array.isArray(raw.physicsPosition)||raw.physicsPosition.length!==3||!raw.physicsPosition.every(Number.isFinite))fail('У повёрнутого предмета отсутствует положение центра.');
  for(const value of raw.physicsPosition)number(value,-12,12,'Положение центра предмета');
  if(Math.abs(raw.physicsPosition[0]-(raw.x||0))>1e-6||Math.abs(raw.physicsPosition[2]-(raw.z||0))>1e-6)fail('Положение центра предмета не соответствует X/Z.');
 }
 const out=normalizeFieldObject(source,id,field);
 if(spec.type==='zone'||spec.type.startsWith('track-')){if(raw.mass===0)out.mass=0;if(raw.referenceMass===0)out.referenceMass=0;}
 // An authored elevated/rotated object retains its exact pose. Speeds and contacts do not.
 out.y=source.quaternion?out.y:number(raw.y,-5,12,'Высота размещения',0);
 if(raw.lineWidth!==undefined)out.lineWidth=raw.lineWidth;
 if(raw.referenceShellMass!==undefined)out.referenceShellMass=raw.referenceShellMass;
 if(out.quaternion){const q=out.quaternion;if(q[3]<0)out.quaternion=q.map(v=>-v);}
 return Object.fromEntries(Object.entries(out).filter(([,value])=>value!==undefined));
}
function markRecord(raw,id,field,strict){
 record(raw,'Разметка');if(strict)keys(raw,new Set(['id','text','x','z','fontSize','color','rotation','points','width','closed','role','editLocked','surface']),'Разметка');
 const out={id,color:color(raw.color,'Цвет разметки','#252d3d')};
 if(raw.surface!==undefined){
  const surface=record(raw.surface,'Привязка разметки');
  if(strict)keys(surface,new Set(surface.kind==='ground'?['kind']:['kind','objectId','anchor']),'Привязка разметки');
  if(surface.anchor!==undefined&&strict)keys(record(surface.anchor,'Исходное положение разметки'),new Set(['x','z','rotation']),'Исходное положение разметки');
  try{out.surface=normalizeMarkSurfaceV19(surface);}catch(error){fail(error.message);}
 }
 if(raw.text!==undefined){
  if(raw.points!==undefined)fail('Разметка не может быть одновременно надписью и линией.');
  out.text=text(raw.text,'Надпись');if(!out.text)fail('Пустая надпись.');
  out.x=number(raw.x,-field.width/2,field.width/2,'Надпись X',0);out.z=number(raw.z,-field.depth/2,field.depth/2,'Надпись Z',0);out.fontSize=number(raw.fontSize,.02,.3,'Размер надписи',.08);out.rotation=number(raw.rotation,-Math.PI*8,Math.PI*8,'Поворот надписи',0);
 }else{
  if(!Array.isArray(raw.points)||raw.points.length<2||raw.points.length>FIELD_DOCUMENT_LIMITS.pointsPerMark)fail('Линия должна содержать от 2 до 1500 точек.','limit');
  const hx=out.surface?.kind==='object'?12:field.width/2,hz=out.surface?.kind==='object'?12:field.depth/2;
  out.points=raw.points.map(p=>{if(!Array.isArray(p)||p.length!==2)fail('Повреждена точка линии.');return[number(p[0],-hx,hx,'Точка X'),number(p[1],-hz,hz,'Точка Z')];});
  out.width=number(raw.width,.001,.08,'Толщина разметки',.02);if(raw.closed!==undefined)out.closed=bool(raw.closed,'Замкнутая линия');
 }
 if(raw.role!==undefined)out.role=text(raw.role,'Назначение разметки',40);
 if(raw.editLocked!==undefined)out.editLocked=bool(raw.editLocked,'Замок разметки');
 return out;
}
function normalizeDocument(source,{name,objects,strict=false}={}){
 record(source,'Документ');if(strict){keys(source,new Set(['format','version','name','field','objects','lines','view']),'Документ');if(source.format!==FIELD_DOCUMENT_FORMAT||source.version!==FIELD_DOCUMENT_VERSION)fail('Это не поддерживаемый файл поля ASA Robotics Studio.','format');if(!own(source,'name')||!own(source,'field')||!own(source,'objects')||!own(source,'lines'))fail('Файл поля неполный.');if(!text(source.name,'Название поля',80))fail('У поля отсутствует название.');}
 const field=normalizeField(source.field,{strict}),rawObjects=objects??source.objects??[],rawLines=source.lines??[];
 if(!Array.isArray(rawObjects)||rawObjects.length>FIELD_DOCUMENT_LIMITS.objects)fail('В поле допускается не более 100 предметов.','limit');
 if(!Array.isArray(rawLines)||rawLines.length>FIELD_DOCUMENT_LIMITS.marks)fail('В поле допускается не более 120 штрихов и надписей.','limit');
 let totalPoints=0;const ids=new Set(),id=(raw,prefix,index)=>{
  const given=raw?.id;if(given!==undefined&&(typeof given!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(given)))fail('Некорректный идентификатор '+prefix+'.');
  let value=given||prefix+'-'+(index+1);if(given&&ids.has(value))fail('В файле повторяются идентификаторы.');while(ids.has(value))value+='-';ids.add(value);return value;
 };
 const document={format:FIELD_DOCUMENT_FORMAT,version:FIELD_DOCUMENT_VERSION,name:text(name??source.name,'Название поля',80,'Моё поле')||'Моё поле',field,objects:rawObjects.map((o,i)=>objectRecord(o,id(o,'object',i),field,strict)),lines:rawLines.map((l,i)=>{totalPoints+=l?.points?.length||0;if(totalPoints>FIELD_DOCUMENT_LIMITS.totalPoints)fail('В поле допускается не более 20 000 точек разметки.','limit');return markRecord(l,id(l,'mark',i),field,strict);}),view:{}};
 const view=source.view===undefined?{}:record(source.view,'Настройки вида');if(strict)keys(view,new Set(Object.keys(FIELD_VIEW_DEFAULTS)),'Настройки вида');
 for(const [key,fallback] of Object.entries(FIELD_VIEW_DEFAULTS))document.view[key]=bool(view[key],key,fallback);
 for(const line of document.lines)if(line.surface?.kind==='object'&&!document.objects.some(object=>object.id===line.surface.objectId))fail('Разметка ссылается на отсутствующий предмет.');
 requireSize(document);return document;
}
/** Pass baselineObjects to save the authored layout while a simulation is running. */
export function createFieldDocument(source,options={}){return normalizeDocument(source,options);}
/** Rejects partial/corrupt imports as a whole; no bad object or line is silently dropped. */
export function parseFieldDocument(input){
 let value=input;
 if(typeof input==='string'){
  if(byteLength(input)>FIELD_DOCUMENT_LIMITS.bytes)fail('Размер файла поля превышает 2 МиБ.','limit');
  try{value=JSON.parse(input);}catch{fail('Не удалось прочитать JSON поля.','json');}
 }
 safeTree(value);requireSize(value);return normalizeDocument(value,{strict:true});
}
function canonical(value){if(Array.isArray(value))return'['+value.map(canonical).join(',')+']';if(plain(value))return'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value);}
/** Metadata/names are not edits. The caller supplies baseline objects, not simulated ones. */
export function fieldDocumentFingerprint(source){const d=createFieldDocument(source);return canonical({field:d.field,objects:d.objects,lines:d.lines,view:d.view});}
export function fieldDocumentFilename(source){const name=text(source?.name,'Название поля',80,'Поле').replace(/[<>:"/\\|?*]/g,'-').replace(/\s+/g,' ').trim()||'Поле';return name+'.asa-field.json';}

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const fixed=n=>Number(n.toFixed(3));
/** Actual authored plan view. The entire field is contained, including narrow/large boards. */
export function fieldDocumentPreviewSVG(source,{label}={}){
 const d=createFieldDocument(source),f=d.field,scale=Math.min(148/f.width,88/f.depth),x=v=>fixed(80+v*scale),z=v=>fixed(50+v*scale),title=label||d.name;
 const rect=(cx,cz,w,depth,fill,stroke='#7b8b9c',rotation=0,extra='')=>'<rect x="'+fixed(x(cx)-w*scale/2)+'" y="'+fixed(z(cz)-depth*scale/2)+'" width="'+fixed(Math.max(.25,w*scale))+'" height="'+fixed(Math.max(.25,depth*scale))+'" fill="'+esc(fill)+'" stroke="'+esc(stroke)+'" stroke-width=".55" transform="rotate('+fixed(-rotation*180/Math.PI)+' '+x(cx)+' '+z(cz)+')" '+extra+'/>';
 let body=f.shape==='circle'?'<circle cx="80" cy="50" r="'+fixed(f.diameter*scale/2)+'" fill="'+esc(f.color)+'" stroke="#bbc8d6" stroke-width=".8"/>':rect(0,0,f.width,f.depth,f.color,'#bbc8d6');
 let imageMarkup='';
 if(f.image){
  const img=f.image,clip=f.shape==='circle'?'<circle cx="80" cy="50" r="'+fixed(f.diameter*scale/2)+'"/>':'<rect x="'+x(-f.width/2)+'" y="'+z(-f.depth/2)+'" width="'+fixed(f.width*scale)+'" height="'+fixed(f.depth*scale)+'"/>';
  // Each preview owns its SVG viewport; local clipping keeps a displaced skin on the field.
  const clipId='fi-'+Math.abs(Array.from(clip).reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))|0,0)).toString(36);
  body+='<defs><clipPath id="'+clipId+'">'+clip+'</clipPath></defs>';imageMarkup='<g clip-path="url(#'+clipId+')"><image x="'+x(img.x-img.width/2)+'" y="'+z(img.z-img.depth/2)+'" width="'+fixed(img.width*scale)+'" height="'+fixed(img.depth*scale)+'" href="'+esc(img.dataUrl)+'" opacity="'+img.opacity+'" preserveAspectRatio="none" transform="rotate('+fixed(-img.rotation*180/Math.PI)+' '+x(img.x)+' '+z(img.z)+')"/></g>';body+=imageMarkup;
 }
 if(d.view.grid){const step=f.gridStep||.3;for(let gx=f.gridAlignment==='edge'?-f.width/2+step:(Math.ceil(-f.width/2/step-.5)+.5)*step;gx<f.width/2-1e-7;gx+=step){if(f.shape==='circle'){const half=Math.sqrt(Math.max(0,(f.diameter/2)**2-gx**2));body+='<path d="M'+x(gx)+' '+z(-half)+'V'+z(half)+'" stroke="#8f9ca9" stroke-opacity=".17" stroke-width=".35"/>';}else body+='<path d="M'+x(gx)+' '+z(-f.depth/2)+'V'+z(f.depth/2)+'" stroke="#8f9ca9" stroke-opacity=".17" stroke-width=".35"/>';}
  for(let gz=f.gridAlignment==='edge'?-f.depth/2+step:(Math.ceil(-f.depth/2/step-.5)+.5)*step;gz<f.depth/2-1e-7;gz+=step){const half=f.shape==='circle'?Math.sqrt(Math.max(0,(f.diameter/2)**2-gz**2)):f.width/2;body+='<path d="M'+x(-half)+' '+z(gz)+'H'+x(half)+'" stroke="#8f9ca9" stroke-opacity=".17" stroke-width=".35"/>';}}
 const zoneLabels=[],zoneOutlines=[];
 if(d.view.checkpoints!==false)for(const o of d.objects.filter(o=>o.type==='zone')){
  const terminal=o.zoneType==='start'||o.zoneType==='finish';
  zoneOutlines.push(terminal?rect(o.x,o.z,o.width,o.depth,'none',o.color,o.rotation||0,'rx="'+fixed(Math.min(o.width,o.depth)*.22*scale)+'"'):('<ellipse cx="'+x(o.x)+'" cy="'+z(o.z)+'" rx="'+fixed(o.width*scale/2)+'" ry="'+fixed(o.depth*scale/2)+'" fill="none" stroke="'+esc(o.color)+'" stroke-width=".6"/>'));
  if(d.view.checkpointNumbers===false)continue;
  const offset=checkpointLabelOffsetV17(o,d.lines),angle=o.rotation||0,lx=o.x+Math.cos(angle)*offset.x+Math.sin(angle)*offset.z,lz=o.z-Math.sin(angle)*offset.x+Math.cos(angle)*offset.z,glyph=o.zoneType==='start'?'СТАРТ':o.zoneType==='finish'?'ФИНИШ':o.sequence;
  zoneLabels.push('<text x="'+x(lx)+'" y="'+z(lz)+'" dominant-baseline="middle" text-anchor="middle" fill="'+esc(o.color)+'" font-family="Arial,sans-serif" font-size="'+(terminal?'2.8':'3.2')+'" font-weight="600">'+esc(glyph)+'</text>');
 }
 const markSVG=mark=>{
  if(mark.text!==undefined)return '<text x="'+x(mark.x)+'" y="'+z(mark.z)+'" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="'+fixed(Math.max(1.5,mark.fontSize*scale))+'" fill="'+esc(mark.color)+'" transform="rotate('+fixed(-mark.rotation*180/Math.PI)+' '+x(mark.x)+' '+z(mark.z)+')">'+esc(mark.text)+'</text>';
  const points=inkWorldPointsV19(mark,d.objects);
  return '<polyline data-mark-id="'+esc(mark.id)+'" points="'+points.map(p=>x(p[0])+','+z(p[1])).join(' ')+'" fill="none" stroke="'+esc(mark.color)+'" stroke-width="'+fixed(Math.max(.45,mark.width*scale))+'" stroke-linecap="round" stroke-linejoin="round"/>';
 };
 for(const mark of d.lines)if(mark.surface?.kind!=='object')body+=markSVG(mark);
 for(const o of d.objects.filter(o=>o.type!=='zone').sort((a,b)=>a.y-b.y)){
  const paint=resolveFieldAppearance(o).color;let w=o.width||o.radius*2,depth=o.depth||o.radius*2;
  if(o.quaternion&&o.type!=='ball'){
   const [qx,qy,qz,qw]=o.quaternion,h=o.height||0,r00=1-2*(qy*qy+qz*qz),r01=2*(qx*qy-qz*qw),r02=2*(qx*qz+qy*qw),r20=2*(qx*qz-qy*qw),r21=2*(qy*qz+qx*qw),r22=1-2*(qx*qx+qy*qy);w=Math.abs(r00)*w+Math.abs(r01)*h+Math.abs(r02)*depth;depth=Math.abs(r20)*(o.width||o.radius*2)+Math.abs(r21)*h+Math.abs(r22)*(o.depth||o.radius*2);
  }
  if(o.radius&&!o.quaternion||o.type==='ball'){body+='<circle cx="'+x(o.x)+'" cy="'+z(o.z)+'" r="'+fixed(Math.max(.8,o.radius*scale))+'" fill="'+esc(paint)+'" stroke="#586b7c" stroke-width=".5"/>';if(o.type==='can')body+='<ellipse cx="'+x(o.x)+'" cy="'+z(o.z)+'" rx="'+fixed(Math.max(.5,o.radius*scale*.6))+'" ry="'+fixed(Math.max(.25,o.radius*scale*.25))+'" fill="#eef2f3"/>';continue;}
  const rotation=o.quaternion?0:o.rotation||0;
  if(o.type.startsWith('track-')){const p=tilePreviewPath(o.type,w,depth,scale);body+='<g data-decal-id="'+esc(o.id)+'" transform="translate('+x(o.x)+' '+z(o.z)+') rotate('+fixed(-rotation*180/Math.PI)+')"><path d="'+p+'" fill="none" stroke="'+esc(o.inverted?'#ffffff':o.lineColor||'#252d3d')+'" stroke-width="'+fixed(Math.max(.65,(o.lineWidth||.02)*scale))+'"/></g>';continue;}
  body+=rect(o.x,o.z,w,depth,paint,'#687d90',rotation);
  if(o.type==='ramp'||o.type==='hill')body+='<g transform="translate('+x(o.x)+' '+z(o.z)+') rotate('+fixed(-rotation*180/Math.PI)+')"><path d="M0 '+fixed(depth*scale*.34)+'V'+fixed(-depth*scale*.34)+'m-2 2 2-2 2 2" fill="none" stroke="#506b83" stroke-width=".8"/></g>';
  if(o.type==='arch')body+='<path d="M'+x(o.x-w*.32)+' '+z(o.z-depth*.38)+'H'+x(o.x+w*.32)+'M'+x(o.x-w*.32)+' '+z(o.z+depth*.38)+'H'+x(o.x+w*.32)+'" stroke="#fff" stroke-width=".7" stroke-dasharray="1.5 1.5" transform="rotate('+fixed(-rotation*180/Math.PI)+' '+x(o.x)+' '+z(o.z)+')"/>';
  if(f.image?.projection==='surface'&&isDecalSupportV23(o)){const clipId='image-surface-'+d.objects.indexOf(o);body+='<defs><clipPath id="'+clipId+'">'+rect(o.x,o.z,w,depth,'#fff','none',rotation)+'</clipPath></defs><g clip-path="url(#'+clipId+')">'+imageMarkup+'</g>';}
  const attached=d.lines.filter(mark=>mark.surface?.kind==='object'&&mark.surface.objectId===o.id);
  if(attached.length){
   const signature=[o.id,o.x,o.z,w,depth,rotation,f.width,f.depth].join(':'),clipId='ink-'+Math.abs(Array.from(signature).reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))|0,0)).toString(36);
   body+='<defs><clipPath id="'+clipId+'">'+rect(o.x,o.z,w,depth,'#fff','none',rotation)+'</clipPath></defs><g data-surface-id="'+esc(o.id)+'" clip-path="url(#'+clipId+')">'+attached.map(markSVG).join('')+'</g>';
  }
 }
 body+=zoneOutlines.join('')+zoneLabels.join('');
 body+='<g transform="translate('+x(f.start.x)+' '+z(f.start.z)+') rotate('+fixed(-f.start.yaw*180/Math.PI)+')"><rect x="-3.1" y="-3.9" width="6.2" height="7.8" rx="1.5" fill="#5265d7" stroke="#fff" stroke-width=".65"/><path d="M-1.7-.5L0-2.5 1.7-.5" fill="none" stroke="#fff" stroke-width="1"/></g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" role="img" aria-label="'+esc(title)+'"><title>'+esc(title)+'</title>'+body+'</svg>';
}
function tilePreviewPath(type,w,d,scale){const a=fixed(w*scale/2),b=fixed(d*scale/2);if(type==='track-curve')return'M0 '+b+'Q0 0 '+a+' 0';if(type==='track-cross')return'M0 '+b+'V-'+b+'M-'+a+' 0H'+a;if(type==='track-tjunction')return'M0 '+b+'V0M-'+a+' 0H'+a;if(type==='track-diagonal')return'M-'+a+' '+b+'L'+a+' -'+b;if(type==='track-edge-corner')return'M0 '+b+'Q0 0 '+a+' -'+b;return'M0 '+b+'V-'+b;}

/** Synchronous local-browser storage. Every failure is returned without overwriting old data. */
export function createFieldLibrary(storage,{key=FIELD_LIBRARY_STORAGE_KEY,maxEntries=FIELD_DOCUMENT_LIMITS.entries,now=()=>new Date().toISOString(),idFactory}={}){
 const error=e=>({ok:false,error:{code:e?.code||(/quota/i.test(e?.name||'')?'storage-full':'storage'),message:e instanceof FieldDocumentError?e.message:/quota/i.test(e?.name||'')?'Недостаточно места в браузере. Экспортируйте поле в файл.':'Не удалось обратиться к сохранённым полям браузера.'}});
 const read=()=>{
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function')fail('Браузер не разрешает сохранять поля. Используйте экспорт в файл.','storage');
  const raw=storage.getItem(key);if(raw===null||raw===undefined)return[];
  if(byteLength(raw)>6*1024*1024)fail('Хранилище полей повреждено или превышает допустимый размер.','storage-corrupt');
  let data;try{data=JSON.parse(raw);}catch{fail('Не удалось прочитать сохранённые поля. Существующие данные сохранены.','storage-corrupt');}
  safeTree(data,{maxNodes:2000000});record(data,'Библиотека');if(data.version!==1||!Array.isArray(data.entries)||data.entries.length>maxEntries)fail('Неизвестный формат хранилища полей.','storage-corrupt');
  const ids=new Set();return data.entries.map(entry=>{record(entry,'Сохранённое поле');const id=text(entry.id,'Идентификатор поля',100);if(!id||ids.has(id))fail('Повреждён идентификатор сохранённого поля.','storage-corrupt');ids.add(id);const document=parseFieldDocument(entry.document),name=text(entry.name,'Название поля',80);if(!name||document.name!==name)fail('Повреждено название сохранённого поля.','storage-corrupt');const updatedAt=text(entry.updatedAt,'Дата поля',40);if(!updatedAt||!Number.isFinite(Date.parse(updatedAt)))fail('Повреждена дата сохранения поля.','storage-corrupt');return{id,name,document,updatedAt};});
 };
 const write=entries=>{const raw=JSON.stringify({version:1,entries});if(byteLength(raw)>5*1024*1024)fail('Хранилище полей заполнено. Экспортируйте часть полей в файлы.','storage-full');storage.setItem(key,raw);};
 const run=fn=>{try{return fn();}catch(e){return error(e);}};
 const uniqueName=(entries,base)=>{let name=base.slice(0,80),i=2;while(entries.some(e=>e.name===name)){const suffix=' ('+i+++')';name=base.slice(0,80-suffix.length)+suffix;}return name;};
 const saveInto=(entries,document,id)=>{
  const index=id===undefined?-1:entries.findIndex(e=>e.id===id);if(id!==undefined&&index<0)fail('Сохранённое поле не найдено.','not-found');if(index<0&&entries.length>=maxEntries)fail('Можно сохранить не более '+maxEntries+' полей. Экспортируйте или удалите ненужные.','limit');
  const updatedAt=now();if(typeof updatedAt!=='string'||!Number.isFinite(Date.parse(updatedAt)))fail('Не удалось определить время сохранения.','storage');
  let entryId=id;if(index<0){entryId=idFactory?idFactory():'field-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9);if(typeof entryId!=='string'||!entryId||entryId.length>100||entries.some(e=>e.id===entryId))fail('Не удалось создать идентификатор поля.','storage');}
  const entry={id:entryId,name:document.name,document,updatedAt};if(index<0)entries.unshift(entry);else entries[index]=entry;write(entries);return{ok:true,entry:clone(entry),entries:clone(entries)};
 };
 return{
  list:()=>run(()=>({ok:true,entries:clone(read())})),
  get:id=>run(()=>{const entry=read().find(e=>e.id===id);if(!entry)fail('Сохранённое поле не найдено.','not-found');return{ok:true,entry:clone(entry)};}),
  save:(document,{id}={})=>run(()=>saveInto(read(),parseFieldDocument(document),id)),
  duplicate:(id,{name}={})=>run(()=>{const entries=read(),original=entries.find(e=>e.id===id);if(!original)fail('Сохранённое поле не найдено.','not-found');const document=clone(original.document);document.name=name===undefined?uniqueName(entries,original.name+' · копия'):text(name,'Название поля',80);if(!document.name)fail('Укажите название поля.');return saveInto(entries,parseFieldDocument(document));}),
  remove:id=>run(()=>{const entries=read(),index=entries.findIndex(e=>e.id===id);if(index<0)fail('Сохранённое поле не найдено.','not-found');const [entry]=entries.splice(index,1);write(entries);return{ok:true,entry:clone(entry),entries:clone(entries)};})
 };
}
