// Synthetic offline contracts only. No fixture in this file is a publishable capture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { options } from '../src/options.mjs';
import { manifest } from '../src/metadata.mjs';
import { gateStatus, publicSnapshot, gatePolicy } from '../src/gate.mjs';
import { checkCapture } from '../report/validate.mjs';

const revision = 'c'.repeat(40);
const project = 'offline-test';
const capture = {
  source: 'https://sonarcloud.io',
  id: 'fixture-001',
  branch: 'main',
  revision,
  project,
  analysedAt: '2020-07-03T00:00:00+0000',
  capturedAt: '2020-07-03T00:04:00Z',
  lines: 177,
  projectStatus: {
    status: 'OK',
    ignoredConditions: false,
    conditions: [{ metricKey: 'example', status: 'OK' }],
  },
};
test('A result is bound to project, revision, time, metric set and exact gate interpretation', () => {
  const gate = (s) => gateStatus(s, revision, project);
  assert.equal(gate(capture), 'PASS');
  for (const attempt of [
    { ...capture, project: 'elsewhere' },
    { ...capture, branch: 'lookalike' },
    { ...capture, revision: 'a'.repeat(40) },
  ]) {
    assert.equal(gate(attempt), 'STALE');
  }
  for (const change of [
    { source: 'https://not-a-service.invalid' },
    { id: '' },
    { lines: 0 },
    { capturedAt: '2020-07-02T23:59:00Z' },
    { capturedAt: '2020' },
    { analysedAt: '2011-01-01' },
    { projectStatus: { status: 'OK', ignoredConditions: false, conditions: [{}] } },
  ]) {
    const other = { ...capture, ...change };
    assert.equal(gate(other), 'HOLD');
    assert.throws(() => publicSnapshot(other), TypeError);
  }
  const status = capture.projectStatus;
  for (const detail of [
    { ignoredConditions: true },
    { ignoredConditions: undefined },
    { status: 'ERROR' },
    { conditions: [] },
    { conditions: [...status.conditions, ...status.conditions] },
  ]) {
    assert.equal(gate({ ...capture, projectStatus: { ...status, ...detail } }), 'HOLD');
  }
  assert.throws(() => publicSnapshot({ ...capture, projectStatus: null }), TypeError);
  assert.equal(gateStatus(null, revision, project), 'MISSING');
  assert.equal(gatePolicy('MISSING', null).action, 'LOCAL_ONLY');
  assert.equal(gatePolicy('STALE', capture).action, 'REFRESH_ANALYSIS');
  assert.equal(gatePolicy('HOLD', capture).action, 'CHECK_EVIDENCE');
  assert.equal(gatePolicy('PASS', capture).action, 'REVIEW_ONLY');
});
test('Only a public projection enters the manifest and a changed projection fails validation', (t) => {
  const before = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'nt-gate-'));
  process.chdir(dir);
  t.after(() => {
    process.chdir(before);
    rmSync(dir, { recursive: true, force: true });
  });
  const file = 'synthetic.json';
  const extra = { ...capture, debug: 'never share this field' };
  writeFileSync(join(dir, file), JSON.stringify(extra));
  const args = ['run', '--gate', file];
  assert.throws(() => options(args), /project/);
  assert.throws(() => options(['run', '--project', project]), /gate/);
  const opt = options([...args, '--revision', revision, '--project', project]);
  const recipe = manifest(opt, []);
  assert.equal(recipe.capture.debug, undefined);
  assert.equal(recipe.gate, 'PASS');
  checkCapture(recipe);
  assert.throws(() => manifest({ ...opt, project: null }, []), /project/);
  assert.throws(() => manifest({ ...opt, revision: 'local' }, []), /revision/);
  for (const change of [
    { evidence: 'any' },
    { capture: extra },
    { project: 'other' },
    { gate: 'MISSING' },
    { gatePolicy: {} },
    { schema: 8 },
    { schema: 1 },
    { revision: 'b'.repeat(40) },
  ]) {
    assert.throws(() => checkCapture({ ...recipe, ...change }));
  }
  const failure = {
    ...capture,
    projectStatus: {
      ...capture.projectStatus,
      status: 'ERROR',
      conditions: [{ metricKey: 'test_metric', status: 'ERROR' }],
    },
  };
  const blocked = manifest({ ...opt, gateData: failure }, []);
  checkCapture(blocked);
  assert.equal(blocked.gate, 'HOLD');
  assert.deepEqual(blocked.gatePolicy, {
    blocked: true,
    action: 'REVIEW_METRICS',
    failed: ['test_metric'],
  });
});

test('A crew cannot use a gate result that was captured after it began', () => {
  const options = { project, revision, gateData: capture };
  const entry = manifest(options, []);
  assert.throws(() => checkCapture({ ...entry, started: '2020-07-03T00:01:01Z' }), /postdates/);
  assert.doesNotThrow(() => checkCapture({ ...entry, started: capture.capturedAt }));
  const future = { ...capture, capturedAt: '2999-01-01T00:00:00Z' };
  assert.throws(() => manifest({ ...options, gateData: future }, []), /future/);
});
