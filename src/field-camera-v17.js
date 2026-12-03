/** Camera focus changes begin with user orbit/zoom, never with selection.
 * Exponential convergence is independent of display FPS; camera position is
 * untouched, so a new target does not teleport the eye. */
export function advanceFieldFocusV17(target,goal,dt){
  const alpha=1-Math.exp(-Math.max(0,Math.min(.05,dt))/.19);
  const next={x:target.x+(goal.x-target.x)*alpha,y:target.y+(goal.y-target.y)*alpha,z:target.z+(goal.z-target.z)*alpha};
  const remaining=Math.hypot(next.x-goal.x,next.y-goal.y,next.z-goal.z);
  return {...(remaining<.00025?goal:next),settled:remaining<.00025};
}
export function selectionFootprintV17(def={},bounds){
  const scale=Math.max(.1,Math.min(5,Number.isFinite(+def.scale)?+def.scale:1));
  if(def.type==='ball'){const r=Math.max(.002,Number(def.radius)||.025)*scale;return {x:0,z:0,rx:r+.0025,rz:r+.0025};}
  const w=bounds?.max.x-bounds?.min.x||Number(def.width)||.15,d=bounds?.max.z-bounds?.min.z||Number(def.depth)||.15;
  return {x:bounds?(bounds.max.x+bounds.min.x)/2:0,z:bounds?(bounds.max.z+bounds.min.z)/2:0,rx:Math.max(.006,w*scale*.5+.004),rz:Math.max(.006,d*scale*.5+.004)};
}

const cameraPresetsV26=new Set(['top','perspective','robot','follow','first-person']);
const previewTabsV26=['field','robot','electronics','program'];

/** Each observer slot owns its camera. An absent preference starts overhead. */
export function normalizePreviewCamerasV26(value){
  const result={};
  for(const tab of previewTabsV26){
    if(!Array.isArray(value?.[tab]))continue;
    result[tab]=value[tab].slice(0,2).map(preset=>cameraPresetsV26.has(preset)?preset:'top');
  }
  return result;
}

export function previewCameraV26(state,index=0){
  const preset=state?.layout?.previewCameras?.[state.tab]?.[index];
  return cameraPresetsV26.has(preset)?preset:'top';
}

/** Third-person pose in world metres. +Z is behind a robot facing -Z.
 * This presentation transform never edits mechanics, sensors or the robot pose. */
export function robotFieldCameraPoseV26(state, mode='robot'){
  const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
  const robot=state?.robot||{},sim=state?.sim||{},arm=!!robot.manipulator;
  const size=arm?.55:Math.max(.18,finite(robot.bodyWidth,.18),finite(robot.bodyDepth,.22));
  const distance=Math.max(arm?1.2:.78,Math.min(3,size*3.4));
  const yaw=finite(sim.yaw),s=Math.sin(yaw),c=Math.cos(yaw);
  const height=arm?.22:Math.max(.08,finite(robot.wheelRadius,.033)+.06);
  if(mode==='first-person'){
    const nose=size*.52, eye=finite(sim.y)+height, x=finite(sim.x)-s*nose, z=finite(sim.z)-c*nose;
    return {position:[x,eye,z],target:[x-s,eye-.035,z-c]};
  }
  const ahead=mode==='follow'?size*.85:arm?0:size*.45;
  const target=[finite(sim.x)-s*ahead,finite(sim.y)+height,finite(sim.z)-c*ahead];
  const side=mode==='follow'?0:distance*.32,back=distance,up=distance*(mode==='follow'?.28:.64);
  return {target,position:[target[0]+c*side+s*back,target[1]+up,target[2]-s*side+c*back]};
}
