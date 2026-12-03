import {lineSensorMaxDistanceV18,lineSensorPoweredV18,lineSensorAvailableV18} from './line-sensor-v18.js';
import {getSensorLayoutV27} from './sensor-layout-v27.js';
import * as CANNON from 'cannon-es';
import {isAnalogLineSensorV19} from './line-sensor-v19.js';
import { fieldObjectDimensions, isTerrainType, terrainSurfaceAt, getTerrainPolyhedron } from './field-geometry-v8.js';
import { SERVO_RANGE } from './layout-settings-v6.js';
import { getRobotPlacementOptions, getRobotMechanics, getRobotPusherPose, getRobotLineSensorPoints, getRobotRangeSensorPose, getRobotRangeSensorPosesV27, getRobotSupportPolygon, getRobotGroundProbes } from './robot-model.js';
import {fieldQuaternion,cupCollisionParts,getFieldObjectExtents,FIELD_MATERIAL_PROFILES,FIELD_MASS_LIMIT} from './field-properties-v10.js';
import { isMovableFieldObject, fieldHasBorders, fieldBounds, insideField, supportHeightForObject, seatedObjectPosition, resetCourse, updateCourse, getCourseSummary, colorReflectance } from './field-runtime-v9.js';
import {resetFieldExperience,stepFieldExperience,emitFieldExperienceEvent} from './field-experience-v12.js';
import {sampleFieldImageReflectance,fieldImageStatus} from './field-image-v13.js';
import {getRobotContactGeometry,robotContactKey} from './robot-contact-v15.js';
import {createTrackSurfaceSamplerV15} from './track-surface-v15.js';
import {createFieldSurfaceSamplerV19,isFieldSupportV19,createInkSurfaceSamplerV19,inkWorldPointsV19} from './field-surfaces-v19.js';
import {resolveFieldAppearance} from './field-palette-v12.js';
import {finalizeMotorTelemetryV19,resetMotorTelemetryV19} from './motor-telemetry-v19.js';
import {getManipulatorCollisionBoxes} from './manipulator-v15.js';
import {sweepEditedRobot,editorContactStats} from './robot-editor-contact-v16.js';
import {stepManipulatorPhysics,updateManipulatorAttachment,finishManipulatorTools,clearManipulatorTools} from './manipulator-physics-v16.js';
import {stepDriveModelV17,resetDriveModelV17} from './drive-model-v17.js';
import {checkpointInkAt} from './field-zones-v17.js';
import {decalSurfaceSamplerV23,isDecalSupportV23} from './field-decal-projection-v23.js';
import {resetManipulatorTaskV17,updateManipulatorTaskV17,invalidateManipulatorTaskCubeV17} from './manipulator-task-runtime-v17.js';
import {updateManipulatorSensorsV20} from './manipulator-sensors-v20.js';
import {observeCourseMotionV21,invalidateDisplacedCourseStopV21} from './course-results-v21.js';

/**
 * Browser-local robotics runtime.
 * The robot uses differential-drive kinematics with surface support, slopes and
 * gravity when it leaves a ledge. Cannon-es computes rigid-body gravity,
 * rolling, tipping and contacts for the ball and can. This is deliberately not
 * an electrical solver, suspension model, or torque-accurate motor simulation.
 * Distances are metres, angles radians, time seconds, gravity m/s².
 */
const contexts = new WeakMap();
const robotProfiles = new WeakMap();
const heldProps = new WeakMap();
const heldRobots = new WeakSet();
const FIXED_DT = 1 / 120;
const TAU = Math.PI * 2;
const n = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const requiredSlots = ['chassis', 'controller', 'driver', 'motorLeft', 'motorRight', 'wheelLeft', 'wheelRight', 'battery'];
const slotLabels = { chassis: 'шасси', controller: 'контроллер', driver: 'драйвер', motorLeft: 'левый мотор', motorRight: 'правый мотор', wheelLeft: 'левое колесо', wheelRight: 'правое колесо', battery: 'питание' };
const trackTypes = new Set(['track-straight', 'track-curve', 'track-cross', 'track-tjunction', 'track-t', 'track-diagonal', 'track-edge-corner']);
// Teaching presets, not measured coefficients for a particular manufactured part.
export const FIELD_MATERIAL_PHYSICS=Object.freeze(Object.fromEntries(Object.entries(FIELD_MATERIAL_PROFILES).map(([key,p])=>[key,{friction:p.friction,restitution:p.restitution,rollingResistance:p.rollingResistance}])));

export function getReadiness(state) {
  if(state.robot?.manipulator)return {ready:true,missing:[],message:'Манипулятор готов'};
  const parts = state.robot?.parts;
  const missing = parts ? requiredSlots.filter(k => !parts[k]) : [];
  return { ready: state.robot?.driveReady !== false && missing.length === 0, missing, message: missing.length ? 'Установите: ' + missing.map(k => slotLabels[k]).join(', ') : state.robot?.driveReady === false ? 'Сборка не готова к движению' : 'Робот готов' };
}

function fieldSize(state) {
  return fieldBounds(state.field);
}
function localXZ(x, z, o) {
  const dx = x - n(o.x), dz = z - n(o.z), c = Math.cos(n(o.rotation)), s = Math.sin(n(o.rotation));
  return { x: c * dx - s * dz, z: s * dx + c * dz };
}
function worldXZ(x, z, o) {
  const c = Math.cos(n(o.rotation)), s = Math.sin(n(o.rotation));
  return [n(o.x) + c * x + s * z, n(o.z) - s * x + c * z];
}
const dimensions = fieldObjectDimensions;

/** Surface top accessible from the selected floor, with raised-deck support. */
export function terrainHeight(state,x,z,referenceY=Infinity) {
  const sample=contexts.get(state)?.terrainSample || createFieldSurfaceSamplerV19(state.objects || []);
  return sample(x,z,referenceY);
}
/** Put a newly created or dragged prop on a support instead of inside it. */
export function propSupportHeight(state,x,z,excludeId=null,referenceY=Infinity) {return supportHeightForObject(state.objects,x,z,excludeId,referenceY);}
export function beginObjectDrag(state,id){let held=heldProps.get(state);if(!held){held=new Set();heldProps.set(state,held);}held.add(id);invalidateManipulatorTaskCubeV17(state,id);}
export function endObjectDrag(state,id){heldProps.get(state)?.delete(id);const p=contexts.get(state)?.props.get(id);if(p){p.body.type=CANNON.Body.DYNAMIC;p.body.collisionResponse=true;p.body.velocity.set(0,0,0);p.body.angularVelocity.set(0,0,0);p.body.wakeUp();}}
export function placeFieldObject(state,object,x,z,options){
  const p=seatedObjectPosition(state,object,x,z,options);Object.assign(object,p,{vx:0,vy:0,vz:0});if(Array.isArray(object.quaternion))object.physicsPosition=[x,p.y+dimensions(object).height/2,z];else delete object.physicsPosition;return p;
}

function refreshRobotProfile(state){
  // Both components are JSON strings, so neither contains a literal NUL. Keep
  // their exact equality while avoiding repeated escaping of the large CAD key.
  const r=state.robot||{},contactKey=robotContactKey(r),key=contactKey+'\0'+JSON.stringify([r.manipulator?.kind,r.manipulator?.profile,r.manipulator?.tool,r.wheelRadius,r.wheelRadiusLeft,r.wheelRadiusRight,r.trackWidth,r.bodyWidth,r.bodyDepth,r.motorRPM,r.motorRPMLeft,r.motorRPMRight,r.sensorPitch]);
  const previous=robotProfiles.get(state);if(previous?.key===key)return previous;
  const mechanics=!r.manipulator&&r.parts?.chassis?getRobotMechanics(r):null,contactGeometry=!r.manipulator&&r.parts?.chassis?getRobotContactGeometry(r,contactKey):null;
  const dims={
    radiusL: clamp(n(r.wheelRadiusLeft, n(r.wheelRadius, 0.034)), 0.012, 0.12),
    radiusR: clamp(n(r.wheelRadiusRight, n(r.wheelRadius, 0.034)), 0.012, 0.12),
    track: clamp(n(mechanics?.track, n(r.trackWidth, 0.194)), 0.05, 0.7),
    width: clamp(n(r.bodyWidth, 0.16), 0.06, 0.6),
    depth: clamp(n(r.bodyDepth, 0.22), 0.07, 0.8),
    rpmL: clamp(n(r.motorRPMLeft, n(r.motorRPM, 180)), 20, 800),
    rpmR: clamp(n(r.motorRPMRight, n(r.motorRPM, 180)), 20, 800),
    contacts: mechanics?.mechanicalProfile?.verifiedProfile ? getRobotSupportPolygon(r).points : null,
    envelope: contactGeometry?.envelope,
    contactGeometry,
  };
  const profile={key,contactKey,dims,rangePose:r.parts?.chassis?getRobotRangeSensorPose(r):null,rangePoses:r.sensorLayoutV27!==undefined&&r.parts?.chassis?getRobotRangeSensorPosesV27(r):null,linePoints:r.parts?.chassis?getRobotLineSensorPoints(r):null,builds:(previous?.builds||0)+1};robotProfiles.set(state,profile);return profile;
}
function robotDims(state){return (robotProfiles.get(state)||refreshRobotProfile(state)).dims;}

function supportAt(state, x, z, yaw, d, reference=n(state.sim?.y)+.012) {
  const sample=contexts.get(state)?.terrainSample||createFieldSurfaceSamplerV19(state.objects||[]);
  if(d.contacts?.length===3){
    // Fit the support plane through the two driven wheels and the rear caster.
    // Iterate projected contact locations as the body tilts; the nose is not
    // allowed to lift the robot before a real rolling contact reaches the ramp.
    let pitch=n(state.sim?.pitch),roll=n(state.sim?.roll),height=0,heights=[];
    const q=new CANNON.Quaternion();
    // The axle and caster sit at different world heights on a slope. Keep
    // each contact's reachable level tied to its previous physical height;
    // a single root height would discard the higher rear deck on descent.
    // Infinity remains an explicit editor placement onto the highest support.
    q.setFromEuler(pitch,0,roll,'YXZ');
    const references=d.contacts.map(p=>reference+q.vmult(new CANNON.Vec3(p.x,p.y,p.z)).y);
    for(let iteration=0;iteration<3;iteration++){
      q.setFromEuler(pitch,0,roll,'YXZ');
      const points=d.contacts.map((p,index)=>{
        const v=q.vmult(new CANNON.Vec3(p.x,p.y,p.z)),[wx,wz]=worldXZ(v.x,v.z,{x,z,rotation:yaw});
        return {x:v.x,z:v.z,h:sample(wx,wz,references[index]),y:v.y};
      });
      heights=points.map(p=>p.h);const [a,b,c]=points,dx1=b.x-a.x,dz1=b.z-a.z,dx2=c.x-a.x,dz2=c.z-a.z,det=dx1*dz2-dx2*dz1;
      if(Math.abs(det)<1e-10)break;
      const sx=((b.h-a.h)*dz2-(c.h-a.h)*dz1)/det;
      const sz=(dx1*(c.h-a.h)-dx2*(b.h-a.h))/det;
      pitch=clamp(Math.atan(-sz),-1.05,1.05);roll=clamp(Math.atan(sx*Math.cos(pitch)),-.8,.8);
    }
    q.setFromEuler(pitch,0,roll,'YXZ');
    for(const [index,p] of d.contacts.entries()){
      const v=q.vmult(new CANNON.Vec3(p.x,p.y,p.z)),[wx,wz]=worldXZ(v.x,v.z,{x,z,rotation:yaw});
      height=Math.max(height,sample(wx,wz,references[index])-v.y);
    }
    return {height,pitch,roll,measuredContacts:true,heights};
  }
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const foreOffset = d.depth * 0.31, aftOffset = d.depth * 0.35, side = Math.min(d.track * 0.5, d.width * 0.64);
  const samplePoint = (forward, sideways) => sample(x + fx * forward + rx * sideways, z + fz * forward + rz * sideways,reference);
  const front = Math.max(samplePoint(foreOffset, -side * 0.6), samplePoint(foreOffset, side * 0.6));
  const back = samplePoint(-aftOffset, 0);
  const left = samplePoint(0, -side), right = samplePoint(0, side);
  // A support plane covers the driven axle and rear caster. The front probe
  // smooths the transition onto a slope; it is not an extra physical wheel.
  const pitch = clamp(Math.atan2(front - back, foreOffset + aftOffset), -1.05, 1.05);
  const roll = clamp(Math.atan2(right - left, side * 2), -0.8, 0.8);
  const axleHeight = (left + right) * 0.5;
  const centerProbe = sample(x,z,reference);
  return { height: Math.max(axleHeight, centerProbe), pitch, roll, front, back,heights:[left,right,back] };
}

const robotPose=s=>({x:n(s.x),y:n(s.y),z:n(s.z),yaw:n(s.yaw),pitch:n(s.pitch),roll:n(s.roll)});
/** Editor placement is one operation: x/z, actual wheel support, body attitude
 * and the saved altitude agree. Releasing a drag must not reset y to zero. */
