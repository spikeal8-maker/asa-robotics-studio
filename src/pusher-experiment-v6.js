import { getRobotPusherPose } from './robot-model.js';

/** A reproducible tabletop test. Object Y is its bottom, not its centre. */
export function createPusherExperiment(robot) {
  const pose=getRobotPusherPose(robot,90);
  if(!pose?.active)throw new Error('Установите SG90 на платформу с держателем толкателя.');
  const radius=.025, reach=pose.length-.0025;
  const x=pose.pivot.x-Math.sin(pose.yaw)*reach;
  const z=pose.pivot.z-Math.cos(pose.yaw)*reach;
  const height=Math.max(.01,pose.arm.center.y-radius);
  return {
    field:{shape:'rectangle',width:1.2,depth:1.2,gridStep:.1,border:true,preset:'pusher',start:{x:0,z:0,yaw:0}},
    objects:[
      {id:'pusher-pedestal',type:'block',variantId:'block-wood',label:'Закреплённая подставка',x,z,y:0,width:.03,depth:.03,height,rotation:0,color:'#b7a18a',mass:.05,material:'wood',locked:true,massEstimated:true},
      {id:'pusher-ball',type:'ball',variantId:'ball-pool-50',label:'Мяч для бассейна · 50 мм',x,z,y:height,radius,mass:.006,color:'#f48d7c',material:'plastic',locked:false,massEstimated:true}
    ],
    targetAngle:90,
    pedestalHeight:height
  };
}
