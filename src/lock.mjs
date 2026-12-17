import { join } from 'node:path';
import { mkdirSync, readdirSync, renameSync, unlinkSync, rmdirSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { running } from './running.mjs';
import { atomicJson, readJson } from './store.mjs';

const marker = /^[a-f0-9-]{36}\.json$/;
function markers(slot) {
  try {
    return readdirSync(slot);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}
function clearMarker(folder, name) {
  try {
    unlinkSync(join(folder, name));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  // A racing owner may already have installed a new, nonempty directory.
  try {
    rmdirSync(folder);
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
  }
}
function reap(slot) {
  const names = markers(slot);
  if (!names.length) return;
  if (names.length !== 1 || !marker.test(names[0])) throw new Error('Unrecognized writer marker');
  const [name] = names;
  const previous = readJson(join(slot, name));
  if (!previous) return;
  if (previous.key + '.json' !== name || !Number.isSafeInteger(previous.pid) || previous.pid < 1) {
    throw new Error('Invalid writer identity');
  }
  if (running(previous.pid)) throw new Error('A worker is already active in this campaign');
  clearMarker(slot, name);
}

// Claim a slot by atomically installing a nonempty directory. A contender
// cleaning up a dead process can only unlink the exact marker it observed.
// This excludes concurrent writers on local POSIX filesystems, not on NFS.
export function lock(folder) {
  if (existsSync(join(folder, 'owner.json')))
    throw new Error('Use the previous engine for this campaign');
  const slot = join(folder, 'writer');
  reap(slot);
  const key = randomUUID();
  const temp = join(folder, '.writer-' + key);
  const name = key + '.json';
  mkdirSync(temp, { mode: 0o700 });
  try {
    atomicJson(join(temp, name), { pid: process.pid, key });
    renameSync(temp, slot);
  } catch (error) {
    clearMarker(temp, name);
    if (['EEXIST', 'ENOTEMPTY'].includes(error.code))
      throw new Error('A worker is already active in this campaign');
    throw error;
  }
  return () => clearMarker(slot, name);
}
