import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeProgramV14,stepProgramV14,sendBlockSerialV29,clearBlockSerialV29,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {sendSourceSerialV29,clearSourceSerialV29,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';

const control='simple';
for(const mode of ['blocks','python','cpp']){
  test(control+' '+mode+' receives UTF-8 bytes once, handles empty reads and bounds the queue',()=>{
   const expr=type=>({type}), echo=type=>({type:'asa_serial_print',inputs:{TEXT:expr(type)}});
   const workspace={version:1,setup:[],loop:[echo('asa_serial_available'),echo('asa_serial_read'),{type:'asa_wait',fields:{UNIT:'SECONDS'},inputs:{TIME:{type:'asa_number',fields:{VALUE:0.02}}}}]};
   const robot={parts:{}},program=normalizeProgramV14({mode,control,workspace});
   const state={robot,program,circuit:{},sim:{time:0,running:true}};
   const blocks=mode==='blocks',step=blocks?stepProgramV14:stepSourceProgramV17,send=blocks?sendBlockSerialV29:sendSourceSerialV29;
   if(!blocks)program.codeDrafts[programCodeKeyV17(program,robot)]={text:generateProgramCodeV14(program,robot,mode),generatedFrom:''};
   const tick=()=>{state.sim.time+=.01;assert.equal(step(state,.01).error,null);};
   assert.equal(send(state,'x'),false);
   for(let i=0;i<15;i++)tick();
   assert.ok(state.sim.programRuntime.serial.includes('-1'));
   (blocks?clearBlockSerialV29:clearSourceSerialV29)(state);
   assert.equal(send(state,'я'),true);
   assert.equal(send(state,'x'.repeat(255)),false);
   for(let i=0;i<12;i++)tick();
   assert.deepEqual(state.sim.programRuntime.serial.slice(0,4),['2','209','1','143']);
  });
}

test('closing the editor while a clipboard write resolves or rejects is safe',async()=>{
 const {JSDOM}=await import('jsdom');
 const {createProgramV14}=await import('../src/program-editor-v14.js');
 for(const rejected of [false,true]){
  const dom=new JSDOM('<main></main>'),host=dom.window.document.querySelector('main');
  const state={robot:{parts:{}},program:normalizeProgramV14({mode:'blocks'}),sim:{}};
  const editor=createProgramV14(host,{state,mountScratch:false});
  let finish;
  const previous=Object.getOwnPropertyDescriptor(navigator,'clipboard');
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>new Promise((resolve,reject)=>{finish=rejected?()=>reject(Error('Clipboard denied')):resolve;})}});
  try{host.querySelector('[data-action="serial-copy"]').click();assert.ok(finish);editor.dispose();finish();await new Promise(resolve=>setImmediate(resolve));}
  finally{if(previous)Object.defineProperty(navigator,'clipboard',previous);else delete navigator.clipboard;dom.window.close();}
 }
});

for(const mode of ['python','cpp']){
 test('help example executes in '+control+' '+mode,async()=>{
  const {serialEchoExampleV29}=await import('../src/program-code-reference-v17.js');
  const robot={parts:{}},program=normalizeProgramV14({mode,control}),state={robot,program,circuit:{},sim:{time:0,running:true}};
  program.codeDrafts[programCodeKeyV17(program,robot)]={text:serialEchoExampleV29(mode),generatedFrom:''};
  const tick=()=>{state.sim.time+=.01;assert.equal(stepSourceProgramV17(state,.01).error,null);};
  tick();assert.equal(sendSourceSerialV29(state,'A\n'),true);
  for(let n=0;n<15;n++)tick();
  assert.deepEqual(state.sim.programRuntime.serial,['42','65','10']);
 });
}

test('only the simplified editor offers input and changes to the serial log',async()=>{
 const {JSDOM}=await import('jsdom');
 const {createProgramV14}=await import('../src/program-editor-v14.js');
 const dom=new JSDOM('<main></main>'),host=dom.window.document.querySelector('main');
 const state={robot:{parts:{}},program:normalizeProgramV14({mode:'blocks',control:'simple'}),sim:{}};
 const editor=createProgramV14(host,{state,mountScratch:false});
 const selectors=['.ps-serial-input','[data-serial-feedback]','[data-action="serial-clear"]','[data-action="serial-copy"]'];
 try{
  for(const selection of ['simple','arduino','simple']){
   state.program=normalizeProgramV14({...state.program,control:selection});
   editor.setState(state);
   for(const selector of selectors)assert.equal(host.querySelector(selector).hidden,selection!=='simple',selector);
   assert.equal(host.querySelector('[data-action="serial-close"]').hidden,false);
  }
 }finally{editor.dispose();dom.window.close();}
});
