import {getComponent,normalizeRobot} from './catalog.js';
import {getRobotMechanics} from './mechanics-v5.js';

/** Explicit authored lessons. Field coordinates never enter the program VM. */
export const LESSON_FIELDS_V22=Object.freeze([
  Object.freeze({id:'lesson-distance',label:'Стоп перед стенкой',size:'1,8 × 1,8 м',description:'Короткая программа: ехать по показаниям дальномера и остановиться за 15 см до стенки.',requirements:['distance']}),
  Object.freeze({id:'lesson-push-block',label:'Кубик в зону',size:'1,8 × 1,8 м',description:'Подъехать к лёгкому кубику, протолкнуть его в синюю зону и остановиться. Путь ограничивают энкодеры.',requirements:['motor']}),
  Object.freeze({id:'lesson-ball-gate',label:'Мяч через ворота',size:'1,8 × 1,8 м',description:'Прокатить мяч через широкую арку. Два энкодера выравнивают ход колёс; остановка задана программой.',requirements:['motor']}),
  Object.freeze({id:'lesson-shuttle',label:'Три рейса',size:'1,8 × 1,8 м',description:'Три раза проехать 55 см вперёд, остановиться, вернуться и сделать паузу. Затем отъехать назад ещё на 28 см к отдельному финишу. Путь задают энкодеры.',requirements:['motor']}),
  Object.freeze({id:'lesson-square',label:'Маршрут вокруг острова',size:'2,4 × 2,4 м',description:'Длинная программа: четыре стороны по 65 см и четыре поворота на 90° вокруг препятствия. Остановка после каждого этапа.',requirements:['motor']})
]);
export function lessonDefinitionV22(id){return LESSON_FIELDS_V22.find(item=>item.id===id)||null;}

/** Mutates only the explicitly selected lesson's missing input, never geometry. */
export function prepareLessonRobotV22(robot,id){
  const lesson=lessonDefinitionV22(id);if(!lesson)return robot;
  robot.parts||={};
  if(lesson.requirements.includes('distance')&&!robot.parts.sensor)robot.parts.sensor='sensor-hcsr04';
  return normalizeRobot(robot);
}

export function createLessonFieldV22(id,makeObject){
  const lesson=lessonDefinitionV22(id);if(!lesson)return null;
  const square=id==='lesson-square',start=square?{x:-.325,z:.325,yaw:0}:{x:0,z:id==='lesson-shuttle'?.40:.60,yaw:0};
  const field={width:square?2.4:1.8,depth:square?2.4:1.8,shape:'rectangle',border:true,color:'#fafaf6',surface:'white',gridStep:.1,preset:id,start,checkpointOrder:true,stopAtFinish:false,robotEditLocked:true,courseNote:lesson.description};
  const objects=[],lines=[],add=(variant,name,x,z,extra={})=>{const object=makeObject(variant,name,{x,z,...extra});objects.push(object);return object;};
  const zone=(kind,name,x,z,extra={})=>add('zone-'+kind,name,x,z,{width:.3,depth:.3,inkEnabled:false,...extra});
  const target=(x,z,width,depth,label)=>{lines.push({id:id+'-target',points:[[x-width/2,z-depth/2],[x+width/2,z-depth/2],[x+width/2,z+depth/2],[x-width/2,z+depth/2],[x-width/2,z-depth/2]],width:.004,color:'#4479cb',closed:true,role:'lesson-target'});lines.push({id:id+'-target-label',text:label,x,z,fontSize:.025,color:'#4479cb',rotation:0});};
  zone('start',id+'-start',start.x,start.z,{direction:0});
  if(id==='lesson-distance'){
    add('wall-board',id+'-wall',0,-.48,{width:.55,height:.16,locked:true});
    zone('finish',id+'-finish',0,-.23);
  }else if(id==='lesson-push-block'){
    add('foam-50',id+'-payload',0,.30,{width:.12,depth:.08,height:.10,color:'#dfb16e',label:'Кубик для толкания'});
    target(0,-.28,.38,.38,'КУБИК');
    zone('finish',id+'-finish',0,-.10);
  }else if(id==='lesson-ball-gate'){
    add('ball-pool-70',id+'-payload',0,.30);
    add('arch-garage',id+'-gate',0,-.10,{width:.48,depth:.16,height:.26,locked:true});
    target(0,-.38,.50,.40,'МЯЧ');
    zone('finish',id+'-finish',0,-.12);
  }else if(id==='lesson-shuttle'){
    zone('checkpoint',id+'-station',0,-.15,{sequence:1});
    zone('finish',id+'-finish',0,.68,{depth:.16});
    add('wall-board',id+'-left',-.34,.10,{width:.018,depth:.75,height:.12,locked:true});
    add('wall-board',id+'-right',.34,.10,{width:.018,depth:.75,height:.12,locked:true});
  }else if(square){
    add('platform-30',id+'-island',0,0,{width:.25,depth:.25,height:.10,locked:true});
    for(const [index,[x,z]] of [[-.325,-.325],[.325,-.325],[.325,.325]].entries())zone('checkpoint',id+'-station-'+index,x,z,{sequence:index+1});
    zone('finish',id+'-finish',start.x,start.z);
  }
  return{field,objects,lines,program:{pattern:'empty',exampleId:id,control:'simple',mode:'blocks',avoid:false,speed:30}};
}

