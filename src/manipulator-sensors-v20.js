import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {getManipulatorPose,createManipulatorModel} from './manipulator-v15.js';
import {MANIPULATOR_SENSOR_MODULES_V20,normalizeManipulatorSensorsV20} from './manipulator-sensor-contract-v20.js';
import {resolveFieldAppearance} from './field-palette-v12.js';
import {fieldImagePixels,fieldImageUV} from './field-image-v13.js';
import {inkWorldPointsV19,createInkSurfaceSamplerV19} from './field-surfaces-v19.js';
import {fieldObjectDimensions} from './field-geometry-v8.js';
import {fieldBounds} from './field-runtime-v9.js';
import {decalSurfaceSamplerV23,isDecalSupportV23} from './field-decal-projection-v23.js';
import {zoneDistanceV17,zoneShapeV17,zoneScaleV17,zoneInkEnabledV17,ZONE_COLORS_V17} from './field-zones-v17.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const rgb=(color='#ffffff')=>{const hex=new THREE.Color(color).getHex(THREE.SRGBColorSpace);return {r:(hex>>16)&255,g:(hex>>8)&255,b:hex&255};};
const pointOnStroke=(x,z,points,width)=>{
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
    const t=d?clamp(((x-a[0])*dx+(z-a[1])*dz)/d,0,1):0;
    if(Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<=width/2)return true;
  }
  return points.length===1&&Math.hypot(x-points[0][0],z-points[0][1])<=width/2;
};

/** Sensor axes are physically mounted on the wrist. Their small inward tilt
 * looks below the tool, and is transformed by every robot and wrist rotation. */
export function manipulatorSensorRayV20(state,key) {
  const module=MANIPULATOR_SENSOR_MODULES_V20[key],pose=getManipulatorPose(state.robot);if(!module||!pose)return null;
  const rootQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(state.sim?.pitch||0,state.sim?.yaw||0,state.sim?.roll||0,'YXZ'));
  const rootP=new THREE.Vector3(state.sim?.x||0,state.sim?.y||0,state.sim?.z||0);
  const origin=new THREE.Vector3(...module.center).add(new THREE.Vector3(0,-module.size[1]/2,0)).applyQuaternion(pose.toolRotation).add(pose.toolMount).applyQuaternion(rootQ).add(rootP);
  const direction=new THREE.Vector3(-Math.sign(module.center[0])*.12,-1,-.30).normalize().applyQuaternion(pose.toolRotation).applyQuaternion(rootQ);
  return {origin,direction,range:module.range};
}

/** The rigid world uses conservative contact boxes, including hollow links.
 * Optical self-occlusion instead intersects the actual reusable visible solids.
 * One CPU-only model is retained per physics context; no meshes or materials
 * are allocated by subsequent sensor frames or by changing joint angles. */
function ownArmHit(ctx,state,ray,key){
 let cache=ctx.manipulatorOpticsV21;
 if(!cache){
  const model=createManipulatorModel(state.robot,true,{decorative:false});
  cache=ctx.manipulatorOpticsV21={model,raycaster:new THREE.Raycaster(),poseKey:'',meshKey:'',meshes:[],modelBuilds:1,poseUpdates:0};
 }
 const arm=state.robot.manipulator,sim=state.sim||{},meshKey=[arm.kind,arm.profile||'',arm.tool,arm.sensors?.distance===true,arm.sensors?.color===true].join(':'),poseKey=[meshKey,...(arm.angles||[]),arm.gripper,sim.x||0,sim.y||0,sim.z||0,sim.yaw||0,sim.pitch||0,sim.roll||0].join(':');
 if(cache.poseKey!==poseKey){cache.model.update(state);cache.model.group.updateMatrixWorld(true);cache.poseKey=poseKey;cache.poseUpdates++;}
 if(cache.meshKey!==meshKey){
  cache.meshKey=meshKey;cache.meshes=[];
  for(const [id,frame]of cache.model.parts){
   if(id==='chassis')continue;
   frame.traverse(mesh=>{if(!mesh.isMesh||mesh.userData.decorative)return;mesh.userData.opticalPartId=id;for(const material of [].concat(mesh.material||[]))material.side=THREE.DoubleSide;cache.meshes.push(mesh);});
  }
 }
 cache.raycaster.set(ray.origin,ray.direction);cache.raycaster.near=.00005;cache.raycaster.far=ray.range;
 const hit=cache.raycaster.intersectObjects(cache.meshes,false).find(item=>item.object.userData.opticalPartId!=='arm-sensor-'+key);
 if(!hit)return null;
 const material=Array.isArray(hit.object.material)?hit.object.material[hit.face?.materialIndex||0]:hit.object.material;
 return {distance:hit.distance,point:hit.point,partId:hit.object.userData.opticalPartId,color:rgb(material?.color||'#e7edf2')};
}

