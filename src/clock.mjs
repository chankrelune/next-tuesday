import { Temporal } from '@js-temporal/polyfill';

export function startOf(sample) {
  return Temporal.PlainDateTime.from(sample.local).toZonedDateTime(sample.zone, {
    disambiguation: 'reject',
  });
}

export function advance(start, weeks, mode) {
  if (!Number.isSafeInteger(weeks) || weeks < 1 || weeks > 104) {
    throw new RangeError('Weeks must be an integer from 1 to 104');
  }
  if (mode === 'wall') {
    return start.add({ days: 7 * weeks });
  }
  if (mode === 'elapsed') {
    return start.add({ hours: 168 * weeks });
  }
  throw new TypeError('Expected wall or elapsed recurrence');
}

export function display(zdt) {
  return {
    local: zdt.toPlainDateTime().toString({ smallestUnit: 'minute' }),
    utc: zdt.toInstant().toString(),
    offset: zdt.offset,
  };
}
