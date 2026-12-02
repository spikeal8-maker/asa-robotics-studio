import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import {normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS} from '../src/manipulator-v15.js';
import {normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {serializeProjectFileV26,parseProjectFileV26,projectFilenameV26,PROJECT_FILE_FORMAT_V26} from '../src/project-file-v26.js';
import {normalizeFieldImage} from '../src/field-image-v13.js';
import {confirmProjectTransitionV25} from '../src/project-confirmation-v25.js';
import {SLOT_LABELS, defaultRobotParts, kitParts, getComponent, normalizeRobot as normalizeCatalogRobot, getAssemblyIssues} from '../src/catalog.js';
import {getRobotMechanics, getRobotMassProperties} from '../src/robot-model.js';
import {getStandardCompatibilityIssues} from '../src/compatibility-v8.js';
import {validateCustomParts, getCustomComponent, customGeometryWarnings} from '../src/custom-parts-v8.js';
import {readAssemblySettings, migrateStarterLayoutV8} from '../src/layout-settings-v6.js';
import {makeFieldObject, normalizeFieldObject, createFieldPresetV9} from '../src/field-catalog-v9.js';
import {applyFieldPropertyPatch, rotateFieldObjectQuarter, getFieldObjectExtents} from '../src/field-properties-v10.js';
import {normalizeFieldMark,translatedFieldMark} from '../src/field-annotations-v11.js';
import {placeFieldObject, resetSimulation, invalidateSimulation, placeRobotOnSurface} from '../src/physics.js';

// Execute the application's declarations and actual handlers. Only DOM/render,
// storage and browser URL/anchor boundaries are controlled; full-file serialization,
// geometry, catalogue validation, robot normalization and physics placement run
// unchanged. This harness does not certify a browser Save As dialog or disk write.
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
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
const declarations = source.slice(source.indexOf('const clone='), source.indexOf('function button('));
assert.ok(declarations.includes('let state=') && declarations.includes("tab:'field'"));
const restoreSaved = source.split('\n').find(line => line.startsWith('try{const raw=localStorage.getItem(STORE)'));
assert.ok(restoreSaved, 'Actual browser-storage restore statement exists');
const exportStart = source.indexOf(',export:');
const exportEnd = source.indexOf(',import:', exportStart);
assert.ok(exportStart >= 0 && exportEnd > exportStart, 'Actual JSON download action exists');
const exportAction = source.slice(exportStart + ',export:'.length, exportEnd);
new vm.Script('(' + exportAction + ')');
const names = [
  'normalizeRobot', 'adaptRearSupport', 'compactRobot', 'projectData', 'historyData',
  'checkpoint', 'pause', 'stop', 'togglePause', 'editStart', 'editEnd', 'markDirty',
  'saveProject', 'validateProject', 'flushProjectEditorsV25', 'updateProjectDirtyV25',
  'downloadBlob', 'downloadProjectFileV26',
  'editFieldObject', 'quarterTurnFieldObject',
  'protectedFieldResize', 'changeFieldSetting', 'editRobotFieldPose',
  'deleteSelected', 'duplicateSelected', 'play', 'reset', 'programDriveStep',
];
const handlers = names.map(actualFunction).join('\n');
const guardSetup=source.split('\n').find(line=>line.startsWith('savedProjectGuardV25=createSavedProjectGuardV25('));
assert.ok(guardSetup,'Actual application saved-state guard wiring exists');
const cleanups=[];

function harness(saved = {}) {
  const calls = [], downloads = [], messages = [], storage = new Map(Object.entries(saved)),timers=[];
  const dom=new JSDOM('<div id="app"></div>',{url:'https://studio.invalid/'});
  // Only the browser URL registry and anchor activation are controlled. The
  // extracted production downloadBlob must create/remove the actual DOM anchor.
  dom.window.HTMLAnchorElement.prototype.click=function(){const item=downloads.find(download=>download.url===this.href);assert.ok(item);item.name=this.download;item.activated=true;};
  cleanups.push(()=>{for(const timer of timers)timer();dom.window.close();});
  const boundaries = Object.fromEntries(['refreshViews', 'renderToolbar', 'renderInspector', 'renderWorkspace', 'updateMetrics', 'updateHistory', 'updateSaveStatus'].map(name => [name, () => calls.push(name)]));
  const context = vm.createContext({...MAIN_DEPENDENCIES_V17,normalizeManipulator,createManipulatorConfig,MANIPULATOR_PRESETS,MANIPULATOR_LIMITS,placeRobotOnSurface,normalizeProgramV14,stepProgramV14,resetProgramV14,templateProgramV14,templateArmProgramV15,applyCourseWidth,
    ...boundaries, structuredClone, Blob,document:dom.window.document,
    serializeProjectFileV26,parseProjectFileV26,projectFilenameV26,normalizeFieldImage,confirmProjectTransitionV25,
    URL:{createObjectURL(blob){const url='blob:editor-export-'+downloads.length;downloads.push({blob,url});return url;},revokeObjectURL(url){const item=downloads.find(download=>download.url===url);if(item)item.revoked=true;}},
    setTimeout(callback){timers.push(callback);return timers.length;},
    console: {info: (...args) => messages.push(args.join(' '))},
    SLOT_LABELS, defaultRobotParts, kitParts, getComponent, normalizeCatalogRobot,
    getAssemblyIssues, getRobotMechanics, getRobotMassProperties,
    getStandardCompatibilityIssues, validateCustomParts, getCustomComponent,
    customGeometryWarnings, readAssemblySettings, migrateStarterLayoutV8,
    makeFieldObject, normalizeFieldObject, createFieldPresetV9,
    applyFieldPropertyPatch, rotateFieldObjectQuarter, getFieldObjectExtents, normalizeFieldMark,translatedFieldMark,
    invalidateSimulation: state => { calls.push('invalidate'); return invalidateSimulation(state); },
    toast: message => messages.push(message),
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)},
    window: {
      matchMedia: () => ({matches: false}),
      Robotics3D: {
        placeFieldObject: (...args) => { calls.push('place'); return placeFieldObject(...args); },
        resetSimulation: (...args) => { calls.push('resetSimulation'); return resetSimulation(...args); },
      },
    },
    mockMainView: {fit: () => calls.push('fit')},
    mockFieldUI: {refreshPanel: () => calls.push('panel')},
  });
  vm.runInContext(handlers + '\n' + declarations + '\n' + restoreSaved + '\n'+guardSetup+'\nmainView=mockMainView;fieldUI=mockFieldUI;', context, {filename: 'actual-main-v10-handlers.js'});
  const run = text => vm.runInContext(text, context);
  return {
    calls, downloads, messages, storage, context, run,dom,
    get state() { return run('state'); },
    get baseline() { return run('baselineObjects'); },
    get history() { return run('history'); },
    call(name, ...args) { return context[name](...args); },
    setObjects(objects) {
      context.fixtureObjects = structuredClone(objects);
      // Replacing an entire fixture also removes ink whose terrain support was
      // removed. Otherwise the v21 default hill leaves an invalid project.
      // Match the actual authored-object boundary: transient velocities returned
      // by the rotate/placement helpers remain in live state, never in the save.
      run('state.objects=fixtureObjects;state.lines=state.lines.filter(mark=>mark.surface?.kind!=="object"||state.objects.some(object=>object.id===mark.surface.objectId));baselineObjects=state.objects.map(cleanAuthoredFieldObjectV18);state.selected=null;');
    },
  };
}

