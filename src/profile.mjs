import { Temporal } from '@js-temporal/polyfill';

export function profile(zone, year) {
  return [1,4,7,10].map(month=>Temporal.ZonedDateTime.from({timeZone:zone,year,month,day:15,hour:12}).offset);
}

export function scoutQuestion(zone, year) {
  const offsets = profile(zone, year);
  const uniqueOffsets = new Set(offsets);
  return `${zone} ${year} ${offsets.join(', ')}. Distinct offsets: ${uniqueOffsets.size}. Use SHIFT for two or more; FLAT for one.`;
}
