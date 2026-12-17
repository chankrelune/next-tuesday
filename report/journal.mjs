import { strict as assert } from 'node:assert';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { join } from 'node:path';
import { beginBatch, observeWork, emptyPart, roles } from './protocol.mjs';
import { fingerprint } from '../src/store.mjs';

export async function* lines(path) {
  const raw = createReadStream(path);
  const gunzip = createGunzip();
  raw.on('error', (error) => gunzip.destroy(error));
  const stream = raw.pipe(gunzip);
  const reader = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of reader) {
      if (!line.trim()) continue;
      yield JSON.parse(line);
    }
  } finally {
    reader.close();
    gunzip.destroy();
    raw.destroy();
  }
}

export { roles } from './protocol.mjs';

function countEvent(t, e) {
  t.events++;
  if (e.event === 'start') t.starts.push({ at: e.utc, from: e.resumeAt, attempt: e.attempt });
  if (e.event === 'effect') t.effects++;
  if (e.event === 'restaged') t.reusedStages++;
  if (e.event === 'start' && e.recovered) t.reconciled++;
  if (e.event === 'checkpoint') t.checkpoints++;
  if (e.event === 'retry') t.retry++;
  if (e.event === 'tirion-answer')
    t.tirion.push({ utc: e.utc, index: e.index, input: e.input, output: e.output, accepted: e.accepted });
}

function checkSeal(part, row) {
  const r = row.result;
  assert.equal(part.phase, 'finished');
  assert.equal(part.id, r.finalRun);
  assert.deepEqual(part.task, { year: r.year, zone: r.zone }, 'Wrong batch for this task');
  assert.deepEqual(part.steps, roles);
  assert.equal(part.staged, fingerprint(r));
}

function bindCommit(e, row, version) {
  const r = row.result;
  const fields = {
    index: row.index,
    digest: row.digest,
    zone: r.zone,
    year: r.year,
    tested: r.stats.total,
    failed: r.stats.failed,
    status: r.status,
    jobsMs: r.jobsMs,
  };
  if (version === 1) fields.attempt = r.attempt;
  else fields.computedBy = r.attempt;
  for (const [key, value] of Object.entries(fields))
    assert.equal(e[key], value, 'Mismatched journal ' + key);
}

function stage(part, e, attempts) {
  assert.equal(part.phase, 'finished', 'Staged before completion');
  if (part.staged) assert.equal(part.staged, e.digest, 'Changed staged result');
  part.staged = e.digest;
  part.owner = e.event === 'staged' ? e.attempt : e.computedBy;
  assert(attempts.has(part.owner), 'Unknown staging attempt');
}

function endNotice(e, t, cursor) {
  const expected = {
    count: cursor.index,
    parent: cursor.parent,
    jobsMs: t.jobsMs,
    total: t.cases,
    checked: t.checked,
    failed: t.failed,
    held: t.held,
    skipped: t.skipped,
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(e[k], v, 'Stop disagrees on ' + k);
}

async function consume(cursor, e, rows, version) {
  const next = await rows.next();
  assert(!next.done, 'Missing journal row');
  const row = next.value;
  checkSeal(cursor.part, row);
  assert.equal(cursor.part.owner, row.result.attempt, 'Different producer in ready file');
  bindCommit(e, row, version);
  cursor.parent = row.digest;
  cursor.index++;
  cursor.part = emptyPart();
}

async function began(e, cursor, rows, manifest) {
  assert.equal(e.name, manifest.name);
  assert.equal(e.gate, manifest.gate);
  assert.deepEqual(e.engine, manifest.versions);
  assert(e.attempt && !cursor.attempts.has(e.attempt), 'Duplicate attempt');
  if (e.recovered) {
    assert.equal(manifest.schema, 2);
    assert(e.recovered.computedBy !== e.attempt, 'A recovery must describe prior work');
    await consume(cursor, e.recovered, rows, manifest.schema);
  }
  assert.equal(e.resumeAt, cursor.index, 'Unexpected resume point');
  cursor.attempts.add(e.attempt);
  cursor.attempt = e.attempt;
}

function workEvent(e, cursor, rows, manifest) {
  assert.equal(e.index, cursor.index, 'Batch order changed');
  if (e.index === 0) cursor.trace.push(e);
  const part = cursor.part;
  switch (e.event) {
    case 'begin':
      return beginBatch(e, part);
    case 'staged':
    case 'restaged':
      return stage(part, e, cursor.attempts);
    case 'recorded':
      return consume(cursor, e, rows, manifest.schema);
    default:
      return observeWork(e, part);
  }
}

export async function checkJournal(dir, manifest, progress, t, rows) {
  let last = Date.parse(manifest.started);
  let stopped = null;
  const cursor = { index: 0, parent: null, part: emptyPart(), trace: [], attempts: new Set() };
  for await (const e of lines(join(dir, 'events.ndjson.gz'))) {
    const at = Date.parse(e.utc);
    assert(at >= last, 'Journal order invalid');
    last = at;
    if (stopped) {
      assert(stopped.reason === 'stopped' && e.event === 'start', 'Unexpected tail after stop');
      stopped = null;
    }
    countEvent(t, e);
    if (e.event === 'start') {
      await began(e, cursor, rows, manifest);
      continue;
    }
    assert(cursor.attempt && e.attempt === cursor.attempt, 'Journal attempt invalid');
    if (e.event === 'stop') {
      endNotice(e, t, cursor);
      stopped = e;
    } else {
      await workEvent(e, cursor, rows, manifest);
    }
  }
  assert((await rows.next()).done, 'Rows extend past journal');
  assert.equal(cursor.index, progress.count);
  assert(!cursor.part.task, 'Journal has an uncommitted tail');
  assert.equal(Boolean(stopped), Boolean(progress.reason));
  if (stopped) {
    for (const key of Object.keys(progress))
      assert.deepEqual(stopped[key], progress[key], 'Stop disagrees on ' + key);
  }
  return cursor.trace;
}
