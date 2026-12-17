import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { options } from '../src/options.mjs';
import { measure, retest, compress, inspectExport } from '../src/experiments.mjs';
import { fingerprint } from '../src/store.mjs';
import { recognized, correction, repairKey } from '../src/repair.mjs';
import { elapsedCredit } from '../src/time.mjs';
import { orderedYears } from '../src/years.mjs';
import { inspectJob } from '../src/quality.mjs';
import { explain } from '../src/ambiguity.mjs';
import { running } from '../src/running.mjs';

test('Untrusted output cannot execute or introduce a second statement', () => {
  const candidate = readFileSync(new URL('../src/candidate.mjs', import.meta.url), 'utf8');
  assert.equal(recognized(candidate), true);
  assert.equal(recognized('```js\n' + candidate + '```'), true);
  assert.equal(recognized(candidate + '\nthrow Error();'), false);
  assert.equal(recognized(candidate.replace('days', 'minutes')), false);
  assert.equal(recognized('None'), false);
  assert.match(correction, /intent === 'wall'/);
});

test('Nonexistent and duplicated local times are separate policy questions', () => {
  const zone = 'America/New_York';
  const fold = explain({ zone, local: '2026-11-01T01:30' });
  const gap = explain({ zone, local: '2026-03-08T02:30' });
  assert.equal(fold.kind, 'fold');
  assert.equal(gap.kind, 'gap');
  assert.match(fold.earlier, /-04:00/);
  assert.match(fold.later, /-05:00/);
  assert.throws(() => explain({ zone, local: '2026-03-12T01:30' }), RangeError);
});

test('Hold unsupported outcomes and verify every proposal against fresh native dates', () => {
  const task = { zone: 'America/New_York', year: 2026 };
  const results = measure(task, 'SHIFT');
  assert.equal(results.tested + results.skipped.length, 520);
  assert.equal(results.primary, 416);
  assert.equal(results.standardFailed, 72);
  assert.equal(results.skipped.length, 2);
  assert.equal(results.differences.length, 0);
  assert.ok(results.skipped.every((x) => x.kind === 'fold'));
  assert.equal(compress(results, 'PASS').canary.drift, 0);
  assert.equal(retest(task, 'SHIFT', results, { accepted: false }), null);
  assert.throws(
    () => retest(task, 'SHIFT', results, { accepted: true, key: 'wrong' }),
    /reviewed module/
  );
  const patch = retest(task, 'SHIFT', results, {
    accepted: true,
    key: repairKey,
    proposed: fingerprint(correction),
  });
  assert.equal(patch.verified, true);
  assert.equal(patch.cases, 518);
  assert.equal(patch.failures, 0);
  assert.throws(() => inspectJob({ stats: results.stats, checked: 1 }), /counters/);
});

test('A service can submit inert fixture data instead of a JS module', () => {
  const rows = JSON.parse(readFileSync(new URL('../fixtures/export.json', import.meta.url)));
  assert.deepEqual(
    rows.map((row) => inspectExport(row).drift),
    [60, 0]
  );
  assert.throws(() => inspectExport({ ...rows[0], scheduledUtc: 'not an instant' }), RangeError);
});

test('Only productive time is counted, and wall time is an upper bound', () => {
  assert.equal(elapsedCredit(10, 883, 901), 873);
  assert.equal(elapsedCredit(10, 884, 700), 700);
  for (const end of [-1, Infinity, NaN, 400000]) assert.equal(elapsedCredit(100, end, 500000), 0);
});

test('Reject unsafe run names, invalid horizons, and unknown flags', () => {
  for (const args of [
    ['--name', '../bad'],
    ['--limit', '0'],
    ['--year', '2300'],
    ['--unknown', 'yes'],
  ]) {
    assert.throws(() => options(['run', ...args]));
  }
  const o = options(['run', '--name', 'trial', '--work-seconds', '21600']);
  assert.equal(o.target, 21600000);
  assert.equal(o.name, 'trial');
  assert.equal(new Set(orderedYears()).size, 69);
  assert.equal(running(process.pid), true);
  assert.equal(running(-1), false);
});
