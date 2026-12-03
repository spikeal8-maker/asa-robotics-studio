/* Complete Arduino helpers for the simple algorithm. Definitions are placed
 * after setup/loop so users first see the same motors/sensors API as in blocks. */
import {spatialCppSensorSupportV29} from './sensor-program-v29.js';
export function simpleCppSupportV16({single=false,servo=false,lineAnalog=false,turn=false,robot=null}={}){
  const declarations=`enum class Motor { Left, Right, All };
enum class Direction { Forward, Backward };
${turn?'enum class Turn { Left, Right };\n':''}enum class LineSensor { Left, Right, Third };
class AsaMotors {
  int left_ = 0, right_ = 0;
  void apply();
public:
  void begin();
  void set(Motor motor, Direction direction, int speed);
  void stop(Motor motor = Motor::All);
  void wheels(int left, int right);
${turn?'  void turn(Turn direction, int speed);\n':''}
};
class AsaSensors {
public:
  void begin();
  float distanceCm();
  bool line(LineSensor sensor);
  int reflection(LineSensor sensor);
};
AsaMotors motors;
AsaSensors sensors;
void wait(float seconds);
${servo?'class AsaPusher { public: void angle(int degrees); };\nAsaPusher pusher;\n':''}`;
  const implementation=`// Реализация простого API для Arduino Uno + L298N.
// Левый мотор: ENA D5, IN1 D4, IN2 D7. Правый: ENB D6, IN3 D8, IN4 D12.
// Дальномер ${single?'PING: SIG D9':'HC-SR04: TRIG D9, ECHO D10'}; датчики линии A0/A1/A2.
// Порог цифрового выхода датчика линии и направление моторов проверьте на своей сборке.
void AsaMotors::begin() {
  const byte pins[] = {4, 5, 6, 7, 8, 12};
  for (byte pin : pins) pinMode(pin, OUTPUT);
  stop();
}
void AsaMotors::apply() {
  digitalWrite(4, left_ > 0); digitalWrite(7, left_ < 0);
  digitalWrite(8, right_ > 0); digitalWrite(12, right_ < 0);
  analogWrite(5, abs(left_) * 255L / 100);
  analogWrite(6, abs(right_) * 255L / 100);
}
void AsaMotors::set(Motor motor, Direction direction, int speed) {
  int command = constrain(speed, 0, 100) * (direction == Direction::Backward ? -1 : 1);
  if (motor != Motor::Right) left_ = command;
  if (motor != Motor::Left) right_ = command;
  apply();
}
void AsaMotors::stop(Motor motor) {
  if (motor != Motor::Right) left_ = 0;
  if (motor != Motor::Left) right_ = 0;
  apply();
}
void AsaMotors::wheels(int left, int right) {
  left_ = constrain(left, -100, 100);
  right_ = constrain(right, -100, 100);
  apply();
}
${turn?'void AsaMotors::turn(Turn direction, int speed) {\n  int value = constrain(speed, 0, 100);\n  int left = direction == Turn::Right ? value : -value;\n  wheels(left, -left);\n}\n':''}
void AsaSensors::begin() {
  pinMode(9, OUTPUT);
  ${single?'':'pinMode(10, INPUT);'}
  pinMode(A0, INPUT); pinMode(A1, INPUT); pinMode(A2, INPUT);
}
float AsaSensors::distanceCm() {
  ${single?'pinMode(9, OUTPUT); ':''}digitalWrite(9, LOW); delayMicroseconds(2);
  digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
  ${single?'pinMode(9, INPUT); ':''}unsigned long pulse = pulseIn(${single?'9':'10'}, HIGH, 30000);
  return pulse ? pulse / 58.0f : 999.0f;
}
bool AsaSensors::line(LineSensor sensor) {
  const byte pins[] = {A0, A1, A2};
  ${lineAnalog?'// Учебный порог АЦП; для реальной поверхности требуется калибровка.\n  return analogRead(pins[(int)sensor]) >= 512;':'return digitalRead(pins[(int)sensor]) == HIGH;'}
}
// Для reflection нужен аналоговый выход AO отражательного датчика.
// Трёхконтактный KY-033 с DO даёт только пороговый сигнал для line().
// Полярность: освещённая поверхность даёт меньшее напряжение фототранзистора;
// инвертируем АЦП: 0 — чёрная, 1023 — белая. Калибруйте на своей поверхности.
int AsaSensors::reflection(LineSensor sensor) {
  const byte pins[] = {A0, A1, A2};
  return 1023 - constrain(analogRead(pins[(int)sensor]), 0, 1023);
}
void wait(float seconds) { delay((unsigned long)(constrain(seconds, 0.0f, 600.0f) * 1000.0f)); }
${servo?'void AsaPusher::angle(int degrees) { servoWrite(3, constrain(degrees, 0, 180)); }\n':''}`;
  return spatialCppSensorSupportV29({declarations,implementation},robot);
}

