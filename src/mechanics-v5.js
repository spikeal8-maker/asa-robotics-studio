import {getRoundMechanics,getRoundPlacementOptions} from './round-platform-v8.js';
import { getComponent, defaultRobotParts } from './catalog.js';
import { CHASSIS_PROFILES } from './user-chassis.js';
import { ASSEMBLY_V6, AUTHOR_VARIANTS_V6, assemblyMountPointsV6, componentPlacementDefaultsV6, auxiliarySwitchPlacementV7 } from './assembly-layout-v6.js';

const number = (value, fallback = 0) => Number.isFinite(+value) ? +value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Measurements from the supplied plate OBJ, in the baked Y-up orientation.
 * These are assembly datums, not a scale applied to a purchased CAD part.
 * Front is -Z. The custom plate's shallow motor pockets face down in v5.
 */
export const MECHANICAL_PROFILES = Object.freeze({
  'chassis-user-platform': {
    innerBracketX: .0185, bracketZ: .00649429438, motorPocketDepth: .001,
    bracketSlot: { width: .004, length: .01398502375 },
    rearMountZ: .0825, rearHoleX: .015, rearHoleZ: .0115,
    servo: { x: 0, z: -.06825, adapterHeight: 0, mountFace: .0184 },
    powerSwitch: { x: -.03325, z: .06325, width: .0095, depth: .0145 },
    verifiedProfile: true
  },
  'chassis-user-platform-wide': {
    innerBracketX: .0235, bracketZ: .00649429438, motorPocketDepth: .001,
    bracketSlot: { width: .004, length: .01398502375 },
    rearMountZ: .0825, rearHoleX: .015, rearHoleZ: .0115,
    servo: { x: 0, z: -.06825, adapterHeight: 0, mountFace: .0184 },
    powerSwitch: { x: -.03325, z: .06325, width: .0095, depth: .0145 },
    verifiedProfile: true
  },
  'chassis-user-oval': {
    innerBracketX: .0275, bracketZ: -.0051101, motorPocketDepth: 0,
    bracketSlot: { width: .003, length: .0125 },
    rearMountZ: .0885, rearHoleX: .015, rearHoleZ: .0115,
    servo: { x: 0, z: -.07095175, adapterHeight: .005, mountFace: .0184 },
    powerSwitch: { x: 0, z: .0024532, width: .009, depth: .0135 },
    verifiedProfile: true
  }
});

export const MECHANICAL_MOVABLE_SLOTS = new Set(['motorLeft', 'motorRight', 'motorMounts', 'standoffs', 'caster', 'casterRiser', 'powerSwitch', 'auxSwitch']);

export function robotComponent(config, slot) {
  const id = (config.parts || defaultRobotParts())[slot];
  return id ? { ...(getComponent(id) || {}), ...(config.specs?.[slot] || {}), id } : null;
}

function motorEnvelope(spec) {
  if (spec?.id === 'motor-tt-metal') return {
    shaft: [.00645, .0112, .020], innerBody: .0216, outerBody: .00192,
    outerShaft: .0087, holeOffsetZ: .0206, height: .0224, verifiedFit: false
  };
  if (spec?.motorType === 'tt') return {
    shaft: [0, .0112, .0193], innerBody: .0113, outerBody: .0093,
    outerShaft: .0183, holeOffsetZ: .0206, height: .0224, verifiedFit: true
  };
  return {
    shaft: spec?.shaftCenter || [0, number(spec?.height, .0224) / 2, 0],
    innerBody: number(spec?.width, .0206) / 2,
    outerBody: number(spec?.width, .0206) / 2,
    outerShaft: number(spec?.width, .030) / 2,
    holeOffsetZ: .0206, height: number(spec?.height, .0224), verifiedFit: false
  };
}

function mountPlacement(config, slot, defaults, mountY) {
  const stored = config.placements?.[slot] || {};
  return {
    x: number(stored.x, defaults.x), z: number(stored.z, defaults.z),
    y: mountY + number(stored.y, defaults.y || 0),
    rotation: number(stored.rotation, defaults.rotation || 0),
    offsetY: number(stored.y, defaults.y || 0), deck: 'mount'
  };
}

/** Cheap arithmetic shared by the renderer, editor and kinematic simulation.
 * All lengths are metres; rotations are radians; no Three.js objects are made.
 */
