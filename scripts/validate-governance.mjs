import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {ROOT, readState, validateState, readJSON, safePath, sha256, githubChecks, parseArgs} from './workflow-lib.mjs';
import {expandGate} from './run-gate.mjs';

export function validateGovernance(root = ROOT) {
  const state = readState(root);
  const errors = validateState(state);
  const contract = readJSON(root, 'docs/delivery/gates.json');
  const pkg = readJSON(root, 'package.json');
  for (const [name, command] of Object.entries(contract.commands)) if (pkg.scripts[name] !== command) errors.push('Canonical command differs: ' + name);
  for (const name of Object.keys(contract.gates)) {
    try {expandGate(contract, name);} catch (error) {errors.push(error.message);}
  }
  const provenance = readJSON(root, 'assets/asa-lab-v17/governance/provenance.json');
  if (provenance.commit !== state.repositories?.upstreamRules?.commit || provenance.repository !== state.repositories?.upstreamRules?.repository) errors.push('Upstream rules pin differs from canonical state');
  if (!provenance.files?.length) errors.push('Upstream policy snapshots are missing');
  for (const file of provenance.files || []) {
    try {
      const bytes = readFileSync(safePath(root, file.localPath));
      const blob = createHash('sha1').update(Buffer.from('blob ' + bytes.length + '\0')).update(bytes).digest('hex');
      if (sha256(bytes) !== file.sha256 || blob !== file.gitBlobSha) errors.push('Altered upstream source snapshot: ' + file.upstreamPath);
    } catch (error) {errors.push(error.message);}
  }
  const registry = readJSON(root, 'docs/delivery/surfaces.json');
  const seen = new Set();
  for (const surface of registry.surfaces || []) {
    if (!surface.id || seen.has(surface.id) || !surface.paths?.length || !surface.tests?.length || !surface.invariants?.length) errors.push('Invalid surface: ' + surface.id);
    seen.add(surface.id);
    for (const path of surface.read || []) if (!existsSync(safePath(root, path))) errors.push('Missing context document: ' + path);
  }
  for (const path of ['AGENTS.md', 'START_HERE_FOR_AI.md', 'docs/delivery/AGENT_CHANGE_WORKFLOW.md', 'docs/delivery/ASA_LAB_RULES_ADAPTATION.md']) {
    const text = readFileSync(safePath(root, path), 'utf8');
    if (!text.includes('current.yaml')) errors.push('Policy does not point to canonical state: ' + path);
  }
  const workflow = readFileSync(safePath(root, '.github/workflows/studio-gates.yml'), 'utf8');
  if (!/^\s+run: npm run gate:repository\s*$/m.test(workflow)) errors.push('CI must invoke the canonical repository gate');
  if (/run:.*(?:npm test|node --test|node build\.mjs)/.test(workflow)) errors.push('CI duplicates part of the gate instead of invoking its canonical definition');
  if (!workflow.includes('if: always()') || !workflow.includes('include-hidden-files: true') || !workflow.includes('.openai/.local/gates/')) errors.push('CI must preserve failed and successful gate evidence');
  if (!workflow.includes('GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}')) errors.push('CI must provide a token for remote governance');
  if (errors.length) throw new Error(errors.join('\n'));
  return {state, upstreamSources: provenance.files.length, surfaces: seen.size, commands: Object.keys(contract.commands).length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const root = args.root || ROOT;
    const result = validateGovernance(root);
    const remote = await githubChecks(root, result.state, {required: args.requireGithub});
    console.log(JSON.stringify({status: 'PASS', scope: remote.status === 'VERIFIED' ? 'local-and-remote-governance' : 'local-governance', task: result.state.task.id, upstreamSources: result.upstreamSources, surfaces: result.surfaces, canonicalCommands: result.commands, github: remote}, null, 2));
  } catch (error) {
    console.error('control-plane:check FAIL: ' + error.message);
    process.exitCode = 1;
  }
}
