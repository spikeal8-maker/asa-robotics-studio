import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {FIELD_OBJECT_CATALOG,FIELD_PRESETS,FIELD_LINE_COLORS,makeFieldObject,normalizeFieldObject,createFieldPresetV9,closedSLinePoints,fieldPresetPreviewSVG} from '../src/field-catalog-v9.js';
import {fieldObjectDimensions} from '../src/field-geometry-v8.js';
import {insideField} from '../src/field-runtime-v9.js';
const checks=[],measurements={};
function test(name,fn){fn();checks.push(name);}
function near(a,b,e=1e-7){assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);}
function intersects(a,b,gap=0){const x=fieldObjectDimensions(a),y=fieldObjectDimensions(b);return Math.abs(a.x-b.x)<(x.width+y.width)/2+gap-1e-7&&Math.abs(a.z-b.z)<(x.depth+y.depth)/2+gap-1e-7;}

test('preset catalogue has compact names, coherent goals and no unavailable mini-sumo',()=>{
 assert.equal(FIELD_PRESETS.some(x=>x.id==='sumo'),false);assert.ok(FIELD_PRESETS.some(x=>x.id==='maze'));assert.ok(FIELD_PRESETS.every(x=>x.description.length>30));assert.ok(FIELD_PRESETS.filter(x=>!x.id.startsWith('campus-')).every(x=>!x.label.includes('Учебный')));assert.equal(FIELD_PRESETS.find(x=>x.id==='campus-v24').label,'Большой испытательный полигон · 10 × 10');
 assert.equal(new Set(FIELD_PRESETS.map(x=>x.id)).size,FIELD_PRESETS.length);assert.deepEqual(FIELD_PRESETS.filter(x=>x.randomized).map(x=>x.id),['lab','maze','maze-2','maze-3','maze-4','maze-5']);
});
test('every selectable preset resolves and provides an inline preview without network or scripts',()=>{
 for(const preset of FIELD_PRESETS){assert.ok(createFieldPresetV9(preset.id));const svg=fieldPresetPreviewSVG(preset.id);assert.ok(svg.startsWith('<svg'));assert.ok(svg.includes('<title>'));assert.equal(/<script|<image|onload=|foreignObject/i.test(svg),false);assert.ok(svg.length<70000);}
 assert.ok(fieldPresetPreviewSVG('custom').startsWith('<svg'));assert.equal(createFieldPresetV9('missing'),null);
});
test('seeded polygon is reproducible, actually varies, and objects do not intersect at spawn',()=>{
 const a=createFieldPresetV9('lab',{seed:23}),b=createFieldPresetV9('lab',{seed:23}),c=createFieldPresetV9('lab',{seed:24});assert.deepEqual(a,b);assert.notDeepEqual(a.objects,c.objects);assert.equal(a.field.width,2.4);assert.equal(a.field.depth,2.4);
 for(let seed=1;seed<=20;seed++){const p=createFieldPresetV9('lab',{seed}),solids=p.objects.filter(o=>o.type!=='zone');assert.equal(solids.length,11);for(const o of solids){const d=fieldObjectDimensions(o);assert.ok(Math.abs(o.x)+d.width/2<=1.15&&Math.abs(o.z)+d.depth/2<=1.15);}for(let i=0;i<solids.length;i++)for(let j=i+1;j<solids.length;j++)assert.equal(intersects(solids[i],solids[j]),false,`${seed}: ${solids[i].id}/${solids[j].id}`);}
});
test('new empty preset is a white 1.2 by 2.4 metre board with 300 mm grid and no lesson content',()=>{
 const p=createFieldPresetV9('empty');assert.equal(p.field.width,1.2);assert.equal(p.field.depth,2.4);assert.equal(p.field.gridStep,.3);assert.equal(p.field.surface,'white');assert.deepEqual(p.objects,[]);assert.deepEqual(p.lines,[]);
});
test('ramp course has a continuous 3cm deck, correct descent direction, start and finish',()=>{
 const p=createFieldPresetV9('ramp'),[up,top,down]=p.objects.filter(o=>['ramp','platform'].includes(o.type));near(up.z-up.depth/2,top.z+top.depth/2);near(top.z-top.depth/2,down.z+down.depth/2);near(down.rotation,Math.PI);assert.equal(up.height,.03);assert.equal(top.height,.03);assert.equal(down.height,.03);assert.ok([up,top,down].every(o=>o.locked));assert.deepEqual(p.objects.filter(o=>o.type==='zone').map(o=>o.zoneType),['start','checkpoint','finish']);
});
test('S outline is a continuous simple closed circuit fitting its 3.8×2.4m board',()=>{
 const points=closedSLinePoints();assert.deepEqual(points[0],points.at(-1));let length=0;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];const d=Math.hypot(b[0]-a[0],b[1]-a[1]);assert.ok(d<.025&&d>0);length+=d;assert.ok(Math.abs(a[0])<1.6&&Math.abs(a[1])<.9);for(let j=i+2;j<points.length-1;j++){const c=points[j-1],d=points[j];assert.equal(cross(a,b,c)*cross(a,b,d)<-1e-12&&cross(c,d,a)*cross(c,d,b)<-1e-12,false,`Crossing ${i}/${j}`);}}
 assert.ok(length>12&&length<14);measurements.closedSLengthM=length;
 const p=createFieldPresetV9('s-line');assert.deepEqual(p.lines[0].points[0],p.lines[0].points.at(-1));assert.deepEqual(p.objects.filter(o=>o.zoneType==='checkpoint').map(o=>o.sequence),[1,2,3,4]);
});
test('kegelring has eight marked cans and a whole metre of free ground outside the ring',()=>{
 const p=createFieldPresetV9('kegelring');assert.equal(p.field.width,3);assert.equal(p.field.depth,3);assert.equal(p.field.ringDiameter,1);assert.equal(p.field.shape,'rectangle');assert.equal(p.field.border,true);assert.equal(insideField(p.field,.9,0),true);
 const cans=p.objects.filter(o=>o.type==='can'),markers=p.lines.filter(l=>l.role==='pin-marker');assert.equal(cans.length,8);assert.equal(markers.length,8);assert.equal(p.lines.filter(l=>l.role==='ring-boundary').length,1);
 cans.forEach((can,i)=>{near(Math.hypot(can.x,can.z),.34);near(markers[i].points[0][0],can.x);near(markers[i].points[0][1],can.z+.04);assert.equal(can.locked,false);});near(p.field.width/2-p.field.ringDiameter/2,1);
});
test('garage uses one long arch and one rear wall, without stacked extra roofs',()=>{
 const p=createFieldPresetV9('garage'),solids=p.objects.filter(o=>o.type!=='zone');assert.deepEqual(solids.map(o=>o.type),['arch','wall']);near(solids[0].depth,.3);near(solids[0].z-solids[0].depth/2,solids[1].z+solids[1].depth/2);assert.equal(solids.some(o=>o.y>0),false);
});
test('random maze has an exact connected passage graph and a valid entrance-to-exit route',()=>{
 for(let seed=1;seed<=20;seed++){const p=createFieldPresetV9('maze',{seed}),m=p.field.maze;assert.equal(m.passages.length,m.cols*m.rows-1);assert.equal(m.path[0],m.entry);assert.equal(m.path.at(-1),m.exit);assert.equal(new Set(m.path).size,m.path.length);for(let i=1;i<m.path.length;i++)assert.ok(m.passages.some(([a,b])=>a===m.path[i-1]&&b===m.path[i]||b===m.path[i-1]&&a===m.path[i]));const walls=p.objects.filter(o=>o.type==='wall');assert.ok(walls.length===62);assert.ok(walls.every(o=>o.width<=.3&&o.depth<=.3&&o.height<=.3&&!o.editLocked));}
 assert.deepEqual(createFieldPresetV9('maze',{seed:42}),createFieldPresetV9('maze',{seed:42}));assert.notDeepEqual(createFieldPresetV9('maze',{seed:42}).field.maze.passages,createFieldPresetV9('maze',{seed:43}).field.maze.passages);
});
test('sports balls keep regulation nominal dimensions and mass after save normalization',()=>{
 for(const [id,radius,mass,pattern] of [['ball-basketball-7',.121,.6,'basketball'],['ball-football-5',.11,.43,'football'],['ball-tennis',.0335,.058,'tennis']]){const object=makeFieldObject(id,'sample'),saved=normalizeFieldObject(object,'sample',{});near(object.radius,radius);near(object.mass,mass);near(saved.mass,mass);assert.equal(saved.surfacePattern,pattern);assert.ok(object.sourceUrl.startsWith('https://'));}
 const basket=makeFieldObject('ball-basketball-7','b'),football=makeFieldObject('ball-football-5','f');assert.ok(2*Math.PI*basket.radius>=.75&&2*Math.PI*basket.radius<=.77);assert.ok(2*Math.PI*football.radius>=.68&&2*Math.PI*football.radius<=.70);
});
test('track catalogue includes normal and inverse diagonal/edge-corner pieces and six fixed ink colours',()=>{
 for(const type of ['track-diagonal','track-edge-corner']){const pieces=FIELD_OBJECT_CATALOG.filter(o=>o.type===type);assert.equal(pieces.length,2);assert.ok(pieces.some(o=>o.inverted));assert.ok(pieces.some(o=>!o.inverted));assert.ok(pieces.every(o=>o.width===.3&&o.depth===.3));}assert.equal(FIELD_LINE_COLORS.length,6);assert.equal(new Set(FIELD_LINE_COLORS.map(x=>x.value)).size,6);assert.ok(FIELD_LINE_COLORS.every(x=>/^#[0-9a-f]{6}$/i.test(x.value)&&x.label));
});
const sourceFiles=['src/field-catalog-v9.js','qa/courses-v11.test.mjs'];
const report={revision:11,passed:checks.length,failed:0,checks,measurements,sourceSha256:Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))};
mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/courses-v11.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
