/** Explicit Studio host extension for the ASA Lab bounded Arduino interpreter.
 * Inputs are observations from the simulation, never access to route geometry.
 * Commands are returned as records; this module cannot mutate a robot or DOM. */
import {readProgramSensorValueV20,requireProgramSensorV20,requireProgramHardwareDistanceV20} from './manipulator-inputs-v20.js';
import {readMotorTelemetryV19} from './program-simple-v16.js';
export const STUDIO_VALUE_CALLS_V17=Object.freeze({
  _asaColor:[1,1],_asaKeyPressed:[1,1],_asaPointerAvailable:[0,0],_asaPointerX:[0,0],_asaPointerY:[0,0],
  _asaDistance:[0,1],_asaDistancePins:[2,2],_asaReflection:[1,1],_asaLine:[1,1],_asaPulse:[2,3],
  _asaMotorAngle:[1,1],_asaMotorTurns:[1,1],_asaMotorPower:[1,1],
  _asaServoRead:[1,1],_asaFmod:[2,2],_asaInt:[1,1],_asaFloorDiv:[2,2],
  _asaModulo:[2,2],_asaRangeInt:[1,1],_asaRangeStep:[1,1],
  _asaMinimum:[2,2],_asaMaximum:[2,2],_asaAbsolute:[1,1],
  _asaPyOr:[2,2],_asaPyAnd:[2,2],
  _asaRandomInt:[2,2],
});
export const STUDIO_COMMAND_CALLS_V17=Object.freeze({
  _asaMotor:[3,3],_asaTurn:[2,2],_asaStop:[0,1],_asaWheels:[2,2],_asaServo:[1,2],
  _asaJoint:[2,2],_asaGripper:[1,1],_asaTool:[1,1],_asaToolActive:[1,1],
  _asaWait:[1,1],_asaBegin:[0,0],_asaSensorsBegin:[0,0],
});
function finite(value){if(!Number.isFinite(value))throw new SyntaxError('Результат команды должен быть конечным числом');return value;}
function index(value){if(!Number.isInteger(value)||value<0||value>4)throw new SyntaxError('Датчик: left, right, third, rear_left или rear_right');return value;}
export function studioValueV17(name,args,inputs,validateOnly=false){
  if(validateOnly)return 0;
  args.forEach(finite);
  const observation=inputs?.__studio||{};
  const capability={_asaDistance:'distance',_asaDistancePins:'distance',_asaReflection:'reflection',_asaLine:'line',_asaMotorAngle:'motor',_asaMotorTurns:'motor',_asaMotorPower:'motor'}[name];if(capability)requireProgramSensorV20(observation.capabilities,capability);
  if(name==='_asaColor')return readProgramSensorValueV20(observation,'color',args[0]);
  if(name==='_asaKeyPressed')return readProgramSensorValueV20(observation,'keyboard',args[0]);
  if(name==='_asaPointerAvailable')return readProgramSensorValueV20(observation,'pointerAvailable');
  if(name==='_asaPointerX'||name==='_asaPointerY')return readProgramSensorValueV20(observation,name==='_asaPointerX'?'pointerX':'pointerY');
  if(name==='_asaDistance'){
    if(observation.isManipulator){if(args.length)throw new SyntaxError('У манипулятора используется один штатный датчик расстояния без номера стороны.');return readProgramSensorValueV20(observation,'distance');}
    if(!args.length||args[0]===8)return finite(observation.distanceCm??999);
    const channel=args[0];if(!Number.isInteger(channel)||channel<0||channel>7)throw new SyntaxError('Номер дальномера должен быть от 0 до 7.');
    // Legacy hosts keep their single scalar observation. Only its real front
    // channel is addressable; an absent side never aliases that reading.
    if(channel===0&&observation.rangeInstalledV29===undefined)return finite(observation.distanceCm??999);
    if(!observation.rangeInstalledV29?.[channel])throw new SyntaxError('Выбранный дальномер не установлен.');
    return finite(observation.rangeDistancesCmV29?.[channel]??999);
  }
  if(name==='_asaDistancePins'){
    requireProgramHardwareDistanceV20(observation.hardwareDistance);
    const [trig,echo]=args;if(!Number.isInteger(trig)||!Number.isInteger(echo))throw new SyntaxError('Выводы дальномера должны быть целыми номерами Uno.');
    if(observation.rangeWiringV29===undefined&&trig===9&&(observation.echoPin===9||observation.echoPin===10&&echo===10))return finite(observation.distanceCm??999);
    const channel=observation.rangeWiringV29?.find(c=>c.trig===trig&&(c.single||c.echo===echo));
    if(!channel)throw new SyntaxError('Эта пара выводов не назначена установленному дальномеру.');
    return finite(channel.distanceCm??999);
  }
  if(name==='_asaReflection')return finite(observation.reflection?.[index(args[0])]??1023);
  if(name==='_asaLine')return observation.line?.[index(args[0])]?1:0;
  if(name==='_asaMotorAngle'||name==='_asaMotorTurns'||name==='_asaMotorPower')return readMotorTelemetryV19(observation.motorTelemetry,args[0],{_asaMotorAngle:'angleDeg',_asaMotorTurns:'revolutions',_asaMotorPower:'powerW'}[name]);
  if(name==='_asaServoRead'){if(args[0]!==3)throw new SyntaxError('Сервопривод стандартной схемы подключён к D3');return finite(observation.servoAngle??0);}
  if(name==='_asaPulse'){
    requireProgramHardwareDistanceV20(observation.hardwareDistance);
    if(observation.rangeEchoCmV29){const channel=Number.isInteger(args[0])?observation.rangeEchoCmV29[args[0]]:null;if(!channel)throw new SyntaxError('Этот вывод не назначен сигналу ECHO/SIG установленного дальномера.');return args[1]&&channel.distanceCm<999?Math.round(channel.distanceCm*58):0;}
    if(args[0]!==observation.echoPin)throw new SyntaxError('Импульс дальномера считывается с D'+observation.echoPin);return args[1]&&observation.distanceCm<999?Math.round(observation.distanceCm*58):0;
  }
  if(name==='_asaFmod'){if(args[1]===0)throw new SyntaxError('Остаток от деления на ноль');return finite(args[0]%args[1]);}
  if(name==='_asaFloorDiv'){if(args[1]===0)throw new SyntaxError('Деление на ноль');return finite(Math.floor(args[0]/args[1]));}
  if(name==='_asaModulo'){if(args[1]===0)throw new SyntaxError('Остаток от деления на ноль');return finite(args[0]-Math.floor(args[0]/args[1])*args[1]);}
  if(name==='_asaRangeInt'||name==='_asaRangeStep'){if(!Number.isSafeInteger(args[0])||name==='_asaRangeStep'&&args[0]===0)throw new SyntaxError('range требует целые границы и ненулевой целый шаг');return args[0];}
  if(name==='_asaInt')return Math.trunc(args[0]);
  if(name==='_asaMinimum')return Math.min(...args);
  if(name==='_asaMaximum')return Math.max(...args);
  if(name==='_asaAbsolute')return Math.abs(args[0]);
  throw new SyntaxError('Неподдерживаемое выражение Studio: '+name);
}
export function studioStatementV17(name,args,state){
  if(state.validateOnly)return;
  args.forEach(finite);
  if(name==='_asaMotor'&&(![0,1,2].includes(args[0])||![0,1].includes(args[1])))throw new SyntaxError('Неверный мотор или направление');
  if(name==='_asaTurn'&&![0,1].includes(args[0]))throw new SyntaxError('Направление разворота: left или right');
  if(name==='_asaStop'&&args.length&&![0,1,2].includes(args[0]))throw new SyntaxError('Неверный мотор');
  if(name==='_asaTool'&&![0,1,2].includes(args[0]))throw new SyntaxError('Инструмент: gripper, suction или pen');
  if(name==='_asaJoint'&&(!Number.isInteger(args[0])||args[0]<1||args[0]>5))throw new SyntaxError('Номер сустава должен быть от 1 до 5');
  if(name==='_asaServo'&&args.length===2&&args[0]!==3)throw new SyntaxError('Сервопривод стандартной схемы подключён к D3');
  if(name==='_asaWait'){state.actions.push({kind:'delay',durationMs:Math.max(0,Math.min(600,args[0]))*1000});return;}
  if(name==='_asaServo'&&state.inputs?.__studio)state.inputs.__studio.servoAngle=Math.max(0,Math.min(180,args.at(-1)));
  state.actions.push({kind:'studio-command',name,args:[...args],atMs:state.simulationTimeMs});
}
