import {getRoundFabricationFiles} from './round-platform-v8.js';
import {getWheelFabricationFilesV21} from './wheel-parts-v21.js';
import { FABRICATION_FILES } from './fabrication.js';
import { USER_CHASSIS_FILES, MOUNT_FILES_V6 } from './user-chassis.js';
import { WHEEL_FABRICATION_FILES } from './wheel-fabrication-v6.js';
import { PREPARED_BATTERY_FILES_V7 } from './battery-holder-prepared-v7.js';

const names={
  'board-spacer-4-v7':'Изолирующая проставка L298N · 4 мм',
  'range-eye-holder-hcsr04-v7':'Кронштейн с окнами · HC-SR04',
  'range-eye-holder-ping-v7':'Кронштейн с окнами · PING',
  'pusher-arm-v6':'Планка толкателя · 70 мм',
  'servo-adapter-oval-v5':'Переходник SG90 · овальное шасси',
  'caster-riser-user':'Проставка опоры · 10 мм'
};
function rawFiles(id){const entry=USER_CHASSIS_FILES[id]||FABRICATION_FILES[id];return Array.isArray(entry)?entry:entry?.files||[];}
function mountFiles(id){return rawFiles(id).map(f=>({...f,label:`${f.filename.split('.').pop().toUpperCase()} · ${names[id]||id}`}));}

/** Downloads correspond to the selected assembly mode; no alternate hanger
 * is silently presented as the one currently installed. */
export function getComponentFabricationFiles(id,robot={}) {
  const revisedPlate=getWheelFabricationFilesV21(id);if(revisedPlate.length)return revisedPlate;
  const roundFiles=getRoundFabricationFiles(id);if(roundFiles?.length)return roundFiles;
  if(WHEEL_FABRICATION_FILES[id])return WHEEL_FABRICATION_FILES[id];
  if(id==='battery-2x18650')return PREPARED_BATTERY_FILES_V7;
  const chassis=robot.parts?.chassis,author=['chassis-user-platform','chassis-user-platform-wide'].includes(chassis);
  if(id==='servo-sg90'){
    if(author)return mountFiles('pusher-arm-v6');
    return chassis==='chassis-user-oval'?['servo-adapter-oval-v5','pusher-arm-v6'].flatMap(mountFiles):[];
  }
  if(id==='caster-ball'&&['chassis-user-platform','chassis-user-platform-wide','chassis-user-oval'].includes(chassis))return rawFiles('caster-adapter-v5');
  if((author||chassis==='chassis-round-160')&&(id==='sensor-hcsr04'||id==='sensor-ping3')){
    return mountFiles('range-eye-holder-'+(id==='sensor-ping3'?'ping':'hcsr04')+'-v7');
  }
  if(author&&id==='lineSensor-tcrt5000')return [];
  if((author||(chassis==='chassis-round-160'&&id==='driver-l298n'))&&MOUNT_FILES_V6[id])return MOUNT_FILES_V6[id].flatMap(mountFiles);
  return rawFiles(id);
}

export function fabricationPurpose(id){
  if(WHEEL_FABRICATION_FILES[id])return {title:'Печатный аналог колеса',note:'Цельный вариант или отдельный жёсткий диск и шина из TPU. Втулка печатного аналога удлинена на 3 мм. Сначала напечатайте посадочный образец: отверстие DD 5,6 × 4,0 мм нужно проверить на своём моторе.'};
  if(id==='servo-sg90')return {title:'Планка толкателя',note:'На авторской платформе ушки SG90 крепятся непосредственно снизу двумя M2. Адаптер и проставки не нужны. Печатная планка крепится к покупной качалке; её отверстия нужно сверить с конкретным комплектом.'};
  if(id==='sensor-hcsr04'||id==='sensor-ping3')return {title:'Крепление дальномера',note:'Один кронштейн с двумя окнами для капсюлей. Плата крепится сзади, основание напрямую к платформе. При верхнем SG90 этот же кронштейн переворачивается под верхний ярус.'};
  if(id==='controller-uno')return {title:'Крепление Arduino',note:'Четыре покупные резьбовые стойки M3 × 6 мм, короткие винты с каждой стороны. Печатная подставка не нужна.'};
  if(id==='lineSensor-tcrt5000')return {title:'Крепление датчика линии',note:'Покупная резьбовая стойка M3: 25 мм для передней раскладки TT65; 30 мм для внутренней; 10 мм для круглой N20. Короткие винты с двух сторон; длинного сквозного болта и нижней гайки нет.'};
  if(id==='breadboard-mini170')return {title:'Крепление макетки',note:'Макетка лежит непосредственно на пластине и фиксируется своей самоклеящейся основой. Отдельный лоток не требуется.'};
  if(id==='battery-2x18650')return {title:'Крепление батарейного отсека',note:'Держатель прикручивается непосредственно к нижней пластине двумя M2 с потайными головками. В двух штатных отверстиях подготовлены настоящие зенковки 90°: на покупном держателе эту доработку нужно выполнить перед сборкой. Сначала закрепите пустой держатель, затем вставьте элементы. Под пластиной — широкие шайбы Ø6 мм и гайки.'};
  if(/^battery-[3468]aa$/.test(id))return {title:'Крепление батарейного отсека',note:'Держатель прикручивается непосредственно к нижней пластине двумя M2 с потайными головками. Сначала закрепите пустой держатель, затем вставьте элементы. Под пластиной — широкие шайбы Ø6 мм и гайки; расположение отверстий своего держателя нужно сверить.'};
  if(MOUNT_FILES_V6[id])return {title:'Крепление детали',note:'Детали для согласованной компоновки v8. Электроника, батареи, винты и гайки — покупные.'};
  return {title:'Изготовление',note:''};
}
