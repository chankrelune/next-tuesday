import { displayLocal, localDate, resolveLocal } from './local-time.mjs';

export function startOf(sample) {
  return resolveLocal(localDate(sample.local), sample.zone, 'start');
}

export function recurrence(weeks, mode) {
  if (!Number.isSafeInteger(weeks) || weeks < 1 || weeks > 104) {
    throw new RangeError('Weeks must be an integer from 1 to 104');
  }
  if (mode !== 'wall' && mode !== 'elapsed') throw new TypeError('Expected wall or elapsed recurrence');
}

export function advance(start, weeks, mode) {
  recurrence(weeks, mode);
  if (mode === 'elapsed') return start.add({ hours: 168 * weeks });
  const local = start.toPlainDateTime().add({ weeks });
  return resolveLocal(local, start.timeZoneId, 'target');
}

export function display(zdt) {
  return {
    local: displayLocal(zdt.toPlainDateTime()),
    utc: zdt.toInstant().toString(),
    offset: zdt.offset,
  };
}
