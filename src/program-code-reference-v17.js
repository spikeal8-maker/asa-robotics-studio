import arduinoEntries from '../assets/asa-lab-v17/arduino-reference-data.json' with {type:'json'};
export {insertArduinoSnippet as insertProgramSnippetV17,arduinoSnippetDropTarget as programSnippetDropTargetV17} from './program-arduino-insertion-v17.js';
export const PROGRAM_SNIPPET_MIME_V17='application/x-asa-robot-code-snippet';
const item=(id,title,signature,example,limits,category='robot')=>({id,command:id,title,signature,example,limits,category});
export function programCommandReferenceV17(control,language,robot={}){
  const py=language==='python',arm=!!robot.manipulator;
  const common=py?[
    item('if','Условие','if условие:', 'if sensors.reflection("left") < 500:\n    motors.stop("left")','Отступы определяют тело условия.','control'),
    item('while','Повторение','while условие:', 'while True:\n    wait(0.02)','В цикле оставляйте ожидание.','control'),
    item('for','Повторить N раз','for i in range(N):','for i in range(4):\n    wait(1)','i принимает значения от 0 до N − 1.','control'),
    item('variable','Переменная','имя = значение','speed = 35','Числовая переменная хранит значение.','types'),
    item('print','Вывести значение','print(value)','print(sensors.distance_cm())','Вывод значения в монитор.','serial')
  ]:arduinoEntries.filter(e=>control==='arduino'||['basics','control','logic','types','math'].includes(e.category));
  if(control==='arduino'&&!py)return common;
  if(control==='arduino'&&py)return [
    item('pinMode','Режим вывода','pinMode(pin, mode)','pinMode(5, OUTPUT)','Настройка аппаратного вывода.','io'),
    item('digitalWrite','Цифровой выход','digitalWrite(pin, level)','digitalWrite(4, HIGH)','HIGH/LOW задают логический уровень.','io'),
    item('analogWrite','Скорость через ШИМ','analogWrite(pin, value)','analogWrite(5, 128)','Значение от 0 до 255.','io'),
    item('analogRead','Аналоговый вход','analogRead(pin)','value = analogRead(A0)','Значение АЦП от 0 до 1023.','io'),
    item('delay','Пауза','delay(ms)','delay(20)','Длительность в миллисекундах.','time'),...common.filter(e=>!['if','print'].includes(e.id))
  ];
  const drive=arm?[
    item('joint','Повернуть сустав',py?'robot.joint(index, angle)':'armJoint(index, angle)',py?'robot.joint(1, 45)':'armJoint(1, 45);','Суставы 1–4; диапазон определяется механизмом.'),
    item('tool','Выбрать инструмент',py?'robot.tool(name)':'armTool(tool)',py?'robot.tool("suction")':'armTool(ArmTool::Suction);','gripper — захват, suction — присоска, pen — перо.'),
    item('tool_active','Включить инструмент',py?'robot.tool_active(enabled)':'armToolActive(enabled)',py?'robot.tool_active(True)':'armToolActive(true);','Выключение освобождает предмет; перо рисует при контакте.')
  ]:[
    item('motor','Задать мотору скорость',py?'motors.set(motor, direction, speed)':'motors.set(motor, direction, speed)',py?'motors.set("left", "forward", 35)':'motors.set(Motor::Left, Direction::Forward, 35);','Левый/правый, вперёд/назад, команда 0–100%. Фактическая скорость зависит от нагрузки.'),
    item('stop','Остановить мотор',py?'motors.stop(motor)':'motors.stop(motor)',py?'motors.stop("left")':'motors.stop(Motor::Left);','Выбранный мотор остановится; другой сохраняет команду.'),
    item('stop_all','Остановить оба мотора','motors.stop()',py?'motors.stop()':'motors.stop();','Команда нулевой скорости обоим моторам.'),
    item('distance','Прочитать расстояние',py?'sensors.distance_cm()':'sensors.distanceCm()',py?'distance = sensors.distance_cm()':'float distance = sensors.distanceCm();','Сантиметры. Дальномер учитывает высоту объектов.','sensors'),
    item('reflection','Прочитать отражённый свет','sensors.reflection(sensor)',py?'brightness = sensors.reflection("left")':'int brightness = sensors.reflection(LineSensor::Left);','0 — тёмная поверхность, 1023 — светлая. На реальном датчике требуется аналоговый выход AO.','sensors'),
    item('pusher','Угол сервопривода толкателя','pusher.angle(degrees)',py?'pusher.angle(90)':'pusher.angle(90);','Угол от 0 до 180°; физический ход ограничивают препятствия.')
  ];
  return [...drive,item('wait','Подождать','wait(seconds)',py?'wait(0.02)':'wait(0.02);','Длительность в секундах.','time'),...common];
}
export function filterProgramReferenceV17(entries,query){const q=String(query||'').trim().toLocaleLowerCase('ru');return q?entries.filter(e=>[e.title,e.signature,e.limits,e.example].join(' ').toLocaleLowerCase('ru').includes(q)):entries;}
