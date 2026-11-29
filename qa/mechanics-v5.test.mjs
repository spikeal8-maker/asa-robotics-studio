import assert from 'node:assert/strict';
import * as THREE from 'three';
import { defaultRobotParts, normalizeRobot, getComponent } from '../src/catalog.js';
import { userChassisModels } from '../src/user-chassis.js';
import { buildComponentModel, createRobotModel, getRobotMechanics, getRobotPlacementOptions, getRobotPusherPose } from '../src/robot-model.js';

const epsilon = .000002, checks = [];
const near = (actual, expected, tolerance = epsilon) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const ray = new THREE.Raycaster();
function verticalHits(object, x, z, upward = false) {
  ray.set(new THREE.Vector3(x, upward ? -.15 : .25, z), new THREE.Vector3(0, upward ? 1 : -1, 0));
  return ray.intersectObject(object, true);
}
function make(chassis, overrides = {}) {
  const config = normalizeRobot({ parts: { ...defaultRobotParts(), chassis, ...(overrides.parts || {}) }, placements: {}, lineSensorCount: 3, servoAngle: 0, ...overrides });
  const model = createRobotModel(config); model.update({ robot: config, sim: { servoAngle: 0 } }, true); model.group.updateMatrixWorld(true);
  return { config, model, layout: getRobotMechanics(config) };
}
function tagged(root, componentId) {
  let result;
  root.traverse(node => { if (node.userData.componentId === componentId) result = node; });
  return result;
}
function penetratingVertices(part, plate, low, high) {
  const seen = new Set(), failures = [];
  part.traverse(object => {
    if (!object.isMesh) return;
    const positions = object.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const point = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
      if (point.y < low + .0001 || point.y > high - .0001) continue;
      const key = point.toArray().map(x => x.toFixed(7)).join(','); if (seen.has(key)) continue; seen.add(key);
      const heights = verticalHits(plate, point.x, point.z).map(hit => hit.point.y);
      if (heights.length >= 2 && point.y > Math.min(...heights) + .0001 && point.y < Math.max(...heights) - .0001) failures.push(point.toArray());
    }
  });
  return failures;
}

const custom = make('chassis-user-platform'), oval = make('chassis-user-oval');
for (const item of [custom, oval]) {
  const { config, model, layout } = item, chassisId = config.parts.chassis, plate = model.parts.get('chassis');
  // These rays query the actual supplied mesh, rather than only comparing the
  // placement constants with a second copy of the same constants.
  for (const [x, z] of layout.mounts) {
    assert.equal(verticalHits(plate, x, z).length, 0, `${chassisId}: standoff is not over a real hole`);
    assert.ok(verticalHits(plate, x + .003, z).length > 0, `${chassisId}: test must also hit the adjacent solid plate`);
    assert.equal(verticalHits(model.parts.get('topPlate'), x, z).length, 0, `${chassisId}: top deck hole does not match`);
  }
  checks.push(`${chassisId}: four source holes align through both decks`);
  for (const side of [-1, 1]) {
    const motorSlot = side < 0 ? 'motorLeft' : 'motorRight', motor = model.parts.get(motorSlot);
    const x = side * layout.mechanicalProfile.innerBracketX, z = layout.mechanicalProfile.bracketZ;
    for (const dx of [-.0014, .0014]) for (const dz of [-.0056, .0056]) assert.equal(verticalHits(plate, x + dx, z + dz).length, 0, '3 mm bracket stem must fit the source slot');
    const pair = model.parts.get('motorMounts').getObjectByName(`${motorSlot}-brackets`);
    const shoulder = verticalHits(pair.children[0], x, z + .0075, true)[0];
    assert.ok(shoulder); near(shoulder.point.y, layout.baseY + layout.thickness);
    for (const y of [layout.radius - .0088, layout.radius + .0088]) {
      ray.set(new THREE.Vector3(.2, y, z), new THREE.Vector3(-1, 0, 0));
      assert.equal(ray.intersectObject(motor, true).length, 0, 'M3 bolts must pass through actual TT CAD bores');
      assert.equal(ray.intersectObject(pair, true).length, 0, 'M3 bolts must pass through bracket slots');
    }
    assert.deepEqual(penetratingVertices(motor, plate, layout.baseY, layout.baseY + layout.thickness), [], 'TT case must not penetrate the plate');
    const source = tagged(motor, config.parts[motorSlot]);
    assert.ok(source); near(source.userData.dimensions[0], .0366); near(source.userData.dimensions[1], .0224); near(source.userData.dimensions[2], .0706);
    source.traverse(node => { assert.deepEqual(node.scale.toArray(), [1, 1, 1], 'purchased motor CAD is never rescaled to fake a fit'); });
  }
  checks.push(`${chassisId}: bracket stems, T shoulders and M3 bolt bores fit the original meshes`);
  checks.push(`${chassisId}: both native TT meshes clear the plate without scaling`);
  const servo = tagged(model.parts.get('servo'), 'servo-sg90');
  assert.ok(servo, 'real SG90 model remains present');
  assert.deepEqual(penetratingVertices(servo, plate, layout.baseY, layout.baseY + layout.thickness), []);
  const adapterId = chassisId === 'chassis-user-oval' ? 'servo-adapter-oval-v5' : 'servo-adapter-user-v5';
  const adapter = tagged(model.parts.get('servo'), adapterId), adapterBounds = new THREE.Box3().setFromObject(adapter);
  assert.deepEqual(penetratingVertices(servo, adapter, adapterBounds.min.y, adapterBounds.max.y), [], 'SG90 case must clear its adapter opening');
  for (const h of userChassisModels[adapterId].mountingHoles.filter(h => h.role === 'chassis')) {
    const point = new THREE.Vector3(...h.center).applyMatrix4(adapter.matrixWorld);
    assert.equal(verticalHits(plate, point.x, point.z).length, 0, 'SG90 adapter standoffs use real chassis holes');
  }
  const sourceShaft = new THREE.Vector3(...servo.userData.shaftCenter).applyMatrix4(servo.matrixWorld);
  const pose = getRobotPusherPose(config);
  near(sourceShaft.x, pose.pivot.x); near(sourceShaft.y, pose.pivot.y); near(sourceShaft.z, pose.pivot.z);
  assert.ok(sourceShaft.y < layout.baseY, 'SG90 output shaft points below the plate');
  checks.push(`${chassisId}: SG90 fits both openings, mounts in source holes and points down`);
}

