/** A small, gesture-unlocked soundscape. No audio graph exists while sound is off. */
export function createFieldAudio({onUnavailable=()=>{}}={}){
 const number=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
 const hidden=()=>!!globalThis.document?.hidden;
 const voices=new Set();
 let context=null,master=null,motor=null,motorGain=null,lastId=0,lastTime=0,unavailable=false,enabled=false,disposed=false,lastDuty=null,lastOutput=null;
 const ignoreRejection=value=>value?.catch?.(()=>{});
 function report(message){if(!unavailable)onUnavailable(message);unavailable=true;}
 function target(param,value,seconds){param.cancelScheduledValues?.(context.currentTime);param.setTargetAtTime(value,context.currentTime,seconds);}
 function output(value){if(!master||value===lastOutput)return;target(master.gain,value,.018);lastOutput=value;}
 function trackVoice(source,nodes){
  // A burst of contacts stays bounded even after a delayed animation frame.
  if(voices.size>=24)voices.values().next().value.stop();
  let released=false;
  const voice={
   release(){if(released)return;released=true;voices.delete(voice);for(const node of [source,...nodes])node.disconnect();},
   stop(){if(released)return;try{source.stop(context?.currentTime||0);}catch{}voice.release();}
  };
  voices.add(voice);source.onended=voice.release;return voice;
 }
 function clearVoices(){for(const voice of [...voices])voice.stop();}
 function mute(){
  if(context&&motorGain&&lastDuty!==0){target(motorGain.gain,0,.02);lastDuty=0;}
  output(0);clearVoices();
 }
 function ensure(){
  if(disposed)return false;if(context)return true;
  const AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext;
  if(!AudioContext){report('Звук недоступен в этом браузере');return false;}
  let next=null,nextMaster=null,nextMotorGain=null,nextMotor=null;
  try{
   next=new AudioContext();nextMaster=next.createGain();nextMaster.gain.value=0;nextMaster.connect(next.destination);
   nextMotorGain=next.createGain();nextMotorGain.gain.value=0;nextMotorGain.connect(nextMaster);
   nextMotor=next.createOscillator();nextMotor.type='triangle';nextMotor.frequency.value=95;nextMotor.connect(nextMotorGain);nextMotor.start();
   context=next;master=nextMaster;motorGain=nextMotorGain;motor=nextMotor;lastOutput=0;lastDuty=0;return true;
  }catch{
   try{nextMotor?.stop();}catch{}
   for(const node of [nextMotor,nextMotorGain,nextMaster])try{node?.disconnect();}catch{}
   try{ignoreRejection(next?.close());}catch{}
   report('Браузер не разрешил включить звук');return false;
  }
 }
 function resume(){if(!context)return;try{ignoreRejection(context.resume());}catch{report('Браузер не разрешил включить звук');}}
 function setEnabled(value,sim){
  if(disposed)return;enabled=!!value;lastId=number(sim?.experienceEvents?.at(-1)?.id);lastTime=number(sim?.time);
  if(!enabled){mute();return;}
  if(ensure()){if(hidden())mute();else{output(.16);resume();}}
 }
 function unlock(){if(!disposed&&enabled&&ensure()&&!hidden()){output(.16);resume();}}
 function tone(frequency,start,duration,gain=.2){
  const osc=context.createOscillator(),vol=context.createGain();osc.type='sine';osc.frequency.value=frequency;
  vol.gain.setValueAtTime(0,start);vol.gain.linearRampToValueAtTime(gain,start+.015);vol.gain.exponentialRampToValueAtTime(.001,start+duration);
  osc.connect(vol);vol.connect(master);trackVoice(osc,[vol]);osc.start(start);osc.stop(start+duration+.03);
 }
 function contact(event){
  const duration=event.type==='slide'?.1:.055,buffer=context.createBuffer(1,Math.ceil(context.sampleRate*duration),context.sampleRate),data=buffer.getChannelData(0),strength=Math.max(.02,Math.min(1,number(event.strength,.15)));
  for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*(1-i/data.length);
  const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();source.buffer=buffer;
  filter.type='lowpass';filter.frequency.value=event.type==='slide'?650:1400;gain.gain.value=strength*(event.type==='slide'?.2:.6);
  source.connect(filter);filter.connect(gain);gain.connect(master);trackVoice(source,[filter,gain]);source.start();
 }
 function update(state){
  if(disposed)return;
  const sim=state.sim||{},events=sim.experienceEvents||[],time=number(sim.time),latest=number(events.at(-1)?.id);
  // Reset may replace the simulator at time zero before a clock tick occurs.
  // A cleared or restarted event queue is also a new epoch, not a duplicate.
  if(time<lastTime||(!events.length&&lastId>0)||(latest&&latest<lastId)){lastId=0;clearVoices();}
  lastTime=time;
  if(!enabled||!context||hidden()){mute();lastId=latest||lastId;return;}
  output(.16);
  const duty=sim.running?Math.min(1,(Math.abs(number(sim.left))+Math.abs(number(sim.right)))/2):0;
  if(duty!==lastDuty){target(motor.frequency,75+duty*115,.08);target(motorGain.gain,duty*.11,.05);lastDuty=duty;}
  for(const event of events){
   const id=number(event.id);if(id<=lastId)continue;lastId=id;if(context.state!=='running')continue;
   if(event.type==='finish'){const now=context.currentTime;tone(659.25,now,.16);tone(830.61,now+.12,.18);tone(987.77,now+.26,.3);}
   else if(event.type==='impact'||event.type==='slide')contact(event);
  }
 }
 function suspend(){if(!disposed)mute();}
 function dispose(){
  if(disposed)return;disposed=true;enabled=false;mute();
  try{motor?.stop();}catch{}
  for(const node of [motor,motorGain,master])try{node?.disconnect();}catch{}
  try{ignoreRejection(context?.close());}catch{}
  context=master=motor=motorGain=null;lastId=lastTime=0;
 }
 return {setEnabled,unlock,update,suspend,dispose};
}
