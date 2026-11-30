import {MANIPULATOR_TOOLS,MANIPULATOR_LIMITS,createManipulatorConfig,getManipulatorPose,getManipulatorDimensionsV21} from './manipulator-v15.js';

/** Shared authored training task. Coordinates and inverse solutions use the
 * same link lengths and tool mounting frames as the actual mechanism. */
const rows={
 parallel:[{size:.02,radius:.2501963852697959,sourceYaw:-30,targetYaw:60},{size:.05,radius:.2275821402661614,sourceYaw:30,targetYaw:-60}],
 articulated:[{size:.02,radius:.20806794859867366,sourceYaw:-30,targetYaw:60},{size:.05,radius:.24595060911191302,sourceYaw:30,targetYaw:-60}],
};
export function solveManipulatorTopPoseV19(input,{x,z,height,tool='suction',wrist=0}={}){
 const config=createManipulatorConfig(input),kind=config?.kind;
 if(!config||![x,z,height,wrist].every(Number.isFinite)||height<0)return null;
 const definition=MANIPULATOR_TOOLS.find(item=>item.id===tool);if(!definition)return null;
 const {upperLength:upper,foreLength:fore,shoulderHeight,wristExtension}=getManipulatorDimensionsV21(config);
 const radius=Math.hypot(x,z),vertical=height+definition.length+wristExtension-shoulderHeight;
 const cosine=(radius*radius+vertical*vertical-upper*upper-fore*fore)/(2*upper*fore);if(cosine< -1-1e-9||cosine>1+1e-9||radius<1e-6)return null;
 const elbow=Math.acos(Math.max(-1,Math.min(1,cosine))),shoulder=Math.atan2(radius,vertical)-Math.atan2(fore*Math.sin(elbow),upper+fore*Math.cos(elbow)),foreAngle=shoulder+elbow,deg=180/Math.PI;
 const angles=[Math.atan2(-x,-z)*deg,shoulder*deg,(kind==='parallel'?foreAngle-Math.PI/2:elbow)*deg,kind==='parallel'?wrist:(foreAngle-Math.PI/2)*deg];if(kind==='articulated')angles.push(wrist);
 if(angles.some((angle,index)=>angle<MANIPULATOR_LIMITS[index][0]-1e-7||angle>MANIPULATOR_LIMITS[index][1]+1e-7))return null;
 const bounded=angles.map((angle,index)=>Math.max(MANIPULATOR_LIMITS[index][0],Math.min(MANIPULATOR_LIMITS[index][1],angle)));
 const pose=getManipulatorPose({manipulator:{...config,angles:bounded,targets:bounded,tool}});
 if(Math.hypot(pose.tcp.x-x,pose.tcp.y-height,pose.tcp.z-z)>1e-7)return null;
 return bounded;
}
const point=(yaw,radius)=>({x:-Math.sin(yaw*Math.PI/180)*radius,z:-Math.cos(yaw*Math.PI/180)*radius});
function inverse(radius,height,kind,yaw,tool='suction',wrist=0){const angles=solveManipulatorTopPoseV19(kind,{...point(yaw,radius),height,tool,wrist});if(!angles)throw Error('Учебная точка вне досягаемости манипулятора');return angles;}
export function foamTaskLayoutV17(input='parallel'){
 const config=createManipulatorConfig(input)||createManipulatorConfig('parallel'),kind=config.kind;
 return rows[kind].map((item,index)=>{
  item={...item,radius:config.profile==='long-reach'?[.290,.320][index]:item.radius};
  return {...item,id:'foam-'+Math.round(item.size*1000),mass:35*item.size**3,source:point(item.sourceYaw,item.radius),target:point(item.targetYaw,item.radius),
   pickup:inverse(item.radius,item.size,config,item.sourceYaw),approach:inverse(item.radius,item.size+.065,config,item.sourceYaw),
   release:inverse(item.radius,item.size,config,item.targetYaw),aboveTarget:inverse(item.radius,item.size+.065,config,item.targetYaw)};
 });
}

export const MANIPULATOR_TASKS_V19=Object.freeze([
 {id:'transfer',title:'Перенос двух кубиков',tool:'suction',instruction:'Поднимите оба кубика присоской и отпустите каждый внутри своего круга. Засчитывается захват, перенос и устойчивая укладка.'},
 {id:'sort',title:'Сортировка по размеру',tool:'suction',instruction:'Разложите три цветных кубика в круги подходящего размера. Во время переноса поверните кисть; предмет должен быть отпущен и устойчиво стоять на поле.'},
 {id:'draw',title:'Рисование контура',tool:'pen',instruction:'Обведите серый контур ручкой. Сначала подведите кончик к полю, включите рисование, затем поднимите ручку. След появляется только при реальном касании.'},
]);

