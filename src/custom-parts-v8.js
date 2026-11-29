import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

export const CUSTOM_LIMITS = Object.freeze({ parts: 8, trianglesPerPart: 50000, totalTriangles: 120000, fileBytes: 12000000 });
const clamp = (n, lo, hi, fallback = 0) => Math.max(lo, Math.min(hi, Number.isFinite(Number(n)) ? Number(n) : fallback));
const vector = (v, fallback, lo, hi) => fallback.map((n, i) => clamp(v?.[i], lo, hi, n));
const color = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : '#e7edf5';
const custom = config => config?.builderMode === 'custom' ? config.customParts || [] : [];
const bytesToBase64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384)); return btoa(s); };
const base64ToFloat = value => {
  if (typeof value !== 'string' || value.length > CUSTOM_LIMITS.trianglesPerPart * 48 + 16 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw Error('Некорректная геометрия детали.');
  let s; try { s = atob(value); } catch { throw Error('Некорректная геометрия детали.'); }
  const bytes = Uint8Array.from(s, c => c.charCodeAt(0));
  if (!bytes.length || bytes.length % 36) throw Error('Геометрия должна содержать треугольники.');
  const values = new Float32Array(bytes.buffer);
  if (!values.every(Number.isFinite)) throw Error('В модели есть некорректные координаты.');
  return values;
};

export function validateCustomParts(input = []) {
  if (!Array.isArray(input) || input.length > CUSTOM_LIMITS.parts) throw Error('В своей сборке допускается до 8 собственных деталей.');
  let triangles = 0; const ids = new Set();
  return input.map((p, i) => {
    if (!p || !['box', 'cylinder', 'mesh'].includes(p.kind)) throw Error('Неизвестный тип собственной детали.');
    const id = /^custom-[a-z0-9-]{1,60}$/i.test(p.id || '') ? p.id : 'custom-import-' + i;
    if (ids.has(id)) throw Error('Повторяющийся идентификатор собственной детали.'); ids.add(id);
    const item = { id, name: String(p.name || 'Своя деталь').slice(0, 70), kind: p.kind,
      size: vector(p.size, [.1, .004, .08], .0001, 2), position: vector(p.position, [0, .047, 0], -1, 1),
      rotation: vector(p.rotation, [0, 0, 0], -Math.PI * 2, Math.PI * 2), color: color(p.color),
      mass: clamp(p.mass, .0001, 10, .02), sourceName: String(p.sourceName || '').slice(0, 100) };
    if (item.kind === 'cylinder') item.size[2] = item.size[0];
    if (item.kind === 'mesh') {
      const values = base64ToFloat(p.vertices); triangles += values.length / 9;
      if (triangles > CUSTOM_LIMITS.totalTriangles) throw Error('В собственной геометрии больше 120 000 треугольников.');
      item.vertices = p.vertices; item.sourceSize = vector(p.sourceSize, item.size, .000001, 20);
    }
    return item;
  });
}

export async function importCustomPart(file, units = 'mm', id = 'custom-' + Date.now().toString(36)) {
  if (!file || file.size > CUSTOM_LIMITS.fileBytes) throw Error('Выберите STL или OBJ размером до 12 МБ.');
  const extension = file.name.split('.').pop().toLowerCase();
  if (!['stl', 'obj'].includes(extension)) throw Error('Поддерживаются STL и OBJ. STEP и Fusion сначала экспортируйте в STL.');
  const scale = { mm: .001, cm: .01, m: 1 }[units]; if (!scale) throw Error('Выберите единицы исходной модели.');
  const parts = [];
  if (extension === 'stl') parts.push({ geometry: new STLLoader().parse(await file.arrayBuffer()), matrix: new THREE.Matrix4() });
  else {
    const object = new OBJLoader().parse(await file.text()); object.updateMatrixWorld(true);
    object.traverse(node => { if (node.isMesh) parts.push({ geometry: node.geometry, matrix: node.matrixWorld.clone() }); });
  }
  if (!parts.length) throw Error('В файле не найдено поверхностей.');
  const positions = [], p = new THREE.Vector3();
  for (const item of parts) {
    const geometry = item.geometry.index ? item.geometry.toNonIndexed() : item.geometry, attr = geometry.getAttribute('position');
    if (!attr || attr.count % 3) throw Error('В файле нет корректной треугольной сетки.');
    if (positions.length / 9 + attr.count / 3 > CUSTOM_LIMITS.trianglesPerPart) throw Error('Для телефона используйте модель не более 50 000 треугольников.');
    for (let i = 0; i < attr.count; i++) { p.fromBufferAttribute(attr, i).applyMatrix4(item.matrix).multiplyScalar(scale); positions.push(p.x, p.y, p.z); }
    geometry.dispose();
  }
  const values = new Float32Array(positions), bounds = new THREE.Box3();
  for (let i = 0; i < values.length; i += 3) bounds.expandByPoint(p.fromArray(values, i));
  const size = bounds.getSize(new THREE.Vector3());
  if (!size.toArray().every(Number.isFinite) || Math.max(...size.toArray()) > 2 || Math.max(...size.toArray()) < .0001) throw Error('Габариты не подходят: проверьте единицы файла. Максимальный размер детали — 2 м.');
  const center = bounds.getCenter(new THREE.Vector3());
  for (let i = 0; i < values.length; i += 3) { values[i] -= center.x; values[i + 1] -= bounds.min.y; values[i + 2] -= center.z; }
  const measured = size.toArray().map(n => Math.max(n, .000001));
  return { id, name: file.name.replace(/\.(stl|obj)$/i, '').slice(0, 70), kind: 'mesh', vertices: bytesToBase64(new Uint8Array(values.buffer)),
    sourceSize: measured, size: measured, position: [0, .047, 0], rotation: [0, 0, 0], mass: .02, color: '#e7edf5', sourceName: file.name };
}

export function makeCustomPrimitive(kind, id) {
  return { id, name: kind === 'cylinder' ? 'Цилиндр' : 'Пластина', kind,
    size: kind === 'cylinder' ? [.04, .02, .04] : [.10, .004, .08], position: [0, .081, 0], rotation: [0, 0, 0], mass: .02, color: '#e7edf5', sourceName: '' };
}

export function buildCustomPartModel(part) {
  const root = new THREE.Group(), size = part.size; let geometry;
  if (part.kind === 'box') { geometry = new THREE.BoxGeometry(...size); geometry.translate(0, size[1] / 2, 0); }
  else if (part.kind === 'cylinder') { geometry = new THREE.CylinderGeometry(size[0] / 2, size[0] / 2, size[1], 48); geometry.translate(0, size[1] / 2, 0); }
  else {
    geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(base64ToFloat(part.vertices), 3));
    geometry.scale(...size.map((n, i) => n / part.sourceSize[i])); geometry.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: color(part.color), roughness: .74, metalness: .03, side: THREE.DoubleSide }));
  mesh.name = part.name; root.add(mesh); root.userData.dimensions = [...size]; root.userData.customPart = true; return root;
}

