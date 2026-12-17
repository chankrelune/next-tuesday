import { startOf, advance, display } from './clock.mjs';
import { underTest } from '../fixtures/scheduler.mjs';

export function compare(sample, schedule = underTest) {
  const start = startOf(sample);
  const expected = advance(start, sample.weeks, sample.intent);
  const actual = schedule(start, sample.weeks, sample.intent);
  const drift = (actual.epochMilliseconds - expected.epochMilliseconds) / 60000;
  return {
    sample,
    origin: display(start),
    expected: display(expected),
    actual: display(actual),
    drift,
    verdict: drift === 0 ? 'pass' : 'drift',
  };
}

export function reduce(sample, schedule = underTest) {
  for (let weeks = 1; weeks <= sample.weeks; weeks++) {
    const result = compare({ ...sample, weeks }, schedule);
    if (result.drift !== 0) {
      return result;
    }
  }
  return null;
}