export function getRobotMechanics(config = {}) {
  if(config.parts?.chassis==='chassis-round-160')return getRoundMechanics(config,getComponent);
  const p = config.parts || defaultRobotParts(), chassis = robotComponent(config, 'chassis');
  const source = CHASSIS_PROFILES[p.chassis];
  const width = source?.width || number(chassis?.width, .138), depth = source?.depth || number(chassis?.depth, .2);
  const thickness = source?.thickness || Math.min(number(chassis?.height, .003), .004);
  const profile = MECHANICAL_PROFILES[p.chassis] || {
    innerBracketX: width * .19, bracketZ: .0065, motorPocketDepth: 0,
    rearMountZ: depth * .39, rearHoleX: .015, rearHoleZ: .0115,
    servo: { x: 0, z: -depth * .34, adapterHeight: 0, mountFace: .0184 },
    powerSwitch: { x: -width * .25, z: depth * .28, width: .0095, depth: .0145 },
    verifiedProfile: false
  };
  const radiusL = clamp(number(robotComponent(config, 'wheelLeft')?.diameter, number(config.wheelRadiusLeft, .0325) * 2) / 2, .012, .07);
  const radiusR = clamp(number(robotComponent(config, 'wheelRight')?.diameter, number(config.wheelRadiusRight, .0325) * 2) / 2, .012, .07);
  const radius = (radiusL + radiusR) / 2;
  const bodyHeight = Math.max(motorEnvelope(robotComponent(config, 'motorLeft')).height, motorEnvelope(robotComponent(config, 'motorRight')).height);
  const nominalBaseY = radius + bodyHeight / 2 - profile.motorPocketDepth;
  const requestedCasterHeight = number(robotComponent(config, 'caster')?.height, .0135);
  const selectedRiser = p.casterRiser ? number(robotComponent(config, 'casterRiser')?.height, .010) : 0;
  // The 33 mm bought caster and unscaled 10 mm printed spacers need 43 mm.
  // A 0.3 mm plate lift leaves 0.7 mm of the 1 mm motor pocket engaged; the
  // source bracket slots retain clearance for the unchanged M3 motor bolts.
  const smallCasterLift = p.caster === 'caster-swivel-21' && requestedCasterHeight + selectedRiser - nominalBaseY <= .0005
    ? Math.max(0, requestedCasterHeight + selectedRiser - nominalBaseY) : 0;
  const baseY = nominalBaseY + smallCasterLift;
  const gap = number(robotComponent(config, 'standoffs')?.height, .030);
  const topThickness = number(robotComponent(config, 'topPlate')?.height, .003), topY = baseY + thickness + gap;
  const authorVariant = AUTHOR_VARIANTS_V6[p.chassis], v6Profile = !!authorVariant;
  const fullUpper = ['topPlate-user-copy','topPlate-user-wide-copy','topPlate-oval-copy'].includes(p.topPlate);
  const mounts = v6Profile && fullUpper ? assemblyMountPointsV6(p.chassis) : source?.sourceMountsV5 || source?.mounts || [[-width * .3, -depth * .25], [width * .3, -depth * .25], [-width * .3, depth * .25], [width * .3, depth * .25]];
  const motors = {}, wheels = {}, defaults = {};
  for (const side of [-1, 1]) {
    const slot = side < 0 ? 'motorLeft' : 'motorRight', wheelSlot = side < 0 ? 'wheelLeft' : 'wheelRight';
    const spec = robotComponent(config, slot), envelope = motorEnvelope(spec), wheel = robotComponent(config, wheelSlot);
    const mountY = side < 0 ? radiusL : radiusR;
    const base = { x: side * (profile.innerBracketX + .0015 + envelope.innerBody), z: profile.bracketZ - envelope.holeOffsetZ, y: 0, rotation: 0, deck: 'mount' };
    defaults[slot] = { ...base, mountY };
    const placement = mountPlacement(config, slot, base, mountY);
    // The native shaft ends are retained. The bought wheel engages 5 mm of
    // the TT shaft and leaves 1 mm to the outer clamp; tyre width sets track.
    const axleToWheel = envelope.outerShaft + number(wheel?.width, .015) / 2 - .005;
    const c = Math.cos(placement.rotation), s = Math.sin(placement.rotation);
    motors[slot] = {
      ...placement, side, envelope, shaftCenter: envelope.shaft,
      fixedRotation: side < 0 ? { x: 0, y: Math.PI, z: 0 } : { x: Math.PI, y: 0, z: 0 },
      innerBracketOffset: -side * (envelope.innerBody + .0015),
      outerBracketOffset: side * (envelope.outerBody + .0015),
      bracketOffsetZ: envelope.holeOffsetZ,
      bracketBottomOffsetY: baseY + thickness - .027 - mountY,
      verifiedFit: envelope.verifiedFit && profile.verifiedProfile
    };
    wheels[wheelSlot] = {
      x: placement.x + side * axleToWheel * c, y: placement.y,
      z: placement.z - side * axleToWheel * s, rotation: placement.rotation,
      radius: mountY, axleToWheel
    };
  }
  const track = Math.abs(wheels.wheelRight.x - wheels.wheelLeft.x);
  const wheelZ = (wheels.wheelLeft.z + wheels.wheelRight.z) / 2;
  defaults.motorMounts = { x: 0, z: 0, y: 0, rotation: 0, deck: 'mount', mountY: 0 };
  defaults.standoffs = { x: 0, z: 0, y: 0, rotation: 0, deck: 'mount', mountY: baseY + thickness };
  defaults.caster = { x: 0, z: profile.rearMountZ, y: 0, rotation: 0, deck: 'mount', mountY: 0 };
  defaults.casterRiser = { x: 0, z: profile.rearMountZ, y: 0, rotation: 0, deck: 'mount', mountY: baseY - number(robotComponent(config, 'casterRiser')?.height, .010) };
  const switchDeckY = p.topPlate ? topY + topThickness : baseY + thickness;
  const smallSwitchDatum = v6Profile ? ASSEMBLY_V6.powerSwitch : profile.powerSwitch;
  defaults.powerSwitch = { x: smallSwitchDatum.x, z: smallSwitchDatum.z, y: 0, rotation: 0, deck: 'mount', mountY: switchDeckY };
  const auxSwitchDatum = auxiliarySwitchPlacementV7(p.chassis);
  defaults.auxSwitch = { x: auxSwitchDatum.x, z: auxSwitchDatum.z, y: 0, rotation: 0, deck: 'mount', mountY: switchDeckY };
  const mechanicalPlacements = {};
  for (const [slot, value] of Object.entries(defaults)) mechanicalPlacements[slot] = mountPlacement(config, slot, value, value.mountY);
  const requestedCaster = robotComponent(config, 'caster');
  const requestedHeight = number(requestedCaster?.height, .0135);
  const chosenRiserHeight = p.casterRiser ? number(robotComponent(config, 'casterRiser')?.height, .010) : 0;
  const adaptationRequired = !!requestedCaster && requestedHeight + chosenRiserHeight > baseY + .0001;
  const effectiveId = adaptationRequired ? 'caster-ball' : p.caster;
  const effectiveCaster = getComponent(effectiveId), casterHeight = number(effectiveCaster?.height, requestedHeight);
  const casterIsBall = effectiveCaster?.shape !== 'swivel';
  const caster = {
    ...mechanicalPlacements.caster, requestedId: p.caster, effectiveId,
    adaptationRequired, height: casterHeight, shape: casterIsBall ? 'ball' : 'swivel',
    adapterThickness: casterIsBall ? .002 : 0,
    spacerHeight: Math.max(0, baseY - casterHeight - (casterIsBall ? .002 : 0)),
    mountingPattern: { x: profile.rearHoleX, z: profile.rearHoleZ },
    // Rotated 2942 has 30 × 24.3 mm holes versus the plate's 30 × 23 mm.
    // M3 bolt centres halfway between both holes fit inside Ø4/Ø4.2 holes.
    swivelBoltOffsetZ: effectiveId === 'caster-swivel-21' ? .0115 : .011825,
    swivelRotation: effectiveId === 'caster-swivel-21' ? 0 : Math.PI / 2
  };
  const issues = [];
  if (p.chassis && !profile.verifiedProfile) issues.push({ severity: 'warning', code: 'unverified-frame-mounts', message: 'Для этого основания показана предварительная компоновка. Посадки моторов и крепление SG90 требуют отдельного переходника; толкатель отключён.' });
  if (adaptationRequired) issues.push({ severity: 'info', code: 'caster-auto-fit', message: 'Для этих колёс выбрана низкая шаровая опора с переходником.' });
  if (Math.abs(radiusL - radiusR) > .0005) issues.push({ severity: 'error', code: 'wheel-height-mismatch', message: 'Диаметры ведущих колёс различаются; горизонтальная установка основания невозможна.' });
  if ([p.motorLeft, p.motorRight].includes('motor-tt-metal')) issues.push({ severity: 'warning', code: 'tt-metal-case-fit', message: 'Корпус TT 1:90 шире исходной посадки: необходима проверка кармана и отдельное крепление.' });
  if (p.servo && p.servo !== 'servo-sg90') issues.push({ severity: 'warning', code: 'servo-cutout-fit', message: 'Вырез и толкатель рассчитаны на SG90. Для другого сервопривода нужен отдельный кронштейн.' });
  if (p.topPlate && gap < .026 && p.battery) issues.push({ severity: 'warning', code: 'deck-clearance', message: 'Низкие стойки могут не оставить места для батарей и проводов между пластинами.' });
  if (p.casterRiser && caster.spacerHeight + .0001 < number(robotComponent(config, 'casterRiser')?.height, .010)) issues.push({ severity: 'warning', code: 'caster-riser-height', message: 'Печатная проставка выше свободного места над выбранной задней опорой.' });
  if (p.chassis === 'chassis-user-oval') issues.push({ severity: 'warning', code: 'v6-oval-layout', message: 'Новая компоновка электроники и макетной платы рассчитана на авторское основание. Для овального шасси требуется отдельная монтажная пластина.' });
  if (v6Profile) {
    const nominal = { ...componentPlacementDefaultsV6(config, { p, baseY, thickness, topThickness, servoMount: profile.servo }), ...defaults };
    const same = (a, b) => ['x','y','z'].every(k => Math.abs(number(a[k]) - number(b[k])) < .000001)
      && Math.abs(Math.atan2(Math.sin(number(a.rotation)-number(b.rotation)), Math.cos(number(a.rotation)-number(b.rotation)))) < .000001
      && (a.deck || 'base') === (b.deck || 'base');
    const manual = Object.entries(config.placements || {}).some(([slot, value]) => {
      if (!p[slot] || !nominal[slot]) return false;
      const candidate = { ...nominal[slot], ...value }, allowed = [nominal[slot]];
      if (slot === 'controller') allowed.push({ ...nominal.controller, ...ASSEMBLY_V6.controller.alternate });
      return !allowed.some(preset => same(candidate, preset));
    });
    const review = [];
    if (manual) review.push('отверстия и зазоры после ручного перемещения');
    if (p.topPlate !== authorVariant.topPlateId || !p.standoffs || Math.abs(gap - ASSEMBLY_V6.deckGap) > .000001) review.push('крепление и высоту верхнего яруса');
    if (p.battery && !['battery-2x18650','battery-3aa','battery-4aa','battery-6aa','battery-8aa'].includes(p.battery)) review.push('посадку выбранного батарейного отсека');
    if (p.auxServo) review.push('отдельное крепление дополнительного сервопривода');
    if (review.length) issues.push({ severity: 'info', code: 'v6-layout-review', message: `Для выбранной компоновки проверьте ${review.join('; ')}.` });
  }
  return {
    p, width, depth, radiusL, radiusR, radius, baseY, nominalBaseY, smallCasterLift, thickness, gap, topY, topThickness, v6Profile,
    track, wheelZ, mounts, profile: source, mechanicalProfile: profile,
    casterZ: profile.rearMountZ, caster, motors, wheels, defaults,
    mechanicalPlacements, issues,
    servoMount: { ...profile.servo, y: baseY + thickness + profile.servo.adapterHeight },
    measuredFrom: 'assets/user-chassis/original/platform-parts.obj and oval-platform.obj'
  };
}

