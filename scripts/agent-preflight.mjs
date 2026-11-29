import {ROOT, parseArgs, readState, validateState, recoverySnapshot, resolveContext, runGit, gitSnapshot, safePath, githubChecks} from './workflow-lib.mjs';
import {validateGovernance} from './validate-governance.mjs';
try {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root || ROOT;
  const state = readState(root);
  validateGovernance(root);
  const errors = validateState(state);
  if (errors.length) throw new Error(errors.join('; '));
  const context = resolveContext(root, args);
  for (const path of args.plannedPaths) safePath(root, path);
  if (args.verifyPlan) {
    if (!args.diffBase || !args.plannedPaths.length) throw new Error('--verify-plan requires --diff-base and the complete --planned-path list');
    const ancestor = runGit(root, ['merge-base', '--is-ancestor', args.diffBase, 'HEAD']);
    if (!ancestor.ok) throw new Error('--diff-base is not a known ancestor');
    const changed = runGit(root, ['diff', '--name-only', args.diffBase, 'HEAD']);
    if (!changed.ok) throw new Error('Cannot inspect committed diff');
    const working = gitSnapshot(root);
    if (!working.dirtyPaths) throw new Error('Cannot inspect working diff');
    const paths = [...new Set([...changed.output.split('\n').filter(Boolean), ...working.dirtyPaths.map(x => x.path)])];
    const unexpected = paths.filter(path => !args.plannedPaths.includes(path));
    console.log(JSON.stringify({mode: unexpected.length ? 'PLAN_INVALID' : 'PLAN_VALID', context, paths, unexpected, integrationReady: false, releaseReady: false, note: 'Scope validation only: does not clear recovery, blockers, CI, review or deployment authorization.'}, null, 2));
    if (unexpected.length) process.exitCode = 2;
  } else {
    const selectedScope = args.path && context.surfaces.length === 1 ? context.surfaces[0].id : args.scope;
    const snapshot = recoverySnapshot(root, {...args, scope: selectedScope});
    const github = args.offline ? {status: 'NOT_RUN', reason: 'explicit offline diagnostic'} : await githubChecks(root, state, {required: args.requireGithub});
    console.log(JSON.stringify({...snapshot, context, github, plannedPaths: args.plannedPaths}, null, 2));
    if (args.check && snapshot.mode !== 'SAFE_TO_START') process.exitCode = 2;
  }
} catch (error) {
  console.error('agent:preflight FAIL: ' + error.message);
  process.exitCode = 1;
}
