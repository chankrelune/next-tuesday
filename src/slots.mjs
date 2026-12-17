import { Temporal } from '@js-temporal/polyfill';

export function tuesdays(year) {
  let cursor = Temporal.PlainDate.from({ year, month: 1, day: 1 });
  cursor = cursor.add({ days: (2 - cursor.dayOfWeek + 7) % 7 });
  const result = [];
  while (cursor.year === year) {
    result.push(cursor.toString() + 'T09:00');
    cursor = cursor.add({ days: 7 });
  }
  return result;
}

export function casesForZone(zone, year) {
  const cases = [];
  for (const local of tuesdays(year)) {
    for (const weeks of [1, 4, 13, 26]) {
      for (const intent of ['wall', 'elapsed']) {
        cases.push({ zone, local, weeks, intent });
      }
    }
  }
  return cases;
}
