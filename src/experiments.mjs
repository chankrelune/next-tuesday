import { explain } from './ambiguity.mjs';
import { Temporal } from '@js-temporal/polyfill';
import { compare } from './matrix.mjs';
import { samples } from './samples.mjs';
import { audit } from './audit.mjs';
import { summarize } from './summary.mjs';
import { fingerprint } from './store.mjs';
import { survey } from './survey.mjs';
import { tuesdays } from './slots.mjs';
import { minimize } from './minimize.mjs';
import { correction, repairKey } from './repair.mjs';
import { underTest as fixed } from './candidate.mjs';

function extraLocals(year, route) {
  const dates = tuesdays(year).map((local) => Temporal.PlainDateTime.from(local).toPlainDate());
  // Check a different weekday and hour from the Tuesday morning matrix.
  // A transition-prone zone gets Sunday mornings. A control gets end-of-day Mondays.
  return dates.map((date) =>
    route === 'SHIFT'
      ? date.add({ days: 5 }).toString() + 'T01:30'
      : date.subtract({ days: 1 }).toString() + 'T23:45'
  );
}

export function caseSet({ zone, year }, route, schedule) {
  const rows = [];
  const base = survey(zone, year, schedule, rows);
  const bonus = samples(zone, extraLocals(year, route), schedule);
  const skipped = [...base.skipped.map((item) => item.sample), ...bonus.filter((r) => r.skipped)];
  const measured = rows.concat(bonus.filter((row) => !row.skipped));
  return { measured, base, skipped };
}

export function measure(task, route, schedule) {
  const { measured, base, skipped } = caseSet(task, route, schedule);
  const checks = audit(task.zone, measured);
  return {
    stats: summarize(measured),
    skipped: skipped.map(explain),
    targets: measured
      .filter((r) => r.policyNeeded)
      .map((r) => ({
        local: r.sample.local,
        weeks: r.sample.weeks,
        kind: r.kind,
        requested: r.requested,
        earlierUtc: r.earlierUtc,
        laterUtc: r.laterUtc,
        rule: r.rule,
      })),
    digest: fingerprint(measured),
    primary: base.stats.total,
    standardFailed: base.stats.failed,
    adjacent: base.controls[0] ?? null,
    tested: checks.tested,
    differences: checks.disagreements,
  };
}

export function compress(scan, focus, schedule) {
  const prioritizeTimers = scan.stats.badTimers || focus === 'PASS';
  const findings = minimize(scan.stats, prioritizeTimers ? 'TIMER' : 'CLOCK', schedule);
  // When a model votes to clear a batch, try to falsify it before passing it on.
  const canary =
    focus === 'PASS' && scan.adjacent
      ? compare({ ...scan.adjacent.sample, weeks: 52, intent: 'elapsed' }, schedule)
      : null;
  const missing = scan.stats.groups.length - findings.length;
  const disagreements = scan.differences.length;
  const unpaired = findings.filter((item) => !item.timerPassed || !item.clockFailed).length;
  return {
    findings,
    canary,
    checks: { missing, disagreements, unpaired: unpaired + Number(Boolean(canary?.drift)) },
  };
}

export function retest(task, route, reference, proposal) {
  if (!proposal?.accepted) return null;
  if (proposal.key !== repairKey || proposal.proposed !== fingerprint(correction)) {
    throw new Error('Repair does not match the reviewed module');
  }
  const after = measure(task, route, fixed);
  const verified =
    after.stats.total === reference.stats.total &&
    after.stats.failed === 0 &&
    after.differences.length === 0 &&
    fingerprint(after.targets) === fingerprint(reference.targets) &&
    fingerprint(after.skipped) === fingerprint(reference.skipped);
  return {
    verified,
    key: proposal.key,
    module: proposal.proposed,
    cases: after.stats.total,
    failures: after.stats.failed,
    digest: after.digest,
  };
}

export { inspectExport } from './export-check.mjs';
