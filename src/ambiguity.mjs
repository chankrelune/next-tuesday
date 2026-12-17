import { Temporal } from '@js-temporal/polyfill';

export function explain(sample) {
  const local = Temporal.PlainDateTime.from(sample.local);
  const a = local.toZonedDateTime(sample.zone, { disambiguation: 'earlier' });
  const b = local.toZonedDateTime(sample.zone, { disambiguation: 'later' });
  if (a.epochNanoseconds === b.epochNanoseconds) throw new RangeError('Unexpected rejection');
  const kind = local.equals(a.toPlainDateTime()) && local.equals(b.toPlainDateTime()) ? 'fold' : 'gap';
  return { sample, kind, earlier: a.toString(), later: b.toString() };
}
