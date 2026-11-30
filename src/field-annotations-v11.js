import {inkWorldPointsV19,objectInkSurfaceV19} from './field-surfaces-v19.js';
/** Floor markings use metres. They are visual/reflectance markings, never bodies. */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number(n)||0));
const color=v=>/^#[0-9a-f]{6}$/i.test(v||'')?v:'#252d3d';
// Authoring metadata is kept only with its actual type. Never turn a string
// such as "false" into a true closed/locked flag during project migration.
function markMetadata(mark){
 const metadata={};
 if(mark.surface!==undefined)metadata.surface=normalizeMarkSurfaceV19(mark.surface);
 if(typeof mark.closed==='boolean')metadata.closed=mark.closed;
 if(typeof mark.editLocked==='boolean')metadata.editLocked=mark.editLocked;
 if(typeof mark.role==='string'){const role=mark.role.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,40);if(role)metadata.role=role;}
 return metadata;
}

export function normalizeFieldMark(mark,id,field){
 if(!mark||typeof mark!=='object')return null;
 const metadata=markMetadata(mark),attached=metadata.surface?.kind==='object';
 // Attached points use the bounded source frame saved with the anchor, not
 // today's field rectangle. Resizing the arena must not collapse that frame.
 const halfX=attached?12:(Number(field?.width)||5)/2,halfZ=attached?12:(Number(field?.depth)||5)/2;
 if(typeof mark.text==='string'){
  const text=mark.text.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,80);
  if(!text)return null;
  return {id,text,x:clamp(mark.x,-halfX,halfX),z:clamp(mark.z,-halfZ,halfZ),fontSize:clamp(mark.fontSize||.08,.02,.3),color:color(mark.color),rotation:clamp(mark.rotation,-Math.PI*8,Math.PI*8),...metadata};
 }
 const points=(Array.isArray(mark.points)?mark.points:[]).slice(0,1500).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)).map(p=>[clamp(p[0],-halfX,halfX),clamp(p[1],-halfZ,halfZ)]);
 return points.length>1?{id,points,width:clamp(Number.isFinite(mark.width)?mark.width:.02,.001,.08),color:color(mark.color),...metadata}:null;
}

export function translatedFieldMark(mark,dx,dz,field,objects=[]){
 if(mark.surface?.kind==='object'&&Array.isArray(mark.points)){const object=objects.find(o=>o.id===mark.surface.objectId);if(object)mark={...mark,points:inkWorldPointsV19(mark,objects),surface:objectInkSurfaceV19(object)};}
 const unrebased=mark.surface?.kind==='object'&&!objects.some(o=>o.id===mark.surface.objectId);
 const halfX=unrebased?12:(Number(field.width)||5)/2,halfZ=unrebased?12:(Number(field.depth)||5)/2;
 const points=mark.text!==undefined?[[mark.x,mark.z]]:mark.points;
 if(!points?.length)return {...mark};
 dx=clamp(dx,-halfX-Math.min(...points.map(p=>p[0])),halfX-Math.max(...points.map(p=>p[0])));
 dz=clamp(dz,-halfZ-Math.min(...points.map(p=>p[1])),halfZ-Math.max(...points.map(p=>p[1])));
 return mark.text!==undefined?{...mark,x:mark.x+dx,z:mark.z+dz}:{...mark,points:points.map(p=>[p[0]+dx,p[1]+dz])};
}

/** Accept only a bounded, portable attachment; never preserve arbitrary data. */
export function normalizeMarkSurfaceV19(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Некорректная привязка разметки');
 if(raw.kind==='ground')return {kind:'ground'};
 if(raw.kind!=='object'||typeof raw.objectId!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(raw.objectId))throw Error('Некорректный предмет привязки разметки');
 const out={kind:'object',objectId:raw.objectId};
 if(raw.anchor!==undefined){
  const a=raw.anchor;
  if(!a||typeof a!=='object'||Array.isArray(a)||!['x','z','rotation'].every(key=>Number.isFinite(a[key]))||Math.abs(a.x)>12||Math.abs(a.z)>12||Math.abs(a.rotation)>Math.PI*8)throw Error('Некорректное исходное положение разметки');
  out.anchor={x:a.x,z:a.z,rotation:a.rotation};
 }
 return out;
}