const checks = [], failures = [], measurements = {};
const near = (actual, expected, epsilon = 1e-8) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const copy = value => structuredClone(value);
const pose = s => [s.x, s.y, s.z, s.yaw, s.pitch, s.roll, s.time];
async function check(name, callback) {
  try { await callback(); checks.push(name); }
  catch (error) { failures.push({name, message: error.message, stack: error.stack}); }
  finally { for(const dispose of cleanups.splice(0))dispose(); }
}

await check('fresh startup opens the empty field with the actual default ready robot', () => {
  const h = harness();
  assert.equal(h.state.tab, 'field');
  assert.equal(h.state.robot.driveReady, true);
  assert.equal(h.state.objects.length,0); assert.equal(h.state.lines.length,0); assert.equal(h.state.field.width,1.2); assert.equal(h.state.field.depth,2.4);
  assert.equal(h.state.sim.running, false);
});

await check('saved projects last viewed in Robot reopen on Field without losing editor properties', () => {
  const original = harness();
  original.setObjects([makeFieldObject('block-wood', 'saved-block', {editLocked: true, locked: false, massMode: 'manual', mass: .123, color: '#7b32c1'})]);
  original.state.tab = 'robot';
  original.state.field.snapStep = .05;
  original.call('saveProject');
  const h = harness(Object.fromEntries(original.storage));
  assert.equal(h.state.tab, 'field');
  assert.equal(h.state.field.snapStep, .05);
  const o = h.state.objects[0];
  assert.equal(o.editLocked, true); assert.equal(o.locked, false);
  assert.equal(o.massMode, 'manual'); near(o.mass, .123); assert.equal(o.color, '#7b32c1');
  assert.equal(h.run('lastSaved'), 'ранее');
});

