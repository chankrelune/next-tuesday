// Deliberately synthetic API contracts. These stay in test/ and never go into a run pack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessed, capture, publicReader, measures } from '../report/sonar.mjs';
const revision = '0'.repeat(40);
const project = 'unit-test-only';
const query = { revision, project, region: 'eu' };
function responses() {
  return {
    branches: { branches: [{ name: 'main', isMain: true }] },
    analyses: { analyses: [{ key: 'analysis-test-id', revision, date: '2001-01-01T03:34:19Z' }] },
    measures: {
      component: {
        key: project,
        measures: [
          { metric: 'alert_status', value: 'OK' },
          { metric: 'ncloc', value: '101' },
          {
            metric: 'quality_gate_details',
            value: JSON.stringify({ level: 'OK', conditions: [{ metric: 'unit-test', level: 'OK' }] }),
          },
        ],
      },
    },
  };
}
test('Bind a gate to one project, branch and revision across two analysis reads', async () => {
  const source = responses();
  const calls = [];
  const gate = await capture(query, async (s, args) => {
    calls.push([s, args]);
    return source[s];
  });
  assert.deepEqual(
    calls.map(([id]) => id),
    ['branches', 'analyses', 'measures', 'analyses']
  );
  assert.deepEqual(calls[1], calls[3]);
  assert.equal(calls[2][1].component, project);
  assert.equal(assessed(gate, revision, project), 'PASS');
  assert.equal(assessed(gate, revision, 'other'), 'STALE');
  assert.equal(assessed(gate, '1'.repeat(40), project), 'STALE');
  assert.equal(assessed(null, revision, project), 'MISSING');
  for (const change of [
    { source: 'http://invalid.invalid' },
    { id: null },
    { lines: 0 },
    { capturedAt: '' },
    { analysedAt: '' },
    { projectStatus: { status: 'OK', conditions: [{ status: 'OK' }] } },
    { projectStatus: { status: 'OK', conditions: [] } },
    { projectStatus: { ...gate.projectStatus, ignoredConditions: true } },
    { projectStatus: { ...gate.projectStatus, status: 'WARN' } },
  ]) {
    assert.equal(assessed({ ...gate, ...change }, revision, project), 'HOLD');
  }
});
test('Captures reject stale branch, mismatched identifiers, empty projects and skipped evidence', async () => {
  for (const change of [
    (x) => {
      x.branches.branches[0].isMain = false;
    },
    (x) => {
      x.analyses.analyses[0].revision = '2'.repeat(40);
    },
    (x) => {
      x.measures.component.key = 'wrong';
    },
    (x) => {
      x.measures.component.measures[1].value = '0';
    },
    (x) => {
      x.measures.component.measures.pop();
    },
    (x) => {
      x.measures.component.measures[0].value = 'ERROR';
    },
  ]) {
    const fake = responses();
    change(fake);
    await assert.rejects(capture(query, async (s) => fake[s]));
  }
  const fake = responses();
  await assert.rejects(
    capture(query, async (s) => {
      if (s === 'measures') fake.analyses.analyses[0].key = 'next-analysis';
      return fake[s];
    }),
    /changed/
  );
});
test('Explicitly failing conditions and absent metrics cannot pass', () => {
  const pack = responses().measures;
  const rows = pack.component.measures;
  rows[0].value = 'ERROR';
  rows[2].value = JSON.stringify({
    status: 'ERROR',
    conditions: [{ metricKey: 'unit-test', status: 'ERROR' }],
  });
  assert.equal(measures(pack, project).projectStatus.conditions[0].status, 'ERROR');
  for (const conditions of [
    [],
    [{ status: 'ERROR' }],
    [{ metric: 'unit-test', level: 'unrecognized' }],
  ]) {
    rows[2].value = JSON.stringify({ status: 'ERROR', conditions });
    assert.throws(() => measures(pack, project));
  }
});
test('No arbitrary network target, auth scope or remote mutation', async () => {
  assert.throws(() => publicReader('elsewhere'));
  await assert.rejects(publicReader('us')('unknown', {}), /Unexpected/);
  await assert.rejects(
    capture({ ...query, project: 'proj&token=never' }, async () => {}),
    /key/
  );
  await assert.rejects(
    capture({ ...query, revision: 'short' }, async () => {}),
    /hash/
  );
});
