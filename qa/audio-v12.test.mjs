import nodeTest,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createFieldAudio} from '../src/field-audio-v12.js';

const checks=[],near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
function test(name,fn){return nodeTest(name,async context=>{try{await fn(context);checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:error.message});throw error;}});}
after(()=>{
 const sources=['src/field-audio-v12.js','qa/audio-v12.test.mjs'],report={revision:12,passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,physicalDeviceTest:false,audibleListeningTest:false,sourceSha256:Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]))};
 mkdirSync(new URL('../assets/validation/',import.meta.url),{recursive:true});writeFileSync(new URL('../assets/validation/audio-v12.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
});

/** Mock actual graph operations, scheduling and ended callbacks, rather than
 * inspecting source strings or replacing the sound module's internal methods. */
function installAudio({failAt=null,blocked=false}={}){
 const previous=Object.fromEntries(['document','AudioContext','webkitAudioContext'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),contexts=[];
 class Param{
  constructor(){this.value=0;this.calls=[];this.target=null;}
  call(method,value,time,constant){assert.ok(Number.isFinite(value)&&Number.isFinite(time),'audio automation is finite');this.target=value;this.calls.push({method,value,time,constant});}
  setValueAtTime(v,t){this.call('value',v,t);}
  setTargetAtTime(v,t,c){assert.ok(c>0);this.call('target',v,t,c);}
  linearRampToValueAtTime(v,t){this.call('linear',v,t);}
  exponentialRampToValueAtTime(v,t){assert.ok(v>0);this.call('exponential',v,t);}
  cancelScheduledValues(time){assert.ok(Number.isFinite(time));this.calls.push({method:'cancel',time});}
 }
 class Node{
  constructor(context,kind){this.context=context;this.kind=kind;this.connections=[];this.disconnects=0;this.starts=[];this.stops=[];this.ended=false;this.gain=new Param();this.frequency=new Param();context.nodes.push(this);}
  connect(node){this.connections.push(node);return node;}
  disconnect(){this.disconnects++;this.connections=[];}
  start(time=this.context.currentTime){if(this.starts.length)throw Error('start twice');this.starts.push(time);}
  stop(time=this.context.currentTime){if(!this.starts.length)throw Error('stop before start');this.stops.push(time);if(time<=this.context.currentTime)this.finish();}
  finish(){if(this.ended)return;this.ended=true;this.onended?.();}
 }
 class Context{
  constructor(){this.nodes=[];this.buffers=[];this.sampleRate=8000;this.currentTime=10;this.destination={kind:'destination'};this.state='suspended';this.resumeCalls=0;this.closeCalls=0;this.failAt=contexts.length===0?failAt:null;this.blocked=blocked;contexts.push(this);}
  createGain(){return new Node(this,'gain');}
  createOscillator(){if(this.failAt==='oscillator')throw Error('audio graph failure');return new Node(this,'oscillator');}
  createBiquadFilter(){return new Node(this,'filter');}
  createBufferSource(){return new Node(this,'bufferSource');}
  createBuffer(channels,length,sampleRate){assert.equal(channels,1);const data=new Float32Array(length),buffer={length,sampleRate,getChannelData:index=>{assert.equal(index,0);return data;}};this.buffers.push(buffer);return buffer;}
  resume(){this.resumeCalls++;if(!this.blocked)this.state='running';return Promise.resolve();}
  close(){this.closeCalls++;this.state='closed';return Promise.resolve();}
 }
 globalThis.document={hidden:false};globalThis.AudioContext=Context;delete globalThis.webkitAudioContext;
 return {contexts,restore(){for(const [key,descriptor] of Object.entries(previous)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}},nodes(kind){return contexts.flatMap(c=>c.nodes).filter(n=>n.kind===kind);}};
}
function fixture(options={}){
 const mock=installAudio(options),warnings=[],audio=createFieldAudio({onUnavailable:text=>warnings.push(text)}),state={sim:{time:0,running:false,left:0,right:0,experienceEvents:[]}};
 return {...mock,audio,state,warnings,finish(){audio.dispose();mock.restore();}};
}
const event=(id,type,time=0)=>({id,type,time,strength:.5,position:[0,0,0]});
const lastTarget=param=>param.calls.filter(call=>call.method==='target').at(-1)?.value??param.value;

test('sound off allocates no AudioContext, oscillator, buffer or gain despite a running robot and events',()=>{
 const f=fixture();try{
  f.state.sim={time:1,running:true,left:1,right:1,experienceEvents:[event(1,'finish',1)]};
  f.audio.update(f.state);f.audio.unlock();f.audio.setEnabled(false,f.state.sim);f.audio.suspend();f.audio.update(f.state);
  assert.equal(f.contexts.length,0);assert.deepEqual(f.warnings,[]);
 }finally{f.finish();}
});

test('gesture enabling creates one graph and actual wheel duty controls motor frequency and loudness',()=>{
 const f=fixture();try{
  f.audio.setEnabled(true,f.state.sim);f.audio.unlock();assert.equal(f.contexts.length,1);
  const ctx=f.contexts[0],motor=f.nodes('oscillator')[0],master=ctx.nodes[0],gain=ctx.nodes[1];
  assert.equal(motor.type,'triangle');assert.equal(motor.starts.length,1);assert.ok(ctx.resumeCalls>=1);assert.deepEqual(master.connections,[ctx.destination]);
  f.state.sim.running=true;f.state.sim.left=.8;f.state.sim.right=-.2;f.audio.update(f.state);
  near(lastTarget(motor.frequency),132.5);near(lastTarget(gain.gain),.055);near(lastTarget(master.gain),.16);
  const calls=gain.gain.calls.length;f.audio.update(f.state);assert.equal(gain.gain.calls.length,calls,'constant duty does not append automation every frame');
  f.state.sim.running=false;f.audio.update(f.state);near(lastTarget(gain.gain),0);
 }finally{f.finish();}
});

test('new impact, sliding and finish events create distinct sounds once; bounded queues and repeated frames do not replay them',()=>{
 const f=fixture();try{
  f.audio.setEnabled(true,f.state.sim);f.state.sim.experienceEvents=[event(1,'finish'),event(2,'impact'),event(3,'slide')];f.audio.update(f.state);
  const tones=f.nodes('oscillator').slice(1);assert.deepEqual(tones.map(n=>n.frequency.value),[659.25,830.61,987.77]);
  assert.equal(f.nodes('bufferSource').length,2);assert.deepEqual(f.contexts[0].buffers.map(b=>b.length),[440,800]);
  near(tones[0].starts[0],10);near(tones[1].starts[0],10.12);near(tones[2].starts[0],10.26);
  f.audio.update(f.state);f.state.sim.experienceEvents=f.state.sim.experienceEvents.slice(1);f.audio.update(f.state);
  assert.equal(f.nodes('oscillator').length,4);assert.equal(f.nodes('bufferSource').length,2);
  const source=f.nodes('bufferSource')[0],filter=source.connections[0],gain=filter.connections[0];source.finish();assert.equal(source.disconnects,1);assert.equal(filter.disconnects,1);assert.equal(gain.disconnects,1);
 }finally{f.finish();}
});

test('switching sound off mutes master and cancels already scheduled finish notes and contacts',()=>{
 const f=fixture();try{
  f.audio.setEnabled(true,f.state.sim);Object.assign(f.state.sim,{running:true,left:1,right:1,experienceEvents:[event(1,'finish'),event(2,'impact')]});f.audio.update(f.state);
  const ctx=f.contexts[0],voices=ctx.nodes.filter(n=>['oscillator','bufferSource'].includes(n.kind)).slice(1);f.audio.setEnabled(false,f.state.sim);
  near(lastTarget(ctx.nodes[0].gain),0);near(lastTarget(ctx.nodes[1].gain),0);assert.ok(voices.every(n=>n.ended&&n.disconnects===1),'future finish notes are stopped, not only the motor');
  f.state.sim.experienceEvents.push(event(3,'slide'));f.audio.update(f.state);const count=ctx.nodes.length;f.audio.setEnabled(true,f.state.sim);f.audio.update(f.state);assert.equal(ctx.nodes.length,count,'enabling does not replay muted events');
 }finally{f.finish();}
});

test('hidden pages and explicit suspend silence every voice and consume background events without a burst on return',()=>{
 const f=fixture();try{
  f.audio.setEnabled(true,f.state.sim);Object.assign(f.state.sim,{running:true,left:.5,right:.5,experienceEvents:[event(1,'finish')]});f.audio.update(f.state);
  globalThis.document.hidden=true;f.audio.suspend();const ctx=f.contexts[0];near(lastTarget(ctx.nodes[0].gain),0);assert.ok(f.nodes('oscillator').slice(1).every(n=>n.ended));
  f.state.sim.experienceEvents.push(event(2,'impact'));f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,0);
  globalThis.document.hidden=false;f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,0);near(lastTarget(ctx.nodes[0].gain),.16);
  f.state.sim.experienceEvents.push(event(3,'impact'));f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,1);
 }finally{f.finish();}
});

