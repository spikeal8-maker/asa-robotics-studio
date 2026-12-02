import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeManipulator} from '../src/manipulator-v15.js';
import {normalizeProgramV14,resetProgramV14} from '../src/program-runtime-v14.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SLOT_LABELS, defaultRobotParts, normalizeRobot as normalizeCatalogRobot, getAssemblyIssues } from '../src/catalog.js';
import { getRobotMechanics, getRobotMassProperties } from '../src/robot-model.js';
import { getStandardCompatibilityIssues } from '../src/compatibility-v8.js';
import { makeCustomPrimitive, customGeometryWarnings } from '../src/custom-parts-v8.js';

// Run the actual UI action and normalizer; stub only its DOM/rendering boundaries.
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const action = source.match(/'empty-assembly':([\s\S]*?),help:/)?.[1];
assert.ok(action, 'Actual empty-assembly action must be found');
new vm.Script('(' + action + ')');
function actualFunction(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'Production handler exists: ' + name);
  let end = source.indexOf('\n', start);
  while (end >= 0) {
    const text = source.slice(start, end);
    try { new vm.Script('(' + text + ')'); return text; }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    end = source.indexOf('\n', end + 1);
  }
  throw new Error('Cannot parse production handler: ' + name);
}
const handlers = ['normalizeRobot', 'adaptRearSupport', 'loadKit'].map(actualFunction).join('\n');
const checks = [];
for (const initialMode of ['custom', 'standard']) {
  const custom = makeCustomPrimitive('box', 'custom-reset-fixture');
  const robot = {
    builderMode: initialMode, parts: defaultRobotParts(), customParts: [custom],
    customBaseId: custom.id, customRevision: 7, placements: { [custom.id]: { x: .01 } }, explode: 1,
  };
  const calls = [], snapshots = [];
  const context = {...MAIN_DEPENDENCIES_V17,
    state: { tab: 'robot', robot, selected: { kind: 'part', id: custom.id },
      program: normalizeProgramV14({mode: 'blocks', control: 'simple', pattern: 'empty', workspace: {version: 1, setup: [], loop: []}}),
      sim: {running: false, paused: false, time: 0}, layout: {programSecondaryAuto: false} }, SLOT_LABELS,
    clone: structuredClone, resetProgramV14,
    normalizeManipulator, normalizeCatalogRobot, getRobotMechanics, getRobotMassProperties,
    getAssemblyIssues, getStandardCompatibilityIssues, customGeometryWarnings,
    constructorUI: { close: () => calls.push('close') },
    checkpoint: () => snapshots.push(structuredClone(robot)), pause: () => calls.push('pause'),
    invalidateSimulation: () => calls.push('invalidate'), refreshViews: () => calls.push('refresh'),
    renderInspector: () => calls.push('inspector'), renderToolbar: () => calls.push('toolbar'),
    markDirty: () => calls.push('dirty'), mainView: { fit: () => calls.push('fit') }, toast: () => {},
    robotPane: 'assembly', partCategory: 'power', selectedCatalogId: custom.id, selectedSlot: custom.id,
  };
  vm.runInNewContext(handlers + '\n(' + action + ')()', context);
  assert.equal(robot.builderMode, 'standard');
  assert.equal(robot.customParts.length, 0);
  assert.equal(robot.customBaseId, null);
  assert.equal(robot.customRevision, 8, 'Geometry revision must change to invalidate cached custom meshes');
  assert.ok(Object.keys(robot.parts).length > 0 && Object.values(robot.parts).every(value => value === null));
  assert.equal(Object.keys(robot.placements).length, 0);
  assert.equal(robot.explode, 0);
  assert.equal(robot.driveReady, false);
  assert.equal(context.state.selected, null);
  assert.equal(context.selectedSlot, null);
  assert.equal(context.robotPane, 'catalog', 'Empty assembly returns to the component catalogue');
  assert.equal(context.partCategory, 'chassis', 'The next empty-assembly choice is its chassis');
  assert.equal(context.selectedCatalogId, 'chassis-user-platform-wide');
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].customParts[0].id, custom.id, 'Undo snapshot preserves the previous custom model');
  assert.equal(snapshots[0].parts.chassis, 'chassis-user-platform-wide');
  assert.ok(['close', 'invalidate', 'refresh', 'inspector', 'toolbar', 'dirty'].every(call => calls.includes(call)));
  checks.push(initialMode + ' assembly clears catalog and imported parts, preserves undo, refreshes mode and cache');
}
console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
