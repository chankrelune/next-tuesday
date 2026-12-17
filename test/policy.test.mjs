import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { compare } from '../src/matrix.mjs';
import { startOf, advance } from '../src/clock.mjs';
import { inspectBatch, inspectExport } from '../src/export-check.mjs';
import { profile, scoutQuestion } from '../src/profile.mjs';
import { survey } from '../src/survey.mjs';
import { samples } from '../src/samples.mjs';
import { choose } from '../src/choice.mjs';
import { auditBoundaries, boundaryReview } from '../report/boundaries.mjs';

const ny = 'America/New_York';
const lord = 'Australia/Lord_Howe';
const example = (zone, local, intent = 'wall') => ({ zone, local, intent, weeks: 1 });
const orig = example(ny, '2026-03-03T09:00');
const record = { sample: orig, scheduledUtc: '2026-03-10T14:00:00Z' };
const table = [
  [ny, '2026-03-01T02:30', 'gap', 60],
  [ny, '2026-10-25T01:30', 'fold', 60],
  [lord, '2026-03-29T01:30', 'fold', 30],
  [lord, '2026-09-27T02:15', 'gap', 30],
  ['Pacific/Apia', '2011-12-23T09:00', 'gap', 1440],
];
for (const [zone, local, kind, minutes] of table) {
  test('Unresolved ' + kind + ' in ' + zone + ' on recurrence after ' + local, () => {
    const sample = example(zone, local);
    const r = compare(sample);
    assert.equal(r.kind, kind);
    assert.equal(r.phase, 'target');
    assert.equal(r.verdict, 'review');
    assert.equal(r.rule, 'compatible');
    assert.throws(() => advance(startOf(sample), 1, 'wall'), RangeError);
    assert.equal(compare({ ...sample, intent: 'elapsed' }).drift, 0);
    const data = { sample, scheduledUtc: r.earlierUtc };
    const result = inspectExport(data);
    assert.equal(result.verdict, 'review');
    assert.equal(result.drift, undefined);
    assert.equal(result.expected, undefined);
    assert.equal(result.policyNeeded, true);
    const first = inspectExport({ ...data, policy: { target: 'earlier' } });
    assert.equal(first.drift, 0);
    assert.equal(first.decisions[0].choice, 'earlier');
    const second = inspectExport({ ...data, policy: { target: 'later' } });
    assert.equal(second.drift, -minutes);
    assert.equal(second.verdict, 'drift');
    const { results, ...counts } = inspectBatch([
      data,
      { ...data, policy: { target: 'earlier' } },
      { ...data, policy: { target: 'later' } },
    ]);
    assert.equal(results.length, 3);
    assert.deepEqual(counts, { review: 1, failed: 1, passed: 1 });
  });
}
test('Earlier and later resolve a repeated origin before a timer starts', () => {
  const row = {
    sample: example(ny, '2026-11-01T01:30', 'elapsed'),
    scheduledUtc: '2026-11-08T06:30:00Z',
  };
  const pending = inspectExport(row);
  assert.equal(pending.phase, 'start');
  assert.equal(inspectExport({ ...row, policy: { start: 'earlier' } }).drift, 60);
  assert.equal(inspectExport({ ...row, policy: { start: 'later' } }).drift, 0);
  assert.throws(() => inspectExport({ ...row, policy: { target: 'later' } }), /timer/);
});
test('Shifted start leaves the original civil request intact for the next occurrence', () => {
  const data = { sample: example(ny, '2026-03-08T02:30'), scheduledUtc: '2026-03-15T06:30:00Z' };
  const result = inspectExport({ ...data, policy: { start: 'later' } });
  assert.equal(result.origin.local, '2026-03-08T03:30');
  assert.equal(result.expected.local, '2026-03-15T02:30');
  assert.equal(result.decisions[0].phase, 'start');
  assert.equal(result.drift, 0);
});
test('Preserve an exact nanosecond difference including across a minute', () => {
  const data = {
    sample: example('UTC', '2026-03-03T09:00:59.999999999'),
    scheduledUtc: '2026-03-10T09:01:00Z',
  };
  const out = inspectExport(data);
  assert.equal(out.driftNanoseconds, '1');
  assert.equal(out.expected.local, '2026-03-10T09:00:59.999999999');
  assert.ok(out.drift > 0);
  const earlier = inspectExport({ ...data, scheduledUtc: '2026-03-10T09:00:59.999998999Z' });
  assert.equal(earlier.driftNanoseconds, '-1000');
});
test('Reject corrupted timestamps, unexpected policies and invalid zone identifiers', () => {
  for (const bad of [
    '2026-03-03T09:00+02:00',
    '2026-03-03T09:00Z',
    '2026-02-30T09:00',
    '2026-03-03T08:59:60',
    '2026-03-03T09:00[UTC]',
    {},
    null,
  ]) {
    assert.throws(() => startOf({ ...orig, local: bad }), RangeError);
  }
  for (const zone of ['+01:30', 'Invalid/Timezone', '', null])
    assert.throws(() => startOf({ ...orig, zone }), RangeError);
  for (const utc of ['2026-03-03T09:00+00:00', '2026-03-03T09:00:60Z', null])
    assert.throws(() => inspectExport({ ...record, scheduledUtc: utc }), RangeError);
  for (const policy of [false, [], null, 'later', { traget: 'earlier' }, { start: 'compatible' }])
    assert.throws(() => inspectExport({ ...record, policy }), TypeError);
  for (const rows of [[], null, {}]) assert.throws(() => inspectBatch(rows), /nonempty/);
  assert.throws(() => inspectBatch([record, {}]), /row 2/);
});
test('Unexpected errors from the scheduler are never recorded as daylight saving gaps', () => {
  assert.throws(() => survey('Invalid/Timezone', 2026), RangeError);
  const e = new RangeError('scheduler failed');
  const fail = () => {
    throw e;
  };
  assert.throws(
    () => samples('UTC', [orig.local], fail),
    (f) => f === e
  );
  assert.throws(
    () => survey('UTC', 2026, fail),
    (f) => f === e
  );
  const batch = samples(ny, ['2026-11-01T01:30', '2026-03-08T02:30']);
  assert.equal(batch.filter((r) => r.skipped).length, 4);
});
test('The route sees two transitions hidden by four equal quarterly offsets', () => {
  assert.match(scoutQuestion('Africa/Casablanca', 2026), /Changing boundaries: 2/);
  assert.equal(new Set(profile('Asia/Shanghai', 2026)).size, 1);
  const inspect = boundaryReview();
  const row = {
    index: 0,
    zone: 'Africa/Casablanca',
    checks: [['scout', 'FLAT', true]],
    year: 2026,
    skipped: [],
  };
  assert.equal(inspect(row).flatWithChanges, true);
  assert.equal(inspect(row).transitions, 2);
  assert.throws(() => inspect({ ...row, checks: [] }), /No probe/);
});
test('Audit uses the recorded time zone version and respects the original sampling route', () => {
  const manifest = { versions: { tz: process.versions.tz } };
  const progress = { parent: 'local-test' };
  const row = { index: 0, zone: ny, year: 2026, checks: [['scout', 'SHIFT', true]], skipped: [] };
  const pack = { manifest, progress, rows: [row, { ...row, index: 1, zone: 'Europe/London' }] };
  const a = auditBoundaries(pack);
  assert.equal(a.totals.gap, 1);
  assert.equal(a.totals.fold, 2);
  assert.equal(a.totals.policies, 3);
  assert.equal(a.totals.priorPass, 3);
  assert.equal(a.rows[0].targets[0].earlierUtc, '2026-11-01T05:30:00Z');
  assert.equal(a.head, progress.parent);
  const skip = boundaryReview()({ ...row, skipped: [['2026-10-25T01:30']] });
  assert.equal(skip.targets.length, 0);
  assert.throws(
    () => auditBoundaries({ ...pack, manifest: { versions: { tz: 'mismatch' } } }),
    /recorded/
  );
});
test('Only an exact model decision is a vote', () => {
  const allowed = ['FIX', 'PASS', 'HOLD'];
  for (const invalid of ['FIX or PASS?', 'FIX.', 'Fix1', '', null]) {
    assert.deepEqual(choose(invalid, allowed, 'HOLD'), { choice: 'HOLD', accepted: false });
  }
  assert.deepEqual(choose(' fix\n', allowed, 'HOLD'), { choice: 'FIX', accepted: true });
});
