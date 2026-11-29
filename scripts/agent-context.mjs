import {ROOT, parseArgs, readState, resolveContext} from './workflow-lib.mjs';
try {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root || ROOT;
  const context = resolveContext(root, args);
  const state = readState(root);
  const result = {...context, task: state.task, blocking: state.blocking, gates: state.gates};
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error('agent:context FAIL: ' + error.message);
  process.exitCode = 1;
}
