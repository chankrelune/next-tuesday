import { atomicJson, readJson, fingerprint } from './store.mjs';

export async function once(file, input, produce) {
  const key = fingerprint(input);
  const saved = readJson(file);
  if (saved && (saved.key !== key || fingerprint(saved.value) !== saved.digest)) {
    throw new Error('Conflicting job');
  }
  if (saved) return saved.value;
  const value = await produce();
  atomicJson(file, { key, value, digest: fingerprint(value) });
  return value;
}