function imageColor(field,x,z,base) {
  const image=field?.image;if(!image?.sensors||image.opacity<=0)return base;
  const uv=fieldImageUV(image,x,z),pixels=uv&&fieldImagePixels(image);if(!pixels)return base;
  const px=clamp(uv.u*pixels.width-.5,0,pixels.width-1),py=clamp(uv.v*pixels.height-.5,0,pixels.height-1),x0=Math.floor(px),y0=Math.floor(py),x1=Math.min(x0+1,pixels.width-1),y1=Math.min(y0+1,pixels.height-1),tx=px-x0,ty=py-y0;
  let alpha=0,r=0,g=0,b=0;
  for(const [cx,cy,w] of [[x0,y0,(1-tx)*(1-ty)],[x1,y0,tx*(1-ty)],[x0,y1,(1-tx)*ty],[x1,y1,tx*ty]]){
    const i=(cy*pixels.width+cx)*4,a=pixels.data[i+3]/255*w;alpha+=a;r+=pixels.data[i]*a;g+=pixels.data[i+1]*a;b+=pixels.data[i+2]*a;
  }
  return {r:Math.round(r*image.opacity+base.r*(1-alpha*image.opacity)),g:Math.round(g*image.opacity+base.g*(1-alpha*image.opacity)),b:Math.round(b*image.opacity+base.b*(1-alpha*image.opacity))};
}

/** Samples authored material/paint at the actual first physical hit. Renderer
 * text and selection outlines do not become coloured optical objects. */
