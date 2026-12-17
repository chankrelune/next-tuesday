import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { readJson, fingerprint } from '../src/store.mjs';
import { lines } from './journal.mjs';
const hash = /^[a-f0-9]{64}$/;
function recoveryTime(text) {
  const ms = Date.parse(text);
  assert(Number.isFinite(ms) && new Date(ms).toISOString() === text, 'Invalid recovery timestamp');
  return ms;
}

function checkFileStamp(stamp) {
  assert(stamp && typeof stamp.digest === 'string' && hash.test(stamp.digest), 'Missing file digest');
  assert(Number.isSafeInteger(stamp.bytes) && stamp.bytes > 0, 'Invalid file size');
  assert(Number.isFinite(stamp.mtime) && stamp.mtime > 0, 'Invalid modification time');
}

function checkAttempts(attempts, starts) {
  assert.deepEqual(
    attempts.map((a) => a.point),
    ['effect', 'render', 'checkpoint', 'normal']
  );
  assert.deepEqual(
    attempts.map((a) => a.signal),
    ['SIGKILL', 'SIGKILL', 'SIGKILL', null]
  );
  assert.deepEqual(
    attempts.map((a) => a.code),
    [null, null, null, 0]
  );
  assert.equal(new Set(attempts.map((a) => a.pid)).size, 4);
  let previous = -Infinity;
  for (const [i, a] of attempts.entries()) {
    assert(Number.isSafeInteger(a.pid) && a.pid > 0, 'Invalid process ID');
    const start = recoveryTime(a.start);
    const end = recoveryTime(a.end);
    const began = recoveryTime(starts[i].at);
    assert(previous <= start && start <= began && began <= end, 'Attempt and journal times disagree');
    previous = end;
    if (a.signal === null) {
      assert.equal(a.hit, undefined, 'Unexpected cut on final attempt');
      continue;
    }
    assert(a.hit && a.hit.cut === a.point && a.hit.index === i, 'Wrong interruption boundary');
    const hit = recoveryTime(a.hit.utc);
    assert(began <= hit && hit <= end, 'Interruption outside attempt');
  }
}

export function verifyRecoveryRecord(r, pack) {
  assert(r, 'Missing cut-test record');
  const { summary: s, progress, rows } = pack;
  assert.equal(r.name, pack.manifest.name, 'Different recovery run');
  assert.equal(progress.reason, 'queue-complete');
  assert.deepEqual(
    r.starts,
    s.starts.map((x) => x.from)
  );
  assert.deepEqual(r.starts, [0, 0, 2, 2]);
  checkAttempts(r.attempts, s.starts);
  assert.deepEqual(r.commits, [0, 1, 2]);
  assert.deepEqual(
    r.commits,
    rows.map((x) => x.index)
  );
  assert.deepEqual(
    r.resumedNodes.map((x) => x.id),
    ['scout', 'scan', 'triage']
  );
  // A pair of missing fields can be deeply equal. Validate shape before equality.
  checkFileStamp(r.effectBefore);
  assert.deepEqual(r.effectBefore, r.effectAfter);
  assert(Array.isArray(r.committedBefore) && r.committedBefore.length === 2);
  r.committedBefore.forEach(checkFileStamp);
  assert.notEqual(r.committedBefore[0].digest, r.committedBefore[1].digest, 'Repeated file stamp');
  assert.deepEqual(r.committedBefore, r.committedAfter);
  for (const x of r.resumedNodes) {
    assert.equal(x.before, x.after);
    assert.equal(x.after, rows[2].ids[x.id]);
  }
  assert.equal(r.firstNode, rows[0].ids.scout);
  assert.deepEqual(r.details, {
    zones: s.zones,
    years: s.years.length,
    batches: s.batches,
    total: s.cases,
    passed: s.cases - s.failed,
    failed: s.failed,
    badTimers: s.badTimers,
    held: s.held,
    jobsMs: s.jobsMs,
  });
  assert.equal(r.head, progress.parent);
  return r;
}

// Bind the external process record to the exact last journal event of each PID
// and to the serialized rows that were already present before the last restart.
async function matchCuts(dir, record) {
  const ends = [];
  for await (const e of lines(join(dir, 'events.ndjson.gz'))) {
    if (e.event === 'start') ends.push(e);
    else ends[ends.length - 1] = e;
  }
  assert.deepEqual(
    ends.map((e) => e.event),
    ['effect', 'recorded', 'checkpoint', 'stop']
  );
  assert.equal(ends[0].stage, 'observations');
  assert.equal(ends[2].last, 'triage');
  for (const [i, event] of ends.slice(0, 3).entries()) {
    const hit = record.attempts[i].hit;
    assert.equal(event.index, hit.index);
    assert.equal(event.utc, hit.utc, 'Cut timestamp does not match the final event');
  }
}
async function matchFiles(dir, record) {
  for await (const row of lines(join(dir, 'rows.ndjson.gz'))) {
    const stamp = record.committedBefore[row.index];
    if (!stamp) break;
    const text = JSON.stringify(row) + '\n';
    assert.equal(stamp.bytes, Buffer.byteLength(text));
    assert.equal(stamp.digest, fingerprint(text), 'Retained row differs from the archived bytes');
  }
}
export async function checkRecovery(dir, pack) {
  const r = verifyRecoveryRecord(readJson(join(dir, 'recovery.json')), pack);
  await matchCuts(dir, r);
  await matchFiles(dir, r);
  return r;
}
