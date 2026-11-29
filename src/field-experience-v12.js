/** Small, bounded presentation data produced by the simulation. The route is
 * sampled from the robot's actual pose, never from a planned path. Sounds are
 * notifications only; their consumer must not influence the physics step. */
const runtime=new WeakMap();
const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const FIELD_EXPERIENCE_LIMITS=Object.freeze({points:1600,stops:96,events:32,throttleKeys:128});

function memory(state){
 let value=runtime.get(state);
 if(!value){value={clock:0,throttles:new Map(),lastEventAt:-Infinity,trailEnabled:state.view?.trail!==false,previous:null,lastSampleAt:0,moving:false,idle:0};runtime.set(state,value);}
 const sim=state.sim;
 if(!sim.trace)sim.trace={points:[],stops:[],version:0};
 if(!Array.isArray(sim.experienceEvents))sim.experienceEvents=[];
 return value;
}

export function resetFieldExperience(state){
 const previousVersion=finite(state.sim?.trace?.version);
 runtime.delete(state);
 state.sim.trace={points:[],stops:[],version:previousVersion+1};
 state.sim.experienceEvents=[];
 // Sequence numbers survive a reset, so a renderer/audio consumer that already
 // read event 20 can still recognize the first event of the next run.
 state.sim.experienceSequence=finite(state.sim.experienceSequence);
 const data=memory(state),sim=state.sim;
 data.previous=[finite(sim.x),finite(sim.y)+.002,finite(sim.z),finite(sim.time)];
}

export function emitFieldExperienceEvent(state,type,{strength=1,position,objectId=null,material=null,key,interval=.22}={}){
 if(!state?.sim)return null;
 const data=memory(state),sim=state.sim,throttleKey=key||`${type}:${objectId||'field'}`;
 const last=data.throttles.get(throttleKey)??-Infinity;
 if(type!=='finish'&&(data.clock-last<interval||data.clock-data.lastEventAt<.045))return null;
 const event={id:sim.experienceSequence=finite(sim.experienceSequence)+1,type,time:finite(sim.time),strength:clamp(finite(strength,1),0,1),
  position:Array.isArray(position)?position.slice(0,3).map(v=>finite(v)):[finite(sim.x),finite(sim.y),finite(sim.z)],objectId,material};
 sim.experienceEvents.push(event);
 if(sim.experienceEvents.length>FIELD_EXPERIENCE_LIMITS.events)sim.experienceEvents.splice(0,sim.experienceEvents.length-FIELD_EXPERIENCE_LIMITS.events);
 data.throttles.delete(throttleKey);data.throttles.set(throttleKey,data.clock);data.lastEventAt=data.clock;
 while(data.throttles.size>FIELD_EXPERIENCE_LIMITS.throttleKeys)data.throttles.delete(data.throttles.keys().next().value);
 return event;
}

function appendTracePoint(trace,point){
 const last=trace.points.at(-1);
 if(last&&Math.hypot(point[0]-last[0],point[1]-last[1],point[2]-last[2])<1e-6)return;
 trace.points.push(point);
 if(trace.points.length>FIELD_EXPERIENCE_LIMITS.points)trace.points.splice(0,trace.points.length-FIELD_EXPERIENCE_LIMITS.points);
 trace.version++;
}

/** Called once per fixed physics step, including a paused editor. A disabled
 * trail does no sampling. Enabling it again starts a new continuous recording
 * instead of drawing a fictitious straight line across the disabled interval. */
export function stepFieldExperience(state,dt,{running=state.sim?.running===true}={}){
 if(!state?.sim)return;
 const data=memory(state),sim=state.sim,trace=sim.trace;
 data.clock+=clamp(finite(dt),0,.25);
 if(state.view?.trail===false){data.trailEnabled=false;data.previous=null;data.moving=false;data.idle=0;return;}
 if(!data.trailEnabled){trace.points=[];trace.stops=[];trace.version++;data.trailEnabled=true;}
 const point=[finite(sim.x),finite(sim.y)+.002,finite(sim.z),finite(sim.time)];
 if(!data.previous){data.previous=point;return;}
 const travel=Math.hypot(point[0]-data.previous[0],point[1]-data.previous[1],point[2]-data.previous[2]);
 if(running&&travel>1e-6){
  if(!data.moving)appendTracePoint(trace,data.previous.slice());
  const last=trace.points.at(-1),distance=last?Math.hypot(point[0]-last[0],point[1]-last[1],point[2]-last[2]):Infinity;
  if(distance>=.008||(distance>=.001&&data.clock-data.lastSampleAt>=.12)){appendTracePoint(trace,point);data.lastSampleAt=data.clock;}
  data.moving=true;data.idle=0;
 }else if(data.moving){
  if(data.idle===0)appendTracePoint(trace,data.previous.slice());
  data.idle+=clamp(finite(dt),0,.25);
  if(data.idle>=.25){
   const stop=(trace.points.at(-1)||data.previous).slice();stop[3]=finite(sim.time);
   const last=trace.stops.at(-1);
   if(!last||Math.hypot(last[0]-stop[0],last[2]-stop[2])>.008){trace.stops.push(stop);if(trace.stops.length>FIELD_EXPERIENCE_LIMITS.stops)trace.stops.shift();trace.version++;}
   data.moving=false;data.idle=0;
  }
 }
 data.previous=point;
}
