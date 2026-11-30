import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {MANIPULATOR_SENSOR_MODULES_V20,MANIPULATOR_SENSOR_KEYS_V20,normalizeManipulatorSensorsV20} from './manipulator-sensor-contract-v20.js';

// Authored teaching mechanisms, not manufacturer CAD or a hardware calibration.
// Serial five-axis arrangement: separate wrist tilt / roll, as in the official
// ReactorX-150 reference. Dimensions and restricted teaching limits are ours.
// https://docs.trossenrobotics.com/interbotix_xsarms_docs/specifications/rx150.html
// Parallel carrier / interchangeable tools: official Dobot Magician references.
// https://www.dobot-robots.com/products/education/magician.html
// https://www.dobot-robots.com/service/faq/337.html
export const MANIPULATOR_PRESETS=Object.freeze([
  {id:'arm-articulated',kind:'articulated',label:'Угловой',description:'5 осей · наклон и вращение кисти'},
  {id:'arm-parallel',kind:'parallel',label:'Плоскопараллельный',description:'4 оси · параллелограмм'},
]);
export const MANIPULATOR_LIMITS=Object.freeze([[-90,90],[0,85],[-60,85],[-90,90],[-90,90]]);
export function manipulatorJointCount(kindOrRobot){const kind=typeof kindOrRobot==='string'?kindOrRobot:kindOrRobot?.manipulator?.kind||kindOrRobot?.kind;return kind==='articulated'?5:4;}
export function manipulatorJointLabels(kind){return kind==='parallel'?['Основание','Плечо','Вылет','Вращение кисти']:['Основание','Плечо','Локоть','Наклон кисти','Вращение кисти'];}
export const MANIPULATOR_TOOLS=Object.freeze([
  {id:'gripper',label:'Захват',length:.066,maxMass:.18},
  {id:'suction',label:'Присоска',length:.066,maxMass:.12},
  {id:'pen',label:'Ручка',length:.084,maxMass:0},
]);
export const MANIPULATOR_DIMENSIONS=Object.freeze({base:[.152,.040,.132],shoulderHeight:.085,upperLength:.135,foreLength:.147,parallelSeparation:.030,wristExtension:.024});
const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number.isFinite(+n)?+n:a));
const radians=degrees=>degrees*Math.PI/180;
const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const axisX=v(1,0,0),axisY=v(0,1,0),identity=new THREE.Quaternion();
const toolDefinition=tool=>MANIPULATOR_TOOLS.find(t=>t.id===tool)||MANIPULATOR_TOOLS[0];

export function normalizeManipulator(raw){
  if(!raw||!['articulated','parallel'].includes(raw.kind))return null;
  const defaults=raw.kind==='parallel'?[0,35,20,0]:[0,35,70,0,0];
  const angles=defaults.map((fallback,i)=>clamp(raw.angles?.[i]??fallback,...MANIPULATOR_LIMITS[i]));
  const targets=angles.map((a,i)=>clamp(raw.targets?.[i]??a,...MANIPULATOR_LIMITS[i]));
  return {kind:raw.kind,angles,targets,gripper:clamp(raw.gripper??.65,0,1),targetGripper:clamp(raw.targetGripper??raw.gripper??.65,0,1),speed:clamp(raw.speed??60,5,120),tool:toolDefinition(raw.tool).id,toolActive:raw.toolActive===true,sensors:normalizeManipulatorSensorsV20(raw.sensors)};
}
export function createManipulatorConfig(kind){return normalizeManipulator({kind});}
export function setManipulatorSensorV20(robot,key,installed){
  const arm=robot?.manipulator;if(!arm||!MANIPULATOR_SENSOR_KEYS_V20.includes(key))return false;
  const sensors=normalizeManipulatorSensorsV20(arm.sensors),changed=sensors[key]!== (installed===true);
  sensors[key]=installed===true;arm.sensors=sensors;return changed;
}
export function setManipulatorTool(robot,tool){
  const arm=robot?.manipulator;if(!arm||!MANIPULATOR_TOOLS.some(t=>t.id===tool))return false;
  const changed=arm.tool!==tool;arm.tool=tool;arm.toolActive=false;return changed;
}
export function setManipulatorToolActive(robot,active){
  const arm=robot?.manipulator;if(!arm)return false;
  arm.toolActive=active===true;if((arm.tool||'gripper')==='gripper')arm.targetGripper=arm.toolActive?0:1;return true;
}

/** Robot-local metres / degrees. The parallel carrier follows two closed
 * four-bar linkages, rather than a cosmetic counter-rotation of an open chain. */
