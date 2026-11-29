import {spawnSync} from 'node:child_process';
import {readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {ROOT, runGit} from './workflow-lib.mjs';
const whitespace = runGit(ROOT, ['diff', '--check']);
if (!whitespace.ok) {
  console.error(whitespace.output || whitespace.error);
  process.exit(1);
}
const files = [];
function visit(path) {
  for (const name of readdirSync(path).sort()) {
    if (name === '__pycache__') continue;
    const full = join(path, name);
    if (statSync(full).isDirectory()) visit(full);
    else if (/\.(mjs|js)$/.test(name)) files.push(full);
  }
}
for (const directory of ['src', 'scripts', 'qa']) visit(join(ROOT, directory));
files.push(join(ROOT, 'build.mjs'));
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], {cwd: ROOT, encoding: 'utf8'});
  if (result.status !== 0) {
    console.error(relative(ROOT, file) + ': ' + (result.stderr || result.error?.message));
    process.exit(1);
  }
}
console.log(JSON.stringify({status: 'PASS', whitespace: 'git diff --check', parsedJavaScriptFiles: files.length, typecheck: 'NOT_APPLICABLE: JavaScript project; this is a syntax check, not a TypeScript check'}));