export function placeRobotOnSurface(state,x,z,yaw=n(state.sim?.yaw),{drag=false,referenceY=Infinity}={}){
 refreshRobotProfile(state);
 const r=robotDims(state),support=state.robot?.manipulator?{height:terrainHeight(state,n(x),n(z),referenceY),pitch:0,roll:0}:supportAt(state,n(x),n(z),n(yaw),r,referenceY),s=state.sim;
 const target={x:n(x),z:n(z),yaw:n(yaw),y:support.height,pitch:support.pitch,roll:support.roll},moving=drag||heldRobots.has(state);
 const ctx=contexts.get(state)||(moving?createContext(state):null);
 if(ctx?.robotDynamic)setRobotDynamic(ctx,false);
 if(moving&&ctx){
  const from=robotPose(s);syncExternalProps(ctx,state);
  sweepEditedRobot(ctx,state,from,target,pose=>{positionRobotBody(ctx,pose);positionPusherBodies(ctx,{...state,sim:{...s,...pose}},0);});writeProps(ctx,state);ctx.worldEpoch=n(ctx.worldEpoch)+1;
 }
 Object.assign(s,target,{_verticalSpeed:0,grounded:true,fallen:false,altitude:support.height,slope:support.pitch*180/Math.PI});
 if(ctx){positionRobotBody(ctx,s);ctx.lastRobotPose={...target};ctx.robotBody.velocity.set(0,0,0);ctx.robotBody.angularVelocity.set(0,0,0);}
 return target;
}
export function beginRobotDrag(state){
 refreshRobotProfile(state);heldRobots.add(state);const ctx=contexts.get(state)||createContext(state);if(ctx.robotDynamic)setRobotDynamic(ctx,false);ctx.lastRobotPose=robotPose(state.sim);ctx.lastEditorPointerTime=n(ctx.elapsed);
}
export function endRobotDrag(state){heldRobots.delete(state);return robotPose(state.sim);}
export function getPhysicsDiagnostics(state){const ctx=contexts.get(state);return {editor:editorContactStats(ctx),profileBuilds:robotProfiles.get(state)?.builds||0,worldEpoch:n(ctx?.worldEpoch),opticalSamples:n(ctx?.opticalSamples),manipulatorColliders:[...(ctx?.manipulatorBodies?.keys()||[])],activeConstraints:ctx?.world.constraints.length||0};}

/** Minimum clearance of actual low component vertices to the field terrain.
 * This guards against a sensor or heatsink passing through a ramp; it is not
 * a suspension, traction, or dynamic tipping calculation. */
export function getTerrainClearance(state, pose=state.sim,{fixedOnly=false}={}) {
  if(!state.robot?.parts?.chassis)return {clearance:Infinity,slot:null};
  const ctx=contexts.get(state),probes=fixedOnly&&ctx?(ctx.groundProbes||=getRobotGroundProbes(state.robot)):getRobotGroundProbes(state.robot),q=new CANNON.Quaternion();
  const sample=fixedOnly?(ctx?.fixedTerrainSample||createFieldSurfaceSamplerV19((state.objects||[]).filter(o=>!isMovableFieldObject(o)))):(ctx?.terrainSample||createFieldSurfaceSamplerV19(state.objects||[]));
  q.setFromEuler(n(pose.pitch),n(pose.yaw),n(pose.roll),'YXZ');
  let clearance=Infinity,slot=null,point=null;
  for(const p of probes){
    const v=q.vmult(new CANNON.Vec3(p.x,p.y,p.z));v.x+=n(pose.x);v.y+=n(pose.y);v.z+=n(pose.z);
    const gap=v.y-sample(v.x,v.z,n(pose.y)+.012);
    if(gap<clearance){clearance=gap;slot=p.slot;point={x:v.x,y:v.y,z:v.z};}
  }
  return {clearance,slot,point};
}

function signature(state) {
  const r = robotDims(state), f = fieldSize(state);
  return (robotProfiles.get(state)||refreshRobotProfile(state)).contactKey+'\0'+JSON.stringify([f.width, f.depth, f.circle,fieldHasBorders(state.field),r.width, r.depth, r.track, r.radiusL, r.radiusR,state.robot.manipulator?.kind,state.robot.manipulator?.profile,state.robot.manipulator?.tool,state.robot.manipulator?.sensors?.distance,state.robot.manipulator?.sensors?.color, state.robot.parts?.servo, state.robot.parts?.chassis, state.robot.placements?.servo, state.robot.servoLevel, state.robot.parts?.topPlate, state.robot.parts?.standoffs, (state.objects || []).filter(o => !trackTypes.has(o.type)&&o.type!=='zone').map(o => [o.id, o.type, o.width, o.depth, o.height, o.radius, o.scale, o.mass,o.locked,o.material, ...(isMovableFieldObject(o) ? [] : [o.x, o.z, o.y, o.rotation,o.quaternion])])]);
}

function addBox(ctx, size, position, yaw = 0, material = ctx.staticMaterial,object=null) {
  const body = new CANNON.Body({ mass: 0, material, collisionFilterGroup: 1, collisionFilterMask: 2|4 });
  body.addShape(new CANNON.Box(new CANNON.Vec3(size[0] / 2, size[1] / 2, size[2] / 2)));
  body.position.set(...position); body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
  if(['wall','block','book'].includes(object?.type)&&Array.isArray(object.quaternion)&&object.quaternion.length===4&&object.quaternion.every(Number.isFinite)){body.quaternion.set(...object.quaternion);body.quaternion.normalize();}
  body.fieldObject=object; ctx.world.addBody(body); return body;
}
function centeredConvexPart(vertices,faces,halfHeight=0) {
  // Cannon expects each convex shape's own origin inside its hull. The body
  // still uses the shared nominal centre so saved poses and rendered meshes agree.
  const centre=vertices.reduce((sum,v)=>sum.map((value,i)=>value+v[i]/vertices.length),[0,0,0]);
  const shape=new CANNON.ConvexPolyhedron({vertices:vertices.map(v=>new CANNON.Vec3(v[0]-centre[0],v[1]-centre[1],v[2]-centre[2])),faces});
  return {shape,offset:new CANNON.Vec3(centre[0],centre[1]-halfHeight,centre[2])};
}
function terrainSolid(object,halfHeight=0) {
  const data=getTerrainPolyhedron(object);
  return centeredConvexPart(data.vertices,data.faces,halfHeight);
}
function configureFieldMaterials(ctx){
  ctx.fieldMaterials=new Map(Object.keys(FIELD_MATERIAL_PHYSICS).map(key=>[key,new CANNON.Material(key)]));
  const legacy=[[ctx.staticMaterial,{friction:.45,restitution:.1}],[ctx.robotMaterial,{friction:.4,restitution:.1}],[ctx.ballMaterial,{friction:.35,restitution:.55}],[ctx.canMaterial,{friction:.4,restitution:.12}]];
  for(const [key,mat] of ctx.fieldMaterials){
    const a=FIELD_MATERIAL_PHYSICS[key];
    for(const [other,b] of legacy)ctx.world.addContactMaterial(new CANNON.ContactMaterial(mat,other,{friction:Math.sqrt(a.friction*b.friction),restitution:other===ctx.staticMaterial||other===ctx.robotMaterial?a.restitution:Math.sqrt(a.restitution*b.restitution),contactEquationStiffness:1e7,contactEquationRelaxation:4}));
  }
  const entries=[...ctx.fieldMaterials];for(let i=0;i<entries.length;i++)for(let j=i;j<entries.length;j++){
    const [ka,ma]=entries[i],[kb,mb]=entries[j],a=FIELD_MATERIAL_PHYSICS[ka],b=FIELD_MATERIAL_PHYSICS[kb];
    ctx.world.addContactMaterial(new CANNON.ContactMaterial(ma,mb,{friction:Math.sqrt(a.friction*b.friction),restitution:Math.sqrt(a.restitution*b.restitution),contactEquationStiffness:1e7,contactEquationRelaxation:4}));
  }
}
function fieldBodyMaterial(ctx,object,fallback){return ctx.fieldMaterials.get(object.material)||fallback;}

function createContext(state) {
  refreshRobotProfile(state);
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0), allowSleep: true });
  world.solver.iterations = 12;
  world.solver.tolerance = 1e-7;
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.defaultContactMaterial.friction = 0.45;
  world.defaultContactMaterial.restitution = 0.15;
  const ctx = { world, key: signature(state), props: new Map(), accumulator: 0, staticMaterial: new CANNON.Material('field'), ballMaterial: new CANNON.Material('ball'), canMaterial: new CANNON.Material('can'), robotMaterial: new CANNON.Material('robot'), lineKey: '', lineSegments: [], rayResult: new CANNON.RaycastResult(),terrainSample:createFieldSurfaceSamplerV19(state.objects||[]),trackSurface:createTrackSurfaceSamplerV15(state.objects||[]),hasTerrain:(state.objects||[]).some(isFieldSupportV19) };
  ctx.manipulatorTool=state.robot.manipulator?.tool||null;
  ctx.fixedTerrainSample=createFieldSurfaceSamplerV19((state.objects||[]).filter(o=>!isMovableFieldObject(o)));
  world.addContactMaterial(new CANNON.ContactMaterial(ctx.staticMaterial, ctx.ballMaterial, { friction: 0.35, restitution: 0.55, contactEquationStiffness: 1e7, contactEquationRelaxation: 4 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ctx.staticMaterial, ctx.canMaterial, { friction: 0.4, restitution: 0.12 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ctx.robotMaterial, ctx.ballMaterial, { friction: 0.25, restitution: 0.25 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ctx.robotMaterial, ctx.canMaterial, { friction: 0.4, restitution: 0.1 }));
  world.addContactMaterial(new CANNON.ContactMaterial(ctx.robotMaterial, ctx.staticMaterial, { friction: 0.3, restitution: 0.03 }));
  configureFieldMaterials(ctx);
  ctx.rollingWheelMaterial=new CANNON.Material('rolling-wheel');
  // The wheels share the chassis rigid body, so Coulomb friction here would
  // act as a locked brake. Traction is supplied at the real wheel contacts by
  // driveDynamicRobot; body damping accounts for passive rolling losses.
  world.addContactMaterial(new CANNON.ContactMaterial(ctx.rollingWheelMaterial,ctx.staticMaterial,{friction:0,restitution:.02}));
  for(const [key,other]of ctx.fieldMaterials)world.addContactMaterial(new CANNON.ContactMaterial(ctx.rollingWheelMaterial,other,{friction:0,restitution:Math.sqrt(.18*FIELD_MATERIAL_PHYSICS[key].restitution)}));
  const f = fieldSize(state);
  const floorSize=fieldHasBorders(state.field)?Math.max(f.width,f.depth):Math.max(20,f.width+4,f.depth+4);
  const ground=addBox(ctx, [floorSize, 0.1, floorSize], [0, -0.05, 0]);ground.ignoreRangeSensor=true;ctx.groundBody=ground;
  if(fieldHasBorders(state.field)&&!f.circle)for (const sign of [-1, 1]) {
    addBox(ctx, [0.04, 0.2, f.depth + 0.08], [sign * (f.width / 2 + 0.02), 0.08, 0]);
    addBox(ctx, [f.width + 0.08, 0.2, 0.04], [0, 0.08, sign * (f.depth / 2 + 0.02)]);
  }
  if(fieldHasBorders(state.field)&&f.circle){const count=64,radius=f.diameter/2+.015;for(let i=0;i<count;i++){const a=i/count*TAU;addBox(ctx,[radius*TAU/count+.006,.2,.03],[Math.sin(a)*radius,.08,Math.cos(a)*radius],a);}}
  for (const o of state.objects || []) {
    if(trackTypes.has(o.type)||o.type==='zone')continue;
    const supported=['ball','can','wall','block','book','brick','cup','ramp','hill','platform','arch'].includes(o.type);if(!supported)continue;
    const d=dimensions(o),half=d.height/2,movable=isMovableFieldObject(o);
    const body=new CANNON.Body({mass:movable?clamp(n(o.mass,.1),.0001,FIELD_MASS_LIMIT):0,material:fieldBodyMaterial(ctx,o,o.type==='ball'?ctx.ballMaterial:movable?ctx.canMaterial:ctx.staticMaterial),collisionFilterGroup:movable?2:1,collisionFilterMask:movable?1|2|4:2|4,linearDamping:.08,angularDamping:o.type==='ball'?.08:.2,sleepSpeedLimit:.018,sleepTimeLimit:.8});
    if(o.type==='ball')body.addShape(new CANNON.Sphere(d.radius));
    else if(o.type==='can')body.addShape(new CANNON.Cylinder(d.radius,d.radius,d.height,24));
    else if(isTerrainType(o.type)){const part=terrainSolid(o,half);body.addShape(part.shape,part.offset);}
    else if(o.type==='arch'){
      const t=Math.min(.035*d.scale,d.width*.2);
      for(const side of [-1,1])body.addShape(new CANNON.Box(new CANNON.Vec3(t/2,d.height*.39,d.depth/2)),new CANNON.Vec3(side*(d.width-t)/2,d.height*.39-half,0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(d.width/2,d.height*.11,d.depth/2)),new CANNON.Vec3(0,d.height*.89-half,0));
    }else if(o.type==='cup'){
      for(const p of cupCollisionParts(o)){
        if(p.kind==='convex'){const part=centeredConvexPart(p.vertices,p.faces,half);body.addShape(part.shape,part.offset);}
        else if(p.kind==='cylinder')body.addShape(new CANNON.Cylinder(p.radius*Math.max(p.scale[0],p.scale[2]),p.radius*Math.max(p.scale[0],p.scale[2]),p.height*p.scale[1],p.segments),new CANNON.Vec3(p.position[0],p.position[1]-half,p.position[2]));
        else if(p.kind==='sphere')body.addShape(new CANNON.Sphere(p.radius*Math.max(...p.scale)),new CANNON.Vec3(p.position[0],p.position[1]-half,p.position[2]));
      }
    }else body.addShape(new CANNON.Box(new CANNON.Vec3(d.width/2,d.height/2,d.depth/2)));
    body.fieldObject=o;
    const posed=Array.isArray(o.physicsPosition)||Array.isArray(o.quaternion),placed=movable&&!posed&&['ball','can'].includes(o.type)?seatedObjectPosition(state,o,n(o.x),n(o.z),{preserveElevation:true}):o;
    body.position.set(n(o.x),n(placed.y)+half,n(o.z));body.quaternion.set(...fieldQuaternion(o));body.quaternion.normalize();
    body.velocity.set(n(o.vx),n(o.vy),n(o.vz));world.addBody(body);
    if(movable)ctx.props.set(o.id,{body,half,last:null});
  }
  // Cannon selects shape materials only when both contacting shapes have one.
  // Mirror each field body's material so wheel rolling contacts can use their
  // own lower rolling friction while chassis/prop contacts keep theirs.
  for(const body of world.bodies)for(const shape of body.shapes)shape.material||=body.material;
  const r = robotDims(state), robotHeight = Math.max(0.075, Math.max(r.radiusL, r.radiusR) * 1.7),geometry=r.contactGeometry;
  const armBase=state.robot.manipulator?getManipulatorCollisionBoxes(state.robot).find(p=>p.id==='arm-base'):null;
  ctx.robotHalfHeight = robotHeight / 2;ctx.robotCenter=new CANNON.Vec3(...(armBase?.center||geometry?.center||[0,robotHeight/2+.006,0]));ctx.robotMass=geometry?.mass||.6;
  ctx.robotBody = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0, allowSleep:false, sleepSpeedLimit:.001, linearDamping:.08,angularDamping:.14, material: ctx.robotMaterial, collisionFilterGroup: 4, collisionFilterMask: 2 });
  if(geometry?.parts?.length)for(const part of geometry.parts){
   let shape,q=new CANNON.Quaternion();
   if(part.kind==='sphere'){shape=new CANNON.Sphere(part.radius);if(part.slot==='caster')shape.material=ctx.rollingWheelMaterial;}
   else if(part.kind==='wheel'){shape=new CANNON.Cylinder(part.radius,part.radius,part.width,20);shape.material=ctx.rollingWheelMaterial;q.setFromEuler(0,n(part.yaw),Math.PI/2,'YXZ');}
   else shape=new CANNON.Box(new CANNON.Vec3(...part.size.map(v=>v/2)));
   shape.robotSlot=part.slot;ctx.robotBody.addShape(shape,new CANNON.Vec3(...part.center).vsub(ctx.robotCenter),q);
  }else ctx.robotBody.addShape(new CANNON.Box(new CANNON.Vec3(...(armBase?armBase.size.map(v=>v/2):[Math.max(r.width,r.track+.022)/2,robotHeight/2,r.depth/2]))));
  world.addBody(ctx.robotBody);
  positionRobotBody(ctx, state.sim);
  ctx.lastRobotPose=robotPose(state.sim);
  createPusherBodies(ctx, state);
  ctx.fixedPusherBodies=world.bodies.filter(body=>body.type===CANNON.Body.STATIC);
  for(const {body} of ctx.props.values())body.addEventListener('collide',event=>{
    const contact=event.contact,speed=Math.abs(contact.getImpactVelocityAlongNormal());
    if(speed<.07)return;
    const point=contact.bi.position.vadd(contact.ri),other=event.body,object=body.fieldObject;
    emitFieldExperienceEvent(state,'impact',{strength:clamp(speed/1.2,.06,1),position:[point.x,point.y,point.z],objectId:object?.id,material:object?.material,
      key:`impact:${Math.min(body.id,other.id)}:${Math.max(body.id,other.id)}`,interval:.24});
  });
  contexts.set(state, ctx); return ctx;
}

