import { existsSync, readdirSync } from 'node:fs';
import { evidenceFile } from './ledger.mjs';
import { readJson, fingerprint } from './store.mjs';

export function inspectChain(folder) {
  const rows = [];
  let parent = null;
  let index = 0;

  while (true) {
    const entry = readJson(evidenceFile(folder, index));
    if (entry === null) break;
    if (
      entry.index !== index ||
      entry.parent !== parent ||
      entry.digest !== fingerprint({ index, parent, result: entry.result })
    ) {
      throw new Error('Broken chain at ' + index);
    }

    rows.push(entry.result);
    parent = entry.digest;
    index++;
  }

  if (existsSync(folder)) {
    const files = readdirSync(folder).filter((name) => /^\d{6}\.json$/.test(name));
    if (files.length !== index) throw new Error('Non-contiguous ledger');
  }
  return { index, parent, rows };
}
