// All records in this test are synthetic. No run pack is opened.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { verifyRecoveryRecord } from '../report/recovery.mjs';

function scenario() {
  const at = (n) => new Date(Date.UTC(2001, 0, 1, 0, 0, n)).toISOString();
  const stamp = (letter) => ({ bytes: 16, mtime: 123.25, digest: letter.repeat(64) });
  const starts = [0, 0, 2, 2];
  const details = {
    zones: 3,
    years: 1,
    batches: 3,
    total: 6,
    passed: 5,
    failed: 1,
    badTimers: 0,
    held: 0,
    jobsMs: 3000,
  };
  const { total, ...counts } = details;
  const ids = { scout: 'run-a', scan: 'tool-b', triage: 'run-c' };
  const pack = {
    manifest: { name: 'test-only' },
    progress: { reason: 'queue-complete', parent: 'a'.repeat(64) },
    summary: {
      ...counts,
      years: [2001],
      cases: total,
      starts: starts.map((from, i) => ({ from, at: at(i * 10 + 1) })),
    },
    rows: [0, 1, 2].map((index) => ({ index, ids })),
  };
  const attempts = ['effect', 'render', 'checkpoint', 'normal'].map((point, i) => ({
    point,
    pid: 100 + i,
    start: at(i * 10),
    end: at(i * 10 + 6),
    signal: i === 3 ? null : 'SIGKILL',
    code: i === 3 ? 0 : null,
    ...(i === 3 ? {} : { hit: { cut: point, index: i, utc: at(i * 10 + 5) } }),
  }));
  const r = {
    name: pack.manifest.name,
    head: pack.progress.parent,
    starts,
    commits: [0, 1, 2],
    attempts,
    details,
    firstNode: ids.scout,
    effectBefore: stamp('a'),
    effectAfter: stamp('a'),
    committedBefore: [stamp('b'), stamp('c')],
    committedAfter: [stamp('b'), stamp('c')],
    resumedNodes: Object.entries(ids).map(([id, before]) => ({ id, before, after: before })),
  };
  return { r, pack };
}

test('Recovery checks accept the four-attempt protocol with fractional mtimes', () => {
  const { r, pack } = scenario();
  assert.equal(verifyRecoveryRecord(r, pack), r);
});
for (const [title, change] of [
  [
    'missing effect pair',
    (r) => {
      delete r.effectBefore;
      delete r.effectAfter;
    },
  ],
  [
    'empty commit pair',
    (r) => {
      r.committedBefore = r.committedAfter = [{}, {}];
    },
  ],
  [
    'copied commit stamp',
    (r) => {
      r.committedBefore[1] = r.committedAfter[1] = r.committedBefore[0];
    },
  ],
  [
    'malformed digest',
    (r) => {
      r.effectBefore.digest = r.effectAfter.digest = 'short';
    },
  ],
  [
    'nonpositive size',
    (r) => {
      r.effectBefore.bytes = r.effectAfter.bytes = 0;
    },
  ],
  [
    'unusable mtime',
    (r) => {
      r.effectBefore.mtime = r.effectAfter.mtime = null;
    },
  ],
  [
    'wrong run name',
    (r) => {
      r.name = 'other';
    },
  ],
  [
    'invalid PID',
    (r) => {
      r.attempts[0].pid = -1;
    },
  ],
  [
    'missing hit',
    (r) => {
      delete r.attempts[0].hit;
    },
  ],
  [
    'hit on wrong job',
    (r) => {
      r.attempts[1].hit.index = 0;
    },
  ],
  [
    'wrong hit kind',
    (r) => {
      r.attempts[1].hit.cut = 'effect';
    },
  ],
  [
    'hit after exit',
    (r) => {
      r.attempts[0].hit.utc = r.attempts[1].start;
    },
  ],
  [
    'malformed timestamp',
    (r) => {
      r.attempts[0].start = 'invalid';
    },
  ],
  [
    'overlapping processes',
    (r) => {
      r.attempts[1].start = r.attempts[0].start;
    },
  ],
  [
    'wrong journal start',
    (r, p) => {
      p.summary.starts[2].at = r.attempts[1].start;
    },
  ],
  [
    'normal exit with cut',
    (r) => {
      r.attempts[3].hit = r.attempts[0].hit;
    },
  ],
  [
    'counter conflict',
    (r) => {
      r.details.failed++;
    },
  ],
  [
    'unfinished test',
    (r, p) => {
      delete p.progress.reason;
    },
  ],
])
  test('Recovery rejects ' + title, () => {
    const { r, pack } = scenario();
    change(r, pack);
    assert.throws(() => verifyRecoveryRecord(r, pack), assert.AssertionError);
  });
