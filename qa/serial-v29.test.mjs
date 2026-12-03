import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeProgramV14,stepProgramV14,sendBlockSerialV29,clearBlockSerialV29,generateProgramCodeV14} from '../src/program-runtime-v14.js';
import {sendSourceSerialV29,clearSourceSerialV29,stepSourceProgramV17} from '../src/program-source-runtime-v17.js';
import {programCodeKeyV17} from '../src/program-ui-state-v17.js';

for(const control of ['simple','arduino']){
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
}