export function manipulatorTaskLayoutV19(input='parallel',task='transfer'){
 const config=createManipulatorConfig(input),kind=config?.kind;
 if(!config)throw Error('Неизвестный манипулятор');
 const definition=MANIPULATOR_TASKS_V19.find(item=>item.id===task);if(!definition)throw Error('Неизвестное задание манипулятора');
 const result={kind,profile:config.profile,config:{kind,profile:config.profile},task,title:definition.title,instruction:definition.instruction,tool:definition.tool,startAngles:config.angles,speed:60,items:[],drawing:null};
 if(task==='transfer')result.items=foamTaskLayoutV17(config).map((item,index)=>({...item,cubeId:'arm-cube-'+index,goalId:'arm-place-'+index,goalDiameter:index?.08:.05,color:index?'#d8a344':'#6485d9',label:'Кубик '+Math.round(item.size*100)+' см'}));
 if(task==='sort'){
  const placements=[{size:.04,sourceYaw:-65,targetYaw:35,color:'#6485d9'},{size:.02,sourceYaw:-45,targetYaw:70,color:'#d8a344'},{size:.03,sourceYaw:-25,targetYaw:52,color:'#55a58b'}];
  result.items=placements.map((item,index)=>{const radius=config.profile==='long-reach'?.315:.235,lift=.06,wrist=[35,-30,45][index];return{...item,id:'foam-20',cubeId:'arm-cube-'+index,goalId:'arm-place-'+index,radius,mass:35*item.size**3,goalDiameter:Math.max(.05,item.size*1.9),label:'Кубик '+Math.round(item.size*100)+' см',source:point(item.sourceYaw,radius),target:point(item.targetYaw,radius),pickup:inverse(radius,item.size,config,item.sourceYaw),approach:inverse(radius,item.size+lift,config,item.sourceYaw),release:inverse(radius,item.size,config,item.targetYaw,'suction',wrist),aboveTarget:inverse(radius,item.size+lift,config,item.targetYaw,'suction',wrist)};});
 }
 if(task==='draw'){
  const height=.001,scale=config.profile==='long-reach'?1.30:1,vertices=[{x:-.04,z:-.218},{x:.04,z:-.218},{x:.04,z:-.245},{x:0,z:-.263},{x:-.04,z:-.245},{x:-.04,z:-.218}].map(p=>({x:p.x*scale,z:p.z*scale})),points=[vertices[0]];
  // Keep contour samples at most 15 mm apart. Physics interpolates between
  // these poses; the program below omits only unchanged joint targets, so the
  // long arm retains the same contour and fits the shared editor node budget.
  for(let index=1;index<vertices.length;index++){const a=vertices[index-1],b=vertices[index],steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.015);for(let step=1;step<=steps;step++)points.push({x:a.x+(b.x-a.x)*step/steps,z:a.z+(b.z-a.z)*step/steps});}
  const poses=points.map(position=>solveManipulatorTopPoseV19(config,{...position,height,tool:'pen'})),approach=solveManipulatorTopPoseV19(config,{...points[0],height:.055,tool:'pen'});
  if(!approach||poses.some(pose=>!pose))throw Error('Контур выходит за рабочую область манипулятора');
  result.drawing={height,vertices,points,poses,approach};
 }
 return result;
}

/** Ordinary, inspectable program blocks. Contact physics remains authoritative:
 * no block changes an object position or declares the task finished. */
export function manipulatorTaskProgramV19(input='parallel',task='transfer'){
 const layout=manipulatorTaskLayoutV19(input,task),kind=layout.kind+(layout.profile==='long-reach'?'-long':'');let sequence=0;
 const value=number=>({type:'asa_number',fields:{VALUE:number}}),node=(type,inputs={},fields={})=>({id:'arm-'+kind+'-'+task+'-'+(++sequence),type,inputs,fields,body:[],elseBody:[]});
 const wait=seconds=>node('asa_wait',{TIME:value(seconds)},{UNIT:'SECONDS'}),active=on=>node('asa_robot_tool_active',{},{ACTIVE:on?'ON':'OFF'});
 let previousAngles=null;
 const move=(angles,seconds=2.5)=>{
  const next=angles.map(angle=>Math.round(angle*1e6)/1e6),commands=[];
  // The first pose initializes every joint. Subsequent poses keep already
  // commanded targets, including neutral roll, while retaining every wait.
  next.forEach((angle,index)=>{if(!previousAngles||angle!==previousAngles[index])commands.push(node('asa_robot_joint_set',{ANGLE:value(angle)},{JOINT:String(index+1)}));});
  previousAngles=next;commands.push(wait(seconds));return commands;
 };
 const setup=[node('asa_comment',{},{TEXT:layout.instruction}),node('asa_robot_tool',{},{TOOL:layout.tool}),active(false)];
 for(const item of layout.items)setup.push(...move(item.approach),...move(item.pickup,1.5),active(true),wait(.35),...move(item.approach,1.5),...move(item.aboveTarget),...move(item.release,1.5),active(false),wait(.4),...move(item.aboveTarget,1.5));
 if(layout.drawing){const drawing=layout.drawing;setup.push(...move(drawing.approach),...move(drawing.poses[0],1.5),active(true),wait(.15));for(const pose of drawing.poses.slice(1))setup.push(...move(pose,.25));setup.push(active(false),wait(.1),...move(drawing.approach,1.5));}
 return{version:1,setup,loop:[]};
}
