import { reconcile, receipt } from './reconcile.mjs';
import { join } from 'node:path';
import { mkdirSync, statSync, existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { setTimeout as backoff } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { mission } from './mission.mjs';
import { orderedZones } from './zones.mjs';
import { orderedYears } from './years.mjs';
import { atomicJson, readJson, fingerprint } from './store.mjs';
import { manifest } from './metadata.mjs';
import { lock } from './lock.mjs';
import { append } from './log.mjs';
import { inspectChain } from './chain.mjs';
import { record } from './ledger.mjs';
import { overview } from './overview.mjs';
import { inspectJob, inspectSnapshot } from './quality.mjs';
import { session } from './session.mjs';
import { elapsedCredit } from './time.mjs';

const iso = () => new Date().toISOString();
const stem = (index) => String(index).padStart(6, '0');
export const workspace = (name) => join('.state', name);
export const batchPath = (root, index) => join(root, 'jobs', stem(index));

export function examine(root) {
  const recipe = readJson(join(root, 'manifest.json'));
  if (!recipe) throw new Error('No run with this name');
  const state = inspectChain(join(root, 'rows'));
  for (const row of state.rows) inspectJob(row);
  const details = overview(state.rows);
  const progress = readJson(join(root, 'progress.json'));
  if (progress?.count > state.index) throw new Error('Journal is missing a previously committed row');
  return { recipe, state, details, progress };
}

function begin(root, options, work) {
  const info = manifest(options, work);
  const file = join(root, 'manifest.json');
  const previous = readJson(file);
  if (!previous) {
    atomicJson(file, { ...info, started: iso() });
  } else {
    const { started, ...frozen } = previous;
    if (!started || fingerprint(frozen) !== fingerprint(info)) {
      throw new Error('Run settings, code or input changed. Choose another run name.');
    }
  }
  return examine(root);
}

function eventSink(root, attempt, output) {
  return (event, data) => {
    const entry = { ...data, utc: iso(), attempt, event };
    append(join(root, 'events.ndjson'), entry);
    output(entry);
  };
}

function batchSettings(ctx, index) {
  const { root, emit, options, recipe } = ctx;
  const jobId = options.name + '-' + stem(index);
  return {
    jobId,
    folder: batchPath(root, index),
    repairs: join(root, 'proposals'),
    endpoint: options.endpoint,
    model: options.model,
    tirion: options.tirion,
    gate: recipe.gate,
    quality: recipe.gatePolicy,
    emit: (event, data) => emit(event, { index, ...data }),
  };
}

async function runBatch(ctx, index, task) {
  const settings = batchSettings(ctx, index);
  const staged = join(settings.folder, 'ready.json');
  const ready = readJson(staged);
  if (ready) {
    if (ready.jobId !== settings.jobId || ready.zone !== task.zone || ready.year !== task.year) {
      throw new Error('Staged row does not match the queue');
    }
    inspectJob(ready);
    const final = inspectSnapshot(settings.folder);
    if (final.id !== ready.finalRun) throw new Error('Wrong staged checkpoint');
    settings.emit('restaged', { digest: fingerprint(ready), computedBy: ready.attempt });
    return ready;
  }
  const opened = iso();
  const before = performance.now();
  settings.emit('begin', { task, resumed: existsSync(join(settings.folder, 'omega.json')) });
  const row = await session(settings, task);
  const snapshot = inspectSnapshot(settings.folder);
  const closed = iso();
  const jobsMs = elapsedCredit(before, performance.now(), Date.parse(closed) - Date.parse(opened));
  const value = { ...row, opened, closed, jobsMs, attempt: ctx.attempt, finalRun: snapshot.id };
  inspectJob(value);
  atomicJson(staged, value);
  settings.emit('staged', { digest: fingerprint(value) });
  return value;
}

async function retryBatch(ctx, index, task) {
  for (let retry = 0; ; retry++) {
    try {
      return await runBatch(ctx, index, task);
    } catch (err) {
      if (retry >= 2 || !String(err.message).startsWith('Workflow ')) throw err;
      ctx.emit('retry', { index, retry: retry + 1 });
      await backoff(500 * (retry + 1));
    }
  }
}

function startCounts(details, recipe, state) {
  return {
    started: recipe.started,
    asOf: iso(),
    count: state.index,
    parent: state.parent,
    jobsMs: details.jobsMs,
    total: details.total,
    failed: details.failed,
    held: details.held,
    checked: 0,
    skipped: 0,
  };
}
function seedProgress(details, recipe, state) {
  const progress = startCounts(details, recipe, state);
  for (const row of state.rows) {
    progress.checked += row.checked;
    progress.skipped += row.skipped.length;
  }
  return progress;
}
function stopReason(halted, reached) {
  if (halted) return 'stopped';
  if (reached) return 'target-met';
  return 'queue-complete';
}
function assertDurationMet(target, reached, halted) {
  if (target && !reached && !halted) throw new Error('Queue exhausted before requested duration');
}
function book(progress, row, digest) {
  progress.count++;
  progress.parent = digest;
  progress.jobsMs += row.jobsMs;
  progress.total += row.stats.total;
  progress.failed += row.stats.failed;
  progress.held += Number(row.status === 'HOLD');
  progress.checked += row.checked;
  progress.skipped += row.skipped.length;
  progress.asOf = iso();
}

export async function campaign(options, output, halt = () => false) {
  const work = mission(orderedYears(), orderedZones()).slice(0, options.maximum);
  const root = workspace(options.name);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (!statSync(root).isDirectory()) throw new Error('Missing workspace');
  const release = lock(root);
  const attempt = randomUUID();
  const emit = eventSink(root, attempt, output);
  try {
    const { recipe, state, details, progress: saved } = begin(root, options, work);
    const { done, recovered } = reconcile(root, saved, state);
    if (done) {
      if (options.target && saved.jobsMs < options.target)
        throw new Error('Queue exhausted before requested duration');
      return saved;
    }
    const progress = seedProgress(details, recipe, state);
    const ctx = { root, options, recipe, emit, attempt };
    emit('start', {
      name: recipe.name,
      resumeAt: progress.count,
      gate: recipe.gate,
      engine: recipe.versions,
      ...(recovered ? { recovered } : {}),
    });
    const reached = () => options.target > 0 && progress.jobsMs >= options.target;
    const file = join(root, 'progress.json');
    if (state.index > (saved?.count ?? 0)) atomicJson(file, progress);
    while (progress.count < work.length && !reached() && !halt()) {
      const index = progress.count;
      const row = await retryBatch(ctx, index, work[index]);
      const digest = record(join(root, 'rows'), index, progress.parent, row);
      emit('recorded', receipt(index, digest, row));
      book(progress, row, digest);
      atomicJson(file, progress);
    }
    const reason = stopReason(halt(), reached());
    atomicJson(file, { ...progress, reason });
    emit('stop', { reason, ...progress });
    assertDurationMet(options.target, reached(), halt());
    return progress;
  } finally {
    release();
  }
}