near(verticalHits(custom.model.parts.get('chassis'), .03, -.01, true)[0].point.y, custom.layout.baseY + .001);
near(verticalHits(custom.model.parts.get('chassis'), 0, -.01, true)[0].point.y, custom.layout.baseY);
checks.push('custom plate has its 1 mm motor recess on the underside');

for (const angle of [-60, 0, 45, 60]) {
  custom.model.update({ robot: custom.config, sim: { servoAngle: angle } }, true); custom.model.group.updateMatrixWorld(true);
  const actual = custom.model.parts.get('servo').getObjectByName('pusher-bar').getWorldPosition(new THREE.Vector3());
  const expected = getRobotPusherPose(custom.config, angle).bar.center;
  near(actual.x, expected.x); near(actual.y, expected.y); near(actual.z, expected.z);
}
checks.push('visible pusher and simulation collider coincide at -60, 0, 45 and 60 degrees');

const motorDefault = getRobotPlacementOptions(custom.config, 'motorLeft').default;
custom.config.placements.motorLeft = { ...motorDefault, x: motorDefault.x + .004, z: motorDefault.z + .003, y: .002, rotation: .12 };
custom.model.update({ robot: custom.config, sim: { servoAngle: 0 } }, true); custom.model.group.updateMatrixWorld(true);
const moved = getRobotMechanics(custom.config);
for (const slot of ['motorLeft', 'wheelLeft']) {
  const expected = slot === 'motorLeft' ? moved.motors[slot] : moved.wheels[slot], actual = custom.model.parts.get(slot).position;
  near(actual.x, expected.x); near(actual.y, expected.y); near(actual.z, expected.z);
}
const bracketPair = custom.model.parts.get('motorMounts').getObjectByName('motorLeft-brackets');
near(bracketPair.position.x, moved.motors.motorLeft.x); near(bracketPair.position.y, moved.motors.motorLeft.y); near(bracketPair.position.z, moved.motors.motorLeft.z); near(bracketPair.rotation.y, .12);
checks.push('manual motor correction carries its shaft, wheel, clamp pair and angle');

for (const slot of ['motorLeft', 'motorRight', 'motorMounts', 'standoffs', 'caster', 'powerSwitch']) {
  const options = getRobotPlacementOptions(custom.config, slot);
  assert.equal(options.placementKind, 'mechanical-mount'); assert.equal(options.gridStep, .001); assert.equal(options.decks[0].id, 'mount'); assert.equal(options.presets[0].id, 'default');
}
checks.push('mechanical editor exposes 1 mm correction and a measured reset datum');

for (const chassis of ['chassis-user-platform', 'chassis-user-oval']) {
  const small = normalizeRobot({ parts: { ...defaultRobotParts(), chassis, wheelLeft: 'wheel-tt60', wheelRight: 'wheel-tt60' } });
  const layout = getRobotMechanics(small);
  assert.equal(layout.caster.effectiveId, 'caster-ball'); assert.equal(layout.caster.adaptationRequired, true);
  near(layout.caster.height + layout.caster.adapterThickness + layout.caster.spacerHeight, layout.baseY);
}
checks.push('59.8 mm TT wheels choose the lower unscaled ball caster with a real adapter');

for (const item of [custom, oval]) {
  item.config.explode = 1; item.model.update({ robot: item.config, sim: { servoAngle: 0 } }, true); item.model.group.updateMatrixWorld(true);
  for (const [slot, part] of item.model.parts) assert.ok(new THREE.Box3().setFromObject(part).min.y >= -.000001, `${slot} vanished below the assembly floor`);
}
checks.push('all exploded components remain above the floor');

const ten = buildComponentModel('standoffs-hex-10');
near(ten.userData.dimensions[1], .010); assert.equal(ten.userData.mountingHoles[0].threaded, true); assert.equal(getComponent('standoffs-hex-10').height, .010);
const printed = buildComponentModel('caster-riser-user'); near(printed.userData.dimensions[1], .010); assert.notEqual(printed.userData.mountingHoles?.[0]?.threaded, true);
checks.push('10 mm bought threaded spacer and 10 mm printed through spacer remain distinct');

const legacy = normalizeRobot({ parts: { ...defaultRobotParts(), chassis: 'chassis-asa-plate' } });
assert.equal(getRobotPusherPose(legacy).active, false); assert.ok(getRobotMechanics(legacy).issues.some(i => i.code === 'unverified-frame-mounts'));
checks.push('unverified legacy frame never claims the user chassis SG90 adapter fits');
console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
