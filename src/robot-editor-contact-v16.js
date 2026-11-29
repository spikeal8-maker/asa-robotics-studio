import * as CANNON from 'cannon-es';
import {emitFieldExperienceEvent} from './field-experience-v12.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const zero=new CANNON.Vec3();
const CONTACT_SKIN=.00015;
const MAX_EDIT_SPEED=.6;

function actors(ctx){return [ctx.robotBody,...(ctx.pushers||[]).map(p=>p.body),...[...(ctx.manipulatorBodies?.values()||[])].map(p=>p.body)];}
function poseAt(a,b,t){const p={};for(const key of ['x','y','z','pitch','roll'])p[key]=a[key]+(b[key]-a[key])*t;p.yaw=a.yaw+wrap(b.yaw-a.yaw)*t;return p;}
function overlaps(a,b,margin=0){return a.lowerBound.x<=b.upperBound.x+margin&&a.upperBound.x+margin>=b.lowerBound.x&&a.lowerBound.y<=b.upperBound.y+margin&&a.upperBound.y+margin>=b.lowerBound.y&&a.lowerBound.z<=b.upperBound.z+margin&&a.upperBound.z+margin>=b.lowerBound.z;}
function combinedBounds(bodies){const box=new CANNON.AABB({lowerBound:new CANNON.Vec3(Infinity,Infinity,Infinity),upperBound:new CANNON.Vec3(-Infinity,-Infinity,-Infinity)});for(const body of bodies){body.updateAABB();box.extend(body.aabb);}return box;}
function sweepInterval(from,to,box,extents){
 let first=0,last=1;
 for(const axis of ['x','y','z']){
  const lo=box.lowerBound[axis]-extents.max[axis]-CONTACT_SKIN,hi=box.upperBound[axis]-extents.min[axis]+CONTACT_SKIN,delta=to[axis]-from[axis];
  if(Math.abs(delta)<1e-10){if(from[axis]<lo||from[axis]>hi)return null;continue;}
  let a=(lo-from[axis])/delta,b=(hi-from[axis])/delta;if(a>b)[a,b]=[b,a];first=Math.max(first,a);last=Math.min(last,b);if(first>last)return null;
 }
 return [first,last];
}

/** This query has its own equation pools and never advances the simulation or
 * touches the world's previous-step contacts. Editing is geometric placement;
 * pointer speed is not a motor speed or an unbounded energy source. */
