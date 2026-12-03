import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const base=new URL('../',import.meta.url),file=p=>readFileSync(new URL(p,base)),sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(file('manifest.json'));for(const entry of manifest.files){const bytes=file(entry.path);assert.equal(bytes.length,entry.bytes,entry.path);assert.equal(sha(bytes),entry.sha256,entry.path);}
const raw=JSON.parse(file('raw-copies.json'));for(const entry of raw.entries){const bytes=file(entry.storedPath);assert.equal(sha(bytes),entry.sha256);assert.equal(bytes.length,entry.bytes);const decoded=entry.storedPath.endsWith('.json.gz')?gunzipSync(bytes):bytes;assert.equal(sha(decoded),entry.decodedSha256);assert.equal(decoded.length,entry.decodedBytes);}
const before=JSON.parse(file('raw/before/result.json')),after=JSON.parse(file('raw/after/result.json'));
assert.deepEqual(Object.keys(before.sourceSha256).filter(path=>before.sourceSha256[path]!==after.sourceSha256[path]),['src/physics.js']);
for(let i=0;i<before.records.length;i++){assert.deepEqual(before.records[i].fixture,after.records[i].fixture);assert.equal(before.records[i].semanticSha256,after.records[i].semanticSha256);assert.deepEqual(before.records[i].precision,after.records[i].precision);}
assert.equal(sha(file('scripts/historical-recording-script.mjs')),raw.historicalOriginalScriptSha256);assert.equal(sha(file('scripts/profile.mjs')),raw.replayScriptSha256);assert.equal(raw.originalScriptLogicPreserved,true);
console.log(JSON.stringify({status:'PASS',manifestFiles:manifest.files.length,rawCopies:raw.entries.length,sourceBindings:Object.keys(before.sourceSha256).length,onlySourceChange:'src/physics.js',fields:before.records.map(r=>r.field)}));
