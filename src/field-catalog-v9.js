import {FIELD_MATERIAL_PROFILES,estimateFieldMass} from './field-properties-v10.js';
/** All dimensions are metres and masses kilograms. Estimated values are marked. */
const ball=(id,label,diameter,mass,color,material,extra={})=>({id,type:'ball',category:'balls',label,radius:diameter/2,mass,color,material,locked:false,...extra});
const can=(id,label,height,diameter,volume,filled)=>({id,type:'can',category:'props',label,height,radius:diameter/2,volume,filled,mass:(volume===330?.013:.017)+(filled?volume/1000:0),color:filled?'#e5a34d':'#98a9bc',material:'aluminium',locked:false,massEstimated:true,sourceUrl:'https://www.webpackaging.com/en/portals/ballcorporation/assets/'+(volume===330?'11059496/330ml-standard/':'11059503/500ml-standard/'),note:'Габариты по каталогу Ball. Масса оболочки приближённая; заполнение рассчитано как вода. Можно задать измеренную массу.'});
const tile=(kind,label,inverted=false)=>({id:'tile-'+kind+(inverted?'-inverse':''),type:'track-'+kind,category:'tracks',label:label+(inverted?' · белая':' · чёрная'),width:.3,depth:.3,height:.001,locked:true,inverted,color:inverted?'#27323d':'#fafaf6',lineColor:inverted?'#ffffff':'#252d3d',material:'paper',mass:.025});
export const FIELD_OBJECT_CATALOG=[
 {id:'wall-board',type:'wall',category:'structures',label:'Стенка · доска',width:.30,depth:.018,height:.12,mass:.40,color:'#d5dbe4',material:'wood',locked:true,massEstimated:true,note:'Закреплённая доска или фанера. Размеры и массу можно изменить.'},
 ball('ball-pool-50','Мяч для бассейна · 50 мм',.05,.006,'#f48d7c','plastic',{massEstimated:true,note:'Размерный учебный образец полого мяча; массу уточните взвешиванием.'}),
 ball('ball-pool-70','Мяч для бассейна · 70 мм',.07,.009,'#69aeda','plastic',{massEstimated:true,note:'Размерный учебный образец полого мяча; массу уточните взвешиванием.'}),
 ball('ball-table-tennis','Настольный теннис · 40 мм',.04,.0027,'#f7f5e9','plastic',{sourceUrl:'https://www.megaspin.net/rules/pdf/2026/ittf-rules-2.pdf',note:'Диаметр 40 мм, масса 2,7 г по правилам ITTF. Материал — пластик.'}),
 ball('ball-tennis','Теннисный мяч · 67 мм',.067,.058,'#c6d64b','felt',{sourceUrl:'https://www.itftennis.com/media/14859/2026-itf-ball-approval-procedures.pdf',note:'Номинальный пример внутри диапазона ITF: диаметр 65,4–68,6 мм, масса 56–59,4 г.'}),
 {id:'block-wood',type:'block',category:'props',label:'Деревянный брусок',width:.12,depth:.06,height:.12,mass:.5184,color:'#c8a981',material:'wood',locked:false,massEstimated:true},
 can('can-330-empty','Банка 330 мл · пустая',.1152,.0663,330,false),
 can('can-330-full','Банка 330 мл · полная',.1152,.0663,330,true),
 can('can-500-empty','Банка 500 мл · пустая',.168,.0662,500,false),
 can('can-500-full','Банка 500 мл · полная',.168,.0662,500,true),
 {id:'ramp-30',type:'ramp',category:'structures',label:'Заезд / съезд · 30 см',width:.3,depth:.3,height:.03,mass:.4,color:'#b3c5e2',material:'wood',locked:false},
 {id:'platform-30',type:'platform',category:'structures',label:'Подиум · 30 × 30 см',width:.3,depth:.3,height:.03,mass:.5,color:'#b3c5e2',material:'wood',locked:false},
 {id:'pedestal-10',type:'platform',category:'structures',label:'Подставка · 10 × 10 см',width:.1,depth:.1,height:.06,mass:.18,color:'#c7b8a2',material:'wood',locked:false},
 {id:'hill-30',type:'hill',category:'structures',label:'Подъём и спуск · 30 см',width:.3,depth:.3,height:.02,mass:.4,color:'#b3c5e2',material:'wood',locked:false},
 {id:'arch-garage',type:'arch',category:'structures',label:'Арка · въезд в гараж',width:.3,depth:.12,height:.20,mass:.5,color:'#bdcad5',material:'wood',locked:false,note:'Проезд между опорами. Гараж можно собрать из арки, двух стенок и поднятого подиума.'},
 {id:'brick-solid',type:'brick',category:'props',label:'Керамический кирпич',width:.25,depth:.12,height:.065,mass:3.51,color:'#b56f54',material:'clay',locked:false,massEstimated:true,note:'Учебный размерный образец полнотелого кирпича 250 × 120 × 65 мм. Масса оценена по плотности 1800 кг/м³; не паспорт конкретного производителя.'},
 {id:'cup-inverted',type:'cup',category:'props',label:'Кружка · вверх дном',width:.11,depth:.08,height:.082,mass:.35,color:'#d9d9ce',material:'ceramic',locked:false,massEstimated:true,note:'Собственная размерная модель кофейной кружки с ручкой. На перевёрнутом дне — кольцевая ножка, внутренний диаметр 46 мм и глубина 4 мм для установки мяча. Это образец, а не CAD конкретной покупной кружки.'},
 {id:'book-a4',type:'book',category:'books',label:'Альбом · A4',width:.21,depth:.297,height:.012,mass:.32,color:'#af806e',material:'paper',locked:false,massEstimated:true,bookTitle:'АЛЬБОМ',note:'Условный альбом формата A4. Можно положить, поставить на ребро или использовать как подвижную перегородку.'},
 {id:'book-pocket',type:'book',category:'books',label:'Карманная книга',width:.105,depth:.165,height:.026,mass:.22,color:'#768c77',material:'paper',locked:false,massEstimated:true,bookTitle:'КНИГА',note:'Условная небольшая книга. Номинальные размеры и масса — учебный образец.'},
 {id:'book-ozhegov',type:'book',category:'books',label:'Словарь Ожегова',width:.130,depth:.205,height:.060,mass:.85,color:'#4e6384',material:'paper',locked:false,bookTitle:'СЛОВАРЬ ОЖЕГОВА',sourceUrl:'https://ast.ru/book/tolkovyy-slovar-russkogo-yazyka-044407/',note:'Размеры конкретного издания АСТ: 130 × 205 × 60 мм, 0,85 кг. Обложка условная, без воспроизведения оформления издания.'},
 {id:'book-a5',type:'book',category:'books',label:'Учебник · A5',width:.148,depth:.210,height:.018,mass:.35,color:'#79a2a0',material:'paper',locked:false,massEstimated:true,bookTitle:'УЧЕБНИК',note:'Условный размерный образец. Измерьте свою книгу и измените габариты.'},
 ...['straight','curve','cross','tjunction'].flatMap((k,i)=>[tile(k,['Прямая','Поворот 90°','Перекрёсток','Т-развилка'][i]),tile(k,['Прямая','Поворот 90°','Перекрёсток','Т-развилка'][i],true)]),
 ...[['start','Старт','#56b398'],['checkpoint','Контрольная зона','#6b8deb'],['finish','Финиш','#dfaa4e']].map(([zoneType,label,color])=>({id:'zone-'+zoneType,type:'zone',category:'zones',label,zoneType,width:.3,depth:.3,height:.001,mass:0,color,locked:true,direction:null,directionTolerance:45,sequence:1,note:'Виртуальная область регистрации. Не создаёт препятствие и не меняет показания датчиков линии.'}))
];
export const FIELD_CATEGORIES={all:'Все предметы',balls:'Мячи',props:'Предметы',structures:'Рельеф и стены',books:'Книги'};
export const FIELD_MATERIALS=Object.fromEntries(Object.entries(FIELD_MATERIAL_PROFILES).map(([key,value])=>[key,value.label]));
export const FIELD_PRESETS=[{id:'lab',label:'Учебный полигон',size:'5 × 5 м'},{id:'ramp',label:'Заезд — подиум — съезд',size:'1,8 × 1,8 м'},{id:'s-line',label:'S-линия',size:'1,8 × 2,4 м'},{id:'line',label:'Кольцевая линия',size:'2,4 × 2,4 м'},{id:'kegelring',label:'Учебный кегельринг',size:'Ø 1 м'},{id:'sumo',label:'Ринг мини-сумо',size:'Ø 77 см'},{id:'pusher',label:'Мяч на подставке',size:'1,2 × 1,2 м'},{id:'garage',label:'Гараж из предметов',size:'1,8 × 1,8 м'},{id:'empty',label:'Пустое поле',size:'5 × 5 м'}];
const byId=new Map(FIELD_OBJECT_CATALOG.map(o=>[o.id,o]));
export function getFieldVariant(id){return byId.get(id)||FIELD_OBJECT_CATALOG.find(o=>o.type===id)||null;}
export function fieldObjectName(o){return o?.label||getFieldVariant(o?.variantId||o?.type)?.label||'Предмет';}
export function fieldObjectSize(o){if(o.radius)return 'Ø '+Number((o.radius*2000).toFixed(1)).toLocaleString('ru-RU')+' мм'+(o.height?' · '+Number((o.height*1000).toFixed(1)).toLocaleString('ru-RU')+' мм':'');return [o.width,o.depth,o.height].filter(v=>v>.001).map(v=>Number((v*1000).toFixed(1)).toLocaleString('ru-RU')).join(' × ')+' мм';}
export function makeFieldObject(variantOrId,id,pose={}){const spec=typeof variantOrId==='object'?variantOrId:getFieldVariant(variantOrId);if(!spec)return null;const {id:variantId,...rest}=spec;const object={...structuredClone(rest),variantId,id,x:0,z:0,y:0,rotation:0,editLocked:false,massMode:'auto',infillPercent:20,referenceMass:spec.referenceMass??spec.mass,referenceMaterial:spec.referenceMaterial??spec.material,...pose};if(object.massMode!=='manual')object.mass=estimateFieldMass(object).mass;return object;}
const bound=(v,a,b,fallback)=>Number.isFinite(Number(v))?Math.min(b,Math.max(a,Number(v))):fallback;
export function normalizeFieldObject(raw,id,field){
 const spec=getFieldVariant(raw.variantId||raw.type);if(!spec)return null;const o=makeFieldObject(spec,id);
 o.type=spec.type;for(const k of ['width','depth','height','radius'])if(raw[k]!==undefined)o[k]=bound(raw[k],k==='height'?.001:.005,5,o[k]);
 for(const k of ['x','z'])o[k]=bound(raw[k],-12,12,0);o.y=bound(raw.y,0,3,0);o.rotation=bound(raw.rotation,-Math.PI*8,Math.PI*8,0);
 o.mass=bound(raw.mass,.001,50,o.mass||.1);o.massMode=raw.massMode==='auto'?'auto':'manual';o.infillPercent=bound(raw.infillPercent,0,100,20);o.editLocked=!!raw.editLocked;o.referenceMass=bound(raw.referenceMass,.001,50,spec.mass||.1);o.referenceMaterial=FIELD_MATERIALS[raw.referenceMaterial]?raw.referenceMaterial:spec.material;o.locked=['ball','can'].includes(o.type)?false:raw.locked===undefined?o.locked:!!raw.locked;
 if(/^#[0-9a-f]{6}$/i.test(raw.color))o.color=raw.color;if(FIELD_MATERIALS[raw.material])o.material=raw.material;if(/^#[0-9a-f]{6}$/i.test(raw.lineColor))o.lineColor=raw.lineColor;if(raw.lineWidth!==undefined)o.lineWidth=bound(raw.lineWidth,.005,.08,.02);if(raw.filled!==undefined)o.filled=!!raw.filled;
 if(typeof raw.label==='string')o.label=raw.label.slice(0,80);if(o.type.startsWith('track-'))o.inverted=!!raw.inverted;
 if(o.type==='zone'){o.zoneType=['start','checkpoint','finish'].includes(raw.zoneType)?raw.zoneType:o.zoneType;o.direction=raw.direction===null||raw.direction===undefined?null:bound(raw.direction,-Math.PI*8,Math.PI*8,0);o.directionTolerance=bound(raw.directionTolerance,5,180,45);o.sequence=Math.round(bound(raw.sequence,1,99,1));o.mass=0;o.locked=true;}
 if(o.type!=='zone'&&!o.type.startsWith('track-')&&Array.isArray(raw.quaternion)&&raw.quaternion.length===4&&raw.quaternion.every(Number.isFinite)&&Array.isArray(raw.physicsPosition)&&raw.physicsPosition.length===3&&raw.physicsPosition.every(Number.isFinite)){
  const length=Math.hypot(...raw.quaternion);if(length>.000001){o.quaternion=raw.quaternion.map(v=>v/length);const centerY=bound(raw.physicsPosition[1],-5,12,0);o.physicsPosition=[o.x,centerY,o.z];o.y=centerY-(o.type==='ball'?o.radius:(o.height||0)/2);}
 }
 return o;
}
export function createFieldPresetV9(name){
 const common={width:1.8,depth:1.8,shape:'rectangle',border:true,color:'#f1f0e9',preset:name,start:{x:0,z:.65,yaw:0},checkpointOrder:true};let field={...common},objects=[],lines=[],program={pattern:'straight',speed:30,avoid:false};
 const add=(variant,id,x,z,extra={})=>objects.push(makeFieldObject(variant,id,{x,z,...extra}));
 if(name==='lab'){
  field={...field,width:5,depth:5,start:{x:-.55,z:.65,yaw:0}};
  add('wall-board','lab-wall',-.55,-.24);
  add('ball-pool-70','lab-ball',-.22,.22);
  add('can-330-empty','lab-can',.13,-.38);
  add('block-wood','lab-block',-.76,-.63);
  add('ramp-30','lab-ramp-up',.62,.30,{locked:true});
  add('platform-30','lab-platform',.62,0,{locked:true});
  add('ramp-30','lab-ramp-down',.62,-.30,{rotation:Math.PI,locked:true});
  add('arch-garage','lab-arch',-.15,-.82,{locked:true});
  lines=[{id:'lab-line',points:[[-.55,.78],[-.55,.12]],width:.025,color:'#252d3d'}];add('zone-start','lab-start',-.55,.65);add('zone-checkpoint','lab-checkpoint',-.55,.1,{direction:0,sequence:1});
  program={pattern:'avoid',speed:35,avoid:true};
 }else if(name==='s-line'){
  field.depth=2.4;const pts=[];for(let i=0;i<=200;i++){const t=i/200;pts.push([.45*Math.sin(t*Math.PI*2),.9-1.8*t]);}lines=[{id:'s-line',points:pts,width:.025,color:'#252d3d'}];const tangent=Math.atan2(-.45*Math.PI*2,1.8);field.start={x:0,z:.9,yaw:tangent};program={pattern:'line',speed:24,avoid:false};add('zone-start','s-start',0,.9);add('zone-checkpoint','s-cp1',.45,.45,{sequence:1});add('zone-checkpoint','s-cp2',-.45,-.45,{sequence:2});add('zone-finish','s-finish',0,-.9);
 }else if(name==='kegelring'||name==='sumo'){
  const dia=name==='sumo'?.77:1;field={...field,width:dia,depth:dia,shape:'circle',diameter:dia,border:false,boundaryWidth:name==='sumo'?.025:.02,boundaryColor:name==='sumo'?'#ffffff':'#252d3d',color:name==='sumo'?'#27313e':'#f5f4ec',start:{x:0,z:0,yaw:0}};
  if(name==='kegelring')for(let i=0;i<8;i++){const a=i*Math.PI/4;add('can-330-empty','pin-'+i,.34*Math.sin(a),.34*Math.cos(a));}program={pattern:'straight',speed:25,avoid:false};
 }else if(name==='garage'){
  field.start={x:0,z:.65,yaw:0};add('arch-garage','garage-arch',0,0,{locked:true});add('wall-board','garage-left',-.141,-.12,{rotation:Math.PI/2});add('wall-board','garage-right',.141,-.12,{rotation:Math.PI/2});add('platform-30','garage-roof',0,-.10,{width:.3,depth:.3,height:.018,y:.20,locked:true});add('zone-checkpoint','garage-zone',0,-.12,{width:.25,depth:.25,direction:0,sequence:1});
 }else return null;
 return {field,objects,lines,program};
}
