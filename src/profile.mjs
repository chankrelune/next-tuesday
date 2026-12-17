import { Temporal } from '@js-temporal/polyfill';

// Four seasonal controls plus each transition. A pair of changes can fit
// between adjacent control dates, e.g. Casablanca in February and March 2026.
export function profile(zone, year) {
  const points = [1, 4, 7, 10].map((month) =>
    Temporal.ZonedDateTime.from({ timeZone: zone, year, month, day: 15, hour: 12 })
  );
  const first = points[0].with({ day: 1, hour: 0 });
  const until = first.add({ years: 1 });
  let change = first.subtract({ nanoseconds: 1 }).getTimeZoneTransition('next');
  while (change && Temporal.ZonedDateTime.compare(change, until) < 0) {
    points.push(change.subtract({ nanoseconds: 1 }), change);
    change = change.getTimeZoneTransition('next');
  }
  return points.sort(Temporal.ZonedDateTime.compare).map((x) => x.offset);
}

function offsetMinutes(value) {
  const [hours, mins, seconds = 0] = value.slice(1).split(':').map(Number);
  return (value.startsWith('-') ? -1 : 1) * (hours * 60 + mins + seconds / 60);
}

export function scoutQuestion(zone, year) {
  const offsets = profile(zone, year);
  const changing = offsets.slice(1).filter((v, i) => v !== offsets[i]).length;
  const minutes = offsets.map(offsetMinutes);
  const extent = Math.max(...minutes) - Math.min(...minutes);
  return `Changing boundaries: ${changing}. Offset minutes: ${extent || 'none'}. Choose SHIFT if changes, FLAT if no changes.`;
}
