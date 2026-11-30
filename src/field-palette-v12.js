import {FIELD_MATERIAL_PROFILES} from './field-properties-v10.js';

export const CAN_FINISHES=Object.freeze({'can-330-empty':'#8ec6d0','can-330-full':'#e5b56c','can-500-empty':'#9dbacf','can-500-full':'#dd9d84'});
const structuralTypes=new Set(['wall','block','brick','arch','ramp','hill','platform','cup']);

/** Shared by 3D and SVG without creating or importing a rendering context.
 * A material choice is authoritative: old colours cannot turn wood blue or cans
 * black. Printed book covers and ball variants keep intentional surface colours. */
export function resolveFieldAppearance(def={}) {
  const ballKind=def.surfacePattern||def.variantId||'',ballMaterial=/tennis/.test(ballKind)&&!/table/.test(ballKind)?'felt':/basketball|football/.test(ballKind)?'rubber':'plastic';
  const original={can:'aluminium',book:'paper',ball:ballMaterial,cup:'ceramic',brick:'clay',wall:'wood',block:'wood',arch:'pvc',ramp:'pvc',hill:'pvc',platform:def.variantId==='pedestal-10'?'paper':'pvc'}[def.type]||'plastic';
  const type=FIELD_MATERIAL_PROFILES[def.material]?def.material:original,profile=FIELD_MATERIAL_PROFILES[type];
  const paintedCan=def.type==='can'&&type==='aluminium';
  let color=def.color||profile.color;
  if(paintedCan)color=CAN_FINISHES[def.variantId||def.id]||(def.filled?'#e5b56c':'#9dbecb');
  else if(type!=='foam'&&((def.material&&structuralTypes.has(def.type))||(def.material&&type!==original&&!def.type?.startsWith('track-'))))color=profile.color;
  return {type,color,profile,paintedCan};
}
