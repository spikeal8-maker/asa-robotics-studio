import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeManipulator} from '../src/manipulator-v15.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SLOT_LABELS, defaultRobotParts, normalizeRobot as normalizeCatalogRobot, getAssemblyIssues } from '../src/catalog.js';
import { getRobotMechanics, getRobotMassProperties } from '../src/robot-model.js';
import { getStandardCompatibilityIssues } from '../src/compatibility-v8.js';
import { makeCustomPrimitive, customGeometryWarnings } from '../src/custom-parts-v8.js';

// Run the actual UI action and normalizer; stub only its DOM/rendering boundaries.
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const action = source.match(/'empty-assembly':(\(\)=>\{[\s\S]*?\}),help:/)?.[1];
const normalizer = source.match(/function normalizeRobot\(robot\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(action && normalizer, 'Actual empty-assembly action and normalizer must be found');
const checks = [];
for (const initialMode of ['custom', 'standard']) {
  const custom = makeCustomPrimitive('box', 'custom-reset-fixture');
  const robot = {
    builderMode: initialMode, parts: defaultRobotParts(), customParts: [custom],
    customBaseId: custom.id, customRevision: 7, placements: { [custom.id]: { x: .01 } }, explode: 1,
  };
  const calls = [], snapshots = [];
  const context = {...MAIN_DEPENDENCIES_V17,
    state: { robot, selected: { kind: 'part', id: custom.id } }, SLOT_LABELS,
    normalizeManipulator, normalizeCatalogRobot, getRobotMechanics, getRobotMassProperties,
    getAssemblyIssues, getStandardCompatibilityIssues, customGeometryWarnings,
    constructorUI: { close: () => calls.push('close') },
    checkpoint: () => snapshots.push(structuredClone(robot)), pause: () => calls.push('pause'),
    invalidateSimulation: () => calls.push('invalidate'), refreshViews: () => calls.push('refresh'),
    renderInspector: () => calls.push('inspector'), renderToolbar: () => calls.push('toolbar'),
    markDirty: () => calls.push('dirty'), mainView: { fit: () => calls.push('fit') }, toast: () => {},
    robotPane: 'assembly', partCategory: 'power', selectedCatalogId: custom.id, selectedSlot: custom.id,
  };
  vm.runInNewContext(normalizer + '\n(' + action + ')()', context);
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
  assert.equal(context.selectedCatalogId, 'chassis-user-platform-wide');
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].customParts[0].id, custom.id, 'Undo snapshot preserves the previous custom model');
  assert.equal(snapshots[0].parts.chassis, 'chassis-user-platform-wide');
  assert.ok(['close', 'invalidate', 'refresh', 'inspector', 'toolbar', 'dirty'].every(call => calls.includes(call)));
  checks.push(initialMode + ' assembly clears catalog and imported parts, preserves undo, refreshes mode and cache');
}
console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
