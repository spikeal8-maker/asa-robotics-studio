import * as CANNON from 'cannon-es';
import {getManipulatorCollisionBoxes,getManipulatorToolPose,stepManipulator} from './manipulator-v15.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const vec=v=>new CANNON.Vec3(v.x,v.y,v.z);
const quat=q=>new CANNON.Quaternion(q.x,q.y,q.z,q.w);
const identity=new CANNON.Quaternion();
function rootPose(state){const q=new CANNON.Quaternion();q.setFromEuler(state.sim.pitch||0,state.sim.yaw||0,state.sim.roll||0,'YXZ');return {q,p:new CANNON.Vec3(state.sim.x||0,state.sim.y||0,state.sim.z||0)};}
function worldTool(state){const local=getManipulatorToolPose(state.robot);if(!local)return null;const root=rootPose(state),point=v=>root.q.vmult(vec(v)).vadd(root.p);return {...local,tcp:point(local.tcp),gripCenter:point(local.gripCenter),axis:root.q.vmult(vec(local.axis)),rotation:root.q.mult(quat(local.rotation))};}
function worldSpecs(state){const root=rootPose(state);return getManipulatorCollisionBoxes(state.robot).map(spec=>({...spec,position:root.q.vmult(new CANNON.Vec3(...spec.center)).vadd(root.p),q:root.q.mult(new CANNON.Quaternion(...spec.quaternion))}));}
function status(state,tool,code,message,body=null,contact=null){state.sim.manipulatorTool={kind:tool?.kind||state.robot.manipulator?.tool||'gripper',status:code,heldObjectId:body?.fieldObject?.id||null,contactObjectId:contact?.fieldObject?.id||null,message};state.sim.armToolStatus=message;}
function overlap(min,max,other){return !(max.x<other.lowerBound.x||min.x>other.upperBound.x||max.y<other.lowerBound.y||min.y>other.upperBound.y||max.z<other.lowerBound.z||min.z>other.upperBound.z);}
function shapeDepth(shape,position,q,other,otherPosition,otherQ){
 const hull=shape instanceof CANNON.Box?shape.convexPolyhedronRepresentation:shape instanceof CANNON.ConvexPolyhedron?shape:null;
 if(shape instanceof CANNON.Sphere){
  if(other instanceof CANNON.Sphere)return shape.radius+other.radius-position.distanceTo(otherPosition);
  if(other instanceof CANNON.Box){const p=otherQ.conjugate().vmult(position.vsub(otherPosition)),h=other.halfExtents;return shape.radius-Math.hypot(p.x-clamp(p.x,-h.x,h.x),p.y-clamp(p.y,-h.y,h.y),p.z-clamp(p.z,-h.z,h.z));}
  return 0;
 }
 if(!hull)return 0;
 const otherHull=other instanceof CANNON.Box?other.convexPolyhedronRepresentation:other instanceof CANNON.ConvexPolyhedron?other:null;
 if(!otherHull)return 0;
 const axis=new CANNON.Vec3();return hull.findSeparatingAxis(otherHull,position,q,otherPosition,otherQ,axis)?hull.testSepAxis(axis,otherHull,position,q,otherPosition,otherQ)||0:0;
}
function fixedContacts(ctx,state){
 ctx.armContactShapes||=new Map();
 const specs=worldSpecs(state),parts=specs.filter(s=>s.id!=='arm-base').map(s=>{let cached=ctx.armContactShapes.get(s.id);const key=s.size.join(',');if(!cached||cached.key!==key){cached={key,shape:new CANNON.Box(new CANNON.Vec3(...s.size.map(v=>v/2)))};ctx.armContactShapes.set(s.id,cached);}return {id:s.id,shape:cached.shape,p:s.position,q:s.q};});
 const held=ctx.manipulatorAttachment;
 if(held){const anchor=specs.find(s=>s.id==='arm-tool');if(anchor){const p=anchor.q.vmult(held.relativePosition).vadd(anchor.position),q=anchor.q.mult(held.relativeQuaternion);held.body.shapes.forEach((shape,i)=>parts.push({id:'held:'+i,shape,p:q.vmult(held.body.shapeOffsets[i]).vadd(p),q:q.mult(held.body.shapeOrientations[i])}));}}
 const hits=new Map();
 for(const part of parts){
  const min=new CANNON.Vec3(),max=new CANNON.Vec3();part.shape.calculateWorldAABB(part.p,part.q,min,max);
  for(const body of ctx.fixedPusherBodies||[]){
   if(!body.collisionResponse)continue;if(body.aabbNeedsUpdate)body.updateAABB();if(!overlap(min,max,body.aabb))continue;
   let depth=0;for(let i=0;i<body.shapes.length;i++){const shape=body.shapes[i],position=body.quaternion.vmult(body.shapeOffsets[i]).vadd(body.position),q=body.quaternion.mult(body.shapeOrientations[i]);if(position.distanceTo(part.p)>shape.boundingSphereRadius+part.shape.boundingSphereRadius)continue;depth=Math.max(depth,shapeDepth(part.shape,part.p,part.q,shape,position,q));}
   if(depth>1e-7)hits.set(`${part.id}:${body.id}`,{body,depth});
  }
 }
 return hits;
}

