import {revision, version} from './studio-version.mjs';
import {spawnSync} from 'node:child_process';
import {readJSON, verifyReport, sourceManifest, sha256} from './workflow-lib.mjs';

export const STANDALONE_REPORT = 'assets/validation/standalone-v17.json';

export function buildEvidence(root, html, payloadSha256) {
  const source = sourceManifest(root);
  return {
    revision, version, passed: true, failed: 0,
    method: 'Build output bound to the complete canonical source manifest; generated HTML and validation output excluded from inputs',
    sourceDigest: source.digest, sourceSha256: source.files,
    htmlSha256: sha256(html), htmlBytes: Buffer.byteLength(html), payloadSha256,
  };
}

export function verifyStandaloneEvidence(root, html, payloadSha256, {requireCommitted = false} = {}) {
  verifyReport(root, STANDALONE_REPORT);
  const report = readJSON(root, STANDALONE_REPORT);
  const current = sourceManifest(root);
  if (report.sourceDigest !== current.digest || JSON.stringify(report.sourceSha256) !== JSON.stringify(current.files)) {
    throw new Error('Standalone build inputs differ from the complete current source manifest');
  }
  if (report.htmlSha256 !== sha256(html) || report.htmlBytes !== html.length || report.payloadSha256 !== payloadSha256) {
    throw new Error('Standalone HTML differs from the source-bound build output');
  }
  if (requireCommitted) {
    const committed = spawnSync('git', ['-C', root, 'show', 'HEAD:main.html'], {maxBuffer: 30 * 1024 * 1024});
    if (committed.status !== 0 || !committed.stdout.equals(html)) {
      throw new Error('Rebuilt main.html differs from the committed delivery artifact');
    }
  }
  return {sourceDigest: current.digest, sourceCount: Object.keys(current.files).length, committedArtifact: requireCommitted ? 'MATCH' : 'CHECKED_BY_CI'};
}
