import {createCircuitV14} from './electronics-view-v14.js';
import {createProgramV14} from './program-editor-v14.js';
import {generateProgramCodeV14} from './program-runtime-v14.js';
// Keep the legacy Arduino generator for existing saved demos and regression compatibility.
(() => {
 const clamp=(value,min,max)=>Math.min(max,Math.max(min,Number(value)||0));
 const defaults={mode:'blocks',speed:60,threshold:20,turn:90,avoid:true,pattern:'avoid',cppCustom:null};
 const voltageLabel=value=>Number.isFinite(Number(value))?Number(value).toLocaleString('ru-RU')+' В':'—';
 function distanceSensor(robot={}) {const part=robot.specs?.sensor||{},single=part.protocol==='single-signal'||Number(part.pins)===3||robot.parts?.sensor==='sensor-ping3';return {single,name:single?'PING)))':'HC-SR04',label:part.label||(single?'Дальномер PING · 3 контакта':'Дальномер HC-SR04 · 4 контакта')};}
 function lineSensors(robot={}) {const part=robot.specs?.lineSensor||{},count=Math.round(clamp(robot.lineSensorCount??3,1,3));const digital=part.interface==='digital'||part.output==='DO'||robot.parts?.lineSensor==='lineSensor-tcrt5000';return {count,digital,pins:Array.from({length:count},(_,i)=>'A'+i),name:digital?'KY-033':'Аналоговый датчик',label:part.label||'Датчик линии',activeLevel:part.activeLevel==='LOW'?'LOW':'HIGH'};}
  function arduinoCode(p, robot = {}) {
    p={...defaults,...p};
    const pwm = Math.round(clamp(p.speed,0,100)*255/100);
    const duration = Math.round(clamp(p.turn,15,180)/90*520);
    const rL=Number(robot.wheelRadiusLeft||robot.wheelRadius||.034),rR=Number(robot.wheelRadiusRight||robot.wheelRadius||.034);
    const rpmL=Number(robot.motorRPMLeft||robot.motorRPM||180),rpmR=Number(robot.motorRPMRight||robot.motorRPM||180);
    const estimatedSpeed=(rL*rpmL+rR*rpmR)/2*Math.PI*2/60*.55;
    const squareDriveDuration = pwm > 0 ? Math.round(0.7 / (estimatedSpeed * clamp(p.speed,0,100) / 100) * 1000) : 0;
    const compact=robot.parts?.driver==='driver-tb6612',range=distanceSensor(robot),line=lineSensors(robot);
    const components=robot.specs||{};
    const driverNote=compact?'TB6612FNG: PWMA D5, PWMB D6; STBY соединён с 5 В.':'L298N: ENA D5, ENB D6. PWM-перемычки ENA/ENB сняты.';
    const header=`// ASA LAB — ${components.controller?.label||'Arduino Uno R3'}
// Драйвер: ${components.driver?.label||(compact?'TB6612FNG':'L298N')}
// Питание: ${components.battery?.label||'аккумуляторный блок'}; ${voltageLabel(components.battery?.voltage??7.4)} номинально.
// Учебная логическая схема, не готовая инструкция по монтажу.
// Проверьте питание, общую землю и документацию конкретной платы.
// ${driverNote}
// ${range.name}: ${range.single?'SIG D9, 5V, GND':'TRIG D9, ECHO D10, 5V, GND'}.
// Скорость и время поворота требуют калибровки реального робота.
`;
    const rangeDeclaration=range.single?'const byte SIG = 9;':'const byte TRIG = 9, ECHO = 10;';
    const rangeRead=range.single?`  // PING: один SIG сначала запускает измерение, затем принимает импульс.
  pinMode(SIG, OUTPUT);
  digitalWrite(SIG, LOW);
  delayMicroseconds(2);
  digitalWrite(SIG, HIGH);
  delayMicroseconds(5);
  digitalWrite(SIG, LOW);
  pinMode(SIG, INPUT);
  unsigned long duration = pulseIn(SIG, HIGH, 30000);`:`  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long duration = pulseIn(ECHO, HIGH, 30000);`;
    let lineDeclarations='';
    if(p.pattern==='line') {
      lineDeclarations=`
// ${line.label}: ${line.count} шт., слева направо ${line.pins.join('/')}.
const byte LINE_COUNT = ${line.count};
const byte LINE_PINS[] = {${line.pins.join(', ')}};
`;
      if(line.digital) lineDeclarations+=`// KY-033: DO подключены к ${line.pins.join('/')} как к цифровым входам.
// Настройте порог потенциометра. Для модуля с обратной полярностью замените HIGH/LOW.
const byte LINE_ACTIVE = ${line.activeLevel};

int readLine(byte i) {
  return digitalRead(LINE_PINS[i]) == LINE_ACTIVE ? 1000 : 0;
}
`;
      else lineDeclarations+=`// Аналоговый выход: чёрная полоса даёт более высокий уровень.
int lineMin[] = {${Array(line.count).fill(1023).join(', ')}};
int lineMax[] = {${Array(line.count).fill(0).join(', ')}};
bool lineCalibrated = false;

void calibrateLine() {
  // В течение 4 с проведите датчиками над белым фоном и чёрной линией.
  // Моторы во время калибровки остановлены.
  Serial.println("Move sensors across black and white for 4 seconds");
  unsigned long started = millis();
  while (millis() - started < 4000) {
    for (byte i = 0; i < LINE_COUNT; i++) {
      int value = analogRead(LINE_PINS[i]);
      lineMin[i] = min(lineMin[i], value);
      lineMax[i] = max(lineMax[i], value);
    }
    delay(5);
  }
  lineCalibrated = true;
  for (byte i = 0; i < LINE_COUNT; i++) {
    if (lineMax[i] - lineMin[i] < 80) lineCalibrated = false;
  }
}

int readLine(byte i) {
  int range = lineMax[i] - lineMin[i];
  if (range < 80) return 0;
  long value = (long)(analogRead(LINE_PINS[i]) - lineMin[i]) * 1000 / range;
  return constrain(value, 0, 1000);
}
`;
    }
    const lineSetup=p.pattern==='line'?`  for (byte pin : LINE_PINS) pinMode(pin, ${line.digital?'INPUT_PULLUP':'INPUT'});
${line.digital?'':'  calibrateLine();\n'}`:'';
    const beginning=header+`
const byte PWM_LEFT = 5, PWM_RIGHT = 6;
const byte LEFT_IN1 = 4, LEFT_IN2 = 7, RIGHT_IN1 = 8, RIGHT_IN2 = 12;
${rangeDeclaration}
const int SPEED = ${pwm};
const int SAFE_DISTANCE_CM = ${Math.round(p.threshold)};

void motors(int left, int right) {
  digitalWrite(LEFT_IN1, left >= 0);
  digitalWrite(LEFT_IN2, left < 0);
  digitalWrite(RIGHT_IN1, right >= 0);
  digitalWrite(RIGHT_IN2, right < 0);
  analogWrite(PWM_LEFT, constrain(abs(left), 0, 255));
  analogWrite(PWM_RIGHT, constrain(abs(right), 0, 255));
}

float distanceCm() {
${rangeRead}
  return duration == 0 ? -1 : duration / 58.0;
}
`+lineDeclarations+`
void setup() {
  const byte outputs[] = {PWM_LEFT, PWM_RIGHT, LEFT_IN1, LEFT_IN2, RIGHT_IN1, RIGHT_IN2${range.single?'':', TRIG'}};
  for (byte pin : outputs) pinMode(pin, OUTPUT);
  pinMode(${range.single?'SIG':'ECHO'}, INPUT);
  Serial.begin(9600);
  motors(0, 0);
${lineSetup}}

`;
    if(p.pattern==='line') {
      const noCalibration=line.digital?'':'!lineCalibrated || ';
      if(line.count===1) return beginning+`// Один датчик различает фон и полосу, но не определяет сторону потери линии.
// Поставьте его на край полосы; для другого края поменяйте знак correction.
void loop() {
  if (${noCalibration}SPEED == 0) {
    motors(0, 0);
  } else {
    float error = (readLine(0) - 500) / 500.0f;
    int correction = (int)(error * SPEED * 0.42f);
    motors(SPEED + correction, SPEED - correction);
  }
  delay(10);
}
`;
      return beginning+`void loop() {
  int total = 0;
  long weighted = 0;
  for (byte i = 0; i < LINE_COUNT; i++) {
    int value = readLine(i);
    total += value;
    weighted += (long)value * (2 * i - (LINE_COUNT - 1));
  }
  if (${noCalibration}SPEED == 0 || total < 120) {
    motors(0, 0); // Линия потеряна или калибровка не завершена.
  } else {
    float error = (float)weighted / (total * (LINE_COUNT - 1));
    int correction = (int)(error * SPEED * 0.85f);
    motors(SPEED + correction, SPEED - correction);
  }
  delay(10);
}
`;
    }
    if (p.pattern === 'square') {
      if (pwm === 0) return beginning + `void loop() {
  motors(0, 0);
  delay(100);
}
`;
      return beginning + `// Сторона квадрата: 70 см; поворот: 90 градусов.
// Время движения приблизительно по диаметру колёс и номинальным RPM.
// На реальном роботе откалибруйте движение/поворот или примените энкодеры.
const unsigned long DRIVE_TIME_MS = ${squareDriveDuration};

void loop() {
  for (byte side = 0; side < 4; side++) {
    motors(SPEED, SPEED);
    delay(DRIVE_TIME_MS);
    motors(0, 0);
    delay(150);
    motors(SPEED, -SPEED);
    delay(520);
    motors(0, 0);
    delay(150);
  }
}
`;
    }
    if (!p.avoid || p.pattern === 'straight') return beginning + `void loop() {
  motors(SPEED, SPEED);
  Serial.println(distanceCm());
  delay(20);
}
`;
    return beginning + `void loop() {
  float distance = distanceCm();
  Serial.println(distance);
  if (distance > 0 && distance < SAFE_DISTANCE_CM) {
    motors(0, 0);
    delay(150);
    motors(SPEED, -SPEED);
    delay(${duration});
    motors(0, 0);
    delay(100);
  } else {
    motors(SPEED, SPEED);
  }
  delay(20);
}
`;
  }

 window.RoboticsEditors={createCircuit:createCircuitV14,createProgram:createProgramV14,arduinoCode,generateProgramCode:generateProgramCodeV14};
})();
