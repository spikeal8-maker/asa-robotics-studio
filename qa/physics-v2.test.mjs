import assert from 'node:assert/strict';
import { normalizeRobot, defaultRobotParts } from '../src/catalog.js';
import { getRobotPlacementOptions } from '../src/robot-model.js';
import { stepSimulation, resetSimulation, getReadiness, terrainHeight } from '../src/physics.js';
const command = { speed: 0.75, pattern: 'straight', powered: true, motorLeft: true, motorRight: true, sensorConnected: true };
function project(extra = {}) {
  const s = { robot: { driveModel: { mode: 'ideal' }, wheelRadius: 0.034, trackWidth: 0.194, bodyWidth: 0.16, bodyDepth: 0.22, motorRPM: 180, sensor: true, driveReady: true }, sim: {}, objects: [], field: { width: 3, depth: 3, start: { x: 0, z: 1.05, yaw: 0 } }, circuit: {}, lines: [], ...extra };
  resetSimulation(s); s.sim.running = true; return s;
}
function run(s, seconds, cmd = command, dt = 1 / 60, observe = () => {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) { stepSimulation(s, dt, cmd); observe(s); }
  return s;
}
const results = [];
function test(name, body) { body(); results.push(name); }

test('robot climbs incline and falls from high edge under gravity', () => {
  const s = project({ objects: [{ id: 'ramp', type: 'ramp', x: 0, z: 0, width: 0.6, depth: 1.2, height: 0.25, locked: true }] });
  let peak = 0, slope = 0, falling = false, gradualFall = false, previousY = 0;
  run(s, 8, { ...command, speed: 0.9 }, 1 / 60, ({ sim }) => {
    peak = Math.max(peak, sim.y); slope = Math.max(slope, sim.pitch);
    if (!sim.grounded && sim.y > 0.03) { falling = true; if (sim.y < previousY && previousY - sim.y < 0.05) gradualFall = true; }
    previousY = sim.y;
    assert.ok(Number.isFinite(sim.pitch) && Number.isFinite(sim.y));
  });
  assert.ok(peak > 0.23, `peak elevation ${peak}`);
  assert.ok(slope > 0.15, `peak slope ${slope}`);
  assert.ok(falling && gradualFall, 'descent should integrate gravity, not teleport');
  assert.ok(s.sim.grounded && s.sim.y < 0.01);
});

test('ball drops, rebounds and settles', () => {
  const s = project({ objects: [{ id: 'ball', type: 'ball', x: 0.6, z: 0, y: 0.6, radius: 0.06 }] });
  let rebounded = false, lowest = 1;
  run(s, 4, { ...command, powered: false }, 1 / 60, ({ objects }) => { const b = objects[0]; lowest = Math.min(lowest, b.y); if (b.vy > 0.7 && b.y < 0.4) rebounded = true; });
  assert.ok(rebounded, 'sphere should bounce'); assert.ok(lowest < 0.02);
  assert.ok(Math.abs(s.objects[0].y) < 0.01, `ground ${s.objects[0].y}`);
  assert.equal(s.objects[0].quaternion.length, 4);
});

test('ball rolls downhill on physical ramp', () => {
  const s = project({ objects: [{ id: 'ramp', type: 'ramp', x: 0, z: 0, width: 0.8, depth: 1.2, height: 0.25, locked: true }, { id: 'ball', type: 'ball', x: 0.2, z: -0.1, radius: 0.06 }] });
  run(s, 2.0, { ...command, powered: false });
  assert.ok(s.objects[1].z > 0.3, `ball should travel downhill, z=${s.objects[1].z}`);
  assert.ok(s.objects[1].physicsPosition.every(Number.isFinite));
});

test('wall blocks robot while arch opening remains traversable', () => {
  const wall = project({ objects: [{ id: 'wall', type: 'wall', x: 0, z: 0, width: 1, depth: 0.1, height: 0.3 }] });
  run(wall, 6); assert.ok(wall.sim.z > 0.15, `wall collision ${wall.sim.z}`);
  const arch = project({ objects: [{ id: 'arch', type: 'arch', x: 0, z: 0, width: 0.8, depth: 0.15, height: 0.6, locked: true }] });
  run(arch, 6); assert.ok(arch.sim.z < -0.4, `arch opening ${arch.sim.z}`);
});

test('vertical ramp back is an obstacle, not a teleport', () => {
  const s = project({ field: { width: 3, depth: 3, start: { x: 0, z: -1, yaw: Math.PI } }, objects: [{ id: 'ramp', type: 'ramp', x: 0, z: 0, width: 0.6, depth: 1.2, height: 0.25, locked: true }] });
  run(s, 5);
  assert.ok(s.sim.z < -0.6 && s.sim.y < 0.01, `${s.sim.z},${s.sim.y}`);
});

test('field bounds follow edited dimensions', () => {
  const s = project({ field: { width: 0.9, depth: 1, start: { x: 0, z: 0.2, yaw: 0 } } });
  run(s, 6); assert.ok(s.sim.z > -0.4 && s.sim.z < -0.3, `field bound ${s.sim.z}`);
});