export function getCustomComponent(config, id) {
  const part = custom(config).find(p => p.id === id); if (!part) return null;
  return { id, label: part.name, category: 'custom', slots: [id], customPart: part, dimensions: part.size,
    width: part.size[0], height: part.size[1], depth: part.size[2], mass: part.mass,
    description: 'Собственная геометрия. Монтажные отверстия и совместимость подбираются вручную; импорт не создаёт автоматически крепёж.' };
}

export function getCustomPlacementOptions(config, slot) {
  const part = custom(config).find(p => p.id === slot); if (!part) return null;
  return { default: { x: part.position[0], y: part.position[1], z: part.position[2], rotation: part.rotation[1], deck: 'ground' },
    bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1, minY: -1, maxY: 1 }, decks: [{ id: 'ground', label: 'От пола', y: 0 }],
    presets: [], mountPoints: [], gridStep: .001, placementKind: 'custom-free-placement' };
}

export function customPartPose(config, part) {
  const p = config.placements?.[part.id] || {};
  return { position: [p.x ?? part.position[0], p.y ?? part.position[1], p.z ?? part.position[2]], rotation: [part.rotation[0], p.rotation ?? part.rotation[1], part.rotation[2]] };
}
function customPlacementMetadata(config, part, pose) {
  return { x: pose.position[0], y: pose.position[1], z: pose.position[2], rotation: pose.rotation[1],
    deck: 'ground', offsetY: pose.position[1], movable: true, bounds: getCustomPlacementOptions(config, part.id).bounds };
}

export function attachCustomParts(robot, config) {
  for (const part of custom(config)) {
    const pose = customPartPose(config, part), node = new THREE.Group(); node.name = part.id;
    node.add(buildCustomPartModel(part)); node.position.fromArray(pose.position); node.rotation.fromArray([...pose.rotation, 'XYZ']);
    node.userData.base = node.position.clone(); node.userData.explode = new THREE.Vector3(0, .1, 0); node.userData.slot = part.id; node.userData.customPart = true;
    node.userData.placement = customPlacementMetadata(config, part, pose);
    node.traverse(child => { if (child.isMesh) child.userData.selection = { kind: 'part', id: part.id }; });
    robot.group.add(node); robot.parts.set(part.id, node);
  }
}
export function updateCustomPartNodes(parts, config, spread = 0) {
  for (const part of custom(config)) {
    const node = parts.get(part.id); if (!node) continue;
    const pose = customPartPose(config, part); node.userData.base.fromArray(pose.position); node.userData.placement = customPlacementMetadata(config, part, pose);
    node.position.copy(node.userData.base).addScaledVector(node.userData.explode, spread); node.rotation.fromArray([...pose.rotation, 'XYZ']);
  }
}

export function customPartMassRecords(config) {
  return custom(config).map(part => {
    const pose = customPartPose(config, part), center = new THREE.Vector3(0, part.size[1] / 2, 0).applyEuler(new THREE.Euler(...pose.rotation)).add(new THREE.Vector3(...pose.position));
    return { slot: part.id, mass: part.mass, quantity: 1, x: center.x, y: center.y, z: center.z };
  });
}
export function exportCustomSTL(part) {
  const model = buildCustomPartModel(part); model.scale.setScalar(1000); model.updateMatrixWorld(true);
  const result = new STLExporter().parse(model, { binary: true }); model.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); return result;
}
export function customGeometryWarnings(config) {
  if (config.builderMode !== 'custom') return [];
  const warnings = [{ severity: 'info', text: 'Своя сборка: отверстия и крепления нужно согласовать вручную.' }];
  for (const part of custom(config)) {
    const model = buildCustomPartModel(part), pose = customPartPose(config, part); model.position.fromArray(pose.position); model.rotation.fromArray([...pose.rotation, 'XYZ']);
    const box = new THREE.Box3().setFromObject(model);
    if (box.min.y < -.0005) warnings.push({ severity: 'error', slot: part.id, text: part.name + ': деталь пересекает пол.' });
    model.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }
  return warnings;
}