function positionRobotBody(ctx, sim) {
  ctx.robotBody.quaternion.setFromEuler(n(sim.pitch), n(sim.yaw), n(sim.roll), 'YXZ');
  const center=ctx.robotBody.quaternion.vmult(ctx.robotCenter);
  ctx.robotBody.position.set(n(sim.x)+center.x,n(sim.y)+center.y,n(sim.z)+center.z);
  ctx.robotBody.aabbNeedsUpdate = true;
}
function setRobotDynamic(ctx,enabled){
 const body=ctx.robotBody;ctx.robotDynamic=enabled;body.type=enabled?CANNON.Body.DYNAMIC:CANNON.Body.KINEMATIC;body.mass=enabled?ctx.robotMass:0;
 body.collisionFilterMask=enabled?1|2:2;body.updateMassProperties();body.wakeUp();body.aabbNeedsUpdate=true;ctx.robotRestTime=0;
}
function rotationVelocity(from,to,dt,max=Infinity){
 const delta=to.mult(from.conjugate());if(delta.w<0){delta.x=-delta.x;delta.y=-delta.y;delta.z=-delta.z;delta.w=-delta.w;}delta.w=clamp(delta.w,-1,1);
 const [axis,angle]=delta.toAxisAngle(),speed=Math.min(max,n(angle)/Math.max(dt,1e-9));return speed>1e-8?axis.scale(speed):new CANNON.Vec3();
}
function setRobotMotion(ctx,from,to,dt,maxSpeed=Infinity){
 positionRobotBody(ctx,to);const target=ctx.robotBody.position.clone(),q=ctx.robotBody.quaternion.clone();positionRobotBody(ctx,from);
 const velocity=target.vsub(ctx.robotBody.position).scale(1/Math.max(dt,1e-9));if(velocity.length()>maxSpeed)velocity.scale(maxSpeed/velocity.length(),velocity);
 ctx.robotBody.velocity.copy(velocity);ctx.robotBody.angularVelocity.copy(rotationVelocity(ctx.robotBody.quaternion,q,dt,12));ctx.robotBody.wakeUp();
}
function poseFromRobotBody(ctx){
 const body=ctx.robotBody,q=body.quaternion,center=q.vmult(ctx.robotCenter),position=body.position.vsub(center);
 const pitch=Math.asin(clamp(2*(q.w*q.x-q.y*q.z),-1,1));
 const yaw=Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));
 const roll=Math.atan2(2*(q.x*q.y+q.w*q.z),1-2*(q.x*q.x+q.z*q.z));
 return{x:position.x,y:position.y,z:position.z,yaw,pitch,roll};
}
function beginRobotFall(ctx,state,velocity={x:0,y:0,z:0}){
 if(ctx.robotDynamic||heldRobots.has(state))return;
 positionRobotBody(ctx,state.sim);setRobotDynamic(ctx,true);
 ctx.robotBody.velocity.set(n(velocity.x),n(velocity.y,n(state.sim._verticalSpeed)),n(velocity.z));ctx.robotBody.angularVelocity.set(0,0,0);
 state.sim.grounded=false;state.sim.status='Падение';
}
function supportHasDrop(support,r){
 const heights=support.heights||[];return heights.length>1&&Math.max(...heights)-Math.min(...heights)>Math.max(.055,Math.min(r.radiusL,r.radiusR)*1.8);
}
function preparePassiveRobot(ctx,state,dt){
 if(state.robot.manipulator||ctx.robotDynamic||heldRobots.has(state))return;
 const s=state.sim,r=robotDims(state),support=supportAt(state,s.x,s.z,s.yaw,r),oldY=n(s.y);
 if(oldY>support.height+.012||supportHasDrop(support,r)){beginRobotFall(ctx,state);return;}
 Object.assign(s,{y:support.height,pitch:support.pitch,roll:support.roll,grounded:true,fallen:false,_verticalSpeed:0,altitude:support.height,slope:support.pitch*180/Math.PI});positionRobotBody(ctx,s);
 ctx.robotBody.velocity.set(0,0,0);ctx.robotBody.angularVelocity.set(0,0,0);
}
function finishDynamicRobot(ctx,state,dt){
 if(!ctx.robotDynamic)return;
 const body=ctx.robotBody,s=state.sim,pose=poseFromRobotBody(ctx);Object.assign(s,pose);
 s.altitude=s.y;s.slope=s.pitch*180/Math.PI;s._verticalSpeed=body.velocity.y;s.speed=Math.hypot(body.velocity.x,body.velocity.z);
 const touching=ctx.world.contacts.some(c=>c.enabled&&(c.bi===body?-c.ni.y:c.bj===body?c.ni.y:0)>.35),r=robotDims(state),support=supportAt(state,s.x,s.z,s.yaw,r);
 const supportQ=new CANNON.Quaternion();supportQ.setFromEuler(support.pitch,s.yaw,support.roll,'YXZ');
 const supportUp=supportQ.vmult(new CANNON.Vec3(0,1,0)),bodyUp=body.quaternion.vmult(new CANNON.Vec3(0,1,0));
 // Landing upright on an incline is not an overturn. Judge the body's up
 // axis against the accessible support plane, rather than world horizontal.
 const alignment=bodyUp.dot(supportUp),upright=alignment>Math.cos(.16);
 // A small transient lean while a landing settles is not an overturned body.
 // The stricter alignment above is only the handover to supported driving.
 s.grounded=touching;s.fallen=touching&&alignment<Math.cos(Math.PI/3);s.status=s.fallen?'Робот опрокинут':touching?'Приземление':'Падение';
 if(touching&&upright&&body.velocity.length()<.14&&body.angularVelocity.length()<.7)ctx.robotRestTime=n(ctx.robotRestTime)+dt;else ctx.robotRestTime=0;
 if(ctx.robotRestTime>.12){
  if(!supportHasDrop(support,r)&&Math.abs(support.height-s.y)<.008){
   setRobotDynamic(ctx,false);Object.assign(s,{y:support.height,pitch:support.pitch,roll:support.roll,grounded:true,fallen:false,_verticalSpeed:0});positionRobotBody(ctx,s);body.velocity.set(0,0,0);body.angularVelocity.set(0,0,0);
  }
 }
 ctx.lastRobotPose=robotPose(s);
}
// During a ledge transition only wheels that still touch a solid support can
// transmit a motor force. In flight the wheels spin without moving the body.
function driveDynamicRobot(ctx,state,leftSpeed,rightSpeed,r){
 const body=ctx.robotBody,contacts=new Map();
 for(const c of ctx.world.contacts){
  if(!c.enabled)continue;const mine=c.bi===body,other=c.bj===body;
  if(!mine&&!other)continue;
  const shape=body.shapes.includes(c.si)?c.si:c.sj,normal=mine?c.ni.negate():c.ni.clone(),slot=shape?.robotSlot;
  if(!['wheelLeft','wheelRight'].includes(slot)||normal.y<.35)continue;
  const support=mine?c.bj:c.bi;if(['ball','can'].includes(support.fieldObject?.type))continue;
  contacts.set(slot,{point:(mine?c.ri:c.rj).clone(),normal});
 }
 for(const [slot,{point,normal}]of contacts){
  const forward=body.quaternion.vmult(new CANNON.Vec3(0,0,-1));forward.vsub(normal.scale(forward.dot(normal)),forward);forward.normalize();
  const velocity=body.angularVelocity.cross(point).vadd(body.velocity),target=slot==='wheelLeft'?leftSpeed:rightSpeed;
  const force=clamp((target-velocity.dot(forward))*ctx.robotMass*50/2,-ctx.robotMass*9.81*.55,ctx.robotMass*9.81*.55);
  const centre=r.contactGeometry?.parts.find(p=>p.slot===slot)?.center;
  const axle=centre?body.quaternion.vmult(new CANNON.Vec3(...centre).vsub(ctx.robotCenter)):point;
  body.applyForce(forward.scale(force),axle);
 }
}
/** Keep the public/control clock at 120 Hz, but subdivide fast rigid motion
 * before a small object crosses an entire contact skin in one solve. */
