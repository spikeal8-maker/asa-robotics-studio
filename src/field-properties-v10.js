import {fieldObjectDimensions,getTerrainPolyhedron,isTerrainType} from './field-geometry-v8.js';

const number=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const solidPrimitives=new Set(['wall','block','ramp','platform','hill','arch']);
const flatTypes=o=>o.type==='zone'||o.type?.startsWith('track-');
export const FIELD_EDIT_LIMIT=5;
export const FIELD_MASS_LIMIT=250000;
export const FIELD_EDIT_STEP=.01;
export const fieldDimensionLimit=(o,key)=>key==='height'?3:FIELD_EDIT_LIMIT;
/** Representative teaching densities, not a material certificate or a measured
 * print weight. PLA prints assume a 2 mm shell and the selected core infill. */
export const FIELD_MATERIAL_PROFILES=Object.freeze({
 foam:{label:'Вспененный полимер',density:35,color:'#abd8cf',roughness:.96,metalness:0,texture:'foam',friction:.72,restitution:.12,rollingResistance:.02},
 wood:{label:'Дерево',density:600,color:'#c9a474',roughness:.82,metalness:0,texture:'wood',friction:.48,restitution:.12,rollingResistance:.006},
 plastic:{label:'Пластик / PLA',density:1240,color:'#8eabc9',roughness:.58,metalness:0,texture:'plastic',friction:.3,restitution:.5,rollingResistance:.0025},
 pvc:{label:'ПВХ',density:1400,color:'#f4f4ee',roughness:.48,metalness:0,texture:'plastic',friction:.4,restitution:.12,rollingResistance:.005,construction:'shell'},
 rubber:{label:'Резина',density:1100,color:'#63717d',roughness:.91,metalness:0,texture:'rubber',friction:.85,restitution:.72,rollingResistance:.012},
 felt:{label:'Войлок',density:220,color:'#91a56c',roughness:1,metalness:0,texture:'felt',friction:.65,restitution:.67,rollingResistance:.018},
 aluminium:{label:'Алюминий',density:2700,color:'#b8c7d3',roughness:.34,metalness:.72,texture:'aluminium',friction:.28,restitution:.12,rollingResistance:.002},
 paper:{label:'Картон',density:700,color:'#d6c3a0',roughness:.96,metalness:0,texture:'paper',friction:.55,restitution:.04,rollingResistance:.008,construction:'shell'},
 clay:{label:'Керамический кирпич',density:1800,color:'#b56f54',roughness:.93,metalness:0,texture:'clay',friction:.6,restitution:.04,rollingResistance:.01},
 ceramic:{label:'Керамика',density:2300,color:'#d9d9ce',roughness:.28,metalness:.03,texture:'ceramic',friction:.4,restitution:.08,rollingResistance:.003}
});

export function fieldQuaternion(o={}){
 if(Array.isArray(o.quaternion)&&o.quaternion.length===4&&o.quaternion.every(Number.isFinite)){
  const l=Math.hypot(...o.quaternion);if(l>1e-9)return o.quaternion.map(v=>v/l);
 }
 const a=number(o.rotation)/2;return [0,Math.sin(a),0,Math.cos(a)];
}
export function rotateFieldVector(p,q){
 const [x,y,z]=p,[qx,qy,qz,qw]=q;
 const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
 return [x+qw*tx+qy*tz-qz*ty,y+qw*ty+qz*tx-qx*tz,z+qw*tz+qx*ty-qy*tx];
}
function multiply(a,b){const [x,y,z,w]=a,[u,v,t,s]=b;return [w*u+x*s+y*t-z*v,w*v-x*t+y*s+z*u,w*t+x*v-y*u+z*s,w*s-x*u-y*v-z*t];}
export function getFieldObjectExtents(o={}){
 const d=fieldObjectDimensions(o),q=fieldQuaternion(o),out={x:0,y:0,z:0};
 if(o.type==='ball')return {x:d.radius,y:d.radius,z:d.radius,width:d.width,height:d.height,depth:d.depth,halfHeight:d.height/2,quaternion:q};
 for(const x of [-d.width/2,d.width/2])for(const y of [-d.height/2,d.height/2])for(const z of [-d.depth/2,d.depth/2]){
  const p=rotateFieldVector([x,y,z],q);for(let i=0;i<3;i++)out[['x','y','z'][i]]=Math.max(out[['x','y','z'][i]],Math.abs(p[i]));
 }
 return {...out,width:out.x*2,height:out.y*2,depth:out.z*2,halfHeight:d.height/2,quaternion:q};
}
export const isFixedFoamCubeV24=(o={})=>o.type==='block'&&/^foam-(20|30|50)$/.test(o.variantId||o.id||'');
export function canResizeFieldObject(o={}){return !isFixedFoamCubeV24(o)&&(solidPrimitives.has(o.type)||flatTypes(o));}
export function editableFieldDimensions(o={}){return !canResizeFieldObject(o)?[]:flatTypes(o)?['width','depth']:['width','depth','height'];}
export function clampFieldDimensions(o,patch={},options={}){
 const next={...patch},keys=editableFieldDimensions(o),snap=options.snap,step=Math.max(.001,number(options.step,FIELD_EDIT_STEP));
 if(isFixedFoamCubeV24(o))delete next.scale;
 for(const k of ['width','depth','height','radius'])if(k in next){
  if(!keys.includes(k)){delete next[k];continue;}
  const minimum=k==='height'?.005:.01;let v=number(next[k],number(o[k],minimum));if(snap)v=Math.round(v/step)*step;next[k]=clamp(v,minimum,fieldDimensionLimit(o,k));
 }
 return next;
}