await check('v9 storage fallback and direct JSON validation also reopen a saved Robot tab on Field', () => {
  const fixture = harness().call('projectData');
  fixture.version = 9; fixture.tab = 'robot';
  const h = harness({'asa-robotics-studio-v9': JSON.stringify(fixture)});
  assert.equal(h.state.tab, 'field');
  assert.equal(h.call('validateProject', fixture).tab, 'field');
  assert.equal(h.state.robot.parts.chassis, fixture.robot.parts.chassis);
});

await check('the running play action becomes Stop and preserves current pose and elapsed time', () => {
  const h = harness();
  Object.assign(h.state.sim, {x: .42, y: .03, z: -.31, yaw: .8, time: 12.5, left: .2, right: .3});
  h.state.robot.explode = 1;
  const before = pose(h.state.sim);
  h.call('play'); assert.equal(h.state.sim.running, true); assert.equal(h.state.robot.explode, 0);
  h.run("pressed.add('w');manual={forward:1,turn:.2};");
  h.call('play');
  assert.equal(h.state.sim.running, false); assert.equal(h.state.sim.paused, false);
  assert.equal(h.state.sim.status, 'Остановлено');
  assert.deepEqual(pose(h.state.sim), before);
  assert.equal(h.state.sim.left, 0); assert.equal(h.state.sim.right, 0);
  assert.equal(h.run('pressed.size'), 0); assert.deepEqual(copy(h.run('manual')), {forward: 0, turn: 0});
  assert.equal(h.calls.includes('resetSimulation'), false);
});

await check('v17 Run executes edited source and rejects unsupported text without falling back to the saved graph', () => {
  const h = harness(); h.state.program.workspace = MAIN_DEPENDENCIES_V17.templateProgramV17('line', 'simple', {speed: 24});
  const graph = copy(h.state.program.workspace), circuit = copy(h.state.circuit), before = pose(h.state.sim);
  for (const mode of ['python', 'cpp']) {
    h.state.program.mode = mode; h.calls.length = 0; h.messages.length = 0;
    const key = 'mobile:simple:' + mode;
    h.state.program.codeDrafts = {[key]: {text: mode === 'python' ? 'import os\nos.system("unsupported")\n' : 'void setup(){} void loop(){ system("unsupported"); }', generatedFrom: ''}};
    h.call('play');
    assert.equal(h.state.sim.running, false); assert.deepEqual(pose(h.state.sim), before);
    assert.deepEqual(copy(h.state.program.workspace), graph); assert.deepEqual(copy(h.state.circuit), circuit);
    assert.ok(h.messages.length); assert.ok(h.state.sim.programRuntime.error);
    const text = generateProgramCodeV14({...h.state.program, workspace: MAIN_DEPENDENCIES_V17.templateProgramV17('straight', 'simple', {speed: 43})}, h.state.robot, mode);
    h.state.program.codeDrafts = {[key]: {text, generatedFrom: 'edited'}};
    h.call('play'); assert.equal(h.state.sim.running, true);
    const output = h.call('programDriveStep', .01); assert.equal(output.error, null); assert.equal(output.left, .43); assert.equal(output.right, .43);
    assert.equal(h.state.sim.programRuntime.sourceAuthority, 'text'); assert.equal(h.state.sim.programRuntime.language, mode);
    assert.deepEqual(copy(h.state.program.workspace), graph); h.call('stop');
  }
  h.state.program.mode = 'blocks'; h.call('play'); assert.equal(h.state.sim.running, true);
  h.call('programDriveStep', .01); assert.notEqual(h.state.sim.programRuntime.sourceAuthority, 'text');
});

