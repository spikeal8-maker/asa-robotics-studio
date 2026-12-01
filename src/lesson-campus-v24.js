import {normalizeRobot} from './catalog.js';
import {createManipulatorConfig,setManipulatorTool} from './manipulator-v15.js';
import {manipulatorTaskLayoutV19,solveManipulatorTopPoseV19} from './manipulator-task-v17.js';
import {objectInkSurfaceV19} from './field-surfaces-v19.js';
import {SMART_TCRT_AO_V19} from './line-sensor-v19.js';

const levelNames=['Последовательность','Условия','Циклы','Расчёты','Регулятор'];
const lesson=(id,title,categoryPath,level,station,goal,requirements=[],extra={})=>Object.freeze({id:'v24-'+id,title,family:'mobile',controls:['simple'],requirements,minimumLines:requirements.includes('line')?2:0,categoryPath,level,levelLabel:levelNames[level-1],station,goal,paired:true,...extra});
/** Every entry names a visible start and an ordinary, editable program.
 * Course metadata is never passed to the executing motor/sensor interpreter. */
export const CAMPUS_LESSONS_V24=Object.freeze([
 lesson('forward-time','Вперёд · команды по порядку',['Колёса','По времени'],1,'A1','Проехать около 50 см вперёд и остановиться.'),
 lesson('reverse-time','Назад · команды по порядку',['Колёса','По времени'],1,'A1','Проехать около 40 см назад и остановиться.'),
 lesson('pivot-time','Поворот налево · по времени',['Колёса','Повороты'],1,'A2','Повернуться примерно на 90° налево, затем проехать 30 см.'),
 lesson('pivot-encoder','Поворот направо · энкодеры',['Колёса','Повороты'],4,'A2','Повернуться на 90° по пути колёс, затем проехать 30 см.',['motor']),
 lesson('square-sequence','Квадрат · без цикла',['Колёса','Маршруты'],1,'A2','Четыре отдельно записанные стороны по 80 см и повороты по времени.'),
 lesson('square-loop','Квадрат · повторить четыре раза',['Колёса','Маршруты'],3,'A2','Повторить сторону 80 см и поворот 90° четыре раза по энкодерам.',['motor']),
 lesson('straight-encoder','Пять метров · один энкодер',['Колёса','Точный путь'],2,'A1','Доехать от A1 до A5 по накопленному числу оборотов левого колеса.',['motor']),
 lesson('straight-sync','Пять метров · выравнивание колёс',['Колёса','Точный путь'],5,'A1','Пройти 5 м, сравнивая два энкодера и изменяя мощности моторов.',['motor']),
 lesson('line-single','Один датчик · две команды',['Линия','Условия'],2,'B1','Левый датчик стоит на правом краю линии: если темно — повернуть вправо, иначе влево.',['reflection','motor'],{minimumLines:1}),
 lesson('line-digital','Два датчика · логические условия',['Линия','Условия'],2,'B1','Выбирать направление только по двум ответам «линия/фон», без формулы управления.',['line','motor']),
 lesson('line-threshold','Два датчика · порог отражения',['Линия','Условия'],2,'B1','Сравнивать отражение с порогом 500 из 1000 и выбирать одну из трёх пар мощностей.',['reflection','line','motor']),
 lesson('line-p','Линия · пропорциональный регулятор',['Линия','Регуляторы'],4,'B1','Вычислять ошибку двух датчиков и поправку Kp × ошибка.',['reflection','line','motor']),
 lesson('line-pd','Линия · P и изменение ошибки',['Линия','Регуляторы'],5,'B1','Добавить к пропорциональной поправке изменение ошибки между отсчётами.',['reflection','line','motor']),
 lesson('line-stripe','Линия · подтверждение стоп-полосы',['Линия','Финиш'],3,'B1','Пройти плавную S-линию и подтвердить поперечную полосу несколькими чтениями.',['reflection','line']),
 lesson('range-stop','Дальномер · одно условие',['Дальномер','Остановка'],2,'C1','Ехать к стенке до показания 15 см, затем остановить оба мотора.',['distance']),
 lesson('range-slow','Дальномер · две скорости',['Дальномер','Остановка'],2,'C1','Перейти на малую мощность при 45 см и остановиться при 15 см.',['distance']),
 lesson('wall-if','Вдоль стены · три состояния',['Дальномер','Вдоль стены'],2,'D1','Боковой дальномер: ближе 25 см — отвернуть, дальше 29 см — приблизиться, иначе прямо.',['distance','motor'],{sideRange:true}),
 lesson('wall-p','Вдоль стены · коэффициент',['Дальномер','Вдоль стены'],4,'D1','Удерживать около 27 см до правой стены пропорциональной поправкой.',['distance','motor'],{sideRange:true}),
 lesson('obstacle-bypass','Объезд · датчик и повороты',['Дальномер','Объезд'],4,'D2','Обнаружить стенку, объехать её справа и остановиться за ней.',['distance','motor']),
 lesson('push-cube','Кубик 5 см · толкание корпусом',['Предметы','Толкание'],2,'E1','Подъехать к номинальному кубику 5 см и переместить его в синюю рамку.',['motor']),
 lesson('ball-gate','Мяч · провести через ворота',['Предметы','Толкание'],4,'E2','Толкнуть мяч через широкий проём и остановиться после ворот.',['motor']),
 lesson('push-can','Банка · аккуратное перемещение',['Предметы','Толкание'],4,'E3','Переместить пустую банку малой мощностью в отмеченную область.',['motor']),
 lesson('ball-tennis','Теннисный мяч · через ворота',['Предметы','Разные мячи'],3,'E2','Прокатить теннисный мяч через ворота и отъехать, чтобы он остановился в рамке.',['motor'],{payloadVariant:'ball-tennis',preferredPreset:'campus-objects-v24'}),
 lesson('ball-football','Футбольный мяч · большой предмет',['Предметы','Разные мячи'],4,'E2','Толкнуть футбольный мяч через широкий проём; сравнить его ход с лёгким мячом для бассейна.',['motor'],{payloadVariant:'ball-football-5',preferredPreset:'campus-objects-v24'}),
 lesson('maze-range','Лабиринт · два поворота по датчику',['Лабиринт','Условия и энкодеры'],4,'G1','Доехать до трёх стенок по дальномеру; между ними выполнить правый и левый повороты по энкодеру.',['distance','motor'],{preferredPreset:'campus-maze-v24'}),
 lesson('levels-encoder','Два яруса · путь по энкодеру',['Рельеф','Многоуровневый маршрут'],2,'H1','Проехать последовательные ярусы 10 и 20 см, спуститься на пол и остановиться по пути колёс.',['motor'],{preferredPreset:'campus-levels-v24'}),
 lesson('levels-line','Два яруса · линия на поверхностях',['Рельеф','Многоуровневый маршрут'],5,'H1','Пройти линию на земле, заездах и двух ярусах; спуститься и остановиться по энкодеру.',['reflection','line','motor'],{preferredPreset:'campus-levels-v24'}),
 lesson('campus-mission','Испытательная миссия · линия, ярусы, груз',['Полигон','Составная миссия'],5,'H1','Пройти линию и два яруса, толкнуть кубик в рамку, отъехать, повернуть вправо и остановиться перед стенкой по дальномеру.',['reflection','line','motor','distance']),
 ...[7,10,15,20].map((degrees,index)=>lesson('slope-'+degrees,'Заезд, площадка, спуск · '+degrees+'°',['Рельеф','Испытания'],degrees<15?2:4,'F'+(index+1),degrees<20?'Пройти заезд, площадку и спуск, затем остановиться по пути колёс.':'Проверить предел: время ограничено, выводятся обороты. Пробуксовка не доказывает движение; 20° не обещаны как проходимые.',['motor'],{degrees,stress:degrees===20})),
 lesson('arm-joints','Суставы · последовательность поз',['Манипулятор','Основы'],1,'M1','Основание и плечо проходят видимую последовательность безопасных углов.',[],{family:'arm',task:'joints'}),
 lesson('arm-grip','Схват · повторить цикл',['Манипулятор','Основы'],3,'M1','Три цикла раскрытия и закрытия захвата с паузами.',[],{family:'arm',task:'grip'}),
 lesson('arm-one','Один кубик · подход и перенос',['Манипулятор','Предметы'],1,'M1','Подойти, включить присоску, поднять кубик 2 см, перенести и отпустить в цель.',[],{family:'arm',task:'one'}),
 lesson('arm-two','Два кубика · полный маршрут',['Манипулятор','Предметы'],1,'M1','Последовательно перенести кубики 2 и 5 см в соответствующие зоны.',[],{family:'arm',task:'transfer'}),
 lesson('arm-sort','Три размера · раскладка',['Манипулятор','Предметы'],4,'M1','Разложить номинальные кубики 2, 3 и 5 см по размеченным местам.',[],{family:'arm',task:'sort'}),
 lesson('arm-draw','Перо · контур по точкам',['Манипулятор','Рисование'],4,'M1','Подвести перо к контуру, включить след, пройти точки и поднять инструмент.',[],{family:'arm',task:'draw'})
].map(item=>{
 const compatibleFields=item.family==='arm'?[{id:'campus-arm-articulated-v24',label:'Мастерская · угловой'},{id:'campus-arm-parallel-v24',label:'Мастерская · параллельный'}]:[{id:'campus-v24',label:'Большой испытательный полигон · 10 × 10'},...(item.station.startsWith('E')?[{id:'campus-objects-v24',label:'Предметы и разные мячи'}]:item.station==='G1'?[{id:'campus-maze-v24',label:'Учебный лабиринт · два поворота'}]:item.station==='H1'?[{id:'campus-levels-v24',label:'Многоуровневый маршрут · 10 и 20 см'}]:[])];
 const preparation='Пример загружает своё поле и старт '+item.station+'. '+(item.family==='arm'?'Используется выбранная геометрия манипулятора.':'Разброс моторов устанавливается в 0%; нужные датчики добавляются явно.')+(item.sideRange?' Дальномер поворачивается вправо.':'');
 return Object.freeze({...item,compatibleFields:Object.freeze(compatibleFields.map(field=>Object.freeze(field))),preparation,description:item.levelLabel+'. Старт '+item.station+'. '+item.goal+' Совместимые поля: '+compatibleFields.map(field=>'«'+field.label+'»').join(', ')+'. '+preparation});
}));

