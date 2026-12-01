import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeFieldObject,createFieldPresetV9,normalizeFieldObject} from '../src/field-catalog-v9.js';
import {fieldObjectDimensions} from '../src/field-geometry-v8.js';
import {applyFieldPropertyPatch,getFieldObjectExtents} from '../src/field-properties-v10.js';
import {seatedObjectPosition} from '../src/field-runtime-v9.js';
import {placeFieldObject,resetSimulation,stepSimulation,invalidateSimulation,beginObjectDrag,endObjectDrag,tilePaths} from '../src/physics.js';
import {normalizeRobot,defaultRobotParts} from '../src/catalog.js';
import {createPusherExperiment} from '../src/pusher-experiment-v6.js';

const checks=[],measurements={};
const test=(name,fn)=>{fn();checks.push(name);};
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,`${a} vs ${b}`);
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
function project(objects=[],field={}){
 const robot={wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:1,placements:{sensor:{x:0,y:.12,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}}};
 const state={robot,sim:{},objects,field:{width:3,depth:3,border:true,start:{x:-1,z:1,yaw:0},...field},circuit:{},lines:[]};resetSimulation(state,{preserveObjectPose:true});return state;
}
function run(state,seconds,commands=idle){for(let i=0;i<Math.round(seconds*120);i++)stepSimulation(state,1/120,commands);}
function bottom(object){const d=fieldObjectDimensions(object);return object.y+d.height/2-getFieldObjectExtents(object).y;}