function contacts(ctx,bodies,prop){
 const query=ctx.editorContactQuery||=( {narrowphase:new CANNON.Narrowphase(ctx.world),contacts:[],pool:[],friction:[],frictionPool:[]} );
 query.pool.push(...query.contacts);query.contacts.length=0;query.frictionPool.push(...query.friction);query.friction.length=0;
 const a=[],b=[];prop.updateAABB();
 for(const body of bodies){body.updateAABB();if(overlaps(body.aabb,prop.aabb,CONTACT_SKIN)){a.push(body);b.push(prop);}}
 if(!a.length)return query.contacts;
 const savedDt=ctx.world.dt;if(!(savedDt>0))ctx.world.dt=1/120;
 query.narrowphase.getContacts(a,b,ctx.world,query.contacts,query.pool,query.friction,query.frictionPool);ctx.world.dt=savedDt;
 ctx.editorContactStats.queries++;
 return query.contacts;
}
function deepestContact(ctx,bodies,prop){
 let deepest=null;
 for(const c of contacts(ctx,bodies,prop)){
  if(!c.enabled)continue;
  const pa=c.bi.position.vadd(c.ri),pb=c.bj.position.vadd(c.rj),depth=-pb.vsub(pa).dot(c.ni);
  if(depth<-.00005||deepest&&depth<=deepest.depth)continue;
  const mine=c.bj===prop;
  deepest={depth,normal:mine?c.ni.clone():c.ni.negate(),point:mine?pb:pa};
 }
 return deepest;
}
function boundedImpulse(body,contact,direction,speed){
 const normal=contact.normal.clone(),flat=Math.hypot(normal.x,normal.z);
 if(flat>.05){normal.x/=flat;normal.z/=flat;normal.y=0;}
 else if(direction.lengthSquared()>1e-10){normal.copy(direction);normal.y=0;normal.normalize();}
 else return;
 const desired=Math.min(MAX_EDIT_SPEED,Math.max(0,speed*Math.max(0,normal.dot(direction)))),current=body.velocity.dot(normal),change=Math.max(0,desired-current);
 if(change>0){const impulse=normal.scale(change*body.mass);body.applyImpulse(impulse,contact.point.vsub(body.position));}
 // Editor contacts can spin a can or ball, but cannot turn a cursor jump into
 // a projectile. Preserve existing falling speed; add no upward throw.
 const maxSpin=body.fieldObject?.type==='ball'?18:6,spin=body.angularVelocity.length();if(spin>maxSpin)body.angularVelocity.scale(maxSpin/spin,body.angularVelocity);
 body.wakeUp();
}
function horizontalExit(body,bounds,direction){
 body.updateAABB();const half=body.aabb.upperBound.vsub(body.aabb.lowerBound).scale(.5),center=body.aabb.lowerBound.vadd(body.aabb.upperBound).scale(.5),ray=direction.clone();ray.y=0;
 if(ray.lengthSquared()<1e-10){const targetCenter=bounds.lowerBound.vadd(bounds.upperBound).scale(.5);ray.set(center.x-targetCenter.x,0,center.z-targetCenter.z);if(ray.lengthSquared()<1e-10)ray.set(1,0,0);}
 ray.normalize();let distance=Infinity;
 for(const axis of ['x','z'])if(Math.abs(ray[axis])>1e-8){const limit=ray[axis]>0?bounds.upperBound[axis]+half[axis]+CONTACT_SKIN:bounds.lowerBound[axis]-half[axis]-CONTACT_SKIN;distance=Math.min(distance,(limit-center[axis])/ray[axis]);}
 return ray.scale(Math.max(CONTACT_SKIN,Number.isFinite(distance)?distance:.02));
}
function translatePropAlongSweep(ctx,body,delta){
 const distance=delta.length();if(distance<1e-10)return;
 const from=body.position.clone(),target=from.vadd(delta),direction=delta.scale(1/distance);body.updateAABB();
 const extents={min:body.aabb.lowerBound.vsub(from),max:body.aabb.upperBound.vsub(from)};let allowed=1;
 // A swept prop stops at an intervening wall/prop. A long mouse jump cannot
 // place it inside a wall and leave the solver to eject that penetration.
 for(const other of ctx.world.bodies){
  if(other===body||other===ctx.groundBody||other.collisionFilterGroup===4||!other.collisionResponse)continue;
  other.updateAABB();const interval=sweepInterval(from,target,other.aabb,extents);if(!interval||interval[0]>=allowed)continue;
  const first=interval[0],last=Math.min(interval[1],allowed),count=clamp(Math.ceil(distance*(last-first)/.004),2,96);
  for(let i=0;i<=count;i++){
   const t=first+(last-first)*i/count;body.position.copy(from.vadd(delta.scale(t)));body.aabbNeedsUpdate=true;
   const hit=deepestContact(ctx,[other],body);if(!hit||hit.depth<CONTACT_SKIN||hit.normal.dot(direction)>=-.04)continue;
   allowed=Math.max(0,t-Math.max(CONTACT_SKIN,hit.depth)/Math.max(distance*.1,-delta.dot(hit.normal)));break;
  }
 }
 body.position.copy(from.vadd(delta.scale(allowed)));body.aabbNeedsUpdate=true;
}
function removeFinalOverlap(ctx,bodies,prop,direction){
 const bounds=combinedBounds(bodies);let first=null;
 for(let iteration=0;iteration<10;iteration++){
  const contact=deepestContact(ctx,bodies,prop);if(!contact||contact.depth<CONTACT_SKIN)break;first||=contact;
  const normal=contact.normal,flat=normal.x**2+normal.z**2;let correction;
  if(flat>.04)correction=new CANNON.Vec3(normal.x,0,normal.z).scale((contact.depth+CONTACT_SKIN)/flat);
  else if(contact.depth<.002&&normal.y>.8)correction=new CANNON.Vec3(0,contact.depth+CONTACT_SKIN,0);
  else correction=horizontalExit(prop,bounds,direction);
  if(Math.abs(correction.y)>0)prop.position.vadd(correction,prop.position);else translatePropAlongSweep(ctx,prop,correction);
  prop.aabbNeedsUpdate=true;prop.updateAABB();
  if(prop.aabb.lowerBound.y<0)prop.position.y-=prop.aabb.lowerBound.y;
  prop.aabbNeedsUpdate=true;prop.wakeUp();
 }
 // If the pointer leaves insufficient room between a fixed wall and the
 // robot, let the lightweight prop slide sideways out of that pinch. Never
 // author an overlap with the wall for the next solver step to explode.
 if((deepestContact(ctx,bodies,prop)?.depth||0)>CONTACT_SKIN){
  const start=prop.position.clone(),side=new CANNON.Vec3(-direction.z,0,direction.x);
  if(side.lengthSquared()<1e-10)side.set(0,0,1);
  const candidates=[side,side.negate(),direction.negate(),new CANNON.Vec3(1,0,0),new CANNON.Vec3(-1,0,0)];
  const neighbors=ctx.world.bodies.filter(body=>body!==prop&&body.collisionFilterGroup!==4&&body.collisionResponse);
  for(const exitDirection of candidates){
   prop.position.copy(start);prop.aabbNeedsUpdate=true;translatePropAlongSweep(ctx,prop,horizontalExit(prop,bounds,exitDirection));
   const robotHit=deepestContact(ctx,bodies,prop),otherHit=deepestContact(ctx,neighbors,prop);
   if((robotHit?.depth||0)<=CONTACT_SKIN&&(otherHit?.depth||0)<=CONTACT_SKIN)return first;
  }
  prop.position.copy(start);prop.aabbNeedsUpdate=true;
 }
 return first;
}

