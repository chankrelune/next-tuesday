// A separate harness terminates only its own disposable workers. The shipping
// workflow has no simulated clock, injected replies, or special recovery path.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { options } from '../src/options.mjs';
import { atomicJson, readJson, fingerprint } from '../src/store.mjs';
import { campaign, examine, workspace, batchPath } from '../src/campaign.mjs';

const cli = fileURLToPath(import.meta.url);
const worker = process.argv[2] === '--isolated-child' && Boolean(process.send);
const utc = () => new Date().toISOString();
function wantsCut(row, point) {
  switch (point) {
    case 'effect':
      return row.index === 0 && row.event === 'effect' && row.stage === 'observations';
    case 'render':
      return row.index === 1 && row.event === 'recorded';
    case 'checkpoint':
      return row.index === 2 && row.event === 'checkpoint' && row.last === 'triage';
    default:
      return false;
  }
}

async function childRun() {
  const [point, name] = process.argv.slice(3);
  const settings = options([
    'run',
    '--name',
    name,
    '--limit',
    '3',
    '--model-label',
    process.env.LOCAL_MODEL_LABEL || 'user-supplied local model',
  ]);
  await campaign(settings, (row) => {
    if (wantsCut(row, point)) {
      // Freeze inside the synchronous observer. The parent reads the event
      // written before this callback and kills this specific child externally.
      process.send({ cut: point, index: row.index, utc: row.utc });
      process.kill(process.pid, 'SIGSTOP');
    }
  });
}
function capture(file) {
  return {
    bytes: statSync(file).size,
    digest: fingerprint(readFileSync(file, 'utf8')),
    mtime: statSync(file).mtimeMs,
  };
}

async function attempt(name, point) {
  const start = utc();
  const child = spawn(process.execPath, [cli, '--isolated-child', point, name], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  let hit;
  child.on('message', (data) => {
    if (data.cut === point && point !== 'normal') {
      hit = data;
      child.kill('SIGKILL');
    }
  });
  const failSafe = setTimeout(() => child.kill('SIGKILL'), 360000);
  const [code, signal] = await once(child, 'exit');
  clearTimeout(failSafe);
  const row = { point, pid: child.pid, start, end: utc(), hit, code, signal };
  console.log(JSON.stringify(row));
  if (point === 'normal') assert.equal(code, 0);
  else {
    assert.equal(signal, 'SIGKILL');
    assert.equal(hit?.cut, point);
  }
  return row;
}

async function verify() {
  if (process.platform === 'win32') throw new Error('This harness needs POSIX process signals');
  const name = 'cut-' + randomUUID().slice(0, 12);
  const root = workspace(name);
  assert.ok(!existsSync(root));
  const attempts = [];
  const job = (n) => batchPath(root, n);
  const checkpoint = (n) => readJson(join(job(n), 'omega.json')).checkpoint;
  const row = (n) => join(root, 'rows', String(n).padStart(6, '0') + '.json');

  attempts.push(await attempt(name, 'effect'));
  const firstNode = checkpoint(0).state.nodes.scout.id;
  const effect = join(job(0), 'observations.json');
  const before = capture(effect);
  assert.deepEqual(checkpoint(0).completedNodeIds, ['scout']);

  attempts.push(await attempt(name, 'render'));
  assert.equal(checkpoint(0).state.nodes.scout.id, firstNode);
  assert.deepEqual(capture(effect), before);
  assert.equal(examine(root).state.index, 2);
  assert.equal(readJson(join(root, 'progress.json')).count, 1);
  const committed = [capture(row(0)), capture(row(1))];

  attempts.push(await attempt(name, 'checkpoint'));
  const partial = checkpoint(2);
  const prefix = partial.completedNodeIds;
  assert.deepEqual(prefix, ['scout', 'scan', 'triage']);

  attempts.push(await attempt(name, 'normal'));
  assert.deepEqual([capture(row(0)), capture(row(1))], committed);
  for (const id of prefix) assert.equal(partial.state.nodes[id].id, checkpoint(2).state.nodes[id].id);
  const { state, details } = examine(root);
  assert.equal(state.index, 3);
  assert.equal(new Set(state.rows.map((r) => r.jobId)).size, 3);
  assert.equal(new Set(attempts.map((a) => a.pid)).size, 4);
  const events = readFileSync(join(root, 'events.ndjson'), 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s));
  const commits = events.filter((e) => e.event === 'recorded').map((e) => e.index);
  assert.deepEqual(commits, [0, 1, 2]);
  const starts = events.filter((e) => e.event === 'start').map((e) => e.resumeAt);
  assert.deepEqual(starts, [0, 0, 2, 2]);
  const proof = {
    name,
    attempts,
    starts,
    commits,
    firstNode,
    effectBefore: before,
    effectAfter: capture(effect),
    committedBefore: committed,
    committedAfter: [capture(row(0)), capture(row(1))],
    resumedNodes: prefix.map((id) => ({
      id,
      before: partial.state.nodes[id].id,
      after: checkpoint(2).state.nodes[id].id,
    })),
    details,
    head: state.parent,
  };
  atomicJson(join(root, 'recovery.json'), proof);
  console.log(
    JSON.stringify({ name, starts, commits, total: details.total, verified: true, head: state.parent })
  );
}
process.umask(0o077);
if (worker) await childRun();
else await verify();