/** An ordinary editable graph, with real encoder feedback and bounded PWM.
 * The visible constants derive only from wheel diameter and axle spacing. */
export function lessonProgramWorkspaceV22(id,{robot={}}={}){
  const lesson=lessonDefinitionV22(id);if(!lesson)throw Error('Неизвестное учебное поле');
  const wheelDiameter=getComponent(robot.parts?.wheelLeft)?.diameter||2*Number(robot.wheelRadius||.0325);
  const circumference=Math.PI*wheelDiameter;
  const track=robot.parts?.chassis?getRobotMechanics(robot).track:Number(robot.trackWidth||.194),compact=robot.parts?.chassis==='chassis-round-160';
  let sequence=0;
  const n=value=>({type:'asa_number',fields:{VALUE:Number(value.toFixed(6))}}),v=name=>({type:'asa_var_get',fields:{NAME:name}});
  const read=side=>({type:'robot_motor_turns',fields:{MOTOR:side}}),op=(type,A,B)=>({type,inputs:{A,B}});
  const sub=(a,b)=>op('asa_math_minus',a,b),add=(a,b)=>op('asa_math_add',a,b),mul=(a,b)=>op('asa_math_multiply',a,b),lt=(a,b)=>op('asa_compare_lt',a,b);
  const node=(type,inputs={},fields={},body=[])=>({id:id+'-'+(++sequence),type,inputs,fields,body,elseBody:[]});
  const set=(name,value)=>node('asa_var_set',{VALUE:value},{NAME:name});
  const wait=seconds=>node('asa_wait',{TIME:n(seconds)},{UNIT:'SECONDS'}),stop=()=>node('robot_motor_stop',{},{MOTOR:'ALL'});
  const clamp=(value,min,max)=>({type:'asa_constrain',inputs:{VALUE:value,MIN:n(min),MAX:n(max)}});
  const comment=text=>node('asa_comment',{},{TEXT:text});
  const setup=[comment(lesson.description)],loop=[];
  function move(distance,{reverse=false,turn=false}={}){
    const target=distance/circumference,leftSign=reverse?-1:1,rightSign=turn?-leftSign:leftSign;
    const progress=side=>mul(sub(read(side),v(side==='LEFT'?'left_start':'right_start')),n(side==='LEFT'?leftSign:rightSign));
    const body=[set('left_progress',progress('LEFT')),set('right_progress',progress('RIGHT')),
      set('correction',clamp(mul(sub(v('left_progress'),v('right_progress')),n(90)),-12,12)),
      set('power',clamp(mul(sub(n(target),mul(add(v('left_progress'),v('right_progress')),n(.5))),n(90)),compact?25:16,compact?45:30)),
      node('robot_wheels',{LEFT:mul(sub(v('power'),v('correction')),n(leftSign)),RIGHT:mul(add(v('power'),v('correction')),n(rightSign))}),wait(.01)];
    return[set('left_start',read('LEFT')),set('right_start',read('RIGHT')),set('left_progress',n(0)),set('right_progress',n(0)),
      node('asa_while',{CONDITION:lt(mul(add(progress('LEFT'),progress('RIGHT')),n(.5)),n(target))},{},body),stop(),wait(.30)];
  }
  if(id==='lesson-distance'){
    setup.push(node('asa_while',{CONDITION:op('asa_compare_gt',{type:'robot_distance'},n(15))},{},[node('robot_motors',{SPEED:n(25)},{DIRECTION:'FORWARD'}),wait(.02)]),stop(),wait(.3));
  }else if(id==='lesson-push-block')setup.push(...move(.70));
  else if(id==='lesson-ball-gate')setup.push(...move(.72));
  else if(id==='lesson-shuttle')setup.push(node('asa_repeat',{COUNT:n(3)},{},[...move(.55),wait(.4),...move(.55,{reverse:true}),wait(.4)]),comment('Три рейса выполнены: задним ходом 28 см к отдельному финишу'),...move(.28,{reverse:true}));
  else if(id==='lesson-square')setup.push(node('asa_repeat',{COUNT:n(4)},{},[...move(.65),...move(Math.PI*track/4,{turn:true})]));
  setup.push(stop(),node('asa_serial_print',{TEXT:{type:'asa_text',fields:{VALUE:'Задание завершено'}}}));
  return{version:1,setup,loop};
}
