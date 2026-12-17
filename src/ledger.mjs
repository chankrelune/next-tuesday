import { fingerprint, atomicJson, readJson } from './store.mjs';
import { join } from 'node:path';

export function evidenceFile(folder, index) {
  if (!Number.isInteger(index) || index < 0) {
    throw new Error('Invalid index');
  }
  return join(folder, String(index).padStart(6, '0') + '.json');
}

export function record(folder, index, parent, result) {
  const file = evidenceFile(folder, index);
  const row = { index, parent, result };
  const digest = fingerprint(row);

  const previous = readJson(file);
  if (previous !== null) {
    if (
      previous.digest !== digest ||
      fingerprint({ index: previous.index, parent: previous.parent, result: previous.result }) !== digest
    ) {
      throw new Error('Evidence conflict');
    }
  } else {
    atomicJson(file, { ...row, digest });
  }

  return digest;
}
