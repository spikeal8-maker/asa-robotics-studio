import { isTerrainType, terrainSurfaceAt } from './field-geometry-v8.js';

/** A drawing belongs to the ground layer. Ground-mounted ramps carry the
 * tape up their slope, but a bridge, or a ramp placed on its roof, cannot
 * silently lift a line out of the passage below. Use this same surface for
 * drawing and optical reflectance; collision surfaces are a separate query. */
export function createTrackSurfaceSamplerV15(objects = []) {
  const terrain = objects.filter(object => isTerrainType(object.type));
  return (x, z) => {
    let height = 0;
    for (const object of terrain) {
      const surface = terrainSurfaceAt(object, x, z);
      if (surface && surface.bottom <= .003) height = Math.max(height, surface.top);
    }
    return height;
  };
}
