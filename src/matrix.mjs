import { startOf, advance, display } from './clock.mjs';
import { LocalTimeConflict } from './local-time.mjs';
import { underTest } from '../fixtures/scheduler.mjs';

export function measured(sample, origin, expected, actual) {
  const difference = actual.epochNanoseconds - expected.epochNanoseconds;
  const drift = Number(difference) / 60_000_000_000;
  return {
    sample,
    origin: display(origin),
    expected: display(expected),
    actual: display(actual),
    drift,
    verdict: actual.equals(expected) ? 'pass' : 'drift',
  };
}

function targetForMatrix(start, sample) {
  try {
    return { expected: advance(start, sample.weeks, sample.intent) };
  } catch (error) {
    if (!(error instanceof LocalTimeConflict)) throw error;
    // Preserve the v1 numeric benchmark for the synthetic scheduler and Date worker.
    // Always flag a product choice, even if the two defaults happen to agree.
    const expected = error.kind === 'gap' ? error.later : error.earlier;
    return { expected, exception: error.describe() };
  }
}

export function compare(sample, schedule = underTest) {
  const start = startOf(sample);
  const { expected, exception } = targetForMatrix(start, sample);
  const actual = schedule(start, sample.weeks, sample.intent);
  const result = measured(sample, start, expected, actual);
  if (!exception) return result;
  return { ...result, ...exception, policyNeeded: true, rule: 'compatible', verdict: 'review' };
}

export function reduce(sample, schedule = underTest) {
  for (let weeks = 1; weeks <= sample.weeks; weeks++) {
    const result = compare({ ...sample, weeks }, schedule);
    if (result.drift !== 0) return result;
  }
  return null;
}
