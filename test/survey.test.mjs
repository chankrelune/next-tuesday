import test from 'node:test';
import assert from 'node:assert/strict';
import { tuesdays, casesForZone } from '../src/slots.mjs';
import { advance } from '../src/clock.mjs';
import { survey } from '../src/survey.mjs';

test('Sample inventory starts every Tuesday and includes 53-week years', () => {
  assert.equal(tuesdays(2026)[0], '2026-01-06T09:00');
  assert.equal(tuesdays(2030).length, 53);
  assert.equal(casesForZone('UTC', 2026).length, 416);
});

test('A zone-year scan retains signed modes and clean timer controls', () => {
  const { stats, skipped } = survey('America/New_York', 2026);
  assert.equal(stats.total, 416);
  assert.equal(skipped.length, 0);
  assert.equal(stats.badTimers, 0);
  assert.ok(stats.failed > 0);
  assert.equal(stats.passed + stats.failed, stats.total);
  assert.deepEqual(
    stats.groups.map((g) => g.minutes),
    [-60, 60]
  );
  assert.deepEqual(
    stats.groups.map((g) => g.example.sample.weeks),
    [1, 1]
  );
  assert.equal(survey('America/New_York', 2026, advance).stats.failed, 0);
});
