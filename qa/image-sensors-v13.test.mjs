import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeRobot,kitParts} from '../src/catalog.js';
import {resetSimulation,stepSimulation} from '../src/physics.js';
import {ensureFieldImage,fieldImageStatus} from '../src/field-image-v13.js';
import {resolveFieldAppearance} from '../src/field-palette-v12.js';
import {colorReflectance} from '../src/field-runtime-v9.js';
import {imageFixture,mockCanvasDecoder} from './field-image-fixtures-v13.mjs';

const checks=[],measurements={};
const idle={speed:0,pattern:'straight',powered:true,motorLeft:true,motorRight:true,sensorConnected:true,lineSensorConnected:true};
const follow={...idle,speed:.24,pattern:'line',avoid:false};
const near=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);
function test(name,fn){return nodeTest(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
function simpleRobot(count=1){return {wheelRadius:.034,trackWidth:.16,bodyWidth:.14,bodyDepth:.18,motorRPM:180,sensor:true,driveReady:true,lineSensorCount:count,placements:{sensor:{x:0,y:.12,z:0,rotation:0},lineSensor:{x:0,y:.008,z:0,rotation:0}}};}
function stateWith(image,{robot=simpleRobot(),field={},objects=[],lines=[]}={}){
 // These legacy optical-controller oracles intentionally use the ideal drive.
 // Realistic mismatch, inertia and analog block feedback are tested in v17.
 robot.driveModel={mode:'ideal'};
 const state={robot,objects,lines,field:{width:3,depth:3,color:'#ffffff',border:false,start:{x:0,z:0,yaw:0},image,...field},sim:{},circuit:{},view:{trail:false,lineSensors:true}};
 resetSimulation(state);stepSimulation(state,0,idle);return state;
}
function pixels(width,height,paint){
 const data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(paint(x,y),4*(y*width+x));
 return data;
}
function solid(gray=0,alpha=255,changes={}){return imageFixture({pixels:Array.from({length:4},()=>[gray,gray,gray,alpha]).flat(),...changes});}
function stripe(changes={}){return imageFixture({width:256,height:256,metres:2,pixels:pixels(256,256,(x)=>Math.abs((x+.5)/256*2-1)<.035?[0,0,0,255]:[255,255,255,255]),...changes});}
function sampleAt(state,x,z,y=0){Object.assign(state.sim,{x,z,y,pitch:0,roll:0});stepSimulation(state,0,idle);return state.sim.lineReflectance;}
function run(state,seconds,commands=follow,observe=()=>{}){for(let i=0;i<Math.round(seconds*60);i++){stepSimulation(state,1/60,commands);observe(state);}}
async function decoded(image,fn){const mock=mockCanvasDecoder();try{await ensureFieldImage(image);return await fn(mock);}finally{mock.restore();}}

test('actual author and round probes read different PNG pixels without any vector lines',async()=>{
 const image=imageFixture({width:128,height:128,metres:.2,pixels:pixels(128,128,x=>x<64?[0,0,0,255]:[255,255,255,255])});
 await decoded(image,()=>{
  measurements.probeReadings={};
  for(const kit of ['default','round']){
   const state=stateWith(image,{robot:normalizeRobot({parts:kitParts(kit),placements:{}})});
   assert.deepEqual(state.sim.lineSignals,[true,false]);near(state.sim.lineReflectance[0],0);near(state.sim.lineReflectance[1],1);
   assert.ok(state.sim.lineSensorRays.every(ray=>ray.surfaceId==='field-floor'&&ray.readable));
   measurements.probeReadings[kit]=state.sim.lineSensorRays.map(ray=>({origin:ray.origin,end:ray.end,signal:ray.signal}));
  }
 });
});

test('PNG sensor sampling follows translated, rotated and resized metre coordinates',async()=>{
 const image=imageFixture({width:128,height:64,metres:.4,x:.4,z:.3,rotation:Math.PI/2,pixels:pixels(128,64,x=>x<64?[0,0,0,255]:[255,255,255,255])});
 await decoded(image,()=>{
  const state=stateWith(image);near(sampleAt(state,.4,.4)[0],0);near(sampleAt(state,.4,.2)[0],1);
  near(sampleAt(state,.51,.4)[0],1);
  state.field.image={...image,width:.8,depth:.4};near(sampleAt(state,.55,.5)[0],0);
  state.field.image={...image,x:-.3,z:-.2,rotation:0};near(sampleAt(state,-.4,-.2)[0],0);near(sampleAt(state,-.2,-.2)[0],1);
 });
});

test('opacity and transparent PNG pixels mix with the actual floor reflectance',async()=>{
 const image=solid(0,128,{opacity:.5});
 await decoded(image,()=>{
  const state=stateWith(image);near(state.sim.lineReflectance[0],1-(128/255)*.5);assert.equal(state.sim.lineSignals[0],false);
  state.field.image={...image,opacity:0};near(sampleAt(state,0,0)[0],1);
  state.field.image={...image,opacity:1};near(sampleAt(state,0,0)[0],1-128/255);assert.equal(state.sim.lineSignals[0],true);
  state.field.color='#808080';state.field.image={...image,opacity:.5};near(sampleAt(state,0,0)[0],128/255*(1-128/255*.5));
 });
});

test('disabled, outside-image and outside-circle pixels leave the underlying floor reading',async()=>{
 const image=solid(0,255,{width:2,depth:2});
 await decoded(image,()=>{
  const state=stateWith(image,{field:{shape:'circle',diameter:1,lineBoundary:false}});
  near(sampleAt(state,.2,.2)[0],0);near(sampleAt(state,.4,.4)[0],1);
  state.field.shape='rectangle';near(sampleAt(state,1.2,0)[0],1);
  state.field.image={...image,sensors:false};near(sampleAt(state,0,0)[0],1);
 });
});

test('an undecoded image safely falls back and the image follower cannot drive before readiness',async()=>{
 const image=solid(19,249,{name:'not-yet-decoded.png'}),state=stateWith(image,{robot:simpleRobot(2)});
 assert.equal(fieldImageStatus(image).status,'idle');near(state.sim.lineReflectance[0],1);state.sim.running=true;
 run(state,.25);near(state.sim.x,0);near(state.sim.z,0);assert.equal(state.sim.status,'Подложка ещё не готова для датчиков');
 await decoded(image,()=>{run(state,.5);assert.ok(state.sim.z<-.025);assert.equal(state.sim.lineControl,'image-probes');});
});

test('books block both the raster floor and vector paint on that floor',async()=>{
 const image=solid(0,255,{name:'book-occlusion.png'});
 await decoded(image,()=>{
  const book={id:'book',type:'book',x:0,z:0,y:0,width:.2,depth:.2,height:.02,locked:true,material:'paper',color:'#ffffff'};
  const state=stateWith(image,{objects:[book],lines:[{id:'floor-line',points:[[-.4,0],[.4,0]],width:.04,color:'#000000'}]});
  near(sampleAt(state,0,0,.02)[0],1);assert.equal(state.sim.lineSensorRays[0].surfaceId,'book');near(state.sim.lineSensorRays[0].end[1],.02);
  near(sampleAt(state,.25,0)[0],0);assert.equal(state.sim.lineSensorRays[0].surfaceId,'field-floor');
 });
});

test('raised terrain occludes the raster while vector lines remain painted on that terrain',async()=>{
 const image=solid(0,255,{name:'ramp-occlusion.png'});
 await decoded(image,()=>{
  measurements.raisedOcclusion={};
  for(const type of ['ramp','platform']){
   const surface={id:type,type,x:0,z:0,y:0,width:.3,depth:.3,height:.02,locked:true,color:'#ffffff',material:'pvc'},state=stateWith(image,{objects:[surface]});
   const materialColor=resolveFieldAppearance(surface).color;assert.equal(materialColor,'#f4f4ee');
   const height=type==='ramp'?.01:.02,reflectance=colorReflectance(materialColor);assert.ok(reflectance>.5);
   near(sampleAt(state,0,0,height)[0],reflectance);assert.equal(state.sim.lineSensorRays[0].surfaceId,type);near(state.sim.lineSensorRays[0].end[1],height);
   near(sampleAt(state,.25,0)[0],0);assert.equal(state.sim.lineSensorRays[0].surfaceId,'field-floor');
   state.lines=[{id:'draped-line',points:[[0,-.4],[0,.4]],width:.04,color:'#000000'}];near(sampleAt(state,0,0,height)[0],0);assert.equal(state.sim.lineSensorRays[0].surfaceId,type);near(state.sim.lineSensorRays[0].end[1],height);
   measurements.raisedOcclusion[type]={material:'pvc',materialColor,reflectance,height,paintReflectance:state.sim.lineReflectance[0]};
  }
 });
});

test('checkpoint and start areas add no optical collider and do not paint a second surface',async()=>{
 const image=solid(0,255,{name:'zone-occlusion.png'});
 await decoded(image,()=>{
  const state=stateWith(image,{objects:[{id:'zone',type:'zone',zoneType:'checkpoint',x:0,z:0,y:0,width:.3,depth:.3,color:'#ffffff'}]});
  near(state.sim.lineReflectance[0],0);assert.equal(state.sim.lineSensorRays[0].surfaceId,'field-floor');
 });
});

test('actual 15 mm sensor range still applies to image readings',async()=>{
 const image=solid(0,255,{name:'actual-sensor-range.png'});
 await decoded(image,()=>{
  const state=stateWith(image,{robot:normalizeRobot({parts:kitParts('default'),placements:{}})});
  assert.deepEqual(state.sim.lineSignals,[true,true]);assert.deepEqual(sampleAt(state,0,0,.02),[null,null]);
  assert.ok(state.sim.lineSensorRays.every(ray=>!ray.readable&&ray.surfaceId===null));
 });
});

test('new vector marks and white erasure over a raster change the very same sensor readings',async()=>{
 const image=stripe();
 await decoded(image,()=>{
  const state=stateWith(image,{robot:simpleRobot(2)});assert.deepEqual(state.sim.lineSignals,[true,true]);
  state.lines=[{id:'white-paint',points:[[-.2,0],[.2,0]],width:.1,color:'#ffffff'}];sampleAt(state,0,0);assert.deepEqual(state.sim.lineSignals,[false,false]);
  state.lines.push({id:'black-paint',points:[[-.2,0],[.2,0]],width:.04,color:'#000000'});sampleAt(state,0,0);assert.deepEqual(state.sim.lineSignals,[true,true]);
  state.sim.running=true;run(state,.3);assert.equal(state.sim.lineControl,'image-probes');assert.ok(state.sim.z<-.02);
 });
});

test('two real standard robots follow a PNG stripe using no hidden vector guide',async()=>{
 const image=stripe({name:'drive-straight.png'});
 await decoded(image,()=>{
  measurements.imageDrive={};
  for(const kit of ['default','round']){
   const state=stateWith(image,{robot:normalizeRobot({parts:kitParts(kit),placements:{}}),field:{start:{x:0,z:.65,yaw:0}}});state.sim.running=true;
   const z=state.sim.z;run(state,4);assert.ok(z-state.sim.z>.14);near(state.sim.x,0);near(state.sim.yaw,0);assert.equal(state.sim.lineControl,'image-probes');assert.equal(state.sim.lineDetected,true);assert.equal(state.lines.length,0);
   measurements.imageDrive[kit]={time:state.sim.time,travel:z-state.sim.z,sideError:state.sim.x,signals:state.sim.lineSignals};
  }
 });
});

test('the raster controller turns toward the dark probe and never selects a distant route',async()=>{
 const image=stripe({name:'drive-offset.png'});
 await decoded(image,()=>{
  const state=stateWith(image,{robot:normalizeRobot({parts:kitParts('default'),placements:{}}),field:{start:{x:.03,z:.5,yaw:0}}});state.sim.running=true;
  assert.deepEqual(state.sim.lineSignals,[true,false]);run(state,.35);assert.ok(state.sim.x<.029);assert.ok(state.sim.yaw>0);assert.equal(state.sim.lineControl,'image-probes');
  const blank=stateWith(image,{robot:simpleRobot(2),field:{start:{x:.3,z:.5,yaw:0}}});blank.sim.running=true;run(blank,1);
  near(blank.sim.x,.3);near(blank.sim.z,.5);near(blank.sim.yaw,0);assert.match(blank.sim.status,/Линия не обнаружена/);
 });
});

test('both standard robots follow a curved PNG using only optical feedback',async()=>{
 const size=512,image=imageFixture({width:size,height:size,metres:2,name:'curved-probe-drive.png',pixels:pixels(size,size,(x,y)=>{
  const radius=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1),value=Math.abs(radius-.5)<.035?0:255;return [value,value,value,255];
 })});
 await decoded(image,()=>{
  measurements.curvedImageDrive={};
  for(const kit of ['default','round']){
   const state=stateWith(image,{robot:normalizeRobot({parts:kitParts(kit),placements:{}}),field:{width:2,depth:2,start:{x:-.5,z:0,yaw:0}}});state.sim.running=true;
   let minRadius=Infinity,maxRadius=0,travel=0,lostFrames=0,previous=[state.sim.x,state.sim.z];
   run(state,40,follow,()=>{
    const radius=Math.hypot(state.sim.x,state.sim.z);minRadius=Math.min(minRadius,radius);maxRadius=Math.max(maxRadius,radius);
    travel+=Math.hypot(state.sim.x-previous[0],state.sim.z-previous[1]);previous=[state.sim.x,state.sim.z];if(!state.sim.lineDetected)lostFrames++;
   });
   assert.equal(state.lines.length,0);assert.equal(lostFrames,0);assert.ok(minRadius>.48&&maxRadius<.525);assert.ok(travel>(kit==='default'?3.1:1.5));assert.equal(state.sim.lineControl,'image-probes');
   measurements.curvedImageDrive[kit]={time:state.sim.time,travel,minRadius,maxRadius,lostFrames};
  }
 });
});

test('loss of the observed raster line allows only a bounded local sweep and then stops',async()=>{
 const image=stripe({name:'drive-loss.png'});
 await decoded(image,()=>{
  const state=stateWith(image,{robot:simpleRobot(2)});state.sim.running=true;run(state,.2);assert.equal(state.sim.lineDetected,true);
  state.field.image.x=.5;const position=[state.sim.x,state.sim.z];run(state,2.5);
  near(state.sim.x,position[0]);near(state.sim.z,position[1]);near(state.sim.left,0);near(state.sim.right,0);assert.match(state.sim.status,/Линия потеряна — переместите/);
  const yaw=state.sim.yaw;run(state,1);near(state.sim.yaw,yaw);
 });
});

test('one probe or disconnected probes do not silently enter a two-probe raster algorithm',async()=>{
 const image=solid(0,255,{name:'unsupported-probe-layout.png'});
 await decoded(image,()=>{
  const state=stateWith(image);state.sim.running=true;run(state,.25);near(state.sim.z,0);assert.match(state.sim.status,/нужны два датчика/);
  state.robot.lineSensorCount=2;run(state,.25,{...follow,lineSensorConnected:false});near(state.sim.z,0);assert.match(state.sim.status,/подключите датчик/);assert.deepEqual(state.sim.lineReflectance,[]);
 });
});

test('physics frames neither decode the PNG again nor serialize its data URL',async()=>{
 const image=stripe({name:'cache-check.png'});
 await decoded(image,mock=>{
  const state=stateWith(image,{robot:simpleRobot(2)});state.sim.running=true;const before=mock.stats.decoded,original=JSON.stringify;let calls=0;
  function contains(value,seen=new Set()){
   if(value===image.dataUrl)return true;if(!value||typeof value!=='object'||seen.has(value))return false;seen.add(value);
   return Object.values(value).some(item=>contains(item,seen));
  }
  JSON.stringify=function(value,...args){calls++;assert.equal(contains(value),false,'a physics frame serialized the large image payload');return original.call(this,value,...args);};
  try{run(state,.5);}finally{JSON.stringify=original;}
  assert.ok(calls>0);assert.equal(mock.stats.decoded,before);measurements.cache={physicsStringifyCalls:calls,repeatedDecodes:mock.stats.decoded-before};
 });
});

after(()=>{
 const sources=['src/physics.js','src/field-image-v13.js','src/field-palette-v12.js','src/field-properties-v10.js','src/field-runtime-v9.js','qa/field-image-fixtures-v13.mjs','qa/image-sensors-v13.test.mjs'];
 const report={revision:13,passed:checks.filter(check=>check.passed).length,failed:checks.filter(check=>!check.passed).length,checks,measurements,physicalDeviceTest:false,
  scope:'Real decoded PNG pixels sampled by downward point IR probes; surface occlusion; bounded two-probe dark-line demonstration with local loss search. No camera, universal junction navigation, inverted-line auto-detection, calibrated optical response or motor dynamics.',
  sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/image-sensors-v13.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});
