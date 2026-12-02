#!/usr/bin/env python3
"""Recreate the recorded S6 benchmark inputs without changing the working tree."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--repo', type=Path, default=Path.cwd())
parser.add_argument('--evidence-dir', type=Path)
args = parser.parse_args()
repo = args.repo.resolve()
evidence = (args.evidence_dir or repo / 'docs/execution/issue5-cloud/s6-code-cost').resolve()
provenance = json.loads((evidence / 'provenance.json').read_text())
binding = json.loads((evidence / 'commit-binding.json').read_text())
manifest = json.loads((evidence / 'optimization-manifest.json').read_text())
patch_digest = hashlib.sha256((evidence / 'optimization.patch').read_bytes()).hexdigest()
assert patch_digest == '063f181b64e30ce60b46947da2ee629ab6ab5180108d423c3bf0baa6f6ca9fd4', 'Unexpected patch'
commits = {'baseline': provenance['baselineCommit'], 'current': binding['currentSourceSnapshotBoundToCommit']}
for commit in commits.values():
    subprocess.run(['git', 'cat-file', '-e', commit + '^{commit}'], cwd=repo, check=True)
assert shutil.which('patch'), 'The patch utility is required to apply the recorded two-file diff'
local = repo / '.openai/.local'
local.mkdir(parents=True, exist_ok=True)
replay = Path(tempfile.mkdtemp(prefix='s6-code-cost-replay-', dir=local))
checks = []
for variant, commit in commits.items():
    expected = provenance['sourceSha256'][variant]
    archive = subprocess.run(['git', 'archive', commit, '--', *sorted(expected)], cwd=repo, check=True, stdout=subprocess.PIPE).stdout
    destination = replay / variant
    destination.mkdir()
    with tarfile.open(fileobj=io.BytesIO(archive)) as bundle:
        bundle.extractall(destination, filter='data')
    for name, digest in expected.items():
        actual = hashlib.sha256((destination / name).read_bytes()).hexdigest()
        assert actual == digest, f'{variant}/{name}: source SHA mismatch'
        checks.append({'variant': variant, 'path': name, 'sha256': actual})
shutil.copytree(replay / 'current', replay / 'optimized')
for name, digests in manifest.items():
    assert hashlib.sha256((replay / 'optimized/src' / name).read_bytes()).hexdigest() == digests['before']
for name in ['compare.mjs', 'harness.mjs', 'optimization-regression.mjs', 'provenance.json', 'optimization-manifest.json', 'optimization.patch']:
    shutil.copyfile(evidence / name, replay / name)
subprocess.run(['patch', '--batch', '--forward', '-p1', '--input', str(replay / 'optimization.patch')], cwd=replay / 'optimized', check=True)
for name, digests in manifest.items():
    actual = hashlib.sha256((replay / 'optimized/src' / name).read_bytes()).hexdigest()
    assert actual == digests['after'], f'optimized/src/{name}: candidate SHA mismatch'
    checks.append({'variant': 'optimized', 'path': 'src/' + name, 'sha256': actual})
# Light import/function smoke only. Full timing/allocation sampling is explicit.
smoke = '''
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {makeHarness} from './harness.mjs';
const checks=[];
for(const field of ['empty','lab','campus-v24'])for(const units of [1024,100000]){
 const variants=['baseline','current','optimized'].map(name=>({name,h:makeHarness(name,field,units)}));
 assert.equal(variants[0].h.sceneHash,variants[1].h.sceneHash);assert.equal(variants[1].h.sceneHash,variants[2].h.sceneHash);
 for(const {h} of variants){h.input(0);h.verify();}
 checks.push({field,units,sceneSha256:variants[0].h.sceneHash,width:variants[0].h.metadata.width,depth:variants[0].h.metadata.depth,passed:true});
}
writeFileSync('replay-smoke.json',JSON.stringify({scope:'Input reconstruction/import smoke only; not a new performance measurement',passed:checks.length,failed:0,checks},null,2)+'\\n');
'''
(replay / 'replay-smoke.mjs').write_text(smoke)
subprocess.run(['node', 'replay-smoke.mjs'], cwd=replay, check=True)
(replay / 'restoration.json').write_text(json.dumps({'commits': commits, 'patchSha256': patch_digest, 'verifiedBlobs': len(checks), 'checks': checks, 'workingTreeMutation': False, 'timingRun': 'NOT_RUN'}, indent=2) + '\n')
print('Recreated isolated inputs:', replay)
print('Run the historical timing comparison explicitly:')
print('node --expose-gc ' + str(replay / 'compare.mjs'))
print('Run the isolated 12 regressions explicitly:')
print('node --test ' + str(replay / 'optimization-regression.mjs'))
