import {FIELD_MATERIAL_PROFILES,estimateFieldMass} from './field-properties-v10.js';
import {resolveFieldAppearance} from './field-palette-v12.js';
/** All dimensions are metres and masses kilograms. Estimated values are marked. */
const ball=(id,label,diameter,mass,color,material,extra={})=>({id,type:'ball',category:'balls',label,radius:diameter/2,mass,color,material,locked:false,...extra});
const can=(id,label,height,diameter,volume,filled)=>({id,type:'can',category:'props',label,height,radius:diameter/2,volume,filled,mass:(volume===330?.013:.017)+(filled?volume/1000:0),color:volume===330?(filled?'#e5b56c':'#8ec6d0'):(filled?'#dd9d84':'#9dbacf'),material:'aluminium',locked:false,massEstimated:true,sourceUrl:'https://www.webpackaging.com/en/portals/ballcorporation/assets/'+(volume===330?'11059496/330ml-standard/':'11059503/500ml-standard/'),note:'Габариты по каталогу Ball. Масса оболочки приближённая; заполнение рассчитано как вода. Можно задать измеренную массу.'});
const tile=(kind,label,inverted=false)=>({id:'tile-'+kind+(inverted?'-inverse':''),type:'track-'+kind,category:'tracks',label:label+(inverted?' · белая':' · чёрная'),width:.3,depth:.3,height:.001,locked:true,inverted,color:inverted?'#27323d':'#fafaf6',lineColor:inverted?'#ffffff':'#252d3d',material:'paper',mass:.025});
export const FIELD_OBJECT_CATALOG=[
 {id:'wall-board',type:'wall',category:'structures',label:'Стенка · доска',width:.30,depth:.018,height:.12,mass:.40,color:'#d5dbe4',material:'wood',locked:true,massEstimated:true,note:'Закреплённая доска или фанера. Размеры и массу можно изменить.'},
 ball('ball-pool-50','Мяч для бассейна · 50 мм',.05,.006,'#f48d7c','plastic',{massEstimated:true,note:'Размерный учебный образец полого мяча; массу уточните взвешиванием.'}),
 ball('ball-pool-70','Мяч для бассейна · 70 мм',.07,.009,'#69aeda','plastic',{massEstimated:true,note:'Размерный учебный образец полого мяча; массу уточните взвешиванием.'}),
 ball('ball-table-tennis','Настольный теннис · 40 мм',.04,.0027,'#f7f5e9','plastic',{sourceUrl:'https://www.megaspin.net/rules/pdf/2026/ittf-rules-2.pdf',note:'Диаметр 40 мм, масса 2,7 г по правилам ITTF. Материал — пластик.'}),
 ball('ball-tennis','Теннисный мяч · 67 мм',.067,.058,'#c6d64b','felt',{surfacePattern:'tennis',sourceUrl:'https://www.itftennis.com/media/14859/2026-itf-ball-approval-procedures.pdf',note:'Номинальный пример внутри диапазона ITF: диаметр 65,4–68,6 мм, масса 56–59,4 г.'}),
 ball('ball-basketball-7','Баскетбольный мяч · № 7',.242,.600,'#c77639','rubber',{surfacePattern:'basketball',sourceUrl:'https://assets.fiba.basketball/image/upload/documents-corporate-fiba-official-rules-2026-equipment-v1-0.pdf',note:'Номинальный мяч № 7: диаметр 242 мм (окружность около 760 мм), масса 600 г. В пределах FIBA 2026: 750–770 мм и 580–620 г. Резиновая оболочка; рисунок собственной модели.'}),
 ball('ball-football-5','Футбольный мяч · № 5',.220,.430,'#eeeee7','rubber',{surfacePattern:'football',surfaceType:'synthetic-leather',sourceUrl:'https://www.theifab.com/laws/latest/the-ball/',note:'Номинальный мяч: диаметр 220 мм (окружность около 691 мм), масса 430 г. В пределах IFAB: окружность 680–700 мм и масса 410–450 г. Покрытие показано как синтетическая кожа; контакты приближены эластичным материалом.'}),
 {id:'block-wood',type:'block',category:'props',label:'Деревянный брусок',width:.12,depth:.06,height:.12,mass:.5184,color:'#c8a981',material:'wood',locked:false,massEstimated:true},
 can('can-330-empty','Банка 330 мл · пустая',.1152,.0663,330,false),
 can('can-330-full','Банка 330 мл · полная',.1152,.0663,330,true),
 can('can-500-empty','Банка 500 мл · пустая',.168,.0662,500,false),
 can('can-500-full','Банка 500 мл · полная',.168,.0662,500,true),
 {id:'ramp-30',type:'ramp',category:'structures',label:'Заезд / съезд · 30 см',width:.3,depth:.3,height:.03,mass:.4,color:'#b3c5e2',material:'wood',locked:false},
 {id:'platform-30',type:'platform',category:'structures',label:'Подиум · 30 × 30 см',width:.3,depth:.3,height:.03,mass:.5,color:'#b3c5e2',material:'wood',locked:false},
 {id:'pedestal-10',type:'platform',category:'structures',label:'Подставка · 10 × 10 см',width:.1,depth:.1,height:.06,mass:.18,color:'#c7b8a2',material:'wood',locked:false},
 {id:'hill-30',type:'hill',category:'structures',label:'Подъём и спуск · 30 см',width:.3,depth:.3,height:.02,mass:.4,color:'#b3c5e2',material:'wood',locked:false},
 {id:'arch-garage',type:'arch',category:'structures',label:'Арка · въезд в гараж',width:.3,depth:.12,height:.20,mass:.5,color:'#bdcad5',material:'wood',locked:false,note:'Цельный П-образный проём с закруглениями. Увеличьте глубину до 30 см, чтобы получить тоннель; стенка сзади превратит его в гараж.'},
 {id:'brick-solid',type:'brick',category:'props',label:'Керамический кирпич',width:.25,depth:.12,height:.065,mass:3.51,color:'#b56f54',material:'clay',locked:false,massEstimated:true,note:'Учебный размерный образец полнотелого кирпича 250 × 120 × 65 мм. Масса оценена по плотности 1800 кг/м³; не паспорт конкретного производителя.'},
 {id:'cup-inverted',type:'cup',category:'props',label:'Кружка · вверх дном',width:.11,depth:.08,height:.082,mass:.35,color:'#d9d9ce',material:'ceramic',locked:false,massEstimated:true,note:'Собственная размерная модель кофейной кружки с ручкой. На перевёрнутом дне — кольцевая ножка, внутренний диаметр 46 мм и глубина 4 мм для установки мяча. Это образец, а не CAD конкретной покупной кружки.'},
 {id:'book-a4',type:'book',category:'books',label:'Альбом · A4',width:.21,depth:.297,height:.012,mass:.32,color:'#af806e',material:'paper',locked:false,massEstimated:true,bookTitle:'АЛЬБОМ',note:'Условный альбом формата A4. Можно положить, поставить на ребро или использовать как подвижную перегородку.'},
 {id:'book-pocket',type:'book',category:'books',label:'Карманная книга',width:.105,depth:.165,height:.026,mass:.22,color:'#768c77',material:'paper',locked:false,massEstimated:true,bookTitle:'КНИГА',note:'Условная небольшая книга. Номинальные размеры и масса — учебный образец.'},
 {id:'book-ozhegov',type:'book',category:'books',label:'Словарь Ожегова',width:.130,depth:.205,height:.060,mass:.85,color:'#4e6384',material:'paper',locked:false,bookTitle:'СЛОВАРЬ ОЖЕГОВА',sourceUrl:'https://ast.ru/book/tolkovyy-slovar-russkogo-yazyka-044407/',note:'Размеры конкретного издания АСТ: 130 × 205 × 60 мм, 0,85 кг. Обложка условная, без воспроизведения оформления издания.'},
 {id:'book-a5',type:'book',category:'books',label:'Учебник · A5',width:.148,depth:.210,height:.018,mass:.35,color:'#79a2a0',material:'paper',locked:false,massEstimated:true,bookTitle:'УЧЕБНИК',note:'Условный размерный образец. Измерьте свою книгу и измените габариты.'},
 ...['straight','curve','cross','tjunction','diagonal','edge-corner'].flatMap((k,i)=>[tile(k,['Прямая','Поворот 90°','Перекрёсток','Т-развилка','Диагональ','Край — угол'][i]),tile(k,['Прямая','Поворот 90°','Перекрёсток','Т-развилка','Диагональ','Край — угол'][i],true)]),
 ...[['start','Старт','#56b398'],['checkpoint','Контрольная зона','#6b8deb'],['finish','Финиш','#dfaa4e']].map(([zoneType,label,color])=>({id:'zone-'+zoneType,type:'zone',category:'zones',label,zoneType,width:.3,depth:.3,height:.001,mass:0,color,locked:true,direction:null,directionTolerance:45,sequence:1,note:'Виртуальная область регистрации. Не создаёт препятствие и не меняет показания датчиков линии.'}))
];
export const FIELD_CATEGORIES={all:'Все предметы',balls:'Мячи',props:'Предметы',structures:'Рельеф и стены',books:'Книги'};
export const FIELD_MATERIALS=Object.fromEntries(Object.entries(FIELD_MATERIAL_PROFILES).map(([key,value])=>[key,value.label]));
export const FIELD_LINE_COLORS=Object.freeze([
 {value:'#252d3d',label:'Чёрный'},{value:'#ffffff',label:'Белый'},{value:'#df5a55',label:'Красный'},
 {value:'#4479cb',label:'Синий'},{value:'#4b9d71',label:'Зелёный'},{value:'#e2b441',label:'Жёлтый'}
]);
export const FIELD_PRESETS=Object.freeze([
 {id:'lab',label:'Полигон',size:'2,4 × 2,4 м',randomized:true,description:'Старт → арка → широкий разворот → три зоны → финиш. Сбоку — горка и предметы для опытов.'},
 {id:'ramp',label:'Заезд и спуск',size:'1,8 × 1,8 м',description:'Старт, плавный заезд, подиум, спуск и финиш. Высота каждого модуля — 3 см.'},
 {id:'s-line',label:'Замкнутая S-линия',size:'1,8 × 2,4 м',description:'Непрерывный контур вокруг S: четыре контрольные зоны и финиш после полного круга.'},
 {id:'line',label:'Кольцевая линия',size:'2,4 × 2,4 м',description:'Круг для настройки следования по линии. Две контрольные зоны и финиш.'},
 {id:'kegelring',label:'Кегельринг',size:'Ø 1 м · площадка 3 × 3 м',description:'Вытолкните восемь банок за нарисованный круг. Робот может пересекать его; до внешних бортиков ещё метр.'},
 {id:'pusher',label:'Мяч на кружке',size:'1,2 × 1,2 м',description:'Проверьте толкатель на неподвижной кружке. Управление сервоприводом — у предпросмотра робота.'},
 {id:'garage',label:'Гараж',size:'1,8 × 1,8 м',description:'Цельный тоннель и задняя стенка. Въезд отмечен линией, парковочное место — зоной.'},
 {id:'maze',label:'Лабиринт',size:'2,4 × 2,4 м',randomized:true,description:'Случайный проходимый лабиринт: вход снизу слева, выход сверху справа. Все стенки можно переставить.'},
 {id:'empty',label:'Пустое поле',size:'5 × 5 м',description:'Чистая площадка для своей трассы.'}
]);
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
 const massFloor=o.type==='zone'||o.type.startsWith('track-')?0:.001;o.mass=bound(raw.mass,massFloor,50,o.mass??.1);o.massMode=raw.massMode==='auto'?'auto':'manual';o.infillPercent=bound(raw.infillPercent,0,100,20);o.editLocked=!!raw.editLocked;o.referenceMass=bound(raw.referenceMass,massFloor,50,spec.mass??.1);o.referenceMaterial=FIELD_MATERIALS[raw.referenceMaterial]?raw.referenceMaterial:spec.material;o.locked=['ball','can'].includes(o.type)?false:raw.locked===undefined?o.locked:!!raw.locked;
 if(/^#[0-9a-f]{6}$/i.test(raw.color))o.color=raw.color;if(FIELD_MATERIALS[raw.material])o.material=raw.material;if(/^#[0-9a-f]{6}$/i.test(raw.lineColor))o.lineColor=raw.lineColor;if(raw.lineWidth!==undefined)o.lineWidth=bound(raw.lineWidth,.005,.08,.02);if(raw.filled!==undefined)o.filled=!!raw.filled;
 if(typeof raw.label==='string')o.label=raw.label.slice(0,80);if(o.type.startsWith('track-'))o.inverted=!!raw.inverted;
 if(o.type==='zone'){o.zoneType=['start','checkpoint','finish'].includes(raw.zoneType)?raw.zoneType:o.zoneType;o.direction=raw.direction===null||raw.direction===undefined?null:bound(raw.direction,-Math.PI*8,Math.PI*8,0);o.directionTolerance=bound(raw.directionTolerance,5,180,45);o.sequence=Math.round(bound(raw.sequence,1,99,1));o.mass=0;o.locked=true;}
 if(o.type!=='zone'&&!o.type.startsWith('track-')&&Array.isArray(raw.quaternion)&&raw.quaternion.length===4&&raw.quaternion.every(Number.isFinite)&&Array.isArray(raw.physicsPosition)&&raw.physicsPosition.length===3&&raw.physicsPosition.every(Number.isFinite)){
  const length=Math.hypot(...raw.quaternion);if(length>.000001){o.quaternion=raw.quaternion.map(v=>v/length);const centerY=bound(raw.physicsPosition[1],-5,12,0);o.physicsPosition=[o.x,centerY,o.z];o.y=centerY-(o.type==='ball'?o.radius:(o.height||0)/2);}
 }
 return o;
}
/** A reproducible layout seed is saved with the field, so a project reopens exactly. */
export function fieldPresetRandom(seed=1){let value=(Number(seed)>>>0)||1;return()=>{value+=0x6D2B79F5;let t=value;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const pointOnCircle=(radius,angle,cx=0,cz=0)=>[cx+radius*Math.sin(angle),cz+radius*Math.cos(angle)];
function circlePoints(radius,cx=0,cz=0,count=160){return Array.from({length:count+1},(_,i)=>pointOnCircle(radius,i/count*Math.PI*2,cx,cz));}
function bezier(a,b,c,d,t){const s=1-t;return [s*s*s*a[0]+3*s*s*t*b[0]+3*s*t*t*c[0]+t*t*t*d[0],s*s*s*a[1]+3*s*s*t*b[1]+3*s*t*t*c[1]+t*t*t*d[1]];}
/** One closed outline of an S-shaped ribbon, not two disconnected S strokes. */
export function closedSLinePoints(){
 const segments=[[[.42,-.72],[.1,-1.04],[-.61,-.94],[-.43,-.48]],[[-.43,-.48],[-.29,-.16],[.29,.16],[.43,.48]],[[.43,.48],[.61,.94],[-.1,1.04],[-.42,.72]]];
 const center=[];for(const segment of segments)for(let i=0;i<100;i++)center.push(bezier(...segment,i/100));center.push(segments.at(-1).at(-1));
 const normals=center.map((p,i)=>{const a=center[Math.max(0,i-1)],b=center[Math.min(center.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);return[-dz/l,dx/l];});
 const radius=.17,side=sign=>center.map((p,i)=>[p[0]+normals[i][0]*radius*sign,p[1]+normals[i][1]*radius*sign]);
 const outline=side(1),end=center.at(-1),endN=normals.at(-1),a=Math.atan2(endN[1],endN[0]);
 for(let i=1;i<=48;i++){const angle=a-Math.PI*i/48;outline.push([end[0]+radius*Math.cos(angle),end[1]+radius*Math.sin(angle)]);}
 outline.push(...side(-1).reverse().slice(1));const begin=center[0],beginN=normals[0],b=Math.atan2(-beginN[1],-beginN[0]);
 for(let i=1;i<=48;i++){const angle=b-Math.PI*i/48;outline.push([begin[0]+radius*Math.cos(angle),begin[1]+radius*Math.sin(angle)]);}
 outline[outline.length-1]=[...outline[0]];return outline;
}
function linePose(points,index){const i=(index+points.length-1)%(points.length-1),p=points[i],next=points[(i+2)%(points.length-1)];return{x:p[0],z:p[1],yaw:Math.atan2(-(next[0]-p[0]),-(next[1]-p[1]))};}
export function createFieldPresetV9(name,{seed=1}={}){
 const common={width:1.8,depth:1.8,shape:'rectangle',border:true,color:'#f1f0e9',preset:name,seed:(Number(seed)>>>0)||1,presetSeed:(Number(seed)>>>0)||1,start:{x:0,z:.65,yaw:0},checkpointOrder:true,stopAtFinish:true};let field={...common},objects=[],lines=[],program={pattern:'straight',speed:30,avoid:false};
 const random=fieldPresetRandom(seed),add=(variant,id,x,z,extra={})=>{const o=makeFieldObject(variant,id,{x,z,...extra});objects.push(o);return o;};
 const zone=(kind,id,x,z,extra={})=>add('zone-'+kind,id,x,z,{width:.22,depth:.22,...extra});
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
 }else if(name==='s-line'){
  field.depth=2.4;const pts=closedSLinePoints(),startIndex=190;const path=[...pts.slice(startIndex,-1),...pts.slice(0,startIndex+1)];
  lines=[{id:'s-line',points:path,width:.025,color:'#252d3d',closed:true}];field.start=linePose(path,0);program={pattern:'line',speed:24,avoid:false};
  zone('start','s-start',field.start.x,field.start.z,{direction:field.start.yaw,width:.16,depth:.16});
  for(let i=1;i<=4;i++){const p=linePose(path,Math.floor((path.length-1)*i/5));zone('checkpoint','s-cp'+i,p.x,p.z,{direction:null,sequence:i,width:.19,depth:.19});}
  const finish=linePose(path,path.length-24);zone('finish','s-finish',finish.x,finish.z,{direction:finish.yaw,width:.16,depth:.16});
  field.courseSource='https://cdn.robofinist.ru/files/6331/filename/Linefollowing_Beginner_3400x2400mm.pdf';field.courseNote='Собственная замкнутая S-траектория 1,8 × 2,4 м; не точная копия соревновательного полигона.';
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
 }else if(name==='maze'){
  field={...field,width:2.4,depth:2.4,start:{x:-.75,z:1.02,yaw:0}};const cols=6,rows=6,cell=.3,cells=Array.from({length:cols*rows},()=>[true,true,true,true]),visited=new Set([30]),stack=[30],passages=[];
  while(stack.length){const at=stack.at(-1),x=at%cols,z=Math.floor(at/cols),neighbours=[[x,z-1,0,2],[x+1,z,1,3],[x,z+1,2,0],[x-1,z,3,1]].filter(([nx,nz])=>nx>=0&&nx<cols&&nz>=0&&nz<rows&&!visited.has(nz*cols+nx));
   if(!neighbours.length){stack.pop();continue;}const [nx,nz,d,opposite]=neighbours[Math.floor(random()*neighbours.length)],next=nz*cols+nx;cells[at][d]=false;cells[next][opposite]=false;visited.add(next);stack.push(next);passages.push([at,next]);
  }
  cells[30][2]=false;cells[5][0]=false;let wallIndex=0;
  const wall=(x,z,rotation=0)=>add('wall-board','maze-wall-'+wallIndex++,x,z,{width:cell,depth:.018,height:.12,rotation,locked:true});
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){const c=cells[row*cols+col],x=-.75+col*cell,z=-.75+row*cell;if(c[0])wall(x,z-cell/2);if(c[3])wall(x-cell/2,z,Math.PI/2);if(row===rows-1&&c[2])wall(x,z+cell/2);if(col===cols-1&&c[1])wall(x+cell/2,z,Math.PI/2);}
  const queue=[[30]],seen=new Set([30]);let path=[];while(queue.length){const p=queue.shift(),at=p.at(-1);if(at===5){path=p;break;}for(const edge of passages){const next=edge[0]===at?edge[1]:edge[1]===at?edge[0]:null;if(next===null||seen.has(next))continue;seen.add(next);queue.push([...p,next]);}}
  zone('start','maze-start',-.75,1.02,{width:.20,depth:.20,direction:0});zone('finish','maze-finish',.75,-1.02,{width:.20,depth:.20,direction:0});
  for(let i=1;i<=3;i++){const cellId=path[Math.floor((path.length-1)*i/4)];zone('checkpoint','maze-cp'+i,-.75+(cellId%cols)*cell,-.75+Math.floor(cellId/cols)*cell,{sequence:i,width:.18,depth:.18});}
  field.maze={cols,rows,cell,passages,path,entry:30,exit:5};program={pattern:'avoid',speed:20,avoid:true};
 }else if(name==='empty'){
  field={...field,width:5,depth:5,start:{x:0,z:.7,yaw:0}};program={pattern:'straight',speed:30,avoid:false};
 }else if(name==='pusher'){
  // Generic thumbnail only. The live experiment is fitted to the selected robot's servo by createPusherExperiment.
  field={...field,width:1.2,depth:1.2,start:{x:0,z:.2,yaw:0}};add('cup-inverted','pusher-cup',0,-.15,{locked:true});add('ball-pool-50','pusher-ball',-.015,-.15,{y:.078});program={pattern:'straight',speed:0,avoid:false};
 }else return null;
 return {field,objects,lines,program};
}

const svgEscape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
/** Lightweight plan-view thumbnails use the same preset geometry as the live field. */
export function fieldPresetPreviewSVG(name,{seed=1}={}){
 const preset=createFieldPresetV9(name,{seed}),meta=FIELD_PRESETS.find(p=>p.id===name);if(!preset)return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" aria-hidden="true"><rect x="1" y="1" width="94" height="62" rx="6" fill="#f1f3f8" stroke="#d3dbea"/><path d="M15 44L37 19 58 42 81 27" fill="none" stroke="#687ca0" stroke-width="2"/></svg>';
 const {field,objects,lines}=preset,scale=Math.min(88/field.width,56/field.depth),x=v=>48+v*scale,z=v=>32+v*scale,rect=(cx,cz,w,d,fill,stroke='#7c8a9d',rotation=0)=>'<rect x="'+(x(cx)-w*scale/2).toFixed(2)+'" y="'+(z(cz)-d*scale/2).toFixed(2)+'" width="'+Math.max(.6,w*scale).toFixed(2)+'" height="'+Math.max(.6,d*scale).toFixed(2)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".5" transform="rotate('+(-rotation*180/Math.PI).toFixed(2)+' '+x(cx).toFixed(2)+' '+z(cz).toFixed(2)+')"/>';
 let body=rect(0,0,field.width,field.depth,'#f8f8f4','#cfd7e3');
 for(const l of lines){if(l.points?.length)body+='<polyline points="'+l.points.filter((_,i)=>i%3===0||i===l.points.length-1).map(p=>x(p[0]).toFixed(2)+','+z(p[1]).toFixed(2)).join(' ')+'" fill="none" stroke="'+svgEscape(l.color)+'" stroke-width="'+Math.max(.6,l.width*scale).toFixed(2)+'" stroke-linejoin="round" stroke-linecap="round"/>';}
 for(const o of objects){if(o.type==='zone'){body+=rect(o.x,o.z,o.width,o.depth,o.zoneType==='start'?'#83cbb4':o.zoneType==='finish'?'#e9c57b':'#a3b5ee','none');continue;}if(o.radius){body+='<circle cx="'+x(o.x).toFixed(2)+'" cy="'+z(o.z).toFixed(2)+'" r="'+Math.max(1,o.radius*scale).toFixed(2)+'" fill="'+svgEscape(resolveFieldAppearance(o).color)+'" stroke="#607086" stroke-width=".45"/>';continue;}body+=rect(o.x,o.z,o.width,o.depth,resolveFieldAppearance(o).color,'#718095',o.rotation||0);if(o.type==='ramp')body+='<path d="M'+x(o.x-.1).toFixed(2)+' '+z(o.z+.1).toFixed(2)+'L'+x(o.x+.1).toFixed(2)+' '+z(o.z-.1).toFixed(2)+'" stroke="#72856b" stroke-width=".6"/>';}
 const {x:rx,z:rz,yaw}=field.start;body+='<g transform="translate('+x(rx).toFixed(2)+' '+z(rz).toFixed(2)+') rotate('+(-yaw*180/Math.PI).toFixed(2)+')"><rect x="-2.2" y="-2.5" width="4.4" height="5" rx="1" fill="#596cda"/><path d="M-1.3-.5L0-2 1.3-.5" fill="none" stroke="#fff" stroke-width=".65"/></g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" role="img" aria-label="'+svgEscape(meta?.label||'Поле')+'"><title>'+svgEscape(meta?.label||'Поле')+'</title>'+body+'</svg>';
}
