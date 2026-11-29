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