export function sweepEditedRobot(ctx,state,from,target,setPose){
 const bodies=actors(ctx),delta=new CANNON.Vec3(target.x-from.x,target.y-from.y,target.z-from.z),distance=delta.length(),angle=Math.abs(wrap(target.yaw-from.yaw));
 ctx.editorContactStats={queries:0,candidates:0,touched:0,distance};
 if(distance<1e-10&&angle<1e-10){setPose(target);return;}
 const direction=new CANNON.Vec3(delta.x,0,delta.z);if(direction.lengthSquared()>1e-10)direction.normalize();
 const elapsed=Math.max(1/120,(ctx.elapsed||0)-(ctx.lastEditorPointerTime||0));ctx.lastEditorPointerTime=ctx.elapsed||0;
 const speed=Math.min(MAX_EDIT_SPEED,Math.hypot(delta.x,delta.z)/elapsed);
 setPose(from);const startBounds=combinedBounds(bodies);setPose(target);const endBounds=combinedBounds(bodies);
 const extents={min:new CANNON.Vec3(),max:new CANNON.Vec3()};
 for(const axis of ['x','y','z']){extents.min[axis]=Math.min(startBounds.lowerBound[axis]-from[axis],endBounds.lowerBound[axis]-target[axis]);extents.max[axis]=Math.max(startBounds.upperBound[axis]-from[axis],endBounds.upperBound[axis]-target[axis]);}
 if(angle>.01){const radius=Math.max(Math.hypot(extents.min.x,extents.min.z),Math.hypot(extents.max.x,extents.max.z));extents.min.x=extents.min.z=-radius;extents.max.x=extents.max.z=radius;}
 const touched=new Map();
 for(const {body}of ctx.props.values()){
  if(body.type!==CANNON.Body.DYNAMIC||body===ctx.manipulatorHeldBody)continue;
  body.updateAABB();const interval=sweepInterval(from,target,body.aabb,extents);if(!interval)continue;ctx.editorContactStats.candidates++;
  const [first,last]=interval,arc=angle*Math.max(ctx.robotBody.boundingRadius,.1),count=clamp(Math.ceil((distance*(last-first)+arc)/.006),2,96);
  for(let i=0;i<=count;i++){
   const t=first+(last-first)*i/count;setPose(poseAt(from,target,t));const contact=deepestContact(ctx,bodies,body);if(!contact)continue;
   const pushDirection=direction.lengthSquared()>0?direction:new CANNON.Vec3(contact.point.z-from.z,0,-(contact.point.x-from.x)).scale(Math.sign(wrap(target.yaw-from.yaw))||1);pushDirection.normalize();
   boundedImpulse(body,contact,pushDirection,Math.max(speed,Math.min(MAX_EDIT_SPEED,arc/elapsed)));
   // Continue the positional contact through the remaining editor path in
   // this same call. Only the bounded impulse becomes simulation energy.
   if(contact.normal.dot(direction)>.05)translatePropAlongSweep(ctx,body,new CANNON.Vec3(delta.x*(1-t),0,delta.z*(1-t)));
   touched.set(body,contact);break;
  }
 }
 setPose(target);
 for(const {body}of ctx.props.values()){
  if(body.type!==CANNON.Body.DYNAMIC||body===ctx.manipulatorHeldBody)continue;
  body.updateAABB();if(!overlaps(endBounds,body.aabb,CONTACT_SKIN))continue;
  const contact=removeFinalOverlap(ctx,bodies,body,direction);if(contact&&!touched.has(body)){boundedImpulse(body,contact,direction,speed);touched.set(body,contact);}
 }
 for(const [body,contact]of touched){
  emitFieldExperienceEvent(state,'impact',{strength:clamp(speed/.8,.08,.7),position:contact.point.toArray(),objectId:body.fieldObject?.id,material:body.fieldObject?.material,key:`editor-robot:${body.id}`,interval:.15});
 }
 ctx.editorContactStats.touched=touched.size;
 for(const body of bodies){body.velocity.copy(zero);body.angularVelocity.copy(zero);}
}

export function editorContactStats(ctx){return {...(ctx?.editorContactStats||{queries:0,candidates:0,touched:0,distance:0})};}
