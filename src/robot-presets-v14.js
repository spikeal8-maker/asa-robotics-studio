import { kitParts, normalizeRobot } from './catalog.js';
import { readAssemblySettings } from './layout-settings-v6.js';
import { createRobotModel } from './robot-model.js';

/** Ready assemblies are separate choices from the individual chassis parts. */
export const ROBOT_PRESETS_V14 = Object.freeze([
  Object.freeze({ id: 'user', label: 'Авторский', description: 'TT · колёса 65 мм', chassis: 'chassis-user-platform-wide' }),
  Object.freeze({ id: 'round', label: 'Компактный', description: 'N20 · колёса 42 мм', chassis: 'chassis-round-160' }),
]);

export function robotPresetComponent(id) {
  const preset = ROBOT_PRESETS_V14.find(item => item.id === id);
  return preset ? { ...preset, type: 'robot-preset' } : null;
}

export function robotPresetConfig(id) {
  if (!ROBOT_PRESETS_V14.some(item => item.id === id)) return null;
  return normalizeRobot({
    parts: kitParts(id), builderMode: 'standard', customParts: [], placements: {},
    lineSensorCount: 2, color: '#4263ed', explode: 0, ...readAssemblySettings({}, 21), lineSensorLayout: 'terrain', roundLineLayout: 'terrain',
  });
}

export function buildRobotPresetModel(preset) {
  const config = robotPresetConfig(preset?.id);
  if (!config) throw new Error('Неизвестная готовая сборка');
  const assembled = createRobotModel(config);
  assembled.update({ robot: config, sim: { servoAngle: config.servoAngle }, selected: null, view: {} }, true);
  const visibleParts = new Set(assembled.parts.values());
  // Construction helpers, centre-of-mass markers and the floor shadow must not
  // enlarge the miniature's bounds. All actual assembled parts remain present.
  for (const child of [...assembled.group.children]) if (!visibleParts.has(child)) {
    child.removeFromParent();
    child.traverse(node => {
      node.geometry?.dispose();
      for (const material of Array.isArray(node.material) ? node.material : node.material ? [node.material] : []) {
        material.map?.dispose(); material.alphaMap?.dispose(); material.dispose();
      }
    });
  }
  assembled.group.name = 'ready-robot-' + preset.id;
  assembled.group.userData.presetId = preset.id;
  assembled.group.userData.partCount = visibleParts.size;
  return assembled.group;
}

export function chassisPresetId(part) {
  return ROBOT_PRESETS_V14.find(preset => preset.chassis === part?.id)?.id || null;
}
