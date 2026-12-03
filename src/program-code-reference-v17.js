import arduinoEntries from '../assets/asa-lab-v17/arduino-reference-data.json' with {type:'json'};
import {programSensorCapabilitiesV20,programHardwareDistanceAvailableV20} from './manipulator-inputs-v20.js';
import {isAnalogLineSensorV19} from './line-sensor-v19.js';
export {insertArduinoSnippet as insertProgramSnippetV17,arduinoSnippetDropTarget as programSnippetDropTargetV17} from './program-arduino-insertion-v17.js';
export const PROGRAM_SNIPPET_MIME_V17='application/x-asa-robot-code-snippet';
export const PROGRAM_REFERENCE_CATEGORIES_V24=Object.freeze([
  {id:'program',title:'Программа',categories:['program','basics']},
  {id:'robot',title:'Моторы и механизмы',categories:['robot']},
  {id:'sensors',title:'Датчики',categories:['sensors']},
  {id:'input',title:'Клавиши и указатель',categories:['input']},
  {id:'control',title:'Условия и циклы',categories:['control']},
  {id:'time',title:'Время и ожидание',categories:['time']},
  {id:'io',title:'Выводы Arduino',categories:['io','constant']},
  {id:'serial',title:'Монитор порта',categories:['serial']},
  {id:'types',title:'Переменные',categories:['types']},
  {id:'logic',title:'Логика',categories:['logic']},
  {id:'math',title:'Математика',categories:['math']},
]);
export function groupProgramReferenceV24(entries){return PROGRAM_REFERENCE_CATEGORIES_V24.map(group=>({...group,entries:entries.filter(entry=>group.categories.includes(entry.category))})).filter(group=>group.entries.length);}