function stepPhysicsWorld(ctx,state,dt){
 let speed=ctx.robotDynamic?ctx.robotBody.velocity.length()+ctx.robotBody.angularVelocity.length()*ctx.robotBody.boundingRadius:0;
 for(const {body}of ctx.props.values())if(body.type===CANNON.Body.DYNAMIC&&body.sleepState!==CANNON.Body.SLEEPING){speed=Math.max(speed,body.velocity.length()+body.angularVelocity.length()*Math.min(body.boundingRadius,.2));ctx.worldEpoch=n(ctx.worldEpoch)+1;}
 const steps=clamp(Math.ceil(speed*dt/.003),1,8),subDt=dt/steps;
 for(let i=0;i<steps;i++){
  if(i>0&&ctx.robotDynamic&&ctx.dynamicDrive)driveDynamicRobot(ctx,state,...ctx.dynamicDrive);
  ctx.world.step(subDt);applyRollingResistance(ctx,subDt);
 }
}
// The single pushing arm is a kinematic collision body, driven by exactly the
// same robot-local pose as their visible geometry. No artwork-only animation.
function createManipulatorBodies(ctx,state){
 ctx.manipulatorBodies=new Map();
 for(const spec of getManipulatorCollisionBoxes(state.robot)){
  if(spec.id==='arm-base')continue;
  const body=new CANNON.Body({type:CANNON.Body.KINEMATIC,mass:0,allowSleep:false,material:ctx.robotMaterial,collisionFilterGroup:4,collisionFilterMask:2});
  for(const contact of spec.contactBoxes||[{size:spec.size,center:[0,0,0]}])body.addShape(new CANNON.Box(new CANNON.Vec3(...contact.size.map(v=>v/2))),new CANNON.Vec3(...contact.center),new CANNON.Quaternion(...(contact.quaternion||[0,0,0,1])));
  ctx.world.addBody(body);ctx.manipulatorBodies.set(spec.id,{body,initialized:false});
 }
 positionManipulatorBodies(ctx,state,0);
}
function positionManipulatorBodies(ctx,state,dt){
 if(!ctx.manipulatorBodies?.size)return;
 const rootQ=new CANNON.Quaternion();rootQ.setFromEuler(n(state.sim.pitch),n(state.sim.yaw),n(state.sim.roll),'YXZ');
 const rootP=new CANNON.Vec3(n(state.sim.x),n(state.sim.y),n(state.sim.z));
 for(const spec of getManipulatorCollisionBoxes(state.robot)){
  const item=ctx.manipulatorBodies.get(spec.id);if(!item)continue;
  const body=item.body,p=rootQ.vmult(new CANNON.Vec3(...spec.center)).vadd(rootP),q=rootQ.mult(new CANNON.Quaternion(...spec.quaternion));
  if(dt>0&&item.initialized){body.velocity.copy(p.vsub(body.position).scale(1/dt));body.angularVelocity.copy(rotationVelocity(body.quaternion,q,dt));}
  else{body.position.copy(p);body.quaternion.copy(q);body.velocity.set(0,0,0);body.angularVelocity.set(0,0,0);}
  body.aabbNeedsUpdate=true;body.wakeUp();item.initialized=true;
 }
}
function createPusherBodies(ctx, state) {
  ctx.pushers=[];
  if(state.robot.manipulator){createManipulatorBodies(ctx,state);return;}
  if(!state.robot.parts?.servo)return;
  const pose=pusherPoseAt(ctx,state,n(state.sim.servoAngle,state.robot.servoAngle));
  if(!pose?.active)return;
  for(const key of ['arm','bar']) {
    const shape=pose[key];if(!shape?.halfExtents)continue;
    const half=shape.halfExtents;
    // A servo may wait motionless for minutes before the next command. A
    // sleeping kinematic body would remain visually animated but miss contacts.
    const body=new CANNON.Body({type:CANNON.Body.KINEMATIC,mass:0,allowSleep:false,sleepSpeedLimit:.001,material:ctx.robotMaterial,collisionFilterGroup:4,collisionFilterMask:2});
    body.addShape(new CANNON.Box(new CANNON.Vec3(half.x,half.y,half.z)));
    ctx.world.addBody(body);ctx.pushers.push({key,body,initialized:false});
  }
  positionPusherBodies(ctx,state,0);
}
function pusherPoseAt(ctx,state,angle){
  ctx.pusherPoses||=new Map();
  if(ctx.pusherPoses.has(angle))return ctx.pusherPoses.get(angle);
  const pose=getRobotPusherPose(state.robot,angle);ctx.pusherPoses.set(angle,pose);
  if(ctx.pusherPoses.size>64)ctx.pusherPoses.delete(ctx.pusherPoses.keys().next().value);
  return pose;
}
function positionPusherBodies(ctx,state,dt) {
  positionManipulatorBodies(ctx,state,dt);
  if(!ctx.pushers?.length)return;
  const pose=pusherPoseAt(ctx,state,n(state.sim.servoAngle,state.robot.servoAngle));
  if(!pose?.active)return;
  const robotQ=new CANNON.Quaternion();robotQ.setFromEuler(n(state.sim.pitch),n(state.sim.yaw),n(state.sim.roll),'YXZ');
  for(const item of ctx.pushers) {
    const shape=pose[item.key],localQ=new CANNON.Quaternion();if(!shape)continue;
    const target=robotPoint(state,[shape.center.x,shape.center.y,shape.center.z]);
    localQ.setFromAxisAngle(new CANNON.Vec3(0,1,0),n(shape.yaw));
    const targetQ=robotQ.mult(localQ),body=item.body;
    if(dt>0&&item.initialized) {
      body.velocity.set((target.x-body.position.x)/dt,(target.y-body.position.y)/dt,(target.z-body.position.z)/dt);
      const delta=targetQ.mult(body.quaternion.conjugate());
      if(delta.w<0){delta.x=-delta.x;delta.y=-delta.y;delta.z=-delta.z;delta.w=-delta.w;}
      delta.w=clamp(delta.w,-1,1);
      const [axis,angle]=delta.toAxisAngle();
      const speed=Number.isFinite(angle)?angle/dt:0;
      if(speed>1e-9&&[axis.x,axis.y,axis.z].every(Number.isFinite))body.angularVelocity.set(axis.x*speed,axis.y*speed,axis.z*speed);else body.angularVelocity.set(0,0,0);
    }else{
      body.position.copy(target);body.quaternion.copy(targetQ);body.velocity.set(0,0,0);body.angularVelocity.set(0,0,0);
    }
    item.initialized=true;body.aabbNeedsUpdate=true;body.wakeUp();
  }
}
/** Cannon moves dynamic props out of the way of a kinematic arm, but does not
 * stop that arm against static geometry. Sweep the *same* oriented collision
 * boxes before accepting a new angle. A small binary search lands on the
 * surface instead of tunnelling through thin walls or teleporting the robot. */
function pusherFixedContacts(ctx,state,angle){
  if(!ctx.pushers?.length)return [];
  const pose=pusherPoseAt(ctx,state,angle);if(!pose?.active)return [];
  const robotQ=new CANNON.Quaternion();robotQ.setFromEuler(n(state.sim.pitch),n(state.sim.yaw),n(state.sim.roll),'YXZ');
  const contacts=[];
  for(const item of ctx.pushers){
    const part=pose[item.key];if(!part)continue;
    const box=item.body.shapes[0],hull=box.convexPolyhedronRepresentation,position=robotPoint(state,[part.center.x,part.center.y,part.center.z]),localQ=new CANNON.Quaternion();
    localQ.setFromAxisAngle(new CANNON.Vec3(0,1,0),part.yaw);
    const quaternion=robotQ.mult(localQ),min=new CANNON.Vec3(),max=new CANNON.Vec3();box.calculateWorldAABB(position,quaternion,min,max);
    for(const body of ctx.fixedPusherBodies||[]){
      if(!body.collisionResponse)continue;
      if(body.aabbNeedsUpdate)body.updateAABB();
      const aabb=body.aabb;
      if(max.x<aabb.lowerBound.x||min.x>aabb.upperBound.x||max.y<aabb.lowerBound.y||min.y>aabb.upperBound.y||max.z<aabb.lowerBound.z||min.z>aabb.upperBound.z)continue;
      let deepest=0;
      for(let i=0;i<body.shapes.length;i++){
        const shape=body.shapes[i],otherPosition=body.quaternion.vmult(body.shapeOffsets[i]);otherPosition.vadd(body.position,otherPosition);
        const otherQ=body.quaternion.mult(body.shapeOrientations[i]);
        if(position.distanceTo(otherPosition)>box.boundingSphereRadius+shape.boundingSphereRadius)continue;
        let depth=0;
        if(shape instanceof CANNON.Sphere){
          const local=quaternion.conjugate().vmult(otherPosition.vsub(position)),half=box.halfExtents;
          const distance=Math.hypot(local.x-clamp(local.x,-half.x,half.x),local.y-clamp(local.y,-half.y,half.y),local.z-clamp(local.z,-half.z,half.z));depth=shape.radius-distance;
        }else{
          const otherHull=shape instanceof CANNON.Box?shape.convexPolyhedronRepresentation:shape instanceof CANNON.ConvexPolyhedron?shape:null;
          if(!otherHull)continue;
          const axis=new CANNON.Vec3();
          if(hull.findSeparatingAxis(otherHull,position,quaternion,otherPosition,otherQ,axis))depth=hull.testSepAxis(axis,otherHull,position,quaternion,otherPosition,otherQ)||0;
        }
        deepest=Math.max(deepest,depth);
      }
      if(deepest>1e-7)contacts.push({body,depth:deepest,position});
    }
  }
  return contacts;
}
function pusherBlockingContact(ctx,state,angle,baseline=[]){
  const contacts=pusherFixedContacts(ctx,state,angle);if(!contacts.length)return null;
  const previous=typeof baseline==='function'?baseline():baseline;
  return contacts.find(contact=>{
    const old=previous.filter(item=>item.body===contact.body).reduce((depth,item)=>Math.max(depth,item.depth),0);
    // If an author dragged a wall into the arm, permit retraction out of the
    // overlap. Never deepen it or jump the whole robot to an invented pose.
    return contact.depth>(old>1e-4?old-1e-6:5e-6);
  });
}
function stepServo(ctx,state,dt,commands) {
  const sim=state.sim,target=clamp(n(state.robot.servoAngle),SERVO_RANGE.min,SERVO_RANGE.max);
  sim.servoAngle=clamp(n(sim.servoAngle,target),SERVO_RANGE.min,SERVO_RANGE.max);
  const wasBlocked=sim.servoBlocked,previousBlock=sim.servoBlockedBy;
  sim.servoRequestedAngle=target;sim.servoBlocked=false;sim.servoBlockedBy=null;
  if(!state.robot.parts?.servo||commands.powered===false||state.robot.powerSwitchOn===false||state.robot.accessoryPowerOn===false)return;
  const difference=clamp(target-sim.servoAngle,-120*dt,120*dt);
  if(Math.abs(difference)<1e-8)return;
  const count=Math.max(1,Math.ceil(Math.abs(difference)/.5)),increment=difference/count;
  for(let i=0;i<count;i++){
    const current=sim.servoAngle,next=current+increment;let previous=null;
    const baseline=()=>previous||=pusherFixedContacts(ctx,state,current),contact=pusherBlockingContact(ctx,state,next,baseline);
    if(!contact){sim.servoAngle=next;continue;}
    let low=0,high=1;
    for(let j=0;j<12;j++){const mid=(low+high)/2;if(pusherBlockingContact(ctx,state,current+increment*mid,baseline))high=mid;else low=mid;}
    sim.servoAngle=current+increment*low;sim.servoBlocked=true;
    sim.servoBlockedBy=contact.body.fieldObject?.id||(contact.body.ignoreRangeSensor?'floor':'field-border');
    if(!wasBlocked||previousBlock!==sim.servoBlockedBy)emitFieldExperienceEvent(state,'impact',{strength:.28,position:[contact.position.x,contact.position.y,contact.position.z],objectId:sim.servoBlockedBy,material:contact.body.fieldObject?.material,key:`servo:${sim.servoBlockedBy}`,interval:.3});
    break;
  }
}

function emitSlidingContacts(ctx,state){
  if(state.view?.sound===false)return;
  const emitted=new Set();
  for(const contact of ctx.world.contacts){
    const body=[contact.bi,contact.bj].find(item=>item.mass>0&&item.fieldObject&&item.fieldObject.type!=='ball');
    if(!body||emitted.has(body.id))continue;
    const relative=contact.bi.velocity.vsub(contact.bj.velocity),normalSpeed=relative.dot(contact.ni),tangent=Math.sqrt(Math.max(0,relative.lengthSquared()-normalSpeed*normalSpeed));
    if(tangent<.055)continue;
    const object=body.fieldObject;emitted.add(body.id);
    emitFieldExperienceEvent(state,'slide',{strength:clamp(tangent/.55,.05,1),position:[body.position.x,body.position.y,body.position.z],objectId:object.id,material:object.material,key:`slide:${object.id}`,interval:.28});
  }
}

function syncExternalProps(ctx, state) {
  for (const o of state.objects || []) {
    const p = ctx.props.get(o.id); if (!p) continue;
    const held=heldProps.get(state)?.has(o.id)===true;
    p.body.type=held?CANNON.Body.KINEMATIC:CANNON.Body.DYNAMIC;p.body.collisionResponse=!held;
    const now = [n(o.x), n(o.y), n(o.z), n(o.rotation),...fieldQuaternion(o)];
    if (held||(p.last && now.some((v, i) => Math.abs(v - p.last[i]) > 1e-7))) {
      ctx.worldEpoch=n(ctx.worldEpoch)+1;
      p.body.position.set(now[0], now[1] + p.half, now[2]);
      p.body.quaternion.set(...fieldQuaternion(o));p.body.quaternion.normalize();
      p.body.velocity.set(n(o.vx), n(o.vy), n(o.vz)); p.body.angularVelocity.set(0, 0, 0); p.body.aabbNeedsUpdate = true; p.body.wakeUp();
    }
    p.last = now;
  }
}
function writeProps(ctx, state) {
  for (const o of state.objects || []) {
    const p = ctx.props.get(o.id); if (!p) continue;
    const b = p.body;
    o.x = b.position.x; o.z = b.position.z; o.y = b.position.y - p.half;
    o.vx = b.velocity.x; o.vy = b.velocity.y; o.vz = b.velocity.z;
    o.physicsPosition = [b.position.x, b.position.y, b.position.z];
    o.quaternion = [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w];
    o.outOfArena=!insideField(state.field,b.position.x,b.position.z,-(o.type==='ball'?dimensions(o).radius:0));
    p.last = [o.x, o.y, o.z, n(o.rotation),...fieldQuaternion(o)];
  }
  if((state.objects||[]).some(o=>isFieldSupportV19(o)&&isMovableFieldObject(o))){ctx.terrainSample=createFieldSurfaceSamplerV19(state.objects);ctx.trackSurface=createTrackSurfaceSamplerV15(state.objects);}
}

