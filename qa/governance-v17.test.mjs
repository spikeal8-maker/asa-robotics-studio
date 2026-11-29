import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT, readState, validateState, matchingBlockers, gitSnapshot, recoverySnapshot, readRemoteReceipt, sourceManifest, safePath, sha256, resolveContext, verifyReport, githubChecks, redact} from '../scripts/workflow-lib.mjs';
import {expandGate, runGate} from '../scripts/run-gate.mjs';
import {validateGovernance} from '../scripts/validate-governance.mjs';

const checks = [], failures = [], fixtures = [];
const canonicalState = readState(ROOT);
function write(root, path, data) {
  mkdirSync(dirname(join(root, path)), {recursive: true});
  writeFileSync(join(root, path), typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
}
function git(root, ...args) {
  const result = spawnSync('git', ['-C', root, ...args], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'asa-governance-test-'));
  fixtures.push(root);
  write(root, 'docs/execution/current.yaml', structuredClone(canonicalState));
  write(root, 'src/main.js', 'export const value = 1;\n');
  write(root, 'package.json', {name: 'gate-fixture', type: 'module'});
  write(root, '.gitignore', '.openai/\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'fixture@example.invalid');
  git(root, 'config', 'user.name', 'Isolated regression fixture');
  git(root, 'add', 'docs/execution/current.yaml', 'src/main.js', 'package.json', '.gitignore');
  git(root, 'commit', '-qm', 'Fixture baseline');
  return root;
}
async function check(name, fn) {
  await test(name, async () => {
    try {await fn(); checks.push({name, passed: true});}
    catch (error) {failures.push({name, message: error.message}); throw error;}
  });
}

await check('canonical state rejects a legacy blocker and preserves action/scope semantics', () => {
  assert.deepEqual(validateState(canonicalState), []);
  const state = structuredClone(canonicalState);
  state.blocking = [{id: 'bad', reason: 'legacy without kind', blocks: ['edit']}];
  assert.ok(validateState(state).some(x => x.includes('explicit kind')));
  state.blocking = [
    {id: 'acceptance', kind: 'acceptance_blocker', scope: 'programming', blocks: ['release_claim'], reason: 'pending review'},
    {id: 'deployment', kind: 'deployment_blocker', scope: 'integration', blocks: ['deploy'], reason: 'host not requested'},
  ];
  assert.equal(matchingBlockers(state, {scope: 'programming', action: 'edit'}).length, 0);
  assert.deepEqual(matchingBlockers(state, {scope: 'programming', action: 'release_claim'}).map(x => x.id), ['acceptance']);
  assert.equal(matchingBlockers(state, {scope: 'physics', action: 'deploy'}).length, 0);
});

await check('source digest ignores generated files but detects source, test and dependency edits', () => {
  const root = fixture();
  write(root, 'qa/fixture.test.mjs', 'export const proof = true;\n');
  write(root, 'assets/model.json', {radius: 1});
  const before = sourceManifest(root);
  write(root, 'main.html', '<p>generated</p>');
  write(root, 'dist/index.html', '<p>generated</p>');
  write(root, 'assets/validation/result.json', {passed: 1});
  write(root, 'qa/responsive-layout-v17.json', {width: 320});
  write(root, 'docs/execution/current.yaml', {status: 'updated metadata'});
  write(root, 'qa/__pycache__/ignore.pyc', 'generated cache');
  assert.equal(sourceManifest(root).digest, before.digest);
  write(root, 'src/main.js', 'export const value = 2;\n');
  assert.notEqual(sourceManifest(root).digest, before.digest);
  write(root, 'src/main.js', 'export const value = 1;\n');
  write(root, 'qa/fixture.test.mjs', 'export const proof = false;\n');
  assert.notEqual(sourceManifest(root).digest, before.digest);
  write(root, 'qa/fixture.test.mjs', 'export const proof = true;\n');
  write(root, 'package-lock.json', {lockfileVersion: 3});
  assert.notEqual(sourceManifest(root).digest, before.digest);
});

await check('repository paths reject traversal and external symlink evidence', () => {
  const root = fixture();
  assert.throws(() => safePath(root, '../outside'), /repository-relative/);
  assert.throws(() => safePath(root, '/tmp/outside'), /repository-relative/);
  const outside = fixture();
  symlinkSync(join(outside, 'src/main.js'), join(root, 'src/linked.js'));
  assert.throws(() => sourceManifest(root), /Symlink escapes/);
});

await check('Git snapshot retains spaces and exact dirty path status without mutation', () => {
  const root = fixture();
  write(root, 'src/with spaces.js', 'export default 1;\n');
  const head = git(root, 'rev-parse', 'HEAD');
  const before = git(root, 'status', '--porcelain=v1');
  const snapshot = gitSnapshot(root);
  assert.equal(snapshot.head, head);
  assert.deepEqual(snapshot.dirtyPaths, [{status: '??', path: 'src/with spaces.js'}]);
  assert.equal(git(root, 'status', '--porcelain=v1'), before);
});

await check('offline recovery cannot claim SAFE_TO_START and CLI returns exit 2', () => {
  const root = fixture();
  const before = git(root, 'status', '--porcelain=v1');
  const snapshot = recoverySnapshot(root, {offline: true});
  assert.equal(snapshot.mode, 'RECOVERY_REQUIRED');
  assert.equal(snapshot.remote.status, 'NOT_RUN');
  const result = spawnSync(process.execPath, [join(ROOT, 'scripts/agent-recover.mjs'), '--root', root, '--offline', '--check', '--json'], {encoding: 'utf8'});
  assert.equal(result.status, 2, result.stderr);
  assert.equal(JSON.parse(result.stdout).mode, 'RECOVERY_REQUIRED');
  assert.equal(git(root, 'status', '--porcelain=v1'), before);
});

await check('remote receipt verifies independent checksum, checkout, origin and freshness', () => {
  const root = fixture();
  const remoteUrl = 'https://git.chatgpt-team.site/test/source.git';
  git(root, 'remote', 'add', 'origin', remoteUrl);
  const now = Date.now();
  const receipt = {project_id: 'fixture', checkout_path: root, commit_sha: git(root, 'rev-parse', 'HEAD'), remote_url: remoteUrl, observed_at: new Date(now).toISOString(), method: 'Authenticated helper observation regression fixture'};
  const path = '.openai/.local/receipt.json';
  write(root, path, receipt);
  const digest = sha256(readFileSync(join(root, path)));
  assert.equal(readRemoteReceipt(root, path, digest, now).status, 'EXTERNAL_RECEIPT');
  assert.throws(() => readRemoteReceipt(root, path, '0'.repeat(64), now), /checksum/);
  assert.throws(() => readRemoteReceipt(root, path, digest, now + 61 * 60 * 1000), /fresh/);
  git(root, 'remote', 'set-url', 'origin', 'https://git.chatgpt-team.site/other/source.git');
  assert.throws(() => readRemoteReceipt(root, path, digest, now), /different origin/);
});

await check('live local-bare origin yields SAFE_TO_START; dirty state and stale tracking are rejected', () => {
  const root = fixture();
  const bare = mkdtempSync(join(tmpdir(), 'asa-governance-remote-'));
  fixtures.push(bare);
  git(bare, 'init', '--bare', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', bare);
  git(root, 'push', '-q', '-u', 'origin', 'main');
  assert.equal(recoverySnapshot(root).mode, 'SAFE_TO_START');
  write(root, 'src/main.js', 'export const value = 9;\n');
  assert.equal(recoverySnapshot(root).mode, 'RECOVERY_REQUIRED');
  git(root, 'update-ref', '-d', 'refs/remotes/origin/main');
  assert.ok(recoverySnapshot(root).reasons.some(x => x.includes('tracking ref is stale')));
});

await check('context selects exact programming invariants and rejects unmapped paths', () => {
  const context = resolveContext(ROOT, {path: 'src/program-runtime-v14.js'});
  assert.equal(context.surfaces.length, 1);
  assert.equal(context.surfaces[0].id, 'programming');
  assert.ok(context.surfaces[0].tests.every(x => typeof x === 'string' && x.length));
  assert.throws(() => resolveContext(ROOT, {path: 'unmapped/unknown.js'}), /Unmapped/);
});

await check('same gate expansion retains real ordered commands and refuses a cycle', () => {
  const definition = {gates: {small: [{id: 'proof', command: ['node', '--version']}], all: [{gate: 'small'}, {id: 'next', command: ['npm', '--version']}]}};
  assert.deepEqual(expandGate(definition, 'all').map(x => x.id), ['proof', 'next']);
  definition.gates.small = [{gate: 'all'}];
  assert.throws(() => expandGate(definition, 'all'), /Cyclic/);
});

await check('stale or escaping source-bound reports cannot be accepted', () => {
  const root = fixture();
  const reportPath = 'assets/validation/proof.json';
  write(root, reportPath, {passed: 1, failed: 0, sourceSha256: {'src/main.js': sha256(readFileSync(join(root, 'src/main.js')))}});
  assert.equal(verifyReport(root, reportPath).checks, 1);
  write(root, 'src/main.js', 'export const value = 3;\n');
  assert.throws(() => verifyReport(root, reportPath), /Stale/);
  write(root, reportPath, {passed: 1, failed: 0, sourceSha256: {'../outside': '0'.repeat(64)}});
  assert.throws(() => verifyReport(root, reportPath), /repository-relative/);
  write(root, reportPath, {passed: true, sourceHashes: {'src/main.js': sha256(readFileSync(join(root, 'src/main.js')))}});
  assert.equal(verifyReport(root, reportPath).checks, true);
  write(root, reportPath, {sourceSha256: {'src/main.js': sha256(readFileSync(join(root, 'src/main.js')))}});
  assert.throws(() => verifyReport(root, reportPath), /no explicit successful/);
});

await check('actual failed child command preserves full evidence and masks secrets across chunks', async () => {
  const root = fixture();
  const secret = 'ghp_' + 'RegressionSecret12345'.repeat(2);
  const definition = {gates: {proof: [{id: 'failure', command: ['node', '-e', "process.stdout.write(process.env.GH_TOKEN.slice(0,15)); setTimeout(()=>{console.log(process.env.GH_TOKEN.slice(15)); console.error('intentional stderr'); process.exit(7)},10)"]}]}};
  const {directory, summary} = await runGate('proof', {root, definition, env: {...process.env, GH_TOKEN: secret}});
  assert.equal(summary.status, 'FAIL');
  assert.equal(summary.steps[0].exitCode, 7);
  assert.ok(summary.steps[0].stdoutBytes > secret.length);
  assert.ok(summary.steps[0].stderrBytes > 0);
  const output = readFileSync(join(directory, 'output.log'), 'utf8');
  assert.ok(output.includes('[REDACTED]'));
  assert.ok(output.includes('intentional stderr'));
  for (const file of readdirSync(directory)) assert.ok(!readFileSync(join(directory, file), 'utf8').includes(secret), file + ' leaks a credential');
  assert.equal(JSON.parse(readFileSync(join(directory, 'result.json'))).status, 'FAIL');
  assert.ok(readFileSync(join(directory, 'events.jsonl'), 'utf8').includes('run-end'));
});

await check('a command returning zero is not a PASS if source changes while it runs', async () => {
  const root = fixture();
  const definition = {gates: {proof: [{id: 'mutation', command: ['node', '-e', "require('node:fs').writeFileSync('src/main.js','changed during verification\\n')"]}]}};
  const {summary} = await runGate('proof', {root, definition});
  assert.equal(summary.steps[0].status, 'PASS');
  assert.equal(summary.status, 'FAIL');
  assert.equal(summary.sourceChangedDuringRun, true);
});

await check('a successful fresh execution records exact inputs and never invents a CI conclusion', async () => {
  const root = fixture();
  const definition = {gates: {proof: [{id: 'executes', command: ['node', '-e', "console.log('proof executed')"]}]}, notRunByThisGate: ['physical robot']};
  const {directory, summary} = await runGate('proof', {root, definition, env: {...process.env, GITHUB_RUN_ID: '321', GITHUB_SHA: git(root, 'rev-parse', 'HEAD')}});
  assert.equal(summary.status, 'PASS');
  assert.equal(summary.cache.used, false);
  assert.equal(summary.cache.nxSkipNxCache, 'true');
  assert.equal(summary.gitHubRun.conclusion, 'NOT_YET_KNOWN');
  assert.deepEqual(summary.notRunByThisGate, ['physical robot']);
  assert.equal(JSON.parse(readFileSync(join(directory, 'source-manifest.json'))).digest, summary.sourceDigest);
});

await check('remote governance fails without CI credentials and rejects stale recorded SHA/conclusion', async () => {
  const root = fixture();
  const state = structuredClone(canonicalState);
  await assert.rejects(githubChecks(root, state, {env: {CI: 'true'}}), /credentials/);
  assert.equal((await githubChecks(root, state, {env: {}})).status, 'NOT_RUN');
  state.gates.last_known = {repository: {commit: 'a'.repeat(40), conclusion: 'success', runId: 12}};
  const fetchImpl = async url => new Response(JSON.stringify(url.endsWith('/branches/main') ? {commit: {sha: 'b'.repeat(40)}} : {id: 12, head_sha: 'c'.repeat(40), conclusion: 'success'}), {status: 200});
  await assert.rejects(githubChecks(root, state, {env: {GH_TOKEN: 'test-token-no-network'}, fetchImpl}), /contradicts/);
  const correct = async url => new Response(JSON.stringify(url.endsWith('/branches/main') ? {commit: {sha: 'b'.repeat(40)}} : {id: 12, head_sha: 'a'.repeat(40), conclusion: 'success'}), {status: 200});
  const verified = await githubChecks(root, state, {env: {GH_TOKEN: 'test-token-no-network'}, fetchImpl: correct});
  assert.equal(verified.recordedRuns[0].commit, 'a'.repeat(40));
  assert.equal(verified.currentRunConclusion, 'NOT_YET_KNOWN');
});

await check('upstream blobs, canonical scripts, surface docs and real CI entrypoint agree', () => {
  const result = validateGovernance(ROOT);
  assert.equal(result.upstreamSources, 13);
  assert.ok(result.surfaces >= 6);
  assert.equal(result.commands, 10);
});

await check('log redaction removes credential URLs and known environment values', () => {
  assert.equal(redact('https://user:secret@example.invalid/path', {}), 'https://[REDACTED]@example.invalid/path');
  assert.equal(redact('secret-value-123 is hidden', {SOME_API_KEY: 'secret-value-123'}), '[REDACTED] is hidden');
});

after(() => {
  for (const root of fixtures) rmSync(root, {recursive: true, force: true});
  const paths = ['AGENTS.md', 'CONTRIBUTING.md', 'START_HERE_FOR_AI.md', 'package.json', 'requirements-qa.txt', 'docs/execution/current.yaml', 'docs/delivery/gates.json', 'docs/delivery/surfaces.json', 'docs/delivery/AGENT_CHANGE_WORKFLOW.md', 'docs/delivery/ASA_LAB_RULES_ADAPTATION.md', '.github/workflows/studio-gates.yml', 'qa/governance-v17.test.mjs', 'assets/asa-lab-v17/governance/provenance.json', ...readdirSync(join(ROOT, 'scripts')).filter(path => path.endsWith('.mjs')).map(path => 'scripts/' + path)];
  const sourceSha256 = Object.fromEntries(paths.map(path => [path, sha256(readFileSync(join(ROOT, path)))]));
  write(ROOT, 'assets/validation/governance-v17.json', {revision: 17, passed: checks.length, failed: failures.length, checks, failures, sourceSha256, scope: 'Actual temporary Git repositories, child processes, receipt and source-integrity validation, credential redaction, and mocked GitHub response comparison. No external network, production data or deployment.', githubCI: 'NOT_RUN_BY_THIS_TEST', cache: false});
});
