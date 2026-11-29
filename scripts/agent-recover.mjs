import {ROOT, parseArgs, recoverySnapshot, renderSnapshot} from './workflow-lib.mjs';
try {
  const args = parseArgs(process.argv.slice(2));
  const snapshot = recoverySnapshot(args.root || ROOT, args);
  console.log(args.json ? JSON.stringify(snapshot, null, 2) : renderSnapshot(snapshot).trimEnd());
  if (args.check && snapshot.mode !== 'SAFE_TO_START') process.exitCode = 2;
} catch (error) {
  console.error('agent:recover FAIL: ' + error.message);
  process.exitCode = 1;
}
