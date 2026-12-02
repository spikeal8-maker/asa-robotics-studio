import {templateProgramV19,templateArmProgramV15} from './program-runtime-v14.js';
import {programSensorCapabilitiesV20} from './manipulator-inputs-v20.js';
import {LESSON_FIELDS_V22,lessonDefinitionV22,lessonProgramWorkspaceV22} from './lesson-fields-v22.js';
import {CAMPUS_LESSONS_V24,campusLessonDefinitionV24} from './lesson-campus-v24.js';
import {programLessonWorkspaceV24} from './program-lessons-v24.js';
import {programExampleDetailsV25} from './program-example-details-v25.js';

const field=(id,label)=>Object.freeze({id,label});
const emptyFields=[field('empty','Пустое поле')],lineFields=[field('line','Кольцевая линия')],armFields=[field('arm-articulated','Угловой · кубики'),field('arm-parallel','Параллельный · кубики'),field('arm-articulated-long','Длиннорычажный · кубики')];
const compatibility={
 avoid:{fields:[field('garage','Гараж'),field('empty','Пустое поле')],start:'На свободном участке перед стенкой; дальномер направлен вперёд. На пустом поле сначала добавьте препятствие. Это реакция на препятствие, а не готовое решение любого лабиринта.'},
 line:{fields:lineFields,start:'На линии у стартовой метки, два датчика по её сторонам. Подберите скорость и коэффициент для своей сборки.'},
 'line-analog-one':{fields:lineFields,start:'Поставьте левый датчик на правый край линии, нос робота — по направлению трассы.'},
 'line-digital':{fields:lineFields,start:'На стартовой метке, линия между двумя датчиками. Проверьте их порог по светлому и тёмному участкам.'},
 square:{fields:emptyFields,start:'В центре поля, носом к верхнему краю; оставьте не менее 1,5 м свободного места впереди и справа. Время поворота зависит от сборки.'},
 'keyboard-drive':{fields:[field('campus-v24','Большой испытательный полигон · 10 × 10'),...emptyFields],start:'Любая свободная отмеченная площадка. Двигайтесь клавишами или экранными стрелками; препятствия остаются физическими.'},
 'pointer-drive':{fields:[field('campus-v24','Большой испытательный полигон · 10 × 10'),...emptyFields],start:'Любая свободная площадка; указатель в центре, движение запускается его отклонением.'},
 'distance-stop':{fields:[field('lesson-distance','Стоп перед стенкой')],start:'Верните робота на штатный старт поля, дальномер — вперёд к стенке. Этот старый пример сам поле не меняет.'},
 'encoder-one-turn':{fields:emptyFields,start:'В центре поля, не менее 50 см свободного места перед роботом.'},
 'drive-ramp':{fields:emptyFields,start:'В центре свободного поля, носом к верхнему краю; требуется 1,5 м свободного прямого пути. Здесь разгон моторов, рельеф не нужен.'},
 'line-stop':{fields:[field('lab','Полигон')],start:'На штатном старте линии; поперечная чёрная полоса служит сигналом остановки. Два аналоговых датчика установлены по сторонам линии.'},
 'led-blink':{fields:emptyFields,start:'Робот неподвижен; переключите управление в Arduino. Положение на поле на мигание D13 не влияет.'},
 arm:{fields:armFields,start:'Домашняя поза выбранного манипулятора, рядом с кистью свободное место.'},
 'arm-wave':{fields:armFields,start:'Домашняя поза; перед запуском освободите область движения плеча и кисти.'},
 'arm-grip':{fields:armFields,start:'Домашняя поза с клешнёй. Для опыта с предметом предварительно поместите его между губками.'},
 'arm-keyboard':{fields:armFields,start:'Домашняя поза; управление суставами с клавиатуры или экранных стрелок.'},
 'arm-pointer':{fields:armFields,start:'Домашняя поза, указатель в центре поля; проверьте свободное пространство вокруг кисти.'},
 'arm-distance':{fields:armFields,start:'Неподвижный манипулятор с дальномером на кисти; поставьте предмет перед лучом датчика.'}
};
const example=(id,title,family,controls=['simple'],requirements=[],minimumLines=0,description='')=>{
 const paired=LESSON_FIELDS_V22.find(item=>item.id===id),info=paired?{fields:[field(id,paired.label)],start:'Сначала выберите поле «'+paired.label+'» в галерее и верните робота на штатный старт. Этот пример меняет только программу. После изменения сборки проверьте колёса и датчики.'}:compatibility[id];
 if(!info)throw Error('Не указано совместимое поле примера: '+id);
 const compatibleFields=Object.freeze(info.fields),preparation=info.start;
 return Object.freeze({id,title,family,controls,requirements,minimumLines,compatibleFields,preparation,programDescription:description,description:description+' Совместимые поля: '+compatibleFields.map(item=>'«'+item.label+'»').join(', ')+'. Старт: '+preparation});
};
export const PROGRAM_EXAMPLES_V21=Object.freeze([
  example('avoid','Объезд препятствия','mobile',['simple','arduino'],['distance'],0,'Робот реагирует на показание установленного дальномера.'),
  example('line','Линия · два аналоговых датчика','mobile',['simple','arduino'],['line'],2,'Для простого режима нужны два аналоговых датчика AO. В Arduino используются входы выбранной сборки.'),
  example('line-analog-one','Линия · один аналоговый датчик','mobile',['simple'],['reflection'],1,'Начните с правого края линии под левым датчиком.'),
  example('line-digital','Линия · логический сигнал','mobile',['simple'],['line'],2,'Два логических показания линии; у AO они вычисляются по порогу.'),
  example('square','Квадрат · четыре стороны','mobile',['simple','arduino'],[],0,'Четыре стороны с поворотами по времени. Подберите время для своей сборки.'),
  example('keyboard-drive','Езда · клавиатура и экранные клавиши','mobile',['simple'],['keyboard'],0,'Стрелки управляют движением, пробел останавливает. Отпустите все клавиши — моторы остановятся.'),
  example('pointer-drive','Езда · указатель как джойстик','mobile',['simple'],['pointer'],0,'X задаёт поворот, Y — движение. Центр поля — нейтраль. На телефоне включите режим указателя.'),
  example('distance-stop','Остановка перед препятствием','mobile',['simple'],['distance'],0,'Движение до расстояния 15 см, затем остановка самой программой.'),
  example('encoder-one-turn','Один оборот колёс','mobile',['simple'],['motor'],0,'Левый виртуальный энкодер ограничивает движение одним оборотом. Последняя команда останавливает оба мотора.'),
  example('drive-ramp','Плавный разгон и остановка','mobile',['simple','arduino'],[],0,'Четыре ступени скорости, затем нулевая команда обоим моторам.'),
  example('line-stop','Линия · стоп по поперечной полосе','mobile',['simple'],['reflection','line'],2,'Два датчика следят за трассой. Стартовая чернота игнорируется; поперечная полоса подтверждается восемью отсчётами. Финиш не останавливает программу.'),
  example('led-blink','Arduino · мигание светодиода','mobile',['arduino'],[],0,'Четыре мигания встроенного светодиода D13.'),
  ...LESSON_FIELDS_V22.map(item=>example(item.id,item.label,'mobile',['simple'],item.requirements,0,item.description+' Подходящее поле: «'+item.label+'».')),
  example('arm','Движение суставов','arm',['simple','arduino'],[],0,'Исходный пример суставов и схвата.'),
  example('arm-wave','Манипулятор · безопасная волна','arm',['simple','arduino'],[],0,'Основание поворачивается на ±20°, плечо — на 5° от домашнего положения.'),
  example('arm-grip','Манипулятор · цикл схвата','arm',['simple','arduino'],[],0,'Открыть и закрыть губки три раза; предмет захватывается только при физическом контакте.'),
  example('arm-keyboard','Суставы · клавиатура и экранные клавиши','arm',['simple'],['keyboard'],0,'Влево/вправо — J1, вверх/вниз — J2. Диапазоны ограничены рядом с домашней позой.'),
  example('arm-pointer','Суставы · указатель на поле','arm',['simple'],['pointer'],0,'X управляет основанием в пределах ±25°, Y — плечом в пределах 30–40°. Это управление углами, не перемещение кисти в точку поля.'),
  example('arm-distance','Манипулятор · монитор расстояния','arm',['simple'],['distance'],0,'Показание установленного на кисти дальномера выводится в монитор каждые 0,1 с.'),
  ...CAMPUS_LESSONS_V24,
].map(item=>Object.freeze({...item,...programExampleDetailsV25(item)})));