test('adjacent 30 cm modules and tiny overlaps remain on the floor during placement',()=>{
 const support=makeFieldObject('platform-30','platform',{locked:true}),ramp=makeFieldObject('ramp-30','ramp',{locked:true,z:.3}),state={objects:[support,ramp]};
 for(const z of [.3,.299,.295]){const p=seatedObjectPosition(state,ramp,0,z);near(p.y,0);}
 near(seatedObjectPosition(state,ramp,0,.23).y,.03);
 const rotated=applyFieldPropertyPatch(ramp,{rotation:Math.PI/4}),span=getFieldObjectExtents(rotated);near(seatedObjectPosition({objects:[support,rotated]},rotated,.15+span.x,0).y,0);
});
test('height or rotation edits preserve the existing bottom; dragging away from a support lowers it',()=>{
 const support=makeFieldObject('platform-30','platform',{locked:true}),original=makeFieldObject('ramp-30','ramp',{z:.3,locked:true});
 const ramp=applyFieldPropertyPatch(original,{height:.1}),state={objects:[support,ramp]};placeFieldObject(state,ramp,ramp.x,ramp.z,{preserveBottom:true});near(bottom(ramp),0);
 placeFieldObject(state,ramp,0,0);near(bottom(ramp),.03);placeFieldObject(state,ramp,.7,0);near(bottom(ramp),0);
});
test('released unsupported props fall and an off-centre real overlap tips instead of hovering',()=>{
 const support=makeFieldObject('pedestal-10','support',{width:.04,depth:.08,height:.1,locked:true,x:.55}),prop=makeFieldObject('block-wood','overhang',{x:.67,width:.3,depth:.08,height:.04});
 const state=project([support,prop]);placeFieldObject(state,prop,.67,0);near(bottom(prop),.1);invalidateSimulation(state);
 let tilt=0;for(let i=0;i<360;i++){stepSimulation(state,1/120,idle);tilt=Math.max(tilt,Math.hypot(prop.quaternion?.[0]||0,prop.quaternion?.[2]||0));}
 assert.ok(tilt>.2);assert.ok(bottom(prop)<.005);measurements.overhang={maximumQuaternionTilt:tilt,finalBottom:bottom(prop)};
 const falling=makeFieldObject('block-wood','falling',{x:.6,y:.4}),other=project([falling]);beginObjectDrag(other,'falling');run(other,.25);near(falling.y,.4);endObjectDrag(other,'falling');run(other,1.3);near(bottom(falling),0,.002);
});
test('long-idle servo bodies wake contacts and push a ball in pause on both author-robot levels',()=>{
 measurements.longIdlePusher={};for(const servoLevel of ['lower','upper']){
  const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel,servoAngle:0}),experiment=createPusherExperiment(robot),state={robot,sim:{},field:experiment.field,objects:structuredClone(experiment.objects),lines:[],circuit:{}};resetSimulation(state);run(state,4);
  const before=structuredClone(state.objects[1]);robot.servoAngle=90;run(state,2);const ball=state.objects[1],distance=Math.hypot(ball.x-before.x,ball.z-before.z);
  assert.ok(distance>.025,`${servoLevel}: ${distance}`);assert.ok(ball.y<experiment.pedestalHeight-.01);near(state.sim.time,0);near(state.sim.x,0);near(state.sim.z,0);measurements.longIdlePusher[servoLevel]=distance;
 }
});
test('upper servo sweeps the ball out of the physical cup recess after a long pause',()=>{
 const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel:'upper',servoAngle:0}),experiment=createPusherExperiment(robot,{support:'cup'}),state={robot,sim:{},field:experiment.field,objects:structuredClone(experiment.objects),lines:[],circuit:{}};resetSimulation(state);run(state,4);
 const [cup,ball]=state.objects,before=structuredClone(ball);near(ball.y,.052,.001);near(cup.height,.055);assert.equal(experiment.targetAngle,110);
 robot.servoAngle=experiment.targetAngle;run(state,3);const distance=Math.hypot(ball.x-before.x,ball.z-before.z);assert.ok(distance>.06);near(ball.y,0,.003);near(state.sim.x,0);near(state.sim.z,0);near(cup.x,experiment.objects[0].x);near(cup.z,experiment.objects[0].z);
 measurements.cupPusher={displacement:distance,ballBottom:ball.y,targetAngle:experiment.targetAngle};
 const lower=normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel:'lower'});assert.throws(()=>createPusherExperiment(lower,{support:'cup'}),/верхний/);
});
test('paused cup contacts and servo timing remain identical at 120, 30, 15, 10 and 4 rendered frames per second',()=>{
 const result=[];for(const dt of [1/120,1/30,1/15,.1,.25]){
  const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},servoLevel:'upper',servoAngle:0}),experiment=createPusherExperiment(robot,{support:'cup'}),state={robot,sim:{},field:experiment.field,objects:experiment.objects.map(o=>normalizeFieldObject(o,o.id,experiment.field)),lines:[],circuit:{}};resetSimulation(state,{preserveObjectPose:true});
  for(let i=0;i<Math.round(4/dt);i++)stepSimulation(state,dt,idle);robot.servoAngle=experiment.targetAngle;for(let i=0;i<Math.round(3/dt);i++)stepSimulation(state,dt,idle);
  const ball=state.objects[1];assert.ok(ball.y<.003);result.push({fps:1/dt,angle:state.sim.servoAngle,position:[ball.x,ball.y,ball.z]});
 }
 for(const r of result.slice(1)){near(r.angle,result[0].angle,1e-8);r.position.forEach((v,i)=>near(v,result[0].position[i],1e-8));}measurements.pausedFrameRates=result;
});
function rolling(material,mass=.058,height=0,seconds=1.5){
 const ball=makeFieldObject('ball-tennis','ball',{x:0,z:0,y:height,radius:.0335,material,mass,massMode:'manual'}),state=project([ball],{width:5,depth:5});ball.vx=.35;invalidateSimulation(state);run(state,seconds);return {x:ball.x,vx:ball.vx,y:ball.y};
}
test('surface rolling losses distinguish felt from smooth plastic while mass alone does not',()=>{
 const plastic=rolling('plastic'),felt=rolling('felt'),heavy=rolling('plastic',.58);
 assert.ok(plastic.x>felt.x*1.25,JSON.stringify({plastic,felt}));assert.ok(Math.abs(plastic.x-heavy.x)<.002);
 measurements.rolling={plastic,felt,heavyPlastic:heavy};
});
test('rolling resistance is not applied to airborne balls',()=>{
 const plastic=rolling('plastic',.058,1,.2),felt=rolling('felt',.058,1,.2);near(plastic.x,felt.x,1e-9);near(plastic.vx,felt.vx,1e-9);assert.ok(felt.y>.7);
});
test('diagonal and edge-to-corner tiles use the same geometry in reflectance sampling',()=>{
 const diagonal=tilePaths('track-diagonal',.3,.2)[0],curve=tilePaths('track-edge-corner',.3,.2)[0];assert.deepEqual(diagonal,[[-.15,-.1],[.15,.1]]);assert.deepEqual(curve[0],[0,.1]);near(curve.at(-1)[0],.15);near(curve.at(-1)[1],-.1);assert.ok(curve.length>12);
 const tile=makeFieldObject('tile-diagonal','tile'),state=project([tile],{start:{x:.07,z:.07,yaw:0}});stepSimulation(state,0,idle);assert.ok(state.sim.lineReflectance[0]<.2);
 state.sim.x=-.07;stepSimulation(state,0,idle);assert.ok(state.sim.lineReflectance[0]>.8);
 state.lines=[{id:'label',text:'Старт',x:0,z:0,fontSize:.08,color:'#252d3d'}];stepSimulation(state,0,idle);assert.ok(Number.isFinite(state.sim.lineReflectance[0]));
});
test('the kegelring painted circle does not constrain robot motion before the outer border',()=>{
 const preset=createFieldPresetV9('kegelring'),state=project([],preset.field);state.sim.running=true;run(state,3,{...idle,speed:.7});assert.ok(Math.hypot(state.sim.x,state.sim.z)>.55);const clearance=()=>Math.min(state.field.width/2-Math.abs(state.sim.x)-state.robot.bodyWidth/2,state.field.depth/2-Math.abs(state.sim.z)-state.robot.bodyDepth/2);assert.ok(clearance()>=0,'The actual body must stay inside the outer board, independently of default motor mismatch');const atBorder=[state.sim.x,state.sim.z];run(state,7,{...idle,speed:.7});near(state.sim.x,atBorder[0],.001);near(state.sim.z,atBorder[1],.001);assert.ok(clearance()>=0);measurements.kegelringTravel=Math.hypot(state.sim.x,state.sim.z);measurements.kegelringBorderClearance=clearance();
});

const sources=['src/field-runtime-v9.js','src/field-geometry-v8.js','src/field-properties-v10.js','src/physics.js','src/pusher-experiment-v6.js','src/field-catalog-v9.js','qa/field-physics-v11.test.mjs'];
const report={revision:11,passed:checks.length,checks,measurements,physicalDeviceTest:false,scope:'Browser-local Cannon rigid bodies, contact/placement regressions, paused servo, materials, line reflectance. No hardware calibration.',sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
writeFileSync(new URL('../assets/validation/field-physics-v11.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
