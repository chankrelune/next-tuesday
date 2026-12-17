import { checkRecovery } from './recovery.mjs';
import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, readJson } from '../src/store.mjs';
import { matchProposal } from '../src/proposal.mjs';
import { gateStatus, gatePolicy, publicSnapshot } from '../src/gate.mjs';
import { inspectJob } from '../src/quality.mjs';
import { confinePath } from '../src/safe-path.mjs';
import { checkJournal, lines, roles } from './journal.mjs';
import { include, finalize, accumulator, reduceRow } from './metrics.mjs';

const stableId = /^(run|tool_call)_[a-z0-9-]+$/;
const hash = /^[a-f0-9]{64}$/;
const testedRoles = ['scout', 'triage', 'reviewer', 'editor'];
function jobIntegrity(item, manifest, previous) {
  const r = item.result;
  inspectJob(r);
  assert.equal(r.jobId, manifest.name + '-' + String(item.index).padStart(6, '0'));
  assert.equal(r.gate, manifest.gate);
  if (manifest.schema === 2) {
    assert.equal(r.action, manifest.gatePolicy.action);
    if (manifest.gatePolicy.blocked) {
      assert.equal(r.status, 'HOLD');
      assert.equal(r.patch, null);
    }
  }
  const start = Date.parse(r.opened);
  const end = Date.parse(r.closed);
  assert(
    Number.isSafeInteger(r.jobsMs) && r.jobsMs >= 0 && r.jobsMs <= 300000,
    'Unreasonable time credit'
  );
  assert(start >= previous && end - start >= r.jobsMs, 'Overlapping or inflated time');
  assert(Number.isSafeInteger(r.stats.total) && r.stats.total > 0, 'No samples');
  assert(['CLEAN', 'REVIEW', 'HOLD'].includes(r.status));
  assert.deepEqual(Object.keys(r.ids), roles);
  assert.deepEqual(Object.keys(r.decisions), testedRoles);
  assert(Object.values(r.ids).every((id) => stableId.test(id)));
  assert.equal(new Set(Object.values(r.ids)).size, roles.length);
  assert(hash.test(r.digest) && hash.test(item.digest));
  if (r.status === 'CLEAN') assert.equal(r.stats.failed, 0);
  if (r.patch?.verified) assert(r.patch.cases === r.checked && r.patch.failures === 0);
}

export async function* verifyRows(dir, manifest, progress, t, collect) {
  const seen = new Set();
  let parent = null;
  let index = 0;
  let last = Date.parse(manifest.started);
  for await (const entry of lines(join(dir, 'rows.ndjson.gz'))) {
    const { result, digest } = entry;
    assert.equal(entry.index, index);
    assert.equal(entry.parent, parent);
    assert.equal(fingerprint({ index, parent, result }), digest, 'Chain mismatch at ' + index);
    const pair = [result.zone, result.year].join('/');
    assert(!seen.has(pair), 'Zone-year repeated');
    seen.add(pair);
    jobIntegrity(entry, manifest, last);
    last = Date.parse(result.closed);
    parent = digest;
    include(t, result);
    collect(entry);
    index++;
    yield entry;
  }
  assert.equal(progress.parent, parent);
  assert.equal(progress.count, index);
  assert(index > 0 && index <= manifest.size && last <= Date.parse(progress.asOf));
}

export function verifyProposal(x, t, keys, modules, version) {
  if (!x) {
    assert(!keys.size && !t.tirion.length, 'Missing repair entry');
    return null;
  }
  const p = x.value;
  assert.equal(fingerprint(p), x.digest);
  assert.equal(x.key, fingerprint({ repairKey: p.key }));
  for (const key of keys) assert.equal(key, p.key, 'Unknown repair');
  assert.equal(p.history.length, t.tirion.length);
  p.history.forEach((h, i) => {
    for (const k of ['input', 'output', 'accepted']) assert.equal(h[k], t.tirion[i][k]);
    assert(hash.test(h.answerHash), 'Invalid response digest');
    if (h.accepted) {
      assert.equal(i, p.history.length - 1, 'Retry after accepted response');
      if (version === 2) verifySelection(h, p, modules);
    }
  });
  assert.equal(p.accepted, p.history.at(-1).accepted);
  if (keys.size) assert(p.accepted, 'Replay without an approved selection');
  return p;
}
function verifySelection(h, p, modules) {
  assert.equal(fingerprint(h.answer), h.answerHash, 'Changed model answer');
  assert(h.selection && matchProposal(h.answer, h.code) === h.selection, 'Selection mismatch');
  assert.equal(fingerprint(h.code), p.proposed, 'Changed replay source');
  for (const module of modules) assert.equal(module, p.proposed, 'Wrong module in replay');
}

export function checkCapture(manifest) {
  if (manifest.schema === 1) {
    // Published v1 packs did not contain a verifiable public gate response.
    assert.equal(manifest.gate, 'MISSING', 'Legacy capture cannot prove the gate');
    assert.equal(manifest.evidence, null);
    return;
  }
  assert.equal(manifest.schema, 2, 'Unknown manifest schema');
  const snapshot = publicSnapshot(manifest.capture);
  if (snapshot && manifest.started)
    assert(
      Date.parse(snapshot.capturedAt) <= Date.parse(manifest.started),
      'Gate capture postdates the workflow'
    );
  assert.deepEqual(snapshot, manifest.capture, 'Unexpected data in capture');
  assert.equal(snapshot ? fingerprint(snapshot) : null, manifest.evidence, 'Wrong gate checksum');
  assert.equal(
    gateStatus(snapshot, manifest.revision, manifest.project),
    manifest.gate,
    'Wrong gate interpretation'
  );
  assert.deepEqual(gatePolicy(manifest.gate, snapshot), manifest.gatePolicy, 'Wrong workflow response');
}

async function oneRun(dir, retain) {
  const { manifest, progress } = readJson(join(dir, 'run.json'));
  checkCapture(manifest);
  const t = accumulator();
  const rows = [];
  const keys = new Set();
  const modules = new Set();
  const stream = verifyRows(dir, manifest, progress, t, (entry) => {
    const r = entry.result;
    if (r.patch) {
      keys.add(r.patch.key);
      modules.add(r.patch.module);
    }
    rows.push(reduceRow(entry, entry.index < 3));
    retain?.(entry);
  });
  const trace = await checkJournal(dir, manifest, progress, t, stream);
  const summary = finalize(t, manifest, progress);
  const saved = readJson(join(dir, 'proposal.json'));
  const proposal = verifyProposal(saved, t, keys, modules, manifest.schema);
  return { manifest, progress, summary, rows, trace, proposal };
}

export async function readPack(dir, retain) {
  const main = await oneRun(dir, retain);
  if (existsSync(join(dir, 'recovery.json'))) main.recovery = await checkRecovery(dir, main);
  const cut = join(dir, 'cut');
  if (existsSync(cut)) {
    const proof = await oneRun(cut);
    assert.equal(main.manifest.recipe, proof.manifest.recipe, 'Different engine in recovery experiment');
    main.recovery = await checkRecovery(cut, proof);
  }
  return main;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { summary, progress, recovery } = await readPack(confinePath(process.argv[2]));
  const report = {
    count: Number(progress.count),
    jobsMs: Number(progress.jobsMs),
    total: Number(progress.total),
    failed: Number(progress.failed),
    held: Number(progress.held),
    reason: String(progress.reason ?? ''),
    continuous: Boolean(summary.continuous),
    journal: Number(summary.events),
    cut: Array.isArray(recovery?.starts) ? recovery.starts.map(Number) : undefined,
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
