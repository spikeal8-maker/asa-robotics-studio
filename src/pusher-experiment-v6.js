import { getRobotPusherPose } from './robot-model.js';
import {FIELD_OBJECT_DEFAULTS} from './field-geometry-v8.js';
import {fieldObjectShape} from './field-properties-v10.js';

/** A reproducible tabletop test. Object Y is its bottom, not its centre. */
export function createPusherExperiment(robot,{support='block'}={}) {
  const pose=getRobotPusherPose(robot,90);
  if(!pose?.active)throw new Error('Установите SG90 на платформу с держателем толкателя.');
  const cup=support==='cup',cupSpec=FIELD_OBJECT_DEFAULTS.cup,cupProfile=fieldObjectShape({type:'cup',...cupSpec}).cup,radius=.025, reach=pose.length+(cup?.010:-.0025);
  const x=pose.pivot.x-Math.sin(pose.yaw)*reach;
  const z=pose.pivot.z-Math.cos(pose.yaw)*reach;
  const height=cup?cupProfile.bodyHeight:Math.max(.01,pose.arm.center.y-radius);
  if(cup&&(pose.arm.center.y<height+radius*.55||Math.abs(height+radius-pose.arm.center.y)>=radius+pose.arm.halfExtents.y))throw new Error('Для мяча на чашке установите толкатель на верхний ярус.');
  return {
    field:{shape:'rectangle',width:1.2,depth:1.2,gridStep:.1,border:true,preset:'pusher',start:{x:0,z:0,yaw:0}},
    objects:[
      cup?{...cupSpec,id:'pusher-pedestal',type:'cup',variantId:'cup-inverted',label:'Кофейная чашка вверх дном',x:x-cupProfile.centerX,z,y:0,rotation:0,material:'ceramic',locked:true,massMode:'auto',massEstimated:true,note:'Низкая кофейная чашка 55 мм. Кольцевая ножка удерживает мяч перед опытом; верхний толкатель попадает в его боковую поверхность.'}:{id:'pusher-pedestal',type:'block',variantId:'block-wood',label:'Закреплённая подставка',x,z,y:0,width:.03,depth:.03,height,rotation:0,color:'#b7a18a',mass:.05,material:'wood',locked:true,massEstimated:true},
      {id:'pusher-ball',type:'ball',variantId:'ball-pool-50',label:'Мяч для бассейна · 50 мм',x,z,y:height,radius,mass:.006,color:'#f48d7c',material:'plastic',locked:false,massEstimated:true}
    ],
    targetAngle:cup?110:90,
    pedestalHeight:height,
    support,
    recommendedServoLevel:cup?'upper':robot.servoLevel||'lower'
  };
}