// Keep the pinned upstream reference intact. This explicit Studio profile is
// checked by compiling and executing its examples with the actual text runtime.
const item=(id,title,signature,example,limits,category='robot',extra={})=>({id,command:id,title,signature,example,limits,category,completion:example,...extra});
const lineAdcLimits=robot=>isAnalogLineSensorV19(robot.parts?.lineSensor)?'АЦП 0–1023. Аналоговый выход AO: больше отражение — меньше напряжение.':'АЦП 0–1023. Цифровой DO KY-033 даёт только 0 или 1023; промежуточные значения требуют AO.';
const cppLanguage=new Set(['comment','statement','type-int','type-long','type-float','type-bool','type-byte','constant','assignment','if','if-else','for','while','switch','do-while','comparison','equality','logical-and','logical-or','logical-not','arithmetic']);
const cppCommands=new Set(['pinMode','digitalWrite','digitalRead','analogRead','analogWrite','delay','delayMicroseconds','map','constrain','abs','min','max','millis','micros','pulseIn','random','randomSeed','Serial.begin','Serial.print','Serial.println','Serial.available','Serial.read','HIGH','LOW','INPUT','INPUT_PULLUP','OUTPUT']);
const cppCommon=new Set(['map','constrain','abs','min','max','random','randomSeed','millis','micros','Serial.begin','Serial.print','Serial.println','Serial.available','Serial.read']);
function cppReference(control,robot){
  const read=control==='arduino'?'analogRead(A0)':programSensorCapabilitiesV20(robot).reflection?'sensors.reflection(LineSensor::Left)':'millis()',signal=control==='arduino'?'lowSignal':'dark',wait=control==='arduino'?'delay(20);':'wait(0.02);',echo=/ping/i.test(robot.parts?.sensor||'')?9:10;
  const samples={
    'language:comment':'// Моя программа робота',
    'language:statement':wait,
    'language:type-int':'int brightness = '+read+';',
    'language:type-long':'unsigned long elapsed = millis();',
    'language:type-float':'float value = 5.0 / 2.0;',
    'language:type-bool':'bool '+signal+' = '+read+' < 500;',
    'language:type-byte':'byte speed = 35;',
    'language:constant':'const int threshold = 500;',
    'language:assignment':'int counter = 0;\ncounter += 1;',
    'language:if':'if ('+read+' < 500) {\n  '+wait+'\n}',
    'language:if-else':'if ('+read+' < 500) {\n  '+wait+'\n} else {\n  '+wait+'\n}',
    'language:for':'for (int i = 0; i < 3; i++) {\n  '+wait+'\n}',
    'language:while':'int count = 0;\nwhile (count < 3) {\n  count++;\n  '+wait+'\n}',
    'language:switch':'int choice = 1;\nswitch (choice) {\n  case 1: '+wait+' break;\n  default: break;\n}',
    'language:do-while':'int count = 0;\ndo {\n  count++;\n  '+wait+'\n} while (count < 3);',
    'language:comparison':'bool '+signal+' = '+read+' < 500;',
    'language:equality':'bool equal = 40 == 40;',
    'language:logical-and':'int brightness = '+read+';\nbool middle = brightness > 300 && brightness < 700;',
    'language:logical-or':'int brightness = '+read+';\nbool outside = brightness < 300 || brightness > 700;',
    'language:logical-not':'bool stopped = true;\nbool moving = !stopped;',
    'command:pinMode':'pinMode(5, OUTPUT);',
    'command:digitalWrite':'pinMode(4, OUTPUT);\ndigitalWrite(4, HIGH);',
    'command:digitalRead':'int detected = digitalRead(A0);',
    'command:analogWrite':'pinMode(5, OUTPUT);\nanalogWrite(5, 128);',
    'command:map':'int pwm = map(512, 0, 1023, 0, 255);',
    'command:constrain':'int speed = constrain(120, 0, 100);',
    'command:abs':'int magnitude = abs(-35);',
    'command:min':'int limited = min(120, 100);',
    'command:max':'int limited = max(-20, 0);',
    'command:pulseIn':'long width = pulseIn('+echo+', HIGH, 30000);',
    'command:HIGH':'digitalWrite(4, HIGH);',
    'command:LOW':'digitalWrite(4, LOW);',
    'command:INPUT':'pinMode(A0, INPUT);',
    'command:INPUT_PULLUP':'pinMode(A0, INPUT_PULLUP);',
    'command:OUTPUT':'pinMode(5, OUTPUT);',
  };
  const expressions={digitalRead:'digitalRead(A0)',analogRead:'analogRead(A0)',analogWrite:'analogWrite(5, 128);',digitalWrite:'digitalWrite(4, HIGH);',pinMode:'pinMode(5, OUTPUT);',map:'map(512, 0, 1023, 0, 255)',constrain:'constrain(120, 0, 100)',abs:'abs(-35)',min:'min(120, 100)',max:'max(-20, 0)',millis:'millis()',micros:'micros()',pulseIn:'pulseIn('+echo+', HIGH, 30000)',random:'random(0, 100)','Serial.available':'Serial.available()','Serial.read':'Serial.read()'};
  const entries=arduinoEntries.filter(e=>e.id.startsWith('language:')?cppLanguage.has(e.id.slice(9)):(control==='arduino'?cppCommands:cppCommon).has(e.command)).map(e=>{
    const example=samples[e.id]??e.example;return {...e,example,completion:expressions[e.command]??example};
  });
  for(const e of entries){
    if(e.command==='pulseIn')e.limits='Длительность вычисляется по показанию выбранного дальномера. Форма электрического эхо-импульса не моделируется.';
    if(e.command==='analogRead')e.limits=lineAdcLimits(robot);
    if(e.command==='analogWrite')e.limits='ШИМ 0–255. D5 — левый мотор, D6 — правый; направление задаётся отдельно.';
  }
  return [
    item('command:setup','Начало программы','void setup()','void setup() {\n  '+wait+'\n}','Один раз при запуске.','program',{command:'setup',placement:'program'}),
    item('command:loop','Повторяющаяся программа','void loop()','void loop() {\n  '+wait+'\n}','Повторяется до остановки.','program',{command:'loop',placement:'program'}),...entries
  ];
}
function pythonReference(control,robot){
  const read=control==='arduino'?'analogRead(A0)':programSensorCapabilitiesV20(robot).reflection?'sensors.reflection("left")':'millis()';
  return [
    item('setup','Начало программы','def setup():','def setup():\n    wait(0.02)','Один раз при запуске.','program',{placement:'program'}),
    item('loop','Повторяющаяся программа','def loop():','def loop():\n    wait(0.02)','Повторяется до остановки.','program',{placement:'program'}),
    item('if','Условие','if условие:','if '+read+' < 500:\n    wait(0.02)','Тело условия выделяется отступом.','control'),
    item('if_else','Две ветви','if условие: … else:','if '+read+' < 500:\n    wait(0.02)\nelse:\n    wait(0.04)','Выполняется одна ветвь.','control',{completionLabel:'if'}),
    item('while','Цикл с условием','while условие:','count = 0\nwhile count < 3:\n    count += 1\n    wait(0.02)','В цикле оставляйте ожидание.','control'),
    item('for','Повторить N раз','for i in range(N):','for i in range(4):\n    wait(0.02)','i от 0 до N − 1.','control'),
    item('variable','Переменная','имя = значение','speed = 35','Числовая переменная.','types',{completionLabel:'speed'}),
    item('assignment','Изменить переменную','имя += значение','count = 0\ncount += 1','Поддерживаются =, +=, -=, *=, /= и %= для чисел.','types'),
    item('comment','Комментарий','# комментарий','# Пауза между показаниями датчиков\nwait(0.02)','Комментарий не исполняется. У тела функции или условия должна быть хотя бы одна команда.','basics'),
    item('elif','Несколько условий','if … elif … else:','value = 50\nif value < 30:\n    wait(0.02)\nelif value < 70:\n    wait(0.04)\nelse:\n    wait(0.06)','Выбирается первая подходящая ветвь.','control'),
    item('break','Прервать цикл','break','for i in range(5):\n    if i == 2:\n        break\n    wait(0.02)','break допустим только внутри цикла.','control'),
    item('continue','Следующий шаг цикла','continue','for i in range(3):\n    if i == 1:\n        continue\n    wait(0.02)','Пропускает оставшуюся часть текущего шага.','control'),
    item('return','Закончить свою команду','return','def pause_if_positive(seconds):\n    if seconds <= 0:\n        return\n    wait(seconds)','Без возвращаемого значения; внутри своей вспомогательной функции. В setup()/loop() ранний return не поддерживается.','control',{placement:'program'}),
    item('function','Своя команда','def имя(аргумент):','def pause_for(seconds):\n    wait(seconds)','Параметры числовые, возвращаемое значение не поддерживается. Вызов: pause_for(0.1).','program',{placement:'program'}),
    item('comparison','Сравнение чисел','< <= > >= == !=','equal = 40 == 40','Цепочки вроде a < b < c разделяйте через and.','logic'),
    item('logical_and','Оба условия','and','value = 500\nmiddle = value > 300 and value < 700','and вычисляет правую часть только при истинной левой.','logic'),
    item('logical_or','Хотя бы одно условие','or','value = 500\noutside = value < 300 or value > 700','or вычисляет правую часть только при ложной левой.','logic'),
    item('logical_not','Отрицание условия','not','stopped = True\nmoving = not stopped','Булевы значения True и False.','logic'),
    item('arithmetic','Числовые выражения','+ - * / // %','value = (12 + 6) / 4\nwhole = 7 // 2\nremainder = 7 % 2','/ делит дробно, // округляет вниз, % — остаток со знаком делителя. Степень ** не поддерживается.','math'),
    item('print','Вывести значение','print(value)','print('+read+')','Вывод в монитор.','serial',{completion:'print(42)'}),
    item('int','Целая часть','int(value)','value = int(3.8)','Отбрасывает дробную часть.','math',{completion:'int(3.8)'}),
    item('float','Числовое значение','float(value)','value = float(3)','Числовой профиль учебного исполнителя.','math',{completion:'float(3)'}),
    item('abs','Модуль числа','abs(value)','value = abs(-35)','Неотрицательный модуль.','math',{completion:'abs(-35)'}),
    item('min','Меньшее число','min(left, right)','value = min(120, 100)','Два числовых аргумента.','math',{completion:'min(120, 100)'}),
    item('max','Большее число','max(left, right)','value = max(-20, 0)','Два числовых аргумента.','math',{completion:'max(-20, 0)'}),
    item('random.randint','Случайное целое','random.randint(low, high)','value = random.randint(0, 100)','Целые границы от −1 000 000 до 1 000 000 включены.','math',{completion:'random.randint(0, 100)'}),
    item('math.fmod','Дробный остаток','math.fmod(left, right)','value = math.fmod(7.5, 2.0)','Остаток со знаком делимого; делитель не должен быть нулём. Из math доступна эта функция.','math',{completion:'math.fmod(7.5, 2.0)'}),
    item('map','Перевести диапазон','map(value, in_min, in_max, out_min, out_max)','pwm = map(512, 0, 1023, 0, 255)','Учебная команда Arduino, целочисленное отображение диапазона; это не Python map для коллекций.','math',{completion:'map(512, 0, 1023, 0, 255)'}),
    item('constrain','Ограничить число','constrain(value, minimum, maximum)','speed = constrain(120, 0, 100)','Ограничивает число заданным диапазоном.','math',{completion:'constrain(120, 0, 100)'}),
    item('millis','Время симуляции','millis()','elapsed = millis()','Миллисекунды симуляции.','time',{completion:'millis()'}),
  ];
}
export function programCommandReferenceV17(control,language,robot={parts:{sensor:'sensor-hcsr04',lineSensor:'lineSensor-tcrt5000-analog'},lineSensorCount:2}){
  const py=language==='python',arm=!!robot.manipulator,common=py?pythonReference(control,robot):cppReference(control,robot),capabilities=programSensorCapabilitiesV20(robot);
  const drive=arm?[
    item('joint','Повернуть сустав',py?'robot.joint(index, angle)':'armJoint(index, angle)',py?'robot.joint(1, 45)':'armJoint(1, 45);',robot.manipulator?.kind==='articulated'?'Суставы 1–5: основание, плечо, локоть, наклон и вращение кисти. J5 от −90° до 90°; аппаратная распиновка J5 не назначена.':'Суставы 1–4; диапазон определяется механизмом.','robot',{completionLabel:py?'robot.joint':'armJoint'}),
    item('gripper','Открыть захват',py?'robot.gripper(percent)':'armGripper(percent)',py?'robot.gripper(100)':'armGripper(100);','0 — закрыт, 100 — открыт.','robot',{completionLabel:py?'robot.gripper':'armGripper'}),
    item('tool','Выбрать инструмент',py?'robot.tool(name)':'armTool(tool)',py?'robot.tool("suction")':'armTool(ArmTool::Suction);','gripper — захват, suction — присоска, pen — перо.','robot',{completionLabel:py?'robot.tool':'armTool'}),
    item('tool_active','Включить инструмент',py?'robot.tool_active(enabled)':'armToolActive(enabled)',py?'robot.tool_active(True)':'armToolActive(true);','Выключение освобождает предмет; перо рисует при контакте.','robot',{completionLabel:py?'robot.tool_active':'armToolActive'}),
  ]:control==='simple'?[
    item('motors','Оба мотора вместе','motors.set(motor, direction, speed)',py?'motors.set("all", "forward", 35)':'motors.set(Motor::All, Direction::Forward, 35);','Одна команда задаёт обоим моторам направление и скорость 0–100%.','robot',{completionLabel:'motors.set'}),
    item('motor','Задать скорость мотора','motors.set(motor, direction, speed)',py?'motors.set("left", "forward", 35)':'motors.set(Motor::Left, Direction::Forward, 35);','Мотор, направление, скорость 0–100%.','robot',{completionLabel:'motors.set'}),
    item('turn','Развернуться на месте','motors.turn(direction, speed)',py?'motors.turn("left", 35)':'motors.turn(Turn::Left, 35);','Противоположное вращение колёс. Длительность или энкодер определяют угол; команда задаёт скорость 0–100%.','robot',{completionLabel:'motors.turn'}),
    item('wheels','Задать обе скорости','motors.wheels(left, right)',py?'motors.wheels(40, 60)':'motors.wheels(40, 60);','От −100% назад до 100% вперёд.','robot',{completionLabel:'motors.wheels'}),
    item('stop','Остановить мотор','motors.stop(motor)',py?'motors.stop("left")':'motors.stop(Motor::Left);','Другой мотор сохраняет команду.','robot',{completionLabel:'motors.stop'}),
    item('stop_all','Остановить оба мотора','motors.stop()',py?'motors.stop()':'motors.stop();','Нулевая скорость обоим моторам.','robot',{completionLabel:'motors.stop'}),
    item('distance','Прочитать расстояние',py?'sensors.distance_cm()':'sensors.distanceCm()',py?'distance = sensors.distance_cm()':'float distance = sensors.distanceCm();','Сантиметры; учитывается высота объектов.','sensors',{completionLabel:py?'sensors.distance_cm':'sensors.distanceCm',completion:py?'sensors.distance_cm()':'sensors.distanceCm()'}),
    item('reflection','Отражённый свет','sensors.reflection(sensor)',py?'brightness = sensors.reflection("left")':'int brightness = sensors.reflection(LineSensor::Left);','0 — тёмная поверхность, 1023 — светлая. Физическому датчику требуется AO.','sensors',{completionLabel:'sensors.reflection',completion:py?'sensors.reflection("left")':'sensors.reflection(LineSensor::Left)'}),
    item('line','Датчик линии','sensors.line(sensor)',py?'detected = sensors.line("left")':'bool detected = sensors.line(LineSensor::Left);','Логический результат: DO цифрового датчика либо сравнение АЦП аналогового датчика с порогом 512.','sensors',{completionLabel:'sensors.line',completion:py?'sensors.line("left")':'sensors.line(LineSensor::Left)'}),
    ...[['motor_angle','motorAngle','Угол виртуального энкодера','angle','Накопленный угол выходного вала / колеса в градусах со знаком.'],['motor_turns','motorTurns','Обороты виртуального энкодера','turns','Накопленные обороты выходного вала / колеса со знаком; один оборот равен 360°.'],['motor_power','motorPower','Расчётная мощность мотора','power','Неотрицательная электрическая мощность DC-модели в ваттах; это оценка, а не измерение реального датчика.']].map(([pythonName,cppName,title,variable,description])=>{const name=py?pythonName:cppName,call='sensors.'+name+'('+(py?'"left"':'Motor::Left')+')';return item(pythonName,title,'sensors.'+name+'(motor)',py?variable+' = '+call:'float '+variable+' = '+call+';',description+' Только простое управление; на Arduino нужны аппаратные энкодер и датчик тока.','sensors',{completionLabel:'sensors.'+name,completion:call});}),
    item('pusher','Угол толкателя','pusher.angle(degrees)',py?'pusher.angle(90)':'pusher.angle(90);','От 0 до 180°; ход ограничивают препятствия.','robot',{completionLabel:'pusher.angle'}),
  ]:[];
  const pins=control==='arduino'&&py?[
    item('pinMode','Режим вывода','pinMode(pin, mode)','pinMode(5, OUTPUT)','Настройка аппаратного вывода.','io'),
    item('digitalWrite','Цифровой выход','digitalWrite(pin, level)','pinMode(4, OUTPUT)\ndigitalWrite(4, HIGH)','HIGH/LOW — логический уровень.','io',{completion:'digitalWrite(4, HIGH)'}),
    item('digitalRead','Цифровой вход','digitalRead(pin)','detected = digitalRead(A0)','Значение 0 или 1.','io',{completion:'digitalRead(A0)'}),
    item('analogWrite','Скорость через ШИМ','analogWrite(pin, value)','pinMode(5, OUTPUT)\nanalogWrite(5, 128)','ШИМ 0–255, D5/D6 — моторы; направление отдельно.','io',{completion:'analogWrite(5, 128)'}),
    item('analogRead','Аналоговый вход','analogRead(pin)','value = analogRead(A0)',lineAdcLimits(robot),'io',{completion:'analogRead(A0)'}),
    item('delay','Пауза в миллисекундах','delay(ms)','delay(20)','Время симуляции.','time'),
    item('delayMicroseconds','Пауза в микросекундах','delayMicroseconds(us)','delayMicroseconds(50)','Время симуляции.','time'),
    item('micros','Время в микросекундах','micros()','elapsed = micros()','Микросекунды симуляции.','time',{completion:'micros()'}),
  ]:[];
  const servo=control==='arduino'&&!arm?[
    item('servoWrite','Угол сервопривода','servoWrite(pin, angle)',py?'servoWrite(3, 90)':'servoWrite(3, 90);','Стандартный сервопривод на D3.','io'),
    item('servoRead','Прочитать угол','servoRead(pin)',py?'angle = servoRead(3)':'int angle = servoRead(3);','Заданный угол сервопривода D3.','io',{completion:'servoRead(3)'}),
    item('distanceCm','Прочитать расстояние','distanceCm()',py?'distance = distanceCm()':'float distance = distanceCm();','Сантиметры от выбранного дальномера.','sensors',{completion:'distanceCm()'}),
  ]:[];
  const virtual=control==='simple'?[
    ...(arm&&capabilities.distance?[item('distance','Прочитать расстояние',py?'sensors.distance_cm()':'sensors.distanceCm()',py?'distance = sensors.distance_cm()':'float distance = sensors.distanceCm();','Расстояние от установленного на кисти датчика, см. Если препятствия нет в пределах 200 см, возвращается 200.','sensors',{completionLabel:py?'sensors.distance_cm':'sensors.distanceCm',completion:py?'sensors.distance_cm()':'sensors.distanceCm()'})]:[]),
    ...(capabilities.color?[item('color','Канал датчика цвета','sensors.color(channel)',py?'red = sensors.color("r")':'int red = sensors.color(ColorChannel::Red);','RGB 0–255: r / g / b, C++ ColorChannel::Red / Green / Blue. Датчик на кисти видит поверхность в пределах 10 см; отсутствие поверхности сообщает ошибку.','sensors',{completionLabel:'sensors.color',completion:py?'sensors.color("r")':'sensors.color(ColorChannel::Red)'})]:[]),
    ...(capabilities.keyboard?[
      item('key_pressed','Клавиша удерживается',py?'input.key_pressed(key)':'input.keyPressed(key)',py?'pressed = input.key_pressed("space")':'bool pressed = input.keyPressed(Key::Space);','Истина всё время удержания. Учебные клавиши: space, up/down/left/right, enter, escape, a–z, 0–9. C++ Key::Space/Up/Down/Left/Right/Enter/Escape/A…Z/Digit0…Digit9. Ввод в редакторах и сочетания Ctrl/Alt/Meta не считываются.','input',{completionLabel:py?'input.key_pressed':'input.keyPressed',completion:py?'input.key_pressed("space")':'input.keyPressed(Key::Space)'}),
      item('key_press','Одно действие на нажатие',py?'while not input.key_pressed("space"):':'while (!input.keyPressed(Key::Space))',py?'while not input.key_pressed("space"):\n    wait(0.02)\nprint(1)\nwhile input.key_pressed("space"):\n    wait(0.02)':'while (!input.keyPressed(Key::Space)) {\n  wait(0.02);\n}\nSerial.begin(9600);\nSerial.println(1);\nwhile (input.keyPressed(Key::Space)) {\n  wait(0.02);\n}','Ожидает нажатие, выполняет действие один раз и ждёт отпускания. В loop() готов к следующему нажатию. Замените вывод 1 своим действием.','input'),
      item('key_hold','Действие пока клавиша нажата',py?'if input.key_pressed("up"):':'if (input.keyPressed(Key::Up))',py?'if input.key_pressed("up"):\n    '+(arm?'robot.tool_active(True)':'motors.set("all", "forward", 35)')+'\nelse:\n    '+(arm?'robot.tool_active(False)':'motors.stop()')+'\nwait(0.02)':'if (input.keyPressed(Key::Up)) {\n  '+(arm?'armToolActive(true);':'motors.set(Motor::All, Direction::Forward, 35);')+'\n} else {\n  '+(arm?'armToolActive(false);':'motors.stop();')+'\n}\nwait(0.02);','Поместите в loop(). Отпускание клавиши выключает действие; направление и мощность задаются здесь, в программе.','input'),
    ]:[]),
    ...(capabilities.pointer?[item('pointer_available','Указатель на поле',py?'input.pointer_available()':'input.pointerAvailable()',py?'present = input.pointer_available()':'bool present = input.pointerAvailable();','Проверьте перед чтением координат. На телефоне сигнал активен во время касания поля в режиме указателя.','sensors',{completionLabel:py?'input.pointer_available':'input.pointerAvailable',completion:py?'input.pointer_available()':'input.pointerAvailable()'}),item('pointer_x','Указатель X, см',py?'input.pointer_x()':'input.pointerX()',py?'if input.pointer_available():\n    x = input.pointer_x()':'if (input.pointerAvailable()) { float x = input.pointerX(); }','Координата X поля в сантиметрах от центра. Наведите указатель на поле. Кнопки мыши не считываются.','sensors',{completionLabel:py?'input.pointer_x':'input.pointerX',completion:py?'input.pointer_x()':'input.pointerX()'}),item('pointer_y','Указатель Y, см',py?'input.pointer_y()':'input.pointerY()',py?'if input.pointer_available():\n    y = input.pointer_y()':'if (input.pointerAvailable()) { float y = input.pointerY(); }','Координата Y поля в сантиметрах от центра; соответствует второй горизонтальной оси поля.','sensors',{completionLabel:py?'input.pointer_y':'input.pointerY',completion:py?'input.pointer_y()':'input.pointerY()'})]:[])
  ]:[];
  const sensorRequirement={distance:'distance',distanceCm:'distance',reflection:'reflection',line:'line','command:pulseIn':'distance'};
  const extra=py?[
    ...(control==='simple'?[item('micros','Время в микросекундах','micros()','elapsed = micros()','Микросекунды симуляции.','time',{completion:'micros()'})]:[]),
    ...(control==='simple'?[item('serialAvailable','Байты на входе порта','serialAvailable()','available = serialAvailable()','Количество доступных байтов. Введите строку в мониторе порта и нажмите «Отправить».','serial'),item('serialRead','Прочитать байт порта','serialRead()','incoming = serialRead()','Нет входящего байта — возвращается −1.','serial')]:[]),
    ...(control==='arduino'?[item('serialAvailable','Байты на входе порта','serialAvailable()','available = serialAvailable()','Количество доступных байтов. В этой Studio внешние входящие данные порта не подключены, поэтому 0.','serial'),item('serialRead','Прочитать байт порта','serialRead()','incoming = serialRead()','Нет входящего байта — возвращается −1.','serial'),...(programHardwareDistanceAvailableV20(robot)?[item('pulseIn','Длительность эха','pulseIn(pin, level, timeout)','width = pulseIn('+(/ping/i.test(robot.parts?.sensor||'')?9:10)+', HIGH, 30000)','Микросекунды, вычисленные по дальномеру; форма электрического импульса не моделируется.','time')]:[])]:[]),
  ]:[
    item('language:break','Прервать цикл','break;','for (int i = 0; i < 5; i++) {\n  if (i == 2) { break; }\n  wait(0.02);\n}','Внутри цикла или switch.','control'),
    item('language:continue','Следующий шаг цикла','continue;','for (int i = 0; i < 3; i++) {\n  if (i == 1) { continue; }\n  wait(0.02);\n}','Пропускает оставшуюся часть текущего шага цикла.','control'),
    item('language:return','Закончить свою команду','return;','void pauseIfPositive(double seconds) {\n  if (seconds <= 0) { return; }\n  wait(seconds);\n}','Без значения, внутри своей вспомогательной функции void. В setup()/loop() ранний return не поддерживается.','control',{placement:'program'}),
    item('language:function','Своя команда','void имя(double argument)','void pauseFor(double seconds) {\n  wait(seconds);\n}','Функция void с числовыми параметрами. Вызов: pauseFor(0.1);','program',{placement:'program'}),
    item('command:fmod','Дробный остаток','fmod(left, right)','float value = fmod(7.5, 2.0);','Делитель не должен быть нулём.','math',{completion:'fmod(7.5, 2.0)'}),
  ];
  return [...drive,...pins,...servo,...virtual,item('wait','Подождать','wait(seconds)',py?'wait(0.02)':'wait(0.02);','Длительность в секундах.','time'),...common,...extra].map(entry=>entry.id.startsWith('pointer_')?{...entry,category:'input'}:entry).filter(entry=>entry.id==='command:pulseIn'?programHardwareDistanceAvailableV20(robot):!sensorRequirement[entry.id]||capabilities[sensorRequirement[entry.id]]);
}
export function filterProgramReferenceV17(entries,query){const q=String(query||'').trim().toLocaleLowerCase('ru');return q?entries.filter(e=>[e.title,e.signature,e.limits,e.example].join(' ').toLocaleLowerCase('ru').includes(q)):entries;}

export function serialEchoExampleV29(language){
  if(language==='python')return [
    'from asa_robot import serialAvailable, serialRead, wait', '',
    'def setup():', '    print(42)', '', 'def loop():',
    '    if serialAvailable() > 0:', '        print(serialRead())', '    wait(0.02)'
  ].join('\n');
  return ['void setup() {', '  Serial.begin(9600);', '  Serial.println(42);', '}', '',
    'void loop() {', '  if (Serial.available() > 0) {', '    Serial.println(Serial.read());', '  }', '  delay(20);', '}'].join('\n');
}