/** A low demitasse coffee cup, upside down. Its handle is an open curved
 * ribbon joined to the shell at both ends, not a circular ring floating nearby.
 * Geometry, support queries and Cannon share this profile. */
export function fieldObjectShape(o={}){
 const d=fieldObjectDimensions(o);
 if(o.type!=='cup')return {kind:o.type,dimensions:d};
 const sx=d.width/.102,sy=d.height/.055,sz=d.depth/.072;
 const cup={centerX:-.015,outerRadius:.036,topRadius:.026,innerRadius:.032,innerTopRadius:.022,
  bodyHeight:.052,roofThickness:.005,footOuterRadius:.025,footInnerRadius:.021,footHeight:.003,
  handleTube:.004,handlePoints:[[.010,.043,0],[.027,.045,0],[.041,.041,0],[.047,.032,0],[.043,.021,0],[.032,.013,0],[.018,.012,0]],segments:24,scale:[sx,sy,sz]};
 return {kind:'cup',dimensions:d,cup};
}
/** Piecewise Catmull-Rom samples are shared with the visible Three curve. */
export function cupHandlePoints(c,count=24){
 const p=c.handlePoints,out=[];
 for(let i=0;i<=count;i++){
  const at=i/count*(p.length-1),segment=Math.min(p.length-2,Math.floor(at)),t=at-segment,a=p[Math.max(0,segment-1)],b=p[segment],d=p[Math.min(p.length-1,segment+2)],e=p[segment+1];
  out.push(b.map((v,axis)=>.5*((2*v)+(-a[axis]+e[axis])*t+(2*a[axis]-5*v+4*e[axis]-d[axis])*t*t+(-a[axis]+3*v-3*e[axis]+d[axis])*t*t*t)));
 }
 return out;
}
export function cupCollisionParts(o={}){
 const {cup:c}=fieldObjectShape({...o,type:'cup'}),[sx,sy,sz]=c.scale,parts=[];
 const ring=(ro0,ri0,ro1,ri1,y0,y1)=>{
  for(let i=0;i<c.segments;i++){
   const a=i/c.segments*Math.PI*2,b=(i+1)/c.segments*Math.PI*2;
   const vertices=[[ro0,a,y0],[ro0,b,y0],[ri0,b,y0],[ri0,a,y0],[ro1,a,y1],[ro1,b,y1],[ri1,b,y1],[ri1,a,y1]].map(([r,t,y])=>[(c.centerX+r*Math.cos(t))*sx,y*sy,r*Math.sin(t)*sz]);
   parts.push({kind:'convex',vertices,faces:[[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]]});
  }
 };
 ring(c.outerRadius,c.innerRadius,c.topRadius,c.innerTopRadius,0,c.bodyHeight-c.roofThickness);
 parts.push({kind:'cylinder',radius:c.topRadius,height:c.roofThickness,segments:c.segments,position:[c.centerX*sx,(c.bodyHeight-c.roofThickness/2)*sy,0],scale:[sx,sy,sz]});
 ring(c.footOuterRadius,c.footInnerRadius,c.footOuterRadius,c.footInnerRadius,c.bodyHeight,c.bodyHeight+c.footHeight);
 for(const p of cupHandlePoints(c,20))parts.push({kind:'sphere',radius:c.handleTube,position:[p[0]*sx,p[1]*sy,p[2]*sz],scale:[sx,sy,sz]});
 return parts;
}
function rayBox(origin,direction,half,center=[0,0,0],interval=false){
 let lo=-Infinity,hi=Infinity;for(let i=0;i<3;i++){const p=origin[i]-center[i],v=direction[i];if(Math.abs(v)<1e-12){if(Math.abs(p)>half[i]+1e-8)return null;continue;}let a=(-half[i]-p)/v,b=(half[i]-p)/v;if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi+1e-8)return null;}return interval?[lo,hi]:hi;
}
function rayConvex(origin,direction,vertices,faces,interval=false){
 let lo=-Infinity,hi=Infinity;for(const face of faces){const [a,b,c]=face.slice(0,3).map(i=>vertices[i]),u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],den=normal.reduce((s,n,i)=>s+n*direction[i],0),distance=normal.reduce((s,n,i)=>s+n*(a[i]-origin[i]),0);
  if(Math.abs(den)<1e-14){if(distance<-1e-11)return null;continue;}const t=distance/den;if(den<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi+1e-8)return null;
 }return interval?[lo,hi]:hi;
}
function rayCylinder(origin,direction,radius,height,center,interval=false){
 const p=origin.map((v,i)=>v-center[i]),a=direction[0]**2+direction[2]**2,b=2*(p[0]*direction[0]+p[2]*direction[2]),c=p[0]**2+p[2]**2-radius**2;let lo=-Infinity,hi=Infinity;
 if(a<1e-14){if(c>1e-10)return null;}else{const disc=b*b-4*a*c;if(disc<0)return null;lo=(-b-Math.sqrt(disc))/(2*a);hi=(-b+Math.sqrt(disc))/(2*a);}
 if(Math.abs(direction[1])<1e-12){if(Math.abs(p[1])>height/2)return null;}else{let low=(-height/2-p[1])/direction[1],high=(height/2-p[1])/direction[1];if(low>high)[low,high]=[high,low];lo=Math.max(lo,low);hi=Math.min(hi,high);}
 return lo<=hi+1e-8?(interval?[lo,hi]:hi):null;
}
/** Exact oriented box/cylinder or compound cup top along a vertical world ray.
 * This places a book standing on its edge and a ball inside the cup's foot rim. */
