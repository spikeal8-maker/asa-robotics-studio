import {isTerrainType} from './field-geometry-v8.js';
import {normalizeInkSurfaceV19} from './field-surfaces-v19.js';

/** Match the actual ink samplers: explicit ground ignores solids, object ink
 * follows its named support, and legacy ink follows ground-mounted terrain.
 * Unrelated movable props must not recreate every line, label and GPU texture.
 * Read values on each call so in-place edits remain visible. */
export function fieldAnnotationKeyV29(lines=[],objects=[]){
 const supports=new Set();let legacy=false;
 for(const line of lines){
  const binding=normalizeInkSurfaceV19(line.surface);
  if(binding?.kind==='object')supports.add(binding.objectId);
  else if(!binding)legacy=true;
 }
 const geometry=objects.filter(object=>supports.has(object.id)||(legacy&&isTerrainType(object.type))).map(object=>[
  object.id,object.type,object.x,object.z,object.y,object.rotation,
  object.width,object.depth,object.height,object.radius,object.scale,
  object.physicsPosition,object.quaternion
 ]);
 return JSON.stringify([lines,geometry]);
}
