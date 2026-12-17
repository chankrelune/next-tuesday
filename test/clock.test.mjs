import test from 'node:test';
import assert from 'node:assert/strict';
import { startOf, advance } from '../src/clock.mjs';
import { compare, reduce } from '../src/matrix.mjs';

test('09:00 at spring forward moves to 10:00 in elapsed time', () => {
  const seed = { local: '2026-03-03T09:00', zone: 'America/New_York', weeks: 1, intent: 'wall' };
  const result = compare(seed);
  assert.strictEqual(result.drift, 60);
  assert.strictEqual(result.expected.local, '2026-03-10T09:00');
  assert.strictEqual(result.actual.local, '2026-03-10T10:00');
});

test('Timers keep a fixed elapsed interval', () => {
  const seed = { local: '2026-03-03T09:00', zone: 'America/New_York', weeks: 1, intent: 'elapsed' };
  assert.equal(compare(seed).verdict, 'pass');
});

const early = { local: '2026-02-24T09:00', zone: 'America/New_York', weeks: 4, intent: 'wall' };

test('No offset change in Shanghai', () => {
  const sample = { ...early, zone: 'Asia/Shanghai' };
  assert.equal(compare(sample).drift, 0);
  assert.equal(reduce(sample), null);
});

test('Reduction keeps the first failing week', () => {
  assert.equal(reduce(early).sample.weeks, 2);
});

test('Reject unsupported horizons and semantics', () => {
  const start = startOf(early);
  for (const invalid of [0, 105, -1, 1.5, NaN, '2', Infinity]) {
    assert.throws(() => advance(start, invalid, 'wall'), RangeError);
  }
  assert.throws(() => advance(start, 1, 'open'), TypeError);
});

test('A non-hour transition is observable in both directions', () => {
  for (const [local, drift] of [
    ['2026-03-31T09:00', -30],
    ['2026-09-29T09:00', 30],
  ]) {
    const result = compare({ ...early, local, zone: 'Australia/Lord_Howe', weeks: 1 });
    assert.equal(result.drift, drift);
    assert.equal(result.expected.local.slice(-5), '09:00');
  }
});

test('Ambiguous and missing starts are rejected', () => {
  for (const local of ['2026-03-08T02:15', '2026-11-01T01:30']) {
    assert.throws(() => startOf({ ...early, local }), RangeError);
  }
});
