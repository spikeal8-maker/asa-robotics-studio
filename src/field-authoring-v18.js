import {FIELD_OBJECT_CATALOG,normalizeFieldObject} from './field-catalog-v9.js';
import {applyFieldPropertyPatch} from './field-properties-v10.js';
import {placeFieldObject} from './physics.js';

const persistentKeys=new Set([...FIELD_OBJECT_CATALOG.flatMap(object=>Object.keys(object)),
 'id','variantId','x','y','z','rotation','quaternion','physicsPosition','editLocked',
 'massMode','infillPercent','referenceMass','referenceMaterial','referenceShellMass','lineWidth','shellThickness','inkEnabled']);
const poseKeys=new Set(['x','y','z','rotation','quaternion','physicsPosition','width','depth','height','radius','variantId','type']);
// Physics and geometry may renormalize a quaternion by a few ulps when an
// inspector sends its full pose. Those rounding changes are not authored edits.
const equal=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=1e-9:
 Array.isArray(a)&&Array.isArray(b)?a.length===b.length&&a.every((value,index)=>equal(value,b[index])):
 JSON.stringify(a)===JSON.stringify(b);

/** Copy only document fields. Runtime velocities, contacts and outOfArena never
 * belong to the authored arena, even when a new object is copied during a run. */
export function cleanAuthoredFieldObjectV18(object){
 return structuredClone(Object.fromEntries(Object.entries(object).filter(([key])=>persistentKeys.has(key))));
}

/** Replay one explicit editor operation on the authored object. Comparing its
 * patch with the pre-edit live object removes incidental coordinates supplied
 * by a full inspector/drag payload. Applying that delta to the authored object
 * preserves its unedited pose and all other objects' original placements. */
export function applyAuthoredFieldPatchV18(state,baseline,id,patch,before=null){
 const authored=baseline.find(object=>object.id===id);if(!authored)return baseline;
 const delta=Object.fromEntries(Object.entries(patch).filter(([key,value])=>key!=='id'&&persistentKeys.has(key)&&(!before||!equal(value,before[key]))));
 // physicsPosition is derived from the actual pose; copying a simulated center
 // would smuggle unrelated movement into an edit of X, colour or dimensions.
 delete delta.physicsPosition;
 if(!Object.keys(delta).length)return baseline;
 const merged=applyFieldPropertyPatch(authored,delta,{snap:false,step:state.field?.snapStep||.01,replaceVariant:!!delta.variantId&&delta.variantId!==authored.variantId});
 const next=normalizeFieldObject(merged,id,state.field);if(!next)return baseline;
 if(Object.keys(delta).some(key=>poseKeys.has(key))){
  const inPlace=!('x'in delta)&&!('z'in delta);
  placeFieldObject({...state,objects:baseline},next,next.x,next.z,{preserveBottom:inPlace,preserveElevation:'y'in delta});
 }
 const saved=cleanAuthoredFieldObjectV18(next);
 return baseline.map(object=>object.id===id?saved:object);
}

export function addAuthoredFieldObjectV18(baseline,object){
 const saved=cleanAuthoredFieldObjectV18(object);
 return [...baseline.filter(previous=>previous.id!==saved.id),saved];
}