await check('Pause and Continue retain the same pose, course state and simulation time', () => {
  const h = harness(); h.call('play');
  Object.assign(h.state.sim, {x: .61, z: -.24, yaw: 1.1, time: 8.4, course: {passed: ['cp-1']}});
  const before = pose(h.state.sim), course = copy(h.state.sim.course);
  h.call('togglePause');
  assert.equal(h.state.sim.running, false); assert.equal(h.state.sim.paused, true);
  h.call('togglePause');
  assert.equal(h.state.sim.running, true); assert.equal(h.state.sim.paused, false);
  assert.deepEqual(pose(h.state.sim), before); assert.deepEqual(copy(h.state.sim.course), course);
  assert.equal(h.calls.includes('resetSimulation'), false);
});

await check('locking or unlocking editing while running preserves physics and does not pause or invalidate it', () => {
  const h = harness();
  const o = makeFieldObject('block-wood', 'moving', {locked: false, x: .3, vx: .2, vy: .1, vz: -.4});
  h.setObjects([o]); h.call('play'); h.state.sim.time = 3.5; h.calls.length = 0;
  for (const locked of [true, false]) {
    h.call('editFieldObject', o.id, {editLocked: locked});
    assert.equal(h.state.sim.running, true); assert.equal(h.state.sim.time, 3.5);
    assert.equal(h.state.objects[0].editLocked, locked); assert.equal(h.baseline[0].editLocked, locked);
    assert.equal(h.state.objects[0].locked, false);
    assert.deepEqual([h.state.objects[0].x, h.state.objects[0].vx, h.state.objects[0].vy, h.state.objects[0].vz], [o.x, o.vx, o.vy, o.vz]);
  }
  assert.equal(h.calls.includes('invalidate'), false); assert.equal(h.calls.includes('resetSimulation'), false);
  assert.equal(h.history.length, 2); assert.equal(h.history[0].objects[0].editLocked, false);
});

await check('a locked object rejects transform and delete before an undo snapshot or simulation change', () => {
  const h = harness(); const o = makeFieldObject('block-wood', 'locked', {editLocked: true, x: .4});
  h.setObjects([o]); h.state.selected = {kind: 'object', id: o.id}; h.call('play'); h.calls.length = 0;
  const before = copy(h.state.objects[0]);
  h.call('editFieldObject', o.id, {x: .9, width: .3}); h.call('quarterTurnFieldObject', o.id, 'x'); h.call('deleteSelected');
  assert.deepEqual(copy(h.state.objects), [before]); assert.equal(h.history.length, 0);
  assert.equal(h.state.sim.running, true); assert.equal(h.calls.includes('invalidate'), false);
  assert.equal(h.messages.length, 3);
  h.call('editFieldObject', o.id, {editLocked: false}); h.call('deleteSelected');
  assert.equal(h.state.objects.length, 0); assert.equal(h.state.selected, null);
});

