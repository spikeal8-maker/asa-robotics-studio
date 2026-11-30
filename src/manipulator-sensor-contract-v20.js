/** Optional teaching modules. These are explicit installed capabilities,
 * rather than claims that every manipulator contains these sensors. */
export const MANIPULATOR_SENSOR_KEYS_V20=Object.freeze(['distance','color','keyboard','pointer']);
export const MANIPULATOR_SENSOR_MODULES_V20=Object.freeze({
  distance:Object.freeze({label:'Расстояние',center:[-.012,-.027,.027],size:[.020,.012,.008],range:2}),
  color:Object.freeze({label:'Цвет',center:[.012,-.027,.027],size:[.020,.012,.008],range:.10}),
});
export function normalizeManipulatorSensorsV20(sensors={}) {
  return Object.fromEntries(MANIPULATOR_SENSOR_KEYS_V20.map(key=>[key,sensors?.[key]===true]));
}
