import { getComponent } from './catalog.js';

const author = 'chassis-user-platform-wide', round = 'chassis-round-160';
const common = {
  controller: ['controller-uno'], driver: ['driver-l298n'], sensor: ['sensor-hcsr04', 'sensor-ping3'],
  lineSensor: ['lineSensor-tcrt5000','lineSensor-tcrt5000-analog'], standoffs: ['standoffs-hex-30'], fasteners: ['fasteners-m3-kit'], breadboard: ['breadboard-mini170'],
};
const fits = {
  [author]: { ...common, lineSensor: ['lineSensor-tcrt5000','lineSensor-qtr1a','lineSensor-tcrt5000-analog'], motorLeft: ['motor-tt'], motorRight: ['motor-tt'], wheelLeft: ['wheel-tt65'], wheelRight: ['wheel-tt65'],
    battery: ['battery-2x18650', 'battery-3aa', 'battery-4aa', 'battery-6aa', 'battery-8aa'],
    topPlate: ['topPlate-user-wide-copy'], motorMounts: ['mount-user-tt'], caster: ['caster-swivel-21'], casterRiser: ['caster-riser-user'],
    servo: ['servo-sg90'], auxServo: [], powerSwitch: ['power-switch'], auxSwitch: ['power-switch-kcd1'] },
  [round]: { ...common, standoffs: ['standoffs-hex-35'], motorLeft: ['motor-n20'], motorRight: ['motor-n20'], wheelLeft: ['wheel-n20-42'], wheelRight: ['wheel-n20-42'],
    battery: ['battery-2x18650-longmount', 'battery-holder-9v-open'], topPlate: ['topPlate-round-160'], motorMounts: ['mount-n20-round'],
    caster: ['caster-ball'], casterRiser: ['caster-riser-round'], servo: [], auxServo: [], powerSwitch: ['power-switch'], auxSwitch: [] },
};
function reasonFor(slot, part, chassis) {
  if (part.id === 'lineSensor-qtr1a') return 'QTR-1A крепится винтом #2 через отдельный держатель авторской TT-платформы. Для круглой платформы такой держатель пока не согласован.';
  if (part.id === 'motor-tt-metal' && chassis === author) return 'Корпус TT 90:1 пересекается с пластиной и креплением. Здесь проверен мотор TT 48:1.';
  if (/^motor/.test(slot) && slot !== 'motorMounts') return chassis === round ? 'Круглое основание рассчитано на моторы N20 с D-валом 3 мм.' : 'На этом основании предусмотрены крепления TT. Для N20 выберите круглую сборку.';
  if (/^wheel/.test(slot)) return chassis === round ? 'Здесь используются колёса 42 мм с D-посадкой 3 мм. Другая высота требует нового крепления задней опоры.' : 'Стандартная высота задней опоры согласована с TT65. Другому диаметру нужна отдельная компоновка опоры.';
  if (slot === 'servo' || slot === 'auxServo') return chassis === round ? 'Вырез SG90 предусмотрен, но зона движения толкателя ещё не согласована. Для рабочего толкателя выберите авторскую сборку.' : slot === 'auxServo' ? 'В стандартной сборке предусмотрен один SG90 в основном монтажном окне.' : 'Вырез и отверстия рассчитаны на SG90. Этот корпус в них не помещается.';
  if (slot === 'battery') return chassis === round ? 'На круглой платформе предусмотрены задние крепления для 2 × 18650 с продольными отверстиями и держателя «Кроны». Этот отсек не подходит.' : 'Для этого держателя нет согласованного крепления на данной пластине.';
  if (slot === 'standoffs') return 'Эта компоновка рассчитана на стойки M3 длиной ' + (chassis === round ? '35' : '30') + ' мм.';
  if (slot === 'topPlate' || slot === 'motorMounts' || slot === 'casterRiser') return 'Монтажные отверстия этой детали не совпадают с выбранным основанием.';
  if (slot === 'caster') return 'Высота и отверстия опоры не соответствуют выбранной ходовой части.';
  return 'Для этой детали в стандартной сборке не предусмотрено подходящее место крепления.';
}
export function getInstallationCompatibility(robot, partOrId, target = null) {
  const part = typeof partOrId === 'string' ? getComponent(partOrId) : partOrId;
  if (!part) return { allowed: false, reason: 'Деталь не найдена.' };
  if (part.category === 'chassis') return { allowed: [author, round].includes(part.id), reason: 'Выберите одну из двух стандартных сборок.' };
  if (robot.builderMode === 'custom') return { allowed: true, reason: '', custom: true };
  const chassis = robot.parts?.chassis, table = fits[chassis];
  if (!table) return { allowed: false, reason: 'Сначала выберите основание стандартной сборки.' };
  const paired = part.slots.every(slot => /^(motor|wheel)(Left|Right)$/.test(slot));
  const slots = target && target !== 'pair' && part.slots.includes(target) ? [target] : paired ? part.slots : [part.slots.find(slot => (table[slot] || []).includes(part.id)) || part.slots[0]];
  for (const slot of slots) if (!(table[slot] || []).includes(part.id)) return { allowed: false, reason: reasonFor(slot, part, chassis), slot };
  return { allowed: true, reason: '' };
}
export function getStandardCompatibilityIssues(robot) {
  if (robot.builderMode === 'custom') return [];
  const issues = [];
  for (const [slot, id] of Object.entries(robot.parts || {})) {
    if (!id || slot === 'chassis') continue; const fit = getInstallationCompatibility(robot, id, slot);
    if (!fit.allowed) issues.push({ severity: 'error', slot, code: 'standard-fit', text: fit.reason });
  }
  return issues;
}
export function getRobotPresetId(robot) { return robot?.builderMode === 'custom' ? 'custom' : robot?.parts?.chassis === round ? 'round' : 'user'; }
