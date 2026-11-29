import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync, readdirSync, existsSync, realpathSync, statSync} from 'node:fs';
import {dirname, isAbsolute, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const STATE_PATH = 'docs/execution/current.yaml';
export const SHA = /^[a-f0-9]{40}$/;
export const SHA256 = /^[a-f0-9]{64}$/;
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const readJSON = (root, path) => JSON.parse(readFileSync(safePath(root, path), 'utf8'));

export function safePath(root, path) {
  if (typeof path !== 'string' || !path || isAbsolute(path) || path.includes('\\') || path.split('/').some(p => p === '..' || p === '.' || !p)) {
    throw new Error('Require a normalized repository-relative path: ' + String(path));
  }
  const full = resolve(root, path);
  const rel = relative(resolve(root), full);
  if (rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel)) throw new Error('Path escapes repository: ' + path);
  if (existsSync(full)) {
    const actual = relative(realpathSync(root), realpathSync(full));
    if (actual.startsWith('..' + sep) || actual === '..' || isAbsolute(actual)) throw new Error('Symlink escapes repository: ' + path);
  }
  return full;
}

export function readState(root = ROOT) {
  // JSON is the deliberately restricted YAML subset: no executable tags,
  // implicit dates, aliases or parser dependency in recovery tooling.
  return readJSON(root, STATE_PATH);
}

