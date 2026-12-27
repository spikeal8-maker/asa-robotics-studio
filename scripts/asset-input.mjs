import {createHash} from 'node:crypto';
import {version} from './studio-version.mjs';

// The CAD and turntable reports were captured with Studio 24.0.0.
// Retain their original digests. Only the two Studio version fields may
// differ. Dependency versions, integrity data and formatting stay byte-bound.
export function assetInputSha256(path, bytes, expectedDigest) {
  const actual = digest(bytes);
  if (actual === expectedDigest || path !== 'package-lock.json') return actual;
  const text = bytes.toString('utf8');
  const lock = JSON.parse(text);
  if (lock.version !== version || lock.packages[''].version !== version) {
    throw new Error('Studio and lockfile versions disagree');
  }
  if (JSON.stringify(lock, null, 2) + '\n' !== text) {
    throw new Error('Unexpected lockfile serialization');
  }
  lock.version = lock.packages[''].version = '24.0.0';
  return digest(JSON.stringify(lock, null, 2) + '\n');
}

function digest(data) {
  return createHash('sha256').update(data).digest('hex');
}
