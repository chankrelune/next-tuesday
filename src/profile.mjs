import { Temporal } from '@js-temporal/polyfill';

export function profile(zone, year) {
  return [1, 4, 7, 10].map(
    (month) => Temporal.ZonedDateTime.from({ timeZone: zone, year, month, day: 15, hour: 12 }).offset
  );
}

export function scoutQuestion(zone, year) {
  const offsets = profile(zone, year);
  const changing = offsets.slice(1).filter((v, i) => v !== offsets[i]).length;
  const minutes = new Set(
    offsets.map((value) => {
      const [hours, mins] = value.slice(1).split(':').map(Number);
      return (value.startsWith('-') ? -1 : 1) * (hours * 60 + mins);
    })
  );
  const extent = Math.max(...minutes) - Math.min(...minutes);
  return `Changing boundaries: ${changing}. Offset minutes: ${extent || 'none'}. Choose SHIFT if changes, FLAT if no changes.`;
}
