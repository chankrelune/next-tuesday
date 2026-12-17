import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { replayArchive, compareJob } from '../report/replay.mjs';
import { lines } from '../report/journal.mjs';
import { measure } from '../src/experiments.mjs';

const data = fileURLToPath(new URL('../runs/recovery/', import.meta.url));

test('Unpack a historical New York failure and recompute both digests from scratch', async () => {
  const result = await replayArchive(data, 0);
  assert.equal(result.zone, 'America/New_York');
  assert.equal(result.samples, 518);
  assert.equal(result.drift, 73);
  assert.equal(result.after, 0);
  assert.equal(result.nativeDifferences, 0);
  assert.equal(result.targetQuestions, 1);
  assert.equal(result.question.kind, 'fold');
  assert.equal(result.question.requested, '2026-11-01T01:30');
  assert.equal(result.originalDigest, '6a91b3f3efb9ca9f3f38fa626ce0232ac8785054cfd3186109d8dbdb1c9653d4');
  assert.equal(result.reviewedDigest, '4a951d66a9cc4e007939f9abe98b0e596f6dad4e4bed5bc657b85bb784e2f32f');
});

test('Clean control has no fabricated candidate replay', async () => {
  const result = await replayArchive(data, 2);
  assert.equal(result.zone, 'Asia/Shanghai');
  assert.equal(result.drift, 0);
  assert.equal(result.after, null);
  assert.equal(result.reviewedDigest, null);
  assert.equal(result.question, null);
  await assert.rejects(replayArchive(data, 3), /No such batch/);
  await assert.rejects(replayArchive(data, -1), /nonnegative/);
});

test('A validly formatted digest alone cannot vouch for a scheduler', async () => {
  const iterator = lines(join(data, 'rows.ndjson.gz'));
  const {
    value: { result },
  } = await iterator.next();
  await iterator.return();
  result.digest = 'a'.repeat(64);
  assert.throws(() => compareJob(result, 1), /scheduler output changed/);
  result.decisions.scout.choice = 'UNKNOWN';
  assert.throws(() => compareJob(result, 1), /Unknown scout/);
});

test('A schema 2 replay preserves the policy annotations', () => {
  const job = {
    jobId: 'typed-fields',
    decisions: { scout: { choice: 'SHIFT' } },
    zone: 'America/New_York',
    year: 2026,
  };
  const measured = measure(job, 'SHIFT');
  const result = compareJob({ ...job, ...measured }, 2);
  assert.equal(result.targetQuestions, measured.targets.length);
  assert.equal(result.question.verdict, 'review');
});
