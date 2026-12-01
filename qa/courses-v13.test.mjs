import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {FIELD_PRESETS,createFieldPresetV9,closedSLinePoints,fieldPresetPreviewSVG} from '../src/field-catalog-v9.js';
import {REFERENCE_COURSE_SPECS} from '../src/reference-courses-v13.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,fieldDocumentPreviewSVG,FIELD_DOCUMENT_LIMITS} from '../src/field-library-v12.js';
import {createTerrainSampler} from '../src/field-geometry-v8.js';
import {resetCourse,updateCourse} from '../src/field-runtime-v9.js';

const checks=[],measurements={},ids=['s-line','short-track','modular-course','line-network'];
function test(name,fn){fn();checks.push(name);}
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);
const length=points=>points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0);
const key=point=>point.map(v=>Number(v.toFixed(7))).join(',');
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function intersection(a,b,c,d){
 const u=[b[0]-a[0],b[1]-a[1]],v=[d[0]-c[0],d[1]-c[1]],den=u[0]*v[1]-u[1]*v[0];if(Math.abs(den)<1e-12)return null;
 const q=[c[0]-a[0],c[1]-a[1]],t=(q[0]*v[1]-q[1]*v[0])/den,s=(q[0]*u[1]-q[1]*u[0])/den;
 return t>=-1e-8&&t<=1+1e-8&&s>=-1e-8&&s<=1+1e-8?[a[0]+u[0]*t,a[1]+u[1]*t]:null;
}
function crossings(points){
 const hits=new Map(),closed=key(points[0])===key(points.at(-1));
 for(let i=1;i<points.length;i++)for(let j=i+2;j<points.length;j++){
  if(closed&&i===1&&j===points.length-1)continue;
  const hit=intersection(points[i-1],points[i],points[j-1],points[j]);if(hit)hits.set(key(hit),hit);
 }return [...hits.values()];
}
function graph(marks){
 const nodes=new Map();for(const line of marks){for(let i=1;i<line.points.length;i++){const a=key(line.points[i-1]),b=key(line.points[i]);if(a===b)continue;if(!nodes.has(a))nodes.set(a,new Set());if(!nodes.has(b))nodes.set(b,new Set());nodes.get(a).add(b);nodes.get(b).add(a);}}
 return nodes;
}
function assertConnected(nodes){const visited=new Set(),queue=[nodes.keys().next().value];while(queue.length){const n=queue.pop();if(visited.has(n))continue;visited.add(n);for(const next of nodes.get(n))queue.push(next);}assert.equal(visited.size,nodes.size);}
function routePoseDistance(point,marks){let minimum=Infinity;for(const mark of marks)for(let i=1;i<mark.points.length;i++){const a=mark.points[i-1],b=mark.points[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.min(1,Math.max(0,((point.x-a[0])*dx+(point.z-a[1])*dz)/(dx*dx+dz*dz)));minimum=Math.min(minimum,Math.hypot(point.x-a[0]-t*dx,point.z-a[1]-t*dz));}return minimum;}

test('catalogue replaces S and exposes all four reference courses without duplicate or raster presets',()=>{
 for(const id of ids){assert.equal(FIELD_PRESETS.filter(p=>p.id===id).length,1);const p=createFieldPresetV9(id);assert.ok(p);assert.equal(p.field.image,undefined);assert.equal(p.field.preset,id);assert.ok(p.field.courseNote.length>70);}
 assert.equal(REFERENCE_COURSE_SPECS['s-line'].scale,'dimensioned-reference');for(const id of ids.slice(1))assert.equal(REFERENCE_COURSE_SPECS[id].scale,'chosen');
 // Preserve the 26 original fields and five v22 lessons, then add six v24 test fields.
 assert.equal(FIELD_PRESETS.length,37);assert.equal(new Set(FIELD_PRESETS.map(p=>p.id)).size,37);
 assert.deepEqual(FIELD_PRESETS.filter(p=>p.id.startsWith('campus-')).map(p=>p.id).sort(),['campus-arm-articulated-v24','campus-arm-parallel-v24','campus-levels-v24','campus-maze-v24','campus-objects-v24','campus-v24']);
 assert.equal(FIELD_PRESETS.filter(p=>!p.id.startsWith('lesson-')&&!p.id.startsWith('campus-')).length,26);
 assert.deepEqual(FIELD_PRESETS.filter(p=>p.id.startsWith('lesson-')).map(p=>p.id).sort(),['lesson-ball-gate','lesson-distance','lesson-push-block','lesson-shuttle','lesson-square']);
 assert.deepEqual(FIELD_PRESETS.filter(p=>p.id.startsWith('arm-')).map(p=>p.id).sort(),['arm-articulated','arm-articulated-draw','arm-articulated-long','arm-articulated-long-draw','arm-articulated-long-sort','arm-articulated-sort','arm-parallel','arm-parallel-draw','arm-parallel-sort']);
 assert.equal(createFieldPresetV9('multilevel').field.preset,'multilevel');
 assert.equal(createFieldPresetV9('missing-reference'),null);
});

test('all marks are bounded finite editable geometry inside the portable field point budgets',()=>{
 for(const id of ids){const p=createFieldPresetV9(id),total=p.lines.reduce((n,l)=>n+l.points.length,0);assert.ok(total<=FIELD_DOCUMENT_LIMITS.totalPoints);assert.ok(p.objects.length<=FIELD_DOCUMENT_LIMITS.objects);
  for(const l of p.lines){assert.ok(l.points.length>=2&&l.points.length<=FIELD_DOCUMENT_LIMITS.pointsPerMark,`${id}/${l.id}: ${l.points.length}`);assert.notEqual(l.editLocked,true);for(const q of l.points){assert.equal(q.length,2);assert.ok(q.every(Number.isFinite));assert.ok(Math.abs(q[0])+l.width/2<=p.field.width/2+1e-8);assert.ok(Math.abs(q[1])+l.width/2<=p.field.depth/2+1e-8);}
   for(let i=1;i<l.points.length;i++){const d=Math.hypot(l.points[i][0]-l.points[i-1][0],l.points[i][1]-l.points[i-1][1]);assert.ok(d>0);if(l.role==='route')assert.ok(d<=.012001,`${l.id} segment ${d}`);}
  }measurements[id]={marks:p.lines.length,points:p.lines.map(l=>l.points.length),routeLengthM:p.lines.filter(l=>l.role==='route').reduce((n,l)=>n+length(l.points),0)};
 }
});

test('S retains the dimensioned board, 50mm ink, 325mm centreline margins and both measured circular radii',()=>{
 const p=createFieldPresetV9('s-line'),points=p.lines[0].points;assert.deepEqual(points,closedSLinePoints());near(p.field.width,3.8);near(p.field.depth,2.4);near(p.lines[0].width,.05);
 const minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0])),minZ=Math.min(...points.map(p=>p[1])),maxZ=Math.max(...points.map(p=>p[1]));
 near(minX,-1.575);near(maxX,1.575);near(minZ,-.875);near(maxZ,.875);near(p.field.width/2-maxX,.325);near(p.field.depth/2-maxZ,.325);
 const radii=[];let maxHeadingChange=0;
 for(let i=1;i<points.length-1;i++){const a=points[i-1],b=points[i],c=points[i+1],ab=Math.hypot(b[0]-a[0],b[1]-a[1]),bc=Math.hypot(c[0]-b[0],c[1]-b[1]),ac=Math.hypot(c[0]-a[0],c[1]-a[1]),area=Math.abs(cross(a,b,c));if(area>1e-10)radii.push(ab*bc*ac/(2*area));maxHeadingChange=Math.max(maxHeadingChange,Math.acos(Math.max(-1,Math.min(1,((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]))/(ab*bc)))));}
 assert.ok(Math.min(...radii)>.29999);assert.ok(radii.filter(r=>Math.abs(r-.3)<1e-5).length>250);assert.ok(radii.filter(r=>Math.abs(r-.45)<1e-5).length>200);assert.ok(maxHeadingChange<.041);
 measurements['s-line'].minimumMeasuredRadiusM=Math.min(...radii);measurements['s-line'].maximumHeadingChangeRad=maxHeadingChange;
});

