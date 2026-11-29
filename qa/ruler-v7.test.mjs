import assert from 'node:assert/strict';
import * as THREE from 'three';
import { measurePoints, measurePusherReach, measureAssemblyBounds } from '../src/ruler-v7.js';

const results=[];
const test=(name,fn)=>{fn();results.push(name);};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
const base={active:true,pivot:{x:0,y:.04,z:-.06},length:.07,yaw:0,
  arm:{center:{x:0,y:.0435,z:-.095},halfExtents:{x:.004,y:.0015,z:.039}}};
test('surface-point ruler measures three-dimensional distance in metres',()=>{
  const d=measurePoints({x:.01,y:.02,z:.03},{x:.013,y:.024,z:.042});
  near(d.distance,.013);near(d.dx,.003);near(d.dy,.004);near(d.dz,.012);
});
test('reversing endpoints preserves length and changes signed deltas',()=>{
  const a={x:-.1,y:.045,z:.018},b={x:.048,y:.045,z:.018};
  near(measurePoints(a,b).distance,.148);near(measurePoints(b,a).dx,-.148);
});
test('invalid or absent hits are not displayed as an invented distance',()=>{
  assert.equal(measurePoints(null,{x:0,y:0,z:0}),null);
  assert.equal(measurePoints({x:NaN,y:0,z:0},{x:0,y:0,z:0}),null);
});
test('forward reach includes the rounded printable tip beyond the platform',()=>{
  const d=measurePusherReach(base,-.1);near(d.reach,.034);near(d.height,.0435);near(d.thickness,.003);
});
test('parked sideways arm has no forward overhang',()=>{
  const d=measurePusherReach({...base,yaw:-Math.PI/2},-.1);near(d.reach,0);
});
test('a rearward manually rotated arm measures its true foremost end',()=>{
  const d=measurePusherReach({...base,yaw:Math.PI},-.1);near(d.tip.z,-.064);near(d.reach,0);
});
test('missing servo and plate do not create a false reach reading',()=>{
  assert.equal(measurePusherReach({...base,active:false},-.1),null);
  assert.equal(measurePusherReach(base,undefined),null);
});
test('assembly size excludes a decorative shadow and hidden parts',()=>{
  const group=new THREE.Group(),part=new THREE.Mesh(new THREE.BoxGeometry(.148,.004,.2));
  part.position.y=.045;group.add(part);
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(5));group.add(shadow);
  const hidden=new THREE.Mesh(new THREE.BoxGeometry(10,10,10));hidden.visible=false;group.add(hidden);
  const size=measureAssemblyBounds({group,parts:new Map([['chassis',part],['hidden',hidden]])}).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x-.148)<1e-7);assert.ok(Math.abs(size.y-.004)<1e-7);assert.ok(Math.abs(size.z-.2)<1e-7);
});
console.log(JSON.stringify({passed:results.length,checks:results}));
