import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { main } from '../src/cli.mjs';
import { options } from '../src/options.mjs';
import { localServer } from './local-server.mjs';

const file = fileURLToPath(new URL('../fixtures/export.json', import.meta.url));
const command = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
test('Human help and machine-readable output use standard streams', () => {
  const run = (...args) =>
    spawnSync(process.execPath, [command, ...args], { encoding: 'utf8', timeout: 25000 });
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /fixtures\/export/);
  const ok = run('check', '--input', file);
  assert.equal(ok.status, 0);
  assert.equal(ok.stderr, '');
  const data = JSON.parse(ok.stdout);
  assert.deepEqual(
    data.results.map((r) => r.drift),
    [60, 0]
  );
  const missing = run('check');
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /needs --input/);
});
test('Local check and replay use no model or online service', async () => {
  const back = (r) => r;
  const example = await main(options(['check', '--input', file]), back);
  assert.deepEqual(
    example.results.map((r) => r.driftNanoseconds),
    ['3600000000000', '0']
  );
  const replay = await main(options(['replay', '--year', '2026', '--zone', 'Asia/Shanghai']), back);
  assert.equal(replay.stats.failed, 0);
  assert.equal(replay.stats.total, 416);
  await assert.rejects(main(options(['check']), back), /needs --input/);
  await assert.rejects(main(options(['bogus']), back), /Unknown action/);
});
test('Stop finishes the current batch, detaches both signal handlers and permits inspection', async (t) => {
  const before = process.cwd();
  const folder = mkdtempSync(join(tmpdir(), 'nt-cli-test-'));
  t.after(() => {
    process.chdir(before);
    rmSync(folder, { recursive: true, force: true });
  });
  process.chdir(folder);
  const { endpoint, calls } = await localServer(t);
  const settings = { ...options(['run', '--endpoint', endpoint, '--limit', '2']), tirion: undefined };
  const signals = new EventEmitter();
  const events = [];
  const result = await main(
    settings,
    (e) => {
      events.push(e.event);
      if (e.event === 'begin') signals.emit('SIGTERM');
    },
    signals
  );
  assert.equal(result.count, 1);
  assert.equal(calls.length, 4);
  assert.equal(events.at(-1), 'stop');
  assert.deepEqual(signals.eventNames(), []);
  const report = await main(options(['inspect']), (r) => r);
  assert.equal(report.progress.reason, 'stopped');
  assert.equal(report.details.batches, 1);
  assert.equal(report.head, result.parent);
});
