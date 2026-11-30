import {SMART_TCRT_AO_V19,isSmartAnalogLineSensorV19} from './line-sensor-v19.js';
import {QTR_1A_V18,isQtr1aV18} from './line-sensor-v18.js';
/** Shared manufacturing/assembly contract. Lengths are metres; +Y up,
 * front is -Z. Hole centres are in the source plate frame, not a visual grid.
 * Both decks use the same revised plate. Original uploaded files remain intact.
 */
export const ASSEMBLY_V6 = Object.freeze({
  revision: 8,
  deckGap: .030,
  mounts: [[-.035, -.052], [.035, -.052], [-.034, .086], [.034, .086]],
  driver: { x: 0, z: .038, rotation: 0, supportHeight: .004,
    holes: [[-.0185, .0195], [.0185, .0195], [-.0185, .0565], [.0185, .0565]] },
  controller: { x: 0, z: .019, rotation: -Math.PI / 2, supportHeight: .006,
    alternate: { x: 0, z: .020, rotation: Math.PI / 2 },
    sourceHoles: [[.02413,.017145],[-.02413,.017145],[-.00889,-.034925],[.01905,-.034925]] },
  battery: { x: 0, z: .038, rotation: Math.PI / 2, trayFloor: 0,
    holes: [[0,.028075],[0,.047925]] },
  batteryAA: { x: 0, z: .022, rotation: 0, holes: [[0,.005],[0,.039]] },
  breadboard: { x: 0, z: -.028, rotation: Math.PI / 2, trayFloor: 0, attachment: 'self-adhesive' },
  powerSwitch: { x: -.03325, z: .06325, width: .0095, depth: .0145 },
  auxSwitch: { x: .0334, z: .06325, width: .0132, depth: .0192 },
  range: { x: 0, z: -.079, holes: [[-.015,-.064],[.015,-.064]],
    rawSensorY: .007, bracketHeight: .0295,
    underUpperBottomOffset: 0, underUpperZ: -.089,
    underUpperHoles: [[-.015,-.074],[.015,-.074]] },
  line: {
    sensorTopY: .013, sourceHole: [0,-.005],
    centre: { x: 0, z: -.0885, rotation: 0 },
    frontCentre: { x: 0, z: -.0885, rotation: 0 },
    front: [{x:-.0165,z:-.058,rotation:0},{x:.0165,z:-.058,rotation:0}],
    // The original author's pair is fixed when the plate is widened. Moving
    // from the front pair to these holes halves the mount-to-axle overhang.
    terrainCentre: { x: 0, z: -.037536, rotation: 0 },
    terrain: [{x:-.022,z:-.037536,rotation:0},{x:.022,z:-.037536,rotation:0}],
    insetCentre: { x: 0, z: -.0075, rotation: 0 },
    inset: [{x:-.0165,z:-.0075,rotation:0},{x:.0165,z:-.0075,rotation:0}],
    narrow: [{x:-.0165,z:-.085,rotation:0},{x:.0165,z:-.085,rotation:0}],
    wide: [{x:-.0445,z:-.074,rotation:Math.PI/2},{x:.0445,z:-.074,rotation:-Math.PI/2}],
  },
  servo: { adapterOffsetBelow: 0, mountFace: .0184, shaftY: .0299,
    shaftZ: -.0051, armLength: .070, armWidth: .008, armThickness: .003,
    angleMin: 0, angleMax: 180, neutralAngle: 0 },
  fastenerClearance: .0033,
});

/** The wider derivative adds a real 10 mm strip in total. Purchased parts,
 * fixed centre patterns and their bores retain their original dimensions. */
export const AUTHOR_VARIANTS_V6 = Object.freeze({
  'chassis-user-platform': { sideShift: 0, topPlateId: 'topPlate-user-copy' },
  'chassis-user-platform-wide': { sideShift: .005, topPlateId: 'topPlate-user-wide-copy' }
});

export function assemblyMountPointsV6(chassisId = 'chassis-user-platform') {
  const shift = AUTHOR_VARIANTS_V6[chassisId]?.sideShift || 0;
  return ASSEMBLY_V6.mounts.map(([x,z]) => [x + Math.sign(x) * shift, z]);
}

export function batteryPlacementV7(id) {
  return /^battery-[3468]aa$/.test(id || '') ? ASSEMBLY_V6.batteryAA : ASSEMBLY_V6.battery;
}

