import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {ROUND_V8_DEFAULT_PARTS,getRoundMechanics,getRoundPlacementOptions,getRoundLinePlacements,buildRoundPart} from '../src/round-platform-v8.js';
import {ROUND_V8_FILES} from '../assets/round-v8/generated.js';
import {importedCadModels} from '../src/asset-data.js';
import {getComponent} from '../src/catalog.js';
const root=new URL('../',import.meta.url),config={parts:{...ROUND_V8_DEFAULT_PARTS},lineSensorCount:2,placements:{}};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
test('round fabrication downloads match every original byte and the SHA-256 manifest',()=>{
 const manifest=JSON.parse(readFileSync(new URL('assets/round-v8/manifest.json',root))),seen=new Set();
 for(const files of Object.values(ROUND_V8_FILES))for(const f of files){const bytes=gunzipSync(Buffer.from(f.gzipBase64,'base64')),original=readFileSync(new URL('assets/round-v8/'+f.filename,root));assert.deepEqual(bytes,original);assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);assert.equal(f.sha256,manifest.files.find(x=>x.filename===f.filename).sha256);seen.add(f.filename);}
 assert.equal(seen.size,9);
});
test('round prescribed chassis stack and three rolling contacts are dimensionally consistent',()=>{
 const l=getRoundMechanics(config,getComponent);near(l.baseY,.028);near(l.topY,.067);near(l.topY-l.baseY-l.thickness,.035);near(l.track,.114);near(l.wheels.wheelLeft.y,l.wheels.wheelLeft.radius);near(l.wheels.wheelRight.y,l.wheels.wheelRight.radius);near(l.caster.height+l.caster.spacerHeight,l.baseY);assert.equal(l.issues.length,0);
});
test('manual mounting edits are disclosed while both drilled Uno orientations remain valid',()=>{
 const changed={...config,placements:{battery:{x:.005}}};assert.ok(getRoundMechanics(changed,getComponent).issues.some(x=>x.slot==='battery'&&x.severity==='info'));
 const alternate={...config,placements:{controller:{rotation:Math.PI/2}}};assert.equal(getRoundMechanics(alternate,getComponent).issues.length,0);
 const o=getRoundPlacementOptions(config,'controller',getComponent);assert.equal(o.presets.length,2);near(o.default.z,.032);
});
test('all one/two/three front line sensor datums correspond to manufactured through holes',()=>{
 const map=JSON.parse(readFileSync(new URL('assets/round-v8/mounting-map.json',root)));
 for(const count of [1,2,3]){const nodes=getRoundLinePlacements(count);assert.equal(nodes.length,count);for(const node of nodes){assert.ok(node.z<-.0085);assert.ok(map.holes.some(h=>Math.hypot(h.x-node.hole[0]*1000,h.z-node.hole[1]*1000)<1e-8&&h.diameter>=3.2));}}
 assert.equal(getRoundLinePlacements(config).length,2);
});
test('purchased N20 model keeps the original manufacturer triangles and its measured shaft datum',()=>{
 const built=buildRoundPart({id:'motor-n20'}),source=importedCadModels['sparkfun-n20-12125'];assert.equal(built.children.length,source.parts.length);assert.deepEqual(built.userData.shaftCenter,[-.00811923,.00501187,0]);
 source.parts.forEach((p,i)=>{const geometry=built.children[i].geometry;assert.deepEqual(Array.from(geometry.attributes.position.array),Array.from(new Float32Array(p.positions)));assert.deepEqual(Array.from(geometry.index.array),p.indices);});
 assert.equal(built.userData.sourceMeshClosed,false);
});
