import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { atomicJson, fingerprint, readJson } from '../src/store.mjs';
import { execute } from '../src/run.mjs';
import { makeGraph } from '../src/graph.mjs';
import { engine } from '../src/runtime.mjs';
import { registerTools, agentsFor } from '../src/crew.mjs';
import { parseRevision, buildRunArgs, wantsCut } from '../tools/cut-power.mjs';
import { publicReader } from '../report/sonar.mjs';
import { confinePath } from '../src/safe-path.mjs';
import { localServer } from './local-server.mjs';

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nt-resume-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('execute rejects changed inputs and short-circuits already finished checkpoints', async (t) => {
  const dir = tempDir(t);
  const file = join(dir, 'omega.json');
  const graph = makeGraph(['step1'], ['step1']);
  const agents = [];
  const input = { input: 'hello', sessionId: 'run-1' };

  atomicJson(file, {
    key: 'wrong-key',
    checkpoint: { phase: 'finished', state: { nodes: {} } },
  });
  await assert.rejects(
    execute({ runtime: {}, agents, graph, input, file }),
    /Input changed/
  );

  const key = fingerprint({ graph, input, agents });
  atomicJson(file, {
    key,
    checkpoint: { phase: 'finished', state: { nodes: { step1: { id: 'tool_call_1', content: 'ok' } } } },
  });
  const nodes = await execute({ runtime: null, agents, graph, input, file });
  assert.deepEqual(nodes, { step1: { id: 'tool_call_1', content: 'ok' } });
});

test('execute resumes mid-graph from a saved Omega checkpoint and reports failed steps', async (t) => {
  const dir = tempDir(t);
  const { endpoint } = await localServer(t);

  const graph = makeGraph(['scout', 'scan', 'triage'], ['scan']);
  const agents = agentsFor({ scout: 'Answer SHIFT', triage: 'Answer PASS' });
  const input = { input: 'probe', sessionId: 'resume-1' };
  const file = join(dir, 'omega.json');

  let calls = 0;
  const crashingRuntime = registerTools(engine(endpoint, 'default_model'), {
    async scan() {
      calls++;
      if (calls === 1) throw new Error('Simulated tool failure');
      return 'done';
    },
  });

  await assert.rejects(
    execute({ runtime: crashingRuntime, agents, graph, input, file }),
    /Workflow failed at scan/
  );

  const saved = readJson(file);
  assert.ok(saved);
  assert.notEqual(saved.checkpoint.phase, 'finished');
  assert.deepEqual(saved.checkpoint.completedNodeIds, ['scout']);
  const scoutId = saved.checkpoint.state.nodes.scout.id;

  const resumedRuntime = registerTools(engine(endpoint, 'default_model'), {
    async scan() {
      calls++;
      return 'done';
    },
  });
  const nodes = await execute({ runtime: resumedRuntime, agents, graph, input, file });
  assert.equal(nodes.scout.id, scoutId);
  assert.equal(nodes.scan.content, 'done');
  assert.equal(calls, 2);
});

test('cut-power helpers parse revisions, build CLI args and classify kill boundaries', () => {
  const sha = 'a'.repeat(40);
  assert.equal(parseRevision([]), 'local');
  assert.equal(parseRevision(['--revision', sha]), sha);
  assert.equal(parseRevision(['--revision=' + sha]), sha);
  assert.equal(parseRevision(['--revision', 'local']), 'local');
  assert.throws(() => parseRevision(['--revision', 'not-a-sha']), TypeError);
  assert.throws(() => parseRevision(['--revision=1234']), TypeError);
  assert.throws(() => parseRevision(['--revision']), TypeError);

  assert.deepEqual(buildRunArgs('cut-1', sha, 'Qwen'), [
    'run',
    '--name',
    'cut-1',
    '--limit',
    '3',
    '--revision',
    sha,
    '--model-label',
    'Qwen',
  ]);

  assert.equal(wantsCut({ index: 0, event: 'effect', stage: 'observations' }, 'effect'), true);
  assert.equal(wantsCut({ index: 1, event: 'effect', stage: 'observations' }, 'effect'), false);
  assert.equal(wantsCut({ index: 1, event: 'recorded' }, 'render'), true);
  assert.equal(wantsCut({ index: 2, event: 'checkpoint', last: 'triage' }, 'checkpoint'), true);
  assert.equal(wantsCut({ index: 2, event: 'checkpoint', last: 'scout' }, 'checkpoint'), false);
  assert.equal(wantsCut({ index: 2, event: 'stop' }, 'normal'), false);
});

test('publicReader handles successful and non-OK HTTP responses without network access', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), method: init.method, credentials: init.credentials });
    return { ok: true, status: 200, json: async () => ({ branches: [] }) };
  };
  const read = publicReader('eu');
  const ok = await read('branches', { project: 'demo' });
  assert.deepEqual(ok, { branches: [] });
  assert.equal(seen[0].url, 'https://sonarcloud.io/api/project_branches/list?project=demo');
  assert.equal(seen[0].credentials, 'omit');

  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(read('measures', { component: 'demo' }), /returned 503/);
});

test('confinePath keeps CLI paths inside the working directory', () => {
  const root = join(tmpdir(), 'nt-safe-root');
  assert.equal(confinePath('runs/shift', root), join(root, 'runs', 'shift'));
  assert.equal(confinePath('.', root), root);
  assert.throws(() => confinePath('', root), TypeError);
  assert.throws(() => confinePath('bad\0path', root), TypeError);
  assert.throws(() => confinePath('../escape.json', root), RangeError);
  assert.throws(() => confinePath('/etc/passwd', root), RangeError);
});