/** Approximate rolling losses caused by surface deformation, separate from
 * Coulomb sliding friction. This acts only on a supported ball, not in flight.
 * Deceleration is coefficient × gravity, so mass alone cannot slow a ball. */
function applyRollingResistance(ctx,dt){
 const supported=new Map();
 for(const contact of ctx.world.contacts){
  if(!contact.enabled||Math.abs(contact.ni.y)<.45)continue;
  for(const body of [contact.bi,contact.bj])if(body.fieldObject?.type==='ball'&&body.type===CANNON.Body.DYNAMIC)supported.set(body,contact.ni);
 }
 for(const [body,normal]of supported){
  const object=body.fieldObject,profile=FIELD_MATERIAL_PHYSICS[object.material]||FIELD_MATERIAL_PHYSICS.plastic;
  const coefficient=object.surfaceType==='synthetic-leather'&&object.material==='rubber'?.01:profile.rollingResistance;
  const normalSpeed=body.velocity.dot(normal),tangent=body.velocity.vsub(normal.scale(normalSpeed)),speed=tangent.length();
  if(speed<1e-7)continue;
  const factor=Math.max(0,1-coefficient*9.81*dt/speed);
  body.velocity.vsub(tangent.scale(1-factor),body.velocity);
  // Preserve the no-slip relationship of the rolling axes. Free spin about
  // the contact normal is left to the ordinary angular damping/contact model.
  const spin=normal.scale(body.angularVelocity.dot(normal)),rolling=body.angularVelocity.vsub(spin);
  body.angularVelocity.vsub(rolling.scale(1-factor),body.angularVelocity);
 }
}

function circleRect(x, z, radius, rect) {
  const p = localXZ(x, z, rect), dx = p.x - clamp(p.x, -rect.width / 2, rect.width / 2), dz = p.z - clamp(p.z, -rect.depth / 2, rect.depth / 2);
  return Math.hypot(dx, dz) < radius - 1e-6;
}
function circularColliderEnvelope(r){
  if(r.circularEnvelope)return r.circularEnvelope;
  const min={x:Infinity,y:Infinity,z:Infinity},max={x:-Infinity,y:-Infinity,z:-Infinity};
  const include=(center,half)=>{for(const [i,axis]of ['x','y','z'].entries()){min[axis]=Math.min(min[axis],center[i]-half[i]);max[axis]=Math.max(max[axis],center[i]+half[i]);}};
  for(const part of r.contactGeometry?.parts||[]){
    let half;
    if(part.kind==='sphere')half=[part.radius,part.radius,part.radius];
    else if(part.kind==='wheel'){const c=Math.abs(Math.cos(part.yaw||0)),s=Math.abs(Math.sin(part.yaw||0));half=[c*part.width/2+s*part.radius,part.radius,s*part.width/2+c*part.radius];}
    else half=part.size.map(value=>value/2);
    include(part.center,half);
  }
  if(!Number.isFinite(min.x))include([0,Math.max(.075,Math.max(r.radiusL,r.radiusR)*1.7)/2+.006,0],[Math.max(r.width,r.track+.022)/2,Math.max(.075,Math.max(r.radiusL,r.radiusR)*1.7)/2,r.depth/2]);
  const corners=[];for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])corners.push(new CANNON.Vec3(x,y,z));
  // Every body collider lies inside this local box. A rigid transform keeps
  // that inclusion, and a convex circular field contains the box whenever it
  // contains all eight vertices. Cache only local geometry, never a world pose.
  return r.circularEnvelope=corners;
}
function robotBlocked(state, x, z, y, yaw, r, support=null,dt=0) {
  const margin = Math.max(r.width / 2, r.track / 2 + 0.012), f = fieldSize(state),bottom=y+n(r.envelope?.min.y),top=y+n(r.envelope?.max.y,Math.max(r.radiusL,r.radiusR)*2+.06);
  const halfX = Math.abs(Math.cos(yaw)) * margin + Math.abs(Math.sin(yaw)) * r.depth / 2;
  const halfZ = Math.abs(Math.sin(yaw)) * margin + Math.abs(Math.cos(yaw)) * r.depth / 2;
  if(fieldHasBorders(state.field)){
    if(f.circle){
      const blend=1-Math.exp(-dt*25),pitch=support?(support.measuredContacts?support.pitch:n(state.sim.pitch)+(support.pitch-n(state.sim.pitch))*blend):n(state.sim.pitch),roll=support?(support.measuredContacts?support.roll:n(state.sim.roll)+(support.roll-n(state.sim.roll))*blend):n(state.sim.roll),q=new CANNON.Quaternion();
      q.setFromEuler(pitch,yaw,roll,'YXZ');
      for(const corner of circularColliderEnvelope(r)){const point=q.vmult(corner);if(Math.hypot(x+point.x,z+point.z)>f.diameter/2)return true;}
    }
    else if (Math.abs(x) > f.width / 2 - halfX || Math.abs(z) > f.depth / 2 - halfZ) return true;
  }
  // Two discs approximate the chassis footprint and permit passing through an arch.
  const radius = margin, extension = Math.max(0, r.depth / 2 - radius * 0.72);
  const points = [-extension, 0, extension].map(t => [x - Math.sin(yaw) * t, z - Math.cos(yaw) * t]);
  for (const o of state.objects || []) {
    if(isMovableFieldObject(o))continue;
    const d = dimensions(o); let rects = [];
    if(['wall','block','book','brick','cup'].includes(o.type)){
      let base=n(o.y),height=d.height,rect={...o,width:d.width,depth:d.depth};
      if(Array.isArray(o.quaternion)&&o.quaternion.length===4){
        const q=new CANNON.Quaternion(...o.quaternion),extent={x:0,y:0,z:0};q.normalize();
        for(const x of [-d.width/2,d.width/2])for(const y of [-d.height/2,d.height/2])for(const z of [-d.depth/2,d.depth/2]){const v=q.vmult(new CANNON.Vec3(x,y,z));for(const key of ['x','y','z'])extent[key]=Math.max(extent[key],Math.abs(v[key]));}
        base+=d.height/2-extent.y;height=extent.y*2;rect={...o,width:extent.x*2,depth:extent.z*2,rotation:0};
      }
      if(bottom<base+height-.005&&top>base)rects=[rect];
    }
    if (o.type === 'arch' && bottom < n(o.y) + d.height && top > n(o.y)) {
      const t = Math.min(.035 * n(o.scale, 1), d.width * .2);
      rects = [-1, 1].map(sign => { const [xx, zz] = worldXZ(sign * (d.width - t) / 2, 0, o); return { x: xx, z: zz, width: t, depth: d.depth, rotation: n(o.rotation) }; });
      if (top > n(o.y) + d.height * .78) rects.push({ ...o, width: d.width, depth: d.depth });
    }
    if(isTerrainType(o.type) && n(o.y)>y+.012 && top>n(o.y))rects.push({...o,width:d.width,depth:d.depth});
    if (rects.some(rect => points.some(([xx, zz]) => circleRect(xx, zz, radius, rect)))) return true;
  }
  return false;
}

function sensorMount(state, slot) {
  const r = robotDims(state), robot = state.robot || {};
  const options = robot.parts?.[slot] ? getRobotPlacementOptions(robot, slot) : null;
  const fallback = slot === 'lineSensor'
    ? { x: 0, y: .008, z: -r.depth * .43, rotation: 0, deck: 'underside' }
    : { x: 0, y: Math.max(r.radiusL, r.radiusR) + .04, z: -r.depth * .52 - .01, rotation: 0, deck: 'base' };
  const p = { ...(options?.default || fallback), ...robot.placements?.[slot] };
  const deck = options?.decks?.find(d => d.id === p.deck);
  return { ...p, y: n(deck?.y) + n(p.y, options?.default?.y ?? fallback.y) };
}
function robotPoint(state, local) {
  const s = state.sim, q = new CANNON.Quaternion();
  q.setFromEuler(n(s.pitch), n(s.yaw), n(s.roll), 'YXZ');
  const point = q.vmult(new CANNON.Vec3(...local));
  point.x += n(s.x); point.y += n(s.y); point.z += n(s.z);
  return point;
}
function senseDistance(ctx,state,commands) {
  if(state.robot?.sensorLayoutV27===undefined){delete state.sim.rangeSensorsV27;return senseDistanceChannel(ctx,state,commands);}
  const layout=getSensorLayoutV27(state.robot),poses=(robotProfiles.get(state)||refreshRobotProfile(state)).rangePoses||[],samples={};
  const caches=ctx.rangeCachesV27||(ctx.rangeCachesV27=new Map());
  for(const channel of layout.ranges){
    const channelContext={world:ctx.world,robotBody:ctx.robotBody,worldEpoch:ctx.worldEpoch,rangeCache:caches.get(channel.id)};
    const mounted=poses.find(p=>p.id===channel.id),distance=senseDistanceChannel(channelContext,state,commands,mounted||channel);
    if(channelContext.rangeCache)caches.set(channel.id,channelContext.rangeCache);
    samples[channel.id]={id:channel.id,distance,ray:state.sim.sensorRay,tooClose:!!state.sim.sensorTooClose,model:'bounded-3d-cone',usable:channel.usable};
  }
  for(const id of caches.keys())if(!layout.ranges.some(c=>c.id===id))caches.delete(id);
  state.sim.rangeSensorsV27=samples;const primary=samples[layout.primaryRangeId];state.sim.sensorRay=primary?.ray||null;state.sim.sensorTooClose=primary?.tooClose||false;
  return primary?.distance??Infinity;
}
function senseDistanceChannel(ctx,state,commands,channel=null) {
  const sim=state.sim,sensorPresent=state.robot?.parts?!!state.robot.parts.sensor:state.robot?.sensor!==false;
  if(channel?(!channel.usable||!channel.origin||channel.connected===false||state.circuit?.sensorConnected===false||commands.sensorConnected===false):(!sensorPresent||commands.sensorConnected===false||state.robot?.sensor===false)){sim.sensorRay=null;sim.sensorTooClose=false;return Infinity;}
  const mounted=channel||(state.robot?.parts?.chassis?(robotProfiles.get(state)||refreshRobotProfile(state)).rangePose:null);
  const p=mounted?null:sensorMount(state,'sensor'),spec=state.robot?.specs?.sensor,rot=n(mounted?.yaw??p?.rotation),face=n(spec?.depth)/2;
  const origin=mounted?.origin||{x:n(p.x)-Math.sin(rot)*face,y:n(p.y)+(p.deck==='underside'?-1:1)*n(spec?.height)/2,z:n(p.z)-Math.cos(rot)*face};
  const from=robotPoint(state,[origin.x,origin.y,origin.z]),q=new CANNON.Quaternion();q.setFromEuler(n(sim.pitch),n(sim.yaw),n(sim.roll),'YXZ');
  const pitch=n(mounted?.pitch,state.robot.sensorPitch?state.robot.sensorPitch*Math.PI/180:0),cp=Math.cos(pitch);
  const forward=q.vmult(new CANNON.Vec3(-Math.sin(rot)*cp,Math.sin(pitch),-Math.cos(rot)*cp));
  const right=q.vmult(new CANNON.Vec3(Math.cos(rot),0,-Math.sin(rot))),up=right.cross(forward);up.normalize();
  const isPing=(channel?.part||state.robot.parts?.sensor)==='sensor-ping3';
  const horizontal=clamp(n(state.robot.sensorHorizontalFov,15),1,90),vertical=clamp(n(state.robot.sensorVerticalFov,15),1,90),maxDistance=clamp(n(state.robot.sensorMaxRange,isPing?3:4),.1,8),minimumDistance=isPing?.03:.02;
  const key=[origin.x,origin.y,origin.z,rot,pitch,horizontal,vertical,maxDistance,minimumDistance].map(v=>Math.round(v*1e5)).join(',');
  const poseKey=[from.x,from.y,from.z,q.x,q.y,q.z,q.w].join(',');
  // A bounded update cadence prevents a 3D beam model multiplying physics work
  // at 120 Hz. Editing (dt=0 / paused) remains immediately inspectable.
  if(sim.running&&ctx.rangeCache&&ctx.rangeCache.key===key&&ctx.world.time-ctx.rangeCache.time<.06){sim.sensorRay={...ctx.rangeCache.ray,origin:from.toArray(),direction:forward.toArray(),right:right.toArray(),up:up.toArray()};sim.sensorTooClose=!!ctx.rangeCache.tooClose;return ctx.rangeCache.distance;}
  if(!sim.running&&ctx.rangeCache?.key===key&&ctx.rangeCache.poseKey===poseKey&&ctx.rangeCache.worldEpoch===n(ctx.worldEpoch)){sim.sensorRay=ctx.rangeCache.ray;sim.sensorTooClose=!!ctx.rangeCache.tooClose;return ctx.rangeCache.distance;}
  const tanH=Math.tan(horizontal*Math.PI/360),tanV=Math.tan(vertical*Math.PI/360),directions=[],seen=new Set();
  function addDirection(h,v){
    const ellipse=Math.hypot(h/tanH,v/tanV);if(ellipse>1){h/=ellipse;v/=ellipse;}
    const id=Math.round(h*1e5)+','+Math.round(v*1e5);if(seen.has(id))return;seen.add(id);
    const d=forward.vadd(right.scale(h)).vadd(up.scale(v));d.normalize();directions.push(d);
  }
  addDirection(0,0);for(let i=0;i<8;i++){const a=i/8*TAU;addDirection(Math.cos(a)*tanH,Math.sin(a)*tanV);}
  // Aim extra sample rays at nearby shapes and their vertical extremities.
  // This catches a small ball between regular beam samples without flattening
  // the sensor's vertical field of view into a 2D horizontal distance test.
  const candidates=ctx.world.bodies.filter(body=>body!==ctx.robotBody&&!body.ignoreRangeSensor&&(body.collisionFilterGroup&(1|2))!==0).map(body=>({body,delta:body.position.vsub(from)})).filter(({body,delta})=>delta.dot(forward)>-body.boundingRadius&&delta.length()<maxDistance+body.boundingRadius).sort((a,b)=>a.delta.lengthSquared()-b.delta.lengthSquared()).slice(0,12);
  for(const {body} of candidates){
    body.updateAABB();
    const center=body.aabb.lowerBound.vadd(body.aabb.upperBound).scale(.5);
    for(const point of [center,new CANNON.Vec3(center.x,body.aabb.lowerBound.y,center.z),new CANNON.Vec3(center.x,body.aabb.upperBound.y,center.z)]){
      const delta=point.vsub(from),f=delta.dot(forward);if(f<=.002)continue;
      const h=delta.dot(right)/f,v=delta.dot(up)/f;
      if(Math.hypot(h/tanH,v/tanV)>1+body.boundingRadius/Math.max(f*Math.min(tanH,tanV),.001))continue;
      addDirection(h,v);
    }
  }
  let distance=maxDistance,hitObjectId=null,hitDirection=forward;
  for(const direction of directions){
    ctx.world.raycastAll(from,from.vadd(direction.scale(maxDistance)),{collisionFilterMask:1|2,skipBackfaces:true,checkCollisionResponse:false},result=>{
      // Grazing echoes from the continuous floor are deliberately excluded in
      // this educational model. Vertical obstacles and raised surfaces count.
      if(result.body?.ignoreRangeSensor||result.distance<.005||result.distance>=distance)return;
      distance=result.distance;hitObjectId=result.body?.fieldObject?.id||null;hitDirection=direction;
    });
  }
  sim.sensorTooClose=distance<minimumDistance;distance=Math.max(distance,minimumDistance);
  const ray={origin:from.toArray(),direction:forward.toArray(),right:right.toArray(),up:up.toArray(),hitDirection:hitDirection.toArray(),length:distance,horizontalFov:horizontal,verticalFov:vertical,minimumDistance,maxDistance,hitObjectId,model:'bounded-3d-cone'};
  sim.sensorRay=ray;ctx.rangeCache={key,poseKey,worldEpoch:n(ctx.worldEpoch),time:ctx.world.time,distance,ray,tooClose:sim.sensorTooClose};return distance;
}

