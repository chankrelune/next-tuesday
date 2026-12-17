import { join } from 'node:path';
import { writeFileSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { running } from './running.mjs';
import { readJson } from './store.mjs';

// One writer per campaign. A crashed worker cannot keep a run locked forever.
export function lock(folder) {
  const file = join(folder, 'owner.json');
  const key = randomUUID();
  const previous = readJson(file);
  if (previous) {
    if (running(previous.pid)) throw new Error('A worker is already active in this campaign');
    unlinkSync(file);
  }
  writeFileSync(file, JSON.stringify({ pid: process.pid, key }), {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
  return () => {
    if (readJson(file)?.key === key) unlinkSync(file);
  };
}
