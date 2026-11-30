import {fieldSurfaceAtV19,objectInkSurfaceV19} from './field-surfaces-v19.js';
import {templateProgramV17} from './program-runtime-v14.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const mix=(a,b,t)=>a+(b-a)*t;
const waypoints=[[-4,2.5],[-4,-2.5],[0,-2.5],[0,2.5],[4,2.5],[4,-2.5]];

/** A closed figure eight has one crossing in plan, on two different floors.
 * There are no hidden waypoints consumed by the robot: the geometry below
 * authors physical modules and paint only. Wheel commands come from blocks. */
function roundedRoute(){
  const corners=waypoints.map((point,index)=>{
    const previous=waypoints[(index+waypoints.length-1)%waypoints.length],next=waypoints[(index+1)%waypoints.length];
    const before=Math.hypot(point[0]-previous[0],point[1]-previous[1]),after=Math.hypot(next[0]-point[0],next[1]-point[1]);
    const incoming=point.map((v,i)=>(v-previous[i])/before),outgoing=next.map((v,i)=>(v-point[i])/after),turn=Math.acos(clamp(incoming[0]*outgoing[0]+incoming[1]*outgoing[1],-1,1));
    const radius=.5,distance=Math.min(radius*Math.tan(turn/2),before*.4,after*.4),actualRadius=distance/Math.tan(turn/2),sign=Math.sign(incoming[0]*outgoing[1]-incoming[1]*outgoing[0]);
    const entry=point.map((v,i)=>v-incoming[i]*distance),exit=point.map((v,i)=>v+outgoing[i]*distance),center=[entry[0]-incoming[1]*actualRadius*sign,entry[1]+incoming[0]*actualRadius*sign];
    const start=Math.atan2(entry[1]-center[1],entry[0]-center[0]),count=Math.max(8,Math.ceil(actualRadius*turn/.02));
    const arc=Array.from({length:count+1},(_,i)=>{const angle=start+sign*turn*i/count;return[center[0]+Math.cos(angle)*actualRadius,center[1]+Math.sin(angle)*actualRadius];});
    return {entry,exit,arc};
  });
  const parts=[];
  for(let index=0;index<corners.length;index++){
    parts.push({kind:'corner',index,points:corners[index].arc});
    const a=corners[index].exit,b=corners[(index+1)%corners.length].entry,length=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.ceil(length/.02),ts=Array.from({length:count+1},(_,i)=>i/count);
    // Exact ramp ends prevent gaps between adjacent surface-bound strokes.
    const boundaries=index===0?[1.5,-.9]:index===1?[-3.2,-.8]:index===4?[1.5,0,-.05,-1.55]:[];
    const axis=index===1?0:1;
    for(const value of boundaries){const t=(value-a[axis])/(b[axis]-a[axis]);if(t>0&&t<1)ts.push(t);}
    parts.push({kind:'straight',index,points:[...new Set(ts)].sort((x,y)=>x-y).map(t=>[mix(a[0],b[0],t),mix(a[1],b[1],t)])});
  }
  return parts;
}
function routeHeight(part,point){
  if(part.kind==='corner')return [0,.18,.36,.36,.36,0][part.index];
  if(part.index===0)return .18*clamp((1.5-point[1])/2.4,0,1);
  if(part.index===1)return .18+.18*clamp((point[0]+3.2)/2.4,0,1);
  if(part.index===4){const z=point[1];return z>=0?.18+.18*clamp(z/1.5,0,1):z>=-.05?.18:.18*clamp((z+1.55)/1.5,0,1);}
  return part.index===5?0:.36;
}

