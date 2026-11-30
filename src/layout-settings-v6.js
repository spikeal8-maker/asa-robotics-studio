import {isSmartAnalogLineSensorV19} from './line-sensor-v19.js';
export const SERVO_RANGE = Object.freeze({ min: 0, max: 180, parked: 0, forward: 90 });

const angle = value => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(SERVO_RANGE.min, Math.min(SERVO_RANGE.max, parsed)) : SERVO_RANGE.parked;
};

/** Persistent assembly choices. Coordinates remain in placements, not here. */
export function normalizeAssemblySettings(robot) {
  robot.servoAngle = angle(robot.servoAngle);
  robot.servoLevel = robot.servoLevel === 'upper' ? 'upper' : 'lower';
  robot.lineSensorLayout = ['front','inset','narrow','wide'].includes(robot.lineSensorLayout) ? robot.lineSensorLayout : isSmartAnalogLineSensorV19(robot.parts?.lineSensor) ? 'inset' : 'front';
  robot.rangeMount = 'bracket';
  robot.roundRangeMount = robot.roundRangeMount === 'upper' ? 'upper' : 'under';
  robot.roundLineLayout = ['front','wide','near'].includes(robot.roundLineLayout) ? robot.roundLineLayout : isSmartAnalogLineSensorV19(robot.parts?.lineSensor) ? 'near' : 'front';
  robot.powerSwitchOn = robot.parts?.powerSwitch ? robot.powerSwitchOn !== false : true;
  robot.accessoryPowerOn = robot.parts?.auxSwitch ? robot.accessoryPowerOn !== false : true;
  return robot;
}

export function readAssemblySettings(robot = {}, version = 9) {
  const previousAngle = Number(robot.servoAngle);
  return {
    servoAngle: angle(version < 6 ? (Number.isFinite(previousAngle) ? previousAngle : 0) + 90 : robot.servoAngle),
    servoLevel: robot.servoLevel === 'upper' ? 'upper' : 'lower',
    lineSensorLayout: ['front','inset','narrow','wide'].includes(robot.lineSensorLayout) ? robot.lineSensorLayout : (version < 7 ? 'narrow' : version < 8 ? 'inset' : 'front'),
    rangeMount: 'bracket',
    roundRangeMount: robot.roundRangeMount === 'upper' ? 'upper' : 'under',
    roundLineLayout: ['front','wide','near'].includes(robot.roundLineLayout) ? robot.roundLineLayout : 'front',
    powerSwitchOn: robot.powerSwitchOn !== false,
    accessoryPowerOn: robot.accessoryPowerOn !== false,
  };
}

/** Upgrade the untouched v6 starter layout; preserve manual projects and the
 * original saved JSON in its old storage key. Custom placements remain explicit. */
export function migrateStarterLayoutV7(robot = {}, version = 8) {
  const result={...robot,parts:{...(robot.parts||{})}};
  const author=['chassis-user-platform','chassis-user-platform-wide'].includes(result.parts.chassis);
  const unmodified=Object.keys(robot.placements||{}).length===0;
  if(version<7&&author&&unmodified){
    if(result.parts.standoffs==='standoffs-hex-50')result.parts.standoffs='standoffs-hex-30';
    if(!robot.lineSensorLayout||robot.lineSensorLayout==='narrow')result.lineSensorLayout='inset';
  }
  return result;
}

export function migrateStarterLayoutV8(robot = {}, version = 8) {
  const result=migrateStarterLayoutV7(robot,version);
  if(version<8&&result.parts.chassis==='chassis-user-platform-wide'&&!Object.keys(robot.placements||{}).length){result.lineSensorLayout='front';}
  result.builderMode=robot.builderMode==='custom'?'custom':'standard';
  return result;
}