export const CAMPUS_PRESETS_V24=Object.freeze([
 Object.freeze({id:'campus-v24',label:'Большой испытательный полигон · 10 × 10',size:'10 × 10 м',lessonId:'v24-campus-mission',description:'Составная миссия H1: линия → ярусы 10/20 см → толкание кубика → стоп по дальномеру. Отдельно: путь 5 м, квадрат, S-линия, стенки, лабиринт, мячи, банки, книги и уклоны 7/10/15/20°.'}),
 Object.freeze({id:'campus-objects-v24',label:'Предметы и разные мячи',size:'3,6 × 2,6 м',lessonId:'v24-ball-gate',description:'Три дорожки: кубик 5 см, мяч через ворота и пустая банка. Рядом — мячи 40/50/67/220/242 мм. Примеры сравнивают лёгкий, теннисный и футбольный мячи; все предметы реагируют на контакт.'}),
 Object.freeze({id:'campus-maze-v24',label:'Учебный лабиринт · два поворота',size:'2,8 × 3 м',lessonId:'v24-maze-range',description:'Три прямых участка, два поворота и тупик. Дальномер находит стенки, энкодеры ограничивают повороты. Маршрут полностью виден в программе.'}),
 Object.freeze({id:'campus-levels-v24',label:'Многоуровневый маршрут · 10 и 20 см',size:'1,4 × 8,8 м',lessonId:'v24-levels-line',description:'Два последовательных яруса, четыре заезда/спуска около 7°, линия на каждой поверхности. После съезда — кубик, цель и стенка для продолжения своей программы. Нижнего проезда под настилом нет.'}),
 Object.freeze({id:'campus-arm-articulated-v24',label:'Мастерская · угловой',size:'Круглый стол · Ø 1,2 м',lessonId:'v24-arm-one',description:'Суставы, захват, перенос и рисунок. Пример выбирает предметы и цель в досягаемости руки.'}),
 Object.freeze({id:'campus-arm-parallel-v24',label:'Мастерская · параллельный',size:'Круглый стол · Ø 1,2 м',lessonId:'v24-arm-one',description:'Последовательности действий, циклы, перенос трёх номинальных размеров и рисунок.'})
]);
export const CAMPUS_STARTS_V24=Object.freeze({
 A1:{x:-4.1,z:4,yaw:0},A2:{x:-2.8,z:3.8,yaw:0},B1:{x:0,z:4,yaw:0},C1:{x:-4.1,z:-1.8,yaw:0},D1:{x:-1.945,z:-1.35,yaw:0},D2:{x:2.1,z:1.8,yaw:0},
 E1:{x:2.1,z:4,yaw:0},E2:{x:3.05,z:4,yaw:0},E3:{x:4,z:4,yaw:0},F1:{x:.2,z:-1.2,yaw:0},F2:{x:1.3,z:-1.2,yaw:0},F3:{x:2.4,z:-1.2,yaw:0},F4:{x:3.5,z:-1.2,yaw:0},G1:{x:-3.35,z:2.25,yaw:0},H1:{x:-.75,z:4,yaw:0}
});
export function campusLessonDefinitionV24(id){return CAMPUS_LESSONS_V24.find(item=>item.id===id)||null;}
export function campusPresetDefinitionV24(id){return CAMPUS_PRESETS_V24.find(item=>item.id===id)||null;}
export function campusDefaultLessonV24(id){return campusPresetDefinitionV24(id)?.lessonId||null;}

