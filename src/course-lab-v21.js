import {objectInkSurfaceV19} from './field-surfaces-v19.js';

// The visible lesson uses each drive's ordinary motor-power setting. N20 needs
// more commanded power than TT on this incline; no controller reads the route.
export function labProgramSettingsV21(robot={}){
  return {pattern:'line',exampleId:'line-stop',speed:robot.parts?.chassis==='chassis-round-160'?45:30,avoid:false};
}

/** Authored training course. The stripe is ordinary optical ink; no runtime
 * controller can infer a stop command from a zone or from this description. */
export function createLabCourseV21(makeObject,{seed=1}={}){
  const normalizedSeed=(Number(seed)>>>0)||1,mirror=normalizedSeed%2?1:-1,x=value=>value*mirror;
  let randomState=normalizedSeed;
  const random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
  const objects=[],lines=[],add=(variant,id,px,pz,extra={})=>{const object=makeObject(variant,id,{x:x(px),z:pz,...extra});objects.push(object);return object;};
  const zone=(kind,id,px,pz,extra={})=>add('zone-'+kind,id,px,pz,{width:.3,depth:.3,inkEnabled:false,...extra});
  const up=add('ramp-30','lab-ramp-up',.78,.30,{locked:true});
  const top=add('platform-30','lab-platform',.78,0,{locked:true});
  const down=add('ramp-30','lab-ramp-down',.78,-.30,{rotation:Math.PI,locked:true});
  add('arch-garage','lab-arch',-.75,.08,{height:.26,depth:.18,locked:true});
  // Bounded stations stay outside the robot's swept corridor, including the
  // new right turn. The former finish ball is now beside the finish.
  const stations=[['ball-pool-70',-.31,.64],['can-330-empty',-.31,.36],['block-wood',-.31,.08],['wall-board',-.31,-.25],['book-pocket',-1.01,.91],['ball-tennis',1.04,-.80],['can-500-empty',.43,.15]];
  stations.forEach(([variant,px,pz],i)=>add(variant,'lab-prop-'+i,px+(random()-.5)*.025,pz+(random()-.5)*.025,{locked:variant==='wall-board'}));
  const points=[];
  for(let i=0;i<=60;i++)points.push([x(-.75),.9-1.35*i/60]);
  for(let i=1;i<=96;i++){const angle=Math.PI+Math.PI*i/96;points.push([x(-.30+.45*Math.cos(angle)),-.45+.45*Math.sin(angle)]);}
  for(let i=1;i<=45;i++)points.push([x(.15),-.45+.95*i/45]);
  for(let i=1;i<=80;i++){const angle=Math.PI-Math.PI*i/80;points.push([x(.465+.315*Math.cos(angle)),.50+.315*Math.sin(angle)]);}
  points.push([x(.78),.45]);
  lines.push({id:'lab-line',points,width:.025,color:'#252d3d',surface:{kind:'ground'}});
  for(const [object,a,b]of [[up,.45,.15],[top,.15,-.15],[down,-.15,-.45]]){
    const points=Array.from({length:31},(_,i)=>[x(.78),a+(b-a)*i/30]);
    lines.push({id:'lab-line-'+object.id,points,width:.025,color:'#252d3d',surface:objectInkSurfaceV19(object)});
  }
  lines.push({id:'lab-line-finish',points:[[x(.78),-.45],[x(.78),-.91]],width:.025,color:'#252d3d',surface:{kind:'ground'}});
  lines.push({id:'lab-stop-stripe',points:[[x(.66),-.74],[x(.90),-.74]],width:.04,color:'#252d3d',surface:{kind:'ground'},role:'stop-stripe'});
  zone('start','lab-start',-.75,.8,{direction:0});
  zone('checkpoint','lab-cp1',-.75,.40,{direction:0,sequence:1});
  zone('checkpoint','lab-cp2',-.30,-.9,{direction:-mirror*Math.PI/2,sequence:2});
  zone('checkpoint','lab-cp3',.15,.20,{direction:Math.PI,sequence:3});
  zone('checkpoint','lab-cp4',.78,0,{direction:0,sequence:4,y:.03,label:'Подиум'});
  zone('finish','lab-finish',.78,-.80,{direction:0});
  return {field:{width:2.4,depth:2.4,shape:'rectangle',border:true,color:'#f1f0e9',preset:'lab',seed:normalizedSeed,presetSeed:normalizedSeed,start:{x:x(-.75),z:.8,yaw:0},checkpointOrder:true,stopAtFinish:false,robotEditLocked:true,courseNote:'Старт → арка → разворот → поворот вправо → заезд, подиум и спуск → поперечная стоп-полоса. Финиш фиксирует время; моторы останавливает программа по двум датчикам линии.'},objects,lines,program:labProgramSettingsV21()};
}
