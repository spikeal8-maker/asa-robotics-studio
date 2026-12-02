import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {resolve, dirname, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {sourceManifest, gitSnapshot, redact, sha256} from '../../../../scripts/workflow-lib.mjs';

// Copies an already completed gate. It never runs tests, builds, or Git mutations.
const directory = dirname(fileURLToPath(import.meta.url));
const root = resolve(directory, '../../../..');
const runId = '2026-12-02T11-36-06-224Z-repository-17';
const runDirectory = resolve(root, '.openai/.local/gates', runId);
const candidate = '5a9f22aebb917eceff6c454fc4ab648a164566bb';
const codeCommit = 'b6ca5f99b2f4700b8123bbf211c7d32653106a21';
const expectedDigest = '522784856a801d849c6ed95d033961ab6e7f9f0f1dfc5f203c78af6f899a3af2';
const expectedHtml = '8ad907cf54970f3a51bf614c8d6766543c04a78525c4066841230bbbf023ef72';
if (existsSync(resolve(directory, 'local-gate-binding.json'))) throw new Error('This run has already been archived; preserve the existing evidence instead of overwriting it.');
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const writeJSON = (path, value) => writeFileSync(resolve(directory, path), JSON.stringify(value, null, 2) + '\n');
const bind = path => {
  const bytes = readFileSync(path);
  return {path: relative(root, path).replaceAll('\\', '/'), sha256: sha256(bytes), bytes: bytes.length};
};
const git = args => {
  const result = spawnSync('git', args, {cwd: root, encoding: null, maxBuffer: 256 * 1024 * 1024});
  if (result.status !== 0 || result.error) throw new Error('Read-only Git command failed: ' + args[0]);
  return result.stdout;
};
const sourcePath = path => {
  const roots = ['src', 'assets', 'qa', 'scripts', '.github/workflows', 'build.mjs', 'package.json', 'package-lock.json', 'requirements-qa.txt', 'AGENTS.md', 'CONTRIBUTING.md', 'START_HERE_FOR_AI.md', 'docs/delivery'];
  if (!roots.some(prefix => path === prefix || path.startsWith(prefix + '/'))) return false;
  if (path.startsWith('assets/validation/') || path.split('/').includes('__pycache__')) return false;
  return !(/^qa\/.*\.(json|png|jpg|svg|log|html)$/.test(path) && !path.startsWith('qa/fixtures/'));
};
const tree = commit => Object.fromEntries(git(['ls-tree', '-r', '-z', commit]).toString('utf8').split('\0').filter(Boolean).map(entry => {
  const tab = entry.indexOf('\t');
  const [mode, type, blob] = entry.slice(0, tab).split(' ');
  return [entry.slice(tab + 1), {mode, type, blob}];
}).filter(([path]) => sourcePath(path)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));

if (!existsSync(resolve(runDirectory, 'result.json'))) throw new Error('Gate has no final result.json; nothing was copied.');
const result = json(resolve(runDirectory, 'result.json'));
const eventText = readFileSync(resolve(runDirectory, 'events.jsonl'), 'utf8');
const events = eventText.trim().split('\n').map(line => JSON.parse(line));
const start = events.find(event => event.type === 'run-start');
const end = events.findLast(event => event.type === 'run-end');
if (!start || !end || result.runId !== runId || result.status !== end.status) throw new Error('Run completion is not yet consistent; nothing was copied.');
if (!readFileSync(resolve(runDirectory, 'output.log'), 'utf8').includes('\nrepository: ' + result.status)) throw new Error('Final output footer has not been written; nothing was copied.');
const initial = json(resolve(runDirectory, 'source-manifest.json'));
const current = sourceManifest(root);
const candidateTree = tree(candidate);
const codeTree = tree(codeCommit);
const startTree = tree(result.commit);
const stateAt = commit => sha256(JSON.stringify(JSON.parse(git(['show', commit + ':docs/execution/current.yaml']).toString('utf8'))));
const candidateStateSha256 = stateAt(candidate);
const currentStateSha256 = sha256(JSON.stringify(json(resolve(root, 'docs/execution/current.yaml'))));
const paths = Object.keys(candidateTree);
const batch = spawnSync('git', ['cat-file', '--batch'], {cwd: root, input: paths.map(path => candidateTree[path].blob).join('\n') + '\n', encoding: null, maxBuffer: 256 * 1024 * 1024});
if (batch.status !== 0 || batch.error) throw new Error('Read-only Git blob comparison failed.');
const committedFiles = {};
let offset = 0;
for (const path of paths) {
  const lineEnd = batch.stdout.indexOf(10, offset);
  const [blob, type, sizeText] = batch.stdout.subarray(offset, lineEnd).toString('ascii').split(' ');
  const size = Number(sizeText);
  if (blob !== candidateTree[path].blob || type !== 'blob' || !Number.isSafeInteger(size)) throw new Error('Unexpected Git blob stream for ' + path);
  const content = batch.stdout.subarray(lineEnd + 1, lineEnd + 1 + size);
  committedFiles[path] = sha256(content);
  offset = lineEnd + 1 + size + 1;
}
const committedManifest = {algorithm: 'sha256', digest: sha256(JSON.stringify(committedFiles)), files: committedFiles};
const compare = (left, right) => [...new Set([...Object.keys(left), ...Object.keys(right)])].sort().filter(path => left[path] !== right[path]);
const mismatchedPaths = compare(initial.files, committedFiles);
const codeBlobDifferences = [...new Set([...Object.keys(candidateTree), ...Object.keys(codeTree)])].sort().filter(path => candidateTree[path]?.blob !== codeTree[path]?.blob);
const launchBlobDifferences = [...new Set([...Object.keys(candidateTree), ...Object.keys(startTree)])].sort().filter(path => candidateTree[path]?.blob !== startTree[path]?.blob);

const target = resolve(directory, 'local-' + runId);
mkdirSync(target, {recursive: true});
const copied = [];
for (const name of ['result.json', 'source-manifest.json', 'events.jsonl', 'output.log']) {
  const from = resolve(runDirectory, name);
  const original = readFileSync(from);
  const cleaned = name === 'source-manifest.json' ? original : Buffer.from(redact(original.toString('utf8')));
  const to = resolve(target, name);
  writeFileSync(to, cleaned);
  copied.push({original: bind(from), archived: bind(to), additionalRedactionChangedBytes: !original.equals(cleaned)});
}
writeJSON('candidate-source-manifest.json', committedManifest);

const evidence = [];
const required = json(resolve(root, 'docs/delivery/gates.json')).requiredEvidence;
const validationDirectory = resolve(target, 'validation');
mkdirSync(validationDirectory, {recursive: true});
const observedSourceHashes = new Map();
const sourceHash = path => {
  if (!observedSourceHashes.has(path)) observedSourceHashes.set(path, sha256(readFileSync(resolve(root, path))));
  return observedSourceHashes.get(path);
};
for (const path of required) {
  const original = resolve(root, path);
  if (!existsSync(original)) {
    evidence.push({path, status: 'MISSING'});
    continue;
  }
  const report = json(original);
  const sources = report.sourceSha256 || report.sourceHashes;
  const staleSources = sources && typeof sources === 'object' && !Array.isArray(sources) ? Object.entries(sources).filter(([source, expected]) => sourceHash(source) !== expected).map(([source]) => source) : null;
  const success = (Number.isInteger(report.passed) && report.passed > 0 && report.failed === 0) || report.passed === true || report.gates?.passed === true;
  const explicitFailure = report.failed !== undefined && report.failed !== 0 || report.gates?.passed === false;
  const to = resolve(validationDirectory, path.slice(path.lastIndexOf('/') + 1));
  writeFileSync(to, readFileSync(original));
  evidence.push({...bind(original), archived: bind(to), status: success && !explicitFailure && staleSources?.length === 0 ? 'CURRENT_PASS' : 'NOT_CURRENT_PASS', passed: report.passed ?? null, failed: report.failed ?? null, sourceCount: sources ? Object.keys(sources).length : 0, staleSources});
}
const htmlPaths = ['main.html', 'dist/index.html', 'dist/ASA-Robotics-Studio.html', 'dist/ASA-Robotics-Studio-v24.html'];
const html = htmlPaths.map(path => ({...bind(resolve(root, path)), matchesExpected: sourceHash(path) === expectedHtml}));
const record = {
  schemaVersion: 1,
  capturedAt: new Date().toISOString(),
  method: 'Copy a completed canonical run; read-only Git blob, current source, HTML and validation receipt comparisons. No test/build/checkout/push was run by this capture.',
  gate: {runId, status: result.status, startedAt: result.startedAt, completedAt: result.completedAt, elapsedMs: result.elapsedMs, launchCommit: result.commit, launchWorkingTreeDirty: result.workingTreeDirty, launchBranch: result.branch, capturedStateSha256: result.stateSha256, initialSourceDigest: result.sourceDigest, finalSourceDigest: result.finalSourceDigest, sourceChangedDuringRun: result.sourceChangedDuringRun, steps: result.steps.map(({id, gate, status, exitCode, elapsedMs}) => ({id, gate, status, exitCode, elapsedMs}))},
  contentBinding: {
    candidateCommit: candidate, codeCommit, expectedSourceDigest: expectedDigest,
    manifestFileCount: Object.keys(initial.files).length,
    candidateCanonicalSourceDigest: committedManifest.digest,
    candidateCanonicalSourceFileCount: paths.length,
    candidateMatchesRunManifest: mismatchedPaths.length === 0 && committedManifest.digest === initial.digest,
    candidateSourceMismatches: mismatchedPaths,
    codeCommitMatchesCandidateSourceBlobs: codeBlobDifferences.length === 0,
    codeCommitSourceBlobDifferences: codeBlobDifferences,
    launchCommitSourceBlobDifferences: launchBlobDifferences,
    currentSourceDigest: current.digest,
    currentMatchesRunManifest: current.digest === initial.digest,
    executionState: {candidateStateSha256, currentStateSha256, launchCommitStateSha256: stateAt(result.commit), candidateMatchesCapturedState: candidateStateSha256 === result.stateSha256, currentMatchesCapturedState: currentStateSha256 === result.stateSha256, note: 'Execution recovery documents are outside the canonical source manifest. Their state hashes are compared separately; source-content equality is not full-tree or exact-HEAD equality.'},
    provenanceNote: 'The local run was launched at the recorded launchCommit with a dirty working tree. A later Git commit contains the exact tested source content. This content binding does not rename the local run HEAD or substitute for exact-commit GitHub CI.'
  },
  archive: copied,
  candidateManifest: bind(resolve(directory, 'candidate-source-manifest.json')),
  requiredValidation: {count: evidence.length, currentPass: evidence.filter(x => x.status === 'CURRENT_PASS').length, note: 'Current source-bound receipts captured after completion. For a failed or cancelled run, successful individual receipts do not imply completion of every gate step.', entries: evidence},
  html,
  observedGit: gitSnapshot(root),
  notCovered: ['No browser journey is executed here.', 'No physical phone, GPU or robot acceptance.', 'No merge, publication or owner acceptance.', 'GitHub CI is recorded separately by exact commit/run.']
};
writeJSON('local-gate-binding.json', record);
console.log(JSON.stringify({status: result.status, launchCommit: result.commit, manifest: initial.digest, candidate: candidate, candidateMatchesRunManifest: record.contentBinding.candidateMatchesRunManifest, codeCommitMatchesCandidate: codeBlobDifferences.length === 0, currentMatches: current.digest === initial.digest, requiredValidation: record.requiredValidation.currentPass + '/' + evidence.length, htmlMatches: html.every(file => file.matchesExpected), binding: bind(resolve(directory, 'local-gate-binding.json'))}, null, 2));