export function auxiliarySwitchPlacementV7(chassisId) {
  return { ...ASSEMBLY_V6.auxSwitch, x: ASSEMBLY_V6.auxSwitch.x + (AUTHOR_VARIANTS_V6[chassisId]?.sideShift || 0) };
}

/** Standard bought female/female M3 spacers in 5 mm length increments.
 * Keep the reflected-light module near its working distance when wheels change. */
export function lineSupportHeightV7(baseY, layout = 'front') {
  return Math.max(.005, Math.round((baseY - (layout === 'front' ? .01805 : .01305)) / .005) * .005);
}

export function controllerMountingHolesV6(alternate = false) {
  const p = alternate ? ASSEMBLY_V6.controller.alternate : ASSEMBLY_V6.controller;
  const c = Math.cos(p.rotation), s = Math.sin(p.rotation);
  return ASSEMBLY_V6.controller.sourceHoles.map(([x,z]) => [p.x+x*c+z*s,p.z-x*s+z*c]);
}

/** A line module's own mounting hole is 5 mm forward of its local origin. */
export function lineSensorPlacementsV6(count = 1, layout = 'front', chassisId = 'chassis-user-platform') {
  const shift = AUTHOR_VARIANTS_V6[chassisId]?.sideShift || 0;
  const mode = ['terrain','front','inset','narrow','wide'].includes(layout) ? layout : 'front';
  const pair = ASSEMBLY_V6.line[mode], centre = mode === 'terrain' ? ASSEMBLY_V6.line.terrainCentre : mode === 'front' ? ASSEMBLY_V6.line.frontCentre : mode === 'inset' ? ASSEMBLY_V6.line.insetCentre : ASSEMBLY_V6.line.centre;
  const anchors = count < 2 ? [centre] : count < 3 ? pair : [pair[0], centre, pair[1]];
  return anchors.map(original => {
    const a = { ...original, x: original.x + (mode === 'terrain' ? 0 : Math.sign(original.x) * shift) };
    return {
    x: a.x + Math.sin(a.rotation) * .005,
    z: a.z + Math.cos(a.rotation) * .005,
    rotation: a.rotation, hole: [a.x,a.z],
    };
  });
}

/** The same nominal component origins are used by the renderer and by the
 * assembly review. y remains a deck-relative offset until rendering. */
export function componentPlacementDefaultsV6(config, layout) {
  const hasUpper = !!layout.p.topPlate, deck = hasUpper ? 'upper' : 'base';
  const upperServo = hasUpper && config.servoLevel === 'upper';
  const servoThickness = upperServo ? layout.topThickness : layout.thickness;
  const battery = batteryPlacementV7(layout.p.battery);
  return {
    battery: { x: battery.x, z: battery.z, y: 0, deck: 'base', rotation: battery.rotation },
    controller: { x: ASSEMBLY_V6.controller.x, z: ASSEMBLY_V6.controller.z, y: 0, deck, rotation: ASSEMBLY_V6.controller.rotation },
    driver: { x: ASSEMBLY_V6.driver.x, z: ASSEMBLY_V6.driver.z, y: 0, deck: 'underside', rotation: ASSEMBLY_V6.driver.rotation },
    breadboard: { x: ASSEMBLY_V6.breadboard.x, z: ASSEMBLY_V6.breadboard.z, y: 0, deck, rotation: ASSEMBLY_V6.breadboard.rotation },
    sensor: { x: 0, z: upperServo ? ASSEMBLY_V6.range.underUpperZ : ASSEMBLY_V6.range.z,
      y: 0, deck: upperServo ? 'underUpper' : deck, rotation: 0 },
    lineSensor: { x: 0, z: 0, y: isQtr1aV18(layout.p.lineSensor) ? QTR_1A_V18.defaultGap + QTR_1A_V18.height - layout.baseY - layout.thickness : isSmartAnalogLineSensorV19(layout.p.lineSensor) ? SMART_TCRT_AO_V19.defaultGap + SMART_TCRT_AO_V19.opticalHeight - layout.baseY - layout.thickness : -lineSupportHeightV7(layout.baseY,config.lineSensorLayout) - layout.thickness, deck: 'base', rotation: 0 },
    servo: { x: layout.servoMount.x, z: layout.servoMount.z, y: -servoThickness - (layout.servoMount.adapterHeight || 0), deck: upperServo ? 'upper' : 'base', rotation: 0 },
    auxServo: { x: .030, z: .038, y: 0, deck, rotation: 0 }
  };
}
