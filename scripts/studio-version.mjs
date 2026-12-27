import {readFileSync} from 'node:fs';

const read = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
export const {version} = read('package.json');
if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)) {
  throw new Error('Invalid Studio version in package.json');
}
const lock = read('package-lock.json');
if (lock.version !== version || lock.packages[''].version !== version) {
  throw new Error('Run npm install --package-lock-only to sync the Studio version');
}
export const revision = Number(version.split('.')[0]);
export const release = 'v' + version.replace(/^(\d+)\.0\.0$/, '$1');
export const filename = 'ASA-Robotics-Studio-' + release + '.html';
