import { getRobotPusherPose } from './robot-model.js';

/** A reproducible tabletop test. Object Y is its bottom, not its centre. */
export function createPusherExperiment(robot,{support='block'}={}) {
  const pose=getRobotPusherPose(robot,90);
  if(!pose?.active)throw new Error('Установите SG90 на платформу с держателем толкателя.');
  const cup=support==='cup',radius=.025, reach=pose.length+(cup?.010:-.0025);
  const x=pose.pivot.x-Math.sin(pose.yaw)*reach;
  const z=pose.pivot.z-Math.cos(pose.yaw)*reach;
  const height=cup?.078:Math.max(.01,pose.arm.center.y-radius);
  if(cup&&Math.abs(height+radius-pose.arm.center.y)>=radius+pose.arm.halfExtents.y)throw new Error('Для мяча на кружке установите толкатель на верхний ярус.');
  return {
    field:{shape:'rectangle',width:1.2,depth:1.2,gridStep:.1,border:true,preset:'pusher',start:{x:0,z:0,yaw:0}},
    objects:[
      cup?{id:'pusher-pedestal',type:'cup',variantId:'cup-inverted',label:'Кружка вверх дном',x:x+.015,z,y:0,width:.11,depth:.08,height:.082,rotation:0,color:'#d9d9ce',mass:.35,material:'ceramic',locked:true,massEstimated:true,note:'Кольцевая ножка удерживает мяч перед опытом. Верхний толкатель достигает боковой поверхности мяча.'}:{id:'pusher-pedestal',type:'block',variantId:'block-wood',label:'Закреплённая подставка',x,z,y:0,width:.03,depth:.03,height,rotation:0,color:'#b7a18a',mass:.05,material:'wood',locked:true,massEstimated:true},
      {id:'pusher-ball',type:'ball',variantId:'ball-pool-50',label:'Мяч для бассейна · 50 мм',x,z,y:height,radius,mass:.006,color:'#f48d7c',material:'plastic',locked:false,massEstimated:true}
    ],
    targetAngle:cup?110:90,
    pedestalHeight:height,
    support,
    recommendedServoLevel:cup?'upper':robot.servoLevel||'lower'
  };
}
