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

export function measure({ zone, year }, route, schedule) {
  const rows = [];
  const base = survey(zone, year, schedule, rows);
  const bonus = samples(zone, extraLocals(year, route), schedule);
  const skipped = [...base.skipped.map((item) => item.sample), ...bonus.filter((r) => r.skipped)];
  const measured = rows.concat(bonus.filter((row) => !row.skipped));
  const checks = audit(zone, measured);
  return {
    stats: summarize(measured),
    skipped: skipped.map(explain),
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
  const after = measure(task, route, fixed);
  const verified =
    after.stats.total === reference.stats.total &&
    after.stats.failed === 0 &&
    after.differences.length === 0 &&
    fingerprint(after.skipped) === fingerprint(reference.skipped);
  return {
    verified,
    key: proposal.key,
    cases: after.stats.total,
    failures: after.stats.failed,
    digest: after.digest,
  };
}

// One data-only replay for a real team's own scheduling service. The service exports
// the proposed UTC instant; it never receives our oracle or executes in this process.
export function inspectExport(row) {
  const actual = Temporal.Instant.from(row.scheduledUtc);
  return compare(row.sample, (start) => actual.toZonedDateTimeISO(start.timeZoneId));
}
