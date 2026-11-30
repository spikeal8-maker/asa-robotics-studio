import {manipulatorTaskLayoutV19} from './manipulator-task-v17.js';

export function robotProgramFamilyV21(robot){return robot.manipulator?robot.manipulator.profile==='long-reach'?'arm-articulated-long':'arm-'+robot.manipulator.kind:'mobile';}

export function manipulatorFieldDescriptorV21(name){
  const match=/^arm-(articulated-long|articulated|parallel)(?:-(sort|draw))?$/.exec(name||'');
  if(!match)return null;
  const profile=match[1]==='articulated-long'?'long-reach':'standard';
  return {kind:match[1]==='parallel'?'parallel':'articulated',profile,presetId:'arm-'+match[1],task:match[2]||'transfer'};
}

/** Large circular worktables keep the task itself within the arm's reach.
 * The outer ring is a real field boundary; guide marks are ordinary ink. */
export function createManipulatorFieldV21(name,makeObject){
  const descriptor=manipulatorFieldDescriptorV21(name);if(!descriptor)return null;
  const configuration={kind:descriptor.kind,profile:descriptor.profile},layout=manipulatorTaskLayoutV19(configuration,descriptor.task);
  const diameter=descriptor.profile==='long-reach'?1.4:1.2,objects=[],lines=[];
  for(const [index,item]of layout.items.entries()){
    objects.push(makeObject(item.id,item.cubeId,{x:item.source.x,z:item.source.z,width:item.size,depth:item.size,height:item.size,color:item.color,material:'foam',suctionSurface:'sealed-top',locked:false,label:item.label}));
    objects.push(makeObject('zone-checkpoint',item.goalId,{x:item.target.x,z:item.target.z,width:item.goalDiameter,depth:item.goalDiameter,sequence:index+1,label:item.label,inkEnabled:false,color:item.color}));
  }
  if(layout.drawing)lines.push({id:'arm-draw-guide',points:layout.drawing.vertices.map(point=>[point.x,point.z]),width:.003,color:'#aebbd2',surface:{kind:'ground'},role:'arm-draw-guide'});
  const ring=diameter/2-.075;
  lines.push({id:'arm-table-edge',points:Array.from({length:97},(_,i)=>[ring*Math.cos(i*Math.PI/48),ring*Math.sin(i*Math.PI/48)]),width:.004,color:'#c4cfdf',surface:{kind:'ground'},closed:true,role:'table-decoration'});
  lines.push({id:'arm-table-title',text:descriptor.task==='draw'?'МАСТЕРСКАЯ РИСУНКА':descriptor.task==='sort'?'СОРТИРОВКА':'ПЕРЕНОС ПРЕДМЕТОВ',x:0,z:diameter/2-.13,fontSize:.025,color:'#7e8da3',rotation:0,surface:{kind:'ground'}});
  return {field:{width:diameter,depth:diameter,diameter,shape:'circle',border:true,color:'#faf9f4',boundaryWidth:.014,boundaryColor:'#526b92',preset:name,start:{x:0,z:0,yaw:0},gridStep:.1,tileSize:.1,checkpointOrder:false,stopAtFinish:false,robotEditLocked:true,courseNote:layout.instruction+' Круглый стол с бортиком; рабочие предметы расположены в досягаемости инструмента.'},objects,lines,program:{pattern:'arm',speed:layout.speed,avoid:false}};
}
