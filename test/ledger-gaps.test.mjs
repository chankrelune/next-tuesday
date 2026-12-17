import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { lock } from '../src/lock.mjs';
import { tailEntry, reconcile } from '../src/reconcile.mjs';
import { inspectChain } from '../src/chain.mjs';
import { atomicJson } from '../src/store.mjs';
import { record } from '../src/ledger.mjs';

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'tu-ledger-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('Two successive owners cannot release each other', (t) => {
  const root = scratch(t);
  const first = lock(root);
  assert.throws(() => lock(root), /already/);
  first();
  const second = lock(root);
  first();
  assert.throws(() => lock(root), /already/);
  second();
  second();
  assert.equal(existsSync(join(root, 'writer')), false);
});
test('A stale writer is replaceable, ambiguous on-disk owners are not', (t) => {
  const root = scratch(t);
  const slot = join(root, 'writer');
  const key = randomUUID();
  const marker = join(slot, key + '.json');
  atomicJson(marker, { key, pid: 0 });
  assert.throws(() => lock(root), /Invalid writer/);
  atomicJson(marker, { key, pid: 2_000_000_000 });
  const release = lock(root);
  assert(!readdirSync(slot).includes(key + '.json'));
  release();
  mkdirSync(slot);
  writeFileSync(join(slot, 'foreign'), 'keep');
  assert.throws(() => lock(root), /Unrecognized/);
  const other = scratch(t);
  writeFileSync(join(other, 'owner.json'), '{}');
  assert.throws(() => lock(other), /previous engine/);
});

test('A missing earlier row cannot make a ledger look empty', (t) => {
  const root = scratch(t);
  record(root, 2, null, { test: true });
  assert.throws(() => inspectChain(root), /contiguous/);
});
test('A partial journal line is preserved for review', (t) => {
  const file = join(scratch(t), 'events.ndjson');
  assert.equal(tailEntry(file), null);
  writeFileSync(file, '');
  assert.equal(tailEntry(file), null);
  writeFileSync(file, '{"index":0}\n{"index":');
  assert.throws(() => tailEntry(file), /fragment/);
  writeFileSync(file, '{"valid":true}\n'.repeat(24000) + '{"end":"三"}\n');
  assert.deepEqual(tailEntry(file), { end: '三' });
  writeFileSync(file, 'x'.repeat(270000) + '\n');
  assert.throws(() => tailEntry(file), /large/);
});
test('An unrelated or missing effect cannot silently acquire a receipt', (t) => {
  const dir = scratch(t);
  const row = { zone: 'UTC', year: 2026 };
  const folder = join(dir, 'rows');
  record(folder, 0, null, row);
  const state = inspectChain(folder);
  assert.throws(() => reconcile(dir, null, state), /reconcile/);
  assert.throws(() => reconcile(dir, { count: 1, parent: 'wrong' }, state), /another ledger/);
  assert.throws(() => reconcile(dir, { count: -2 }, state), /gap/);
  const file = join(dir, 'events.ndjson');
  writeFileSync(file, JSON.stringify({ event: 'stop', count: 0, parent: null }) + '\n');
  assert.throws(() => reconcile(dir, { count: 1, parent: state.parent }, state), /Final event/);
});