export function fieldSupportSurfaceAt(o,x,z){
 if(flatTypes(o)||o.type==='ball'||isTerrainType(o.type))return null;
 const d=fieldObjectDimensions(o),q=fieldQuaternion(o),inverse=[-q[0],-q[1],-q[2],q[3]],centerY=number(o.y)+d.height/2;
 const origin=rotateFieldVector([x-number(o.x),-centerY,z-number(o.z)],inverse),direction=rotateFieldVector([0,1,0],inverse);origin[1]+=d.height/2;
 const intervals=[];
 if(o.type==='cup'){
  for(const p of cupCollisionParts(o)){
   let hit=null;
   if(p.kind==='convex')hit=rayConvex(origin,direction,p.vertices,p.faces,true);
   if(p.kind==='cylinder')hit=rayCylinder(origin,direction,p.radius*Math.max(p.scale[0],p.scale[2]),p.height*p.scale[1],p.position,true);
   if(p.kind==='sphere'){
    const delta=origin.map((v,i)=>v-p.position[i]),r=p.radius*Math.max(...p.scale),b=delta.reduce((sum,v,i)=>sum+v*direction[i],0),c=delta.reduce((sum,v)=>sum+v*v,0)-r*r,disc=b*b-c;if(disc>=0)hit=[-b-Math.sqrt(disc),-b+Math.sqrt(disc)];
   }
   if(hit&&hit.every(Number.isFinite))intervals.push(hit);
  }
 }else if(o.type==='can')intervals.push(rayCylinder(origin,direction,d.radius,d.height,[0,d.height/2,0],true));
 else if(o.type==='arch'){
  const t=Math.min(.035*d.scale,d.width*.2),parts=[...[-1,1].map(sign=>({half:[t/2,d.height*.39,d.depth/2],center:[sign*(d.width-t)/2,d.height*.39,0]})),{half:[d.width/2,d.height*.11,d.depth/2],center:[0,d.height*.89,0]}];
  for(const part of parts)intervals.push(rayBox(origin,direction,part.half,part.center,true));
 }else if(['wall','block','book','brick'].includes(o.type))intervals.push(rayBox(origin,direction,[d.width/2,d.height/2,d.depth/2],[0,d.height/2,0],true));
 // The roof's lower face is its own underside, not the bottom of the whole
 // compound object. Merge touching members at a leg, preserving a real gap
 // beneath the middle of an arch or the roof of an inverted cup.
 const spans=intervals.filter(span=>span&&span.every(Number.isFinite)).sort((a,b)=>a[0]-b[0]),merged=[];
 for(const span of spans){const last=merged.at(-1);if(last&&span[0]<=last[1]+1e-8)last[1]=Math.max(last[1],span[1]);else merged.push([...span]);}
 const highest=merged.at(-1);return highest?{bottom:highest[0],top:highest[1]}:null;
}

