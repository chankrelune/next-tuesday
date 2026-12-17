// Test the windows between durable writes using disposable copies only. The
// separate SIGKILL experiment, not this test double, supplies the demo evidence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { localServer } from './local-server.mjs';
import { options } from '../src/options.mjs';
import { campaign, workspace } from '../src/campaign.mjs';
import { snapshot } from '../report/snapshot.mjs';
import { readPack } from '../report/validate.mjs';

async function temporary(t, count = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'nt-window-test-'));
  const before = process.cwd();
  t.after(() => {
    process.chdir(before);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  const { endpoint, calls } = await localServer(t);
  const settings = {
    ...options(['run', '--endpoint', endpoint, '--limit', String(count)]),
    tirion: undefined,
  };
  const root = workspace(settings.name);
  const events = join(root, 'events.ndjson');
  const journal = () =>
    readFileSync(events, 'utf8')
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
  const pack = async () => {
    await snapshot(root, 'portable');
    return readPack('portable');
  };
  const breakOn = async (point) =>
    assert.rejects(
      campaign(settings, (e) => {
        if (e.event === point) throw new Error('test interruption');
      }),
      /test interruption/
    );
  return { dir, root, calls, settings, events, journal, pack, breakOn };
}
const empty = () => {};
const stamp = (path) => [statSync(path).mtimeMs, readFileSync(path, 'utf8')];

test('A prepared job can be sealed on a later attempt with no repeated inference', async (t) => {
  const f = await temporary(t);
  await f.breakOn('staged');
  const ready = join(f.root, 'jobs/000000/ready.json');
  const old = stamp(ready);
  await campaign(f.settings, empty);
  assert.equal(f.calls.length, 4);
  assert.deepEqual(stamp(ready), old);
  const report = await f.pack();
  assert.equal(report.summary.starts.length, 2);
  assert.equal(report.summary.cases, 518);
  assert.equal(f.journal().filter((e) => e.event === 'recorded').length, 1);
});
test('An atomic row can outlive the process that was about to announce it', async (t) => {
  const f = await temporary(t);
  await f.breakOn('recorded');
  const row = join(f.root, 'rows/000000.json');
  const old = stamp(row);
  // Isolate the exact disk image between the row rename and the log append.
  const all = f.journal();
  assert.equal(all.pop().event, 'recorded');
  writeFileSync(f.events, all.map((e) => JSON.stringify(e) + '\n').join(''));
  const recovered = await campaign(f.settings, empty);
  assert.equal(recovered.count, 1);
  assert.equal(f.calls.length, 4);
  assert.deepEqual(stamp(row), old);
  const report = await f.pack();
  assert.equal(report.summary.batches, 1);
  assert.equal(report.summary.continuous, false);
  const entries = f.journal().filter((e) => e.recovered);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].recovered.digest, recovered.parent);
});
test('A completed log remains unchanged when the command is repeated', async (t) => {
  const f = await temporary(t);
  await campaign(f.settings, empty);
  const old = stamp(f.events);
  const result = await campaign(f.settings, empty);
  assert.equal(result.count, 1);
  assert.deepEqual(stamp(f.events), old);
  assert.equal(f.calls.length, 4);
  const report = await f.pack();
  assert.equal(report.summary.starts.length, 1);
});
test('A stopped run may resume, and cannot claim to have been continuous', async (t) => {
  const f = await temporary(t, 2);
  let halt = false;
  await campaign(
    f.settings,
    (e) => {
      if (e.event === 'recorded') halt = true;
    },
    () => halt
  );
  assert.equal(f.calls.length, 4);
  await campaign(f.settings, empty);
  assert.equal(f.calls.length, 8);
  const report = await f.pack();
  assert.equal(report.summary.continuous, false);
  assert.deepEqual(
    report.summary.starts.map((x) => x.from),
    [0, 1]
  );
  assert.equal(report.summary.batches, 2);
  assert.equal(f.journal().filter((e) => e.event === 'stop').length, 2);
});
