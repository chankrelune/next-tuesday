import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { atomicJson, readJson, fingerprint } from '../src/store.mjs';
import { workflow } from '../src/workflow.mjs';
import { engine } from '../src/runtime.mjs';

test('A missing journal and a corrupt journal are different conditions', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'next-tuesday-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'arbitrary', 'case.json');
  assert.equal(readJson(file), null);
  const first = { year: 2026, verdict: 'pass' };
  atomicJson(file, first);
  assert.deepEqual(readJson(file), first);
  atomicJson(file, { ...first, verdict: 'held' });
  assert.notEqual(fingerprint(readJson(file)), fingerprint(first));
  writeFileSync(file, '{');
  assert.throws(() => readJson(file), SyntaxError);
});

test('The graph hands off content in source order', () => {
  const graph = workflow(['scout', 'replay', 'editor']);
  assert.deepEqual(graph.entryNodeIds, ['scout']);
  assert.equal(graph.outputNodeId, 'editor');
  assert.equal(graph.nodes.at(-1).config.inputFrom, 'nodes.replay.content');
  assert.throws(() => workflow(['a', 'a']), TypeError);
  assert.throws(() => workflow([]), TypeError);
});

test('Inference accepts only bare loopback v1 endpoints', () => {
  for (const bad of [
    'https://example.invalid/v1',
    'http://localhost/v1',
    'http://127.0.0.1:18746/v1?param=x',
    'http://127.0.0.1:18746/v1#here',
    'http://name@127.0.0.1:18746/v1',
    'http://127.0.0.1/v1/',
  ]) {
    assert.throws(() => engine(bad), /Unexpected URL/);
  }
});

import { record, evidenceFile } from '../src/ledger.mjs';
import { mission } from '../src/mission.mjs';
import { makeGraph } from '../src/graph.mjs';
import { choose } from '../src/choice.mjs';

test('Replay accepts an identical effect and refuses a silent overwrite', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'next-tuesday-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const hash = record(dir, 0, null, { message: 'ok' });
  assert.equal(record(dir, 0, null, { message: 'ok' }), hash);
  assert.throws(() => record(dir, 0, null, { message: 'changed' }), /conflict/);
  const file = evidenceFile(dir, 0);
  const prev = readJson(file);
  atomicJson(file, { ...prev, result: { message: 'altered' } });
  assert.throws(() => record(dir, 0, null, { message: 'ok' }), /conflict/);
});

test('Queue has no duplicate cases, and only known decisions are accepted', () => {
  const tasks = mission([2025, 2026], ['UTC', 'Asia/Shanghai', 'Australia/Lord_Howe']);
  assert.equal(tasks.length, 6);
  assert.equal(new Set(tasks.map(fingerprint)).size, 6);
  assert.throws(() => mission([2025, 2025], ['UTC']), TypeError);
  const graph = makeGraph(['a', 'measure', 'b'], ['measure']);
  assert.equal(graph.nodes[1].config.tool, 'measure');
  assert.equal(graph.nodes[1].config.agentId, undefined);
  assert.equal(graph.nodes[2].config.inputFrom, 'nodes.measure.content');
  assert.deepEqual(choose('quarantine: check it', ['HOLD'], 'HOLD'), { choice: 'HOLD', accepted: false });
  assert.deepEqual(choose('hold', ['HOLD'], 'HOLD'), { choice: 'HOLD', accepted: true });
});
