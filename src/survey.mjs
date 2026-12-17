import { casesForZone } from './slots.mjs';
import { compare } from './matrix.mjs';
import { summarize } from './summary.mjs';
import { fingerprint } from './store.mjs';

export function survey(zone, year, schedule, results = []) {
  const skipped = [];

  for (const sample of casesForZone(zone, year)) {
    try {
      results.push(compare(sample, schedule));
    } catch (e) {
      if (e instanceof RangeError) {
        skipped.push({ sample, message: e.message });
      } else {
        throw e;
      }
    }
  }

  return {
    zone,
    year,
    skipped,
    stats: summarize(results),
    controls: results.filter((row) => !row.drift && row.sample.intent === 'wall').slice(0, 2),
    digest: fingerprint(results),
  };
}
