// Companion audit of the recorded run. Keep the original counts untouched.
// A transition defines a half-open local interval with zero or two valid instants.
// Only wall-clock destinations need a local-time policy. Timers land on an instant.
import { Temporal as T } from '@js-temporal/polyfill';
import { strict as assert } from 'node:assert';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { readPack } from './validate.mjs';
import { compare } from '../src/matrix.mjs';
import { confinePath } from '../src/safe-path.mjs';

const byLocal = T.PlainDateTime.compare;
const fmt = (p) => p.toString({ smallestUnit: 'minute' });
const oneNs = { nanoseconds: 1 };

export function describeChange(change) {
  const old = change.subtract(oneNs);
  const prev = old.toPlainDateTime().add(oneNs);
  const next = change.toPlainDateTime();
  const forward = byLocal(prev, next) < 0;
  return {
    at: change.toInstant().toString(),
    zone: change.timeZoneId,
    kind: forward ? 'gap' : 'fold',
    from: forward ? prev : next,
    until: forward ? next : prev,
    offsets: [old.offset, change.offset],
  };
}

function changes(zone, year) {
  // Start before the local year to catch a transition at midnight on Jan 1.
  let at = T.PlainDateTime.from(year - 1 + '-12-28T00:00').toZonedDateTime(zone);
  const end = T.PlainDateTime.from(year + 1 + '-01-03T00:00').toZonedDateTime(zone);
  const out = [];
  for (;;) {
    at = at.getTimeZoneTransition('next');
    if (!at || T.ZonedDateTime.compare(at, end) >= 0) break;
    const transition = describeChange(at);
    if (transition.from.year === year) out.push(transition);
  }
  return out;
}

function slotSpec(dayOfWeek, route) {
  if (dayOfWeek === 2) return { clock: '09:00', weeks: [1, 4, 13, 26], anchor: 0 };
  if (route === 'SHIFT' && dayOfWeek === 7) return { clock: '01:30', weeks: [1], anchor: 5 };
  if (route !== 'SHIFT' && dayOfWeek === 1) return { clock: '23:45', weeks: [1], anchor: -1 };
  return null;
}

function* slots(transition, route) {
  const { from, until } = transition;
  for (
    let d = from.toPlainDate();
    T.PlainDate.compare(d, until.toPlainDate()) <= 0;
    d = d.add({ days: 1 })
  ) {
    const spec = slotSpec(d.dayOfWeek, route);
    if (!spec) continue;
    const target = d.toPlainDateTime(spec.clock);
    if (byLocal(target, from) < 0 || byLocal(target, until) >= 0) continue;
    yield { target, weeks: spec.weeks, anchor: spec.anchor };
  }
}

function recheck(transition, local, target, weeks) {
  const { zone, kind } = transition;
  const a = target.toZonedDateTime(zone, { disambiguation: 'earlier' });
  const b = target.toZonedDateTime(zone, { disambiguation: 'later' });
  assert(!a.equals(b));
  const original = compare({ zone, local, intent: 'wall', weeks });
  assert.equal(original.expected.utc, (kind === 'gap' ? b : a).toInstant().toString());
  return {
    phase: 'target',
    kind,
    local,
    weeks,
    requested: fmt(target),
    earlier: a.toString(),
    later: b.toString(),
    earlierUtc: a.toInstant().toString(),
    laterUtc: b.toInstant().toString(),
    initialDrift: original.drift,
    expected: original.expected.utc,
    actual: original.actual.utc,
  };
}

function inspectTarget(row, change, route) {
  const results = [];
  for (const { target, weeks, anchor } of slots(change, route)) {
    for (const span of weeks) {
      const origin = target.subtract({ weeks: span });
      const tuesday = origin.subtract({ days: anchor });
      if (tuesday.year !== row.year || tuesday.dayOfWeek !== 2) continue;
      const local = fmt(origin);
      if (row.skipped.some(([value]) => value === local)) continue;
      results.push(recheck(change, local, target, span));
    }
  }
  return results;
}

export function boundaryReview() {
  const cache = new Map();
  function annual(zone, year) {
    const key = zone + '#' + year;
    if (!cache.has(key)) cache.set(key, changes(zone, year));
    return cache.get(key);
  }
  return (row) => {
    const route = row.checks.find(([role]) => role === 'scout')?.[1];
    assert(['SHIFT', 'FLAT'].includes(route), 'No probe route for row ' + row.index);
    const current = annual(row.zone, row.year);
    // A Monday probe associated with the first Tuesday can start in the previous year.
    // Its first destination still falls inside the recorded year.
    const relevant = current.concat(annual(row.zone, row.year + 1));
    const targets = relevant.flatMap((change) => inspectTarget(row, change, route));
    return {
      index: row.index,
      transitions: current.length,
      flatWithChanges: route === 'FLAT' && current.length > 0,
      targets,
    };
  };
}

export function auditBoundaries(pack) {
  const { versions } = pack.manifest;
  assert.equal(
    versions.tz,
    process.versions.tz,
    'Use the recorded timezone database for the companion audit'
  );
  const inspect = boundaryReview();
  const totals = {
    transitions: 0,
    flatWithChanges: 0,
    policies: 0,
    gap: 0,
    fold: 0,
    priorPass: 0,
    priorDrift: 0,
  };
  const rows = [];
  for (const row of pack.rows) {
    const result = inspect(row);
    totals.transitions += result.transitions;
    totals.flatWithChanges += Number(result.flatWithChanges);
    for (const item of result.targets) {
      totals.policies++;
      totals[item.kind]++;
      if (item.initialDrift) totals.priorDrift++;
      else totals.priorPass++;
    }
    if (result.targets.length || result.flatWithChanges) rows.push(result);
  }
  return {
    schema: 1,
    head: pack.progress.parent,
    versions: { tz: process.versions.tz, node: process.versions.node },
    totals,
    rows,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { from: { type: 'string' }, out: { type: 'string' } } });
  if (!values.from || !values.out) throw new Error('Use --from runs/NAME --out boundaries.json');
  const audited = auditBoundaries(await readPack(confinePath(values.from)));
  writeFileSync(confinePath(values.out), JSON.stringify(audited, null, 2) + '\n', { flag: 'wx' });
  process.stdout.write(JSON.stringify({ head: audited.head, ...audited.totals }) + '\n');
}
