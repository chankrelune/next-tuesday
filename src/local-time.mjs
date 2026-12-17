import { Temporal } from '@js-temporal/polyfill';

// Require unambiguous wire types. PlainDateTime.from would silently discard a supplied offset.
const civil = /^\d{4}-\d{2}-\d{2}T[0-2]\d:[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?$/;

export function localDate(text) {
  if (typeof text !== 'string' || !civil.test(text)) {
    throw new RangeError('Expected YYYY-MM-DDTHH:mm with optional seconds, no offset');
  }
  return Temporal.PlainDateTime.from(text);
}

export function scheduledInstant(text) {
  if (typeof text !== 'string' || !text.endsWith('Z') || !civil.test(text.slice(0, -1))) {
    throw new RangeError('scheduledUtc must be an ISO instant ending in Z');
  }
  return Temporal.Instant.from(text);
}

export function namedZone(zone) {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+./-]{0,99}$/.test(zone)) {
    throw new RangeError('Expected a named time zone');
  }
  // Temporal checks the actual identifier when resolving the instant.
  return zone;
}

export function displayLocal(point) {
  const precise = point.second || point.millisecond || point.microsecond || point.nanosecond;
  return precise ? point.toString() : point.toString({ smallestUnit: 'minute' });
}

export class LocalTimeConflict extends RangeError {
  constructor(local, zone, phase, earlier, later) {
    const repeats = local.equals(earlier.toPlainDateTime()) && local.equals(later.toPlainDateTime());
    const kind = repeats ? 'fold' : 'gap';
    super(kind + ' at ' + phase + ' in ' + zone);
    this.name = 'LocalTimeConflict';
    this.phase = phase;
    this.kind = kind;
    this.requested = displayLocal(local);
    this.earlier = earlier;
    this.later = later;
  }
  describe() {
    return {
      phase: this.phase,
      kind: this.kind,
      requested: this.requested,
      earlier: this.earlier.toString(),
      later: this.later.toString(),
      earlierUtc: this.earlier.toInstant().toString(),
      laterUtc: this.later.toInstant().toString(),
    };
  }
}

// Only a genuine zero/two-instant civil time becomes a policy question. Invalid
// dates, unknown zones and errors from a scheduler stay visible to the caller.
export function resolveLocal(point, zone, phase) {
  namedZone(zone);
  try {
    return point.toZonedDateTime(zone, { disambiguation: 'reject' });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    const a = point.toZonedDateTime(zone, { disambiguation: 'earlier' });
    const b = point.toZonedDateTime(zone, { disambiguation: 'later' });
    if (a.equals(b)) throw error;
    throw new LocalTimeConflict(point, zone, phase, a, b);
  }
}
