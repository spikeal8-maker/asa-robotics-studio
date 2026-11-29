/** Shared authored training task. Coordinates are derived from the same link
 * lengths as the mechanism, in metres. The sealed foam tops are horizontal. */
const rows={
 parallel:[{size:.02,radius:.2501963852697959,sourceYaw:-30,targetYaw:60},{size:.05,radius:.2275821402661614,sourceYaw:30,targetYaw:-60}],
 articulated:[{size:.02,radius:.20806794859867366,sourceYaw:-30,targetYaw:60},{size:.05,radius:.24595060911191302,sourceYaw:30,targetYaw:-60}],
};
function inverse(radius,height,kind,yaw){
 const upper=.135,fore=.147,z=height+.066-.085;
 const elbow=Math.acos(Math.max(-1,Math.min(1,(radius*radius+z*z-upper*upper-fore*fore)/(2*upper*fore))));
 const shoulder=Math.atan2(radius,z)-Math.atan2(fore*Math.sin(elbow),upper+fore*Math.cos(elbow));
 const foreAngle=shoulder+elbow,deg=180/Math.PI;
 return [yaw,shoulder*deg,(kind==='parallel'?foreAngle-Math.PI/2:elbow)*deg,kind==='parallel'?0:(foreAngle-Math.PI/2)*deg];
}
export function foamTaskLayoutV17(kind='parallel'){
 kind=kind==='articulated'?'articulated':'parallel';
 return rows[kind].map((item,index)=>{
  const point=yaw=>({x:-Math.sin(yaw*Math.PI/180)*item.radius,z:-Math.cos(yaw*Math.PI/180)*item.radius});
  return {...item,id:'foam-'+Math.round(item.size*1000),mass:35*item.size**3,source:point(item.sourceYaw),target:point(item.targetYaw),
   pickup:inverse(item.radius,item.size,kind,item.sourceYaw),approach:inverse(item.radius,item.size+.065,kind,item.sourceYaw),
   release:inverse(item.radius,item.size,kind,item.targetYaw),aboveTarget:inverse(item.radius,item.size+.065,kind,item.targetYaw)};
 });
}
