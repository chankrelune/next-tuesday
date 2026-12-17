import { LocalTimeConflict } from './local-time.mjs';
import { compare } from './matrix.mjs';

export function samples(zone, locals, schedule) {
  const results = [];
  for (const local of locals) {
    for (const intent of ['wall', 'elapsed']) {
      try {
        const result = compare({ zone, local, weeks: 1, intent }, schedule);
        results.push(result);
      } catch (error) {
        if (error instanceof LocalTimeConflict && error.phase === 'start') {
          results.push({ zone, local, intent, skipped: true, weeks: 1 });
        } else {
          throw error;
        }
      }
    }
  }
  return results;
}
