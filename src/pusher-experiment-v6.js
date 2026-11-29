import { getRobotPusherPose } from './robot-model.js';

/** A reproducible tabletop test. Object Y is its bottom, not its centre. */
export function createPusherExperiment(robot) {
  const pose=getRobotPusherPose(robot,90);
  if(!pose?.active)throw new Error('Установите SG90 на платформу с держателем толкателя.');
  const radius=.012, reach=pose.length-.0025;
  const x=pose.pivot.x-Math.sin(pose.yaw)*reach;
  const z=pose.pivot.z-Math.cos(pose.yaw)*reach;
  const height=Math.max(.01,pose.arm.center.y-radius);
  return {
    field:{width:1.2,depth:1.2,gridStep:.1,border:true,preset:'pusher',start:{x:0,z:0,yaw:0}},
    objects:[
      {id:'pusher-pedestal',type:'block',x,z,y:0,width:.018,depth:.018,height,rotation:0,color:'#8da2bd'},
      {id:'pusher-ball',type:'ball',x,z,y:height,radius,mass:.006,color:'#ec8d51'}
    ],
    targetAngle:90,
    pedestalHeight:height
  };
}
