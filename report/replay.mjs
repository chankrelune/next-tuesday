// Rebuild only the selected calendar work after checking the ENTIRE archive.
// No model calls, saved JavaScript, credentials or live calendars enter replay.
import { strict as assert } from 'node:assert';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readPack } from './validate.mjs';
import { caseSet } from '../src/experiments.mjs';
import { underTest as reviewed } from '../src/candidate.mjs';
import { audit } from '../src/audit.mjs';
import { summarize } from '../src/summary.mjs';
import { fingerprint } from '../src/store.mjs';
import { explain } from '../src/ambiguity.mjs';
import { confinePath } from '../src/safe-path.mjs';

// Schema 1 stored minute precision, used compatible disambiguation at targets,
// and included no question next to a numeric match. This projection is used
// ONLY to reproduce its hash. Keep the new policy questions in the output.
function minute(point) {
  return { ...point, local: point.local.slice(0, 16) };
}

function historic({ sample, origin, expected, actual, drift }) {
  return {
    sample,
    origin: minute(origin),
    expected: minute(expected),
    actual: minute(actual),
    drift,
    verdict: drift === 0 ? 'pass' : 'drift',
  };
}

function rebuild(job, version, schedule) {
  const route = job.decisions.scout.choice;
  assert(['SHIFT', 'FLAT'].includes(route), 'Unknown scout decision');
  const { measured, skipped } = caseSet(job, route, schedule);
  const questions = measured.filter((r) => r.policyNeeded);
  const rows = version === 1 ? measured.map(historic) : measured;
  const checked = audit(job.zone, rows);
  assert.equal(checked.tested, rows.length);
  return {
    digest: fingerprint(rows),
    stats: summarize(rows),
    skipped: skipped.map(explain),
    differences: checked.disagreements,
    questions,
  };
}

export function compareJob(job, version) {
  const res = rebuild(job, version);
  assert.equal(res.digest, job.digest, 'Seeded scheduler output changed');
  assert.deepEqual(res.stats, job.stats);
  assert.deepEqual(res.skipped, job.skipped);
  assert.deepEqual(res.differences, job.differences);
  if (job.patch) {
    const repair = rebuild(job, version, reviewed);
    assert.equal(repair.digest, job.patch.digest, 'Reviewed candidate output changed');
    assert.equal(repair.stats.failed, job.patch.failures);
    assert.equal(repair.stats.total, job.patch.cases);
    assert.deepEqual(repair.skipped, res.skipped);
    if (job.patch.verified) assert.deepEqual(repair.differences, []);
  }
  return {
    job: job.jobId,
    zone: job.zone,
    year: job.year,
    scout: job.decisions.scout.choice,
    samples: res.stats.total,
    drift: res.stats.failed,
    nativeDifferences: res.differences.length,
    originalDigest: res.digest,
    reviewedDigest: job.patch?.digest ?? null,
    after: job.patch?.failures ?? null,
    skippedStarts: res.skipped.length,
    targetQuestions: res.questions.length,
    question: res.questions[0] ?? null,
    example: res.stats.groups[0]?.example ?? null,
  };
}

export async function replayArchive(dir, index) {
  assert(Number.isSafeInteger(index) && index >= 0, 'Expected a nonnegative batch index');
  let job;
  const { manifest, progress } = await readPack(dir, (entry) => {
    if (entry.index === index) job = entry.result;
  });
  assert(job, 'No such batch');
  assert.equal(process.versions.tz, manifest.versions.tz, 'Use the recorded time zone database');
  return { index, head: progress.parent, schema: manifest.schema, ...compareJob(job, manifest.schema) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { from: { type: 'string' }, index: { type: 'string' } } });
  if (!values.from || !/^\d+$/.test(values.index)) throw new Error('Use --from runs/NAME --index 0');
  process.stdout.write(
    JSON.stringify(await replayArchive(confinePath(values.from), Number(values.index)), null, 2) + '\n'
  );
}
