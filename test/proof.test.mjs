// Test inputs come from a real, small, separate cut-power experiment.
// Every corruption test edits only a temporary copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, cpSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readJson, atomicJson, fingerprint } from '../src/store.mjs';
import { readPack } from '../report/validate.mjs';
import { render } from '../report/render.mjs';
import { snapshot } from '../report/snapshot.mjs';
import { include, accumulator, finalize } from '../report/metrics.mjs';
import { beginBatch, emptyPart, observeWork } from '../report/protocol.mjs';

const proof = fileURLToPath(new URL('../runs/recovery/', import.meta.url));
const list = (path) => gunzipSync(readFileSync(path)).toString('utf8').trim().split('\n').map(JSON.parse);
const source = (name) => join(proof, name + '.ndjson.gz');
function copy(t) {
  const folder = mkdtempSync(join(tmpdir(), 'nt-check-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  cpSync(proof, folder, { recursive: true });
  return folder;
}
function change(dir, key, mutate) {
  const path = join(dir, key);
  if (key.endsWith('.gz')) {
    const items = list(path);
    mutate(items);
    writeFileSync(path, gzipSync(items.map((r) => JSON.stringify(r) + '\n').join('')));
  } else {
    const doc = readJson(path);
    mutate(doc);
    atomicJson(path, doc);
  }
}

test('A three-batch recovery trace is real evidence, never a six-hour result', async () => {
  const pack = await readPack(proof);
  const { summary, progress, recovery, rows } = pack;
  assert.equal(summary.continuous, false);
  assert.equal(summary.complete, false);
  assert.equal(summary.cases, 1556);
  assert.equal(summary.failed, 162);
  assert.equal(summary.retested, 1036);
  assert.equal(summary.remaining, 0);
  assert.equal(summary.setupExceptions, 2);
  assert.equal(summary.skipped, 4);
  assert.equal(progress.count, 3);
  assert.deepEqual(recovery.starts, [0, 0, 2, 2]);
  assert.deepEqual(
    summary.tirion.map((x) => x.accepted),
    [false, true]
  );
  assert.equal(rows[0].findings[1].drift, 60);
  assert.equal(rows[1].findings[1].drift, 30);
  assert.equal(rows[2].control.drift, 0);
  assert.equal(
    summary.slots.reduce((a, b) => a + b.cases, 0),
    summary.cases
  );
});

for (const [name, file, mutate] of [
  ['counter conflict', 'run.json', (v) => v.progress.total++],
  ['overstated elapsed credit', 'run.json', (v) => (v.progress.jobsMs += 21600000)],
  ['fabricated completion', 'run.json', (v) => (v.progress.reason = 'target-met')],
  ['lost row', 'rows.ndjson.gz', (a) => a.pop()],
  ['edited result', 'rows.ndjson.gz', (a) => (a[0].result.zone = 'UTC')],
  [
    'missing event',
    'events.ndjson.gz',
    (a) =>
      a.splice(
        a.findIndex((e) => e.event === 'recorded'),
        1
      ),
  ],
  [
    'removed handoff',
    'events.ndjson.gz',
    (a) =>
      a.splice(
        a.findIndex((e) => e.last === 'scout'),
        1
      ),
  ],
  ['unknown event', 'events.ndjson.gz', (a) => (a[3].event = 'approved')],
  [
    'changed identity before final',
    'events.ndjson.gz',
    (a) => (a.find((e) => e.last === 'triage').id = a[2].id),
  ],
  ['repeated checkpoint', 'events.ndjson.gz', (a) => a.splice(3, 0, { ...a[2] })],
  ['unexpected phase', 'events.ndjson.gz', (a) => (a[2].phase = 'succeeded')],
  [
    'omitted observations',
    'events.ndjson.gz',
    (a) => {
      for (const e of a) if (e.stage === 'observations') e.stage = 'resolution';
    },
  ],
  ['wrong task', 'events.ndjson.gz', (a) => (a[1].task.zone = 'UTC')],
  [
    'moved Tirion request',
    'events.ndjson.gz',
    (a) => (a.find((e) => e.event === 'tirion-start').requestAttempt = 2),
  ],
  [
    'unmatched Tirion answer',
    'events.ndjson.gz',
    (a) =>
      a.splice(
        a.findIndex((e) => e.event === 'tirion-start'),
        1
      ),
  ],
  ['different observation on resume', 'events.ndjson.gz', (a) => (a[3].digest = '0'.repeat(64))],
  ['wrong restart flag', 'events.ndjson.gz', (a) => (a[5].resumed = false)],
  ['staged while running', 'events.ndjson.gz', (a) => (a[3].event = 'staged')],
  [
    'wrong terminal workflow',
    'events.ndjson.gz',
    (a) => (a.find((e) => e.phase === 'finished').id = 'alien'),
  ],
  ['wrong chronological order', 'events.ndjson.gz', (a) => (a[1].utc = '1970-01-01T00:00:00.000Z')],
  ['uncredited substep', 'events.ndjson.gz', (a) => a.find((e) => e.event === 'recorded').tested--],
  ['cut detached from journal', 'recovery.json', (v) => (v.attempts[0].hit.utc = v.attempts[0].end)],
  [
    'unrelated file pair',
    'recovery.json',
    (v) => {
      for (const pair of [v.committedBefore, v.committedAfter]) pair[0].digest = 'c'.repeat(64);
    },
  ],
  ['false restart', 'recovery.json', (v) => (v.attempts[1].signal = 'SIGTERM')],
  ['repeated effect write', 'recovery.json', (v) => v.effectAfter.mtime++],
  ['lost Omega identity', 'recovery.json', (v) => (v.resumedNodes[1].after = 'new')],
  ['proposal mismatch', 'proposal.json', (v) => (v.value.history[1].answerHash = 'other')],
  [
    'changed retry count',
    'proposal.json',
    (v) => {
      v.value.history.shift();
      v.digest = fingerprint(v.value);
    },
  ],
])
  test('Evidence fails closed on ' + name, async (t) => {
    const dir = copy(t);
    change(dir, file, mutate);
    await assert.rejects(readPack(dir));
  });

test('Compressed export rejects a truncated member', async (t) => {
  const dir = copy(t),
    path = join(dir, 'rows.ndjson.gz'),
    bytes = readFileSync(path);
  writeFileSync(path, bytes.subarray(0, bytes.length - 20));
  await assert.rejects(readPack(dir));
});

function unpack(dir) {
  const path = join(dir, 'state');
  mkdirSync(path);
  const data = readJson(join(proof, 'run.json'));
  for (const [name, doc] of Object.entries(data)) atomicJson(join(path, name + '.json'), doc);
  for (const key of ['recovery.json']) cpSync(join(proof, key), join(path, key));
  const entry = readJson(join(proof, 'proposal.json'));
  atomicJson(join(path, 'proposals', 'repair-' + entry.value.key + '.json'), entry);
  for (const row of list(source('rows')))
    atomicJson(join(path, 'rows', String(row.index).padStart(6, '0') + '.json'), row);
  writeFileSync(join(path, 'events.ndjson'), gunzipSync(readFileSync(source('events'))));
  return path;
}

test('Snapshotting is repeatable, read-only and refuses overwrites', async (t) => {
  const dir = copy(t),
    src = unpack(dir),
    dest = join(dir, 'new');
  const before = readJson(join(src, 'progress.json'));
  const s = await snapshot(src, dest, src);
  assert.equal(s.cases, 1556);
  assert.equal((await readPack(dest)).recovery.commits.length, 3);
  assert.deepEqual(readJson(join(src, 'progress.json')), before);
  await assert.rejects(snapshot(src, dest), /fresh/);
  await assert.rejects(snapshot(src, join(src, 'new')), /fresh/);
  await assert.rejects(snapshot(src, join(dir, 'again'), join(dir, 'missing')), /No completed/);
  assert(!existsSync(join(dir, 'again')));
});

test('Capture an active prefix without consuming a partial trailing record', async (t) => {
  const dir = copy(t),
    src = unpack(dir),
    dest = join(dir, 'prefix');
  const progress = readJson(join(src, 'progress.json'));
  delete progress.reason;
  atomicJson(join(src, 'progress.json'), progress);
  const prefix = gunzipSync(readFileSync(source('events')))
    .toString()
    .trim()
    .split('\n')
    .slice(0, -1);
  writeFileSync(join(src, 'events.ndjson'), prefix.join('\n') + '\n{"attempt":');
  const summary = await snapshot(src, dest);
  assert(!summary.complete);
  const result = await readPack(dest);
  assert(!result.recovery);
});

test('An elapsed interval alone cannot claim a six-hour shift', () => {
  const t = accumulator();
  for (const r of list(source('rows'))) include(t, r.result);
  const { manifest, progress } = readJson(join(proof, 'run.json'));
  assert.throws(
    () => finalize(t, { ...manifest, target: 21600000 }, { ...progress, reason: 'target-met' }),
    /Premature/
  );
});

test('Offline report embeds inert compressed data, never instructions from evidence', async () => {
  const pack = await readPack(proof);
  const input = '</script><img src=x onerror=alert(1)>';
  pack.manifest.modelLabel = input;
  const html = render(pack, 'zh');
  assert(html.includes('lang="zh-CN"'));
  assert(!html.includes(input));
  assert(html.includes("connect-src 'none'"));
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  const sum = createHash('sha256').update(script).digest('base64');
  assert(html.includes("'sha256-" + sum + "'"));
  const data = html.match(/id="data">([a-zA-Z0-9+/=]+)<\/script>/)[1];
  assert.equal(JSON.parse(gunzipSync(Buffer.from(data, 'base64'))).manifest.modelLabel, input);
  assert.throws(() => render(pack, 'xx'));
});

test('Protocol validates Omega failed checkpoint followed by retry and resumed supersteps', () => {
  const part = emptyPart();
  const attempt = 'attempt-1';
  const id1 = 'workflow_run_00000000-0000-4000-8000-000000000001';
  const id2 = 'workflow_run_00000000-0000-4000-8000-000000000002';
  const digest = 'a'.repeat(64);
  const task = { zone: 'America/New_York', year: 2026 };

  beginBatch({ attempt, resumed: false, task }, part);
  observeWork(
    { event: 'checkpoint', attempt, phase: 'after_superstep', step: 0, last: 'scout', next: ['scan'], id: id1 },
    part
  );
  observeWork(
    { event: 'checkpoint', attempt, phase: 'failed', step: 1, last: 'scout', next: [], id: id1 },
    part
  );
  assert.throws(
    () =>
      observeWork(
        { event: 'effect', attempt, stage: 'observations', digest },
        part
      ),
    /Expected retry/
  );
  observeWork({ event: 'retry', attempt, retry: 1 }, part);
  beginBatch({ attempt, resumed: true, task }, part);
  observeWork({ event: 'effect', attempt, stage: 'observations', digest }, part);
  observeWork(
    { event: 'checkpoint', attempt, phase: 'after_superstep', step: 2, last: 'scan', next: ['triage'], id: id2 },
    part
  );
  assert.equal(part.failures, 1);
  assert.deepEqual(part.steps, ['scout', 'scan']);
});