export function getManipulatorPose(robot){
  const arm=normalizeManipulator(robot?.manipulator);if(!arm)return null;
  const [yaw,shoulder,elbow,wristAngle,wristRoll=0]=arm.angles.map(radians),{shoulderHeight,upperLength,foreLength,parallelSeparation,wristExtension}=MANIPULATOR_DIMENSIONS;
  const rotation=new THREE.Quaternion().setFromAxisAngle(axisY,yaw),base=v(0,shoulderHeight,0);
  const elbowPoint=v(0,shoulderHeight+upperLength*Math.cos(shoulder),-upperLength*Math.sin(shoulder)).applyQuaternion(rotation);
  const foreAngle=arm.kind==='parallel'?Math.PI/2+elbow:shoulder+elbow;
  const wrist=elbowPoint.clone().add(v(0,foreLength*Math.cos(foreAngle),-foreLength*Math.sin(foreAngle)).applyQuaternion(rotation));
  const upperRotation=rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axisX,-shoulder));
  const foreRotation=rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axisX,-foreAngle));
  // J4 is relative to the forearm. The neutral flange has a 90-degree offset;
  // changing J2/J3 really rotates that flange in the serial mechanism.
  const toolPitch=arm.kind==='parallel'?0:Math.PI/2-foreAngle+wristAngle;
  const wristTiltRotation=rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axisX,toolPitch));
  const toolRotation=wristTiltRotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axisY,arm.kind==='parallel'?wristAngle:wristRoll));
  const axis=v(0,-1,0).applyQuaternion(toolRotation),toolMount=wrist.clone().addScaledVector(axis,arm.kind==='articulated'?wristExtension:0),tcp=toolMount.clone().addScaledVector(axis,toolDefinition(arm.tool).length),linkages=[];
  if(arm.kind==='parallel')for(const side of [-1,1])for(const [stage,a,b]of [['upper',base,elbowPoint],['fore',elbowPoint,wrist]]){
    const lateral=v(side*.029,0,0).applyQuaternion(rotation),offset=v(0,parallelSeparation,0);
    const A=a.clone().add(lateral),B=b.clone().add(lateral),C=B.clone().add(offset),D=A.clone().add(offset);
    linkages.push({id:`${stage}-${side<0?'left':'right'}`,stage,side,points:[A,B,C,D]});
  }
  return {arm,base,elbow:elbowPoint,wrist,toolMount,tcp,axis,rotation,wristTiltRotation,toolRotation,upperRotation,foreRotation,upperLength,foreLength,foreAngle,toolPitch,linkages};
}

/** Robot-local contract for physical attachments / contact ink. Callers apply
 * the robot's sim position and orientation once. Gripper 0 = closed, 1 = open. */