await check('physical mobility changes independently of the editor lock', () => {
  const h = harness(); const o = makeFieldObject('block-wood', 'locked', {editLocked: true, locked: false, x: .3, z: .2});
  h.setObjects([o]);
  for (const locked of [true, false]) {
    h.call('editFieldObject', o.id, {locked});
    const current = h.state.objects[0];
    assert.equal(current.locked, locked); assert.equal(current.editLocked, true);
    near(current.x, o.x); near(current.z, o.z);
  }
  assert.ok(h.calls.includes('invalidate'));
});

await check('quarter-turn handler preserves custom colour and manual mass through normalization and real placement', () => {
  const h = harness();
  const o = makeFieldObject('block-wood', 'coloured', {x: .6, color: '#fc1234', mass: .321, massMode: 'manual'});
  h.setObjects([o]); h.call('quarterTurnFieldObject', o.id, 'x');
  const after = h.state.objects[0], bounds = getFieldObjectExtents(after);
  assert.equal(after.color, '#fc1234'); near(after.mass, .321); assert.equal(after.massMode, 'manual');
  assert.ok(Math.abs(after.quaternion[0]) > .7); near(after.y + bounds.halfHeight - bounds.y, 0);
  assert.deepEqual(copy(h.baseline[0].quaternion), copy(after.quaternion)); assert.ok(h.calls.includes('place'));
});

await check('replacing the 330 ml can with the 500 ml variant adopts its real dimensions and mass', () => {
  const h = harness(), original = makeFieldObject('can-330-empty', 'can', {x: .6, z: -.2}), large = makeFieldObject('can-500-full', 'draft');
  h.setObjects([original]);
  h.call('editFieldObject', original.id, {...large, id: original.id, x: original.x, y: original.y, z: original.z, rotation: original.rotation, quaternion: original.quaternion, physicsPosition: original.physicsPosition});
  const result = h.state.objects[0];
  assert.equal(result.variantId, 'can-500-full'); near(result.height, .168); near(result.radius, .0331); near(result.mass, .517);
  near(result.x, original.x); near(result.z, original.z);
  measurements.canReplacement = {fromHeight: original.height, toHeight: result.height, toRadius: result.radius, mass: result.mass};
});

await check('variant replacement cannot bypass the editor lock even when a full catalogue object contains editLocked=false', () => {
  const h = harness(), original = makeFieldObject('can-330-empty', 'can', {editLocked: true});
  h.setObjects([original]);
  h.call('editFieldObject', original.id, {...makeFieldObject('can-500-full', 'draft'), id: original.id});
  const result = h.state.objects[0];
  assert.equal(result.variantId, original.variantId); near(result.height, original.height); near(result.radius, original.radius);
});

await check('shrinking the field rejects moving a protected object and succeeds after explicitly unlocking it', () => {
  const h = harness(), original = makeFieldObject('block-wood', 'edge', {editLocked: true, x: 2, z: 0});
  Object.assign(h.state.field,{width:5,depth:5,robotEditLocked:false});
  h.setObjects([original]); h.call('play'); h.calls.length = 0;
  h.call('changeFieldSetting', 'size', 1);
  assert.equal(h.state.field.width, 5); assert.equal(h.state.field.depth, 5);
  near(h.state.objects[0].x, 2); assert.equal(h.state.sim.running, true); assert.equal(h.history.length, 0);
  assert.equal(h.calls.includes('invalidate'), false); assert.equal(h.calls.includes('resetSimulation'), false);
  h.call('editFieldObject', original.id, {editLocked: false}); h.call('changeFieldSetting', 'size', 1);
  assert.equal(h.state.field.width, 1); assert.equal(h.state.field.depth, 1);
  assert.ok(h.state.objects[0].x + getFieldObjectExtents(h.state.objects[0]).x <= .5 + 1e-8);
});