/** Explicit lesson selection prepares the visible sensors; loading an arbitrary
 * saved field never invokes this function or changes an authored assembly. */
export function prepareCampusRobotV24(robot,id,{kind}={}){
 const definition=campusLessonDefinitionV24(id);if(!definition)return robot;
 if(definition.family==='arm'){
  const configuration=createManipulatorConfig(robot.manipulator||kind||'articulated');
  robot.manipulator=configuration;robot.manipulator.speed=60;
  const task=campusArmLayoutV24(id,configuration);setManipulatorTool(robot,task.tool);
  robot.manipulator.angles=[...task.startAngles];robot.manipulator.targets=[...task.startAngles];
 }else{
  delete robot.manipulator;robot.parts||={};robot.placements||={};
  robot.driveModel={...(robot.driveModel||{}),mismatchPercent:0};
  if(definition.requirements.includes('distance')&&!robot.parts.sensor)robot.parts.sensor='sensor-hcsr04';
  if(definition.requirements.includes('line')||definition.requirements.includes('reflection')){
   robot.parts.lineSensor=SMART_TCRT_AO_V19.id;robot.lineSensorCount=2;
   robot.lineSensorLayout='terrain';robot.roundLineLayout='terrain';delete robot.placements.lineSensor;
  }
  if(robot.parts.sensor){robot.placements.sensor={...(robot.placements.sensor||{}),rotation:definition.sideRange?-Math.PI/2:0};}
 }
 return normalizeRobot(robot);
}

