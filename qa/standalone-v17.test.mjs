import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {buildEvidence, verifyStandaloneEvidence, STANDALONE_REPORT} from '../scripts/standalone-evidence.mjs';
import {sha256} from '../scripts/workflow-lib.mjs';

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'studio-standalone-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'src'),{recursive:true});
  mkdirSync(join(root,'assets/validation'),{recursive:true});
  writeFileSync(join(root,'src/main.js'),'export const value=17;\n');
  const html=Buffer.from('<!doctype html><title>Studio provenance fixture</title>');
  const payload=sha256('fixture payload');
  writeFileSync(join(root,'main.html'),html);
  const report=buildEvidence(root,html,payload);
  writeFileSync(join(root,STANDALONE_REPORT),JSON.stringify(report));
  return {root,html,payload,report};
}

test('source-bound output passes, but the same HTML cannot follow a changed input',t=>{
  const {root,html,payload}=fixture(t);
  assert.ok(verifyStandaloneEvidence(root,html,payload).sourceCount>0);
  writeFileSync(join(root,'src/main.js'),'export const value=18;\n');
  assert.throws(()=>verifyStandaloneEvidence(root,html,payload),/Stale evidence/);
});

test('an added build input cannot escape a previously complete manifest',t=>{
  const {root,html,payload}=fixture(t);
  writeFileSync(join(root,'src/new-module.js'),'export const newModule=true;\n');
  assert.throws(()=>verifyStandaloneEvidence(root,html,payload),/complete current source manifest/);
});

test('changed HTML and payload are rejected even when source hashes remain fresh',t=>{
  const {root,html,payload}=fixture(t);
  assert.throws(()=>verifyStandaloneEvidence(root,Buffer.concat([html,Buffer.from('stale')]),payload),/source-bound build output/);
  assert.throws(()=>verifyStandaloneEvidence(root,html,sha256('different payload')),/source-bound build output/);
});

test('CI rejects a fresh rebuilt output when the committed HTML is stale',t=>{
  const {root,html,payload}=fixture(t);
  const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:'pipe'});
  git('init','--initial-branch=main');
  git('config','user.name','Studio QA');
  git('config','user.email','studio-qa@example.invalid');
  git('add','.');
  git('commit','-m','Fixture with exact delivery HTML');
  assert.equal(verifyStandaloneEvidence(root,html,payload,{requireCommitted:true}).committedArtifact,'MATCH');
  const rebuilt=Buffer.concat([html,Buffer.from('\n<!-- fresh build -->')]);
  writeFileSync(join(root,'main.html'),rebuilt);
  writeFileSync(join(root,STANDALONE_REPORT),JSON.stringify(buildEvidence(root,rebuilt,payload)));
  assert.throws(()=>verifyStandaloneEvidence(root,rebuilt,payload,{requireCommitted:true}),/committed delivery artifact/);
});