await check('shrinking the field protects the locked robot start during a run independently of prop locks', () => {
  const h = harness(); h.setObjects([]);
  Object.assign(h.state.field, {width:5,depth:5,robotEditLocked: true, start: {x: 2, z: 0, yaw: .2}});
  h.call('play'); assert.equal(h.state.sim.running, true);
  h.call('changeFieldSetting', 'width', 1);
  assert.equal(h.state.field.width, 5); near(h.state.field.start.x, 2); assert.equal(h.history.length, 0);
  assert.equal(h.calls.includes('resetSimulation'), false);
});

await check('changing to a round field checks the protected object footprint rather than only its centre', () => {
  const h = harness();
  Object.assign(h.state.field,{width:5,depth:5});
  h.setObjects([makeFieldObject('block-wood', 'corner', {editLocked: true, x: .18, z: .20})]);
  h.state.field.diameter = .6;
  assert.ok(Math.hypot(.18, .20) < .3);
  h.call('changeFieldSetting', 'shape', 'circle');
  assert.equal(h.state.field.shape, 'rectangle'); assert.equal(h.state.field.width, 5);
  assert.equal(h.history.length, 0);
});

await check('robot pose editing starts from the live simulation pose, not the old start marker', () => {
  const h = harness(); h.setObjects([]);
  h.state.field.start = {x: -1, z: -1, yaw: -.5};
  Object.assign(h.state.sim, {x: .7, z: .8, yaw: 1.2, time: 5});
  h.call('editRobotFieldPose', {x: .4});
  near(h.state.field.start.x, .4); near(h.state.field.start.z, .8); near(h.state.field.start.yaw, 1.2);
  near(h.state.sim.x, .4); near(h.state.sim.z, .8); near(h.state.sim.yaw, 1.2);
  assert.equal(h.state.sim.time, 0); assert.equal(h.state.sim.running, false); assert.equal(h.state.sim.paused, false);
  assert.ok(h.calls.includes('resetSimulation'));
});

await check('robot lock blocks both direct pose edits and sidebar start coordinates without disturbing a run', () => {
  const h = harness(); h.state.field.robotEditLocked = true; h.call('play'); h.calls.length = 0;
  const before = copy(h.state.field.start), beforePose = pose(h.state.sim);
  h.call('editRobotFieldPose', {x: .4}); h.call('changeFieldSetting', 'startZ', 40);
  assert.deepEqual(copy(h.state.field.start), before); assert.deepEqual(pose(h.state.sim), beforePose);
  assert.equal(h.state.sim.running, true); assert.equal(h.history.length, 0); assert.equal(h.calls.includes('resetSimulation'), false);
});

await check('duplicating a rotated locked object keeps its orientation and physics while unlocking only the new copy', () => {
  const h = harness(), original = {...rotateFieldObjectQuarter(makeFieldObject('book-ozhegov', 'book', {x: -.6}), 'x'), editLocked: true};
  h.setObjects([original]); h.state.selected = {kind: 'object', id: original.id}; h.call('duplicateSelected');
  assert.equal(h.state.objects.length, 2);
  const old = h.state.objects[0], added = h.state.objects[1];
  assert.equal(old.editLocked, true); assert.equal(added.editLocked, false); assert.equal(added.locked, old.locked);
  assert.notEqual(added.id, old.id); assert.deepEqual(copy(added.quaternion), copy(old.quaternion));
  near(added.x - old.x, .3); near(added.z - old.z, .3);
  assert.equal(h.state.selected.id, added.id);
});