/** Joint motions use the same boxes as the visible mechanism. Kinematic
 * bodies cannot be stopped by Cannon's static contacts, so reject increasing
 * penetration before assigning their target velocities. */
export function stepManipulatorPhysics(ctx,state,dt){
 const arm=state.robot.manipulator;if(!arm)return;
 const hold=ctx.manipulatorAttachment,stillHolding=hold?.kind==='gripper'&&arm.targetGripper<=hold.gripPosition+.04;
 if(arm.angles.every((a,i)=>Math.abs(a-arm.targets[i])<1e-8)&&(Math.abs(arm.gripper-arm.targetGripper)<1e-8||stillHolding)){state.sim.armBlocked=false;return;}
 const old={angles:[...arm.angles],gripper:arm.gripper};stepManipulator(state,dt);
 if(ctx.manipulatorAttachment?.kind==='gripper'&&arm.targetGripper<=ctx.manipulatorAttachment.gripPosition+.04)arm.gripper=ctx.manipulatorAttachment.gripPosition;
 const target={angles:[...arm.angles],gripper:arm.gripper};
 if(target.angles.every((a,i)=>a===old.angles[i])&&target.gripper===old.gripper)return;
 const targetHits=fixedContacts(ctx,state);if(!targetHits.size)return;
 arm.angles=old.angles;arm.gripper=old.gripper;const baseline=fixedContacts(ctx,state),blocks=hits=>[...hits.entries()].find(([key,hit])=>hit.depth>Math.max(.000005,(baseline.get(key)?.depth||0)-.000001));
 if(!blocks(targetHits)){arm.angles=target.angles;arm.gripper=target.gripper;return;}
 let low=0,high=1,hit=blocks(targetHits)[1];
 for(let i=0;i<9;i++){const t=(low+high)/2;arm.angles=old.angles.map((a,j)=>a+(target.angles[j]-a)*t);arm.gripper=old.gripper+(target.gripper-old.gripper)*t;if(blocks(fixedContacts(ctx,state)))high=t;else low=t;}
 arm.angles=old.angles.map((a,j)=>a+(target.angles[j]-a)*low);arm.gripper=old.gripper+(target.gripper-old.gripper)*low;
 state.sim.armBlocked=true;state.sim.armBlockedBy=hit.body.fieldObject?.id||'field-floor';
}

function boundsInFrame(body,center,rotation){
 const inverse=rotation.conjugate(),min=new CANNON.Vec3(Infinity,Infinity,Infinity),max=new CANNON.Vec3(-Infinity,-Infinity,-Infinity);
 const add=(p,r=0)=>{const v=inverse.vmult(p.vsub(center));for(const axis of ['x','y','z']){min[axis]=Math.min(min[axis],v[axis]-r);max[axis]=Math.max(max[axis],v[axis]+r);}};
 for(let i=0;i<body.shapes.length;i++){
  const shape=body.shapes[i],p=body.quaternion.vmult(body.shapeOffsets[i]).vadd(body.position),q=body.quaternion.mult(body.shapeOrientations[i]);
  if(shape instanceof CANNON.Sphere){add(p,shape.radius);continue;}
  const hull=shape instanceof CANNON.Box?shape.convexPolyhedronRepresentation:shape instanceof CANNON.ConvexPolyhedron?shape:null;if(hull)for(const vertex of hull.vertices)add(q.vmult(vertex).vadd(p));
 }
 return {min,max};
}
function nearbyGrasp(ctx,tool){
 const tolerance=tool.contactTolerance;
 for(const {body}of ctx.props.values()){
  if(body.type!==CANNON.Body.DYNAMIC||body.position.distanceTo(tool.gripCenter)>body.boundingRadius+.06)continue;
  const b=boundsInFrame(body,tool.gripCenter,tool.rotation);let width=b.max.x-b.min.x;
  if(width>.066+2*tolerance||b.min.y>tool.gripHeight/2||b.max.y<-tool.gripHeight/2||b.min.z>tool.gripDepth/2||b.max.z<-tool.gripDepth/2)continue;
  if(body.shapes.length===1&&body.shapes[0] instanceof CANNON.Sphere){
   // The pads may meet a sphere away from its equator. Its AABB diameter is
   // not the contacted chord: it can report two false contacts while both
   // pads still have a gap. Use the real sphere section inside their span.
   const center=tool.rotation.conjugate().vmult(body.quaternion.vmult(body.shapeOffsets[0]).vadd(body.position).vsub(tool.gripCenter)),radius=body.shapes[0].radius;
   const dy=Math.max(Math.abs(center.y)-tool.gripHeight/2,0),dz=Math.max(Math.abs(center.z)-tool.gripDepth/2,0),square=radius*radius-dy*dy-dz*dz;
   if(square<=0)continue;
   const chord=Math.sqrt(square);width=2*chord;
   if(Math.abs(center.x-chord+tool.opening/2)>tolerance||Math.abs(center.x+chord-tool.opening/2)>tolerance)continue;
  }else if(Math.abs(b.min.x+tool.opening/2)>tolerance||Math.abs(b.max.x-tool.opening/2)>tolerance)continue;
  return {body,gripPosition:clamp((width-.006)/.060,0,1)};
 }
 return null;
}
function contactAtTip(ctx,tool){
 const tolerance=tool.contactTolerance,from=tool.tcp.vsub(tool.axis.scale(tolerance)),to=tool.tcp.vadd(tool.axis.scale(tolerance)),result=new CANNON.RaycastResult();
 ctx.world.raycastClosest(from,to,{collisionFilterMask:1|2,skipBackfaces:false},result);
 if(!result.hasHit)return null;
 const normal=result.hitNormalWorld;if(Math.abs(normal.dot(tool.axis))<.75)return null;
 return {body:result.body,point:result.hitPointWorld.clone(),normal:normal.clone()};
}
/** A cup needs an air-tight patch and its whole lip on the same face. A centre
 * ray alone would pick up a porous sponge or bridge the edge of a tiny cube. */