test('reset rewinds time and event ids, stops old voices, and permits fresh events even at the same zero time',()=>{
 const f=fixture();try{
  f.audio.setEnabled(true,f.state.sim);Object.assign(f.state.sim,{time:10,experienceEvents:[event(8,'finish',10)]});f.audio.update(f.state);const old=f.nodes('oscillator').slice(1);
  Object.assign(f.state.sim,{time:0,experienceEvents:[]});f.audio.update(f.state);assert.ok(old.every(n=>n.ended));
  f.state.sim.experienceEvents=[event(1,'impact')];f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,1);
  f.state.sim.experienceEvents=[event(9,'slide')];f.audio.update(f.state);f.state.sim.experienceEvents=[event(1,'impact')];f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,3,'a restarted queue is detected without requiring time to decrease');
  f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,3);
 }finally{f.finish();}
});

test('dispose disconnects all active nodes, closes once, is idempotent and never recreates audio',()=>{
 const f=fixture();try{
  f.audio.setEnabled(true,f.state.sim);f.state.sim.experienceEvents=[event(1,'finish'),event(2,'slide')];f.audio.update(f.state);const ctx=f.contexts[0];
  f.audio.dispose();f.audio.dispose();assert.equal(ctx.closeCalls,1);assert.ok(ctx.nodes.every(node=>node.disconnects===1));assert.ok(f.nodes('oscillator').every(node=>node.ended));
  f.audio.setEnabled(true,f.state.sim);f.audio.unlock();f.audio.update(f.state);f.audio.suspend();assert.equal(f.contexts.length,1);
 }finally{f.finish();}
});