await check('the actual JSON download action exports the current project with pose and editor/physical properties intact', async () => {
  const h = harness();
  const original = {...rotateFieldObjectQuarter(makeFieldObject('block-wood', 'export-prop', {x: .5, color: '#45a3ce', material: 'plastic', infillPercent: 37, massMode: 'manual', mass: .246}), 'z'), editLocked: true, locked: false};
  h.setObjects([original]); h.state.field.robotEditLocked = true;
  h.state.program.workspace = MAIN_DEPENDENCIES_V17.templateProgramV17('line', 'simple', {speed: 24});
  h.state.robotProgramBank['arm-parallel']=normalizeProgramV14({mode:'python',control:'simple',pattern:'empty',workspace:{version:1,setup:[],loop:[]},codeDrafts:{'arm-parallel:simple:python':{text:'# Независимый банк манипулятора\n',generatedFrom:'fixture'}}});
  const authoredProgram = copy(h.state.program),authoredDocument=copy(h.call('projectData'));
  const exportResult=h.run('(' + exportAction + ')()');assert.equal(exportResult,true,h.messages.join(' | '));
  // Issue7 explicitly exports the author's complete project. Keep the prior
  // field/object/pose assertions while checking the new versioned envelope,
  // unchanged authored graphs and independent family bank instead of stripping.
  assert.equal(h.downloads.length, 1); assert.equal(h.downloads[0].name,projectFilenameV26(h.state.name));assert.equal(h.downloads[0].activated,true);
  const text=await h.downloads[0].blob.text(),envelope=JSON.parse(text),data=envelope.project;
  assert.equal(envelope.format,PROJECT_FILE_FORMAT_V26);assert.equal(envelope.version,1);
  assert.equal(data.version, 19); assert.equal(data.format, 'ASA-Robotics-Studio');
  assert.equal(Object.hasOwn(data,'studentBlockProgramsExcluded'),false);
  assert.deepEqual(data.program,authoredProgram);assert.deepEqual(data.robotProgramBank,authoredDocument.robotProgramBank);
  assert.deepEqual(data,authoredDocument);assert.deepEqual(copy(h.call('projectData')),authoredDocument);
  assert.deepEqual(JSON.parse(h.storage.get(h.run('STORE'))),authoredDocument);assert.deepEqual(copy(h.run('savedProjectGuardV25.saved()')),authoredDocument);assert.equal(h.run('dirty'),false);
  const parsed=parseProjectFileV26(text,{validateProject:h.context.validateProject});assert.equal(parsed.complete,true);assert.deepEqual(parsed.project.objects,data.objects);assert.deepEqual(parsed.project.program,authoredProgram);assert.deepEqual(parsed.project.robotProgramBank,authoredDocument.robotProgramBank);
  assert.equal(h.dom.window.document.querySelector('a[download]'),null);assert.equal(Object.hasOwn(data,'sim'),false);
  for(const key of ['vx','vy','vz']){assert.equal(Object.hasOwn(data.objects[0],key),false,'runtime '+key+' excluded from authored file');assert.equal(h.state.objects[0][key],0,'live '+key+' not changed by export');}
  assert.deepEqual(copy(h.state.program), authoredProgram, 'download must not delete the locally authored blocks');
  assert.equal(data.field.robotEditLocked, true);
  for (const key of ['variantId', 'x', 'y', 'z', 'quaternion', 'physicsPosition', 'editLocked', 'locked', 'color', 'material', 'massMode', 'mass', 'infillPercent']) assert.deepEqual(data.objects[0][key], copy(original[key]), key);
  const reopened = h.call('validateProject', data).objects[0];
  for (const key of ['quaternion', 'editLocked', 'locked', 'color', 'material', 'massMode', 'mass', 'infillPercent']) assert.deepEqual(copy(reopened[key]), copy(original[key]), 'reopened ' + key);
});

await check('the actual JSON export guard rejects false or throwing hidden editor flush without downloading or changing the project', () => {
  for (const rejection of ['false', 'throw']) {
    const h = harness();
    h.state.program.codeDrafts = {'mobile:simple:python': {text: '# независимый сохранённый исходник\nrobot.stop()\n', generatedFrom: ''}};
    const before = copy(h.call('projectData')), storageBefore = [...h.storage];
    let flushes = 0;
    h.context.pendingViews = [{kind: 'program', active: false, api: {flush() {
      flushes++;
      if (rejection === 'throw') throw new Error('Rejected pending source');
      return false;
    }}}];
    assert.equal(h.run('views=pendingViews;(' + exportAction + ')()'),false);
    assert.equal(flushes, 1, 'Export must flush hidden editors through the actual includeHidden guard');
    assert.equal(h.downloads.length, 0, 'Rejected input must not export an older accepted project');
    assert.deepEqual(copy(h.call('projectData')), before);
    assert.deepEqual([...h.storage], storageBefore);
    assert.ok(h.messages.some(message => message.includes('программа не принята')));
  }
});

