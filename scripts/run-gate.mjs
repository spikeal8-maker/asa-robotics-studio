import {spawn} from 'node:child_process';
import {mkdirSync, writeFileSync, appendFileSync} from 'node:fs';
import {resolve, relative, isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {StringDecoder} from 'node:string_decoder';
import {ROOT, readJSON, readState, gitSnapshot, sourceManifest, redact, sha256} from './workflow-lib.mjs';

export function expandGate(definition, name, visiting = []) {
  if (visiting.includes(name)) throw new Error('Cyclic gate definition: ' + [...visiting, name].join(' → '));
  const steps = definition.gates[name];
  if (!Array.isArray(steps) || !steps.length) throw new Error('Unknown or empty gate: ' + name);
  return steps.flatMap(step => {
    if (step.gate) return expandGate(definition, step.gate, [...visiting, name]);
    if (!step.id || !Array.isArray(step.command) || !step.command.length || step.command.some(x => typeof x !== 'string' || !x)) throw new Error('Invalid gate step in ' + name);
    return [{...step, gate: name}];
  });
}

export async function runGate(name, {root = ROOT, logRoot = process.env.ASA_GATE_LOG_DIR, definition = null, env = process.env} = {}) {
  const contract = definition || readJSON(root, 'docs/delivery/gates.json');
  const steps = expandGate(contract, name);
  const startedAt = new Date().toISOString();
  const runId = startedAt.replace(/[:.]/g, '-') + '-' + name + '-' + process.pid;
  const outputRoot = resolve(logRoot || resolve(root, '.openai/.local/gates'));
  const rel = relative(root, outputRoot);
  if (!isAbsolute(rel) && !rel.startsWith('..') && !rel.startsWith('.openai/.local/')) throw new Error('In-repository gate logs must stay under .openai/.local/');
  const directory = resolve(outputRoot, runId);
  mkdirSync(directory, {recursive: true});
  const source = sourceManifest(root);
  const git = gitSnapshot(root);
  const state = readState(root);
  writeFileSync(resolve(directory, 'source-manifest.json'), JSON.stringify(source, null, 2) + '\n');
  const outputPath = resolve(directory, 'output.log');
  const eventPath = resolve(directory, 'events.jsonl');
  writeFileSync(outputPath, '');
  writeFileSync(eventPath, '');
  const event = (type, data = {}) => appendFileSync(eventPath, redact(JSON.stringify({at: new Date().toISOString(), type, ...data}), env) + '\n');
  const print = text => {
    const clean = redact(text, env);
    appendFileSync(outputPath, clean);
    process.stdout.write(clean);
  };
  const results = [];
  let current = null;
  let cancelled = null;
  const killOwnedProcess = child => {
    try {
      if (process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
      else child.kill('SIGTERM');
    } catch { /* Close handler records a finished or interrupted process. */ }
  };
  const stop = signal => {
    cancelled = signal;
    if (current) killOwnedProcess(current);
  };
  const onINT = () => stop('SIGINT');
  const onTERM = () => stop('SIGTERM');
  process.on('SIGINT', onINT);
  process.on('SIGTERM', onTERM);
  event('run-start', {runId, gate: name, commit: git.head, sourceDigest: source.digest, dirty: Boolean(git.dirtyPaths?.length), cache: 'DISABLED', taskId: state.task.id});
  let error = null;
  try {
    for (const step of steps) {
      if (cancelled) break;
      const before = Date.now();
      const args = step.command.slice(1);
      const command = step.command[0] === 'node' ? process.execPath : step.command[0] === 'npm' && process.platform === 'win32' ? 'npm.cmd' : step.command[0];
      print('\n[' + step.gate + '/' + step.id + '] ' + step.command.join(' ') + '\n');
      event('step-start', {id: step.id, gate: step.gate, command: step.command});
      const result = await new Promise(resolveStep => {
        let childError = null;
        let stdoutBytes = 0;
        let stderrBytes = 0;
        let timedOut = false;
        const pending = {stdout: '', stderr: ''};
        const decoders = {stdout: new StringDecoder('utf8'), stderr: new StringDecoder('utf8')};
        current = spawn(command, args, {cwd: root, env: {...env, NX_SKIP_NX_CACHE: 'true'}, stdio: ['ignore', 'pipe', 'pipe'], shell: false, detached: process.platform !== 'win32'});
        const child = current;
        const consume = (kind, chunk) => {
          if (kind === 'stdout') stdoutBytes += chunk.length; else stderrBytes += chunk.length;
          pending[kind] += decoders[kind].write(chunk);
          let end;
          while ((end = pending[kind].indexOf('\n')) !== -1) {
            print(pending[kind].slice(0, end + 1));
            pending[kind] = pending[kind].slice(end + 1);
          }
          // Tests should emit bounded lines. Keep a tail for chunk-spanning secrets.
          if (pending[kind].length > 1024 * 1024) {
            print('[oversized log line omitted; ' + pending[kind].length + ' characters]\n');
            pending[kind] = '';
          }
        };
        child.stdout.on('data', chunk => consume('stdout', chunk));
        child.stderr.on('data', chunk => consume('stderr', chunk));
        child.on('error', failure => {childError = failure.message;});
        const timeout = setTimeout(() => {timedOut = true; killOwnedProcess(child);}, step.timeoutMs || 45 * 60 * 1000);
        child.on('close', (code, signal) => {
          clearTimeout(timeout);
          for (const kind of ['stdout', 'stderr']) {
            pending[kind] += decoders[kind].end();
            if (pending[kind]) print(pending[kind] + '\n');
          }
          current = null;
          resolveStep({id: step.id, gate: step.gate, command: step.command, status: timedOut ? 'TIMEOUT' : cancelled ? 'CANCELLED' : code === 0 && !childError ? 'PASS' : 'FAIL', exitCode: code, signal, error: childError, elapsedMs: Date.now() - before, stdoutBytes, stderrBytes});
        });
      });
      results.push(result);
      event('step-end', result);
      if (result.status !== 'PASS') break;
    }
  } catch (failure) {
    error = failure.message;
    event('runner-error', {message: redact(error, env)});
  } finally {
    process.removeListener('SIGINT', onINT);
    process.removeListener('SIGTERM', onTERM);
  }
  let after = null;
  try {after = sourceManifest(root);} catch (failure) {error ||= failure.message;}
  const sourceChanged = after?.digest !== source.digest;
  const status = cancelled ? 'CANCELLED' : error || sourceChanged || results.length !== steps.length || results.some(x => x.status !== 'PASS') ? 'FAIL' : 'PASS';
  const summary = {schemaVersion: 1, runId, gate: name, status, startedAt, completedAt: new Date().toISOString(), elapsedMs: Date.now() - Date.parse(startedAt), taskId: state.task.id, commit: git.head, branch: git.branch, workingTreeDirty: Boolean(git.dirtyPaths?.length), sourceDigest: source.digest, finalSourceDigest: after?.digest || null, sourceChangedDuringRun: sourceChanged, stateSha256: sha256(JSON.stringify(state)), cache: {used: false, nxSkipNxCache: 'true', note: 'Every listed command executed in this run; dependency download cache is not test-result evidence.'}, steps: results, error: error ? redact(error, env) : null, notRunByThisGate: contract.notRunByThisGate || [], notApplicable: contract.notApplicable || [], gitHubRun: env.GITHUB_RUN_ID ? {id: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT || null, sha: env.GITHUB_SHA || null, conclusion: 'NOT_YET_KNOWN'} : null, logs: {events: 'events.jsonl', output: 'output.log', source: 'source-manifest.json'}};
  writeFileSync(resolve(directory, 'result.json'), redact(JSON.stringify(summary, null, 2), env) + '\n');
  event('run-end', {status, elapsedMs: summary.elapsedMs, sourceChangedDuringRun: sourceChanged});
  print('\n' + name + ': ' + status + (sourceChanged ? ' (source changed during verification)' : '') + '\nEvidence: ' + directory + '\n');
  return {directory, summary};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/run-gate.mjs governance|code|simulation|repository');
    const {summary} = await runGate(process.argv[2]);
    if (summary.status !== 'PASS') process.exitCode = summary.status === 'CANCELLED' ? 130 : 1;
  } catch (error) {
    console.error('gate runner FAIL: ' + redact(error.message));
    process.exitCode = 1;
  }
}