function outerVolume(o){const d=fieldObjectDimensions(o),v=d.width*d.depth*d.height;
 if(o.type==='ball')return 4/3*Math.PI*d.radius**3;
 if(o.type==='can')return Math.PI*d.radius*d.radius*d.height;
 if(o.type==='ramp'||o.type==='hill')return v/2;
 if(o.type==='arch'){const t=Math.min(.035*d.scale,d.width*.2);return 2*t*d.height*.78*d.depth+d.width*d.height*.22*d.depth;}
 if(o.type==='cup'){
  const {cup:c}=fieldObjectShape(o),frustum=(a,b,h)=>Math.PI*h*(a*a+a*b+b*b)/3;
  const wall=frustum(c.outerRadius,c.topRadius,c.bodyHeight-c.roofThickness)-frustum(c.innerRadius,c.innerTopRadius,c.bodyHeight-c.roofThickness);
  const handle=cupHandlePoints(c),handleLength=handle.slice(1).reduce((sum,p,i)=>sum+Math.hypot(...p.map((v,j)=>v-handle[i][j])),0);
  return (wall+Math.PI*c.topRadius**2*c.roofThickness+Math.PI*(c.footOuterRadius**2-c.footInnerRadius**2)*c.footHeight+handleLength*Math.PI*c.handleTube**2)*c.scale.reduce((a,b)=>a*b,1);
 }
 return v;
}
export function fieldShellThickness(o={}){const d=fieldObjectDimensions(o);return Math.min(clamp(number(o.shellThickness,.002),.0005,.03),Math.min(d.width,d.height,d.depth)/2);}
function printableCoreVolume(o){const d=fieldObjectDimensions(o),shell=fieldShellThickness(o);if(o.type==='cup'||o.type==='ball'||o.type==='can')return 0;
 const box=(w,h,z)=>Math.max(0,w-shell*2)*Math.max(0,h-shell*2)*Math.max(0,z-shell*2);
 if(o.type==='arch'){const t=Math.min(.035*d.scale,d.width*.2);return 2*box(t,d.height*.78,d.depth)+box(d.width,d.height*.22,d.depth);}
 if(o.type==='ramp'||o.type==='hill'){
  // Inward parallel offsets of a triangular prism give a similar inner
  // triangle. Its inradius, not a scaled bounding box, fixes wall thickness
  // along the sloping face as well as along the floor and end face.
  const perimeter=o.type==='hill'?d.depth+2*Math.hypot(d.height,d.depth/2):d.depth+d.height+Math.hypot(d.depth,d.height);
  const inradius=d.depth*d.height/perimeter,ratio=Math.max(0,1-shell/inradius);
  return Math.max(0,d.width-shell*2)*d.depth*d.height/2*ratio*ratio;
 }
 return box(d.width,d.height,d.depth);
}
export function estimateFieldMass(o={}){
 const profile=FIELD_MATERIAL_PROFILES[o.material]||FIELD_MATERIAL_PROFILES.wood;
 if(flatTypes(o))return {mass:o.type==='zone'?0:Math.max(.001,number(o.mass,.025)),volume:0,density:profile.density,estimated:true,method:o.type==='zone'?'Виртуальная зона без массы':'Разметка поля'};
 if(o.massMode==='manual'){
  const supplied=number(o.mass,.1),mass=clamp(supplied,o.material==='foam'?.0001:.001,FIELD_MASS_LIMIT),bounded=mass!==supplied;
  return {mass,calculatedMass:supplied,bounded,volume:outerVolume(o),density:profile.density,estimated:false,method:'Масса задана вручную'+(bounded?'; значение ограничено допустимым диапазоном модели':'')};
 }
 let volume=outerVolume(o),method='Объём модели × справочная плотность',fill=0;
 if(o.type==='can'){
  volume=(number(o.referenceShellMass,o.volume===330?.013:.017))/2700;
  fill=o.filled?number(o.volume,330)/1000:0;method='Оценка оболочки + вода 1 г/мл';
 }else if(o.type==='ball'||o.type==='book'){
  const reference=number(o.referenceMass,o.mass),referenceMaterial=FIELD_MATERIAL_PROFILES[o.referenceMaterial||o.material]||profile;
  if(reference>0){volume=reference/referenceMaterial.density;method='Номинальная масса образца; смена материала — оценка по плотности';}
 }
 let materialVolume=volume;
 if(o.material==='plastic'&&solidPrimitives.has(o.type)){
  const core=Math.min(volume,printableCoreVolume(o)),infill=clamp(number(o.infillPercent,20),0,100)/100;
  materialVolume=volume-core+core*infill;method='PLA: оболочка '+Number((fieldShellThickness(o)*1000).toFixed(2))+' мм + заполнение '+Math.round(infill*100)+'%';
 }else if(profile.construction==='shell'&&solidPrimitives.has(o.type)){
  materialVolume=volume-Math.min(volume,printableCoreVolume(o));
  method=profile.label+': пустотелая оболочка '+Number((fieldShellThickness(o)*1000).toFixed(2))+' мм × справочная плотность';
 }
 const calculatedMass=materialVolume*profile.density+fill,mass=clamp(calculatedMass,o.material==='foam'?.0001:.001,FIELD_MASS_LIMIT),bounded=mass!==calculatedMass;
 if(bounded)method+='; расчётная масса вне допустимого диапазона, в физике используется '+mass+' кг';
 return {mass,calculatedMass,bounded,volume:materialVolume,solidVolume:volume,density:profile.density,estimated:true,method,construction:profile.construction==='shell'&&solidPrimitives.has(o.type)?'shell':o.material==='plastic'&&solidPrimitives.has(o.type)?'infill':'solid',shellThickness:fieldShellThickness(o)};
}
export function applyFieldPropertyPatch(o,patch={},options={}){
 if(o.editLocked&&options.replaceVariant===true&&patch.variantId&&patch.variantId!==o.variantId)return {...o};
 const transformKeys=['x','y','z','rotation','quaternion','physicsPosition','width','depth','height','radius','scale','variantId','type'];
 let clean={...patch};if(o.editLocked&&!options.force)for(const k of transformKeys)delete clean[k];
 const replacing=options.replaceVariant===true&&!o.editLocked&&typeof clean.variantId==='string'&&clean.variantId!==o.variantId;
 if(!replacing)clean=clampFieldDimensions(o,clean,options);else if(canResizeFieldObject(clean))clean=clampFieldDimensions(clean,clean,options);const next={...o,...clean};
 next.editLocked=!!next.editLocked;next.infillPercent=clamp(number(next.infillPercent,20),0,100);
 next.shellThickness=fieldShellThickness(next);
 if(['ball','can'].includes(next.type))next.locked=false;
 if(clean.material&&clean.material!==o.material&&FIELD_MATERIAL_PROFILES[clean.material]){if(!Object.hasOwn(clean,'color'))next.color=FIELD_MATERIAL_PROFILES[clean.material].color;next.massMode='auto';}
 if(clean.mass!==undefined&&clean.massMode!=='auto')next.massMode='manual';
 if(next.massMode!=='manual')next.mass=estimateFieldMass(next).mass;
 const poseChanged=['width','depth','height','radius','quaternion','rotation'].some(k=>k in clean);
 if(poseChanged&&!flatTypes(next)){
  const before=getFieldObjectExtents(o),bottom=number(o.y)+before.halfHeight-before.y;
  if('rotation' in clean&&!('quaternion'in clean)){const a=number(clean.rotation)/2;next.quaternion=[0,Math.sin(a),0,Math.cos(a)];}
  const after=getFieldObjectExtents(next),centerY=bottom+after.y;
  next.quaternion=after.quaternion;next.y=centerY-after.halfHeight;next.physicsPosition=[number(next.x),centerY,number(next.z)];
 }
 if(next.physicsPosition&&(clean.x!==undefined||clean.y!==undefined||clean.z!==undefined))next.physicsPosition=[number(next.x),number(next.y)+fieldObjectDimensions(next).height/2,number(next.z)];
 next.vx=next.vy=next.vz=0;return next;
}
export function rotateFieldObject(o,axis='y',degrees=90){
 if(o.editLocked)return {...o};if(!['x','y','z'].includes(axis))throw new Error('Неизвестная ось поворота');
 if(flatTypes(o)&&axis!=='y')return {...o};
 const angle=number(degrees,90)*Math.PI/180,a=angle/2,q=[0,0,0,Math.cos(a)];q[['x','y','z'].indexOf(axis)]=Math.sin(a);
 if(flatTypes(o))return applyFieldPropertyPatch(o,{rotation:number(o.rotation)+angle});
 return applyFieldPropertyPatch(o,{quaternion:multiply(q,fieldQuaternion(o))});
}
export function rotateFieldObjectQuarter(o,axis='y',turns=1){return rotateFieldObject(o,axis,Math.round(number(turns,1))*90);}
export function fieldObjectDescription(o={}){
 const mass=estimateFieldMass(o),movable=['ball','can'].includes(o.type)||o.locked===false;
 const behavior=o.type==='zone'?'Регистрирует проезд, направление и порядок даже при скрытой рамке. Оптическая обводка включается отдельно и меняет показания датчиков.':o.type?.startsWith('track-')?'Меняет отражение под датчиками линии. Физического препятствия нет.':movable?'Робот может толкать предмет; движок рассчитывает падение, вращение и контакты.':'Предмет закреплён в физическом опыте и служит препятствием или опорой.';
 const notes=[o.editLocked?'Замок редактирования закрыт: положение и размеры защищены от случайного изменения.':'Замок редактирования защищает положение; он не меняет физическую подвижность.',
  'Дальномер учитывает высоту и положение предмета. Низкий предмет может оказаться ниже сектора обзора.',
  'Трение, отскок и сопротивление качению — учебные параметры поверхности; реальные значения зависят от покрытия и деформации.'];
 if(o.type==='ball')notes.push('Сопротивление качению действует при контакте с опорой. Войлочный мяч теряет скорость быстрее гладкого пластикового; большая масса сама по себе не означает худшее качение.');
 if(o.type==='cup')notes.push('Низкая кофейная чашка стоит вверх дном. Кольцевая ножка образует гнездо для мяча диаметром 42 мм, глубиной 3 мм; габаритная высота чашки 55 мм.');
 if(o.type==='arch')notes.push('Внутренняя высота проезда — 78% общей высоты; между стойками остаётся ширина за вычетом двух опор.');
 if(o.material==='plastic'&&solidPrimitives.has(o.type))notes.push('Оценка печати использует оболочку '+Number((fieldShellThickness(o)*1000).toFixed(2))+' мм и выбранное заполнение; массу реального изделия нужно проверить в слайсере.');
 if(FIELD_MATERIAL_PROFILES[o.material]?.construction==='shell'&&solidPrimitives.has(o.type))notes.push('Масса рассчитана по объёму замкнутых стенок. Полость не заполнена материалом; толщина стенки задаётся отдельно. Плотность и оптика — учебные оценки, а не паспорт изделия.');
 if(o.note)notes.push(o.note);
 return {summary:o.label||'Предмет поля',behavior,measurement:mass.method+'; '+Math.round(mass.mass*1000)+' г',notes};
}
