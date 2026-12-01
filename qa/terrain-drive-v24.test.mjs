import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as CANNON from 'cannon-es';
import {robotPresetConfig} from '../src/robot-presets-v14.js';
import {getRobotContactGeometry} from '../src/robot-contact-v15.js';
import {getRobotGroundClearance} from '../src/robot-model.js';
import {modularRampCourse} from '../src/field-geometry-v8.js';
import {resetSimulation, stepSimulation, placeRobotOnSurface, getTerrainClearance} from '../src/physics.js';
import {normalizeDriveModelV17} from '../src/drive-model-v17.js';

const sources=['src/physics.js','src/drive-model-v17.js','src/robot-presets-v14.js','src/catalog.js','src/robot-model.js','src/robot-contact-v15.js','src/wheel-parts-v21.js','assets/wheel-v21/generated.js','src/layout-settings-v6.js','src/round-platform-v8.js','src/field-geometry-v8.js','src/field-surfaces-v19.js','src/field-runtime-v9.js','src/field-properties-v10.js','qa/terrain-drive-v24.test.mjs'];
const hashes=()=>Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]));
const testedSources=hashes(),checks=[],failures=[],measurements={straight:[],abilities:[],landings:[],stress:[],raisedPassage:[],borders:[],clearTurns:[],circularBorders:[]};
const check=(name,run)=>test(name,()=>{try{run();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false});failures.push({name,error:error.message});throw error;}});
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} versus ${b}`);
const command=(left,right=left)=>({powered:true,pattern:'straight',programDrive:{left,right}});
const radians=degrees=>degrees*Math.PI/180;
const snapshot=s=>Object.fromEntries(['x','y','z','yaw','pitch','roll','time','grounded','fallen','status'].map(key=>[key,s.sim[key]]));

function project(id,objects=[],start={x:0,z:0,yaw:0}){
 const state={robot:robotPresetConfig(id),sim:{},objects:structuredClone(objects),lines:[],field:{width:16,depth:16,border:false,color:'#ffffff',start},circuit:{}};
 resetSimulation(state);return state;
}

/** Lowest point of the real simplified collider, including rotated wheel axes.
 * The origin alone cannot prove that an overturned robot remains above ground. */
function colliderFloorClearance(state,geometry){
 const q=new CANNON.Quaternion();q.setFromEuler(state.sim.pitch,state.sim.yaw,state.sim.roll,'YXZ');let lowest=Infinity;
 for(const part of geometry.parts){
  const center=q.vmult(new CANNON.Vec3(...part.center));let half;
  if(part.kind==='sphere')half=part.radius;
  else if(part.kind==='wheel'){
   const axis=q.vmult(new CANNON.Vec3(Math.cos(part.yaw||0),0,-Math.sin(part.yaw||0)));
   half=Math.abs(axis.y)*part.width/2+Math.sqrt(Math.max(0,1-axis.y**2))*part.radius;
  }else half=[new CANNON.Vec3(1,0,0),new CANNON.Vec3(0,1,0),new CANNON.Vec3(0,0,1)].reduce((sum,axis,i)=>sum+Math.abs(q.vmult(axis).y)*part.size[i]/2,0);
  lowest=Math.min(lowest,state.sim.y+center.y-half);
 }
 return lowest;
}

/** Project the production collider primitives onto the actual rectangular
 * board axes. A centre-radius limit would incorrectly turn the square into a
 * circle and can miss a chassis corner rotating through the external wall. */
function colliderBoardBounds(state,geometry){
 const q=new CANNON.Quaternion();q.setFromEuler(state.sim.pitch||0,state.sim.yaw||0,state.sim.roll||0,'YXZ');
 const axes=[new CANNON.Vec3(1,0,0),new CANNON.Vec3(0,1,0),new CANNON.Vec3(0,0,1)].map(axis=>q.vmult(axis));
 const bounds={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity};
 for(const part of geometry.parts){
  const center=q.vmult(new CANNON.Vec3(...part.center)),wheelAxis=part.kind==='wheel'?q.vmult(new CANNON.Vec3(Math.cos(part.yaw||0),0,-Math.sin(part.yaw||0))):null;
  for(const axis of ['x','z']){
   const half=part.kind==='sphere'?part.radius:part.kind==='wheel'?Math.abs(wheelAxis[axis])*part.width/2+Math.sqrt(Math.max(0,1-wheelAxis[axis]**2))*part.radius:axes.reduce((sum,vector,i)=>sum+Math.abs(vector[axis])*part.size[i]/2,0);
   const position=state.sim[axis]+center[axis],capital=axis.toUpperCase();bounds['min'+capital]=Math.min(bounds['min'+capital],position-half);bounds['max'+capital]=Math.max(bounds['max'+capital],position+half);
  }
 }
 return {...bounds,clearance:Math.min(state.field.width/2+bounds.minX,state.field.width/2-bounds.maxX,state.field.depth/2+bounds.minZ,state.field.depth/2-bounds.maxZ)};
}

function borderProject(id,yaw){
 const state=project(id==='legacy'?'user':id,[],{x:0,z:0,yaw});
 if(id==='legacy')state.robot={wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:1,placements:{sensor:{x:0,y:.12,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}}};
 state.robot.driveModel={mismatchPercent:2.4};state.field={...state.field,width:3,depth:3,border:true};resetSimulation(state);state.sim.running=true;
 const geometry=id==='legacy'?{parts:[{kind:'box',center:[0,.0435,0],size:[.182,.075,.18]}]}:getRobotContactGeometry(state.robot);
 return {state,geometry};
}

/** Independent per-component projection for the flat circular-board probe.
 * It checks each box corner, the wheel's exact horizontal rectangle and the
 * sphere's disk; it does not reuse the production aggregate envelope. */
function colliderCircleClearance(state,geometry){
 near(state.sim.pitch,0);near(state.sim.roll,0);
 const c=Math.cos(state.sim.yaw),s=Math.sin(state.sim.yaw),radius=state.field.diameter/2,project=(x,z)=>[state.sim.x+c*x+s*z,state.sim.z-s*x+c*z];let clearance=Infinity;
 for(const part of geometry.parts){
  if(part.kind==='sphere'){clearance=Math.min(clearance,radius-Math.hypot(...project(part.center[0],part.center[2]))-part.radius);continue;}
  const points=[];
  if(part.kind==='box')for(const x of [-part.size[0]/2,part.size[0]/2])for(const z of [-part.size[2]/2,part.size[2]/2])points.push([part.center[0]+x,part.center[2]+z]);
  else for(const side of [-1,1])for(const rim of [-1,1]){const a=part.yaw||0;points.push([part.center[0]+side*part.width/2*Math.cos(a)+rim*part.radius*Math.sin(a),part.center[2]-side*part.width/2*Math.sin(a)+rim*part.radius*Math.cos(a)]);}
  for(const point of points)clearance=Math.min(clearance,radius-Math.hypot(...project(...point)));
 }
 return clearance;
}

function observe(state,geometry,stats,frame,{terrain=true}={}){
 const s=state.sim;
 for(const key of ['x','y','z','yaw','pitch','roll'])assert.ok(Number.isFinite(s[key]),`${key} must remain finite`);
 stats.minimumColliderY=Math.min(stats.minimumColliderY,colliderFloorClearance(state,geometry));
 if(terrain)stats.minimumTerrainClearance=Math.min(stats.minimumTerrainClearance,getTerrainClearance(state).clearance);
 stats.peakY=Math.max(stats.peakY,s.y);stats.maxAbsX=Math.max(stats.maxAbsX,Math.abs(s.x));
 stats.maxPitch=Math.max(stats.maxPitch,Math.abs(s.pitch));stats.maxRoll=Math.max(stats.maxRoll,Math.abs(s.roll));
 stats.maximumVerticalStep=Math.max(stats.maximumVerticalStep,Math.abs(s.y-stats.previousY));stats.previousY=s.y;
 if(!s.grounded)stats.airborneSteps++;
 if(s.fallen)stats.fallenSteps++;
 if(/упирается|Препятствие/.test(s.status))stats.blockedSteps++;
 if(s.status!==stats.lastStatus&&stats.transitions.length<20){stats.transitions.push({frame,...snapshot(state)});stats.lastStatus=s.status;}
}
const emptyStats=state=>({minimumColliderY:Infinity,minimumTerrainClearance:Infinity,peakY:state.sim.y,maxAbsX:0,maxPitch:0,maxRoll:0,maximumVerticalStep:0,previousY:state.sim.y,airborneSteps:0,fallenSteps:0,blockedSteps:0,lastStatus:state.sim.status,transitions:[]});

function traverse(id,angle,{kind='modular',width=.6,depth=.6,plateau=.4,duty=id==='user'?.7:.85,yaw=0}={}){
 const height=Math.tan(radians(angle))*depth;
 const raw=kind==='hill'?[{id:'ridge',type:'hill',x:0,z:0,width,depth:depth*2,height,locked:true,material:'pvc'}]:[
  {id:'up',type:'ramp',x:0,z:(depth+plateau)/2,width,depth,height,locked:true,material:'pvc'},
  {id:'deck',type:'platform',x:0,z:0,width,depth:plateau,height,locked:true,material:'pvc'},
  {id:'down',type:'ramp',x:0,z:-(depth+plateau)/2,width,depth,height,rotation:Math.PI,locked:true,material:'pvc'},
 ];
 const end=kind==='hill'?depth:depth+plateau/2,startDistance=end+.3;
 const rotate=(x,z)=>({x:Math.cos(yaw)*x+Math.sin(yaw)*z,z:-Math.sin(yaw)*x+Math.cos(yaw)*z});
 const objects=raw.map(object=>({...object,...rotate(object.x,object.z),rotation:(object.rotation||0)+yaw}));
 const state=project(id,objects,{...rotate(0,startDistance),yaw});state.sim.running=true;
 const geometry=getRobotContactGeometry(state.robot),stats=emptyStats(state);let frames=0,progress=0;
 for(;frames<120*35;frames++){
  stepSimulation(state,1/120,command(duty));observe(state,geometry,stats,frames);
  progress=startDistance-(state.sim.x*Math.sin(yaw)+state.sim.z*Math.cos(yaw));
  if(progress>startDistance+end+.25||stats.blockedSteps>90)break;
 }
 const completed=progress>startDistance+end+.25;
 return {id,angle,kind,width,depth,plateau,duty,yaw,height,seconds:state.sim.time,completed,...stats,end:snapshot(state),geometricApproachDegrees:getRobotGroundClearance(state.robot).frontApproachDegrees};
}

check('default TT and N20 traverse five metres with equal commands and no artificial lateral drift',()=>{
 for(const id of ['user','round'])for(const direction of [1,-1]){
  const state=project(id);assert.equal(normalizeDriveModelV17(state.robot.driveModel).mismatchPercent,0);state.sim.running=true;
  const geometry=getRobotContactGeometry(state.robot),stats=emptyStats(state);let frames=0;
  for(;frames<120*60&&Math.abs(state.sim.z)<5;frames++){
   stepSimulation(state,1/120,command(direction*.6));observe(state,geometry,stats,frames,{terrain:false});
  }
  assert.ok(Math.abs(state.sim.z)>=5,`${id} did not complete five metres`);near(state.sim.x,0,1e-10);near(state.sim.yaw,0,1e-10);near(state.sim.y,0);
  assert.ok(stats.minimumColliderY>=-1e-8);assert.equal(stats.airborneSteps,0);
  measurements.straight.push({id,direction,duty:.6,seconds:state.sim.time,metres:Math.abs(state.sim.z),lateralMetres:state.sim.x,yawRadians:state.sim.yaw,minimumColliderY:stats.minimumColliderY});
 }
});

check('explicit saved motor mismatch remains a reproducible selectable experiment',()=>{
 const state=project('user'),again=project('user');
 for(const s of [state,again]){s.robot.driveModel={mismatchPercent:2.4,responseMs:85,deadzonePercent:7,mode:'realistic'};s.sim.running=true;for(let i=0;i<360;i++)stepSimulation(s,1/120,command(.5));}
 assert.equal(normalizeDriveModelV17(JSON.parse(JSON.stringify(state.robot.driveModel))).mismatchPercent,2.4);
 assert.ok(state.sim.x>.05);near(state.sim.x,again.sim.x);near(state.sim.z,again.sim.z);near(state.sim.yaw,again.sim.yaw);
 measurements.explicitMismatch={mismatchPercent:2.4,seconds:3,duty:.5,end:snapshot(state),repeatable:true};
});

check('motor mismatch cannot rotate a stalled chassis through a square border; reverse and turn-away remain available',()=>{
 for(const id of ['legacy','user','round'])for(const yaw of [0,Math.PI/4]){
  const {state,geometry}=borderProject(id,yaw);let minimumClearance=Infinity,maximumStalledYawStep=0;
  const advance=(drive,phase)=>{const before=snapshot(state);stepSimulation(state,1/120,drive);const bounds=colliderBoardBounds(state,geometry);minimumClearance=Math.min(minimumClearance,bounds.clearance);assert.ok(bounds.clearance>=-1e-6,`${id} ${yaw} ${phase}: collider outside board by ${-bounds.clearance}`);assert.ok(Number.isFinite(state.sim.yaw));if(state.sim.speed===0)maximumStalledYawStep=Math.max(maximumStalledYawStep,Math.abs(state.sim.yaw-before.yaw));return bounds;};
  let atThreeSeconds;
  for(let frame=0;frame<120*30;frame++){advance(command(.7),'approach and sustained contact');if(frame===359)atThreeSeconds={pose:snapshot(state),bounds:colliderBoardBounds(state,geometry)};}
  assert.equal(normalizeDriveModelV17(state.robot.driveModel).mismatchPercent,2.4);assert.ok(Math.hypot(state.sim.x,state.sim.z)>.55);assert.ok(colliderBoardBounds(state,geometry).clearance<.02);near(state.sim.speed,0,1e-9);
  const contact={pose:snapshot(state),bounds:colliderBoardBounds(state,geometry)};
  for(let frame=0;frame<240;frame++)advance(command(-.6),'reverse escape');
  const reversed={pose:snapshot(state),bounds:colliderBoardBounds(state,geometry)};assert.ok(Math.hypot(reversed.pose.x-contact.pose.x,reversed.pose.z-contact.pose.z)>.15,`${id} must reverse out of contact`);assert.ok(reversed.bounds.clearance>contact.bounds.clearance+.12);
  let turned=0,turnFrames=0,previousYaw=state.sim.yaw;
  for(;turnFrames<120*6&&turned<Math.PI;turnFrames++){advance(command(-.45,.45),'clear half turn');turned+=Math.atan2(Math.sin(state.sim.yaw-previousYaw),Math.cos(state.sim.yaw-previousYaw));previousYaw=state.sim.yaw;}
  assert.ok(turned>=Math.PI,`${id}/${yaw}: freed robot must turn away, rotated ${turned}, ${JSON.stringify(snapshot(state))}`);
  const afterTurn={pose:snapshot(state),bounds:colliderBoardBounds(state,geometry)};
  for(let frame=0;frame<60;frame++)advance(command(.45),'forward away from border');
  const departed={pose:snapshot(state),bounds:colliderBoardBounds(state,geometry)};assert.ok(Math.hypot(departed.pose.x-afterTurn.pose.x,departed.pose.z-afterTurn.pose.z)>.025,`${id} must move after turning`);assert.ok(departed.bounds.clearance>afterTurn.bounds.clearance+.015);
  measurements.borders.push({id,startYaw:yaw,mismatchPercent:2.4,fieldWidth:3,fieldDepth:3,contactSeconds:30,reverseSeconds:2,turnSeconds:turnFrames/120,forwardSeconds:.5,duties:{contact:[.7,.7],reverse:[-.6,-.6],turn:[-.45,.45],departure:[.45,.45]},minimumColliderClearance:minimumClearance,maximumStalledYawStep,atThreeSeconds,contact,reversed,afterTurn,departed});
 }
});

check('a physically clear stationary turn away from a nearby border is not frozen by the collision guard',()=>{
 for(const id of ['user','round']){
  const {state,geometry}=borderProject(id,.35),initial=colliderBoardBounds(state,geometry);state.field.start.z=-1.5-initial.minZ+.003;resetSimulation(state);state.sim.running=true;
  const before=snapshot(state);let minimumClearance=Infinity,frames=0;
  for(;frames<120*3&&state.sim.yaw>.04;frames++){stepSimulation(state,1/120,command(.25,-.25));const bounds=colliderBoardBounds(state,geometry);minimumClearance=Math.min(minimumClearance,bounds.clearance);assert.ok(bounds.clearance>=-1e-6);}
  assert.ok(before.yaw-state.sim.yaw>.25,`${id}: safe away-turn was blocked: ${JSON.stringify({before,after:snapshot(state),bounds:colliderBoardBounds(state,geometry)})}`);assert.ok(Math.hypot(state.sim.x-before.x,state.sim.z-before.z)<.02);assert.ok(colliderBoardBounds(state,geometry).clearance>.015);
  measurements.clearTurns.push({id,mismatchPercent:2.4,duties:[.25,-.25],seconds:frames/120,minimumColliderClearance:minimumClearance,before,after:snapshot(state),bounds:colliderBoardBounds(state,geometry)});
 }
});

check('actual chassis collider corners stay within a circular border during sustained mismatch contact and an inward escape',()=>{
 for(const id of ['legacy','user','round'])for(const yaw of [0,.35]){
  const {state,geometry}=borderProject(id,yaw);state.field={...state.field,width:1.2,depth:1.2,diameter:1.2,shape:'circle'};resetSimulation(state);state.sim.running=true;
  const wrap=value=>Math.atan2(Math.sin(value),Math.cos(value));let minimumClearance=Infinity,firstBlocked=null;
  const step=(left,right=left)=>{stepSimulation(state,1/120,command(left,right));const clearance=colliderCircleClearance(state,geometry);minimumClearance=Math.min(minimumClearance,clearance);assert.ok(clearance>=-1e-6,`${id}/${yaw}: circular collider penetration ${-clearance}`);if(firstBlocked===null&&state.sim.status==='Препятствие')firstBlocked=state.sim.time;};
  for(let frame=0;frame<960;frame++)step(.6);assert.ok(firstBlocked!==null);near(state.sim.speed,0,1e-9);const contact=snapshot(state);
  for(let frame=0;frame<240;frame++)step(-.6);const reversed=snapshot(state),reverseDistance=Math.hypot(reversed.x-contact.x,reversed.z-contact.z);assert.ok(reverseDistance>.1);
  const target=Math.atan2(state.sim.x,state.sim.z);let turnFrames=0;
  for(;turnFrames<600;turnFrames++){const error=wrap(target-state.sim.yaw);if(Math.abs(error)<.025)break;step(-Math.sign(error)*.45,Math.sign(error)*.45);}
  assert.ok(Math.abs(wrap(target-state.sim.yaw))<.025,`${id}: inward turn must remain available`);const afterTurn=snapshot(state),radiusBefore=Math.hypot(state.sim.x,state.sim.z);
  for(let frame=0;frame<90;frame++)step(.35);const inwardProgress=radiusBefore-Math.hypot(state.sim.x,state.sim.z);assert.ok(inwardProgress>.025);
  measurements.circularBorders.push({id,startYaw:yaw,mismatchPercent:2.4,diameter:1.2,contactSeconds:8,reverseSeconds:2,turnSeconds:turnFrames/120,inwardSeconds:.75,duties:{contact:.6,reverse:-.6,turnMagnitude:.45,inward:.35},minimumColliderClearance:minimumClearance,firstBlocked,reverseDistance,inwardProgress,contact,reversed,afterTurn,departed:snapshot(state)});
 }
});

for(const id of ['user','round'])for(const angle of [7,10,15,20])check(`${id}: ${angle} degree climb, platform and descent retain contacts or report the real entry limit`,()=>{
 const row=traverse(id,angle);measurements.abilities.push(row);
 assert.ok(row.minimumColliderY>-.004,`floor penetration ${row.minimumColliderY}`);
 assert.ok(row.minimumTerrainClearance>=-.00026,`terrain penetration ${row.minimumTerrainClearance}`);
 if(angle===20){
  assert.equal(row.completed,false);assert.ok(row.blockedSteps>0);assert.match(row.end.status,/Датчик линии упирается/);assert.ok(row.peakY<.005);assert.equal(row.airborneSteps,0);
 }else{
  assert.equal(row.completed,true,`${row.end.status} at ${row.end.z}`);assert.equal(row.airborneSteps,0);assert.equal(row.fallenSteps,0);assert.equal(row.blockedSteps,0);
  assert.ok(row.peakY>=row.height-.001);assert.ok(row.maxPitch<=radians(angle)+.003);assert.ok(row.maxRoll<1e-8);near(row.end.y,0);near(row.end.x,0,1e-9);assert.ok(row.maximumVerticalStep<.003);
 }
});

check('compact 30 cm modules retain the previously failing TT 10 degree and both 15 degree descents',()=>{
 for(const [id,angle]of [['user',10],['user',15],['round',15]]){
  const row=traverse(id,angle,{depth:.3,plateau:.3,duty:.7});measurements.abilities.push(row);
  assert.equal(row.completed,true);assert.equal(row.airborneSteps,0);assert.equal(row.fallenSteps,0);assert.ok(row.minimumTerrainClearance>=-.00026);assert.ok(row.maxPitch<=radians(angle)+.003);
 }
});

check('a sharp hill keeps a real breakover limit distinct from an ordinary platform transition',()=>{
 for(const id of ['user','round'])for(const angle of [7,10,15,20]){
  const row=traverse(id,angle,{kind:'hill',depth:.3,duty:.7});measurements.abilities.push(row);
  assert.ok(row.minimumColliderY>-.004);assert.ok(row.minimumTerrainClearance>=-.00026);
  if(angle===20){assert.equal(row.completed,false);assert.match(row.end.status,/Датчик линии упирается/);}
  else if(id==='user'&&angle===15){assert.equal(row.completed,false);assert.match(row.end.status,/Радиатор драйвера упирается/);assert.ok(row.peakY>row.height*.85);}
  else assert.equal(row.completed,true,`${id} ${angle}: ${row.end.status}`);
 }
});

check('support continuity is invariant when the modular course is rotated in the field',()=>{
 for(const id of ['user','round'])for(const yaw of [Math.PI/2,-Math.PI*.37]){
  const row=traverse(id,15,{depth:.3,plateau:.4,yaw,duty:.85});measurements.abilities.push(row);
  assert.equal(row.completed,true);assert.equal(row.fallenSteps,0);assert.equal(row.airborneSteps,0);assert.ok(row.minimumTerrainClearance>=-.00026);
  const sideways=row.end.x*Math.cos(yaw)-row.end.z*Math.sin(yaw);near(sideways,0,1e-8);
 }
});

check('landing aligned with a 15 degree support is not classified as an overturned robot',()=>{
 for(const id of ['user','round']){
  const angle=15,state=project(id,[{id:'slope',type:'ramp',x:0,z:0,width:1,depth:2,height:Math.tan(radians(angle))*2,locked:true,material:'pvc'}]);
  placeRobotOnSurface(state,0,0,0);state.sim.y+=.03;const geometry=getRobotContactGeometry(state.robot),stats=emptyStats(state);let alignedContacts=0;
  for(let frame=0;frame<120*2;frame++){
   stepSimulation(state,1/120,{powered:true,speed:0,pattern:'straight'});observe(state,geometry,stats,frame);
   const onIncline=Math.abs(state.sim.x)<.35&&Math.abs(state.sim.z)<.8;
   if(onIncline&&state.sim.grounded&&Math.abs(state.sim.pitch-radians(angle))<.1&&Math.abs(state.sim.roll)<.1){alignedContacts++;assert.equal(state.sim.fallen,false);}
  }
  assert.ok(stats.airborneSteps>0);assert.ok(alignedContacts>30);assert.ok(stats.minimumColliderY>-.004);
  measurements.landings.push({id,angle,dropMetres:.03,alignedContactSteps:alignedContacts,...stats,end:snapshot(state)});
 }
});

check('contact-local height does not pull a robot onto a raised roof and saved sloped starts remain stable',()=>{
 for(const id of ['user','round']){
  const state=project(id,[{id:'roof',type:'platform',x:0,z:0,y:.22,width:1,depth:1,height:.05,locked:true}]);
  state.sim.running=true;for(let frame=0;frame<240;frame++)stepSimulation(state,1/120,command(.2));near(state.sim.y,0);assert.equal(state.sim.fallen,false);
  const objects=modularRampCourse({width:.6,depth:.3,height:Math.tan(radians(15))*.3});
  const elevated=project(id,objects);placeRobotOnSurface(elevated,0,-.22,0);const before=snapshot(elevated);
  elevated.field.start={x:before.x,y:before.y,z:before.z,yaw:before.yaw,pitch:before.pitch,roll:before.roll};resetSimulation(elevated);
  near(elevated.sim.y,before.y,.00002);near(elevated.sim.pitch,before.pitch,.0001);near(elevated.sim.roll,before.roll,.0001);
  measurements.raisedPassage.push({id,lowerFloorY:state.sim.y,slopedBefore:before,slopedAfter:snapshot(elevated)});
 }
});

check('sixty seconds of seam, speed and steering stress bound collider penetration at the floor',()=>{
 for(const id of ['user','round']){
  const objects=modularRampCourse({width:.36,depth:.3,height:Math.tan(radians(15))*.3}),state=project(id,objects,{x:0,z:.72,yaw:0});
  state.sim.running=true;const geometry=getRobotContactGeometry(state.robot),stats=emptyStats(state);let lastDirection=1;
  for(let frame=0;frame<120*60;frame++){
   const phase=Math.floor(frame/(120*3))%4;
   if(state.sim.z<-.85)lastDirection=-1;if(state.sim.z>.85)lastDirection=1;
   const duty=phase===0?1:phase===1?.75:phase===2?.35:0;
   const steer=phase===1?.16:phase===2?-.16:0;
   stepSimulation(state,1/120,command(lastDirection*duty+steer,lastDirection*duty-steer));observe(state,geometry,stats,frame,{terrain:frame%12===0});
  }
  assert.ok(stats.minimumColliderY>-.005,`${id} collider below floor: ${stats.minimumColliderY}`);
  assert.ok(state.sim.y>-.005);assert.ok(Math.abs(state.sim.x)<9&&Math.abs(state.sim.z)<9,'stay within the actual finite ground body');
  measurements.stress.push({id,seconds:60,stepSeconds:1/120,width:.36,rampDepth:.3,angle:15,steeringDelta:.16,duties:[1,.75,.35,0],...stats,end:snapshot(state)});
 }
});

after(()=>{
 const finalSources=hashes(),changed=Object.keys(testedSources).filter(path=>testedSources[path]!==finalSources[path]);
 const report={suite:'terrain-drive-v24',revision:24,passed:checks.filter(row=>row.passed).length,failed:failures.length+(changed.length?1:0),checks,failures,measurements,sourceSha256:testedSources,sourceChangedDuringRun:changed,physicalDeviceTest:false,
  scope:'Actual 120 Hz production physics, TT/N20 default and explicit motor mismatch, five metre straight travel, 7/10/15/20 degree terrain entries and transitions, real collider floor bounds and sustained steering stress; square and circular border contact with TT/N20/legacy robot, reverse escape and physically clear turn-away. No reset, pose clamping or guided path is used while a scenario runs.',
  limitations:['20 degree entry is intentionally blocked by the stock line-sensor geometry.','TT has a separate breakover limit on a sharp 15 degree ridge.','Motor torque and contact materials remain documented educational estimates, not calibrated hardware.','The owner-reported complete fall through the floor was not reproduced; the stress criterion guards finite collider clearance.','The stress bound allows up to 5 mm of transient numerical collider penetration into the floor; it does not claim zero mesh intersection.']};
 writeFileSync(new URL('../assets/validation/terrain-drive-v24.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 assert.equal(changed.length,0,'Source inputs changed during the focused run');
});
