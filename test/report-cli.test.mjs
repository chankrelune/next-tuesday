import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { atomicJson, readJson } from '../src/store.mjs';
import { runCli } from '../report/sonar.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const proofDir = fileURLToPath(new URL('../runs/recovery/', import.meta.url));
const reportScript = (name) => fileURLToPath(new URL('../report/' + name, import.meta.url));

function runNode(script, args, cwd) {
  return spawnSync(process.execPath, [reportScript(script), ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, TZ: 'UTC' },
  });
}

test('Report CLI commands validate, replay, audit, render and snapshot within cwd', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nt-report-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(proofDir, join(dir, 'pack'), { recursive: true });

  const v = runNode('validate.mjs', ['pack'], dir);
  assert.equal(v.status, 0, v.stderr);
  const vJson = JSON.parse(v.stdout);
  assert.equal(vJson.count, 3);
  assert.equal(vJson.continuous, false);
  assert.deepEqual(vJson.cut, [0, 0, 2, 2]);

  const rp = runNode('replay.mjs', ['--from', 'pack', '--index', '0'], dir);
  assert.equal(rp.status, 0, rp.stderr);
  const rpJson = JSON.parse(rp.stdout);
  assert.equal(rpJson.zone, 'America/New_York');
  assert.equal(rpJson.drift, 73);

  const bd = runNode('boundaries.mjs', ['--from', 'pack', '--out', 'questions.json'], dir);
  assert.equal(bd.status, 0, bd.stderr);
  const bdJson = JSON.parse(bd.stdout);
  assert.equal(bdJson.policies, 2);

  const rd = runNode('render.mjs', ['--from', 'pack', '--to', 'morning.html', '--lang', 'en'], dir);
  assert.equal(rd.status, 0, rd.stderr);
  assert.match(rd.stdout, /Wrote \d+ bytes/);

  // Unpack recovery fixture into a state dir inside cwd and test snapshot CLI
  const state = join(dir, 'state');
  mkdirSync(state);
  const runDoc = readJson(join(proofDir, 'run.json'));
  atomicJson(join(state, 'manifest.json'), runDoc.manifest);
  atomicJson(join(state, 'progress.json'), runDoc.progress);
  cpSync(join(proofDir, 'recovery.json'), join(state, 'recovery.json'));
  const prop = readJson(join(proofDir, 'proposal.json'));
  atomicJson(join(state, 'proposals', 'repair-' + prop.value.key + '.json'), prop);
  const rows = gunzipSync(readFileSync(join(proofDir, 'rows.ndjson.gz')))
    .toString('utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
  for (const row of rows) {
    atomicJson(join(state, 'rows', String(row.index).padStart(6, '0') + '.json'), row);
  }
  writeFileSync(
    join(state, 'events.ndjson'),
    gunzipSync(readFileSync(join(proofDir, 'events.ndjson.gz')))
  );

  const sn = runNode('snapshot.mjs', ['--run', 'state', '--cut', 'state', '--out', 'frozen'], dir);
  assert.equal(sn.status, 0, sn.stderr);
  assert.equal(JSON.parse(sn.stdout).cases, 1556);
});

test('sonar.mjs runCli writes confined snapshot and sets exitCode on non-PASS', async (t) => {
  const before = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'nt-sonar-cli-'));
  process.chdir(dir);
  t.after(() => {
    process.chdir(before);
    process.exitCode = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  const revision = 'a'.repeat(40);
  const project = 'demo-proj';
  const passDoc = {
    source: 'https://sonarcloud.io',
    project,
    branch: 'main',
    revision,
    id: 'AX-001',
    analysedAt: '2026-12-17T08:00:00Z',
    capturedAt: '2026-12-17T08:01:00Z',
    lines: 500,
    projectStatus: {
      status: 'OK',
      ignoredConditions: false,
      conditions: [{ metricKey: 'new_coverage', status: 'OK' }],
    },
  };

  await assert.rejects(runCli(['--project', project], async () => passDoc), /Use --project/);
  const ok = await runCli(
    ['--project', project, '--revision', revision, '--out', 'pass.json'],
    async () => passDoc
  );
  assert.equal(ok, 'PASS');
  assert.equal(readJson(join(dir, 'pass.json')).id, 'AX-001');

  const holdDoc = {
    ...passDoc,
    projectStatus: {
      status: 'ERROR',
      ignoredConditions: false,
      conditions: [{ metricKey: 'new_coverage', status: 'ERROR' }],
    },
  };
  const hold = await runCli(
    ['--project', project, '--revision', revision, '--out', 'hold.json'],
    async () => holdDoc
  );
  assert.equal(hold, 'HOLD');
  assert.equal(process.exitCode, 2);
  process.exitCode = undefined;

  // Verify real CLI rejects missing args cleanly
  const bad = runNode('sonar.mjs', [], repoRoot);
  assert.notEqual(bad.status, 0);
});
