/** Deterministic educational DC drive. This is a bounded mechanical response,
 * not a measured specimen, electrical solver, battery discharge or heat model.
 * A PWM percentage is a requested duty, not a closed-loop ground speed. */
const finite=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const TAU=Math.PI*2;

export function normalizeDriveModelV17(raw={}){
 return {mode:raw?.mode==='ideal'?'ideal':'realistic',mismatchPercent:clamp(finite(raw?.mismatchPercent,2.4),0,12),responseMs:clamp(finite(raw?.responseMs,85),20,300),deadzonePercent:clamp(finite(raw?.deadzonePercent,7),0,20),voltage:raw?.voltage==null?null:clamp(finite(raw.voltage,6),3,12)};
}

export function resetDriveModelV17(sim){delete sim._motorDynamics;delete sim.motorTelemetry;}

/** The catalogue RPM is a no-load reference at the component's rated voltage.
 * Load subtracts a fraction of stall torque from the linear torque-speed curve.
 * Values below are explicitly teaching estimates; tune them against a specimen.
 * No random value depends on frame rate or wall clock. */
export function stepDriveModelV17(robot,sim,dims,left,right,dt,{powered=true,externalLoad=0}={}){
 const options=normalizeDriveModelV17(robot.driveModel);
 const inputs=[clamp(finite(left,0),-1,1),clamp(finite(right,0),-1,1)];
 const radii=[dims.radiusL,dims.radiusR],rpms=[dims.rpmL,dims.rpmR];
 const voltage=options.voltage??Math.max(0,finite(robot.batteryVoltage,7.4));
 const specs=[robot.specs?.motorLeft,robot.specs?.motorRight];
 const driverDrop=robot.parts?.driver==='driver-l298n'?1.6:robot.parts?.driver?.includes('tb6612')?.25:0;
 const mass=clamp(finite(robot.mass,.5),.05,5),slope=finite(sim.pitch,0);
 if(options.mode==='ideal'){
  const speeds=inputs.map((command,i)=>command*Math.min(1.4,radii[i]*TAU*rpms[i]/60*.55));
  sim._motorDynamics={mode:'ideal',speeds:[...speeds]};
  sim.motorTelemetry={powered:powered!==false,mode:options.mode,commandLeft:inputs[0],commandRight:inputs[1],wheelSpeedLeft:speeds[0],wheelSpeedRight:speeds[1],voltage,loadRatioLeft:0,loadRatioRight:0};
  return {left:speeds[0],right:speeds[1]};
 }
 if(sim._motorDynamics?.mode!=='realistic')sim._motorDynamics={mode:'realistic',speeds:[0,0]};
 const dynamics=sim._motorDynamics,loads=[],targets=[];
 const speeds=inputs.map((command,i)=>{
  const nominal=clamp(finite(specs[i]?.nominalVoltage,6),3,12);
  const supply=powered?clamp((voltage-driverDrop)/nominal,0,1.6):0;
  const gain=1+(i===0?1:-1)*options.mismatchPercent/200;
  const freeSpeed=Math.min(2,radii[i]*TAU*rpms[i]/60)*gain;
  const previous=finite(dynamics.speeds[i],0),direction=Math.sign(command)||Math.sign(previous);
  const micro=specs[i]?.motorType==='n20'||robot.parts?.[i===0?'motorLeft':'motorRight']==='motor-n20';
  const stallTorque=finite(specs[i]?.stallTorque,micro?.035:.1);
  const rollingForce=mass*9.81*.025/2;
  const slopeForce=mass*9.81*Math.sin(slope)*direction/2;
  const appliedForce=Math.max(0,finite(externalLoad,0))/2;
  const load=clamp((rollingForce+slopeForce+appliedForce)*radii[i]/stallTorque,-.3,1.5);
  const duty=Math.abs(command),dead=options.deadzonePercent/100;
  // PWM overcomes static friction before motion; removing command actively
  // brakes. On reversal it decelerates through zero before turning backwards.
  const effective=duty<=dead?0:(duty-dead)/(1-dead);
  const target=powered&&effective>0?Math.sign(command)*freeSpeed*Math.max(0,effective*supply-load):0;
  const braking=target===0||target*previous<0;
  const tau=options.responseMs/1000*(powered?(braking?.55:1):2.5)*(1+Math.max(0,load)*.35);
  let result=previous+(target-previous)*(1-Math.exp(-Math.max(0,dt)/tau));
  if(Math.abs(result)<.00002&&target===0)result=0;
  loads.push(load);targets.push(target);return result;
 });
 dynamics.speeds=speeds;
 sim.motorTelemetry={powered:powered!==false,mode:options.mode,commandLeft:inputs[0],commandRight:inputs[1],wheelSpeedLeft:speeds[0],wheelSpeedRight:speeds[1],targetLeft:targets[0],targetRight:targets[1],voltage,loadRatioLeft:loads[0],loadRatioRight:loads[1]};
 return {left:speeds[0],right:speeds[1]};
}