export function manipulatorSurfaceColorV20(ctx,state,hit,{tilePaths}={}) {
  const point=hit.hitPointWorld,ground=hit.body===ctx.groundBody;
  const object=state.objects?.find(item=>item.id===hit.body?.fieldObject?.id)||hit.body?.fieldObject;
  const base=ground?rgb(state.field?.color||'#ffffff'):rgb(object?resolveFieldAppearance(object).color:'#e7edf2');
  let color=base;
  if(hit.hitNormalWorld.y<.15)return color;
  if(ground||state.field?.image?.projection==='surface'&&isDecalSupportV23(object))color=imageColor(state.field,point.x,point.z,base);
  if(tilePaths)for(const tile of state.objects||[]){
    if(!tile.type?.startsWith('track-'))continue;
    const height=decalSurfaceSamplerV23(state.objects,tile)(point.x,point.z);if(height===null||Math.abs(height-point.y)>.001)continue;
    const d=fieldObjectDimensions(tile),c=Math.cos(tile.rotation||0),s=Math.sin(tile.rotation||0),dx=point.x-(tile.x||0),dz=point.z-(tile.z||0),x=c*dx-s*dz,z=s*dx+c*dz;
    if(Math.abs(x)>d.width/2||Math.abs(z)>d.depth/2)continue;
    if(tilePaths(tile.type,d.width,d.depth).some(path=>pointOnStroke(x,z,path,(tile.lineWidth||.02)*(d.scale||1))))color=rgb(tile.inverted?'#ffffff':tile.lineColor||'#000000');
  }
  const bounds=fieldBounds(state.field);
  if(ground&&bounds.circle&&state.field?.lineBoundary!==false){
    const band=clamp(Number.isFinite(+state.field?.boundaryWidth)?+state.field.boundaryWidth:.02,.005,.1);
    if(Math.abs(Math.hypot(point.x,point.z)-bounds.diameter/2)<=band/2)color=rgb(state.field?.boundaryColor||'#ffffff');
  }
  for(const line of state.lines||[]){
    const height=createInkSurfaceSamplerV19(state.objects,line)(point.x,point.z);
    if(height!==null&&Math.abs(height-point.y)<.001&&pointOnStroke(point.x,point.z,inkWorldPointsV19(line,state.objects),line.width||.02))color=rgb(line.color||'#000000');
  }
  // Route labels and centres are semantic overlays. Only the same enabled
  // rim used by the mobile optics is paint, on its actual support elevation.
  for(const zone of state.objects||[]){
    if(zone.type!=='zone'||!zoneInkEnabledV17(zone))continue;
    const height=decalSurfaceSamplerV23(state.objects,zone)(point.x,point.z);if(height===null||Math.abs(height-point.y)>.002)continue;
    const distance=zoneDistanceV17(zone,point.x,point.z),{rim}=zoneShapeV17(zone);
    if(distance>0||distance< -rim*zoneScaleV17(zone))continue;
    color=rgb(/^#[0-9a-f]{6}$/i.test(zone.color||'')?zone.color:ZONE_COLORS_V17[zone.zoneType]||ZONE_COLORS_V17.checkpoint);
  }
  for(const stroke of state.sim?.penStrokes||[]){
    if(!stroke.points?.length||Math.abs(stroke.points[0][1]-point.y)>.002)continue;
    if(pointOnStroke(point.x,point.z,stroke.points.map(p=>[p[0],p[2]]),stroke.width||.002))color=rgb(stroke.color||'#4264d5');
  }
  return color;
}

export function updateManipulatorSensorsV20(ctx,state,options={}) {
  if(!state.robot?.manipulator){delete state.sim.manipulatorSensors;return;}
  const installed=normalizeManipulatorSensorsV20(state.robot.manipulator.sensors);
  const sample={distanceCm:null,distanceHit:false,maxDistanceCm:200,color:null,colorHit:false,rays:{}};
  for(const key of ['distance','color']){
    if(!installed[key])continue;
    const ray=manipulatorSensorRayV20(state,key),from=new CANNON.Vec3(...ray.origin.toArray()),to=new CANNON.Vec3(...ray.origin.clone().addScaledVector(ray.direction,ray.range).toArray()),hit=new CANNON.RaycastResult();
    // Targets/floor use rigid world groups 1|2. Own arm group 4 has conservative
    // collision envelopes, so compare against its actual triangle hit below.
    // A held target remains visible after its collision mask changes.
    ctx.world.raycastClosest(from,to,{collisionFilterMask:1|2,skipBackfaces:false,checkCollisionResponse:false},hit);
    const own=ownArmHit(ctx,state,ray,key),occluded=own&&(!hit.hasHit||own.distance<hit.distance),hasHit=!!occluded||hit.hasHit;
    sample.rays[key]={origin:from.toArray(),end:occluded?own.point.toArray():hit.hasHit?hit.hitPointWorld.toArray():to.toArray(),hit:hasHit,objectId:occluded?null:hit.body?.fieldObject?.id||null,ownArm:!!occluded,partId:occluded?own.partId:null};
    if(key==='distance'){sample.distanceCm=hasHit?Math.round((occluded?own.distance:hit.distance)*10000)/100:ray.range*100;sample.distanceHit=hasHit;}
    else if(hasHit){sample.color=occluded?own.color:manipulatorSurfaceColorV20(ctx,state,hit,options);sample.colorHit=true;}
  }
  state.sim.manipulatorSensors=sample;
}
