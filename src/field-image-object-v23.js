import {normalizeFieldImage,FIELD_IMAGE_LIMITS} from './field-image-v13.js';
import {decalSurfaceSamplerV23} from './field-decal-projection-v23.js';

export const FIELD_IMAGE_SELECTION_V23=Object.freeze({kind:'image',id:'field-image'});
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export function fieldImageObjectV23(image,objects=[]){
 if(!image)return null;
 const sampler=image.projection==='surface'?decalSurfaceSamplerV23(objects,image):()=>0;
 return {id:'field-image',type:'image',x:image.x,z:image.z,y:sampler(image.x,image.z)||0,width:image.width,depth:image.depth,height:0,rotation:image.rotation,scale:1};
}
export function transformFieldImageV23(image,patch={}){
 const next={...image,...patch,projection:'surface'};
 for(const key of ['width','depth'])next[key]=clamp(Number(next[key]),FIELD_IMAGE_LIMITS.minimumMetres,FIELD_IMAGE_LIMITS.maximumMetres);
 for(const key of ['x','z'])next[key]=clamp(Number(next[key]),-12,12);
 next.rotation=Math.atan2(Math.sin(next.rotation),Math.cos(next.rotation));
 return normalizeFieldImage(next);
}
export function imageCornerV23(image,signX,signZ){
 const c=Math.cos(image.rotation),s=Math.sin(image.rotation),x=signX*image.width/2,z=signZ*image.depth/2;
 return {x:image.x+c*x+s*z,z:image.z-s*x+c*z};
}
/** The opposite corner stays fixed. Dragging an edge/corner can change both
 * physical dimensions independently; Shift retains the current aspect ratio. */
export function resizeFieldImageCornerV23(image,point,signX,signZ,{snap=false,step=.01,aspect=false}={}){
 const fixed=imageCornerV23(image,-signX,-signZ),c=Math.cos(image.rotation),s=Math.sin(image.rotation),dx=point.x-fixed.x,dz=point.z-fixed.z;
 let width=(c*dx-s*dz)*signX,depth=(s*dx+c*dz)*signZ;
 if(aspect){
  const leading=width/image.width>depth/image.depth?'width':'depth',base=image[leading],requested=leading==='width'?width:depth;
  let scale=(snap?Math.round(requested/step)*step:requested)/base;
  // Clamp one scale factor, not two dimensions: both minimum and maximum
  // sizes must retain the ratio promised by Shift, even with grid snapping.
  scale=clamp(scale,Math.max(.05/image.width,.05/image.depth),Math.min(12/image.width,12/image.depth));
  width=image.width*scale;depth=image.depth*scale;
 }else{
  if(snap){width=Math.round(width/step)*step;depth=Math.round(depth/step)*step;}
  width=clamp(width,.05,12);depth=clamp(depth,.05,12);
 }
 return transformFieldImageV23(image,{width,depth,x:fixed.x+(c*signX*width+s*signZ*depth)/2,z:fixed.z+(-s*signX*width+c*signZ*depth)/2});
}
