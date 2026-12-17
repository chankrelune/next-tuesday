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

  return { index, parent, rows };
}