function rectangleLine(id,x,z,width,depth,color='#94a6c0',lineWidth=.006){return{id,points:[[x-width/2,z-depth/2],[x+width/2,z-depth/2],[x+width/2,z+depth/2],[x-width/2,z+depth/2],[x-width/2,z-depth/2]],closed:true,color,width:lineWidth,surface:{kind:'ground'}};}
const textLine=(id,text,x,z,fontSize=.09,color='#60728e')=>({id,text,x,z,fontSize,color,rotation:0,surface:{kind:'ground'}});
export function campusLinePointsV24(){return Array.from({length:161},(_,index)=>{const t=index/160;return[.18*Math.sin(t*Math.PI*2)*(Math.sin(t*Math.PI)**2),4.15-3.3*t];});}
export function campusLessonGoalV24(id){
 const item=campusLessonDefinitionV24(id);if(!item||item.family==='arm')return null;const start={...CAMPUS_STARTS_V24[item.station]};
 if(id==='v24-forward-time')return{x:start.x,z:3.5,width:.5,depth:.5};
 if(id==='v24-reverse-time')return{x:start.x,z:4.4,width:.5,depth:.4};
 if(id==='v24-pivot-time')return{x:start.x-.30,z:start.z,width:.45,depth:.45};
 if(id==='v24-pivot-encoder')return{x:start.x+.30,z:start.z,width:.45,depth:.45};
 if(id.startsWith('v24-square'))return{x:start.x,z:start.z,width:.45,depth:.45};
 if(id.startsWith('v24-straight'))return{x:start.x,z:-1,width:.45,depth:.45};
 if(id.startsWith('v24-line'))return{x:0,z:1.02,width:.65,depth:.50};
 if(id.startsWith('v24-range'))return{x:-4.1,z:-3.98,width:.5,depth:.5};
 if(id.startsWith('v24-wall'))return{x:start.x,z:-4.15,width:.65,depth:.5};
 if(id==='v24-obstacle-bypass')return{x:2.1,z:-.10,width:.55,depth:.55};
 if(item.station.startsWith('E'))return{x:start.x,z:3.27,width:.5,depth:.4};
 if(item.station==='G1')return{x:-1.75,z:.52,width:.60,depth:.55};
 if(item.station==='H1')return id==='v24-campus-mission'?{x:-.47,z:-3.58,width:.4,depth:.45}:{x:start.x,z:-2.70,width:.55,depth:.3};
 if(item.degrees)return{x:start.x,z:-4,width:.55,depth:.50};
 return null;
}