/** Local X/Z centre lines used by both tile rendering and the line sensor. */
export function tilePaths(type, size = 0.3, depth = size) {
  const half = clamp(n(size, 0.3), 0.05, 2) / 2;
  const halfDepth=clamp(n(depth,size),.05,2)/2;
  const paths = [];
  if (['track-straight', 'track-cross', 'track-tjunction', 'track-t'].includes(type)) paths.push([[0, -half], [0, half]]);
  if (type === 'track-cross') paths.push([[-half, 0], [half, 0]]);
  if (type === 'track-tjunction' || type === 'track-t') paths.push([[0, 0], [half, 0]]);
  if (type === 'track-curve') paths.push(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI / 2; return [-half + Math.cos(a) * half, -half + Math.sin(a) * half]; }));
  if(type==='track-diagonal')paths.push([[-half,-halfDepth],[half,halfDepth]]);
  if(type==='track-edge-corner')paths.push(Array.from({length:25},(_,i)=>{const t=i/24,u=1-t;return [3*u*t*t*half*.5+t*t*t*half,u*u*u*halfDepth+3*u*u*t*(-halfDepth*.1)+3*u*t*t*(-halfDepth)-t*t*t*halfDepth];}));
  return paths;
}

function lineSegments(ctx, state) {
  if(ctx.lineSampleFrame!==undefined&&ctx.lineSampleFrame===ctx.sampleFrame)return ctx.lineSegments;
  ctx.lineSampleFrame=ctx.sampleFrame;
  const trackObjects = (state.objects || []).filter(o => trackTypes.has(o.type));
  const key = JSON.stringify([state.lines || [], (state.objects||[]).filter(isFieldSupportV19).map(o=>[o.id,o.x,o.z,o.y,o.rotation,o.width,o.depth,o.height,o.scale,o.quaternion]), trackObjects.map(o => [o.type, o.x, o.z, o.y, o.rotation, o.width, o.depth, o.scale,o.inverted,o.lineColor,o.color,o.lineWidth])]);
  if (key === ctx.lineKey) return ctx.lineSegments;
  const all = [];
  function append(points, width = 0.02, surfaceY=null,reflectance=0,surfaceSample=null) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], dx = n(b[0]) - n(a[0]), dz = n(b[1]) - n(a[1]), length = Math.hypot(dx, dz);
      if (length > 0.0001) all.push({ ax: n(a[0]), az: n(a[1]), bx: n(b[0]), bz: n(b[1]), dx: dx / length, dz: dz / length, length, width, surfaceY,reflectance,surfaceSample });
    }
  }
  for (const o of trackObjects) {
    const paths = tilePaths(o.type, dimensions(o).width,dimensions(o).depth);
    const sample=decalSurfaceSamplerV23(state.objects,o);
    for (const path of paths) append(path.map(([x, z]) => worldXZ(x, z, o)), n(o.lineWidth, 0.02)*dimensions(o).scale,null,o.inverted?1:colorReflectance(o.lineColor,0),sample);
  }
  for (const line of state.lines || []) append(inkWorldPointsV19(line,state.objects), n(line.width, 0.02),null,colorReflectance(line.color,0),line.surface?createInkSurfaceSamplerV19(state.objects,line):null);
  ctx.lineKey = key; ctx.lineSegments = all;
  // A reflectance spot is millimetres wide; scanning every segment of a long
  // S-track for all nine sub-samples wastes most CPU time. Cache a bounded
  // field-space index once per authored geometry revision.
  const cell=.12,buckets=new Map();let entries=0;
  for(const seg of all){const margin=seg.width/2+.005,x0=Math.floor((Math.min(seg.ax,seg.bx)-margin)/cell),x1=Math.floor((Math.max(seg.ax,seg.bx)+margin)/cell),z0=Math.floor((Math.min(seg.az,seg.bz)-margin)/cell),z1=Math.floor((Math.max(seg.az,seg.bz)+margin)/cell);if((x1-x0+1)*(z1-z0+1)+entries>50000){ctx.lineBuckets=null;return all;}for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const key=x+','+z;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(seg);entries++;}}
  ctx.lineBuckets=buckets;return all;
}
/** The centre ray finds the nearest solid; a small nine-sample optical footprint
 * integrates paint reflectance on that surface. Rendering-only labels never
 * enter the signal. These are normalized teaching reflectances, not measured
 * infrared spectral responses of a pigment or a particular sensor specimen. */