test('partial audio graph failures close and disconnect the incomplete context; a later user attempt can recover',()=>{
 const f=fixture({failAt:'oscillator'});try{
  f.audio.setEnabled(true,f.state.sim);assert.equal(f.contexts.length,1);assert.equal(f.contexts[0].closeCalls,1);assert.ok(f.contexts[0].nodes.every(n=>n.disconnects===1));assert.equal(f.warnings.length,1);
  assert.doesNotThrow(()=>f.audio.update(f.state));f.audio.setEnabled(true,f.state.sim);assert.equal(f.contexts.length,2);assert.equal(f.contexts[1].state,'running');
  f.state.sim.experienceEvents=[event(1,'impact')];f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,1);
 }finally{f.finish();}
});

test('blocked autoplay consumes silent events, and a later unlock plays only subsequent contacts',()=>{
 const f=fixture({blocked:true});try{
  f.audio.setEnabled(true,f.state.sim);f.state.sim.experienceEvents=[event(1,'finish')];f.audio.update(f.state);assert.equal(f.nodes('oscillator').length,1);
  f.contexts[0].blocked=false;f.audio.unlock();f.audio.update(f.state);assert.equal(f.nodes('oscillator').length,1);
  f.state.sim.experienceEvents.push(event(2,'impact'));f.audio.update(f.state);assert.equal(f.nodes('bufferSource').length,1);
 }finally{f.finish();}
});

test('unsupported WebAudio reports once, invalid telemetry stays finite, and contact bursts have bounded active voices',()=>{
 const f=fixture();try{
  const Context=globalThis.AudioContext;delete globalThis.AudioContext;f.audio.setEnabled(true,f.state.sim);f.audio.unlock();assert.equal(f.warnings.length,1);assert.equal(f.contexts.length,0);
  globalThis.AudioContext=Context;f.audio.unlock();Object.assign(f.state.sim,{running:true,left:NaN,right:Infinity,experienceEvents:Array.from({length:50},(_,i)=>({...event(i+1,'impact'),strength:NaN}))});
  assert.doesNotThrow(()=>f.audio.update(f.state));assert.equal(f.nodes('bufferSource').filter(n=>!n.ended).length,24);assert.ok(f.nodes('bufferSource').filter(n=>n.ended).every(n=>n.disconnects===1));
  near(lastTarget(f.contexts[0].nodes[1].gain),0);
 }finally{f.finish();}
});