export function getManipulatorToolPose(robot){
  const p=getManipulatorPose(robot);if(!p)return null;
  const point=(x,y,z)=>v(x,y,z).applyQuaternion(p.toolRotation).add(p.toolMount),definition=toolDefinition(p.arm.tool);
  return {kind:p.arm.tool,active:p.arm.toolActive,tcp:p.tcp,axis:p.axis,rotation:p.toolRotation,
    gripCenter:point(0,-.052,0),opening:.006+.060*p.arm.gripper,targetOpening:.006+.060*p.arm.targetGripper,
    closing:p.arm.targetGripper<p.arm.gripper-1e-4||p.arm.targetGripper<=.05,
    gripDepth:.018,gripHeight:.028,suctionRadius:.008,maxMass:definition.maxMass,
    strokeWidth:.002,color:'#4264d5',contactTolerance:.003};
}
function part(id,center,size,quaternion=identity,style='case',extra={}){
  return {id,center:center.isVector3?center.toArray():center,size,quaternion:quaternion.toArray(),style,...extra};
}
function segment(id,a,b,width,depth,quaternion,style='link',extra={}){
  return part(id,a.clone().add(b).multiplyScalar(.5),[width,a.distanceTo(b),depth],quaternion,style,extra);
}
export function getManipulatorCollisionBoxes(robot){
  const p=getManipulatorPose(robot);if(!p)return [];
  const {arm,rotation,toolRotation:q}=p,parallel=arm.kind==='parallel',point=(x,y,z)=>v(x,y,z).applyQuaternion(q).add(p.toolMount);
  const result=[
    part('arm-base',[0,.020,0],[.152,.040,.132],identity,'base'),
    part('arm-turret',[0,.057,0],[.104,.034,.104],rotation,'turret'),
    part('arm-shoulder',p.base,[.082,.056,.056],rotation,'joint',{axis:'x'}),
    segment('arm-upper',p.base,p.elbow,parallel?.030:.037,.030,p.upperRotation,'link',{trim:.030}),
    part('arm-elbow',p.elbow,[.068,.044,.044],parallel?rotation:p.upperRotation,'joint',{axis:'x'}),
    segment('arm-fore',p.elbow,p.wrist,parallel?.027:.033,.027,p.foreRotation,'link',{trim:.026}),
    part('arm-wrist',p.wrist,parallel?[.046,.044,.046]:[.054,.036,.036],parallel?rotation:p.foreRotation,parallel?'yaw-wrist':'joint',{axis:parallel?'y':'x'}),
  ];
  // Joint housings own the trimmed end regions. The shell's contact envelope
  // remains the same size as its actual visible solid, with no invisible link.
  for(const spec of result)if(spec.style==='link')spec.size[1]-=spec.trim;
  if(!parallel){
    const mounted=(x,y,z)=>v(x,y,z).applyQuaternion(p.wristTiltRotation).add(p.wrist);
    for(const side of [-1,1])result.push(part('arm-wrist-yoke-'+(side<0?'left':'right'),mounted(side*.022,-.006,0),[.006,.026,.028],p.wristTiltRotation,'wrist-yoke',{side}));
    result.push(part('arm-wrist-roll',mounted(0,-.014,0),[.034,.020,.034],p.wristTiltRotation,'roll-wrist'));
    result.push(part('arm-wrist-output',mounted(0,-.025,0),[.030,.004,.030],q,'roll-output'));
  }
  for(const loop of p.linkages){
    const [A,B,C,D]=loop.points,orientation=loop.stage==='upper'?p.upperRotation:p.foreRotation;
    const rod=segment('arm-parallel-'+loop.id,D,C,.012,.012,orientation,'tie-rod');rod.size[1]+=.012;result.push(rod);
    if(loop.stage==='upper')result.push(part('arm-coupler-base-'+loop.side,A.clone().add(D).multiplyScalar(.5),[.012,.042,.020],rotation,'coupler'));
    result.push(part('arm-coupler-'+(loop.stage==='upper'?'elbow':'wrist')+'-'+loop.side,B.clone().add(C).multiplyScalar(.5),[.012,.042,.020],rotation,'coupler'));
  }
  if(arm.tool==='gripper'){
    result.push(part('arm-tool',point(0,-.021,0),[.084,.040,.042],q,'gripper-body'));
    const opening=.006+.060*arm.gripper;
    for(const side of [-1,1])result.push(part(side<0?'arm-finger-left':'arm-finger-right',point(side*(opening/2+.004),-.052,0),[.008,.028,.018],q,'finger',{side}));
  }else if(arm.tool==='suction'){
    result.push(part('arm-tool',point(0,-.021,0),[.030,.040,.032],q,'suction-body'));
    result.push(part('arm-suction-neck',point(0,-.047,0),[.009,.023,.009],q,'suction-neck'));
    result.push(part('arm-suction-cup',point(0,-.0585,0),[.016,.015,.016],q,'suction-cup'));
  }else{
    result.push(part('arm-tool',point(0,-.021,0),[.028,.040,.032],q,'pen-holder'));
    result.push(part('arm-pen-shaft',point(0,-.0445,0),[.009,.063,.009],q,'pen-shaft'));
    result.push(part('arm-pen-tip',point(0,-.080,0),[.002,.008,.002],q,'pen-tip'));
  }
  for(const [key,module] of Object.entries(MANIPULATOR_SENSOR_MODULES_V20))if(arm.sensors[key])result.push(part('arm-sensor-'+key,point(...module.center),[...module.size],q,'optical-module',{sensorKind:key}));
  return result;
}
export function stepManipulator(state,dt){
  const raw=state.robot?.manipulator;if(!raw)return;
  const arm=normalizeManipulator(raw),time=clamp(dt,0,.25),amount=arm.speed*time;
  // Coordinate a multi-axis move in joint space. Independent max-speed clamps
  // finish the wrist early and tip a level tool while the other joints move.
  // A shared fraction preserves relative-angle compensation and never exceeds
  // the requested per-axis maximum speed. Single-axis moves behave as before.
  const deltas=arm.angles.map((a,i)=>arm.targets[i]-a),largest=Math.max(...deltas.map(Math.abs));
  const fraction=largest>0?Math.min(1,amount/largest):0;
  arm.angles=arm.angles.map((a,i)=>a+deltas[i]*fraction);
  arm.gripper+=clamp(arm.targetGripper-arm.gripper,-time*1.5,time*1.5);
  const boxes=getManipulatorCollisionBoxes({...state.robot,manipulator:arm});
  const clear=boxes.filter(b=>b.id!=='arm-base').every(b=>{
    const m=new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().fromArray(b.quaternion)).elements;
    const halfY=Math.abs(m[1])*b.size[0]/2+Math.abs(m[5])*b.size[1]/2+Math.abs(m[9])*b.size[2]/2;
    return b.center[1]-halfY>=(b.id==='arm-pen-tip'?.0002:.002);
  });
  state.sim||={};
  if(clear){raw.angles=arm.angles;raw.gripper=arm.gripper;state.sim.armBlocked=false;}else state.sim.armBlocked=true;
  raw.targets=arm.targets;raw.tool=arm.tool;raw.toolActive=arm.toolActive;state.sim.left=0;state.sim.right=0;state.sim.speed=0;
}