function suctionSeal(ctx,tool,contact){
 const {body,normal,point}=contact,object=body.fieldObject||{};
 if(normal.dot(tool.axis)>-.94)return {ok:false,message:'Приложите присоску перпендикулярно поверхности'};
 const porous=['foam','felt','paper','wood'].includes(object.material);
 const localNormal=body.quaternion.conjugate().vmult(normal);
 if(porous&&(object.suctionSurface!=='sealed-top'||localNormal.y<.94))return {ok:false,message:'Пористая поверхность: нужна гладкая герметичная накладка сверху'};
 const x=tool.rotation.vmult(new CANNON.Vec3(1,0,0)),z=tool.rotation.vmult(new CANNON.Vec3(0,0,1));
 const radius=tool.suctionRadius*.94,tolerance=tool.contactTolerance,result=new CANNON.RaycastResult();
 for(let i=0;i<8;i++){
  const angle=i*Math.PI/4,lip=point.vadd(x.scale(Math.cos(angle)*radius)).vadd(z.scale(Math.sin(angle)*radius));
  result.reset();ctx.world.raycastClosest(lip.vsub(tool.axis.scale(tolerance)),lip.vadd(tool.axis.scale(tolerance)),{collisionFilterMask:1|2,skipBackfaces:false},result);
  if(!result.hasHit||result.body!==body||result.hitNormalWorld.dot(normal)<.98||Math.abs(result.hitPointWorld.vsub(point).dot(normal))>.0007)return {ok:false,message:'Край присоски должен целиком прилегать к одной плоской поверхности'};
 }
 return {ok:true};
}
function release(ctx,state,tool,code='released',message='Предмет отпущен'){
 const held=ctx.manipulatorAttachment;if(held){ctx.world.removeConstraint(held.constraint);held.body.collisionFilterMask=held.mask;held.body.wakeUp();ctx.manipulatorAttachment=null;ctx.manipulatorHeldBody=null;}
 status(state,tool,code,message);
}
function attach(ctx,state,tool,body,gripPosition){
 const anchor=ctx.manipulatorBodies.get('arm-tool')?.body;if(!anchor)return;
 const maxForce=tool.maxMass*9.81*2.5,constraint=new CANNON.LockConstraint(anchor,body,{maxForce});constraint.collideConnected=false;
 constraint.equations.forEach((eq,i)=>{eq.maxForce=i<3?maxForce:maxForce*.04;eq.minForce=-eq.maxForce;eq.setSpookParams(2e5,5,1/120);});
 ctx.world.addConstraint(constraint);const inverse=anchor.quaternion.conjugate();
 ctx.manipulatorAttachment={kind:tool.kind,body,constraint,relativePosition:inverse.vmult(body.position.vsub(anchor.position)),relativeQuaternion:inverse.mult(body.quaternion),mask:body.collisionFilterMask,gripPosition};
 ctx.manipulatorHeldBody=body;body.collisionFilterMask&=~4;body.wakeUp();
 if(tool.kind==='gripper')state.robot.manipulator.gripper=gripPosition;
 status(state,tool,'holding','Удерживается: '+(body.fieldObject?.name||body.fieldObject?.type||'предмет'),body,body);
}
export function updateManipulatorAttachment(ctx,state){
 if(!state.robot.manipulator)return;
 const tool=worldTool(state),held=ctx.manipulatorAttachment;
 if(held){
  // Cannon does not wake a sleeping dynamic body merely because a linked
  // kinematic tool starts moving. Keep the constrained payload awake, otherwise
  // a pause between lift and rotation silently leaves it behind in space.
  held.body.wakeUp();
  const open=tool.kind==='gripper'?state.robot.manipulator.targetGripper>held.gripPosition+.04:!tool.active;
  if(tool.kind!==held.kind||open){release(ctx,state,tool);return;}
  const anchor=ctx.manipulatorBodies.get('arm-tool')?.body,expected=anchor?.quaternion.vmult(held.relativePosition).vadd(anchor.position);
  if(!expected||expected.distanceTo(held.body.position)>.025){release(ctx,state,tool,'blocked','Удержание сорвано: препятствие или превышение усилия');return;}
  status(state,tool,'holding','Предмет удерживается',held.body,held.body);return;
 }
 if(tool.kind==='pen')return;
 const enabled=tool.kind==='gripper'?tool.closing:tool.active;
 if(!enabled){status(state,tool,'idle',tool.kind==='gripper'?'Захват открыт':'Присоска выключена');return;}
 const candidate=tool.kind==='gripper'?nearbyGrasp(ctx,tool):contactAtTip(ctx,tool);
 if(!candidate){status(state,tool,'waiting',tool.kind==='gripper'?'Подведите губки к предмету':'Подведите присоску к поверхности');return;}
 const body=candidate.body;
 if(body.type!==CANNON.Body.DYNAMIC||!body.fieldObject){status(state,tool,'blocked','Закреплённый предмет нельзя поднять',null,body);return;}
 if(body.mass>tool.maxMass){status(state,tool,'too-heavy',`Слишком тяжело: предел ${Math.round(tool.maxMass*1000)} г`,null,body);return;}
 if(tool.kind==='suction'){const seal=suctionSeal(ctx,tool,candidate);if(!seal.ok){status(state,tool,'unsealed',seal.message,null,body);return;}}
 attach(ctx,state,tool,body,candidate.gripPosition);
}
export function finishManipulatorTools(ctx,state){
 if(!state.robot.manipulator)return;
 const tool=worldTool(state);if(tool.kind!=='pen'){ctx.activePenStroke=null;return;}
 if(!tool.active){ctx.activePenStroke=null;status(state,tool,'idle','Ручка поднята');return;}
 const contact=contactAtTip(ctx,tool);if(!contact){ctx.activePenStroke=null;status(state,tool,'waiting','Коснитесь поверхности кончиком ручки');return;}
 if(contact.body.type!==CANNON.Body.STATIC||contact.normal.y<.85){ctx.activePenStroke=null;status(state,tool,'blocked','Для рисования закрепите горизонтальную поверхность',null,contact.body);return;}
 const surfaceId=contact.body.fieldObject?.id||'field-floor',point=contact.point.vadd(contact.normal.scale(.0005)).toArray();
 state.sim.penStrokes||=[];
 let stroke=ctx.activePenStroke;
 if(!stroke||stroke.surfaceId!==surfaceId){
  // Tool changes rebuild the rigid world, while the experiment's ink remains.
  // Keep IDs with that ink instead of resetting them in each physics context.
  let serial=Number.isSafeInteger(state.sim.penStrokeSerial)?state.sim.penStrokeSerial:0,id;
  do{id='pen-'+(++serial);}while(state.sim.penStrokes.some(item=>item.id===id));
  state.sim.penStrokeSerial=serial;stroke={id,color:tool.color,width:tool.strokeWidth,surfaceId,points:[],revision:0};state.sim.penStrokes.push(stroke);ctx.activePenStroke=stroke;
 }
 let changed=false;
 const last=stroke.points.at(-1);if(!last||Math.hypot(...point.map((v,i)=>v-last[i]))>=.001){stroke.points.push(point);stroke.revision=(stroke.revision||0)+1;changed=true;}
 while(state.sim.penStrokes.length>128||state.sim.penStrokes.reduce((sum,item)=>sum+item.points.length,0)>4096){if(state.sim.penStrokes.length>1)state.sim.penStrokes.shift();else{stroke.points.shift();stroke.revision=(stroke.revision||0)+1;}changed=true;}
 if(changed)state.sim.penStrokeVersion=(state.sim.penStrokeVersion||0)+1;
 status(state,tool,'drawing','Ручка рисует на поверхности',null,contact.body);
}
export function clearManipulatorTools(state){state.sim.penStrokes=[];state.sim.penStrokeSerial=0;state.sim.penStrokeVersion=(state.sim.penStrokeVersion||0)+1;delete state.sim.manipulatorTool;delete state.sim.armToolStatus;delete state.sim.armBlockedBy;}
