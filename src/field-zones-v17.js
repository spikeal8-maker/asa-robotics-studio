import {decalSurfaceSamplerV23} from './field-decal-projection-v23.js';
// The same two-dimensional shape is used for drawing and optional optical ink.
const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
export const ZONE_COLORS_V17=Object.freeze({start:'#299b79',checkpoint:'#6485d9',finish:'#ce635f'});
export const zoneScaleV17=zone=>Math.max(.1,Math.min(5,finite(zone?.scale,1)));
export function zoneShapeV17(zone={}){
  const width=Math.max(.01,finite(zone.width,.3)),depth=Math.max(.01,finite(zone.depth,.3));
  const terminal=zone.zoneType==='start'||zone.zoneType==='finish';
  return {width,depth,terminal,radius:Math.min(width,depth)*.22,rim:terminal?Math.min(.008,Math.min(width,depth)*.08):.0018};
}
export function zoneDistanceV17(zone,x,z){
  const {width,depth,terminal,radius}=zoneShapeV17(zone),scale=zoneScaleV17(zone),angle=finite(zone.rotation),dx=x-finite(zone.x),dz=z-finite(zone.z);
  const px=(Math.cos(angle)*dx-Math.sin(angle)*dz)/scale,pz=(Math.sin(angle)*dx+Math.cos(angle)*dz)/scale;
  if(!terminal)return (Math.hypot(px/(width/2),pz/(depth/2))-1)*Math.min(width,depth)/2*scale;
  const qx=Math.abs(px)-width/2+radius,qz=Math.abs(pz)-depth/2+radius;
  return (Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0)-radius)*scale;
}
export function zoneInkEnabledV17(zone){return zone.inkEnabled===true||(zone.inkEnabled!==false&&(zone.zoneType==='start'||zone.zoneType==='finish'));}
export function checkpointInkAt(field,objects,x,z,surfaceY=0){
  let result=null;
  for(const zone of objects||[]){
    if(zone.type!=='zone'||!zoneInkEnabledV17(zone))continue;
    const height=decalSurfaceSamplerV23(objects,zone)(x,z);if(height===null||Math.abs(height-surfaceY)>.002)continue;
    const distance=zoneDistanceV17(zone,x,z),{rim}=zoneShapeV17(zone);
    if(distance>0||distance < -rim*zoneScaleV17(zone))continue;
    const color=/^#[0-9a-f]{6}$/i.test(zone.color||'')?zone.color:ZONE_COLORS_V17[zone.zoneType]||ZONE_COLORS_V17.checkpoint;
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
    // Optical teaching approximation. Colour is not a calibrated infrared spectrum.
    const value=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];result=result===null?value:Math.min(result,value);
  }
  return result;
}
function segmentDistance(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz,t=d?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/d)):0;return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);}
/** Put the small number in the clear quarter of a circular checkpoint. */
export function checkpointLabelOffsetV17(zone,lines=[]){
  const {width,depth,terminal}=zoneShapeV17(zone);if(terminal)return {x:0,z:0,size:Math.min(width,depth)*.86};
  const size=Math.min(width,depth)*.235,scale=zoneScaleV17(zone),angle=finite(zone.rotation),cx=finite(zone.x),cz=finite(zone.z);
  const candidates=[[.22,-.23],[-.22,-.23],[.22,.23],[-.22,.23],[.30,0],[-.30,0],[0,-.30],[0,.30]];
  let selected=candidates[0],score=-Infinity;
  for(const candidate of candidates){
    const lx=candidate[0]*width,lz=candidate[1]*depth,wx=cx+(Math.cos(angle)*lx+Math.sin(angle)*lz)*scale,wz=cz+(-Math.sin(angle)*lx+Math.cos(angle)*lz)*scale;
    let clearance=1;
    for(const line of lines){if(line.text!==undefined)continue;for(let i=1;i<(line.points?.length||0);i++)clearance=Math.min(clearance,segmentDistance(wx,wz,line.points[i-1],line.points[i])-finite(line.width,.02)/2-size*.34*scale);}
    if(clearance>score){score=clearance;selected=candidate;}if(clearance>.015)break;
  }
  return {x:selected[0]*width,z:selected[1]*depth,size};
}