function roundedPlateGeometry(width,height,depth){
  const shape=new THREE.Shape(),w=width/2-.001,d=depth/2-.001,r=.009;
  shape.moveTo(-w+r,-d);shape.lineTo(w-r,-d);shape.quadraticCurveTo(w,-d,w,-d+r);shape.lineTo(w,d-r);shape.quadraticCurveTo(w,d,w-r,d);shape.lineTo(-w+r,d);shape.quadraticCurveTo(-w,d,-w,d-r);shape.lineTo(-w,-d+r);shape.quadraticCurveTo(-w,-d,-w+r,-d);
  for(const x of [-width*.38,width*.38])for(const z of [-depth*.36,depth*.36]){const hole=new THREE.Path();hole.absarc(x,z,.0036,0,Math.PI*2,true);shape.holes.push(hole);}
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:height-.002,steps:1,bevelEnabled:true,bevelThickness:.001,bevelSize:.001,bevelSegments:1,curveSegments:5});
  geometry.rotateX(-Math.PI/2);geometry.translate(0,-height/2+.001,0);return geometry;
}

function linkSidePlateGeometry(height,depth,thickness){
  const bevel=.0003,halfDepth=depth/2-bevel,halfHeight=height/2-bevel,r=Math.min(.004,depth/4),shape=new THREE.Shape();
  shape.moveTo(-halfDepth+r,-halfHeight);shape.lineTo(halfDepth-r,-halfHeight);shape.quadraticCurveTo(halfDepth,-halfHeight,halfDepth,-halfHeight+r);shape.lineTo(halfDepth,halfHeight-r);shape.quadraticCurveTo(halfDepth,halfHeight,halfDepth-r,halfHeight);shape.lineTo(-halfDepth+r,halfHeight);shape.quadraticCurveTo(-halfDepth,halfHeight,-halfDepth,halfHeight-r);shape.lineTo(-halfDepth,-halfHeight+r);shape.quadraticCurveTo(-halfDepth,-halfHeight,-halfDepth+r,-halfHeight);
  const opening=new THREE.Path();opening.absellipse(0,0,depth*.22,height*.29,0,Math.PI*2,true);shape.holes.push(opening);
  const bodyDepth=thickness-2*bevel,geometry=new THREE.ExtrudeGeometry(shape,{depth:bodyDepth,steps:1,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,curveSegments:8});
  geometry.rotateY(Math.PI/2);geometry.translate(-bodyDepth/2,0,0);return geometry;
}

/** Real mesh geometry shares frames and envelopes with collision geometry.
 * Fasteners and housings remain bounded; only the flexible cable is cosmetic. */