test('S is one simple closed symmetric circuit rather than an open S or intersecting ribbon',()=>{
 const points=createFieldPresetV9('s-line').lines[0].points;assert.deepEqual(points[0],points.at(-1));assert.equal(crossings(points).length,0);
 assert.equal(new Set(points.slice(0,-1).map(key)).size,points.length-1);const half=(points.length-1)/2;assert.equal(Number.isInteger(half),true);for(let i=0;i<=half;i++){near(points[i][0],-points[i+half][0]);near(points[i][1],-points[i+half][1]);}
 assert.ok(length(points)>12&&length(points)<14);
});

test('short-track preserves a single central crossing, two lobes and the transverse start marker',()=>{
 const p=createFieldPresetV9('short-track'),route=p.lines.find(l=>l.role==='route'),hits=crossings(route.points);assert.deepEqual(route.points[0],route.points.at(-1));assert.equal(hits.length,1);near(hits[0][0],-.0144);near(hits[0][1],.4752);
 const nodes=graph([route]);assertConnected(nodes);assert.equal(nodes.get(key(hits[0])).size,4);assert.equal([...nodes.values()].filter(n=>n.size===4).length,1);
 const startBar=p.lines.find(l=>l.role==='start-bar'),barHits=new Map();for(let i=1;i<route.points.length;i++){const hit=intersection(route.points[i-1],route.points[i],...startBar.points);if(hit)barHits.set(key(hit),hit);}assert.equal(barHits.size,2);assert.ok(length(route.points)>13&&length(route.points)<15);
 measurements['short-track'].centralCrossing=hits[0];measurements['short-track'].startBarCrossings=barHits.size;
});