export function campusArmLayoutV24(id,input='articulated'){
 const definition=campusLessonDefinitionV24(id);if(!definition||definition.family!=='arm')return null;
 const task=definition.task,configuration=createManipulatorConfig(input),layout=structuredClone(manipulatorTaskLayoutV19(configuration,task==='draw'?'draw':task==='sort'?'sort':'transfer'));
 layout.instruction=definition.goal;layout.task=task;
 if(task==='joints'||task==='grip'){layout.items=[];layout.drawing=null;layout.tool='gripper';}
 if(task==='one')layout.items=layout.items.slice(0,1);
 if(task==='sort')layout.items=layout.items.map((item,index)=>{
  const size=[.05,.02,.03][index],pose=(point,height)=>solveManipulatorTopPoseV19(configuration,{...point,height,tool:'suction'});
  return{...item,id:'foam-'+Math.round(size*1000),size,mass:35*size**3,label:'Кубик '+Math.round(size*100)+' см',goalDiameter:Math.max(.06,size*1.9),pickup:pose(item.source,size),approach:pose(item.source,size+.065),release:pose(item.target,size),aboveTarget:pose(item.target,size+.065)};
 });
 return layout;
}

export function createCampusLessonSceneV24(id,makeObject,{robot={},preset}={}){
 const definition=campusLessonDefinitionV24(id);if(!definition)return null;
 if(definition.family==='arm'){
  const kind=robot.manipulator?.kind||'articulated',layout=campusArmLayoutV24(id,robot.manipulator||kind),objects=[],lines=[];
  for(const [index,item]of layout.items.entries()){objects.push(makeObject(item.id,item.cubeId,{x:item.source.x,z:item.source.z,color:item.color,label:item.label,suctionSurface:'sealed-top'}));objects.push(makeObject('zone-checkpoint',item.goalId,{x:item.target.x,z:item.target.z,width:item.goalDiameter,depth:item.goalDiameter,label:item.label,sequence:index+1,inkEnabled:false,color:item.color}));}
  if(layout.drawing)lines.push({id:'campus-arm-guide',points:layout.drawing.vertices.map(point=>[point.x,point.z]),width:.003,color:'#aebbd2',surface:{kind:'ground'},role:'arm-draw-guide'});
  lines.push(textLine('campus-arm-title','M1 · '+definition.title,0,.43,.025));
  lines.push({id:'campus-arm-ring',points:Array.from({length:97},(_,index)=>[.525*Math.cos(index*Math.PI/48),.525*Math.sin(index*Math.PI/48)]),closed:true,width:.004,color:'#a9bbd4',surface:{kind:'ground'}});
  return{field:{width:1.2,depth:1.2,diameter:1.2,shape:'circle',border:true,color:'#fafaf6',boundaryWidth:.014,boundaryColor:'#526b92',gridStep:.1,preset:'campus-arm-'+kind+'-v24',start:{x:0,z:0,yaw:0},checkpointOrder:false,stopAtFinish:false,robotEditLocked:true,courseNote:definition.description},objects,lines,program:{pattern:'empty',exampleId:id,control:'simple',speed:0,avoid:false},lesson:definition,armLayout:layout};
 }
 const objects=[],lines=[],add=(variant,name,x,z,extra={})=>{const item=makeObject(variant,name,{x,z,...extra});if(!item)throw Error('Неизвестная деталь полигона: '+variant);objects.push(item);return item;};
 const start={...CAMPUS_STARTS_V24[definition.station]},goal=campusLessonGoalV24(id);
 if(id==='v24-line-single')start.x=robot.parts?.chassis==='chassis-round-160'?.0325:.035;
 const field={width:10,depth:10,shape:'rectangle',border:true,color:'#fafaf6',surface:'white',gridStep:.1,tileSize:.3,preset:'campus-v24',start,checkpointOrder:true,stopAtFinish:false,robotEditLocked:true,courseNote:definition.title+'. Старт '+definition.station+'. '+definition.goal+' A1 — 5 м; A2 — квадрат; B1 — линия; C1 — стенка; D1 — вдоль стены; D2 — объезд; E1/E2/E3 — предметы; F1…F4 — уклоны; G1 — лабиринт; H1 — два яруса и составная миссия.'};
 for(const [name,pose]of Object.entries(CAMPUS_STARTS_V24)){
  lines.push(rectangleLine('campus-marker-'+name,pose.x,pose.z,.32,.32,'#b8d1c8',.006),textLine('campus-marker-label-'+name,name,pose.x-.28,pose.z,.07,'#397e69'));
 }
 for(const [index,[name,x,z]]of [['A · ПУТЬ 5 М',-4.1,4.65],['A2 · КВАДРАТ',-2.4,4.65],['B · ЛИНИЯ',0,4.65],['C · ДАЛЬНОМЕР',-4.1,-1.4],['D · СТЕНА',-2.1,-.9],['E · ПРЕДМЕТЫ',3.05,4.65],['F · РЕЛЬЕФ',1.8,-.65]].entries())lines.push(textLine('campus-title-'+index,name,x,z,.085));
 // Pale orientation ink is sensed normally. It is deliberately lighter than
 // the lesson's dark-line threshold and stays outside the driving corridors.
 lines.push({id:'campus-five-metres',points:[[-4.55,4],[-4.55,-1]],width:.004,color:'#8c9bb0',surface:{kind:'ground'}});
 for(let metre=0;metre<=5;metre++)lines.push({id:'campus-ruler-'+metre,points:[[-4.62,4-metre],[-4.48,4-metre]],width:.004,color:'#8c9bb0',surface:{kind:'ground'}},textLine('campus-ruler-label-'+metre,String(metre)+' м',-4.78,4-metre,.05));
 lines.push(rectangleLine('campus-square',-2.4,3.4,.8,.8,'#b0bfd2',.004));
 lines.push({id:'campus-line',points:campusLinePointsV24(),width:.025,color:'#252d3d',surface:{kind:'ground'}},{id:'campus-line-stop',points:[[-.22,.92],[.22,.92]],width:.04,color:'#252d3d',surface:{kind:'ground'},role:'stop-stripe'});
 add('wall-board','campus-range-wall',-4.1,-4.35,{width:.8,depth:.025,height:.2,locked:true});
 add('wall-board','campus-side-wall',-1.62,-2.95,{width:.025,depth:3.4,height:.20,locked:true});
 add('wall-board','campus-bypass-wall',2.1,.8,{width:.45,depth:.08,height:.18,locked:true});
 add('foam-50','campus-cube',2.1,3.70);
 add(definition.payloadVariant||'ball-pool-70','campus-ball',3.05,3.70);
 add('arch-garage','campus-gate',3.05,3.30,{width:.55,depth:.16,height:.27,locked:true});
 add('can-330-empty','campus-can',4,3.70);
 for(const [name,x]of [['cube',2.1],['ball',3.05],['can',4]])lines.push(rectangleLine('campus-target-'+name,x,3.12,.52,.40,'#4479cb',.006));
 for(const [index,degrees]of [7,10,15,20].entries()){
  const x=CAMPUS_STARTS_V24['F'+(index+1)].x,run=.7,height=run*Math.tan(degrees*Math.PI/180),up=add('ramp-30','campus-up-'+degrees,x,-2.05,{width:.65,depth:run,height,locked:true,label:'Заезд '+degrees+'°'}),top=add('platform-30','campus-top-'+degrees,x,-2.6,{width:.65,depth:.4,height,locked:true,label:'Площадка '+degrees+'°'}),down=add('ramp-30','campus-down-'+degrees,x,-3.15,{width:.65,depth:run,height,rotation:Math.PI,locked:true,label:'Спуск '+degrees+'°'});
  for(const [part,a,b]of [[up,-1.7,-2.4],[top,-2.4,-2.8],[down,-2.8,-3.5]])lines.push({id:'campus-route-'+part.id,points:Array.from({length:25},(_,i)=>[x,a+(b-a)*i/24]),width:.025,color:'#252d3d',surface:objectInkSurfaceV19(part)});
  lines.push({id:'campus-ramp-approach-'+degrees,points:[[x,-1.2],[x,-1.7]],width:.025,color:'#252d3d',surface:{kind:'ground'}},{id:'campus-ramp-exit-'+degrees,points:[[x,-3.5],[x,-4.2]],width:.025,color:'#252d3d',surface:{kind:'ground'}},textLine('campus-slope-title-'+degrees,degrees+'°',x,-4.45,.10));
 }
 // A small, physically enclosed maze: its known route is explained by the
 // editable program. Walls and sensor readings determine each straight leg.
 add('wall-board','campus-maze-left',-3.72,1.35,{width:.025,depth:2.6,height:.20,locked:true});
 add('wall-board','campus-maze-right',-1.33,1.35,{width:.025,depth:2.6,height:.20,locked:true});
 for(const [name,z]of [['north',.0375],['south',2.6625]])add('wall-board','campus-maze-'+name,-2.525,z,{width:2.415,depth:.025,height:.20,locked:true});
 add('wall-board','campus-maze-turn-wall',-3.07875,1.28,{width:1.2575,depth:.025,height:.20,locked:true});
 add('wall-board','campus-maze-dead-end',-2.45,.37,{width:.025,depth:.64,height:.20,locked:true});
 lines.push(textLine('campus-maze-title','G · ЛАБИРИНТ',-2.525,2.85,.08));
 // Sequential levels have no crossing/underpass. Every transition meets an
 // actual supporting surface at the same height; the line is surface-bound.
 const levelParts=[
  ['up-1','ramp-30',2.1,.8,.1,0,0,2.5,1.7],
  ['deck-1','platform-30',1.45,.5,.1,0,0,1.7,1.2],
  ['up-2','ramp-30',.8,.8,.1,.1,0,1.2,.4],
  ['deck-2','platform-30',-.05,.9,.2,0,0,.4,-.5],
  ['down-2','ramp-30',-.9,.8,.1,.1,Math.PI,-.5,-1.3],
  ['deck-down-1','platform-30',-1.45,.3,.1,0,0,-1.3,-1.6],
  ['down-1','ramp-30',-2,.8,.1,0,Math.PI,-1.6,-2.4]
 ];
 for(const [name,variant,z,depth,height,y,rotation,a,b]of levelParts){
  const part=add(variant,'campus-level-'+name,-.75,z,{width:.65,depth,height,y,rotation,locked:true,label:name.startsWith('deck')?'Ярус '+Math.round((height+y)*100)+' см':'Плавный заезд / съезд · 7°'});
  lines.push({id:'campus-level-line-'+name,points:Array.from({length:33},(_,i)=>[-.75,a+(b-a)*i/32]),width:.025,color:'#252d3d',surface:objectInkSurfaceV19(part)});
 }
 lines.push({id:'campus-level-approach',points:Array.from({length:81},(_,i)=>{const t=i/80;return[-.75+.065*Math.sin(t*Math.PI*2)*Math.sin(t*Math.PI)**2,4.15-1.65*t];}),width:.025,color:'#252d3d',surface:{kind:'ground'}},
  {id:'campus-level-exit',points:[[-.75,-2.4],[-.75,-4.05]],width:.025,color:'#252d3d',surface:{kind:'ground'}},
  textLine('campus-level-title','H · ДВА ЯРУСА',-.85,4.32,.065),
  textLine('campus-level-height-1','10 см',-1.11,1.45,.045),textLine('campus-level-height-2','20 см',-1.11,-.05,.045),
  rectangleLine('campus-level-cargo-target',-.75,-3.80,.45,.45,'#4479cb',.006));
 add('foam-50','campus-level-cargo',-.75,-3.10,{label:'Груз миссии · кубик 5 см'});
 add('wall-board','campus-level-stop-wall',-.20,-3.65,{width:.025,depth:.8,height:.2,locked:true,label:'После груза: вправо и стоп по дальномеру'});
 const exhibits=['ball-pool-50','ball-table-tennis','ball-tennis','ball-basketball-7','ball-football-5','can-330-full','can-500-empty','can-500-full','foam-20','foam-30','block-wood','cup-inverted','hill-30','pedestal-10','book-a4','book-pocket','book-ozhegov','book-a5','brick-solid'];
 exhibits.forEach((variant,index)=>add(variant,'campus-sample-'+variant,4.62,4.5-index*.5,{locked:['ramp','platform','hill'].includes(makeObject(variant,'sample').type)}));
 lines.push(textLine('campus-samples-title','ОБРАЗЦЫ',4.6,4.85,.055));
 // Only this task's course zones participate in its result. Other starts above
 // are ordinary guide ink, so unrelated checkpoints cannot block its finish.
 add('zone-start','campus-active-start',start.x,start.z,{width:.32,depth:.32,direction:start.yaw,inkEnabled:false,label:'Старт '+definition.station});
 if(id.startsWith('v24-square'))for(const [index,[x,z]]of [[start.x,start.z-.8],[start.x+.8,start.z-.8],[start.x+.8,start.z]].entries())add('zone-checkpoint','campus-square-checkpoint-'+index,x,z,{width:.4,depth:.4,sequence:index+1,inkEnabled:false,label:'Угол '+(index+1)});
 if(definition.station==='G1')for(const [index,[x,z]]of [[-3.35,1.68],[-1.75,1.68]].entries())add('zone-checkpoint','campus-maze-checkpoint-'+index,x,z,{width:.55,depth:.6,sequence:index+1,inkEnabled:false,label:'Поворот '+(index+1)});
 if(definition.station==='H1')for(const [index,[z,y]]of [[1.45,.1],[-.05,.2],[-2.45,0]].entries())add('zone-checkpoint','campus-level-checkpoint-'+index,-.75,z,{y,width:.55,depth:index===2?.3:.4,sequence:index+1,inkEnabled:false,label:['Первый ярус','Второй ярус','Съезд на пол'][index]});
 if(goal)add('zone-finish','campus-active-finish',goal.x,goal.z,{width:goal.width,depth:goal.depth,inkEnabled:false,label:'Цель '+definition.station});
 const scene={field,objects,lines,program:{pattern:'empty',exampleId:id,control:'simple',speed:30,avoid:false},lesson:definition};
 return compactCampusSceneV24(scene,campusPresetDefinitionV24(preset)?preset:definition.preferredPreset);
}

