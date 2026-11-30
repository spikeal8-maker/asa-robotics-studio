/** Simple-mode shaft reporters and an explicit educational DC power estimate.
 * This is not an electrical measurement, a battery model or Arduino hardware.
 * Angles use the simulated output shaft, including wheel slip; direction is
 * known by the simulator, not inferred from a single-channel optical encoder.
 */
import {encoderPatternV20} from './encoder-pattern-v20.js';
const TAU = 2 * Math.PI;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const MOTOR_ENCODER_PPR_V19 = 20;
export const MOTOR_POWER_ASSUMPTIONS_V19 = Object.freeze({
  tt: Object.freeze({ nominalVoltage: 6, noLoadCurrentA: .15, stallCurrentA: 1.5 }),
  n20: Object.freeze({ nominalVoltage: 6, noLoadCurrentA: .07, stallCurrentA: .8 }),
});

export function motorElectricalModelV19(robot = {}, side = 'left') {
  const slot = side === 'right' ? 'motorRight' : 'motorLeft';
  const spec = robot.specs?.[slot] || {};
  const small = spec.motorType === 'n20' || robot.parts?.[slot] === 'motor-n20';
  const defaults = MOTOR_POWER_ASSUMPTIONS_V19[small ? 'n20' : 'tt'];
  const nominalVoltage = clamp(finite(spec.nominalVoltage, defaults.nominalVoltage), 1, 24);
  const noLoadCurrentA = clamp(finite(spec.modelNoLoadCurrentA, defaults.noLoadCurrentA), .001, 5);
  const stallCurrentA = clamp(finite(spec.modelStallCurrentA, defaults.stallCurrentA), noLoadCurrentA + .001, 20);
  const noLoadRpm = clamp(finite(spec.rpm, small ? 140 : 200), 1, 3000);
  const resistanceOhm = nominalVoltage / stallCurrentA;
  const backEmfVsPerRad = (nominalVoltage - noLoadCurrentA * resistanceOhm) / (noLoadRpm * TAU / 60);
  return { nominalVoltage, noLoadCurrentA, stallCurrentA, noLoadRpm, resistanceOhm, backEmfVsPerRad, parameterBasis: 'educational-assumptions' };
}

/** Average battery-side motor power: P = Vbattery * |PWM| * Icoil.
 * Icoil follows the DC back-EMF equation, with a lower bound for the drive's
 * declared load torque. Driver loss is included as a fixed voltage drop.
 * Regeneration, controller idle power, heating and battery discharge are absent.
 */
export function estimateMotorPowerV19(robot, side, raw, angularSpeedRadS) {
  const suffix = side === 'right' ? 'Right' : 'Left';
  const command = clamp(finite(raw?.['command' + suffix]), -1, 1);
  const duty = Math.abs(command);
  const model = motorElectricalModelV19(robot, side);
  const voltage = clamp(finite(raw?.voltage, robot?.batteryVoltage ?? model.nominalVoltage), 0, 24);
  const powered = raw?.powered !== false && robot?.powerSwitchOn !== false;
  if (!powered || duty < 1e-8 || voltage === 0) return { powerW: 0, currentA: 0, terminalVoltage: 0, model };
  const driver = robot?.parts?.driver || '';
  const driverDrop = driver === 'driver-l298n' ? 1.6 : driver.includes('tb6612') ? .25 : 0;
  const supply = Math.max(0, voltage - driverDrop);
  const terminalVoltage = supply * duty;
  const coilFromEmf = (terminalVoltage - model.backEmfVsPerRad * finite(angularSpeedRadS) * Math.sign(command)) / model.resistanceOhm;
  const loadRatio = clamp(finite(raw?.['loadRatio' + suffix]), 0, 1.5);
  const coilFromLoad = model.noLoadCurrentA + (model.stallCurrentA - model.noLoadCurrentA) * loadRatio;
  const availableCurrent = supply / model.resistanceOhm;
  const currentA = clamp(Math.max(coilFromEmf, Math.min(coilFromLoad, availableCurrent * duty)), 0, availableCurrent * 1.5);
  return { powerW: voltage * duty * currentA, currentA, terminalVoltage, model };
}

/** Call once after each fixed physics step, after wheelAngleL/R were updated. */
export function finalizeMotorTelemetryV19(robot = {}, sim = {}, dt = 0) {
  const raw = sim.motorTelemetry || {};
  const previous = sim._motorEncoderV19 || {};
  const next = {};
  for (const side of ['left', 'right']) {
    const suffix = side === 'left' ? 'Left' : 'Right';
    const key = side === 'left' ? 'wheelAngleL' : 'wheelAngleR';
    const angle = finite(sim[key]);
    const revolutions = angle / TAU;
    const angularSpeedRadS = dt > 0 && Number.isFinite(previous[side]) ? (angle - previous[side]) / dt : 0;
    const power = estimateMotorPowerV19(robot, side, raw, angularSpeedRadS);
    const encoder=encoderPatternV20(robot,side),ppr=encoder.pulsesPerRevolution;
    next[side] = {
      angleDeg: revolutions * 360,
      revolutions,
      pulses: Math.trunc(revolutions * ppr),
      pulsesPerRevolution: ppr,
      encoderAngleDeg: Math.trunc(revolutions * ppr) * 360 / ppr,
      encoderPattern: encoder.kind,
      angularSpeedRadS,
      rpm: angularSpeedRadS * 60 / TAU,
      powerW: power.powerW,
      currentA: power.currentA,
      terminalVoltage: power.terminalVoltage,
      command: finite(raw['command' + suffix]),
      powerIsEstimate: true,
      directionSource: 'simulated-output-shaft',
      model: power.model,
    };
  }
  sim._motorEncoderV19 = { left: finite(sim.wheelAngleL), right: finite(sim.wheelAngleR) };
  sim.motorTelemetry = { ...raw, ...next, powerModel: 'educational-dc-v19', encoderPpr: next.left.pulsesPerRevolution===next.right.pulsesPerRevolution?next.left.pulsesPerRevolution:null };
  return sim.motorTelemetry;
}

export function resetMotorTelemetryV19(robot = {}, sim = {}) {
  sim._motorEncoderV19 = { left: finite(sim.wheelAngleL), right: finite(sim.wheelAngleR) };
  sim.motorTelemetry = { commandLeft: 0, commandRight: 0, wheelSpeedLeft: 0, wheelSpeedRight: 0, voltage: finite(robot.batteryVoltage, 6), loadRatioLeft: 0, loadRatioRight: 0 };
  return finalizeMotorTelemetryV19(robot, sim, 0);
}
