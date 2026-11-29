/** Ground ink shares the physical surface. A raster depth offset, rather than
 * millimetres of floating geometry, prevents z-fighting in a tilted WebGL view.
 * Depth testing remains enabled so robots, books and bridge roofs occlude it.
 * The software renderer has an exact floating-point buffer and needs no bias. */
export function fieldInkDepthV16(material, order = 2) {
  material.depthTest = true;
  material.depthWrite = false;
  material.transparent = true;
  material.polygonOffset = true;
  material.polygonOffsetFactor = 0;
  material.polygonOffsetUnits = -2;
  material.userData.cpuDepthBias = 0;
  material.userData.fieldInkOrder = order;
  return material;
}

/** Interactive observer windows must not inherit the old 75 ms (13 fps) cap. */
export function viewFrameIntervalV16({software = false, mini = false, interacting = false} = {}) {
  if (software) return interacting ? 33 : mini ? 100 : 66;
  return mini && !interacting ? 1000 / 30 : 0;
}
