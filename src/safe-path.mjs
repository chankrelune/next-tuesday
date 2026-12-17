import { resolve, sep } from 'node:path';

export function confinePath(target, baseDir = process.cwd()) {
  if (typeof target !== 'string' || !target || target.includes('\0')) {
    throw new TypeError('Invalid file path');
  }
  const root = resolve(baseDir);
  const full = resolve(root, target);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new RangeError('Path escapes working directory');
  }
  return full;
}