test('missing wheel disables drive', () => {
  const s = project(); s.robot.parts = { chassis: 'c', controller: 'u', driver: 'd', motorLeft: 'm', motorRight: 'm', wheelLeft: null, wheelRight: 'w', battery: 'b', sensor: 's' };
  assert.equal(getReadiness(s).ready, false); const before = s.sim.z; run(s, 3); assert.equal(s.sim.z, before); assert.equal(s.sim.left, 0);
});

test('fixed steps produce the same path at different frame rates', () => {
  const states = [30, 60, 144].map(fps => run(project(), 3, command, 1 / fps));
  for (const s of states) { assert.ok(Math.abs(s.sim.z - states[0].sim.z) < 1e-9); assert.ok(Math.abs(s.sim.time - 3) < 1e-9); }
});

test('kinematic robot pushes a dynamic sphere', () => {
  const s = project({ objects: [{ id: 'ball', type: 'ball', x: 0, z: 0.55, radius: 0.06 }] });
  run(s, 3); assert.ok(s.objects[0].z < 0.1, `push z=${s.objects[0].z}`);
});

test('line scenario follows drawn track and needs a line sensor', () => {
  const s = project({ lines: [{ id: 'line', width: 0.02, points: [[0, 1.4], [0, -1.2]] }] });
  run(s, 2, { ...command, pattern: 'line', lineSensorConnected: true });
  assert.ok(s.sim.lineDetected && s.sim.z < 0.7);
  const before = s.sim.z; run(s, 1, { ...command, pattern: 'line', lineSensorConnected: false }); assert.equal(s.sim.z, before);
});

test('line follower takes the shared quarter-turn tile', () => {
  const s = project({ field: { width: 3, depth: 3, start: { x: 0, z: 0.44, yaw: 0 } }, objects: [
    { id: 'straight', type: 'track-straight', x: 0, z: 0.3, width: 0.3 },
    { id: 'curve', type: 'track-curve', x: 0, z: 0, width: 0.3, rotation: Math.PI / 2 },
    { id: 'exit', type: 'track-straight', x: -0.3, z: 0, width: 0.3, rotation: Math.PI / 2 },
    { id: 'exit2', type: 'track-straight', x: -0.6, z: 0, width: 0.3, rotation: Math.PI / 2 },
  ] });
  run(s, 4, { ...command, speed: 0.6, pattern: 'line', lineSensorConnected: true });
  assert.ok(s.sim.x < -0.3 && Math.abs(s.sim.z) < 0.04 && s.sim.lineDetected);
});

test('zero program speed also prevents automatic turning', () => {
  const s = project({ objects: [{ id: 'wall', type: 'wall', x: 0, z: 0.8, width: 1, depth: 0.1, height: 0.3 }] });
  const original = { x: s.sim.x, z: s.sim.z, yaw: s.sim.yaw };
  run(s, 2, { ...command, speed: 0, pattern: 'avoid', threshold: 0.5 });
  assert.equal(s.sim.x, original.x); assert.equal(s.sim.z, original.z); assert.equal(s.sim.yaw, original.yaw);
});

test('distance ray follows the installed module position and rotation', () => {
  const robot = normalizeRobot({ parts: defaultRobotParts(), placements: {} });
  const s = project({ robot, field: { width: 3, depth: 3, start: { x: 0, z: 0, yaw: 0 } } });
  const before = s.sim.sensorRay.origin.slice();
  robot.placements.sensor = { x: .025, z: -.02, y: .002, deck: 'base', rotation: Math.PI / 2 };
  stepSimulation(s, 0, command);
  assert.ok(Math.abs(s.sim.sensorRay.direction[0] + 1) < 1e-8);
  assert.ok(Math.abs(s.sim.sensorRay.direction[2]) < 1e-8);
  assert.ok(Math.abs(s.sim.sensorRay.origin[2] + .02) < 1e-8);
  assert.notDeepEqual(s.sim.sensorRay.origin, before);
  stepSimulation(s, 0, { ...command, sensorConnected: false });
  assert.equal(s.sim.sensorRay, null);
});

test('one to three line modules sample their own positions and optical offset', () => {
  const robot = normalizeRobot({ parts: defaultRobotParts(), placements: {}, lineSensorCount: 3, lineSensorLayout: 'narrow' });
  // V6 mounts the independent modules at the source plate holes. The central
  // optical tip is at Z=-100.5 mm; a narrow centre line must only hit that one.
  const s = project({ robot, field: { width: 3, depth: 3, start: { x: 0, z: 0, yaw: 0 } }, lines: [{ points: [[0, -.13], [0, -.07]], width: .006 }] });
  stepSimulation(s, 0, command); assert.deepEqual(s.sim.lineSignals, [false, true, false]);
  robot.lineSensorCount = 1; stepSimulation(s, 0, command); assert.deepEqual(s.sim.lineSignals, [true]);
  robot.lineSensorCount = 2; stepSimulation(s, 0, command); assert.deepEqual(s.sim.lineSignals, [false, false]);
  robot.lineSensorCount = 1; robot.placements.lineSensor = { x: .1, z: 0, y: -.034, deck: 'base', rotation: 0 }; stepSimulation(s, 0, command); assert.deepEqual(s.sim.lineSignals, [false]);
});

console.log(JSON.stringify({ passed: results.length, checks: results }, null, 2));
