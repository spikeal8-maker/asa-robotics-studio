/* High-level blocks use the native Scratch renderer and standard connections.
 * Hardware commands remain in the independent Arduino workspace. */
import {PROGRAM_KEYS_V20} from './manipulator-inputs-v20.js';
const slot=name=>({type:'input_value',name,check:'Number'});
const motorOptions=[['левый','LEFT'],['правый','RIGHT']];
const statement=(type,message0,args0=[],tooltip='')=>({type,message0,args0,previousStatement:null,nextStatement:null,inputsInline:true,style:'motion',tooltip});
export const ROBOT_LIFECYCLE_TYPES_V16=Object.freeze(['asa_setup','asa_loop','robot_start','robot_forever']);
export const SIMPLE_MOTOR_SENSOR_TYPES_V19=Object.freeze(['robot_motor_angle','robot_motor_turns','robot_motor_power']);
export const SIMPLE_INPUT_TYPES_V20=Object.freeze(['robot_color','robot_key_pressed','robot_pointer_available','robot_pointer_x','robot_pointer_y']);
export const SIMPLE_MOTOR_TYPES_V16=Object.freeze(['robot_motor','robot_motors','robot_turn','robot_motor_stop','robot_wheels','robot_stop','robot_servo','robot_distance','robot_line','robot_reflectance','robot_boolean',...SIMPLE_MOTOR_SENSOR_TYPES_V19]);
export const SIMPLE_COMMON_TYPES_V16=Object.freeze(['asa_setup','asa_loop','robot_start','robot_forever','asa_wait','asa_repeat','asa_forever','asa_if','asa_if_else','asa_while','asa_for','asa_number','asa_text','asa_math_add','asa_math_minus','asa_math_multiply','asa_math_divide','asa_math_modulo','asa_compare_lt','asa_compare_eq','asa_compare_gt','asa_logic_and','asa_logic_or','asa_logic_not','asa_random','asa_map','asa_constrain','asa_abs','asa_level','asa_var_get','asa_var_set','asa_var_change','asa_comment','asa_millis','asa_serial_available','asa_serial_read','asa_serial_print','asa_robot_joint_set','asa_robot_gripper','asa_robot_tool','asa_robot_tool_active']);
export const SIMPLE_ALLOWED_TYPES_V16=Object.freeze([...SIMPLE_MOTOR_TYPES_V16,...SIMPLE_COMMON_TYPES_V16,...SIMPLE_INPUT_TYPES_V20]);
export const SIMPLE_NATIVE_DEFINITIONS_V16=Object.freeze([
  {type:'robot_start',message0:'в начале',message1:'%1',args1:[{type:'input_statement',name:'DO'}],colour:'#ed9824',extensions:['shape_hat'],tooltip:'Выполнить вложенные команды один раз после запуска робота. Отдельные цепочки без такого начала не выполняются.'},
  {type:'robot_forever',message0:'повторять всегда',message1:'%1',args1:[{type:'input_statement',name:'DO'}],colour:'#ed9824',extensions:['shape_hat'],tooltip:'Повторять вложенные команды, пока программа запущена. Отдельные цепочки без такого начала не выполняются.'},
  statement('robot_motors','оба мотора %1 · скорость %2 %',[{type:'field_dropdown',name:'DIRECTION',options:[['вперёд','FORWARD'],['назад','BACKWARD']]},slot('SPEED')],'Одновременно задать обоим моторам направление и скорость от 0 до 100%. Моторы продолжают движение до следующей команды.'),
  statement('robot_motor','мотор %1 %2 · скорость %3 %',[{type:'field_dropdown',name:'MOTOR',options:motorOptions},{type:'field_dropdown',name:'DIRECTION',options:[['вперёд','FORWARD'],['назад','BACKWARD']]},slot('SPEED')],'Задать направление и скорость одного мотора от 0 до 100%. Второй мотор сохраняет свою команду. Стороны указаны по ходу робота.'),
  statement('robot_turn','разворот %1 · скорость %2 %',[{type:'field_dropdown',name:'DIRECTION',options:[['налево','LEFT'],['направо','RIGHT']]},slot('SPEED')],'Моторы вращаются в противоположных направлениях. Команда не задаёт точный угол: длительность выбирайте ожиданием или показаниями энкодера.'),
  statement('robot_motor_stop','остановить %1',[{type:'field_dropdown',name:'MOTOR',options:[['оба мотора','ALL'],['левый мотор','LEFT'],['правый мотор','RIGHT']]}],'Остановить выбранный мотор или оба. Команда второго мотора не изменяется.'),
  {type:'robot_motor_angle',message0:'угол мотора %1, °',args0:[{type:'field_dropdown',name:'MOTOR',options:motorOptions}],output:'Number',style:'sensing',tooltip:'Виртуальный энкодер: накопленный угол выходного вала / колеса в градусах. Назад — отрицательное приращение. Отсчёт от последнего сброса симуляции; Pause и Stop его сохраняют. Доступно в простом управлении.'},
  {type:'robot_motor_turns',message0:'обороты мотора %1',args0:[{type:'field_dropdown',name:'MOTOR',options:motorOptions}],output:'Number',style:'sensing',tooltip:'Виртуальный энкодер: накопленные обороты выходного вала / колеса со знаком. Один оборот равен 360°. Доступно в простом управлении.'},
  {type:'robot_motor_power',message0:'расчётная мощность мотора %1, Вт',args0:[{type:'field_dropdown',name:'MOTOR',options:motorOptions}],output:'Number',style:'sensing',tooltip:'Расчётная электрическая мощность из модели DC-мотора в ваттах. Это оценка симулятора, а не измерение реального датчика тока. Доступно только в простом управлении.'},
  {type:'robot_color',message0:'цвет: канал %1',args0:[{type:'field_dropdown',name:'CHANNEL',options:[['красный','r'],['зелёный','g'],['синий','b']]}],output:'Number',style:'sensing',tooltip:'RGB 0–255 от поверхности перед установленным датчиком цвета манипулятора. Если поверхности нет в пределах 10 см, чтение сообщает ошибку.'},
  {type:'robot_key_pressed',message0:'клавиша %1 нажата?',args0:[{type:'field_dropdown',name:'KEY',options:PROGRAM_KEYS_V20.map(key=>[key.label,key.code])}],output:'Boolean',style:'sensing',tooltip:'Состояние выбранной учебной клавиши во время запуска. Ввод в редакторах и сочетания браузера не записываются.'},
  {type:'robot_pointer_available',message0:'указатель на поле?',output:'Boolean',style:'sensing',tooltip:'Истина, пока координаты указателя доступны. На телефоне включите «Указатель на поле» и коснитесь поля; после отпускания сигнал снимается.'},
  {type:'robot_pointer_x',message0:'указатель X, см',output:'Number',style:'sensing',tooltip:'Координата указателя по X поля, сантиметры от центра; сначала наведите указатель на поле.'},
  {type:'robot_pointer_y',message0:'указатель Y, см',output:'Number',style:'sensing',tooltip:'Координата указателя по Y поля, сантиметры от центра. Кнопки мыши не считываются.'},
  {type:'robot_boolean',message0:'%1',args0:[{type:'field_dropdown',name:'VALUE',options:[['истина','TRUE'],['ложь','FALSE']]}],output:'Boolean',outputShape:2,style:'operators',tooltip:'Истина или ложь для условий.'},
  statement('asa_robot_tool','инструмент %1',[{type:'field_dropdown',name:'TOOL',options:[['захват','gripper'],['присоска','suction'],['перо','pen']]}],'Выбрать инструмент виртуального манипулятора. После смены инструмент выключен.'),
  statement('asa_robot_tool_active','инструмент %1',[{type:'field_dropdown',name:'ACTIVE',options:[['включить','ON'],['выключить','OFF']]}],'Захват: закрыть или открыть. Присоска: включить или выключить. Перо: разрешить или остановить рисование при касании поверхности.')
]);

/** The host owns these observations. Missing telemetry must never look like a
 * working encoder or a zero-watt measurement. This adapter has no physics model. */
export function readMotorTelemetryV19(telemetry,motor,metric){
  const side=motor===0?'left':motor===1?'right':typeof motor==='string'?motor.toLowerCase():null;
  if(side!=='left'&&side!=='right')throw new Error('Выберите левый или правый мотор');
  const labels={angleDeg:'угол энкодера',revolutions:'обороты энкодера',powerW:'расчётная мощность'};
  if(!Object.hasOwn(labels,metric))throw new Error('Неизвестное показание мотора');
  const value=telemetry?.[side]?.[metric];
  if(typeof value!=='number'||!Number.isFinite(value)||(metric==='powerW'&&value<0))throw new Error('Недоступно показание мотора: '+labels[metric]+'. Требуется телеметрия модели.');
  return value;
}
