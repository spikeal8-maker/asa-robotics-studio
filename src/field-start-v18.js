import {fieldZoneContainsPoint} from './field-runtime-v9.js';

const number=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const heading=value=>Math.abs(value)>Math.PI*2?Math.atan2(Math.sin(value),Math.cos(value)):value;

/** A start zone and the robot's authored launch pose are separate concepts.
 * Ordinary Run keeps the placed pose. This resolver is used only by «На старт».
 * Direction is an absolute field heading, matching updateCourse; rotation is
 * the fallback heading for a zone without a directional constraint. */
export function resolveRobotStartV18(state){
 const authored=state.field?.start||{},zones=(state.objects||[]).filter(object=>object.type==='zone'&&object.zoneType==='start');
 const activeId=state.sim?.course?.events?.find(event=>event.type==='start')?.id;
 const selected=state.selected?.kind==='object'?state.selected.id:null;
 const zone=zones.find(object=>object.id===selected)||zones.find(object=>object.id===activeId)||zones.find(object=>fieldZoneContainsPoint(authored,object,state.objects))||zones[0];
 if(!zone)return {x:number(authored.x),z:number(authored.z),yaw:heading(number(authored.yaw)),...(Number.isFinite(authored.y)?{y:authored.y}:{}),zoneId:null};
 return {x:number(zone.x),z:number(zone.z),yaw:heading(number(zone.direction,number(zone.rotation,number(authored.yaw)))),zoneId:zone.id};
}
