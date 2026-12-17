// Offline contract double. Never used by the app, evidence, demo or long runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { options } from '../src/options.mjs';
import { campaign, examine, workspace } from '../src/campaign.mjs';
import { inspectJob } from '../src/quality.mjs';
import { lock } from '../src/lock.mjs';
import { readJson, atomicJson } from '../src/store.mjs';

async function localServer(t) {
  const calls = [];
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const p of req) parts.push(p);
    const message = JSON.parse(Buffer.concat(parts).toString());
    const role = calls.length % 4;
    const answers = ['SHIFT', 'FAIL', 'FIX', 'DEFECT'];
    calls.push({ url: req.url, model: message.model, prompt: message.messages.at(-1).content });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        id: 'contract-' + calls.length,
        object: 'chat.completion',
        created: 0,
        model: 'test',
        choices: [
          { index: 0, message: { role: 'assistant', content: answers[role] }, finish_reason: 'stop' },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 },
      })
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { endpoint: 'http://127.0.0.1:' + server.address().port + '/v1', calls };
}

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
