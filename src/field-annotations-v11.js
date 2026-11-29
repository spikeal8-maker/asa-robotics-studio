/** Floor markings use metres. They are visual/reflectance markings, never bodies. */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number(n)||0));
const color=v=>/^#[0-9a-f]{6}$/i.test(v||'')?v:'#252d3d';

export function normalizeFieldMark(mark,id,field){
 if(!mark||typeof mark!=='object')return null;
 const halfX=(Number(field?.width)||5)/2,halfZ=(Number(field?.depth)||5)/2;
 if(typeof mark.text==='string'){
  const text=mark.text.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,80);
  if(!text)return null;
  return {id,text,x:clamp(mark.x,-halfX,halfX),z:clamp(mark.z,-halfZ,halfZ),fontSize:clamp(mark.fontSize||.08,.02,.3),color:color(mark.color),rotation:clamp(mark.rotation,-Math.PI*8,Math.PI*8)};
 }
 const points=(Array.isArray(mark.points)?mark.points:[]).slice(0,1500).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)).map(p=>[clamp(p[0],-halfX,halfX),clamp(p[1],-halfZ,halfZ)]);
 return points.length>1?{id,points,width:clamp(mark.width||.02,.005,.08),color:color(mark.color)}:null;
}

export function translatedFieldMark(mark,dx,dz,field){
 const halfX=(Number(field.width)||5)/2,halfZ=(Number(field.depth)||5)/2;
 const points=mark.text!==undefined?[[mark.x,mark.z]]:mark.points;
 if(!points?.length)return {...mark};
 dx=clamp(dx,-halfX-Math.min(...points.map(p=>p[0])),halfX-Math.max(...points.map(p=>p[0])));
 dz=clamp(dz,-halfZ-Math.min(...points.map(p=>p[1])),halfZ-Math.max(...points.map(p=>p[1])));
 return mark.text!==undefined?{...mark,x:mark.x+dx,z:mark.z+dz}:{...mark,points:points.map(p=>[p[0]+dx,p[1]+dz])};
}
