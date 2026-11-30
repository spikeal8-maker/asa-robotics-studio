/** Purchased low-cost AO module, not the digital KY-033 with a comparator.
 * Overall dimensions/electrical interface: SmartElements SKU 07024.
 * Board detail and clip holder are Studio reference geometry, not supplier CAD.
 */
export const SMART_TCRT_AO_V19 = Object.freeze({
  id: 'lineSensor-tcrt5000-analog',
  width: .012, depth: .043, height: .010,
  boardThickness: .0016, opticalHeight: .0086, opticalZ: -.014,
  terminalZ: .017, terminalPitch: .00254,
  defaultGap: .010, maximumGap: .020,
  mass: .004, massIsEstimate: true, holderMass: .0015,
  voltageMin: 3, voltageMax: 5, maximumCurrent: .025,
  source: 'https://smartelements.ru/collection/datchiki-i-sensory/product/datchik-linii-tcrt5000-analogovyy',
  opticalSource: 'https://www.vishay.com/docs/83760/tcrt5000.pdf',
});
export const isSmartAnalogLineSensorV19 = id => id === SMART_TCRT_AO_V19.id;
export const isAnalogLineSensorV19 = id => id === 'lineSensor-qtr1a' || isSmartAnalogLineSensorV19(id);

/** New presets use existing inner plate anchors; saved explicit layouts remain
 * authoritative. The custom clip grips the board without assuming a PCB hole. */
export function smartAnalogLinePlacementsV19(anchors) {
  return anchors.map(anchor => ({ ...anchor, holder: 'studio-clip-m3', boardHole: null }));
}
