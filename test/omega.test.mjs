// Offline contract double. Never used by the app, evidence, demo or long runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { localServer } from './local-server.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { options } from '../src/options.mjs';
import { campaign, examine, workspace } from '../src/campaign.mjs';
import { inspectJob } from '../src/quality.mjs';
import { lock } from '../src/lock.mjs';
import { readJson, atomicJson } from '../src/store.mjs';

test('Full Omega graph consumes a local contract double and reopens without a model call', async (t) => {
  const before = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'tu-contract-'));
  t.after(() => {
    process.chdir(before);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  const { calls, endpoint } = await localServer(t);
  const settings = {
    ...options(['run', '--name', 'integration', '--endpoint', endpoint, '--limit', '1']),
    tirion: undefined,
  };
  const events = [];
  const first = await campaign(settings, (e) => events.push(e));
  assert.equal(first.count, 1);
  assert.equal(first.total, 518);
  assert.equal(first.failed, 73);
  assert.equal(first.checked, 518);
  assert.equal(first.skipped, 2);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((call) => call.url === '/v1/chat/completions'));
  assert.match(calls[1].prompt, /73/);
  assert.match(calls[2].prompt, /Drift minutes/);
  const commands = events
    .filter((e) => e.event === 'checkpoint' && e.phase === 'after_superstep')
    .map((e) => e.last);
  assert.deepEqual(commands, ['scout', 'scan', 'triage', 'reduce', 'reviewer', 'repair', 'editor']);
  const { state } = examine(workspace('integration'));
  assert.equal(state.rows[0].status, 'HOLD'); // No Tirion was provided.
  assert.equal(state.rows[0].policyNeeded, true);
  assert.throws(() => inspectJob({ ...state.rows[0], ids: {} }), /handoff/);
  assert.throws(() => inspectJob({ ...state.rows[0], status: 'REVIEW' }), /replay/);
  const again = await campaign(settings, () => {});
  assert.equal(again.parent, first.parent);
  assert.equal(calls.length, 4);
  await assert.rejects(
    campaign({ ...settings, model: 'different' }, () => {}),
    /changed/
  );
  const file = join(workspace('integration'), 'progress.json');
  atomicJson(file, { ...readJson(file), count: 2 });
  assert.throws(() => examine(workspace('integration')), /missing/);
});

test('A second writer cannot steal a live run', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tu-lock-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const release = lock(dir);
  assert.throws(() => lock(dir), /already active/);
  release();
  const next = lock(dir);
  next();
});

test('A failed check blocks a proposed repair even when the reviewer double insists on FIX', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nt-metrics-contract-'));
  const before = process.cwd();
  t.after(() => {
    process.chdir(before);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  const { calls, endpoint } = await localServer(t);
  const project = 'test-only';
  const revision = 'b'.repeat(40);
  const gateData = {
    source: 'https://sonarcloud.io',
    project,
    branch: 'main',
    id: 'synthetic',
    revision,
    lines: 17,
    analysedAt: '2023-01-01T00:00:00Z',
    capturedAt: '2023-01-01T00:00:03Z',
    projectStatus: {
      status: 'ERROR',
      ignoredConditions: false,
      conditions: [{ metricKey: 'example', status: 'ERROR' }],
    },
  };
  const settings = {
    ...options(['run', '--name', 'gate-test', '--endpoint', endpoint, '--limit', '1']),
    project,
    revision,
    gateData,
    tirion: join(dir, 'must-not-be-called'),
  };
  const output = await campaign(settings, () => {});
  assert.equal(output.held, 1);
  assert.match(calls[2].prompt, /REVIEW_METRICS/);
  const { recipe, state } = examine(workspace('gate-test'));
  assert.equal(recipe.gate, 'HOLD');
  assert.equal(state.rows[0].action, 'REVIEW_METRICS');
  assert.equal(state.rows[0].patch, null);
  assert.equal(state.rows[0].decisions.reviewer.choice, 'FIX');
});