export function createManipulatorModel(config,onField=false){
  const group=new THREE.Group(),parts=new Map(),nodes=new Map(),geometries=new Map();
  const mat=(color,metalness=.10,roughness=.53)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const mats={shell:mat('#e8edf2'),white:mat('#f5f6f5'),blue:mat('#6d89cc'),blueDark:mat('#536da9'),metal:mat('#afbdc9',.48,.35),lightMetal:mat('#d1d9df',.44,.36),graphite:mat('#74818e',.16),rubber:mat('#7b8790',.02,.87),wire:mat('#677c92'),ink:mat('#4264d5'),brass:mat('#c3b181',.48),led:mat('#9bb1ca')};
  function cached(key,make){if(!geometries.has(key))geometries.set(key,make());return geometries.get(key);}
  function mesh(parent,geometry,material,position=[0,0,0],edge=false,name=''){
    const node=new THREE.Mesh(geometry,material);node.position.fromArray(position);node.name=name;node.castShadow=true;node.receiveShadow=true;node.userData.selection={kind:'robot'};parent.add(node);
    // The shared normal-aware feature-edge pass owns outlines. A second
    // EdgesGeometry layer here doubled lines and exposed round tessellation.
    node.userData.noFeatureEdges=!edge;
    return node;
  }
  function box(parent,w,h,d,material,position=[0,0,0],edge=true,r=.002){return mesh(parent,cached(`b:${w}:${h}:${d}:${r}`,()=>new RoundedBoxGeometry(w,h,d,1,Math.min(r,w/4,h/4,d/4))),material,position,edge);}
  function cylinder(parent,r,h,material,position=[0,0,0],axis='y',edge=false,segments=20){
    const node=mesh(parent,cached(`c:${r}:${h}:${segments}`,()=>new THREE.CylinderGeometry(r,r,h,segments)),material,position,edge);if(axis==='x')node.rotation.z=Math.PI/2;if(axis==='z')node.rotation.x=Math.PI/2;return node;
  }
  function screw(parent,position,axis='x',radius=.0017){const head=cylinder(parent,radius,.0012,mats.metal,position,axis,false,6);head.name='fastener-head';return head;}
  function flange(parent,radius,x,diameter){
    cylinder(parent,radius,.003,mats.lightMetal,[x,0,0],'x',true);
    cylinder(parent,radius*.64,.0032,mats.graphite,[x,0,0],'x');
    cylinder(parent,radius*.48,.0034,mats.blue,[x,0,0],'x',true);
    for(let i=0;i<4;i++){const angle=Math.PI/4+i*Math.PI/2;screw(parent,[x+Math.sign(x)*.0011,Math.cos(angle)*diameter,Math.sin(angle)*diameter]);}
  }
  const ledNodes=[];
  function buildPart(spec){
    const frame=new THREE.Group();frame.name=spec.id;frame.userData.collisionId=spec.id;frame.userData.contactEnvelope=[...spec.size];frame.userData.selection={kind:'robot'};
    const [w,h,d]=spec.size;group.add(frame);nodes.set(spec.id,frame);parts.set(spec.id,frame);
    if(spec.style==='base'){
      mesh(frame,cached('base-plate',()=>roundedPlateGeometry(w,h-.0004,d)),mats.shell,[0,0,0],true);
      box(frame,w*.72,.002,d*.73,mats.white,[0,h/2-.001,0],true,.001);
      for(const x of [-w*.38,w*.38])for(const z of [-d*.36,d*.36]){const washer=mesh(frame,cached('base-washer',()=>new THREE.RingGeometry(.0036,.0051,12)),mats.metal,[x,h/2,z]);washer.rotation.x=-Math.PI/2;}
      box(frame,.027,.009,.001,mats.graphite,[.031,-.002,d/2-.0006],false,.0004);box(frame,.011,.009,.001,mats.blue,[-.029,-.002,d/2-.0006],false,.0004);
      for(let i=0;i<5;i++)box(frame,.001,.007,.011,mats.graphite,[-w/2+.0006,.001,(i-2)*.014],false,.0004);
      parts.set('chassis',frame);
    }else if(spec.style==='turret'){
      cylinder(frame,w/2,h-.0004,mats.shell,[0,0,0],'y',true,32);cylinder(frame,w*.46,.005,mats.graphite,[0,-h/2+.0025,0],'y',true,32);cylinder(frame,w*.40,.004,mats.white,[0,h/2-.002,0],'y',true,24);
      for(const side of [-1,1])box(frame,.011,.027,.043,mats.white,[side*.031,.001,0]);
    }else if(spec.style==='joint'){
      box(frame,w*.57,h*.80,d-.0004,mats.graphite,[w*.10,0,0],true,.004);box(frame,w*.19,h*.84,d*.82,mats.shell,[-w*.28,0,0],true,.003);
      cylinder(frame,h*.15,w,mats.metal,[0,0,0],'x',false,16);flange(frame,h*.5,-w/2+.0017,h*.30);flange(frame,h*.5,w/2-.0017,h*.30);
      box(frame,w*.30,h*.18,.0012,mats.blue,[w*.12,h*.18,d/2-.0006],false,.0004);for(const y of [-h*.24,h*.24])screw(frame,[w*.23,y,-d/2+.0006],'z');
    }else if(spec.style==='link'){
      const thickness=.004;
      for(const side of [-1,1])mesh(frame,cached('link-side:'+h+':'+d,()=>linkSidePlateGeometry(h,d,thickness)),side<0?mats.shell:mats.blue,[side*(w/2-thickness/2-.0002),0,0],true,'open-link-side');
      for(const end of [-1,1]){
        box(frame,w-.0004,.009,d-.0004,mats.lightMetal,[0,end*(h/2-.0045),0],true,.0015);
        cylinder(frame,.003,w-.0004,mats.lightMetal,[0,end*h*.34,0],'x',false,12);
        for(const side of [-1,1])screw(frame,[side*(w/2-.0006),end*h*.34,0],'x',.0017);
      }
    }else if(spec.style==='tie-rod'){
      const length=h-.012;box(frame,.006,length,.009,mats.lightMetal,[0,0,0],true,.002);
      for(const y of [-length/2,length/2]){cylinder(frame,.006,.010,mats.lightMetal,[0,y,0],'x',true,16);cylinder(frame,.003,.012,mats.graphite,[0,y,0],'x',false,12);screw(frame,[.0051,y,0],'x',.0020);screw(frame,[-.0051,y,0],'x',.0020);}
    }else if(spec.style==='coupler'){
      box(frame,.008,h,d,mats.shell,[0,0,0],true,.004);
      for(const y of [-.015,.015]){cylinder(frame,.006,.012,mats.lightMetal,[0,y,0],'x',true,16);cylinder(frame,.0025,.012,mats.blue,[0,y,0],'x',false,12);}
    }else if(spec.style==='yaw-wrist'){
      box(frame,w,h*.70,d,mats.shell,[0,h*.15,0],true,.003);cylinder(frame,w/2,.007,mats.graphite,[0,-h/2+.0035,0],'y',true,24);cylinder(frame,w*.38,.010,mats.blue,[0,-h/2+.005,0],'y',true,24);
      for(const side of [-1,1])flange(frame,.011,side*(w/2-.0018),.0065);for(const x of [-.012,.012])screw(frame,[x,h/2-.0007,.012],'y');
    }else if(spec.style==='wrist-yoke'){
      mesh(frame,cached('wrist-yoke-plate',()=>linkSidePlateGeometry(h,d,w-.0004)),mats.lightMetal,[0,0,0],true,'tilting-wrist-yoke');
      for(const y of [-h*.34,h*.34])screw(frame,[spec.side*(w/2-.0006),y,0],'x',.0018);
    }else if(spec.style==='roll-wrist'){
      cylinder(frame,w/2,h-.0004,mats.shell,[0,0,0],'y',true,24);cylinder(frame,w*.49,.004,mats.blue,[0,-h/2+.0022,0],'y',true,24);
      for(let i=0;i<4;i++){const angle=Math.PI/4+i*Math.PI/2;screw(frame,[Math.sin(angle)*.012,h/2-.0006,Math.cos(angle)*.012],'y',.0015);}
      box(frame,.004,.005,.0006,mats.graphite,[0,.001,d/2-.0004],false,.0002);
    }else if(spec.style==='roll-output'){
      cylinder(frame,w/2,h-.0004,mats.lightMetal,[0,0,0],'y',true,24);
      for(let i=0;i<4;i++){const angle=i*Math.PI/2;screw(frame,[Math.sin(angle)*.010,h/2-.0006,Math.cos(angle)*.010],'y',.0014);}
      box(frame,.006,.0006,.004,mats.blue,[.010,-h/2+.0003,0],false,.0002);
    }else if(spec.style==='gripper-body'){
      box(frame,w,.010,.021,mats.lightMetal,[0,-h/2+.005,0],true,.002);box(frame,.035,h-.0004,.034,mats.shell,[0,0,0],true,.004);box(frame,.026,h*.67,d,mats.blue,[0,h*.08,0],true,.003);cylinder(frame,.016,.004,mats.metal,[0,h/2-.002,0],'y',true,20);
      for(const x of [-w*.39,w*.39])screw(frame,[x,-h/2+.004,.010],'z',.0014);for(let i=0;i<9;i++)box(frame,.001,.003,.003,mats.graphite,[(i-4)*.007,-h/2+.007,.011],false,.0003);
      // Two exposed linear guides explain how the jaws stay parallel. Their
      // bearings and drive housing lie inside the same contact envelope.
      for(const z of [-.008,.008])cylinder(frame,.0018,w*.88,mats.lightMetal,[0,-.012,z],'x',false,12).name='gripper-linear-guide';
      for(const x of [-w*.37,w*.37])box(frame,.008,.011,.020,mats.graphite,[x,-.009,0],true,.0012);
      ledNodes.push(box(frame,.006,.003,.001,mats.led,[0,.006,d/2-.0005],false,.0003));
    }else if(spec.style==='finger'){
      box(frame,w-.0008,h,d,mats.lightMetal,[0,0,0],true,.002);box(frame,.0013,h*.76,d*.86,mats.rubber,[-spec.side*(w/2-.0008),-.002,0],true,.0006);
      for(const y of [-.008,-.004,0,.004,.008])box(frame,.0015,.0006,d*.8,mats.graphite,[-spec.side*(w/2-.00075),y,0],false,.0002);screw(frame,[spec.side*(w/2-.00065),.008,0],'x',.0016);
    }else if(spec.style==='suction-body'){
      box(frame,w,h-.0004,d,mats.white,[0,0,0],true,.004);cylinder(frame,.010,.012,mats.blue,[0,-h/2+.006,0],'y',true,16);cylinder(frame,.006,.007,mats.brass,[w/2-.0035,.004,0],'x',true,12);
      ledNodes.push(box(frame,.006,.004,.001,mats.led,[0,.003,d/2-.0005],false,.0003));for(const x of [-.009,.009])screw(frame,[x,h/2-.0007,.007],'y');
    }else if(spec.style==='suction-neck'){
      cylinder(frame,w/2-.0002,h,mats.brass,[0,0,0],'y',true,16);cylinder(frame,w/2,h*.18,mats.lightMetal,[0,h*.28,0],'y',true,12);
    }else if(spec.style==='suction-cup'){
      const profile=[[.010,-.0075],[.012,-.0065],[.010,-.004],[.007,-.002],[.010,.0005],[.006,.003],[.005,.0075],[.0035,.0075],[.004,.003],[.006,-.002],[.009,-.0045],[.010,-.0055],[.010,-.0075]].map(([x,y])=>new THREE.Vector2(x*2/3,y));
      mesh(frame,cached('bellows-cup',()=>new THREE.LatheGeometry(profile,20)),mats.blue,[0,0,0],true);
    }else if(spec.style==='pen-holder'){
      box(frame,w,h,d*.43,mats.shell,[0,0,d*.285],true,.003);
      for(const y of [-h*.32,h*.32]){const ring=mesh(frame,cached('pen-clamp',()=>new THREE.TorusGeometry(.0066,.0023,6,16)),mats.lightMetal,[0,y,0],true);ring.rotation.x=Math.PI/2;box(frame,.011,.006,.009,mats.blue,[.0085,y,.002],true,.001);screw(frame,[w/2-.0007,y,.002],'x',.0018);}
      ledNodes.push(box(frame,.005,.003,.001,mats.led,[0,.005,d/2-.0005],false,.0003));
    }else if(spec.style==='pen-shaft'){
      cylinder(frame,w/2-.00015,h,mats.ink,[0,0,0],'y',true,12);cylinder(frame,w/2,.009,mats.white,[0,h/2-.0045,0],'y',false,12);cylinder(frame,w/2,.006,mats.lightMetal,[0,-h/2+.003,0],'y',true,12);
    }else if(spec.style==='pen-tip')mesh(frame,cached('pen-nib',()=>new THREE.CylinderGeometry(.001,.0001,.008,12)),mats.graphite,[0,0,0],false);
    else if(spec.style==='optical-module'){
      box(frame,w,.0016,d,mats.blue,[0,h/2-.0008,0],true,.0005);
      box(frame,.012,h-.0016,.006,mats.graphite,[0,-.0008,0],true,.001);
      for(const x of [-.003,.003])cylinder(frame,.0018,.0003,spec.sensorKind==='color'?mats.white:mats.led,[x,-h/2+.00015,0],'y',false,12).name='arm-'+spec.sensorKind+'-optical-port';
      for(const x of [-w*.40,w*.40])screw(frame,[x,h/2-.0006,0],'y',.0013);
      frame.userData.sensorKind=spec.sensorKind;
    }
    return frame;
  }
  const cableGroup=new THREE.Group();cableGroup.name='arm-cable-harness';cableGroup.userData.decorative=true;group.add(cableGroup);
  const cableSegments=Array.from({length:16},()=>{const node=cylinder(cableGroup,.0021,1,mats.wire,[0,0,0],'y',false,6);node.userData.decorative=true;return node;});
  let modelKey='';
  function update(state){
    const robot=state?.robot||config,p=getManipulatorPose(robot);if(!p)return;
    const specs=getManipulatorCollisionBoxes(robot),key=p.arm.kind+':'+p.arm.tool+':'+p.arm.sensors.distance+':'+p.arm.sensors.color;
    if(key!==modelKey){for(const node of nodes.values())group.remove(node);nodes.clear();parts.clear();ledNodes.length=0;for(const spec of specs)buildPart(spec);modelKey=key;}
    for(const spec of specs){const frame=nodes.get(spec.id);frame.position.fromArray(spec.center);frame.quaternion.fromArray(spec.quaternion);}
    const off=(point,x,y,z)=>point.clone().add(v(x,y,z).applyQuaternion(p.rotation));
    const spans=[[off(p.base,-.042,.012,.017),off(p.elbow,-.041,.012,.016)],[off(p.elbow,-.040,.010,.017),off(p.wrist,-.030,.016,.018)]];
    spans.forEach(([a,b],index)=>{
      const bend=v(-.009,.026,.013).applyQuaternion(p.rotation),curve=new THREE.CubicBezierCurve3(a,a.clone().lerp(b,.25).add(bend),a.clone().lerp(b,.75).add(bend),b);
      for(let i=0;i<8;i++){const start=curve.getPoint(i/8),end=curve.getPoint((i+1)/8),node=cableSegments[index*8+i];node.position.copy(start).add(end).multiplyScalar(.5);node.quaternion.setFromUnitVectors(axisY,end.clone().sub(start).normalize());node.scale.y=start.distanceTo(end);}
    });
    const engaged=p.arm.tool==='gripper'?p.arm.targetGripper<.15:p.arm.toolActive;mats.led.color.set(engaged?'#54ac9a':'#9bb1ca');
    if(onField){group.position.set(state.sim?.x||0,state.sim?.y||0,state.sim?.z||0);group.rotation.set(state.sim?.pitch||0,state.sim?.yaw||0,state.sim?.roll||0,'YXZ');}
    group.name='stationary-'+p.arm.kind;group.userData.manipulator=true;group.userData.manipulatorTool=p.arm.tool;
  }
  update({robot:config,sim:{}});
  return {group,parts,update,layout:{baseY:0,topY:.41,track:.152,wheelZ:0},manipulator:true};
}

