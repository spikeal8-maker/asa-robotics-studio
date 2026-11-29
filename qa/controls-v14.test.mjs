import {MAIN_DEPENDENCIES_V17} from './main-dependencies-v17.mjs';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {normalizeProgramV14,templateProgramV14,createProgramBlockV14,stepProgramV14} from '../src/program-runtime-v14.js';
import {applyCourseWidth} from '../src/field-controls-v14.js';
import {createFieldPresetV9} from '../src/field-catalog-v9.js';
import {createFieldDocument,parseFieldDocument,fieldDocumentFingerprint,createFieldLibrary} from '../src/field-library-v12.js';
import {createFieldWorkspaceManager} from '../src/field-manager-ui-v12.js';
const source=readFileSync('src/main.js','utf8'),checks=[],failures=[];
function check(name,fn){test(name,async()=>{try{await fn();checks.push(name);}catch(error){failures.push({name,message:error.message});throw error;}});}
function actualFunction(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0);let end=source.indexOf('\n',start);while(end>=0){const body=source.slice(start,end);try{new vm.Script('('+body+')');return body;}catch(error){if(!(error instanceof SyntaxError))throw error;}end=source.indexOf('\n',end+1);}throw Error(name);}
const clone=x=>structuredClone(x);
check('whole-route width changes preserve geometry, start bars, pin marks and original data',()=>{
 const p=createFieldPresetV9('s-line'),before=clone(p.lines);p.lines.push({id:'pin',role:'pin-marker',width:.003,points:[{x:0,z:0},{x:.1,z:0}]},{id:'annotation',text:'Старт',fontSize:.1});const original=clone(p.lines),changed=applyCourseWidth(p.lines,25);
 assert.deepEqual(p.lines,original);for(let i=0;i<changed.length;i++){const old=original[i],item=changed[i];assert.deepEqual(item.points,old.points);if(old.text!==undefined||['pin-marker','ring-boundary','start-bar','finish-bar'].includes(old.role))assert.deepEqual(item,old);else assert.equal(item.width,.025);}
 assert.equal(before[0].width,.05);assert.equal(applyCourseWidth(p.lines,500)[0].width,.08);assert.equal(applyCourseWidth(p.lines,1)[0].width,.005);
});
check('actual whole-route width handler pauses, records undo and survives field export',()=>{
 const preset=createFieldPresetV9('s-line'),state={...preset,view:{},sim:{running:true}},history=[],calls=[];
 const context={...MAIN_DEPENDENCIES_V17,state,applyCourseWidth,clamp:(n,min,max)=>Math.max(min,Math.min(max,Number(n)||0)),protectedFieldResize:()=>false,checkpoint:()=>history.push(clone(state.lines)),pause:()=>state.sim.running=false,invalidateSimulation:()=>calls.push('invalidate'),refreshViews:()=>{},renderInspector:()=>{},markDirty:()=>calls.push('dirty'),mainView:null};
 vm.runInNewContext(actualFunction('changeFieldSetting')+';changeFieldSetting("courseLineWidth",25);',context);
 assert.equal(state.sim.running,false);assert.equal(history.length,1);assert.equal(history[0][0].width,.05);assert.equal(state.lines[0].width,.025);assert.equal(state.field.lineWidth,.025);assert.deepEqual(calls,['invalidate','dirty']);const reopened=parseFieldDocument(JSON.stringify(createFieldDocument(state)));assert.equal(reopened.lines[0].width,.025);
});
check('actual command integration does not overwrite manual servo position after pause or stop',()=>{
 const workspace=templateProgramV14('straight','simple'),servo=createProgramBlockV14('robot_servo');servo.inputs.ANGLE={type:'asa_number',fields:{VALUE:110}};workspace.loop.unshift(servo);
 const state={program:normalizeProgramV14({workspace,control:'simple'}),robot:{parts:{servo:'servo-sg90'},servoAngle:0},circuit:{powered:true},sim:{running:true,time:0}};
 const context={...MAIN_DEPENDENCIES_V17,state,stepProgramV14,manual:{forward:0,turn:0},clamp:(n,min,max)=>Math.max(min,Math.min(max,Number(n)||0)),stop:()=>state.sim.running=false,toast(){}};
 vm.runInNewContext(actualFunction('programDriveStep')+';programDriveStep(.02);',context);assert.equal(state.robot.servoAngle,110);
 state.sim.running=false;state.robot.servoAngle=70;context.programDriveStep(.02);assert.equal(state.robot.servoAngle,70);state.robot.servoAngle=0;context.programDriveStep(.1);assert.equal(state.robot.servoAngle,0);
});
// Only the DOM/event boundary is substituted: the imported manager, schema,
// filename generator, save library and JSON parser execute unchanged.
function managerFixture(){
 const originals=new Map(['document','localStorage','requestAnimationFrame'].map(k=>[k,{has:Object.hasOwn(globalThis,k),value:globalThis[k]}]));
 const entries=new Map(),downloads=[],notices=[];let overlay=null;
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)};
 const document={activeElement:null,addEventListener(){},removeEventListener(){},getElementById:()=>null,createElement(){const e={className:'',innerHTML:'',isConnected:true,events:{},addEventListener(k,fn){this.events[k]=fn;},remove(){if(overlay===this)overlay=null;},querySelector:()=>null,querySelectorAll:()=>[]};return e;},body:{appendChild(e){overlay=e;}}};
 Object.assign(globalThis,{document,localStorage:storage,requestAnimationFrame:fn=>{fn();return 1;}});
 const state={...createFieldPresetV9('short-track'),view:{trail:true},robot:{private:'robot unchanged'},program:{private:'program unchanged'},circuit:{powered:true},sim:{running:false}},authored=clone(state.objects);
 const library=createFieldLibrary(storage),saved=library.save(createFieldDocument(createFieldPresetV9('maze-3'),{name:'Лабиринт для класса'}));assert.equal(saved.ok,true);
 const manager=createFieldWorkspaceManager({getState:()=>state,getAuthoringObjects:()=>authored,download:(blob,name)=>downloads.push({blob,name}),notify:s=>notices.push(s),onChanged(){}});manager.initialize();
 return {state,authored,manager,downloads,saved:saved.entry,entries,notices,get overlay(){return overlay;},action(name,id){const target={dataset:{fmAction:name,fmEntry:id},closest(s){if(s==='[data-fm-action]')return this;return null;}};overlay.events.click({target});},dispose(){manager.dispose();for(const[k,v]of originals)if(v.has)globalThis[k]=v.value;else delete globalThis[k];}};
}
check('download current field produces portable JSON of authored positions without robot or program',async()=>{
 const h=managerFixture();try{h.state.sim.running=true;h.state.objects[0].x+=.19;const authorFingerprint=fieldDocumentFingerprint(createFieldDocument({...h.state,objects:h.authored})),before=clone(h.state);assert.equal(h.manager.exportCurrent(),true);assert.equal(h.downloads.length,1);const file=h.downloads[0],doc=parseFieldDocument(await file.blob.text());assert.match(file.name,/\.asa-field\.json$/);assert.equal(fieldDocumentFingerprint(doc),authorFingerprint);assert.equal('robot'in doc,false);assert.equal('program'in doc,false);assert.equal('circuit'in doc,false);assert.deepEqual(h.state,before);}finally{h.dispose();}
});
check('download a saved gallery card exports that field without loading or altering the current field',async()=>{
 const h=managerFixture();try{const before=clone(h.state),stored=Array.from(h.entries),summary=clone(h.manager.getSummary());h.manager.openGallery('saved');assert.match(h.overlay.innerHTML,/data-fm-action="export-saved"/);h.action('export-saved',h.saved.id);assert.equal(h.downloads.length,1);const doc=parseFieldDocument(await h.downloads[0].blob.text());assert.equal(doc.name,'Лабиринт для класса');assert.equal(doc.field.preset,'maze-3');assert.equal(fieldDocumentFingerprint(doc),fieldDocumentFingerprint(h.saved.document));assert.deepEqual(h.state,before);assert.deepEqual(Array.from(h.entries),stored);assert.deepEqual(h.manager.getSummary(),summary);}finally{h.dispose();}
});
check('current and saved-field gallery exports are distinct and share the portable file format',async()=>{
 const h=managerFixture();try{h.manager.openGallery('saved');h.action('export-current');h.action('export-saved',h.saved.id);const docs=await Promise.all(h.downloads.map(async f=>parseFieldDocument(await f.blob.text())));assert.equal(docs.length,2);assert.equal(docs[0].field.preset,'short-track');assert.equal(docs[1].field.preset,'maze-3');assert.notEqual(fieldDocumentFingerprint(docs[0]),fieldDocumentFingerprint(docs[1]));}finally{h.dispose();}
});
check('round checkpoints remain round after a saved-field exchange',()=>{
 const p=createFieldPresetV9('short-track'),doc=parseFieldDocument(JSON.stringify(createFieldDocument(p)));const zones=doc.objects.filter(o=>o.type==='zone');assert.equal(zones.filter(o=>o.zoneType==='checkpoint').length,8);for(const zone of zones)assert.equal(zone.width,zone.depth);
});
after(()=>{const paths=['src/main.js','src/field-controls-v14.js','src/field-ui-v9.js','src/field-v14.css','src/field-library-v12.js','src/field-manager-ui-v12.js','qa/controls-v14.test.mjs'];const report={revision:14,suite:'controls',passed:checks.length,failed:failures.length,checks,failures,sourceSha256:Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))};writeFileSync('assets/validation/controls-v14.json',JSON.stringify(report,null,2)+'\n');});
