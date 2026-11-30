import {foamTaskLayoutV17,manipulatorTaskLayoutV19} from './manipulator-task-v17.js';
import {FIELD_MATERIAL_PROFILES,FIELD_MASS_LIMIT,fieldDimensionLimit,fieldShellThickness,estimateFieldMass} from './field-properties-v10.js';
import {resolveFieldAppearance} from './field-palette-v12.js';
import {createReferenceCourseV13,createSReferencePoints} from './reference-courses-v13.js';
import {createMazeLayoutV14} from './maze-layout-v14.js';
import {createMultilevelFieldV19} from './field-multilevel-v19.js';
/** All dimensions are metres and masses kilograms. Estimated values are marked. */
const ball=(id,label,diameter,mass,color,material,extra={})=>({id,type:'ball',category:'balls',label,radius:diameter/2,mass,color,material,locked:false,...extra});
const can=(id,label,height,diameter,volume,filled)=>({id,type:'can',category:'props',label,height,radius:diameter/2,volume,filled,mass:(volume===330?.013:.017)+(filled?volume/1000:0),color:volume===330?(filled?'#e5b56c':'#8ec6d0'):(filled?'#dd9d84':'#9dbacf'),material:'aluminium',locked:false,massEstimated:true,sourceUrl:'https://www.webpackaging.com/en/portals/ballcorporation/assets/'+(volume===330?'11059496/330ml-standard/':'11059503/500ml-standard/'),note:'Габариты по каталогу Ball. Масса оболочки приближённая; заполнение рассчитано как вода. Можно задать измеренную массу.'});
const tile=(kind,label,inverted=false)=>({id:'tile-'+kind+(inverted?'-inverse':''),type:'track-'+kind,category:'tracks',label:label+(inverted?' · белая':' · чёрная'),width:.3,depth:.3,height:.001,locked:true,inverted,color:inverted?'#27323d':'#fafaf6',lineColor:inverted?'#ffffff':'#252d3d',material:'paper',mass:.025});
export const FIELD_OBJECT_CATALOG=[
 ball('ball-pool-50','Мяч для бассейна · 50 мм',.05,.006,'#f48d7c','plastic',{massEstimated:true,note:'Размерный учебный образец полого мяча; массу уточните взвешиванием.'}),
 ball('ball-pool-70','Мяч для бассейна · 70 мм',.07,.009,'#69aeda','plastic',{massEstimated:true,note:'Размерный учебный образец полого мяча; массу уточните взвешиванием.'}),
 ball('ball-table-tennis','Настольный теннис · 40 мм',.04,.0027,'#f7f5e9','plastic',{sourceUrl:'https://www.megaspin.net/rules/pdf/2026/ittf-rules-2.pdf',note:'Диаметр 40 мм, масса 2,7 г по правилам ITTF. Материал — пластик.'}),
 ball('ball-tennis','Теннисный мяч · 67 мм',.067,.058,'#d5e84b','felt',{surfacePattern:'tennis',sourceUrl:'https://www.itftennis.com/media/14859/2026-itf-ball-approval-procedures.pdf',note:'Номинальный пример внутри диапазона ITF: диаметр 65,4–68,6 мм, масса 56–59,4 г.'}),
 ball('ball-basketball-7','Баскетбольный мяч · № 7',.242,.600,'#c77639','rubber',{surfacePattern:'basketball',sourceUrl:'https://assets.fiba.basketball/image/upload/documents-corporate-fiba-official-rules-2026-equipment-v1-0.pdf',note:'Номинальный мяч № 7: диаметр 242 мм (окружность около 760 мм), масса 600 г. В пределах FIBA 2026: 750–770 мм и 580–620 г. Резиновая оболочка; рисунок собственной модели.'}),
 ball('ball-football-5','Футбольный мяч · № 5',.220,.430,'#eeeee7','rubber',{surfacePattern:'football',surfaceType:'synthetic-leather',sourceUrl:'https://www.theifab.com/laws/latest/the-ball/',note:'Номинальный мяч: диаметр 220 мм (окружность около 691 мм), масса 430 г. В пределах IFAB: окружность 680–700 мм и масса 410–450 г. Покрытие показано как синтетическая кожа; контакты приближены эластичным материалом.'}),
 ...[.02,.03,.05].map((size,index)=>({id:'foam-'+Math.round(size*1000),type:'block',category:'props',label:'Поролоновый кубик · '+Math.round(size*100)+' см',width:size,depth:size,height:size,mass:size**3*35,color:['#e4ad98','#8cbcd9','#abd8cf'][index],material:'foam',locked:false,suctionSurface:'sealed-top',massEstimated:true,note:'Учебный кубик из поролона плотностью 35 кг/м³. Верхняя грань с тонким гладким герметичным покрытием для присоски. Открытый поролон без покрытия пропускает воздух; для него используйте клешню. Масса оценочная.'})),
 {id:'block-wood',type:'block',category:'props',label:'Деревянный брусок',width:.12,depth:.06,height:.12,mass:.5184,color:'#c8a981',material:'wood',locked:false,massEstimated:true},
 {id:'wall-board',type:'wall',category:'structures',label:'Стенка · доска',width:.30,depth:.018,height:.12,mass:.40,color:'#d5dbe4',material:'wood',locked:true,massEstimated:true,note:'Закреплённая доска или фанера. Размеры и массу можно изменить.'},
 can('can-330-empty','Банка 330 мл · пустая',.1152,.0663,330,false),
 can('can-330-full','Банка 330 мл · полная',.1152,.0663,330,true),
 can('can-500-empty','Банка 500 мл · пустая',.168,.0662,500,false),
 can('can-500-full','Банка 500 мл · полная',.168,.0662,500,true),
 {id:'ramp-30',type:'ramp',category:'structures',label:'Заезд / съезд · 30 см',width:.3,depth:.3,height:.03,mass:.4,color:'#f4f4ee',material:'pvc',shellThickness:.002,locked:false},
 {id:'platform-30',type:'platform',category:'structures',label:'Подиум · 30 × 30 см',width:.3,depth:.3,height:.03,mass:.5,color:'#f4f4ee',material:'pvc',shellThickness:.002,locked:false},
 {id:'pedestal-10',type:'platform',category:'structures',label:'Коробка · 10 × 10 см',width:.1,depth:.1,height:.06,mass:.18,color:'#d6c3a0',material:'paper',shellThickness:.002,locked:false},
 {id:'hill-30',type:'hill',category:'structures',label:'Подъём и спуск · 30 см',width:.3,depth:.3,height:.02,mass:.4,color:'#f4f4ee',material:'pvc',shellThickness:.002,locked:false},
 {id:'arch-garage',type:'arch',category:'structures',label:'Арка · въезд в гараж',width:.3,depth:.12,height:.20,mass:.5,color:'#f4f4ee',material:'pvc',shellThickness:.002,locked:false,note:'Цельный П-образный проём с закруглениями. Увеличьте глубину, чтобы получить тоннель; стенка сзади превратит его в гараж.'},
 {id:'brick-solid',type:'brick',category:'props',label:'Керамический кирпич',width:.25,depth:.12,height:.065,mass:3.51,color:'#b56f54',material:'clay',locked:false,massEstimated:true,note:'Учебный размерный образец полнотелого кирпича 250 × 120 × 65 мм. Масса оценена по плотности 1800 кг/м³; не паспорт конкретного производителя.'},
 {id:'cup-inverted',type:'cup',category:'props',label:'Кофейная чашка · вверх дном',width:.102,depth:.072,height:.055,mass:.18,color:'#d9d9ce',material:'ceramic',locked:false,massEstimated:true,note:'Низкая кофейная чашка высотой 55 мм с округлой открытой ручкой. На перевёрнутом дне — кольцевая ножка: внутренний диаметр 42 мм, глубина 3 мм для мяча. Собственная размерная модель, не CAD конкретного производителя.'},
 {id:'book-a4',type:'book',category:'books',label:'Альбом · A4',width:.21,depth:.297,height:.012,mass:.32,color:'#af806e',material:'paper',locked:false,massEstimated:true,bookTitle:'АЛЬБОМ',note:'Условный альбом формата A4. Можно положить, поставить на ребро или использовать как подвижную перегородку.'},
 {id:'book-pocket',type:'book',category:'books',label:'Карманная книга',width:.105,depth:.165,height:.026,mass:.22,color:'#768c77',material:'paper',locked:false,massEstimated:true,bookTitle:'КНИГА',note:'Условная небольшая книга. Номинальные размеры и масса — учебный образец.'},
 {id:'book-ozhegov',type:'book',category:'books',label:'Словарь Ожегова',width:.130,depth:.205,height:.060,mass:.85,color:'#4e6384',material:'paper',locked:false,bookTitle:'СЛОВАРЬ ОЖЕГОВА',sourceUrl:'https://ast.ru/book/tolkovyy-slovar-russkogo-yazyka-044407/',note:'Размеры конкретного издания АСТ: 130 × 205 × 60 мм, 0,85 кг. Обложка условная, без воспроизведения оформления издания.'},
 {id:'book-a5',type:'book',category:'books',label:'Учебник · A5',width:.148,depth:.210,height:.018,mass:.35,color:'#79a2a0',material:'paper',locked:false,massEstimated:true,bookTitle:'УЧЕБНИК',note:'Условный размерный образец. Измерьте свою книгу и измените габариты.'},
 ...['straight','curve','cross','tjunction','diagonal','edge-corner'].flatMap((k,i)=>[tile(k,['Прямая','Поворот 90°','Перекрёсток','Т-развилка','Диагональ','Край — угол'][i]),tile(k,['Прямая','Поворот 90°','Перекрёсток','Т-развилка','Диагональ','Край — угол'][i],true)]),
 ...[['start','Старт','#299b79'],['checkpoint','Контрольная зона','#6b8deb'],['finish','Финиш','#ce635f']].map(([zoneType,label,color])=>({id:'zone-'+zoneType,type:'zone',category:'zones',label,zoneType,inkEnabled:zoneType!=='checkpoint',width:.3,depth:.3,height:.001,mass:0,color,locked:true,direction:null,directionTolerance:45,sequence:1,note:zoneType==='checkpoint'?'Виртуальная контрольная зона. Регистрирует прохождение; её видимость можно отключить.':'Старт или финиш со скруглённой рамкой 8 мм. Считывание цветной обводки датчиком включается отдельно; регистрация прохождения работает и при скрытой рамке.'}))
];
export const FIELD_CATEGORIES={all:'Все предметы',balls:'Мячи',props:'Предметы',structures:'Рельеф и стены',books:'Книги'};
export const FIELD_MATERIALS=Object.fromEntries(Object.entries(FIELD_MATERIAL_PROFILES).map(([key,value])=>[key,value.label]));
export const FIELD_LINE_COLORS=Object.freeze([
 {value:'#252d3d',label:'Чёрный'},{value:'#ffffff',label:'Белый'},{value:'#df5a55',label:'Красный'},
 {value:'#4479cb',label:'Синий'},{value:'#4b9d71',label:'Зелёный'},{value:'#e2b441',label:'Жёлтый'}
]);
export const FIELD_PRESETS=Object.freeze([
 {id:'lab',label:'Полигон',size:'2,4 × 2,4 м',randomized:true,description:'Старт → арка → широкий разворот → три зоны → финиш. Сбоку — горка и предметы для опытов.'},
 {id:'multilevel',label:'Три уровня',size:'10 × 8 м',description:'Замкнутая трасса: два подъёма, три яруса, спуски и проезд под мостом. Линия нанесена на каждую опорную поверхность.'},
 {id:'ramp',label:'Заезд и спуск',size:'1,8 × 1,8 м',description:'Старт, плавный заезд, подиум, спуск и финиш. Высота каждого модуля — 3 см.'},
 {id:'s-line',label:'S-линия',size:'3,8 × 2,4 м',description:'По размерному чертежу: линия 50 мм, дуги R300/R450, четыре зоны и финиш после круга.'},
 {id:'short-track',label:'Шорт-трек',size:'3,6 × 1,8 м',description:'Замкнутая петля с центральным пересечением. Выбранный масштаб; на развилке нужна своя программа.'},
 {id:'modular-course',label:'Модули 30 × 30',size:'1,8 × 3 м',description:'Клетка 30 см, горка 1,2 см, проезд под аркой и три контрольные зоны. Выбранный масштаб.'},
 {id:'line-network',label:'Линия с перекрёстками',size:'3,6 × 1,8 м',description:'По референсу Hello Robot: волна, петля и развилки. Выбранный масштаб; выбор ветвей программируется.'},
 {id:'line',label:'Кольцевая линия',size:'2,4 × 2,4 м',description:'Круг для настройки следования по линии. Две контрольные зоны и финиш.'},
 {id:'kegelring',label:'Кегельринг',size:'Ø 1 м · площадка 3 × 3 м',description:'Вытолкните восемь банок за нарисованный круг. Робот может пересекать его; до внешних бортиков ещё метр.'},
 {id:'pusher',label:'Мяч на чашке',size:'1,2 × 1,2 м',description:'Проверьте толкатель на низкой кофейной чашке. Управление сервоприводом — у предпросмотра робота.'},
 {id:'garage',label:'Гараж',size:'1,8 × 1,8 м',description:'Цельный тоннель и задняя стенка. Въезд отмечен линией, парковочное место — зоной.'},
 ...[1,2,3,4,5].map(number=>({id:number===1?'maze':'maze-'+number,label:'Лабиринт · '+number,size:'2,4 × 2,4 м',randomized:true,description:'Вариант '+number+': 7 × 7 клеток по 30 см, извилистый путь и тупики. Стены на линиях сетки; можно переставлять и создавать новые варианты.'})),
 ...[['articulated','Угловой'],['parallel','Параллельный']].map(([kind,label])=>({id:'arm-'+kind,label:label+' · кубики',size:'80 × 80 см',description:'Манипулятор, кубики 2 и 5 см, два места укладки. Верх кубиков герметичный для присоски; клешня берёт обычный поролон.'})),
 ...[['articulated','Угловой'],['parallel','Параллельный']].flatMap(([kind,label])=>[
  {id:'arm-'+kind+'-sort',label:label+' · сортировка',size:'1 × 0,8 м',description:'Три цветных кубика разных размеров: захват, поворот кисти и укладка в подходящие зоны.'},
  {id:'arm-'+kind+'-draw',label:label+' · рисунок',size:'1 × 0,8 м',description:'Контур домика и ручка: рисунок появляется при физическом контакте кончика с полем.'}
 ]),
 {id:'empty',label:'Пустое поле',size:'5 × 5 м',description:'Чистая площадка для своей трассы.'}
]);
const byId=new Map(FIELD_OBJECT_CATALOG.map(o=>[o.id,o]));
export function getFieldVariant(id){return byId.get(id)||FIELD_OBJECT_CATALOG.find(o=>o.type===id)||null;}
export function fieldObjectName(o){return o?.label||getFieldVariant(o?.variantId||o?.type)?.label||'Предмет';}
export function fieldObjectSize(o){if(o.radius)return 'Ø '+Number((o.radius*2000).toFixed(1)).toLocaleString('ru-RU')+' мм'+(o.height?' · '+Number((o.height*1000).toFixed(1)).toLocaleString('ru-RU')+' мм':'');return [o.width,o.depth,o.height].filter(v=>v>.001).map(v=>Number((v*1000).toFixed(1)).toLocaleString('ru-RU')).join(' × ')+' мм';}
export function makeFieldObject(variantOrId,id,pose={}){const spec=typeof variantOrId==='object'?variantOrId:getFieldVariant(variantOrId);if(!spec)return null;const {id:variantId,...rest}=spec;const object={...structuredClone(rest),variantId,id,x:0,z:0,y:0,rotation:0,editLocked:false,massMode:'auto',infillPercent:20,shellThickness:.002,referenceMass:spec.referenceMass??spec.mass,referenceMaterial:spec.referenceMaterial??spec.material,...pose};if(object.massMode!=='manual')object.mass=estimateFieldMass(object).mass;return object;}
const bound=(v,a,b,fallback)=>Number.isFinite(Number(v))?Math.min(b,Math.max(a,Number(v))):fallback;
export function normalizeFieldObject(raw,id,field){
 const spec=getFieldVariant(raw.variantId||raw.type);if(!spec)return null;const o=makeFieldObject(spec,id);
 o.type=spec.type;for(const k of ['width','depth','height','radius'])if(raw[k]!==undefined)o[k]=bound(raw[k],k==='height'?.001:.005,fieldDimensionLimit(o,k),o[k]);
 for(const k of ['x','z'])o[k]=bound(raw[k],-12,12,0);o.y=bound(raw.y,0,12,0);o.rotation=bound(raw.rotation,-Math.PI*8,Math.PI*8,0);
 const massFloor=o.type==='zone'||o.type.startsWith('track-')?0:(FIELD_MATERIALS[raw.material]?raw.material:o.material)==='foam'?.0001:.001;o.mass=bound(raw.mass,massFloor,FIELD_MASS_LIMIT,o.mass??.1);o.massMode=raw.massMode==='auto'?'auto':'manual';o.infillPercent=bound(raw.infillPercent,0,100,20);o.editLocked=!!raw.editLocked;o.referenceMass=bound(raw.referenceMass,massFloor,FIELD_MASS_LIMIT,spec.mass??.1);o.referenceMaterial=FIELD_MATERIALS[raw.referenceMaterial]?raw.referenceMaterial:spec.material;o.locked=['ball','can'].includes(o.type)?false:raw.locked===undefined?o.locked:!!raw.locked;
 if(/^#[0-9a-f]{6}$/i.test(raw.color))o.color=raw.color;if(FIELD_MATERIALS[raw.material])o.material=raw.material;if(/^#[0-9a-f]{6}$/i.test(raw.lineColor))o.lineColor=raw.lineColor;if(raw.lineWidth!==undefined)o.lineWidth=bound(raw.lineWidth,.005,.08,.02);if(raw.filled!==undefined)o.filled=!!raw.filled;
 o.shellThickness=fieldShellThickness({...o,shellThickness:raw.shellThickness});
 if(raw.suctionSurface!==undefined)o.suctionSurface=raw.suctionSurface==='sealed-top'?'sealed-top':'porous';if(raw.inkEnabled!==undefined)o.inkEnabled=!!raw.inkEnabled;
 if(typeof raw.label==='string')o.label=raw.label.slice(0,80);if(o.type.startsWith('track-'))o.inverted=!!raw.inverted;
 if(o.type==='zone'){o.zoneType=['start','checkpoint','finish'].includes(raw.zoneType)?raw.zoneType:o.zoneType;o.direction=raw.direction===null||raw.direction===undefined?null:bound(raw.direction,-Math.PI*8,Math.PI*8,0);o.directionTolerance=bound(raw.directionTolerance,5,180,45);o.sequence=Math.round(bound(raw.sequence,1,99,1));o.mass=0;o.locked=true;o.inkEnabled=raw.inkEnabled===undefined?o.zoneType!=='checkpoint':!!raw.inkEnabled;}
 if(o.type!=='zone'&&!o.type.startsWith('track-')&&Array.isArray(raw.quaternion)&&raw.quaternion.length===4&&raw.quaternion.every(Number.isFinite)&&Array.isArray(raw.physicsPosition)&&raw.physicsPosition.length===3&&raw.physicsPosition.every(Number.isFinite)){
  const length=Math.hypot(...raw.quaternion);if(length>.000001){o.quaternion=raw.quaternion.map(v=>v/length);const centerY=bound(raw.physicsPosition[1],-5,12,0);o.physicsPosition=[o.x,centerY,o.z];o.y=centerY-(o.type==='ball'?o.radius:(o.height||0)/2);}
 }
 if(o.massMode==='auto')o.mass=estimateFieldMass(o).mass;
 return o;
}
/** A reproducible layout seed is saved with the field, so a project reopens exactly. */
export function fieldPresetRandom(seed=1){let value=(Number(seed)>>>0)||1;return()=>{value+=0x6D2B79F5;let t=value;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const pointOnCircle=(radius,angle,cx=0,cz=0)=>[cx+radius*Math.sin(angle),cz+radius*Math.cos(angle)];
function circlePoints(radius,cx=0,cz=0,count=160){return Array.from({length:count+1},(_,i)=>pointOnCircle(radius,i/count*Math.PI*2,cx,cz));}
/** Public legacy entry point now returns the dimensioned 3.8 × 2.4 m S course. */
export function closedSLinePoints(){return createSReferencePoints();}
export function createFieldPresetV9(name,{seed=1}={}){
 if(name==='multilevel')return createMultilevelFieldV19(makeFieldObject,{seed});
 const reference=createReferenceCourseV13(name,makeFieldObject,{seed});if(reference){if(reference.field.robotEditLocked===undefined)reference.field.robotEditLocked=true;if(name==='short-track')reference.program.speed=30;for(const zone of reference.objects||[])if(zone.type==='zone'&&['start','finish'].includes(zone.zoneType)){zone.width=.3;zone.depth=.3;}return reference;}
 const common={width:1.8,depth:1.8,shape:'rectangle',border:true,color:'#f1f0e9',preset:name,seed:(Number(seed)>>>0)||1,presetSeed:(Number(seed)>>>0)||1,start:{x:0,z:.65,yaw:0},checkpointOrder:true,stopAtFinish:true,robotEditLocked:true};let field={...common},objects=[],lines=[],program={pattern:'straight',speed:30,avoid:false};
 const random=fieldPresetRandom(seed),add=(variant,id,x,z,extra={})=>{const o=makeFieldObject(variant,id,{x,z,...extra});objects.push(o);return o;};
 const zone=(kind,id,x,z,extra={})=>add('zone-'+kind,id,x,z,{width:.3,depth:.3,...extra,...(['start','finish'].includes(kind)?{width:.3,depth:.3}:{})});
 if(name==='lab'){
  // A complete beginner route, with separate stations for ramps/pushing. Random variants
  // mirror the route and move station props in bounded slots; never clutter the path.
  const mirror=((Number(seed)>>>0)||1)%2?1:-1,x=v=>v*mirror;
  field={...field,width:2.4,depth:2.4,start:{x:x(-.75),z:.8,yaw:0}};
  add('ramp-30','lab-ramp-up',x(.78),.30,{locked:true});add('platform-30','lab-platform',x(.78),0,{locked:true});add('ramp-30','lab-ramp-down',x(.78),-.30,{rotation:Math.PI,locked:true});
  add('arch-garage','lab-arch',x(-.75),.08,{height:.26,depth:.18,locked:true});
  const stations=[['ball-pool-70',-.31,.64],['can-330-empty',-.31,.36],['block-wood',-.31,.08],['wall-board',-.31,-.25],['book-pocket',.82,.79],['ball-tennis',.82,-.77],['can-500-empty',.48,.70]];
  for(let i=0;i<stations.length;i++){
   const [variant,sx,sz]=stations[i],dx=(random()-.5)*.05,dz=(random()-.5)*.05;
   add(variant,'lab-prop-'+i,x(sx+dx),sz+dz,{locked:variant==='wall-board'});
  }
  const pts=[];
  for(let i=0;i<=80;i++)pts.push([x(-.75),.9-1.35*i/80]);
  for(let i=1;i<=120;i++){const angle=Math.PI+Math.PI*i/120;pts.push([x(-.30+.45*Math.cos(angle)),-.45+.45*Math.sin(angle)]);}
  for(let i=1;i<=80;i++)pts.push([x(.15),-.45+1.35*i/80]);
  lines=[{id:'lab-line',points:pts,width:.025,color:'#252d3d'}];
  zone('start','lab-start',x(-.75),.8,{direction:0});
  zone('checkpoint','lab-cp1',x(-.75),.40,{direction:0,sequence:1});
  zone('checkpoint','lab-cp2',x(-.30),-.9,{direction:-mirror*Math.PI/2,sequence:2});
  zone('checkpoint','lab-cp3',x(.15),.20,{direction:Math.PI,sequence:3});
  zone('finish','lab-finish',x(.15),.78,{direction:Math.PI});
  field.courseNote='Авторский начальный маршрут: линия, проход под аркой, широкий разворот и три контрольные зоны. Горка и предметы стоят отдельно от пути.';
  program={pattern:'line',speed:24,avoid:false};
 }else if(name==='ramp'){
  field.start={x:0,z:.68,yaw:0};add('ramp-30','module-climb',0,.3,{locked:true});add('platform-30','module-platform',0,0,{locked:true});add('ramp-30','module-descent',0,-.3,{rotation:Math.PI,locked:true});
  zone('start','ramp-start',0,.68,{direction:0});zone('checkpoint','ramp-top',0,0,{sequence:1,direction:0});zone('finish','ramp-finish',0,-.68,{direction:0});
  lines=[{id:'ramp-guide',points:[[0,.8],[0,-.8]],width:.025,color:'#252d3d'}];program={pattern:'straight',speed:25,avoid:false};
 }else if(name==='line'){
  field={...field,width:2.4,depth:2.4,start:{x:.68,z:0,yaw:0}};const pts=circlePoints(.68);lines=[{id:'circle-line',points:pts,width:.025,color:'#252d3d',closed:true}];program={pattern:'line',speed:30,avoid:false};
  zone('start','circle-start',.68,0);zone('checkpoint','circle-cp1',0,-.68,{sequence:1});zone('checkpoint','circle-cp2',-.68,0,{sequence:2});zone('finish','circle-finish',.65,.20);
 }else if(name==='kegelring'){
  field={...field,width:3,depth:3,shape:'rectangle',diameter:1,ringDiameter:1,border:true,boundaryWidth:.02,boundaryColor:'#252d3d',color:'#f5f4ec',start:{x:0,z:0,yaw:0},checkpointOrder:false};
  lines=[{id:'kegelring-boundary',points:circlePoints(.5),width:.02,color:'#252d3d',closed:true,role:'ring-boundary'}];
  for(let i=0;i<8;i++){const a=i*Math.PI/4,[x,z]=pointOnCircle(.34,a);add('can-330-empty','pin-'+i,x,z);lines.push({id:'pin-mark-'+i,points:circlePoints(.04,x,z,40),width:.003,color:'#4479cb',closed:true,role:'pin-marker'});}
  program={pattern:'straight',speed:25,avoid:false};
 }else if(name==='garage'){
  field.start={x:0,z:.65,yaw:0};add('arch-garage','garage-arch',0,-.05,{depth:.30,height:.24,locked:true});add('wall-board','garage-back',0,-.209,{height:.24,locked:true});
  lines=[{id:'garage-guide',points:[[0,.7],[0,-.04]],width:.025,color:'#252d3d'}];zone('start','garage-start',0,.65);zone('finish','garage-finish',0,-.04,{width:.20,depth:.20,direction:0});program={pattern:'straight',speed:20,avoid:true};
 }else if(/^maze(?:-[1-5])?$/.test(name)){
  const variant=Number(name.split('-')[1])||1,maze=createMazeLayoutV14(variant,seed),{cols,rows,cell,centres,walls,...graph}=maze;
  field={...field,width:2.4,depth:2.4,gridStep:cell,tileSize:cell,snapEnabled:true,start:{x:-.9,z:1.02,yaw:0}};
  for(const [i,wall] of walls.entries())add('wall-board','maze-wall-'+i,wall.x,wall.z,{width:cell,depth:.018,height:.12,rotation:wall.rotation,locked:true});
  zone('start','maze-start',-.9,1.02,{width:.18,depth:.18,direction:0});zone('finish','maze-finish',.9,-1.02,{width:.18,depth:.18,direction:0});
  for(let i=1;i<=4;i++){const cellId=graph.path[Math.floor((graph.path.length-1)*i/5)],[x,z]=centres[cellId];zone('checkpoint','maze-cp'+i,x,z,{sequence:i,width:.18,depth:.18});}
  field.maze={cols,rows,cell,passages:graph.passages,path:graph.path,entry:graph.entry,exit:graph.exit};field.courseNote='Лабиринт '+variant+': '+graph.path.length+' клеток на маршруте, '+graph.turns+' поворотов, '+graph.deadEnds+' тупиков. Ширина прохода 28,2 см. Переставьте стенку или создайте новую расстановку.';
  program={pattern:'avoid',speed:20,avoid:true};
 }else if(/^arm-(articulated|parallel)-(sort|draw)$/.test(name)){
  const [,kind,task]=name.match(/^arm-(articulated|parallel)-(sort|draw)$/),layout=manipulatorTaskLayoutV19(kind,task);
  field={...field,width:1,depth:.8,border:false,gridStep:.1,tileSize:.1,start:{x:0,z:0,yaw:0},checkpointOrder:false,stopAtFinish:false,courseNote:layout.instruction};
  for(const item of layout.items){
   add(item.id,item.cubeId,item.source.x,item.source.z,{width:item.size,depth:item.size,height:item.size,color:item.color,material:'foam',suctionSurface:'sealed-top',locked:false,label:item.label});
   zone('checkpoint',item.goalId,item.target.x,item.target.z,{width:item.goalDiameter,depth:item.goalDiameter,sequence:layout.items.indexOf(item)+1,label:item.label,inkEnabled:false,color:item.color});
  }
  if(layout.drawing)lines.push({id:'arm-draw-guide',points:layout.drawing.vertices.map(point=>[point.x,point.z]),width:.003,color:'#aebbd2',surface:{kind:'ground'},role:'arm-draw-guide'});
  program={pattern:'arm',speed:layout.speed,avoid:false};
 }else if(name==='arm-articulated'||name==='arm-parallel'){
  const kind=name.slice(4),parallel=kind==='parallel';
  field={...field,width:.8,depth:.8,border:false,gridStep:.1,tileSize:.1,start:{x:0,z:0,yaw:0},checkpointOrder:false,stopAtFinish:false};
  for(const [i,item] of foamTaskLayoutV17(kind).entries()){add(item.id,'arm-cube-'+i,item.source.x,item.source.z);zone('checkpoint','arm-place-'+i,item.target.x,item.target.z,{width:i?.08:.05,depth:i?.08:.05,sequence:i+1,label:'Место для кубика '+(i?5:2)+' см',inkEnabled:false});}
  field.courseNote='Кубики с гладкой герметичной верхней гранью. Переносите их присоской в отмеченные места; числовые координаты даны в метрах внутри файла. Открытый поролон захватывается клешнёй.';program={pattern:'arm',speed:30,avoid:false};
 }else if(name==='empty'){
  field={...field,width:5,depth:5,start:{x:0,z:.7,yaw:0}};program={pattern:'straight',speed:30,avoid:false};
 }else if(name==='pusher'){
  // Generic thumbnail only. The live experiment is fitted to the selected robot's servo by createPusherExperiment.
  field={...field,width:1.2,depth:1.2,start:{x:0,z:.2,yaw:0}};add('cup-inverted','pusher-cup',0,-.15,{locked:true});add('ball-pool-50','pusher-ball',-.015,-.15,{y:.052});program={pattern:'straight',speed:0,avoid:false};
 }else return null;
 return {field,objects,lines,program};
}

const svgEscape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
/** Lightweight plan-view thumbnails use the same preset geometry as the live field. */
export function fieldPresetPreviewSVG(name,{seed=1}={}){
 const preset=createFieldPresetV9(name,{seed}),meta=FIELD_PRESETS.find(p=>p.id===name);if(!preset)return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" aria-hidden="true"><rect x="1" y="1" width="94" height="62" rx="6" fill="#f1f3f8" stroke="#d3dbea"/><path d="M15 44L37 19 58 42 81 27" fill="none" stroke="#687ca0" stroke-width="2"/></svg>';
 const {field,objects,lines}=preset,scale=Math.min(88/field.width,56/field.depth),x=v=>48+v*scale,z=v=>32+v*scale,rect=(cx,cz,w,d,fill,stroke='#7c8a9d',rotation=0)=>'<rect x="'+(x(cx)-w*scale/2).toFixed(2)+'" y="'+(z(cz)-d*scale/2).toFixed(2)+'" width="'+Math.max(.6,w*scale).toFixed(2)+'" height="'+Math.max(.6,d*scale).toFixed(2)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".5" transform="rotate('+(-rotation*180/Math.PI).toFixed(2)+' '+x(cx).toFixed(2)+' '+z(cz).toFixed(2)+')"/>';
 let body=rect(0,0,field.width,field.depth,'#f8f8f4','#cfd7e3');
 const stroke=l=>l.points?.length?'<polyline points="'+l.points.filter((_,i)=>i%3===0||i===l.points.length-1).map(p=>x(p[0]).toFixed(2)+','+z(p[1]).toFixed(2)).join(' ')+'" fill="none" stroke="'+svgEscape(l.color)+'" stroke-width="'+Math.max(.6,l.width*scale).toFixed(2)+'" stroke-linejoin="round" stroke-linecap="round"/>':'';
 for(const line of lines.filter(l=>l.surface?.kind!=='object'))body+=stroke(line);
 for(const o of objects.filter(o=>o.type!=='zone').sort((a,b)=>(a.y||0)+(a.height||0)-(b.y||0)-(b.height||0))){
  if(o.radius)body+='<circle cx="'+x(o.x).toFixed(2)+'" cy="'+z(o.z).toFixed(2)+'" r="'+Math.max(1,o.radius*scale).toFixed(2)+'" fill="'+svgEscape(resolveFieldAppearance(o).color)+'" stroke="#607086" stroke-width=".45"/>';
  else body+=rect(o.x,o.z,o.width,o.depth,resolveFieldAppearance(o).color,'#718095',o.rotation||0);
  for(const line of lines.filter(l=>l.surface?.objectId===o.id))body+=stroke(line);
 }
 for(const o of objects.filter(o=>o.type==='zone')){
  const fill=o.zoneType==='start'?'#83cbb4':o.zoneType==='finish'?'#e9c57b':'#a3b5ee';
  if(o.zoneType==='start'||o.zoneType==='finish')body+='<rect x="'+(x(o.x)-o.width*scale/2).toFixed(2)+'" y="'+(z(o.z)-o.depth*scale/2).toFixed(2)+'" width="'+(o.width*scale).toFixed(2)+'" height="'+(o.depth*scale).toFixed(2)+'" rx="'+(Math.min(o.width,o.depth)*.22*scale).toFixed(2)+'" fill="'+fill+'" transform="rotate('+(-(o.rotation||0)*180/Math.PI).toFixed(2)+' '+x(o.x).toFixed(2)+' '+z(o.z).toFixed(2)+')"/>';
  else body+='<ellipse cx="'+x(o.x).toFixed(2)+'" cy="'+z(o.z).toFixed(2)+'" rx="'+(o.width*scale/2).toFixed(2)+'" ry="'+(o.depth*scale/2).toFixed(2)+'" fill="'+fill+'"/>';
 }
 const {x:rx,z:rz,yaw}=field.start;body+='<g transform="translate('+x(rx).toFixed(2)+' '+z(rz).toFixed(2)+') rotate('+(-yaw*180/Math.PI).toFixed(2)+')"><rect x="-2.2" y="-2.5" width="4.4" height="5" rx="1" fill="#596cda"/><path d="M-1.3-.5L0-2 1.3-.5" fill="none" stroke="#fff" stroke-width=".65"/></g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" role="img" aria-label="'+svgEscape(meta?.label||'Поле')+'"><title>'+svgEscape(meta?.label||'Поле')+'</title>'+body+'</svg>';
}