/** Compact fields reuse the authored solids, paint and tasks. This changes
 * only the initial scene coordinates, never the robot while it is running. */
function compactCampusSceneV24(scene,preset){
 const definitions={
  'campus-objects-v24':{x:3.15,z:3.55,width:3.6,depth:2.6,object:id=>/^campus-(cube|ball|gate|can)$/.test(id)||id.startsWith('campus-sample-ball-'),line:id=>id.startsWith('campus-target-')||id.startsWith('campus-marker-E')||id.startsWith('campus-marker-label-E')||id==='campus-title-5'},
  'campus-maze-v24':{x:-2.525,z:1.35,width:2.8,depth:3,object:id=>id.startsWith('campus-maze-'),line:id=>id.startsWith('campus-maze-')||id==='campus-marker-G1'||id==='campus-marker-label-G1'},
  'campus-levels-v24':{x:-.75,z:0,width:1.4,depth:8.8,object:id=>id.startsWith('campus-level-'),line:id=>id.startsWith('campus-level-')||id==='campus-marker-H1'||id==='campus-marker-label-H1'}
 };
 const layout=definitions[preset];if(!layout)return scene;
 // A mismatched field choice is never allowed to discard this lesson's start.
 const expected=scene.lesson.station.startsWith('E')?'campus-objects-v24':scene.lesson.station==='G1'?'campus-maze-v24':scene.lesson.station==='H1'?'campus-levels-v24':null;
 if(expected!==preset)return scene;
 scene.objects=scene.objects.filter(object=>layout.object(object.id)||object.id.startsWith('campus-active-'));
 for(const object of scene.objects){object.x-=layout.x;object.z-=layout.z;}
 scene.lines=scene.lines.filter(line=>layout.line(line.id));
 for(const line of scene.lines){
  if(line.points)line.points=line.points.map(point=>[point[0]-layout.x,point[1]-layout.z]);
  if(Number.isFinite(line.x))line.x-=layout.x;if(Number.isFinite(line.z))line.z-=layout.z;
  if(line.surface?.anchor){line.surface.anchor.x-=layout.x;line.surface.anchor.z-=layout.z;}
 }
 Object.assign(scene.field,{preset,width:layout.width,depth:layout.depth,start:{...scene.field.start,x:scene.field.start.x-layout.x,z:scene.field.start.z-layout.z}});
 return scene;
}

export function createCampusPresetV24(name,makeObject,{robot}={}){
 const id=campusDefaultLessonV24(name)||name;if(!campusLessonDefinitionV24(id))return null;
 const selected=robot||{};
 if(name==='campus-arm-parallel-v24'||name==='campus-arm-articulated-v24')return createCampusLessonSceneV24(id,makeObject,{robot:{...selected,manipulator:createManipulatorConfig(name==='campus-arm-parallel-v24'?'parallel':'articulated')}});
 return createCampusLessonSceneV24(id,makeObject,{robot:selected,preset:name});
}
