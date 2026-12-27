import {filename, release, version} from '../scripts/studio-version.mjs';
import {readFileSync, readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {ROOT, sha256, safePath} from './workflow-lib.mjs';
import {verifyStandaloneEvidence} from './standalone-evidence.mjs';
try {
  const html = readFileSync(safePath(ROOT, 'main.html'));
  if (html.length < 1_000_000 || html.length > 25 * 1024 * 1024) throw new Error('Unexpected standalone size');
  const copies = ['dist/index.html', 'dist/ASA-Robotics-Studio.html', 'dist/'+filename];
  for (const path of copies) if (!html.equals(readFileSync(safePath(ROOT, path)))) throw new Error('Different HTML copy: ' + path);
  if (readdirSync(safePath(ROOT, 'dist')).some(path => path.startsWith('__qa-'))) throw new Error('Temporary browser harness remains in dist');
  const text = html.toString('utf8');
  if (!text.includes('<title>ASA Robotics Studio · ' + release + '</title>') ||
      !text.includes('<meta name="application-version" content="' + version + '">')) {
    throw new Error('Studio HTML version does not match package.json');
  }
  if (/<script\b[^>]*\bsrc\s*=/i.test(text)) throw new Error('Standalone HTML requires an external script');
  const payload = text.match(/<script\b[^>]*id="asa-payload-v15"[^>]*data-sha256="([a-f0-9]{64})"[^>]*>([^<]+)<\/script>/);
  if (!payload || sha256(gunzipSync(Buffer.from(payload[2].trim(), 'base64'))) !== payload[1]) throw new Error('Payload integrity failed');
  const binding=verifyStandaloneEvidence(ROOT,html,payload[1],{requireCommitted:process.env.CI==='true'});
  console.log(JSON.stringify({status: 'PASS', bytes: html.length, sha256: sha256(html), identicalCopies: ['main.html', ...copies], externalScripts: false, ...binding}));
} catch (error) {
  console.error('standalone FAIL: ' + error.message);
  process.exitCode = 1;
}
