import {ROOT, readJSON, verifyReport} from './workflow-lib.mjs';
try {
  const definition = readJSON(ROOT, 'docs/delivery/gates.json');
  const reports = definition.requiredEvidence.map(path => verifyReport(ROOT, path));
  console.log(JSON.stringify({status: 'PASS', scope: 'Source-bound automated simulation/render evidence', reports, browserJourney: 'SEPARATE_REQUIRED_REVIEW', physicalDevice: 'NOT_RUN', asaLabDatabase: 'NOT_APPLICABLE'}, null, 2));
} catch (error) {
  console.error('gate:evidence FAIL: ' + error.message);
  process.exitCode = 1;
}