function opticalSurfaceReflectance(ctx,state,point,surface,ground,object,segments){
  const base=colorReflectance(state.field?.color,1);
  const material=ground?base:colorReflectance(object?resolveFieldAppearance(object).color:null,base);
  let reflectance=ground||state.field?.image?.projection==='surface'&&isDecalSupportV23(object)?sampleFieldImageReflectance(state.field,point.x,point.z,material):material;
  // Ready modules contain only the authored line paint. Their square editing
  // footprint is transparent and never changes the measured base material.
  const f=fieldSize(state);
  if(ground&&f.circle&&state.field?.lineBoundary!==false){
    const distance=Math.hypot(point.x,point.z),band=clamp(n(state.field?.boundaryWidth,.02),.005,.1);
    if(Math.abs(distance-f.diameter/2)<=band/2)reflectance=colorReflectance(state.field?.boundaryColor,1);
  }
  const paintedSurface=segments.length?ctx.trackSurface(point.x,point.z):0;
  for(const seg of segments){
    const lineSurface=seg.surfaceSample?seg.surfaceSample(point.x,point.z):seg.surfaceY===null?paintedSurface:seg.surfaceY;
    if(lineSurface===null||Math.abs(lineSurface-surface)>.001)continue;
    const t=clamp((point.x-seg.ax)*seg.dx+(point.z-seg.az)*seg.dz,0,seg.length);
    if(Math.hypot(seg.ax+seg.dx*t-point.x,seg.az+seg.dz*t-point.z)<=seg.width/2)reflectance=seg.reflectance;
  }
  // Only an enabled painted rim enters optics. Its layer is above vector
  // and ready-piece paint, just like the visible outline; glyphs stay semantic.
  const checkpoint=checkpointInkAt(state.field,state.objects||[],point.x,point.z,surface);
  if(checkpoint!==null)reflectance=checkpoint;
  return clamp(reflectance,0,1);
}
const opticalFootprint=[[0,0,.4],[1,0,.1],[-1,0,.1],[0,1,.1],[0,-1,.1],[.707,.707,.05],[-.707,.707,.05],[.707,-.707,.05],[-.707,-.707,.05]];
function lineProbeReading(ctx,state,point,limit,segments){
  ctx.lineRayResult||=new CANNON.RaycastResult();
  const result=ctx.lineRayResult;result.reset();
  const to=new CANNON.Vec3(point.x,point.y-limit-.000001,point.z);
  ctx.world.raycastClosest(point,to,{collisionFilterMask:1|2,skipBackfaces:false,checkCollisionResponse:false},result);
  if(!result.hasHit||result.distance>limit+.000001)return {reflectance:null,surface:point.y-limit,readable:false,surfaceId:null};
  const surface=result.hitPointWorld.y,ground=result.body===ctx.groundBody,object=result.body?.fieldObject;
  const radius=clamp(.001+result.distance*.18,.001,.004),normal=result.hitNormalWorld;
  // The index includes a 5 mm padding, wider than every allowed optical spot.
  const nearby=ctx.lineBuckets?.get(Math.floor(point.x/.12)+','+Math.floor(point.z/.12))||(ctx.lineBuckets?[]:segments);
  let reflectance=0;
  for(const [ox,oz,weight]of opticalFootprint){
    const x=point.x+ox*radius,z=point.z+oz*radius;
    const height=surface-(normal.x*ox*radius+normal.z*oz*radius)/Math.max(.15,Math.abs(normal.y));
    reflectance+=weight*opticalSurfaceReflectance(ctx,state,{x,z},height,ground,object,nearby);
  }
  return {reflectance:clamp(reflectance,0,1),surface,readable:true,surfaceId:ground?'field-floor':object?.id||'field-border',spotDiameter:radius*2};
}
function sampleLineSensors(ctx, state, commands) {
  ctx.opticalSamples=n(ctx.opticalSamples)+1;
  const count = clamp(Math.round(n(state.robot?.lineSensorCount, 3)), 1, 3);
  state.sim.lineSensorRays=[];
  if(state.robot?.sensorLayoutV27!==undefined)state.sim.lineSensorsV27={};else delete state.sim.lineSensorsV27;
  if ((state.robot?.parts && !state.robot.parts.lineSensor) || commands.lineSensorConnected === false || state.circuit?.lineSensorConnected === false || !lineSensorPoweredV18(state,commands)) { state.sim.lineSignals = [];state.sim.lineReflectance=[];state.sim.lineAnalog=[]; return; }
  const points=lineProbePoints(state,count), segments = lineSegments(ctx, state),oldSignals=state.sim.lineSignals||[];
  const spatial=state.robot?.sensorLayoutV27!==undefined,layout=spatial?getSensorLayoutV27(state.robot):null;
  if(spatial){state.sim.lineReflectance=Array(layout.lineArrayLength).fill(null);state.sim.lineSensorsV27={};}else delete state.sim.lineSensorsV27;
  const readings=points.map((local,ordinal) => {
    const index=spatial?local.index:ordinal;
    if(spatial&&!lineSensorAvailableV18(state,index,commands)){state.sim.lineSensorsV27[local.id]={id:local.id,index,readable:false,reflectance:null,reason:'invalid-or-disconnected'};return null;}
    const point = robotPoint(state, [local.x,local.y,local.z]);
    const limit=lineSensorMaxDistanceV18(state.robot?.parts?.lineSensor);
    const {reflectance,surface,readable,surfaceId,spotDiameter}=lineProbeReading(ctx,state,point,limit,segments);
    const ray={origin:[point.x,point.y,point.z],end:[point.x,clamp(surface,point.y-limit,point.y),point.z],signal:readable&&reflectance<.5,readable,surfaceId,spotDiameter,reflectance};
    if(spatial){ray.id=local.id;ray.index=index;state.sim.lineReflectance[index]=readable?reflectance:null;state.sim.lineSensorsV27[local.id]={id:local.id,index,readable,reflectance:readable?reflectance:null,ray};}
    if(state.view?.lineSensors===true)state.sim.lineSensorRays.push(ray);
    return readable?reflectance:null;
  });
  if(!spatial)state.sim.lineReflectance=readings;
  state.sim.lineAnalog=state.sim.lineReflectance.map(value=>value===null?null:Math.round(value*1023));
  const analog=isAnalogLineSensorV19(state.robot?.parts?.lineSensor),threshold=clamp(n(state.robot.lineThreshold,512),0,1023)/1023,hysteresis=clamp(n(state.robot.lineHysteresis,0),0,64)/1023;
  state.sim.lineSignals=state.sim.lineReflectance.map((value,i)=>value!==null&&(analog?1023-Math.round(value*1023)>=512:value<(oldSignals[i]?threshold+hysteresis:threshold-hysteresis)));
}
function lineProbePoints(state,count=3) {
  if(state.robot?.parts?.chassis)return (robotProfiles.get(state)||refreshRobotProfile(state)).linePoints;
  const p=sensorMount(state,'lineSensor'),c=Math.cos(n(p.rotation)),s=Math.sin(n(p.rotation));
  return Array.from({length:count},(_,i)=>{const offset=(i-(count-1)/2)*.012;return {x:n(p.x)+offset*c,y:n(p.y),z:n(p.z)-offset*s};});
}
function followImageLine(ctx,state,commands,baseSpeed,points,dt){
  const sim=state.sim,image=state.field.image;
  sim.lineControl='image-probes';sim.lineDetected=false;
  if(fieldImageStatus(image).status!=='ready')return {speed:0,turn:0,status:'Подложка ещё не готова для датчиков'};
  if(points.length<2)return {speed:0,turn:0,status:'Для следования по картинке нужны два датчика линии'};
  const xs=points.map(point=>point.x),minX=Math.min(...xs),maxX=Math.max(...xs),middle=(minX+maxX)/2,spread=(maxX-minX)/2;
  if(spread<.002)return {speed:0,turn:0,status:'Разместите два датчика поперёк линии'};
  if(!ctx.imageLineControl||ctx.imageLineControl.image!==image)ctx.imageLineControl={image,seen:false,lostFor:0,turn:0,lastSide:1};
  const control=ctx.imageLineControl;
  sampleLineSensors(ctx,state,commands);
  const readings=sim.lineReflectance;
  if(!readings.some(value=>value!==null)){control.turn=0;return {speed:0,turn:0,status:'Датчики линии вне рабочего расстояния'};}
  const weights=readings.map(value=>value!==null&&value<.5?.35+.65*(.5-value)/.5:0),sum=weights.reduce((a,b)=>a+b,0);
  if(sum>0){
    const error=clamp(weights.reduce((total,weight,i)=>total+weight*(points[i].x-middle),0)/sum/spread,-1,1);
    const desired=error*.55;control.turn+=clamp(desired-control.turn,-3.5*dt,3.5*dt);
    if(Math.abs(error)>.05)control.lastSide=Math.sign(error);
    control.seen=true;control.lostFor=0;sim.lineDetected=true;sim.lineError=error;
    return {speed:Math.abs(baseSpeed)*(1-.45*Math.abs(error)),turn:control.turn,status:'Следование по показаниям датчиков'};
  }
  sim.lineError=0;control.turn=0;
  if(!control.seen)return {speed:0,turn:0,status:'Линия не обнаружена — поставьте датчики на линию'};
  control.lostFor=Math.min(2.1,control.lostFor+dt);
  // A short local sweep uses only the last observed side. It neither scans the
  // whole image nor chooses a route at a junction. After two seconds it stops.
  if(control.lostFor<=2){const direction=control.lostFor<=.5?1:control.lostFor<=1.5?-1:1;return {speed:0,turn:direction*control.lastSide*.3,status:'Линия потеряна — локальный поиск'};}
  return {speed:0,turn:0,status:'Линия потеряна — переместите робота на линию'};
}
function followLine(ctx, state, commands, baseSpeed,dt=FIXED_DT) {
  const s = state.sim, parts = state.robot?.parts;
  if ((parts && !parts.lineSensor) || commands.lineSensorConnected === false) return { speed: 0, turn: 0, status: 'Установите и подключите датчик линии' };
  const fx = -Math.sin(n(s.yaw)), fz = -Math.cos(n(s.yaw)),points=lineProbePoints(state,clamp(Math.round(n(state.robot?.lineSensorCount,3)),1,3)).filter(p=>p.side!=='rear');
  if(!points.length)return {speed:0,turn:0,status:'Установите датчик линии'};
  if(state.field?.image?.sensors===true)return followImageLine(ctx,state,commands,baseSpeed,points,dt);
  s.lineControl='vector-guide';
  if(state.robot?.parts?.lineSensor&&!points.some(p=>{
    const v=robotPoint(state,[p.x,p.y,p.z]),height=v.y-terrainHeight(state,v.x,v.z,n(state.sim.y)+.012);return height>=0&&height<=lineSensorMaxDistanceV18(state.robot?.parts?.lineSensor);
  }))return {speed:0,turn:0,status:'Датчик линии вне рабочего расстояния'};
  const centre=points.reduce((a,p)=>({x:a.x+p.x/points.length,y:a.y+p.y/points.length,z:a.z+p.z/points.length}),{x:0,y:0,z:0});
  const probe = robotPoint(state,[centre.x,centre.y,centre.z]), x = probe.x, z = probe.z;
  let closest = null;
  const paintedSurface=ctx.trackSurface(x,z);
  for (const seg of lineSegments(ctx, state)) {
    const surface=seg.surfaceY===null?paintedSurface:seg.surfaceY;
    const gap=probe.y-surface,limit=lineSensorMaxDistanceV18(state.robot?.parts?.lineSensor);
    if(gap<0||gap>limit)continue;
    const t = clamp((x - seg.ax) * seg.dx + (z - seg.az) * seg.dz, 0, seg.length);
    const px = seg.ax + seg.dx * t, pz = seg.az + seg.dz * t, distance = Math.hypot(px - x, pz - z);
    const alignment = Math.abs(seg.dx * fx + seg.dz * fz);
    const score = distance + (1 - alignment) * 0.025;
    if (!closest || score < closest.score) closest = { seg, px, pz, distance, score };
  }
  s.lineDetected = !!closest && closest.distance < Math.max(0.075, closest.seg.width * 2.5);
  if (!s.lineDetected) { s.lineError = 0; return { speed: 0, turn: 0, status: 'Линия потеряна — поставьте робота на трассу' }; }
  const { seg, px, pz } = closest;
  const direction = seg.dx * fx + seg.dz * fz >= 0 ? 1 : -1;
  const targetX = px + seg.dx * direction * 0.10, targetZ = pz + seg.dz * direction * 0.10;
  const desired = Math.atan2(-(targetX - n(s.x)), -(targetZ - n(s.z))), error = wrap(desired - n(s.yaw));
  s.lineError = error;
  const turn = clamp(-error * 1.6, -0.85, 0.85);
  return { speed: Math.abs(baseSpeed) * (1 - Math.min(0.65, Math.abs(error) * 0.5)), turn, status: 'Следование по линии' };
}

function driveStep(ctx, state, dt, commands) {
  ctx.dynamicDrive=null;
  if(state.robot.manipulator){state.sim.left=0;state.sim.right=0;state.sim.speed=0;state.sim.status=commands.powered===false||state.circuit?.powered===false||state.robot.powerSwitchOn===false?'Питание отключено':state.sim.armBlocked?'Предел движения манипулятора':'Манипулятор';return;}
  const s = state.sim, r = robotDims(state), ready = getReadiness(state), powered = commands.powered !== false && state.robot.powerSwitchOn !== false;
  let speed = clamp(n(commands.speed, 0.6), -1, 1), turn = clamp(n(commands.turn), -1, 1), automaticTurn = false;
  const requestedSpeed = Math.abs(speed);
  const manual = commands.manual, programDrive=commands.programDrive&&typeof commands.programDrive==='object'?commands.programDrive:null,pattern = commands.pattern || (commands.avoid !== false ? 'avoid' : 'straight');
  const sensorPresent = state.robot?.parts ? !!state.robot.parts.sensor : state.robot?.sensor !== false;
  if (s._pattern !== pattern) { s._pattern = pattern; s._turnRemaining = 0; s._segment = 0;ctx.imageLineControl=null; }
  s.lineDetected = false;
  if (manual) { speed = clamp(n(manual.forward), -1, 1) * Math.max(Math.abs(speed), 0.4); turn = clamp(n(manual.turn), -1, 1); s.status = 'Ручное управление'; }
  else if(programDrive){speed=0;turn=0;s.status=programDrive.status||'Выполнение программы';}
  else if (pattern === 'line') { const follow = followLine(ctx, state, commands, speed,dt); speed = follow.speed; turn = follow.turn; s.status = follow.status; }
  else {
    const threshold = clamp(n(commands.threshold, 0.2), 0.02, 2);
    const shouldTurn = (pattern === 'avoid' && sensorPresent && commands.sensorConnected !== false && s.distance < threshold) || (pattern === 'square' && n(s._segment) >= 0.7);
    if (shouldTurn && n(s._turnRemaining) <= 0) { s._turnRemaining = (pattern === 'square' ? 90 : clamp(n(commands.turnAngle, 90), 10, 180)) * Math.PI / 180; s._segment = 0; }
    if (n(s._turnRemaining) > 0) { speed = 0; turn = 0.75; automaticTurn = true; s.status = 'Поворот'; }
    else s.status = 'Движение';
  }
  if (!ready.ready) { speed = 0; turn = 0; s.status = ready.message; }
  else if (!powered) { speed = 0; turn = 0; s.status = 'Питание отключено'; }
  let left = commands.motorLeft === false ? 0 : programDrive&&!manual?clamp(n(programDrive.left),-1,1):clamp(speed + turn * 0.48, -1, 1);
  let right = commands.motorRight === false ? 0 : programDrive&&!manual?clamp(n(programDrive.right),-1,1):clamp(speed - turn * 0.48, -1, 1);
  if (!ready.ready || !powered || (!manual && !programDrive && requestedSpeed < 1e-8)) left = right = 0;
  let externalLoad=0;
  for(const contact of ctx.world.contacts){if(!contact.enabled)continue;const other=contact.bi===ctx.robotBody?contact.bj:contact.bj===ctx.robotBody?contact.bi:null;if(other?.type===CANNON.Body.DYNAMIC)externalLoad+=other.mass*9.81*.12;}
  const response=stepDriveModelV17(state.robot,s,r,left,right,dt,{powered,externalLoad});
  let vl=response.left,vr=response.right;
  let angular = (vl - vr) / r.track;
  if(ctx.robotDynamic){
    ctx.dynamicDrive=[vl,vr,r];
    driveDynamicRobot(ctx,state,vl,vr,r);
    s.left=left;s.right=right;s.wheelAngleL=n(s.wheelAngleL)+vl/r.radiusL*dt;s.wheelAngleR=n(s.wheelAngleR)+vr/r.radiusR*dt;
    s.status=s.fallen?'Робот опрокинут':'Падение';return;
  }
  if (automaticTurn && Math.abs(angular) * dt > n(s._turnRemaining)) {
    const factor = n(s._turnRemaining) / Math.max(Math.abs(angular) * dt, 1e-9); vl *= factor; vr *= factor; left *= factor; right *= factor; angular *= factor;
  }
  s.left = left; s.right = right;
  if (powered && commands.motorLeft === false && commands.motorRight === false) s.status = 'Моторы отключены';
  const oldPose=robotPose(s),oldX = n(s.x), oldZ = n(s.z), oldY = Math.max(0, n(s.y));
  let yaw = wrap(n(s.yaw) - angular * dt);
  const v = (vl + vr) / 2;
  let x = oldX - Math.sin(yaw) * v * dt, z = oldZ - Math.cos(yaw) * v * dt;
  let support = supportAt(state, x, z, yaw, r);
  if(r.contactGeometry&&(oldY>support.height+.012||supportHasDrop(support,r))){
    beginRobotFall(ctx,state,{x:-Math.sin(yaw)*v,z:-Math.cos(yaw)*v,y:n(s._verticalSpeed)});
    s.wheelAngleL=n(s.wheelAngleL)+vl/r.radiusL*dt;s.wheelAngleR=n(s.wheelAngleR)+vr/r.radiusR*dt;return;
  }
  const oldCenterHeight = ctx.terrainSample(oldX,oldZ,oldY+.012), newCenterHeight = ctx.terrainSample(x,z,oldY+.012);
  // Entering the vertical back or side of a ramp is a collision; the low edge
  // and its continuous incline remain traversable.
  const stepLimit = Math.max(0.012, Math.min(r.radiusL, r.radiusR) * 0.5);
  let blocked = robotBlocked(state, x, z, oldY, yaw, r,support,dt) || (newCenterHeight > oldCenterHeight + stepLimit && newCenterHeight > oldY + stepLimit);
  let lowContact=null;
  if(!blocked&&r.contacts?.length===3&&ctx.hasTerrain){
    // A fixed rise can stop a low sensor/heatsink. A movable rise is resolved
    // by the actual component colliders and must be allowed to receive a push.
    const candidate=getTerrainClearance(state,{x,z,y:support.height,yaw,pitch:support.pitch,roll:support.roll},{fixedOnly:true});
    if(candidate.clearance<-.00025){blocked=true;lowContact=candidate;}
  }
  if(!blocked&&ctx.pushers?.length&&(Math.abs(v)>1e-8||Math.abs(angular)>1e-8)){
    const candidate={...state,sim:{...s,x,z,y:s.grounded?Math.max(oldY,support.height):oldY,yaw,pitch:support.pitch,roll:support.roll}};
    if(pusherBlockingContact(ctx,candidate,n(s.servoAngle),()=>pusherFixedContacts(ctx,state,n(s.servoAngle)))){
      blocked=true;yaw=n(s.yaw);angular=0;
    }
  }
  if (blocked) {
    x = oldX; z = oldZ;
    // The rejected translation and the remaining turn are separate poses.
    // A turn at the old position must also clear the border/fixed obstacles;
    // otherwise unequal motors can rotate a stopped chassis through them.
    // A stationary turn that clears the obstacle, or an unblocked retreat,
    // remains available through the same ordinary motor commands.
    support = supportAt(state, x, z, yaw, r);
    if(robotBlocked(state,x,z,oldY,yaw,r,support,dt)){yaw=oldPose.yaw;angular=0;support=supportAt(state,x,z,yaw,r);}
    // Blocking translation must not rotate a low component through the same
    // solid. Turning away is still allowed when the stationary pose is clear.
    if(lowContact&&getTerrainClearance(state,{x,z,y:support.height,yaw,pitch:support.pitch,roll:support.roll},{fixedOnly:true}).clearance<-.00025){
      yaw=oldPose.yaw;support={height:oldPose.y,pitch:oldPose.pitch,roll:oldPose.roll,measuredContacts:true};angular=0;
    }
    if (Math.abs(v) > 0.001) s.status = lowContact?`${lowContact.slot==='lineSensor'?'Датчик линии':lowContact.slot==='driver'?'Радиатор драйвера':'Нижняя деталь'} упирается в рельеф`:'Препятствие';
  }
  s.x = x; s.z = z; s.yaw = yaw;
  const traveled = Math.hypot(x - oldX, z - oldZ); s._segment = n(s._segment) + traveled;
  if (automaticTurn) s._turnRemaining = Math.max(0, n(s._turnRemaining) - Math.abs(angular) * dt);
  s.speed = dt > 0 ? traveled / dt * Math.sign(v) : 0;
  const target = support.height;
  if (oldY <= target + 0.012 && n(s._verticalSpeed) <= 0) {
    s.y = target; s._verticalSpeed = 0; s.grounded = true;
    const blend = 1 - Math.exp(-dt * 25);
    s.pitch = support.measuredContacts?support.pitch:n(s.pitch) + (support.pitch - n(s.pitch)) * blend;
    s.roll = support.measuredContacts?support.roll:n(s.roll) + (support.roll - n(s.roll)) * blend;
  } else {
    s._verticalSpeed = n(s._verticalSpeed) - 9.81 * dt;
    s.y = oldY + s._verticalSpeed * dt;
    s.grounded = false;
    if (s.y <= target) { s.y = target; s._verticalSpeed = 0; s.grounded = true; s.pitch = support.pitch; s.roll = support.roll; }
  }
  if(r.contacts?.length===3&&!s.grounded){
    const contact=getTerrainClearance(state);
    if(contact.clearance<0){
      // The kinematic robot settles onto the current support plane at contact.
      // Do not let a retained airborne pitch drive the nose through the floor.
      s.pitch=support.pitch;s.roll=support.roll;
      const settled=getTerrainClearance(state);
      if(settled.clearance<0)s.y-=settled.clearance;
      s._verticalSpeed=0;s.grounded=true;
    }
  }
  s.altitude = s.y; s.slope = s.pitch * 180 / Math.PI;
  s.wheelAngleL = n(s.wheelAngleL) + vl / r.radiusL * dt;
  s.wheelAngleR = n(s.wheelAngleR) + vr / r.radiusR * dt;
  setRobotMotion(ctx,oldPose,s,dt);
  ctx.lastRobotPose=robotPose(s);
}