await check('the actual JSON export includes source accepted by its editor flush before serialization', async () => {
  const h = harness(), accepted = '# текущий буфер\nrobot.stop()\n';
  h.state.program.mode = 'python';
  h.context.pendingViews = [{kind: 'program', active: false, api: {flush() {
    h.state.program.codeDrafts = {'mobile:simple:python': {text: accepted, generatedFrom: ''}};
    return true;
  }}}];
  assert.equal(h.run('views=pendingViews;(' + exportAction + ')()'),true);
  assert.equal(h.downloads.length, 1);
  const text=await h.downloads[0].blob.text(),envelope=JSON.parse(text),exported=envelope.project;
  assert.equal(envelope.format,PROJECT_FILE_FORMAT_V26);assert.equal(envelope.version,1);assert.equal(parseProjectFileV26(text,{validateProject:h.context.validateProject}).complete,true);
  assert.deepEqual(exported,copy(h.call('projectData')));assert.deepEqual(exported,JSON.parse(h.storage.get(h.run('STORE'))));
  assert.equal(exported.program.codeDrafts['mobile:simple:python'].text, accepted);
  assert.equal(h.state.program.codeDrafts['mobile:simple:python'].text, accepted);
});

await check('saving during a run exports authored object poses rather than transient simulated movement', () => {
  const h = harness(); h.setObjects([makeFieldObject('ball-pool-50', 'ball', {x: .3, z: .2, editLocked: true})]);
  h.call('play'); h.state.objects[0].x = 1.2; h.state.objects[0].z = -.7;
  const exported = h.call('projectData');
  near(exported.objects[0].x, .3); near(exported.objects[0].z, .2); assert.equal(exported.objects[0].editLocked, true);
  near(h.state.objects[0].x, 1.2); near(h.state.objects[0].z, -.7);
});

const tracked = [
  'src/manipulator-v15.js', 'src/program-runtime-v14.js', 'src/main.js', 'src/field-properties-v10.js', 'src/field-catalog-v9.js',
  'src/field-runtime-v9.js', 'src/field-geometry-v8.js', 'src/field-authoring-v18.js', 'src/physics.js',
  'src/catalog.js', 'src/robot-model.js', 'src/layout-settings-v6.js',
  'src/compatibility-v8.js', 'src/custom-parts-v8.js', 'qa/editor-v10.test.mjs',
  'src/project-shortcuts-v17.js', 'src/project-saved-state-v25.js', 'src/project-confirmation-v25.js', 'src/project-file-v26.js', 'src/field-image-v13.js', 'src/field-camera-v17.js', 'qa/main-dependencies-v17.mjs',
];
const sourceSha256 = Object.fromEntries(tracked.map(path => [path, createHash('sha256').update(readFileSync(new URL('../' + path, import.meta.url))).digest('hex')]));
const report = {
  revision: 10, suite: 'editor', passed: checks.length, failed: failures.length,
  scope: 'Actual main.js declarations, storage restore, full project snapshot, saved-state guard, serializer/validator, downloadBlob and editor handlers in a VM. Rendering, storage and browser URL/anchor activation are controlled host boundaries; JSDOM owns the actual download anchor. Production geometry, normalizers and physics placement execute. No native browser Save As/disk completion, physical robot or rendering certification is claimed.',
  checks, failures, measurements, sourceSha256,
};
const reportUrl = new URL('../assets/validation/editor-v10.json', import.meta.url);
mkdirSync(new URL('../assets/validation/', import.meta.url), {recursive: true});
writeFileSync(reportUrl, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({suite: report.suite, passed: report.passed, failed: report.failed, checks, failures, measurements}, null, 2));
if (failures.length) process.exitCode = 1;