export function getMechanicalPlacementOptions(config, slot) {
  if(config.parts?.chassis==='chassis-round-160')return getRoundPlacementOptions(config,slot,getComponent);
  if (!MECHANICAL_MOVABLE_SLOTS.has(slot) || !config.parts?.[slot]) return null;
  const l = getRobotMechanics(config), datum = l.defaults[slot];
  if (!datum) return null;
  const { mountY, ...base } = datum;
  const travel = /^motor(Left|Right)$/.test(slot) ? .012 : slot === 'powerSwitch' ? .008 : .015;
  return {
    default: base,
    presets: [{ id: 'default', label: l.mechanicalProfile.verifiedProfile ? 'По исходным отверстиям' : 'Исходная компоновка', ...base }],
    bounds: { minX: base.x - travel, maxX: base.x + travel, minZ: base.z - travel, maxZ: base.z + travel, minY: slot === 'caster' ? 0 : -.005, maxY: /^motor(Left|Right)$/.test(slot) || slot === 'caster' ? .010 : .005 },
    decks: [{ id: 'mount', label: 'Место крепления', y: mountY }],
    mountPoints: [{ x: base.x, z: base.z }],
    gridStep: .001, placementKind: 'mechanical-mount',
    correction: true, measuredDatum: { x: base.x, y: mountY, z: base.z }
  };
}
