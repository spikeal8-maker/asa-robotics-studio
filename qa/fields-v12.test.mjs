import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {FIELD_PRESETS,createFieldPresetV9,makeFieldObject,fieldPresetPreviewSVG} from '../src/field-catalog-v9.js';
import {resolveFieldAppearance} from '../src/field-palette-v12.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,fieldDocumentPreviewSVG,fieldDocumentFilename,createFieldLibrary,FIELD_LIBRARY_STORAGE_KEY} from '../src/field-library-v12.js';
const checks=[],measurements={};
function test(name,fn){fn();checks.push(name);}
const clone=value=>structuredClone(value);
const sample=()=>createFieldDocument(createFieldPresetV9('lab'),{name:'Мой полигон'});
const error=(fn,code)=>assert.throws(fn,e=>e.name==='FieldDocumentError'&&(!code||e.code===code));
function memoryStorage(){const data=new Map();return{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),raw:()=>data.get(FIELD_LIBRARY_STORAGE_KEY)};}
function library(storage,extra={}){let i=0;return createFieldLibrary(storage,{now:()=> '2026-11-29T12:00:00.000Z',idFactory:()=> 'field-test-'+(++i),...extra});}

// v21 keeps finish events independent from motors for every field. Legacy
// stopAtFinish is normalized to false; geometry still roundtrips unchanged.
test('every builtin field roundtrips as an independent field document with its actual geometry',()=>{
 assert.equal(FIELD_PRESETS.length,37);assert.equal(new Set(FIELD_PRESETS.map(p=>p.id)).size,37);let armTables=0,previewPairs=0;
 const lessonIds=FIELD_PRESETS.filter(p=>p.id.startsWith('lesson-')).map(p=>p.id).sort();assert.deepEqual(lessonIds,['lesson-ball-gate','lesson-distance','lesson-push-block','lesson-shuttle','lesson-square']);assert.equal(FIELD_PRESETS.filter(p=>!p.id.startsWith('lesson-')&&!p.id.startsWith('campus-')).length,26);
 for(const preset of FIELD_PRESETS){const source=createFieldPresetV9(preset.id,{seed:19}),document=createFieldDocument(source,{name:preset.label}),restored=parseFieldDocument(JSON.stringify(document));assert.deepEqual(restored,document);assert.equal(document.objects.length,source.objects.length);assert.equal(document.lines.length,source.lines.length);assert.equal(document.field.width,source.field.width);assert.equal(document.field.depth,source.field.depth);assert.equal(document.field.start.x,source.field.start.x);assert.equal(document.field.start.z,source.field.start.z);assert.equal(document.field.stopAtFinish,false);if(preset.id.startsWith('arm-')||preset.id.startsWith('campus-arm-')){armTables++;assert.equal(document.field.shape,'circle');assert.equal(document.field.diameter,preset.id.startsWith('arm-articulated-long')?1.4:1.2);assert.equal(document.field.border,true);}const legacy=clone(document);legacy.field.stopAtFinish=true;assert.equal(parseFieldDocument(legacy).field.stopAtFinish,false);
  const small=fieldPresetPreviewSVG(preset.id,{seed:19}),large=fieldDocumentPreviewSVG(document);assert.ok(small.includes('viewBox="0 0 96 64"'),preset.id);assert.ok(large.includes('viewBox="0 0 160 100"'),preset.id);assert.equal(/<script|NaN|Infinity|undefined/.test(small+large),false,preset.id);previewPairs++;
 }
 assert.equal(armTables,11);assert.equal(previewPairs,37);measurements.builtinFields={total:FIELD_PRESETS.length,circularArmTables:armTables,lessonIds,previewPairs,legacyFinishCannotStop:true};
});
test('field-only snapshots strip robot, circuit, code, account, layout and simulation without mutating source',()=>{
 // v17 visibility controls are field data and default to showing checkpoints
 // and labels when an older document did not contain the new flags.
 const source={...createFieldPresetV9('lab'),robot:{privatePart:'robot'},circuit:{powered:true},program:{code:'secret'},account:{email:'never-export'},layout:{width:900},sim:{running:true,time:10},view:{grid:false,rays:false,lineSensors:true,trail:false,sound:true,finishEffects:false,centerMass:true}};
 const before=clone(source),document=createFieldDocument(source,{name:'Поле'});assert.deepEqual(source,before);assert.deepEqual(Object.keys(document).sort(),['field','format','lines','name','objects','version','view']);assert.equal(JSON.stringify(document).includes('secret'),false);assert.equal(JSON.stringify(document).includes('never-export'),false);assert.equal('centerMass'in document.view,false);assert.deepEqual(document.view,{grid:false,checkpoints:true,checkpointNumbers:true,rays:false,lineSensors:true,trail:false,sound:true,finishEffects:false});
});
test('older normalized items without variant IDs and zero-mass virtual marks remain saveable',()=>{
 const source=createFieldPresetV9('empty');source.objects=[{id:'old-wall',type:'wall',x:-.4,z:.4,width:.2,depth:.02,height:.18,locked:true},{id:'old-track',type:'track-t',x:0,z:0,width:.3,depth:.3,mass:0,referenceMass:0},{id:'old-zone',type:'zone',zoneType:'finish',x:.5,z:.5,width:.3,depth:.3,mass:0,referenceMass:0}];source.field.libraryId='private-browser-id';source.field.libraryName='Локальное название';
 const d=createFieldDocument(source),r=parseFieldDocument(JSON.stringify(d));assert.deepEqual(r,d);assert.equal(r.objects[0].variantId,'wall-board');assert.equal(r.objects[1].type,'track-tjunction');assert.equal(r.objects[1].mass,0);assert.equal(r.objects[2].mass,0);assert.equal(r.objects[2].zoneType,'finish');assert.equal('libraryId'in d.field,false);assert.equal('libraryName'in d.field,false);
});
test('authored tilted book, text, tile inversion, material, heights and both lock meanings survive export',()=>{
 const source=createFieldPresetV9('empty'),q=[Math.SQRT1_2,0,0,Math.SQRT1_2],book=makeFieldObject('book-pocket','tilted',{x:.2,z:-.3,y:.1,rotation:.3,quaternion:q,physicsPosition:[.2,.1825,-.3],editLocked:true,locked:false,material:'plastic',infillPercent:35}),tile=makeFieldObject('tile-diagonal-inverse','tile',{x:-.3,z:.2,rotation:Math.PI/2});
 Object.assign(source.field,{width:5,depth:5,start:{x:0,z:.7,yaw:0}});delete source.field.gridAlignment;source.objects=[book,tile];source.lines=[{id:'text',text:'Старт <1> & финиш',x:.4,z:.4,fontSize:.09,color:'#4479cb',rotation:Math.PI/4,editLocked:true},{id:'stroke',points:[[-1,.5],[0,0],[1,-.5]],width:.003,color:'#4b9d71',closed:false,role:'route'}];
 const d=createFieldDocument(source,{name:'Повернутая книга'}),r=parseFieldDocument(JSON.stringify(d));assert.deepEqual(r,d);r.objects[0].quaternion.forEach((v,i)=>assert.ok(Math.abs(v-q[i])<1e-12));assert.deepEqual(r.objects[0].physicsPosition,[.2,.1825,-.3]);assert.equal(r.objects[0].editLocked,true);assert.equal(r.objects[0].locked,false);assert.equal(r.objects[0].material,'plastic');assert.equal(r.objects[0].infillPercent,35);assert.equal(r.objects[1].inverted,true);assert.equal(r.lines[1].width,.003);assert.equal(r.lines[0].text,source.lines[0].text);assert.equal(r.lines[0].editLocked,true);
});
test('fingerprints ignore names/runtime and respect baseline objects while detecting every authored edit',()=>{
 const source=createFieldPresetV9('lab'),base=clone(source.objects),initial=createFieldDocument(source),other={...clone(source),name:'Другое имя',sim:{time:120,running:true},robot:{speed:99}};
 for(const o of other.objects)Object.assign(o,{vx:7,vy:3,vz:1,rollX:.3,rollZ:.8,contact:{impulse:15},sleeping:false});
 assert.equal(fieldDocumentFingerprint(initial),fieldDocumentFingerprint(other));
 other.objects[0].x+=.2;assert.notEqual(fieldDocumentFingerprint(initial),fieldDocumentFingerprint(other));assert.equal(fieldDocumentFingerprint(initial),fieldDocumentFingerprint(createFieldDocument(other,{objects:base})));
 for(const mutate of [d=>d.objects[0].height+=.01,d=>d.objects[0].editLocked=true,d=>d.objects[0].locked=false,d=>d.lines[0].points[1][0]+=.01,d=>d.field.start.z-=.01,d=>d.view.sound=true]){const d=clone(initial);mutate(d);assert.notEqual(fieldDocumentFingerprint(d),fieldDocumentFingerprint(initial));}
 const legacy=clone(initial);legacy.field.stopAtFinish=true;assert.equal(fieldDocumentFingerprint(legacy),fieldDocumentFingerprint(initial),'obsolete finish braking is not an authored behavior');
});
test('imports reject incompatible formats, missing required fields and unknown objects rather than loading a fragment',()=>{
 const d=sample();for(const mutate of [v=>v.format='ASA-Robotics-Studio',v=>v.version=99,v=>delete v.objects,v=>delete v.field.start,v=>v.name='',v=>v.program={speed:100},v=>v.objects[0].variantId='unknown-robot',v=>v.objects[0].type='motor',v=>v.objects[0].unexpected=true]){const bad=clone(d);mutate(bad);error(()=>parseFieldDocument(bad));}
 error(()=>parseFieldDocument('{broken'),'json');error(()=>parseFieldDocument(JSON.stringify(d).replace('"version":1','"__proto__":{"polluted":true},"version":1')));assert.equal({}.polluted,undefined);
});
test('finite dimensions, poses and line bounds are strict with no NaN fallback or silent clipping',()=>{
 for(const mutate of [v=>v.field.width=Infinity,v=>v.field.depth=0,v=>v.field.width='2.4',v=>v.field.start.x=100,v=>v.objects[0].width=-.3,v=>v.objects[0].x=NaN,v=>v.objects[0].mass=-1,v=>v.objects[0].color='url(javascript:x)',v=>v.objects[0].material='unknown',v=>v.lines[0].points[0]=[30,30],v=>v.lines[0].points[1]=[0],v=>v.lines[0].width=0,v=>v.objects[0].quaternion=[0,0,0,0],v=>v.objects[0].physicsPosition=[NaN,0,0]]){const d=sample();mutate(d);error(()=>parseFieldDocument(d));}
 const d=createFieldDocument(createFieldPresetV9('empty'));d.field.shape='circle';d.field.diameter=1;error(()=>parseFieldDocument(d));
});
test('missing IDs receive stable values; duplicated IDs, oversized arrays and point budgets are rejected',()=>{
 const d=sample(),index=d.objects.findIndex(object=>!d.lines.some(mark=>mark.surface?.kind==='object'&&mark.surface.objectId===object.id));assert.ok(index>=0);delete d.objects[index].id;delete d.lines[0].id;const a=parseFieldDocument(d),b=parseFieldDocument(d);assert.equal(a.objects[index].id,'object-'+(index+1));assert.equal(a.lines[0].id,'mark-1');assert.deepEqual(a,b);
 const duplicate=sample();duplicate.objects[1].id=duplicate.objects[0].id;error(()=>parseFieldDocument(duplicate));
 const tooMany=sample();tooMany.objects=Array.from({length:101},(_,i)=>({...tooMany.objects[0],id:'object-'+i}));error(()=>parseFieldDocument(tooMany),'limit');
 const points=sample();points.lines=[{id:'line',points:Array.from({length:1501},()=>[0,0]),width:.02,color:'#252d3d'}];error(()=>parseFieldDocument(points),'limit');
 const total=sample();total.lines=Array.from({length:14},(_,i)=>({id:'line-'+i,points:Array.from({length:1500},()=>[0,0]),width:.02,color:'#252d3d'}));error(()=>parseFieldDocument(total),'limit');
 error(()=>parseFieldDocument(' '.repeat(2*1024*1024+1)),'limit');
});
test('library create/update/duplicate/delete persists independent deep copies in browser storage',()=>{
 const storage=memoryStorage(),lib=library(storage),d=sample(),saved=lib.save(d);assert.equal(saved.ok,true);assert.equal(saved.entry.id,'field-test-1');assert.equal(saved.entry.name,d.name);assert.equal(saved.entry.updatedAt,'2026-11-29T12:00:00.000Z');assert.equal(lib.list().entries.length,1);
 saved.entry.document.objects[0].x=99;assert.notEqual(lib.get(saved.entry.id).entry.document.objects[0].x,99);
 const renamed=clone(d);renamed.name='Урок 2';renamed.objects[0].x+=.05;assert.equal(lib.save(renamed,{id:saved.entry.id}).ok,true);assert.equal(lib.list().entries.length,1);assert.equal(lib.get(saved.entry.id).entry.name,'Урок 2');
 const copy=lib.duplicate(saved.entry.id);assert.equal(copy.ok,true);assert.notEqual(copy.entry.id,saved.entry.id);assert.equal(copy.entry.name,'Урок 2 · копия');assert.equal(lib.duplicate(saved.entry.id).entry.name,'Урок 2 · копия (2)');assert.equal(lib.list().entries.length,3);
 assert.equal(lib.remove(saved.entry.id).ok,true);assert.equal(lib.get(saved.entry.id).error.code,'not-found');assert.equal(library(storage).list().entries.length,2);
 const text=storage.raw();assert.equal(lib.save(d,{id:'missing'}).ok,false);assert.equal(storage.raw(),text);
});
test('quota, blocked storage, corrupt data, missing items and library limits are explicit non-destructive errors',()=>{
 const storage=memoryStorage(),lib=library(storage),saved=lib.save(sample());const before=storage.raw();storage.setItem=()=>{const e=new Error('quota');e.name='QuotaExceededError';throw e;};assert.equal(lib.save(sample()).error.code,'storage-full');assert.equal(lib.remove(saved.entry.id).error.code,'storage-full');assert.equal(storage.raw(),before);
 const blocked=library({getItem(){throw new Error('denied');},setItem(){throw new Error('denied');}});assert.equal(blocked.list().ok,false);assert.equal(blocked.save(sample()).ok,false);
 const corrupt=memoryStorage();corrupt.setItem(FIELD_LIBRARY_STORAGE_KEY,'{invalid');const bad=library(corrupt);assert.equal(bad.list().error.code,'storage-corrupt');assert.equal(bad.save(sample()).ok,false);assert.equal(corrupt.raw(),'{invalid');
 const one=library(memoryStorage(),{maxEntries:1}),entry=one.save(sample());assert.equal(one.save(sample()).error.code,'limit');assert.equal(one.duplicate(entry.entry.id).error.code,'limit');assert.equal(one.save(sample(),{id:entry.entry.id}).ok,true);
});
test('actual thumbnail reflects placement, rotation, text and all geometry; strings cannot create SVG markup',()=>{
 const d=createFieldDocument(createFieldPresetV9('empty'),{name:'<script>bad</script> & поле'});Object.assign(d.field,{width:5,depth:5,start:{x:0,z:.7,yaw:0}});delete d.field.gridAlignment;d.objects=[makeFieldObject('book-pocket','book',{x:.8,z:-.4,rotation:Math.PI/3}),makeFieldObject('tile-diagonal-inverse','tile',{x:-.4,z:.4})];d.lines=[{id:'text',text:'<img onload=x> & путь',x:0,z:0,fontSize:.1,color:'#4479cb',rotation:0},{id:'line',points:[[-2,-2],[2,2]],width:.02,color:'#252d3d'}];
 const svg=fieldDocumentPreviewSVG(d);assert.ok(svg.includes('viewBox="0 0 160 100"'));assert.ok(svg.includes('&lt;script&gt;bad&lt;/script&gt;'));assert.ok(svg.includes('&lt;img onload=x&gt;'));assert.equal(/<(script|image|img|foreignObject)\b/i.test(svg),false);assert.equal(/\sonload="/i.test(svg),false);assert.ok(svg.includes('rotate(-60 '));assert.ok(svg.includes('M-'));const moved=clone(d);moved.objects[0].x=-.8;assert.notEqual(fieldDocumentPreviewSVG(moved),svg);const textMoved=clone(d);textMoved.lines[0].text='Другой текст';assert.notEqual(fieldDocumentPreviewSVG(textMoved),svg);
 const long=createFieldDocument(createFieldPresetV9('empty'));long.field.width=12;long.field.depth=.6;long.field.start.z=0;const large=fieldDocumentPreviewSVG(long);assert.ok(large.includes('x="6"'));assert.ok(large.includes('width="148"'));assert.equal(/NaN|Infinity|undefined/.test(large),false);assert.ok(fieldDocumentFilename({name:'Урок / 2: поле'}).endsWith('.asa-field.json'));assert.equal(/[/:]/.test(fieldDocumentFilename({name:'Урок / 2: поле'})),false);
 measurements.defaultPreviewBytes=new TextEncoder().encode(fieldDocumentPreviewSVG(sample())).length;
});
test('actual thumbnails share the renderer material palette, including older dark cans and stale wood colours',()=>{
 const source=createFieldPresetV9('empty');source.objects=[makeFieldObject('ramp-30','wood',{x:-.4,z:0,color:'#b3c5e2'}),makeFieldObject('can-330-empty','old-can',{x:.2,z:0,color:'#000000'}),makeFieldObject('block-wood','rubber',{x:.4,z:.3,material:'rubber',color:'#c8a981'})];
 const svg=fieldDocumentPreviewSVG(createFieldDocument(source));for(const object of source.objects)assert.ok(svg.includes('fill="'+resolveFieldAppearance(object).color+'"'));assert.equal(svg.includes('fill="#000000"'),false);assert.equal(svg.includes('fill="#b3c5e2"'),false);
});
test('default course has four ordered checkpoints, supported hill ink, a stop stripe and reproducible variations',()=>{
 const fields=Array.from({length:20},(_,i)=>createFieldPresetV9('lab',{seed:i+1}));assert.equal(fields[0].program.pattern,'line');assert.equal(fields[0].program.avoid,false);assert.equal(fields[0].program.speed,30);assert.equal(fields[0].program.exampleId,'line-stop');assert.deepEqual(fields[0],createFieldPresetV9('lab',{seed:1}));assert.notDeepEqual(fields[0].field.start,fields[1].field.start);
 let minClearance=Infinity;
 for(const p of fields){const zones=p.objects.filter(o=>o.type==='zone');assert.equal(zones.filter(o=>o.zoneType==='start').length,1);assert.equal(zones.filter(o=>o.zoneType==='finish').length,1);assert.deepEqual(zones.filter(o=>o.zoneType==='checkpoint').map(o=>o.sequence),[1,2,3,4]);const start=zones.find(o=>o.zoneType==='start');assert.equal(start.x,p.field.start.x);assert.equal(start.z,p.field.start.z);assert.equal(p.field.stopAtFinish,false);assert.equal(p.lines.filter(mark=>mark.role==='stop-stripe').length,1);
  const supports=new Set(p.lines.filter(mark=>mark.surface?.kind==='object').map(mark=>mark.surface.objectId));assert.equal(supports.size,3);for(const id of supports)assert.ok(p.objects.some(o=>o.id===id&&o.locked&&['ramp','platform'].includes(o.type)),'route ink has an actual fixed terrain support');
  for(const line of p.lines.filter(mark=>mark.role!=='stop-stripe'))for(const point of line.points)for(const o of p.objects.filter(o=>o.type!=='zone'&&o.type!=='arch'&&!supports.has(o.id))){const hw=(o.width||o.radius*2)/2,hd=(o.depth||o.radius*2)/2,clearance=Math.hypot(Math.max(0,Math.abs(point[0]-o.x)-hw),Math.max(0,Math.abs(point[1]-o.z)-hd));minClearance=Math.min(minClearance,clearance);assert.ok(clearance>.12,`${o.id}: route has only ${clearance} m clearance`);}
  const arch=p.objects.find(o=>o.type==='arch');assert.ok(arch.height>=.24);assert.equal(arch.locked,true);
 }
 measurements.defaultRouteLengthM=fields[0].lines.filter(mark=>mark.role!=='stop-stripe').reduce((total,line)=>total+line.points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-line.points[i][0],p[1]-line.points[i][1]),0),0);measurements.minimumRouteToNonSupportSolidClearanceM=minClearance;
});
const sourceFiles=['src/field-library-v12.js','src/field-catalog-v9.js','src/lesson-fields-v22.js','src/field-palette-v12.js','src/course-lab-v21.js','src/manipulator-fields-v21.js','src/field-surfaces-v19.js','qa/fields-v12.test.mjs'];
const report={revision:12,passed:checks.length,failed:0,checks,measurements,sourceSha256:Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))};
mkdirSync('assets/validation',{recursive:true});writeFileSync('assets/validation/fields-v12.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