export function createMultilevelFieldV19(makeObject,{seed=1}={}){
  const objects=[],lines=[],add=(variant,id,x,z,extra={})=>{const object=makeObject(variant,id,{x,z,locked:true,material:'pvc',color:'#f4f4ee',shellThickness:.003,...extra});objects.push(object);return object;};
  const deck=(id,x,z,width,depth,top)=>add('platform-30',id,x,z,{width,depth,height:.036,y:top-.036,label:'Ярус '+Math.round(top*100)+' см'});
  add('ramp-30','level-climb-1',-4,.3,{width:.8,depth:2.4,height:.18,label:'Подъём на первый ярус'});
  deck('level-left',-4,-1.45,.8,1.1,.18);
  deck('level-corner-nw',-3.75,-2.25,1,1,.18);
  deck('level-entry-2',-3.35,-2.5,.3,.8,.18);
  add('ramp-30','level-climb-2',-2,-2.5,{width:.8,depth:2.4,height:.18,y:.18,rotation:-Math.PI/2,label:'Подъём на второй ярус'});
  deck('level-exit-2',-.65,-2.5,.3,.8,.36);
  deck('level-corner-ne',-.25,-2.25,1,1,.36);
  deck('level-bridge',0,0,.8,4,.36);
  const passageYaw=Math.atan2(8,-5);
  add('arch-garage','level-underpass',0,0,{width:1.2,depth:.65,height:.324,rotation:passageYaw,label:'Арка под верхней дорогой'});
  for(const z of [-1.45,1.45])for(const x of [-.34,.34])add('platform-30',`level-pier-${x}-${z}`,x,z,{width:.12,depth:.18,height:.324,label:'Опора моста'});
  deck('level-corner-se',.25,2.25,1,1,.36);
  deck('level-south',2,2.5,3,.8,.36);
  deck('level-corner-sw',3.75,2.25,1,1,.36);
  deck('level-descent-entry',4,1.75,.8,.5,.36);
  add('ramp-30','level-descent-2',4,.75,{width:.8,depth:1.5,height:.18,y:.18,rotation:Math.PI,label:'Спуск со второго яруса'});
  deck('level-descent-middle',4,-.025,.8,.05,.18);
  add('ramp-30','level-descent-1',4,-.8,{width:.8,depth:1.5,height:.18,rotation:Math.PI,label:'Спуск на поле'});

  const floorBinding={kind:'ground'},supports=objects.filter(o=>o.type!=='arch');
  const bindingAt=(part,point)=>{
    const height=routeHeight(part,point);if(height<1e-8)return floorBinding;
    // Prefer inclined modules at shared seams. Horizontal overlapping joints
    // at the same height remain optically identical in the solid ray query.
    const candidates=supports.filter(o=>Math.abs((fieldSurfaceAtV19(o,point[0],point[1])?.top??-1)-height)<1e-6).sort((a,b)=>(a.type==='ramp'?-1:0)-(b.type==='ramp'?-1:0));
    if(!candidates.length)throw new Error('Нет опоры под маршрутом: '+point.join(',')+'; '+height);
    return objectInkSurfaceV19(candidates[0]);
  };
  let serial=0;
  for(const part of roundedRoute()){
    let current=null;
    for(let i=1;i<part.points.length;i++){
      const a=part.points[i-1],b=part.points[i],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],surface=bindingAt(part,mid),key=surface.objectId||'ground';
      if(!current||current.key!==key){current={key,id:'multilevel-line-'+(++serial),points:[a],surface,width:.024,color:'#20252b'};lines.push(current);}
      current.points.push(b);
    }
  }
  for(const line of lines)delete line.key;
  const zone=(kind,id,x,z,y=0,sequence=1)=>{
    const object=makeObject('zone-'+kind,id,{x,z,y,width:.3,depth:.3,sequence,inkEnabled:false,locked:true});objects.push(object);return object;
  };
  zone('start','multilevel-start',-2.8,1.75);
  zone('checkpoint','multilevel-check-1',-4,-1.25,.18,1);
  zone('checkpoint','multilevel-check-2',0,-1.3,.36,2);
  zone('checkpoint','multilevel-check-3',0,.8,.36,3);
  zone('checkpoint','multilevel-check-4',2.5,2.5,.36,4);
  zone('checkpoint','multilevel-check-5',4,-1.7,0,5);
  zone('checkpoint','multilevel-check-6',0,0,0,6);
  zone('finish','multilevel-finish',-2.3,1.4375);
  return {
    field:{width:10,depth:8,shape:'rectangle',border:true,color:'#f1f0e9',preset:'multilevel',seed,presetSeed:seed,gridStep:.3,tileSize:.3,robotEditLocked:true,start:{x:-2.8,z:1.75,y:0,yaw:passageYaw},checkpointOrder:true,stopAtFinish:true,courseNote:'Три уровня: поле, 18 и 36 см. Линия замкнута; на пересечении нижняя дорога проходит под мостом. Следование выполняет программа по настоящим показаниям датчиков. Рампы и мост можно изменять, а линии — наносить на их верхние поверхности.'},
    objects,lines,program:{pattern:'line',speed:50,avoid:false,workspace:templateProgramV17('line','simple',{speed:50})}
  };
}