export function invalidateSimulation(state) { contexts.delete(state); }

export function resetSimulation(state,{preserveObjectPose=false}={}) {
  contexts.delete(state);
  refreshRobotProfile(state);
  heldProps.delete(state);
  heldRobots.delete(state);
  // A placed elevated start retains its authored level. Legacy starts without
  // a height keep the lower route below a raised bridge.
  state.sim.y=n(state.field?.start?.y);state.sim.pitch=n(state.field?.start?.pitch);state.sim.roll=n(state.field?.start?.roll);
  const start = state.field?.start || { x: -1.45, z: 1.3, yaw: 0 }, f = fieldSize(state), r = robotDims(state);
  const margin = Math.max(r.track / 2 + 0.015, r.depth / 2);
  const x = clamp(n(start.x), -f.width / 2 + margin, f.width / 2 - margin), z = clamp(n(start.z), -f.depth / 2 + margin, f.depth / 2 - margin), yaw = n(start.yaw);
  const support = state.robot.manipulator?{height:terrainHeight(state,x,z,state.sim.y+.012),pitch:0,roll:0}:supportAt(state, x, z, yaw, r);
  Object.assign(state.sim, { x, z, yaw, y: support.height, pitch: support.pitch, roll: support.roll, time: 0, running: false, left: 0, right: 0, speed: 0, altitude: support.height, slope: support.pitch * 180 / Math.PI, grounded: true,fallen:false, wheelAngleL: 0, wheelAngleR: 0, servoAngle:clamp(n(state.robot.servoAngle),SERVO_RANGE.min,SERVO_RANGE.max), _turnRemaining: 0, _segment: 0, _verticalSpeed: 0, status: 'Готов к запуску' });
  state.sim.servoBlocked=false;state.sim.servoBlockedBy=null;state.sim.servoRequestedAngle=state.sim.servoAngle;
  clearManipulatorTools(state);resetDriveModelV17(state.sim);resetMotorTelemetryV19(state.robot,state.sim);
  resetFieldExperience(state);
  for (const o of state.objects || []) {
    if (!isMovableFieldObject(o)) continue;
    o.vx = 0; o.vy = 0; o.vz = 0;
    if(preserveObjectPose&&Array.isArray(o.physicsPosition)&&o.physicsPosition.length===3&&o.physicsPosition.every(Number.isFinite)&&Array.isArray(o.quaternion)&&o.quaternion.length===4&&o.quaternion.every(Number.isFinite))continue;
    o.y = ['ball','can'].includes(o.type)?Math.max(n(o.y),propSupportHeight(state,n(o.x),n(o.z),o.id,n(o.y)+dimensions(o).height)):Math.max(0,n(o.y));
    delete o.physicsPosition; delete o.quaternion;
  }
  contexts.delete(state);
  const ctx = createContext(state); syncExternalProps(ctx, state);
  state.sim.distance = senseDistance(ctx, state, { sensorConnected: state.circuit?.sensorConnected !== false });
  updateManipulatorSensorsV20(ctx,state,{tilePaths});
  resetCourse(state);
  resetManipulatorTaskV17(state);
  return state;
}

export function stepSimulation(state, dt, commands = {}) {
  if (!state?.sim || !state.robot) return state?.sim;
  refreshRobotProfile(state);
  let ctx = contexts.get(state);
  if (!ctx || ctx.key !== signature(state)) ctx = createContext(state);
  ctx.elapsed=n(ctx.elapsed)+clamp(n(dt),0,.25);ctx.sampleFrame=n(ctx.sampleFrame)+1;
  syncExternalProps(ctx, state);
  const sim = state.sim;
  sim.sensorConnected = commands.sensorConnected !== false;
  if(!ctx.robotDynamic)positionRobotBody(ctx, sim);
  sim.distance = senseDistance(ctx, state, commands);
  sampleLineSensors(ctx, state, commands);
  updateManipulatorSensorsV20(ctx,state,{tilePaths});
  // Inspector/preview refreshes may request a zero-time sensor sample. They
  // must not brake motors or erase actuator inertia while a program is running.
  if(n(dt)<=0)return sim;
  if (!sim.running) {
    ctx.dynamicDrive=null;
    sim.left=0;sim.right=0;sim.speed=0;resetDriveModelV17(sim);resetMotorTelemetryV19(state.robot,sim);
    if(!ctx.robotDynamic){ctx.robotBody.velocity.set(0,0,0);ctx.robotBody.angularVelocity.set(0,0,0);}
    ctx.editorAccumulator=n(ctx.editorAccumulator)+clamp(n(dt),0,.25);
    let editorSteps=0;while(ctx.editorAccumulator+1e-10>=FIXED_DT&&editorSteps++<30){
      stepFieldExperience(state,FIXED_DT,{running:false});
      stepManipulatorPhysics(ctx,state,FIXED_DT,commands);
      stepServo(ctx,state,FIXED_DT,commands);
      preparePassiveRobot(ctx,state,FIXED_DT);updateManipulatorAttachment(ctx,state,commands);positionPusherBodies(ctx,state,FIXED_DT);
      stepPhysicsWorld(ctx,state,FIXED_DT);finishDynamicRobot(ctx,state,FIXED_DT);
      if(!state.robot.manipulator)invalidateDisplacedCourseStopV21(state);
      if(!ctx.robotDynamic)positionRobotBody(ctx,sim);positionPusherBodies(ctx,state,0);
      finishManipulatorTools(ctx,state,commands);
      emitSlidingContacts(ctx,state);ctx.lastRobotPose=robotPose(sim);ctx.editorAccumulator-=FIXED_DT;
    }
    writeProps(ctx,state);sim.distance=senseDistance(ctx,state,commands);sampleLineSensors(ctx,state,commands);updateManipulatorSensorsV20(ctx,state,{tilePaths});return sim;
  }
  // The host supplies elapsed time. Clamp only long background-tab gaps; all
  // ordinary frames are accumulated and integrated at the same fixed step.
  ctx.accumulator += clamp(n(dt), 0, 0.25);
  // Keep block timing, sensor reads and actuator outputs on the physics clock.
  // A render frame can contain several steps or none; it must not advance a
  // whole wait/turn sequence before those steps have physically taken place.
  if(typeof commands.programStep==='function')commands={...commands};
  let steps = 0;
  while (ctx.accumulator + 1e-10 >= FIXED_DT && steps++ < 30) {
    const previous={x:n(sim.x),y:n(sim.y),z:n(sim.z),yaw:n(sim.yaw)};
    sim.distance = senseDistance(ctx, state, commands);
    if(typeof commands.programStep==='function'){
      // The first tick already has the exact sample taken above: no physical
      // time, pose or input has changed. Later ticks need a fresh observation.
      if(steps>1){ // optical-sample-dedup-v21
        sampleLineSensors(ctx,state,commands);
        updateManipulatorSensorsV20(ctx,state,{tilePaths});
      }
      const drive=commands.programStep(FIXED_DT);
      commands.programDrive=drive&&typeof drive==='object'?drive:null;
      if(ctx.manipulatorTool!==(state.robot.manipulator?.tool||null)){
        writeProps(ctx,state);const previousContext=ctx;ctx=createContext(state);
        ctx.accumulator=previousContext.accumulator;ctx.elapsed=previousContext.elapsed;ctx.world.time=previousContext.world.time;ctx.sampleFrame=previousContext.sampleFrame;
      }
      if(!sim.running){
        sim.left=0;sim.right=0;sim.speed=0;
        ctx.robotBody.velocity.set(0,0,0);ctx.robotBody.angularVelocity.set(0,0,0);
        positionPusherBodies(ctx,state,0);ctx.accumulator=0;break;
      }
    }
    stepManipulatorPhysics(ctx,state,FIXED_DT,commands);
    driveStep(ctx, state, FIXED_DT, commands);
    stepServo(ctx,state,FIXED_DT,commands);
    updateManipulatorAttachment(ctx,state,commands);positionPusherBodies(ctx,state,FIXED_DT);
    stepPhysicsWorld(ctx,state,FIXED_DT);
    finishDynamicRobot(ctx,state,FIXED_DT);
    finalizeMotorTelemetryV19(state.robot,sim,FIXED_DT);
    emitSlidingContacts(ctx,state);
    positionPusherBodies(ctx,state,0);
    finishManipulatorTools(ctx,state,commands);
    updateManipulatorTaskV17(state,FIXED_DT,{bodyFor:id=>ctx.props.get(id)?.body,editedIds:heldProps.get(state)});
    if(!ctx.robotDynamic){positionRobotBody(ctx, sim);ctx.robotBody.velocity.set(0, 0, 0); ctx.robotBody.angularVelocity.set(0, 0, 0);}
    const alreadyFinished=sim.course?.finished===true;
    updateCourse(state,previous,{x:sim.x,y:sim.y,z:sim.z},FIXED_DT);
    sim.outOfArena=!insideField(state.field,sim.x,sim.z);
    sim.time = n(sim.time) + FIXED_DT;
    if(!state.robot.manipulator)observeCourseMotionV21(state,{dt:FIXED_DT,speed:Math.hypot(sim.x-previous.x,sim.z-previous.z)/FIXED_DT,angularSpeed:wrap(sim.yaw-previous.yaw)/FIXED_DT,left:commands.programDrive?.left??sim.left,right:commands.programDrive?.right??sim.right,manual:!!commands.manual});
    stepFieldExperience(state,FIXED_DT,{running:true});
    ctx.accumulator -= FIXED_DT;
    if(!alreadyFinished&&sim.course?.finished){
      const finish=sim.course.events.findLast(event=>event.type==='finish');
      emitFieldExperienceEvent(state,'finish',{strength:1,objectId:finish?.id,key:'course-finish',interval:0});
      // Race timing observes the crossing. Only a program or the operator can
      // change the actuator command; legacy stopAtFinish is intentionally inert.
    }
  }
  writeProps(ctx, state);
  sim.distance = senseDistance(ctx, state, commands);
  sampleLineSensors(ctx, state, commands);
  updateManipulatorSensorsV20(ctx,state,{tilePaths});
  return sim;
}

export function stepEditorPhysics(state,dt,commands={}){if(state?.sim?.running)return state.sim;return stepSimulation(state,dt,commands);}
export { getCourseSummary };
