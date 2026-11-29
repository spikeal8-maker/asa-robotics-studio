import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {defaultRobotParts,normalizeRobot,kitParts} from '../src/catalog.js';
import {getRobotGroundClearance} from '../src/robot-model.js';
import {resetSimulation,stepSimulation,terrainHeight,getTerrainClearance,propSupportHeight,placeRobotOnSurface} from '../src/physics.js';
import {FIELD_TILE_SIZE,FIELD_OBJECT_DEFAULTS,fieldObjectDimensions,getTerrainPolyhedron,terrainSurfaceAt,createTerrainSampler,modularRampCourse,terrainSlopeDegrees,subdivideFieldLine} from '../src/field-geometry-v8.js';
const checks=[],measurements={};
const command={speed:.6,pattern:'straight',powered:true,motorLeft:true,motorRight:true};
function test(name,fn){fn();checks.push(name);}
function project(objects=[],options={}){
 // Terrain/clearance qualification retains its original symmetric drive path.
 // Realistic motor drift and closed-loop correction are qualified in v17.
 const robot=normalizeRobot({parts:defaultRobotParts(),placements:{},lineSensorCount:2,lineSensorLayout:'front',driveModel:{mode:'ideal'},...options.robot});
 const state={robot,sim:{},objects:structuredClone(objects),lines:options.lines||[],field:{width:3,depth:3,start:{x:0,z:.7,yaw:0},...options.field},circuit:{}};
 resetSimulation(state);state.sim.running=true;return state;
}
function run(state,seconds,cmd=command,observe=()=>{},fps=60){for(let i=0;i<Math.round(seconds*fps);i++){stepSimulation(state,1/fps,cmd);observe(state);}return state;}
function drive(objects,options={}){
 const state=project(objects,options);let minimum=Infinity,peak=0,maxStep=0,previous=state.sim.y;
 run(state,15,command,()=>{minimum=Math.min(minimum,getTerrainClearance(state).clearance);peak=Math.max(peak,state.sim.y);maxStep=Math.max(maxStep,Math.abs(state.sim.y-previous));previous=state.sim.y;assert.ok([state.sim.x,state.sim.y,state.sim.z,state.sim.pitch,state.sim.roll].every(Number.isFinite));});
 return{state,metrics:{endZ:state.sim.z,endY:state.sim.y,minimumClearance:minimum,peak,largestVerticalStep:maxStep,grounded:state.sim.grounded}};
}
test('three real terrain types default to one 30 cm module with conservative heights',()=>{
 assert.equal(FIELD_TILE_SIZE,.3);for(const type of ['ramp','platform','hill']){const d=fieldObjectDimensions({type});assert.equal(d.width,.3);assert.equal(d.depth,.3);assert.ok(terrainSlopeDegrees({type})<8);}
 assert.equal(fieldObjectDimensions({type:'ramp'}).height,.03);assert.equal(fieldObjectDimensions({type:'platform'}).height,.03);assert.equal(fieldObjectDimensions({type:'hill'}).height,.02);
});
test('each shared polyhedron is closed, outward facing, and matches analytic sections',()=>{
 for(const type of ['ramp','platform','hill']){
  const o={type,width:.42,depth:.36,height:.055,scale:1.2},d=fieldObjectDimensions(o),g=getTerrainPolyhedron(o),edges=new Map();let volume=0;
  for(const f of g.faces){for(let i=0;i<f.length;i++){const key=[f[i],f[(i+1)%f.length]].sort((a,b)=>a-b).join('/');edges.set(key,(edges.get(key)||0)+1);}for(let i=1;i<f.length-1;i++){const[a,b,c]=[f[0],f[i],f[i+1]].map(index=>g.vertices[index]);volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}}
  assert.ok([...edges.values()].every(v=>v===2));assert.ok(volume>0);assert.equal(Math.max(...g.vertices.map(v=>v[1])),d.height);
  for(const z of [-d.depth/2,0,d.depth/2]){const expected=type==='platform'?d.height:type==='hill'?d.height*(1-Math.abs(z)/(d.depth/2)):d.height*(.5-z/d.depth);assert.ok(Math.abs(terrainSurfaceAt(o,0,z).top-expected)<1e-12);}
 }
});
test('compiled sampler and exact sections agree under scaling, rotation and elevation',()=>{
 const objects=modularRampCourse().map((o,i)=>({...o,x:.12*i,z:-.17*i,rotation:.3*i,y:.04*i,scale:1.15})),sample=createTerrainSampler(objects);
 for(const y of [.01,.06,.2,Infinity])for(let x=-.5;x<=.5;x+=.05)for(let z=-.5;z<=.5;z+=.05){let exact=0;for(const o of objects){const p=terrainSurfaceAt(o,x,z);if(p&&p.bottom<=y+1e-8)exact=Math.max(exact,p.top);}assert.ok(Math.abs(sample(x,z,y)-exact)<1e-10);}
});
test('climb, podium and descent have continuous joins and no scaled oversized defaults',()=>{
 const s={objects:modularRampCourse()};for(const z of[-.15,.15])assert.ok(Math.abs(terrainHeight(s,0,z-.000001)-terrainHeight(s,0,z+.000001))<.000001);
 assert.equal(terrainHeight(s,0,0),.03);assert.ok(terrainHeight(s,0,.45)<1e-10&&terrainHeight(s,0,-.45)<1e-10);
});
test('author standard with two front sensors crosses the modular path without penetration or launch',()=>{
 const r=drive(modularRampCourse());measurements.authorCourse=r.metrics;
 assert.equal(r.state.robot.lineSensorLayout,'front');assert.ok(r.state.sim.z<-.65,r.state.sim.status);assert.ok(r.metrics.peak>.029&&r.metrics.peak<.031);assert.ok(r.metrics.minimumClearance>=-.00026);assert.ok(r.metrics.largestVerticalStep<.006);assert.equal(r.state.sim.y,0);assert.equal(r.state.sim.grounded,true);
});
test('reverse traversal and a 90 degree rotated course remain traversable',()=>{
 const reverse=drive(modularRampCourse(),{field:{start:{x:0,z:-.7,yaw:Math.PI}}});assert.ok(reverse.state.sim.z>.65);assert.ok(reverse.metrics.minimumClearance>=-.00026);
 const objects=modularRampCourse().map(o=>({...o,x:o.z,z:0,rotation:o.rotation+Math.PI/2}));const rotated=drive(objects,{field:{start:{x:.7,z:0,yaw:Math.PI/2}}});assert.ok(rotated.state.sim.x<-.65);assert.ok(rotated.metrics.minimumClearance>=-.00026);
});
test('double-slope hill stays continuous and returns the robot to the floor',()=>{
 const r=drive([{...FIELD_OBJECT_DEFAULTS.hill,type:'hill',id:'hill',x:0,z:0}]);measurements.authorHill=r.metrics;assert.ok(r.state.sim.z<-.65);assert.ok(r.metrics.peak>.009&&r.metrics.peak<.021);assert.ok(r.metrics.minimumClearance>=-.00026);assert.ok(r.metrics.largestVerticalStep<.006);assert.equal(r.state.sim.y,0);
});
test('vertical podium side is a collision rather than an elevator',()=>{
 const r=drive([{type:'platform',id:'podium',x:0,z:0,width:.3,depth:.3,height:.12,locked:true}]);assert.ok(r.state.sim.z>.15);assert.ok(r.metrics.peak<.001);assert.match(r.state.sim.status,/Препятствие|упирается/);
});
test('raised bridge admits passage below but low ceiling collides with the full assembly',()=>{
 const high=drive([{type:'platform',id:'bridge',x:0,z:0,width:.3,depth:.3,height:.03,y:.2,locked:true}]);assert.ok(high.state.sim.z<-.65);assert.ok(high.metrics.peak<.001);
 const low=drive([{type:'platform',id:'bridge',x:0,z:0,width:.3,depth:.3,height:.03,y:.06,locked:true}]);assert.ok(low.state.sim.z>.15);assert.ok(low.metrics.peak<.001);
});
test('painted paths tessellate to 1cm and sample the actual upper terrain',()=>{
 const points=subdivideFieldLine([[0,.3],[0,-.3]]),sample=createTerrainSampler([{type:'hill',x:0,z:0}]);assert.ok(points.length>=61);assert.ok(Math.max(...points.map(p=>sample(...p)))>.019);
 for(let i=1;i<points.length;i++)assert.ok(Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])<=.01000001);
});
test('ground paint stays under a raised bridge; only an explicitly raised tile is read on its roof',()=>{
 const s=project([{type:'platform',id:'roof',x:0,z:0,width:.6,depth:.6,height:.03,y:.2,locked:true}],{field:{start:{x:0,z:0,yaw:0}},robot:{lineSensorCount:1},lines:[{points:[[0,.3],[0,-.3]],width:.03}]});stepSimulation(s,0,command);assert.deepEqual(s.sim.lineSignals,[true]);
 placeRobotOnSurface(s,0,0,0);stepSimulation(s,0,command);assert.ok(Math.abs(s.sim.y-.23)<1e-9);assert.deepEqual(s.sim.lineSignals,[false]);
 s.objects.push({type:'track-straight',id:'roof-line',x:0,z:0,y:.23,width:.3,depth:.3,lineWidth:.03});stepSimulation(s,0,command);assert.deepEqual(s.sim.lineSignals,[true]);
});
test('ball and can spawn on solid pedestals and remain stable rather than flying out',()=>{
 const s=project([{type:'block',id:'block1',x:.5,z:0,width:.3,depth:.3,height:.12},{type:'block',id:'block2',x:-.5,z:0,width:.3,depth:.3,height:.08},{type:'ball',id:'ball',x:.5,z:0,radius:.04},{type:'can',id:'can',x:-.5,z:0,radius:.033,height:.115}]);
 assert.equal(propSupportHeight(s,.5,0),.12);let maxY=0;run(s,3,{...command,powered:false},()=>{for(const o of s.objects.slice(2)){maxY=Math.max(maxY,o.y);assert.ok(Math.abs(o.vy)<1);}});assert.ok(maxY<.13);assert.ok(Math.abs(s.objects[2].y-.12)<.003);assert.ok(Math.abs(s.objects[3].y-.08)<.003);
});
test('ball rolls down either face of a physical double-slope module',()=>{
 for(const sign of[-1,1]){const s=project([{type:'hill',id:'hill',x:0,z:0,width:.3,depth:.3,height:.04,locked:true},{type:'ball',id:'ball',x:.06,z:sign*.05,radius:.025}]);run(s,1.5,{...command,powered:false});assert.ok(sign*s.objects[1].z>.15);}
});
test('fixed integration agrees at 30, 60 and 144 rendered frames per second',()=>{
 const states=[30,60,144].map(fps=>run(project([]),2,command,()=>{},fps));for(const s of states)assert.ok(Math.abs(s.sim.z-states[0].sim.z)<1e-9);
});
test('two forward binary sensors follow a curved line using only if/else motor controls',()=>{
 const curve=z=>.12*Math.sin(Math.PI*(.65-z)/1.3),points=Array.from({length:131},(_,i)=>{const z=.65-i*.01;return[curve(z),z];});
 const s=project([],{field:{start:{x:0,z:.65,yaw:0}},lines:[{points,width:.025}]});let error=0,leftCorrections=0,rightCorrections=0;
 stepSimulation(s,0,command);
 for(let i=0;i<2400&&s.sim.z>-.6;i++){
  const [left,right]=s.sim.lineSignals;let motorLeft=true,motorRight=true;if(left&&!right){motorLeft=false;leftCorrections++;}else if(right&&!left){motorRight=false;rightCorrections++;}
  stepSimulation(s,1/60,{...command,speed:.3,motorLeft,motorRight});error=Math.max(error,Math.abs(s.sim.x-curve(s.sim.z)));
 }
 measurements.binaryLine={endZ:s.sim.z,maximumCentreError:error,leftCorrections,rightCorrections};assert.ok(s.sim.z<-.6,s.sim.status);assert.ok(error<.06);assert.ok(leftCorrections>0&&rightCorrections>0);
});
const roundParts=kitParts('round');
if(roundParts.chassis==='chassis-round-160')test('actual round robot crosses the same modular route with its own contact geometry',()=>{
 const r=drive(modularRampCourse(),{robot:{parts:roundParts}});measurements.roundCourse=r.metrics;assert.ok(r.state.sim.z<-.65,r.state.sim.status);assert.ok(r.metrics.peak>.029&&r.metrics.peak<.031);assert.ok(r.metrics.minimumClearance>=-.00026);assert.ok(r.metrics.largestVerticalStep<.006);assert.equal(r.state.sim.y,0);assert.equal(r.state.sim.grounded,true);
});
const report={passed:checks.length,checks,measurements,physicalDeviceTest:false,driveModel:'ideal',roundRouteIncluded:roundParts.chassis==='chassis-round-160',method:'Terrain, clearance and contact qualification uses the original symmetric ideal drive. Current realistic motor response and analog block following are tested separately in v17. No physical robot or phone performance test.'};
writeFileSync(new URL('../assets/validation/field-v8.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
