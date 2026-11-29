/* High-level blocks use the native Scratch renderer and standard connections.
 * Hardware commands remain in the independent Arduino workspace. */
const slot=name=>({type:'input_value',name,check:'Number'});
const motorOptions=[['левый','LEFT'],['правый','RIGHT']];
const statement=(type,message0,args0=[],tooltip='')=>({type,message0,args0,previousStatement:null,nextStatement:null,inputsInline:true,style:'motion',tooltip});
export const ROBOT_LIFECYCLE_TYPES_V16=Object.freeze(['asa_setup','asa_loop','robot_start','robot_forever']);
export const SIMPLE_MOTOR_TYPES_V16=Object.freeze(['robot_motor','robot_motor_stop','robot_wheels','robot_stop','robot_servo','robot_distance','robot_line','robot_reflectance','robot_boolean']);
export const SIMPLE_COMMON_TYPES_V16=Object.freeze(['asa_setup','asa_loop','robot_start','robot_forever','asa_wait','asa_repeat','asa_forever','asa_if','asa_if_else','asa_while','asa_for','asa_number','asa_text','asa_math_add','asa_math_minus','asa_math_multiply','asa_math_divide','asa_math_modulo','asa_compare_lt','asa_compare_eq','asa_compare_gt','asa_logic_and','asa_logic_or','asa_logic_not','asa_random','asa_map','asa_constrain','asa_abs','asa_level','asa_var_get','asa_var_set','asa_var_change','asa_comment','asa_millis','asa_serial_print','asa_robot_joint_set','asa_robot_gripper','asa_robot_tool','asa_robot_tool_active']);
export const SIMPLE_ALLOWED_TYPES_V16=Object.freeze([...SIMPLE_MOTOR_TYPES_V16,...SIMPLE_COMMON_TYPES_V16]);
export const SIMPLE_NATIVE_DEFINITIONS_V16=Object.freeze([
  {type:'robot_start',message0:'в начале',message1:'%1',args1:[{type:'input_statement',name:'DO'}],colour:'#ffab19',extensions:['shape_hat'],tooltip:'Выполнить вложенные команды один раз после запуска робота.'},
  {type:'robot_forever',message0:'повторять всегда',message1:'%1',args1:[{type:'input_statement',name:'DO'}],colour:'#ffab19',extensions:['shape_hat'],tooltip:'Повторять вложенные команды, пока программа запущена.'},
  statement('robot_motor','мотор %1 %2 · скорость %3 %',[{type:'field_dropdown',name:'MOTOR',options:motorOptions},{type:'field_dropdown',name:'DIRECTION',options:[['вперёд','FORWARD'],['назад','BACKWARD']]},slot('SPEED')],'Задать направление и скорость одного мотора от 0 до 100%. Второй мотор сохраняет свою команду. Стороны указаны по ходу робота.'),
  statement('robot_motor_stop','остановить %1',[{type:'field_dropdown',name:'MOTOR',options:[['оба мотора','ALL'],['левый мотор','LEFT'],['правый мотор','RIGHT']]}],'Остановить выбранный мотор или оба. Команда второго мотора не изменяется.'),
  {type:'robot_boolean',message0:'%1',args0:[{type:'field_dropdown',name:'VALUE',options:[['истина','TRUE'],['ложь','FALSE']]}],output:'Boolean',outputShape:2,style:'operators',tooltip:'Истина или ложь для условий.'},
  statement('asa_robot_tool','инструмент %1',[{type:'field_dropdown',name:'TOOL',options:[['захват','gripper'],['присоска','suction'],['перо','pen']]}],'Выбрать инструмент виртуального манипулятора. После смены инструмент выключен.'),
  statement('asa_robot_tool_active','инструмент %1',[{type:'field_dropdown',name:'ACTIVE',options:[['включить','ON'],['выключить','OFF']]}],'Захват: закрыть или открыть. Присоска: включить или выключить. Перо: разрешить или остановить рисование при касании поверхности.')
]);
