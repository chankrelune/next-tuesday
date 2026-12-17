import { strict as assert } from 'node:assert';

export function accumulator() {
  return {
    batches: 0,
    cases: 0,
    failed: 0,
    badTimers: 0,
    skipped: 0,
    jobsMs: 0,
    checked: 0,
    held: 0,
    review: 0,
    clean: 0,
    patches: 0,
    verified: 0,
    retested: 0,
    remaining: 0,
    agentDifferences: 0,
    fallbacks: 0,
    datesDisagree: 0,
    primary: 0,
    primaryFailed: 0,
    zones: new Set(),
    years: new Set(),
    affectedZones: new Set(),
    setupExceptions: new Set(),
    starts: [],
    reconciled: 0,
    reusedStages: 0,
    retry: 0,
    checkpoints: 0,
    tirion: [],
    effects: 0,
    events: 0,
    slots: new Map(),
  };
}

function trackWindow(t, row) {
  const key = row.closed.slice(0, 15); // ten-minute bucket in UTC, indexed by completion
  if (!t.slots.has(key))
    t.slots.set(key, { at: key + '0:00Z', batches: 0, cases: 0, failed: 0, jobsMs: 0 });
  const bucket = t.slots.get(key);
  bucket.batches++;
  bucket.cases += row.stats.total;
  bucket.failed += row.stats.failed;
  bucket.jobsMs += row.jobsMs;
}

export function include(t, r) {
  t.batches++;
  t.zones.add(r.zone);
  t.years.add(r.year);
  if (r.stats.failed) t.affectedZones.add(r.zone);
  t.cases += r.stats.total;
  t.failed += r.stats.failed;
  t.badTimers += r.stats.badTimers;
  t.skipped += r.skipped.length;
  for (const skip of r.skipped) t.setupExceptions.add(skip.sample.zone + ' ' + skip.sample.local);
  t.jobsMs += r.jobsMs;
  t.checked += r.checked;
  t.primary += r.primary;
  t.primaryFailed += r.primaryFailures;
  t.datesDisagree += r.differences.length;
  t.held += Number(r.status === 'HOLD');
  t.review += Number(r.status === 'REVIEW');
  t.clean += Number(r.status === 'CLEAN');
  t.agentDifferences += Number(Object.values(r.independentReview).some(Boolean));
  t.fallbacks += Object.values(r.decisions).filter((d) => !d.accepted).length;
  if (r.patch) {
    t.patches++;
    t.verified += Number(r.patch.verified);
    t.retested += r.patch.cases;
    t.remaining += r.patch.failures;
  }
  trackWindow(t, r);
}

export function finalize(t, manifest, progress) {
  for (const [key, val] of Object.entries({
    jobsMs: t.jobsMs,
    count: t.batches,
    checked: t.checked,
    total: t.cases,
    failed: t.failed,
    held: t.held,
    skipped: t.skipped,
    started: manifest.started,
  }))
    assert.equal(progress[key], val, key + ' differs from progress');
  const wall = Date.parse(progress.asOf) - Date.parse(manifest.started);
  assert(wall >= t.jobsMs, 'More active time than wall time');
  const complete = progress.reason === 'target-met' && t.jobsMs >= manifest.target && manifest.target > 0;
  if (progress.reason === 'target-met') assert(complete, 'Premature stop');
  if (progress.reason === 'queue-complete') assert.equal(t.batches, manifest.size);
  const continuous = complete && t.starts.length === 1 && t.jobsMs >= 21_600_000;
  return {
    ...t,
    wall,
    complete,
    continuous,
    affectedZones: t.affectedZones.size,
    zones: t.zones.size,
    years: [...t.years].sort((a, b) => b - a),
    setupExceptions: t.setupExceptions.size,
    slots: [...t.slots.values()],
  };
}

function compactCase({ sample, origin, expected, actual, drift }) {
  const fmt = (p) => [p.local, p.utc, p.offset];
  return {
    weeks: sample.weeks,
    intent: sample.intent,
    origin: fmt(origin),
    expected: fmt(expected),
    actual: fmt(actual),
    drift,
  };
}

// Keep all zone-years browsable. Larger raw Omega IDs are in the portable evidence pack.
export function reduceRow({ index, result: r, digest }, includeIds = false) {
  return {
    index,
    digest,
    zone: r.zone,
    year: r.year,
    closed: r.closed,
    ms: r.jobsMs,
    total: r.stats.total,
    failed: r.stats.failed,
    badTimers: r.stats.badTimers,
    primary: r.primary,
    primaryFailed: r.primaryFailures,
    status: r.status,
    repair: r.patch ? [r.patch.verified, r.patch.cases, r.patch.failures] : null,
    differences: r.differences.length,
    checks: Object.entries(r.decisions).map(([name, d]) => [name, d.choice, d.accepted]),
    mismatch: Object.values(r.independentReview).some(Boolean),
    control: r.adjacent ? compactCase(r.adjacent) : null,
    findings: r.findings.map((f) => ({
      ...compactCase(f.witness),
      count: f.count,
      timerPassed: f.timerPassed,
      clockFailed: f.clockFailed,
    })),
    skipped: r.skipped
      .filter(
        (x, i, items) =>
          !items.slice(0, i).some((old) => old.earlier === x.earlier && old.later === x.later)
      )
      .map((x) => [x.sample.local, x.kind, x.earlier, x.later]),
    ...(includeIds ? { ids: r.ids } : {}),
  };
}