export function validateState(state) {
  const errors = [];
  if (state.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (state.repository !== 'spikeal8-maker/asa-robotics-studio') errors.push('unexpected Studio repository');
  if (state.development_policy?.mode !== 'direct_main') errors.push('development mode must remain direct_main');
  if (!state.task?.id || !state.task?.goal || !['in_progress', 'ready_for_review', 'completed', 'blocked'].includes(state.task?.status)) errors.push('selected task is invalid');
  if (!state.task?.owner_authorization?.source || !state.task?.owner_authorization?.summary) errors.push('owner instruction provenance is missing');
  if (!Array.isArray(state.blocking)) errors.push('blocking must be an array');
  for (const blocker of state.blocking || []) {
    if (!blocker.id || !['execution_blocker', 'acceptance_blocker', 'deployment_blocker'].includes(blocker.kind)) errors.push('blocker requires id and explicit kind');
    if (!Array.isArray(blocker.blocks) || !blocker.blocks.length || blocker.blocks.some(x => typeof x !== 'string' || !x)) errors.push('blocker requires blocked actions');
    if (!blocker.reason) errors.push('blocker requires a reason');
  }
  if (!Array.isArray(state.program?.slices) || !state.program.slices.length) errors.push('program slices are missing');
  const seen = new Set();
  for (const slice of state.program?.slices || []) {
    if (!slice.id || seen.has(slice.id)) errors.push('slice IDs must be present and unique');
    seen.add(slice.id);
    if (!slice.goal || !['pending', 'in_progress', 'ready_for_review', 'completed', 'blocked'].includes(slice.status)) errors.push('invalid bounded slice: ' + slice.id);
  }
  const known = state.gates?.last_known;
  if (!known || typeof known !== 'object' || Array.isArray(known)) errors.push('gates.last_known must be an object');
  for (const [gate, record] of Object.entries(known || {})) {
    if (!SHA.test(record.commit || '') || !['success', 'failure', 'cancelled', 'timed_out', 'action_required', 'neutral', 'skipped'].includes(record.conclusion)) errors.push('invalid exact-SHA CI record: ' + gate);
    if (!Number.isSafeInteger(record.runId) || record.runId <= 0) errors.push('CI record requires workflow run ID: ' + gate);
  }
  return errors;
}

export function matchingBlockers(state, {scope = 'studio', action = 'edit'} = {}) {
  return (state.blocking || []).filter(blocker => {
    const scopeMatches = !blocker.scope || blocker.scope === 'studio' || scope === 'studio' || blocker.scope === scope;
    const taskMatches = !blocker.task_id || blocker.task_id === state.task.id;
    const actionMatches = !Array.isArray(blocker.blocks) || blocker.blocks.includes(action) || blocker.blocks.includes('*');
    return scopeMatches && taskMatches && actionMatches;
  });
}

export function runGit(root, args, options = {}) {
  const result = spawnSync('git', ['-C', root, ...args], {encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024, ...options});
  return {ok: !result.error && result.status === 0, output: result.stdout?.trim() || '', error: result.error?.message || result.stderr?.trim() || '', exitCode: result.status};
}

export function gitSnapshot(root = ROOT) {
  const value = args => {const r = runGit(root, args); return r.ok && r.output ? r.output : null;};
  const head = value(['rev-parse', 'HEAD']);
  const branch = value(['branch', '--show-current']);
  const originMain = value(['rev-parse', '--verify', 'refs/remotes/origin/main']);
  const status = spawnSync('git', ['-C', root, 'status', '--porcelain=v1', '-z', '--untracked-files=all'], {encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024});
  const dirty = [];
  if (status.status === 0 && status.stdout) {
    const all = status.stdout.split('\0');
    for (let i = 0; i < all.length; i++) {
      const entry = all[i];
      if (!entry) continue;
      dirty.push({status: entry.slice(0, 2), path: entry.slice(3)});
      if (/[RC]/.test(entry.slice(0, 2))) i++;
    }
  }
  let divergence = null;
  if (head && originMain) {
    const r = runGit(root, ['rev-list', '--left-right', '--count', 'HEAD...refs/remotes/origin/main']);
    if (r.ok && /^\d+\s+\d+$/.test(r.output)) {
      const [localOnly, remoteOnly] = r.output.split(/\s+/).map(Number);
      divergence = {localOnly, remoteOnly};
    }
  }
  return {head, branch, originMain, divergence, dirtyPaths: status.status === 0 ? dirty : null};
}

export function remoteSnapshot(root = ROOT) {
  const r = runGit(root, ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'], {env: {...process.env, GIT_TERMINAL_PROMPT: '0'}});
  const head = r.ok ? r.output.split(/\s+/)[0] : null;
  return SHA.test(head || '') ? {status: 'OBSERVED', head, observedAt: new Date().toISOString()} : {status: 'UNAVAILABLE', head: null, reason: 'origin/main could not be read; credentials, access or connectivity must be restored'};
}

export function readRemoteReceipt(root, path, expectedSha256, now = Date.now()) {
  if (!SHA256.test(expectedSha256 || '')) throw new Error('--remote-receipt requires the independently recorded --receipt-sha256');
  const bytes = readFileSync(safePath(root, path));
  if (sha256(bytes) !== expectedSha256) throw new Error('Remote receipt checksum differs from the recorded helper response');
  const receipt = JSON.parse(bytes);
  const origin = runGit(root, ['remote', 'get-url', 'origin']);
  if (!origin.ok || receipt.remote_url !== origin.output) throw new Error('Remote receipt names a different origin');
  if (!SHA.test(receipt.commit_sha || '') || !receipt.method || receipt.checkout_path !== realpathSync(root)) throw new Error('Remote receipt is incomplete or belongs to another checkout');
  const age = now - Date.parse(receipt.observed_at);
  if (!Number.isFinite(age) || age < -60000 || age > 60 * 60 * 1000) throw new Error('Remote receipt is not a fresh observation (one-hour limit)');
  return {status: 'EXTERNAL_RECEIPT', head: receipt.commit_sha, observedAt: receipt.observed_at, method: receipt.method, receiptSha256: expectedSha256, note: 'Authenticated helper observation supplied by the controller; this script did not make a network request.'};
}

export function sourceManifest(root = ROOT) {
  const files = {};
  const include = path => {
    if (/^assets\/validation\//.test(path) || /^qa\/.*\.(json|png|jpg|svg|log|html)$/.test(path) && !path.startsWith('qa/fixtures/')) return false;
    return true;
  };
  const add = path => {
    if (path === 'assets/validation' || path.split('/').includes('__pycache__')) return;
    const full = safePath(root, path);
    if (!existsSync(full)) return;
    const info = statSync(full);
    if (info.isDirectory()) {
      for (const entry of readdirSync(full).sort()) add(path + '/' + entry);
    } else if (info.isFile() && include(path)) files[path] = sha256(readFileSync(full));
  };
  for (const path of ['src', 'assets', 'qa', 'scripts', '.github/workflows', 'build.mjs', 'package.json', 'package-lock.json', 'requirements-qa.txt', 'AGENTS.md', 'CONTRIBUTING.md', 'START_HERE_FOR_AI.md', 'docs/delivery']) add(path);
  const ordered = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  return {algorithm: 'sha256', digest: sha256(JSON.stringify(ordered)), files: ordered};
}

export function resolveContext(root, {scope = 'studio', path = null} = {}) {
  const registry = readJSON(root, 'docs/delivery/surfaces.json');
  const matches = path ? registry.surfaces.filter(s => s.paths.some(prefix => path === prefix || path.startsWith(prefix.endsWith('/') ? prefix : prefix + '/'))) : registry.surfaces.filter(s => scope === 'studio' || s.id === scope);
  if (!matches.length) throw new Error('Unmapped path or unknown scope; use --scope studio and add a precise surface before editing');
  return {scope: path ? matches.map(s => s.id).join(',') : scope, surfaces: matches, readFirst: ['AGENTS.md', 'START_HERE_FOR_AI.md', STATE_PATH]};
}

export function recoverySnapshot(root = ROOT, {scope = 'studio', action = 'edit', offline = false, remoteReceipt = null, receiptSha256 = null} = {}) {
  if (scope !== 'studio') resolveContext(root, {scope});
  const state = readState(root);
  const errors = validateState(state);
  const git = gitSnapshot(root);
  if (offline && remoteReceipt) throw new Error('--offline and --remote-receipt are mutually exclusive');
  const remote = remoteReceipt ? readRemoteReceipt(root, remoteReceipt, receiptSha256) : offline ? {status: 'NOT_RUN', head: null, reason: 'explicit --offline diagnostic'} : remoteSnapshot(root);
  const blockers = matchingBlockers(state, {scope, action});
  const reasons = [...errors];
  if (!git.head || !git.branch || git.dirtyPaths === null) reasons.push('Git working state is unavailable or detached');
  if (git.dirtyPaths?.length) reasons.push('Existing changes must be classified and preserved before a new bounded slice');
  if (!['OBSERVED', 'EXTERNAL_RECEIPT'].includes(remote.status)) reasons.push('A fresh remote snapshot is unavailable');
  if (remote.head && git.originMain !== remote.head) reasons.push('origin/main tracking ref is stale; fetch and inspect before changes');
  if (git.divergence?.remoteOnly) reasons.push('Working history does not include current origin/main');
  if (blockers.length) reasons.push('An applicable blocker prevents ' + action);
  const mode = reasons.length ? 'RECOVERY_REQUIRED' : 'SAFE_TO_START';
  return {schemaVersion: 1, mode, scope, action, task: state.task, git, remote, blockers, reasons, safeAction: mode === 'SAFE_TO_START' ? 'Begin only the selected bounded slice; this is not release or deployment authorization.' : 'Read the listed diff/remote/blocker evidence, restore the snapshot, and preserve existing work. Do not blindly repeat an interrupted mutation.', ci: {status: Object.keys(state.gates.last_known).length ? 'RECORDED_REQUIRES_REMOTE_VERIFICATION' : 'NOT_RUN', lastKnown: state.gates.last_known}};
}

export function parseArgs(args) {
  const result = {scope: 'studio', action: 'edit', plannedPaths: []};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (['--check', '--json', '--offline', '--verify-plan', '--require-github'].includes(key)) result[key.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = true;
    else if (['--scope', '--action', '--path', '--diff-base', '--planned-path', '--root', '--remote-receipt', '--receipt-sha256'].includes(key)) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error('Missing value for ' + key);
      if (key === '--planned-path') result.plannedPaths.push(value);
      else result[key.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    } else throw new Error('Unknown option: ' + key);
  }
  if (result.check && result.verifyPlan) throw new Error('--check and --verify-plan are mutually exclusive');
  return result;
}

export function renderSnapshot(snapshot) {
  return [snapshot.mode, 'TASK: ' + snapshot.task.id + ' (' + snapshot.task.status + ')', 'BRANCH: ' + snapshot.git.branch, 'HEAD: ' + snapshot.git.head, 'ORIGIN_MAIN_TRACKING: ' + snapshot.git.originMain, 'REMOTE: ' + snapshot.remote.status + ' ' + (snapshot.remote.head || ''), 'CI: ' + snapshot.ci.status, 'DIRTY_PATHS: ' + (snapshot.git.dirtyPaths?.length ?? 'UNKNOWN'), ...(snapshot.git.dirtyPaths || []).map(x => '  ' + x.status + ' ' + x.path), ...snapshot.reasons.map(x => 'REASON: ' + x), 'SAFE_ACTION: ' + snapshot.safeAction].join('\n') + '\n';
}

export function redact(text, env = process.env) {
  let output = String(text).replace(/https?:\/\/[^\s/@]+:[^\s/@]+@/g, 'https://[REDACTED]@').replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[REDACTED]');
  for (const [name, secret] of Object.entries(env)) if (/(TOKEN|SECRET|PASSWORD|CREDENTIAL|API_KEY)/i.test(name) && typeof secret === 'string' && secret.length >= 8) output = output.split(secret).join('[REDACTED]');
  return output;
}

export function verifyReport(root, path) {
  const report = readJSON(root, path);
  if (report.failed !== undefined && report.failed !== 0 || report.gates?.passed === false) throw new Error('Failed evidence: ' + path);
  const success = Number.isInteger(report.passed) && report.passed > 0 && report.failed === 0 || report.passed === true || report.gates?.passed === true;
  if (!success) throw new Error('Evidence has no explicit successful result: ' + path);
  const sources = report.sourceSha256 || report.sourceHashes;
  if (!sources || typeof sources !== 'object' || Array.isArray(sources) || !Object.keys(sources).length) throw new Error('Evidence has no source manifest: ' + path);
  for (const [source, digest] of Object.entries(sources)) if (!SHA256.test(digest) || sha256(readFileSync(safePath(root, source))) !== digest) throw new Error('Stale evidence: ' + path + ' → ' + source);
  return {path, checks: report.passed ?? null, sourceCount: Object.keys(sources).length, sha256: sha256(readFileSync(safePath(root, path)))};
}

export async function githubChecks(root, state, {required = false, env = process.env, fetchImpl = fetch} = {}) {
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!token) {
    if (required || env.CI === 'true') throw new Error('GitHub credentials are required for remote governance in CI');
    return {status: 'NOT_RUN', reason: 'No GitHub credential; local governance only'};
  }
  const get = async suffix => {
    const response = await fetchImpl('https://api.github.com/repos/' + state.repository + suffix, {headers: {Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}, signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error('GitHub remote check HTTP ' + response.status + ' for ' + suffix);
    return response.json();
  };
  const main = await get('/branches/main');
  if (!SHA.test(main.commit?.sha || '')) throw new Error('GitHub main did not return a commit');
  const records = [];
  for (const [gate, record] of Object.entries(state.gates.last_known)) {
    const run = await get('/actions/runs/' + record.runId);
    if (run.head_sha !== record.commit || run.conclusion !== record.conclusion) throw new Error('Recorded CI contradicts GitHub: ' + gate);
    records.push({gate, runId: run.id, commit: run.head_sha, conclusion: run.conclusion});
  }
  const local = gitSnapshot(root);
  if (env.CI === 'true' && env.GITHUB_SHA && local.head !== env.GITHUB_SHA) throw new Error('CI checkout does not match GITHUB_SHA');
  return {status: 'VERIFIED', observedAt: new Date().toISOString(), main: main.commit.sha, recordedRuns: records, currentRun: env.GITHUB_RUN_ID || null, currentRunConclusion: 'NOT_YET_KNOWN'};
}
