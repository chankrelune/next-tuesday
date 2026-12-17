import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { audit } from '../src/audit.mjs';
import { compare } from '../src/matrix.mjs';
import { once } from '../src/cache.mjs';
import { gateStatus } from '../src/gate.mjs';
import { classify } from '../src/classify.mjs';
import { mission } from '../src/mission.mjs';
import { orderedZones } from '../src/zones.mjs';
import { record } from '../src/ledger.mjs';
import { inspectChain } from '../src/chain.mjs';
import { overview } from '../src/overview.mjs';
import { survey } from '../src/survey.mjs';
import { minimize } from '../src/minimize.mjs';
import { profile } from '../src/profile.mjs';

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'next-tuesday-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('No analysis, stale analysis and a failing quality gate do not count as passed', () => {
  const code = 'a'.repeat(40);
  const project = 'fixture';
  const gate = {
    branch: 'main',
    revision: code,
    project,
    id: 'example',
    lines: 81,
    source: 'https://sonarcloud.io',
    analysedAt: '2026-01-01T00:00:00Z',
    capturedAt: '2026-01-01T00:01:00Z',
    projectStatus: {
      status: 'OK',
      ignoredConditions: false,
      conditions: [{ metricKey: 'metric', status: 'OK' }],
    },
  };
  assert.equal(gateStatus(null, code), 'MISSING');
  assert.equal(gateStatus(gate, 'deadbeef'), 'STALE');
  assert.equal(gateStatus({ ...gate, branch: 'fix' }, code, project), 'STALE');
  assert.equal(gateStatus(gate, code, project), 'PASS');
  gate.projectStatus.conditions.push({ status: 'ERROR' });
  assert.equal(gateStatus(gate, code, project), 'HOLD');
  gate.projectStatus.conditions = [];
  assert.equal(gateStatus(gate, code, project), 'HOLD');
  gate.projectStatus = null;
  assert.equal(gateStatus(gate, code, project), 'HOLD');
});

test('A second Date implementation checks UTC instants in an isolated time zone', () => {
  const zone = 'Australia/Lord_Howe';
  const data = ['wall', 'elapsed'].map((intent) =>
    compare({ zone, intent, weeks: 1, local: '2026-09-29T09:00' })
  );
  assert.deepEqual(audit(zone, data), { tested: 2, disagreements: [] });
  data[0].expected.utc = data[0].actual.utc;
  assert.deepEqual(audit(zone, data).disagreements, [data[0].sample]);
  assert.throws(() => audit('America/New_York', data), /Independent/);
});

test('An offset survey can catch a skipped day, not just DST', () => {
  const { stats } = survey('Pacific/Apia', 2011);
  const result = minimize(stats, 'CLOCK');
  assert.ok(result.some((g) => g.witness.drift === 1440));
  assert.ok(result.every((g) => g.timerPassed));
  assert.deepEqual(profile('Asia/Shanghai', 2026), Array(4).fill('+08:00'));
  const zones = orderedZones();
  assert.equal(new Set(zones).size, Intl.supportedValuesOf('timeZone').length);
  assert.equal(mission([2026], zones)[0].zone, 'America/New_York');
});

test('Each effect key is immutable, even after a failed write', async (t) => {
  const path = join(scratch(t), 'result.json');
  let calls = 0;
  const produce = () => {
    calls++;
    return { calls };
  };
  assert.deepEqual(await once(path, { job: 1 }, produce), { calls: 1 });
  assert.deepEqual(await once(path, { job: 1 }, produce), { calls: 1 });
  await assert.rejects(once(path, { job: 2 }, produce), /Conflicting/);
  assert.equal(calls, 1);
});

test('The trail links rows and rejects changes to their parent', (t) => {
  const dir = scratch(t);
  const s = {
    zone: 'Europe/London',
    year: 2025,
    stats: { total: 10, passed: 9, failed: 1, badTimers: 0 },
    jobsMs: 70,
    status: 'REVIEW',
  };
  const p = record(dir, 0, null, s);
  record(dir, 1, p, { ...s, year: 2026 });
  assert.deepEqual(overview(inspectChain(dir).rows), {
    zones: 1,
    years: 2,
    batches: 2,
    total: 20,
    passed: 18,
    failed: 2,
    badTimers: 0,
    held: 0,
    jobsMs: 140,
  });
  record(dir, 2, 'different', s);
  assert.throws(() => inspectChain(dir), /Broken chain at 2/);
});

test('Code can be proposed, never auto-merged', () => {
  const checks = { disagreements: 0, missing: 0 };
  const stats = { failed: 3, badTimers: 0 };
  assert.equal(classify(stats, checks, 0, { verified: true }), 'REVIEW');
  assert.equal(classify(stats, checks, 0, null), 'HOLD');
  assert.equal(classify(stats, checks, 1, { verified: true }), 'HOLD');
  assert.equal(classify(stats, { ...checks, disagreements: 1 }, 0, { verified: true }), 'HOLD');
  assert.equal(classify({ ...stats, badTimers: 1 }, checks, 0, { verified: true }), 'HOLD');
  assert.equal(classify({ ...stats, failed: 0 }, checks, 0, null), 'CLEAN');
});