test('modular course has 30cm cells, continuous real ramp surfaces and an arch on the final leg',()=>{
 const p=createFieldPresetV9('modular-course'),[up,top,down,arch]=p.objects.filter(o=>o.type!=='zone');near(p.field.width/.3,6);near(p.field.depth/.3,10);near(p.field.gridStep,.3);near(p.field.tileSize,.3);
 for(const o of [up,top,down]){near(o.width,.3);near(o.depth,.3);near(o.height,.012);assert.equal(o.locked,true);near(o.x,-.6);near(o.y,0);}
 near(up.z-up.depth/2,top.z+top.depth/2);near(top.z-top.depth/2,down.z+down.depth/2);near(down.rotation,Math.PI);
 const sample=createTerrainSampler(p.objects);near(sample(-.6,.75),0);near(sample(-.6,.6),.006);near(sample(-.6,.45),.012);near(sample(-.6,.3),.012);near(sample(-.6,.15),.012);near(sample(-.6,0),.006);near(sample(-.6,-.15),0);
 for(let z=.749;z>-.15;z-=.005)assert.ok(Math.abs(sample(-.6,z)-sample(-.6,z-.005))<.000201);
 assert.equal(arch.type,'arch');near(arch.x,.6);near(arch.z,-.3);near(arch.height,.26);assert.equal(crossings(p.lines[0].points).length,0);assert.notDeepEqual(p.lines[0].points[0],p.lines[0].points.at(-1));
 const points=p.lines[0].points,turnSigns=[];let smallestRadius=Infinity;
 for(let i=1;i<points.length-1;i++){const a=points[i-1],b=points[i],c=points[i+1],area=cross(a,b,c);if(Math.abs(area)<1e-10)continue;const radius=Math.hypot(b[0]-a[0],b[1]-a[1])*Math.hypot(c[0]-b[0],c[1]-b[1])*Math.hypot(c[0]-a[0],c[1]-a[1])/(2*Math.abs(area));smallestRadius=Math.min(smallestRadius,radius);const sign=Math.sign(area);if(turnSigns.at(-1)!==sign)turnSigns.push(sign);}
 assert.ok(smallestRadius>.29999);assert.ok(turnSigns.length>=4,'upper meanders require alternating curvature, beyond two U-turns');
 const upperJoin=-.15-.3*Math.sqrt(3);assert.ok(points.some(q=>Math.abs(q[0]+.3)<1e-8&&Math.abs(q[1]-upperJoin)<1e-8));assert.ok(points.some(q=>Math.abs(q[0]-.3)<1e-8&&Math.abs(q[1]-upperJoin)<1e-8));
 assert.ok(p.lines[0].points.filter(q=>sample(...q)>.001).length>60);assert.equal(createFieldPresetV9('ramp').objects.find(o=>o.type==='ramp').height,.03);
 measurements['modular-course'].defaultRiseM=top.height;measurements['modular-course'].rampGrade=top.height/up.depth;measurements['modular-course'].minimumMeasuredRadiusM=smallestRadius;measurements['modular-course'].curvatureRuns=turnSigns.length;
});