export function manipulatorPreviewSVG(kind){
  const parallel=kind==='parallel';
  return `<svg viewBox="0 0 160 112" role="img" aria-label="${parallel?'Плоскопараллельный':'Угловой'} манипулятор"><ellipse cx="77" cy="103" rx="51" ry="6" fill="#e5ebf3"/><path d="m33 91 35-9 39 10-34 13-40-8Z" fill="#dfe7ef" stroke="#69798c"/><path d="M33 91v6l40 10v-5m34-10v6l-34 9" fill="#bac8d6" stroke="#69798c"/><ellipse cx="68" cy="84" rx="22" ry="9" fill="#c4d1df" stroke="#5c7088"/><path d="M53 83V69q0-7 14-7t14 7v14" fill="#edf1f4" stroke="#5c7088"/><path d="m64 70 25-43 36 26" fill="none" stroke="#63778d" stroke-width="18" stroke-linejoin="round"/><path d="m64 70 25-43 36 26" fill="none" stroke="#e9eef1" stroke-width="13" stroke-linejoin="round"/><path d="m68 68 23-39 32 24" fill="none" stroke="#9bb0d0" stroke-width="3" stroke-linejoin="round"/>${parallel?'<path d="m55 59 25-43 36 26m-61 17 9 11m16-54 9 11m27 15 9 11" fill="none" stroke="#738aa1" stroke-width="4" stroke-linejoin="round"/><path d="m55 59 25-43 36 26" fill="none" stroke="#d6e0e8" stroke-width="2"/>':''}<g fill="#6f8ac6" stroke="#4b6386" stroke-width="1.2"><ellipse cx="63" cy="70" rx="10" ry="11"/><ellipse cx="89" cy="27" rx="9" ry="10"/><ellipse cx="125" cy="53" rx="8" ry="9"/></g><g fill="#c9d6e3"><circle cx="63" cy="70" r="3"/><circle cx="89" cy="27" r="3"/><circle cx="125" cy="53" r="2.5"/></g><g transform="translate(125 60) rotate(${parallel?0:-16})"><rect x="-9" y="0" width="18" height="13" rx="3" fill="#dce5ec" stroke="#69798c"/><path d="M-12 13h24M-10 14v16h4m16-16v16h-4" fill="none" stroke="#788a9a" stroke-width="4" stroke-linecap="round"/><path d="M-6 25v5m12-5v5" stroke="#4f647b" stroke-width="2"/></g><path d="M50 70Q43 47 78 23" fill="none" stroke="#72869b" stroke-width="2.5"/></svg>`;
}
