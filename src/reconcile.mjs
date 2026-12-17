import { openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprint, readJson } from './store.mjs';
import { evidenceFile } from './ledger.mjs';

const maxLine = 256 * 1024;
function finalLine(fd) {
  const { size } = fstatSync(fd);
  if (!size) return null;
  const count = Math.min(size, maxLine);
  const buf = Buffer.alloc(count);
  const n = readSync(fd, buf, 0, count, size - count);
  if (n !== count || buf.at(-1) !== 10)
    throw new Error('Journal ends in a fragment. Preserve the file for review.');
  const i = count === 1 ? -1 : buf.lastIndexOf(10, count - 2);
  if (i < 0 && size > count) throw new Error('Journal entry is too large');
  return JSON.parse(buf.subarray(i + 1, count - 1).toString('utf8'));
}
export function tailEntry(path) {
  let fd;
  try {
    fd = openSync(path, 'r');
    return finalLine(fd);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function receipt(index, digest, row) {
  return {
    index,
    digest,
    zone: row.zone,
    year: row.year,
    tested: row.stats.total,
    failed: row.stats.failed,
    status: row.status,
    jobsMs: row.jobsMs,
    computedBy: row.attempt,
  };
}

function confirmProgress(root, progress, state) {
  const count = progress?.count ?? 0;
  if (!Number.isSafeInteger(count) || count < 0 || count > state.index || state.index - count > 1) {
    throw new Error('Unexpected gap between progress and committed work');
  }
  if (count > 0) {
    const row = readJson(evidenceFile(join(root, 'rows'), count - 1));
    if (row.digest !== progress.parent) throw new Error('Saved progress points to another ledger');
  }
  return count;
}

function checkLast(last, row, state) {
  if (last?.event === 'recorded' && last.digest === state.parent) return null;
  if (last?.event === 'start' && last.resumeAt === state.index && last.recovered?.digest === state.parent)
    return null;
  if (
    !['staged', 'restaged'].includes(last?.event) ||
    last.index !== state.index - 1 ||
    last.digest !== fingerprint(row)
  ) {
    throw new Error('Cannot reconcile the journal with the last committed row');
  }
  return receipt(state.index - 1, state.parent, row);
}

// Only one row can lead the progress file. Report the durable row on restart
// without fabricating the previous process's missing "recorded" event.
export function reconcile(root, progress, state) {
  const count = confirmProgress(root, progress, state);
  const last = tailEntry(join(root, 'events.ndjson'));
  if (count === state.index) {
    if (last?.event === 'stop' && progress?.reason !== 'stopped') {
      if (last.parent !== state.parent || last.reason !== progress?.reason || last.count !== count) {
        throw new Error('Final event does not match progress');
      }
      return { done: true, recovered: null };
    }
    return { done: false, recovered: null };
  }
  return { done: false, recovered: checkLast(last, state.rows.at(-1), state) };
}