test('Hello Robot reconstruction has one connected branch graph, four cycles and the five expected junctions',()=>{
 const p=createFieldPresetV9('line-network'),routes=p.lines.filter(l=>l.role==='route'),nodes=graph(routes);assertConnected(nodes);
 const junctions=[[-1.03,.21,4],[.21,.21,4],[.21,-.2,4],[-.21,-.61,3],[1.03,.21,3]];
 for(const [x,z,degree] of junctions)assert.equal(nodes.get(key([x,z]))?.size,degree,`junction ${x},${z}`);
 const edges=[...nodes.values()].reduce((n,set)=>n+set.size,0)/2,cycles=edges-nodes.size+1;assert.equal(cycles,4);assert.equal(p.field.checkpointOrder,false);assert.match(p.field.courseNote,/своей программы/);
 assert.equal([...nodes.values()].filter(v=>v.size===1).length,2);assert.equal(p.lines.filter(l=>/bar$/.test(l.role)).length,2);measurements['line-network'].independentCycles=cycles;measurements['line-network'].junctionDegrees=junctions;
});

test('spawns are on the route, register exactly one start and never begin in a checkpoint or finish',()=>{
 for(const id of ids){const p=createFieldPresetV9(id),start=p.field.start,routes=p.lines.filter(l=>l.role==='route');assert.ok(routePoseDistance(start,routes)<1e-6);const state={...structuredClone(p),sim:{...start,time:0}};resetCourse(state);assert.equal(state.sim.course.started,true);assert.equal(state.sim.course.finished,false);assert.deepEqual(state.sim.course.passed,[]);assert.equal(state.sim.course.inside.length,1);assert.equal(state.objects.find(o=>o.id===state.sim.course.inside[0]).zoneType,'start');
  assert.equal(p.objects.filter(o=>o.zoneType==='start').length,1);assert.equal(p.objects.filter(o=>o.zoneType==='finish').length,1);for(const zone of p.objects.filter(o=>o.type==='zone'))assert.ok(routePoseDistance(zone,routes)<.012,`${id}/${zone.id} not on route`);
 }
});

test('mathematical route traversal accepts the ordered checkpoints and finish for all single-route courses',()=>{
 for(const id of ['s-line','short-track','modular-course']){const p=createFieldPresetV9(id),original=p.lines.find(l=>l.role==='route'),points=original.points,start=p.field.start;let at=0,best=Infinity;for(let i=0;i<points.length;i++){const d=Math.hypot(points[i][0]-start.x,points[i][1]-start.z);if(d<best){best=d;at=i;}}
  const trace=original.closed?[...points.slice(at,-1),...points.slice(0,at+1)]:points.slice(at),state={...structuredClone(p),sim:{...start,time:0}};resetCourse(state);let from={x:start.x,z:start.z};
  for(const [x,z] of trace){const to={x,z};updateCourse(state,from,to,.01);state.sim.time+=.01;from=to;}
  const expected=p.objects.filter(o=>o.zoneType==='checkpoint').map(o=>o.id);assert.deepEqual(state.sim.course.passed,expected,`${id} checkpoint order`);assert.equal(state.sim.course.finished,true,`${id} finish missed`);assert.equal(state.sim.course.events.some(e=>e.type==='rejected'),false,`${id} rejected a route zone`);
 }
});

test('every course survives strict file roundtrip and both preview paths use its actual vector coordinates',()=>{
 for(const id of ids){const source=createFieldPresetV9(id),d=createFieldDocument(source,{name:FIELD_PRESETS.find(p=>p.id===id).label}),restored=parseFieldDocument(JSON.stringify(d));assert.deepEqual(restored,d);assert.equal(fieldDocumentFingerprint(restored),fieldDocumentFingerprint(d));assert.deepEqual(restored.lines.map(l=>l.points),source.lines.map(l=>l.points));
  const svg=fieldDocumentPreviewSVG(d),small=fieldPresetPreviewSVG(id);assert.equal(/<image|<script|NaN|Infinity|undefined/.test(svg+small),false);assert.ok(svg.includes('<polyline'));assert.ok(svg.includes('viewBox="0 0 160 100"'));assert.ok(small.includes('viewBox="0 0 96 64"'));
  const moved=structuredClone(d);moved.lines[0].points[10][0]+=.01;assert.notEqual(fieldDocumentPreviewSVG(moved),svg);assert.ok(svg.length<80000);measurements[id].portableBytes=Buffer.byteLength(JSON.stringify(d));
 }
});

const sourceFiles=['src/reference-courses-v13.js','src/field-catalog-v9.js','src/lesson-fields-v22.js','src/field-library-v12.js','src/field-runtime-v9.js','src/field-geometry-v8.js','qa/courses-v13.test.mjs'];
const report={revision:13,passed:checks.length,failed:0,checks,measurements,sourceSha256:Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))};
mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/courses-v13.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
