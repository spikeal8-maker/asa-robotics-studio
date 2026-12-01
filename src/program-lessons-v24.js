import {getComponent} from './catalog.js';
import {getRobotMechanics} from './robot-model.js';
import {campusLessonDefinitionV24,campusArmLayoutV24} from './lesson-campus-v24.js';

/** Editable teaching programs. Constants describe the selected physical
 * assembly; runtime control uses only motors, clock, encoders and sensors. */
export function programLessonWorkspaceV24(id,{robot={}}={}){
 const lesson=campusLessonDefinitionV24(id);if(!lesson)throw Error('Неизвестный учебный пример: '+id);
 let sequence=0;
 const n=value=>({type:'asa_number',fields:{VALUE:value}}),read=(type,fields={})=>({type,fields}),v=name=>read('asa_var_get',{NAME:name});
 const node=(type,inputs={},fields={},body=[],elseBody=[])=>({id:id+'-'+(++sequence),type,inputs,fields,body,elseBody});
 const calc=(type,A,B)=>({type,inputs:{A,B}}),add=(a,b)=>calc('asa_math_add',a,b),sub=(a,b)=>calc('asa_math_minus',a,b),mul=(a,b)=>calc('asa_math_multiply',a,b),div=(a,b)=>calc('asa_math_divide',a,b),lt=(a,b)=>calc('asa_compare_lt',a,b),gt=(a,b)=>calc('asa_compare_gt',a,b),and=(a,b)=>calc('asa_logic_and',a,b);
 const bounded=(value,min,max)=>({type:'asa_constrain',inputs:{VALUE:value,MIN:n(min),MAX:n(max)}});
 const set=(name,value)=>node('asa_var_set',{VALUE:value},{NAME:name}),wait=seconds=>node('asa_wait',{TIME:n(seconds)},{UNIT:'SECONDS'}),branch=(condition,body,elseBody=[])=>node('asa_if_else',{CONDITION:condition},{},body,elseBody);
 const repeat=(count,body)=>node('asa_repeat',{COUNT:n(count)},{},body),until=(condition,body,seconds=110)=>node('asa_while',{CONDITION:and(condition,lt(read('asa_millis'),n(seconds*1000)))},{},body);
 const stop=()=>node('robot_motor_stop',{},{MOTOR:'ALL'}),both=(speed,direction='FORWARD')=>node('robot_motors',{SPEED:n(speed)},{DIRECTION:direction}),wheels=(left,right)=>node('robot_wheels',{LEFT:typeof left==='number'?n(left):left,RIGHT:typeof right==='number'?n(right):right});
 const comment=text=>node('asa_comment',{},{TEXT:text}),print=value=>node('asa_serial_print',{TEXT:typeof value==='string'?{type:'asa_text',fields:{VALUE:value}}:value});
 const turns=(motor='LEFT')=>read('robot_motor_turns',{MOTOR:motor}),distance=()=>read('robot_distance'),reflection=index=>read('robot_reflectance',{INDEX:index}),dark=index=>read('robot_line',{INDEX:index});
 const setup=[comment(lesson.station+'. '+lesson.goal)],loop=[];
 if(lesson.family==='arm'){
  const layout=campusArmLayoutV24(id,robot.manipulator||'articulated'),joint=(index,angle)=>node('asa_robot_joint_set',{ANGLE:n(angle)},{JOINT:String(index+1)}),active=on=>node('asa_robot_tool_active',{},{ACTIVE:on?'ON':'OFF'}),grip=percent=>node('asa_robot_gripper',{GRIPPER:n(percent)});
  setup.push(node('asa_robot_tool',{},{TOOL:layout.tool}),active(false));
  let previous=null;
  const pose=(angles,seconds=2.5)=>{if(!angles)throw Error('Учебная поза вне досягаемости: '+id);const next=angles.map(angle=>Math.round(angle*1e6)/1e6),commands=[];next.forEach((angle,index)=>{if(!previous||previous[index]!==angle)commands.push(joint(index,angle));});previous=next;commands.push(wait(seconds));return commands;};
  if(lesson.task==='joints'){
   const home=[...layout.startAngles],left=[...home],right=[...home];left[0]=-25;left[1]+=5;right[0]=25;right[1]-=5;
   setup.push(...pose(home,1),...pose(left,1.5),...pose(right,2),...pose(home,1.5));
  }else if(lesson.task==='grip')setup.push(repeat(3,[grip(100),wait(.7),grip(0),wait(.7)]),grip(100),wait(.7));
  else{
   for(const item of layout.items)setup.push(...pose(item.approach),...pose(item.pickup,1.5),active(true),wait(.35),...pose(item.approach,1.5),...pose(item.aboveTarget),...pose(item.release,1.5),active(false),wait(.4),...pose(item.aboveTarget,1.5));
   if(layout.drawing){const drawing=layout.drawing;setup.push(...pose(drawing.approach),...pose(drawing.poses[0],1.5),active(true),wait(.15));for(const angles of drawing.poses.slice(1))setup.push(...pose(angles,.25));setup.push(active(false),wait(.1),...pose(drawing.approach,1.5));}
  }
  setup.push(print('Программа завершена: '+id));return{version:1,setup,loop};
 }
 const compact=robot.parts?.chassis==='chassis-round-160',mechanics=getRobotMechanics(robot),wheel=getComponent(robot.parts?.wheelLeft),diameter=wheel?.diameter||2*Number(robot.wheelRadius||.0325),circumference=Math.PI*diameter,power=compact?65:35,velocity=compact?.17403163:.181720207;
 const timed=(metres,direction='FORWARD')=>[both(power,direction),wait(Math.abs(metres)/velocity+.04),stop(),wait(.3)];
 const timedTurn=left=>[wheels(left?-power:power,left?power:-power),wait(Math.PI*mechanics.track/4/velocity+.04),stop(),wait(.3)];
 const encoderLeg=(metres,leftSign=1,rightSign=1,duty=power,settle=.25,slowApproach=false)=>{
  const progress=mul(sub(turns(),v('leg_start')),n(leftSign));
  const command=slowApproach?branch(gt(structuredClone(progress),n(Math.abs(metres)/circumference-.25)),[wheels((compact?22:12)*leftSign,(compact?22:12)*rightSign)],[wheels(duty*leftSign,duty*rightSign)]):wheels(duty*leftSign,duty*rightSign);
  return[set('leg_start',turns()),until(lt(progress,n(Math.abs(metres)/circumference)),[command,wait(.01)]),stop(),wait(settle)];
 };
 const encoderTurn=left=>encoderLeg(Math.PI*mechanics.track/4,left?-1:1,left?1:-1,compact?50:25,.25,true);
 if(id==='v24-forward-time')setup.push(...timed(.5));
 else if(id==='v24-reverse-time')setup.push(...timed(.4,'BACKWARD'));
 else if(id==='v24-pivot-time')setup.push(...timedTurn(true),...timed(.3));
 else if(id==='v24-pivot-encoder')setup.push(...encoderTurn(false),...encoderLeg(.3));
 else if(id==='v24-square-sequence')for(let i=0;i<4;i++)setup.push(...timed(.8),...timedTurn(false));
 else if(id==='v24-square-loop')setup.push(repeat(4,[...encoderLeg(.8),...encoderTurn(false)]));
 else if(id==='v24-straight-encoder')setup.push(until(lt(turns(),n(5/circumference)),[both(power),wait(.01)]),stop(),wait(.3));
 else if(id==='v24-straight-sync'){
  setup.push(set('wheel_circumference_cm',n(Math.round(circumference*100000)/1000)),set('target_turns',div(n(500),v('wheel_circumference_cm'))),until(lt(div(add(turns(),turns('RIGHT')),n(2)),v('target_turns')),[set('difference',sub(turns(),turns('RIGHT'))),set('correction',bounded(mul(v('difference'),n(60)),-12,12)),wheels(sub(n(power),v('correction')),add(n(power),v('correction'))),wait(.01)]),stop(),wait(.3));
 }else if(id.startsWith('v24-line')){
  const base=compact?45:25,slow=compact?28:12,fast=compact?58:36;
  let follow;
  if(id==='v24-line-single')follow=[branch(lt(reflection(0),n(500)),[wheels(compact?50:32,compact?38:22)],[wheels(compact?38:22,compact?50:32)])];
  else if(id==='v24-line-digital')follow=[branch(and(dark(0),{type:'asa_logic_not',inputs:{VALUE:dark(1)}}),[wheels(slow,fast)],[branch(and(dark(1),{type:'asa_logic_not',inputs:{VALUE:dark(0)}}),[wheels(fast,slow)],[both(base)])])];
  else if(id==='v24-line-threshold')follow=[branch(and(lt(reflection(0),n(500)),gt(reflection(1),n(500))),[wheels(slow,fast)],[branch(and(lt(reflection(1),n(500)),gt(reflection(0),n(500))),[wheels(fast,slow)],[both(base)])])];
  else{
   const proportional=mul(v('error'),n(compact?.05:.028)),correction=id==='v24-line-pd'?add(proportional,mul(sub(v('error'),v('previous_error')),n(compact?.02:.01))):proportional;
   if(id==='v24-line-pd')setup.push(set('previous_error',n(0)));
   follow=[set('error',sub(reflection(1),reflection(0))),set('correction',bounded(correction,compact?-35:-20,compact?35:20)),wheels(sub(n(base),v('correction')),add(n(base),v('correction')))];
   if(id==='v24-line-pd')follow.push(set('previous_error',v('error')));
  }
  if(id==='v24-line-stripe'){
   setup.push(set('dark_samples',n(0)),until(lt(v('dark_samples'),n(4)),[branch(and(and(dark(0),dark(1)),gt(read('asa_millis'),n(1500))),[set('dark_samples',add(v('dark_samples'),n(1)))],[set('dark_samples',n(0))]),...follow,wait(.02)],90));
  }else setup.push(until(lt(turns(),n(3/circumference)),[...follow,wait(.02)],90));
  setup.push(stop(),wait(.3));
 }else if(id==='v24-range-stop')setup.push(until(gt(distance(),n(15)),[both(compact?55:30),wait(.02)],45),stop(),wait(.3));
 else if(id==='v24-range-slow')setup.push(until(gt(distance(),n(15)),[branch(gt(distance(),n(45)),[both(power)],[both(compact?35:20)]),wait(.02)],45),stop(),wait(.3));
 else if(id==='v24-wall-if'||id==='v24-wall-p'){
  const base=compact?50:28,delta=compact?2:1;
  const follow=id==='v24-wall-if'?[branch(lt(distance(),n(25)),[wheels(base-delta,base+delta)],[branch(gt(distance(),n(29)),[wheels(base+delta,base-delta)],[both(base)])])]:[set('correction',bounded(mul(sub(distance(),n(27)),n(compact?.2:.12)),-delta,delta)),wheels(add(n(base),v('correction')),sub(n(base),v('correction')))];
  setup.push(until(lt(turns(),n(2.8/circumference)),[...follow,wait(.02)],70),stop(),wait(.3));
 }else if(id==='v24-obstacle-bypass'){
  setup.push(until(gt(distance(),n(25)),[both(compact?45:25),wait(.02)],30),stop(),wait(.3),...encoderTurn(false),...encoderLeg(.55),...encoderTurn(true),...encoderLeg(1.30),...encoderTurn(true),...encoderLeg(.55),...encoderTurn(false));
 }else if(id==='v24-push-cube'){
  setup.push(...encoderLeg(.73,1,1,compact?40:25,.3),...encoderLeg(.06,-1,-1,compact?35:20,.8));
 }else if(id==='v24-ball-gate'||id==='v24-ball-tennis'||id==='v24-ball-football'){
  setup.push(set('distance_cm',n(73)),set('wheel_cm',n(Math.round(circumference*100000)/1000)),set('target_turns',div(v('distance_cm'),v('wheel_cm'))),until(lt(div(add(turns(),turns('RIGHT')),n(2)),v('target_turns')),[both(compact?40:25),wait(.01)]),stop(),wait(.3),...encoderLeg(.06,-1,-1,compact?35:20,.8));
 }else if(id==='v24-push-can'){
  setup.push(set('target_turns',n(.73/circumference)),until(lt(turns(),v('target_turns')),[set('remaining',sub(v('target_turns'),turns())),set('gentle_power',bounded(mul(v('remaining'),n(12)),compact?30:18,compact?40:25)),wheels(v('gentle_power'),v('gentle_power')),wait(.01)]),stop(),wait(.3),...encoderLeg(.06,-1,-1,compact?35:20,.8));
 }else if(id==='v24-maze-range'){
  const approach=()=>[until(gt(distance(),n(25)),[both(compact?45:25),wait(.02)],90),stop(),wait(.3)];
  setup.push(print('Участок 1: до перегородки'),...approach(),...encoderTurn(false),print('Участок 2: до правой стенки'),...approach(),...encoderTurn(true),print('Участок 3: к выходу из лабиринта'),...approach());
 }else if(lesson.station==='H1'){
  const average=()=>div(add(turns(),turns('RIGHT')),n(2));
  const follow=base=>[set('line_error',sub(reflection(1),reflection(0))),set('line_correction',bounded(mul(v('line_error'),n(compact?.05:.028)),compact?-28:-20,compact?28:20)),wheels(sub(n(base),v('line_correction')),add(n(base),v('line_correction')))];
  if(id==='v24-levels-encoder'){
   setup.push(print('Два яруса: путь колёс 6,7 м'),until(lt(average(),n(6.7/circumference)),[both(compact?85:70),wait(.01)],90),stop(),wait(.5));
  }else{
   setup.push(print('Этап 1: линия на земле'),until(lt(average(),n(1.25/circumference)),[...follow(compact?45:25),wait(.02)],30),
    print('Этап 2: ярусы 10 и 20 см, затем спуск'),until(lt(average(),n(6.7/circumference)),[...follow(compact?85:70),wait(.01)],95),stop(),wait(.3));
   if(id==='v24-campus-mission')setup.push(print('Этап 3: толкнуть груз и отъехать'),...encoderLeg(.95,1,1,compact?40:25,.3),...encoderLeg(.08,-1,-1,compact?35:20,.5),
    print('Этап 4: вправо; стоп перед боковой стенкой'),...encoderTurn(false),until(gt(distance(),n(18)),[both(compact?40:25),wait(.02)],110),stop(),wait(.8),print('Дальномер, см:'),print(distance()));
  }
 }else if(lesson.degrees){
  setup.push(comment('Перед заездом проверяйте высоту датчиков. Моторы не могут пройти сквозь заезд.'),until(lt(turns(),n(2.8/circumference)),[both(compact?85:70),wait(.01)],lesson.stress?12:35),stop(),wait(.5),print('Измеренные обороты левого колеса:'),print(turns()));
  if(lesson.stress)setup.push(print('Испытание 20° завершено по времени или пути. Проверьте, достигнута ли финишная зона.'));
 }
 setup.push(stop(),print('Программа завершена: '+id));return{version:1,setup,loop};
}