export function programExamplesV21({robot={},control='simple'}={}){
  const family=robot.manipulator?'arm':'mobile',capabilities=programSensorCapabilitiesV20(robot),count=robot.lineSensorCount===undefined?2:Number(robot.lineSensorCount);
  return PROGRAM_EXAMPLES_V21.filter(item=>item.family===family&&item.controls.includes(control)&&(item.paired||item.requirements.every(key=>capabilities[key])&&count>=item.minimumLines)&&(item.id!=='line'||control==='arduino'||capabilities.reflection));
}

/** Every lesson is an ordinary editable block graph. The runtime still reads
 * only actual sensor observations, never field routes, checkpoints or finish. */
export function programExampleWorkspaceV21(id,{robot={},control='simple',settings={}}={}){
  const definition=programExamplesV21({robot,control}).find(item=>item.id===id);if(!definition)throw Error('Для этого примера выберите подходящего робота и установите нужные датчики');
  if(lessonDefinitionV22(id))return lessonProgramWorkspaceV22(id,{robot});
  if(campusLessonDefinitionV24(id))return programLessonWorkspaceV24(id,{robot});
  if(['avoid','line','line-analog-one','line-digital','square'].includes(id))return templateProgramV19(id,control,settings);
  if(id==='arm')return templateArmProgramV15(robot);
  let sequence=0;
  const n=value=>({type:'asa_number',fields:{VALUE:value}}),read=(type,fields={})=>({type,fields}),variable=name=>read('asa_var_get',{NAME:name});
  const node=(type,inputs={},fields={},body=[],elseBody=[])=>({id:'example-'+id+'-'+(++sequence),type,inputs,fields,body,elseBody});
  const calc=(type,A,B)=>({type,inputs:{A,B}}),add=(a,b)=>calc('asa_math_add',a,b),minus=(a,b)=>calc('asa_math_minus',a,b),times=(a,b)=>calc('asa_math_multiply',a,b),less=(a,b)=>calc('asa_compare_lt',a,b),greater=(a,b)=>calc('asa_compare_gt',a,b),and=(a,b)=>calc('asa_logic_and',a,b);
  const bounded=(value,min,max)=>({type:'asa_constrain',inputs:{VALUE:value,MIN:n(min),MAX:n(max)}});
  const set=(name,value)=>node('asa_var_set',{VALUE:value},{NAME:name}),change=(name,amount)=>node('asa_var_change',{VALUE:n(amount)},{NAME:name});
  const wait=seconds=>node('asa_wait',{TIME:n(seconds)},{UNIT:'SECONDS'}),branch=(condition,yes,no=[])=>node('asa_if_else',{CONDITION:condition},{},yes,no),comment=text=>node('asa_comment',{},{TEXT:text});
  const stop=()=>node('robot_motor_stop',{},{MOTOR:'ALL'}),both=(speed=30,direction='FORWARD')=>node('robot_motors',{SPEED:n(speed)},{DIRECTION:direction}),turn=direction=>node('robot_turn',{SPEED:n(30)},{DIRECTION:direction});
  const wheels=(left,right)=>node('robot_wheels',{LEFT:left,RIGHT:right}),key=code=>read('robot_key_pressed',{KEY:code}),pointer=()=>read('robot_pointer_available'),joint=(index,angle)=>node('asa_robot_joint_set',{ANGLE:typeof angle==='number'?n(angle):angle},{JOINT:String(index)});
  const grip=percent=>node('asa_robot_gripper',{GRIPPER:n(percent)}),print=value=>node('asa_serial_print',{TEXT:value});
  const setup=[comment(definition.programDescription??definition.description)],loop=[];
  if(id==='keyboard-drive'){
    loop.push(branch(key('Space'),[stop()],[branch(key('ArrowUp'),[both(35)],[branch(key('ArrowDown'),[both(35,'BACKWARD')],[branch(key('ArrowLeft'),[turn('LEFT')],[branch(key('ArrowRight'),[turn('RIGHT')],[stop()])])])])]),wait(.02));
  }else if(id==='pointer-drive'){
    const forward=times(read('robot_pointer_y'),n(-.5)),steer=times(read('robot_pointer_x'),n(.5));
    loop.push(branch(pointer(),[wheels(bounded(add(forward,steer),-40,40),bounded(minus(structuredClone(forward),structuredClone(steer)),-40,40))],[stop()]),wait(.02));
  }else if(id==='distance-stop'){
    setup.push(node('asa_while',{CONDITION:greater(read('robot_distance'),n(15))},{},[both(25),wait(.02)]),stop());
  }else if(id==='encoder-one-turn'){
    setup.push(set('initial_turns',read('robot_motor_turns',{MOTOR:'LEFT'})),node('asa_while',{CONDITION:less(minus(read('robot_motor_turns',{MOTOR:'LEFT'}),variable('initial_turns')),n(1))},{},[both(30),wait(.01)]),stop());
  }else if(id==='drive-ramp'){
    if(control==='simple'){for(const speed of [15,25,35,45])setup.push(both(speed),wait(.6));setup.push(stop());}
    else{
      const pin=value=>read('asa_pin',{VALUE:String(value)}),write=(value,high)=>node('asa_digital_write',{PIN:pin(value),LEVEL:read('asa_level',{LEVEL:high?'HIGH':'LOW'})}),pwm=(value,speed)=>node('asa_analog_write',{PIN:read('asa_pwm_pin',{VALUE:String(value)}),VALUE:n(Math.round(speed*2.55))});
      for(const value of [4,5,6,7,8,12])setup.push(node('robot_pin_mode',{PIN:pin(value)},{MODE:'OUTPUT'}));setup.push(write(4,true),write(7,false),write(8,true),write(12,false));for(const speed of [15,25,35,45])setup.push(pwm(5,speed),pwm(6,speed),wait(.6));setup.push(pwm(5,0),pwm(6,0));
    }
  }else if(id==='line-stop'){
    setup.push(set('stripe_armed',n(0)),set('clear_samples',n(0)),set('dark_samples',n(0)),set('stop_on_stripe',n(0)),set('started_at',read('asa_millis')));
    const bothDark=()=>and(read('robot_line',{INDEX:0}),read('robot_line',{INDEX:1})),normal=templateProgramV19('line','simple',{...settings,speed:settings.speed??30}).loop.filter(item=>item.type!=='asa_wait');
    const arm=branch(and(greater(variable('clear_samples'),n(14)),greater(minus(read('asa_millis'),variable('started_at')),n(700))),[set('stripe_armed',n(1))]);
    const observe=branch(bothDark(),[set('clear_samples',n(0)),branch(greater(variable('stripe_armed'),n(0)),[change('dark_samples',1)],[set('dark_samples',n(0))])],[set('dark_samples',n(0)),change('clear_samples',1),arm]);
    const decide=branch(greater(variable('dark_samples'),n(7)),[set('stop_on_stripe',n(1)),stop()],normal);
    setup.push(node('asa_while',{CONDITION:less(variable('stop_on_stripe'),n(1))},{},[observe,decide,wait(.02)]),stop());
  }else if(id==='led-blink'){
    const pin=read('asa_pin',{VALUE:'13'}),led=on=>node('asa_digital_write',{PIN:structuredClone(pin),LEVEL:read('asa_level',{LEVEL:on?'HIGH':'LOW'})});
    setup.push(node('robot_pin_mode',{PIN:pin},{MODE:'OUTPUT'}),node('asa_repeat',{COUNT:n(4)},{},[led(true),wait(.25),led(false),wait(.25)]));
  }else if(id==='arm-wave'){
    setup.push(joint(1,0),joint(2,35),wait(.6),node('asa_repeat',{COUNT:n(2)},{},[joint(1,-20),joint(2,40),wait(.8),joint(1,20),joint(2,30),wait(1),joint(1,0),joint(2,35),wait(.7)]));
  }else if(id==='arm-grip'){
    setup.push(node('asa_robot_tool',{},{TOOL:'gripper'}),node('asa_repeat',{COUNT:n(3)},{},[grip(100),wait(.7),grip(0),wait(.7)]),grip(100));
  }else if(id==='arm-keyboard'){
    const angles=robot.manipulator?.angles||[0,35];setup.push(set('yaw',n(Math.max(-25,Math.min(25,angles[0])))),set('lift',n(Math.max(30,Math.min(40,angles[1])))));
    loop.push(branch(key('ArrowLeft'),[change('yaw',-.8)]),branch(key('ArrowRight'),[change('yaw',.8)]),branch(key('ArrowUp'),[change('lift',.2)]),branch(key('ArrowDown'),[change('lift',-.2)]),set('yaw',bounded(variable('yaw'),-25,25)),set('lift',bounded(variable('lift'),30,40)),joint(1,variable('yaw')),joint(2,variable('lift')),wait(.02));
  }else if(id==='arm-pointer'){
    loop.push(branch(pointer(),[joint(1,bounded(read('robot_pointer_x'),-25,25)),joint(2,add(n(35),bounded(times(read('robot_pointer_y'),n(-.1)),-5,5)))]),wait(.02));
  }else if(id==='arm-distance'){
    loop.push(print(read('robot_distance')),wait(.1));
  }
  return{version:1,setup,loop};
}
