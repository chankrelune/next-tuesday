export function summarize(results) {
  let passed = 0;
  let badTimers = 0;
  const buckets = new Map();

  for (const result of results) {
    if (result.drift === 0) {
      passed++;
    } else {
      if (result.sample.intent === 'elapsed') badTimers++;
      const { drift } = result;
      if (!buckets.has(drift)) {
        buckets.set(drift, { minutes: drift, count: 0, example: result });
      }
      const group = buckets.get(drift);
      group.count++;
      if (group.example.sample.weeks > result.sample.weeks) {
        group.example = result;
      }
    }
  }

  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    badTimers,
    groups: [...buckets.values()].sort((a, b) => a.minutes - b.minutes),
  };
}
